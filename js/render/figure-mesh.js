// The 3D people's bodies, generated in code. Every vertex carries, besides its position and
// normal (both in the rest pose, figure-defs.js), `aRig` = (bone, second bone, the second bone's
// weight, colour slot). Shapes are lofts: rings of (super)ellipses stacked along an axis.
import * as THREE from 'three';
import { B, S } from './figure-defs.js';

export class Builder {
  constructor() { this.p = []; this.n = []; this.r = []; this.i = []; }
  vert(x, y, z, nx, ny, nz, b0, b1, w, slot) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.r.push(b0, b1, w, slot);
    return this.p.length / 3 - 1;
  }
  get triangles() { return this.i.length / 3; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aRig', new THREE.Float32BufferAttribute(this.r, 4));
    g.setIndex(this.i);
    return g;
  }
}

const sp = (v, q) => Math.sign(v) * Math.abs(v) ** q;

// A loft. o.rings: [y, rx, rz, cx = 0, cz = 0, e = 2] from the bottom up; rx = rz = 0 is a pole.
// o.n points round each ring, starting o.off steps round from the front (0: a point on the front,
// -0.5: a step centred on it), or at o.angles(k, j) (radians); angle 0 is +z, a quarter turn is +x.
// o.slot(k, j): the colour slot of the step between rings k, k+1 and points j, j+1 (-1: a hole),
// or o.slot as a number. o.rig(k, j): [bone, bone2, weight] for point j of ring k, or o.bone.
// o.xf(v, isNormal): moves points and normals after they are made (v is [x, y, z], change it).
// o.mirror: mirror in x (the left side's copy of a right-side part).
export function loft(M, o) {
  const R = o.rings, nr = R.length, n = o.n, off = o.off ?? 0;
  const P = new Float64Array(nr * n * 3), N = new Float64Array(nr * n * 3);
  const pole = R.map((r) => r[1] === 0 && r[2] === 0);
  for (let k = 0; k < nr; k++) {
    const [y, rx, rz, cx = 0, cz = 0, e = 2] = R[k], q = 2 / e;
    for (let j = 0; j < n; j++) {
      const a = o.angles ? o.angles(k, j) : ((j + off) / n) * Math.PI * 2, i = (k * n + j) * 3, f = o.bump ? o.bump(k, j) : 1;
      P[i] = cx + f * rx * sp(Math.sin(a), q); P[i + 1] = y; P[i + 2] = cz + f * rz * sp(Math.cos(a), q);
    }
  }
  for (let k = 0; k < nr; k++) {
    const km = Math.max(0, k - 1) * n, kp = Math.min(nr - 1, k + 1) * n;
    for (let j = 0; j < n; j++) {
      const i = (k * n + j) * 3;
      if (pole[k]) { N[i] = 0; N[i + 1] = k === 0 ? -1 : 1; N[i + 2] = 0; continue; }
      const a = (k * n + (j + n - 1) % n) * 3, b = (k * n + (j + 1) % n) * 3;
      const c = (km + j) * 3, d = (kp + j) * 3;
      const ax = P[b] - P[a], ay = P[b + 1] - P[a + 1], az = P[b + 2] - P[a + 2];
      const bx = P[d] - P[c], by = P[d + 1] - P[c + 1], bz = P[d + 2] - P[c + 2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = Math.hypot(nx, ny, nz) || 1;
      N[i] = nx / l; N[i + 1] = ny / l; N[i + 2] = nz / l;
    }
  }
  const v = [0, 0, 0], w = [0, 0, 0], sx = o.mirror ? -1 : 1, made = new Map();
  const id = (k, j, slot) => {
    const key = (k * n + j) * 64 + slot;
    let at = made.get(key);
    if (at === undefined) {
      const i = (k * n + j) * 3;
      v[0] = P[i]; v[1] = P[i + 1]; v[2] = P[i + 2];
      w[0] = N[i]; w[1] = N[i + 1]; w[2] = N[i + 2];
      if (o.xf) { o.xf(v, false); o.xf(w, true); }
      const [b0, b1, wt] = o.rig ? o.rig(k, j) : [o.bone, o.bone, 0];
      at = M.vert(sx * v[0], v[1], v[2], sx * w[0], w[1], w[2], b0, b1, wt, slot);
      made.set(key, at);
    }
    return at;
  };
  for (let k = 0; k < nr - 1; k++) {
    for (let j = 0; j < n; j++) {
      const slot = typeof o.slot === 'function' ? o.slot(k, j) : o.slot;
      if (slot < 0) continue;
      const j1 = (j + 1) % n;
      const a = id(k, j, slot), b = id(k, j1, slot), c = id(k + 1, j1, slot), d = id(k + 1, j, slot);
      if (!pole[k]) o.mirror ? M.i.push(a, c, b) : M.i.push(a, b, c);
      if (!pole[k + 1]) o.mirror ? M.i.push(a, d, c) : M.i.push(a, c, d);
    }
  }
}

// An ellipsoid as a loft (rings: how many, poles included).
export function blob(M, x, y, z, rx, ry, rz, o) {
  const k = o.rings ?? 5, rings = [];
  for (let i = 0; i < k; i++) {
    const a = -Math.PI / 2 + (i / (k - 1)) * Math.PI, c = i === 0 || i === k - 1 ? 0 : Math.cos(a);
    rings.push([y + Math.sin(a) * ry, rx * c, rz * c, x, z, o.e ?? 2]);
  }
  loft(M, { n: 6, ...o, rings });
}

// A small rounded bar along x (brows, lips), centred on (x, y, z), half as long as `h`, with a
// cross-section ry tall and rz deep, rolled by `roll` (radians) round z.
export function bar(M, x, y, z, h, ry, rz, roll, o) {
  const c = Math.cos(roll), s = Math.sin(roll);
  loft(M, {
    n: o.n ?? 4, off: -0.5, ...o,
    rings: [[-h, 0, 0], [-h * 0.65, ry, rz], [h * 0.65, ry, rz], [h, 0, 0]],
    // the loft runs along y: turn it to run along x, then roll it and move it into place
    xf: (v, nrm) => {
      const lx = v[1], ly = -v[0], lz = v[2];
      v[0] = lx * c - ly * s + (nrm ? 0 : x); v[1] = lx * s + ly * c + (nrm ? 0 : y); v[2] = lz + (nrm ? 0 : z);
    },
  });
}

// A thin rod from point a to point b (glasses' arms), n sides.
export function rod(M, a, b, r, o) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d);
  const Y = d.map((v) => v / len), t = Math.abs(Y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const X = [t[1] * Y[2] - t[2] * Y[1], t[2] * Y[0] - t[0] * Y[2], t[0] * Y[1] - t[1] * Y[0]], xl = Math.hypot(...X);
  X.forEach((v, i) => { X[i] = v / xl; });
  const Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]];
  loft(M, {
    n: o.n ?? 4, ...o, rings: [[0, r, r], [len, r, r]],
    xf: (v, nrm) => {
      const [x, y, z] = v, at = nrm ? [0, 0, 0] : a;
      for (let i = 0; i < 3; i++) v[i] = at[i] + X[i] * x + Y[i] * y + Z[i] * z;
    },
  });
}

