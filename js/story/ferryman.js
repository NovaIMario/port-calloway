// The Ferryman: a side story for Detective Ruiz, played at night. Old men connected with the
// sinking of the Calloway Belle in 1971 are turning up dead on the waterfront, each holding an
// old ferry token: the fare for the crossing. Ash finds the clues; the case board (storyui.js)
// asks who did it. The killer is Silas Penrose, the night watchman Ash meets in the first scene
// of the game. Nothing in it is shown: a sheet, some tape, the evidence markers.

// What each clue says on the case board (the examine text is what Ash sees on the spot).
export const CLUES = {
  token: 'Brass ferry tokens, one in each dead man\'s hand: "Port Calloway Ferry Co. One crossing." The ferry stopped running in 1971.',
  boots: 'Heavy hobnailed work boots: prints down the water steps under the ferry pier.',
  stub: 'A soaked ticket stub from the Calloway Belle\'s last crossing, 14 March 1971, with "PAID" written across it.',
  paint: 'Flecks of Calloway Blue, the ferry company\'s old marine paint, on the canal railing where Ruane went in.',
  receipt: 'In Ruane\'s coat: a receipt from Moreau\'s Curios, on the Ferry Market.',
  initials: 'Vic Moreau sold a jar of forty ferry tokens last winter, for cash. The buyer signed his book "S.P."',
  vicalibi: 'Vic was at his sister\'s in Westgate on both nights. She says so, at length.',
  letter: 'The Ferryman\'s letter to Calloway FM: "Nine fares are owed. I am collecting." Only the first letter is real.',
  postmark: 'The real letter was posted at the Ferry Piers.',
  larkalibi: 'Lark Dunmore was on air, live, the night Ruane died.',
  wreck: 'The Calloway Belle sank on 14 March 1971; nine people drowned. Pell, Ruane and Owen Garrow signed her seaworthy.',
  shoes: 'Rev. Pike was on the water laying a wreath, in his Sunday shoes and a lifejacket.',
  found: 'Silas Penrose, the night watchman at the Ferry Piers, found Pell\'s body.',
};

// The case board: the suspects, and what Ruiz says if you pick the wrong one.
export const SUSPECTS = [
  { id: 'vic', name: 'Vic Moreau', about: 'Sells harbour curios on the Ferry Market, ferry tokens included. Ran when we asked about them.',
    no: "Vic sold the tokens. He didn't buy them back: the buyer signed 'S.P.'. And his sister swears he was in Westgate both nights." },
  { id: 'lark', name: 'Lark Dunmore', about: 'Late-show host on Calloway FM. Read the Ferryman\'s letters on air, and wrote one of them herself.',
    no: "Lark faked a letter for the ratings, but the real one was posted at the Ferry Piers, and she was live on air when Ruane died." },
  { id: 'pike', name: 'Rev. Amos Pike', about: 'The harbour chaplain. Out on the water at night, close to the anniversary of the sinking.',
    no: "Pike mourns the nine. He doesn't avenge them. And those boot prints are a working man's hobnails, not a chaplain's Sunday shoes." },
  { id: 'silas', name: 'Silas Penrose', about: 'Night watchman at the Ferry Piers for forty years. Found the first body.', yes: true },
];

const PIER_BODY = { x: -52, z: 529 };
const CANAL_BODY = { x: 212, z: 147 };

