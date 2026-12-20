// Street clutter (city.clutter): benches, bins, hydrants, newspaper boxes and bus shelters, all
// merged into one mesh, plus the shelters' glass and their lit ad panels (which glow at night).
import * as THREE from 'three';
import { Geo } from './geo.js';
import { CURB } from '../city.js';

const NEWS = [0x1d4e89, 0xc0392b, 0xf2c230, 0x2e8b57];
const UV = [[0, 0], [1, 0], [1, 1], [0, 1]];

// a box in the item's own frame: u across (right), w forward (away from the road), v up
function lbox(g, it, u0, v0, w0, u1, v1, w1, color) {
  const c = Math.cos(it.h), s = Math.sin(it.h);
  const P = (u, v, w) => [it.x + c * u + s * w, CURB + v, it.z - s * u + c * w];
  const pts = [P(u0, v0, w0), P(u1, v0, w0), P(u1, v0, w1), P(u0, v0, w1), P(u0, v1, w0), P(u1, v1, w0), P(u1, v1, w1), P(u0, v1, w1)];
  const n = (u, v, w) => [c * u + s * w, v, -s * u + c * w];
  g.quad(pts[4], pts[5], pts[6], pts[7], [0, 1, 0], UV, color);
  g.quad(pts[0], pts[1], pts[5], pts[4], n(0, 0, -1), UV, color);
  g.quad(pts[2], pts[3], pts[7], pts[6], n(0, 0, 1), UV, color);
  g.quad(pts[3], pts[0], pts[4], pts[7], n(-1, 0, 0), UV, color);
  g.quad(pts[1], pts[2], pts[6], pts[5], n(1, 0, 0), UV, color);
}

export function buildClutter(city, scene) {
  const g = new Geo(), glass = new Geo(), ads = new Geo();
  let k = 0;
  for (const it of city.clutter || []) {
    k++;
    switch (it.kind) {
      case 'bin':
        lbox(g, it, -0.28, 0, -0.28, 0.28, 0.85, 0.28, 0x2f4f3f);
        lbox(g, it, -0.31, 0.85, -0.31, 0.31, 0.95, 0.31, 0x24382d);
        break;
      case 'hydrant':
        lbox(g, it, -0.14, 0, -0.14, 0.14, 0.62, 0.14, 0xc0392b);
        lbox(g, it, -0.2, 0.62, -0.2, 0.2, 0.72, 0.2, 0xa83226);
        lbox(g, it, -0.22, 0.38, -0.06, 0.22, 0.48, 0.06, 0xa83226);
        break;
      case 'news':
        lbox(g, it, -0.25, 0, -0.22, 0.25, 0.95, 0.22, NEWS[k % NEWS.length]);
        lbox(g, it, -0.2, 0.55, -0.23, 0.2, 0.85, -0.22, 0xe8e6df);
        break;
      case 'bench':
        // seat, back and two legs, the sitter facing the road
        lbox(g, it, -0.9, 0.42, -0.2, 0.9, 0.48, 0.25, 0x8a5a36);
        lbox(g, it, -0.9, 0.5, 0.22, 0.9, 0.9, 0.28, 0x8a5a36);
        for (const u of [-0.8, 0.8]) lbox(g, it, u - 0.04, 0, -0.18, u + 0.04, 0.9, 0.26, 0x2b2d30);
        break;
      case 'shelter': {
        // roof, back posts, a bench, glass back and sides, and a lit ad panel at one end
        lbox(g, it, -1.6, 2.35, -0.75, 1.6, 2.45, 0.75, 0x3a3d42);
        for (const u of [-1.5, 1.5]) lbox(g, it, u - 0.05, 0, 0.6, u + 0.05, 2.35, 0.7, 0x3a3d42);
        lbox(g, it, -1.1, 0.45, 0.25, 1.1, 0.5, 0.6, 0x9aa0a6);
        lbox(glass, it, -1.45, 0.15, 0.64, 1.45, 2.3, 0.66, 0x9fd3e6);
        lbox(glass, it, -1.55, 0.15, -0.6, -1.53, 2.3, 0.6, 0x9fd3e6);
        lbox(ads, it, 1.5, 0.3, -0.55, 1.56, 2.1, 0.55, [0xf72585, 0x4cc9f0, 0xffbe0b, 0x80ed99][k % 4]);
        break;
      }
    }
  }
  const out = [];
  const solid = new THREE.Mesh(g.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  solid.castShadow = solid.receiveShadow = true;
  out.push(solid);
  if (glass.count) out.push(new THREE.Mesh(glass.build(), new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.2, depthWrite: false })));
  const adMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  if (ads.count) out.push(new THREE.Mesh(ads.build(), adMat));
  for (const m of out) scene.add(m);
  return { update(lit) { adMat.color.setScalar(0.8 + lit * 1.8); } };
}
