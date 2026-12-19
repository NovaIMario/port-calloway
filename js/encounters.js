// Things that happen in the street while you are about: a bag snatched off someone, or a mugging
// round a corner. Run the thief down (or knock them over) and the owner pays you for your trouble.
// Leave it, and they are gone. Only when nothing else is going on: no job, no police after you.

const LOOKS = [
  { shirt: 0x22252b, trousers: 0x1c1c1c, hair: 0x101010, sleeves: true, top: 'hoodie' },
  { shirt: 0x3a3f2a, trousers: 0x2a2f38, hair: 0x2a1a10, sleeves: true, top: 'hoodie' },
];
const SHOUT = {
  snatch: ['Stop! Thief! My bag!', 'He took my bag! Somebody stop him!', 'My purse! Stop him!'],
  mug: ["Help! He's got a knife!", 'Please, just take it!'],
  thanks: ['Oh, thank you! Here, take this.', "You're a star. That's for your trouble.", 'Bless you. My whole life is in that bag.'],
};
const TIME_LIMIT = 50;

export class Encounters {
  constructor(world, peds, seed = 11) {
    this.world = world;
    this.peds = peds;
    this.s = seed;
    this.cool = 60;     // seconds until the next one may happen
    this.now = null;    // { kind, thief, victim, t, running }
    this.out = [];      // what to show: { say: [who, text] } | { notice } | { reward }
  }

  r() { this.s = (this.s * 16807) % 2147483647; return this.s / 2147483647; }
  pick(l) { return l[Math.floor(this.r() * l.length)]; }

  // quiet: true when it's alright for something to happen (no job, no heat, not in a cut scene)
  update(dt, quiet) {
    const e = this.now;
    if (e) return this.step(e, dt);
    this.cool -= dt;
    if (this.cool > 0 || !quiet) return;
    this.cool = 90 + this.r() * 80;
    this.start(this.r() < 0.6 ? 'snatch' : 'mug');
  }

  start(kind) {
    const w = this.world, pl = w.player;
    if (pl.vehicle && pl.vehicle.speed > 8) return;
    // somebody walking along, not too near and not too far
    const victims = w.peds.filter((p) => p.state === 'walk' && !p.dead && !p.down && !p.cop && !p.actor && !p.gang && !p.fare && !p.phone
      && Math.hypot(p.x - pl.x, p.z - pl.z) > 18 && Math.hypot(p.x - pl.x, p.z - pl.z) < 45);
    if (!victims.length) return;
    const v = victims[Math.floor(this.r() * victims.length)];
    const fx = Math.sin(v.h), fz = Math.cos(v.h);
    const thief = this.peds.make(v.x + fx * 1.1, v.z + fz * 1.1, { ...this.pick(LOOKS), walk: 1.5 });
    thief.thief = true;
    thief.name = kind === 'mug' ? 'Mugger' : 'Thief';
    this.now = { kind, thief, victim: v, t: 0, running: kind === 'snatch' };
    v.robbed = true;
    Object.assign(v, { state: 'held', faceH: Math.atan2(thief.x - v.x, thief.z - v.z), armsUp: true, speed: 0 });
    if (kind === 'snatch') this.run(thief, v);
    else Object.assign(thief, { state: 'held', faceH: Math.atan2(v.x - thief.x, v.z - thief.z), armsUp: false });
    this.out.push({ say: [v.name ?? 'Passer-by', this.pick(SHOUT[kind])] });
    this.out.push({ notice: kind === 'mug' ? 'Someone is being mugged nearby.' : 'A bag snatch! Catch the thief.' });
  }

  run(thief, from) { this.peds.flee(thief, from.x, from.z, 2); thief.armsUp = false; }

  step(e, dt) {
    const w = this.world, pl = w.player, th = e.thief;
    e.t += dt;
    const d = Math.hypot(th.x - pl.x, th.z - pl.z);
    // a mugger stays put until you come near, then runs
    if (!e.running && d < 14) { e.running = true; this.run(th, pl); this.out.push({ say: [e.victim.name ?? 'Passer-by', 'He took my wallet!'] }); }
    if (e.running && !th.down && !th.dead) {
      // keep running from you (or from the victim, until you show up)
      const from = d < 60 ? pl : e.victim;
      th.state = 'flee'; th.fleeT = 2; th.fx = from.x; th.fz = from.z;
      // caught: you run into them, and they go flying
      if (d < 1.3 && !pl.vehicle) w.knockDown(th, (th.x - pl.x) * 3, (th.z - pl.z) * 3, 6, pl);
    }
    if (th.dead) {
      // that was not what they meant
      this.now = null; e.victim.robbed = false;
      if (!e.victim.dead) this.peds.flee(e.victim, th.x, th.z, 6);
      this.out.push({ say: [e.victim.name ?? 'Passer-by', "You killed him! Over a bag!"] });
      return;
    }
    if (th.down) return this.end(e, true);
    if (!w.peds.includes(th) || d > 160 || e.t > TIME_LIMIT) return this.end(e, false);
  }

  end(e, won) {
    const v = e.victim, th = e.thief;
    this.now = null;
    v.robbed = false;
    if (!v.dead && !v.down) { v.state = 'return'; v.armsUp = false; }
    if (won) {
      const reward = 100 + Math.round(this.r() * 8) * 25;
      this.out.push({ say: [v.name ?? 'Passer-by', this.pick(SHOUT.thanks)] }, { reward, notice: `Got it back. +$${reward}` });
      th.thief = false; // when they get up, they're just someone running off
    } else {
      this.out.push({ notice: e.kind === 'mug' ? 'The mugger got away.' : 'The thief got away.' });
      if (this.world.peds.includes(th)) { th.thief = false; th.state = 'return'; }
    }
  }

  // Where to point the player: the thief.
  marks() {
    const th = this.now?.thief;
    return th ? [{ x: th.x, z: th.z, y: th.y, kind: 'target' }] : [];
  }

  // A job started, or the police turned up: call it off quietly.
  cancel() {
    if (!this.now) return;
    const { thief, victim } = this.now;
    this.now = null;
    victim.robbed = false; victim.state = 'return'; victim.armsUp = false;
    if (this.world.peds.includes(thief)) { thief.thief = false; this.peds.flee(thief, victim.x, victim.z, 4); }
  }
}
