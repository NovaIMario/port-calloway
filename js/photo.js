// Photo mode (O): the world freezes, the HUD goes, and a free camera flies about within reach of
// the player. A small panel picks a filter (set through Post.setLook) and takes the picture.
// The pure parts (filters, filename, camera limits) have no browser dependencies, so they are tested.

export const PHOTO_KEY = 'KeyO';
export const MAX_RANGE = 40;      // metres from the player
export const FOV_MIN = 20, FOV_MAX = 100;

// What each filter does to the Grade pass. null means "leave the game's own look alone".
export const FILTERS = {
  none:   { label: 'None',   look: null },
  warm:   { label: 'Warm',   look: { sat: 1.2, contrast: 1.08, warm: [1.1, 1.0, 0.86], cool: [1.04, 0.98, 0.9] } },
  cool:   { label: 'Cool',   look: { sat: 1.05, contrast: 1.08, warm: [0.94, 1.0, 1.1], cool: [0.84, 0.97, 1.14] } },
  noir:   { label: 'Noir',   look: { sat: 0.6, contrast: 1.3, mono: 1, monoTint: [1, 1, 1] } },
  vivid:  { label: 'Vivid',  look: { sat: 1.55, contrast: 1.15, warm: [1.02, 1.0, 0.97], cool: [0.98, 1.0, 1.03] } },
  sunset: { label: 'Sunset', look: { sat: 1.3, contrast: 1.1, warm: [1.18, 0.98, 0.78], cool: [0.95, 0.82, 1.0] } },
};
export const FILTER_ORDER = Object.keys(FILTERS);
export const DEFAULT_VIGNETTE = 0.25;

// The uniform values for a filter and a vignette strength (0..1). Always sets the vignette.
export function lookFor(filter, vignette = DEFAULT_VIGNETTE) {
  const f = FILTERS[filter] ?? FILTERS.none;
  const v = Math.min(1, Math.max(0, Number.isFinite(vignette) ? vignette : DEFAULT_VIGNETTE));
  return { ...(f.look ?? {}), vignette: v };
}

const p2 = (n) => String(n).padStart(2, '0');
// port-calloway-YYYYMMDD-HHMMSS.png, in local time
export function photoName(d = new Date()) {
  return `port-calloway-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.png`;
}

// Keep a camera position within range of the player (flat distance), and above the ground a little.
export function limitCamera(pos, center, range = MAX_RANGE, minY = 0.4, maxY = 60) {
  const dx = pos.x - center.x, dz = pos.z - center.z, d = Math.hypot(dx, dz);
  if (d > range) { pos.x = center.x + (dx / d) * range; pos.z = center.z + (dz / d) * range; }
  pos.y = Math.min(maxY, Math.max(minY, pos.y));
  return pos;
}

export const clampFov = (f) => Math.min(FOV_MAX, Math.max(FOV_MIN, f));

export class PhotoMode {
  // game: the Game (rig, gfx, audio, post); input: Input; canvas: the game canvas
  constructor(game, input, canvas) {
    this.game = game; this.input = input; this.canvas = canvas;
    this.active = false;
    this.filter = 'none';
    this.vignette = DEFAULT_VIGNETTE;
    this.panelHidden = false;
    this.shoot = false;
    this.flashEl = null;
    this.panel = null;
  }

  get camera() { return this.game.gfx.camera; }

  toggle() { this.active ? this.exit() : this.enter(); }

  enter() {
    if (this.active) return;
    const cam = this.camera;
    this.saved = { fov: cam.fov, pos: cam.position.clone(), quat: cam.quaternion.clone() };
    const d = cam.getWorldDirection(cam.position.clone());
    this.yaw = Math.atan2(-d.x, -d.z); // camera looks down -z at yaw 0
    this.pitch = Math.asin(Math.max(-1, Math.min(1, d.y)));
    this.fov = cam.fov;
    this.active = true;
    this.fresh = true; // the press that opened it must not close it
    this.panelHidden = false;
    document.body.classList.add('photo-mode');
    document.exitPointerLock?.();
    this.buildPanel();
    this.refresh();
    this.applyLook();
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    document.body.classList.remove('photo-mode');
    this.game.post?.resetLook();
    const cam = this.camera, s = this.saved;
    cam.fov = s.fov; cam.updateProjectionMatrix();
    cam.position.copy(s.pos); cam.quaternion.copy(s.quat);
    this.game.rig.snap?.();
    this.panel?.remove(); this.panel = null;
    this.input.requestLock();
    this.canvas.focus();
  }

  applyLook() { this.game.post?.setLook(lookFor(this.filter, this.vignette)); }

  setFilter(name) { if (FILTERS[name]) { this.filter = name; this.applyLook(); this.refresh(); } }

