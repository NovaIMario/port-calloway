// Drawing Calloway Beach's people (beachlife.js): the same 3D people as the crowd, through a
// crowd renderer of their own (people.js), and the volleyball. Only the ones near the camera are
// posed, and none when the camera is nowhere near the beach.
import * as THREE from 'three';
import { CrowdRenderer } from './people.js';
import { SAND_X0 } from '../beachlife.js';

const NEAR = 190; // metres from the camera to pose someone

export class BeachView {
  constructor(scene, max = 96) {
    this.crowd = new CrowdRenderer(scene, max);
    this.list = [];
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), new THREE.MeshLambertMaterial({ color: 0xfff4d6 }));
    this.ball.castShadow = true;
    this.ball.visible = false;
    scene.add(this.ball);
  }

  // life: a BeachLife; t: world time (s); cam: the camera's position
  update(life, t, cam) {
    const L = this.list;
    L.length = 0;
    const near = !!life && cam.x > SAND_X0 - NEAR;
    if (near) {
      for (const p of life.shown) {
        const dx = p.x - cam.x, dz = p.z - cam.z;
        if (dx * dx + dz * dz < NEAR * NEAR) L.push(p);
      }
    }
    this.crowd.update(L, 0, t);
    const b = life?.ball;
    this.ball.visible = near && !!b?.on;
    if (this.ball.visible) {
      this.ball.position.set(b.x, b.y, b.z);
      this.ball.rotation.set(t * 3, t * 2, 0);
    }
  }
}
