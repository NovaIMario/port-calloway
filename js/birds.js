// Birds: gulls wheel over the harbour, the piers and the beach and come down to sit on roofs,
// the boards and the water; pigeons strut about the park and the old town. Walk up to them (or
// fire a gun) and they take off. At night and in heavy rain they settle and sit it out.
// Pure logic: no rendering here.
import { mulberry32, clamp, wrapAngle } from './util.js';
import { WATER_Y } from './city.js';
import { floorAt } from './aircraft.js';

// where they live: centre, radius, how many, the height band they circle in
export const FLOCKS = [
  { kind: 'gull', x: -20, z: 600, r: 70, n: 9, alt: [14, 34] },   // the ferry piers
  { kind: 'gull', x: 120, z: 585, r: 55, n: 6, alt: [12, 28] },
  { kind: 'gull', x: 585, z: 120, r: 80, n: 8, alt: [10, 30] },   // the beach
  { kind: 'gull', x: 250, z: -380, r: 50, n: 5, alt: [12, 26] },  // up the canal
  { kind: 'pigeon', x: 30, z: -300, r: 24, n: 10, alt: [5, 11] }, // the park
  { kind: 'pigeon', x: -350, z: 120, r: 20, n: 8, alt: [5, 10] }, // the old town
];
export const SPEED = { gull: 8.5, pigeon: 6.5 };
const SCARE = { foot: 6, vehicle: 13 }; // how close you can get before they go

export class Birds {
  constructor(world, seed = 21) {
    this.world = world;
    this.r = mulberry32(seed);
    this.list = [];
    // the highest roof in each flock's patch: they circle well above it, cross it no lower than
    // just over it, and only come down (or go up) more or less straight over where they sit
    this.tops = FLOCKS.map((F) => {
      let top = WATER_Y;
      for (let x = F.x - F.r; x <= F.x + F.r; x += 2) {
        for (let z = F.z - F.r; z <= F.z + F.r; z += 2) {
          if (Math.hypot(x - F.x, z - F.z) <= F.r) top = Math.max(top, floorAt(world.city, world.grid, x, z) ?? WATER_Y);
        }
      }
      return top;
    });
    for (const [fi, F] of FLOCKS.entries()) {
      for (let i = 0; i < F.n; i++) {
        const b = {
          kind: F.kind, flock: fi, x: F.x, y: 0, z: F.z, h: 0, bank: 0, flap: this.r() * 6, flapping: 0,
          a: this.r() * Math.PI * 2, rad: F.r * (0.35 + this.r() * 0.6),
          alt: Math.max(this.tops[fi] + 5, F.alt[0] + this.r() * (F.alt[1] - F.alt[0])),
          dir: this.r() < 0.5 ? 1 : -1, state: 'fly', t: 0, perch: null, peck: 0,
        };
        // pigeons start on the ground; gulls half in the air
        if (F.kind === 'pigeon' || this.r() < 0.5) this.settle(b, true);
        else this.circlePoint(b, b);
        this.list.push(b);
      }
    }
  }

  // somewhere to sit: a roof, the ground or the boards, or (for a gull) the water
  perchFor(b) {
    const F = FLOCKS[b.flock], w = this.world;
    for (let tries = 0; tries < 12; tries++) {
      const a = this.r() * Math.PI * 2, d = Math.sqrt(this.r()) * F.r;
      const x = F.x + Math.sin(a) * d, z = F.z + Math.cos(a) * d;
      const g = floorAt(w.city, w.grid, x, z);
      if (g === null) { if (b.kind === 'gull') return { x, y: WATER_Y + 0.05, z, water: true }; continue; }
      if (b.kind === 'pigeon' && g > 1) continue; // pigeons here keep to the ground
      return { x, y: g, z };
    }
    return null;
  }

  settle(b, now = false) {
    const p = this.perchFor(b);
    if (!p) { b.state = 'fly'; return; }
    b.perch = p;
    if (now) { Object.assign(b, { x: p.x, y: p.y, z: p.z, state: 'sit', t: 10 + this.r() * 40, h: this.r() * 6.28 }); return; }
    b.state = 'land';
  }

  takeOff(b) {
    if (b.state !== 'sit' && b.state !== 'land') return;
    b.state = 'rise';
    b.perch = null;
    b.t = 0;
    this.world.emit({ type: 'birds', x: b.x, z: b.z, kind: b.kind });
  }