// Bones for a ring, by the ring's index: a table of [bone, bone2, weight] (or a bone).
const byRing = (table) => (k) => (Array.isArray(table[k]) ? table[k] : [table[k], table[k], 0]);
const frontOf = (deg) => Math.cos((deg * Math.PI) / 180);

// ---- the trunk: hips, belly, chest and shoulders, bound to the pelvis, spine and chest ----
export const TRUNK = [
  [0.795, 0, 0, 0, -0.012],
  [0.88, 0.160, 0.110, 0, -0.015, 2.3],
  [0.94, 0.172, 0.118, 0, -0.015, 2.3],
  [1.00, 0.162, 0.110, 0, -0.010, 2.3],
  [1.04, 0.150, 0.102, 0, -0.005, 2.2],
  [1.16, 0.153, 0.106, 0, 0.004, 2.2],
  [1.23, 0.162, 0.111, 0, 0.004, 2.3],
  [1.31, 0.176, 0.118, 0, 0.002, 2.4],
  [1.38, 0.187, 0.119, 0, -0.002, 2.5],
  [1.43, 0.192, 0.112, 0, -0.008, 2.6],
  [1.47, 0.176, 0.098, 0, -0.013, 2.4],
  [1.50, 0.120, 0.078, 0, -0.016, 2.2],
  [1.528, 0, 0, 0, -0.018],
];
const TRUNK_RIG = [B.PELVIS, B.PELVIS, B.PELVIS, B.PELVIS, [B.PELVIS, B.SPINE, 0.5], B.SPINE,
  [B.SPINE, B.CHEST, 0.5], B.CHEST, B.CHEST, B.CHEST, B.CHEST, B.CHEST, B.CHEST];
