// What people wear on top of the body (figure-mesh.js): hair, hats, beards, glasses, a coat's
// skirts and a skirt. Each is its own instanced mesh, drawn only for the people who wear it.
import { B, S } from './figure-defs.js';
import { Builder, loft, blob, bar, rod, HEAD, faceZ } from './figure-mesh.js';

const H = (i, grow = 1.07, up = 0.004) => [HEAD[i][0] + up, HEAD[i][1] * grow + 0.002, HEAD[i][2] * grow + 0.002, 0, HEAD[i][4]];
const done = (M) => { const g = M.build(); g.userData.triangles = M.triangles; return g; };

// A head of hair from ring `from` of the head up (n 12 from -0.5, like the head: step j is centred
// j*30 degrees round from the front). Holes leave the face clear.
function cap(M, o = {}) {
  const grow = o.grow ?? 1.07, rings = [];
  for (let i = 4; i < HEAD.length; i++) rings.push(i === HEAD.length - 1 ? [HEAD[i][0] + 0.012, 0, 0, 0, HEAD[i][4]] : H(i, grow, 0.004));
  loft(M, {
    n: o.n ?? 12, off: -0.5, bone: B.HEAD, slot: (k, j) => {
      const jj = Math.round((j * 12) / (o.n ?? 12)) % 12;            // in head steps
      if (k === 0) return jj >= 4 && jj <= 8 ? S.HAIR : -1;          // the nape
      if (k <= 2) return jj >= 3 && jj <= 9 ? S.HAIR : -1;           // sides and back, sideburns
      if (k === 3) return jj <= 1 || jj === 11 ? -1 : S.HAIR;        // the forehead stays clear
      return S.HAIR;
    },
    rings, bump: o.bump,
  });
}

export function hairGeometry(style) {
  const M = new Builder();
  if (style === 'short') cap(M);
  else if (style === 'curly') cap(M, { n: 16, grow: 1.15, bump: (k, j) => 1 + 0.07 * ((j + k) % 2 ? 1 : -1) });
  else if (style === 'bun') {
    cap(M, { grow: 1.05 });
    blob(M, 0, 1.768, -0.088, 0.042, 0.04, 0.04, { n: 8, bone: B.HEAD, slot: S.HAIR });
  } else if (style === 'ponytail') {
    cap(M, { grow: 1.05 });
    loft(M, {
      n: 6, bone: B.HEAD, slot: S.HAIR,
      rings: [[1.50, 0, 0, 0, -0.150], [1.53, 0.016, 0.014, 0, -0.146], [1.62, 0.026, 0.022, 0, -0.130], [1.69, 0.028, 0.024, 0, -0.112], [1.72, 0, 0, 0, -0.100]],
    });
  } else if (style === 'long') {
    cap(M, { grow: 1.08 });
    // falling to the shoulders behind and at the sides, open in front; the ends follow the chest
    loft(M, {
      n: 12, off: -0.5, slot: (k, j) => (j <= 2 || j >= 10 ? -1 : S.HAIR),
      rings: [[1.44, 0.105, 0.075, 0, -0.055], [1.52, 0.098, 0.090, 0, -0.040], [1.60, 0.088, 0.104, 0, -0.022], [1.66, 0.086, 0.110, 0, -0.008]],
      rig: (k) => [[B.HEAD, B.CHEST, 0.8], [B.HEAD, B.CHEST, 0.45], [B.HEAD, B.HEAD, 0], [B.HEAD, B.HEAD, 0]][k],
    });
  }
  return done(M);
}

export function hatGeometry(kind) {
  const M = new Builder(), head = { bone: B.HEAD };
  if (kind === 'cap') {
    loft(M, { ...head, n: 12, off: -0.5, slot: S.HAT, rings: [[1.725, 0.084, 0.104, 0, 0.002], [1.765, 0.081, 0.101, 0, 0], [1.795, 0.063, 0.081, 0, -0.004], [1.812, 0.035, 0.045, 0, -0.006], [1.818, 0, 0, 0, -0.006]] });
    blob(M, 0, 1.728, 0.128, 0.074, 0.006, 0.06, { ...head, n: 10, slot: S.VISOR, rings: 3 });
  } else if (kind === 'beanie') {
    loft(M, {
      ...head, n: 12, off: -0.5, rings: [[1.666, 0.087, 0.107, 0, 0.004], [1.700, 0.088, 0.108, 0, 0.004], [1.706, 0.084, 0.104, 0, 0.003],
        [1.752, 0.081, 0.100, 0, 0], [1.792, 0.064, 0.082, 0, -0.006], [1.814, 0.032, 0.042, 0, -0.008], [1.820, 0, 0, 0, -0.008]],
      slot: (k, j) => (k === 0 ? (j <= 1 || j === 11 ? -1 : S.HATBAND) : S.HAT), // rolled up over the brows
    });
  } else if (kind === 'trilby') {
    loft(M, {
      ...head, n: 12, off: -0.5, rings: [[1.735, 0.081, 0.101, 0, 0], [1.756, 0.079, 0.099, 0, -0.001], [1.805, 0.073, 0.093, 0, -0.004], [1.836, 0.066, 0.085, 0, -0.006], [1.840, 0, 0, 0, -0.006]],
      slot: (k) => (k === 0 ? S.HATBAND : S.HAT),
    });
    // the brim: an annulus, its outline going bottom-inner, bottom-outer, top-outer, top-inner
    loft(M, { ...head, n: 16, slot: S.HAT, rings: [[1.731, 0.079, 0.099, 0, 0.002], [1.729, 0.148, 0.168, 0, 0.008], [1.736, 0.148, 0.168, 0, 0.008], [1.739, 0.079, 0.099, 0, 0.002]] });
  } else if (kind === 'police') {
    loft(M, {
      ...head, n: 12, off: -0.5, rings: [[1.728, 0.085, 0.105, 0, 0.004], [1.752, 0.087, 0.107, 0, 0.004], [1.792, 0.097, 0.119, 0, 0.008], [1.802, 0.095, 0.116, 0, 0.008], [1.805, 0, 0, 0, 0.008]],
      slot: (k) => (k === 0 ? S.HATBAND : S.HAT),
    });
    blob(M, 0, 1.729, 0.12, 0.08, 0.006, 0.056, { ...head, n: 10, slot: S.VISOR, rings: 3 });
    blob(M, 0, 1.770, 0.122, 0.014, 0.016, 0.004, { ...head, slot: S.HATBADGE, rings: 3 });
  }
  return done(M);
}

