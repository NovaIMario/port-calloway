// The look: a glow around anything bright (lit windows, street lamps, headlights, neon, fire),
// stronger at night, then a grade (a little more contrast and colour, warm highlights and cool
// shadows) and a soft vignette. The scene renders into a half-float buffer, so the bright parts
// keep their brightness for the glow; OutputPass tone-maps it, and the grade comes last.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const Grade = {
  uniforms: {
    tDiffuse: { value: null },
    sat: { value: 1.1 },
    contrast: { value: 1.05 },
    vignette: { value: 0.25 },
    blur: { value: 0 },                                   // speed: the edges of the picture streak
    mono: { value: 0 },                                   // knocked out: the colour drains away
    monoTint: { value: new THREE.Vector3(1.0, 0.92, 0.9) },
    warm: { value: new THREE.Vector3(1.02, 1.0, 0.97) }, // highlights
    cool: { value: new THREE.Vector3(0.98, 1.0, 1.03) }, // shadows
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float sat, contrast, vignette, mono, blur; uniform vec3 warm, cool, monoTint; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 x = c.rgb;
      if (blur > 0.001) {
        // radial streaks, none in the middle of the screen, most at the edges
        vec2 dir = vUv - 0.5;
        float k = blur * smoothstep(0.05, 0.45, length(dir));
        vec3 acc = x;
        for (int i = 1; i < 8; i++) acc += texture2D(tDiffuse, vUv - dir * k * float(i) * 0.012).rgb;
        x = acc / 8.0;
      }
      float l = dot(x, vec3(0.2126, 0.7152, 0.0722));
      x = mix(vec3(l), x, sat);                                       // colour
      x = x * mix(cool, warm, smoothstep(0.15, 0.75, l));             // split tone
      x = clamp((x - 0.5) * contrast + 0.5, 0.0, 1.0);                // contrast (display space)
      vec2 d = (vUv - 0.5) * vec2(1.0, 0.8);
      x *= 1.0 - vignette * smoothstep(0.12, 0.5, dot(d, d));         // vignette, corners only
      x = mix(x, vec3(dot(x, vec3(0.3, 0.55, 0.15))) * monoTint * 0.85, mono);
      gl_FragColor = vec4(x, c.a);
    }`,
};

export class Post {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.on = true;
    const size = renderer.getSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.composer.addPass(new RenderPass(scene, camera));
    // the glow is worked out at half size: it is soft anyway, and it costs a quarter as much
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.4, 0.55, 1.2);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    // the grade works on the finished, tone-mapped picture
    this.grade = new ShaderPass(Grade);
    this.look = null; // photo mode's override of the grade
    const u = this.grade.uniforms;
    this.base = { contrast: u.contrast.value, monoTint: u.monoTint.value.clone(), warm: u.warm.value.clone(), cool: u.cool.value.clone() };
    this.composer.addPass(this.grade);
  }

  // night: 0 by day .. 1 at night; gloom: how grey the day is (both from scene.js's env)
  update(night, gloom = 0) {
    const dark = Math.max(night, gloom * 0.6);
    this.bloom.strength = 0.18 + 0.42 * dark;
    this.bloom.threshold = 1.25 - 0.3 * dark; // at night lamps, neon and headlights glow (windows only a little); by day only bright glints
    this.bloom.radius = 0.45 + 0.2 * dark;
    const u = this.grade.uniforms;
    u.vignette.value = 0.22 + 0.1 * night;
    u.sat.value = 1.1 + 0.06 * night;
    if (this.look) this.applyLook();
  }

  // Photo mode: override some of the grade ({sat, contrast, vignette, mono, monoTint, warm, cool};
  // colours as [r, g, b]). Does nothing while the glow setting is off. resetLook() puts it back.
  setLook(look) {
    if (!this.on) { if (this.look) this.resetLook(); return; }
    this.look = look;
    this.applyLook();
  }

  applyLook() {
    const u = this.grade.uniforms, l = this.look;
    u.contrast.value = this.base.contrast;
    for (const k of ['monoTint', 'warm', 'cool']) u[k].value.copy(this.base[k]);
    for (const [k, v] of Object.entries(l)) {
      if (!u[k]) continue;
      if (Array.isArray(v)) u[k].value.set(...v); else u[k].value = v;
    }
    if (!('mono' in l)) u.mono.value = 0;
    u.blur.value = 0;
  }

  resetLook() {
    this.look = null;
    const u = this.grade.uniforms;
    u.contrast.value = this.base.contrast;
    for (const k of ['monoTint', 'warm', 'cool']) u[k].value.copy(this.base[k]);
    u.mono.value = 0; u.blur.value = 0;
  }

  // 0..1: how far the picture has drained to grey (the player is down)
  speed(k) { if (!this.look) this.grade.uniforms.blur.value = k; }

  knockout(k) { if (this.look) return; this.grade.uniforms.mono.value = k; this.grade.uniforms.vignette.value += 0.35 * k; }

  setSize(w, h) {
    this.composer.setSize(w, h);
    const k = this.bloomScale ?? 0.5;
    this.bloom.setSize(w * k, h * k);
  }

  // quality: MSAA samples (0 = none) and the size of the glow's buffers as a fraction of the screen
  setQuality(samples, bloomScale) {
    this.bloomScale = bloomScale;
    for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (t.samples !== samples) { t.samples = samples; t.dispose(); } // rebuilt on next use
    }
    const s = this.renderer.getSize(new THREE.Vector2());
    this.bloom.setSize(s.x * bloomScale, s.y * bloomScale);
  }

  render(scene, camera) {
    if (this.on) this.composer.render();
    else this.renderer.render(scene, camera);
  }
}