  // Free camera, once per frame (after the game has rendered, before the picture is drawn).
  update(dt) {
    if (!this.active) return;
    if (this.fresh) { this.fresh = false; return; }
    const inp = this.input, cam = this.camera;
    if (inp.hit('Escape', PHOTO_KEY)) { this.exit(); return; }
    if (inp.hit('KeyH')) { this.panelHidden = !this.panelHidden; this.refresh(); }
    if (inp.hit('Enter', 'Space')) this.shoot = true;
    const k = (...c) => (inp.down(...c) ? 1 : 0);
    // the mouse (dragged) and the arrow keys look; W A S D, the wheel and Q E move
    this.yaw -= inp.mdx * 0.0035 + (k('ArrowLeft') - k('ArrowRight')) * -1.4 * dt;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - inp.mdy * 0.0035 + (k('ArrowUp') - k('ArrowDown')) * 1.0 * dt));
    const sp = (inp.down('ShiftLeft', 'ShiftRight') ? 24 : 8) * dt;
    const fwd = k('KeyW') - k('KeyS');
    const side = k('KeyD') - k('KeyA');
    const up = k('KeyE') - k('KeyQ');
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), cp = Math.cos(this.pitch);
    const p = cam.position;
    p.x += (-sy * cp * fwd + cy * side) * sp;
    p.z += (-cy * cp * fwd - sy * side) * sp;
    p.y += (Math.sin(this.pitch) * fwd + up) * sp;
    if (inp.wheel) { // the wheel dollies along the view, two metres a notch (up is forwards)
      const m = -inp.wheel * 2;
      p.x += -sy * cp * m; p.z += -cy * cp * m; p.y += Math.sin(this.pitch) * m;
    }
    limitCamera(p, this.game.world.player);
    const df = k('KeyX') - k('KeyZ'); // X zooms in (narrower), Z widens
    if (df) this.fov = clampFov(this.fov - df * 30 * dt);
    if (cam.fov !== this.fov) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.applyLook(); // the game's own post.update runs every frame; put the chosen look back on top
  }

  // After the picture has been drawn: the same tick, so the canvas still holds it.
  afterRender() {
    if (!this.shoot) return;
    this.shoot = false;
    try {
      const a = document.createElement('a');
      a.href = this.canvas.toDataURL('image/png');
      a.download = photoName();
      document.body.appendChild(a); a.click(); a.remove();
    } catch (e) { console.warn('photo failed', e); }
    this.flash();
    this.game.audio?.shutter?.();
  }

  flash() {
    if (!this.flashEl) { this.flashEl = document.createElement('div'); this.flashEl.id = 'photo-flash'; document.body.appendChild(this.flashEl); }
    const el = this.flashEl;
    el.style.transition = 'none'; el.style.opacity = '0.9';
    void el.offsetWidth;
    el.style.transition = 'opacity 0.35s'; el.style.opacity = '0';
  }

  buildPanel() {
    const el = document.createElement('div');
    el.id = 'photo-panel';
    el.innerHTML = `
      <div class="pp-row">${FILTER_ORDER.map((n) => `<button data-f="${n}">${FILTERS[n].label}</button>`).join('')}</div>
      <label>Vignette <input data-v type="range" min="0" max="1" step="0.05" value="${this.vignette}"></label>
      <div class="pp-row"><button data-act="shoot" class="primary">Take photo</button><button data-act="hide">Hide panel</button><button data-act="exit">Exit</button></div>
      <p class="small" data-note></p>
      <p class="small">Drag or arrows: look. W A S D, wheel: fly. Q E: down, up. Z X: zoom. Shift: fast. Enter: photo. H: panel. O or Esc: exit.</p>`;
    // buttons must not take keyboard focus: Space and Enter belong to the camera
    el.addEventListener('mousedown', (e) => { if (e.target.tagName === 'BUTTON') e.preventDefault(); });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.f) this.setFilter(b.dataset.f);
      else if (b.dataset.act === 'shoot') this.shoot = true;
      else if (b.dataset.act === 'hide') { this.panelHidden = true; this.refresh(); }
      else if (b.dataset.act === 'exit') this.exit();
    });
    el.querySelector('[data-v]').addEventListener('input', (e) => { this.vignette = +e.target.value; this.applyLook(); });
    for (const b of el.querySelectorAll('button')) b.tabIndex = -1;
    document.body.appendChild(el);
    this.panel = el;
  }

  refresh() {
    const el = this.panel;
    if (!el) return;
    el.hidden = this.panelHidden;
    for (const b of el.querySelectorAll('[data-f]')) b.classList.toggle('on', b.dataset.f === this.filter);
    const note = el.querySelector('[data-note]');
    note.textContent = this.game.post?.on ? '' : 'Filters need "Glow and colour effects" switched on in the pause menu.';
  }
}
