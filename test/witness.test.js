import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCity } from '../js/citygen.js';
import { onRoad } from '../js/city.js';
import { World } from '../js/world.js';
import { Traffic } from '../js/traffic.js';
import { Police, CALL } from '../js/police.js';
import { Peds } from '../js/peds.js';
import { Weather } from '../js/weather.js';

const city = generateCity();
const DT = 1 / 60;
const IDLE = { moveX: 0, moveY: 0, throttle: 0, brake: 0, steer: 0, handbrake: false, sprint: false, jump: false, enter: false };

// The player on the avenue at x = 3, no traffic, no patrols, nobody about unless a test adds them.
function setup() {
  const world = new World(city);
  const traffic = new Traffic(world, 1);
  traffic.target = 0;
  const police = new Police(world, traffic, 3);
  police.patrolTarget = 0;
  const peds = new Peds(world, 4);
  peds.target = 0;
  world.systems.push(traffic, police, peds);
  world.spawnPlayer(3, 50, 0);
  return { world, police, peds };
}

function run(world, seconds, each = null) {
  const seen = [];
  for (let t = 0; t < seconds; t += DT) {
    world.update(DT, IDLE, 0);
    each?.(t);
    seen.push(...world.events);
    world.events.length = 0;
  }
  return seen;
}

test('a passer-by who saw a crime phones it in, and the heat comes when the call goes through', () => {
  const { world, police, peds } = setup();
  assert.ok(onRoad(city, 3, 50));
  const ped = peds.make(3, 75); // up the street, in plain view
  police.crime(110, 3, 50, { callChance: 1 });
  assert.equal(police.level, 0, 'nobody in uniform saw it, so no heat yet');
  assert.equal(police.calls.length, 1);
  assert.equal(ped.phone, police.calls[0]);
  const events = run(world, CALL.time - 1);
  assert.equal(police.level, 0, 'the call takes a few seconds');
  assert.equal(ped.state, 'call');
  assert.ok(events.some((e) => e.type === 'witness' && e.ped === ped));
  const later = run(world, 2);
  assert.ok(police.level >= 1, 'the call went through');
  assert.ok(later.some((e) => e.type === 'called'));
  assert.equal(police.calls.length, 0);
  assert.equal(ped.phone, null);
});

test('knock the caller over and the call never goes through', () => {
  const { world, police, peds } = setup();
  const ped = peds.make(3, 75);
  police.crime(110, 3, 50, { callChance: 1 });
  let events = run(world, 2);
  world.knockDown(ped, 0, 2, 3, null);
  events = events.concat(run(world, CALL.time + 2));
  assert.equal(police.level, 0);
  assert.equal(police.calls.length, 0);
  const stopped = events.find((e) => e.type === 'callStopped');
  assert.equal(stopped?.reason, 'hurt');
});

test('a caller scared off with a gun drops the call and runs', () => {
  const { world, police, peds } = setup();
  const ped = peds.make(3, 75);
  police.crime(110, 3, 50, { callChance: 1 });
  run(world, 1);
  police.stopCall(police.calls[0], 'scared');
  assert.equal(ped.state, 'flee');
  assert.ok(ped.armsUp);
  run(world, CALL.time + 1);
  assert.equal(police.level, 0);
});

test('with nobody about, or nobody who could see it, a crime goes unreported', () => {
  const { world, police, peds } = setup();
  police.crime(110, 3, 50, { callChance: 1 });
  run(world, CALL.time + 1);
  assert.equal(police.level, 0, 'empty street');
  // someone round the corner, behind a building
  const hidden = peds.make(-40, 30);
  assert.ok(!police.clearLine(hidden.x, hidden.z, 3, 50), 'the test person should be out of sight');
  police.crime(110, 3, 50, { callChance: 1 });
  assert.equal(police.calls.length, 0);
});

test('a second crime near a caller already on the phone adds to the same call', () => {
  const { world, police, peds } = setup();
  peds.make(3, 75);
  peds.make(3, 85);
  police.crime(40, 3, 50, { callChance: 1 });
  police.crime(110, 4, 52, { callChance: 1 });
  assert.equal(police.calls.length, 1);
  assert.ok(Math.abs(police.calls[0].severity - 150 * CALL.share) < 1e-9);
  run(world, CALL.time + 1);
  assert.ok(police.level >= 1);
});

test('a crime in front of the police still counts at once, with no call', () => {
  const { world, police, peds } = setup();
  peds.make(3, 75);
  police.crime(110, 3, 50, { force: true });
  assert.ok(police.level >= 1);
  assert.equal(police.calls.length, 0);
});

test('fog shortens how far a witness can see', () => {
  const { world, police, peds } = setup();
  world.weather = new Weather(2);
  world.weather.set('fog', true);
  peds.make(3, 90); // 40 m off: fine on a clear day, lost in the fog
  police.crime(110, 3, 50, { callChance: 1 });
  assert.equal(police.calls.length, 0);
  world.weather.set('clear', true);
  police.crime(110, 3, 50, { callChance: 1 });
  assert.equal(police.calls.length, 1);
});

test('callers are not tidied away while they are on the phone, and clearing the heat ends the call', () => {
  const { world, police, peds } = setup();
  const ped = peds.make(3, 75);
  police.crime(110, 3, 50, { callChance: 1 });
  world.player.x = 3; world.player.z = 400; // far off: the crowd is streamed out around the player
  peds.stream();
  assert.ok(world.peds.includes(ped));
  police.clear();
  assert.equal(police.calls.length, 0);
  assert.equal(ped.phone, null);
});
