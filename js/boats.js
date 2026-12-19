// Boats: the Tarpon speedboat and the Skipjack jet ski. They sit at the waterline, push
// themselves along with a propeller (or a jet), slide a little through turns and lift their bows
// as they get up to speed. Land is a wall: the harbour edge, the piers and the canal banks stop
// them; the canal bridges are high enough to pass under.
// The Harbour system keeps boats tied up at the moorings near the player and sends a few out on
// loops round the harbour and up the canal. Pure logic: no rendering here.
import { clamp, forwardOf, rightOf, wrapAngle, mulberry32 } from './util.js';
import { LAND, CANAL, WATER_Y, isWater } from './city.js';
import { heightAt } from './citygen.js';
import { circleContact } from './physics.js';

// how far out to sea a boat may go before the current turns it back
export const SEA = { x0: LAND.x0 - 300, x1: LAND.x1 + 300, z0: LAND.z0 - 300, z1: LAND.z1 + 300 };

// Open water, counting the stretch of canal under each bridge.
export function afloat(x, z) {
  return (x > CANAL.x0 && x < CANAL.x1) || isWater(x, z);
}

// Is a boat's whole outline (bow, stern, both sides, and the corners) on open water?
export function hullClear(v, x, z, h) {
  const f = forwardOf(h), rt = rightOf(h), hl = v.m.len * 0.5, hw = v.m.wid * 0.5;
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.8], [0.7, -0.8], [-0.9, 0.9], [-0.9, -0.9]]) {
    if (!afloat(x + f.x * hl * a + rt.x * hw * b, z + f.z * hl * a + rt.z * hw * b)) return false;
  }
  return true;
}

// Under one of the canal bridges (the camera keeps below the deck there).
export function underBridge(x, z) { return x > CANAL.x0 && x < CANAL.x1 && !isWater(x, z); }

// Advance one boat. `sea` (0..1) is how rough the water is: it rocks the boat about.
export function stepBoat(v, dt, events = [], sea = 0) {
  const m = v.m, inp = v.input;
  if (v.wrecked || v.sinking) {
    // a burnt-out boat goes down by the stern and settles on the bottom
    v.sinking = (v.sinking || 0) + dt;
    v.vx *= Math.exp(-1.5 * dt); v.vz *= Math.exp(-1.5 * dt);
    v.x += v.vx * dt; v.z += v.vz * dt;
    v.y = Math.max(WATER_Y - 3.2, v.y - dt * 0.5);
    v.pitch += (0.35 - v.pitch) * Math.min(1, dt);
    v.speed = Math.hypot(v.vx, v.vz);
    return events;
  }
  const f = forwardOf(v.h), rt = rightOf(v.h);
  let vl = v.vx * f.x + v.vz * f.z;
  let vs = v.vx * rt.x + v.vz * rt.z;
  const dead = v.health <= 0;
  v.steer += clamp(inp.steer - v.steer, -dt * 4, dt * 4);
  const thr = dead ? 0 : inp.throttle, brk = dead ? 0 : inp.brake;
  if (thr > 0) {
    if (vl < -0.5) vl += m.accel * 1.2 * thr * dt;
    else vl += m.accel * thr * Math.max(0, 1 - (vl / m.top) ** 2) * dt;
  }
  if (brk > 0) {
    // throttle back hard, then go astern
    if (vl > 0.5) vl -= m.accel * 0.8 * brk * dt;
    else vl -= m.accel * 0.45 * brk * Math.max(0, 1 - (-vl / (m.top * 0.25)) ** 2) * dt;
  }
  const idle = thr === 0 && brk === 0 ? 0.9 : 0;
  vl -= Math.sign(vl) * Math.min(Math.abs(vl), (0.35 + idle + 0.0016 * vl * vl) * dt);
  // the rudder (or the jet) needs water flowing past it; a jet ski can still swing round slowly
  const bite = clamp(Math.abs(vl) / 7, m.idleTurn ?? 0.15, 1) * (vl < -0.3 ? -1 : 1);
  const yaw = -v.steer * m.steer * bite / (1 + Math.max(0, vl - 16) * 0.025);
  // water lets a hull slide sideways much more than tyres let a car
  vs *= Math.exp(-m.grip * dt);
  v.slip = Math.abs(vs);
  const h = v.h + (yaw + v.spin) * dt;
  v.spin *= Math.exp(-3 * dt);
  // swinging round against a bank: the stern can't go through it either
  if (hullClear(v, v.x, v.z, h) || !hullClear(v, v.x, v.z, v.h)) v.h = h;
  else v.spin = 0;
  // the velocity keeps the old heading's frame: after a turn, part of it is sideways, and the
  // water bleeds that off over the next moments (that's the slide)
  v.vx = f.x * vl + rt.x * vs;
  v.vz = f.z * vl + rt.z * vs;
  move(v, dt, events);
  // the current pushes back anyone heading out to the open sea
  if (v.x < SEA.x0) v.vx = Math.max(v.vx, 3); else if (v.x > SEA.x1) v.vx = Math.min(v.vx, -3);
  if (v.z < SEA.z0) v.vz = Math.max(v.vz, 3); else if (v.z > SEA.z1) v.vz = Math.min(v.vz, -3);
  v.y = WATER_Y;
  v.speed = Math.hypot(v.vx, v.vz);
  v.wheelSpin += (thr * 14 + Math.abs(vl) * 0.6) * dt; // the propeller
  // the bow rises as the hull climbs onto the plane, then settles a little at speed
  const k = clamp(vl / m.top, 0, 1);
  const bow = Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5) * 0.1 - k * 0.03 + thr * 0.025 - (brk > 0 && vl > 1 ? 0.03 : 0);
  // rough water slaps the hull about, more the faster you go
  v.chop = (v.chop || 0) + dt * (2 + v.speed * 0.25);
  const slap = sea * (0.012 + v.speed * 0.0018) * Math.sin(v.chop * 3.1) * Math.sin(v.chop * 1.3);
  v.pitch += (bow + slap - v.pitch) * Math.min(1, dt * 3);
  // lean into the turn, as a planing hull does
  const lean = clamp(v.steer * m.lean * clamp(vl / 10, 0, 1), -0.3, 0.3) + sea * 0.03 * Math.sin(v.chop * 0.9);
  v.roll += (lean - v.roll) * Math.min(1, dt * 4);
  return events;
}

