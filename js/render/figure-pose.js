// Posing a person: from the simulation's fields (docs/CHARACTERS.md) to a matrix per bone.
// Legs and arms are two-bone IK chains reaching for targets: feet that roll heel to toe and stay
// planted while they carry the weight, a gun held where the aim points, the other hand doing the
// reload, the poses (crossed, hips, kneel, sit, point, and on the beach lie, prone, recline,
// ground). When a limb's hold changes it fades from
// where it was; breathing, talking, a punch, a reload and the recoil ride on top. All of it is in
// "body space" (the person's own frame: feet at the origin, facing +z, their right at -x,
// height 1) until the root matrix puts it in the world. Nothing here allocates per frame.
import { WEAPONS } from '../combat.js';
import { B, NB, REST } from './figure-defs.js';
import { PALETTE_FLOATS } from './figure-look.js';
import {
  set, copy, add, sub, scale, cross, norm, perp, clamp, smooth, mixN,
  euler, mul, frame, point, vec, translate, scaleBy, copyM, ik,
} from './figure-math.js';

const TAU = Math.PI * 2;
const PUNCH = WEAPONS.fist.swing, BAT_SWING = WEAPONS.bat.swing;
// Gun space (render/guns.js): the origin in the gun hand, the barrel along -y, the top +z.
const STOCK = { rifle: 0.34, shotgun: 0.36, sniper: 0.44 };   // the butt, behind the grip
const GRIP = { pistol: [0.03, 0.004, -0.032], smg: [0, -0.1, -0.11], shotgun: [0, -0.42, -0.01], rifle: [0, -0.39, -0.005], sniper: [0, -0.3, -0.005], launcher: [0, -0.38, -0.09] };
const WELL = { pistol: [0, 0.01, -0.1], smg: [0, -0.1, -0.18], rifle: [0, -0.16, -0.2] }; // where a magazine goes in
const RELOAD = { pistol: 'mag', smg: 'mag', rifle: 'mag', shotgun: 'shell', sniper: 'bolt', launcher: 'rocket' };
const KICK = { pistol: [0.035, 0.35], smg: [0.02, 0.12], shotgun: [0.05, 0.25], rifle: [0.025, 0.1], sniper: [0.05, 0.2], launcher: [0.07, 0.05] };

// holds: the right (gun) arm, the left arm, the body and legs
const R_LOCO = 0, R_AIM = 1, R_CARRY2 = 2, R_CARRY1 = 3, R_PHONE = 4, R_UP = 5, R_CROSSED = 6, R_HIPS = 7, R_POINT = 8,
  R_KNEEL = 9, R_SIT = 10, R_GUARD = 11, R_BAT = 12, R_HAIL = 13, R_CHUTE = 14;
const L_LOCO = 0, L_GRIP = 1, L_BROLLY = 2, L_UP = 3, L_CROSSED = 4, L_HIPS = 5, L_KNEEL = 6, L_SIT = 7, L_GUARD = 8, L_CHUTE = 9;
const BODY_GAIT = 0, BODY_KNEEL = 1, BODY_SIT = 2, BODY_CHUTE = 3;
// at rest on the beach: lying face up, face down, back on a lounger, sitting on the sand. Each has
// a body hold and an arm hold for each side (R_ and L_ ids after the others).
const BODY_LIE = 4, BODY_PRONE = 5, BODY_RECLINE = 6, BODY_GROUND = 7;
const REST_POSE = { lie: BODY_LIE, prone: BODY_PRONE, recline: BODY_RECLINE, ground: BODY_GROUND };
const R_REST0 = 15 - BODY_LIE, L_REST0 = 10 - BODY_LIE; // R_ hold = R_REST0 + body hold

// What the renderer keeps per person (made once, when they first appear).
export class PoseState {
  constructor() {
    this.t = -1; this.v = 0; this.ph = 0; this.dx = 0; this.dz = 1; this.px = 0; this.pz = 0;
    this.down = 0; this.rel = 0; this.aimW = 0;
    // body: pelvis x y z, pitch yaw roll; spine p y r; chest p y r; neck p y; head p y r;
    // right ankle x y z, foot pitch, foot yaw, knee pole y; the left the same; one spare
    this.body = new Float32Array(30); this.bodySnap = new Float32Array(30); this.bodyMode = -1; this.bodyK = 1;
    // per arm: hand origin (where a gun's grip is), finger direction, thumb direction, elbow pole
    this.arms = new Float32Array(24); this.armSnap = new Float32Array(24); this.armMode = [-1, -1]; this.armK = [1, 1];
    // the look, resolved; what it was made from; the colours; which extra meshes they wear
    this.look = {}; this.src = {}; this.pal = new Float32Array(PALETTE_FLOATS); this.made = false;
    this.wear = new Int8Array(6);
  }
}

// What a person holds and where, filled in by posePerson (3x4 row-major matrices, world space).
export function makeHeld() {
  return {
    gun: null, gunM: new Float32Array(12), propM: new Float32Array(12), phone: false, phoneM: new Float32Array(12),
    brolly: false, brollyM: new Float32Array(12), mag: false, shell: false, rocket: false, empty: false,
  };
}

// ---- the person being posed (one at a time) ----
let DT = 0, FIRST = false;
const ease = (rate) => (FIRST ? 1 : 1 - Math.exp(-rate * DT));
const ease3 = (k) => k * k * (3 - 2 * k);
const BM = new Float32Array(NB * 12), CS = new Float32Array(12), PS = new Float32Array(12), TMP = new Float32Array(12), R0 = new Float32Array(12);
const LB = new Float32Array(30), BV = new Float32Array(30), LA = new Float32Array(24), OV = new Float32Array(12);
const shR = [0, 0, 0], shL = [0, 0, 0], hipR = [0, 0, 0], hipL = [0, 0, 0], kneeR = [0, 0, 0], kneeL = [0, 0, 0];
const aimDir = [0, 0, 1], aimUp = [0, 1, 0], gO = [0, 0, 0], gX = [1, 0, 0], gY = [0, 1, 0], gZ = [0, 0, 1];
const a = [0, 0, 0], b = [0, 0, 0], E = [0, 0, 0], Wr = [0, 0, 0], U = [0, 0, 0], F = [0, 0, 0], HX = [0, 0, 0];
const X = [0, 0, 0], Y = [0, 0, 0], Z = [0, 0, 0], P = [0, 0, 0], Q = [0, 0, 0], K0 = [0, 0, 0], K1 = [0, 0, 0];
const KT = new Float32Array(12), KP = Array.from({ length: 12 }, () => [0, 0, 0]);
const C = { moveW: 0, runW: 0, idleW: 0, sR: 0, sL: 0, amp: 0, br: 0, handS: 1, weapon: null, mdx: 0, mdz: 1, oneHand: false };
const LIE_LEGS = [-0.16, 0.14, -0.03, 0, -0.35, 0, 0.15, 0.15, 0, 0, 0.35, 0];

