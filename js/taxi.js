// Taxi work. Driving a Calloway Cab, you see people waving from the kerb: pull up beside one and
// take them where they are going before their patience runs out. The fare depends on the
// distance, the tip on the time to spare and how smooth the ride was, and every fifth fare in a
// row earns a bonus. Pure simulation: it talks to the game through world events ('taxi').
import { HALF, PITCH, N, onRoad, districtOf, DISTRICT_NAMES } from './city.js';
import { heightAt } from './citygen.js';
import { loopPoint } from './peds.js';
import { mulberry32, pick, clamp, forwardOf, rightOf } from './util.js';

export const TAXI = {
  near: 45, far: 170,          // how far from the cab a new fare stands
  reach: 8, slow: 3,           // pull up this close (m), this slowly (m/s), to pick someone up
  dropReach: 9, dropSlow: 3.5, // and to let them out
  tripMin: 220, tripMax: 750,  // straight-line length of a trip (m)
  pace: 12.5,                  // the average speed (m/s) a passenger allows for...
  detour: 1.35,                // ...on roads this much longer than a straight line
  slack: 12,                   // seconds to spare on any trip
  bump: 8,                     // a knock harder than this costs a quarter of the tip
};

export const fareFor = (dist) => Math.round(15 + dist * 0.15);
export const timeFor = (dist) => Math.round((dist * TAXI.detour) / TAXI.pace + TAXI.slack);
export const tipFor = (spare, knocks) => Math.round(Math.max(0, spare) * 1.5 * Math.max(0, 1 - 0.25 * knocks));
export const streakBonus = (streak) => (streak > 0 && streak % 5 === 0 ? 20 * streak : 0);

const LINES = {
  pickup: ['{to}, please.', 'Can you take me to {to}?', '{to}. And step on it.', "{to}, please. I'm running late."],
  bump: ['Easy!', "I'd like to get there in one piece.", 'Do you even have a licence?', 'Mind the paintwork!', 'My coffee!'],
  air: ["Whoa! That's not the way I'd have gone.", 'Are we flying now?'],
  late: ["I'm going to be late!", 'Any chance of hurrying up?'],
  paid: ['Keep the change.', 'Thanks, driver.', 'Cheers. That was quick.'],
  rough: ['We made it. Just about.', "I'll be walking next time."],
  failed: { late: "Forget it. I'll walk from here.", heat: "I'm not getting mixed up in this. Let me out!", left: 'Hey! Where are you going?', wreck: "I'm out of here!" },
};

function districtName(x, z) {
  const c = clamp(Math.floor((x + HALF) / PITCH), 0, N - 1), r = clamp(Math.floor((z + HALF) / PITCH), 0, N - 1);
  return DISTRICT_NAMES[districtOf(c, r)];
}

// Where people ask to go: every named place with a kerb to stop at. Shops that come in more
// than one branch get their district's name too.
export function destinations(city) {
  const out = [];
  // (kerbs on the road network: the stops out on the piers are not)
  for (const [id, p] of Object.entries(city.pois)) if (p.road && p.name && onRoad(city, p.road.x, p.road.z)) out.push({ id, name: p.name, x: p.road.x, z: p.road.z });
  const branches = {};
  for (const s of city.shops) branches[s.name] = (branches[s.name] || 0) + 1;
  for (const s of city.shops) {
    if (!s.road || !onRoad(city, s.road.x, s.road.z) || out.some((d) => Math.hypot(d.x - s.road.x, d.z - s.road.z) < 20)) continue;
    out.push({ id: s.id, name: branches[s.name] > 1 ? `${s.name}, ${districtName(s.x, s.z)}` : s.name, x: s.road.x, z: s.road.z });
  }
  return out;
}

// The way someone on a pavement loop at s faces to look out at the road.
function facing(L, s) {
  s = ((s % L.P) + L.P) % L.P;
  if (s < L.w) return Math.PI;           // the z0 side: out is -z
  if (s < L.w + L.d) return Math.PI / 2; // the x1 side: out is +x
  if (s < 2 * L.w + L.d) return 0;       // the z1 side: out is +z
  return -Math.PI / 2;                   // the x0 side: out is -x
}

