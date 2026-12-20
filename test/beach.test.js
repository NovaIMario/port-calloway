import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCity, heightAt } from '../js/citygen.js';
import { CURB } from '../js/city.js';
import { World } from '../js/world.js';
import { Weather } from '../js/weather.js';
import { BeachLife, planBeach, beachPresence, rallyAt, fromHit, towelOf, itemPoint, RALLY, NET_TOP, JOG, SAND_X0 } from '../js/beachlife.js';

const city = generateCity();
const DT = 1 / 30;

function setup(tod = 12, kind = 'clear') {
  const world = new World(city);
  world.tod = tod;
  world.daySpeed = 0;
  world.weather = new Weather(3, kind);
  world.weather.hold = true;
  world.spawnPlayer(0, 0, 0); // well away from the beach
  return { world, life: new BeachLife(world) };
}

function run(world, life, seconds, each = null) {
  for (let t = 0; t < seconds; t += DT) {
    world.time += DT;
    world.weather.update(DT, world.events, world.player);
    life.update(DT);
    each?.();
    world.events.length = 0;
  }
}

test('the beach plan is the same every time, and everyone is put on something', () => {
  const a = planBeach(city.beach), b = planBeach(city.beach);
  assert.deepEqual(a, b);
  const roles = (k) => a.filter((s) => s.role === k);
  const towels = city.beach.filter((b) => b.kind === 'towel' || b.kind === 'umbrella');
  assert.ok(roles('towel').length > towels.length * 0.4, 'a good share of the towels has someone on it');
  assert.ok(roles('lounger').length > 5);
  assert.equal(roles('guard').length, city.beach.filter((b) => b.kind === 'tower').length);
  assert.equal(roles('volley').length, 4);
  assert.equal(roles('jog').length, JOG.lanes.length);
  for (const pose of ['lie', 'prone', 'ground']) assert.ok(roles('towel').some((s) => s.pose === pose), `someone ${pose}`);
  for (const s of a) {
    assert.ok(s.x > SAND_X0 && heightAt(city, s.x, s.z) !== null, `${s.role} at ${s.x.toFixed(1)}, ${s.z.toFixed(1)} is on the sand`);
    assert.ok(s.k >= 0 && s.k < 1);
    assert.ok(s.look.height > 0.85 && s.look.height < 1.1);
  }
});

test('sunbathers lie on their own towel, loungers on the lounger, lifeguards at the towers', () => {
  const plan = planBeach(city.beach);
  for (const s of plan.filter((p) => p.role === 'towel')) {
    // the nearest towel to them is under them, and they lie along it
    let best = null, bd = Infinity;
    for (const b of city.beach) {
      if (b.kind !== 'towel' && b.kind !== 'umbrella') continue;
      const T = towelOf(b), d = Math.hypot(T.x - s.x, T.z - s.z);
      if (d < bd) { bd = d; best = T; }
    }
    assert.ok(bd < 0.4, `on a towel (${bd.toFixed(2)} m off)`);
    const along = Math.abs(Math.cos(s.h - best.h));
    assert.ok(along > 0.99, 'lined up with the towel');
    assert.equal(s.y, CURB + 0.03);
  }
  for (const s of plan.filter((p) => p.role === 'lounger')) {
    const owner = city.beach.find((b) => b.lounger && Math.hypot(itemPoint(towelOf(b), 1.3, 0.4).x - s.x, itemPoint(towelOf(b), 1.3, 0.4).z - s.z) < 1e-6);
    assert.ok(owner, 'each lounger person has a lounger');
    assert.ok(s.y > CURB + 0.3);
  }
  for (const s of plan.filter((p) => p.role === 'guard')) {
    const tw = city.beach.find((b) => b.kind === 'tower' && Math.abs(b.z - s.z) < 5);
    assert.ok(tw && s.x > tw.x + 1.2 && s.x < tw.x + 3, 'in front of a tower, on the sea side');
    if (s.pose === 'sit') assert.ok(Math.abs(s.y + 0.45 * s.look.height - (CURB + 2.35)) < 1e-9, 'sat on the platform');
    else for (const b of city.beach) if (b.kind === 'towel' || b.kind === 'umbrella') assert.ok(Math.hypot(towelOf(b).x - s.x, towelOf(b).z - s.z) > 2, 'not stood on a towel');
  }
});

test('a fair day brings them out: fewer under cloud, none in the rain or at night', () => {
  const clear = { cloud: 0.22, rain: 0, fog: 0 }, overcast = { cloud: 0.8, rain: 0, fog: 0.12 }, wet = { cloud: 0.92, rain: 0.6, fog: 0.3 };
  assert.ok(beachPresence(13, clear) > 0.95);
  const o = beachPresence(13, overcast);
  assert.ok(o > 0.2 && o < 0.7, `overcast: ${o}`);
  assert.equal(beachPresence(13, wet), 0);
  assert.equal(beachPresence(23, clear), 0);
  assert.equal(beachPresence(4, clear), 0);
  assert.ok(beachPresence(8, clear) > 0 && beachPresence(8, clear) < 1, 'they come out through the morning');
});

