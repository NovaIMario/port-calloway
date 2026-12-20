// The cars' shapes, as plain arrays (no three.js here, so they can be checked in Node).
// Every model faces +z with its origin on the ground between the axles, as physics.js has it.
//
// A body is one loft: rings across the car (floor, wheel wells, sills, sides, shoulder, side
// glass, roof edge, roof) set out along its length. Two curves per kind, the top line down the
// middle and the belt line along the shoulders, give the bonnet, windscreen, roof, rear window
// and boot; where the top rises above the belt the ring opens into a glasshouse, elsewhere it
// lies flat as a bonnet or boot lid. The ends are rounded in plan and capped, and the lights,
// grille, plates, mirrors and the rest are set on top. Wheels are built once per style at unit
// size and scaled per model.
import { MODELS } from '../physics.js';

// What a vertex is made of (aMat.x), and which light it belongs to (aMat.w).
export const ZONE = { FIXED: 0, PAINT: 1, GLASS: 2, DECAL: 3, RIM: 4 };
export const LIGHT = { NONE: 0, HEAD: 1, DRL: 2, TAIL: 3, BRAKE: 4, REVERSE: 5, IND_L: 6, IND_R: 7, RED: 8, BLUE: 9, WHITE: 10, TAXI: 11, PLATE: 12 };
// The decal atlas (vehicle-tex.js draws it): 8 x 8 tiles of 128 x 64 px. Tiles 0-55 are number
// plates, 56 says TAXI, 57-58 together say POLICE.
export const ATLAS = { cols: 8, rows: 8, plates: 56, taxi: 56, police: 57 };
export function tileUV(k, span = 1) {
  const c = k % ATLAS.cols, r = Math.floor(k / ATLAS.cols);
  return { u0: c / ATLAS.cols, u1: (c + span) / ATLAS.cols, v0: 1 - (r + 1) / ATLAS.rows, v1: 1 - r / ATLAS.rows };
}

const s2l = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const linear = (hex) => [s2l(((hex >> 16) & 255) / 255), s2l(((hex >> 8) & 255) / 255), s2l((hex & 255) / 255)];
const fin = (hex, zone, rough, metal, light = 0) => ({ col: linear(hex), zone, rough, metal, light });
export const FIN = {
  paint: fin(0xffffff, ZONE.PAINT, 0.35, 0),
  under: fin(0x121316, ZONE.FIXED, 0.95, 0),
  well: fin(0x0b0c0e, ZONE.FIXED, 0.95, 0),
  black: fin(0x141518, ZONE.FIXED, 0.6, 0), // textured plastic
  gloss: fin(0x08090a, ZONE.FIXED, 0.12, 0), // piano black
  chrome: fin(0xe4e8ee, ZONE.FIXED, 0.07, 1),
  satin: fin(0xa4aab2, ZONE.FIXED, 0.32, 1),
  carbon: fin(0x16171a, ZONE.FIXED, 0.3, 0.2),
  glass: fin(0x0a0d11, ZONE.GLASS, 0.03, 0),
  grille: fin(0x0c0d0f, ZONE.FIXED, 0.5, 0.25),
  mesh: fin(0x1c1e21, ZONE.FIXED, 0.55, 0.4),
  liner: fin(0x1c1e21, ZONE.FIXED, 0.85, 0),
  housing: fin(0x30343a, ZONE.FIXED, 0.18, 0.9),
  head: fin(0xd8dfe8, ZONE.FIXED, 0.05, 1, LIGHT.HEAD),
  drl: fin(0xeef2f6, ZONE.FIXED, 0.12, 0, LIGHT.DRL),
  tail: fin(0x6e0a0e, ZONE.FIXED, 0.1, 0, LIGHT.TAIL),
  tailDark: fin(0x2a0507, ZONE.FIXED, 0.1, 0.3),
  brake: fin(0x5e080b, ZONE.FIXED, 0.1, 0, LIGHT.BRAKE),
  reverse: fin(0xc4c8ce, ZONE.FIXED, 0.08, 0.6, LIGHT.REVERSE),
  indL: fin(0xa8640e, ZONE.FIXED, 0.12, 0, LIGHT.IND_L),
  indR: fin(0xa8640e, ZONE.FIXED, 0.12, 0, LIGHT.IND_R),
  red: fin(0x4a0a0e, ZONE.FIXED, 0.1, 0, LIGHT.RED),
  blue: fin(0x0c1c4a, ZONE.FIXED, 0.1, 0, LIGHT.BLUE),
  white: fin(0x9aa0a8, ZONE.FIXED, 0.1, 0.5, LIGHT.WHITE),
  plate: fin(0xffffff, ZONE.DECAL, 0.45, 0, LIGHT.PLATE),
  decal: fin(0xffffff, ZONE.DECAL, 0.35, 0),
  sign: fin(0xffffff, ZONE.DECAL, 0.3, 0, LIGHT.TAXI),
  signBody: fin(0xf3efe4, ZONE.FIXED, 0.3, 0),
  rubber: fin(0x18191b, ZONE.FIXED, 0.9, 0),
  wall: fin(0x202124, ZONE.FIXED, 0.85, 0), // tyre sidewall
  rim: fin(0xffffff, ZONE.RIM, 0.22, 1),
  disc: fin(0x45484d, ZONE.FIXED, 0.45, 0.85),
  barrel: fin(0x26282c, ZONE.FIXED, 0.5, 0.6),
};

// ---- a mesh as flat arrays ----
const ZUV = [0, 0];
class Mesh {
  constructor() { this.p = []; this.n = []; this.c = []; this.uv = []; this.m = []; this.idx = []; }
  get count() { return this.p.length / 3; }
  vert(p, n, f, uv = ZUV) {
    this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]);
    this.c.push(f.col[0], f.col[1], f.col[2]); this.uv.push(uv[0], uv[1]);
    this.m.push(f.zone, f.rough, f.metal, f.light);
  }
  // corners counter-clockwise seen from outside; ns: one normal per corner, or none for flat
  quad(a, b, c, d, f, ns = null, uvs = null) {
    const n = ns ? null : quadNormal(a, b, c, d);
    if (!ns && !n) return;
    const i = this.count;
    [a, b, c, d].forEach((p, k) => this.vert(p, ns ? ns[k] : n, f, uvs ? uvs[k] : ZUV));
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  tri(a, b, c, f) {
    const n = triNormal(a, b, c);
    if (!n) return;
    const i = this.count;
    this.vert(a, n, f); this.vert(b, n, f); this.vert(c, n, f);
    this.idx.push(i, i + 1, i + 2);
  }
  // a convex polygon, counter-clockwise seen from outside, as a fan
  poly(pts, f, uvs = null) {
    const n = polyNormal(pts);
    if (!n) return;
    const i = this.count;
    pts.forEach((p, k) => this.vert(p, n, f, uvs ? uvs[k] : ZUV));
    for (let k = 1; k < pts.length - 1; k++) this.idx.push(i, i + k, i + k + 1);
  }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (v, eps = 1e-12) => { const l = Math.hypot(v[0], v[1], v[2]); return l < eps ? null : [v[0] / l, v[1] / l, v[2] / l]; };
const triNormal = (a, b, c) => norm(cross(sub(b, a), sub(c, a)), 1e-14);
const quadNormal = (a, b, c, d) => norm(cross(sub(c, a), sub(d, b)), 1e-14);
function polyNormal(pts) {
  let n = [0, 0, 0];
  for (let k = 1; k < pts.length - 1; k++) { const c = cross(sub(pts[k], pts[0]), sub(pts[k + 1], pts[0])); n = [n[0] + c[0], n[1] + c[1], n[2] + c[2]]; }
  return norm(n, 1e-14);
}

// ---- curves ----
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const smax = (a, b, k) => (a + b + Math.sqrt((a - b) * (a - b) + k * k)) / 2;
// inset of a rounded end: 0 at distance r or more from the end, r at the end itself
const roundIn = (r, d) => (!r || d >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - d) * (r - d))));

// A monotone cubic through knots [z, y, sharp?] in ascending z; a sharp knot is a crease.
function curve(knots) {
  if (typeof knots === 'number') return () => knots;
  const n = knots.length, h = [], d = [], mL = [], mR = [];
  for (let i = 0; i < n - 1; i++) { h[i] = knots[i + 1][0] - knots[i][0]; d[i] = (knots[i + 1][1] - knots[i][1]) / h[i]; }
  for (let i = 0; i < n; i++) {
    if (i === 0 || i === n - 1) { mL[i] = mR[i] = 0; continue; }
    if (knots[i][2]) { mL[i] = d[i - 1]; mR[i] = d[i]; continue; }
    const a = d[i - 1], b = d[i];
    mL[i] = mR[i] = a * b <= 0 ? 0 : (3 * (h[i - 1] + h[i])) / ((2 * h[i] + h[i - 1]) / a + (h[i] + 2 * h[i - 1]) / b);
  }
  // the ends run straight out of their segment
  if (n > 1) { mR[0] = d[0]; mL[n - 1] = d[n - 2]; }
  const f = (z) => {
    if (z <= knots[0][0]) return knots[0][1];
    if (z >= knots[n - 1][0]) return knots[n - 1][1];
    let i = 0;
    while (z > knots[i + 1][0]) i++;
    const t = (z - knots[i][0]) / h[i], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * knots[i][1] + (t3 - 2 * t2 + t) * h[i] * mR[i] + (-2 * t3 + 3 * t2) * knots[i + 1][1] + (t3 - t2) * h[i] * mL[i + 1];
  };
  f.knots = knots.map((k) => k[0]);
  return f;
}

