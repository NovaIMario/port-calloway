// What the story puts in the world: a sheet over a body, police tape, numbered evidence markers,
// a market stall, a broken window, and fires (the garage, Halloran's helicopter).
import * as THREE from 'three';

function markerTexture(n) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#f2c230'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#111'; g.font = 'bold 44px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(n), 32, 35);
  return new THREE.CanvasTexture(c);
}

function tapeTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 16;
  const g = c.getContext('2d');
  g.fillStyle = '#f2c230'; g.fillRect(0, 0, 256, 16);
  g.fillStyle = '#111'; g.font = 'bold 11px system-ui, sans-serif'; g.textBaseline = 'middle';
  for (let x = 4; x < 256; x += 128) g.fillText('POLICE LINE · DO NOT CROSS', x, 8.5);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export class StoryView {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.key = '';
    this.mats = {
      sheet: new THREE.MeshStandardMaterial({ color: 0xe9e6df, roughness: 0.95 }),
      post: new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.6 }),
      tape: new THREE.MeshBasicMaterial({ map: tapeTexture(), side: THREE.DoubleSide }),
      wood: new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 }),
      awning: new THREE.MeshStandardMaterial({ color: 0x2f6a86, roughness: 0.8 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x0b0f14, roughness: 0.2, metalness: 0.3 }),
      shard: new THREE.MeshStandardMaterial({ color: 0x9fc6d8, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.6, side: THREE.DoubleSide }),
      curio: new THREE.MeshStandardMaterial({ color: 0xb08d3c, roughness: 0.4, metalness: 0.7 }),
    };
    this.box = new THREE.BoxGeometry(1, 1, 1);
    this.light = new THREE.PointLight(0xff7a30, 0, 26, 1.6);
    scene.add(this.light);
    this.markerTex = {};
  }

  mesh(geo, mat, x, y, z, sx, sy, sz, ry = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.y = ry;
    m.castShadow = m.receiveShadow = true;
    this.group.add(m);
    return m;
  }

  build(props) {
    for (const c of [...this.group.children]) { this.group.remove(c); if (c.material?.map && c.userData.own) c.material.dispose(); }
    let markers = 0;
    for (const p of props) {
      const y = p.y + (p.h ?? 0), M = this.mats;
      if (p.kind === 'sheet') {
        // a body under a sheet: a long low shape, a little higher at the head end
        this.mesh(this.box, M.sheet, p.x, y + 0.12, p.z, 0.75, 0.24, 1.85);
        this.mesh(this.box, M.sheet, p.x, y + 0.2, p.z - 0.7, 0.55, 0.2, 0.4);
      } else if (p.kind === 'tape') {
        const [x1, z1] = p.to, dx = x1 - p.x, dz = z1 - p.z, len = Math.hypot(dx, dz), ry = Math.atan2(dx, dz);
        for (const [px, pz] of [[p.x, p.z], [x1, z1]]) this.mesh(this.box, M.post, px, y + 0.5, pz, 0.06, 1, 0.06);
        const geo = new THREE.PlaneGeometry(len, 0.08);
        const mat = M.tape.clone(); mat.map = M.tape.map.clone(); mat.map.needsUpdate = true; mat.map.repeat.set(len / 6, 1);
        const t = new THREE.Mesh(geo, mat);
        t.userData.own = true;
        t.position.set((p.x + x1) / 2, y + 0.92, (p.z + z1) / 2); t.rotation.y = ry - Math.PI / 2;
        this.group.add(t);
      } else if (p.kind === 'marker') {
        // numbered yellow evidence tents
        for (let k = 0; k < (p.n ?? 1); k++) {
          const n = ++markers;
          const tex = (this.markerTex[n] ||= markerTexture(n));
          const m = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.22, 3), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
          m.position.set(p.x + k * 0.9, y + 0.11, p.z + (k % 2) * 0.5);
          m.rotation.y = k * 0.7;
          this.group.add(m);
        }
      } else if (p.kind === 'stall') {
        // Vic's curio stall: a trestle table under an awning, with brass on it
        const ry = p.ry ?? 0;
        this.mesh(this.box, M.wood, p.x, y + 0.85, p.z, 2.4, 0.08, 1);
        for (const [ox, oz] of [[-1.1, -0.42], [1.1, -0.42], [-1.1, 0.42], [1.1, 0.42]]) this.mesh(this.box, M.wood, p.x + ox, y + 0.42, p.z + oz, 0.07, 0.84, 0.07);
        for (const ox of [-1.15, 1.15]) for (const oz of [-0.48, 0.48]) this.mesh(this.box, M.post, p.x + ox, y + 1.1, p.z + oz, 0.05, 2.2, 0.05);
        this.mesh(this.box, M.awning, p.x, y + 2.25, p.z, 2.6, 0.06, 1.3, ry);
        for (let k = 0; k < 7; k++) this.mesh(this.box, M.curio, p.x - 0.9 + k * 0.3, y + 0.95, p.z + ((k * 37) % 5) * 0.08 - 0.15, 0.14, 0.12 + (k % 3) * 0.05, 0.14);
      } else if (p.kind === 'window') {
        // a ground-floor window, smashed from outside
        this.mesh(this.box, M.glass, p.x, y + 1.5, p.z, 1.6, 1.3, 0.05);
        for (let k = 0; k < 6; k++) {
          const s = this.mesh(new THREE.PlaneGeometry(0.35, 0.5), M.shard, p.x - 0.6 + k * 0.24, y + 0.05 + (k % 2) * 0.01, p.z + 0.3 + (k % 3) * 0.25, 1, 1, 1, k);
          s.rotation.x = -Math.PI / 2;
        }
      }
    }
  }

  update(d, fx, t) {
    const key = d.props.map((p) => `${p.set}:${p.kind}:${p.x}:${p.z}`).join('|');
    if (key !== this.key) { this.key = key; this.build(d.props); }
    // fires: flames and smoke, and the nearest one lights the ground
    let lit = null;
    for (const f of d.fires) {
      const n = Math.ceil(f.r * 0.8);
      for (let k = 0; k < n; k++) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * f.r * 0.7;
        fx.fire(f.x + Math.cos(a) * r, f.y + 0.2, f.z + Math.sin(a) * r);
      }
      if (Math.random() < 0.3) fx.smoke?.(f.x, f.y + 2.5, f.z);
      lit ||= f;
    }
    if (lit) {
      this.light.position.set(lit.x, lit.y + 2.2, lit.z);
      this.light.intensity = 30 + Math.sin(t * 17) * 6 + Math.sin(t * 7.3) * 5;
    } else this.light.intensity = 0;
  }
}
