// Weather: a slow chain of conditions (clear, overcast, rain, storm, fog). Each one sets targets
// for cloud cover, rain, fog and wind, and the live values ease towards them, so a change rolls
// in over a minute or so rather than switching. Rain wets the roads (less grip, darker asphalt);
// they dry slowly once it stops. Storms throw lightning: the flash comes at once, the thunder a
// moment later, later still the further off the strike was. Pure logic: no rendering here.
import { mulberry32, clamp } from './util.js';

export const KINDS = {
  clear: { name: 'Clear', cloud: 0.22, rain: 0, fog: 0, wind: 0.15 },
  cloudy: { name: 'Overcast', cloud: 0.8, rain: 0, fog: 0.12, wind: 0.35 },
  rain: { name: 'Rain', cloud: 0.92, rain: 0.6, fog: 0.3, wind: 0.45 },
  storm: { name: 'Storm', cloud: 1, rain: 1, fog: 0.45, wind: 1 },
  fog: { name: 'Fog', cloud: 0.6, rain: 0, fog: 1, wind: 0.05 },
};

// what tends to follow what, with weights
const NEXT = {
  clear: [['clear', 2], ['cloudy', 4], ['fog', 1]],
  cloudy: [['clear', 3], ['rain', 3], ['storm', 1], ['fog', 1]],
  rain: [['cloudy', 3], ['storm', 2], ['clear', 1]],
  storm: [['rain', 3], ['cloudy', 2]],
  fog: [['clear', 2], ['cloudy', 2]],
};

// how long each condition lasts, in seconds of play (a whole day is 16 minutes)
const SPELL = { clear: [150, 300], cloudy: [80, 160], rain: [90, 170], storm: [70, 130], fog: [70, 140] };

export const WET_GRIP = 0.3;  // soaked roads lose this share of their grip
export const SOAK_TIME = 18;  // seconds of heavy rain to soak the roads
export const DRY_TIME = 110;  // seconds for soaked roads to dry out
const EASE = 22;              // seconds for the sky to go most of the way to a new condition
export const THUNDER_SPEED = 343; // metres a second: count the seconds after the flash

export class Weather {
  constructor(seed = 5, kind = 'clear') {
    this.r = mulberry32(seed);
    this.kind = kind;
    this.cloud = 0; this.rain = 0; this.fog = 0; this.wind = 0;
    this.snap(kind);
    this.wet = 0;
    this.timer = this.spell(kind);
    this.hold = false;    // keep the current condition (set from the console, or by tests)
    this.flash = 0;       // brightness of the lightning right now, 0..1
    this.strikes = [];    // recent bolts, for drawing: { x, z, t (age in s), seed }
    this.nextStrike = 5;
  }

  get name() { return KINDS[this.kind].name; }

  spell(kind) { const [a, b] = SPELL[kind]; return a + (b - a) * this.r(); }

  // jump straight to a condition's sky (no easing)
  snap(kind) {
    const k = KINDS[kind];
    this.cloud = k.cloud; this.rain = k.rain; this.fog = k.fog; this.wind = k.wind;
  }

  // Change the weather: it rolls in as usual, or at once with `now` (the roads soak at once too).
  set(kind, now = false) {
    if (!KINDS[kind]) return;
    this.kind = kind;
    this.timer = this.spell(kind);
    if (now) { this.snap(kind); this.wet = KINDS[kind].rain > 0 ? 1 : 0; }
  }

  choose() {
    const opts = NEXT[this.kind];
    let total = 0;
    for (const [, w] of opts) total += w;
    let x = this.r() * total;
    for (const [k, w] of opts) { x -= w; if (x <= 0) return k; }
    return opts[opts.length - 1][0];
  }

  // How much grip the roads have left: 1 when dry.
  grip() { return 1 - WET_GRIP * this.wet; }

  // How far the police (and anyone else) can see, as a share of a clear day's range.
  visibility() { return 1 - 0.4 * Math.max(this.fog, this.rain * 0.55); }

  update(dt, events = [], focus = null) {
    if (!this.hold) {
      this.timer -= dt;
      if (this.timer <= 0) {
        const before = this.kind;
        this.kind = this.choose();
        this.timer = this.spell(this.kind);
        if (this.kind !== before) events.push({ type: 'weather', kind: this.kind, from: before });
      }
    }
    const k = KINDS[this.kind], e = 1 - Math.exp(-dt / EASE * 2.3);
    this.cloud += (k.cloud - this.cloud) * e;
    this.fog += (k.fog - this.fog) * e;
    this.wind += (k.wind - this.wind) * e;
    // rain follows the clouds in and stops before they clear
    this.rain += (k.rain - this.rain) * e * (k.rain > this.rain ? 0.7 : 1.4);
    this.rain = clamp(Math.min(this.rain, this.cloud), 0, 1);
    if (k.rain === 0 && this.rain < 0.002) this.rain = 0;
    // the roads soak quickly in heavy rain and dry slowly
    if (this.rain > 0.05) this.wet = Math.min(1, this.wet + (this.rain * dt) / SOAK_TIME);
    else this.wet = Math.max(0, this.wet - dt / DRY_TIME);
    this.stepLightning(dt, events, focus);
  }

  stepLightning(dt, events, focus) {
    for (const s of this.strikes) s.t += dt;
    this.strikes = this.strikes.filter((s) => s.t < 0.8);
    // a flash flickers: bright, a dip, a second stroke, then it fades
    this.flash = 0;
    for (const s of this.strikes) {
      const t = s.t;
      const f = t < 0.05 ? 1 : t < 0.11 ? 0.25 : t < 0.17 ? 0.8 : Math.exp(-(t - 0.17) * 9) * 0.6;
      this.flash = Math.max(this.flash, f * s.power);
    }
    if (this.kind !== 'storm' || this.rain < 0.55) { this.nextStrike = Math.max(this.nextStrike, 3); return; }
    this.nextStrike -= dt;
    if (this.nextStrike > 0) return;
    this.nextStrike = 5 + this.r() * 13;
    const a = this.r() * Math.PI * 2, d = 140 + this.r() * 560;
    const fx = focus?.x ?? 0, fz = focus?.z ?? 0;
    const s = { x: fx + Math.sin(a) * d, z: fz + Math.cos(a) * d, t: 0, dist: d, power: 1 - (d - 140) / 900, seed: Math.floor(this.r() * 1e6) };
    this.strikes.push(s);
    events.push({ type: 'lightning', x: s.x, z: s.z, dist: d, delay: d / THUNDER_SPEED });
  }
}
