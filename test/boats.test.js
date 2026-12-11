import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCity, heightAt } from '../js/citygen.js';
import { CANAL, BRIDGES, WATER_Y, line } from '../js/city.js';
import { World } from '../js/world.js';
import { Traffic } from '../js/traffic.js';
import { Police } from '../js/police.js';
import { MODELS, circleContact } from '../js/physics.js';
import { stepBoat, hullClear, afloat, landNear, underBridge, Harbour, MOORINGS, ROUTES } from '../js/boats.js';

const city = generateCity();
const DT = 1 / 60;
const IDLE = { moveX: 0, moveY: 0, throttle: 0, brake: 0, steer: 0, handbrake: false, sprint: false, jump: false, enter: false };

function drive(world, v, seconds, input = {}) {
  const seen = [];
  for (let t = 0; t < seconds; t += DT) {
    Object.assign(v.input, input);
    world.stepVehicles(DT);
    seen.push(...world.events);
    world.events.length = 0;
  }
  return seen;
}

test('every mooring is on open water, with somewhere to step aboard from', () => {
  const world = new World(city);
  MOORINGS.forEach((s, i) => {
    const v = world.addVehicle(s.model, s.x, s.z, s.h);
    assert.equal(v.y, WATER_Y);
    assert.ok(hullClear(v, s.x, s.z, s.h), `mooring ${i} is aground`);
    // a spot ashore close enough to climb in from (the reach the world uses), clear of walls
    const spot = landNear(city, world.grid, s.x, s.z, 3.6 + v.m.len * 0.35);
    assert.ok(spot, `nowhere to board mooring ${i} from`);
    assert.ok(!world.grid.query(spot.x - 1, spot.z - 1, spot.x + 1, spot.z + 1).some((c) => c.h > spot.g + 0.5 && circleContact(spot.x, spot.z, 0.35, c)));
  });
});

test('the harbour loops run over open water all the way round, with room either side', () => {
  for (const [r, route] of ROUTES.entries()) {
    const pts = route.pts;
    for (let i = 0; i < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
      const len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len, nz = (bx - ax) / len;
      for (let d = 0; d <= len; d += 2) {
        const x = ax + ((bx - ax) * d) / len, z = az + ((bz - az) * d) / len;
        for (const off of [-6, 0, 6]) assert.ok(afloat(x + nx * off, z + nz * off), `route ${r} leg ${i} runs aground at ${x.toFixed(0)}, ${z.toFixed(0)}`);
      }
    }
  }
});

test('a speedboat gets up to speed with its bow up, and never past its top speed', () => {
  const world = new World(city);
  const v = world.addVehicle('tarpon', 0, 700, Math.PI / 2, { driver: 'player' });
  drive(world, v, 3, { throttle: 1 });
  assert.ok(v.speed > 14, `only ${v.speed.toFixed(1)} m/s after 3 s`);
  assert.ok(v.pitch > 0.03, 'the bow should lift');
  drive(world, v, 20, { throttle: 1 });
  assert.ok(v.speed <= MODELS.tarpon.top + 0.01);
  assert.ok(v.speed > MODELS.tarpon.top * 0.85);
  assert.equal(v.y, WATER_Y);
  // let go and it drifts to a stop
  drive(world, v, 30, { throttle: 0 });
  assert.ok(v.speed < 1);
});

test('a jet ski turns tighter than a speedboat, and both slide through the turn', () => {
  const turn = (model) => {
    const world = new World(city);
    const v = world.addVehicle(model, 0, 720, Math.PI / 2, { driver: 'player' });
    drive(world, v, 4, { throttle: 1 });
    const h0 = v.h;
    let slip = 0;
    for (let t = 0; t < 2; t += DT) { Object.assign(v.input, { throttle: 1, steer: 1 }); world.stepVehicles(DT); slip = Math.max(slip, v.slip); }
    return { turned: Math.abs(v.h - h0), slip, roll: v.roll };
  };
  const ski = turn('skipjack'), boat = turn('tarpon');
  assert.ok(ski.turned > boat.turned, `jet ski ${ski.turned.toFixed(2)} rad, boat ${boat.turned.toFixed(2)} rad`);
  assert.ok(boat.slip > 1 && ski.slip > 1);
  assert.ok(boat.roll > 0.05, 'leans into the turn');
});

test('piers and the harbour wall stop a boat, and hitting them fast does damage', () => {
  const world = new World(city);
  // heading west at the side of the ferry pier (x -35 .. -5)
  const v = world.addVehicle('tarpon', 20, 565, -Math.PI / 2, { driver: 'player' });
  const events = drive(world, v, 6, { throttle: 1 });
  assert.ok(v.x > -5, `went through the pier: x = ${v.x.toFixed(1)}`);
  assert.ok(v.health < 100);
  assert.ok(events.some((e) => e.type === 'crash'));
  // and north into the docks' harbour wall
  const w = world.addVehicle('skipjack', 320, 560, Math.PI, { driver: 'player' });
  drive(world, w, 6, { throttle: 1 });
  assert.ok(w.z > 530, `ran up onto the docks: z = ${w.z.toFixed(1)}`);
  assert.ok(hullClear(w, w.x, w.z, w.h));
});