const chestP = (o, x, y, z) => point(o, CS, 0, x, y, z);   // where a point of the chest (rest pose) is now
const pelvisP = (o, x, y, z) => point(o, PS, 0, x, y, z);
const chestV = (o, x, y, z) => norm(vec(o, CS, 0, x, y, z));   // a direction in the chest's frame, in body space
const gunP = (o, x, y, z) => set(o, gO[0] + gX[0] * x + gY[0] * y + gZ[0] * z, gO[1] + gX[1] * x + gY[1] * y + gZ[1] * z, gO[2] + gX[2] * x + gY[2] * y + gZ[2] * z);
function put(A, i, o, fx, fy, fz, tx, ty, tz, px, py, pz) {
  A[i] = o[0]; A[i + 1] = o[1]; A[i + 2] = o[2]; A[i + 3] = fx; A[i + 4] = fy; A[i + 5] = fz;
  A[i + 6] = tx; A[i + 7] = ty; A[i + 8] = tz; A[i + 9] = px; A[i + 10] = py; A[i + 11] = pz;
}
function blend(A, i, S, j, w) { if (w > 0) for (let k = 0; k < 12; k++) A[i + k] += (S[j + k] - A[i + k]) * w; }
// keyframes: times KT[0..n-1], points KP[0..n-1]; o = the point at time u, eased between keys
function keyed(o, u, n) {
  let k = 0;
  while (k < n - 2 && u >= KT[k + 1]) k++;
  const e = smooth(KT[k], KT[k + 1], u);
  return set(o, KP[k][0] + (KP[k + 1][0] - KP[k][0]) * e, KP[k][1] + (KP[k + 1][1] - KP[k][1]) * e, KP[k][2] + (KP[k + 1][2] - KP[k][2]) * e);
}
function keyGun(k, tt, x, y, z) { KT[k] = tt; gunP(KP[k], x, y, z); }
function keyGrip(k, tt, g) { KT[k] = tt; gunP(KP[k], g[0], g[1], g[2]); }
function keyBelt(k, tt) { KT[k] = tt; pelvisP(KP[k], 0.13, 1.0, 0.1); }

// ---- walking and running ----
// The stride (two steps) and the share of it each foot spends on the ground come from the speed
// (cadence rises with it). A foot on the ground is planted: it lands on the heel, rolls flat, then
// rises on the ball, so the ankle covers less ground than the foot does and the legs can reach.
const G = { beta: 0.6, Sl: 0, c0: 0, p0: 0, pt: 0, q2: 0.55, lift: 0, kick: 0, footX: 0.11, Lc: 1 };
const FOOT = { f: 0, u: 0, p: 0 };
const HEEL = 0.06, BALL = 0.16, ANK = 0.08; // the heel behind and the ball in front of the ankle; its height

function gaitParams(vb, age2) {
  const { moveW, runW } = C;
  const steps = mixN(1 + 0.6 * vb, 2.4 + 0.12 * vb, runW) * (1 + 0.15 * age2);
  const Lc = Math.max(0.25, (2 * vb) / steps);
  let beta = mixN(0.6, 0.36, runW), Sl = beta * Lc;
  const most = mixN(0.92, 1.1, runW) * (1 - 0.2 * age2);
  if (Sl > most) { Sl = most; beta = Sl / Lc; }
  const roll = Math.max(0, C.mdz);
  G.Lc = Lc; G.beta = beta; G.Sl = Sl * moveW; G.c0 = G.Sl * mixN(0.5, 0.38, roll);
  G.p0 = mixN(0.3, 0.15, runW) * moveW * roll; G.pt = mixN(0.8, 0.9, runW) * moveW * roll;
  G.q2 = mixN(0.55, 0.3, runW); G.lift = mixN(0.06, 0.2, runW) * moveW;
  G.kick = runW * (0.08 + 0.05 * vb) * moveW; G.footX = mixN(0.11, 0.088, moveW);
}
// on the ground, q from heel strike (0) to toe-off (1): the ankle (along the movement, up), the pitch
function stanceAt(q) {
  const flat = G.c0 - G.Sl * q; // where the ankle would be with the foot flat
  if (q < 0.15) {
    const k = 1 - q / 0.15, p = -G.p0 * k * k, c = Math.cos(p), s = Math.sin(p);
    FOOT.f = flat - HEEL + ANK * s + HEEL * c; FOOT.u = ANK * c - HEEL * s; FOOT.p = p;
  } else if (q > G.q2) {
    const k = (q - G.q2) / (1 - G.q2), p = G.pt * k * k, c = Math.cos(p), s = Math.sin(p);
    FOOT.f = flat + BALL + ANK * s - BALL * c; FOOT.u = ANK * c + BALL * s; FOOT.p = p;
  } else { FOOT.f = flat; FOOT.u = ANK; FOOT.p = 0; }
}
function footAt(s, side, fo) {
  let f, u, p;
  if (s < G.beta) { stanceAt(s / G.beta); f = FOOT.f; u = FOOT.u; p = FOOT.p; }
  else { // in the air, from toe-off to the next heel strike; a runner's heel kicks up behind
    const q = (s - G.beta) / (1 - G.beta);
    stanceAt(1); const f0 = FOOT.f, u0 = FOOT.u, p0 = FOOT.p;
    stanceAt(0);
    const e = q * q * q * (q * (q * 6 - 15) + 10), sq = Math.sin(Math.PI * q);
    f = f0 + (FOOT.f - f0) * e;
    u = u0 + (FOOT.u - u0) * q + G.lift * sq + G.kick * Math.sin(Math.PI * Math.min(1, q * 1.6));
    p = p0 + (FOOT.p - p0) * smooth(0, 1, q) - 0.2 * sq * C.moveW;
  }
  LB[fo] = side * G.footX + C.mdx * f; LB[fo + 1] = u; LB[fo + 2] = 0.015 + C.mdz * f;
  LB[fo + 3] = p; LB[fo + 4] = side * 0.09; LB[fo + 5] = 0;
  return f;
}

