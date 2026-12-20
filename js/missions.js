// The engine that runs the story. A mission is a list of steps; the runner advances through them
// using a context object supplied by the game (spawn a car, set the heat, show a subtitle...)
// and the director (js/director.js: the story's people, gunmen, chases, cut scenes, clues). The
// missions themselves are data, in js/story/: the main story and the Ferryman case.
import { MAIN, ROAD_TEST, GRAND_PRIX } from './story/main.js';
import { FERRYMAN, SUSPECTS } from './story/ferryman.js';
import { nameOf } from './director.js';

export { ROAD_TEST, GRAND_PRIX };
export const MISSIONS = [...MAIN, ...FERRYMAN];

// Steps that finish the moment they start.
const INSTANT = new Set(['spawn', 'heat', 'say', 'timer', 'stopTimer', 'cast', 'dismiss', 'follow', 'gunmen', 'alert', 'give', 'fire', 'props', 'flag', 'news', 'arm', 'learn']);

export class MissionRunner {
  constructor(ctx) {
    this.ctx = ctx;
    this.done = new Set();
    this.briefed = new Set();
    this.active = null;
  }

  get director() { return this.ctx.director; }

  available() {
    return MISSIONS.filter((m) => !this.done.has(m.id) && (m.needs || []).every((n) => this.done.has(n)));
  }

  // The next mission waiting at a start point, if the player is standing on it.
  startable(x, z) {
    if (this.active) return null;
    for (const m of this.available()) {
      const p = this.ctx.point(m.start);
      if (Math.hypot(p.x - x, p.z - z) < 5) return m;
    }
    return null;
  }

  start(m) {
    this.active = { m, step: -1, vehicles: {}, t: 0, timer: null, state: {} };
    this.ctx.banner(m.title, m.giver ? `${m.chain ?? 'A job'} from ${m.giver}` : m.chain ?? 'Port Calloway', 3, 'info');
    // the briefing is heard once; trying a job again goes straight to the first step
    if (!this.briefed.has(m.id)) for (const [who, text] of m.intro || []) this.ctx.say(nameOf(who), text, 4.5);
    this.briefed.add(m.id);
    this.next();
  }

  // Where a step's `at` (or `to`) is: a place's name, { x, z }, [x, z], { poi, dx, dz } or
  // { actor } for wherever that character is standing.
  at(spec, road = false) {
    if (Array.isArray(spec)) return { x: spec[0], z: spec[1], h: spec[2] };
    if (spec && spec.actor) { const a = this.director?.actor(spec.actor); return a ? { x: a.x, z: a.z } : { x: NaN, z: NaN }; }
    if (spec && spec.vehicle) {
      // behind a vehicle (its back doors), or beside the driver's door
      const v = this.active.vehicles[spec.vehicle], f = { x: Math.sin(v.h), z: Math.cos(v.h) };
      if (spec.back) return { x: v.x - f.x * (v.m.len / 2 + 0.9), z: v.z - f.z * (v.m.len / 2 + 0.9), h: v.h + Math.PI, y: v.y };
      if (spec.side) return { x: v.x + Math.cos(v.h) * (v.m.wid / 2 + 0.8), z: v.z - Math.sin(v.h) * (v.m.wid / 2 + 0.8), h: v.h, y: v.y };
      return { x: v.x, z: v.z, h: v.h, y: v.y };
    }
    if (spec && spec.poi) { const p = this.ctx.point(spec.poi, road); return { x: p.x + (spec.dx || 0), z: p.z + (spec.dz || 0), h: spec.h ?? p.h }; }
    return this.ctx.point(spec, road);
  }

  // A step with `when: { flag: value }` only runs if the story went that way.
  wanted(s) {
    if (!s.when) return true;
    const f = this.director?.flags || {};
    return Object.entries(s.when).every(([k, v]) => f[k] === v);
  }

