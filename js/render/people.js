// The people: 3D characters made in code, skinned and instanced. Every person drawn is a row of a
// float texture holding their bones (figure-pose.js) and the colours of their skin and clothes
// (figure-look.js). One body mesh, and one mesh for each extra (each hair style and hat, beards,
// glasses, coat skirts, skirts), draw every row that wears it, bending each vertex in the vertex
// shader, so a crowd costs a couple of dozen draw calls. What people hold (guns, phones,
// umbrellas, a reload's magazine, shell or rocket) is instanced meshes placed at their hands.
import * as THREE from 'three';
import { SKIN, SHIRTS, TROUSERS, HAIR } from '../looks.js';
import { WEAPONS } from '../combat.js';
import { gunGeometry, gunMaterial } from './guns.js';
import { Geo } from './geo.js';
import { PAL0, TEX_W } from './figure-defs.js';
import { bodyGeometry } from './figure-mesh.js';
import { hairGeometry, hatGeometry, beardGeometry, moustacheGeometry, glassesGeometry, coatGeometry, skirtGeometry } from './figure-wear.js';
import { resolveLook, paletteOf, LOOK_FIELDS, HAIR_STYLES, HATS } from './figure-look.js';
import { PoseState, posePerson, makeHeld } from './figure-pose.js';
export { SKIN, SHIRTS, TROUSERS, HAIR };

// ---- the shader: each vertex is bent by one or two bones read from the person's row ----
const PARS = /* glsl */ `
uniform highp sampler2D pcTex;
attribute vec4 aRig;   // bone, second bone, the second's weight, colour slot
attribute float aRow;  // the person's row (per instance)
mat4 pcBone(int row, int b) {
  vec4 r0 = texelFetch(pcTex, ivec2(b * 3, row), 0);
  vec4 r1 = texelFetch(pcTex, ivec2(b * 3 + 1, row), 0);
  vec4 r2 = texelFetch(pcTex, ivec2(b * 3 + 2, row), 0);
  return mat4(r0.x, r1.x, r2.x, 0.0, r0.y, r1.y, r2.y, 0.0, r0.z, r1.z, r2.z, 0.0, r0.w, r1.w, r2.w, 1.0);
}
mat4 pcSkin(int row) {
  mat4 m = pcBone(row, int(aRig.x + 0.5));
  if (aRig.z > 0.0) m = m * (1.0 - aRig.z) + pcBone(row, int(aRig.y + 0.5)) * aRig.z;
  return m;
}
`;
function skinLambert(sh) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', `#include <common>\n${PARS}\nvarying vec3 vPal;`)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  int pcRow = int(aRow + 0.5);
  mat4 pcM = pcSkin(pcRow);
  mat3 pcR = mat3(pcM);
  objectNormal = mat3(cross(pcR[1], pcR[2]), cross(pcR[2], pcR[0]), cross(pcR[0], pcR[1])) * objectNormal;
  vPal = texelFetch(pcTex, ivec2(${PAL0} + int(aRig.w + 0.5), pcRow), 0).rgb;`)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = (pcM * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vPal;')
    .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= vPal;');
}
function skinDepth(sh) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', `#include <common>\n${PARS}`)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = (pcSkin(int(aRow + 0.5)) * vec4(transformed, 1.0)).xyz;');
}

