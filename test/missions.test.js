import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCity, heightAt } from '../js/citygen.js';
import { onRoad, isWater } from '../js/city.js';
import { World } from '../js/world.js';
import { Director } from '../js/director.js';
import { MISSIONS, MissionRunner, ROAD_TEST, GRAND_PRIX } from '../js/missions.js';
import { KEMP_RUN, CONVOY } from '../js/story/main.js';
import { SUSPECTS, CLUES } from '../js/story/ferryman.js';
import { CAST } from '../js/cast.js';

const city = generateCity();
const xz = (a) => (Array.isArray(a) ? { x: a[0], z: a[1] } : a);

test('race, errand and getaway routes run along roads', () => {
  for (const [x, z] of [...ROAD_TEST, ...GRAND_PRIX, ...KEMP_RUN, ...CONVOY]) assert.ok(onRoad(city, x, z), `(${x}, ${z}) is off the road`);
});

test('every mission start and destination exists, and the story is all on the map', () => {
  const ids = new Set(MISSIONS.map((m) => m.id));
  for (const m of MISSIONS) {
    if (typeof m.start === 'string') assert.ok(city.pois[m.start], m.start);
    else assert.notEqual(heightAt(city, m.start.x, m.start.z), null, `${m.id} starts in the water`);
    for (const n of m.needs || []) assert.ok(ids.has(n), `${m.id} needs ${n}`);
    for (const s of m.steps) {
      if (typeof s.at === 'string') assert.ok(city.pois[s.at], s.at);
      const land = (p, what) => { const q = xz(p); if (q && q.x !== undefined) assert.notEqual(heightAt(city, q.x, q.z), null, `${m.id}: ${what} at (${q.x}, ${q.z}) is in the water`); };
      if (s.type === 'cast') for (const c of s.actors) if (!c.at.vehicle && !c.at.actor) land(c.at, c.id);
      if (s.type === 'gunmen') for (const p of s.spots) land(p, 'a gunman');
      if (s.type === 'examine') for (const c of s.clues) if (!c.at.vehicle) land(c.at, c.id);
      if (s.type === 'runner') for (const p of s.route) land(p, `${s.actor}'s route`);
      if (s.type === 'place') land(s.at, 'the player');
      if (s.type === 'goto' && Array.isArray(s.at) && !s.inVehicle) land(s.at, 'a destination');
      if (s.type === 'spawn' && s.water) assert.equal(heightAt(city, s.at.x, s.at.z), null, `${m.id}: ${s.key} is not on the water`);
      if (s.type === 'getaway' && s.route && MISSIONS && m.steps.find((x) => x.key === s.key && x.water)) {
        for (const [x, z] of s.route) assert.equal(heightAt(city, x, z), null, `${m.id}: the boat route crosses land at (${x}, ${z})`);
      }
      for (const [who] of [...(s.lines || []), ...(s.options || []).flatMap((o) => o.lines || [])]) assert.ok(who === 'ash' || CAST[who], `${m.id}: who is ${who}?`);
    }
    for (const [who] of m.intro || []) assert.ok(who === 'ash' || CAST[who], `${m.id}: who is ${who}?`);
  }
  assert.equal(SUSPECTS.filter((s) => s.yes).length, 1);
  assert.ok(isWater === undefined || typeof isWater === 'function');
});

