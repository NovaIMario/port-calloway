// Small vector and matrix helpers for posing people. They work in place on arrays made once, so
// posing a crowd allocates nothing per frame. Vectors are [x, y, z]; matrices are 12 numbers in
// an array at an offset, 3x4 row-major: [r00 r01 r02 tx, r10 r11 r12 ty, r20 r21 r22 tz].

export function set(o, x, y, z) { o[0] = x; o[1] = y; o[2] = z; return o; }
export function copy(o, a) { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; return o; }
export function add(o, a, b, s = 1) { o[0] = a[0] + b[0] * s; o[1] = a[1] + b[1] * s; o[2] = a[2] + b[2] * s; return o; }
export function sub(o, a, b) { o[0] = a[0] - b[0]; o[1] = a[1] - b[1]; o[2] = a[2] - b[2]; return o; }
export function scale(o, a, s) { o[0] = a[0] * s; o[1] = a[1] * s; o[2] = a[2] * s; return o; }
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export function cross(o, a, b) {
  const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0];
  o[0] = x; o[1] = y; o[2] = z; return o;
}
export function norm(o, a = o) {
  const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
  o[0] = a[0] / l; o[1] = a[1] / l; o[2] = a[2] / l; return o;
}
export function lerp3(o, a, b, t) {
  o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; return o;
}
// o = a with its part along unit vector n removed, normalised (a direction square to n)
export function perp(o, a, n) {
  const d = dot(a, n);
  o[0] = a[0] - n[0] * d; o[1] = a[1] - n[1] * d; o[2] = a[2] - n[2] * d;
  const l = Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2]);
  if (l < 1e-6) { // a lies along n: any square direction will do
    if (Math.abs(n[1]) < 0.9) set(o, -n[2], 0, n[0]); else set(o, 1, 0, 0);
    return norm(o);
  }
  o[0] /= l; o[1] /= l; o[2] /= l; return o;
}
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mixN = (a, b, t) => a + (b - a) * t;