// the bones and the front of the trunk at height y (for things that lie on it: the tie)
export function trunkAt(y) {
  let k = 0;
  while (k < TRUNK.length - 2 && TRUNK[k + 1][0] < y) k++;
  const a = TRUNK[k], b = TRUNK[k + 1], t = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])));
  const ra = byRing(TRUNK_RIG)(k), rb = byRing(TRUNK_RIG)(k + 1);
  // weight of the chest from the spine, along the trunk
  const chest = (r) => (r[0] === B.CHEST ? 1 : r[1] === B.CHEST ? r[2] : 0);
  return { front: (a[4] + a[2]) * (1 - t) + (b[4] + b[2]) * t, chest: chest(ra) * (1 - t) + chest(rb) * t };
}

// 14 points round the trunk: the middle of the front, then out to the back on each side. The two
// steps either side of the middle are an open jacket's shirt front (a waistcoat's too): how far
// they reach (degrees, by ring) makes it a narrow strip at the waist that opens into a V up to the
// collar, as the lapels do.
const SHIRT_FRONT = [12, 12, 12, 12, 7, 7, 8, 11, 16, 22, 28, 30, 30];
const TRUNK_SIDE = [55, 80, 105, 135, 180];
function trunkAngle(k, j) {
  const i = j <= 7 ? j : 14 - j, w = SHIRT_FRONT[k];
  const d = i === 0 ? 0 : i === 1 ? w : i === 2 ? Math.max(30, w + 9) : TRUNK_SIDE[i - 3];
  return ((j <= 7 ? d : -d) * Math.PI) / 180;
}
function trunk(M) {
  loft(M, {
    n: 14, angles: trunkAngle, rings: TRUNK, rig: byRing(TRUNK_RIG),
    slot: (k, j) => {
      if (k <= 2) return S.BOTTOM;
      if (k === 3) return S.BELT;
      if (k === 11) return S.COLLAR;
      if (j === 0 || j === 13) return S.INNER;        // the shirt front
      if (k === 7 && j === 2) return S.BADGE;         // left breast
      return S.TOP;
    },
  });
  // the neck, from inside the collar into the head
  loft(M, {
    n: 8, slot: S.SKIN,
    rings: [[1.47, 0.050, 0.054, 0, -0.014], [1.53, 0.048, 0.050, 0, -0.012], [1.58, 0.045, 0.047, 0, -0.006], [1.62, 0.043, 0.045, 0, -0.002]],
    rig: byRing([[B.CHEST, B.NECK, 0.5], B.NECK, B.NECK, [B.NECK, B.HEAD, 0.6]]),
  });
  // a collar round the base of the neck, open at the front
  loft(M, {
    n: 12, off: -0.5, bone: B.CHEST, slot: (k, j) => (j === 0 ? -1 : S.COLLAR),
    rings: [[1.48, 0.080, 0.072, 0, -0.012], [1.53, 0.064, 0.062, 0, -0.014]],
  });
  // the tie lies down the shirt front (a colour of its own; the shirt's when there is no tie)
  const tieRing = (y, hw, th) => [y, hw, th, 0, trunkAt(y).front + th + 0.002];
  loft(M, {
    n: 4, off: -0.5, slot: S.TIE,
    rings: [[1.122, 0, 0, 0, trunkAt(1.122).front + 0.004], tieRing(1.14, 0.030, 0.005), tieRing(1.30, 0.027, 0.005),
      tieRing(1.43, 0.017, 0.005), tieRing(1.465, 0.016, 0.007), tieRing(1.49, 0.020, 0.008), [1.50, 0, 0, 0, trunkAt(1.5).front]],
    rig: (k) => {
      const y = [1.122, 1.14, 1.30, 1.43, 1.465, 1.49, 1.5][k], c = trunkAt(y).chest;
      return [B.SPINE, B.CHEST, c];
    },
  });
  // a woman's bust, and a hoodie's hood (both shrunk away when not worn)
  for (const x of [-0.066, 0.066]) blob(M, x, 1.33, 0.092, 0.056, 0.048, 0.042, { bone: B.BUST, slot: S.TOP, rings: 4 });
  blob(M, 0, 1.48, -0.098, 0.135, 0.06, 0.055, { n: 8, bone: B.HOOD, slot: S.HOOD, rings: 4 });
}

