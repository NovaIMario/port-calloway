// Calloway Head: a green headland off the north-west corner of the city, with CALLOWAY spelt
// out in huge white letters on scaffold legs across its face, outlined in bulbs that light up
// after dark. You see it from the hills and the shore; at sunset it stands black against the sky.
import * as THREE from 'three';
import { Geo } from './geo.js';
import { mulberry32 } from '../util.js';
import { WATER_Y } from '../city.js';

export const HEAD = { x: -660, z: -600, r: 120, h: 70 };

// a 5 x 7 block font, just the letters we need
const FONT = {
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
};

export function hillHeight(x, z) {
  const d = Math.hypot(x - HEAD.x, z - HEAD.z) / HEAD.r;
  if (d >= 1) return WATER_Y - 1;
  const n = Math.sin(x * 0.05) * Math.cos(z * 0.043) * 0.06 + Math.sin(x * 0.13 + z * 0.11) * 0.025;
  return WATER_Y - 1 + (HEAD.h + 1) * (Math.cos(d * Math.PI) * 0.5 + 0.5) ** 1.3 * (1 + n);
}

export function buildLandmark(scene) {
  const r = mulberry32(31);
  // the headland: a grid of heights, grass on top, rock and sand round the waterline
  const N = 64, size = HEAD.r * 2;
  const geo = new THREE.PlaneGeometry(size, size, N, N).rotateX(-Math.PI / 2).translate(HEAD.x, 0, HEAD.z);
  const pos = geo.attributes.position, cols = [];
  const grass = new THREE.Color(0x5f8f45), dry = new THREE.Color(0x8f8a52), rock = new THREE.Color(0x8b8378), sand = new THREE.Color(0xd9c595), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = hillHeight(x, z);
    pos.setY(i, y);
    const above = y - WATER_Y;
    if (above < 3) c.copy(sand);
    else if (above < 9) c.copy(rock).lerp(sand, 0.2 * r());
    else c.copy(grass).lerp(dry, r() * 0.5 + Math.max(0, (above - 40) / 60));
    cols.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  const hill = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  hill.receiveShadow = true;
  scene.add(hill);

  // the letters face the city (towards the origin), across the slope about halfway up
  const word = 'CALLOWAY', cell = 2.6, gap = 3, letterW = 5 * cell;
  const face = Math.atan2(-HEAD.x, -HEAD.z); // heading from the headland towards the city
  const fx = Math.sin(face), fz = Math.cos(face), rx = Math.cos(face), rz = -Math.sin(face);
  const total = word.length * letterW + (word.length - 1) * gap;
  const cx = HEAD.x + fx * HEAD.r * 0.42, cz = HEAD.z + fz * HEAD.r * 0.42;
  const letters = new Geo(), legs = new Geo(), bulbs = new Geo();
  const P = (u, v, w) => [cx + rx * u + fx * w, v, cz + rz * u + fz * w];
  const UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
  [...word].forEach((ch, i) => {
    const u0 = -total / 2 + i * (letterW + gap);
    const ground = hillHeight(...(() => { const p = P(u0 + letterW / 2, 0, 0); return [p[0], p[2]]; })());
    const base = ground + 2.5 + (r() - 0.5) * 0.6, tilt = (r() - 0.5) * 0.04;
    FONT[ch].forEach((row, j) => {
      [...row].forEach((bit, k) => {
        if (bit !== '1') return;
        const u = u0 + k * cell, v = base + (6 - j) * cell + k * tilt;
        // each block of a letter: a thin slab, white face to the city
        const a = P(u, v, 0), b = P(u + cell, v, 0), c2 = P(u + cell, v + cell, 0), d = P(u, v + cell, 0);
        const a2 = P(u, v, -0.5), b2 = P(u + cell, v, -0.5), c3 = P(u + cell, v + cell, -0.5), d2 = P(u, v + cell, -0.5);
        letters.quad(a, b, c2, d, [fx, 0, fz], UV, 0xf6f4ee);
        letters.quad(b2, a2, d2, c3, [-fx, 0, -fz], UV, 0xc9c6bf);
        letters.quad(d, c2, c3, d2, [0, 1, 0], UV, 0xe6e3dc);
        letters.quad(a2, b2, b, a, [0, -1, 0], UV, 0xbab7b0);
        letters.quad(a2, a, d, d2, [-rx, 0, -rz], UV, 0xdedbd4);
        letters.quad(b, b2, c3, c2, [rx, 0, rz], UV, 0xdedbd4);
        // a bulb at each block's corner, on the face
        const q = P(u + cell / 2, v + cell / 2, 0.08);
        bulbs.box(q[0] - 0.14, q[1] - 0.14, q[2] - 0.14, q[0] + 0.14, q[1] + 0.14, q[2] + 0.14, 0xffffff);
      });
    });
    // two scaffold legs behind each letter, down into the hill
    for (const t of [0.2, 0.8]) {
      const p = P(u0 + letterW * t, 0, -1.2), g = hillHeight(p[0], p[2]);
      legs.box(p[0] - 0.2, g - 1, p[2] - 0.2, p[0] + 0.2, base + 7 * cell * 0.9, p[2] + 0.2, 0x55585c);
      const q = P(u0 + letterW * t, 0, -0.6);
      legs.box(Math.min(p[0], q[0]) - 0.1, base + 3, Math.min(p[2], q[2]) - 0.1, Math.max(p[0], q[0]) + 0.1, base + 3.2, Math.max(p[2], q[2]) + 0.1, 0x55585c);
    }
  });
  const lm = new THREE.Mesh(letters.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  lm.castShadow = true;
  const legM = new THREE.Mesh(legs.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff2cc, toneMapped: false });
  const bulbM = new THREE.Mesh(bulbs.build(), bulbMat);
  scene.add(lm, legM, bulbM);
  return {
    update(lit) { bulbMat.color.setRGB(1, 0.95, 0.8).multiplyScalar(0.6 + lit * 3.4); },
  };
}
