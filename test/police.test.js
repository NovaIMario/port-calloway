import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCity } from '../js/citygen.js';
import { onRoad } from '../js/city.js';
import { World } from '../js/world.js';
import { Traffic } from '../js/traffic.js';
import { Police, levelFor, LEVELS } from '../js/police.js';
import { shootVehicle } from '../js/combat.js';

const city = generateCity();
const DT = 1 / 60;
const IDLE = { moveX: 0, moveY: 0, throttle: 0, brake: 0, steer: 0, handbrake: false, sprint: false, jump: false, enter: false };

function setup(x, z) {
  const world = new World(city);
  const traffic = new Traffic(world, 1);
  traffic.target = 0;
  const police = new Police(world, traffic, 3);
  world.systems.push(traffic, police);
  world.spawnPlayer(x, z, 0);
  return { world, police };
}

test('heat levels follow the points table', () => {
  assert.equal(levelFor(0), 0);
  assert.equal(levelFor(1), 1);
  assert.equal(levelFor(LEVELS[3]), 3);
  assert.equal(levelFor(1e6), 5);
});

test('police drive through the streets to a player on foot and arrest them', () => {
  const { world, police } = setup(3, 50);
  assert.ok(onRoad(city, 3, 50));
  police.setLevel(2);
  let arrested = null, closest = Infinity;
  for (let t = 0; t < 90 && arrested === null; t += DT) {
    world.update(DT, IDLE, 0);
    for (const v of police.units()) closest = Math.min(closest, Math.hypot(v.x - world.player.x, v.z - world.player.z));
    for (const e of world.events) if (e.type === 'arrested') arrested = t;
    world.events.length = 0;
  }
  assert.ok(arrested !== null, `no arrest; closest unit got to ${closest.toFixed(1)} m`);
});

test('at three bars officers get out of their cars and open fire', () => {
  const { world, police } = setup(3, 50);
  // one car, just up the avenue
  assert.ok(onRoad(city, 3, 90));
  police.spawnUnit = () => null;
  const v = world.addVehicle('interceptor', 3, 90, Math.PI, { driver: 'npc', locked: true });
  v.ai = { kind: 'police', pts: [], i: 1, cruise: 30, replan: 0, stuck: 0, reverse: 0 };
  police.setLevel(3);
  let shots = 0, hits = 0, out = 0;
  for (let t = 0; t < 30 && hits < 2; t += DT) {
    world.update(DT, IDLE, 0);
    for (const e of world.events) {
      if (e.type === 'copsOut') out++;
      if (e.type === 'shot' && e.by?.cop) shots++;
      if (e.type === 'playerHurt') hits++;
      if (e.type === 'arrested') police.bust = 0;
    }
    world.events.length = 0;
  }
  assert.ok(out > 0, 'nobody got out');
  assert.ok(shots > 0 && hits > 0, `${shots} shots, ${hits} hits`);
  assert.ok(world.player.health < 100);
  // the car waits where it stopped while its crew is out
  assert.ok(v.ai.deployed);
  const x = v.x, z = v.z;
  for (let t = 0; t < 10; t += DT) { world.player.health = 100; world.update(DT, IDLE, 0); world.events.length = 0; }
  assert.ok(Math.hypot(v.x - x, v.z - z) < 1, `the empty police car rolled ${Math.hypot(v.x - x, v.z - z).toFixed(1)} m`);
});

test('violence in front of the police brings armed officers at two bars', () => {
  const { world, police } = setup(3, 50);
  const v = world.addVehicle('interceptor', 3, 75, Math.PI, { driver: 'npc' });
  v.ai = { kind: 'patrol' };
  const victim = { x: 3, z: 58, cop: false };
  police.report({ type: 'gunfire', by: world.player, x: 3, z: 50 });
  police.report({ type: 'pedKilled', by: world.player, ped: victim });
  assert.ok(police.level >= 2, `level ${police.level}`);
  assert.ok(police.armed());
  police.clear();
  assert.equal(police.level, 0);
  assert.ok(!police.armed());
});