// ---- matrices ----
export function ident(m, i = 0) {
  m[i] = 1; m[i + 1] = 0; m[i + 2] = 0; m[i + 3] = 0;
  m[i + 4] = 0; m[i + 5] = 1; m[i + 6] = 0; m[i + 7] = 0;
  m[i + 8] = 0; m[i + 9] = 0; m[i + 10] = 1; m[i + 11] = 0;
}
// rotation Ry(y)·Rx(x)·Rz(z) (three.js Euler order 'YXZ'), then the translation
export function euler(m, i, x, y, z, tx = 0, ty = 0, tz = 0) {
  const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
  m[i] = cy * cz + sy * sx * sz; m[i + 1] = -cy * sz + sy * sx * cz; m[i + 2] = sy * cx; m[i + 3] = tx;
  m[i + 4] = cx * sz; m[i + 5] = cx * cz; m[i + 6] = -sx; m[i + 7] = ty;
  m[i + 8] = -sy * cz + cy * sx * sz; m[i + 9] = sy * sz + cy * sx * cz; m[i + 10] = cy * cx; m[i + 11] = tz;
}
// o = a·b (o may be a or b)
export function mul(o, oi, a, ai, b, bi) {
  const a0 = a[ai], a1 = a[ai + 1], a2 = a[ai + 2], a3 = a[ai + 3], a4 = a[ai + 4], a5 = a[ai + 5];
  const a6 = a[ai + 6], a7 = a[ai + 7], a8 = a[ai + 8], a9 = a[ai + 9], a10 = a[ai + 10], a11 = a[ai + 11];
  const b0 = b[bi], b1 = b[bi + 1], b2 = b[bi + 2], b3 = b[bi + 3], b4 = b[bi + 4], b5 = b[bi + 5];
  const b6 = b[bi + 6], b7 = b[bi + 7], b8 = b[bi + 8], b9 = b[bi + 9], b10 = b[bi + 10], b11 = b[bi + 11];
  o[oi] = a0 * b0 + a1 * b4 + a2 * b8; o[oi + 1] = a0 * b1 + a1 * b5 + a2 * b9; o[oi + 2] = a0 * b2 + a1 * b6 + a2 * b10; o[oi + 3] = a0 * b3 + a1 * b7 + a2 * b11 + a3;
  o[oi + 4] = a4 * b0 + a5 * b4 + a6 * b8; o[oi + 5] = a4 * b1 + a5 * b5 + a6 * b9; o[oi + 6] = a4 * b2 + a5 * b6 + a6 * b10; o[oi + 7] = a4 * b3 + a5 * b7 + a6 * b11 + a7;
  o[oi + 8] = a8 * b0 + a9 * b4 + a10 * b8; o[oi + 9] = a8 * b1 + a9 * b5 + a10 * b9; o[oi + 10] = a8 * b2 + a9 * b6 + a10 * b10; o[oi + 11] = a8 * b3 + a9 * b7 + a10 * b11 + a11;
}
// a frame with the given axes as columns, at t
export function frame(m, i, X, Y, Z, t) {
  m[i] = X[0]; m[i + 1] = Y[0]; m[i + 2] = Z[0]; m[i + 3] = t[0];
  m[i + 4] = X[1]; m[i + 5] = Y[1]; m[i + 6] = Z[1]; m[i + 7] = t[1];
  m[i + 8] = X[2]; m[i + 9] = Y[2]; m[i + 10] = Z[2]; m[i + 11] = t[2];
}
export function point(o, m, i, x, y, z) {
  return set(o, m[i] * x + m[i + 1] * y + m[i + 2] * z + m[i + 3], m[i + 4] * x + m[i + 5] * y + m[i + 6] * z + m[i + 7], m[i + 8] * x + m[i + 9] * y + m[i + 10] * z + m[i + 11]);
}
export function vec(o, m, i, x, y, z) {
  return set(o, m[i] * x + m[i + 1] * y + m[i + 2] * z, m[i + 4] * x + m[i + 5] * y + m[i + 6] * z, m[i + 8] * x + m[i + 9] * y + m[i + 10] * z);
}
// m = m·T(x, y, z)
export function translate(m, i, x, y, z) {
  m[i + 3] += m[i] * x + m[i + 1] * y + m[i + 2] * z;
  m[i + 7] += m[i + 4] * x + m[i + 5] * y + m[i + 6] * z;
  m[i + 11] += m[i + 8] * x + m[i + 9] * y + m[i + 10] * z;
}
// m = m·Scale(x, y, z)
export function scaleBy(m, i, x, y, z) {
  m[i] *= x; m[i + 4] *= x; m[i + 8] *= x;
  m[i + 1] *= y; m[i + 5] *= y; m[i + 9] *= y;
  m[i + 2] *= z; m[i + 6] *= z; m[i + 10] *= z;
}
export function copyM(o, oi, a, ai) { for (let k = 0; k < 12; k++) o[oi + k] = a[ai + k]; }

// Two-bone IK. From joint S, segments a then b, reaching for T, the middle joint bending towards
// `pole`. Writes the middle joint E, the reached end W, the segments' directions u and f, and the
// hinge axis X (sign +1 for legs, whose knees bend forward; -1 for arms). Returns whether T was reached.
const _n = [0, 0, 0], _m = [0, 0, 0];
export function ik(S, T, a, b, pole, sign, E, W, u, f, X) {
  sub(_n, T, S);
  let d = len(_n);
  if (d < 1e-6) set(_n, 0, -1, 0); else scale(_n, _n, 1 / d);
  const reach = d <= a + b - 1e-4;
  d = clamp(d, Math.abs(a - b) + 1e-4, (a + b) * 0.9999);
  perp(_m, pole, _n);
  const ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
  set(u, _n[0] * ca + _m[0] * sa, _n[1] * ca + _m[1] * sa, _n[2] * ca + _m[2] * sa);
  add(E, S, u, a);
  add(W, S, _n, d);
  sub(f, W, E); scale(f, f, 1 / b);
  cross(X, _m, _n); norm(X); if (sign < 0) scale(X, X, -1);
  return reach;
}
