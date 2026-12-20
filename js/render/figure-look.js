// What a person looks like: every look field in docs/CHARACTERS.md filled in (the ones the
// simulation leaves out are picked from the person's seed, so each keeps their look), and the
// colour of every slot of figure-defs.js, as linear RGB for the pose texture.
import * as THREE from 'three';
import { SKIN, SHIRTS, TROUSERS, HAIR } from '../looks.js';
import { S, NS } from './figure-defs.js';

// the fields a look is made from: when one of these changes, the look is made again
export const LOOK_FIELDS = ['skin', 'hair', 'shirt', 'trousers', 'sleeves', 'fem', 'build', 'height', 'age', 'hairStyle',
  'beard', 'glasses', 'hat', 'hatColor', 'top', 'inner', 'tie', 'accent', 'bottom', 'shoes', 'cop', 'seed'];

export const HAIR_STYLES = ['short', 'curly', 'bun', 'ponytail', 'long']; // the ones with a mesh (buzz and bald are colour)
export const HATS = ['cap', 'beanie', 'trilby', 'police'];

// a repeatable number in 0..1 from the seed and a channel
function rnd(seed, k) { const x = Math.sin(seed * 12345.678 + k * 78.233) * 43758.5453; return x - Math.floor(x); }
const pick = (u, list) => list[Math.min(list.length - 1, Math.floor(u * list.length))];
function pickW(u, table) {
  let total = 0;
  for (const e of table) total += e[1];
  let x = u * total;
  for (const e of table) if ((x -= e[1]) < 0) return e[0];
  return table[table.length - 1][0];
}

const MALE_HAIR = [['short', 40], ['buzz', 18], ['curly', 14], ['bald', 8], ['long', 6], ['ponytail', 4], ['bun', 2]];
const OLD_MALE_HAIR = [['short', 40], ['bald', 30], ['buzz', 20], ['curly', 6], ['long', 4]];
const FEM_HAIR = [['long', 34], ['ponytail', 20], ['bun', 14], ['short', 14], ['curly', 16], ['buzz', 2]];
const BEARDS = [[0, 60], [1, 17], [2, 13], [3, 10]];
const HAT_KINDS = [[null, 78], ['cap', 9], ['beanie', 8], ['trilby', 5]];
const HAT_COLOURS = [0x2b2f36, 0x1f2f4f, 0x9c1f24, 0x3b3b3b, 0x4a3b2c, 0x2f6db5, 0x2f5a3a, 0xc9b28a];
const MALE_TOPS = [['tee', 24], ['shirt', 22], ['jacket', 20], ['hoodie', 14], ['coat', 10], ['vest', 5], ['overalls', 5]];
const FEM_TOPS = [['tee', 20], ['shirt', 18], ['jacket', 18], ['dress', 16], ['hoodie', 10], ['coat', 13], ['vest', 5]];
const INNERS = [0xeeeeea, 0xe8e4da, 0xdde3ea, 0x8a8f99, 0xd8cfb8];
const DARK_INNER = 0x2b2f36; // only under a light jacket: on a dark one it reads as a black stripe
const TIES = [0x9c1f24, 0x1f2f4f, 0x2b2f36, 0x6d2e46, 0x2f5a3a, 0xc9a25a];
const ACCENTS = [0xe0703a, 0xf2c230, 0xf2efe6, 0x4ab0b5, 0xb8456a, 0x2b2f36];
const MALE_BOTTOMS = [['trousers', 82], ['shorts', 18]];
const FEM_BOTTOMS = [['trousers', 48], ['skirt', 38], ['shorts', 14]];
const SHOES = [[0x2b2118, 30], [0x15171c, 30], [0x5a4a36, 12], [0xf2f2ef, 14], [0x9c1f24, 4], [0x2f6db5, 5], [0x6b6b6b, 5]];
const IRISES = [0x3b2414, 0x2a1a10, 0x4a6b8a, 0x4f6b3a, 0x6b5030, 0x2a1a10];

