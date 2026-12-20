// Calloway Beach: striped umbrellas, towels and loungers, lifeguard towers and a volleyball net
// (from city.beach), and the sea meeting the sand: a band of turquoise shallows and a line of
// surf that washes in and out.
import * as THREE from 'three';
import { Geo } from './geo.js';
import { CURB, LAND, WATER_Y } from '../city.js';

const COLORS = [0xe63946, 0xf4a261, 0x2a9d8f, 0x457b9d, 0xffb703, 0xe76f51, 0x8338ec, 0x06d6a0];
const UV = [[0, 0], [1, 0], [1, 1], [0, 1]];

// Turn local (u along, v up, w across) into world for a prop at (x, z) facing h.
const at = (x, y, z, h) => (u, v, w) => [x + Math.cos(h) * u + Math.sin(h) * w, y + v, z - Math.sin(h) * u + Math.cos(h) * w];

function umbrella(g, b) {
  const y = CURB, top = 2.5, R = 1.7, segs = 8, P = at(b.x, y, b.z, b.h);
  g.box(b.x - 0.04, y, b.z - 0.04, b.x + 0.04, y + top + 0.1, b.z + 0.04, 0xdddddd);
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
    const c = i % 2 ? 0xf8f8f2 : COLORS[b.c];
    const p0 = [b.x + Math.cos(a0) * R, y + top - 0.55, b.z + Math.sin(a0) * R];
    const p1 = [b.x + Math.cos(a1) * R, y + top - 0.55, b.z + Math.sin(a1) * R];
    g.tri([b.x, y + top, b.z], p1, p0, [0, 1, 0], UV, c);
    g.tri([b.x, y + top - 0.02, b.z], p0, p1, [0, -1, 0], UV, c);
  }
  towel(g, { ...b, x: b.x + Math.sin(b.h) * 1.2, z: b.z + Math.cos(b.h) * 1.2 }, P);
}

function towel(g, b) {
  const y = CURB + 0.03, Q = at(b.x, y, b.z, b.h);
  const c = COLORS[(b.c + 3) % COLORS.length];
  g.quad(Q(-0.45, 0, -0.95), Q(0.45, 0, -0.95), Q(0.45, 0, 0.95), Q(-0.45, 0, 0.95), [0, 1, 0], UV, c);
  // a pale stripe across one end
  g.quad(Q(-0.45, 0.005, 0.55), Q(0.45, 0.005, 0.55), Q(0.45, 0.005, 0.7), Q(-0.45, 0.005, 0.7), [0, 1, 0], UV, 0xf8f8f2);
  if (b.lounger) {
    const L = at(b.x + Math.cos(b.h) * 1.3, CURB, b.z - Math.sin(b.h) * 1.3, b.h);
    // the seat, turned with the towel (people lie on it: beachlife.js)
    const c = Math.cos(b.h), sn = Math.sin(b.h), U = [c, 0, -sn], Wd = [sn, 0, c];
    const lo = 0.3, hi = 0.38;
    g.quad(L(-0.35, hi, -1), L(0.35, hi, -1), L(0.35, hi, 0.5), L(-0.35, hi, 0.5), [0, 1, 0], UV, 0xf4f4f0);
    g.quad(L(-0.35, lo, 0.5), L(0.35, lo, 0.5), L(0.35, lo, -1), L(-0.35, lo, -1), [0, -1, 0], UV, 0xe4e4e0);
    g.quad(L(0.35, lo, -1), L(0.35, lo, 0.5), L(0.35, hi, 0.5), L(0.35, hi, -1), U, UV, 0xf4f4f0);
    g.quad(L(-0.35, lo, 0.5), L(-0.35, lo, -1), L(-0.35, hi, -1), L(-0.35, hi, 0.5), [-U[0], 0, -U[2]], UV, 0xf4f4f0);
    g.quad(L(-0.35, lo, -1), L(0.35, lo, -1), L(0.35, hi, -1), L(-0.35, hi, -1), [-Wd[0], 0, -Wd[2]], UV, 0xf4f4f0);
    // the back rest, tilted up
    const b0 = L(-0.35, 0.38, 0.5), b1 = L(0.35, 0.38, 0.5), b2 = L(0.35, 1.0, 1.0), b3 = L(-0.35, 1.0, 1.0);
    g.quad(b0, b1, b2, b3, [0, 0.6, -0.8], UV, 0xf4f4f0);
    g.quad(b1, b0, b3, b2, [0, -0.6, 0.8], UV, 0xe4e4e0);
  }
}

