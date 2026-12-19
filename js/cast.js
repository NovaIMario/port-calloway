// The people of the story: how each named character looks. Data only, shared by the simulation
// (which places them in the world as people with these fields) and the renderer (which draws
// them). Every field is described in docs/CHARACTERS.md. Colours are 0xRRGGBB.
//
// Body:    fem (true: a woman's build), build (0 slim .. 1 heavy), height (scale, about 0.9..1.1),
//          age (0 young .. 1 old: posture, greyer and thinner hair are up to the look itself)
// Head:    skin, hair, hairStyle, beard (0 none, 1 stubble, 2 full, 3 moustache), glasses
//          (0 none, 1 clear, 2 dark), hat (null or a kind) and hatColor
// Clothes: top (the outer layer: tee, shirt, jacket, hoodie, coat, vest, overalls, dress),
//          shirt (the top's colour), inner (what shows under an open jacket or coat), sleeves,
//          tie (0 or a colour), accent (trim: collar, stripe, badge), bottom (trousers, shorts,
//          skirt), trousers (their colour), shoes

export const CAST = {
  // You. Outfits from the shops replace the clothes; the face and hair stay.
  ash: {
    name: 'Ash', build: 0.45, height: 1.0, age: 0.25,
    skin: 0xc68a5e, hair: 0x1c1512, hairStyle: 'short', beard: 0, glasses: 0, hat: null,
    top: 'jacket', shirt: 0x2a8f8a, inner: 0xe8e4da, sleeves: true, tie: 0, accent: 0xe0703a,
    bottom: 'trousers', trousers: 0x23262e, shoes: 0x2b2118,
  },
  // Auntie Bea: runs Bea's Body & Paint in Old Town. Sixty-odd, sharp, warm, in work overalls.
  bea: {
    name: 'Bea', fem: true, build: 0.6, height: 0.95, age: 0.8,
    skin: 0xe8b996, hair: 0xb9b6b0, hairStyle: 'bun', beard: 0, glasses: 1, hat: null,
    top: 'overalls', shirt: 0x2b4a6b, inner: 0xd9d2c3, sleeves: true, tie: 0, accent: 0xe0703a,
    bottom: 'trousers', trousers: 0x2b4a6b, shoes: 0x3b2a1a,
  },
  // Mo: Bea's apprentice, driver and accountant. Early twenties, quick, a gambler.
  mo: {
    name: 'Mo', build: 0.3, height: 1.03, age: 0.1,
    skin: 0x8a5a3b, hair: 0x111111, hairStyle: 'curly', beard: 1, glasses: 0, hat: 'cap', hatColor: 0x2f6db5,
    top: 'hoodie', shirt: 0xd9773a, inner: 0xeeeeee, sleeves: true, tie: 0, accent: 0xf2efe6,
    bottom: 'trousers', trousers: 0x6b6b6b, shoes: 0xf2f2ef,
  },
  // Halloran: owns the docks and half the police. Big, bearded, long dark coat and a hat.
  halloran: {
    name: 'Halloran', build: 0.85, height: 1.06, age: 0.65,
    skin: 0xf1c8a5, hair: 0x6b6b6b, hairStyle: 'short', beard: 2, glasses: 0, hat: 'trilby', hatColor: 0x2b2f36,
    top: 'coat', shirt: 0x15171c, inner: 0xeeeeee, sleeves: true, tie: 0x6d2e46, accent: 0x2b2f36,
    bottom: 'trousers', trousers: 0x1c1c1c, shoes: 0x111111,
  },
  // Detective Ruiz: the one officer Halloran never bought. Tan raincoat, hair tied back.
  ruiz: {
    name: 'Det. Ruiz', fem: true, build: 0.4, height: 1.0, age: 0.45,
    skin: 0xb57a52, hair: 0x1a1410, hairStyle: 'ponytail', beard: 0, glasses: 0, hat: null,
    top: 'coat', shirt: 0xb0926a, inner: 0x333333, sleeves: true, tie: 0, accent: 0x8a7350,
    bottom: 'trousers', trousers: 0x2b3445, shoes: 0x1c1c1c,
  },
  // Captain Dace: runs the police downtown, on Halloran's payroll. Uniform, cap, moustache.
  dace: {
    name: 'Capt. Dace', build: 0.7, height: 1.04, age: 0.6,
    skin: 0xd9a47c, hair: 0x3b2a1a, hairStyle: 'short', beard: 3, glasses: 0, hat: 'police', hatColor: 0x162236,
    top: 'jacket', shirt: 0x1d3a5c, inner: 0xdde3ea, sleeves: true, tie: 0x162236, accent: 0xd7a43b,
    bottom: 'trousers', trousers: 0x162236, shoes: 0x111111, cop: true,
  },
  // Silas Penrose: night watchman at the Ferry Piers. Tall, gaunt, grey stubble, pea coat, beanie.
  silas: {
    name: 'Silas', build: 0.35, height: 1.08, age: 0.75,
    skin: 0xd9a47c, hair: 0x888888, hairStyle: 'buzz', beard: 1, glasses: 0, hat: 'beanie', hatColor: 0x2b2f36,
    top: 'coat', shirt: 0x2c3a4c, inner: 0x6b6b6b, sleeves: true, tie: 0, accent: 0x1c2533,
    bottom: 'trousers', trousers: 0x2b2f36, shoes: 0x1c1c1c,
  },
  // The Reverend Amos Pike: the harbour chaplain who blesses the fishing boats every spring.
  pike: {
    name: 'Rev. Pike', build: 0.6, height: 0.98, age: 0.7,
    skin: 0x5e3b27, hair: 0x9a9a9a, hairStyle: 'short', beard: 0, glasses: 1, hat: null,
    top: 'jacket', shirt: 0x15171c, inner: 0x15171c, sleeves: true, tie: 0, accent: 0xf4f4f4,
    bottom: 'trousers', trousers: 0x15171c, shoes: 0x111111,
  },
  // Vic Moreau: deals in old harbour curios from a stall by the Ferry Piers. Long hair, waistcoat.
  vic: {
    name: 'Vic Moreau', build: 0.55, height: 0.97, age: 0.5,
    skin: 0xf1c8a5, hair: 0x7a5230, hairStyle: 'long', beard: 2, glasses: 0, hat: null,
    top: 'vest', shirt: 0x5a4a36, inner: 0xd8cfb8, sleeves: true, tie: 0, accent: 0xc9a25a,
    bottom: 'trousers', trousers: 0x3b3b3b, shoes: 0x5a4a36,
  },
  // Lark Dunmore: hosts the late show on Calloway FM. Leather jacket, dark glasses after midnight.
  lark: {
    name: 'Lark Dunmore', build: 0.4, height: 1.0, age: 0.35,
    skin: 0xe8b996, hair: 0xc9a25a, hairStyle: 'long', beard: 0, glasses: 2, hat: null,
    top: 'jacket', shirt: 0x2b2f36, inner: 0xb83a3a, sleeves: true, tie: 0, accent: 0xb83a3a,
    bottom: 'trousers', trousers: 0x1c1c1c, shoes: 0x2b2f36,
  },
  // Kemp: Halloran's fixer and driver. Shaved head, black leather, never in a hurry.
  kemp: {
    name: 'Kemp', build: 0.65, height: 1.02, age: 0.4,
    skin: 0xe8b996, hair: 0x3b2a1a, hairStyle: 'bald', beard: 1, glasses: 0, hat: null,
    top: 'jacket', shirt: 0x15171c, inner: 0x6b6b6b, sleeves: true, tie: 0, accent: 0x15171c,
    bottom: 'trousers', trousers: 0x23262e, shoes: 0x111111,
  },
};

