// The story's people and set pieces, for the missions in missions.js: named characters who
// stand, walk, follow and talk; Halloran's gunmen; cars and helicopters running from you; people
// running from you on foot; fires; crime scenes and the clues in them; and cut scenes, which are
// lists of lines with a camera shot worked out for each. Choices and the case board are asked
// for here and answered by the UI (storyui.js). Pure simulation: no rendering, no DOM, so the
// whole story can be played through in a test.
import { CAST, crewLook, fakeCopLook } from './cast.js';
import { makePerson } from './peds.js';
import { heightAt } from './citygen.js';
import { floorAt } from './aircraft.js';
import { castRay, hurtPlayer, hurtPed, shootVehicle, lineClear } from './combat.js';
import { mulberry32, clamp, wrapAngle } from './util.js';
import { WATER_Y } from './city.js';

const lerpAngle = (a, b, t) => a + wrapAngle(b - a) * t;

// How Halloran's men use each gun: the distance they like to shoot from, shots per burst, the
// pause between shots and between bursts, damage per hit, and how often a shot is on target.
export const GUNMEN = {
  pistol: { range: 26, burst: [2, 3], gap: 0.32, rest: [0.9, 1.7], dmg: [6, 9], acc: 0.5 },
  smg: { range: 22, burst: [4, 6], gap: 0.1, rest: [1.2, 2.0], dmg: [3, 5], acc: 0.42 },
  shotgun: { range: 12, burst: [1, 1], gap: 0, rest: [1.3, 1.8], dmg: [11, 16], acc: 0.6 },
  rifle: { range: 40, burst: [2, 3], gap: 0.2, rest: [1.1, 1.8], dmg: [6, 9], acc: 0.5 },
};

// How long a line of dialogue stays up: about the time it takes to read.
export const lineTime = (text) => clamp(1.3 + text.split(/\s+/).length * 0.3, 2.4, 7.5);

// Who says a line, for the subtitle.
export const nameOf = (who) => (who === 'ash' ? 'Ash' : CAST[who]?.name ?? who);

const head = (b) => ({ x: b.x, y: (b.y ?? 0) + 1.6 * (b.height ?? 1), z: b.z });

export class Director {
  // services: { police } for flying a helicopter (optional)
  constructor(world, services = {}) {
    this.world = world;
    this.police = services.police ?? null;
    this.r = mulberry32(77);
    this.actors = new Map();
    this.hostiles = [];
    this.fires = [];
    this.props = [];
    this.clues = [];
    this.flags = {};
    this.news = [];
    this.scene = null;     // the cut scene playing, if any
    this.shot = null;      // where the camera is during a scene: { eye, at, eye2 } (plain points)
    this.line = null;      // the line on screen: { who, text }
    this.pending = null;   // a choice or the case board, waiting for the UI
    this.fade = null;      // { t, dur, caption, mid: fn } a fade to black and back
    this.flee = [];        // vehicles running from the player
    this.k = 0;            // gunmen made so far (for their looks)
  }

  get cinema() { return !!this.scene || !!this.pending; }

  // ---- the cast ----
  // Put a named character in the world (or move them if they are already there).
  cast(id, x, z, opts = {}) {
    const w = this.world, look = CAST[id] || {};
    let a = this.actors.get(id);
    const y = opts.y ?? floorAt(w.city, w.grid, x, z, (heightAt(w.city, x, z) ?? 0) + 1) ?? heightAt(w.city, x, z) ?? 0;
    if (!a || a.dead || !w.peds.includes(a)) {
      a = makePerson(this.r, x, z, y, { ...look, actor: id, state: 'actor', health: opts.health ?? 160, walk: 1.4 });
      a.name = look.name ?? id;
      w.peds.push(a);
      this.actors.set(id, a);
    }
    Object.assign(a, { x, z, y, mode: opts.follow ? 'follow' : 'stand', face: opts.face ?? null, pose: opts.pose ?? null, talk: 0,
      h: opts.h ?? a.h, to: null, speed: 0, swing: 0, down: 0, armsUp: !!opts.armsUp, armed: !!opts.weapon, weapon: opts.weapon ?? null, keep: !!opts.keep });
    if (opts.health) a.health = opts.health;
    return a;
  }

