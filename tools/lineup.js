// The character lineup: every named character, Halloran's men and 30 crowd people side by side,
// all in the same pose, stepped through every pose the game asks of them. Coded only against the
// renderer's public API (new CrowdRenderer(scene, max); crowd.update(people, rain, t)), with plain
// objects carrying the fields in docs/CHARACTERS.md, so it works with the box people and the 3D ones.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CrowdRenderer } from '../js/render/people.js';
import { CAST, crewLook, fakeCopLook } from '../js/cast.js';
import { WEAPONS } from '../js/combat.js';
import { makePerson } from '../js/peds.js';
import { mulberry32 } from '../js/util.js';

const $ = (id) => document.getElementById(id);
const UNIFORM = { shirt: 0x1d3a5c, trousers: 0x162236, hair: 0x101826, sleeves: true }; // as police.js dresses officers
const GAP = 1.7;           // metres between people in a row
const ROW = 3.6;           // and between rows (each row half a place to the side, to see past the one in front)
const AIMED = ['pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'launcher'];

// ---- who is in the lineup ----
function lineup() {
  const out = [];
  // front row: the named characters, then a fake cop and three of Halloran's men
  for (const [id, look] of Object.entries(CAST)) out.push({ label: look.name ?? id, look: { ...look } });
  out.push({ label: 'Fake cop', look: fakeCopLook() });
  for (let k = 0; k < 3; k++) out.push({ label: `Crew ${k}`, look: crewLook(k) });
  // and 30 crowd people, made the way the game makes them (seed, the four colours, an umbrella)
  const r = mulberry32(2027);
  for (let k = 0; k < 30; k++) {
    const p = makePerson(r, 0, 0, 0);
    const look = { skin: p.skin, shirt: p.shirt, trousers: p.trousers, hair: p.hair, sleeves: p.sleeves, seed: p.seed, umbrella: p.umbrella || 0x1f2f4f };
    out.push({ label: `Seed ${p.seed.toFixed(3)}`, look, crowd: true });
  }
  // two police officers at the end of the crowd
  for (let k = 0; k < 2; k++) {
    const p = makePerson(r, 0, 0, 0, { ...UNIFORM });
    out.push({ label: 'Officer', look: { skin: p.skin, hair: UNIFORM.hair, shirt: UNIFORM.shirt, trousers: UNIFORM.trousers, sleeves: true, seed: p.seed }, crowd: true, cop: true });
  }
  return out;
}

// ---- the poses: each sets the pose fields on a person (after they are reset) ----
const POSES = [];
const pose = (name, set, opts = {}) => POSES.push({ name, set, ...opts });
const walkAt = (speed) => (p, t, dt) => { p.speed = speed; p.phase += speed * dt * 2.3; p.swing = Math.sin(p.phase) * Math.min(1, speed / 3) * 0.7; };
const aimWith = (w) => (p, t, dt, s) => Object.assign(p, { armed: true, aim: true, aiming: true, weapon: w, twoHand: !!WEAPONS[w].twoHand, aimPitch: s.pitch });
const reloadAt = (w, u) => (p) => {
  const dur = WEAPONS[w].shell || WEAPONS[w].reload;
  Object.assign(p, { armed: true, weapon: w, twoHand: !!WEAPONS[w].twoHand, reloadDur: dur, reloadT: dur * (1 - u) });
};

pose('idle', () => {});
pose('walk', walkAt(1.4));
pose('run', walkAt(5.4));
pose('sprint', walkAt(7.4));
for (const w of AIMED) pose(`aim: ${WEAPONS[w].name.toLowerCase()}`, aimWith(w));
pose('aim, just fired', (p, t, dt, s) => { aimWith('pistol')(p, t, dt, s); p.shotT = (t * 4) % 1 < 0.15 ? 0.1 : 0; });
for (const w of AIMED) for (const u of [0.15, 0.5, 0.85]) pose(`reload ${WEAPONS[w].name.toLowerCase()} ${Math.round(u * 100)}%`, reloadAt(w, u));
pose('reload (live, shotgun shells)', (p, t) => {
  const dur = WEAPONS.shotgun.shell, u = (t / dur) % 1;
  Object.assign(p, { armed: true, weapon: 'shotgun', twoHand: true, reloadDur: dur, reloadT: dur * (1 - u) });
});
pose('reload (live, pistol)', (p, t) => {
  const dur = WEAPONS.pistol.reload, u = (t / (dur + 0.6)) % 1;
  Object.assign(p, { armed: true, weapon: 'pistol', twoHand: false, reloadDur: dur, reloadT: u * (dur + 0.6) < dur ? dur - u * (dur + 0.6) : 0 });
});
pose('talk', (p) => { p.talk = 1; });
pose('talk, head turned', (p, t) => { p.talk = 1; p.headYaw = Math.sin(t * 0.8) * 1.1; });
for (const k of ['crossed', 'hips', 'kneel', 'sit', 'point', 'lie', 'prone', 'recline', 'ground']) pose(`pose: ${k}`, (p) => { p.pose = k; if (k === 'point') Object.assign(p, { armed: true, weapon: 'pistol' }); });
pose('hands up', (p) => { p.armsUp = true; });
pose('punch', (p, t) => { p.punchT = Math.max(0, 0.35 - (t % 1.2)); p.weapon = 'fist'; });
pose('bat swing', (p, t) => { p.punchT = Math.max(0, 0.35 - (t % 1.2)); p.weapon = 'bat'; p.armed = false; });
pose('hit flinch', (p, t) => { p.hitT = Math.max(0, 0.3 - (t % 1)); });
pose('knocked down', (p) => { p.down = 1; p.downTime = 9; });
pose('getting up', (p, t) => { p.down = 1 - ((t * 0.5) % 1); });
pose('dead', (p) => { p.down = 1; p.dead = true; });
pose('umbrella (rain)', (p) => { p.umbrella ||= 0x1f2f4f; }, { rain: 0.7 });
pose('umbrella, walking', (p, t, dt) => { p.umbrella ||= 0x9c1f24; walkAt(1.3)(p, t, dt); }, { rain: 0.7 });
pose('phone (filming)', (p) => { p.phone = true; });
pose('police', (p) => { Object.assign(p, { cop: true, armed: true, weapon: 'pistol', ...UNIFORM }); });
pose('police, aiming', (p, t, dt, s) => { Object.assign(p, { cop: true, ...UNIFORM }); aimWith('pistol')(p, t, dt, s); });

// The pose fields, reset before every pose is applied (looks are left alone).
const RESET = {
  speed: 0, swing: 0, down: 0, dead: false, lean: 0, spin: 0, hitT: 0, armsUp: false, armed: false, twoHand: false,
  weapon: null, aim: false, aiming: false, aimPitch: 0, shotT: 0, punchT: 0, phone: false, reloadT: 0, reloadDur: 0,
  talk: 0, pose: null, headYaw: 0, cop: false, hidden: false, scoped: false, chute: 0, state: 'walk',
};

// ---- the scene ----
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 400);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x4a4036, 1.1);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
sun.position.set(-18, 30, 22);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 20, bottom: -20, near: 1, far: 120 });
scene.add(hemi, sun, sun.target);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 80), new THREE.MeshLambertMaterial({ color: 0x6f6a62 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
// a box to sit on, for the sit pose (0.45 m high), under each person's seat
const seats = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.45, 0.45), new THREE.MeshLambertMaterial({ color: 0x5a4632 }), 64);
seats.castShadow = seats.receiveShadow = true;
scene.add(seats);