// ---- the head and face ----
export const HEAD = [
  [1.548, 0, 0, 0, 0.045],
  [1.558, 0.036, 0.034, 0, 0.046],
  [1.578, 0.056, 0.064, 0, 0.030],
  [1.598, 0.064, 0.080, 0, 0.021],  // lower lip line
  [1.612, 0.068, 0.088, 0, 0.016],  // upper lip line
  [1.640, 0.072, 0.094, 0, 0.013],
  [1.675, 0.077, 0.100, 0, 0.008],  // eyes
  [1.710, 0.078, 0.100, 0, 0.004],
  [1.742, 0.073, 0.094, 0, 0.000],
  [1.768, 0.058, 0.077, 0, -0.004],
  [1.784, 0.032, 0.045, 0, -0.008],
  [1.790, 0, 0, 0, -0.008],
];
// the front of the face at (x, y): for placing eyes, nose and lips on it
export function faceZ(x, y) {
  let k = 0;
  while (k < HEAD.length - 2 && HEAD[k + 1][0] < y) k++;
  const a = HEAD[k], b = HEAD[k + 1], t = (y - a[0]) / (b[0] - a[0]);
  const rx = a[1] + (b[1] - a[1]) * t, rz = a[2] + (b[2] - a[2]) * t, cz = a[4] + (b[4] - a[4]) * t;
  return cz + rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2));
}

function head(M) {
  // n 12 from -0.5: step j is centred j*30 degrees round from the front (3 is the left ear)
  const back = (j) => j >= 4 && j <= 8;
  loft(M, {
    n: 12, off: -0.5, rings: HEAD,
    slot: (k, j) => {
      const face = j <= 1 || j === 11, cheek = j === 2 || j === 10;
      if (k <= 2) return face || cheek ? S.JAW : S.SKIN;            // chin and jaw: stubble
      if (k === 3) return j === 0 ? S.MOUTH : face ? S.LIP : cheek ? S.JAW : S.SKIN;
      if (k === 4) return face ? S.JAW : j >= 5 && j <= 7 ? S.SCALP : S.SKIN; // over the lip; the nape
      if (k === 5) return back(j) ? S.SCALP : S.SKIN;
      if (k === 6) return back(j) || j === 3 || j === 9 ? S.SCALP : S.SKIN;
      if (k === 7) return face ? S.SKIN : S.SCALP;                  // the forehead
      return S.SCALP;
    },
    // the chin and the lower lip line hang from the jaw, so the mouth opens when they talk
    rig: (k, j) => {
      if (k > 3) return [B.HEAD, B.HEAD, 0];
      const f = Math.min(1, Math.max(0, frontOf((j - 0.5) * 30) / 0.5));
      return [B.HEAD, B.JAW, f];
    },
  });
  for (const sx of [-1, 1]) {
    const x = 0.032 * sx, z = faceZ(x, 1.675);
    blob(M, x, 1.675, z - 0.005, 0.0145, 0.0095, 0.008, { bone: B.EYES, slot: S.EYE, rings: 4 });
    blob(M, x, 1.6755, z + 0.0025, 0.0062, 0.0066, 0.0026, { bone: B.EYES, slot: S.IRIS, rings: 3 });
    bar(M, 0.034 * sx, 1.698, faceZ(0.034, 1.698) + 0.003, 0.017, 0.0034, 0.004, -0.14 * sx, { bone: B.HEAD, slot: S.BROW });
    blob(M, 0.077 * sx, 1.655, -0.006, 0.011, 0.026, 0.017, { bone: B.HEAD, slot: S.SKIN, rings: 4 });
  }
  const nz = faceZ(0, 1.64);
  loft(M, {
    n: 6, off: -0.5, bone: B.HEAD, slot: S.SKIN,
    rings: [[1.622, 0, 0, 0, nz - 0.004], [1.629, 0.0125, 0.010, 0, nz + 0.006], [1.640, 0.0135, 0.0125, 0, nz + 0.008],
      [1.660, 0.008, 0.009, 0, nz + 0.002], [1.676, 0, 0, 0, nz - 0.006]],
  });
  bar(M, 0, 1.6085, faceZ(0, 1.6085) + 0.001, 0.021, 0.0042, 0.0055, 0, { n: 6, bone: B.HEAD, slot: S.LIP });
  bar(M, 0, 1.6015, faceZ(0, 1.6015) + 0.001, 0.019, 0.0050, 0.0055, 0, { n: 6, bone: B.JAW, slot: S.LIP });
}

