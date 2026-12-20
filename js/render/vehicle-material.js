// The cars' materials. Every body is drawn with one physically based material per model
// (sky reflections come from scene.environment, a clearcoat over the paint); the vertices say
// what each part is made of (vehicle-shape.js ZONE/LIGHT), and per-instance attributes carry
// the paint, livery, lamp states and damage. Wheels get a simpler standard material, and the
// shadow blobs and headlight pools under the cars are tiny instanced quads.
import * as THREE from 'three';
import { carAtlas } from './vehicle-tex.js';

// Shared across all car materials: time (lamp blinking) and how dark it is (0 day .. 1 night).
export const carUniforms = { uTime: { value: 0 }, uLit: { value: 0 } };

const NOISE = /* glsl */`
float cHash(float n) { return fract(sin(n) * 43758.5453123); }
float cHash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float cNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cHash3(i), cHash3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(cHash3(i + vec3(0.0, 1.0, 0.0)), cHash3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(cHash3(i + vec3(0.0, 0.0, 1.0)), cHash3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(cHash3(i + vec3(0.0, 1.0, 1.0)), cHash3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
`;

const BODY_VERT_HEAD = /* glsl */`
attribute vec4 aMat;
attribute vec3 iPaint;
attribute vec3 iPaint2;
attribute vec4 iState;
attribute vec4 iInfo;
uniform float uTime;
uniform float uLit;
uniform vec4 uShape;
varying vec4 vMat;
varying vec3 vObj;
varying vec2 vCarUv;
varying vec3 vEmit;
varying float vDent;
flat varying vec3 vPaint;
flat varying vec3 vPaint2;
flat varying vec4 vInfo;
${NOISE}
// What a lamp gives off (linear HDR; the glow pass picks up anything much over 1).
vec3 lampLight(float id, vec3 p) {
  float run = iState.x, brk = iState.y, rev = iState.z, flags = iState.w, lit = uLit;
  float t = uTime + iInfo.z * 5.37;
  vec3 e = vec3(0.0);
  if (id < 1.5) e = vec3(1.0, 0.93, 0.82) * run * (0.3 + 5.0 * lit);
  else if (id < 2.5) e = vec3(0.9, 0.94, 1.0) * run * (2.4 + 1.6 * lit);
  else if (id < 3.5) e = vec3(1.0, 0.035, 0.02) * (run * (0.6 + 4.8 * lit) + brk * 11.0);
  else if (id < 4.5) e = vec3(1.0, 0.035, 0.02) * brk * 13.0;
  else if (id < 5.5) e = vec3(1.0, 0.97, 0.92) * rev * 5.0;
  else if (id < 7.5) {
    float on = mod(floor(flags / (id < 6.5 ? 2.0 : 4.0)), 2.0);
    e = vec3(1.0, 0.4, 0.03) * on * step(0.5, fract(t * 1.6)) * 9.0;
  } else if (id < 10.5) {
    // a double flash, left side then right side, white strobes in between
    float siren = mod(flags, 2.0);
    float ph = fract(t * 1.3), q = fract(ph * 2.0), second = step(0.5, ph);
    float dbl = step(q, 0.14) + step(0.24, q) * step(q, 0.38);
    if (id < 8.5) e = vec3(1.0, 0.04, 0.05) * (1.0 - second) * dbl * 18.0;
    else if (id < 9.5) e = vec3(0.08, 0.25, 1.0) * second * dbl * 13.0;
    else e = vec3(1.0) * step(0.62, q) * step(q, 0.7) * 6.0;
    e *= siren;
  } else if (id < 11.5) e = vec3(1.0, 0.93, 0.75) * run * (0.45 + 2.6 * lit);
  else e = vec3(1.0, 0.96, 0.88) * run * 0.6 * lit;
  // smashed lamps stay dark: more of them the worse the damage
  float side = (id < 3.5 || (id > 4.5 && id < 7.5)) ? sign(p.x) : 0.0;
  float broke = smoothstep(0.35, 1.0, iInfo.x) * 0.85;
  return e * step(broke, cHash(iInfo.z * 91.7 + id * 7.13 + side * 3.1));
}
`;