// ---- what people hold, besides the guns of render/guns.js ----
// An umbrella from the hand (y = 0) up: a stick and an eight-panel canopy over the head.
function umbrellaGeometry() {
  const g = new Geo(), n = 8, r = 0.52, top = 0.78, rim = 0.58; // about a metre across, held at the chest
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    const p0 = [Math.cos(a0) * r, rim, Math.sin(a0) * r], p1 = [Math.cos(a1) * r, rim, Math.sin(a1) * r];
    const u = new THREE.Vector3(p1[0], p1[1] - top, p1[2]), v = new THREE.Vector3(p0[0], p0[1] - top, p0[2]);
    const nrm = u.cross(v).normalize();
    g.tri([0, top, 0], p1, p0, [nrm.x, nrm.y, nrm.z], [[0, 0], [1, 0], [1, 1]], i % 2 ? 0xffffff : 0xe6e6e6);
  }
  g.box(-0.008, -0.06, -0.008, 0.008, top, 0.008, 0x333333);
  g.box(-0.013, -0.13, -0.013, 0.013, -0.06, 0.013, 0x1d1d1d, { bottom: true });
  return g.build();
}
// a phone held up to film: the screen (lit) faces whoever holds it
function phoneGeometry() {
  const g = new Geo();
  g.box(-0.036, -0.075, -0.006, 0.036, 0.075, 0.006, 0x1b1d22, { bottom: true });
  g.box(-0.032, -0.068, -0.0075, 0.032, 0.068, -0.006, 0xc8e6ff, { bottom: true });
  return g.build();
}
// a magazine in the fist; a shotgun shell; a rocket (on the tube's axis, warhead first)
function magGeometry() { const g = new Geo(); g.box(-0.013, -0.025, -0.05, 0.013, 0.015, 0.085, 0x23262b, { bottom: true }); return g.build(); }
function shellGeometry() {
  const g = new Geo();
  g.box(-0.01, -0.03, 0, 0.01, 0.02, 0.02, 0xb02a22, { bottom: true });
  g.box(-0.0105, 0.02, -0.0005, 0.0105, 0.03, 0.0205, 0xc9a24a);
  return g.build();
}
function rocketGeometry() {
  const g = new Geo(), WARHEAD = 0x6e7a5a;
  g.box(-0.05, -0.17, -0.05, 0.05, -0.13, 0.05, WARHEAD, { bottom: true });
  g.box(-0.095, -0.13, -0.095, 0.095, 0.13, 0.095, WARHEAD);
  g.box(-0.03, 0.13, -0.03, 0.03, 0.33, 0.03, 0x3a3d33);
  return g.build();
}
// the launcher with its rocket fired (or not yet loaded): the warhead's corners pulled into the tube
function emptyLauncherGeometry() {
  const g = gunGeometry('launcher').clone(), pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (y < -0.7201 || (Math.abs(y + 0.72) < 1e-4 && (Math.abs(x) > 0.08 || z < -0.035 || z > 0.125))) pos.setXYZ(i, 0, -0.72, 0.045);
  }
  return g;
}
// hats sit over the hair, so make them a little roomier than the head
function roomier(g, k) {
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) * k, pos.getY(i), pos.getZ(i) * k);
  return g;
}

let GEO = null;
function geometries() {
  if (!GEO) GEO = {
    body: bodyGeometry(),
    hair: HAIR_STYLES.map((s) => hairGeometry(s)),
    hats: HATS.map((k) => roomier(hatGeometry(k), 1.07)),
    beard: beardGeometry(), tache: moustacheGeometry(), glasses: glassesGeometry(), coat: coatGeometry(), skirt: skirtGeometry(),
    umbrella: umbrellaGeometry(), phone: phoneGeometry(), mag: magGeometry(), shell: shellGeometry(), rocket: rocketGeometry(),
    emptyLauncher: emptyLauncherGeometry(),
  };
  return GEO;
}
let PHONE_MAT = null, BROLLY_MAT = null;
const HELD = makeHeld(), TMPC = new THREE.Color();
const SHORT_HAIR = new Set(['short', 'curly', 'bun']); // all of it under a hat
// the extras' meshes, in this order: 5 hair styles, 4 hats, beard, moustache, glasses, coat, skirt
const W_HAT = HAIR_STYLES.length, W_BEARD = W_HAT + HATS.length, W_TACHE = W_BEARD + 1, W_GLASSES = W_BEARD + 2, W_COAT = W_BEARD + 3, W_SKIRT = W_BEARD + 4;