test('the canal bridges are high enough to pass under', () => {
  const world = new World(city);
  const z0 = line(BRIDGES[2]) + 40; // just south of a bridge, heading north
  const v = world.addVehicle('tarpon', (CANAL.x0 + CANAL.x1) / 2, z0, Math.PI, { driver: 'player' });
  let under = false;
  for (let t = 0; t < 8; t += DT) {
    Object.assign(v.input, { throttle: 0.7 });
    world.stepVehicles(DT);
    under ||= underBridge(v.x, v.z);
  }
  assert.ok(under, 'never went under the bridge');
  assert.ok(v.z < line(BRIDGES[2]) - 20, `stuck at z = ${v.z.toFixed(1)}`);
});

test('climb aboard from the pier, and step back off onto it', () => {
  const world = new World(city);
  const s = MOORINGS[0];
  const boat = world.addVehicle(s.model, s.x, s.z, s.h, { parked: true });
  world.spawnPlayer(-6, 560, Math.PI / 2);
  assert.ok(heightAt(city, -6, 560) !== null);
  world.toggleVehicle();
  assert.equal(world.player.vehicle, boat);
  world.update(DT, IDLE, 0);
  world.toggleVehicle();
  const p = world.player;
  assert.equal(p.vehicle, null);
  assert.ok(heightAt(city, p.x, p.z) !== null && !afloat(p.x, p.z), 'should be standing on the pier');
  assert.ok(Math.hypot(p.x - boat.x, p.z - boat.z) < 6);
  assert.ok(!world.events.some((e) => e.type === 'swim'));
});

test('out in the harbour you dive in and swim ashore; far out at sea you stay aboard', () => {
  const world = new World(city);
  const boat = world.addVehicle('tarpon', 300, 640, 0);
  world.spawnPlayer(300, 520, 0);
  world.player.x = 300; world.player.z = 640; world.player.y = WATER_Y;
  boat.driver = 'player'; world.player.vehicle = boat; world.player.hidden = true;
  world.exitVehicle();
  assert.equal(world.player.vehicle, null);
  assert.ok(world.events.some((e) => e.type === 'swim'));
  assert.ok(heightAt(city, world.player.x, world.player.z) !== null);
  const far = world.addVehicle('skipjack', 300, 820, 0);
  far.driver = 'player'; world.player.vehicle = far; world.player.hidden = true;
  world.exitVehicle();
  assert.equal(world.player.vehicle, far, 'nowhere to swim to');
});

test('boats tie up near the player, and the harbour boats work their way round their loops', () => {
  const world = new World(city);
  const harbour = new Harbour(world, 4);
  world.systems.push(harbour);
  world.spawnPlayer(-20, 520, Math.PI); // the ferry terminal
  for (let t = 0; t < 2; t += DT) world.update(DT, IDLE, 0);
  const moored = world.vehicles.filter((v) => v.mooring !== undefined);
  assert.ok(moored.length >= 3, `${moored.length} boats tied up near the piers`);
  const npc = world.vehicles.filter((v) => v.ai?.kind === 'boat');
  assert.equal(npc.length, ROUTES.length);
  const laps = new Map(npc.map((v) => [v, 0]));
  const last = new Map(npc.map((v) => [v, v.ai.i]));
  for (let t = 0; t < 150; t += DT) {
    world.update(DT, IDLE, 0);
    world.events.length = 0;
    for (const v of npc) {
      if (v.ai.i !== last.get(v)) { laps.set(v, laps.get(v) + 1); last.set(v, v.ai.i); }
      assert.ok(afloat(v.x, v.z), 'a harbour boat ran aground');
    }
  }
  for (const v of npc) assert.ok(laps.get(v) >= 3, `${v.m.name} on route ${v.ai.route} only reached ${laps.get(v)} points in 150 s`);
});

test('police cars wait at the quay rather than drive into the harbour after a boat', () => {
  const world = new World(city);
  const traffic = new Traffic(world, 1);
  traffic.target = 0;
  const police = new Police(world, traffic, 3);
  world.systems.push(traffic, police);
  // the player sits in a speedboat just off the docks
  const boat = world.addVehicle('tarpon', 300, 545, Math.PI / 2);
  world.spawnPlayer(300, 525, 0);
  Object.assign(world.player, { x: 300, z: 545, y: WATER_Y, vehicle: boat, hidden: true });
  boat.driver = 'player';
  police.setLevel(2);
  let sunk = 0;
  for (let t = 0; t < 45; t += DT) {
    world.update(DT, IDLE, 0);
    for (const e of world.events) if (e.type === 'splash' || e.type === 'sunk') sunk++;
    world.events.length = 0;
    police.unseen = 0; // keep the chase on
  }
  assert.ok(police.units().length > 0);
  assert.equal(sunk, 0, 'a police car drove into the water');
  for (const v of police.units()) assert.ok(!v.sinking);
});