// ---- the kinds ----
// Lengths in metres. top/belt: knots along z (rear to front) for the centre top line and the
// shoulder line; gh: [rear glass base, roof rear, roof front, cowl]; win: side glass z ranges;
// sail: where the black mirror sail ends at the front of the side glass; seams: door shut lines
// (z); handles: door handle z; mirror: mirror z; ends: plan rounding (rc), top rounding (rt) and
// chin rounding (rb) at the front (F) and rear (R), bumper bottoms (chin) and how far in from
// the ends the floor starts to rise (oh).
const FAMILY_ENDS = { rcF: 0.22, rcR: 0.16, rtF: 0.1, rtR: 0.07, rbF: 0.08, rbR: 0.06, chinF: 0.25, chinR: 0.3, ohF: 0.55, ohR: 0.5 };
const KINDS = {
  hatch: ({ hl, H }) => ({
    R: 0.315, TW: 0.205, rims: ['five', 'steel', 'split'], fl: 0.19, sill: 0.25, flare: 0.014, tumble: 0.04, roofW: 0.64, crown: 0.012,
    top: [[-hl, 1.0], [-hl + 0.1, 1.045], [-1.72, 1.07, 1], [-1.38, H - 0.025], [-0.5, H], [0.1, H - 0.025], [0.92, 0.94, 1], [hl - 0.3, 0.845], [hl, 0.775]],
    belt: [[-hl, 0.975], [-1.72, 1.0], [0.92, 0.915], [hl - 0.3, 0.815], [hl, 0.745]],
    gh: [-1.72, -1.38, 0.1, 0.92], ends: { ...FAMILY_ENDS, rcR: 0.13, rtR: 0.05, chinR: 0.29, ohF: 0.5, ohR: 0.45 },
    win: [[-1.4, -1.04], [-0.96, -0.27], [-0.17, 0.78]], sail: 0.78, seams: [0.95, -0.22, -1.0], handles: [-0.02, -0.84], mirror: 0.8,
    face: 'family', back: 'hatch', head: { w: 0.36, h: 0.12 }, tail: { w: 0.26, h: 0.3 },
  }),
  sedan: ({ hl, H }) => ({
    R: 0.335, TW: 0.225, rims: ['five', 'split', 'five'], fl: 0.2, sill: 0.26, flare: 0.012, tumble: 0.04, roofW: 0.66, crown: 0.014,
    top: [[-hl, 0.965], [-hl + 0.5, 1.0], [-1.62, 1.01, 1], [-1.02, H - 0.02], [-0.45, H], [0.06, H - 0.02], [0.88, 0.93, 1], [hl - 0.45, 0.835], [hl, 0.755]],
    belt: [[-hl, 0.935], [-1.62, 0.97], [0.88, 0.91], [hl - 0.45, 0.805], [hl, 0.725]],
    gh: [-1.62, -1.02, 0.06, 0.88], ends: FAMILY_ENDS,
    win: [[-0.98, -0.23], [-0.13, 0.74]], sail: 0.74, seams: [0.9, -0.18, -1.0], handles: [0.02, -0.86], mirror: 0.72,
    face: 'family', back: 'family', head: { w: 0.4, h: 0.12 }, tail: { w: 0.4, h: 0.15 },
  }),
  police: ({ hl, H }) => ({
    R: 0.345, TW: 0.245, rims: ['steel'], fl: 0.2, sill: 0.26, flare: 0.016, tumble: 0.045, roofW: 0.66, crown: 0.014,
    top: [[-hl, 0.99], [-hl + 0.5, 1.03], [-1.68, 1.04, 1], [-1.06, H - 0.095], [-0.5, H - 0.075], [0.04, H - 0.095], [0.92, 0.965, 1], [hl - 0.45, 0.865], [hl, 0.775]],
    belt: [[-hl, 0.96], [-1.68, 1.0], [0.92, 0.94], [hl - 0.45, 0.835], [hl, 0.745]],
    gh: [-1.68, -1.06, 0.04, 0.92], ends: { ...FAMILY_ENDS, rcF: 0.18 },
    win: [[-1.0, -0.25], [-0.15, 0.78]], sail: 0.78, seams: [0.94, -0.2, -1.03], handles: [0.0, -0.87], mirror: 0.76,
    face: 'family', back: 'family', head: { w: 0.42, h: 0.12 }, tail: { w: 0.42, h: 0.15 },
    lightbar: true, pushbar: true,
  }),
  suv: ({ hl, H }) => ({
    R: 0.39, TW: 0.265, rims: ['mesh', 'five'], fl: 0.3, sill: 0.38, flare: 0.024, tumble: 0.05, roofW: 0.79, crown: 0.016, cladding: true, rails: true,
    top: [[-hl, 1.17], [-hl + 0.1, 1.22], [-2.2, 1.25, 1], [-1.98, H - 0.075], [-0.6, H - 0.05], [0.28, H - 0.075], [0.98, 1.165, 1], [hl - 0.35, 1.085], [hl, 1.005]],
    belt: [[-hl, 1.14], [-2.2, 1.19], [0.98, 1.12], [hl - 0.35, 1.055], [hl, 0.975]],
    gh: [-2.2, -1.98, 0.28, 0.98], ends: { rcF: 0.2, rcR: 0.12, rtF: 0.08, rtR: 0.05, rbF: 0.08, rbR: 0.06, chinF: 0.4, chinR: 0.42, ohF: 0.45, ohR: 0.4 },
    win: [[-1.95, -1.12], [-1.02, -0.3], [-0.2, 0.84]], sail: 0.84, seams: [1.0, -0.25, -1.06], handles: [0.05, -0.9], mirror: 0.85,
    face: 'truck', back: 'tall', head: { w: 0.42, h: 0.15 }, tail: { w: 0.16, h: 0.42 },
  }),
  pickup: ({ hl, H }) => ({
    R: 0.39, TW: 0.265, rims: ['steel', 'mesh'], fl: 0.32, sill: 0.42, flare: 0.022, tumble: 0.04, roofW: 0.78, crown: 0.016, cladding: true,
    top: [[-hl, 1.13], [-0.475, 1.13, 1], [-0.4745, H - 0.05, 1], [-0.3, H - 0.02], [0.4, H - 0.02], [0.6, H - 0.05], [1.22, 1.165, 1], [hl - 0.35, 1.095], [hl, 1.025]],
    belt: [[-hl, 1.12], [1.22, 1.12], [hl - 0.35, 1.065], [hl, 0.995]],
    gh: [-0.4745, -0.4745, 0.6, 1.22], bed: { z1: -0.475, floor: 0.8 }, ends: { rcF: 0.18, rcR: 0.06, rtF: 0.07, rtR: 0.02, rbF: 0.08, rbR: 0.05, chinF: 0.42, chinR: 0.5, ohF: 0.45, ohR: 0.35 },
    win: [[-0.42, -0.16], [-0.06, 1.1]], sail: 1.1, seams: [1.18, -0.1], handles: [0.04], mirror: 1.1,
    face: 'truck', back: 'tall', head: { w: 0.4, h: 0.16 }, tail: { w: 0.14, h: 0.36 },
  }),
  van: ({ hl, H }) => ({
    R: 0.38, TW: 0.24, rims: ['steel'], fl: 0.34, sill: 0.42, flare: 0.008, tumble: 0.025, roofW: 0.99, crown: 0.01,
    top: [[-hl, H - 0.07], [-hl + 0.08, H - 0.025], [1.25, H - 0.025], [1.6, H - 0.13], [2.12, 1.24, 1], [hl - 0.25, 1.125], [hl, 1.025]],
    belt: [[-hl, 1.22], [2.12, 1.19], [hl - 0.25, 1.095], [hl, 0.995]],
    gh: [-hl, -hl, 1.25, 2.12], box: 1.2, ends: { rcF: 0.16, rcR: 0.05, rtF: 0.07, rtR: 0.06, rbF: 0.08, rbR: 0.04, chinF: 0.42, chinR: 0.45, ohF: 0.45, ohR: 0.4 },
    win: [[1.22, 2.0]], sail: 2.0, seams: [2.06, 1.18, 0.02, -1.0], handles: [1.3, -0.1], mirror: 2.0,
    face: 'truck', back: 'van', head: { w: 0.36, h: 0.16 }, tail: { w: 0.14, h: 0.4 },
  }),
  sports: ({ hl, H }) => ({
    R: 0.335, TW: 0.255, rims: ['split', 'five'], fl: 0.13, sill: 0.17, flare: 0.024, tumble: 0.06, roofW: 0.58, crown: 0.012, skirts: true, humps: 0.0, gap: 0.035,
    top: [[-hl, 0.9], [-hl + 0.07, 0.935], [-hl + 0.3, 0.9], [-1.72, 0.89, 1], [-0.95, H - 0.03], [-0.5, H], [-0.2, H - 0.02], [0.5, 0.8, 1], [hl - 0.55, 0.7], [hl, 0.6]],
    belt: [[-hl, 0.86], [-1.72, 0.86], [0.5, 0.78], [hl - 0.55, 0.68], [hl, 0.57]],
    gh: [-1.72, -0.95, -0.2, 0.5], ends: { rcF: 0.28, rcR: 0.18, rtF: 0.06, rtR: 0.04, rbF: 0.06, rbR: 0.05, chinF: 0.16, chinR: 0.22, ohF: 0.55, ohR: 0.45 },
    win: [[-1.32, -0.99], [-0.9, 0.38]], sail: 0.38, seams: [0.45, -0.95], handles: [-0.75], mirror: 0.36,
    face: 'sport', back: 'sport', head: { w: 0.36, h: 0.07 }, tail: { w: 0.34, h: 0.08 }, spoiler: 'duck',
  }),
  gt: ({ hl, H }) => ({
    R: 0.355, TW: 0.27, rims: ['split', 'five'], fl: 0.14, sill: 0.18, flare: 0.026, tumble: 0.06, roofW: 0.6, crown: 0.012, skirts: true, humps: 0.02, gap: 0.035,
    top: [[-hl, 0.93], [-hl + 0.3, 0.95], [-1.92, 0.94, 1], [-1.0, H - 0.03], [-0.65, H], [-0.32, H - 0.02], [0.36, 0.84, 1], [hl - 0.6, 0.74], [hl, 0.63]],
    belt: [[-hl, 0.9], [-1.92, 0.9], [0.36, 0.82], [hl - 0.6, 0.72], [hl, 0.6]],
    gh: [-1.92, -1.0, -0.32, 0.36], ends: { rcF: 0.3, rcR: 0.2, rtF: 0.06, rtR: 0.05, rbF: 0.06, rbR: 0.05, chinF: 0.17, chinR: 0.23, ohF: 0.6, ohR: 0.5 },
    win: [[-1.45, -1.03], [-0.95, 0.24]], sail: 0.24, seams: [0.3, -1.0], handles: [-0.8], mirror: 0.22,
    face: 'sport', back: 'sport', head: { w: 0.38, h: 0.075 }, tail: { w: 0.36, h: 0.07 }, spoiler: 'lip',
  }),
  super: ({ hl, H }) => ({
    R: 0.35, TW: 0.3, rims: ['race', 'split'], fl: 0.12, sill: 0.15, flare: 0.03, tumble: 0.08, roofW: 0.56, crown: 0.01, skirts: true, humps: 0.04, gap: 0.03,
    intakes: true, splitter: true, engine: true,
    top: [[-hl, 0.86], [-hl + 0.12, 0.9], [-1.55, 0.89, 1], [-0.5, H - 0.03], [-0.18, H], [0.15, H - 0.02], [1.15, 0.74, 1], [hl - 0.5, 0.68], [hl - 0.15, 0.56], [hl, 0.5]],
    belt: [[-hl, 0.84], [-1.55, 0.86], [1.15, 0.7], [hl - 0.5, 0.64], [hl - 0.15, 0.53], [hl, 0.47]],
    gh: [-1.55, -0.5, 0.15, 1.15], ends: { rcF: 0.3, rcR: 0.16, rtF: 0.05, rtR: 0.04, rbF: 0.05, rbR: 0.05, chinF: 0.14, chinR: 0.2, ohF: 0.55, ohR: 0.4 },
    win: [[-0.42, 0.98]], sail: 0.98, seams: [1.05, -0.45], handles: [], mirror: 0.98,
    face: 'super', back: 'super', head: { w: 0.4, h: 0.05 }, tail: { w: 0.5, h: 0.05 }, wing: 0.16,
  }),
  hyper: ({ hl, H }) => ({
    R: 0.36, TW: 0.32, rims: ['race'], fl: 0.11, sill: 0.14, flare: 0.032, tumble: 0.09, roofW: 0.54, crown: 0.01, skirts: true, humps: 0.05, gap: 0.03,
    intakes: true, splitter: true, engine: true, fin: true,
    top: [[-hl, 0.84], [-hl + 0.12, 0.88], [-1.6, 0.87, 1], [-0.45, H - 0.03], [-0.12, H], [0.25, H - 0.02], [1.3, 0.7, 1], [hl - 0.5, 0.64], [hl - 0.15, 0.52], [hl, 0.46]],
    belt: [[-hl, 0.82], [-1.6, 0.84], [1.3, 0.66], [hl - 0.5, 0.6], [hl - 0.15, 0.49], [hl, 0.43]],
    gh: [-1.6, -0.45, 0.25, 1.3], ends: { rcF: 0.32, rcR: 0.16, rtF: 0.05, rtR: 0.04, rbF: 0.05, rbR: 0.05, chinF: 0.13, chinR: 0.2, ohF: 0.55, ohR: 0.4 },
    win: [[-0.38, 1.12]], sail: 1.12, seams: [1.2, -0.4], handles: [], mirror: 1.12,
    face: 'super', back: 'super', head: { w: 0.42, h: 0.045 }, tail: { w: 0.56, h: 0.045 }, wing: 0.32,
  }),
  armored: ({ hl, H }) => ({
    R: 0.46, TW: 0.32, rims: ['steel'], fl: 0.45, sill: 0.56, flare: 0.012, tumble: 0.03, crown: 0.01,
    roofW: [[-hl, 1.09], [1.4995, 1.09], [1.5, 0.97], [hl, 0.97]],
    top: [[-hl, H - 0.05], [-hl + 0.08, H], [1.4995, H, 1], [1.5, 2.3, 1], [1.9, 2.3], [2.3, 1.5, 1], [hl - 0.3, 1.4], [hl, 1.32]],
    belt: [[-hl, 1.48], [2.3, 1.46], [hl - 0.3, 1.38], [hl, 1.3]],
    gh: [-hl, -hl, 1.9, 2.3], box: 1.5, step: 1.5, ends: { rcF: 0.14, rcR: 0.04, rtF: 0.07, rtR: 0.05, rbF: 0.08, rbR: 0.04, chinF: 0.55, chinR: 0.6, ohF: 0.5, ohR: 0.5 },
    win: [[1.58, 2.18]], sail: 2.18, seams: [2.25, 1.55], handles: [1.64], mirror: 2.15,
    face: 'truck', back: 'armored', head: { w: 0.34, h: 0.16 }, tail: { w: 0.14, h: 0.3 },
  }),
};
KINDS.taxi = (d) => ({ ...KINDS.sedan(d), rims: ['five'], sign: true });