// ---- the legs and body for each hold ----
function liveBody(mode, t) {
  LB.fill(0);
  if (mode === BODY_GAIT) {
    const { moveW, runW, sR } = C;
    const fR = footAt(sR, -1, 17), fL = footAt(C.sL, 1, 23);
    const bob = mixN(-0.016 * Math.cos(2 * TAU * sR), -0.03 * Math.cos(2 * TAU * (sR - G.beta / 2)), runW) * moveW;
    LB[0] = -0.018 * Math.sin(TAU * sR) * moveW * (1 - runW);            // over the foot that carries the weight
    LB[1] = 0.937 - 0.022 * moveW * (1 - runW) - 0.06 * runW + bob;
    LB[3] = (0.03 * moveW + 0.1 * runW) * C.mdz;                         // leaning into it
    LB[4] = (0.12 * moveW * C.mdz * (fR - fL)) / Math.max(G.Sl, 0.05);   // hips turn with the stride
    LB[5] = -0.035 * Math.sin(TAU * sR) * moveW * (1 - runW);
    LB[6] = (0.02 * moveW + 0.06 * runW) * C.mdz;
    LB[9] = 0.04 * runW; LB[10] = -1.1 * LB[4]; LB[11] = -0.6 * LB[5];   // shoulders against the hips
    LB[14] = -(LB[3] + LB[6] + LB[9]) * 0.8;                             // eyes on the way ahead
  } else if (mode === BODY_KNEEL) { // the right knee down, toes tucked; looking at the ground
    LB[1] = 0.505; LB[2] = -0.02; LB[3] = 0.15; LB[6] = 0.12; LB[9] = 0.14; LB[12] = 0.15; LB[14] = 0.35;
    LB[17] = -0.10; LB[18] = 0.2; LB[19] = -0.36; LB[20] = 1.4; LB[22] = -0.35;
    LB[23] = 0.11; LB[24] = 0.085; LB[25] = 0.36; LB[28] = 0.6;
  } else if (mode === BODY_SIT) { // on something 0.45 m high, feet on the ground in front
    LB[1] = 0.545; LB[2] = -0.03; LB[3] = 0.02; LB[6] = 0.06; LB[9] = 0.04; LB[12] = 0.05; LB[14] = -0.08;
    LB[17] = -0.11; LB[18] = 0.085; LB[19] = 0.47; LB[21] = -0.08; LB[22] = 0.3;
    LB[23] = 0.11; LB[24] = 0.085; LB[25] = 0.45; LB[27] = 0.08; LB[28] = 0.3;
  } else if (mode === BODY_LIE) { // on the back, the hips' joints a hand above the ground, heels down, toes up and out
    LB[1] = 0.115; LB[3] = -Math.PI / 2; LB[12] = 0.12; LB[14] = 0.08;
    LB[17] = -0.13; LB[18] = 0.075; LB[19] = 0.84; LB[20] = -1.25; LB[21] = -0.35; LB[22] = 3;
    LB[23] = 0.13; LB[24] = 0.075; LB[25] = 0.84; LB[26] = -1.25; LB[27] = 0.35; LB[28] = 3;
  } else if (mode === BODY_PRONE) { // face down, the head lifted a little, the tops of the feet on the ground
    LB[1] = 0.11; LB[3] = Math.PI / 2; LB[12] = -0.25; LB[14] = -0.2;
    LB[17] = -0.12; LB[18] = 0.07; LB[19] = -0.84; LB[20] = 2.75; LB[22] = -3;
    LB[23] = 0.12; LB[24] = 0.07; LB[25] = -0.84; LB[26] = 2.75; LB[28] = -3;
  } else if (mode === BODY_RECLINE) { // back against a raised back rest, legs out along the seat (the seat is y = 0)
    LB[1] = 0.1; LB[3] = -0.95; LB[6] = 0.04; LB[9] = 0.04; LB[12] = 0.35; LB[14] = 0.2;
    LB[17] = -0.11; LB[18] = 0.075; LB[19] = 0.82; LB[20] = -1.1; LB[21] = -0.25; LB[22] = 3;
    LB[23] = 0.11; LB[24] = 0.075; LB[25] = 0.82; LB[26] = -1.1; LB[27] = 0.25; LB[28] = 3;
  } else if (mode === BODY_GROUND) { // sitting on the sand, knees up, leaning back on the hands
    LB[1] = 0.11; LB[3] = -0.42; LB[6] = 0.06; LB[9] = 0.06; LB[12] = 0.12; LB[14] = 0.12;
    LB[17] = -0.14; LB[18] = 0.085; LB[19] = 0.6; LB[21] = -0.15; LB[22] = 3;
    LB[23] = 0.14; LB[24] = 0.085; LB[25] = 0.6; LB[27] = 0.15; LB[28] = 3;
  } else { // hanging under a parachute, legs dangling
    LB[1] = 0.94; LB[9] = -0.05; LB[14] = -0.12;
    LB[17] = -0.10; LB[18] = 0.16 + 0.03 * Math.sin(t * 1.3); LB[19] = 0.10; LB[20] = 0.5; LB[22] = 0.1;
    LB[23] = 0.10; LB[24] = 0.15 + 0.03 * Math.sin(t * 1.3 + 2); LB[25] = 0.06; LB[26] = 0.5; LB[28] = 0.1;
  }
}

// ---- the arms for each hold (A at i: hand origin, fingers, thumb, elbow pole; body space) ----
// At rest on the beach (side 0 right, 1 left): by the sides lying down, beside the head face down,
// on the stomach on a lounger, on the sand behind when sitting.
function restArm(A, i, side, mode) {
  const m = side ? 1 : -1;
  if (mode === BODY_LIE) {
    chestP(P, m * 0.27, 0.9, -0.05); chestV(X, 0, -1, 0.1); chestV(Y, -m * 0.2, 0, 1); chestV(Z, m, 0, -0.6);
  } else if (mode === BODY_PRONE) {
    chestP(P, m * 0.25, 1.68, 0.07); chestV(X, m * 0.1, 1, 0.15); chestV(Y, -m, 0, 0); chestV(Z, m, -0.6, -0.4);
  } else if (mode === BODY_RECLINE) {
    chestP(P, m * 0.07, 1.0, 0.17); chestV(X, -m, -0.1, 0.25); chestV(Y, 0, 1, 0); chestV(Z, m, 0, -0.5);
  } else {
    set(P, m * 0.25, 0.02, -0.36); set(X, m * 0.15, -0.15, -1); norm(X); set(Y, -m, 0, 0); set(Z, m * 0.4, 0, -1);
  }
  put(A, i, P, X[0], X[1], X[2], Y[0], Y[1], Y[2], Z[0], Z[1], Z[2]);
}

// Swinging with the stride (side 0 right, 1 left): forward when the other leg is.
function locoArm(A, i, side, ampScale) {
  const m = side ? -1 : 1, S = side ? shL : shR, s = side ? C.sL : C.sR;
  const amp = C.amp * ampScale, psi = -amp * Math.cos(TAU * s), rel = amp > 1e-3 ? psi / amp : 0;
  const flex = mixN(0.16 + 0.3 * Math.max(0, rel) * C.moveW, 1.45 + 0.3 * rel, C.runW) + C.idleW * (0.08 + 0.02 * C.br);
  const ab = -mixN(0.08, 0.15, C.runW) * m, ca = Math.cos(ab), sa = Math.sin(ab);
  const uy0 = -Math.cos(psi), uz = Math.sin(psi), fy0 = Math.sin(psi), fz = Math.cos(psi);
  set(U, -uy0 * sa, uy0 * ca, uz);  // the upper arm, swung forward by psi and out by ab
  set(F, -fy0 * sa, fy0 * ca, fz);  // its front
  const cf = Math.cos(flex), sf = Math.sin(flex);
  set(a, U[0] * cf + F[0] * sf + m * 0.3 * C.runW * sf, U[1] * cf + F[1] * sf, U[2] * cf + F[2] * sf); norm(a); // the forearm
  add(P, S, U, 0.29); add(P, P, a, 0.25);
  set(b, a[0] + F[0] * 0.12, a[1] + F[1] * 0.12, a[2] + F[2] * 0.12); norm(b); // fingers, curled a little
  add(P, P, b, 0.07 * C.handS);
  put(A, i, P, b[0], b[1], b[2], F[0] * cf - U[0] * sf, F[1] * cf - U[1] * sf, F[2] * cf - U[2] * sf, -F[0] - 0.25 * m, -F[1], -F[2]);
}

function aimArm(A, i, level) {
  const W = C.weapon;
  const dir = level ? set(K0, 0, 0, 1) : aimDir, up = level ? set(K1, 0, 1, 0) : aimUp;
  if (W === 'grenade') { chestP(P, -0.24, 1.64, -0.12); put(A, i, P, -0.1, 0.75, -0.65, 0, 0.65, 0.75, -0.6, -0.8, -0.2); return; }
  // a stock's butt in the shoulder pocket, high enough for the cheek to rest on it with the eye
  // over the sights (the hand is the stock's length in front, the stock's middle a little above it)
  if (STOCK[W]) { chestP(P, -0.095, 1.45, 0.085); add(P, P, dir, STOCK[W]); add(P, P, up, -0.035); }
  else if (W === 'launcher') { chestP(P, -0.165, 1.495, 0); add(P, P, up, 0.05); add(P, P, dir, 0.22); }   // tube on the shoulder
  else if (C.oneHand) { chestP(P, -0.14, 1.47, 0.06); add(P, P, dir, 0.5); add(P, P, up, -0.03); }        // one arm out from the shoulder
  else { chestP(P, -0.03, 1.5, 0.06); add(P, P, dir, 0.45); add(P, P, up, -0.03); }                       // both arms out, sights at the eyes
  const long = STOCK[W] || W === 'launcher';
  put(A, i, P, dir[0], dir[1], dir[2], up[0], up[1], up[2], long ? -0.6 : -0.55, long ? -0.8 : -0.85, long ? -0.05 : -0.1);
}