  actor(id) { const a = this.actors.get(id); return a && this.world.peds.includes(a) ? a : null; }

  dismiss(id) {
    const a = this.actors.get(id);
    this.actors.delete(id);
    if (!a) return;
    const i = this.world.peds.indexOf(a);
    if (i >= 0) this.world.peds.splice(i, 1);
  }

  walk(id, x, z, run = false) {
    const a = this.actor(id);
    if (!a) return;
    a.mode = 'walk'; a.to = { x, z }; a.run = run; a.pose = null;
  }

  arrived(id) { const a = this.actor(id); return !a || a.mode !== 'walk'; }

  follow(id, on = true) { const a = this.actor(id); if (a) { a.mode = on ? 'follow' : 'stand'; a.pose = null; } }

  // Someone running away on foot along a route: caught when you get to them or knock them down.
  runFrom(id, route, speed = 5.6, trap = false) {
    const a = this.actor(id);
    if (!a) return;
    Object.assign(a, { mode: 'runner', route, ri: 0, speed: 0, runSpeed: speed, pose: null, armsUp: false, caught: false, trap });
  }

  stepActor(a, dt) {
    const pl = this.world.player;
    a.talk = Math.max(0, (a.talk || 0) - dt * 3);
    if (a.dead || a.down > 0) return;
    const dpx = pl.x - a.x, dpz = pl.z - a.z, dp = Math.hypot(dpx, dpz);
    // a person close by looks at you
    const toward = Math.atan2(dpx, dpz);
    const turn = wrapAngle(toward - a.h);
    a.headYaw = a.mode === 'stand' && dp < 7 && Math.abs(turn) < 1.6 ? clamp(turn, -1.1, 1.1) : (a.headYaw || 0) * Math.exp(-4 * dt);
    if (a.mode === 'walk') {
      const d = Math.hypot(a.to.x - a.x, a.to.z - a.z);
      if (d < 0.35) { a.mode = 'stand'; a.speed = 0; a.swing = 0; return; }
      this.moveTo(a, a.to.x, a.to.z, a.run ? 5.2 : 1.5, dt);
      return;
    }
    if (a.mode === 'follow') {
      if (dp > 2.4) this.moveTo(a, pl.x, pl.z, dp > 7 ? 6 : dp > 4 ? 3.8 : 1.6, dt, 2.2);
      else this.stand(a, toward, dt);
      return;
    }
    if (a.mode === 'runner') {
      if (dp < 1.6 && !pl.vehicle) { this.caught(a); return; }
      const p = a.route[a.ri];
      if (p && Math.hypot(p[0] - a.x, p[1] - a.z) < 2) a.ri++;
      const q = a.route[a.ri];
      // cornered (the end of a pier): they stop, turn and wait for you
      if (!q && a.trap) { this.stand(a, toward, dt); if (dp < 4) this.caught(a); return; }
      // past the end of the route: just keep away from you
      const tx = q ? q[0] : a.x - dpx, tz = q ? q[1] : a.z - dpz;
      // a little slower than you sprint, and slower still if you have been hurting them
      this.moveTo(a, tx, tz, a.runSpeed * (a.health < 100 ? 0.85 : 1), dt);
      return;
    }
    // standing: face whoever they were told to, or the way they are already facing
    let face = a.h;
    if (a.face === 'player') face = toward;
    else if (typeof a.face === 'number') face = a.face;
    else if (a.face) { const b = this.actor(a.face); if (b) face = Math.atan2(b.x - a.x, b.z - a.z); }
    this.stand(a, face, dt);
  }

  caught(a) {
    if (a.caught) return;
    a.caught = true;
    a.mode = 'stand'; a.face = 'player'; a.speed = 0; a.swing = 0; a.armsUp = true;
  }

  stand(a, h, dt) {
    a.speed = 0; a.swing = 0;
    a.h = lerpAngle(a.h, h, 1 - Math.exp(-6 * dt));
  }

