// The cars' decal atlas, drawn once on a canvas: number plates (random letters, no real
// format), the TAXI roof sign and the POLICE door lettering. Tile layout: vehicle-shape.js ATLAS.
import * as THREE from 'three';
import { ATLAS } from './vehicle-shape.js';

let atlas = null;

export function carAtlas() {
  if (atlas) return atlas;
  const W = 1024, H = 512, tw = W / ATLAS.cols, th = H / ATLAS.rows;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  // the same plates every load
  let seed = 90127;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const LET = 'ABCDEFGHJKLMNPRSTUVWXYZ', DIG = '0123456789';
  const pick = (set) => set[Math.floor(rnd() * set.length)];
  const at = (k) => [(k % ATLAS.cols) * tw, Math.floor(k / ATLAS.cols) * th];
  // Text squeezed sideways: a tile is stretched wider on the car than it is in the atlas.
  const text = (s, x, y, w, h, squeeze, color, weight = 700) => {
    g.save();
    g.translate(x + w / 2, y + h / 2);
    g.scale(squeeze, 1);
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `${weight} ${Math.round(h * 0.78)}px "Arial Narrow", Arial, sans-serif`;
    g.fillText(s, 0, h * 0.04, w / squeeze);
    g.restore();
  };
  for (let k = 0; k < ATLAS.plates; k++) {
    const [x, y] = at(k);
    // off-white with a dark rim, a dark band on the left, black letters
    g.fillStyle = '#20242a';
    g.fillRect(x, y, tw, th);
    const yellow = k % 5 === 4;
    g.fillStyle = yellow ? '#f0c63c' : '#eef0ec';
    g.fillRect(x + 3, y + 4, tw - 6, th - 8);
    g.fillStyle = '#2b4f9e';
    g.fillRect(x + 3, y + 4, 12, th - 8);
    const plate = `${pick(LET)}${pick(LET)}${pick(DIG)}${pick(DIG)} ${pick(LET)}${pick(LET)}${pick(LET)}`;
    text(plate, x + 16, y + 6, tw - 20, th - 12, 0.42, '#15171a');
  }
  {
    // TAXI: black on warm white, a chequer strip under it
    const [x, y] = at(ATLAS.taxi);
    g.fillStyle = '#fff3c8';
    g.fillRect(x, y, tw, th);
    for (let i = 0; i < 16; i++) {
      g.fillStyle = i % 2 ? '#141414' : '#f2c230';
      g.fillRect(x + i * (tw / 16), y + th - 10, tw / 16, 5);
      g.fillStyle = i % 2 ? '#f2c230' : '#141414';
      g.fillRect(x + i * (tw / 16), y + th - 5, tw / 16, 5);
    }
    text('TAXI', x + 4, y + 2, tw - 8, th - 14, 0.62, '#141414', 900);
  }
  {
    // POLICE across two tiles: dark navy letters on clear (the paint shows through)
    const [x, y] = at(ATLAS.police);
    g.clearRect(x, y, tw * 2, th);
    text('POLICE', x + 4, y + 4, tw * 2 - 8, th - 8, 0.55, '#0d1b3a', 900);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  atlas = t;
  return t;
}