// Everything the builders need for a model: its dimensions, curves and wheel layout.
export function carSpec(model) {
  const m = MODELS[model];
  const hl = m.len / 2, hw = m.wid / 2, H = m.hgt;
  const k = KINDS[m.kind]({ hl, hw, H, wb: m.wb });
  const S = { model, kind: m.kind, hl, hw, H, wb: m.wb, zF: hl, zR: -hl, ...k };
  S.top = curve(k.top);
  S.belt = curve(k.belt);
  S.roofW = curve(k.roofW);
  S.gap ??= 0.045;
  S.archR = S.R + S.gap;
  S.axles = [m.wb / 2, -m.wb / 2];
  S.wx = hw - S.TW / 2 - 0.018;           // wheel centre, tyre about flush with the body
  S.xWell = S.wx - S.TW / 2 - 0.05;       // inner wall of the wheel well
  S.waist = 0.012;
  S.humps ??= 0;
  const [zDeck, zRoofR, zRoofF, zCowl] = k.gh;
  Object.assign(S, { zDeck, zRoofR, zRoofF, zCowl });
  // the floor rises from the axles to the bumper bottoms
  const E = S.ends;
  S.floor = curve([[-hl, E.chinR], [-hl + E.ohR, S.fl], [hl - E.ohF, S.fl], [hl, E.chinF]]);
  // the tallest the glasshouse gets, for the pillars' slope
  let most = 0.2;
  for (let z = -hl; z <= hl; z += 0.05) most = Math.max(most, S.top(z) - S.belt(z));
  S.ghMax = most;
  return S;
}

// ---- one cross-section: 13 points from the bottom centre round the +x side to the top centre ----
function archAt(S, z) {
  let y = -1;
  for (const zA of S.axles) {
    const dz = Math.abs(z - zA);
    if (dz < S.archR) y = Math.max(y, S.R + Math.sqrt(S.archR * S.archR - dz * dz));
  }
  return y;
}
export function section(S, z, side = 0) {
  const E = S.ends, dF = S.zF - z, dR = z - S.zR;
  const plan = Math.max(roundIn(E.rcF, dF), roundIn(E.rcR, dR));
  const drop = Math.max(roundIn(E.rtF, dF), roundIn(E.rtR, dR));
  const chin = Math.max(roundIn(E.rbF, dF), roundIn(E.rbR, dR));
  const yFl = S.floor(z) + chin;
  const arch = archAt(S, z + side * 1e-6);
  const inArch = arch > 0;
  const yBase = Math.max(S.sill, yFl);
  const yLow = inArch ? Math.max(yBase, arch) : yBase;
  // near the wheels the sides swell out a little (and the waist between them tucks in)
  let near = 0;
  for (const zA of S.axles) near = Math.max(near, 1 - smooth(S.archR * 0.6, S.archR * 1.5, Math.abs(z - zA)));
  const xS = S.hw - plan - S.waist * (1 - near);
  const flare = S.flare * near * (1 - smooth(0, 0.12, plan));
  let yTop = S.top(z) - drop;
  // the shoulder must clear the arch: low cars get humps over the wheels
  let yShoulder = S.belt(z) - drop * 0.9;
  if (near > 0) {
    const need = (inArch ? yLow : S.R + S.archR * 0.6) + 0.105 + S.humps;
    if (need > yShoulder - 0.1) yShoulder = lerp(yShoulder, smax(yShoulder, need, 0.06), near);
  }
  const bed = S.bed && z <= S.bed.z1 + 1e-9;
  const xSh = xS - S.tumble;
  const yMid = Math.max(yLow + 0.075, lerp(yBase, yShoulder, 0.42));
  const y6 = Math.min(Math.max(yShoulder - 0.075, yMid + 0.025), yShoulder - 0.012);
  const P = [
    [0, yFl], [Math.min(S.xWell, xS - 0.06), yFl], [Math.min(S.xWell, xS - 0.06), Math.max(yFl, yLow)], [xS - 0.045, yLow], [xS - 0.004, yLow + 0.045],
    [xS + flare, Math.min(yMid, y6 - 0.01)], [xS - 0.012, y6], [xSh, yShoulder],
  ];
  let g = 0;
  if (bed) {
    const f = S.bed.floor;
    P.push([xSh - 0.055, yShoulder + 0.004], [xSh - 0.06, yShoulder - 0.03], [xSh - 0.065, f + 0.04], [xSh - 0.1, f], [0, f]);
  } else {
    if (yTop < yShoulder - 0.25) yTop = yShoulder - 0.25;
    const hgh = yTop - yShoulder;
    g = smooth(0.05, 0.15, hgh);
    const t = smooth(0, 1, clamp((hgh - 0.05) / Math.max(0.1, S.ghMax - 0.1), 0, 1));
    const xTop = Math.min(xSh - 0.085, lerp(xSh - 0.085, S.roofW(z), t));
    const C = [[xSh - 0.025, yShoulder + 0.035], [xTop + 0.032, yTop - 0.068], [xTop, yTop - 0.024], [xTop - 0.055, yTop - 0.003], [0, yTop + S.crown]];
    const bonnet = (x) => yTop + (yShoulder - yTop) * (x / xSh) ** 2;
    const xb = [xSh - 0.025, xSh - 0.053, xSh - 0.085, xSh - 0.14, 0];
    for (let k = 0; k < 5; k++) P.push([lerp(xb[k], C[k][0], g), lerp(bonnet(xb[k]), C[k][1], g)]);
    // keep the glass band the right way up while it opens
    if (g > 0) for (let k = 9; k <= 10; k++) P[k][1] = Math.max(P[k][1], P[k - 1][1]);
    for (let k = 8; k <= 12; k++) P[k][0] = Math.min(P[k][0], P[k - 1][0]);
  }
  return { P, z, inArch, yLow, yFl, yShoulder, yTop, bed, g, xS, xSh };
}