// Fill `L` with the whole look of `p` (a person, or a look object for the player).
export function resolveLook(p, L) {
  const s = p.seed ?? 0.5, r = (k) => rnd(s, k);
  L.skin = p.skin ?? pick(r(1), SKIN);
  L.hair = p.hair ?? pick(r(2), HAIR);
  L.shirt = p.shirt ?? pick(r(3), SHIRTS);
  L.trousers = p.trousers ?? pick(r(4), TROUSERS);
  const fem = (L.fem = p.fem ?? r(5) < 0.48);
  L.build = p.build ?? (fem ? 0.15 + 0.6 * r(6) : 0.2 + 0.7 * r(6));
  L.height = p.height ?? (fem ? 0.91 + 0.08 * r(7) : 0.96 + 0.09 * r(7));
  L.age = p.age ?? Math.pow(r(8), 1.4) * 0.95;
  L.hairStyle = p.hairStyle ?? pickW(r(9), fem ? FEM_HAIR : L.age > 0.6 ? OLD_MALE_HAIR : MALE_HAIR);
  L.beard = p.beard ?? (fem ? 0 : pickW(r(10), BEARDS));
  L.glasses = p.glasses ?? pickW(r(11), L.age > 0.55 ? [[0, 5], [1, 4], [2, 1]] : [[0, 8], [1, 1.5], [2, 1]]);
  // no hat field: pick one; hat null: none; a police officer without a hat gets the police cap
  L.hat = p.hat ? p.hat : p.cop ? 'police' : p.hat === null ? null : pickW(r(12), HAT_KINDS);
  L.hatColor = p.hatColor ?? (L.hat === 'police' ? 0x162236 : pick(r(13), HAT_COLOURS));
  L.top = p.top ?? (p.cop ? 'shirt' : pickW(r(14), fem ? FEM_TOPS : MALE_TOPS));
  L.sleeves = p.sleeves ?? r(15) < 0.6;
  const ri = r(16);
  L.inner = p.inner ?? (light(L.shirt) > 0.55 && ri < 0.25 ? DARK_INNER : pick(ri, INNERS));
  const collared = L.top === 'shirt' || L.top === 'jacket' || L.top === 'coat' || L.top === 'vest';
  L.tie = p.tie ?? (p.cop ? 0x15171c : collared && r(17) < 0.22 ? pick(r(18), TIES) : 0);
  L.accent = p.accent ?? (p.cop ? 0xd7a43b : r(19) < 0.25 ? pick(r(20), ACCENTS) : L.shirt);
  L.bottom = L.top === 'dress' ? 'skirt' : p.bottom ?? pickW(r(21), fem ? FEM_BOTTOMS : MALE_BOTTOMS);
  L.shoes = p.shoes ?? pickW(r(22), SHOES);
  L.cop = !!p.cop;
  L.iris = pick(r(23), IRISES);
  L.tights = r(24) < 0.4 ? 0x1c1c22 : 0;
  return L;
}

