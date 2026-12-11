// What the weather looks like close up: rain falling past the camera, and lightning bolts
// forking down in the distance during a storm.
import * as THREE from 'three';

const DROPS = 3200;
const BOX = { w: 70, h: 36 }; // the column of rain kept round the camera, metres
const STREAK = 0.035;         // seconds of fall each streak shows: about a metre at full speed
const BOLTS = 3, SEGS = 40;   // bolts drawn at once, and segments per bolt (forks included)
const MAX_SEGS = BOLTS * SEGS;
const CORE = 0.9, GLOW = 7;   // half-widths of a bolt's bright core and its glow, metres

const mod = (a, n) => ((a % n) + n) % n;

// a little seeded generator, so a bolt keeps its shape while it flickers
function lcg(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// A ribbon mesh with room for every segment: `strip` vertices across (2 for a flat band; 3 for
// a band that is bright down the middle and fades to nothing at the edges).
function ribbon(scene, strip, mat) {
  const g = new THREE.BufferGeometry();
  const tris = strip === 2 ? 2 : 4;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_SEGS * tris * 9), 3).setUsage(THREE.DynamicDrawUsage));
  if (strip === 3) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAX_SEGS * tris * 9), 3).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false;
  m.renderOrder = 3;
  m.visible = false;
  scene.add(m);
  return m;
}