  // Walk or run towards a point, sliding along walls and stepping round things when stuck.
  moveTo(o, tx, tz, speed, dt, stopAt = 0) {
    const w = this.world;
    const dx = tx - o.x, dz = tz - o.z, d = Math.hypot(dx, dz);
    if (d <= stopAt + 0.05) { o.speed = 0; o.swing = 0; return; }
    let hx = dx / d, hz = dz / d;
    if (o.detour > 0) {
      o.detour -= dt;
      const s = o.detourSide;
      hx = hx * 0.35 - hz * s; hz = hz * 0.35 + (dx / d) * s;
      const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l;
    }
    const step = Math.min(speed * dt, d - stopAt);
    const bx = o.x, bz = o.z;
    w.moveOnFoot(o, hx * step, hz * step);
    const moved = Math.hypot(o.x - bx, o.z - bz);
    if (moved < step * 0.3) {
      o.stuck = (o.stuck || 0) + dt;
      if (o.stuck > 0.5) { o.stuck = 0; o.detour = 1.2; o.detourSide = this.r() < 0.5 ? -1 : 1; }
    } else o.stuck = 0;
    o.h = lerpAngle(o.h, Math.atan2(hx, hz), 1 - Math.exp(-10 * dt));
    o.speed = moved / dt;
    o.phase += o.speed * dt * 2.3;
    o.swing = Math.sin(o.phase) * Math.min(1, o.speed / 3) * 0.75;
  }

  // ---- Halloran's men ----
  // spots: [[x, z], ...]. opts: { weapon, alert (already shooting), target (an actor's id to go
  // for instead of you), look (clothes), health }
  gunmen(group, spots, opts = {}) {
    const w = this.world, list = [];
    spots.forEach(([x, z], n) => {
      const weapon = Array.isArray(opts.weapon) ? opts.weapon[n % opts.weapon.length] : opts.weapon ?? 'pistol';
      const look = opts.look === 'police' ? fakeCopLook() : opts.look ?? crewLook(this.k++);
      const y = floorAt(w.city, w.grid, x, z, (heightAt(w.city, x, z) ?? 0) + 1) ?? heightAt(w.city, x, z) ?? 0;
      const o = makePerson(this.r, x, z, y, {
        ...look, gang: true, hostile: true, group, state: 'gang', armed: true, weapon, twoHand: weapon === 'smg' || weapon === 'shotgun' || weapon === 'rifle',
        alert: !!opts.alert, target: opts.target ?? null, health: opts.health ?? 100, h: opts.h ?? this.r() * 6.28,
        fireT: 0.6 + this.r() * 1.2, burst: 2, post: { x, z }, strafe: 0,
      });
      w.peds.push(o);
      this.hostiles.push(o);
      list.push(o);
    });
    return list;
  }

  // Men still fighting in a group (dead or down for good don't count).
  left(group) { return this.hostiles.filter((o) => o.group === group && !o.dead && !o.out && this.world.peds.includes(o)).length; }

  alertGroup(group) { for (const o of this.hostiles) if (o.group === group) o.alert = true; }

  // Any of Halloran's men shooting near the player right now (gunfire then isn't news to anyone).
  fighting() {
    const pl = this.world.player;
    return this.hostiles.some((o) => o.alert && !o.dead && !o.out && Math.hypot(o.x - pl.x, o.z - pl.z) < 120);
  }

