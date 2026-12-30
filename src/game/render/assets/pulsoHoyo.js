import * as THREE from 'three';
import { CUP_R } from '../../physics.js';
import { decorLevel, disposeDecor } from './decorKit.js';

// Latido del hoyo (theme.decor.cupPulse, La Gran Operación): con cada pulso sale del hoyo una onda hacia fuera, y tras ella
// otra más floja (el «pum-pum» del corazón). Nace redonda, se abre en forma de corazón y se apaga al alejarse; por donde pasa se
// encienden las venas del suelo, que nacen en el hoyo. Nada gira. Solo dibujo: una lámina pegada al suelo, por debajo de la bola, sin luces.

/** Fuerza máxima: con más, la onda taparía la bola blanca. */
export const CUP_PULSE_MAX = 0.95;
/** Segundos que vive una onda, contados en latidos, y cuánto tarda la segunda en salir tras la primera. */
export const CUP_PULSE = { life: 1.9, second: 0.28, weak: 0.5, ease: 1.7 };
const GRID = { low: [6, 32], medium: [10, 48], high: [14, 64] };
const TIME_WRAP = 1000;

/** Radio de una onda de `age` latidos: sale deprisa del filo del hoyo y frena al llegar a r. */
export const pulseRadius = (age, r) => CUP_R + (r - CUP_R) * (1 - (1 - Math.min(1, Math.max(0, age / CUP_PULSE.life))) ** CUP_PULSE.ease);

