// Renderer, camera, sky and the day/night cycle, and what the weather does to them: clouds
// drifting over the sky, grey light under an overcast, fog closing in, lightning flashes.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../util.js';

// Keyframes by sun elevation (sine of the angle above the horizon).
const KEYS = [
  // night is moonlit blue rather than black: enough sky light to read streets, cars and people
  { e: -0.35, top: 0x101c40, hor: 0x2c3a66, light: 0xa8b8f0, li: 1.1, hemi: 0x7c94d0, gnd: 0x44485a, hi: 1.45, fog: 0x222e56, night: 1 },
  { e: -0.08, top: 0x22305e, hor: 0x845a74, light: 0xa8b0dc, li: 0.9, hemi: 0x7a84bc, gnd: 0x4c4856, hi: 1.55, fog: 0x4c4062, night: 0.95 },
  { e: 0.03, top: 0x3a4f96, hor: 0xff8a4c, light: 0xff9050, li: 1.6, hemi: 0x9a90c0, gnd: 0x5a4842, hi: 1.75, fog: 0xd88a6a, night: 0.5 },
  // golden hour: low warm sun, pink-orange horizon
  { e: 0.16, top: 0x3f7fd0, hor: 0xffc48a, light: 0xffc890, li: 2.6, hemi: 0xb4c8ec, gnd: 0x6a5c4c, hi: 1.75, fog: 0xf0c8a0, night: 0 },
  // midday: deep blue sky, strong warm sun, shadows filled with sky blue rather than black
  { e: 0.5, top: 0x1f66d6, hor: 0xb8dcf6, light: 0xfff2dc, li: 3.0, hemi: 0xc4dcf8, gnd: 0x7a7060, hi: 1.7, fog: 0xbcd8ee, night: 0 },
];

