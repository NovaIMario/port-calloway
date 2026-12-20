// The look: a glow around anything bright (lit windows, street lamps, headlights, neon, fire),
// stronger at night, then a grade (a little more contrast and colour, warm highlights and cool
// shadows) and a soft vignette. The scene renders into a half-float buffer, so the bright parts
// keep their brightness for the glow; tone mapping happens at the end, in OutputPass.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const Grade = {
  uniforms: {
    tDiffuse: { value: null },
    sat: { value: 1.12 },
    contrast: { value: 1.06 },
    vignette: { value: 0.32 },
    warm: { value: new THREE.Vector3(1.03, 1.0, 0.95) }, // highlights
    cool: { value: new THREE.Vector3(0.95, 0.99, 1.06) }, // shadows
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float sat, contrast, vignette; uniform vec3 warm, cool; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 x = c.rgb;
      float l = dot(x, vec3(0.2126, 0.7152, 0.0722));
      x = mix(vec3(l), x, sat);                                       // colour
      x = x * mix(cool, warm, smoothstep(0.05, 0.6, l));              // split tone
      x = max(vec3(0.0), (x - 0.18) * contrast + 0.18);               // contrast round mid grey (linear)
      vec2 d = vUv - 0.5;
      x *= 1.0 - vignette * smoothstep(0.25, 0.85, dot(d, d) * 2.2);  // vignette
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
    this.grade = new ShaderPass(Grade);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
  }

  // night: 0 by day .. 1 at night; gloom: how grey the day is (both from scene.js's env)
  update(night, gloom = 0) {
    const dark = Math.max(night, gloom * 0.6);
    this.bloom.strength = 0.18 + 0.42 * dark;
    this.bloom.threshold = 1.25 - 0.3 * dark; // at night lamps, neon and headlights glow (windows only a little); by day only bright glints
    this.bloom.radius = 0.45 + 0.2 * dark;
    const u = this.grade.uniforms;
    u.vignette.value = 0.28 + 0.12 * night;
    u.sat.value = 1.12 + 0.08 * night;
  }

  setSize(w, h) {
    this.composer.setSize(w, h);
    this.bloom.setSize(w / 2, h / 2);
  }

  render(scene, camera) {
    if (this.on) this.composer.render();
    else this.renderer.render(scene, camera);
  }
}