// A full beard: chin, jaw and cheeks, with the mouth left clear; the chin moves with the jaw.
export function beardGeometry() {
  const M = new Builder();
  loft(M, {
    n: 12, off: -0.5,
    rings: [[1.528, 0, 0, 0, 0.054], [1.543, 0.042, 0.042, 0, 0.052], [1.565, 0.061, 0.073, 0, 0.035], [1.588, 0.069, 0.089, 0, 0.023],
      [1.606, 0.072, 0.095, 0, 0.018], [1.625, 0.074, 0.099, 0, 0.015], [1.650, 0.077, 0.101, 0, 0.012]],
    slot: (k, j) => {
      if (j >= 4 && j <= 8) return -1;
      if (k === 3) return j === 0 ? -1 : S.HAIR;                     // the mouth
      if (k === 5) return j === 2 || j === 3 || j === 9 || j === 10 ? S.HAIR : -1;
      return S.HAIR;
    },
    rig: (k, j) => (k <= 3 ? [B.HEAD, B.JAW, Math.min(1, Math.max(0, Math.cos(((j - 0.5) * Math.PI) / 6) / 0.5))] : [B.HEAD, B.HEAD, 0]),
  });
  return done(M);
}

export function moustacheGeometry() {
  const M = new Builder(), z = faceZ(0, 1.618) + 0.005;
  // two halves, their outer ends drooping
  for (const sx of [-1, 1]) bar(M, 0.014 * sx, 1.6165, z, 0.017, 0.0055, 0.006, -0.28 * sx, { n: 6, bone: B.HEAD, slot: S.HAIR });
  return done(M);
}

export function glassesGeometry() {
  const M = new Builder(), z = faceZ(0.033, 1.676) + 0.012, o = { bone: B.HEAD, slot: S.FRAME };
  for (const sx of [-1, 1]) {
    blob(M, 0.033 * sx, 1.676, z, 0.019, 0.014, 0.0025, { n: 8, bone: B.HEAD, slot: S.GLASS, rings: 3 });
    rod(M, [0.052 * sx, 1.68, z], [0.079 * sx, 1.672, -0.01], 0.0022, o);
  }
  rod(M, [-0.014, 1.682, z + 0.001], [0.014, 1.682, z + 0.001], 0.0025, o);
  return done(M);
}

// Below the waist, the cloth follows the thigh on its side more the lower it hangs.
function skirtRig(rings, n, off) {
  return (k, j) => {
    const a = ((j + off) / n) * Math.PI * 2, s = Math.sin(a), y = rings[k][0];
    const low = Math.min(1, Math.max(0, (0.98 - y) / 0.43));
    return [B.PELVIS, s > 0 ? B.L_TH : B.R_TH, 0.75 * low * low * (3 - 2 * low) * (0.35 + 0.65 * Math.abs(s))];
  };
}

// A coat's skirts, to the knees, open at the front.
export function coatGeometry() {
  const M = new Builder(), n = 16, off = -0.5;
  const rings = [[0.50, 0.215, 0.165, 0, -0.005], [0.62, 0.205, 0.158, 0, -0.008], [0.76, 0.195, 0.150, 0, -0.012],
    [0.90, 0.186, 0.136, 0, -0.015], [0.99, 0.173, 0.124, 0, -0.012], [1.05, 0.158, 0.112, 0, -0.006]];
  loft(M, { n, off, rings, slot: (k, j) => (j === 0 && k <= 2 ? -1 : S.TOP), rig: skirtRig(rings, n, off) });
  return done(M);
}

export function skirtGeometry() {
  const M = new Builder(), n = 14, off = 0;
  const rings = [[0.60, 0.200, 0.155, 0, -0.004], [0.72, 0.190, 0.145, 0, -0.008], [0.86, 0.178, 0.128, 0, -0.012],
    [0.96, 0.170, 0.120, 0, -0.012], [1.03, 0.158, 0.110, 0, -0.006]];
  loft(M, { n, off, rings, slot: S.SKIRT, rig: skirtRig(rings, n, off) });
  return done(M);
}
