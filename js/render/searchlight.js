// The police helicopter's searchlight after dark: a spot light on the street, and a faint cone
// through the air that shows where it is looking.
import * as THREE from 'three';

const ANGLE = 0.13; // half-angle of the beam, in radians: a spot about 10 m across from its orbit

export class Searchlight {
  constructor(scene) {
    // added once, dark until needed, so the number of lights (and so the shaders) never changes
    this.light = new THREE.SpotLight(0xe8f0ff, 0, 300, ANGLE, 0.45, 1);
    this.light.castShadow = false;
    scene.add(this.light, this.light.target);
    const geo = new THREE.ConeGeometry(1, 1, 24, 1, true);
    geo.translate(0, -0.5, 0); // apex at the origin, opening downwards
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xdfe8ff, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    });
    this.beam = new THREE.Mesh(geo, this.mat);
    this.beam.visible = false;
    this.beam.frustumCulled = false;
    scene.add(this.beam);
    this.down = new THREE.Vector3(0, -1, 0);
    this.dir = new THREE.Vector3();
  }

  // from: the lamp (under the helicopter); to: the spot it lights; night: 0 by day, 1 at night
  update(from, to, night) {
    if (!from || night < 0.12) {
      this.light.intensity = 0;
      this.beam.visible = false;
      return;
    }
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, len = Math.hypot(dx, dy, dz) || 1;
    this.light.position.set(from.x, from.y, from.z);
    this.light.target.position.set(to.x, to.y, to.z);
    this.light.target.updateMatrixWorld();
    this.light.distance = len * 1.6;
    this.light.intensity = night * 5 * len; // about as bright on the ground from any height
    const r = len * Math.tan(ANGLE);
    this.beam.position.set(from.x, from.y, from.z);
    this.beam.scale.set(r, len, r);
    this.beam.quaternion.setFromUnitVectors(this.down, this.dir.set(dx / len, dy / len, dz / len));
    this.mat.opacity = 0.06 * night;
    this.beam.visible = true;
  }
}