// The x of the outside surface at height y (for things stuck on the sides).
export function sideX(S, z, y) {
  const P = section(S, z).P;
  for (let k = 3; k < 9; k++) {
    const a = P[k], b = P[k + 1];
    if ((y - a[1]) * (y - b[1]) <= 0 && Math.abs(b[1] - a[1]) > 1e-6) return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]);
  }
  return y < P[3][1] ? P[3][0] : P[7][0];
}
// The y of the top surface at half-width x (for things on the roof, bonnet or boot).
export function topY(S, z, x) {
  const P = section(S, z).P;
  const ax = Math.abs(x);
  for (let k = 12; k > 7; k--) {
    const a = P[k], b = P[k - 1];
    if (ax >= a[0] && ax <= b[0] && b[0] - a[0] > 1e-6) return a[1] + ((b[1] - a[1]) * (ax - a[0])) / (b[0] - a[0]);
  }
  return P[12][1];
}

// ---- stations along the car ----
function stations(S) {
  const must = [], soft = [];
  const add = (z, strong = false) => { if (z > S.zR - 1e-9 && z < S.zF + 1e-9) (strong ? must : soft).push(z); };
  add(S.zR, true); add(S.zF, true);
  // the ends, closer together towards the tips
  for (const d of [0.012, 0.035, 0.07, 0.12, 0.19, 0.28, 0.4]) { add(S.zF - d, true); add(S.zR + d, true); }
  for (const k of [...S.top.knots, ...(S.belt.knots ?? []), ...(S.roofW.knots ?? [])]) add(k, true);
  for (const [a, b] of S.win) { add(a, true); add(b, true); }
  add(S.sail, true);
  for (const z of [S.zDeck, S.zRoofR, S.zRoofF, S.zCowl]) add(z, true);
  // the wheel arches: round, with a sharp step down to the sill at each end
  const steps = [];
  for (const zA of S.axles) {
    for (let i = 1; i < 8; i++) add(zA + S.archR * Math.cos((i * Math.PI) / 8), true);
    steps.push([zA - S.archR - 0.0015, zA - S.archR + 0.0015], [zA + S.archR - 0.0015, zA + S.archR + 0.0015]);
  }
  if (S.bed) steps.push([S.bed.z1, S.bed.z1 + 0.0005]);
  if (S.step) steps.push([S.step - 0.0005, S.step]);
  for (let z = S.zR; z < S.zF; z += 0.25) add(z);
  const all = [...must.map((z) => ({ z, s: 2 })), ...soft.map((z) => ({ z, s: 1 }))].sort((a, b) => a.z - b.z || b.s - a.s);
  const out = [];
  for (const st of all) {
    const prev = out[out.length - 1];
    if (prev && st.z - prev.z < (st.s === 2 && prev.s === 2 ? 0.006 : 0.03)) { if (st.s > prev.s) out[out.length - 1] = st; continue; }
    out.push(st);
  }
  // steps go in as exact pairs, replacing anything too close to them
  let zs = out.map((s) => s.z);
  for (const [a, b] of steps) zs = zs.filter((z) => z < a - 0.008 || z > b + 0.008);
  const pairs = new Set();
  for (const [a, b] of steps) { zs.push(a, b); pairs.add(a); }
  zs.sort((a, b) => a - b);
  return zs.map((z, i) => ({ z, step: pairs.has(z) && i + 1 < zs.length }));
}

// ---- what each band of the loft is made of ----
function region(S, zm) {
  if (S.bed && zm <= S.bed.z1) return 'bed';
  if (zm > S.zCowl) return 'body';
  if (zm > S.zRoofF) return 'ws';
  if (S.box !== undefined && zm < S.box) return 'box';
  if (zm > S.zRoofR) return 'roof';
  if (zm > S.zDeck) return 'rear';
  return 'body';
}
const inRange = (z, list) => list.some(([a, b]) => z > a && z < b);
function finishOf(S, seg, reg, zm, sec) {
  if (seg <= 2) return seg === 0 ? FIN.under : FIN.well;
  const nearArch = S.axles.some((zA) => Math.abs(zm - zA) < S.archR + 0.09);
  if (seg === 3) return S.cladding || (S.skirts && !nearArch) ? FIN.black : FIN.paint;
  if (seg === 4 && S.cladding && nearArch && sec.inArch) return FIN.black;
  if (seg <= 6) return FIN.paint;
  if (reg === 'bed') return seg === 7 ? FIN.paint : seg === 8 ? FIN.black : FIN.liner;
  if (reg === 'body') return FIN.paint;
  const glassy = reg === 'ws' || reg === 'roof' || reg === 'rear';
  if (seg === 7) return glassy ? FIN.black : FIN.paint;
  if (seg === 8) {
    if (reg === 'box') return FIN.paint;
    if (inRange(zm, S.win)) return FIN.glass;
    if (zm > S.sail - 0.01 && zm < S.zCowl) return FIN.gloss;
    const first = Math.min(...S.win.map((w) => w[0])), last = Math.max(...S.win.map((w) => w[1]));
    return zm > first && zm < last ? FIN.gloss : FIN.paint;
  }
  if (reg === 'ws') return seg === 9 ? FIN.gloss : FIN.glass;
  if (reg === 'rear') return seg === 11 || seg === 10 ? (S.engine ? FIN.mesh : FIN.glass) : FIN.paint;
  return FIN.paint;
}
// smoothing groups: normals are shared only within a group
const GROUP = { floor: 0, wwall: 1, wceil: 2, side: 3, top: 4, belt: 5, glass: 6, edge: 7, ws: 8, roof: 9, rear: 10, box: 11, bed: 12, step: 13 };
const NG = 14;
function groupOf(seg, reg, step) {
  if (step) return GROUP.step;
  if (seg === 0) return GROUP.floor;
  if (seg === 1) return GROUP.wwall;
  if (seg === 2) return GROUP.wceil;
  if (seg <= 6) return GROUP.side;
  if (reg === 'body') return GROUP.top;
  if (reg === 'bed') return [GROUP.top, GROUP.belt, GROUP.glass, GROUP.edge, GROUP.bed][seg - 7];
  if (seg === 7) return GROUP.belt;
  if (seg === 8) return GROUP.glass;
  if (seg <= 10) return GROUP.edge;
  return GROUP[reg];
}