export class WeatherView {
  constructor(scene) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(DROPS * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.LineBasicMaterial({ color: 0xaab8cc, transparent: true, opacity: 0.4, depthWrite: false });
    this.rain = new THREE.LineSegments(g, this.mat);
    this.rain.frustumCulled = false;
    this.rain.renderOrder = 4;
    this.rain.visible = false;
    scene.add(this.rain);
    // each drop: where it sits in the column, and how fast it falls
    this.seed = new Float32Array(DROPS * 4);
    for (let i = 0; i < DROPS; i++) {
      this.seed[i * 4] = Math.random() * BOX.w;
      this.seed[i * 4 + 1] = Math.random() * BOX.h;
      this.seed[i * 4 + 2] = Math.random() * BOX.w;
      this.seed[i * 4 + 3] = 0.85 + Math.random() * 0.3;
    }
    // lightning: the segments of the bolts on show, drawn as ribbons turned to face the camera
    this.segs = new Float32Array(MAX_SEGS * 6);
    this.coreMat = new THREE.MeshBasicMaterial({ color: 0xf6f7ff, transparent: true, fog: false, depthWrite: false, side: THREE.DoubleSide });
    this.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, fog: false, depthWrite: false, side: THREE.DoubleSide });
    this.core = ribbon(scene, 2, this.coreMat);
    this.glow = ribbon(scene, 3, this.glowMat);
    this.bolts = this.core; // the visible flag the tests and the console look at
  }

  update(wx, cam, time, night) {
    this.drawRain(wx, cam, time, night);
    this.drawBolts(wx, cam);
  }

  drawRain(wx, cam, time, night) {
    const n = Math.floor(DROPS * Math.min(1, wx.rain * 1.15));
    this.rain.visible = n > 0;
    if (!n) return;
    const fall = 24, wx0 = wx.wind * 5, wz0 = wx.wind * 2.5;
    const W = BOX.w, H = BOX.h;
    const cx = cam.x - W / 2, cy = cam.y - H * 0.55, cz = cam.z - W / 2;
    const P = this.pos, S = this.seed;
    for (let i = 0; i < n; i++) {
      const k = S[i * 4 + 3];
      const vx = wx0 * k, vy = -fall * k, vz = wz0 * k;
      // anchored to the world (so it doesn't swim with the camera), wrapped round the camera
      const x = cx + mod(S[i * 4] + vx * time - cx, W);
      const y = cy + mod(S[i * 4 + 1] + vy * time - cy, H);
      const z = cz + mod(S[i * 4 + 2] + vz * time - cz, W);
      const j = i * 6;
      P[j] = x; P[j + 1] = y; P[j + 2] = z;
      P[j + 3] = x - vx * STREAK; P[j + 4] = y - vy * STREAK; P[j + 5] = z - vz * STREAK;
    }
    const g = this.rain.geometry;
    g.setDrawRange(0, n * 2);
    g.attributes.position.needsUpdate = true;
    const light = (1 - 0.6 * night) * (1 + wx.flash * 0.8);
    this.mat.color.setRGB(0.66 * light, 0.72 * light, 0.8 * light);
    this.mat.opacity = 0.28 + wx.rain * 0.17;
  }

  // A bolt: a jagged path from the cloud base to the ground, with a fork or two.
  drawBolts(wx, cam) {
    const live = wx.strikes.filter((s) => s.t < 0.3).slice(-BOLTS);
    let k = 0;
    const S = this.segs;
    const seg = (a, b) => { if (k < MAX_SEGS) { S.set([a[0], a[1], a[2], b[0], b[1], b[2]], k * 6); k++; } };
    for (const s of live) {
      const r = lcg(s.seed);
      const top = 300 + r() * 80;
      let p = [s.x + (r() - 0.5) * 60, top, s.z + (r() - 0.5) * 60];
      const steps = 26;
      let forks = 0;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const q = [
          p[0] + (s.x - p[0]) * (1 / (steps - i + 1)) + (r() - 0.5) * 22 * (1 - t * 0.6),
          top * (1 - t),
          p[2] + (s.z - p[2]) * (1 / (steps - i + 1)) + (r() - 0.5) * 22 * (1 - t * 0.6),
        ];
        seg(p, q);
        // now and then a short fork off the side
        if (i > 4 && i < 18 && r() < 0.12 && forks < 2) {
          forks++;
          let b = q;
          for (let j = 0; j < 5; j++) {
            const c = [b[0] + (r() - 0.5) * 30, b[1] - 12 - r() * 14, b[2] + (r() - 0.5) * 30];
            seg(b, c);
            b = c;
          }
        }
        p = q;
      }
    }
    this.fill(this.core, k, cam, CORE, 2);
    this.fill(this.glow, k, cam, GLOW, 3);
    this.coreMat.opacity = Math.min(1, wx.flash * 1.6 + 0.25);
    this.glowMat.opacity = Math.min(1, wx.flash * 1.2 + 0.15);
  }

  // Lay a ribbon along each segment, turned across the line of sight.
  fill(mesh, k, cam, hw, strip) {
    const g = mesh.geometry, P = g.attributes.position.array, C = g.attributes.color?.array, S = this.segs;
    let v = 0;
    const put = (x, y, z, c) => {
      P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z;
      if (C) { C[v * 3] = 0.55 * c; C[v * 3 + 1] = 0.62 * c; C[v * 3 + 2] = 1 * c; }
      v++;
    };
    for (let i = 0; i < k; i++) {
      const ax = S[i * 6], ay = S[i * 6 + 1], az = S[i * 6 + 2], bx = S[i * 6 + 3], by = S[i * 6 + 4], bz = S[i * 6 + 5];
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const vx = cam.x - (ax + bx) / 2, vy = cam.y - (ay + by) / 2, vz = cam.z - (az + bz) / 2;
      let sx = dy * vz - dz * vy, sy = dz * vx - dx * vz, sz = dx * vy - dy * vx;
      const l = Math.hypot(sx, sy, sz) || 1;
      sx *= hw / l; sy *= hw / l; sz *= hw / l;
      if (strip === 2) {
        put(ax - sx, ay - sy, az - sz, 1); put(ax + sx, ay + sy, az + sz, 1); put(bx + sx, by + sy, bz + sz, 1);
        put(ax - sx, ay - sy, az - sz, 1); put(bx + sx, by + sy, bz + sz, 1); put(bx - sx, by - sy, bz - sz, 1);
      } else {
        // bright down the middle, nothing at the edges: with additive blending, a soft glow
        for (const e of [-1, 1]) {
          put(ax, ay, az, 1); put(ax + sx * e, ay + sy * e, az + sz * e, 0); put(bx + sx * e, by + sy * e, bz + sz * e, 0);
          put(ax, ay, az, 1); put(bx + sx * e, by + sy * e, bz + sz * e, 0); put(bx, by, bz, 1);
        }
      }
    }
    g.setDrawRange(0, v);
    g.attributes.position.needsUpdate = true;
    if (C) g.attributes.color.needsUpdate = true;
    mesh.visible = k > 0;
  }
}