const BODY_VERT_MAIN = /* glsl */`
#include <begin_vertex>
vMat = aMat; vObj = position; vCarUv = uv;
vPaint = iPaint; vPaint2 = iPaint2; vInfo = iInfo;
vEmit = aMat.w > 0.5 ? lampLight(aMat.w, position) : vec3(0.0);
// dents: a noise field pushes the skin in towards the middle of the car (by position only, so
// the panels stay joined up), deeper with damage
float dk = smoothstep(0.3, 1.0, iInfo.x);
vDent = 0.0;
if (dk > 0.0) {
  float n = cNoise(position * vec3(2.3, 2.9, 1.7) + iInfo.z * 13.0);
  float d = smoothstep(0.45, 0.8, n) * dk;
  vec3 dir = normalize(vec3(position.x, (position.y - uShape.y) * 0.7, position.z * 0.2) + 1e-4);
  transformed -= dir * d * 0.085;
  vDent = d;
}
`;

const BODY_FRAG_HEAD = /* glsl */`
uniform sampler2D uAtlas;
uniform vec4 uLiv;
uniform vec4 uSeamZ;
uniform vec4 uSeamY;
uniform vec4 uShape;
varying vec4 vMat;
varying vec3 vObj;
varying vec2 vCarUv;
varying vec3 vEmit;
varying float vDent;
flat varying vec3 vPaint;
flat varying vec3 vPaint2;
flat varying vec4 vInfo;
// a thin line, fading out once it is narrower than a pixel
float cLine(float d, float w, float fw) { return (1.0 - smoothstep(w, w + fw, abs(d))) * min(1.0, 2.0 * w / fw); }
`;

