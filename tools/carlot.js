// The car lot: every car model in a row, and behind them the variants the game shows (liveries,
// police with the siren on, a taxi, damage, lamps), under the game's own sky, lights and glow, to
// review the cars by day and by night. Coded against vehicles.js's public API only:
// createVehicleMesh(v), updateVehicleMesh(view, v, t) and setCarLights(lit).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createScene } from '../js/render/scene.js';
import { Post } from '../js/render/post.js';
import { createVehicleMesh, updateVehicleMesh, setCarLights, CAR_COLORS } from '../js/render/vehicles.js';
import { roadTexture } from '../js/render/textures.js';
import { MODELS } from '../js/physics.js';

const $ = (id) => document.getElementById(id);
const CARS = Object.keys(MODELS).filter((k) => !MODELS[k].air && !MODELS[k].boat);
const GAP = 3.4;   // metres between cars in a row
const ROW = 8;     // and between the rows
// the game's own paint for the fleet cars (world.js paintFor)
const FLEET = { cab: 0xf2c230, interceptor: 0xf4f4f4, armored: 0x3f4a3a };
const SUPER = [0xf2c230, 0xe0703a, 0x9c1f24, 0x15171c, 0xf4f4f4, 0x3c6e71];
const TIMES = [[12, 'noon'], [17.6, 'golden hour'], [18.9, 'dusk'], [22, 'night']];

const gfx = createScene($('view'));
const { renderer, scene, camera } = gfx;
const post = new Post(renderer, scene, camera);
const fit = () => { gfx.resize(); const s = renderer.getSize(new THREE.Vector2()); post.setSize(s.x, s.y); };
window.addEventListener('resize', fit);
fit();

// tarmac with a lane line under each row, and a few street lamps for the night
const road = roadTexture(false);
road.wrapS = road.wrapT = THREE.RepeatWrapping;
road.repeat.set(30, 15);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 120), new THREE.MeshStandardMaterial({ map: road, roughness: 0.92 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
const lineMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c2, roughness: 0.8 });
for (let r = 0; r < 2; r++) {
  const line = new THREE.Mesh(new THREE.PlaneGeometry(CARS.length * GAP + 6, 0.14), lineMat);
  line.rotation.x = -Math.PI / 2;
  line.position.set(0, 0.012, -r * ROW + 4.2);
  scene.add(line);
}
const lamps = [];
for (const x of [-14, 0, 14]) {
  const l = new THREE.PointLight(0xffc98a, 0, 16, 1.2);
  l.position.set(x, 6.6, 1.5);
  scene.add(l);
  lamps.push(l);
}

// ---- the cars ----
let nextId = 1;
function car(model, x, z, opts = {}) {
  const m = MODELS[model];
  const color = FLEET[model] ?? (['vireo', 'halcyon', 'vantor', 'volantis'].includes(model) ? SUPER[nextId % SUPER.length] : CAR_COLORS[(nextId * 5) % CAR_COLORS.length]);
  return {
    id: nextId++, model, m, x, y: 0, z, h: 0, vx: 0, vz: 0, vy: 0, pitch: 0, roll: 0, steer: 0, wheelSpin: 0, speed: 0,
    input: { throttle: 0, brake: 0, steer: 0, handbrake: false }, health: 100, color, driver: 'npc', siren: false, alarm: 0,
    wrecked: false, sinking: 0, ...opts,
  };
}
const x0 = -((CARS.length - 1) * GAP) / 2;
const front = CARS.map((model, k) => car(model, x0 + k * GAP, 0));
// the second row: what the game does to them
const VARIANTS = [
  ['vireo', { livery: 3, color: 0x9c1f24 }, 'stripes'],
  ['halcyon', { livery: 5, color: 0x8a8f98 }, 'contrast roof'],
  ['vantor', { livery: 4, color: 0xe0703a }, 'side stripe'],
  ['volantis', { livery: 3, color: 0x15171c }, 'stripes'],
  ['corso', { livery: 5, color: 0x1f4e8c }, 'contrast roof'],
  ['interceptor', { siren: true }, 'siren'],
  ['cab', { input: { brake: 1, handbrake: false } }, 'braking'],
  ['meridian', { health: 45 }, 'damaged'],
  ['ranger', { health: 0, wrecked: true, driver: null }, 'wrecked'],
  ['tasker', { alarm: 99 }, 'hazards'],
  ['haulmark', { vz: -2 }, 'reversing'],
  ['armored', { driver: null }, 'parked'],
];
const back = VARIANTS.map(([model, opts], k) => car(model, x0 + k * GAP, -ROW, opts));
const all = [...front, ...back];
const labels = [...CARS, ...VARIANTS.map(([model, , what]) => `${model}: ${what}`)];
const views = all.map((v) => { const view = createVehicleMesh(v); scene.add(view.root); return view; });
const base = all.map((v) => ({ health: v.health, wrecked: v.wrecked, driver: v.driver, color: v.color, vz: v.vz, siren: v.siren, alarm: v.alarm, brake: v.input.brake }));