  // Something loud at (x, z): everything sitting within `radius` goes up.
  scare(x, z, radius = 35) {
    for (const b of this.list) if (Math.hypot(b.x - x, b.z - z) < radius) this.takeOff(b);
  }

  // Where a circling bird should be: on its circle round the flock's centre.
  circlePoint(b, out) {
    const F = FLOCKS[b.flock];
    out.x = F.x + Math.sin(b.a) * b.rad;
    out.z = F.z + Math.cos(b.a) * b.rad;
    out.y = b.alt + Math.sin(b.a * 3 + b.flock) * 1.5;
    return out;
  }

  update(dt) {
    const w = this.world, p = w.player;
    const night = w.tod < 5.5 || w.tod > 20.5, wet = (w.weather?.rain ?? 0) > 0.5;
    const near = p.vehicle ? SCARE.vehicle : SCARE.foot;
    const goal = { x: 0, y: 0, z: 0 };
    for (const b of this.list) {
      b.t -= dt;
      if (b.state === 'sit') {
        b.flapping = 0;
        b.y = b.perch.water ? WATER_Y + 0.05 + Math.sin(w.time * 1.7 + b.x) * 0.06 : b.perch.y;
        // a pigeon pecks and shuffles about; a gull turns its head into the wind
        b.peck = b.kind === 'pigeon' ? Math.max(0, Math.sin(w.time * 5 + b.a * 9)) : 0;
        const moving = p.vehicle ? p.vehicle.speed > 2 : p.speed > 0.5;
        if (Math.hypot(b.x - p.x, b.z - p.z) < near && Math.abs(b.y - p.y) < 6 && (moving || b.kind === 'gull')) {
          this.takeOff(b);
          for (const o of this.list) if (o !== b && Math.hypot(o.x - b.x, o.z - b.z) < 8) this.takeOff(o);
        } else if (b.t <= 0 && !night && !wet) this.takeOff(b);
        continue;
      }
      const top = this.tops[b.flock] + 1.5;
      if (b.state === 'rise') {
        // up first, wings going hard, then out over the roofs to the circle
        b.flapping = 1;
        this.circlePoint(b, goal);
        this.steer(b, goal, dt, b.y > top ? SPEED[b.kind] * 0.8 : 1, 5);
        if (b.y > b.alt - 2 || b.t < -4) { b.state = 'fly'; b.t = 15 + this.r() * 40; }
        continue;
      }
      if (b.state === 'land') {
        b.flapping = 0.5;
        const q = b.perch, d = Math.hypot(q.x - b.x, q.z - b.z);
        // across at roof height, then down onto the spot
        const over = d > 2.5 ? { x: q.x, y: Math.max(q.y, Math.min(b.y, top + 1)), z: q.z } : q;
        this.steer(b, over, dt, Math.max(2, Math.min(SPEED[b.kind], d * 0.8)), d > 2.5 ? 2.5 : 3);
        if (d < 0.4 && Math.abs(b.y - q.y) < 0.3) Object.assign(b, { x: q.x, y: q.y, z: q.z, state: 'sit', t: 15 + this.r() * 45 });
        continue;
      }
      // circling: gulls mostly glide; pigeons beat their wings all the way
      b.a += (b.dir * SPEED[b.kind] * dt) / b.rad;
      this.circlePoint(b, goal);
      this.steer(b, goal, dt, SPEED[b.kind] * 1.15, 3);
      b.flapping = b.kind === 'pigeon' ? 1 : Math.sin(w.time * 0.7 + b.a * 4) > 0.55 ? 1 : 0;
      if ((b.t <= 0 || night || wet) && this.r() < dt * (night || wet ? 0.6 : 0.15)) this.settle(b);
    }
  }

  // Head for a point at up to `speed`, climbing or sinking at up to `climb`.
  steer(b, q, dt, speed, climb) {
    const dx = q.x - b.x, dz = q.z - b.z, d = Math.hypot(dx, dz);
    if (d > 0.01) {
      const want = Math.atan2(dx, dz), turn = wrapAngle(want - b.h);
      b.h += clamp(turn, -3 * dt, 3 * dt) + (d < 4 ? turn * 0.2 : 0);
      b.bank += (clamp(turn * 1.2, -0.7, 0.7) - b.bank) * Math.min(1, dt * 4);
      const s = Math.min(speed, d / dt);
      b.x += (dx / d) * s * dt;
      b.z += (dz / d) * s * dt;
    }
    b.y += clamp(q.y - b.y, -climb * dt, climb * dt);
    b.flap += dt * (b.kind === 'pigeon' ? 16 : 9);
  }
}