function rightLive(A, mode, t) {
  switch (mode) {
    case R_CARRY1: // a pistol at the side, muzzle forward and down
      locoArm(A, 0, 0, 0.55);
      A[3] = 0.08; A[4] = -0.55; A[5] = 0.83; A[6] = 0.05; A[7] = 0.84; A[8] = 0.55;
      break;
    case R_AIM: aimArm(A, 0, false); break;
    case R_POINT:
      if (C.weapon && C.weapon !== 'bat') aimArm(A, 0, true);
      else { chestP(P, -0.12, 1.46, 0.6); put(A, 0, P, 0.05, 0.03, 1, 0, 1, 0, -0.5, -0.85, 0); }
      break;
    case R_CARRY2:
      if (C.weapon === 'launcher') { chestP(P, -0.165, 1.495, 0); add(P, P, set(K0, 0, 0.29, 0.96), 0.2); put(A, 0, P, 0, 0.29, 0.96, 0, 0.96, -0.29, -0.8, -0.6, 0); }
      else { chestP(P, -0.13, 1.09, 0.15); put(A, 0, P, 0.55, -0.42, 0.72, 0.25, 0.85, 0.3, -0.7, -0.6, -0.3); } // across the body
      break;
    case R_PHONE: chestP(P, -0.06, 1.58, 0.36); put(A, 0, P, 0.15, 0.95, 0.25, 0.2, 0.1, -1, -0.4, -1, -0.2); break;
    case R_UP: chestP(P, -0.25, 1.83, 0.07); put(A, 0, P, -0.12, 1, 0.1, 1, 0.12, 0, -1, -0.4, 0.1); break;
    case R_HAIL: chestP(P, -0.27 + 0.05 * Math.sin(t * 8), 1.87, 0.15); put(A, 0, P, -0.12, 1, 0.1, 1, 0.12, 0, -1, -0.4, 0.1); break;
    case R_CHUTE: chestP(P, -0.3, 1.97, 0.02); put(A, 0, P, -0.15, 1, 0, 1, 0.12, 0, -1, -0.3, 0); break;
    case R_CROSSED: chestP(P, 0.12, 1.285, 0.15); put(A, 0, P, 1, 0.1, -0.2, 0, 1, 0, -1, -0.5, -0.2); break;
    case R_HIPS: pelvisP(P, -0.175, 1.035, 0.005); put(A, 0, P, 0.15, -0.55, 0.82, 0, 0.82, 0.55, -1, 0.05, -0.45); break;
    case R_KNEEL: set(P, -0.13, 0.33, 0.36); put(A, 0, P, 0, -0.55, 0.85, 1, 0, 0, -0.7, 0, -0.7); break;
    case R_SIT: sub(P, kneeR, hipR); add(P, hipR, P, 0.55); P[1] += 0.075; put(A, 0, P, 0, -0.25, 1, 1, 0, 0, -0.5, -0.3, -1); break;
    case R_GUARD: chestP(P, -0.09, 1.5, 0.29); put(A, 0, P, 0.12, 0.6, 0.8, 1, 0, 0, -0.4, -1, -0.2); break;
    case R_BAT: chestP(P, -0.15, 1.31, 0.17); put(A, 0, P, -0.12, 0.75, -0.65, 0, 0.6, 0.8, -0.5, -0.85, 0); break; // on the shoulder
    default:
      if (mode >= R_REST0 + BODY_LIE) restArm(A, 0, 0, mode - R_REST0);
      else locoArm(A, 0, 0, 1);
  }
}

function leftLive(A, mode) {
  const i = 12;
  switch (mode) {
    case L_GRIP: {
      const g = GRIP[C.weapon] || GRIP.pistol;
      gunP(P, g[0], g[1], g[2]);
      if (C.weapon === 'pistol' || C.weapon === 'smg') // wrapped round the gun hand / the magazine
        put(A, i, P, -gX[0] * 0.6 - gZ[0] * 0.5 - gY[0] * 0.3, -gX[1] * 0.6 - gZ[1] * 0.5 - gY[1] * 0.3, -gX[2] * 0.6 - gZ[2] * 0.5 - gY[2] * 0.3, -gY[0], -gY[1], -gY[2], 0.75, -0.65, -0.1);
      else // under the fore-end, palm up
        put(A, i, P, -gX[0] + gZ[0] * 0.3, -gX[1] + gZ[1] * 0.3, -gX[2] + gZ[2] * 0.3, -gY[0], -gY[1], -gY[2], 0.75, -0.65, -0.1);
      break;
    }
    case L_BROLLY: chestP(P, 0.07, 1.28, 0.24); put(A, i, P, -1, 0, 0.2, 0, 1, 0, 0.6, -0.8, -0.2); break;
    case L_UP: chestP(P, 0.25, 1.83, 0.07); put(A, i, P, 0.12, 1, 0.1, -1, 0.12, 0, 1, -0.4, 0.1); break;
    case L_CHUTE: chestP(P, 0.3, 1.97, 0.02); put(A, i, P, 0.15, 1, 0, -1, 0.12, 0, 1, -0.3, 0); break;
    case L_CROSSED: chestP(P, -0.115, 1.245, 0.12); put(A, i, P, -1, 0.15, -0.2, 0, 1, 0, 1, -0.5, -0.2); break;
    case L_HIPS: pelvisP(P, 0.175, 1.035, 0.005); put(A, i, P, -0.15, -0.55, 0.82, 0, 0.82, 0.55, 1, 0.05, -0.45); break;
    case L_KNEEL: add(P, kneeL, set(K0, -0.02, 0.07, 0.1)); put(A, i, P, -0.15, -0.6, 0.8, 0, 0.8, 0.6, 1, -0.3, -0.3); break; // over the raised knee
    case L_SIT: sub(P, kneeL, hipL); add(P, hipL, P, 0.55); P[1] += 0.075; put(A, i, P, 0, -0.25, 1, -1, 0, 0, 0.5, -0.3, -1); break;
    case L_GUARD: chestP(P, 0.1, 1.48, 0.31); put(A, i, P, -0.12, 0.6, 0.8, -1, 0, 0, 0.4, -1, -0.2); break;
    default:
      if (mode >= L_REST0 + BODY_LIE) restArm(A, i, 1, mode - L_REST0);
      else locoArm(A, i, 1, 1);
  }
}

// a limb's hold changed: fade from where it was
function fadeArm(st, side, mode) {
  const o = side * 12;
  if (mode !== st.armMode[side]) {
    if (st.armMode[side] >= 0 && !FIRST) { for (let k = 0; k < 12; k++) st.armSnap[o + k] = st.arms[o + k]; st.armK[side] = 0; }
    else st.armK[side] = 1;
    st.armMode[side] = mode;
  }
  st.armK[side] = Math.min(1, st.armK[side] + DT / 0.22);
  const e = st.armK[side] >= 1 ? 1 : ease3(st.armK[side]);
  for (let k = 0; k < 12; k++) st.arms[o + k] = st.armSnap[o + k] + (LA[o + k] - st.armSnap[o + k]) * e;
  for (let k = 0; k < 12; k++) LA[o + k] = st.arms[o + k];
}

