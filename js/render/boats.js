// Low-poly boats: the Tarpon speedboat and the Skipjack jet ski. Each faces +z with its origin
// on the waterline amidships. The hull is lofted through a few cross-sections (deck edge, chine,
// keel); whoever is driving sits in it, and the whole thing bobs on the swell.
import * as THREE from 'three';
import { Geo } from './geo.js';
import { SKIN, SHIRTS, TROUSERS, HAIR } from '../looks.js';

const DARK = 0x26282c, CREAM = 0xece6d6, TEAK = 0x9a7650, ANTIFOUL = 0x7a2626;
const UV = [[0, 0], [1, 0], [1, 1], [0, 1]];

// A flat polygon (3 or 4 corners) with its normal worked out and turned to face away from `inside`.
function face(g, pts, color, inside) {
  let nx = 0, ny = 0, nz = 0, cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
    cx += a[0] / pts.length; cy += a[1] / pts.length; cz += a[2] / pts.length;
  }
  const l = Math.hypot(nx, ny, nz) || 1;
  let n = [nx / l, ny / l, nz / l];
  if (n[0] * (cx - inside[0]) + n[1] * (cy - inside[1]) + n[2] * (cz - inside[2]) < 0) {
    n = n.map((x) => -x);
    pts = [...pts].reverse();
  }
  if (pts.length === 3) g.tri(pts[0], pts[1], pts[2], n, UV, color);
  else g.quad(pts[0], pts[1], pts[2], pts[3], n, UV, color);
}

// Loft a hull through stations { z, deck (half-width), dy (deck height), chine, cy, keel }.
function hull(paint, trim, S, deckColor) {
  const inside = [0, 0.15, 0];
  const D = (s, side) => [side * s.deck, s.dy, s.z], C = (s, side) => [side * s.chine, s.cy, s.z], K = (s) => [0, s.keel, s.z];
  for (let i = 0; i < S.length - 1; i++) {
    const a = S[i], b = S[i + 1];
    for (const side of [-1, 1]) {
      face(paint, [D(a, side), D(b, side), C(b, side), C(a, side)], 0xffffff, inside);   // topsides
      face(trim, [C(a, side), C(b, side), K(b), K(a)], ANTIFOUL, inside);                 // bottom
    }
    const deck = typeof deckColor === 'function' ? deckColor((a.z + b.z) / 2) : deckColor;
    face(trim, [D(a, -1), D(a, 1), D(b, 1), D(b, -1)], deck, inside);
  }
  // the transom across the stern
  const t = S[S.length - 1];
  face(paint, [D(t, -1), D(t, 1), C(t, 1), C(t, -1)], 0xffffff, inside);
  face(trim, [C(t, -1), C(t, 1), K(t)], ANTIFOUL, inside);
}

