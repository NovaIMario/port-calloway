// Cars, vans and trucks. The shapes come from vehicle-shape.js and the materials from
// vehicle-material.js; every model is one instanced mesh (and every wheel style another), so
// the whole traffic is drawn in a few dozen draw calls however many cars there are.
//
// createVehicleMesh/updateVehicleMesh keep their old contract: a view's root (and body) are
// plain Groups, placed every frame as before, and the root is what goes in the scene. The cars
// themselves are drawn by a "fleet" that sits next to the roots: each frame every update packs
// one instance per car that the camera can see. Aircraft and boats keep their own meshes.
import * as THREE from 'three';
import { createAircraftMesh, updateAircraftMesh } from './aircraft.js';
import { createBoatMesh, updateBoatMesh } from './boats.js';
import { buildCar, buildWheel } from './vehicle-shape.js';
import { bodyMaterial, wheelMaterial, blobMaterial, poolMaterial, carUniforms } from './vehicle-material.js';

export const CAR_COLORS = [0xc8ccd2, 0x2b2f36, 0xf2f2ef, 0x9c1f24, 0x1f4e8c, 0x5a6b4a, 0x8a8f98, 0xd7a43b, 0x3c6e71, 0x6d2e46, 0xe0dccf, 0x23395b];

// ---- settings the game can change ----
// How dark it is for the lamps (0 day .. 1 night): the game calls this next to its own
// headlights(lit). Until it does, the sky's sun height stands in.
let litSet = false;
export function setCarLights(lit) { carUniforms.uLit.value = Math.max(0, Math.min(1, lit)); litSet = true; }
// Quality: 'low' | 'medium' | 'high'. Lower levels draw fewer cars in the distance, drop the
// wheels of far cars, and (low) the soft shadows under the cars and the headlight pools.
const QUALITY = {
  low: { far: 240, wheelFar: 70, blobs: false, pools: false },
  medium: { far: 360, wheelFar: 130, blobs: true, pools: true },
  high: { far: 520, wheelFar: 220, blobs: true, pools: true },
};
let Q = QUALITY.high;
export function setCarQuality(level) { Q = QUALITY[level] ?? QUALITY.high; }

// ---- per model: the shape, built once ----
const shapes = new Map();
function carData(model) {
  let d = shapes.get(model);
  if (!d) {
    const car = buildCar(model);
    d = { ...car, geo: toGeometry(car.mesh) };
    shapes.set(model, d);
  }
  return d;
}
const wheelGeos = new Map();
function wheelGeo(style) {
  if (!wheelGeos.has(style)) wheelGeos.set(style, toGeometry(buildWheel(style)));
  return wheelGeos.get(style);
}
function toGeometry(M) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(M.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(M.n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(M.c, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(M.uv, 2));
  g.setAttribute('aMat', new THREE.Float32BufferAttribute(M.m, 4));
  g.setIndex(M.count > 65535 ? new THREE.Uint32BufferAttribute(M.idx, 1) : new THREE.Uint16BufferAttribute(M.idx, 1));
  g.computeBoundingSphere();
  return g;
}

// ---- instanced batches ----
// A batch is one InstancedMesh with its own per-instance attributes; it grows when full.
class Batch {
  constructor(fleet, base, material, attrs, cap, opts = {}) {
    Object.assign(this, { fleet, material, attrs, opts, n: 0, data: {} });
    this.geometry = new THREE.BufferGeometry();
    for (const k of Object.keys(base.attributes)) this.geometry.setAttribute(k, base.attributes[k]);
    this.geometry.setIndex(base.index);
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.build(cap);
  }
  build(cap) {
    const old = this.mesh;
    for (const [k, size] of Object.entries(this.attrs)) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      if (this.data[k]) a.array.set(this.data[k].array.subarray(0, this.n * size));
      this.geometry.setAttribute(k, a);
      this.data[k] = a;
    }
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, cap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (old) mesh.instanceMatrix.array.set(old.instanceMatrix.array.subarray(0, this.n * 16));
    mesh.count = this.n;
    mesh.frustumCulled = false;
    mesh.castShadow = !!this.opts.cast;
    mesh.receiveShadow = !!this.opts.receive;
    mesh.renderOrder = this.opts.order ?? 0;
    mesh.name = this.opts.name ?? 'cars';
    mesh.onBeforeRender = this.fleet.seen;
    this.cap = cap;
    this.mesh = mesh;
    if (old) {
      this.fleet.group.remove(old);
      old.dispose();
    }
    this.fleet.group.add(mesh);
  }
  // Room for one more; returns its index.
  next() {
    if (this.n >= this.cap) this.build(this.cap * 2);
    const i = this.n++;
    this.mesh.count = this.n;
    return i;
  }
  touch() {
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const k in this.data) this.data[k].needsUpdate = true;
  }
  reset() { this.n = 0; this.mesh.count = 0; }
}