// Move along the velocity, stopping at banks and piers and sliding along them.
function move(v, dt, events) {
  const nx = v.x + v.vx * dt, nz = v.z + v.vz * dt;
  if (hullClear(v, nx, nz, v.h)) { v.x = nx; v.z = nz; return; }
  if (!hullClear(v, v.x, v.z, v.h)) {
    // already touching (pushed by another boat): only allow moves that keep the middle afloat
    if (afloat(nx, nz)) { v.x = nx; v.z = nz; }
    else { v.vx *= -0.3; v.vz *= -0.3; }
    return;
  }
  // the speed into the bank is what hurts; sliding along it doesn't
  let impact;
  if (hullClear(v, nx, v.z, v.h)) { impact = Math.abs(v.vz); v.x = nx; v.vz *= -0.2; }
  else if (hullClear(v, v.x, nz, v.h)) { impact = Math.abs(v.vx); v.z = nz; v.vx *= -0.2; }
  else { impact = Math.hypot(v.vx, v.vz); v.vx *= -0.25; v.vz *= -0.25; }
  if (impact > 3) {
    v.health -= ((impact - 3) * 2) / v.m.tough;
    events.push({ type: 'crash', v, impact, x: v.x, z: v.z });
  }
}

// Somewhere to step ashore from a boat at (x, z): the nearest dry, unobstructed spot within reach.
export function landNear(city, grid, x, z, reach = 7.5) {
  for (let r = 1.5; r <= reach; r += 0.75) {
    let best = null, bd = Infinity;
    for (let a = 0; a < 24; a++) {
      const px = x + Math.sin((a / 24) * Math.PI * 2) * r, pz = z + Math.cos((a / 24) * Math.PI * 2) * r;
      const g = heightAt(city, px, pz);
      if (g === null || afloat(px, pz)) continue;
      const blocked = grid.query(px - 0.5, pz - 0.5, px + 0.5, pz + 0.5).some((c) => !c.broken && c.h > g + 0.5 && circleContact(px, pz, 0.35, c));
      if (blocked) continue;
      const d = Math.hypot(px - x, pz - z);
      if (d < bd) { bd = d; best = { x: px, z: pz, g }; }
    }
    if (best) return best;
  }
  return null;
}

// Where boats are tied up: alongside the piers, on the canal banks, off the beach and the docks.
export const MOORINGS = [
  { x: -1.5, z: 560, h: Math.PI, model: 'tarpon', color: 0xf4f1ea },   // the ferry pier
  { x: -178.5, z: 590, h: Math.PI, model: 'skipjack', color: 0xf2c230 },
  { x: 128.5, z: 610, h: Math.PI, model: 'tarpon', color: 0x1f4e8c },
  { x: 91.5, z: 575, h: Math.PI, model: 'skipjack', color: 0xd8432f },
  { x: CANAL.x0 + 3, z: -330, h: 0, model: 'tarpon', color: 0x3c6e71 },  // canal, west bank
  { x: CANAL.x1 - 3, z: 260, h: Math.PI, model: 'skipjack', color: 0x2a8f8a }, // canal, east bank
  { x: LAND.x1 + 3.8, z: -80, h: Math.PI / 2, model: 'skipjack', color: 0xe0703a }, // off the beach
  { x: LAND.x1 + 3.8, z: 300, h: Math.PI / 2, model: 'skipjack', color: 0xf4f4f4 },
  { x: 320, z: LAND.z1 + 4, h: Math.PI / 2, model: 'tarpon', color: 0x9c1f24 }, // off the docks
];

