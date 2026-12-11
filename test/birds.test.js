import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCity } from '../js/citygen.js';
import { WATER_Y } from '../js/city.js';
import { World } from '../js/world.js';
import { Birds, FLOCKS } from '../js/birds.js';
import { Weather } from '../js/weather.js';
import { floorAt } from '../js/aircraft.js';

const city = generateCity();
const DT = 1 / 60;

function setup(px = 0, pz = 0) {
  const world = new World(city);
  world.tod = 12;
  world.daySpeed = 0;
  const birds = new Birds(world, 7);
  world.spawnPlayer(px, pz, 0);
  return { world, birds };
}

function run(world, birds, seconds, each = null) {
  for (let t = 0; t < seconds; t += DT) {
    world.time += DT;
    birds.update(DT);
    each?.();
    world.events.length = 0;
  }
}

test('birds keep to their own patch of sky, and sit on something solid (or float)', () => {
  const { world, birds } = setup(-400, -400);
  assert.equal(birds.list.length, FLOCKS.reduce((n, F) => n + F.n, 0));
  let flew = 0, sat = 0;
  run(world, birds, 240, () => {
    for (const b of birds.list) {
      const F = FLOCKS[b.flock];
      assert.ok(Math.hypot(b.x - F.x, b.z - F.z) < F.r + 45, `a ${b.kind} wandered off`);
      if (b.state === 'sit') {
        sat++;
        const g = floorAt(city, world.grid, b.x, b.z);
        if (g === null) assert.ok(Math.abs(b.y - WATER_Y) < 0.2, 'sitting in mid-air over the water');
        else assert.ok(Math.abs(b.y - g) < 0.05, 'sitting in mid-air');
      } else {
        flew++;
        const g = floorAt(city, world.grid, b.x, b.z) ?? WATER_Y;
        assert.ok(b.y > g - 0.3, `a ${b.kind} flew into the ground`);
      }
    }
  });
  assert.ok(flew > 0 && sat > 0, 'some should be flying and some sitting');
});

test('walk up to a pigeon and it flies off, taking its neighbours with it', () => {
  const { world, birds } = setup(-400, -400);
  const b = birds.list.find((o) => o.kind === 'pigeon' && o.state === 'sit');
  assert.ok(b);
  b.t = 1000; // in no hurry to go by itself
  const p = world.player;
  Object.assign(p, { x: b.x + 4, z: b.z, y: b.y, speed: 3 });
  run(world, birds, 0.5);
  assert.notEqual(b.state, 'sit');
  run(world, birds, 2);
  assert.ok(b.y > p.y + 2, 'should be up in the air');
});

test('a gunshot sends the birds sitting nearby into the air', () => {
  const { world, birds } = setup(-400, -400);
  const gulls = birds.list.filter((o) => o.kind === 'gull' && o.flock === 0);
  for (const g of gulls) birds.settle(g, true);
  const F = FLOCKS[0];
  birds.scare(F.x, F.z, 200);
  assert.ok(gulls.every((g) => g.state === 'rise'));
  run(world, birds, 4);
  assert.ok(gulls.every((g) => g.y > 3));
});

test('at night, and in heavy rain, they settle down and stay down', () => {
  for (const make of [(w) => { w.tod = 23; }, (w) => { w.weather = new Weather(1); w.weather.set('storm', true); }]) {
    const { world, birds } = setup(-400, -400);
    make(world);
    run(world, birds, 40);
    const up = birds.list.filter((b) => b.state !== 'sit').length;
    assert.ok(up <= 2, `${up} still in the air`);
    run(world, birds, 60);
    assert.ok(birds.list.filter((b) => b.state !== 'sit').length <= 2);
  }
});