// ---- solving: targets to bone frames ----
function solveArm(side, A, i) {
  const S = side ? shL : shR, hs = C.handS, ua = side ? B.L_UA : B.R_UA;
  set(Y, -A[i + 3], -A[i + 4], -A[i + 5]); norm(Y);
  set(Z, A[i + 6], A[i + 7], A[i + 8]); perp(Z, Z, Y);
  cross(X, Y, Z);
  set(P, A[i] + Y[0] * 0.07 * hs, A[i + 1] + Y[1] * 0.07 * hs, A[i + 2] + Y[2] * 0.07 * hs); // the wrist
  set(Q, A[i + 9], A[i + 10], A[i + 11]);
  ik(S, P, 0.29, 0.25, Q, -1, E, Wr, U, F, HX);
  scale(a, U, -1); cross(b, HX, a); frame(BM, ua * 12, HX, a, b, S);
  scale(a, F, -1); cross(b, HX, a); frame(BM, (ua + 1) * 12, HX, a, b, E);
  set(P, Wr[0] - Y[0] * 0.07 * hs, Wr[1] - Y[1] * 0.07 * hs, Wr[2] - Y[2] * 0.07 * hs);
  frame(BM, (ua + 2) * 12, X, Y, Z, P);
}

function solveLeg(side) {
  const th = side ? B.L_TH : B.R_TH, hip = side ? hipL : hipR, fo = side ? 23 : 17;
  set(P, BV[fo], BV[fo + 1], BV[fo + 2]);
  set(Q, (side ? 1 : -1) * 0.15, BV[fo + 5], 1); // knees forward, a little out
  ik(hip, P, 0.44, 0.42, Q, 1, E, Wr, U, F, HX);
  copy(side ? kneeL : kneeR, E);
  scale(a, U, -1); cross(b, HX, a); frame(BM, th * 12, HX, a, b, hip);
  scale(a, F, -1); cross(b, HX, a); frame(BM, (th + 1) * 12, HX, a, b, E);
  euler(BM, (th + 2) * 12, BV[fo + 3], BV[fo + 4], 0, Wr[0], Wr[1], Wr[2]);
}

// a bone's skinning matrix (world) into out at oi + bone*12: the bone's frame, its shape, from rest
function emit(out, oi, bone, sx, sy, sz) {
  copyM(TMP, 0, BM, bone * 12); scaleBy(TMP, 0, sx, sy, sz);
  translate(TMP, 0, -REST[bone * 3], -REST[bone * 3 + 1], -REST[bone * 3 + 2]);
  mul(out, oi + bone * 12, R0, 0, TMP, 0);
}
function skin(o, bone, sx, sy, sz) {
  copyM(o, 0, BM, bone * 12); scaleBy(o, 0, sx, sy, sz);
  translate(o, 0, -REST[bone * 3], -REST[bone * 3 + 1], -REST[bone * 3 + 2]);
}
function placeAt(bone) { // a joint where the (shaped) chest puts it, turned with the chest
  point(P, CS, 0, REST[bone * 3], REST[bone * 3 + 1], REST[bone * 3 + 2]);
  copyM(BM, bone * 12, BM, B.CHEST * 12); BM[bone * 12 + 3] = P[0]; BM[bone * 12 + 7] = P[1]; BM[bone * 12 + 11] = P[2];
}
const handAt = (o, bone) => set(o, BM[bone * 12 + 3], BM[bone * 12 + 7], BM[bone * 12 + 11]);