  stepGunman(o, dt) {
    const w = this.world, pl = w.player;
    o.shotT = Math.max(0, (o.shotT || 0) - dt);
    o.aim = false;
    if (o.dead || this.scene) return;
    if (o.down > 0) {
      // badly hurt and down: they stay down
      if (o.health < 35 && !o.out) { o.out = true; o.downTime = Infinity; o.armed = false; }
      return;
    }
    if (o.health < 100 && !o.alert) this.alertGroup(o.group);
    // who they are after: an actor they were sent for, or you
    const mark = o.target ? this.actor(o.target) : null;
    const tgt = mark && !mark.dead ? mark : pl;
    const dx = tgt.x - o.x, dz = tgt.z - o.z, d = Math.hypot(dx, dz);
    const dpx = pl.x - o.x, dpz = pl.z - o.z, dp = Math.hypot(dpx, dpz);
    if (!o.alert) {
      // on guard: they notice you close up, or in the open a bit further off
      if (pl.health > 0 && dp < 34 && lineClear(w, o.x, o.z, pl.x, pl.z) && (dp < 14 || this.r() < dt * 1.5)) this.alertGroup(o.group);
      this.stand(o, o.h, dt);
      return;
    }
    if (pl.health <= 0 && tgt === pl) { this.stand(o, Math.atan2(dx, dz), dt); return; }
    const G = GUNMEN[o.weapon] || GUNMEN.pistol;
    const d3 = Math.hypot(d, (tgt.y ?? 0) - o.y);
    const see = d3 < G.range * 1.5 && lineClear(w, o.x, o.z, tgt.x, tgt.z);
    if (see && d3 < G.range) {
      // in range: face them and fire in bursts, stepping sideways now and then
      o.h = lerpAngle(o.h, Math.atan2(dx, dz), 1 - Math.exp(-10 * dt));
      o.aim = true;
      o.strafe -= dt;
      if (o.strafe < -2.5 - this.r() * 3) o.strafe = 0.7;
      if (o.strafe > 0) {
        const s = o.k ?? (o.k = this.r() < 0.5 ? -1 : 1);
        this.moveTo(o, o.x + (dz / d) * s * 2, o.z - (dx / d) * s * 2, 2.2, dt);
        o.h = Math.atan2(dx, dz);
      } else { o.speed = 0; o.swing = 0; o.k = null; }
      o.fireT -= dt;
      if (o.fireT <= 0) {
        this.shoot(o, tgt, d3, G);
        o.burst -= 1;
        if (o.burst > 0) o.fireT = G.gap + this.r() * 0.08;
        else { o.burst = G.burst[0] + Math.floor(this.r() * (G.burst[1] - G.burst[0] + 1)); o.fireT = G.rest[0] + this.r() * (G.rest[1] - G.rest[0]); }
      }
      return;
    }
    // close in until they have a clear shot
    this.moveTo(o, tgt.x, tgt.z, 4.6, dt, see ? G.range * 0.7 : 1.5);
  }

  shoot(o, tgt, d, G) {
    const w = this.world, pl = w.player;
    const f = { x: Math.sin(o.h), z: Math.cos(o.h) }, rt = { x: -Math.cos(o.h), z: Math.sin(o.h) };
    const m = { x: o.x + f.x * 0.5 + rt.x * 0.28, y: o.y + 1.42, z: o.z + f.z * 0.5 + rt.z * 0.28 };
    const v = tgt === pl ? pl.vehicle : null;
    const moving = v ? v.speed : tgt.speed || 0;
    const acc = clamp(G.acc - d * 0.012 - moving * 0.035, 0.05, 0.6);
    let tx = tgt.x, ty = v ? v.y + 0.8 : (tgt.y ?? 0) + (tgt.down ? 0.3 : 1.15), tz = tgt.z;
    if (this.r() > acc) {
      const a = this.r() * Math.PI * 2, off = 0.9 + this.r() * 1.6;
      tx += Math.cos(a) * off; tz += Math.sin(a) * off; ty += (this.r() - 0.3) * 1.2;
    }
    const l = Math.hypot(tx - m.x, ty - m.y, tz - m.z) || 1;
    const dir = { x: (tx - m.x) / l, y: (ty - m.y) / l, z: (tz - m.z) / l };
    const hit = castRay(w, m, dir, 70, o);
    const dmg = G.dmg[0] + this.r() * (G.dmg[1] - G.dmg[0]);
    if (hit.kind === 'player') hurtPlayer(w, dmg, o);
    else if (hit.kind === 'vehicle') {
      shootVehicle(w, hit.target, 12, o);
      if (hit.target === pl.vehicle && this.r() < 0.3) hurtPlayer(w, dmg * 0.5, o);
    } else if (hit.kind === 'ped' && !hit.target.gang) hurtPed(w, hit.target, dmg * 2.5, dir, o, { weapon: o.weapon });
    o.shotT = 0.15;
    w.emit({ type: 'shot', by: o, weapon: o.weapon, x0: m.x, y0: m.y, z0: m.z, x1: hit.x, y1: hit.y, z1: hit.z, kind: hit.kind, tracer: true });
  }

