// Pure logic behind a few HUD details, kept out of hud.js so the tests can run it in Node:
// how long a subtitle stays up, which lines to drop as repeats, where map labels go so they
// don't pile up, and which spot the current objective's GPS route should lead to.

// Seconds a line stays on screen: a floor, plus reading time by length. `given` (what the caller
// asked for) is kept when it is longer, so a short line never flashes by faster than before.
export function subtitleSeconds(text, given = 0) {
  const len = String(text ?? '').length;
  return Math.min(10, Math.max(given, 2.2 + len * 0.055));
}

// A subtitle said in the last `cooldown` seconds is dropped, so a trigger that fires again while
// you walk about cannot repeat a line.
export class SubtitleFilter {
  constructor(cooldown = 45) { this.cooldown = cooldown; this.said = new Map(); this.now = 0; }
  tick(dt) { this.now += dt; }
  // true when the line may be shown (and records it)
  allow(who, text) {
    const key = who + '|' + text;
    const last = this.said.get(key);
    if (last !== undefined && this.now - last < this.cooldown) return false;
    this.said.set(key, this.now);
    return true;
  }
}

const area = (r) => Math.max(0, r.w) * Math.max(0, r.h);
export function overlapArea(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

// Offsets to try around a label's first spot, as fractions of its width and height.
const SPOTS = [[0, 0], [0, 1.15], [0, -1.15], [0.8, 0.55], [-0.8, 0.55], [0.8, -0.55], [-0.8, -0.55], [0, 2.3], [0, -2.3]];

// Place labels greedily, highest `prio` first (ties keep their order). Each item is
// { text, x, y, w, h, prio, ignoreObstacles? }: x is the centre and y the baseline of its first
// choice, w and h its size. `obstacles` are rects ({ x, y, w, h } with top-left corner) that
// labels keep clear of, `bounds` { x, y, w, h } keeps them on the canvas. A label takes the first
// spot that is free; failing that, the least bad one is drawn faded if the clash is small and
// skipped if not. Returns [{ item, x, y, alpha }] for the labels to draw.
export function placeLabels(items, { obstacles = [], bounds = null, pad = 2 } = {}) {
  const order = items.map((item, i) => ({ item, i })).sort((a, b) => (b.item.prio ?? 0) - (a.item.prio ?? 0) || a.i - b.i);
  const taken = [], out = [];
  for (const { item } of order) {
    const { w, h } = item;
    let best = null;
    for (const [fx, fy] of SPOTS) {
      const x = item.x + fx * (w / 2 + 4), y = item.y + fy * h;
      const r = { x: x - w / 2 - pad, y: y - h - pad, w: w + pad * 2, h: h + pad * 2 };
      if (bounds && (r.x < bounds.x || r.y < bounds.y || r.x + r.w > bounds.x + bounds.w || r.y + r.h > bounds.y + bounds.h)) continue;
      let hit = 0;
      for (const t of taken) hit += overlapArea(r, t);
      if (!item.ignoreObstacles) for (const o of obstacles) hit += overlapArea(r, o);
      if (!best || hit < best.hit) best = { x, y, r, hit };
      if (hit === 0) break;
    }
    if (!best) continue;
    const frac = best.hit / area(best.r);
    if (frac > 0.3) continue;
    taken.push(best.r);
    out.push({ item, x: best.x, y: best.y, alpha: frac === 0 ? 1 : 0.45 });
  }
  return out;
}

// Where the objective's route should lead: the nearest real marker (not a faint look-ahead one,
// not a gunman) among the current job's markers, or null. A waypoint the player set wins.
export function pickObjectiveTarget(marks, from, hasWaypoint = false) {
  if (hasWaypoint || !marks?.length) return null;
  let best = null, bd = Infinity;
  for (const m of marks) {
    if (!Number.isFinite(m.x) || !Number.isFinite(m.z) || m.faint || m.small) continue;
    const d = Math.hypot(m.x - from.x, m.z - from.z);
    if (d < bd) { bd = d; best = m; }
  }
  return best ? { x: best.x, z: best.z, vehicle: !!best.vehicle } : null;
}