// ---- the body ----
export function buildBody(S) {
  const M = new Mesh();
  const st = stations(S);
  const secs = st.map((s, i) => section(S, s.z, s.step ? -1 : i > 0 && st[i - 1].step ? 1 : 0));
  const N = 24;
  // full ring point j (0..23): +x half for j <= 12, mirrored -x half above that
  const pt = (sec, j) => { const h = j <= 12 ? j : 24 - j; const p = sec.P[h]; return [j <= 12 ? p[0] : -p[0], p[1], sec.z]; };
  const half = (seg) => (seg <= 11 ? seg : 23 - seg);
  // accumulate face normals per station, ring point and group
  const acc = new Float64Array(st.length * N * NG * 3);
  const quads = [];
  for (let s = 0; s < st.length - 1; s++) {
    const zm = (st[s].z + st[s + 1].z) / 2, reg = region(S, zm), step = st[s].step;
    for (let j = 0; j < N; j++) {
      const hs = half(j);
      const a = pt(secs[s], j), b = pt(secs[s], (j + 1) % N), c = pt(secs[s + 1], (j + 1) % N), d = pt(secs[s + 1], j);
      const n = cross(sub(c, a), sub(d, b));
      const area = Math.hypot(n[0], n[1], n[2]) / 2;
      if (area < 2e-6) continue;
      const gid = groupOf(hs, reg, step);
      for (const [ss, jj] of [[s, j], [s, (j + 1) % N], [s + 1, (j + 1) % N], [s + 1, j]]) {
        const o = ((ss * N + jj) * NG + gid) * 3;
        acc[o] += n[0]; acc[o + 1] += n[1]; acc[o + 2] += n[2];
      }
      quads.push({ a, b, c, d, s, j, gid, f: finishOf(S, hs, reg, zm, secs[s]), n });
    }
  }
  const nAt = (ss, jj, gid, fallback) => {
    const o = ((ss * N + jj) * NG + gid) * 3;
    return norm([acc[o], acc[o + 1], acc[o + 2]]) ?? norm(fallback);
  };
  for (const q of quads) {
    const { s, j, gid } = q, j1 = (j + 1) % N;
    if (gid === GROUP.step) { M.tri(q.a, q.b, q.c, q.f); M.tri(q.a, q.c, q.d, q.f); }
    else M.quad(q.a, q.b, q.c, q.d, q.f, [nAt(s, j, gid, q.n), nAt(s, j1, gid, q.n), nAt(s + 1, j1, gid, q.n), nAt(s + 1, j, gid, q.n)]);
  }
  // the end caps: the last rings filled in (a pickup's tailgate closes the bed up to the rails)
  for (const [i, dir] of [[st.length - 1, 1], [0, -1]]) {
    const sec = secs[i];
    const top = sec.bed ? 7 : 12;
    const ring = [];
    for (let h = 0; h <= top; h++) ring.push([sec.P[h][0], sec.P[h][1]]);
    for (let h = top - (sec.bed ? 0 : 1); h >= 1; h--) ring.push([-sec.P[h][0], sec.P[h][1]]);
    const ys = ring.map((p) => p[1]);
    const o = [0, (Math.min(...ys) + Math.max(...ys)) / 2, sec.z];
    for (let k = 0; k < ring.length; k++) {
      const p = [...ring[k], sec.z], q2 = [...ring[(k + 1) % ring.length], sec.z];
      if (dir > 0) M.tri(o, p, q2, FIN.paint); else M.tri(o, q2, p, FIN.paint);
    }
  }
  return { mesh: M, secs, stations: st };
}

// ---- details ----
// Flat polygons on an end (dir 1 front, -1 rear), given as [x, y] counter-clockwise seen from the front.
function onEnd(M, pts, z, dir, f, uvs = null) {
  const P = pts.map(([x, y]) => [x, y, z]);
  if (dir > 0) M.poly(P, f, uvs);
  else M.poly(P.slice().reverse(), f, uvs ? uvs.slice().reverse() : null);
}
const mirrorX = (pts) => pts.map(([x, y]) => [-x, y]).reverse();
function both(M, pts, z, dir, f, fR = f) { onEnd(M, pts, z, dir, f); onEnd(M, mirrorX(pts), z, dir, fR); }
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
// half width of an end cap at height y
function capX(sec, y) {
  const P = sec.P;
  let best = 0;
  for (let k = 3; k < 12; k++) {
    const a = P[k], b = P[k + 1];
    if ((y - a[1]) * (y - b[1]) <= 0 && Math.abs(b[1] - a[1]) > 1e-6) best = Math.max(best, a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]));
  }
  return best;
}
// an axis-aligned box; open: faces to leave out ('-y' etc.)
function box(M, x0, y0, z0, x1, y1, z1, f, open = '') {
  const v = (x, y, z) => [x, y, z];
  if (!open.includes('+z')) M.quad(v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1), f);
  if (!open.includes('-z')) M.quad(v(x1, y0, z0), v(x0, y0, z0), v(x0, y1, z0), v(x1, y1, z0), f);
  if (!open.includes('+x')) M.quad(v(x1, y0, z1), v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1), f);
  if (!open.includes('-x')) M.quad(v(x0, y0, z0), v(x0, y0, z1), v(x0, y1, z1), v(x0, y1, z0), f);
  if (!open.includes('+y')) M.quad(v(x0, y1, z1), v(x1, y1, z1), v(x1, y1, z0), v(x0, y1, z0), f);
  if (!open.includes('-y')) M.quad(v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1), f);
}
// a profile [z, y] (counter-clockwise seen from +x) pushed out across x from x0 to x1
function extrudeX(M, prof, x0, x1, f, caps = true) {
  for (let k = 0; k < prof.length; k++) {
    const [za, ya] = prof[k], [zb, yb] = prof[(k + 1) % prof.length];
    M.quad([x0, ya, za], [x0, yb, zb], [x1, yb, zb], [x1, ya, za], f);
  }
  if (caps) {
    M.poly(prof.map(([z, y]) => [x1, y, z]), f);
    M.poly(prof.map(([z, y]) => [x0, y, z]).reverse(), f);
  }
}
// an n-sided tube along an axis ('x' | 'y' | 'z') from a to b, radius r
function tube(M, axis, c0, c1, a, b, r, f, n = 8, capA = true, capB = true) {
  const at = (t, ang) => {
    const u = Math.cos(ang) * r, w = Math.sin(ang) * r;
    if (axis === 'z') return [c0 + u, c1 + w, t];
    if (axis === 'x') return [t, c0 + u, c1 + w];
    return [c0 + u, t, c1 + w];
  };
  // angles turn counter-clockwise about +z and +x, but clockwise about +y
  const ccw = axis !== 'y';
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
    if (ccw) M.quad(at(a, a0), at(a, a1), at(b, a1), at(b, a0), f);
    else M.quad(at(a, a1), at(a, a0), at(b, a0), at(b, a1), f);
  }
  const ring = (t) => Array.from({ length: n }, (_, k) => at(t, (k / n) * Math.PI * 2));
  if (ccw) { if (capB) M.poly(ring(b), f); if (capA) M.poly(ring(a).reverse(), f); }
  else { if (capB) M.poly(ring(b).reverse(), f); if (capA) M.poly(ring(a), f); }
}
// A polygon stuck on the side skin: pts [z, y] counter-clockwise as seen from +x (front on the
// left), placed on side sx (1: +x, -1: -x) just proud of the surface.
function onSide(M, S, sx, pts, f, uvs = null, lift = 0.004) {
  let P = pts.map(([z, y]) => [sx * (sideX(S, z, y) + lift), y, z]);
  let U = uvs;
  if (sx < 0) { P = P.reverse(); U = uvs ? uvs.slice().reverse() : null; }
  if (P.length === 4) M.quad(P[0], P[1], P[2], P[3], f, null, U);
  else M.poly(P, f, U);
}
// a z-y rectangle in that order: front-bottom, back-bottom, back-top, front-top
const sideRect = (z0, z1, y0, y1) => [[z1, y0], [z0, y0], [z0, y1], [z1, y1]];