  // ---- getaways ----
  // A car (driven by the job context's scripted driver) or a helicopter (flown here) running
  // away. It gives up once it is badly damaged: { stopped } then, and anyone in it gets out.
  getaway(v, opts = {}) {
    v.storyTarget = true;
    const f = { v, air: !!v.m.air, to: opts.to ?? null, alt: opts.alt ?? 40, crew: opts.crew ?? 0, crewWeapon: opts.crewWeapon ?? 'pistol', group: opts.group ?? 'crew', stopped: false, stopAt: opts.stopAt ?? 35, look: opts.look, escort: opts.escort ?? [] };
    for (const e of f.escort) e.storyTarget = true;
    this.flee.push(f);
    return f;
  }

  stepGetaway(f, dt) {
    const v = f.v, w = this.world;
    if (f.stopped || !w.vehicles.includes(v)) return;
    if (f.air) {
      if (v.health <= 0 || v.sinking) { f.stopped = true; v.ai = null; v.driver = null; return; }
      if (this.police) this.police.flyTo(v, f.to.x, f.to.z, f.alt);
      else { v.x += Math.sign(f.to.x - v.x) * dt * 20; v.z += Math.sign(f.to.z - v.z) * dt * 20; }
      return;
    }
    if (v.health < f.stopAt || v.wrecked || v.sinking) this.stop(f);
  }

  // A getaway is over: it pulls up (an escort with it), and whoever was in it gets out and fights.
  stop(f) {
    if (f.stopped) return;
    f.stopped = true;
    for (const v of [f.v, ...f.escort]) {
      if (!this.world.vehicles.includes(v)) continue;
      v.ai = null; v.driver = null;
      v.input.throttle = 0; v.input.brake = 1; v.input.steer = 0;
      if (f.crew <= 0 || v.sinking || v.m.boat || v.m.air) continue;
      const rt = { x: -Math.cos(v.h), z: Math.sin(v.h) }, spots = [];
      for (let k = 0; k < f.crew; k++) {
        const s = k % 2 ? -1 : 1, off = v.m.wid / 2 + 0.7 + Math.floor(k / 2) * 0.8;
        spots.push([v.x + rt.x * s * off, v.z + rt.z * s * off]);
      }
      this.gunmen(f.group, spots, { weapon: f.crewWeapon, alert: true, h: v.h, look: f.look });
    }
  }

  // ---- fires, props and clues ----
  fire(x, z, r = 3, on = true) {
    if (!on) { this.fires = this.fires.filter((f) => Math.hypot(f.x - x, f.z - z) > 1); return; }
    const w = this.world;
    this.fires.push({ x, z, r, y: heightAt(w.city, x, z) ?? 0 });
  }

  // Crime-scene tape, a sheet over a body, numbered evidence markers: drawn by render/story.js.
  setProps(id, list) {
    this.props = this.props.filter((p) => p.set !== id);
    for (const p of list || []) this.props.push({ ...p, set: id, y: p.y ?? heightAt(this.world.city, p.x, p.z) ?? 0 });
  }

  // Clues to look at: walk up to one and press the enter button.
  setClues(list) {
    this.clues = list.map((c) => ({ ...c, done: !!this.flags.clues?.includes(c.id) && !c.again }));
  }

  clueNear(x, z) { return this.clues.find((c) => !c.done && Math.hypot(c.x - x, c.z - z) < 2.2) || null; }

  examine(c) {
    c.done = true;
    const got = (this.flags.clues ||= []);
    if (!got.includes(c.id)) got.push(c.id);
    // a close look: the camera on the spot, and what Ash makes of it
    const pl = this.world.player;
    const y = (c.y ?? heightAt(this.world.city, c.x, c.z) ?? 0) + (c.high ?? 0.1);
    this.play([['ash', c.text]], { shot: { eye: { x: (pl.x + c.x) / 2, y: y + 1.6, z: (pl.z + c.z) / 2 }, at: { x: c.x, y, z: c.z } } });
  }

  // ---- cut scenes ----
  // lines: [[who, text, shot], ...]; who is a cast id, 'ash', or a name for someone off screen
  // (on the phone or the radio). shot: 'ots' (over the listener's shoulder: the default), 'close',
  // 'wide', 'phone' or { eye, at } in world coordinates.
  play(lines, opts = {}) {
    const list = lines.map(([who, text, shot]) => ({ who, text, shot: shot ?? opts.shot ?? null, dur: lineTime(text) }));
    this.scene = { lines: list, i: -1, t: 0, axis: null, wide: opts.wide ?? null };
    this.nextLine();
  }

