// Neon: glowing tubes on the nightlife streets (the Strand, the market, Old Town, downtown),
// blade signs hanging off walls, a neon frame around every shop sign, and the coloured glow they
// throw on the pavement. All of it is a handful of merged meshes; at night the colours are pushed
// past 1.0 so the bloom pass in post.js makes them glow, by day the tubes are just coloured glass.
import * as THREE from 'three';
import { Geo } from './geo.js';
import { mulberry32 } from '../util.js';
import { CURB } from '../city.js';

const NEON = [0xff2d95, 0x2de2ff, 0xb44dff, 0xff8a1f, 0x39ff88, 0xff3b3b, 0xfff04d, 0x4d7cff];
const WORDS = ['BAR', 'HOTEL', 'CLUB', 'DINER', 'LIVE', 'OPEN', 'MOTEL', 'DANCE', 'TACOS', 'PIZZA', 'CAFE', 'LOUNGE', 'JAZZ', 'POOL', 'GRILL', 'ROOMS'];
// how much neon each district gets: the share of buildings with tubes, and with a blade sign
const SHARE = { strand: [0.75, 0.35], market: [0.55, 0.5], oldtown: [0.3, 0.4], downtown: [0.35, 0.05], eastbank: [0.15, 0.15], midtown: [0.12, 0.08] };
const UV = [[0, 0], [1, 0], [1, 1], [0, 1]];

