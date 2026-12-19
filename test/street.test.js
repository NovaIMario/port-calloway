import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCity } from '../js/citygen.js';
import { World } from '../js/world.js';
import { Peds } from '../js/peds.js';
import { Chatter } from '../js/chatter.js';
import { Encounters } from '../js/encounters.js';

const city = generateCity();
const DT = 1 / 60;
const IDLE = { moveX: 0, moveY: 0, throttle: 0, brake: 0, steer: 0, handbrake: false, sprint: false, jump: false, enter: false };

function street() {
  const world = new World(city);
  world.spawnPlayer(-354, 108, 0);
  const peds = new Peds(world);
  world.systems.push(peds);
  return { world, peds };
}

test('say hello and the person in front of you stops, turns and answers', () => {
  const { world, peds } = street();
  const pl = world.player;
  const p = peds.make(pl.x, pl.z + 2, {});
  p.state = 'walk';
  const ch = new Chatter(world, peds);
  assert.equal(ch.target(), p);
  const said = ch.talk('greet');
  assert.equal(said.length, 2);
  assert.equal(said[0].who, 'You');
  assert.equal(p.state, 'chat');
  for (let t = 0; t < 0.5; t += DT) world.update(DT, IDLE, 0);
  assert.ok(Math.abs(Math.atan2(pl.x - p.x, pl.z - p.z) - p.h) < 0.3, 'they turn to face you');
  // not again straight away
  assert.equal(ch.talk('greet'), null);
  // nobody behind you
  pl.h = Math.PI; ch.wait = 0;
  assert.equal(ch.target(), null);
});

test('keep winding someone up and sooner or later they swing for you', () => {
  const { world, peds } = street();
  const pl = world.player;
  const p = peds.make(pl.x, pl.z + 2, { seed: 0.5 });
  const ch = new Chatter(world, peds);
  for (let k = 0; k < 3 && p.state !== 'fight' && p.state !== 'flee'; k++) { p.state = 'walk'; ch.wait = 0; ch.talk('taunt'); }
  assert.ok(p.state === 'fight' || p.state === 'flee', p.state);
});

test('point a gun at someone while talking to them and they run', () => {
  const { world, peds } = street();
  const pl = world.player;
  pl.arms.pistol = { mag: 12, ammo: 24 }; pl.weapon = 'pistol'; pl.aiming = true;
  const p = peds.make(pl.x, pl.z + 2, {});
  p.state = 'walk';
  new Chatter(world, peds).talk('greet');
  assert.equal(p.state, 'flee');
});

test('a bag snatch: catch the thief and the owner pays up; let them go and they are gone', () => {
  for (const catchThem of [true, false]) {
    const { world, peds } = street();
    const pl = world.player;
    const v = peds.make(pl.x + 25, pl.z, {});
    v.state = 'walk';
    const enc = new Encounters(world, peds);
    enc.start('snatch');
    const e = enc.now;
    assert.ok(e && e.thief.thief && e.victim === v);
    assert.equal(v.state, 'held');
    const cash = pl.cash;
    let t = 0;
    for (; t < 70 && enc.now; t += DT) {
      if (catchThem && t > 1) { pl.x = e.thief.x - 0.8; pl.z = e.thief.z; }
      world.update(DT, IDLE, 0);
      enc.update(DT, true);
      world.events.length = 0;
      for (const o of enc.out.splice(0)) if (o.reward) pl.cash += o.reward;
    }
    assert.equal(enc.now, null);
    if (catchThem) { assert.ok(pl.cash > cash, 'a reward'); assert.ok(e.thief.down > 0); }
    else assert.equal(pl.cash, cash);
    assert.notEqual(v.state, 'held');
  }
});

test('a mugger waits until you come near, then runs', () => {
  const { world, peds } = street();
  const pl = world.player;
  const v = peds.make(pl.x + 30, pl.z, {});
  v.state = 'walk';
  const enc = new Encounters(world, peds);
  enc.start('mug');
  const th = enc.now.thief;
  for (let t = 0; t < 1; t += DT) { world.update(DT, IDLE, 0); enc.update(DT, true); }
  assert.equal(enc.now.running, false);
  pl.x = th.x - 8; pl.z = th.z;
  for (let t = 0; t < 1; t += DT) { world.update(DT, IDLE, 0); enc.update(DT, true); }
  assert.equal(enc.now.running, true);
  assert.equal(th.state, 'flee');
});