const cache = new Map();
function boatGeometry(kind) {
  if (cache.has(kind)) return cache.get(kind);
  const paint = new Geo(), trim = new Geo(), glass = new Geo(), port = new Geo(), stbd = new Geo();
  let rider, prop;
  if (kind === 'speedboat') {
    hull(paint, trim, [
      { z: 3.1, deck: 0.02, dy: 0.84, chine: 0.01, cy: 0.5, keel: 0.38 },
      { z: 2.3, deck: 0.78, dy: 0.74, chine: 0.45, cy: 0.08, keel: -0.1 },
      { z: 1.1, deck: 1.1, dy: 0.66, chine: 0.92, cy: 0.0, keel: -0.3 },
      { z: -1.0, deck: 1.15, dy: 0.62, chine: 1.02, cy: 0.0, keel: -0.32 },
      { z: -3.1, deck: 1.1, dy: 0.62, chine: 1.0, cy: 0.02, keel: -0.3 },
    ], (z) => (z < 0.6 && z > -2.9 ? TEAK : 0xf2efe6));
    // windscreen, console, seats, the rear bench and the outboard
    glass.quad([-0.95, 0.66, 1.0], [0.95, 0.66, 1.0], [0.85, 1.06, 0.62], [-0.85, 1.06, 0.62], [0, 0.69, 0.72], UV, 0xffffff);
    trim.box(-0.97, 0.64, 0.95, 0.97, 0.69, 1.08, DARK);
    trim.box(-0.62, 0.62, 0.15, -0.02, 0.9, 0.62, 0x3a3d42);
    trim.box(-0.4, 0.88, 0.2, -0.22, 0.99, 0.3, DARK);                 // the wheel
    for (const x of [-0.32, 0.42]) {
      trim.box(x - 0.27, 0.62, -0.7, x + 0.27, 0.72, -0.12, CREAM);     // seat
      trim.box(x - 0.27, 0.72, -0.78, x + 0.27, 1.0, -0.64, CREAM);     // back
    }
    trim.box(-0.98, 0.62, -2.75, 0.98, 0.78, -2.1, CREAM);
    trim.box(-0.98, 0.78, -2.85, 0.98, 1.02, -2.68, CREAM);
    trim.box(-0.32, 0.42, -3.62, 0.32, 1.12, -3.08, DARK);               // outboard cowl
    trim.box(-0.33, 0.85, -3.63, 0.33, 0.9, -3.07, 0xf2efe6, { top: false });
    trim.box(-0.08, -0.45, -3.42, 0.08, 0.45, -3.22, 0x55585c);          // leg
    port.box(0.74, 0.76, 2.05, 0.84, 0.84, 2.2);   // left side: red
    stbd.box(-0.84, 0.76, 2.05, -0.74, 0.84, 2.2); // right side: green
    rider = { x: -0.32, seat: 0.62, z: -0.38, lean: 0.12, arms: [[-0.32, 0.25], [-0.32, 0.25]] };
    prop = [0, -0.5, -3.34];
  } else {
    hull(paint, trim, [
      { z: 1.55, deck: 0.02, dy: 0.6, chine: 0.01, cy: 0.34, keel: 0.28 },
      { z: 1.0, deck: 0.45, dy: 0.5, chine: 0.3, cy: 0.06, keel: -0.05 },
      { z: 0.0, deck: 0.57, dy: 0.45, chine: 0.5, cy: 0.0, keel: -0.2 },
      { z: -1.55, deck: 0.55, dy: 0.42, chine: 0.48, cy: 0.02, keel: -0.18 },
    ], 0x2b2f36);
    paint.box(-0.34, 0.45, 0.25, 0.34, 0.7, 0.95);                       // the cowl over the engine
    trim.box(-0.22, 0.42, -1.2, 0.22, 0.62, 0.2, 0x1c1d1f);              // saddle
    trim.box(-0.05, 0.62, 0.36, 0.05, 0.94, 0.46, DARK);                 // steering column
    trim.box(-0.38, 0.9, 0.34, 0.38, 0.96, 0.44, DARK, { bottom: true }); // handlebar
    port.box(0.36, 0.6, 0.9, 0.42, 0.66, 1.0);
    stbd.box(-0.42, 0.6, 0.9, -0.36, 0.66, 1.0);
    rider = { x: 0, seat: 0.62, z: -0.42, lean: 0.38, arms: [[0.3, 0.4], [-0.3, 0.4]] };
    prop = null;
  }
  const out = { paint: paint.build(), trim: trim.build(), glass: glass.p.length ? glass.build() : null, port: port.build(), stbd: stbd.build(), rider, prop };
  cache.set(kind, out);
  return out;
}