test('the volleyball goes back and forth over the net, from one side to the other', () => {
  const players = planBeach(city.beach).filter((s) => s.role === 'volley');
  const net = players[0].net, b = {};
  assert.ok(!city.beach.some((q) => q.kind !== 'net' && Math.abs(q.x - net.x) < 9 && Math.abs(q.z - net.z) < 9), 'nothing laid out on the court');
  let crossings = 0, prevSide = null;
  for (let t = 0; t < 4 * RALLY.flight * 3; t += 0.01) {
    rallyAt(t, players, b);
    assert.notEqual(Math.sign(players[b.from].z - net.z), Math.sign(players[b.to].z - net.z), 'always to the other side');
    if (Math.abs(b.z - net.z) < 0.05) assert.ok(b.y > NET_TOP + 0.5, 'clears the net');
    const side = Math.sign(b.z - net.z);
    if (prevSide !== null && side !== prevSide) crossings++;
    prevSide = side;
  }
  assert.ok(crossings >= 11);
  // each player hits it as it comes to them
  for (let j = 0; j < 4; j++) {
    assert.ok(fromHit(j * RALLY.flight, j) < 1e-9);
    rallyAt(j * RALLY.flight + 1e-6, players, b);
    assert.equal(b.from, j);
    assert.ok(Math.abs(b.y - RALLY.reach) < 0.01);
  }
});

test('joggers keep to the sand along the waterline', () => {
  const { world, life } = setup();
  const joggers = life.slots.filter((o) => o.s.role === 'jog');
  let moved = 0;
  run(world, life, 120, () => {
    for (const o of joggers) {
      const p = o.p;
      assert.ok(heightAt(city, p.x, p.z) !== null, 'on land');
      assert.ok(p.z >= o.s.z0 - 1e-6 && p.z <= o.s.z1 + 1e-6);
      if (Math.abs(p.z - o.s.z0) > 1) moved++;
    }
  });
  assert.ok(moved > 0);
});

test('on a clear afternoon the beach is busy; the rain sends them all home', () => {
  const { world, life } = setup(14, 'clear');
  const busy = life.shown.length;
  assert.ok(busy > 40, `${busy} people out`);
  assert.ok(life.shown.some((p) => p.pose === 'lie') && life.shown.some((p) => p.pose === 'recline'));
  world.weather.set('rain', true);
  run(world, life, 45);
  assert.equal(life.shown.length, 0, 'nobody left in the rain');
  world.weather.set('clear', true);
  run(world, life, 2);
  assert.ok(life.shown.length > 40, 'and back when it clears (the player is far off)');
});

test('overcast thins them out; nobody at night', () => {
  const sunny = setup(14, 'clear').life.shown.length;
  const grey = setup(14, 'cloudy').life.shown.length;
  assert.ok(grey > 0 && grey < sunny * 0.75, `${grey} of ${sunny}`);
  assert.equal(setup(23, 'clear').life.shown.length, 0);
  const { world, life } = setup(17.9, 'clear');
  run(world, life, 60, () => { world.tod += DT * 0.05; }); // dusk comes
  assert.equal(life.shown.length, 0, 'gone by dark');
});

test('gunfire on the beach sends people running: the pedestrians take them', () => {
  const { world, life } = setup(14, 'clear');
  const s = life.slots.find((o) => o.s.role === 'towel' && o.s.pose === 'lie').s;
  world.player.x = s.x - 20; world.player.z = s.z;
  const before = life.shown.length;
  life.scare(s.x, s.z, 20);
  const rising = life.shown.filter((p) => p.state === 'rise');
  assert.ok(rising.length > 0 && rising.every((p) => !p.pose), 'they get up first');
  run(world, life, 1.5);
  const ran = world.peds.filter((p) => p.state === 'flee');
  assert.ok(ran.length >= rising.length, 'handed over to run');
  for (const p of ran) {
    assert.equal(p.pose, null);
    assert.ok(Math.abs(p.y - (heightAt(city, p.x, p.z) ?? p.y)) < 1e-6, 'on their feet on the ground');
  }
  assert.ok(life.shown.length < before);
  // nobody comes back while you are standing there
  run(world, life, 5);
  for (const p of ran) assert.ok(!life.shown.includes(p));
});

test('a car driven into a sunbather knocks them down', () => {
  const { world, life } = setup(14, 'clear');
  const o = life.slots.find((q) => q.s.role === 'towel');
  const victim = o.p;
  const v = { x: victim.x, y: victim.y, z: victim.z - 1, h: 0, speed: 12, vx: 0, vz: 12, m: { len: 4.4, wid: 1.9 } };
  world.vehicles.push(v);
  life.update(DT);
  world.vehicles.length = 0;
  assert.equal(o.p, null, 'no longer on the beach');
  assert.ok(world.peds.includes(victim) && victim.down > 0, 'down, as a pedestrian');
});