test('out of sight for long enough, the heat drops away', () => {
  const { world, police } = setup(3, 50);
  police.setLevel(1);
  police.spawnUnit = () => null; // nobody comes looking
  let t = 0;
  for (; t < 30 && police.level > 0; t += DT) { world.update(DT, IDLE, 0); world.events.length = 0; }
  assert.equal(police.level, 0);
  assert.ok(t > 8 && t < 12, `lost the heat after ${t.toFixed(1)} s`);
});

test('out of the search area where you were last seen, they lose you twice as fast', () => {
  const { world, police } = setup(3, 50);
  police.setLevel(1);
  police.spawnUnit = () => null;
  police.search = { x: 3, z: 50, r: 60 };
  // somewhere well outside the circle
  world.player.x = 3; world.player.z = 400;
  let t = 0;
  for (; t < 30 && police.level > 0; t += DT) { world.update(DT, IDLE, 0); world.events.length = 0; world.player.x = 3; world.player.z = 400; }
  assert.equal(police.level, 0);
  assert.ok(t > 4 && t < 6, `lost the heat after ${t.toFixed(1)} s`);
  assert.equal(police.search, null);
});

// Only the helicopter can see the player: no police cars (so no officers on foot either).
function airOnly(world, police, seconds, each = () => {}) {
  for (let t = 0; t < seconds; t += DT) {
    for (const v of police.units()) world.removeVehicle(v);
    world.update(DT, IDLE, 0);
    const stop = each(t, world.events);
    world.events.length = 0;
    if (stop) return t;
  }
  return null;
}

test('at four bars a police helicopter arrives, circles overhead and keeps the heat up by itself', () => {
  const { world, police } = setup(3, 50);
  const pl = world.player;
  police.setLevel(4);
  let arrived = null, lowest = Infinity, overStreet = Infinity, widest = 0;
  airOnly(world, police, 60, (t) => {
    const c = police.chopper;
    assert.ok(c, 'no helicopter');
    const d = Math.hypot(c.x - pl.x, c.z - pl.z);
    if (arrived === null && d < 45) arrived = t;
    if (arrived !== null) { lowest = Math.min(lowest, c.alt); overStreet = Math.min(overStreet, c.y - pl.y); widest = Math.max(widest, d); }
  });
  assert.ok(arrived !== null && arrived < 20, `arrived after ${arrived} s`);
  assert.ok(lowest > 5, `came within ${lowest.toFixed(1)} m of a roof`);
  assert.ok(overStreet > 25, `only ${overStreet.toFixed(1)} m over the street`);
  assert.ok(widest < 60, `strayed ${widest.toFixed(0)} m away`);
  assert.equal(police.level, 4, 'the heat dropped under the helicopter');
});

test('the helicopter can be outrun, it leaves when the heat drops, and it comes down when shot', () => {
  const { world, police } = setup(3, 50);
  const pl = world.player;
  police.setLevel(4);
  airOnly(world, police, 30, () => Math.hypot(police.chopper.x - pl.x, police.chopper.z - pl.z) < 40);
  // shot down: it falls, and no other one comes for a while
  const c = police.chopper;
  shootVehicle(world, c, 800, pl); // a rocket, or about twenty carbine rounds
  let down = false;
  airOnly(world, police, 12, (t, events) => { if (events.some((e) => e.type === 'chopperDown' && e.v === c)) down = true; });
  assert.ok(down, 'no chopperDown event');
  assert.equal(police.chopper, null);
  assert.ok(c.sinking || c.alt < 1, `still ${c.alt.toFixed(1)} m up`);
  assert.ok(c.wrecked, 'it did not burn out');
  // the next one: the heat falls below four bars and it heads off
  police.chopperCool = 0;
  airOnly(world, police, 30, () => police.chopper && Math.hypot(police.chopper.x - pl.x, police.chopper.z - pl.z) < 40);
  const next = police.chopper;
  assert.ok(next && next !== c);
  police.level = 3; police.points = LEVELS[3]; // the heat cools a bar, as it does out of sight
  const gone = airOnly(world, police, 30, () => !police.chopper);
  assert.ok(gone !== null, 'it never left');
  assert.ok(!world.vehicles.includes(next));
  // outrunning: far enough away, it can't see you, and the heat starts to cool
  police.setLevel(4);
  airOnly(world, police, 30, () => police.chopper && police.chopperSees());
  pl.x += 300;
  assert.equal(police.chopperSees(), false);
});