const mats = {
  trim: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  glass: new THREE.MeshPhongMaterial({ color: 0x2a3a48, shininess: 100, specular: 0x8899aa, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
  red: new THREE.MeshBasicMaterial({ color: 0xff3a3a }),
  green: new THREE.MeshBasicMaterial({ color: 0x3aff7a }),
  prop: new THREE.MeshLambertMaterial({ color: 0x8a8f98 }),
};
const paints = new Map();
function paintMat(hex) {
  if (!paints.has(hex)) paints.set(hex, new THREE.MeshPhongMaterial({ color: hex, shininess: 60, specular: 0x444444, side: THREE.DoubleSide }));
  return paints.get(hex);
}

// A seated driver: a few boxes in their clothes' colours.
function makeRider(spec) {
  const g = new THREE.Group();
  const part = (w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial());
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  const torso = part(0.44, 0.5, 0.26, 0, 0.25, 0);
  const head = part(0.25, 0.25, 0.25, 0, 0.64, 0.02);
  const hair = part(0.27, 0.08, 0.27, 0, 0.78, 0.01);
  const arms = spec.arms.map(([x, reach], i) => {
    const a = part(0.12, 0.12, 0.5, (i ? -1 : 1) * 0.27, 0.36, reach * 0.6);
    a.rotation.x = 0.35;
    return a;
  });
  const legs = [-0.12, 0.12].map((x) => part(0.17, 0.16, 0.5, x, 0.02, 0.24));
  g.position.set(spec.x, spec.seat, spec.z);
  g.rotation.x = spec.lean;
  return { g, torso, head, hair, arms, legs, look: null };
}

let playerLook = null;
export function setPlayerLook(look) { playerLook = look; }

// Who is driving: the player in their own clothes, anyone else in clothes picked from the boat's id.
function riderLook(v) {
  if (v.driver === 'player' && playerLook) return playerLook;
  const k = (n) => (v.id * 7919 + n * 104729) % 9973;
  return { skin: SKIN[k(1) % SKIN.length], shirt: SHIRTS[k(2) % SHIRTS.length], trousers: TROUSERS[k(3) % TROUSERS.length], hair: HAIR[k(4) % HAIR.length] };
}

let sea = 0; // 0..1: how rough the water is (from the weather's wind)
export function setSea(k) { sea = k; }

export function createBoatMesh(v) {
  const G = boatGeometry(v.m.kind);
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const paint = new THREE.Mesh(G.paint, paintMat(v.color));
  const parts = [paint, new THREE.Mesh(G.trim, mats.trim)];
  if (G.glass) parts.push(new THREE.Mesh(G.glass, mats.glass));
  for (const p of parts) { p.castShadow = true; body.add(p); }
  body.add(new THREE.Mesh(G.port, mats.red), new THREE.Mesh(G.stbd, mats.green));
  let prop = null;
  if (G.prop) {
    prop = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.04), mats.prop);
    prop.position.set(...G.prop);
    body.add(prop);
  }
  const rider = makeRider(G.rider);
  body.add(rider.g);
  return { root, body, paint, rider, prop, boat: true, damageTint: 0 };
}

const dark = new THREE.Color(0x222222);
export function updateBoatMesh(view, v, t) {
  // the swell: a slow roll and pitch, more on a rough day; a fast boat skims over it
  const calm = 1 / (1 + v.speed * 0.08), k = 1 + sea * 2.5;
  const bob = (Math.sin(t * 1.6 + v.x * 0.13 + v.z * 0.07) * 0.05 + Math.sin(t * 2.7 + v.z * 0.11) * 0.03) * k * calm;
  view.root.position.set(v.x, v.y + bob, v.z);
  view.root.rotation.y = v.h;
  view.body.rotation.x = -v.pitch + Math.sin(t * 1.3 + v.x * 0.05) * 0.02 * k * calm;
  view.body.rotation.z = v.roll + Math.sin(t * 1.1 + v.z * 0.09) * 0.03 * k * calm;
  if (view.prop) view.prop.rotation.z = v.wheelSpin * 6;
  const R = view.rider;
  R.g.visible = !!v.driver && !v.wrecked;
  const look = riderLook(v), key = R.g.visible ? `${look.shirt}/${look.trousers}/${look.skin}/${look.hair}` : R.look;
  if (R.look !== key) {
    R.look = key;
    R.torso.material.color.setHex(look.shirt);
    R.head.material.color.setHex(look.skin);
    R.hair.material.color.setHex(look.hair);
    for (const a of R.arms) a.material.color.setHex(look.shirt);
    for (const l of R.legs) l.material.color.setHex(look.trousers);
  }
  const dmg = Math.max(0, Math.min(1, 1 - v.health / 100));
  if (Math.abs(dmg - view.damageTint) > 0.05) {
    view.damageTint = dmg;
    if (dmg > 0.3) {
      if (view.paint.material === paintMat(v.color)) view.paint.material = view.paint.material.clone();
      view.paint.material.color.setHex(v.color).lerp(dark, Math.min(1, (dmg - 0.3) * 1.4));
    }
  }
}
