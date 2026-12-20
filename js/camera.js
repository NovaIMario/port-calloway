// Third-person camera: a chase camera in vehicles, an orbit camera on foot, and an
// over-the-shoulder view while aiming. It pulls in when a building is between it and the player.
import * as THREE from 'three';
import { clamp, wrapAngle, forwardOf, rightOf } from './util.js';
import { WATER_Y, CANAL, BRIDGES, HALF_ROAD, SIDEWALK, line, headHeight } from './city.js';

// Near one of the bridges over the canal (within `pad` metres of the deck's edge).
function nearDeck(x, z, pad) {
  if (x < CANAL.x0 - 3 || x > CANAL.x1 + 3) return false;
  return BRIDGES.some((j) => Math.abs(z - line(j)) <= HALF_ROAD + SIDEWALK + pad);
}

const MODES = [
  { dist: 7.2, height: 2.4, look: 1.3 },
  { dist: 11, height: 3.6, look: 1.5 },
  { dist: 4.6, height: 1.7, look: 1.1 },
];

const lerpAngle = (a, b, t) => a + wrapAngle(b - a) * t;

export class CameraRig {
  constructor(camera, grid) {
    this.camera = camera;
    this.grid = grid;
    this.yaw = 0;
    this.pitch = 0.32;
    this.mode = 0;
    this.manual = 0;
    this.idle = 10;
    this.pos = new THREE.Vector3(0, 30, 0);
    this.look = new THREE.Vector3();
    this.shake = 0;
    this.scratch = [];
    this.aimPitch = 0;
    this.dir = new THREE.Vector3();
  }

  snap() { this.snapNext = true; }

  // Cinematic driving camera (V in a car): cuts every few seconds between a fixed shot from the
  // roadside ahead, a low chase, an aerial chase and a camera by the wheel.
  driveShot(dt, v, desired, look) {
    const s = (this.shot ||= { t: 99, kind: 3, x: 0, y: 0, z: 0, side: 1 });
    s.t += dt;
    const passed = s.kind === 0 && Math.hypot(s.x - v.x, s.z - v.z) > 50;
    if (s.t > 5.5 || passed) {
      s.kind = (s.kind + 1 + Math.floor(Math.random() * 3)) % 4;
      s.t = 0; s.side = Math.random() < 0.5 ? -1 : 1;
      if (s.kind === 0) {
        const mh = v.speed > 3 ? Math.atan2(v.vx, v.vz) : v.h, f = forwardOf(mh), r = rightOf(mh);
        const ahead = clamp(v.speed * 2.2, 18, 45);
        s.x = v.x + f.x * ahead + r.x * s.side * 5.5; s.z = v.z + f.z * ahead + r.z * s.side * 5.5; s.y = v.y + 1.1;
      }
      this.snapNext = true;
    }
    const f = forwardOf(v.h), r = rightOf(v.h);
    if (s.kind === 0) { desired.set(s.x, s.y, s.z); look.set(v.x, v.y + 0.8, v.z); }
    else if (s.kind === 1) {
      desired.set(v.x - f.x * (v.m.len * 0.5 + 4) + r.x * s.side * 1.6, v.y + 0.75, v.z - f.z * (v.m.len * 0.5 + 4) + r.z * s.side * 1.6);
      look.set(v.x + f.x * 8, v.y + 0.9, v.z + f.z * 8);
    } else if (s.kind === 2) {
      desired.set(v.x - f.x * 24, v.y + 17, v.z - f.z * 24);
      look.set(v.x + f.x * 10, v.y, v.z + f.z * 10);
    } else {
      desired.set(v.x + r.x * s.side * 2.6 - f.x * 1.2, v.y + 0.55, v.z + r.z * s.side * 2.6 - f.z * 1.2);
      look.set(v.x + f.x * 12, v.y + 0.6, v.z + f.z * 12);
    }
  }

  // Where the middle of the screen points: what a free-aimed shot hits.
  aimRay(device = 'keyboard') {
    const d = this.camera.getWorldDirection(this.dir), o = this.camera.position;
    return { o: { x: o.x, y: o.y, z: o.z }, d: { x: d.x, y: d.y, z: d.z }, free: device === 'keyboard' };
  }