// ---- the toggles ----
const state = { time: 0, brake: false, reverse: false, siren: false, hazards: false, damage: 0, paint: 0, engines: true, steer: false, labels: true, paused: false };
function apply() {
  all.forEach((v, k) => {
    const b = base[k];
    v.input.brake = state.brake ? 1 : b.brake;
    v.vz = state.reverse ? -2 : b.vz;
    v.siren = state.siren ? v.m.kind === 'police' : b.siren;
    v.alarm = state.hazards ? 99 : b.alarm;
    const hp = [b.health, 45, 0][state.damage];
    v.health = Math.min(b.health, hp);
    v.wrecked = b.wrecked || v.health <= 0;
    v.driver = state.engines ? b.driver : null;
    v.color = state.paint ? CAR_COLORS[(k + state.paint * 3) % CAR_COLORS.length] : b.color;
    v.steer = state.steer ? 0.7 : 0;
  });
  $('state').textContent = TIMES[state.time][1];
}
function setTime(k) {
  state.time = (k + TIMES.length) % TIMES.length;
  gfx.setTime(TIMES[state.time][0], { x: 0, z: -ROW / 2 });
  gfx.refreshEnv(true);
  apply();
}
const KEYS = {
  t: () => setTime(state.time + 1),
  b: () => { state.brake = !state.brake; apply(); },
  r: () => { state.reverse = !state.reverse; apply(); },
  s: () => { state.siren = !state.siren; apply(); },
  h: () => { state.hazards = !state.hazards; apply(); },
  d: () => { state.damage = (state.damage + 1) % 3; apply(); },
  p: () => { state.paint = (state.paint + 1) % 4; apply(); },
  e: () => { state.engines = !state.engines; apply(); },
  w: () => { state.steer = !state.steer; apply(); },
  l: () => { state.labels = !state.labels; },
  ' ': () => { state.paused = !state.paused; },
};
$('time').onclick = () => KEYS.t();

// ---- the camera ----
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
const SHOTS = {
  1: [[16, 9, 18], [0, 0.6, -ROW / 2]],
  2: [[x0 + 4, 2.2, 7.5], [x0 + 6.5, 0.7, 0]],
  3: [[x0 + 3, 2.4, -6.5], [x0 + 5.5, 0.7, 0]],
  4: [[x0 + 18, 2.2, -1.5], [x0 + 20, 0.7, -ROW]],
  5: [[x0 + 22, 1.1, 9], [x0 + 22, 0.7, 0]],
};
function shot(k) {
  const [p, t] = SHOTS[k];
  camera.position.set(...p);
  controls.target.set(...t);
  controls.update();
}
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (KEYS[k]) { KEYS[k](); e.preventDefault(); }
  if (SHOTS[k]) shot(k);
});

// a name over each car
const tags = labels.map((text) => {
  const el = document.createElement('span');
  el.textContent = text;
  $('labels').appendChild(el);
  return el;
});
const tmp = new THREE.Vector3();
function placeTags() {
  const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
  all.forEach((v, k) => {
    const el = tags[k];
    tmp.set(v.x, v.m.hgt + 0.6, v.z).project(camera);
    const on = state.labels && tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1;
    el.style.display = on ? '' : 'none';
    if (on) { el.style.left = `${((tmp.x + 1) / 2) * w}px`; el.style.top = `${((1 - tmp.y) / 2) * h}px`; }
  });
}

// ---- the loop ----
let t = 0, last = performance.now();
const smooth = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
function frame(dt) {
  if (!state.paused) t += dt;
  const env = gfx.setTime(TIMES[state.time][0], { x: 0, z: -ROW / 2 });
  gfx.refreshEnv();
  const lit = Math.max(env.night, smooth(0.3, 0.9, env.gloom));
  setCarLights(lit);
  post.update(env.night, env.gloom);
  for (const l of lamps) l.intensity = lit * 8;
  all.forEach((v, k) => updateVehicleMesh(views[k], v, t));
  controls.update();
  post.render(scene, camera);
  placeTags();
}
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  frame(dt);
  requestAnimationFrame(loop);
}
setTime(0);
shot(1);
requestAnimationFrame(loop);

// For scripted screenshots: set the hour and the toggles, frame a car, draw a few frames.
window.carlot = {
  cars: all, views, labels, camera, controls, renderer, state,
  setTime: (k) => setTime(k),
  set: (opts) => { Object.assign(state, opts); apply(); },
  shot: (k) => shot(k),
  look: (pos, target) => { camera.position.set(...pos); controls.target.set(...target); controls.update(); },
  // look at car i from an angle (degrees, 0 = straight at its nose), a distance and a height
  frameCar: (i, deg = 35, dist = 6.5, height = 1.6) => {
    const v = all[i], a = (deg * Math.PI) / 180;
    camera.position.set(v.x + Math.sin(a) * dist, height, v.z + Math.cos(a) * dist);
    controls.target.set(v.x, v.m.hgt * 0.45, v.z);
    controls.update();
  },
  frames: (n = 3) => new Promise((done) => { let k = 0; const step = () => { frame(1 / 60); if (++k >= n) done(); else requestAnimationFrame(step); }; requestAnimationFrame(step); }),
};
