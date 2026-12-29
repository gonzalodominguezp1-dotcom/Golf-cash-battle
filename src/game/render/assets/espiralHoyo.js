import * as THREE from 'three';
import { CUP_R } from '../../physics.js';
import { decorLevel, disposeDecor } from './decorKit.js';

// Espiral de luz tenue alrededor del hoyo (theme.decor.cupSwirl). Solo dibujo: una lámina pegada al césped (sigue el embudo
// de la plaza), por debajo de la bola y con un tope de fuerza, así que la bola y el hoyo se ven siempre. Una llamada.

export const CUP_SWIRL_CALLS = 1;
/** Fuerza máxima: con más, la espiral competiría con la bola. */
export const CUP_SWIRL_MAX = 0.6;
const GRID = { low: [5, 24], medium: [8, 36], high: [10, 48] };
const TIME_WRAP = 1000;

const VERTEX = /* glsl */ `
  varying vec2 vP;
  void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const FRAGMENT = /* glsl */ `
  uniform float uTurn; uniform float uR; uniform float uStrength; uniform vec3 uColor; uniform vec3 uHot;
  varying vec2 vP;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
    float r = length(vP), k = r / uR;
    float ang = 2.1 * log(max(r, 0.05)) + uTurn;
    float c = cos(ang), s = sin(ang);
    vec2 q = mat2(c, -s, s, c) * vP; // plano retorcido: el ruido se estira en espiral
    float n = vnoise(q * 3.4 / (0.35 + r)) * 0.62 + vnoise(q * 9.0 / (0.35 + r) + 5.0) * 0.38;
    float arm = 0.5 + 0.5 * sin(3.0 * (atan(vP.y, vP.x + 1e-4) + ang) + (vnoise(q * 1.6 / (0.35 + r) + 2.0) - 0.5) * 2.6);
    float line = pow(arm, 7.0) * (0.45 + 0.9 * n) + pow(arm, 2.0) * 0.13;
    float fade = smoothstep(${(CUP_R * 1.0).toFixed(3)}, ${(CUP_R + 0.12).toFixed(3)}, r) * pow(max(0.0, 1.0 - k), 1.25);
    float a = line * fade * uStrength * 1.7;
    if (a < 0.004) discard;
    gl_FragColor = vec4(mix(uColor, uHot, clamp(pow(arm, 14.0) * (1.0 - k), 0.0, 1.0)) * a, a * 0.35);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/**
 * Espiral con el centro del hoyo en el origen. opts: level, style (theme.decor.cupSwirl), drape(x, z) (altura del césped
 * respecto al hoyo) y still (movimiento reducido). Devuelve { group, light, update(t), dispose() }.
 */
export function makeCupSwirl({ level, style, drape = () => 0, still = false }) {
  const [rings, sides] = GRID[decorLevel(level)];
  const pos = [], idx = [];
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
  const uTurn = { value: 0 };
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    name: 'cup-swirl',
    uniforms: {
      uTurn, uR: { value: style.r }, uStrength: { value: Math.min(style.strength, CUP_SWIRL_MAX) },
      uColor: { value: new THREE.Color(style.color) }, uHot: { value: new THREE.Color(style.hot) },
    },
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, premultipliedAlpha: true,
    side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
  }));
  mesh.name = 'cup-swirl';
  mesh.renderOrder = -1; // antes que la sombra y el brillo de la bola
  mesh.raycast = () => {};
  const light = new THREE.PointLight(style.light, style.lightPower, 3, 1.6);
  light.position.y = 0.45;
  const group = new THREE.Group();
  group.name = 'cup-swirl';
  group.add(mesh, light);
  const spin = (still ? 0.1 : 1) * style.speed * Math.PI * 2;
  // el giro da vueltas enteras en TIME_WRAP: no salta
  const lap = Math.PI * 2 * Math.max(1, Math.round((spin * TIME_WRAP) / (Math.PI * 2)));
  return {
    group,
    light,
    update: (t) => (uTurn.value = ((t % TIME_WRAP) / TIME_WRAP) * lap),
    dispose: () => disposeDecor(group),
  };
}