function frontDetails(M, S, sec) {
  const z = sec.z, ys = sec.P.map((p) => p[1]);
  const y0 = Math.max(...[sec.P[0][1], sec.P[3][1]]), y1 = Math.max(...ys.slice(7));
  const kind = S.face, hd = S.head;
  const zz = (k) => z + 0.004 * k;
  // headlights: housing, lens, an LED strip along the top, the indicator at the outer end
  const hy1 = y1 - (kind === 'super' ? 0.05 : kind === 'sport' ? 0.045 : 0.055), hy0 = hy1 - hd.h;
  const xo = capX(sec, (hy0 + hy1) / 2) - (kind === 'truck' ? 0.07 : 0.05), xi = xo - hd.w;
  const slant = kind === 'truck' ? 0.0 : hd.h * 0.6;
  const housing = [[xi + slant, hy0], [xo, hy0], [xo, hy1], [xi, hy1]];
  both(M, housing, zz(1), 1, FIN.housing);
  const lens = [[xi + slant + 0.02, hy0 + 0.012], [xo - 0.012, hy0 + 0.012], [xo - 0.012, hy1 - 0.026], [xi + 0.02, hy1 - 0.026]];
  both(M, lens, zz(2), 1, FIN.head);
  both(M, [[xi + 0.012, hy1 - 0.022], [xo - 0.01, hy1 - 0.022], [xo - 0.01, hy1 - 0.008], [xi + 0.008, hy1 - 0.008]], zz(3), 1, FIN.drl);
  both(M, rect(xo - 0.07, hy0 + 0.014, xo - 0.014, hy0 + 0.04), zz(3), 1, FIN.indL, FIN.indR);
  if (kind === 'truck') {
    // a big grille between the lamps, with a chrome surround and bars
    const gx = xi - 0.03, gy0 = hy0 - 0.12, gy1 = hy1 - 0.01;
    onEnd(M, rect(-gx, gy0, gx, gy1), zz(1), 1, FIN.chrome);
    onEnd(M, rect(-gx + 0.03, gy0 + 0.03, gx - 0.03, gy1 - 0.03), zz(2), 1, FIN.grille);
    for (let k = 1; k < 4; k++) { const y = gy0 + 0.03 + ((gy1 - gy0 - 0.06) * k) / 4; onEnd(M, rect(-gx + 0.03, y - 0.008, gx - 0.03, y + 0.008), zz(3), 1, FIN.satin); }
    // bumper: a black band, the plate on it, a skid plate under
    const by1 = gy0 - 0.02, by0 = y0 + 0.02;
    onEnd(M, rect(-capX(sec, by1) + 0.04, by0, capX(sec, by1) - 0.04, by1), zz(1), 1, S.kind === 'van' || S.kind === 'armored' ? FIN.black : FIN.satin);
    onEnd(M, rect(-0.26, by0 + 0.05, 0.26, by0 + 0.165), zz(2), 1, FIN.plate, null);
    plateUV(M, 1);
    return;
  }
  // family, sport and super faces: a slim grille, a wide lower intake, the plate
  const gw = kind === 'family' ? Math.min(xi - 0.02, 0.4) : 0.32;
  if (kind === 'family') {
    const gy1 = hy1 - 0.015, gy0 = hy0 - 0.02;
    onEnd(M, [[-gw, gy0], [gw, gy0], [gw + 0.02, gy1], [-gw - 0.02, gy1]], zz(1), 1, FIN.chrome);
    onEnd(M, [[-gw + 0.02, gy0 + 0.018], [gw - 0.02, gy0 + 0.018], [gw, gy1 - 0.018], [-gw, gy1 - 0.018]], zz(2), 1, FIN.grille);
    for (let k = 1; k < 3; k++) { const y = gy0 + ((gy1 - gy0) * k) / 3; onEnd(M, rect(-gw + 0.02, y - 0.006, gw - 0.02, y + 0.006), zz(3), 1, FIN.satin); }
  } else if (kind === 'sport') {
    onEnd(M, rect(-0.22, hy0 - 0.005, 0.22, hy0 + 0.04), zz(1), 1, FIN.grille);
  }
  // lower intake (super cars: two side intakes and a centre one, on a splitter)
  const iy0 = y0 + (kind === 'super' ? 0.03 : 0.04), iy1 = kind === 'family' ? Math.max(iy0 + 0.08, hy0 - 0.13) : iy0 + (kind === 'sport' ? 0.13 : 0.15);
  const ix = capX(sec, (iy0 + iy1) / 2) - (kind === 'family' ? 0.26 : 0.16);
  if (kind === 'super') {
    for (const sx of [1, -1]) onEnd(M, sx > 0 ? [[0.36, iy0], [ix, iy0], [ix, iy1], [0.42, iy1]] : mirrorX([[0.36, iy0], [ix, iy0], [ix, iy1], [0.42, iy1]]), zz(1), 1, FIN.mesh);
    onEnd(M, [[-0.28, iy0], [0.28, iy0], [0.24, iy1 - 0.04], [-0.24, iy1 - 0.04]], zz(1), 1, FIN.mesh);
  } else {
    onEnd(M, [[-ix, iy0], [ix, iy0], [ix - 0.03, iy1], [-ix + 0.03, iy1]], zz(1), 1, FIN.mesh);
  }
  if (kind !== 'super') {
    const py = kind === 'family' ? Math.max(iy0 + 0.02, hy0 - 0.165) : iy0 + 0.012;
    onEnd(M, rect(-0.26, py, 0.26, py + 0.112), zz(2), 1, FIN.plate);
    plateUV(M, 1);
  }
}
// The last polygon added was a number plate on an end (dir 1 front, -1 rear): give it the 0..1
// square, reading left to right as seen from that end (the shader picks the tile).
function plateUV(M, dir) {
  const n = M.count, xs = [], ys = [];
  for (let k = n - 4; k < n; k++) { xs.push(M.p[k * 3]); ys.push(M.p[k * 3 + 1]); }
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  for (let k = 0; k < 4; k++) {
    const u = (xs[k] - x0) / (x1 - x0);
    M.uv[(n - 4 + k) * 2] = dir > 0 ? u : 1 - u;
    M.uv[(n - 4 + k) * 2 + 1] = (ys[k] - y0) / (y1 - y0);
  }
}

function rearDetails(M, S, sec) {
  const z = sec.z, ys = sec.P.map((p) => p[1]);
  const y0 = Math.max(sec.P[0][1], sec.P[3][1]), y1 = sec.bed ? sec.P[7][1] : Math.max(...ys.slice(7));
  const kind = S.back, tl = S.tail;
  const zz = (k) => z - 0.004 * k;
  if (kind === 'tall' || kind === 'van' || kind === 'armored') {
    // upright lamps at the corners: tail on top, indicator, reverse under
    const ty1 = (kind === 'van' ? 1.25 : kind === 'armored' ? 1.4 : y1 - 0.02), ty0 = ty1 - tl.h;
    const xo = capX(sec, (ty0 + ty1) / 2) - 0.03, xi = xo - tl.w;
    both(M, rect(xi, ty0, xo, ty1), zz(1), -1, FIN.tailDark);
    both(M, rect(xi + 0.012, ty0 + tl.h * 0.45, xo - 0.012, ty1 - 0.012), zz(2), -1, FIN.tail);
    both(M, rect(xi + 0.012, ty0 + tl.h * 0.24, xo - 0.012, ty0 + tl.h * 0.42), zz(2), -1, FIN.indL, FIN.indR);
    both(M, rect(xi + 0.012, ty0 + 0.012, xo - 0.012, ty0 + tl.h * 0.21), zz(2), -1, FIN.reverse);
    // bumper and plate
    const by0 = y0 + 0.01, by1 = by0 + (kind === 'armored' ? 0.22 : 0.16);
    const bx = capX(sec, by1) - 0.02;
    onEnd(M, rect(-bx, by0, bx, by1), zz(1), -1, kind === 'tall' && S.kind === 'pickup' ? FIN.satin : FIN.black);
    const py = Math.max(by1 + 0.06, ty0 - 0.1);
    onEnd(M, rect(-0.26, py, 0.26, py + 0.112), zz(2), -1, FIN.plate);
    plateUV(M, -1);
    if (kind === 'van' || kind === 'armored') {
      // twin rear doors: a shut line down the middle, windows (none on the armoured truck), handles
      const dy1 = y1 - 0.12, dy0 = by1 + 0.04;
      onEnd(M, rect(-0.006, dy0, 0.006, dy1), zz(1), -1, FIN.black);
      if (kind === 'van') both(M, rect(0.07, dy1 - 0.5, capX(sec, dy1 - 0.25) - 0.16, dy1 - 0.08), zz(1), -1, FIN.glass);
      both(M, rect(0.03, (dy0 + dy1) / 2 - 0.02, 0.18, (dy0 + dy1) / 2 + 0.02), zz(2), -1, FIN.satin);
    }
    // high brake light at the top
    onEnd(M, rect(-0.18, y1 - 0.06, 0.18, y1 - 0.035), zz(2), -1, FIN.brake);
    return;
  }
  // cars: lamp clusters in the corners (a full-width strip between them on sporty ones)
  const ty1 = y1 - (kind === 'hatch' ? 0.16 : 0.055), ty0 = ty1 - tl.h;
  const xo = capX(sec, (ty0 + ty1) / 2) - 0.03, xi = xo - tl.w;
  const sl = kind === 'sport' || kind === 'super' ? tl.h * 0.8 : 0;
  both(M, [[xi + sl, ty0], [xo, ty0], [xo, ty1], [xi, ty1]], zz(1), -1, FIN.tailDark);
  both(M, [[xi + sl + 0.01, ty0 + 0.01], [xo - 0.01, ty0 + 0.01], [xo - 0.01, ty1 - 0.01], [xi + 0.01, ty1 - 0.01]], zz(2), -1, FIN.tail);
  if (kind === 'family' || kind === 'hatch') {
    both(M, rect(xi + 0.02, ty0 + 0.015, xi + 0.13, ty0 + tl.h * 0.42), zz(3), -1, FIN.reverse);
    both(M, rect(xo - 0.1, ty0 + 0.015, xo - 0.02, ty0 + tl.h * 0.42), zz(3), -1, FIN.indL, FIN.indR);
  } else {
    // sporty: the reverse lamps and indicators sit low in the diffuser
    both(M, rect(0.42, y0 + 0.05, 0.56, y0 + 0.085), zz(2), -1, FIN.reverse);
    both(M, rect(xo - 0.09, ty0 + 0.012, xo - 0.02, ty1 - 0.012), zz(3), -1, FIN.indL, FIN.indR);
  }
  if (kind !== 'family' || S.kind === 'taxi' || S.kind === 'police') {
    // a light bar right across
    // (in two halves, so each side's lamps can break on their own)
    const by = kind === 'hatch' ? ty1 - 0.03 : ty1 - 0.022;
    both(M, rect(0.005, by - 0.02, xi - 0.01, by), zz(1), -1, kind === 'family' ? FIN.chrome : FIN.tail);
  }
  // plate, then the bumper's black lower edge (a diffuser on sporty cars), exhausts
  const py = kind === 'super' ? ty0 - 0.2 : kind === 'sport' ? ty0 - 0.16 : ty0 - 0.15;
  if (kind !== 'super') { onEnd(M, rect(-0.26, py, 0.26, py + 0.112), zz(2), -1, FIN.plate); plateUV(M, -1); }
  else { onEnd(M, rect(-0.26, py + 0.04, 0.26, py + 0.152), zz(2), -1, FIN.plate); plateUV(M, -1); }
  const dx = capX(sec, y0 + 0.08) - 0.08;
  onEnd(M, [[-dx, y0 + 0.012], [dx, y0 + 0.012], [dx - 0.04, y0 + (kind === 'family' || kind === 'hatch' ? 0.08 : 0.13)], [-dx + 0.04, y0 + (kind === 'family' || kind === 'hatch' ? 0.08 : 0.13)]], zz(1), -1, kind === 'family' || kind === 'hatch' ? FIN.black : FIN.carbon);
  const ex = kind === 'super' ? [0.12, -0.12] : kind === 'sport' ? [0.5, 0.38, -0.38, -0.5] : [-0.5];
  const er = kind === 'super' ? 0.05 : kind === 'sport' ? 0.035 : 0.03;
  for (const x of ex) tube(M, 'z', x, y0 + (kind === 'super' ? 0.1 : 0.05), z - 0.05, z + 0.02, er, FIN.chrome, 8, false, false);
  for (const x of ex) onEnd(M, Array.from({ length: 8 }, (_, k) => [x + Math.cos((k / 8) * Math.PI * 2) * er * 0.8, y0 + (kind === 'super' ? 0.1 : 0.05) + Math.sin((k / 8) * Math.PI * 2) * er * 0.8]), z - 0.045, -1, FIN.well);
}