  skip() { if (this.scene && this.scene.t > 0.25) this.nextLine(); }

  nextLine() {
    const s = this.scene;
    s.i++;
    s.t = 0;
    const l = s.lines[s.i];
    if (!l) { this.endScene(); return; }
    this.line = { who: nameOf(l.who), text: l.text };
    const a = this.actor(l.who);
    if (a) a.talk = 1;
    this.shot = this.shotFor(l);
  }

  endScene() {
    this.scene = null;
    this.line = null;
    if (!this.pending) this.shot = null;
  }

  stepScene(dt) {
    const s = this.scene;
    s.t += dt;
    const l = s.lines[s.i];
    const a = this.actor(l.who);
    if (a) a.talk = 1;
    // the player turns to whoever is speaking
    const pl = this.world.player;
    if (a && !pl.vehicle) pl.h = lerpAngle(pl.h, Math.atan2(a.x - pl.x, a.z - pl.z), 1 - Math.exp(-5 * dt));
    if (s.t >= l.dur) this.nextLine();
  }

  // The camera for a line. People on the scene face each other along one axis, and every shot
  // stays on the same side of it, so cutting between them never flips who is on the left.
  shotFor(l) {
    const pl = this.world.player;
    const spk = l.who === 'ash' ? pl : this.actor(l.who);
    let kind = l.shot;
    if (kind && typeof kind === 'object') return { eye: { ...kind.eye }, at: { ...kind.at }, eye2: kind.eye2 ? { ...kind.eye2 } : null };
    if (!spk) kind = 'phone';
    const others = [...this.actors.values()].filter((a) => this.world.peds.includes(a) && !a.dead && Math.hypot(a.x - pl.x, a.z - pl.z) < 14);
    // the listener: you, if someone else is speaking; otherwise whoever is nearest you
    let lis = spk === pl || kind === 'phone' ? others.sort((a, b) => Math.hypot(a.x - pl.x, a.z - pl.z) - Math.hypot(b.x - pl.x, b.z - pl.z))[0] ?? null : pl;
    if (pl.vehicle && kind !== 'wide') kind = 'car';
    const s = this.scene;
    if (!s.axis) {
      const o = lis && spk ? (spk === pl ? lis : spk) : null;
      const ax = o ? o.x - pl.x : Math.sin(pl.h), az = o ? o.z - pl.z : Math.cos(pl.h);
      const l2 = Math.hypot(ax, az) || 1;
      s.axis = { x: ax / l2, z: az / l2, side: { x: az / l2, z: -ax / l2 } };
    }
    const side = s.axis.side;
    if (kind === 'car') {
      const v = pl.vehicle, H = head(pl);
      return this.dolly({ x: v.x + side.x * 6 - Math.sin(v.h) * 3, y: v.y + 2.6, z: v.z + side.z * 6 - Math.cos(v.h) * 3 }, { x: v.x, y: H.y - 0.3, z: v.z });
    }
    if (kind === 'wide' || (!lis && spk !== pl && kind !== 'phone')) {
      const all = [pl, ...others];
      const cx = all.reduce((t, b) => t + b.x, 0) / all.length, cz = all.reduce((t, b) => t + b.z, 0) / all.length;
      const y = pl.y + 1.2;
      if (s.wide) return this.dolly({ ...s.wide.eye }, { ...s.wide.at });
      return this.dolly({ x: cx + side.x * 5.5 - s.axis.x * 2.5, y: y + 1.4, z: cz + side.z * 5.5 - s.axis.z * 2.5 }, { x: cx, y, z: cz });
    }
    if (kind === 'phone' || !spk) {
      // close on you while you listen (or talk) on the phone
      const H = head(pl), f = { x: Math.sin(pl.h), z: Math.cos(pl.h) };
      return this.dolly({ x: H.x + f.x * 1.5 + side.x * 0.5, y: H.y + 0.05, z: H.z + f.z * 1.5 + side.z * 0.5 }, { x: H.x, y: H.y - 0.1, z: H.z });
    }
    const S = head(spk), L = lis ? head(lis) : head(pl);
    let ux = S.x - L.x, uz = S.z - L.z;
    const d = Math.hypot(ux, uz) || 1;
    ux /= d; uz /= d;
    // which side: the scene's side, as seen from this pair
    const sg = ux * side.z - uz * side.x > 0 ? 1 : -1, px = -uz * sg, pz = ux * sg;
    if (kind === 'close') {
      return this.dolly({ x: S.x - ux * 1.35 + px * 0.35, y: S.y + 0.02, z: S.z - uz * 1.35 + pz * 0.35 }, { x: S.x, y: S.y - 0.06, z: S.z });
    }
    // over the listener's shoulder
    return this.dolly({ x: L.x - ux * 1.15 + px * 0.55, y: L.y + 0.08, z: L.z - uz * 1.15 + pz * 0.55 }, { x: S.x, y: S.y - 0.08, z: S.z });
  }