const ca = new THREE.Color(), cb = new THREE.Color();
function mix(key, e, out) {
  let i = 0;
  while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const t = clamp((e - a.e) / (b.e - a.e), 0, 1);
  if (typeof a[key] === 'number' && key !== 'li' && key !== 'hi' && key !== 'night' && key !== 'e') {
    return out.copy(ca.setHex(a[key])).lerp(cb.setHex(b[key]), t);
  }
  return lerp(a[key], b[key], t);
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(65, 1, 0.3, 4000);
  scene.fog = new THREE.Fog(0xc9dcea, 160, 950);

  const hemi = new THREE.HemisphereLight(0xc8dcf2, 0x5e5a50, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const S = 110;
  Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 10, far: 900 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);
  // the player's headlights (or an aircraft's landing light) after dark
  const head = new THREE.SpotLight(0xfff0d8, 0, 95, 0.6, 0.55, 1.1);
  head.castShadow = false;
  scene.add(head, head.target);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(3200, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, glow: { value: 1 },
      cover: { value: 0 }, cloudCol: { value: new THREE.Color() }, drift: { value: new THREE.Vector2() }, flash: { value: 0 },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    // clouds: value-noise layers projected onto a flat ceiling, thresholded by the cover
    fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float glow;
      uniform float cover; uniform vec3 cloudCol; uniform vec2 drift; uniform float flash; varying vec3 vDir;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
      float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
      void main(){ vec3 d = normalize(vDir); float h = clamp(d.y, -0.2, 1.0); vec3 c = mix(hor, top, pow(max(h,0.0), 0.55));
        float s = max(dot(d, sunDir), 0.0);
        c += sunCol * (pow(s, 600.0) * 2.0 + pow(s, 12.0) * 0.25) * glow * (1.0 - smoothstep(0.45, 0.9, cover));
        if (cover > 0.01 && d.y > -0.05) {
          vec2 uv = d.xz / (d.y + 0.14) * 0.8 + drift;
          float n = fbm(uv);
          float dens = smoothstep(1.0 - cover - 0.1, 1.0 - cover + 0.3, n) * smoothstep(-0.05, 0.1, d.y);
          vec3 cc = cloudCol * (0.8 + 0.35 * n) + sunCol * pow(s, 5.0) * 0.3 * (1.0 - cover) * glow;
          c = mix(c, cc, dens);
        }
        c += vec3(0.7, 0.74, 0.95) * flash;
        gl_FragColor = vec4(c, 1.0); }`,
  }));
  sky.renderOrder = -1;
  scene.add(sky);

  // Sky reflections: every so often the sky (sun, clouds and all) is baked into a blurred
  // environment map, so shiny things - the sea, car paint, glass - reflect the sky they're under.
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(sky.geometry, sky.material));
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null, envAt = -1e9, envEvery = 2500;
  function refreshEnv(force = false) {
    const now = performance.now();
    if (!force && now - envAt < envEvery) return;
    envAt = now;
    const rt = pmrem.fromScene(envScene, 0.02, 1, 4000);
    scene.environment = rt.texture;
    envRT?.dispose();
    envRT = rt;
  }

  const starGeo = new THREE.BufferGeometry();
  const pts = [];
  for (let i = 0; i < 1600; i++) {
    const u = Math.random() * Math.PI * 2, v = Math.random() * 0.9 + 0.08;
    const r = 3000;
    pts.push(Math.cos(u) * Math.sqrt(1 - v * v) * r, v * r, Math.sin(u) * Math.sqrt(1 - v * v) * r);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);

  const env = { night: 0, gloom: 0, sunDir: new THREE.Vector3(), fogColor: new THREE.Color() };
  const tmpC = new THREE.Color(), grey = new THREE.Color();
  // pull a colour towards a grey of the same brightness, and darken it
  const dull = (c, k, dark = 0) => { const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11; grey.setRGB(l, l, l); return c.lerp(grey, k).multiplyScalar(1 - dark); };

  // hours: 0..24. focus: the point the shadow camera follows. wx: the weather (cloud, rain, fog,
  // flash, all 0..1), or nothing for a clear sky.
  function setTime(hours, focus, wx = null) {
    const a = ((hours - 6) / 12) * Math.PI;
    const el = Math.sin(a);
    const dir = env.sunDir.set(Math.cos(a) * 0.85, el, 0.45 + 0.1 * Math.cos(a)).normalize();
    const e = dir.y;
    sky.material.uniforms.top.value.copy(mix('top', e, tmpC));
    sky.material.uniforms.hor.value.copy(mix('hor', e, tmpC));
    sky.material.uniforms.sunDir.value.copy(dir);
    sky.material.uniforms.sunCol.value.copy(mix('light', e, tmpC));
    sky.material.uniforms.glow.value = e > -0.05 ? 1 : 0;
    hemi.color.copy(mix('hemi', e, tmpC));
    hemi.groundColor.copy(mix('gnd', e, tmpC));
    hemi.intensity = mix('hi', e);
    sun.color.copy(mix('light', e, tmpC));
    sun.intensity = mix('li', e);
    scene.fog.color.copy(mix('fog', e, tmpC));
    env.fogColor.copy(scene.fog.color);
    scene.fog.near = 160; scene.fog.far = 950;
    env.gloom = 0;
    env.night = mix('night', e);
    renderer.toneMappingExposure = 1.15 + 0.38 * env.night;
    starMat.opacity = clamp((env.night - 0.5) * 2, 0, 1);
    // When the sun is down, light comes from the moon on the other side of the sky.
    if (wx) weather(wx, e);
    const lightDir = e > -0.02 ? dir : new THREE.Vector3(-dir.x, Math.max(0.35, -dir.y), -dir.z).normalize();
    const snap = 4;
    const fx = Math.round(focus.x / snap) * snap, fz = Math.round(focus.z / snap) * snap;
    sun.target.position.set(fx, 0, fz);
    sun.position.set(fx + lightDir.x * 400, lightDir.y * 400, fz + lightDir.z * 400);
    sky.position.copy(camera.position);
    stars.position.copy(camera.position);
    return env;
  }

  // Grey the light and the sky under cloud, close the fog in, flash for lightning.
  function weather(wx, e) {
    const u = sky.material.uniforms, night = env.night;
    const over = smoothstep(0.35, 1, wx.cloud), storm = smoothstep(0.85, 1, wx.cloud) * wx.rain;
    const thick = Math.max(wx.fog, wx.rain * 0.55);
    u.cover.value = wx.cloud;
    u.drift.value.set(wx.time * 0.004 * (0.3 + wx.wind), wx.time * 0.0025 * (0.3 + wx.wind));
    u.flash.value = wx.flash * 0.55;
    // clouds: white in the sun, warm at sunset, slate in a storm, dim at night
    u.cloudCol.value.setRGB(0.93, 0.94, 0.96).lerp(sun.color, 0.25 * (1 - night)).multiplyScalar((1 - 0.6 * storm) * (1 - 0.86 * night));
    dull(u.top.value, over * 0.85, storm * 0.35);
    dull(u.hor.value, over * 0.75, storm * 0.3);
    sun.intensity *= 1 - 0.82 * over;
    dull(hemi.color, over * 0.6);
    hemi.intensity = hemi.intensity * (1 - 0.25 * over - 0.2 * storm) + wx.flash * 2.2;
    dull(scene.fog.color, over * 0.7, storm * 0.25);
    // in fog the sky itself goes milky, so far-off towers melt into it instead of standing out
    const mist = smoothstep(0.25, 0.95, wx.fog);
    dull(scene.fog.color, mist * 0.6);
    u.hor.value.lerp(scene.fog.color, mist);
    u.top.value.lerp(scene.fog.color, mist * 0.8);
    u.cloudCol.value.lerp(scene.fog.color, mist * 0.7);
    scene.fog.color.lerp(grey.setRGB(0.75, 0.77, 0.82), wx.flash * 0.5);
    env.fogColor.copy(scene.fog.color);
    scene.fog.near = lerp(160, 4, thick);
    scene.fog.far = lerp(950, 150, Math.pow(thick, 0.85));
    starMat.opacity *= 1 - smoothstep(0.3, 0.8, wx.cloud);
    renderer.toneMappingExposure += wx.flash * 0.5;
    // grey enough in the day for the street lamps and headlights to come on
    env.gloom = clamp(over * 0.45 + storm * 0.35 + thick * 0.35, 0, 1) * (1 - night);
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();
  return { renderer, scene, camera, sun, hemi, head, setTime, resize, env, refreshEnv, setEnvEvery: (ms) => { envEvery = ms; },
    // the sun's shadow map: a new size means dropping the old map so it is rebuilt
    setShadowSize(n) { if (sun.shadow.mapSize.x === n) return; sun.shadow.mapSize.set(n, n); sun.shadow.map?.dispose(); sun.shadow.map = null; } };
}