// Mirrors, door handles, side markers.
function sideDetails(M, S) {
  for (const sx of [1, -1]) {
    const fl = (pts) => (sx > 0 ? pts : pts.map((p) => [-p[0], p[1], p[2]]).reverse());
    // mirror: a housing on a black foot at the front of the side glass
    const zm = S.mirror, sec = section(S, zm), yb = sec.yShoulder + 0.05, x0 = sec.xSh - 0.02;
    const hz0 = zm - 0.13, hz1 = zm - 0.02, hy0 = yb + 0.015, hy1 = yb + 0.11, hx0 = x0 + 0.05, hx1 = x0 + 0.2;
    const mbox = (x0b, x1b, y0b, y1b, z0b, z1b, f) => {
      const corners = [[x0b, y0b, z1b], [x1b, y0b, z1b - 0.03], [x1b, y1b, z1b - 0.03], [x0b, y1b, z1b]];
      M.poly(fl(corners), f); // front (faces +z, a little out)
      const back = [[x0b, y0b, z0b], [x0b, y1b, z0b], [x1b, y1b, z0b + 0.01], [x1b, y0b, z0b + 0.01]];
      M.poly(fl(back), FIN.glass);
      M.poly(fl([[x1b, y0b, z0b + 0.01], [x1b, y1b, z0b + 0.01], [x1b, y1b, z1b - 0.03], [x1b, y0b, z1b - 0.03]]), f);
      M.poly(fl([[x0b, y1b, z0b], [x0b, y1b, z1b], [x1b, y1b, z1b - 0.03], [x1b, y1b, z0b + 0.01]]), f);
      M.poly(fl([[x0b, y0b, z0b], [x1b, y0b, z0b + 0.01], [x1b, y0b, z1b - 0.03], [x0b, y0b, z1b]]), f);
    };
    mbox(hx0, hx1, hy0, hy1, hz0, hz1, FIN.paint);
    // the foot, seen from above
    const foot = [[x0 - 0.01, yb - 0.04, hz1], [hx0 + 0.01, hy0, hz1 - 0.02], [hx0 + 0.01, hy0, hz0 + 0.03], [x0 - 0.01, yb - 0.04, hz0 + 0.02]];
    M.poly(fl(foot.map(([x, y, z]) => [x, y + 0.02, z])), FIN.black);
    // door handles, flush on the skin just under the shoulder
    const hf = S.kind === 'police' || S.kind === 'van' || S.kind === 'armored' ? FIN.black : FIN.chrome;
    for (const zh of S.handles) {
      const yh = section(S, zh).yShoulder - 0.075;
      onSide(M, S, sx, sideRect(zh - 0.09, zh + 0.09, yh - 0.016, yh + 0.016), hf, null, 0.006);
    }
    // side markers near the corners, wrapping the lamps round
    const fy = section(S, S.zF - 0.12).yShoulder - 0.1, ry = section(S, S.zR + 0.12).yShoulder - (S.back === 'tall' || S.back === 'van' ? 0.25 : 0.1);
    onSide(M, S, sx, sideRect(S.zF - 0.22, S.zF - 0.09, fy - 0.02, fy + 0.02), sx > 0 ? FIN.indL : FIN.indR);
    onSide(M, S, sx, sideRect(S.zR + 0.07, S.zR + 0.2, ry - 0.02, ry + 0.02), FIN.tail);
  }
}

// Roof furniture, spoilers, the police and taxi kit, the pickup bed's tailgate.
function roofDetails(M, S) {
  const yRoof = (z) => topY(S, z, 0);
  if (S.lightbar) {
    // a long low bar: red on the left, blue on the right, white lamps in the middle
    const zc = (S.zRoofF + S.zRoofR) / 2 + 0.12, y0 = yRoof(zc) + 0.035, y1 = y0 + 0.085, hx = 0.62;
    box(M, -hx, yRoof(zc) - 0.01, zc - 0.13, hx, y0, zc + 0.13, FIN.black);
    const lamp = (xa, xb, f) => box(M, xa, y0, zc - 0.12, xb, y1, zc + 0.12, f);
    lamp(0.06, hx, FIN.red);
    lamp(-hx, -0.06, FIN.blue);
    lamp(-0.06, 0.06, FIN.white);
    for (const x of [-0.6, 0.6]) box(M, x - 0.02, y0, zc - 0.125, x + 0.02, y1 + 0.003, zc + 0.125, FIN.black);
  }
  if (S.sign) {
    const zc = (S.zRoofF + S.zRoofR) / 2 - 0.05, y0 = yRoof(zc) + 0.01, y1 = y0 + 0.2, hx = 0.3;
    // a little sign, sloping faces front and back, TAXI on both
    const prof = [[zc - 0.11, y0], [zc + 0.11, y0], [zc + 0.07, y1], [zc - 0.07, y1]];
    extrudeX(M, prof.slice().reverse(), -hx, hx, FIN.signBody, true);
    const t = tileUV(ATLAS.taxi);
    const uvs = [[t.u0, t.v0], [t.u1, t.v0], [t.u1, t.v1], [t.u0, t.v1]];
    // the panels sit 4 mm proud of the sloping faces
    const zf = (y) => zc + 0.11 - (0.04 * (y - y0)) / (y1 - y0) + 0.004;
    const ya = y0 + 0.02, yb = y1 - 0.02;
    M.quad([-hx + 0.02, ya, zf(ya)], [hx - 0.02, ya, zf(ya)], [hx - 0.02, yb, zf(yb)], [-hx + 0.02, yb, zf(yb)], FIN.sign, null, uvs);
    M.quad([hx - 0.02, ya, 2 * zc - zf(ya)], [-hx + 0.02, ya, 2 * zc - zf(ya)], [-hx + 0.02, yb, 2 * zc - zf(yb)], [hx - 0.02, yb, 2 * zc - zf(yb)], FIN.sign, null, uvs);
  }
  if (S.rails) {
    for (const sx of [1, -1]) {
      const x = sx * (S.roofW(0) - 0.08);
      const za = S.zRoofR + 0.12, zb = S.zRoofF - 0.12;
      box(M, x - 0.025, yRoof(za) + 0.04, za, x + 0.025, yRoof(za) + 0.07, zb, FIN.satin);
      for (const z of [za, (za + zb) / 2, zb]) box(M, x - 0.02, yRoof(z) - 0.01, z - 0.04, x + 0.02, yRoof(z) + 0.045, z + 0.04, FIN.black);
    }
  }
  if (!S.lightbar && !S.sign && !S.rails && S.kind !== 'van' && S.kind !== 'armored') {
    // a shark-fin aerial at the back of the roof
    const z = S.zRoofR + 0.16, y = yRoof(z);
    extrudeX(M, [[z - 0.12, y - 0.005], [z + 0.03, y - 0.005], [z - 0.05, y + 0.06], [z - 0.09, y + 0.06]].reverse(), -0.025, 0.025, FIN.gloss);
  }
  if (S.pushbar) {
    // a black push bar on the nose: two uprights and two cross bars
    const z = S.zF + 0.06, sec = section(S, S.zF), y0 = sec.P[0][1] + 0.05, y1 = Math.max(...sec.P.map((p) => p[1])) - 0.03;
    for (const x of [-0.34, 0.34]) { tube(M, 'y', x, z, y0, y1, 0.03, FIN.black, 6); tube(M, 'z', x, (y0 + y1) / 2, z - 0.08, z, 0.025, FIN.black, 6); }
    for (const y of [y0 + 0.12, y1 - 0.05]) tube(M, 'x', y, z, -0.4, 0.4, 0.025, FIN.black, 6);
  }
  if (S.spoiler === 'lip' || S.spoiler === 'duck') {
    const z0 = S.zR + 0.03, z1 = S.zR + (S.spoiler === 'duck' ? 0.2 : 0.14), y = yRoof(S.zR + 0.08) + 0.005;
    const hx = section(S, S.zR + 0.1).xSh - 0.1;
    extrudeX(M, [[z0, y + 0.045], [z0 + 0.012, y], [z1, y], [z1, y + 0.008]].reverse(), -hx, hx, S.spoiler === 'duck' ? FIN.paint : FIN.carbon);
  }
  if (S.wing) {
    // a wing on two struts (a tall one on the hypercar)
    const zc = S.zR + 0.3, y = yRoof(zc) + S.wing, hx = S.hw - 0.08;
    extrudeX(M, [[zc - 0.2, y + 0.02], [zc - 0.18, y - 0.01], [zc + 0.14, y + 0.005], [zc + 0.16, y + 0.035], [zc - 0.12, y + 0.05]].reverse(), -hx, hx, FIN.carbon);
    for (const x of [-hx * 0.55, hx * 0.55]) box(M, x - 0.018, yRoof(zc) - 0.02, zc - 0.08, x + 0.018, y + 0.01, zc + 0.04, FIN.carbon);
    for (const x of [-hx - 0.012, hx]) box(M, x, y - 0.07, zc - 0.22, x + 0.012, y + 0.11, zc + 0.18, FIN.carbon);
    if (S.fin) extrudeX(M, [[S.zRoofR - 0.05, yRoof(S.zRoofR - 0.05)], [S.zR + 0.2, yRoof(S.zR + 0.2)], [S.zR + 0.25, yRoof(S.zR + 0.25) + 0.12], [S.zRoofR - 0.1, yRoof(S.zRoofR - 0.1) + 0.02]], -0.008, 0.008, FIN.carbon);
  }
  if (S.intakes) {
    // side intakes behind the doors
    for (const sx of [1, -1]) onSide(M, S, sx, [[-0.4, 0.42], [-0.98, 0.38], [-0.86, 0.58], [-0.4, 0.62]], FIN.mesh, null, 0.003);
  }
  if (S.splitter) {
    const sec = section(S, S.zF), x = sec.xS - 0.18, y = sec.P[0][1] - 0.02;
    box(M, -x, y, S.zF - 0.3, x, y + 0.025, S.zF + 0.06, FIN.carbon);
  }
  if (S.engine) {
    // louvres across the engine cover
    for (let k = 0; k < 5; k++) {
      const z = S.zDeck + 0.12 + k * 0.12, y = topY(S, z, 0);
      box(M, -0.32, y, z - 0.015, 0.32, y + 0.012, z + 0.015, FIN.carbon);
    }
  }
  if (S.bed) {
    // the inside of the tailgate, its top, and the cab's rear window
    const sec = section(S, S.zR + 0.001), f = S.bed.floor, rail = sec.yShoulder, x = sec.xSh - 0.06;
    box(M, -x, f, S.zR + 0.004, x, rail, S.zR + 0.06, FIN.paint, '-z');
    // the cab's rear window, on the bed side of its back wall
    const yb = section(S, S.bed.z1 + 0.0005).yShoulder + 0.06, yt = S.H - 0.13;
    onEnd(M, rect(-0.52, yb, 0.52, yt), S.bed.z1 - 0.004, -1, FIN.glass);
  }
  if (S.kind === 'armored') {
    // gun ports and a roof hatch on the strongbox
    for (const sx of [1, -1]) for (const z of [-1.4, 0.2]) onSide(M, S, sx, sideRect(z - 0.12, z + 0.12, 1.62, 1.78), FIN.black);
    box(M, -0.35, S.H - 0.01, -1.2, 0.35, S.H + 0.05, -0.5, FIN.paint);
  }
}