export class Taxi {
  constructor(world, peds, seed = 31) {
    this.world = world;
    this.peds = peds;
    this.r = mulberry32(seed);
    this.places = destinations(world.city);
    this.fare = null; // the person waving, or walking to the car
    this.ride = null; // the trip under way
    this.cab = null;  // the cab being driven (or last driven, mid-trip)
    this.wait = 1;    // seconds before the next person waves
    this.talkT = 0;
    this.streak = 0;
    this.best = 0;
    this.trips = 0;
    this.earned = 0;
  }

  // The cab the player is driving, if it can still carry anyone.
  current() {
    const v = this.world.player.vehicle;
    return v && v.model === 'cab' && v.health > 0 && !v.wrecked && !v.sinking ? v : null;
  }

  get busy() { return !!this.ride; }
  get onDuty() { return !!this.current(); }

  // `stop` is null while taxi work is possible, or why it isn't: 'heat', 'mission' or 'down'.
  update(dt, stop = null) {
    const cab = this.current();
    this.talkT = Math.max(0, this.talkT - dt);
    if (!cab || stop) {
      if (this.ride) this.fail(cab ? stop : this.world.player.vehicle === this.cab ? 'wreck' : 'left');
      this.letGo();
      this.wait = Math.max(this.wait, 2);
      return;
    }
    this.cab = cab;
    if (this.ride) this.drive(dt, cab);
    else this.look(dt, cab);
  }

  look(dt, cab) {
    const f = this.fare;
    if (!f) {
      this.wait -= dt;
      if (this.wait <= 0) { this.wait = 3; this.hail(cab); }
      return;
    }
    const d = Math.hypot(f.x - cab.x, f.z - cab.z);
    // scared off, knocked down, or left far behind: someone else will wave
    if (f.dead || f.down || (f.state !== 'hail' && f.state !== 'board') || !this.world.peds.includes(f) || d > 260) {
      this.letGo();
      this.wait = 3;
      return;
    }
    if (f.state === 'hail') {
      if (d < TAXI.reach && cab.speed < TAXI.slow && Math.abs(cab.y - f.y) < 2) { f.state = 'board'; f.boardT = 0; f.armsUp = false; }
      return;
    }
    // walking to the nearer side of the car; if it pulls away, they wave again
    if (d > 12 || cab.speed > 5) { f.state = 'hail'; f.armsUp = true; return; }
    const rt = rightOf(cab.h), side = (f.x - cab.x) * rt.x + (f.z - cab.z) * rt.z >= 0 ? 1 : -1;
    const off = cab.m.wid / 2 + 0.35;
    f.tx = cab.x + rt.x * side * off;
    f.tz = cab.z + rt.z * side * off;
    f.boardT += dt;
    if (Math.hypot(f.tx - f.x, f.tz - f.z) < 0.6 || f.boardT > 6) this.pickUp(cab);
  }

  // Someone on a pavement near the cab, preferably ahead, starts waving.
  hail(cab) {
    const w = this.world, fw = forwardOf(cab.h);
    const near = this.peds.loops.filter((o) => Math.abs((o.g.x0 + o.g.x1) / 2 - cab.x) < 230 && Math.abs((o.g.z0 + o.g.z1) / 2 - cab.z) < 230);
    let best = null, bestScore = -Infinity;
    for (let k = 0; k < 30 && near.length; k++) {
      const o = pick(this.r, near), s = this.r() * o.L.P, q = loopPoint(o.L, s);
      const dx = q.x - cab.x, dz = q.z - cab.z, d = Math.hypot(dx, dz);
      if (d < TAXI.near || d > TAXI.far) continue;
      const h = facing(o.L, s), out = forwardOf(h);
      if (!onRoad(w.city, q.x + out.x * 5, q.z + out.z * 5)) continue; // a road to be picked up from
      const score = ((dx * fw.x + dz * fw.z) / d) * 50 - Math.abs(d - 90) * 0.25 + this.r() * 25;
      if (score > bestScore) { bestScore = score; best = { q, h, o, s }; }
    }
    if (!best) return;
    this.fare = this.peds.make(best.q.x, best.q.z, { loop: best.o, s: best.s, state: 'hail', armsUp: true, fare: true, faceH: best.h, h: best.h });
    w.emit({ type: 'taxi', what: 'hail', x: best.q.x, z: best.q.z });
  }