// A stand-in for the game: the real world and director, with the player moved by hand.
function stage() {
  const world = new World(city);
  world.spawnPlayer(city.pois.ferry.x, city.pois.ferry.z, 0);
  const director = new Director(world);
  let heat = 0;
  const log = [];
  const starter = world.addVehicle('corso', -10, 540, 0, {});
  const ctx = {
    director, log, starter,
    player: () => world.player,
    point: (id, road) => (typeof id === 'object' ? id : road ? city.pois[id].road : city.pois[id]),
    banner: (a, b) => log.push(`banner:${a}:${b}`), say() {}, objective() {}, markers() {}, timer() {}, checkpoint() {}, notice() {},
    reward: (c) => log.push(`reward:${c}`), completed: (m) => log.push(`done:${m.id}`), endRace() {},
    releaseVehicle: (v) => { if (v !== world.player.vehicle) world.removeVehicle(v); },
    spawnVehicle: (model, x, z, h) => world.addVehicle(model, x, z, h, { mission: true }),
    setHeat: (l) => { heat = l; }, heat: () => heat, clearHeat: () => { heat = 0; },
    namedVehicle: (k) => (k === 'starter' ? starter : null),
    startRace() {}, racePlace: () => 1, raceFinishedBy: () => 0, startFollow() {}, followArrived: () => true,
    news: (id) => director.news.push(id),
    give: (w) => log.push(`give:${w}`),
    place: (x, z, h) => { Object.assign(world.player, { x, z, h, vehicle: null }); },
    setTime: (hour) => { if (hour != null) world.tod = hour; },
    startGetaway: (v, pts) => { v.ai = { kind: v.m.boat ? 'boat' : 'scripted', pts, i: 0 }; },
    getawayDone: (v) => !!v.ai?.arrived,
  };
  return { world, director, ctx, run: new MissionRunner(ctx) };
}

// Play the step that is running the way a player would, then let the story move on.
function act({ world, director: d, run, ctx }, choices) {
  const a = run.active, s = a.m.steps[a.step], p = world.player;
  const go = (q) => { p.x = q.x; p.z = q.z; if (p.vehicle) { p.vehicle.x = q.x; p.vehicle.z = q.z; } };
  switch (s.type) {
    case 'useVehicle': p.vehicle = a.vehicles[s.key] || ctx.namedVehicle(s.key); break;
    case 'leaveVehicle': p.vehicle = null; break;
    case 'goto': if (s.inVehicle && s.inVehicle !== true) p.vehicle = a.vehicles[s.inVehicle]; if (s.onFoot) p.vehicle = null; go(run.at(s.at, !!s.inVehicle)); break;
    case 'loseHeat': ctx.clearHeat(); break;
    case 'checkpoints': case 'race': go({ x: s.points[a.state.k][0], z: s.points[a.state.k][1] }); break;
    case 'scene': d.skip(); break;
    case 'choice': if (d.pending) d.answer(choices[s.id] ?? s.options[0].id); else d.skip(); break;
    case 'board': assert.equal(d.accuse('vic').ok, false); assert.equal(d.accuse('silas').ok, true); break;
    case 'fight': for (const o of d.hostiles) if (o.group === s.group && !o.dead) { o.health = 0; o.dead = true; } break;
    case 'examine': { const c = d.clues.find((x) => !x.done); if (c) { go(c); assert.equal(d.clueNear(p.x, p.z), c); d.examine(c); } else d.skip(); break; }
    case 'runner': { const r = d.actor(s.actor); p.vehicle = null; go({ x: r.x + 1, z: r.z }); break; }
    case 'getaway': { const v = a.vehicles[s.key]; if (s.catch) go({ x: v.x + 4, z: v.z }); else if (s.arrive) v.ai.arrived = true; else v.health = v.m.air ? 0 : 10; break; }
    case 'destroy': a.vehicles[s.key].health = 0; break;
    default: break;
  }
}

function playMission(st, id, choices = {}) {
  const m = MISSIONS.find((x) => x.id === id);
  const start = st.ctx.point(m.start);
  Object.assign(st.world.player, { x: start.x, z: start.z, vehicle: null });
  assert.equal(st.run.startable(start.x, start.z)?.id, id, `${id} can't be started`);
  st.run.start(m);
  for (let k = 0; k < 6000 && st.run.active; k++) {
    act(st, choices);
    st.director.update(0.1);
    st.run.update(0.1);
    // nobody gets hurt in this test
    st.world.player.health = 100;
    for (const a of st.director.actors.values()) a.health = Math.max(a.health, 100);
  }
  assert.ok(st.run.done.has(id), `${id} didn't finish: ${st.ctx.log.filter((l) => l.startsWith('banner')).slice(-2).join(' | ')} at step ${st.run.active?.step} (${st.run.active?.m.steps[st.run.active.step]?.type})`);
}

