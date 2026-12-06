import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCity } from '../js/citygen.js';
import { onRoad } from '../js/city.js';
import { World } from '../js/world.js';
import { Peds } from '../js/peds.js';
import { Taxi, TAXI, fareFor, timeFor, tipFor, streakBonus, destinations } from '../js/taxi.js';
import { forwardOf } from '../js/util.js';

const city = generateCity();
const DT = 1 / 60;
const IDLE = { moveX: 0, moveY: 0, throttle: 0, brake: 0, steer: 0, handbrake: false, sprint: false, jump: false, enter: false };

// A player sitting in a Calloway Cab on a road, no crowds about: only fares.
function setup(seed = 5) {
  const world = new World(city);
  const peds = new Peds(world, 4);
  peds.target = 0;
  world.systems.push(peds);
  world.spawnPlayer(3, 50, 0);
  const cab = world.addVehicle('cab', 3, 50, 0, { color: 0xf2c230 });
  world.toggleVehicle();
  assert.equal(world.player.vehicle, cab);
  return { world, peds, cab, taxi: new Taxi(world, peds, seed) };
}

// One frame of the world and the taxi job; returns the taxi events it produced.
function step(world, taxi, stop = null, extra = []) {
  world.update(DT, IDLE, 0);
  world.events.push(...extra);
  taxi.update(DT, stop);
  const out = world.events.filter((e) => e.type === 'taxi');
  world.events.length = 0;
  return out;
}

function park(world, cab, x, z, h) {
  Object.assign(cab, { x, z, h, vx: 0, vz: 0, speed: 0, spin: 0 });
  world.player.x = x; world.player.z = z;
}

// Wait for someone to wave, pull up beside them, and let them get in.
function pickUp(world, taxi, cab) {
  for (let t = 0; t < 10 && !taxi.fare; t += DT) step(world, taxi);
  const f = taxi.fare;
  assert.ok(f, 'nobody waved');
  const out = forwardOf(f.faceH);
  park(world, cab, f.x + out.x * 4.5, f.z + out.z * 4.5, f.faceH + Math.PI / 2);
  for (let t = 0; t < 10 && !taxi.ride; t += DT) step(world, taxi);
  assert.ok(taxi.ride, 'the fare never got in');
  return f;
}

test('fares, tips, time limits and streak bonuses', () => {
  assert.equal(fareFor(400), 75);
  assert.equal(timeFor(400), 55); // 400 m x 1.35 at 12.5 m/s, plus 12 s
  assert.equal(tipFor(20, 0), 30);
  assert.equal(tipFor(20, 2), 15);
  assert.equal(tipFor(20, 5), 0);
  assert.equal(tipFor(-3, 0), 0);
  assert.deepEqual([1, 4, 5, 9, 10].map(streakBonus), [0, 0, 100, 0, 200]);
});

test('every destination is a kerb on the road network, with its own name', () => {
  const places = destinations(city);
  assert.ok(places.length >= 12, `${places.length} places`);
  for (const p of places) assert.ok(onRoad(city, p.x, p.z), p.name);
  assert.equal(new Set(places.map((p) => p.name)).size, places.length);
  assert.ok(places.some((p) => p.name === 'Night Owl, Old Town'));
});

test('someone waves from a pavement near the cab, and pulling up beside them picks them up', () => {
  const { world, taxi, cab } = setup();
  for (let t = 0; t < 10 && !taxi.fare; t += DT) step(world, taxi);
  const f = taxi.fare;
  assert.ok(f, 'nobody waved');
  assert.equal(f.state, 'hail');
  const d = Math.hypot(f.x - cab.x, f.z - cab.z);
  assert.ok(d >= TAXI.near && d <= TAXI.far, `${d.toFixed(0)} m away`);
  const out = forwardOf(f.faceH);
  assert.ok(onRoad(city, f.x + out.x * 5, f.z + out.z * 5), 'they face a road');
  assert.ok(!onRoad(city, f.x, f.z), 'they stand on the pavement');
  assert.deepEqual(taxi.marks().map((m) => [Math.round(m.x), Math.round(m.z)]), [[Math.round(f.x), Math.round(f.z)]]);
  // driving past at speed does nothing
  park(world, cab, f.x + out.x * 4.5, f.z + out.z * 4.5, f.faceH + Math.PI / 2);
  cab.vx = forwardOf(cab.h).x * 15; cab.vz = forwardOf(cab.h).z * 15; cab.speed = 15;
  step(world, taxi);
  assert.equal(f.state, 'hail');
  // stopping does
  park(world, cab, f.x + out.x * 4.5, f.z + out.z * 4.5, f.faceH + Math.PI / 2);
  let picked = null;
  for (let t = 0; t < 10 && !picked; t += DT) picked = step(world, taxi).find((e) => e.what === 'pickup');
  assert.ok(picked, 'they never got in');
  assert.ok(!world.peds.includes(f), 'in the back seat, not on the street');
  const { dist, t } = taxi.ride;
  assert.ok(dist >= TAXI.tripMin && dist <= TAXI.tripMax, `${dist.toFixed(0)} m trip`);
  assert.equal(t, timeFor(dist));
  assert.match(taxi.objective(), new RegExp(`Take your passenger to ${picked.to.name.replace(/[.']/g, '.')}`));
});