  // A shot drifts in a little while it is held.
  dolly(eye, at) {
    const dx = at.x - eye.x, dy = at.y - eye.y, dz = at.z - eye.z, d = Math.hypot(dx, dy, dz) || 1, k = Math.min(0.25, d * 0.06);
    return { eye, at, eye2: { x: eye.x + (dx / d) * k, y: eye.y + (dy / d) * k, z: eye.z + (dz / d) * k } };
  }

  // How far through the current shot (0..1), for the camera's slow drift.
  get shotK() { const s = this.scene; return s && s.lines[s.i] ? clamp(s.t / s.lines[s.i].dur, 0, 1) : 1; }

  // ---- choices and the case board (answered by the UI) ----
  ask(kind, data) { this.pending = { kind, ...data }; }

  answer(value) {
    const q = this.pending;
    if (!q) return;
    if (q.kind === 'choice') { this.flags[q.id] = value; this.pending = null; if (!this.scene) this.shot = null; }
  }

  // The case board: accuse a suspect. Right, and the board closes; wrong, and Ruiz says why not.
  accuse(id) {
    const q = this.pending;
    if (!q || q.kind !== 'board') return null;
    const s = q.suspects.find((x) => x.id === id);
    if (!s) return null;
    if (s.yes) { this.pending = null; this.flags.accused = id; this.shot = null; return { ok: true }; }
    this.flags.misses = (this.flags.misses || 0) + 1;
    return { ok: false, line: s.no };
  }

  // ---- fades ----
  fadeTo(caption, mid, dur = 2.4) { this.fade = { t: 0, dur, caption, mid, fired: false }; }

  stepFade(dt) {
    const f = this.fade;
    f.t += dt;
    if (!f.fired && f.t >= f.dur * 0.45) { f.fired = true; f.mid?.(); }
    if (f.t >= f.dur) this.fade = null;
  }

  // How dark the screen is (0..1) during a fade.
  get dark() {
    const f = this.fade;
    if (!f) return 0;
    const k = f.t / f.dur;
    return k < 0.3 ? k / 0.3 : k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.4);
  }

  // ---- every step ----
  update(dt) {
    const w = this.world;
    for (const a of this.actors.values()) if (w.peds.includes(a)) this.stepActor(a, dt);
    for (const o of this.hostiles) if (w.peds.includes(o)) this.stepGunman(o, dt);
    for (const f of this.flee) this.stepGetaway(f, dt);
    if (this.scene) this.stepScene(dt);
    if (this.fade) this.stepFade(dt);
  }

  // The end of a job, done or failed: everyone and everything the job brought goes (named
  // characters told to stay, stay).
  reset() {
    const w = this.world;
    for (const [id, a] of [...this.actors]) if (!a.keep) this.dismiss(id);
    const gone = new Set(this.hostiles.filter((o) => !o.dead));
    w.peds = w.peds.filter((p) => !gone.has(p));
    this.hostiles = [];
    for (const f of this.flee) { f.v.storyTarget = false; }
    this.flee = [];
    this.fires = [];
    this.props = [];
    this.clues = [];
    this.scene = null; this.line = null; this.shot = null; this.pending = null;
  }

  // Somewhere for a person to stand: the ground, or a roof.
  standY(x, z) { const w = this.world; return floorAt(w.city, w.grid, x, z) ?? heightAt(w.city, x, z) ?? WATER_Y; }
}