  next() {
    const a = this.active;
    if (!a) return;
    a.step++;
    a.t = 0;
    a.state = {};
    const s = a.m.steps[a.step];
    if (!s) return this.complete();
    if (!this.wanted(s)) return this.next();
    const ctx = this.ctx, d = this.director;
    ctx.objective(s.text || '');
    ctx.markers([]);
    switch (s.type) {
      case 'spawn': {
        const at = this.at(s.at, !!s.at.poi && !s.water);
        const v = (a.vehicles[s.key] = ctx.spawnVehicle(s.model, at.x, at.z, s.at.h ?? at.h ?? 0, { color: s.color, driver: s.driver, key: s.key, y: s.y }));
        if (s.target) v.storyTarget = true;
        if (s.health) v.health = s.health;
        break;
      }
      case 'heat':
        ctx.setHeat(s.level);
        if (s.say) ctx.say(nameOf(s.say[0]), s.say[1], 5);
        break;
      case 'say':
        for (const [who, text] of s.lines) ctx.say(nameOf(who), text, 4.5);
        break;
      case 'timer': a.timer = s.seconds; break;
      case 'stopTimer': a.timer = null; break;
      case 'checkpoints': case 'race':
        a.state.k = 0; a.state.time = s.time ?? null;
        if (s.type === 'race') ctx.startRace(s, a.vehicles[s.vehicle]);
        return;
      case 'follow':
        if (s.actor) { d.follow(s.actor, s.on !== false); break; }
        a.state.close = 0; a.state.far = 0;
        ctx.startFollow(a.vehicles[s.key], ctx.point(s.to, true));
        return;
      // ---- the story's people ----
      case 'cast':
        for (const c of s.actors) {
          const at = this.at(c.at);
          d.cast(c.id, at.x, at.z, { h: c.h ?? at.h, pose: c.pose, face: c.face, follow: c.follow, health: c.health, weapon: c.weapon, armsUp: c.armsUp, y: c.y ?? (c.onBoat ? at.y + 0.5 : undefined) });
        }
        break;
      case 'dismiss': for (const id of s.actors) d.dismiss(id); break;
      case 'walk': { const t = this.at(s.to); d.walk(s.actor, t.x, t.z, !!s.run); return s.wait ? undefined : this.next(); }
      case 'gunmen': d.gunmen(s.group, s.spots.map((p) => { const q = this.at(p); return [q.x, q.z]; }), { weapon: s.weapon, alert: s.alert, target: s.target, health: s.health, look: s.look, h: s.h }); break;
      case 'alert': d.alertGroup(s.group); break;
      case 'give': ctx.give(s.weapon, s.rounds, s.armour); break;
      case 'arm': d.actor(s.actor) && Object.assign(d.actor(s.actor), { armed: !!s.weapon, weapon: s.weapon ?? null }); break;
      case 'fire': { const p = this.at(s.at); d.fire(p.x, p.z, s.r ?? 3, s.on !== false); break; }
      case 'props': d.setProps(s.id, (s.list || []).map((p) => ({ ...p, ...this.at(p.at) }))); break;
      case 'flag': Object.assign(d.flags, s.set); break;
      case 'news': ctx.news(s.id); break;
      case 'learn': {
        const got = (d.flags.clues ||= []);
        for (const id of s.clues) if (!got.includes(id)) got.push(id);
        ctx.notice?.('Case notes updated.');
        break;
      }
      // ---- steps that wait ----
      case 'scene': d.play(s.lines, { wide: s.wide }); return;
      case 'choice': d.ask('choice', { id: s.id, prompt: s.prompt, options: s.options }); return;
      case 'board': d.ask('board', { suspects: SUSPECTS }); return;
      case 'examine': d.setClues(s.clues.map((c) => ({ ...c, ...this.at(c.at) }))); return;
      case 'runner': d.runFrom(s.actor, s.route, s.speed, !!s.trap); a.state.far = 0; return;
      case 'getaway': {
        const v = a.vehicles[s.key];
        if (v.m.air) d.getaway(v, { to: this.at(s.to), alt: s.alt });
        else {
          const escort = s.escort ? [a.vehicles[s.escort]] : [];
          ctx.startGetaway(v, s.route, s.cruise ?? 26);
          for (const e of escort) ctx.startGetaway(e, s.route, s.cruise ?? 26, 1.2);
          d.getaway(v, { crew: s.crew ?? 0, crewWeapon: s.weapon, group: s.group ?? s.key, stopAt: s.stopAt, look: s.look, escort });
        }
        a.state.far = 0;
        return;
      }
      case 'time': d.fadeTo(s.caption, () => ctx.setTime(s.hour, s.weather)); return;
      case 'place': {
        const t = this.at(s.at);
        d.fadeTo(s.caption, () => ctx.place(t.x, t.z, s.h ?? t.h ?? 0, s.vehicle ? a.vehicles[s.vehicle] : null));
        return;
      }
      default: return;
    }
    if (INSTANT.has(s.type)) return this.next();
  }