// ---- the people ----
const cast = lineup();
const crowd = new CrowdRenderer(scene, cast.length);
const front = cast.filter((c) => !c.crowd), back = cast.filter((c) => c.crowd);
const rows = [front, back.slice(0, 16), back.slice(16)];
const people = [];
rows.forEach((row, ri) => row.forEach((c, k) => {
  const x = (k - (row.length - 1) / 2) * GAP + (ri % 2) * GAP / 2, z = -ri * ROW;
  // one object per person for the whole run: the renderer keeps their state keyed on it
  const p = { ...c.look, x, y: 0, z, h: 0, vx: 0, vz: 0, phase: k * 0.7, label: c.label, home: { x, z }, crowdCop: !!c.cop };
  p.own = { shirt: p.shirt, trousers: p.trousers, hair: p.hair, sleeves: p.sleeves }; // what the police poses dress over
  people.push(p);
}));
$('count').textContent = `${people.length} people`;

// name tags (L hides them)
const tags = new THREE.Group();
scene.add(tags);
for (const p of people) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 48;
  const g = cv.getContext('2d');
  g.font = '600 22px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(10,12,16,0.7)'; g.beginPath(); g.roundRect(4, 6, 248, 36, 10); g.fill();
  g.fillStyle = '#f6f3ec'; g.fillText(p.label, 128, 25);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthWrite: false }));
  s.scale.set(1.05, 0.2, 1);
  s.position.set(p.x, 2.15 + (people.indexOf(p) % 2) * 0.22, p.z);
  tags.add(s);
}