const _m = new THREE.Matrix4(), _w = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _c2 = new THREE.Color();
const _sphere = new THREE.Sphere(), _frustum = new THREE.Frustum(), _pv = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
const DARK = new THREE.Color(0x222222);
const RIM_COLORS = [0xc9ccd1, 0x9fa4ab, 0x3a3d42, 0x17181b, 0xb8bcc2, 0x8c6a3c];
const STEEL_COLORS = [0x9ea3a9, 0x202224, 0x5d6168];
const LIVERY_COLORS = [0xf4f4f0, 0x111214, 0xc9a227, 0xb3261e, 0x1d3f8f, 0x8a8f98];
const LIVERIES = { sports: [0, 0, 3, 4, 5], gt: [0, 3, 5, 0], super: [0, 0, 3, 4], hyper: [0, 3, 0, 5], hatch: [0, 0, 0, 5] };
const quad = (() => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], 3));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  return g;
})();

// Everything drawn for the cars under one parent (normally the scene).
class Fleet {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'fleet';
    parent.add(this.group);
    this.bodies = new Map();
    this.wheels = new Map();
    this.renderer = null;
    this.camera = null;
    this.cull = true;
    this.frame = -1;
    this.stamp = 0;
    this.sky = undefined;
    // The renderer and camera, as the batches are drawn. Culling uses the camera; if two
    // different cameras draw the scene in one frame, it is switched off.
    let seenStamp = -1, seenCam = null;
    this.seen = (renderer, scene, camera) => {
      this.renderer = renderer;
      if (!camera.isPerspectiveCamera && !camera.isOrthographicCamera) return;
      if (seenStamp === this.stamp && seenCam !== camera) this.cull = false;
      seenStamp = this.stamp;
      seenCam = camera;
      this.camera = camera;
    };
    this.blobs = new Batch(this, quad, blobMaterial(), { iData: 4 }, 64, { order: 1, name: 'car-blobs' });
    this.pools = new Batch(this, quad, poolMaterial(), { iData: 4 }, 32, { order: 2, name: 'car-pools' });
  }
  body(model) {
    let b = this.bodies.get(model);
    if (!b) {
      const d = carData(model);
      b = new Batch(this, d.geo, bodyMaterial(d), { iPaint: 3, iPaint2: 3, iState: 4, iInfo: 4 }, 16, { cast: true, receive: true, name: `car-${model}` });
      this.bodies.set(model, b);
    }
    return b;
  }
  wheel(style) {
    let b = this.wheels.get(style);
    if (!b) {
      b = new Batch(this, wheelGeo(style), wheelMaterial(), { iRim: 3 }, 32, { receive: true, name: `car-wheels-${style}` });
      this.wheels.set(style, b);
    }
    return b;
  }
  // A new frame starts when the renderer has drawn since the last car was packed, or when a
  // car is packed a second time.
  begin(view) {
    const r = this.renderer;
    const fresh = (r && r.info.render.frame !== this.frame) || view.fleetStamp === this.stamp;
    if (fresh || this.stamp === 0) {
      this.stamp++;
      if (r) this.frame = r.info.render.frame;
      for (const b of this.bodies.values()) b.reset();
      for (const b of this.wheels.values()) b.reset();
      this.blobs.reset();
      this.pools.reset();
      const cam = this.camera;
      if (cam) {
        cam.updateMatrixWorld();
        _pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
        _frustum.setFromProjectionMatrix(_pv);
      }
      if (!litSet) carUniforms.uLit.value = this.skyLit();
    }
    view.fleetStamp = this.stamp;
  }
  // Before the game says how dark it is: from the height of the sun in the sky shader.
  skyLit() {
    if (this.sky === undefined) this.sky = this.parent.children.find((o) => o.material?.uniforms?.sunDir)?.material.uniforms.sunDir.value ?? null;
    if (!this.sky) return 0;
    const t = Math.max(0, Math.min(1, (0.1 - this.sky.y) / 0.18));
    return t * t * (3 - 2 * t);
  }
  add(view, v) {
    this.begin(view);
    const m = v.m, d = carData(v.model), w = d.wheel, look = view.look;
    // can the camera see it, or its shadow?
    let dist = 0;
    if (this.camera) {
      const cp = this.camera.position;
      dist = Math.hypot(v.x - cp.x, v.y - cp.y, v.z - cp.z);
      if (dist > Q.far) return;
      if (this.cull) {
        _sphere.center.set(v.x, v.y + m.hgt / 2, v.z);
        _sphere.radius = m.len / 2 + 5.5;
        if (!_frustum.intersectsSphere(_sphere)) return;
      }
    }
    const root = view.root, body = view.body;
    root.updateMatrix();
    body.updateMatrix();
    // the body
    const B = this.body(v.model), i = B.next();
    _m.multiplyMatrices(root.matrix, body.matrix).toArray(B.mesh.instanceMatrix.array, i * 16);
    const dmg = Math.max(0, Math.min(1, 1 - v.health / 100));
    _c.setHex(v.color);
    _c2.setHex(look.paint2);
    if (dmg > 0.3) { const k = Math.min(1, (dmg - 0.3) * 1.4); _c.lerp(DARK, k); _c2.lerp(DARK, k); }
    view.paint.copy(_c);
    view.damageTint = dmg;
    _c.toArray(B.data.iPaint.array, i * 3);
    _c2.toArray(B.data.iPaint2.array, i * 3);
    // the lamps
    const running = v.driver && !v.wrecked && !v.sinking ? 1 : 0;
    const vl = v.vx * Math.sin(v.h) + v.vz * Math.cos(v.h);
    const brake = running && ((v.input.brake > 0.1 && vl > -0.3) || v.input.handbrake) ? 1 : 0;
    const reverse = running && vl < -0.3 ? 1 : 0;
    let flags = v.siren && !v.wrecked ? 1 : 0;
    if (v.alarm > 0 && !v.wrecked) flags |= 6;
    else if (running && v.driver === 'npc' && Math.abs(vl) < 14) {
      // turning at a junction: positive steer turns right, the -x side
      if (v.steer > 0.3) flags |= 4;
      else if (v.steer < -0.3) flags |= 2;
    }
    view.tail.brake = !!brake;
    if (view.bar) view.bar.on = !!(flags & 1);
    const S = B.data.iState.array, I = B.data.iInfo.array;
    S[i * 4] = running; S[i * 4 + 1] = brake; S[i * 4 + 2] = reverse; S[i * 4 + 3] = flags;
    I[i * 4] = dmg; I[i * 4 + 1] = look.livery; I[i * 4 + 2] = look.seed; I[i * 4 + 3] = look.plate;
    B.touch();
    // the wheels: on the ground (the body rolls on its springs, they don't), steered at the front
    if (!this.camera || dist < Q.wheelFar) {
      const W = this.wheel(look.rim);
      const spin = (v.wheelSpin * 0.36) / w.R, steer = -v.steer * m.steer * 0.8;
      _c.setHex(look.rimColor);
      for (let k = 0; k < 4; k++) {
        const sx = k & 1 ? -1 : 1, front = k < 2;
        const j = W.next();
        _e.set(spin * sx, (front ? steer : 0) + (sx < 0 ? Math.PI : 0), 0, 'YXZ');
        _q.setFromEuler(_e);
        _p.set(sx * w.x, w.R, front ? w.z : -w.z);
        _s.set(w.TW, w.R, w.R);
        _w.compose(_p, _q, _s);
        _m.multiplyMatrices(root.matrix, _w).toArray(W.mesh.instanceMatrix.array, j * 16);
        _c.toArray(W.data.iRim.array, j * 3);
      }
      W.touch();
    }
    // a soft shadow under it, and a pool of light ahead of lit headlamps
    if (Q.blobs && !v.sinking) {
      const j = this.blobs.next();
      _p.set(v.x, v.y + 0.025, v.z);
      _q.setFromAxisAngle(UP, v.h);
      _s.set(m.wid * 1.25, 1, m.len * 1.12);
      _m.compose(_p, _q, _s).toArray(this.blobs.mesh.instanceMatrix.array, j * 16);
      this.blobs.data.iData.array[j * 4] = 1;
      this.blobs.touch();
    }
    const lit = carUniforms.uLit.value;
    if (Q.pools && running && lit > 0.12 && v.driver !== 'player' && dist < 160) {
      const j = this.pools.next(), f = m.len / 2 + 6.2;
      _p.set(v.x + Math.sin(v.h) * f, v.y + 0.04, v.z + Math.cos(v.h) * f);
      _q.setFromAxisAngle(UP, v.h);
      _s.set(m.wid * 2.6, 1, 12);
      _m.compose(_p, _q, _s).toArray(this.pools.mesh.instanceMatrix.array, j * 16);
      this.pools.data.iData.array[j * 4] = lit * (1 - dmg * 0.6);
      this.pools.touch();
    }
  }
}
const fleets = new WeakMap();
function fleetFor(parent) {
  let f = fleets.get(parent);
  if (!f) { f = new Fleet(parent); fleets.set(parent, f); }
  return f;
}

