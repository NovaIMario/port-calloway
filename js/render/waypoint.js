// The GPS waypoint in the world: a tall soft pillar of violet light, seen from across the city.
// One open cylinder, additive and outside tone mapping so the bloom picks it up; its vertex
// colours fade to nothing towards the top, so it has no hard end in the sky.
import * as THREE from 'three';

export const WAYPOINT_COLOR = 0xd04dff;

export class WaypointBeam {
  constructor(scene) {
    const H = 260;
    const geo = new THREE.CylinderGeometry(2.6, 3.4, H, 24, 12, true).translate(0, H / 2, 0);
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
    const c = new THREE.Color(WAYPOINT_COLOR);
    for (let i = 0; i < pos.count; i++) {
      const k = Math.pow(1 - pos.getY(i) / H, 1.6); // bright at the foot, gone at the top
      col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.mat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
  }

  // w: the waypoint { x, z } or null; ground(x, z) gives the height there.
  update(w, time, ground) {
    this.mesh.visible = !!w;
    if (!w) return;
    this.mesh.position.set(w.x, (ground(w.x, w.z) ?? 0) - 0.5, w.z);
    // a slow breathing glow; above 1 so it blooms
    this.mat.color.setScalar(1.6 + Math.sin(time * 2.2) * 0.35);
  }
}
