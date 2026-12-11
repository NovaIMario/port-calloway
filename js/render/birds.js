// Birds, drawn as three instanced meshes (bodies, left wings, right wings), so a sky full of
// gulls costs three draw calls. Wings beat, glide with a slight lift, or fold back at rest.
import * as THREE from 'three';
import { Geo } from './geo.js';

const LOOK = {
  gull: { color: 0xffffff, scale: 1 },
  pigeon: { color: 0x8d95a6, scale: 0.6 },
};

function bodyGeometry() {
  const g = new Geo();
  g.box(-0.08, -0.07, -0.22, 0.08, 0.07, 0.2, 0xf4f4f2, { bottom: true });   // body
  g.box(-0.06, 0.0, 0.18, 0.06, 0.12, 0.32, 0xf4f4f2, { bottom: true });     // head
  g.box(-0.02, 0.03, 0.32, 0.02, 0.06, 0.42, 0xe8b830, { bottom: true });    // beak
  g.box(-0.07, -0.03, -0.36, 0.07, 0.03, -0.2, 0xd8d8d8, { bottom: true });  // tail
  return g.build();
}

// One wing, from the root at x = 0 out along +x (or -x for the right), grey with dark tips.
function wingGeometry(side) {
  const g = new Geo();
  const x = (a) => a * side;
  g.box(Math.min(x(0), x(0.55)), -0.012, -0.13, Math.max(x(0), x(0.55)), 0.012, 0.13, 0xc3c7cc, { bottom: true });
  g.box(Math.min(x(0.55), x(0.82)), -0.012, -0.1, Math.max(x(0.55), x(0.82)), 0.012, 0.08, 0x2a2b2e, { bottom: true });
  return g.build();
}

export class BirdView {
  constructor(scene, max = 64) {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.body = new THREE.InstancedMesh(bodyGeometry(), mat, max);
    this.left = new THREE.InstancedMesh(wingGeometry(1), mat, max);
    this.right = new THREE.InstancedMesh(wingGeometry(-1), mat, max);
    for (const m of [this.body, this.left, this.right]) {
      m.count = 0;
      m.frustumCulled = false;
      m.setColorAt(0, new THREE.Color());
      scene.add(m);
    }
    this.max = max;
    this.m = new THREE.Matrix4();
    this.w = new THREE.Matrix4();
    this.t = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler(0, 0, 0, 'YXZ');
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.c = new THREE.Color();
  }

  update(birds, time) {
    const n = Math.min(birds.length, this.max);
    for (let i = 0; i < n; i++) {
      const b = birds[i], L = LOOK[b.kind];
      const sit = b.state === 'sit';
      // nose down to peck; nose up while climbing away
      const pitch = sit ? b.peck * 0.5 : b.state === 'rise' ? -0.35 : 0;
      this.e.set(pitch, b.h, sit ? 0 : -b.bank);
      this.q.setFromEuler(this.e);
      this.s.setScalar(L.scale);
      this.m.compose(this.v.set(b.x, b.y + (sit ? 0.07 * L.scale : 0), b.z), this.q, this.s);
      this.body.setMatrixAt(i, this.m);
      // wings: beating, gliding with a little lift, or folded back along the body
      let lift, fold = 0;
      if (sit) { lift = -0.25; fold = 1.45; }
      else if (b.flapping > 0) lift = 0.12 + Math.sin(b.flap) * 0.75 * b.flapping;
      else lift = 0.14 + Math.sin(time * 1.3 + b.a) * 0.05;
      for (const [mesh, side] of [[this.left, 1], [this.right, -1]]) {
        this.w.makeRotationFromEuler(this.e.set(0, fold * side, lift * side, 'YXZ'));
        this.w.setPosition(0.07 * side, 0.03, 0.03);
        mesh.setMatrixAt(i, this.t.multiplyMatrices(this.m, this.w));
      }
      this.c.setHex(L.color);
      for (const mesh of [this.body, this.left, this.right]) mesh.setColorAt(i, this.c);
    }
    for (const mesh of [this.body, this.left, this.right]) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