  pickUp(cab) {
    const w = this.world, f = this.fare;
    w.peds.splice(w.peds.indexOf(f), 1);
    this.fare = null;
    const away = (p) => Math.hypot(p.x - cab.x, p.z - cab.z);
    const fits = this.places.filter((p) => away(p) >= TAXI.tripMin && away(p) <= TAXI.tripMax);
    const to = fits.length ? pick(this.r, fits) : this.places.reduce((a, b) => (away(b) > away(a) ? b : a));
    const dist = away(to), t = timeFor(dist);
    this.ride = { to, dist, t, limit: t, knocks: 0, hurried: false, look: { skin: f.skin, shirt: f.shirt, trousers: f.trousers, hair: f.hair, sleeves: f.sleeves } };
    w.emit({ type: 'taxi', what: 'pickup', to, seconds: t });
    this.say(pick(this.r, LINES.pickup).replace('{to}', to.name), true);
  }

  drive(dt, cab) {
    const r = this.ride, w = this.world;
    // how the ride is going, from this frame's events
    for (let i = 0, n = w.events.length; i < n; i++) {
      const e = w.events[i];
      const knock = (e.type === 'crash' && e.v === cab) || (e.type === 'carHit' && (e.a === cab || e.b === cab));
      if (knock && e.impact > TAXI.bump) { r.knocks++; this.say(pick(this.r, LINES.bump)); }
      else if (e.type === 'land' && e.v === cab && e.airTime > 0.6) this.say(pick(this.r, LINES.air));
    }
    r.t -= dt;
    if (!r.hurried && r.t < 10) { r.hurried = true; this.say(pick(this.r, LINES.late), true); }
    if (Math.hypot(r.to.x - cab.x, r.to.z - cab.z) < TAXI.dropReach && cab.speed < TAXI.dropSlow) this.arrive(cab);
    else if (r.t <= 0) this.fail('late');
  }

  arrive(cab) {
    const r = this.ride, w = this.world;
    const fare = fareFor(r.dist), tip = tipFor(r.t, r.knocks);
    this.streak++;
    this.best = Math.max(this.best, this.streak);
    this.trips++;
    const bonus = streakBonus(this.streak), total = fare + tip + bonus;
    w.player.cash += total;
    this.earned += total;
    this.ride = null;
    this.wait = 4 + this.r() * 4;
    this.letOut(cab, r.look, false);
    this.say(pick(this.r, r.knocks > 1 ? LINES.rough : LINES.paid), true);
    w.emit({ type: 'taxi', what: 'paid', fare, tip, bonus, total, streak: this.streak, to: r.to });
  }

  fail(reason) {
    const r = this.ride;
    this.ride = null;
    this.streak = 0;
    this.wait = 5;
    if (this.cab) this.letOut(this.cab, r.look, reason !== 'late');
    if (LINES.failed[reason]) this.say(LINES.failed[reason], true);
    this.world.emit({ type: 'taxi', what: 'failed', reason, to: r.to });
  }

  // The passenger gets out on the kerb side and walks off, or runs.
  letOut(cab, look, scared) {
    const rt = rightOf(cab.h), off = cab.m.wid / 2 + 0.7;
    const x = cab.x + rt.x * off, z = cab.z + rt.z * off;
    if (heightAt(this.world.city, x, z) === null) return; // in the harbour: they swim for it
    this.peds.make(x, z, scared ? { ...look, state: 'flee', fleeT: 5, fx: cab.x, fz: cab.z } : { ...look, state: 'return', h: cab.h + Math.PI / 2 });
  }

  // Stop waiting for the person waving: they go back to their walk.
  letGo() {
    const f = this.fare;
    if (!f) return;
    f.fare = false;
    if (f.state === 'hail' || f.state === 'board') { f.state = 'return'; f.armsUp = false; }
    this.fare = null;
  }

  say(text, force = false) {
    if (this.talkT > 0 && !force) return;
    this.talkT = 3;
    this.world.emit({ type: 'taxi', what: 'say', text });
  }

  // For the markers and the map: the person waving, or where the passenger is going.
  marks() {
    if (this.ride) return [{ x: this.ride.to.x, z: this.ride.to.z, r: 6 }];
    if (this.fare) return [{ x: this.fare.x, z: this.fare.z, r: 2.2, faint: true }];
    return [];
  }

  objective() {
    if (!this.onDuty) return '';
    if (this.ride) return `Take your passenger to ${this.ride.to.name}.`;
    if (this.fare) return 'Someone is waving from the kerb. Pull up beside them.';
    return 'Taxi work: drive about and look for people waving from the kerb.';
  }
}