function lookChanged(st, src) {
  if (!st.made) return true;
  const s = st.src;
  for (let i = 0; i < LOOK_FIELDS.length; i++) if (s[LOOK_FIELDS[i]] !== src[LOOK_FIELDS[i]]) return true;
  return false;
}
// a prop's next instance at this 3x4 matrix
function place(pr, m) {
  const a = pr.mesh.instanceMatrix.array, o = pr.n * 16;
  a[o] = m[0]; a[o + 1] = m[4]; a[o + 2] = m[8]; a[o + 3] = 0;
  a[o + 4] = m[1]; a[o + 5] = m[5]; a[o + 6] = m[9]; a[o + 7] = 0;
  a[o + 8] = m[2]; a[o + 9] = m[6]; a[o + 10] = m[10]; a[o + 11] = 0;
  a[o + 12] = m[3]; a[o + 13] = m[7]; a[o + 14] = m[11]; a[o + 15] = 1;
  return pr.n++;
}

// A set of people drawn together (the crowd, or the player alone).
class Figures {
  constructor(scene, cap) {
    const G = geometries();
    this.scene = scene; this.cap = cap; this.n = 0;
    this.data = new Float32Array(TEX_W * 4 * cap);
    this.tex = new THREE.DataTexture(this.data, TEX_W, cap, THREE.RGBAFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
    this.tex.generateMipmaps = false;
    this.tex.needsUpdate = true;
    const uni = { value: this.tex };
    this.mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.mat.onBeforeCompile = (sh) => { sh.uniforms.pcTex = uni; skinLambert(sh); };
    this.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    this.depth.onBeforeCompile = (sh) => { sh.uniforms.pcTex = uni; skinDepth(sh); };
    this.body = this.part(G.body, true);
    for (let k = 0; k < cap; k++) this.body.rows[k] = k; // the body draws every row
    this.wear = [];
    for (const g of G.hair) this.wear.push(this.part(g, false));
    for (const g of G.hats) this.wear.push(this.part(g, true));
    for (const [g, shadow] of [[G.beard, false], [G.tache, false], [G.glasses, false], [G.coat, true], [G.skirt, true]]) this.wear.push(this.part(g, shadow));
    PHONE_MAT ||= new THREE.MeshBasicMaterial({ vertexColors: true });
    BROLLY_MAT ||= new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.phones = this.prop(G.phone, PHONE_MAT, false);
    this.brollies = this.prop(G.umbrella, BROLLY_MAT, true, true);
    this.mags = this.prop(G.mag, gunMaterial, false);
    this.shells = this.prop(G.shell, gunMaterial, false);
    this.rockets = this.prop(G.rocket, gunMaterial, false);
    this.props = [this.phones, this.brollies, this.mags, this.shells, this.rockets];
    this.guns = {};
    this.states = new WeakMap();
  }

  part(geo, shadow) {
    const g = new THREE.InstancedBufferGeometry();
    g.index = geo.index;
    for (const k of ['position', 'normal', 'aRig']) g.setAttribute(k, geo.getAttribute(k));
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(this.cap), 1);
    attr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aRow', attr);
    g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, this.mat);
    mesh.customDepthMaterial = this.depth;
    mesh.castShadow = shadow; mesh.receiveShadow = true;
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false;
    mesh.userData.people = true; // for tools that count what the people cost
    this.scene.add(mesh);
    return { mesh, attr, rows: attr.array, n: 0 };
  }

  prop(geo, mat, shadow, colours = false) {
    const mesh = new THREE.InstancedMesh(geo, mat, this.cap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (colours) mesh.setColorAt(0, TMPC.setRGB(1, 1, 1));
    mesh.count = 0; mesh.castShadow = shadow;
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false;
    mesh.userData.people = true;
    this.scene.add(mesh);
    return { mesh, n: 0 };
  }

  gun(id) {
    let g = this.guns[id];
    if (g === undefined) {
      const geo = id === 'launcherEmpty' ? geometries().emptyLauncher : gunGeometry(id);
      g = this.guns[id] = geo ? this.prop(geo, gunMaterial, false) : null;
      if (g) this.props.push(g);
    }
    return g;
  }

  // the person's look changed (or they are new): resolve it, colour it, pick what they wear
  dress(st, src) {
    for (let i = 0; i < LOOK_FIELDS.length; i++) st.src[LOOK_FIELDS[i]] = src[LOOK_FIELDS[i]];
    const L = resolveLook(src, st.look), w = st.wear;
    paletteOf(L, st.pal, 0);
    const hair = HAIR_STYLES.indexOf(L.hairStyle), hat = L.hat ? HATS.indexOf(L.hat) : -1;
    w[0] = hair >= 0 && !(hat >= 0 && SHORT_HAIR.has(L.hairStyle)) ? hair : -1;
    w[1] = hat;
    w[2] = L.beard === 2 ? 1 : L.beard === 3 ? 2 : 0;
    w[3] = L.glasses ? 1 : 0;
    w[4] = L.top === 'coat' ? 1 : 0;
    w[5] = L.bottom === 'skirt' ? 1 : 0;
    st.made = true;
  }

  begin() {
    this.n = 0;
    for (let i = 0; i < this.wear.length; i++) this.wear[i].n = 0;
    for (let i = 0; i < this.props.length; i++) this.props[i].n = 0;
  }

  // p: who to pose; src: where their look comes from; o: what they hold (see posePerson)
  add(p, src, t, o) {
    if (this.n >= this.cap) return;
    let st = this.states.get(p);
    if (!st) { st = new PoseState(); this.states.set(p, st); }
    if (lookChanged(st, src)) this.dress(st, src);
    const row = this.n++, oi = row * TEX_W * 4;
    posePerson(p, st, t, o, this.data, oi, HELD);
    this.data.set(st.pal, oi + PAL0 * 4);
    const w = st.wear, wear = this.wear;
    if (w[0] >= 0) wear[w[0]].rows[wear[w[0]].n++] = row;
    if (w[1] >= 0) wear[W_HAT + w[1]].rows[wear[W_HAT + w[1]].n++] = row;
    if (w[2]) { const k = w[2] === 1 ? W_BEARD : W_TACHE; wear[k].rows[wear[k].n++] = row; }
    if (w[3]) wear[W_GLASSES].rows[wear[W_GLASSES].n++] = row;
    if (w[4]) wear[W_COAT].rows[wear[W_COAT].n++] = row;
    if (w[5]) wear[W_SKIRT].rows[wear[W_SKIRT].n++] = row;
    if (HELD.gun) { const g = this.gun(HELD.gun === 'launcher' && HELD.empty ? 'launcherEmpty' : HELD.gun); if (g) place(g, HELD.gunM); }
    if (HELD.phone) place(this.phones, HELD.phoneM);
    if (HELD.brolly) {
      const k = place(this.brollies, HELD.brollyM), c = this.brollies.mesh.instanceColor.array;
      TMPC.setHex(o.brollyColor || 0x2b2f36); c[k * 3] = TMPC.r; c[k * 3 + 1] = TMPC.g; c[k * 3 + 2] = TMPC.b;
    }
    if (HELD.mag) place(this.mags, HELD.propM);
    if (HELD.shell) place(this.shells, HELD.propM);
    if (HELD.rocket) place(this.rockets, HELD.propM);
  }

  end() {
    const n = this.n;
    this.body.mesh.geometry.instanceCount = n;
    this.body.mesh.visible = n > 0;
    for (let i = 0; i < this.wear.length; i++) {
      const w = this.wear[i];
      w.mesh.geometry.instanceCount = w.n;
      w.mesh.visible = w.n > 0;
      if (w.n > 0) { w.attr.clearUpdateRanges(); w.attr.addUpdateRange(0, w.n); w.attr.needsUpdate = true; }
    }
    for (let i = 0; i < this.props.length; i++) {
      const pr = this.props[i], m = pr.mesh;
      m.count = pr.n;
      m.visible = pr.n > 0;
      if (pr.n > 0) {
        m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, pr.n * 16); m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) { m.instanceColor.clearUpdateRanges(); m.instanceColor.addUpdateRange(0, pr.n * 3); m.instanceColor.needsUpdate = true; }
      }
    }
    if (n > 0) this.tex.needsUpdate = true;
  }
}

