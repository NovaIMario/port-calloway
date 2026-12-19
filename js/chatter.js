// Talking to passers-by on foot: G (d-pad up) to greet whoever is in front of you, X (d-pad down)
// to have a go at them. Most people say hello back; some don't. Pick a fight and they might take
// you up on it, give it back, or walk off quickly. With a gun out, nobody stays to chat.
import { WEAPONS } from './combat.js';

const REACH = 4;

const YOU = {
  greet: ['Evening.', 'Alright?', 'Nice night for it.', 'How are you doing?', 'Morning.', 'Hey there.'],
  taunt: ['What are you looking at?', 'Nice shoes. Did your mum pick them?', 'Walk faster.', "You're in my way, pal.", 'Got a problem?'],
};
const THEM = {
  friendly: ['Evening, love.', 'Not bad, you?', 'Mind how you go.', 'Lovely evening.', "Can't complain.", 'Alright, mate.', 'Hello yourself.'],
  again: ['Yes, hello. Again.', "We've done this.", 'Still here, are you?'],
  wet: ['Lovely weather for gulls.', "It's chucking it down!", 'Should have brought a brolly.'],
  late: ["Bit late for chit-chat, isn't it?", 'Go home, mate.'],
  cold: ['Do I know you?', '...', 'No thanks.', "I'm not buying anything."],
  back: ['Say that again. Go on.', 'Get lost.', 'Charming.', "You'll want to watch your mouth.", 'Oh, grow up.'],
  fight: ['Right. You asked for it.', "Come on then!", "That's it!"],
  scared: ["I don't want any trouble!", 'Leave me alone!', 'Help!'],
  gun: ['Whoa! Put that away!', "Don't shoot!", 'Please, I have kids!'],
};

export class Chatter {
  constructor(world, peds, seed = 7) {
    this.world = world;
    this.peds = peds;
    this.s = seed;
    this.wait = 0;
  }

  r() { this.s = (this.s * 16807) % 2147483647; return this.s / 2147483647; }
  pick(list) { return list[Math.floor(this.r() * list.length)]; }

  // Whoever is closest in front of you, near enough to talk to.
  target() {
    const pl = this.world.player;
    if (pl.vehicle || pl.down || pl.health <= 0) return null;
    const fx = Math.sin(pl.h), fz = Math.cos(pl.h);
    let best = null, bd = REACH;
    for (const p of this.world.peds) {
      if (p.dead || p.down || p.cop || p.actor || p.gang || p.fare || p.phone || p.state === 'flee' || p.state === 'fight' || p.state === 'board' || p.state === 'hail') continue;
      const dx = p.x - pl.x, dz = p.z - pl.z, d = Math.hypot(dx, dz);
      if (d >= bd || d < 0.01 || (dx * fx + dz * fz) / d < 0.3 || Math.abs(p.y - pl.y) > 1.5) continue;
      best = p; bd = d;
    }
    return best;
  }

  // kind: 'greet' or 'taunt'. Returns what was said: [{ who, text }, ...], or null.
  talk(kind, dt = 0) {
    if (this.wait > 0) return null;
    const p = this.target();
    if (!p) return null;
    this.wait = 1.4;
    const w = this.world, pl = w.player, W = WEAPONS[pl.weapon];
    const said = [{ who: 'You', text: this.pick(YOU[kind]) }];
    const name = p.name ?? 'Passer-by';
    const armed = !W.melee && pl.aiming;
    p.met = (p.met || 0) + 1;
    if (armed) {
      said.push({ who: name, text: this.pick(THEM.gun) });
      this.peds.flee(p, pl.x, pl.z, 6);
      p.armsUp = true;
      return said;
    }
    // the same person, the same mood every time (it comes from who they are)
    const mood = ((p.seed ?? 0.5) * 7.31) % 1;
    if (kind === 'greet') {
      const rain = w.weather?.rain > 0.3, late = w.tod > 23 || w.tod < 5;
      const text = p.met > 1 && this.r() < 0.6 ? this.pick(THEM.again)
        : mood < 0.2 ? this.pick(THEM.cold)
        : rain && this.r() < 0.5 ? this.pick(THEM.wet)
        : late && this.r() < 0.4 ? this.pick(THEM.late)
        : this.pick(THEM.friendly);
      said.push({ who: name, text });
      Object.assign(p, { state: 'chat', chatT: 2.2 });
      return said;
    }
    // a taunt: the tough ones fight, the timid ones go, everyone else gives it back
    p.taunted = (p.taunted || 0) + 1;
    const tough = mood > 0.7 || p.taunted >= 3;
    if (tough) {
      said.push({ who: name, text: this.pick(THEM.fight) });
      Object.assign(p, { state: 'fight', fightT: 10, swingT: 0.6, armsUp: false });
    } else if (mood < 0.3) {
      said.push({ who: name, text: this.pick(THEM.scared) });
      this.peds.flee(p, pl.x, pl.z, 4);
    } else {
      said.push({ who: name, text: this.pick(THEM.back) });
      Object.assign(p, { state: 'chat', chatT: 1.6 });
    }
    return said;
  }

  update(dt) { this.wait = Math.max(0, this.wait - dt); }
}