export const FERRYMAN = [
  {
    id: 'lowtide', title: 'Low Tide', chain: 'The Ferryman', giver: 'Det. Ruiz', letter: 'R', start: { x: -40, z: 518 }, reward: 500, needs: ['delivery'], doneTitle: 'Case notes',
    intro: [['ruiz', "You're Bea's nephew. I'm Ruiz. Police, not that you'd know it tonight."], ['ruiz', "A man's been found under the ferry pier. My captain says he slipped. I'd like a second pair of eyes."]],
    steps: [
      { type: 'time', hour: 23.2, weather: 'fog', caption: 'Later that night' },
      { type: 'cast', actors: [{ id: 'ruiz', at: [-44, 521], face: 'player' }] },
      { type: 'props', id: 'pier', list: [
        { kind: 'sheet', at: [PIER_BODY.x, PIER_BODY.z], h: 0.4 },
        { kind: 'tape', at: [PIER_BODY.x - 5, PIER_BODY.z - 4], to: [PIER_BODY.x + 5, PIER_BODY.z - 4] },
        { kind: 'tape', at: [PIER_BODY.x + 5, PIER_BODY.z - 4], to: [PIER_BODY.x + 5, PIER_BODY.z + 3] },
        { kind: 'tape', at: [PIER_BODY.x - 5, PIER_BODY.z - 4], to: [PIER_BODY.x - 5, PIER_BODY.z + 3] },
        { kind: 'marker', at: [PIER_BODY.x + 1, PIER_BODY.z + 0.5], n: 1 },
        { kind: 'marker', at: [-57, 530.2], n: 2 },
        { kind: 'marker', at: [-44, 525.5], n: 3 },
      ] },
      { type: 'examine', text: 'Look over the scene.', clues: [
        { id: 'token', at: [PIER_BODY.x + 0.9, PIER_BODY.z], text: "A brass token in his hand. 'Port Calloway Ferry Co. One crossing.' The ferry hasn't run since 1971." },
        { id: 'boots', at: [-57, 529.6], text: 'Boot prints in the silt. Heavy, hobnailed. They go down the water steps and they don\'t come back.' },
        { id: 'stub', at: [-44, 525], text: "A ticket stub, soaked through. 'Calloway Belle, last crossing, 14 March 1971.' Someone has written PAID across it." },
      ] },
      { type: 'scene', lines: [
        ['ruiz', 'Well?'],
        ['ash', "He didn't slip. Somebody paid his fare."],
        ['ruiz', "That's what I was afraid you'd say. He's Arthur Pell. Eighty-one. Harbour inspector, long retired."],
      ] },
      { type: 'cast', actors: [{ id: 'silas', at: [-22, 530], face: 'ruiz' }] },
      { type: 'walk', actor: 'silas', to: [-41, 526], wait: true },
      { type: 'scene', lines: [
        ['silas', 'Terrible business. I found him at the change of shift, poor soul.'],
        ['silas', "The tide brings them in under the pier. Always has. You'll be wanting me, Detective?"],
        ['ruiz', 'Not tonight, Mr Penrose. Thank you.'],
        ['silas', "I'll be in my hut if you need me. I'm always in my hut."],
      ] },
      { type: 'learn', clues: ['found'] },
      { type: 'walk', actor: 'silas', to: [-22, 540] },
      { type: 'scene', lines: [['ruiz', "Dace has already filed it as an accident. If there's another one, I'll call you."]] },
      { type: 'news', id: 'pell' },
    ],
  },
  {
    id: 'blue', title: 'Calloway Blue', chain: 'The Ferryman', giver: 'Det. Ruiz', letter: 'R', start: { x: 211, z: 134 }, reward: 700, needs: ['lowtide'], doneTitle: 'Case notes',
    intro: [['ruiz', "Second one. Desmond Ruane, eighty. Pulled out of the canal this morning with a token in his fist."], ['ruiz', 'Dace calls it a coincidence. I call it a pattern.']],
    steps: [
      { type: 'time', hour: 8.5, weather: 'cloudy', caption: 'Morning' },
      { type: 'cast', actors: [{ id: 'ruiz', at: [210, 139], face: 'player' }] },
      { type: 'props', id: 'canal', list: [
        { kind: 'sheet', at: [CANAL_BODY.x, CANAL_BODY.z], h: 0 },
        { kind: 'tape', at: [CANAL_BODY.x - 2.5, CANAL_BODY.z - 5], to: [CANAL_BODY.x - 2.5, CANAL_BODY.z + 6] },
        { kind: 'marker', at: [CANAL_BODY.x + 0.6, CANAL_BODY.z - 1.5], n: 1 },
        { kind: 'marker', at: [213.2, 152], n: 2 },
        { kind: 'marker', at: [211, 142], n: 3 },
      ] },
      { type: 'examine', text: 'Look over the scene.', clues: [
        { id: 'token2', at: [CANAL_BODY.x + 0.6, CANAL_BODY.z - 1], text: 'Another token. The same as the first one: one crossing.' },
        { id: 'paint', at: [213.2, 152], high: 0.9, text: "Blue flecks on the railing where he went in. Old marine paint: Calloway Blue, the ferry company's colour. Nobody's made it for fifty years." },
        { id: 'receipt', at: [211, 142], text: "In his coat, a receipt: 'Moreau's Curios, Ferry Market.' A brass token, two dollars." },
      ] },
      { type: 'scene', lines: [['ruiz', 'Vic Moreau. He sells harbour junk from a stall on the Ferry Market. Tokens included.'], ['ash', "Then let's ask him who's been buying."]] },
      { type: 'dismiss', actors: ['ruiz'] },
      { type: 'cast', actors: [{ id: 'vic', at: [-80, 521], face: 'player', pose: 'hips' }] },
      { type: 'props', id: 'stall', list: [{ kind: 'stall', at: [-80, 523.5], h: 0 }] },
      { type: 'goto', at: [-80, 517], radius: 4, onFoot: true, text: "Find Vic Moreau's stall on the Ferry Market, by the quay." },
      { type: 'scene', lines: [
        ['vic', 'A customer! Brass, bone, bottles. All genuine, mostly.'],
        ['ash', 'Ferry tokens. Who have you sold them to?'],
        ['vic', 'Tokens? Ah. Would you excuse me a moment.', 'close'],
      ] },
      { type: 'runner', actor: 'vic', route: [[-110, 523], [-140, 519], [-175, 516], [-185, 506], [-185, 470], [-196, 420]], speed: 5.9, far: 70, text: 'Catch Vic Moreau!' },
      { type: 'scene', lines: [
        ['vic', "All right! All right. I sold a jar of tokens last winter. Forty of them."],
        ['ash', 'To who?'],
        ['vic', 'Paid cash, signed the book with his initials. S.P. That is all I know.'],
        ['vic', "And before you ask: I was at my sister's in Westgate both nights. She'll tell you. She'll tell you everything. For hours."],
      ] },
      { type: 'learn', clues: ['initials', 'vicalibi'] },
      { type: 'news', id: 'ruane' },
    ],
  },
  {
    id: 'letters', title: 'Night Letters', chain: 'The Ferryman', giver: 'Det. Ruiz', letter: 'R', start: { x: 107.5, z: -284 }, reward: 900, needs: ['blue'], doneTitle: 'Case notes',
    intro: [['ruiz', "Lark Dunmore read a letter on air last night. Signed 'The Ferryman'. Tonight she read another one."], ['ruiz', "She's at the Calloway FM studio. Let's ask her where she gets her post."]],
    steps: [
      { type: 'time', hour: 0.4, weather: 'fog', caption: 'After midnight' },
      { type: 'cast', actors: [{ id: 'lark', at: [108.5, -279], face: 'player' }, { id: 'ruiz', at: [105.5, -286], face: 'lark' }] },
      { type: 'scene', lines: [
        ['lark', "Detective. I've been expecting the police since the first letter."],
        ['ruiz', 'Two letters, Ms Dunmore.'],
        ['lark', '...One letter. The second one I wrote myself.', 'close'],
        ['lark', "The ratings were dying. A killer with a ferry fixation? The phones haven't stopped since."],
        ['ruiz', 'I could arrest you for wasting police time.'],
        ['lark', "And I was live on air the night that poor man went in the canal. Here. The real one. Look at the envelope."],
        ['ash', "'Nine fares are owed. I am collecting.' Posted at the Ferry Piers."],
      ] },
      { type: 'learn', clues: ['letter', 'postmark', 'larkalibi'] },
      { type: 'dismiss', actors: ['lark'] },
      { type: 'scene', lines: [['ruiz', 'The Ferry Piers again. Go and look around the pier. I want to know who is out there at this time of night.']] },
      { type: 'dismiss', actors: ['ruiz'] },
      { type: 'goto', at: [-18, 528], radius: 8, text: 'Go to the ferry pier.' },
      { type: 'spawn', key: 'boat', model: 'tarpon', at: { x: 8, z: 548, h: Math.PI }, color: 0x2a8f8a, water: true },
      { type: 'spawn', key: 'pike', model: 'skipjack', at: { x: -60, z: 612, h: -Math.PI / 2 }, color: 0x1d2a33, target: true, water: true },
      { type: 'say', lines: [['ash', "A boat with no lights, out past the pier. There's a Tarpon tied up by the steps."]] },
      { type: 'useVehicle', key: 'boat', text: 'Take the Tarpon moored by the pier.' },
      { type: 'getaway', key: 'pike', route: [[-150, 662], [-300, 672], [-450, 650], [-560, 640], [-700, 700]], cruise: 0.62, catch: 12, far: 220, text: 'Catch the boat with no lights.' },
      { type: 'cast', actors: [{ id: 'pike', at: { vehicle: 'pike' }, face: 'player', armsUp: true, onBoat: true }] },
      { type: 'scene', lines: [
        ['pike', "Peace! Peace, I'm a man of the cloth!"],
        ['ash', 'Out on the water at three in the morning with no lights?'],
        ['pike', 'Laying a wreath where the Calloway Belle went down. I come out every year, close to the day.'],
        ['pike', "Fourteenth of March, nineteen seventy-one. Nine souls. Most of this town has forgotten them. Somebody, it seems, has not."],
        ['pike', 'The inquiry blamed the weather. Everybody on the quay knew it was the hull. And they knew which three men signed her fit to sail.'],
        ['ash', 'Pell. Ruane.'],
        ['pike', 'And Owen Garrow, the harbour master. God keep him. Somebody should.'],
      ] },
      { type: 'learn', clues: ['wreck', 'shoes'] },
      { type: 'news', id: 'letters' },
    ],
  },
  {
    id: 'caseboard', title: 'The Case Board', chain: 'The Ferryman', giver: 'Det. Ruiz', letter: 'R', start: { x: -82, z: -18 }, reward: 500, needs: ['letters'], doneTitle: 'Case notes',
    intro: [['ruiz', "My office, if you can call a corner of the basement an office. Let's put it all on the board."]],
    steps: [
      { type: 'time', hour: 22, caption: 'Police HQ, the basement' },
      { type: 'cast', actors: [{ id: 'ruiz', at: [-84, -21], face: 'player', pose: 'crossed' }] },
      { type: 'scene', lines: [
        ['ruiz', 'Three men signed off the Calloway Belle. Pell and Ruane are dead. Owen Garrow is ninety, in a care home on the Strand, and still breathing.'],
        ['ruiz', 'Our man has the tokens, a stub from the last crossing, paint nobody has made in fifty years, and he posts his letters at the Ferry Piers.'],
        ['ruiz', 'So who is he?'],
      ] },
      { type: 'board' },
      { type: 'scene', lines: [
        ['ash', "Silas Penrose. The night watchman. S.P. Hobnailed boots. He's at the Ferry Piers every night, and he found Pell."],
        ['ruiz', "Penrose... There's a Penrose on the Belle's crew list. A deckhand. Seventeen years old."],
        ['ruiz', 'His mother and his sister were passengers.', 'close'],
        ['ruiz', 'Garrow is the last name on his list. I want a car outside that care home tonight.'],
      ] },
      { type: 'flag', set: { solved: true } },
    ],
  },
  {
    id: 'crossing', title: 'The Last Crossing', chain: 'The Ferryman', giver: 'Det. Ruiz', letter: 'R', start: { x: 452, z: 309 }, reward: 3000, needs: ['caseboard'], doneTitle: 'Case closed',
    intro: [['ruiz', "Penrose didn't turn up for his shift. Get into the care home and check on Garrow. I'm on my way."]],
    steps: [
      { type: 'time', hour: 23.6, weather: 'rain', caption: 'Seaview Care Home' },
      { type: 'props', id: 'home', list: [{ kind: 'window', at: [452, 312.2], h: 0 }] },
      { type: 'examine', text: "Find out what happened to Owen Garrow.", clues: [
        { id: 'bed', at: [448, 310.5], again: true, text: "Garrow's window, ground floor. It's been forced, and the room beyond is empty." },
        { id: 'token3', at: [452, 310.5], again: true, text: 'A token on the sill. One crossing.' },
        { id: 'mud', at: [456, 310.5], again: true, text: 'Wet mud on the step, the same hobnailed boots, heading for the harbour.' },
      ] },
      { type: 'scene', lines: [
        ['ruiz', 'Harbour patrol saw a launch leave the Strand pier with two men aboard. No lights. Heading west.', 'phone'],
        ['ash', "The old ferry route. He's taking Garrow on the last crossing."],
      ] },
      { type: 'spawn', key: 'boat', model: 'tarpon', at: { x: 332, z: 546, h: -Math.PI / 2 }, color: 0x2a8f8a, water: true },
      { type: 'goto', at: [330, 528], radius: 10, text: 'Get to the Strand pier.' },
      { type: 'useVehicle', key: 'boat', text: 'Take the Tarpon.' },
      { type: 'spawn', key: 'launch', model: 'tarpon', at: { x: 230, z: 620, h: -Math.PI / 2 }, color: 0x1c2533, target: true, water: true },
      { type: 'getaway', key: 'launch', route: [[150, 640], [60, 612], [2, 574]], cruise: 0.55, arrive: true, far: 230, text: "Follow Silas's launch." },
      { type: 'cast', actors: [{ id: 'silas', at: [-7, 571], face: 'player', health: 400 }] },
      { type: 'runner', actor: 'silas', route: [[-7, 578], [-7, 590], [-7, 598.5]], speed: 4.2, trap: true, far: 90, text: 'Get onto the pier and stop Silas.' },
      { type: 'scene', lines: [
        ['silas', "Stay back. This is the last crossing. It's owed."],
        ['ash', "Where's Garrow?"],
        ['silas', 'In the launch, wrapped up warm. Warmer than my mother was.', 'close'],
        ['silas', 'Fourteenth of March, nineteen seventy-one. Pell signed the hull. Ruane cooked the passenger list. Garrow waved her out into a gale.'],
        ['silas', "Nine fares, son. I've paid them all but one."],
      ] },
      { type: 'cast', actors: [{ id: 'ruiz', at: [-7, 580], face: 'silas' }] },
      { type: 'scene', lines: [
        ['ruiz', "Silas Penrose. It's over."],
        ['silas', '...Aye. I suppose it is.'],
        ['silas', 'Somebody had to remember them, Detective.'],
        ['ruiz', 'Somebody will. In a courtroom, with all nine names read out. I promise you that.'],
      ] },
      { type: 'news', id: 'caught' },
    ],
  },
];