export class CrowdRenderer {
  constructor(scene, max = 80) {
    this.max = max;
    this.fig = new Figures(scene, max);
    this.hold = { weapon: null, armed: false, twoHand: false, aim: false, chute: false, brolly: false, brollyColor: 0 };
  }

  // people: world.peds; rain: 0..1; t: world time (s)
  update(people, rain = 0, t = 0) {
    const f = this.fig, o = this.hold, n = Math.min(people.length, this.max);
    f.begin();
    for (let i = 0; i < n; i++) {
      const p = people[i];
      if (p.hidden) continue; // as the player is, in a vehicle
      const id = p.weapon || (p.armed ? 'pistol' : null), W = id ? WEAPONS[id] : null; // the police carry pistols
      o.weapon = W ? id : null;
      o.armed = !!p.armed && !!W && !W.melee;
      o.twoHand = p.twoHand ?? !!W?.twoHand;
      o.aim = !!(p.aim || p.aiming) || (p.shotT || 0) > 0;
      o.brolly = rain > 0.25 && !!p.umbrella && !p.cop && !p.dead && !p.down && p.state !== 'fight';
      o.brollyColor = p.umbrella;
      f.add(p, p, t, o);
    }
    f.end();
  }
}

// A ram-air canopy: five cells in an arc, red and white, with lines down to the hands.
function parachute() {
  const g = new THREE.Group();
  const red = new THREE.MeshLambertMaterial({ color: 0xd8432f }), white = new THREE.MeshLambertMaterial({ color: 0xf2efe6 });
  for (let i = -2; i <= 2; i++) {
    const cell = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.28, 2.1), i % 2 ? white : red);
    cell.position.set(i * 0.86, 4.3 - i * i * 0.14, 0);
    cell.rotation.z = -i * 0.16;
    cell.castShadow = true;
    g.add(cell);
  }
  const line = new THREE.MeshBasicMaterial({ color: 0x333333 });
  for (const sx of [-1, 1]) {
    for (const z of [-0.7, 0.7]) {
      const a = new THREE.Vector3(sx * 0.3, 1.95, 0), b = new THREE.Vector3(sx * 1.9, 3.85, z);
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.02, a.distanceTo(b), 0.02), line);
      l.position.copy(a).add(b).multiplyScalar(0.5);
      l.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      g.add(l);
    }
  }
  g.visible = false;
  return g;
}