// Police door lettering: POLICE along both front doors, reading left to right from either side.
function policeDecals(M, S) {
  const t = tileUV(ATLAS.police, 2);
  const yc = section(S, 0.3).yShoulder - 0.2, h = 0.11;
  for (const sx of [1, -1]) {
    // seen from outside, the word starts at the front on the left (+x) and at the back on the right
    const uv = sx > 0 ? [[t.u0, t.v0], [t.u1, t.v0], [t.u1, t.v1], [t.u0, t.v1]] : [[t.u1, t.v0], [t.u0, t.v0], [t.u0, t.v1], [t.u1, t.v1]];
    onSide(M, S, sx, sideRect(-0.12, 0.74, yc - h / 2, yc + h / 2), FIN.decal, uv);
  }
}

// A whole body: loft, caps and details, plus what the shader needs per model.
export function buildCar(model) {
  const S = carSpec(model);
  const { mesh: M, secs } = buildBody(S);
  frontDetails(M, S, secs[secs.length - 1]);
  rearDetails(M, S, secs[0]);
  sideDetails(M, S);
  roofDetails(M, S);
  if (S.kind === 'police') policeDecals(M, S);
  const beltAt = (z) => section(S, z).yShoulder;
  const seams = [...S.seams, 99, 99, 99, 99].slice(0, 4);
  return {
    spec: S, mesh: M,
    wheel: { R: S.R, TW: S.TW, x: S.wx, z: S.wb / 2, rims: S.rims },
    // for the shader: belt line (height at z=0, slope), two-tone line drop, half length; seams
    liv: [beltAt(0), (beltAt(1) - beltAt(-1)) / 2, S.kind === 'police' ? 0.3 : 0.2, S.hl],
    seamZ: seams,
    seamY: [S.sill + 0.06, beltAt(0) - 0.03, S.zCowl, S.hl],
    shape: [S.hl, (S.fl + S.H) / 2, S.hw, 0],
  };
}

// ---- wheels: unit radius, unit width (x from -0.5 to 0.5), the outer face towards +x ----
export const RIM_STYLES = ['five', 'split', 'mesh', 'steel', 'race'];
export function buildWheel(style) {
  const M = new Mesh();
  const n = 18;
  const rimR = style === 'race' ? 0.74 : style === 'steel' ? 0.62 : 0.68;
  const ang = (k) => (k / n) * Math.PI * 2;
  const P = (x, r, a) => [x, Math.cos(a) * r, Math.sin(a) * r];
  // the tyre: a lathe from the inner shoulder over the tread and down the outer sidewall
  const prof = [[-0.5, 0.86], [-0.46, 0.96], [-0.38, 1.0], [0.38, 1.0], [0.46, 0.96], [0.5, 0.86], [0.49, rimR + 0.07], [0.43, rimR + 0.01]];
  const fins = [FIN.wall, FIN.rubber, FIN.rubber, FIN.rubber, FIN.rubber, FIN.wall, FIN.wall];
  for (let i = 0; i < prof.length - 1; i++) {
    const [xa, ra] = prof[i], [xb, rb] = prof[i + 1];
    for (let k = 0; k < n; k++) {
      const a0 = ang(k), a1 = ang(k + 1);
      // smooth round the wheel: normals from the profile's slope
      const nrm = (x0, r0, x1, r1, a) => { const dx = x1 - x0, dr = r1 - r0, l = Math.hypot(dx, dr); return [-dr / l, (dx / l) * Math.cos(a), (dx / l) * Math.sin(a)]; };
      const na0 = nrm(xa, ra, xb, rb, a0), na1 = nrm(xa, ra, xb, rb, a1);
      M.quad(P(xa, ra, a0), P(xa, ra, a1), P(xb, rb, a1), P(xb, rb, a0), fins[i], [na0, na1, na1, na0]);
    }
  }
  // the rim's lip and barrel (dark), a brake disc behind the spokes
  const lip = [[0.43, rimR + 0.01], [0.44, rimR - 0.035], [0.36, rimR - 0.05], [0.0, rimR - 0.05]];
  const lipF = [FIN.rim, FIN.rim, FIN.barrel];
  for (let i = 0; i < lip.length - 1; i++) {
    const [xa, ra] = lip[i], [xb, rb] = lip[i + 1];
    for (let k = 0; k < n; k++) M.quad(P(xa, ra, ang(k)), P(xa, ra, ang(k + 1)), P(xb, rb, ang(k + 1)), P(xb, rb, ang(k)), lipF[i]);
  }
  const disc = Array.from({ length: n }, (_, k) => P(0.02, rimR - 0.07, ang(k)));
  M.poly(disc, FIN.disc);
  // the face
  const hubR = 0.17, fx = 0.36;
  if (style === 'steel') {
    // a pressed steel wheel: a dished disc with round holes and a hub cap
    const rings = [[0.4, rimR - 0.05], [0.36, rimR - 0.1], [0.33, 0.42], [0.33, 0.3], [0.38, 0.2]];
    for (let i = 0; i < rings.length - 1; i++) {
      const [xa, ra] = rings[i], [xb, rb] = rings[i + 1];
      for (let k = 0; k < n; k++) M.quad(P(xa, ra, ang(k + 1)), P(xb, rb, ang(k + 1)), P(xb, rb, ang(k)), P(xa, ra, ang(k)), FIN.rim);
    }
    for (let h = 0; h < 6; h++) {
      const a = (h / 6) * Math.PI * 2, c = 0.36;
      M.poly(Array.from({ length: 6 }, (_, k) => { const b = (k / 6) * Math.PI * 2; return [0.335, Math.cos(a) * c + Math.cos(b) * 0.05, Math.sin(a) * c + Math.sin(b) * 0.05]; }), FIN.well);
    }
    M.poly(Array.from({ length: 10 }, (_, k) => P(0.4, 0.2, (k / 10) * Math.PI * 2)), FIN.chrome);
    return M;
  }
  const spokes = style === 'five' ? 5 : style === 'split' ? 10 : style === 'mesh' ? 8 : 6;
  const w = style === 'five' ? 0.2 : style === 'split' ? 0.075 : style === 'mesh' ? 0.07 : 0.14;
  for (let s = 0; s < spokes; s++) {
    let a = (s / spokes) * Math.PI * 2;
    if (style === 'split') a += (s % 2 ? 1 : -1) * 0.07;
    const ca = Math.cos(a), sa = Math.sin(a), px = -sa, py = ca;
    // inner end narrower at the hub, wider at the rim; the face dishes in towards the hub
    const r0 = hubR - 0.02, r1 = rimR - 0.04;
    const wi = w * 0.55, wo = w * (style === 'race' ? 0.8 : 1);
    const q = (r, ww, x) => [[x, ca * r - px * ww, sa * r - py * ww], [x, ca * r + px * ww, sa * r + py * ww]];
    const [a0, a1] = q(r0, wi, fx - 0.04), [b0, b1] = q(r1, wo, fx + 0.04);
    M.quad(a0, b0, b1, a1, FIN.rim);
    const back = (p) => [p[0] - 0.12, p[1], p[2]];
    M.quad(back(a1), a1, b1, back(b1), FIN.rim);
    M.quad(a0, back(a0), back(b0), b0, FIN.rim);
  }
  // hub and centre cap
  M.poly(Array.from({ length: 10 }, (_, k) => P(fx - 0.03, hubR, (k / 10) * Math.PI * 2)), FIN.rim);
  M.poly(Array.from({ length: 8 }, (_, k) => P(fx - 0.02, 0.07, (k / 8) * Math.PI * 2)), style === 'race' ? FIN.chrome : FIN.gloss);
  return M;
}

export const CAR_MODELS = Object.keys(MODELS).filter((k) => !MODELS[k].air && !MODELS[k].boat);