// Halloran's men: work jackets, caps and beanies, picked per man from his number.
const CREW_TOPS = ['jacket', 'jacket', 'hoodie', 'coat'];
const CREW_COLOURS = [0x2b2f36, 0x3b3b3b, 0x4a3b2c, 0x23395b, 0x1c1c1c, 0x5a4a36];
const CREW_HATS = ['beanie', 'cap', null, 'beanie'];
export function crewLook(k) {
  const at = (list, n) => list[(k * 7 + n * 3) % list.length];
  return {
    build: 0.45 + ((k * 37) % 10) / 20, height: 0.97 + ((k * 13) % 9) / 80, age: 0.3,
    top: at(CREW_TOPS, 1), shirt: at(CREW_COLOURS, 2), inner: 0x6b6b6b, sleeves: true,
    hat: at(CREW_HATS, 3), hatColor: at(CREW_COLOURS, 4), beard: (k % 3) === 0 ? 1 : 0,
    bottom: 'trousers', trousers: 0x1c1c1c, gang: true,
  };
}

// Halloran's men in borrowed police uniforms (the convoy in Chain of Custody).
export function fakeCopLook() {
  return { shirt: 0x1d3a5c, trousers: 0x162236, hair: 0x101826, sleeves: true, top: 'jacket', inner: 0xdde3ea, hat: 'police', hatColor: 0x162236, gang: true };
}