test('getting them there pays the fare and a tip, and builds a streak', () => {
  const { world, taxi, cab } = setup();
  pickUp(world, taxi, cab);
  const { to, dist } = taxi.ride;
  const cash = world.player.cash;
  // a quick ride: there with 20 seconds to spare
  taxi.ride.t = 20 + DT;
  park(world, cab, to.x, to.z, cab.h);
  const paid = step(world, taxi).find((e) => e.what === 'paid');
  assert.ok(paid, 'not paid');
  assert.equal(paid.fare, fareFor(dist));
  assert.equal(paid.tip, tipFor(20, 0));
  assert.equal(world.player.cash, cash + paid.total);
  assert.equal(taxi.streak, 1);
  assert.equal(taxi.trips, 1);
  assert.equal(taxi.ride, null);
  // and the passenger walks off from beside the cab
  assert.ok(world.peds.some((p) => Math.hypot(p.x - cab.x, p.z - cab.z) < 3), 'nobody got out');
});

test('knocks on the way cost part of the tip', () => {
  const { world, taxi, cab } = setup();
  pickUp(world, taxi, cab);
  const knock = { type: 'crash', v: cab, impact: 12, x: cab.x, z: cab.z };
  taxi.talkT = 0; // a while after they gave the address
  const said = step(world, taxi, null, [knock, { ...knock }]).filter((e) => e.what === 'say');
  assert.equal(taxi.ride.knocks, 2);
  assert.equal(said.length, 1, 'one complaint at a time');
  step(world, taxi, null, [{ type: 'crash', v: cab, impact: 3 }]); // a nudge doesn't count
  assert.equal(taxi.ride.knocks, 2);
  taxi.ride.t = 20 + DT;
  park(world, cab, taxi.ride.to.x, taxi.ride.to.z, cab.h);
  const paid = step(world, taxi).find((e) => e.what === 'paid');
  assert.equal(paid.tip, tipFor(20, 2));
});

test('running out of time, the police, or leaving the cab loses the fare and the streak', () => {
  for (const how of ['late', 'heat', 'left']) {
    const { world, taxi, cab } = setup();
    pickUp(world, taxi, cab);
    taxi.streak = 4;
    let ev;
    if (how === 'late') { taxi.ride.t = DT / 2; ev = step(world, taxi); }
    else if (how === 'heat') ev = step(world, taxi, 'heat');
    else { world.toggleVehicle(); ev = step(world, taxi); }
    const failed = ev.find((e) => e.what === 'failed');
    assert.ok(failed, `${how}: the ride did not end`);
    assert.equal(failed.reason, how);
    assert.equal(taxi.streak, 0);
    assert.equal(taxi.ride, null);
    assert.ok(world.peds.some((p) => Math.hypot(p.x - cab.x, p.z - cab.z) < 3), `${how}: the passenger is still in the cab`);
  }
});

test('nobody waves for a cab that is not a cab, or one the police are chasing', () => {
  const { world, taxi, cab } = setup();
  for (let t = 0; t < 8; t += DT) step(world, taxi, 'heat');
  assert.equal(taxi.fare, null);
  world.toggleVehicle();
  const car = world.addVehicle('corso', cab.x + 8, cab.z, 0, {});
  world.player.x = car.x; world.player.z = car.z;
  world.toggleVehicle();
  assert.equal(world.player.vehicle, car);
  for (let t = 0; t < 8; t += DT) step(world, taxi);
  assert.equal(taxi.fare, null);
  assert.equal(taxi.objective(), '');
});