// ---- arms and legs (made for the right side, mirrored for the left) ----
const OUT = 6; // the step on the outside of a right limb (n 8 from -0.5: centred on -x)
function limbs(M) {
  for (const left of [false, true]) {
    const m = left, b = (r, l) => (left ? l : r);
    loft(M, {
      n: 8, off: -0.5, mirror: m, bone: b(B.R_UA, B.L_UA),
      rings: [[1.14, 0, 0, -0.185, -0.01], [1.25, 0.040, 0.043, -0.185, -0.01], [1.30, 0.045, 0.047, -0.185, -0.01],
        [1.315, 0.047, 0.049, -0.186, -0.01], [1.40, 0.052, 0.055, -0.188, -0.01], [1.465, 0.049, 0.051, -0.188, -0.01], [1.50, 0, 0, -0.188, -0.01]],
      slot: (k, j) => (k <= 1 ? (j === OUT ? S.ST_UA2 : S.ARM_UP) : k === 2 ? S.SLEEVE_HEM : j === OUT ? S.ST_UA1 : S.SLEEVE),
    });
    loft(M, {
      n: 8, off: -0.5, mirror: m, bone: b(B.R_FA, B.L_FA),
      rings: [[0.877, 0, 0, -0.185, -0.008], [0.925, 0.028, 0.032, -0.185, -0.008], [0.94, 0.030, 0.034, -0.185, -0.008],
        [1.14, 0.041, 0.043, -0.185, -0.01], [1.172, 0.032, 0.033, -0.185, -0.01], [1.186, 0, 0, -0.185, -0.01]],
      slot: (k, j) => (k === 0 ? S.CUFF : j === OUT ? S.ST_FA : S.ARM_LO),
    });
    // the hand: a mitten, fingers curled a little towards the palm (+x for the right hand)
    loft(M, {
      n: 6, off: -0.5, mirror: m, bone: b(B.R_HAND, B.L_HAND), slot: S.SKIN,
      rings: [[0.738, 0, 0, -0.179, -0.006], [0.748, 0.010, 0.030, -0.180, -0.006, 2.6], [0.790, 0.014, 0.041, -0.183, -0.006, 2.6],
        [0.850, 0.017, 0.043, -0.185, -0.006, 2.6], [0.896, 0.015, 0.032, -0.185, -0.008, 2.6], [0.908, 0, 0, -0.185, -0.008]],
    });
    loft(M, {
      n: 4, off: -0.5, mirror: m, bone: b(B.R_HAND, B.L_HAND), slot: S.SKIN,
      rings: [[0.808, 0, 0, -0.178, 0.036], [0.818, 0.011, 0.011, -0.178, 0.037], [0.866, 0.0125, 0.0125, -0.183, 0.028], [0.880, 0, 0, -0.184, 0.025]],
    });
    loft(M, {
      n: 8, off: -0.5, mirror: m, bone: b(B.R_TH, B.L_TH),
      rings: [[0.47, 0, 0, -0.09, 0.002], [0.488, 0.044, 0.046, -0.09, 0.002], [0.66, 0.060, 0.064, -0.091, 0],
        [0.675, 0.061, 0.065, -0.091, 0], [0.92, 0.079, 0.082, -0.096, -0.004],
        [0.985, 0.062, 0.066, -0.096, -0.006], [1.0, 0, 0, -0.096, -0.006]],
      slot: (k, j) => (k <= 1 ? (j === OUT ? S.ST_TH2 : S.THIGH_LO) : k === 2 ? S.THIGH : j === OUT ? S.ST_TH1 : S.THIGH),
    });
    loft(M, {
      n: 8, off: -0.5, mirror: m, bone: b(B.R_SH, B.L_SH),
      rings: [[0.072, 0, 0, -0.09, -0.004], [0.09, 0.028, 0.030, -0.09, -0.004],
        [0.32, 0.045, 0.051, -0.09, -0.012], [0.44, 0.049, 0.053, -0.09, -0.006], [0.515, 0.045, 0.046, -0.09, 0], [0.535, 0, 0, -0.09, 0]],
      slot: (k, j) => (j === OUT ? S.ST_SH : S.SHIN),
    });
    // the shoe runs along z, heel to toe; its loft's front (+z) becomes the sole (-y)
    loft(M, {
      n: 6, off: -0.5, mirror: m, bone: b(B.R_FOOT, B.L_FOOT),
      rings: [[-0.075, 0, 0, -0.09, -0.046], [-0.066, 0.030, 0.036, -0.09, -0.048, 2.6], [-0.040, 0.042, 0.049, -0.09, -0.052, 2.6],
        [0.010, 0.046, 0.052, -0.091, -0.050, 2.6], [0.080, 0.049, 0.038, -0.093, -0.038, 2.6], [0.150, 0.046, 0.028, -0.095, -0.029, 2.6],
        [0.190, 0.030, 0.018, -0.096, -0.021, 2.6], [0.199, 0, 0, -0.096, -0.02]],
      slot: (k, j) => (j === 0 || j === 1 || j === 5 ? S.SOLE : S.SHOE),
      xf: (v) => { const y = v[1]; v[1] = -v[2]; v[2] = y; },
    });
  }
}

export function bodyGeometry() {
  const M = new Builder();
  trunk(M); head(M); limbs(M);
  const g = M.build();
  g.userData.triangles = M.triangles;
  return g;
}
