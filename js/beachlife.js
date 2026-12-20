// Calloway Beach's people: sunbathers on the towels and loungers (on their backs, face down or
// sitting up), a lifeguard at each tower, a game of volleyball over the net and a few joggers
// along the waterline. They only come out on a fair day: fewer under cloud, none in the rain or
// after dark, and they walk off up the sand when it turns. They don't think: each lies, sits or
// plays where it was put. Scare them (a gun, a blast, a car on the sand) and they get up and are
// handed to the pedestrians (peds.js), who run. Pure logic: no rendering here.
import { CURB, LAND, HALF_ROAD, SIDEWALK, N, line } from './city.js';
import { heightAt } from './citygen.js';
import { mulberry32, smoothstep, pick, forwardOf, rightOf, wrapAngle } from './util.js';
import { SKIN, HAIR } from './looks.js';

export const SAND_X0 = line(N) + HALF_ROAD + SIDEWALK; // where the promenade meets the sand
export const SWIMWEAR = [0xe63946, 0xf4a261, 0x2a9d8f, 0x457b9d, 0xffb703, 0x06d6a0, 0x8338ec, 0xff5d8f, 0x1d3557, 0xfb8500];
export const NET_TOP = CURB + 2.4;
// the volleyball: seconds a flight, how high it is hit from and how high it goes
export const RALLY = { flight: 1.45, reach: CURB + 2.05, peak: CURB + 4.6 };
// the joggers: their pace, and the stretches of wet sand they run up and down
export const JOG = { speed: 3.4, x: LAND.x1 - 3.2, lanes: [[LAND.z0 + 70, 90], [-320, 100], [245, LAND.z1 - 40]] };
const COME_BACK = 150; // seconds before someone who ran off is replaced (out of your sight)

// A point of a beach item in its own frame (u across, w along), as render/beach.js puts things.
export const itemPoint = (b, u, w) => ({ x: b.x + Math.cos(b.h) * u + Math.sin(b.h) * w, z: b.z - Math.sin(b.h) * u + Math.cos(b.h) * w });
// The towel an item has: a towel is its own; an umbrella's lies 1.2 m along from the pole.
export const towelOf = (b) => (b.kind === 'umbrella' ? { x: b.x + Math.sin(b.h) * 1.2, z: b.z + Math.cos(b.h) * 1.2, h: b.h } : b);

// How many of them are out (0..1): from the time of day (hours) and the weather (cloud, rain, fog).
export function beachPresence(tod, wx = null) {
  const day = smoothstep(7, 9, tod) * (1 - smoothstep(18, 20, tod));
  if (!wx) return day;
  const dry = 1 - smoothstep(0.03, 0.2, wx.rain ?? 0);
  const sun = 1 - 0.6 * smoothstep(0.3, 0.85, wx.cloud ?? 0);
  const clear = 1 - 0.7 * smoothstep(0.2, 0.9, wx.fog ?? 0);
  return day * dry * sun * clear;
}

// What they wear: trunks and a bare chest or a swimsuit, mostly, and bare feet; joggers and the
// lifeguards dressed for it. Fields as in docs/CHARACTERS.md; the rest comes from the seed.
function beachLook(r, kind = 'sun') {
  const fem = r() < 0.5, c = pick(r, SWIMWEAR), skin = pick(r, SKIN), seed = r();
  const L = { fem, seed, skin, hair: pick(r, HAIR), height: fem ? 0.91 + 0.08 * r() : 0.96 + 0.09 * r(), sleeves: false, bottom: 'shorts' };
  const u = r(), shade = r();
  if (kind === 'jog') return { ...L, top: fem ? 'vest' : 'tee', shirt: c, trousers: 0x2b3445, shoes: 0xf2f2ef, hat: u < 0.3 ? 'cap' : null, glasses: shade < 0.4 ? 2 : 0 };
  if (kind === 'guard') return { ...L, top: fem ? 'swim' : 'bare', shirt: 0xd62828, trousers: 0xd62828, shoes: skin, hat: u < 0.6 ? 'cap' : null, hatColor: 0xd62828, glasses: 2, age: 0.2 * shade };
  const top = fem ? (u < 0.7 ? 'swim' : 'tee') : u < 0.65 ? 'bare' : 'tee';
  return { ...L, top, shirt: top === 'tee' ? pick(r, SWIMWEAR) : c, trousers: c, shoes: skin, hat: shade < 0.12 ? 'cap' : null, glasses: shade > 0.62 ? 2 : 0 };
}

