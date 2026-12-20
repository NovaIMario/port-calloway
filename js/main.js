// Entry point: builds the city, wires the simulation to the renderer, runs the loop.
import * as THREE from 'three';
import { generateCity } from './citygen.js';
import { createScene } from './render/scene.js';
import { Post } from './render/post.js';
import { buildCityMeshes } from './render/cityMesh.js';
import { buildProps } from './render/props.js';
import { createVehicleMesh, updateVehicleMesh, setCarQuality } from './render/vehicles.js';
import { setPlayerLook } from './render/boats.js';
import { CrowdRenderer, PlayerView } from './render/people.js';
import { PickupView } from './render/pickups.js';
import { ProjectileView } from './render/projectiles.js';
import { World } from './world.js';
import { CameraRig } from './camera.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { Game } from './game.js';
import { ShopUI } from './shopui.js';
import { StoryUI } from './storyui.js';
import { lookOf } from './shops.js';
import { CAST } from './cast.js';
import { PRESETS, QUALITY_KEY, normalizeChoice, pixelRatioFor, AutoTuner } from './quality.js';
import { PhotoMode, PHOTO_KEY } from './photo.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');

async function boot() {
  await new Promise((r) => setTimeout(r, 30)); // let the loading text paint
  const city = generateCity();
  const gfx = createScene(canvas);
  const post = new Post(gfx.renderer, gfx.scene, gfx.camera);
  const fit = () => { const s = gfx.renderer.getSize(new THREE.Vector2()); post.setSize(s.x, s.y); };
  addEventListener('resize', fit);
  fit();
  try { post.on = localStorage.getItem('port-calloway-glow') !== 'off'; } catch { /* private mode */ }
  const meshes = buildCityMeshes(city, gfx.scene);
  const props = buildProps(city, gfx.scene);
  const world = new World(city);
  const input = new Input(canvas);
  const rig = new CameraRig(gfx.camera, world.grid);
  const hud = new Hud(city);
  const crowd = new CrowdRenderer(gfx.scene, 110);
  const playerView = new PlayerView(gfx.scene, { ...CAST.ash, ...lookOf('harbour') });
  const views = new Map();
  const game = new Game({ world, hud, rig, gfx, props, meshes, input });
  game.post = post;
  const shopUI = new ShopUI(game);
  const storyUI = new StoryUI(game);
  const photo = new PhotoMode(game, input, canvas);
  Object.assign(game, { storyUI, canvas });
  if (new URLSearchParams(location.search).has('debug')) window.pc = { game, world, hud, rig }; // for testing in a browser
  game.pickupView = new PickupView(gfx.scene);
  game.projectileView = new ProjectileView(gfx.scene);

  const addView = (v) => { const view = createVehicleMesh(v); gfx.scene.add(view.root); views.set(v, view); };
  const dropView = (v) => { const view = views.get(v); if (view) { gfx.scene.remove(view.root); views.delete(v); } };
  game.onVehicle = { add: addView, remove: dropView };
  game.onShop = shopUI;
  game.onLook = (look) => playerView.setLook(look);

  game.start();
  playerView.setLook(lookOf(world.player.outfit));
  setPlayerLook(playerView.look); // the same object, kept up to date by setLook: who you see at a boat's wheel
  rig.yaw = world.player.h;
  rig.snap();
  window.portCalloway = game; // handy in the console
  $('loading').hidden = true;
  $('menu').hidden = false;
  if (game.hasSave) { $('play').textContent = 'Continue'; $('newgame').hidden = false; }

  let running = false, paused = false, mapOpen = false;
  const begin = (fresh) => {
    if (fresh) game.newGame();
    $('title').hidden = true;
    $('hud').hidden = false;
    running = true;
    game.audio?.resume();
    input.requestLock();
    canvas.focus();
  };
  $('play').onclick = () => begin(false);
  $('newgame').onclick = () => begin(true);
  const setPaused = (on) => {
    paused = on;
    disarmRestart();
    $('pause').hidden = !on;
    if (on) { document.exitPointerLock?.(); game.fillProgress($('progress')); }
    else { input.requestLock(); canvas.focus(); }
    game.audio?.setPaused(on);
  };
  $('resume').onclick = () => setPaused(false);
  // 'Restart job' asks twice, so a stray click on it does not throw the job away
  const restartBtn = $('restart-mission');
  let restartArmed = 0;
  const disarmRestart = () => { clearTimeout(restartArmed); restartArmed = 0; restartBtn.textContent = 'Restart job'; restartBtn.classList.remove('armed'); };
  restartBtn.onclick = () => {
    if (!restartArmed) {
      restartBtn.textContent = 'Click again to restart';
      restartBtn.classList.add('armed');
      restartArmed = setTimeout(disarmRestart, 4000);
      return;
    }
    disarmRestart();
    game.restartMission();
    setPaused(false);
  };
  canvas.addEventListener('click', () => { if (running && !paused) input.requestLock(); });
  $('vol-music').oninput = (e) => game.audio?.setVolume('music', +e.target.value);
  $('vol-sfx').oninput = (e) => game.audio?.setVolume('sfx', +e.target.value);
  $('sens').oninput = (e) => { game.sensitivity = +e.target.value; };
  // Graphics quality (js/quality.js): Low / Medium / High, or Auto, which steps between them by frame rate.
  let userGlow = post.on, level = 'high', choice = 'auto';
  try { choice = normalizeChoice(localStorage.getItem(QUALITY_KEY)); } catch { /* private mode */ }
  const setShadows = (on) => { $('shadows').checked = on; gfx.renderer.shadowMap.enabled = on; gfx.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); };
  const applyLevel = (l) => {
    level = l;
    const P = PRESETS[l], pr = pixelRatioFor(l, window.devicePixelRatio);
    gfx.renderer.setPixelRatio(pr);
    gfx.resize();
    post.composer.setPixelRatio(pr);
    post.setQuality(P.samples, P.bloomScale);
    fit();
    post.on = userGlow && P.glow; // Low drops the glow for now; the saved choice comes back with a higher level
    setShadows(P.shadows);
    gfx.setShadowSize(P.shadowMap);
    game.lampCount = P.lamps;
    gfx.setEnvEvery(P.envEvery);
    setCarQuality(l);
  };
  const tuner = new AutoTuner('high');
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  $('quality').value = choice;
  applyLevel(choice === 'auto' ? 'high' : choice);
  $('quality').onchange = (e) => {
    choice = normalizeChoice(e.target.value);
    try { localStorage.setItem(QUALITY_KEY, choice); } catch { /* private mode */ }
    applyLevel(choice === 'auto' ? tuner.level : choice);
    if (choice === 'auto') tuner.set(level);
  };
  $('glow').checked = userGlow;
  $('glow').onchange = (e) => { userGlow = e.target.checked; post.on = userGlow && PRESETS[level].glow; try { localStorage.setItem('port-calloway-glow', userGlow ? 'on' : 'off'); } catch { /* private mode */ } };
  $('shadows').onchange = (e) => setShadows(e.target.checked);
  let showFps = false, fpsFrames = 0, fpsSince = performance.now();
  $('showfps').onchange = (e) => { showFps = e.target.checked; $('fps').hidden = !showFps; fpsFrames = 0; fpsSince = performance.now(); };
  setupTouch(input);
  // the full map: click to set a GPS waypoint, click it again (or right-click) to clear it
  const drawMap = () => hud.drawBigMap(world, game.blips(true), game.gps, game.questGps);
  $('bigmap').addEventListener('click', (e) => {
    const q = hud.bigMapPoint(e.clientX, e.clientY);
    if (!q) return;
    game.gps.toggleAt(q.x, q.z, world.player, Math.max(12, q.perPx * 22));
    drawMap();
  });
  $('bigmap').addEventListener('contextmenu', (e) => { e.preventDefault(); game.gps.clear(); drawMap(); });

  const STEP = 1 / 60;
  let acc = 0, last = performance.now(), lastMode = '';
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    if (running && !paused && choice === 'auto') {
      const to = tuner.push(now - last);
      if (to) { applyLevel(to); hud.notice(`Graphics: Auto switched to ${cap(to)} ${to === 'high' ? 'because there is room to spare' : 'to keep the game smooth'}.`, 4); }
    }
    last = now;
    fpsFrames++;
    if (showFps && now - fpsSince >= 500) {
      $('fps').textContent = `${Math.round(fpsFrames * 1000 / (now - fpsSince))} fps · ${cap(level)}${choice === 'auto' ? ' (auto)' : ''}`;
      fpsFrames = 0; fpsSince = now;
    }
    const pv = world.player.vehicle, mode = pv ? pv.m.air || 'car' : 'foot';
    const c = input.read(game.sensitivity, mode);
    if (mode !== lastMode) { lastMode = mode; touchLabels(mode); }
    if (running && !paused) storyUI.update();
    const inShop = shopUI.open || storyUI.open;
    if (running && storyUI.open) storyUI.pad(c.ui);
    else if (running && inShop) {
      // the shop has the keyboard; Escape (from outside the dialog) or B on a pad leaves
      if (c.pause) shopUI.close();
      shopUI.pad(c.ui);
    } else if (running && photo.active) {
      // photo mode has the keyboard (its own update handles Esc and O)
    } else if (running) {
      if (input.hit(PHOTO_KEY) && !paused && !mapOpen && world.player.health > 0) photo.enter();
      else if (c.pause && !mapOpen) setPaused(!paused);
      if ((c.map || (c.pause && mapOpen)) && !paused) {
        mapOpen = !mapOpen;
        $('mapview').hidden = !mapOpen;
        if (mapOpen) { document.exitPointerLock?.(); drawMap(); } // the cursor is free to set a waypoint
        else { input.requestLock(); canvas.focus(); }
      }
    }
    const live = running && !paused && !mapOpen && !inShop && !photo.active;
    if (live) {
      acc += dt * (game.timeScale ?? 1); // slow motion when the player goes down
      let steps = 0;
      while (acc >= STEP && steps < 5) {
        game.update(STEP, c);
        // one-shot presses count once, however many steps this frame runs
        c.enter = c.jump = c.radio = c.camera = c.fireHit = c.reload = c.nextWeapon = c.prevWeapon = c.greet = c.taunt = false;
        c.slot = 0;
        acc -= STEP;
        steps++;
        if (shopUI.open) break; // walked into a shop
      }
      if (steps === 5) acc = 0;
    } else if (!running) {
      // slow orbit behind the title screen
      game.idle(dt);
    } else acc = 0;
    game.render(dt, live ? c : null);
    photo.update(dt); // the free camera, over whatever the game just set (before endFrame clears the keys)
    input.endFrame();
    for (const [v, view] of views) updateVehicleMesh(view, v, world.time);
    playerView.update(world.player, world.time);
    crowd.update(world.peds, world.weather?.rain ?? 0, world.time);
    post.render(gfx.scene, gfx.camera);
    photo.afterRender();
  }
  requestAnimationFrame(frame);
}