// At color_fragment: what this pixel is made of.
const BODY_FRAG_COLOR = /* glsl */`
#include <color_fragment>
float zone = vMat.x;
float cRough = vMat.y, cMetal = vMat.z, cCoat = 0.0;
// derivatives outside any branch
float fwz = max(fwidth(vObj.z), 1e-4), fwy = max(fwidth(vObj.y), 1e-4), fwx = max(fwidth(vObj.x), 1e-4);
vec2 cUv = vCarUv;
if (vMat.w > 11.5) {
  float k = vInfo.w;
  cUv = (vec2(mod(k, 8.0), 7.0 - floor(k / 8.0)) + vCarUv) / 8.0;
}
vec4 cTex = texture2D(uAtlas, cUv);
if ((zone > 0.5 && zone < 1.5) || (zone > 2.5 && zone < 3.5)) {
  vec3 col = vPaint;
  float liv = vInfo.y;
  float belt = uLiv.x + uLiv.y * vObj.z;
  float onSide = step(uShape.z * 0.72, abs(vObj.x));
  if (liv > 0.5 && liv < 1.5) {
    // police: dark nose and tail, light doors and roof, a stripe along the doors
    float ends = max(smoothstep(-fwz, fwz, vObj.z - uSeamZ.x), smoothstep(-fwz, fwz, uSeamZ.z - vObj.z));
    col = mix(col, vPaint2, ends);
    float sy = belt - uLiv.z;
    float stripe = onSide * (1.0 - ends) * smoothstep(-fwy, fwy, vObj.y - (sy - 0.035)) * smoothstep(-fwy, fwy, (sy + 0.035) - vObj.y);
    col = mix(col, vec3(0.03, 0.12, 0.42), stripe);
  } else if (liv > 1.5 && liv < 2.5) {
    // taxi: a chequer band along the sides
    float sy = belt - 0.17;
    float band = onSide * smoothstep(-fwy, fwy, vObj.y - (sy - 0.035)) * smoothstep(-fwy, fwy, (sy + 0.035) - vObj.y);
    float chk = mod(floor(vObj.z / 0.07) + floor((vObj.y - sy) / 0.035 + 2.0), 2.0);
    col = mix(col, mix(vPaint2, col, chk), band * step(uSeamZ.z, vObj.z) * step(vObj.z, uSeamZ.x));
  } else if (liv > 2.5 && liv < 3.5) {
    // twin stripes over the top, nose to tail
    float ax = abs(vObj.x);
    float s = smoothstep(-fwx, fwx, ax - 0.07) * smoothstep(-fwx, fwx, 0.19 - ax) * smoothstep(-fwy, fwy, vObj.y - (belt - 0.08));
    col = mix(col, vPaint2, s);
  } else if (liv > 3.5 && liv < 4.5) {
    // a side stripe low on the doors, fading out towards the nose
    float sy = uSeamY.x + 0.13;
    float s = onSide * smoothstep(-fwy, fwy, vObj.y - (sy - 0.04)) * smoothstep(-fwy, fwy, (sy + 0.04) - vObj.y) * (1.0 - smoothstep(uShape.x * 0.3, uShape.x - 0.2, vObj.z));
    col = mix(col, vPaint2, s);
  } else if (liv > 4.5) {
    // a contrast roof
    col = mix(col, vPaint2, smoothstep(-fwy, fwy, vObj.y - (belt + 0.07)) * step(abs(vObj.z), uShape.x - 0.35));
  }
  if (zone < 1.5) {
    // door shut lines on the sides, between the sill and the belt
    float inY = smoothstep(-fwy, fwy, vObj.y - uSeamY.x) * smoothstep(-fwy, fwy, (belt - 0.03) - vObj.y) * onSide;
    float seam = max(max(cLine(vObj.z - uSeamZ.x, 0.002, fwz), cLine(vObj.z - uSeamZ.y, 0.002, fwz)), max(cLine(vObj.z - uSeamZ.z, 0.002, fwz), cLine(vObj.z - uSeamZ.w, 0.002, fwz)));
    col *= 1.0 - 0.75 * seam * inY;
    // metallic or solid paint, per car; fleet cars are solid
    float metallic = step(0.45, fract(vInfo.z * 7.31)) * step(vInfo.y, 0.5);
    cMetal = 0.42 * metallic;
    cRough = mix(0.46, 0.34, metallic);
    cCoat = 1.0;
    diffuseColor.rgb = col;
  } else {
    // decals: the picture over whatever paint is under it
    diffuseColor.rgb = mix(col, cTex.rgb, cTex.a);
    if (vMat.w > 10.5) diffuseColor.rgb = cTex.rgb;
  }
}
// soot on a wreck
diffuseColor.rgb *= 1.0 - 0.5 * smoothstep(0.6, 1.0, vInfo.x);
`;

const BODY_FRAG_NORMAL = /* glsl */`
#include <normal_fragment_maps>
vec3 cFaceN = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
normal = normalize(mix(normal, cFaceN, clamp(vDent * 1.5, 0.0, 1.0)));
`;

const BODY_FRAG_CLEARCOAT_N = /* glsl */`
#include <clearcoat_normal_fragment_maps>
#ifdef USE_CLEARCOAT
clearcoatNormal = normalize(mix(clearcoatNormal, cFaceN, clamp(vDent * 1.5, 0.0, 1.0)));
#endif
`;

const BODY_FRAG_EMIT = /* glsl */`
#include <emissivemap_fragment>
totalEmissiveRadiance += (zone > 2.5 && zone < 3.5) ? vEmit * diffuseColor.rgb : vEmit;
`;

const CLEARCOAT_AMOUNT = /* glsl */`
#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat *= cCoat;
#endif
`;

// The sky map has no ground in it, so reflections that point downwards are dimmed; glass gets
// a stronger reflection than the coefficient alone would give.
const ENV_TWEAK = /* glsl */`
#include <lights_fragment_maps>
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
{
  vec3 cR = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
  radiance *= mix(0.16, 1.0, smoothstep(-0.12, 0.05, cR.y)) * ((zone > 1.5 && zone < 2.5) ? 1.35 : 1.0);
  #ifdef USE_CLEARCOAT
  vec3 cRc = inverseTransformDirection(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix);
  clearcoatRadiance *= mix(0.16, 1.0, smoothstep(-0.12, 0.05, cRc.y));
  #endif
}
#endif
`;