const VERTEX = /* glsl */ `
  varying vec2 vP;
  void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const FRAGMENT = /* glsl */ `
  uniform float uT; uniform float uR; uniform float uStrength;
  uniform vec3 uColor; uniform vec3 uHot; uniform vec3 uVein; uniform vec3 uShade;
  varying vec2 vP;
  #define CUP ${CUP_R.toFixed(3)}
  #define TAU 6.2831853
  float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  // distancia al hoyo medida en corazones: junto al filo es la de siempre (círculos); lejos, cada nivel es un corazón
  float beatDist(vec2 p) {
    float r = length(p), y = -p.y, ax = sqrt(p.x * p.x + 0.0012);
    float heart = length(vec2(p.x * 0.98, y + 0.1 * r - 0.62 * sqrt(ax * r))) * 1.02;
    return mix(r, heart, smoothstep(CUP * 1.1, uR * 0.42, r));
  }
  // venas: rayos torcidos que salen del hoyo; cada tramo se parte en el doble, más finos
  float veins(float r, float th) {
    float v = 0.0, n = 7.0, from = 0.0;
    for (int k = 0; k < 3; k++) {
      float wob = (vnoise(vec2(r * 4.5, float(k) * 9.1 + th * 1.2)) - 0.5) * 0.85 + (vnoise(vec2(r * 12.0 + 5.0, th * 3.0)) - 0.5) * 0.3;
      float u = th / TAU * n + wob * smoothstep(0.1, 0.6, r), id = mod(floor(u), n), off = abs(fract(u) - 0.5 - 0.22 * (h11(id + float(k) * 17.0) - 0.5));
      float w = off * TAU / n * r, wide = 0.021 / (1.0 + 0.7 * float(k)), reach = uR * (0.5 + 0.45 * h11(id * 3.1 + float(k) * 5.0));
      v = max(v, (1.0 - smoothstep(wide * 0.35, wide, w)) * smoothstep(from, from + 0.12, r) * (1.0 - smoothstep(reach * 0.7, reach, r)));
      n *= 2.0; from += 0.34;
    }
    return v;
  }
  void main() {
    float r = length(vP), th = atan(vP.y, vP.x) + 3.14159265, d = beatDist(vP), k = clamp((r - CUP) / (uR - CUP), 0.0, 1.0);
    float out1 = 1.0 - smoothstep(0.82, 1.0, k), crest = 0.0, wake = 0.0, ahead = 0.0, lit = 0.0;
    float beat = fract(uT);
    for (int i = 0; i < WAVES; i++) {
      bool weak = i >= WAVES / 2;
      float age = beat + float(weak ? i - WAVES / 2 : i) - (weak ? ${CUP_PULSE.second.toFixed(3)} : 0.0), p = age / ${CUP_PULSE.life.toFixed(3)};
      if (p <= 0.0 || p >= 1.0) continue;
      float front = CUP + (uR - CUP) * (1.0 - pow(max(1.0 - p, 1e-4), ${CUP_PULSE.ease.toFixed(3)})), amp = pow(max(1.0 - p, 1e-4), 1.15) * (weak ? ${CUP_PULSE.weak.toFixed(3)} : 1.0), g = front - d; // g > 0: la onda ya ha pasado
      float wide = mix(0.05, 0.13, p);
      crest = max(crest, amp * exp(-(g / wide) * (g / wide)));
      wake = max(wake, amp * step(0.0, g) * exp(-g / (wide * 3.6)));
      float s = (g + wide * 1.9) / wide;
      ahead = max(ahead, amp * exp(-s * s));
      lit = max(lit, amp * smoothstep(-0.02, 0.05, g) * exp(-max(g, 0.0) / 0.55));
    }
    // el filo del hoyo se enciende justo al latir
    float kick = exp(-beat * 5.0) + 0.45 * exp(-max(beat - ${CUP_PULSE.second.toFixed(3)}, 0.0) * 6.0) * step(${CUP_PULSE.second.toFixed(3)}, beat);
    float glow = kick * exp(-(r - CUP) * 7.0);
    float v = veins(r, th) * (0.16 + 1.25 * lit);
    float a = clamp(crest * 0.9 + wake * 0.3 + glow * 0.85, 0.0, 1.0);
    vec3 light = mix(uColor, uHot, clamp(crest * 1.1 + glow * 0.6, 0.0, 1.0)) * a;
    float va = clamp(v, 0.0, 0.9);
    light = max(light, mix(uVein, uHot, clamp(lit, 0.0, 1.0)) * va);
    a = max(a, va);
    float shade = 0.5 * ahead * (1.0 - a);      // sombra delante de la cresta: la onda parece levantar el suelo
    float edge = smoothstep(CUP, CUP + 0.012, r) * out1, cover = max(a, shade) * uStrength * edge;
    if (cover < 0.004) discard;
    gl_FragColor = vec4((uShade * shade + light) * uStrength * edge, cover);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/**
 * Latido con el centro del hoyo en el origen. opts: level, style (theme.decor.cupPulse), drape(x, z) (altura del suelo
 * respecto al hoyo) y still (movimiento reducido: un latido cada 4, más suave). Devuelve { group, update(t), dispose() }.
 */
export function makeCupPulse({ level, style, drape = () => 0, still = false }) {
  const q = decorLevel(level), [rings, sides] = GRID[q], pos = [], idx = [];
  for (let i = 0; i <= rings; i++) for (let j = 0; j < sides; j++) {
    const r = CUP_R + (style.r - CUP_R) * (i / rings), g = (j / sides) * Math.PI * 2, x = Math.cos(g) * r, z = Math.sin(g) * r;
    pos.push(x, drape(x, z) + 0.007, z);
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
    const a = i * sides + j, b = i * sides + ((j + 1) % sides);
    idx.push(a, b, a + sides, b, b + sides, a + sides);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const beat = style.beat * (still ? 4 : 1), uT = { value: 0 }, color = (c) => ({ value: new THREE.Color(c) });
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    name: 'cup-pulse',
    defines: { WAVES: 2 * Math.ceil(CUP_PULSE.life + CUP_PULSE.second) },
    uniforms: {
      uT, uR: { value: style.r }, uStrength: { value: Math.min(style.strength, CUP_PULSE_MAX) * (still ? 0.5 : 1) },
      uColor: color(style.color), uHot: color(style.hot), uVein: color(style.vein), uShade: color(style.shade),
    },
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, premultipliedAlpha: true,
    side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24,
  }));
  mesh.name = 'cup-pulse';
  mesh.renderOrder = -1; // antes que la sombra y el brillo de la bola
  mesh.raycast = () => {};
  const group = new THREE.Group();
  group.name = 'cup-pulse';
  group.add(mesh);
  // en latidos, y medio latido por detrás: la onda sale con el pico del monitor (vidaOperacion.js, heartbeat)
  const update = (t) => (uT.value = ((((t / beat - 0.5) % TIME_WRAP) + TIME_WRAP) % TIME_WRAP));
  update(0);
  return { group, update, dispose: () => disposeDecor(group) };
}
