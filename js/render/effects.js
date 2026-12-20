// Particles (smoke, fire, sparks, splashes), tyre marks, bullet tracers, muzzle flashes, and the
// foam a boat leaves on the water.
import * as THREE from 'three';

const MAX = 1800;
const TRACERS = 128;
const FOAM = 420;

// A soft, mottled patch of foam: white, fading out to the edge.
function foamTexture() {
  const s = 64, c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d'), img = g.createImageData(s, s);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = ((x + 0.5) / s) * 2 - 1, dy = ((y + 0.5) / s) * 2 - 1, r = Math.hypot(dx, dy);
      const i = (y * s + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(255 * Math.max(0, 1 - r) ** 1.4 * (0.45 + 0.55 * Math.random()));
    }
  }
  g.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}

export class Effects {
  constructor(scene) {
    this.scene = scene;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAX * 3);
    this.col = new Float32Array(MAX * 4);
    this.size = new Float32Array(MAX);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { scale: { value: 600 } },
      vertexShader: `attribute float size; attribute vec4 color; varying vec4 vCol; uniform float scale;
        void main(){ vCol = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vCol; void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d,d); if (r > 0.25) discard; gl_FragColor = vec4(vCol.rgb, vCol.a * (1.0 - r * 4.0)); }`,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
    this.parts = [];
    this.flashes = [];
    this.light = new THREE.PointLight(0xffa040, 0, 60, 1.6);
    scene.add(this.light);

