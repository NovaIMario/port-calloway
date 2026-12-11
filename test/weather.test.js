import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCity } from '../js/citygen.js';
import { createVehicle, stepVehicle } from '../js/physics.js';
import { SpatialGrid } from '../js/util.js';
import { Weather, KINDS, THUNDER_SPEED } from '../js/weather.js';

const city = generateCity();
const empty = new SpatialGrid(20);
const DT = 1 / 60;

function run(w, seconds, events = [], focus = { x: 0, z: 0 }) {
  for (let t = 0; t < seconds; t += DT) w.update(DT, events, focus);
  return events;
}

test('the weather changes by itself, the same way for the same seed, and stays in range', () => {
  const a = new Weather(11), b = new Weather(11);
  const ea = run(a, 1800), eb = run(b, 1800);
  const kinds = ea.filter((e) => e.type === 'weather').map((e) => e.kind);
  assert.ok(kinds.length >= 5, `only ${kinds.length} changes in half an hour`);
  assert.deepEqual(kinds, eb.filter((e) => e.type === 'weather').map((e) => e.kind));
  for (const k of kinds) assert.ok(KINDS[k]);
  for (const key of ['cloud', 'rain', 'fog', 'wind', 'wet', 'flash']) {
    assert.ok(a[key] >= 0 && a[key] <= 1, `${key} = ${a[key]}`);
  }
});

test('a change rolls in over a minute rather than switching at once', () => {
  const w = new Weather(3, 'clear');
  w.hold = true;
  w.set('storm');
  run(w, 2);
  assert.ok(w.cloud < 0.5 && w.rain < 0.2, `cloud ${w.cloud.toFixed(2)}, rain ${w.rain.toFixed(2)} after 2 s`);
  run(w, 60);
  assert.ok(w.cloud > 0.95 && w.rain > 0.9, `cloud ${w.cloud.toFixed(2)}, rain ${w.rain.toFixed(2)} after a minute`);
});

test('rain soaks the roads, and they dry out slowly once it stops', () => {
  const w = new Weather(3);
  w.hold = true;
  w.set('rain', true);
  w.wet = 0;
  run(w, 40);
  assert.ok(w.wet > 0.9, `only ${w.wet.toFixed(2)} wet after 40 s of rain`);
  assert.ok(w.grip() < 0.75);
  w.set('clear');
  run(w, 30);
  assert.ok(w.wet > 0.5, 'dried out too fast');
  run(w, 150);
  assert.equal(w.wet, 0);
  assert.equal(w.grip(), 1);
});

test('fog and heavy rain cut how far you can see', () => {
  const w = new Weather(3);
  assert.equal(w.visibility(), 1);
  w.set('fog', true);
  assert.ok(w.visibility() < 0.65);
  w.set('storm', true);
  assert.ok(w.visibility() < 0.85);
});

test('storms throw lightning around you, each flash followed by thunder after the right delay', () => {
  const w = new Weather(8);
  w.hold = true;
  w.set('storm', true);
  const focus = { x: 100, z: -40 };
  let flashes = 0;
  const events = [];
  for (let t = 0; t < 120; t += DT) {
    w.update(DT, events, focus);
    if (w.flash > 0.5) flashes++;
  }
  const strikes = events.filter((e) => e.type === 'lightning');
  assert.ok(strikes.length >= 5, `${strikes.length} strikes in two minutes`);
  assert.ok(flashes > 0);
  for (const s of strikes) {
    const d = Math.hypot(s.x - focus.x, s.z - focus.z);
    assert.ok(d > 100 && d < 750, `struck ${d.toFixed(0)} m away`);
    assert.ok(Math.abs(s.delay - d / THUNDER_SPEED) < 1e-9);
  }
  // nothing but rain: no lightning
  const calm = new Weather(8);
  calm.hold = true;
  calm.set('rain', true);
  assert.equal(run(calm, 120).filter((e) => e.type === 'lightning').length, 0);
});

test('a car takes longer to stop, and slides wider through a bend, on a wet road', () => {
  const brake = (grip) => {
    const v = createVehicle('meridian', -500, -450, 0);
    v.vz = 25;
    v.input.brake = 1;
    let t = 0;
    while (v.vz > 0.5 && t < 10) { stepVehicle(v, DT, city, empty, [], grip); t += DT; }
    return v.z + 450;
  };
  const dry = brake(1), wet = brake(0.7);
  assert.ok(wet > dry * 1.08, `stopped in ${dry.toFixed(1)} m dry, ${wet.toFixed(1)} m wet`);
  const corner = (grip) => {
    const v = createVehicle('meridian', -500, -450, 0);
    v.vz = 22;
    Object.assign(v.input, { throttle: 0.6, steer: 1 });
    let slip = 0;
    for (let t = 0; t < 1.5; t += DT) { stepVehicle(v, DT, city, empty, [], grip); slip = Math.max(slip, v.slip); }
    return slip;
  };
  assert.ok(corner(0.7) > corner(1) * 1.15, 'wet tyres should slip more');
});