// The player: the same kind of person, on their own, with whatever they are holding.
export class PlayerView {
  constructor(scene, look) {
    this.look = { ...look };
    this.fig = new Figures(scene, 1);
    this.chute = parachute();
    scene.add(this.chute);
    this.hold = { weapon: null, armed: false, twoHand: false, aim: false, chute: false, brolly: false, brollyColor: 0 };
  }

  // new clothes: merged into the same look object (render/boats.js keeps it)
  setLook(look) { Object.assign(this.look, look); }

  update(p, t = 0) {
    const f = this.fig;
    f.begin();
    // hidden in a vehicle, and while looking down a scope (the camera is in your head)
    const shown = !p.hidden && !p.scoped;
    this.chute.visible = shown && !!p.chute;
    if (shown) {
      const W = WEAPONS[p.weapon] || WEAPONS.fist, o = this.hold;
      o.weapon = W.id === 'fist' ? null : W.id;
      o.armed = !W.melee && !p.chute;
      o.twoHand = !!W.twoHand;
      o.aim = !!p.aiming || (p.shotT || 0) > 0;
      o.chute = !!p.chute;
      f.add(p, this.look, t, o);
      if (p.chute) { // the canopy opening out above
        const k = Math.max(0.05, Math.min(1, p.chute * 1.6));
        this.chute.position.set(p.x, p.y, p.z);
        this.chute.rotation.y = p.h;
        this.chute.scale.set(k, k, k);
      }
    }
    f.end();
  }
}
