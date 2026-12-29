import * as THREE from 'three';
import { fxMaterial } from '../finite.js';
import { FX_GLSL, LIQUID_GLSL, NOISE_GLSL } from './mythicGlsl.js';

// Lámina de líquido en 3D (una llamada de dibujo): la corona que salta del hoyo (oro o agua) y la ola que trepa por el
// muro y se riza sobre la bola (Marea). La forma sale de un tiro parabólico: sube, se abre y cae.

export const SHEET_CROWN = 0, SHEET_WAVE = 1;
export const CROWN_SECONDS = 1.05, WAVE_SECONDS = 1.1;
const NU = 128, NV = 14;

const VERT = `
uniform float uAge;  // segundos
uniform float uKind;
uniform float uSeed;
uniform vec4 uFit;   // ola: canto del muro, ancho a izquierda y a derecha
varying vec3 vN;
varying vec3 vW;
varying vec2 vS;
varying float vTip;
${NOISE_GLSL}
// velocidad de salida de cada dedo de la corona
float finger(float a) {
  float n = 8.0, c = a / 6.28319 * n, id = floor(c), f = fract(c) - 0.5;
  float h = h21(vec2(mod(id, n), uSeed));
  float w = max(0.0, cos(f * 3.14159)); // dedos de lados casi rectos y punta redonda
  return (smoothstep(0.30, 0.86, w) * 0.86 + 0.14 * w) * (0.40 + 0.60 * h);
}
vec3 crown(float u, float v) {
  float a = u * 6.28319, t = uAge;
  float fg = finger(a);
  float v0 = 1.45 + 1.0 * fg;
  float H = max(0.0, v0 * t - 0.5 * 5.6 * t * t) * smoothstep(0.0, 0.05, t);
  float open = 0.25 + 0.20 * (1.0 - exp(-t * 3.2));
  // la pared se abre hacia fuera al subir y las puntas se doblan por su peso
  float lean = 0.10 + 0.42 * v * v * (0.4 + t) ;
  float r = open + lean * H * 1.3 + 0.015 * sin(a * 5.0 + uSeed);
  float y = H * (v - 0.16 * v * v * v * smoothstep(0.25, 0.7, t));
  // labio: el borde es un cordón más grueso
  r += 0.018 * smoothstep(0.86, 1.0, v) * sin(v * 60.0);
  float tw = 0.10 * v * sin(a * 3.0 + uSeed);
  return vec3(cos(a + tw) * r, y - 0.012, sin(a + tw) * r);
}
vec3 wave(float u, float v) {
  float t = uAge;
  float x = mix(-uFit.y, uFit.z, u), c = (u - 0.5) * 2.0;
  float side = sqrt(max(0.0, 1.0 - c * c)) * (0.93 + 0.07 * sin(u * 11.0 + uSeed + t * 4.0));
  float rise = smoothstep(0.0, 0.26, t) * (1.0 - smoothstep(0.55, 1.05, t));
  float top = (uFit.x + 0.10) * side * rise;
  float rc = 0.15 * side * rise;                 // radio del rizo
  float s = v;
  vec3 p;
  if (s < 0.34) {                                 // base que llega por el suelo y se levanta
    float q = s / 0.34;
    p = vec3(x * (1.0 + 0.25 * (1.0 - q)), top * 0.10 * q * q, mix(0.62 * (0.4 + 0.6 * side), 0.05, q));
  } else if (s < 0.68) {                          // sube pegada al muro
    float q = (s - 0.34) / 0.34;
    p = vec3(x, mix(top * 0.10, top, q), 0.05 - 0.025 * sin(q * 3.14159));
  } else {                                        // y se riza sobre la bola
    float q = (s - 0.68) / 0.32, a = q * 3.9 * smoothstep(0.08, 0.42, t);
    float r = rc * (1.0 - 0.45 * q);
    p = vec3(x, top + sin(a) * r, 0.05 + (1.0 - cos(a)) * r);
  }
  p.x += 0.02 * sin(v * 12.0 + t * 7.0 + uSeed) * side;
  p.z += 0.018 * sin(u * 23.0 + v * 9.0 - t * 9.0);
  return p;
}
vec3 shape(float u, float v) { return uKind < 0.5 ? crown(u, v) : wave(u, v); }
void main() {
  float u = uv.x, v = uv.y;
  vec3 p = shape(u, v);
  const float e = 0.006;
  vec3 du = shape(u + e, v) - shape(u - e, v), dv = shape(u, min(1.0, v + e)) - shape(u, max(0.0, v - e));
  vec3 n = cross(dv, du);
  n = length(n) > 1e-9 ? normalize(n) : vec3(0.0, 1.0, 0.0);
  vN = mat3(modelMatrix) * n;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz;
  vS = uv;
  vTip = uKind < 0.5 ? finger(u * 6.28319) : 1.0 - abs(u - 0.5) * 2.0;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = `
uniform float uAge;
uniform float uKind;
uniform float uSeed;
uniform float uWater;
uniform float uLife;
varying vec3 vN;
varying vec3 vW;
varying vec2 vS;
varying float vTip;
${FX_GLSL}
${LIQUID_GLSL}
void main() {
  vec3 V = normalize(cameraPosition - vW), N = normalize(vN);
  if (dot(N, V) < 0.0) N = -N;
  float k = uAge / uLife;
  float r1 = vn(vS * vec2(46.0, 9.0) + vec2(uSeed, -uAge * 4.0)) - 0.5, r2 = vn(vS.yx * vec2(12.0, 40.0) + uSeed) - 0.5;
  N = normalize(N + vec3(r1, r2 * 0.6, -r1) * (uWater > 0.5 ? 0.55 : 0.28));
  // al caer la lámina se rasga en gotas
  float hole = vn(vS * vec2(34.0, 8.0) + uSeed * 3.0) + 0.25 * (1.0 - vS.y);
  if (hole < smoothstep(0.45, 1.0, k) * 1.25) discard;
  float fade = 1.0 - smoothstep(0.86, 1.0, k);
  if (uWater < 0.5) {
    vec3 c = goldLit(N, V, 0.68 + 0.32 * vS.y);
    c += sc(1.0, 0.70, 0.22) * (1.0 - vS.y) * 0.22 * (1.0 - k); // la luz del hoyo la enciende por dentro
    gl_FragColor = compose(c, fade, vec3(0.0));
  } else {
    float edge = uKind < 0.5 ? smoothstep(0.80, 0.97, vS.y) : smoothstep(0.84, 0.97, vS.y) + smoothstep(0.90, 1.0, abs(vS.x - 0.5) * 2.0) + 0.7 * smoothstep(0.07, 0.0, vS.y);
    float veins = smoothstep(0.62, 0.74, vn(vS * vec2(26.0, 7.0) + vec2(0.0, -uAge * 3.0))) * 0.55;
    float foam = clamp(edge * (0.55 + r1 * 1.3) + veins * vS.y, 0.0, 1.0);
    gl_FragColor = waterLit(N, V, foam, fade * 0.92);
  }
}`.replace('smoothstep(0.07, 0.0, vS.y)', 'fall(0.0, 0.07, vS.y)');

export class LiquidSheet {
  constructor(scene, { water = false } = {}) {
    this.t = -1;
    this.life = 1;
    this.geo = new THREE.PlaneGeometry(1, 1, NU, NV);
    this.mat = fxMaterial({
      uniforms: { uAge: { value: 0 }, uKind: { value: 0 }, uSeed: { value: 0 }, uWater: { value: water ? 1 : 0 }, uLife: { value: 1 }, uFit: { value: new THREE.Vector4() } },
      vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: !water, premultipliedAlpha: true, side: THREE.DoubleSide,
    });
    this.obj = new THREE.Mesh(this.geo, this.mat);
    this.obj.frustumCulled = false;
    this.obj.visible = false;
    this.obj.renderOrder = 3;
    scene.add(this.obj);
  }

  #start(kind, life, seed) {
    this.t = 0;
    this.life = life;
    const u = this.mat.uniforms;
    u.uKind.value = kind; u.uLife.value = life; u.uSeed.value = seed; u.uAge.value = 0;
    this.obj.visible = true;
  }

  /** Corona alrededor del hoyo, con el suelo a la altura `y`. */
  crown(x, y, z, seed) {
    this.#start(SHEET_CROWN, CROWN_SECONDS, seed);
    this.obj.position.set(x, y, z);
    this.obj.rotation.y = 0;
  }

  /** Ola contra un muro: (x, z) en la cara, `y` del suelo, `rise` hasta el canto, `left`/`right` el ancho disponible. */
  wave(x, y, z, nx, nz, rise, left, right, seed) {
    this.#start(SHEET_WAVE, WAVE_SECONDS, seed);
    this.obj.position.set(x, y, z);
    this.obj.rotation.y = Math.atan2(nx, nz);
    this.mat.uniforms.uFit.value.set(rise, Math.min(0.55, left), Math.min(0.55, right), 0);
  }

  update(dt) {
    if (this.t < 0) return;
    this.t += dt;
    if (this.t >= this.life) { this.clear(); return; }
    this.mat.uniforms.uAge.value = this.t;
  }

  clear() {
    this.t = -1;
    this.obj.visible = false;
  }

  dispose() {
    this.obj.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}