// is anything laid out on the sand (a towel, a lounger, an umbrella's pole) within r of (x, z)?
function crowded(beach, x, z, r) {
  for (const b of beach) {
    if (b.kind !== 'towel' && b.kind !== 'umbrella') continue;
    const T = towelOf(b), L = itemPoint(T, 1.3, 0);
    if (Math.hypot(T.x - x, T.z - z) < r + 0.9 || (b.lounger && Math.hypot(L.x - x, L.z - z) < r + 0.9) || Math.hypot(b.x - x, b.z - z) < r) return true;
  }
  return false;
}

// Who goes where, from city.beach: the same every time for the same beach and seed. Each entry:
// { role, pose, x, y, z, h, k (out when the presence is above it), look, ... }.
export function planBeach(beach, seed = 1907) {
  const r = mulberry32(seed), out = [];
  const add = (s) => { s.phase = r() * 6; out.push(s); return s; };
  for (const b of beach) {
    if (b.kind === 'umbrella' || b.kind === 'towel') {
      const T = towelOf(b);
      if (r() < 0.62) {
        // on the towel: on their back or face down along it, head at the striped end; or sat
        // at that end looking down it
        const u = r(), pose = u < 0.42 ? 'lie' : u < 0.74 ? 'prone' : 'ground';
        const q = itemPoint(T, 0, pose === 'ground' ? 0.3 : 0);
        add({ role: 'towel', pose, x: q.x, y: CURB + 0.03, z: q.z, h: wrapAngle(pose === 'prone' ? T.h : T.h + Math.PI), headYaw: pose === 'prone' ? (r() - 0.5) * 1.8 : 0, k: r(), look: beachLook(r) });
      }
      if (b.lounger && r() < 0.6) { // back against the lounger's raised end, feet down the seat
        const q = itemPoint(T, 1.3, 0.4);
        add({ role: 'lounger', pose: 'recline', x: q.x, y: CURB + 0.38, z: q.z, h: wrapAngle(T.h + Math.PI), k: r(), look: beachLook(r) });
      }
    } else if (b.kind === 'tower') {
      // the sea is to +x: stood on the sand in front, if there's room clear of the towels, or sat
      // on the platform's edge, legs over the side
      const look = beachLook(r, 'guard'), sit = r() < 0.5, dz = (r() - 0.5) * 1.6, turn = (r() - 0.5) * 0.5, how = r() < 0.5 ? 'crossed' : 'hips';
      const spot = sit ? null : [dz, dz + 2, dz - 2, dz + 4, dz - 4].find((d) => !crowded(beach, b.x + 2.4, b.z + d, 1.8));
      if (spot === null || spot === undefined) add({ role: 'guard', pose: 'sit', x: b.x + 1.35, y: CURB + 2.35 - 0.45 * look.height, z: b.z + dz * 0.5, h: Math.PI / 2, k: 0.01, look });
      else add({ role: 'guard', pose: how, x: b.x + 2.4, y: CURB, z: b.z + spot, h: Math.PI / 2 + turn, k: 0.01, look });
    } else if (b.kind === 'net') { // two a side, in the order the ball goes round: A, B, A, B
      const k = 0.3;
      for (const [dx, dz] of [[-2.2, -4.1], [2.0, 4.3], [2.3, -4.6], [-2.4, 4.0]]) {
        add({ role: 'volley', pose: null, x: b.x + dx + (r() - 0.5) * 0.4, y: CURB, z: b.z + dz, h: dz < 0 ? 0 : Math.PI, k, net: b, look: beachLook(r) });
      }
    }
  }
  JOG.lanes.forEach(([z0, z1], i) => add({ role: 'jog', pose: null, x: JOG.x + (r() - 0.5) * 1.2, y: CURB, z: z0, h: 0, z0, z1, k: 0.3 + 0.2 * i, look: beachLook(r, 'jog') }));
  return out;
}