// On touch screens, flying turns the Brake and Horn buttons into Up and Down.
function touchLabels(mode) {
  const air = mode === 'heli' || mode === 'plane';
  const set = (k, a, b) => { const el = document.querySelector(`.tbtns button[data-t="${k}"]`); if (el) el.textContent = air ? a : b; };
  set('brake', 'Up', 'Brake');
  set('horn', 'Down', 'Horn');
  set('enter', air ? 'Exit' : 'Car', 'Car');
  // on foot, the Horn and Radio buttons talk to people
  if (mode === 'foot') { set('horn', 'Hi', 'Hi'); set('radio', 'Taunt', 'Taunt'); } else set('radio', 'Radio', 'Radio');
}

function setupTouch(input) {
  if (!('ontouchstart' in window)) return;
  $('touch').hidden = false;
  const stick = $('stick'), knob = $('knob');
  const t = input.touch;
  const move = (e) => {
    const r = stick.getBoundingClientRect();
    const p = e.touches ? [...e.touches].find((x) => x.target === stick || stick.contains(x.target)) : e;
    if (!p) return;
    const x = (p.clientX - r.left - r.width / 2) / (r.width / 2), y = (p.clientY - r.top - r.height / 2) / (r.height / 2);
    const l = Math.max(1, Math.hypot(x, y));
    t.x = x / l; t.y = -y / l; t.active = true;
    knob.style.transform = `translate(${(t.x * 40).toFixed(0)}px, ${(-t.y * 40).toFixed(0)}px)`;
    e.preventDefault();
  };
  const end = () => { t.x = t.y = 0; t.active = false; knob.style.transform = ''; };
  stick.addEventListener('touchstart', move, { passive: false });
  stick.addEventListener('touchmove', move, { passive: false });
  stick.addEventListener('touchend', end);
  for (const b of document.querySelectorAll('.tbtns button')) {
    const k = b.dataset.t;
    b.addEventListener('touchstart', (e) => { t.buttons.add(k); t.hits.add(k); e.preventDefault(); }, { passive: false });
    b.addEventListener('touchend', () => t.buttons.delete(k));
  }
}

boot().catch((e) => {
  console.error(e);
  $('loading').textContent = 'Something went wrong while building the city: ' + e.message;
});