    // tyre marks: a ring buffer of dark quads lying on the road
    this.markMax = 1500;
    this.marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.28, 0.9).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), this.markMax);
    this.marks.count = 0;
    this.marks.frustumCulled = false;
    this.markNext = 0;
    scene.add(this.marks);
    this.dummy = new THREE.Object3D();

    // tracers: short-lived line segments, bright at the gun end
    const tg = new THREE.BufferGeometry();
    this.tPos = new Float32Array(TRACERS * 6);
    this.tCol = new Float32Array(TRACERS * 8);
    tg.setAttribute('position', new THREE.BufferAttribute(this.tPos, 3).setUsage(THREE.DynamicDrawUsage));
    tg.setAttribute('color', new THREE.BufferAttribute(this.tCol, 4).setUsage(THREE.DynamicDrawUsage));
    this.tracerLines = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false }));
    this.tracerLines.frustumCulled = false;
    this.tracerLines.renderOrder = 6;
    scene.add(this.tracerLines);
    this.tracers = [];

    // foam: flat discs on the water that spread and fade; drawn additively, so fading one is
    // just darkening its colour towards black
    this.foamMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: foamTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), FOAM);
    // added light, so in fog it should fade to nothing rather than to the fog's colour
    this.foamMesh.material.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', THREE.ShaderChunk.fog_fragment.replace('fogColor', 'vec3(0.0)'));
    };
    this.foamMesh.setColorAt(0, new THREE.Color());
    this.foamMesh.count = 0;
    this.foamMesh.frustumCulled = false;
    this.foamMesh.renderOrder = 2;
    scene.add(this.foamMesh);
    this.foams = [];
    this.fc = new THREE.Color();
  }

  // A patch of foam on the water: radius `size`, spreading at `grow` m/s, gone after `life` s.
  foam(x, y, z, size, grow, life, k = 1) {
    if (this.foams.length >= FOAM) this.foams.shift();
    this.foams.push({ x, y, z, size, grow, life, k, age: 0 });
  }

  tracer(x0, y0, z0, x1, y1, z1) {
    if (this.tracers.length >= TRACERS) this.tracers.shift();
    // start a little way out of the barrel so it reads as a streak, not a line from the hand
    const l = Math.hypot(x1 - x0, y1 - y0, z1 - z0) || 1, s = Math.min(0.6, l * 0.3) / l;
    this.tracers.push({ x0: x0 + (x1 - x0) * s, y0: y0 + (y1 - y0) * s, z0: z0 + (z1 - z0) * s, x1, y1, z1, age: 0, life: 0.07 });
  }

  muzzle(x, y, z) {
    this.emit(x, y, z, { life: 0.06, size: 0.55, grow: -2, r: 1, g: 0.85, b: 0.45, a: 1 });
    this.emit(x, y, z, { vy: 0.4, life: 0.5, size: 0.25, grow: 0.8, r: 0.7, g: 0.7, b: 0.7, a: 0.25, drag: 2 });
    this.flashes.push({ x, y, z, t: 0.05, k: 600 });
  }

  // Where a bullet lands: dust off walls and the road, sparks off cars, a red puff off people.
  impact(x, y, z, kind) {
    if (kind === 'vehicle') { this.sparks(x, y, z, 5); return; }
    if (kind === 'ped' || kind === 'player') {
      for (let i = 0; i < 4; i++) this.emit(x, y, z, { vx: (Math.random() - 0.5) * 1.5, vy: Math.random() * 1.2, vz: (Math.random() - 0.5) * 1.5, life: 0.35, size: 0.22, grow: 0.4, r: 0.55, g: 0.06, b: 0.06, a: 0.8, grav: 6 });
      return;
    }
    if (!kind) return; // flew off into the distance
    for (let i = 0; i < 3; i++) this.emit(x, y, z, { vx: (Math.random() - 0.5) * 1.2, vy: 0.4 + Math.random(), vz: (Math.random() - 0.5) * 1.2, life: 0.6, size: 0.3, grow: 0.9, r: 0.72, g: 0.69, b: 0.63, a: 0.5, drag: 2 });
    if (kind === 'static') this.sparks(x, y, z, 2);
  }

  emit(x, y, z, opts) {
    if (this.parts.length >= MAX) this.parts.shift();
    this.parts.push({
      x, y, z, vx: opts.vx ?? 0, vy: opts.vy ?? 0, vz: opts.vz ?? 0,
      life: opts.life ?? 1, age: 0, size: opts.size ?? 1, grow: opts.grow ?? 0, r: opts.r, g: opts.g, b: opts.b,
      a: opts.a ?? 1, drag: opts.drag ?? 1, grav: opts.grav ?? 0, fade: opts.fade ?? 1,
      // optional colour to cool towards over the particle's life (fire turning to smoke)
      r2: opts.r2 ?? opts.r, g2: opts.g2 ?? opts.g, b2: opts.b2 ?? opts.b, delay: opts.delay ?? 0,
    });
  }

  // the thin grey line a rocket leaves behind it
  trail(x, y, z) {
    this.emit(x + (Math.random() - 0.5) * 0.15, y, z + (Math.random() - 0.5) * 0.15, {
      vx: (Math.random() - 0.5) * 0.3, vy: 0.3, vz: (Math.random() - 0.5) * 0.3,
      life: 1.1 + Math.random() * 0.4, size: 0.45, grow: 1.3, r: 0.8, g: 0.79, b: 0.76, a: 0.5, drag: 1.5,
    });
  }

  smoke(x, y, z, dark = 0.5, n = 1) {
    for (let i = 0; i < n; i++) {
      const c = 0.75 - dark * 0.6;
      this.emit(x + (Math.random() - 0.5) * 0.6, y, z + (Math.random() - 0.5) * 0.6, {
        vx: (Math.random() - 0.5) * 0.6, vy: 1.5 + Math.random(), vz: (Math.random() - 0.5) * 0.6,
        life: 2 + Math.random() * 1.5, size: 1.2, grow: 1.8, r: c, g: c, b: c, a: 0.55, drag: 0.5,
      });
    }
  }

  fire(x, y, z) {
    this.emit(x + (Math.random() - 0.5), y, z + (Math.random() - 0.5), {
      vy: 2.5 + Math.random() * 2, life: 0.5 + Math.random() * 0.4, size: 1.3, grow: -0.8, r: 1, g: 0.45 + Math.random() * 0.35, b: 0.1, a: 0.9,
    });
  }

  sparks(x, y, z, n = 12) {
    for (let i = 0; i < n; i++) {
      this.emit(x, y, z, {
        vx: (Math.random() - 0.5) * 9, vy: Math.random() * 5, vz: (Math.random() - 0.5) * 9,
        life: 0.35 + Math.random() * 0.3, size: 0.18, r: 1, g: 0.8, b: 0.35, grav: 14,
      });
    }
  }

  splash(x, y, z, n = 40) {
    for (let i = 0; i < n; i++) {
      this.emit(x + (Math.random() - 0.5) * 3, y, z + (Math.random() - 0.5) * 3, {
        vx: (Math.random() - 0.5) * 6, vy: 4 + Math.random() * 7, vz: (Math.random() - 0.5) * 6,
        life: 1.1, size: 0.7, grow: 0.5, r: 0.85, g: 0.93, b: 1, a: 0.85, grav: 14,
      });
    }
  }

  dust(x, y, z, n = 3) {
    for (let i = 0; i < n; i++) {
      this.emit(x + (Math.random() - 0.5), y + 0.2, z + (Math.random() - 0.5), {
        vx: (Math.random() - 0.5), vy: 0.6, vz: (Math.random() - 0.5), life: 1.2, size: 1, grow: 1.5, r: 0.75, g: 0.72, b: 0.66, a: 0.35, drag: 1.5,
      });
    }
  }

  // A blast: a white-hot core, a rolling fireball that boils upward and darkens into a black
  // mushroom of smoke, a ring of dust racing out along the ground, burning debris thrown high and
  // raining down, sparks, and a flash that lights the street. Colours go past 1 so it blooms.
  explosion(x, y, z) {
    const R = Math.random;
    // the core: a few big white-yellow puffs, there and gone
    for (let i = 0; i < 10; i++) {
      this.emit(x + (R() - 0.5) * 1.5, y + 1 + R(), z + (R() - 0.5) * 1.5, {
        vx: (R() - 0.5) * 4, vy: 2 + R() * 3, vz: (R() - 0.5) * 4, life: 0.25 + R() * 0.15, size: 4.5, grow: 9,
        r: 3.5, g: 3, b: 2, r2: 3, g2: 1.2, b2: 0.25, a: 1, drag: 3,
      });
    }
    // the fireball: orange flame rolling out and up, cooling through red to sooty black
    for (let i = 0; i < 90; i++) {
      const a = R() * Math.PI * 2, s = 3 + R() * 9, up = R();
      this.emit(x, y + 1 + up, z, {
        vx: Math.cos(a) * s, vy: 3 + up * 9, vz: Math.sin(a) * s,
        life: 0.9 + R() * 0.9, size: 2.2 + R() * 1.5, grow: 2.6,
        r: 4.2, g: 1.5 + R() * 0.9, b: 0.25, r2: 0.12, g2: 0.1, b2: 0.09, a: 1, drag: 2.4, grav: -3,
      });
    }
    // the mushroom: thick black smoke that keeps climbing and spreading for several seconds
    for (let i = 0; i < 40; i++) {
      this.emit(x + (R() - 0.5) * 3, y + 2 + R() * 3, z + (R() - 0.5) * 3, {
        vx: (R() - 0.5) * 3, vy: 1.2 + R() * 2.2, vz: (R() - 0.5) * 3, life: 4 + R() * 3, size: 3, grow: 1.8,
        r: 0.9, g: 0.4, b: 0.15, r2: 0.13, g2: 0.12, b2: 0.12, a: 0.9, drag: 0.6, grav: -0.15, delay: R() * 0.4, fade: 0.45,
      });
    }
    // the ground ring: dust shoved outward fast and low
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2 + R() * 0.1, s = 14 + R() * 6;
      this.emit(x, y + 0.4, z, {
        vx: Math.cos(a) * s, vy: 0.4, vz: Math.sin(a) * s, life: 1.3 + R() * 0.5, size: 1.6, grow: 3,
        r: 0.62, g: 0.57, b: 0.5, a: 0.5, drag: 3.2,
      });
    }
    // debris: dark chunks and glowing embers thrown high, falling back under gravity
    for (let i = 0; i < 34; i++) {
      const a = R() * Math.PI * 2, s = 4 + R() * 12, ember = i % 3 === 0;
      this.emit(x, y + 1.2, z, {
        vx: Math.cos(a) * s, vy: 7 + R() * 14, vz: Math.sin(a) * s, life: 1.6 + R() * 1.2, size: ember ? 0.22 : 0.3 + R() * 0.25,
        r: ember ? 4 : 0.1, g: ember ? 1.6 : 0.09, b: ember ? 0.3 : 0.08, r2: ember ? 0.6 : 0.1, g2: ember ? 0.1 : 0.09, b2: 0.05,
        a: 1, drag: 0.25, grav: 16, fade: 0.2,
      });
    }
    this.sparks(x, y + 1, z, 60);
    this.flashes.push({ x, y: y + 3, z, t: 0.8, k: 450 });
  }

  skid(x, z, y, h) {
    this.dummy.position.set(x, y + 0.02, z);
    this.dummy.rotation.set(0, h, 0);
    this.dummy.updateMatrix();
    this.marks.setMatrixAt(this.markNext, this.dummy.matrix);
    this.markNext = (this.markNext + 1) % this.markMax;
    this.marks.count = Math.min(this.markMax, this.marks.count + 1);
    this.marks.instanceMatrix.needsUpdate = true;
  }

  update(dt) {
    let n = 0;
    const keep = [];
    for (const p of this.parts) {
      if (p.delay > 0) { p.delay -= dt; keep.push(p); continue; }
      p.age += dt;
      if (p.age >= p.life) continue;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.size = Math.max(0.05, p.size + p.grow * dt);
      keep.push(p);
      const t = p.age / p.life;
      this.pos[n * 3] = p.x; this.pos[n * 3 + 1] = p.y; this.pos[n * 3 + 2] = p.z;
      const c = Math.min(1, t * 2.2); // cool quickly: fire is only fire for the first part of its life
      this.col[n * 4] = p.r + (p.r2 - p.r) * c; this.col[n * 4 + 1] = p.g + (p.g2 - p.g) * c; this.col[n * 4 + 2] = p.b + (p.b2 - p.b) * c;
      this.col[n * 4 + 3] = p.a * (1 - t ** (1 / (p.fade || 1)));
      this.size[n] = p.size;
      n++;
    }
    this.parts = keep;
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    for (const a of ['position', 'color', 'size']) g.attributes[a].needsUpdate = true;
    // brief light for explosions and gunshots (the brightest one wins)
    let best = null;
    for (const f of this.flashes) { f.t -= dt; if (f.t > 0 && (!best || f.t * (f.k ?? 400) > best.t * (best.k ?? 400))) best = f; }
    this.flashes = this.flashes.filter((f) => f.t > 0);
    if (best) { this.light.position.set(best.x, best.y, best.z); this.light.intensity = best.t * (best.k ?? 400); }
    else this.light.intensity = 0;
    // tracers fade out in a few frames
    let k = 0;
    this.tracers = this.tracers.filter((t) => (t.age += dt) < t.life);
    for (const t of this.tracers) {
      const a = 1 - t.age / t.life;
      this.tPos.set([t.x0, t.y0, t.z0, t.x1, t.y1, t.z1], k * 6);
      this.tCol.set([1, 0.93, 0.6, 0.95 * a, 1, 0.75, 0.35, 0.15 * a], k * 8);
      k++;
    }
    const tg = this.tracerLines.geometry;
    tg.setDrawRange(0, k * 2);
    tg.attributes.position.needsUpdate = true;
    tg.attributes.color.needsUpdate = true;
    // foam spreads out and fades
    this.foams = this.foams.filter((f) => (f.age += dt) < f.life);
    let j = 0;
    for (const f of this.foams) {
      const sc = f.size + f.grow * f.age, a = (1 - f.age / f.life) ** 1.5 * 0.3 * f.k;
      this.dummy.position.set(f.x, f.y, f.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(sc, 1, sc);
      this.dummy.updateMatrix();
      this.foamMesh.setMatrixAt(j, this.dummy.matrix);
      this.foamMesh.setColorAt(j, this.fc.setRGB(a, a, a));
      j++;
    }
    this.dummy.scale.set(1, 1, 1);
    this.foamMesh.count = j;
    this.foamMesh.instanceMatrix.needsUpdate = true;
    if (this.foamMesh.instanceColor) this.foamMesh.instanceColor.needsUpdate = true;
  }
}