function bodyCompile(shader) {
  const u = this.userData.uniforms;
  Object.assign(shader.uniforms, u, carUniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${BODY_VERT_HEAD}`)
    .replace('#include <begin_vertex>', BODY_VERT_MAIN);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${BODY_FRAG_HEAD}`)
    .replace('#include <color_fragment>', BODY_FRAG_COLOR)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = cRough;')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = cMetal;')
    .replace('#include <normal_fragment_maps>', BODY_FRAG_NORMAL)
    .replace('#include <clearcoat_normal_fragment_maps>', BODY_FRAG_CLEARCOAT_N)
    .replace('#include <emissivemap_fragment>', BODY_FRAG_EMIT)
    .replace('#include <lights_physical_fragment>', CLEARCOAT_AMOUNT)
    .replace('#include <lights_fragment_maps>', ENV_TWEAK);
}

// One body material per model (they share one shader program; only the uniforms differ).
export function bodyMaterial(car) {
  const m = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 1, metalness: 1,
    clearcoat: 1, clearcoatRoughness: 0.06,
  });
  m.userData.uniforms = {
    uAtlas: { value: carAtlas() },
    uLiv: { value: new THREE.Vector4(...car.liv) },
    uSeamZ: { value: new THREE.Vector4(...car.seamZ) },
    uSeamY: { value: new THREE.Vector4(...car.seamY) },
    uShape: { value: new THREE.Vector4(...car.shape) },
  };
  m.onBeforeCompile = bodyCompile;
  m.customProgramCacheKey = () => 'car-body-1';
  return m;
}

const WHEEL_VERT = /* glsl */`
#include <common>
attribute vec4 aMat;
attribute vec3 iRim;
varying vec4 vMat;
flat varying vec3 vRim;
`;
const WHEEL_FRAG = /* glsl */`
#include <common>
varying vec4 vMat;
flat varying vec3 vRim;
`;
let wheelMat = null;
export function wheelMaterial() {
  if (wheelMat) return wheelMat;
  wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  wheelMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', WHEEL_VERT)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat; vRim = iRim;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', WHEEL_FRAG)
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (vMat.x > 3.5) diffuseColor.rgb = vRim;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vMat.y;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vMat.z;')
      .replace('#include <lights_fragment_maps>', ENV_TWEAK.replace('((zone > 1.5 && zone < 2.5) ? 1.35 : 1.0)', '1.0'));
  };
  wheelMat.customProgramCacheKey = () => 'car-wheel-1';
  return wheelMat;
}

// Soft dark blobs under the cars (contact shadow), and pools of light ahead of lit headlamps.
// Both are unit quads on the ground, placed per instance; iData.x is the strength.
const GROUND_VERT = /* glsl */`
attribute vec4 iData;
varying vec2 vQ;
varying float vK;
#include <common>
#include <fog_pars_vertex>
void main() {
  vQ = position.xz * 2.0;
  vK = iData.x;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;
export function blobMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    vertexShader: GROUND_VERT,
    fragmentShader: /* glsl */`
      varying vec2 vQ; varying float vK;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec2 q = abs(vQ);
        float d = length(max(q - vec2(0.55, 0.75), 0.0)) / 0.35;
        float a = (1.0 - smoothstep(0.0, 1.0, d)) * vK;
        gl_FragColor = vec4(vec3(0.0), a * 0.62);
        #ifdef USE_FOG
        gl_FragColor.a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
        #endif
      }`,
  });
}
export function poolMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    uniforms: {},
    vertexShader: GROUND_VERT.replace('#include <fog_pars_vertex>', '').replace('#include <fog_vertex>', ''),
    fragmentShader: /* glsl */`
      varying vec2 vQ; varying float vK;
      void main() {
        // a fan of light: bright near the car, spreading and fading ahead
        float t = vQ.y * 0.5 + 0.5;
        float w = mix(0.35, 1.0, t);
        float side = 1.0 - smoothstep(0.55 * w, w, abs(vQ.x));
        float along = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.45, 1.0, t));
        gl_FragColor = vec4(vec3(1.0, 0.9, 0.72) * side * along * vK * 0.13, 1.0);
      }`,
  });
}