// Loops the harbour boats run: round the harbour beyond the piers, and up and down the canal.
export const ROUTES = [
  { model: 'tarpon', color: 0xf4f4f4, pts: [[-380, 690], [480, 720], [565, 610], [300, 565], [160, 668], [-200, 668]] },
  { model: 'tarpon', color: 0x23395b, pts: [[262, 590], [262, -590], [300, -640], [200, -640], [238, -590], [238, 590], [200, 640], [300, 640]] },
  { model: 'skipjack', color: 0xf2c230, pts: [[-320, 770], [320, 790], [430, 755], [-260, 745]] },
];

export class Harbour {
  constructor(world, seed = 31) {
    this.world = world;
    this.r = mulberry32(seed);
    this.timer = 0;
    this.traffic = true; // send boats out on the routes
    this.reach = 230;    // moored boats appear within this distance of the player
  }

  boats() { return this.world.vehicles.filter((v) => v.m.boat); }

  update(dt) {
    this.timer -= dt;
    if (this.timer <= 0) { this.timer = 1; this.stream(); }
    for (const v of this.world.vehicles) if (v.ai?.kind === 'boat') this.drive(v, dt);
  }

  stream() {
    const w = this.world, p = w.player;
    MOORINGS.forEach((s, i) => {
      if (Math.abs(s.x - p.x) > this.reach || Math.abs(s.z - p.z) > this.reach) return;
      if (w.vehicles.some((v) => v.mooring === i)) return;
      w.addVehicle(s.model, s.x, s.z, s.h, { color: s.color, parked: true, mooring: i });
    });
    if (!this.traffic) return;
    ROUTES.forEach((rt, i) => {
      if (w.vehicles.some((v) => v.ai?.kind === 'boat' && v.ai.route === i)) return;
      // start where the player can't see it appear: the point on the loop furthest away
      let best = 0, bd = -1;
      rt.pts.forEach(([x, z], k) => { const d = Math.hypot(x - p.x, z - p.z); if (d > bd) { bd = d; best = k; } });
      if (bd < 150) return;
      const [x, z] = rt.pts[best], [nx, nz] = rt.pts[(best + 1) % rt.pts.length];
      const v = w.addVehicle(rt.model, x, z, Math.atan2(nx - x, nz - z), { color: rt.color, driver: 'npc' });
      v.ai = { kind: 'boat', route: i, i: (best + 1) % rt.pts.length, cruise: 0.5 + this.r() * 0.2, stuck: 0, reverse: 0 };
    });
  }

  // Steer for the next point on the loop; ease off for sharp turns and anything in the way.
  drive(v, dt) {
    const ai = v.ai, w = this.world;
    if (v.wrecked || v.health <= 0 || v.sinking) { v.ai = null; v.driver = null; return; }
    // a story boat runs its own route once, and pulls up at the end of it
    if (ai.arrived) { v.input.throttle = 0; v.input.brake = v.speed > 0.5 ? 0.6 : 0; v.input.steer = 0; return; }
    const pts = ai.pts ?? ROUTES[ai.route].pts;
    let [tx, tz] = pts[ai.i];
    const last = ai.once && ai.i === pts.length - 1;
    if (Math.hypot(tx - v.x, tz - v.z) < (last ? 7 : 22)) {
      if (last) { ai.arrived = true; return; }
      ai.i = (ai.i + 1) % pts.length; [tx, tz] = pts[ai.i];
    }
    const err = wrapAngle(Math.atan2(tx - v.x, tz - v.z) - v.h);
    if (ai.reverse > 0) {
      ai.reverse -= dt;
      v.input.throttle = 0; v.input.brake = 1; v.input.steer = -Math.sign(err || 1);
      return;
    }
    v.input.steer = clamp(-err * 1.8, -1, 1);
    let thr = ai.cruise * (1 - Math.min(0.6, Math.abs(err) * 0.5));
    const f = forwardOf(v.h);
    for (const o of w.vehicles) {
      if (o === v || !o.m.boat) continue;
      const dx = o.x - v.x, dz = o.z - v.z, d = Math.hypot(dx, dz);
      if (d < 26 && (dx * f.x + dz * f.z) / (d || 1) > 0.6) thr = Math.min(thr, d < 12 ? 0 : 0.2);
    }
    v.input.throttle = thr;
    v.input.brake = thr === 0 && v.speed > 2 ? 0.5 : 0;
    v.input.handbrake = false;
    if (v.speed < 0.8 && thr > 0.15) ai.stuck += dt; else ai.stuck = Math.max(0, ai.stuck - dt);
    if (ai.stuck > 3) { ai.stuck = 0; ai.reverse = 2; }
  }
}