  update(dt, player, c) {
    const v = player.vehicle;
    const desired = new THREE.Vector3(), look = new THREE.Vector3();
    const hasLook = Math.abs(c.lookX) + Math.abs(c.lookY) > 0.0005;
    if (hasLook) this.idle = 0; else this.idle += dt;
    let clipFrom = look, rate = v ? 12 : 14, lookRate = 18;
    if (v && v.m.air) {
      // flying: further back and higher up; a plane's camera also tips with its climb or dive
      const plane = v.m.air === 'plane';
      if (hasLook) { this.manual = wrapAngle(this.manual - c.lookX); this.pitch = clamp(this.pitch + c.lookY, -0.35, 1.2); }
      if (this.idle > 1.5) { this.manual *= Math.exp(-2 * dt); this.pitch += (0.22 - this.pitch) * (1 - Math.exp(-1.5 * dt)); }
      const target = v.h + this.manual + (c.lookBack ? Math.PI : 0);
      this.yaw = c.lookBack || this.snapNext ? target : lerpAngle(this.yaw, target, 1 - Math.exp(-(plane ? 4 : 3) * dt));
      const dist = (plane ? 15 : 14) * [1, 1.45, 0.72][this.mode] + Math.min(v.speed, 80) * 0.05;
      const ph = this.pitch - (plane && !v.grounded ? v.pitch * 0.6 : 0);
      const f = forwardOf(this.yaw);
      desired.set(v.x - f.x * dist * Math.cos(ph), v.y + 2.6 + dist * Math.sin(ph), v.z - f.z * dist * Math.cos(ph));
      look.set(v.x + f.x * 4, v.y + 2.2 + (plane && !v.grounded ? Math.sin(v.pitch) * 6 : 0), v.z + f.z * 4);
      desired.y = Math.max(desired.y, v.y - (v.alt ?? 0) + 1.2);
      rate = 10; lookRate = 14;
      const fov = 64 + Math.min(12, v.speed * 0.16);
      if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 3); this.camera.updateProjectionMatrix(); }
    } else if (v) {
      const M = MODES[this.mode];
      if (hasLook) { this.manual = wrapAngle(this.manual - c.lookX); this.pitch = clamp(this.pitch + c.lookY, -0.1, 0.9); }
      // shooting out of the window: the camera stays where you point it
      if (this.idle > 1.2 && !player.driveAim) { this.manual *= Math.exp(-3 * dt); this.pitch += (0.2 - this.pitch) * (1 - Math.exp(-2 * dt)); }
      let base = v.h;
      const vl = v.vx * Math.sin(v.h) + v.vz * Math.cos(v.h);
      if (v.speed > 4 && vl > 0) base = lerpAngle(v.h, Math.atan2(v.vx, v.vz), 0.45);
      const target = base + this.manual + (c.lookBack ? Math.PI : 0);
      this.yaw = c.lookBack || this.snapNext ? target : lerpAngle(this.yaw, target, 1 - Math.exp(-5 * dt));
      const dist = M.dist * (1 + Math.min(v.speed, 60) / 160) + v.m.len * 0.35;
      const f = forwardOf(this.yaw);
      const ph = this.pitch;
      desired.set(v.x - f.x * dist * Math.cos(ph * 0.6), v.y + M.height + dist * Math.sin(ph * 0.6) * 0.6, v.z - f.z * dist * Math.cos(ph * 0.6));
      look.set(v.x + f.x * 2.5, v.y + M.look + v.m.hgt * 0.3, v.z + f.z * 2.5);
      const fov = 64 + Math.min(14, v.speed * 0.28);
      if (this.cine) this.driveShot(dt, v, desired, look);
      if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 3); this.camera.updateProjectionMatrix(); }
    } else {
      // through a scope the view is zoomed, so the mouse turns it more slowly
      const sens = player.scoped ? 0.22 : 1;
      if (hasLook) { this.yaw = wrapAngle(this.yaw - c.lookX * sens); this.pitch = clamp(this.pitch + c.lookY * sens, -0.5, 1.2); }
      const moving = Math.abs(c.moveX) + Math.abs(c.moveY) > 0 && player.speed > 1;
      let fov = 62;
      if (player.scoped) {
        // looking down the sniper's scope, from the player's eyes
        const ap = (this.aimPitch = clamp(this.pitch - 0.3, -0.75, 0.85));
        const f = forwardOf(this.yaw);
        const dir = this.dir.set(f.x * Math.cos(ap), -Math.sin(ap), f.z * Math.cos(ap));
        const eye = new THREE.Vector3(player.x + f.x * 0.15, player.y + 1.66, player.z + f.z * 0.15);
        desired.copy(eye);
        look.copy(eye).addScaledVector(dir, 30);
        clipFrom = eye;
        rate = 60; lookRate = 60; fov = 14;
      } else if (player.aiming) {
        // over the right shoulder, looking where the gun points
        const ap = (this.aimPitch = clamp(this.pitch - 0.3, -0.75, 0.85));
        const f = forwardOf(this.yaw), rt = rightOf(this.yaw);
        const dir = this.dir.set(f.x * Math.cos(ap), -Math.sin(ap), f.z * Math.cos(ap));
        const shoulder = new THREE.Vector3(player.x + rt.x * 0.85, player.y + 1.72, player.z + rt.z * 0.85);
        desired.copy(shoulder).addScaledVector(dir, -2.9);
        look.copy(shoulder).addScaledVector(dir, 12);
        clipFrom = shoulder;
        rate = 26; lookRate = 40; fov = 55;
      } else {
        if (this.idle > 2 && moving && c.moveY >= 0) this.yaw = lerpAngle(this.yaw, player.h, 1 - Math.exp(-1.2 * dt));
        const dist = 4.6;
        const f = forwardOf(this.yaw);
        desired.set(
          player.x - f.x * dist * Math.cos(this.pitch),
          player.y + 1.6 + dist * Math.sin(this.pitch),
          player.z - f.z * dist * Math.cos(this.pitch),
        );
        look.set(player.x, player.y + 1.45, player.z);
      }
      if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * (player.aiming ? 10 : 3)); this.camera.updateProjectionMatrix(); }
    }
    this.clip(clipFrom, desired);
    // never under the water; and a boat going under a bridge keeps the camera down below the deck
    const boat = v?.m.boat;
    if (desired.y < (boat ? WATER_Y + 0.9 : -1)) desired.y = boat ? WATER_Y + 0.9 : -1;
    if (boat && (nearDeck(v.x, v.z, 8) || nearDeck(desired.x, desired.z, 3))) desired.y = Math.min(desired.y, -1.25);
    // and never inside the headland's slope
    { const hh = headHeight(desired.x, desired.z); if (hh !== null && desired.y < hh + 1.2) desired.y = hh + 1.2; }
    if (this.snapNext) { this.pos.copy(desired); this.look.copy(look); this.snapNext = false; }
    this.pos.lerp(desired, 1 - Math.exp(-rate * dt));
    this.look.lerp(look, 1 - Math.exp(-lookRate * dt));
    this.camera.position.copy(this.pos);
    if (this.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
      this.shake = Math.max(0, this.shake - dt * 2);
    }
    this.camera.lookAt(this.look);
  }

  // A cut scene: the story says where the camera goes. A new shot is a cut; a held shot drifts
  // slowly in. Afterwards the normal camera snaps back in behind the player.
  cinematic(dt, shot, k) {
    const e = shot.eye, e2 = shot.eye2 ?? e, s = k * k * (3 - 2 * k);
    const desired = this.scratchEye ||= new THREE.Vector3();
    desired.set(e.x + (e2.x - e.x) * s, e.y + (e2.y - e.y) * s, e.z + (e2.z - e.z) * s);
    const look = this.scratchAt ||= new THREE.Vector3();
    look.set(shot.at.x, shot.at.y, shot.at.z);
    if (shot !== this.lastShot) {
      this.lastShot = shot;
      this.pos.copy(desired); this.look.copy(look);
      this.camera.fov = 48; this.camera.updateProjectionMatrix();
    }
    this.pos.lerp(desired, 1 - Math.exp(-6 * dt));
    this.look.lerp(look, 1 - Math.exp(-8 * dt));
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
    // when the scene ends, the game camera comes back behind the player
    this.yaw = Math.atan2(shot.at.x - e.x, shot.at.z - e.z);
    this.snapNext = true;
  }

  // Shorten the camera ray if it passes through a building.
  clip(from, to) {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const list = this.scratch;
    list.length = 0;
    this.grid.query(Math.min(from.x, to.x) - 1, Math.min(from.z, to.z) - 1, Math.max(from.x, to.x) + 1, Math.max(from.z, to.z) + 1, list);
    let best = 1;
    for (const c of list) {
      if (c.type !== 'box' || c.h < 2.5) continue;
      let t0 = 0, t1 = 1, ok = true;
      for (const [o, d, lo, hi] of [[from.x, dx, c.x0 - 0.3, c.x1 + 0.3], [from.y, dy, -10, c.h + 0.3], [from.z, dz, c.z0 - 0.3, c.z1 + 0.3]]) {
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { ok = false; break; } continue; }
        let a = (lo - o) / d, b = (hi - o) / d;
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b);
        if (t0 > t1) { ok = false; break; }
      }
      if (ok && t0 < best) best = t0;
    }
    if (best < 1) {
      const t = Math.max(0.08, best - 0.04);
      to.set(from.x + dx * t, from.y + dy * t, from.z + dz * t);
    }
  }
}
