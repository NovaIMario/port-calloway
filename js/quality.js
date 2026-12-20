// Graphics quality: the presets (what each level changes) and the Auto logic that steps the level
// down when the game runs slowly and back up when there is plenty of room. Pure: no DOM, no three.js.
export const LEVELS = ['low', 'medium', 'high'];
export const CHOICES = ['low', 'medium', 'high', 'auto'];
export const QUALITY_KEY = 'port-calloway-quality';

export const PRESETS = {
  low:    { maxRatio: 0.75, shadows: false, shadowMap: 1024, samples: 0, glow: false, bloomScale: 0.25, lamps: 0, envEvery: 10000 },
  medium: { maxRatio: 1.25, shadows: true,  shadowMap: 2048, samples: 2, glow: true,  bloomScale: 0.5,  lamps: 3, envEvery: 4000 },
  high:   { maxRatio: 2,    shadows: true,  shadowMap: 2048, samples: 4, glow: true,  bloomScale: 0.5,  lamps: 6, envEvery: 2500 },
};

// the canvas pixel ratio for a level on a screen with this devicePixelRatio
export function pixelRatioFor(level, dpr = 1) {
  const p = PRESETS[level] || PRESETS.high;
  return Math.max(0.5, Math.min(dpr || 1, p.maxRatio));
}

export function normalizeChoice(v) { return CHOICES.includes(v) ? v : 'auto'; }

export function fpsOf(frameMs) {
  if (!frameMs.length) return 0;
  let sum = 0;
  for (const t of frameMs) sum += t;
  return sum > 0 ? 1000 * frameMs.length / sum : 0;
}

export const AUTO = { down: 45, up: 58, warmup: 2, window: 4, upWindows: 8 };

// The decision for one finished window of frame times: 'down', 'up' or null.
// `calm` is how many windows in a row have been fast enough; `upNeed` how many are required.
export function autoStep(level, avgFps, calm, upNeed = AUTO.upWindows) {
  const i = LEVELS.indexOf(level);
  if (avgFps > 0 && avgFps < AUTO.down) return i > 0 ? 'down' : null;
  if (avgFps > AUTO.up && calm + 1 >= upNeed) return i < LEVELS.length - 1 ? 'up' : null;
  return null;
}

// Feeds frame times (ms); every few seconds it judges the average and may change the level.
// Hysteresis: a quick drop after stepping up doubles how long it waits before trying again.
export class AutoTuner {
  constructor(level = 'high') {
    this.level = level;
    this.reset();
    this.calm = 0;
    this.upNeed = AUTO.upWindows;
    this.justUp = false;
  }
  reset() { this.frames = []; this.time = 0; this.warm = AUTO.warmup; }
  // returns the new level when it changes, else null
  push(ms) {
    if (!(ms > 0) || ms > 1000) return null;          // a hidden tab or a load hitch, not the speed of the game
    const s = ms / 1000;
    if (this.warm > 0) { this.warm -= s; return null; } // shader compiles on the first frames
    this.frames.push(ms);
    this.time += s;
    if (this.time < AUTO.window) return null;
    const fps = fpsOf(this.frames);
    const act = autoStep(this.level, fps, this.calm, this.upNeed);
    this.frames = []; this.time = 0;
    if (act === 'down') {
      if (this.justUp) this.upNeed = Math.min(64, this.upNeed * 2);
      this.justUp = false; this.calm = 0;
      return this.set(LEVELS[LEVELS.indexOf(this.level) - 1]);
    }
    if (act === 'up') {
      this.justUp = true; this.calm = 0;
      return this.set(LEVELS[LEVELS.indexOf(this.level) + 1]);
    }
    this.calm = fps > AUTO.up ? this.calm + 1 : 0;
    if (this.calm > 2) this.justUp = false;
    return null;
  }
  set(level) { this.level = level; this.reset(); return level; }
}
