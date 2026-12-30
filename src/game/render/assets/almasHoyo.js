import * as THREE from 'three';
import { CUP_R } from '../../physics.js';
import { decorLevel, disposeDecor } from './decorKit.js';

// Almas en pena que el hoyo se traga (theme.decor.cupSouls): cada una nace lejos, da vueltas pegada a la piedra con su
// estela detrás, y cae por el filo. Debajo, una sombra de bruma que gira a jirones y la escarcha de las grietas, que se
// enciende al caer un alma. Solo dibujo: una lámina sobre la losa, por debajo de la bola, sin luces. Una llamada.

/** Fuerza máxima: con más, las almas competirían con la bola. */
export const CUP_SOULS_MAX = 0.95;
export const CUP_SOULS_COUNT = { low: 4, medium: 5, high: 6 };
const GRID = { low: [5, 28], medium: [8, 40], high: [10, 56] };
const TIME_WRAP = 1000;

const VERTEX = /* glsl */ `
  varying vec2 vP;
  void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const FRAGMENT = /* glsl */ `
  uniform float uT; uniform float uSpeed; uniform float uR; uniform float uStrength;
  uniform vec3 uColor; uniform vec3 uHot; uniform vec3 uFrost; uniform vec3 uShade;
  varying vec2 vP;
  #define CUP ${CUP_R.toFixed(3)}
  #define TAU 6.2831853
  #define TURNS 1.35
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  // camino de un alma: a la vida p (0 nace, 1 cae) le toca este radio, cada vez más deprisa
  float radius(float p) { return mix(uR * 0.86, CUP, pow(p, 1.5)); }
  void main() {
    float r = length(vP), th = atan(vP.y, vP.x + 1e-5), k = clamp((r - CUP) / (uR - CUP), 0.0, 1.0);
    float turn = uT * uSpeed * TAU; // vueltas enteras cada TIME_WRAP
    // bruma oscura que gira a jirones: sin ella, lo pálido no se leería sobre la losa clara
    float sw = th + 1.6 * log(r + 0.1) - turn;
    vec2 q = vec2(cos(sw), sin(sw)) * (1.1 + r * 1.7);
    float n = vnoise(q * 1.7 + 7.0) * 0.6 + vnoise(q * 4.3) * 0.4;
    float shade = smoothstep(0.0, 0.5, (1.0 - k) * 0.85 + (n - 0.55) * 0.9) * (1.0 - smoothstep(0.7, 1.0, k)) * 0.62;
    vec3 light = vec3(0.0);
    float a = 0.0, gulp = 0.0, hole = 0.0;
    for (int i = 0; i < SOULS; i++) {
      float fi = float(i), p = fract(uT * uSpeed + fi / float(SOULS)), a0 = fi * 2.399;
      float show = smoothstep(0.0, 0.16, p) * (1.0 - smoothstep(0.97, 1.0, p));
      gulp += smoothstep(0.86, 1.0, p) + (1.0 - smoothstep(0.0, 0.1, p));
      // estela: el propio camino, hacia atrás desde la cabeza. Ondea y se afina hasta deshacerse
      float hr = radius(p), ha = a0 + p * TURNS * TAU, da = ha - th;
      float back = (da - TAU * floor(da / TAU + 0.02)) / (TURNS * TAU), old = clamp(back / 0.36, 0.0, 1.0);
      float off = abs(r - radius(max(p - back, 0.0)) - 0.045 * old * sin(back * 34.0 - turn * 9.0 + fi));
      float wide = mix(0.13, 0.03, old) * (0.75 + 0.5 * vnoise(vec2(back * 16.0 + fi * 9.0, fi)));
      float tail = (1.0 - smoothstep(wide * 0.1, wide, off)) * smoothstep(-0.02, 0.01, back) * pow(1.0 - old, 1.5) * smoothstep(-0.02, 0.05, p - back);
      tail *= 0.55 + 0.65 * vnoise(vec2(back * 30.0 + fi * 9.0 + turn * 3.0, r * 18.0));
      // cabeza: encapuchada, mira hacia donde va, con cuencas y boca vacías
      vec2 at = vec2(cos(ha), sin(ha)), side = vec2(-at.y, at.x);
      float dr = -1.5 * sqrt(max(p, 0.001)) * (uR * 0.86 - CUP);
      vec2 fwd = normalize(at * dr + side * hr * TURNS * TAU), d = vP - at * hr;
      vec2 l = vec2(dot(d, vec2(-fwd.y, fwd.x)), dot(d, fwd)) / 0.19;
      float skull = 1.0 - smoothstep(0.45, 1.0, length(vec2(l.x * (1.12 - 0.22 * l.y), l.y * 0.86)));
      float eyes = 1.0 - smoothstep(0.1, 0.24, length(vec2(abs(l.x) - 0.27, (l.y - 0.12 - 0.35 * (abs(l.x) - 0.27)) * 0.8)));
      float mouth = 1.0 - smoothstep(0.08, 0.22, length(vec2(l.x, (l.y + 0.42) * 0.45)));
      float s = max(tail * 0.66, skull * 0.72) * show;
      light = max(light, mix(uColor, uHot, clamp(skull * 0.85 + tail * 0.25, 0.0, 1.0)) * s);
      a = max(a, s);
      hole = max(hole, max(eyes, mouth) * skull * show);
    }
    // escarcha: grietas finas que salen del filo y se encienden cuando cae un alma
    float cr = min(abs(vnoise(vP * 4.5 + 3.0) - 0.5), abs(vnoise(vP * 7.0 + 11.0) - 0.5) + 0.02);
    float frost = (1.0 - smoothstep(0.0, 0.06, cr)) * pow(1.0 - k, 2.2) * (0.3 + 0.65 * clamp(gulp, 0.0, 1.0));
    float rim = pow(1.0 - k, 9.0) * clamp(gulp, 0.0, 1.0) * 0.4 * (0.5 + n);
    light = max(light, uFrost * max(frost, rim) * 0.8);
    a = max(a, max(frost, rim) * 0.7);
    light *= 1.0 - 0.94 * hole;
    float edge = smoothstep(CUP, CUP + 0.015, r);
    float cover = max(shade, max(a, hole) * 0.85) * uStrength * edge;
    if (cover < 0.004) discard;
    gl_FragColor = vec4((uShade * shade * (1.0 - a) + light) * uStrength * edge, cover);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/**
 * Almas con el centro del hoyo en el origen. opts: level, style (theme.decor.cupSouls), drape(x, z) (altura del suelo
 * respecto al hoyo) y still (movimiento reducido). Devuelve { group, update(t), dispose() }.
 */
export function makeCupSouls({ level, style, drape = () => 0, still = false }) {
  const q = decorLevel(level), [rings, sides] = GRID[q], pos = [], idx = [];
  for (let i = 0; i <= rings; i++) {
    const r = CUP_R + (style.r - CUP_R) * (i / rings);
    for (let j = 0; j < sides; j++) {
      const g = (j / sides) * Math.PI * 2, x = Math.cos(g) * r, z = Math.sin(g) * r;
      pos.push(x, drape(x, z) + 0.007, z);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j, b = i * sides + ((j + 1) % sides);
      idx.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  // un número entero de vidas en TIME_WRAP: no salta al dar la vuelta
  const speed = Math.max(1, Math.round((still ? 0.1 : 1) * style.speed * TIME_WRAP)) / TIME_WRAP;
  const uT = { value: 0 }, color = (c) => ({ value: new THREE.Color(c) });
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    name: 'cup-souls',
    defines: { SOULS: CUP_SOULS_COUNT[q] },
    uniforms: {
      uT, uSpeed: { value: speed }, uR: { value: style.r }, uStrength: { value: Math.min(style.strength, CUP_SOULS_MAX) },
      uColor: color(style.color), uHot: color(style.hot), uFrost: color(style.frost), uShade: color(style.shade),
    },
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, premultipliedAlpha: true,
    side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24,
  }));
  mesh.name = 'cup-souls';
  mesh.renderOrder = -1; // antes que la sombra y el brillo de la bola
  mesh.raycast = () => {};
  const group = new THREE.Group();
  group.name = 'cup-souls';
  group.add(mesh);
  return { group, update: (t) => (uT.value = t % TIME_WRAP), dispose: () => disposeDecor(group) };
}