test('the whole main story and the Ferryman case play through, both ways', () => {
  for (const choices of [{ mo: 'forgive', end: 'arrest' }, { mo: 'cut', end: 'tide' }]) {
    const st = stage();
    for (const m of MISSIONS) playMission(st, m.id, choices);
    assert.equal(st.director.flags.mo, choices.mo);
    assert.equal(st.director.flags.end, choices.end);
    assert.equal(st.director.flags.misses, 1);
    for (const id of ['token', 'boots', 'stub', 'paint', 'initials', 'letter', 'postmark', 'wreck', 'found']) assert.ok(st.director.flags.clues.includes(id), id);
    for (const id of st.director.flags.clues) if (!['token2', 'receipt', 'emptybox', 'phone', 'bed', 'token3', 'mud'].includes(id)) assert.ok(CLUES[id], `no board text for ${id}`);
    assert.ok(st.director.news.includes('ending') && st.director.news.includes('caught'));
    // everyone the story brought on has gone again
    assert.equal(st.world.peds.filter((q) => q.actor || (q.gang && !q.dead)).length, 0);
  }
});

test('a job fails when the timer runs out or the car is wrecked', () => {
  const st = stage(), run = st.run;
  run.done.add('homecoming');
  run.start(MISSIONS.find((m) => m.id === 'roadtest'));
  st.world.player.vehicle = run.vehicle('vireo'); run.update(0.1);
  for (let t = 0; t < 160 && run.active; t += 0.5) run.update(0.5);
  assert.equal(run.active, null);
  assert.ok(!run.done.has('roadtest'));

  run.start(MISSIONS.find((m) => m.id === 'roadtest'));
  run.vehicle('vireo').health = 0;
  run.update(0.1);
  assert.equal(run.active, null);
  assert.ok(st.ctx.log.some((l) => l.startsWith('banner:Job failed')));
});

test('if Bea dies defending the garage, the job fails', () => {
  const st = stage(), run = st.run;
  for (const id of ['homecoming', 'roadtest', 'spareparts', 'delivery', 'grandprix', 'tail']) run.done.add(id);
  const g = city.pois.garage;
  Object.assign(st.world.player, { x: g.x, z: g.z });
  run.start(run.startable(g.x, g.z));
  for (let k = 0; k < 40; k++) { st.director.update(0.1); run.update(0.1); }
  const bea = st.director.actor('bea');
  assert.ok(bea);
  bea.health = 0; bea.dead = true;
  run.update(0.1);
  assert.equal(run.active, null);
  assert.ok(st.ctx.log.some((l) => l.includes('Bea is dead')));
  assert.equal(st.world.peds.filter((q) => q.actor).length, 0, 'the cast leaves with the job');
});

test("Halloran's men close in and shoot, and stay down when badly hurt", () => {
  const world = new World(city);
  world.spawnPlayer(-354, 112, 0);
  const d = new Director(world);
  const [o] = d.gunmen('x', [[-318, 108]], { weapon: 'pistol', alert: true });
  for (let k = 0; k < 600 && world.player.health === 100; k++) d.update(1 / 60);
  assert.ok(world.player.health < 100, 'they hit you sooner or later');
  assert.ok(world.events.some((e) => e.type === 'shot' && e.by === o));
  assert.equal(d.left('x'), 1);
  o.health = 20; o.down = 1; o.downTime = 3;
  d.update(1 / 60);
  assert.ok(o.out);
  assert.equal(d.left('x'), 0);
});

test('a cut scene frames whoever is speaking, and keeps to one side of them', () => {
  const world = new World(city);
  world.spawnPlayer(-354, 112, 0);
  const d = new Director(world);
  d.cast('bea', -354, 115, { face: 'player' });
  d.play([['bea', 'One.'], ['ash', 'Two.'], ['bea', 'Three, a longer line to read.', 'close']]);
  const sides = [];
  for (let k = 0; k < 3; k++) {
    const { eye, at } = d.shot;
    assert.ok(Math.hypot(eye.x - at.x, eye.z - at.z) < 5, 'a close shot');
    // which side of the line between the two of them the camera is on
    sides.push(Math.sign((eye.x - -354) * (115 - 112) - (eye.z - 112) * 0));
    d.skip(); d.update(0.3); d.skip();
  }
  assert.equal(new Set(sides).size, 1);
  assert.equal(d.scene, null);
});