// colours are mixed as 0xRRGGBB
function mix(a, b, t) {
  const ch = (sh) => Math.round(((a >> sh) & 255) * (1 - t) + ((b >> sh) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
const light = (c) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;

const tmp = new THREE.Color();
const BARE_ARMS = [S.SLEEVE, S.SLEEVE_HEM, S.ARM_UP, S.ARM_LO, S.CUFF, S.ST_UA1, S.ST_UA2, S.ST_FA];
const BARE_CHEST = [S.TOP, S.INNER, S.COLLAR, S.BADGE, S.TIE, S.HOOD];
const BARE_LEGS = [S.THIGH, S.THIGH_LO, S.SHIN, S.ST_TH1, S.ST_TH2, S.ST_SH];
// The colour of every slot, as linear RGB (4 floats a slot) into `out` at `o`.
export function paletteOf(L, out, o = 0) {
  const set = (slot, hex) => { tmp.setHex(hex); const i = o + slot * 4; out[i] = tmp.r; out[i + 1] = tmp.g; out[i + 2] = tmp.b; out[i + 3] = 1; };
  const T = L.top, skin = L.skin, hair = L.hair, top = L.shirt, acc = L.accent;
  const open = T === 'jacket' || T === 'coat' || T === 'vest';
  const longSleeves = L.sleeves || T === 'jacket' || T === 'coat' || T === 'hoodie' || T === 'overalls';
  const sleeve = T === 'vest' ? L.inner : top;              // a waistcoat shows the shirt's sleeves
  const shorts = L.bottom === 'shorts', skirt = L.bottom === 'skirt';
  const legs = skirt && L.tights ? L.tights : skin;
  const stripes = T === 'overalls' || (L.shirt === L.trousers && acc !== L.shirt);
  set(S.SKIN, skin);
  set(S.LIP, mix(skin, 0x8a3a3a, 0.32));
  set(S.EYE, 0xe9e5dc);
  set(S.IRIS, L.iris);
  set(S.BROW, mix(hair, 0x000000, 0.2));
  set(S.SCALP, L.hairStyle === 'bald' ? mix(skin, 0x000000, 0.04) : L.hairStyle === 'buzz' ? mix(skin, hair, 0.62) : hair);
  set(S.JAW, L.beard === 1 ? mix(skin, hair, 0.42) : L.beard === 2 ? mix(skin, hair, 0.75) : skin);
  set(S.MOUTH, 0x2a1414);
  set(S.HAIR, hair);
  set(S.TOP, top);
  set(S.INNER, open ? L.inner : top);
  set(S.COLLAR, T === 'hoodie' || T === 'dress' ? top : acc);
  set(S.BADGE, L.cop ? acc : top);
  set(S.TIE, L.tie || (open ? L.inner : top));
  set(S.HOOD, top);
  set(S.SLEEVE, sleeve);
  set(S.SLEEVE_HEM, longSleeves ? sleeve : T === 'tee' ? acc : sleeve);
  set(S.ARM_UP, longSleeves ? sleeve : skin);
  set(S.ARM_LO, longSleeves ? sleeve : skin);
  set(S.CUFF, !longSleeves ? skin : T === 'jacket' || T === 'hoodie' || T === 'overalls' ? acc : sleeve);
  set(S.BELT, L.cop ? 0x15171c : T === 'overalls' || T === 'dress' ? top : mix(L.trousers, 0x000000, 0.45));
  set(S.BOTTOM, T === 'dress' ? top : L.trousers);
  const thigh = skirt ? legs : L.trousers, thighLo = shorts || skirt ? legs : L.trousers;
  set(S.THIGH, thigh);
  set(S.THIGH_LO, thighLo);
  set(S.SHIN, thighLo);
  set(S.SHOE, L.shoes);
  set(S.SOLE, light(L.shoes) > 0.6 ? 0xf4f4f0 : mix(L.shoes, 0x000000, 0.5));
  set(S.ST_UA1, stripes && longSleeves ? acc : sleeve);
  set(S.ST_UA2, stripes && longSleeves ? acc : longSleeves ? sleeve : skin);
  set(S.ST_FA, stripes && longSleeves ? acc : longSleeves ? sleeve : skin);
  set(S.ST_TH1, stripes && !skirt ? acc : thigh);
  set(S.ST_TH2, stripes && !shorts && !skirt ? acc : thighLo);
  set(S.ST_SH, stripes && !shorts && !skirt ? acc : thighLo);
  const hc = L.hatColor;
  set(S.HAT, hc);
  set(S.HATBAND, L.hat === 'police' ? 0x111318 : L.hat === 'trilby' ? mix(hc, 0x000000, 0.55) : mix(hc, 0xffffff, 0.08));
  set(S.VISOR, L.hat === 'police' ? 0x0b0c0e : mix(hc, 0x000000, 0.18));
  set(S.HATBADGE, 0xd7a43b);
  set(S.GLASS, L.glasses === 2 ? 0x0e1013 : 0x9fb6c6);
  set(S.FRAME, L.glasses === 2 ? 0x17181a : 0x2a2622);
  set(S.SKIRT, T === 'dress' ? top : L.trousers);
  // on the beach: a bare chest over trunks (`bare`), or a swimsuit with bare arms and legs
  // (`swim`); shoes the colour of the skin are bare feet
  if (T === 'bare' || T === 'swim') {
    for (const k of BARE_ARMS) set(k, skin);
    if (T === 'bare') for (const k of BARE_CHEST) set(k, skin);
    else { for (const k of BARE_LEGS) set(k, skin); set(S.COLLAR, top); set(S.BOTTOM, top); set(S.BELT, top); }
  }
  if (L.shoes === skin) set(S.SOLE, mix(skin, 0x000000, 0.2));
  return out;
}

export const PALETTE_FLOATS = NS * 4;