// Pose person p. st: their PoseState (look resolved); t: world time (s); o: what they hold,
// { weapon, armed, twoHand, aim, chute, brolly }. Writes the NB skinning matrices (world space,
// 3x4 row-major) into out at oi and fills `held` (makeHeld) with the props to draw and where.
export function posePerson(p, st, t, o, out, oi, held) {
  const L = st.look, seed = p.seed ?? 0.5;
  FIRST = st.t < 0;
  DT = FIRST ? 0 : clamp(t - st.t, 0, 0.1);
  st.t = t;
  const dead = !!p.dead, age = L.age || 0, age2 = age * age, W = o.weapon, H = L.height || 1, fem = !!L.fem;

  // ---- how they move: speed, the direction of movement in their own frame, falling ----
  const down = clamp(p.down || 0, 0, 1), h = p.h || 0;
  if (FIRST) { st.v = p.speed || 0; st.down = down; st.px = p.x; st.pz = p.z; st.ph = (p.phase || 0) + seed * TAU; }
  st.v += ((p.speed || 0) - st.v) * ease(8);
  st.down = down > st.down ? Math.min(down, st.down + DT * 3.2) : Math.max(down, st.down - DT * 2.5);
  if (DT > 0) {
    const vx = (p.x - st.px) / DT, vz = (p.z - st.pz) / DT, sp = Math.sqrt(vx * vx + vz * vz);
    if (sp > 0.3 && sp < 30 && st.v > 0.2) {
      const c = Math.cos(h), s = Math.sin(h), bx = (vx * c - vz * s) / sp, bz = (vx * s + vz * c) / sp;
      st.dx += (bx - st.dx) * ease(6); st.dz += (bz - st.dz) * ease(6);
    } else { st.dx -= st.dx * ease(3); st.dz += (1 - st.dz) * ease(3); }
  }
  st.px = p.x; st.pz = p.z;
  const dl = Math.sqrt(st.dx * st.dx + st.dz * st.dz) || 1;
  C.mdx = st.dx / dl; C.mdz = st.dz / dl;
  const v = st.v, vb = v / H;
  C.moveW = smooth(0.08, 0.6, v); C.runW = smooth(2.4, 4.4, v);
  gaitParams(vb, age2);
  st.ph = (st.ph + ((TAU * vb) / G.Lc) * DT) % (TAU * 1000);
  C.sR = (st.ph / TAU) % 1; C.sL = (C.sR + 0.5) % 1;
  C.amp = mixN(0.12 + (0.1 * Math.min(v, 3)) / 3, 0.62, C.runW) * C.moveW * (1 - 0.35 * age2);
  C.br = dead ? 0 : Math.sin(t * 1.65 + seed * 6.28);
  C.weapon = W; C.handS = fem ? 0.9 : 1;
  const chute = !!o.chute, state = p.state;
  const pose = p.pose || (p.thief && state === 'held' ? 'point' : null); // a mugger threatens
  const restB = REST_POSE[pose] ?? -1;
  const kind = RELOAD[W], reloading = (p.reloadT || 0) > 0 && !!kind;
  const longGun = !!STOCK[W] || W === 'launcher';

  // ---- holds ----
  const aiming = !!(o.armed && o.aim && W && W !== 'bat');
  let rm = R_LOCO, lm = L_LOCO;
  if (chute) rm = R_CHUTE;
  else if (p.armsUp) rm = state === 'hail' ? R_HAIL : R_UP;
  else if (aiming) rm = R_AIM;
  else if (pose === 'point') rm = R_POINT;
  else if (p.phone) rm = R_PHONE;
  else if (pose === 'kneel') rm = R_KNEEL;
  else if (pose === 'sit') rm = R_SIT;
  else if (restB >= 0) rm = R_REST0 + restB;
  else if (pose === 'crossed' && !o.armed) rm = R_CROSSED;
  else if (pose === 'hips' && !o.armed) rm = R_HIPS;
  else if (state === 'fight') rm = R_GUARD;
  else if (W === 'bat') rm = R_BAT;
  else if (o.armed && o.twoHand) rm = R_CARRY2;
  else if (o.armed && W && W !== 'grenade') rm = R_CARRY1;
  if (chute) lm = L_CHUTE;
  else if (p.armsUp && state !== 'hail') lm = L_UP;
  else if ((rm === R_AIM || rm === R_CARRY2 || (rm === R_POINT && o.armed)) && o.twoHand) lm = L_GRIP;
  else if (rm === R_AIM && (W === 'pistol' || W === 'smg') && !o.brolly) lm = L_GRIP;
  else if (o.brolly) lm = L_BROLLY;
  else if (rm === R_CROSSED) lm = L_CROSSED;
  else if (rm === R_HIPS) lm = L_HIPS;
  else if (pose === 'kneel') lm = L_KNEEL;
  else if (pose === 'sit') lm = L_SIT;
  else if (restB >= 0 && rm === R_REST0 + restB) lm = L_REST0 + restB;
  else if (rm === R_GUARD) lm = L_GUARD;
  C.oneHand = lm !== L_GRIP;
  const bm = chute ? BODY_CHUTE : pose === 'kneel' ? BODY_KNEEL : pose === 'sit' ? BODY_SIT : restB >= 0 ? restB : BODY_GAIT;
  C.idleW = (1 - C.moveW) * (bm === BODY_GAIT ? 1 : 0) * (dead ? 0 : 1) * (1 - st.down);

  // ---- the body: its hold, faded from the last one, then the extras ----
  liveBody(bm, t);
  if (bm !== st.bodyMode) {
    if (st.bodyMode >= 0 && !FIRST) { st.bodySnap.set(st.body); st.bodyK = 0; } else st.bodyK = 1;
    st.bodyMode = bm;
  }
  st.bodyK = Math.min(1, st.bodyK + DT / 0.35);
  const eb = st.bodyK >= 1 ? 1 : ease3(st.bodyK);
  for (let k = 0; k < 30; k++) st.body[k] = st.bodySnap[k] + (LB[k] - st.bodySnap[k]) * eb;
  BV.set(st.body);
  const iw = C.idleW, shf = Math.sin(t * 0.7 + seed * 12);
  BV[9] -= 0.012 * C.br;                                                          // breathing
  BV[0] += 0.02 * shf * iw; BV[5] += 0.03 * shf * iw; BV[11] -= 0.02 * shf * iw;  // weight from foot to foot
  const hy = clamp(p.headYaw || 0, -1.3, 1.3);
  BV[13] += 0.4 * hy; BV[15] += 0.6 * hy;
  BV[15] += 0.12 * Math.sin(t * 0.31 + seed * 9) * iw * (p.headYaw ? 0.3 : 1);    // looking about
  BV[14] += 0.03 * Math.sin(t * 0.53 + seed * 5) * iw;
  const talk = dead ? 0 : clamp(p.talk || 0, 0, 1);
  BV[14] += talk * (0.05 * Math.sin(t * 4.1 + seed * 3) + 0.03 * Math.sin(t * 2.3));
  BV[15] += talk * 0.06 * Math.sin(t * 1.9 + seed * 7);
  BV[16] += talk * 0.04 * Math.sin(t * 1.3 + seed * 2);
  BV[6] += 0.08 * age2; BV[9] += 0.1 * age2; BV[12] += 0.12 * age2; BV[14] -= 0.2 * age2; // a stoop
  st.aimW += ((rm === R_AIM ? 1 : 0) - st.aimW) * ease(12);
  const pitch = clamp(p.aimPitch || 0, -0.9, 0.9), aw = st.aimW;
  BV[9] += pitch * 0.35 * aw; BV[14] += pitch * 0.4 * aw;
  // a stock: shoulders turned a little from the target (the head turned back to it), the chest
  // tipped toward the gun and the head down onto the stock, tilted toward it; a pistol: chin down
  if (STOCK[W]) { BV[10] -= 0.12 * aw; BV[11] += 0.06 * aw; BV[12] += 0.12 * aw; BV[14] += 0.2 * aw; BV[15] += 0.12 * aw; BV[16] += 0.3 * aw; }
  else if (W === 'launcher') { BV[10] -= 0.12 * aw; BV[15] += 0.12 * aw; BV[16] += 0.12 * aw; BV[14] += 0.06 * aw; }
  else BV[14] += 0.08 * aw;
  if (rm === R_PHONE) BV[14] += 0.06;
  // a punch, a bat or a throw turns the shoulders into it
  let swingQ = -1;
  if ((p.punchT || 0) > 0 && !dead) {
    let twist;
    if (W === 'bat') { swingQ = clamp(1 - p.punchT / BAT_SWING, 0, 1); twist = swingQ < 0.45 ? mixN(-0.45, 0.3, swingQ / 0.45) : mixN(0.3, 0.6, (swingQ - 0.45) / 0.55); }
    else { swingQ = clamp(1 - p.punchT / PUNCH, 0, 1); twist = W === 'grenade' ? mixN(-0.35, 0.35, swingQ) : 0.35 * (swingQ < 0.35 ? swingQ / 0.35 : 1 - (swingQ - 0.35) / 0.65); }
    BV[10] += twist * Math.sin(Math.PI * Math.min(1, swingQ * 1.15));
  }
  BV[14] -= 0.3 * clamp(p.hitT || 0, 0, 1);
  const dw = smooth(0.2, 1, st.down);
  if (dw > 0) { // lying: legs relaxed and a little apart, the head to one side
    for (let k = 0; k < 12; k++) BV[17 + k] += (LIE_LEGS[k] - BV[17 + k]) * dw;
    BV[16] += (dead ? 0.55 : 0.15) * dw; BV[14] -= 0.1 * dw;
  }

  // ---- shape ----
  const bl = L.build ?? 0.5;
  const chestW = (fem ? 0.9 : 1) * (0.92 + 0.2 * bl), chestD = (0.92 + 0.28 * bl) * (fem ? 0.97 : 1) * (1 + 0.014 * C.br);
  const waistW = (fem ? 0.86 : 1) * (0.9 + 0.32 * bl), waistD = (fem ? 0.95 : 1) * (0.86 + 0.52 * bl);
  const pelvW = (fem ? 1.1 : 1) * (0.94 + 0.16 * bl), pelvD = (fem ? 1.04 : 1) * (0.94 + 0.2 * bl);
  const armT = (fem ? 0.88 : 1) * (0.88 + 0.3 * bl), legT = (fem ? 0.96 : 1) * (0.9 + 0.28 * bl);
  const neckT = (fem ? 0.88 : 1) * (0.9 + 0.25 * bl), headS = fem ? 0.96 : 1;

  // ---- the skeleton: trunk, head, legs ----
  euler(BM, B.PELVIS * 12, BV[3], BV[4], BV[5], BV[0], BV[1], BV[2]);
  euler(TMP, 0, BV[6], BV[7], BV[8], 0, 0.08, -0.01); mul(BM, B.SPINE * 12, BM, B.PELVIS * 12, TMP, 0);
  euler(TMP, 0, BV[9], BV[10], BV[11], 0, 0.2, 0); mul(BM, B.CHEST * 12, BM, B.SPINE * 12, TMP, 0);
  skin(CS, B.CHEST, chestW, 1 + 0.008 * C.br, chestD);
  skin(PS, B.PELVIS, pelvW, 1, pelvD);
  placeAt(B.NECK);
  euler(TMP, 0, BV[12], BV[13], 0, 0, 0, 0); mul(BM, B.NECK * 12, BM, B.NECK * 12, TMP, 0);
  euler(TMP, 0, BV[14], BV[15], BV[16], 0, 0.09, 0.02); mul(BM, B.HEAD * 12, BM, B.NECK * 12, TMP, 0);
  const jaw = (dead ? 0.08 : 0) + talk * Math.max(0, 0.5 * Math.sin(t * 13 + seed * 4) + 0.5 * Math.sin(t * 7.3)) * 0.16;
  euler(TMP, 0, jaw, 0, 0, 0, 0.045 * headS, 0); mul(BM, B.JAW * 12, BM, B.HEAD * 12, TMP, 0);
  copyM(BM, B.EYES * 12, BM, B.HEAD * 12); translate(BM, B.EYES * 12, 0, 0.085 * headS, 0.085 * headS);
  placeAt(B.BUST); placeAt(B.HOOD);
  pelvisP(hipR, REST[B.R_TH * 3], REST[B.R_TH * 3 + 1], REST[B.R_TH * 3 + 2]);
  pelvisP(hipL, REST[B.L_TH * 3], REST[B.L_TH * 3 + 1], REST[B.L_TH * 3 + 2]);
  solveLeg(0); solveLeg(1);
  chestP(shR, REST[B.R_UA * 3], REST[B.R_UA * 3 + 1], REST[B.R_UA * 3 + 2]);
  chestP(shL, REST[B.L_UA * 3], REST[B.L_UA * 3 + 1], REST[B.L_UA * 3 + 2]);
  set(aimDir, 0, -Math.sin(pitch), Math.cos(pitch)); set(aimUp, 0, Math.cos(pitch), Math.sin(pitch));

  // ---- the right arm: its hold, then a talking gesture, a swing, the reload, the recoil ----
  rightLive(LA, rm, t);
  fadeArm(st, 0, rm);
  const A = LA, gw = talk * (1 - C.moveW);
  if (gw > 0 && rm === R_LOCO) {
    const w = gw * smooth(0.25, 0.75, 0.5 + 0.5 * Math.sin(t * 0.9 + seed * 11));
    chestP(P, -0.17, 1.1 + 0.04 * Math.sin(t * 2.7 + seed), 0.27 + 0.04 * Math.sin(t * 1.9));
    put(OV, 0, P, 0.3, 0.1, 0.95, -1, 0, 0.3, -0.6, -0.8, -0.2); blend(A, 0, OV, 0, w);
  }
  if (swingQ >= 0) {
    const q = swingQ;
    if (W === 'bat') { // from over the shoulder, through, and round
      KT[0] = 0; KT[1] = 0.45; KT[2] = 1;
      chestP(KP[0], -0.22, 1.55, -0.08); chestP(KP[1], 0.02, 1.2, 0.4); chestP(KP[2], 0.26, 1.3, 0.1);
      keyed(P, q, 3);
      const k = q < 0.45 ? q / 0.45 : (q - 0.45) / 0.55, first = q < 0.45;
      put(OV, 0, P, first ? mixN(-0.25, 0.65, k) : mixN(0.65, 0.75, k), first ? mixN(0.55, 0, k) : mixN(0, 0.25, k), first ? mixN(-0.8, 0.76, k) : mixN(0.76, -0.6, k), 0, 1, 0, -0.5, -0.8, 0);
      blend(A, 0, OV, 0, smooth(0, 0.1, q) * (1 - smooth(0.85, 1, q)));
    } else if (W === 'grenade') { // overarm
      KT[0] = 0; KT[1] = 0.5; KT[2] = 1;
      chestP(KP[0], -0.25, 1.65, -0.2); chestP(KP[1], -0.12, 1.78, 0.4); chestP(KP[2], 0, 1.2, 0.42);
      keyed(P, q, 3);
      put(OV, 0, P, mixN(-0.1, 0.2, q), mixN(0.8, -0.6, q), mixN(-0.6, 0.8, q), 0, 0.5, 0.85, -0.6, -0.8, -0.2);
      blend(A, 0, OV, 0, smooth(0, 0.08, q) * (1 - smooth(0.85, 1, q)));
    } else if (!W || !o.armed) { // a punch: out fast, back slower
      const e = q < 0.35 ? smooth(0, 1, q / 0.35) : 1 - smooth(0, 1, (q - 0.35) / 0.65);
      chestP(P, -0.1, 1.45, 0.6); put(OV, 0, P, 0.12, 0.05, 1, 0, 1, 0, -0.5, -0.85, 0); blend(A, 0, OV, 0, e);
    }
  }
  st.rel += ((reloading ? 1 : 0) - st.rel) * ease(10);
  const u = reloading ? clamp(1 - p.reloadT / (p.reloadDur || 1), 0, 1) : 1;
  const relGun = st.rel * (kind === 'shell' || !reloading ? 1 : smooth(0, 0.12, p.reloadT));
  if (relGun > 0.001 && kind) { // the gun comes down and tilts (a launcher stands up at the hip)
    if (W === 'launcher') { chestP(P, -0.17, 0.95, 0.24); put(OV, 0, P, 0.35, 1, 0.1, 0.1, -0.15, 1, -0.6, -0.8, -0.1); }
    else if (STOCK[W]) { chestP(P, -0.12, 1.12, 0.2); put(OV, 0, P, 0.3, -0.05, 0.95, 0.45, 0.88, 0, -0.6, -0.8, -0.1); }
    else { chestP(P, -0.08, 1.2, 0.3); put(OV, 0, P, 0.35, -0.25, 0.9, 0.55, 0.8, 0.1, -0.6, -0.8, -0.1); }
    blend(A, 0, OV, 0, relGun);
  }
  if (rm === R_AIM && (p.shotT || 0) > 0 && KICK[W]) { // recoil: back and up, each shot
    const k = clamp(p.shotT / 0.15, 0, 1) ** 2, K = KICK[W];
    for (let j = 0; j < 3; j++) { A[j] -= A[3 + j] * K[0] * k; A[3 + j] += A[6 + j] * K[1] * k; }
  }
  const fall = 4 * st.down * (1 - st.down) * (dead || down > 0 ? 0.7 : 0);
  if (dw > 0 || fall > 0) { // falling: arms fly up; lying: arms out to the sides
    if (fall > 0) { chestP(P, -0.3, 1.55, 0.3); put(OV, 0, P, -0.2, 0.3, 1, 0, 1, 0, -0.5, -0.5, -0.5); blend(A, 0, OV, 0, fall); }
    set(P, -0.66, 1.25, -0.08); put(OV, 0, P, -0.8, -0.5, 0, 0, 0, 1, 0, -1, 0); blend(A, 0, OV, 0, dw);
  }
  solveArm(0, A, 0);
  // the gun's frame, from where the hand got to: for the other hand and the props
  const hi = B.R_HAND * 12;
  set(gX, BM[hi], BM[hi + 4], BM[hi + 8]); set(gY, BM[hi + 1], BM[hi + 5], BM[hi + 9]); set(gZ, BM[hi + 2], BM[hi + 6], BM[hi + 10]);
  set(gO, BM[hi + 3], BM[hi + 7], BM[hi + 11]);

  // ---- the left arm ----
  leftLive(LA, lm);
  fadeArm(st, 1, lm);
  if (gw > 0 && lm === L_LOCO) {
    const w = gw * smooth(0.25, 0.75, 0.5 + 0.5 * Math.sin(t * 0.7 + seed * 5 + 2));
    chestP(P, 0.17, 1.08 + 0.04 * Math.sin(t * 2.2 + seed * 3), 0.26 + 0.04 * Math.sin(t * 1.6 + 1));
    put(OV, 0, P, -0.3, 0.1, 0.95, 1, 0, 0.3, 0.6, -0.8, -0.2); blend(A, 12, OV, 0, w);
  }
  if (swingQ >= 0 && W === 'bat') { // both hands on the bat
    gunP(P, 0, 0.085, 0);
    put(OV, 0, P, -gY[0], -gY[1], -gY[2], gZ[0], gZ[1], gZ[2], 0.6, -0.8, 0);
    blend(A, 12, OV, 0, smooth(0, 0.1, swingQ) * (1 - smooth(0.85, 1, swingQ)));
  }
  held.mag = held.shell = held.rocket = held.empty = false;
  if (st.rel > 0.001 && kind) { // the other hand does the reload
    const grip = GRIP[W];
    let n;
    if (kind === 'mag') { // to the belt for a fresh one, into the well, then rack it
      const w = WELL[W];
      keyGrip(0, 0, grip); keyBelt(1, 0.2); keyBelt(2, 0.3);
      keyGun(3, 0.55, w[0], w[1], w[2] - 0.07); keyGun(4, 0.68, w[0], w[1], w[2]);
      if (W === 'pistol') keyGun(5, 0.85, 0, -0.06, 0.09); else keyGrip(5, 0.85, grip);
      keyGrip(6, 1, grip); n = 7;
      held.mag = reloading && u > 0.22 && u < 0.62;
    } else if (kind === 'shell') { // a shell from the belt into the loading port, each time round
      keyGun(0, 0, 0, -0.03, -0.01); keyGun(1, 0.2, 0, -0.04, -0.07); keyBelt(2, 0.45); keyBelt(3, 0.6);
      keyGun(4, 0.85, 0, -0.04, -0.07); keyGun(5, 1, 0, -0.03, -0.01); n = 6;
      held.shell = reloading && u > 0.5;
    } else if (kind === 'bolt') { // up, back, rounds in from the top, forward, down
      keyGrip(0, 0, grip); keyGun(1, 0.18, -0.05, 0.03, 0.06); keyGun(2, 0.28, -0.05, 0.03, 0.09);
      keyGun(3, 0.42, -0.05, 0.12, 0.09); keyGun(4, 0.52, 0, -0.05, 0.13); keyGun(5, 0.62, 0, -0.05, 0.13);
      keyGun(6, 0.72, -0.05, 0.12, 0.09); keyGun(7, 0.82, -0.05, 0.03, 0.09); keyGun(8, 0.88, -0.05, 0.03, 0.06);
      keyGrip(9, 1, grip); n = 10;
    } else { // a rocket from the back, in at the muzzle (the hand holds it from below)
      keyGrip(0, 0, grip); KT[1] = 0.22; chestP(KP[1], 0.17, 1.58, -0.17); KT[2] = 0.3; copy(KP[2], KP[1]);
      keyGun(3, 0.5, 0, -1.12, -0.055); keyGun(4, 0.72, 0, -0.85, -0.055); keyGun(5, 0.85, 0, -0.85, -0.055);
      keyGrip(6, 1, grip); n = 7;
      held.rocket = reloading && u > 0.28 && u < 0.72;
      held.empty = reloading && u < 0.72;
    }
    keyed(P, u, n);
    sub(Q, P, shL); norm(Q);
    put(OV, 0, P, Q[0], Q[1], Q[2], 0, 1, 0, 0.7, -0.7, -0.1);
    blend(A, 12, OV, 0, st.rel);
  }
  if (dw > 0 || fall > 0) {
    if (fall > 0) { chestP(P, 0.3, 1.55, 0.3); put(OV, 0, P, 0.2, 0.3, 1, 0, 1, 0, 0.5, -0.5, -0.5); blend(A, 12, OV, 0, fall); }
    set(P, 0.62, 1.32, -0.08); put(OV, 0, P, 0.8, -0.45, 0, 0, 0, 1, 0, -1, 0); blend(A, 12, OV, 0, dw);
  }
  solveArm(1, A, 12);

  // ---- into the world ----
  const lean = (p.lean || 0) - ((p.hitT || 0) > 0 ? p.hitT * 0.9 : 0);
  euler(R0, 0, lean * (1 - st.down) - (Math.PI / 2) * st.down, h, p.spin || 0, p.x, p.y + 0.15 * H * st.down, p.z);
  scaleBy(R0, 0, H, H, H);
  const blink = dead ? 0.1 : (t * 0.27 + seed * 7.3) % 1 < 0.03 ? 0.12 : 1;
  emit(out, oi, B.PELVIS, pelvW, 1, pelvD);
  emit(out, oi, B.SPINE, waistW, 1, waistD);
  emit(out, oi, B.CHEST, chestW, 1 + 0.008 * C.br, chestD);
  emit(out, oi, B.NECK, neckT, 1, neckT);
  emit(out, oi, B.HEAD, headS, headS, headS);
  emit(out, oi, B.JAW, headS, headS, headS);
  emit(out, oi, B.EYES, headS, headS * blink, headS);
  const hs = C.handS, fs = fem ? 0.92 : 1;
  emit(out, oi, B.R_UA, armT, 1, armT); emit(out, oi, B.R_FA, armT, 1, armT); emit(out, oi, B.R_HAND, hs, hs, hs);
  emit(out, oi, B.L_UA, armT, 1, armT); emit(out, oi, B.L_FA, armT, 1, armT); emit(out, oi, B.L_HAND, hs, hs, hs);
  emit(out, oi, B.R_TH, legT, 1, legT); emit(out, oi, B.R_SH, legT, 1, legT); emit(out, oi, B.R_FOOT, fs, fs, fs);
  emit(out, oi, B.L_TH, legT, 1, legT); emit(out, oi, B.L_SH, legT, 1, legT); emit(out, oi, B.L_FOOT, fs, fs, fs);
  const bust = fem ? 0.8 + 0.45 * bl : 1e-4, hood = L.top === 'hoodie' ? 1 : 1e-4;
  emit(out, oi, B.BUST, bust, bust, bust);
  emit(out, oi, B.HOOD, hood, hood, hood);

  // ---- what they hold ----
  const up = st.down < 0.5;
  held.gun = W && up && !chute ? W : null;
  mul(held.gunM, 0, R0, 0, BM, B.R_HAND * 12);
  mul(held.propM, 0, R0, 0, BM, B.L_HAND * 12);
  held.phone = rm === R_PHONE && up;
  if (held.phone) { handAt(P, B.R_HAND); P[1] += 0.035; frame(TMP, 0, set(X, 1, 0, 0), set(Y, 0, 1, 0), set(Z, 0, 0, 1), P); mul(held.phoneM, 0, R0, 0, TMP, 0); }
  held.brolly = !!o.brolly && up;
  if (held.brolly) { handAt(P, B.L_HAND); frame(TMP, 0, set(X, 1, 0, 0), set(Y, 0, 1, 0), set(Z, 0, 0, 1), P); mul(held.brollyM, 0, R0, 0, TMP, 0); }
  if (held.rocket) { // lined up with the tube, held from below
    handAt(P, B.L_HAND); add(P, P, gZ, 0.1);
    frame(TMP, 0, gX, gY, gZ, P); mul(held.propM, 0, R0, 0, TMP, 0);
  }
}