// ---- state, keys and the camera ----
const st = { i: 0, pitch: 0, paused: false, t: 0, night: false, only: null };
const sel = $('jump');
POSES.forEach((p, k) => sel.add(new Option(p.name, k)));
function setPose(k) {
  st.i = (k + POSES.length) % POSES.length;
  $('pose').textContent = POSES[st.i].name;
  sel.value = st.i;
  try { history.replaceState(null, '', `#${st.i}`); } catch { /* file:// */ }
}
$('prev').onclick = () => setPose(st.i - 1);
$('next').onclick = () => setPose(st.i + 1);
sel.onchange = () => setPose(+sel.value);
const VIEWS = [
  [[0, 5.5, 19], [0, 0.9, -3.6]],    // the whole lineup
  [[0, 1.7, 5.2], [0, 1.1, 0]],      // the named characters, close
  [[-4, 1.65, 2.2], [-4, 1.55, 0]],  // a face at about 2 m
  [[14, 6, 6], [0, 0.8, -3]],        // from the side and above
];
function view(k) { const [e, a] = VIEWS[k]; camera.position.set(...e); controls.target.set(...a); controls.update(); }
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT') return;
  if (e.key === 'ArrowRight') setPose(st.i + 1);
  else if (e.key === 'ArrowLeft') setPose(st.i - 1);
  else if (e.key === 'ArrowUp') st.pitch = Math.max(-0.8, st.pitch - 0.1);
  else if (e.key === 'ArrowDown') st.pitch = Math.min(0.8, st.pitch + 0.1);
  else if (e.code === 'Space') st.paused = !st.paused;
  else if (e.code === 'KeyL') tags.visible = !tags.visible;
  else if (e.code === 'KeyN') setNight(!st.night);
  else if (e.key >= '1' && e.key <= '4') view(+e.key - 1);
  else return;
  e.preventDefault();
});
function setNight(on) {
  st.night = on;
  scene.background = new THREE.Color(on ? 0x0b0f1a : 0x9cc3e0);
  hemi.intensity = on ? 0.25 : 1.1;
  sun.intensity = on ? 0.35 : 2.2;
  sun.color.setHex(on ? 0x9fb4ff : 0xfff1dc);
}
setNight(false);
view(0);
setPose(Math.min(POSES.length - 1, parseInt(location.hash.slice(1), 10) || 0));
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

// for scripted screenshots: window.lineup.pose(k), .view(k), .night(on), .poses, .cam(eye, target)
// to put the camera anywhere, and .only([indices into people]) to show just those (null: everyone)
window.lineup = {
  pose: setPose, view, night: setNight, poses: POSES.map((p) => p.name), people,
  cam: (e, a) => { camera.position.set(...e); controls.target.set(...a); controls.update(); },
  only: (list) => { st.only = list ? new Set(list) : null; },
};

// ---- every frame ----
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!st.paused) st.t += dt;
  const P = POSES[st.i];
  let seat = 0;
  for (const p of people) {
    Object.assign(p, RESET, p.own);
    p.x = p.home.x; p.z = p.home.z; p.y = 0;
    if (p.crowdCop) Object.assign(p, { cop: true, armed: true, weapon: 'pistol' });
    P.set(p, st.t, st.paused ? 0 : dt, st);
    if (st.only && !st.only.has(people.indexOf(p))) p.hidden = true;
    if (p.pose === 'sit') { seats.setMatrixAt(seat++, new THREE.Matrix4().makeTranslation(p.x, 0.225, p.z - 0.12)); }
  }
  seats.count = seat;
  seats.instanceMatrix.needsUpdate = true;
  crowd.update(people, P.rain ?? 0, st.t);
  controls.update();
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