// ---- what makes each car its own: rims, livery, plate ----
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const lum = (hex) => (((hex >> 16) & 255) * 0.3 + ((hex >> 8) & 255) * 0.59 + (hex & 255) * 0.11) / 255;
function lookOf(v) {
  const kind = v.m.kind, d = carData(v.model);
  const seed = hash(v.id ?? Math.random() * 1e4);
  const pick = (list, salt) => list[Math.floor(hash(seed * 1000 + salt) * list.length) % list.length];
  const rim = pick(d.wheel.rims, 1);
  let livery = kind === 'police' ? 1 : kind === 'taxi' ? 2 : LIVERIES[kind] ? pick(LIVERIES[kind], 2) : 0;
  if (v.livery !== undefined) livery = v.livery;
  let paint2 = kind === 'police' ? 0x0f1a33 : kind === 'taxi' ? 0x141414 : pick(LIVERY_COLORS, 3);
  if (livery > 2 && Math.abs(lum(paint2) - lum(v.color)) < 0.25) paint2 = lum(v.color) > 0.45 ? 0x111214 : 0xf4f4f0;
  return {
    seed, rim, livery, paint2, forLivery: v.livery,
    plate: Math.floor(hash(seed * 1000 + 4) * 56),
    rimColor: rim === 'steel' ? pick(STEEL_COLORS, 5) : pick(RIM_COLORS, 5),
  };
}

export function createVehicleMesh(v) {
  if (v.m.air) return createAircraftMesh(v);
  if (v.m.boat) return createBoatMesh(v);
  const d = carData(v.model);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  root.name = `vehicle-${v.model}`;
  const { x, z } = d.wheel;
  return {
    root, body,
    wheels: [[x, z, true], [-x, z, true], [x, -z, false], [-x, -z, false]].map(([wx, wz, front]) => ({ x: wx, z: wz, front })),
    paint: new THREE.Color(v.color),
    tail: { brake: false },
    bar: v.m.kind === 'police' ? { on: false } : null,
    damageTint: 0,
    look: lookOf(v),
  };
}

export function updateVehicleMesh(view, v, t) {
  if (view.air) return updateAircraftMesh(view, v, t);
  if (view.boat) return updateBoatMesh(view, v, t);
  view.root.position.set(v.x, v.y, v.z);
  view.root.rotation.y = v.h;
  view.body.rotation.set(-v.pitch, 0, v.roll);
  carUniforms.uTime.value = t;
  if (v.livery !== view.look.forLivery) view.look = lookOf(v);
  const parent = view.root.parent;
  if (!parent || !view.root.visible) return;
  fleetFor(parent).add(view, v);
}