  vehicle(key) { return this.active?.vehicles[key]; }

  fail(reason) {
    const a = this.active;
    if (!a) return;
    this.ctx.banner(a.m.failTitle ?? 'Job failed', reason, 3.5, 'bad');
    this.cleanup();
    this.active = null;
    this.ctx.objective('');
    this.ctx.timer(null);
  }

  complete() {
    const a = this.active;
    this.done.add(a.m.id);
    this.ctx.reward(a.m.reward);
    this.ctx.banner(a.m.doneTitle ?? 'Job done', `+$${a.m.reward.toLocaleString('en-GB')}`, 4, 'good');
    this.cleanup(true);
    this.active = null;
    this.ctx.objective('');
    this.ctx.timer(null);
    this.ctx.completed(a.m);
  }

  cleanup(success = false) {
    this.ctx.endRace?.();
    for (const v of Object.values(this.active.vehicles)) this.ctx.releaseVehicle(v, success);
    this.ctx.markers([]);
    this.director?.reset();
  }

  update(dt) {
    const a = this.active;
    if (!a) return;
    const ctx = this.ctx, d = this.director, p = ctx.player();
    const s = a.m.steps[a.step];
    a.t += dt;
    if (a.timer !== null) {
      a.timer -= dt;
      ctx.timer(a.timer);
      if (a.timer <= 0) return this.fail('Out of time.');
    } else if (!['checkpoints', 'race'].includes(s.type)) ctx.timer(null);
    // a mission car that is wrecked or sunk ends the job (unless wrecking it is the point)
    for (const [key, v] of Object.entries(a.vehicles)) {
      if (v.storyTarget || (s.type === 'destroy' && s.key === key)) continue;
      if (v.wrecked || v.sinking || v.health <= 0) return this.fail(key === 'hal' ? 'Halloran got away.' : 'The vehicle was wrecked.');
    }
    // people the job needs alive
    for (const id of [...(a.m.protect || []), ...(s.protect ? [s.protect] : [])]) {
      const who = d?.actors.get(id);
      if (who && who.dead) return this.fail(`${who.name} is dead.`);
    }
    const inCar = (key) => (key === true ? !!p.vehicle : p.vehicle && p.vehicle === a.vehicles[key]);
    switch (s.type) {
      case 'useVehicle': {
        const v = a.vehicles[s.key] || ctx.namedVehicle(s.key);
        if (v && !a.vehicles[s.key]) a.vehicles[s.key] = v;
        ctx.markers([{ x: v.x, z: v.z, kind: 'target', vehicle: true }]);
        if (p.vehicle === v) this.next();
        break;
      }
      case 'leaveVehicle':
        if (!p.vehicle) this.next();
        break;
      case 'goto': {
        const t = this.at(s.at, !!s.inVehicle);
        if (s.inVehicle && !inCar(s.inVehicle)) {
          const v = s.inVehicle === true ? null : a.vehicles[s.inVehicle];
          ctx.objective(v ? `Get back in the ${v.m.name}.` : s.inVehicle === true ? 'Get a vehicle.' : s.text);
          ctx.markers(v ? [{ x: v.x, z: v.z, kind: 'target', vehicle: true }] : []);
          break;
        }
        if (s.onFoot && p.vehicle) { ctx.objective(s.text); ctx.markers([{ x: t.x, z: t.z, kind: 'mission', r: s.radius }]); if (Math.hypot(p.x - t.x, p.z - t.z) < s.radius + 8) ctx.objective('Get out and go on foot.'); break; }
        ctx.objective(s.noHeat && ctx.heat() > 0 ? 'Lose the police first.' : s.text);
        ctx.markers(s.silent ? [] : [{ x: t.x, z: t.z, kind: 'mission', r: s.radius }]);
        if (Math.hypot(p.x - t.x, p.z - t.z) < s.radius && !(s.noHeat && ctx.heat() > 0)) {
          if (s.clearsHeat) ctx.clearHeat();
          this.next();
        }
        break;
      }
      case 'loseHeat':
        if (ctx.heat() === 0) this.next();
        break;
      case 'checkpoints': {
        if (!inCar(s.vehicle)) { ctx.objective(`Get back in the ${a.vehicles[s.vehicle].m.name}.`); ctx.markers([{ ...a.vehicles[s.vehicle], kind: 'target', vehicle: true }]); break; }
        const v = a.vehicles[s.vehicle];
        if (s.maxDamage && 100 - v.health > s.maxDamage) return this.fail('You wrecked the customer\'s car.');
        if (a.state.time !== null) { a.state.time -= dt; ctx.timer(a.state.time); if (a.state.time <= 0) return this.fail('Too slow.'); }
        const [x, z] = s.points[a.state.k];
        const nxt = s.points[a.state.k + 1];
        ctx.objective(`${s.text} ${a.state.k + 1}/${s.points.length}`);
        ctx.markers([{ x, z, kind: 'mission', r: 7, checkpoint: true }, ...(nxt ? [{ x: nxt[0], z: nxt[1], kind: 'mission', r: 7, checkpoint: true, faint: true }] : [])]);
        if (Math.hypot(p.x - x, p.z - z) < 8) {
          ctx.checkpoint();
          a.state.k++;
          if (a.state.k >= s.points.length) this.next();
        }
        break;
      }
      case 'race': {
        const v = a.vehicles[s.vehicle];
        if (!inCar(s.vehicle)) { ctx.objective(`Get back in the ${v.m.name}!`); break; }
        const [x, z] = s.points[a.state.k];
        const place = ctx.racePlace(a.state.k, x, z);
        ctx.objective(`${s.text} Checkpoint ${a.state.k + 1}/${s.points.length} · Position ${place}/${s.racers + 1}`);
        ctx.markers([{ x, z, kind: 'mission', r: 8, checkpoint: true }]);
        if (Math.hypot(p.x - x, p.z - z) < 9) {
          ctx.checkpoint();
          a.state.k++;
          if (a.state.k >= s.points.length) {
            if (ctx.racePlace(a.state.k, x, z) === 1) this.next();
            else return this.fail('Someone beat you to the line.');
          }
        }
        if (ctx.raceFinishedBy() > 0 && a.state.k < s.points.length) return this.fail('Someone beat you to the line.');
        break;
      }
      case 'follow': {
        const v = a.vehicles[s.key];
        const dd = Math.hypot(v.x - p.x, v.z - p.z);
        ctx.markers([{ x: v.x, z: v.z, kind: 'target', vehicle: true }]);
        a.state.close = dd < s.near ? a.state.close + dt : Math.max(0, a.state.close - dt);
        a.state.far = dd > s.far ? a.state.far + dt : 0;
        ctx.objective(dd > s.far * 0.75 ? 'Catch up, you are losing him!' : dd < s.near * 1.6 ? 'Back off, he will see you!' : s.text);
        if (a.state.close > 3) return this.fail('Halloran spotted you.');
        if (a.state.far > 6) return this.fail('You lost him.');
        if (ctx.followArrived(v)) this.next();
        break;
      }
      // ---- the story's steps ----
      case 'walk': if (d.arrived(s.actor)) this.next(); break;
      case 'scene': if (!d.scene) this.next(); break;
      case 'choice':
        if (d.pending) break;
        if (!a.state.said) {
          a.state.said = true;
          const o = s.options.find((x) => x.id === d.flags[s.id]);
          if (o?.lines) d.play(o.lines);
        }
        if (!d.scene) this.next();
        break;
      case 'board': if (!d.pending) this.next(); break;
      case 'hold': if (a.t >= s.seconds) this.next(); break;
      case 'time': case 'place': if (!d.fade) this.next(); break;
      case 'fight': {
        const left = d.left(s.group);
        ctx.objective(left ? `${s.text}${s.count === false ? '' : ` (${left} left)`}` : '');
        ctx.markers(d.hostiles.filter((o) => o.group === s.group && !o.dead && !o.out).map((o) => ({ x: o.x, z: o.z, kind: 'target', small: true, y: o.y })));
        if (!left) this.next();
        break;
      }
      case 'examine': {
        const left = d.clues.filter((c) => !c.done);
        if (!left.length && !d.scene) { this.next(); break; }
        ctx.objective(left.length ? `${s.text} (${d.clues.length - left.length}/${d.clues.length})` : '');
        ctx.markers(left.map((c) => ({ x: c.x, z: c.z, kind: 'clue', r: 1.2 })));
        break;
      }
      case 'runner': {
        const r = d.actor(s.actor);
        if (!r) return this.fail(`${nameOf(s.actor)} got away.`);
        if (r.caught || r.down > 0 || r.dead) {
          if (r.dead && s.alive !== false) return this.fail(`${r.name} is dead. You needed him talking.`);
          if (!r.caught) d.caught(r);
          this.next();
          break;
        }
        const dd = Math.hypot(r.x - p.x, r.z - p.z);
        ctx.markers([{ x: r.x, z: r.z, kind: 'target', y: r.y }]);
        ctx.objective(dd > (s.far ?? 60) * 0.7 ? `Don't lose ${r.name}!` : s.text);
        a.state.far = dd > (s.far ?? 60) ? a.state.far + dt : 0;
        if (a.state.far > 5) return this.fail(`${r.name} got away.`);
        break;
      }
      case 'getaway': {
        const v = a.vehicles[s.key];
        const f = d.flee.find((x) => x.v === v);
        if (!f || f.stopped || v.health <= 0 || v.wrecked || v.sinking) { this.next(); break; }
        const dd = Math.hypot(v.x - p.x, v.z - p.z);
        ctx.markers([{ x: v.x, z: v.z, kind: 'target', vehicle: true, y: v.y }]);
        ctx.objective(dd > (s.far ?? 200) * 0.7 ? 'They are getting away!' : s.text);
        a.state.far = dd > (s.far ?? 200) ? a.state.far + dt : 0;
        // close enough to make them give up (a boat pulled alongside)
        if (s.catch && dd < s.catch) { d.stop(f); this.next(); break; }
        const home = s.to && v.m.air && Math.hypot(v.x - this.at(s.to).x, v.z - this.at(s.to).z) < 25;
        const end = ctx.getawayDone?.(v);
        if (end && s.arrive) { d.stop(f); this.next(); break; }
        if (a.state.far > 8 || home || end) return this.fail(s.lost ?? 'They got away.');
        break;
      }
      case 'destroy': {
        const v = a.vehicles[s.key];
        ctx.markers([{ x: v.x, z: v.z, kind: 'target', vehicle: true, y: v.y }]);
        if (v.wrecked || v.sinking || v.health <= 0) this.next();
        break;
      }
      default:
        break;
    }
  }
}