// One texture holding every word, written top to bottom, a column per word.
function wordAtlas() {
  const cw = 64, ch = 384, c = document.createElement('canvas');
  c.width = cw * WORDS.length; c.height = ch;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  WORDS.forEach((w, i) => {
    const step = Math.min(64, (ch - 24) / w.length);
    g.font = `bold ${Math.floor(step * 0.82)}px "Trebuchet MS", Arial, sans-serif`;
    [...w].forEach((ch2, k) => g.fillText(ch2, i * cw + cw / 2, 12 + step * (k + 0.5) + (ch - 24 - step * w.length) / 2));
    g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(i * cw + 5, 5, cw - 10, ch - 10);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.45, 'rgba(255,255,255,0.35)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// A thin tube from a to b (both [x, y, z]), as a square-section box.
function tube(g, a, b, r, color) {
  const x0 = Math.min(a[0], b[0]) - r, x1 = Math.max(a[0], b[0]) + r;
  const y0 = Math.min(a[1], b[1]) - r, y1 = Math.max(a[1], b[1]) + r;
  const z0 = Math.min(a[2], b[2]) - r, z1 = Math.max(a[2], b[2]) + r;
  g.box(x0, y0, z0, x1, y1, z1, color, { bottom: true });
}

export function buildNeon(city, scene) {
  const r = mulberry32(4242);
  const tubes = new Geo(), blades = new Geo(), bladeBack = new Geo(), glow = new Geo();
  const regionOf = (x, z) => city.regions.find((g) => x >= g.x0 && x <= g.x1 && z >= g.z0 && z <= g.z1);
  const col = new THREE.Color();
  const pool = (x, z, size, hex, k = 1) => {
    col.setHex(hex).multiplyScalar(k);
    const y = CURB + 0.04, s = size / 2;
    glow.quad([x - s, y, z + s], [x + s, y, z + s], [x + s, y, z - s], [x - s, y, z - s], [0, 1, 0], UV, col);
  };

  for (const b of city.buildings) {
    if (b.style === 'house') continue;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const reg = regionOf(cx, cz);
    const share = SHARE[reg?.district];
    if (!share) continue;
    const t = b.tiers[0];
    // Tubes: a band along the top of the first tier, and one at first-floor height, on every side.
    if (r() < share[0]) {
      const hex = NEON[Math.floor(r() * NEON.length)], hex2 = NEON[Math.floor(r() * NEON.length)];
      const o = 0.12, yTop = t.y1 - 0.5, yLow = Math.min(t.y1 - 1, 4.2 + r() * 1.5);
      const corners = [[t.x0 - o, t.z0 - o], [t.x1 + o, t.z0 - o], [t.x1 + o, t.z1 + o], [t.x0 - o, t.z1 + o]];
      for (let k = 0; k < 4; k++) {
        const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 4];
        if (t.y1 < 60) tube(tubes, [ax, yTop, az], [bx, yTop, bz], 0.07, hex);
        tube(tubes, [ax, yLow, az], [bx, yLow, bz], 0.06, hex2);
        // the low band lights the pavement under it
        const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 7));
        for (let i = 0; i < n; i++) {
          const f = (i + 0.5) / n, px = ax + (bx - ax) * f, pz = az + (bz - az) * f;
          const ox = Math.sign(px - cx) * (Math.abs(bx - ax) < 0.5 ? 2 : 0), oz = Math.sign(pz - cz) * (Math.abs(bz - az) < 0.5 ? 2 : 0);
          pool(px + ox, pz + oz, 7, hex2, 0.55);
        }
      }
      // hotels and the Strand: vertical tubes up the corners, the seaside-deco look
      if ((reg.district === 'strand' || b.style === 'hotel') && t.y1 < 70) {
        for (const [x, z] of corners) tube(tubes, [x, 1.2, z], [x, yTop, z], 0.08, hex);
      }
    }
    // A blade sign: a tall narrow box sticking out of the wall, a word on both faces.
    if (r() < share[1] && t.y1 > 9) {
      const side = Math.floor(r() * 4), w = WORDS.length, word = Math.floor(r() * w);
      const hex = NEON[Math.floor(r() * NEON.length)];
      const H = Math.min(7, t.y1 - 4), y0 = 3.6, d = 1.3, th = 0.22;
      const u0 = word / w, u1 = (word + 1) / w;
      const front = [[u0, 0], [u1, 0], [u1, 1], [u0, 1]];
      let x, z, along; // the sign stands out from the wall at (x, z); `along` = the wall runs along x
      if (side === 0) { x = b.x0 + 2 + r() * Math.max(0, b.x1 - b.x0 - 4); z = b.z0; along = true; }
      else if (side === 1) { x = b.x0 + 2 + r() * Math.max(0, b.x1 - b.x0 - 4); z = b.z1; along = true; }
      else if (side === 2) { z = b.z0 + 2 + r() * Math.max(0, b.z1 - b.z0 - 4); x = b.x0; along = false; }
      else { z = b.z0 + 2 + r() * Math.max(0, b.z1 - b.z0 - 4); x = b.x1; along = false; }
      const out = side === 0 || side === 2 ? -1 : 1;
      const y1 = y0 + H;
      col.setHex(hex);
      if (along) {
        const z0 = z, z1 = z + out * d, xa = x - th / 2, xb = x + th / 2;
        // the two faces, each reading top to bottom (UVs flipped so the letters aren't mirrored)
        blades.quad([xb, y0, Math.min(z0, z1)], [xb, y0, Math.max(z0, z1)], [xb, y1, Math.max(z0, z1)], [xb, y1, Math.min(z0, z1)], [1, 0, 0], out > 0 ? front : front.map(([u, v]) => [u0 + u1 - u, v]), col);
        blades.quad([xa, y0, Math.max(z0, z1)], [xa, y0, Math.min(z0, z1)], [xa, y1, Math.min(z0, z1)], [xa, y1, Math.max(z0, z1)], [-1, 0, 0], out > 0 ? front : front.map(([u, v]) => [u0 + u1 - u, v]), col);
        bladeBack.box(xa + 0.01, y0 - 0.1, Math.min(z0, z1), xb - 0.01, y1 + 0.1, Math.max(z0, z1), 0x16161c, { bottom: true });
        tube(tubes, [x, y0 - 0.15, z1], [x, y1 + 0.15, z1], 0.06, hex);
        pool(x, z + out * 2.5, 9, hex, 0.8);
      } else {
        const x0 = x, x1 = x + out * d, za = z - th / 2, zb = z + th / 2;
        blades.quad([Math.max(x0, x1), y0, zb], [Math.min(x0, x1), y0, zb], [Math.min(x0, x1), y1, zb], [Math.max(x0, x1), y1, zb], [0, 0, 1], out > 0 ? front.map(([u, v]) => [u0 + u1 - u, v]) : front, col);
        blades.quad([Math.min(x0, x1), y0, za], [Math.max(x0, x1), y0, za], [Math.max(x0, x1), y1, za], [Math.min(x0, x1), y1, za], [0, 0, -1], out > 0 ? front.map(([u, v]) => [u0 + u1 - u, v]) : front, col);
        bladeBack.box(Math.min(x0, x1), y0 - 0.1, za + 0.01, Math.max(x0, x1), y1 + 0.1, zb - 0.01, 0x16161c, { bottom: true });
        tube(tubes, [x1, y0 - 0.15, z], [x1, y1 + 0.15, z], 0.06, hex);
        pool(x + out * 2.5, z, 9, hex, 0.8);
      }
    }
  }

  // Every low sign (the shop fronts) gets a neon frame, in a colour that suits its lettering.
  for (const s of city.signs) {
    if (s.y > 12) continue;
    const hw = s.w / 2 + 0.12, hh = s.w / 16 + 0.12, c = Math.cos(s.h), sn = Math.sin(s.h);
    const P = (u, v) => [s.x + c * u, s.y + v, s.z - sn * u];
    const hex = NEON[Math.floor(r() * NEON.length)];
    const pts = [P(-hw, -hh), P(hw, -hh), P(hw, hh), P(-hw, hh)];
    for (let k = 0; k < 4; k++) tube(tubes, pts[k], pts[(k + 1) % 4], 0.05, hex);
    pool(s.x + sn * 2.2, s.z + c * 2.2, Math.min(12, s.w + 3), hex, 0.6);
  }

  const tubeMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const bladeMat = new THREE.MeshBasicMaterial({ vertexColors: true, map: wordAtlas(), toneMapped: false });
  const backMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, map: glowTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const meshes = [];
  for (const [g, m] of [[tubes, tubeMat], [blades, bladeMat], [bladeBack, backMat], [glow, glowMat]]) {
    if (!g.count) continue;
    const mesh = new THREE.Mesh(g.build(), m);
    if (m === backMat) mesh.castShadow = true;
    if (m === glowMat) mesh.renderOrder = 1;
    scene.add(mesh);
    meshes.push(mesh);
  }
  let shown = -1;
  return {
    meshes,
    // lit: 0 by day .. 1 at night (the same value that lights the windows)
    update(lit, t, wet = 0) {
      // a slow breathe and, now and then, a flicker, as real tubes do
      const flick = Math.sin(t * 37) > 0.995 ? 0.6 : 1;
      const k = Math.round((0.55 + lit * 2.6 * (0.94 + 0.06 * Math.sin(t * 2.1)) * flick) * 100) / 100 + Math.round(wet * 20) / 1000;
      if (k === shown) return;
      shown = k;
      tubeMat.color.setScalar(k);
      bladeMat.color.setScalar(0.45 + lit * 1.9);
      glowMat.opacity = lit * (0.75 + 0.6 * wet); // wet pavement mirrors the neon
    },
  };
}