function tower(g, b) {
  const y = CURB, x = b.x, z = b.z;
  for (const [dx, dz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) g.box(x + dx - 0.1, y, z + dz - 0.1, x + dx + 0.1, y + 2.2, z + dz + 0.1, 0xf2efe6);
  g.box(x - 1.3, y + 2.2, z - 1.3, x + 1.3, y + 2.35, z + 1.3, 0xf2efe6, { bottom: true });
  g.box(x - 1.15, y + 2.35, z - 1.15, x + 1.15, y + 3.6, z + 1.15, 0xe63946, { bottom: true });
  g.box(x - 1.4, y + 3.6, z - 1.4, x + 1.4, y + 3.8, z + 1.4, 0xf2efe6, { bottom: true });
  // the ramp down to the sand, on the land side
  g.quad([x - 1.3, y + 2.25, z - 0.4], [x - 1.3, y + 2.25, z + 0.4], [x - 3.8, y, z + 0.4], [x - 3.8, y, z - 0.4], [-0.7, 0.7, 0], UV, 0xd8d2c4);
}

function net(g, b) {
  const y = CURB, x = b.x, z = b.z;
  for (const dx of [-4.5, 4.5]) g.box(x + dx - 0.06, y, z - 0.06, x + dx + 0.06, y + 2.45, z + 0.06, 0xcccccc);
  g.quad([x - 4.5, y + 1.6, z], [x + 4.5, y + 1.6, z], [x + 4.5, y + 2.4, z], [x - 4.5, y + 2.4, z], [0, 0, 1], UV, 0xf8f8f8);
  g.quad([x + 4.5, y + 1.6, z], [x - 4.5, y + 1.6, z], [x - 4.5, y + 2.4, z], [x + 4.5, y + 2.4, z], [0, 0, -1], UV, 0xf8f8f8);
}

function gradientTexture(stops) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 4;
  const g = c.getContext('2d'), grd = g.createLinearGradient(0, 0, 256, 0);
  for (const [k, col] of stops) grd.addColorStop(k, col);
  g.fillStyle = grd; g.fillRect(0, 0, 256, 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function foamTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 256);
  // broken white streaks
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * 64, y = Math.random() * 256, w = 2 + Math.random() * 10;
    g.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.6})`;
    g.fillRect(x, y, w, 1 + Math.random() * 6);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function buildBeach(city, scene) {
  const g = new Geo();
  for (const b of city.beach || []) {
    if (b.kind === 'umbrella') umbrella(g, b);
    else if (b.kind === 'towel') towel(g, b);
    else if (b.kind === 'tower') tower(g, b);
    else if (b.kind === 'net') net(g, b);
  }
  const props = new THREE.Mesh(g.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  props.castShadow = props.receiveShadow = true;
  scene.add(props);

  // the shallows: a turquoise band over the water that fades out to sea
  const len = LAND.z1 - LAND.z0, X = LAND.x1;
  const shallow = new THREE.Mesh(new THREE.PlaneGeometry(46, len).rotateX(-Math.PI / 2).translate(X + 23, WATER_Y + 0.03, (LAND.z0 + LAND.z1) / 2),
    new THREE.MeshBasicMaterial({ map: gradientTexture([[0, 'rgba(120,235,220,0.85)'], [0.35, 'rgba(60,200,210,0.45)'], [1, 'rgba(30,140,190,0)']]), transparent: true, depthWrite: false }));
  shallow.renderOrder = 1;
  scene.add(shallow);
  // wet sand: a darker strip just above the waterline
  const wet = new THREE.Mesh(new THREE.PlaneGeometry(5, len).rotateX(-Math.PI / 2).translate(X - 2.5, CURB + 0.02, (LAND.z0 + LAND.z1) / 2),
    new THREE.MeshLambertMaterial({ map: gradientTexture([[0, 'rgba(150,120,80,0)'], [1, 'rgba(150,120,80,0.55)']]), transparent: true, depthWrite: false }));
  scene.add(wet);
  // surf: a foamy strip at the waterline that slides in and out and drifts along the shore
  const ft = foamTexture();
  ft.repeat.set(1, len / 14);
  const surfMat = new THREE.MeshBasicMaterial({ map: ft, transparent: true, depthWrite: false, opacity: 0.8 });
  const surf = new THREE.Mesh(new THREE.PlaneGeometry(4, len).rotateX(-Math.PI / 2).translate(0, 0, (LAND.z0 + LAND.z1) / 2), surfMat);
  surf.renderOrder = 2;
  scene.add(surf);
  return {
    update(t, lit = 0) {
      const wave = Math.sin(t * 0.7);
      surf.position.set(X + 1.5 + wave * 1.6, WATER_Y + 0.06 + Math.max(0, -wave) * 0.02, 0);
      surfMat.opacity = 0.55 + 0.35 * Math.max(0, Math.sin(t * 0.7 + 1.2));
      ft.offset.y = t * 0.02;
      shallow.material.color.setScalar(1 - lit * 0.75);
      surfMat.color.setScalar(1 - lit * 0.6);
    },
  };
}