// The volleyball at time t: players are the four in the order the ball goes round. It flies from
// one's raised hands over the net to the next's. Writes and returns { x, y, z, from, to, u }.
export function rallyAt(t, players, out = {}) {
  const k = t / RALLY.flight, i = Math.floor(k), u = k - i;
  const from = ((i % 4) + 4) % 4, to = (from + 1) % 4;
  const a = handsOf(players[from]), b = handsOf(players[to]);
  out.x = a.x + (b.x - a.x) * u; out.z = a.z + (b.z - a.z) * u;
  out.y = RALLY.reach + 4 * (RALLY.peak - RALLY.reach) * u * (1 - u);
  out.from = from; out.to = to; out.u = u;
  return out;
}
// where a player hits it: just in front of them, towards the net
const handsOf = (s) => { const f = forwardOf(s.h); return { x: s.x + f.x * 0.3, z: s.z + f.z * 0.3 }; };
// seconds from player j's nearest hit (they hit at the start of every fourth flight)
export function fromHit(t, j) {
  const ph = (((t / RALLY.flight - j) % 4) + 4) % 4;
  return Math.min(ph, 4 - ph) * RALLY.flight;
}

// The beach's people over time. world.peds takes anyone who runs off.
export class BeachLife {
  constructor(world, seed = 1907) {
    this.world = world;
    this.r = mulberry32(seed + 1);
    this.plan = planBeach(world.city.beach || [], seed);
    this.court = this.plan.filter((s) => s.role === 'volley');
    this.presence = beachPresence(world.tod, world.weather);
    this.slots = this.plan.map((s) => ({ s, p: this.spawn(s), back: 0 }));
    for (const o of this.slots) o.p.hidden = !(this.presence > o.s.k);
    this.shown = [];    // who to draw
    this.ball = { x: 0, y: 0, z: 0, on: false, from: 0, to: 1, u: 0 };
    this.list();
  }

  spawn(s) {
    return {
      ...s.look, x: s.x, y: s.y, z: s.z, h: s.h, pose: s.pose, headYaw: s.headYaw || 0, phase: s.phase,
      speed: 0, swing: 0, vx: 0, vz: 0, vy: 0, down: 0, downTime: 0, health: 100, walk: 1.3, dir: 1, hitT: 0, punchT: 0,
      umbrella: 0, armsUp: false, state: 'beach', hidden: false, beach: s.role,
    };
  }

  // back where they belong, at rest
  home(o) {
    const p = o.p, s = o.s;
    Object.assign(p, { x: s.x, y: s.y, z: s.z, h: s.h, pose: s.pose, speed: 0, armsUp: false, state: 'beach', hidden: false });
  }

  // Something frightening at (x, z): everyone on the beach within `radius` gets up to run.
  scare(x, z, radius = 40) {
    for (const o of this.slots) {
      const p = o.p;
      if (!p || p.hidden || p.state === 'rise' || Math.hypot(p.x - x, p.z - z) > radius) continue;
      p.fx = x; p.fz = z;
      if (p.pose && p.pose !== 'crossed' && p.pose !== 'hips') { // up off the sand first
        p.state = 'rise'; p.riseT = 0.45 + this.r() * 0.5; p.pose = null; p.speed = 0; p.armsUp = false;
        if (o.s.role === 'guard') p.x = o.s.x + 1; // down off the platform
        p.y = heightAt(this.world.city, p.x, p.z) ?? CURB;
      } else this.handOff(o);
    }
  }

  // Off they go, as a pedestrian running from what scared them.
  handOff(o, fleeT = 4 + this.r() * 3) {
    const p = o.p, w = this.world;
    o.p = null; o.back = w.time + COME_BACK;
    p.y = heightAt(w.city, p.x, p.z) ?? p.y;
    Object.assign(p, { state: 'flee', fleeT, fx: p.fx ?? p.x, fz: p.fz ?? p.z, pose: null, armsUp: this.r() < 0.3, speed: 0, beach: null, hidden: false, headYaw: 0 });
    w.peds.push(p);
    return p;
  }

  update(dt) {
    const w = this.world, pl = w.player, t = w.time, city = w.city;
    this.presence = beachPresence(w.tod, w.weather);
    const far = (p) => Math.hypot(p.x - pl.x, p.z - pl.z);
    // danger: the player driving fast on the sand; any car that runs into someone knocks them down
    const pv = pl.vehicle;
    if (pv && !pv.m.air && !pv.m.boat && pv.speed > 6 && pv.x > SAND_X0 - 4) this.scare(pv.x, pv.z, 14);
    for (const v of w.vehicles) {
      if (v.speed < 3.5 || v.x < SAND_X0 - 6 || v.m.air || v.m.boat) continue;
      const f = forwardOf(v.h), rt = rightOf(v.h);
      for (const o of this.slots) {
        const p = o.p;
        if (!p || p.hidden || Math.abs(v.x - p.x) > 4 || Math.abs(v.z - p.z) > 4) continue;
        const dx = p.x - v.x, dz = p.z - v.z;
        if (Math.abs(dx * f.x + dz * f.z) < v.m.len / 2 + 0.3 && Math.abs(dx * rt.x + dz * rt.z) < v.m.wid / 2 + 0.3 && Math.abs(v.y - p.y) < 2.5) {
          p.fx = v.x; p.fz = v.z;
          w.knockDown(this.handOff(o, 5), v.vx * 1.1, v.vz * 1.1, v.speed, v);
          this.scare(p.x, p.z, 18);
        }
      }
    }
    // the ball, while all four are at it
    const court = this.court.length === 4 ? this.slots.filter((o) => o.s.role === 'volley') : [];
    const playing = court.length === 4 && court.every((o) => o.p && !o.p.hidden && o.p.state === 'beach');
    this.ball.on = playing;
    if (playing) rallyAt(t, this.court, this.ball);

    for (let i = 0; i < this.slots.length; i++) {
      const o = this.slots[i], s = o.s, out = this.presence > s.k;
      if (!o.p) { // ran off: someone else comes along later, out of sight
        if (out && t > o.back && Math.hypot(s.x - pl.x, s.z - pl.z) > 90) { o.p = this.spawn(s); }
        continue;
      }
      const p = o.p;
      if (p.hidden) { if (out && Math.hypot(s.x - pl.x, s.z - pl.z) > 60) this.home(o); continue; }
      if (p.state === 'rise') { p.riseT -= dt; if (p.riseT <= 0) this.handOff(o); continue; }
      if (p.state === 'beach' && !out) { // time to go: up and away from the sea
        Object.assign(p, { state: 'leave', pose: null, armsUp: false, leaveT: 0, speed: 1.3, h: -Math.PI / 2 + (this.r() - 0.5) * 0.9 });
        if (s.role === 'guard') p.x = s.x + 1;
        p.y = heightAt(city, p.x, p.z) ?? CURB;
      }
      if (p.state === 'leave') {
        if (out && far(p) > 60) { this.home(o); continue; }
        p.leaveT += dt;
        const f = forwardOf(p.h), nx = p.x + f.x * p.speed * dt, nz = p.z + f.z * p.speed * dt, g = heightAt(city, nx, nz);
        if (g !== null) { p.x = nx; p.z = nz; p.y = g; }
        p.phase += p.speed * dt * 2.3;
        if (far(p) > 45 || p.leaveT > 30) p.hidden = true;
        continue;
      }
      if (s.role === 'volley') this.play(p, i, t);
      else if (s.role === 'jog') this.jog(p, s, t);
    }
    this.list();
  }

  // a volleyball player: face the ball, hop and reach up for it when it comes to them
  play(p, i, t) {
    const j = this.court.indexOf(this.slots[i].s), b = this.ball, s = this.slots[i].s;
    if (!b.on) { p.armsUp = false; p.y = s.y; return; }
    const d = fromHit(t, j), up = d < 0.32;
    p.armsUp = up;
    p.y = s.y + (up ? 0.3 * Math.max(0, 1 - (d / 0.3) ** 2) : 0.025 * Math.abs(Math.sin(t * 5 + j)));
    if (b.on) p.h = Math.atan2(b.x - p.x, b.z - p.z);
  }

  // a jogger: up and down their stretch of the waterline
  jog(p, s, t) {
    const L = s.z1 - s.z0, d = (t * JOG.speed + s.phase * 40) % (2 * L), back = d > L;
    p.z = s.z0 + (back ? 2 * L - d : d);
    p.x = s.x;
    p.h = back ? Math.PI : 0;
    p.speed = JOG.speed;
    p.phase = t * JOG.speed * 2.3;
  }

  list() {
    const L = this.shown;
    L.length = 0;
    for (const o of this.slots) if (o.p && !o.p.hidden) L.push(o.p);
  }
}
