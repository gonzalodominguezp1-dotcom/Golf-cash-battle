import * as THREE from 'three';
import { DecorBuilder, decorLevel, disposeDecor, FOG_AMOUNT_GLSL, glowLambert, ownRng, POINT_SIZE_GLSL, trackViewport } from './decorKit.js';

// Antorchas del decorado (2026-12-01, diseño con visto bueno del usuario). SOLO EN EL LABORATORIO: ningún hoyo las usa.
// Las de antes solo estaban en La Herradura y salían del agua; se quitaron. Para usarlas hacen falta sitios en tierra firme.
//
// - Cuerpo: TODAS en una malla (base de piedra, caña de bambú con un nudo, cesta abierta y brasas).
// - Fuego: un THREE.Points con un punto por antorcha que dibuja a la vez la llama, dos chispas y el halo. Con el
//   cuerpo, 2 llamadas haya las que haya (antes, 2 + 2 por antorcha).
// - La llama nace siempre en la cesta: el punto se coloca desde su base en pantalla, también cuando llega al tope de
//   píxeles y se encoge.
// - Sin luces: la PointLight (fase F2) la pone quien las coloque, en TORCH_LIGHT_Y.
// - El movimiento va en el sombreador, con vueltas enteras en TIME_WRAP: no salta. En JS solo cambia uTime.
// - La calidad solo cambia las caras y el tope de píxeles. rng: una tirada (giro de cada antorcha y fase de su llama).

export const TORCH_RNG_DRAWS = 1;
export const TORCH_CALLS = 2;
/** Triángulos por antorcha, exactos (la de antes: 72 en todas las calidades). */
export const TORCH_BUDGET = { low: 51, medium: 62, high: 72 };
/** Altura (m) de las brasas, donde nace la llama, y de la luz de la antorcha de antes. */
export const TORCH_FIRE_Y = 1.5;
export const TORCH_LIGHT_Y = 1.7;

/** Estilos. Al usarla en un tema, su estilo se copia entero a la ficha del tema (themeDecor.js, `torches`). */
export const TORCH_STYLES = {
  tiki: {
    stone: 0x6f6a62, // base
    cane: 0xb98a4a, // caña
    knot: 0x6b4423, // nudo y pie de la caña
    basket: 0x7a4a24, // cesta
    rim: 0xd9a760, // borde de la cesta
    ember: 0xff5a14, // brasas
    flame: [0xfff1b0, 0xffa01e, 0xe8380a], // corazón, cuerpo y punta de la llama
    halo: 0xff7a20,
    size: 1.3, // lado (m) del punto: la llama mide 0,4 veces esto
  },
};

const CANE_SIDES = { low: 3, medium: 4, high: 4 };
const BASKET_SIDES = { low: 5, medium: 6, high: 8 };
const BASE_SIDES = 4;
const MAX_PX = { low: 128, medium: 192, high: 288 };
const TIME_WRAP = 120;
// dónde está la base de la llama dentro del punto (de -1, abajo, a 1, arriba) y cuánto mide
const FLAME_BASE = -0.3, FLAME_HEIGHT = 0.8;

const FIRE_VERTEX = [
  '#include <fog_pars_vertex>',
  POINT_SIZE_GLSL,
  'attribute float aPhase;',
  'uniform float uSize;',
  'uniform float uTime;',
  'varying vec3 vWave;', // ángulos del vaivén, del borde y del parpadeo
  'varying vec2 vSpark;', // por dónde va cada chispa (0 nace .. 1 se apaga)
  'const float TAU = 6.28318531;',
  'void main() {',
  '  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
  '  gl_Position = projectionMatrix * mvPosition;',
  '  gl_PointSize = clamp(pointPx(uSize, mvPosition), 1.0, uMaxPt);',
  // sube el punto lo justo para que la base de la llama caiga en las brasas, mida lo que mida en pantalla
  `  gl_Position.y += ${(-FLAME_BASE / 2).toFixed(3)} * gl_PointSize / max(uHalfH, 1.0) * gl_Position.w;`,
  `  float u = uTime / ${TIME_WRAP.toFixed(1)};`,
  '  float k = aPhase / TAU;',
  '  vWave = TAU * fract(vec3(u * 66.0 + k, u * 190.0 + k * 2.0, u * 150.0 + k * 3.0));',
  '  vSpark = fract(vec2(u * 85.0 + k, u * 61.0 + k + 0.5));',
  '  #include <fog_vertex>',
  '}',
].join('\n');

const FIRE_FRAGMENT = [
  '#include <common>',
  '#include <fog_pars_fragment>',
  FOG_AMOUNT_GLSL,
  'uniform vec3 uCore;',
  'uniform vec3 uBody;',
  'uniform vec3 uTip;',
  'uniform vec3 uHalo;',
  'varying vec3 vWave;',
  'varying vec2 vSpark;',
  // chispa: un punto que sube desde la llama, se aparta y se apaga
  'float spark(vec2 p, float life, float side) {',
  '  vec2 at = vec2(side * (0.05 + 0.22 * life), 0.1 + 0.8 * life);',
  '  return (1.0 - smoothstep(0.015, 0.045, length(p - at))) * smoothstep(0.0, 0.15, life) * (1.0 - smoothstep(0.5, 1.0, life));',
  '}',
  'void main() {',
  '  vec2 p = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y) * 2.0 - 1.0;',
  '  float flick = 1.0 + 0.08 * sin(vWave.z) + 0.05 * sin(vWave.y + 1.3);',
  '  float r = length(p);',
  '  if (r >= 1.0) discard;',
  '  float glow = (1.0 - r) * (1.0 - r) * 0.38 * flick;',
  // h: 0 en las brasas, 1 en la punta (la punta sube y baja con el parpadeo)
  `  float h = (p.y - (${FLAME_BASE.toFixed(2)})) / (${FLAME_HEIGHT.toFixed(2)} * flick);`,
  '  float up = clamp(h, 0.0, 1.0);',
  // la base no se mueve; la punta se mece y el borde ondula hacia arriba
  '  float x = p.x - up * up * (0.13 * sin(vWave.x + up * 2.0) + 0.05 * sin(vWave.y - up * 5.0));',
  '  float wide = 0.21 * sqrt(1.0 - up) * smoothstep(-0.12, 0.28, h) * (1.0 + 0.14 * up * sin(up * 11.0 - vWave.y + x * 6.0));',
  '  float d = abs(x) / max(wide, 0.001);',
  '  float inside = step(-0.12, h) * step(h, 1.0);',
  '  float flame = (1.0 - smoothstep(0.65, 1.0, d)) * inside;',
  '  float core = (1.0 - smoothstep(0.1, 0.75, d + up * 0.9)) * inside;',
  '  vec3 col = mix(uBody, uTip, smoothstep(0.35, 1.0, up + 0.25 * d));',
  '  col = mix(col, uCore, core);',
  '  float sp = max(spark(p, vSpark.x, 1.0), spark(p, vSpark.y, -1.0));',
  // halo + llama + chispas. La intensidad va en el alfa y el color, a tope: si se apagara el color, la conversión a
  // sRGB (en Bajo se hace aquí; con resplandor, después) ensancharía el halo en Bajo
  '  vec3 light = uHalo * glow + col * flame * 0.95 + uBody * sp;',
  '  float power = max(light.r, max(light.g, light.b));',
  '  if (power < 0.004) discard;',
  '  gl_FragColor = vec4(light / power, min(power, 1.0) * (1.0 - fogAmount()));',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

function addTorch(b, { x, y, z }, spin, L, paint) {
  const at = [x, y, z];
  // base de piedra, medio hundida: se lee clavada en el suelo
  b.revolve([[0.17, -0.02], [0.07, 0.12]], BASE_SIDES, at, paint.stone, spin);
  // caña con un nudo marcado
  b.revolve([[0.055, 0], [0.04, 0.68], [0.052, 0.72], [0.036, 1.34]], CANE_SIDES[L], at, [paint.knot, paint.cane, paint.knot, paint.cane], spin);
  // cesta abierta, con el borde claro y el fondo de brasas
  const sides = BASKET_SIDES[L];
  b.revolve([[0.042, 1.24], [0.13, 1.5], [0.115, 1.52]], sides, at, [paint.basket, paint.basket, paint.rim], spin);
  b.revolve([[0.115, 1.52], [0, TORCH_FIRE_Y]], sides, at, [paint.emberEdge, paint.ember], spin);
}

/**
 * Antorchas. opts: rng (del hoyo), spots [{ x, y, z }] (pie de cada una, en tierra firme), level y style
 * (uno de TORCH_STYLES o la ficha del tema).
 * Devuelve { group, update(t), dispose() }, o null si no hay sitios (la tirada del rng se gasta igual).
 */
export function makeTorches({ rng, spots, level, style }) {
  const r = ownRng(rng);
  if (!spots.length) return null;
  const L = decorLevel(level);
  const flat = (color, glow = 0) => ({ color: new THREE.Color(color), glow });
  const paint = {
    stone: flat(style.stone),
    cane: flat(style.cane),
    knot: flat(style.knot),
    basket: flat(style.basket),
    rim: flat(style.rim, 0.35), // el fuego lo ilumina
    emberEdge: flat(style.ember, 0.8),
    ember: flat(style.ember, 1.6),
  };
  const b = new DecorBuilder();
  const pos = [], phase = [];
  for (const spot of spots) {
    addTorch(b, spot, r() * Math.PI * 2, L, paint);
    pos.push(spot.x, spot.y + TORCH_FIRE_Y, spot.z);
    phase.push(r() * Math.PI * 2);
  }
  const body = new THREE.Mesh(b.geometry(), glowLambert());
  body.name = 'torches';

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phase, 1));
  const fire = trackViewport(new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 }, uHalfH: { value: 360 }, uMaxPt: { value: MAX_PX[L] }, uSize: { value: style.size },
        uCore: { value: new THREE.Color(style.flame[0]) },
        uBody: { value: new THREE.Color(style.flame[1]) },
        uTip: { value: new THREE.Color(style.flame[2]) },
        uHalo: { value: new THREE.Color(style.halo) },
      },
    ]),
    vertexShader: FIRE_VERTEX,
    fragmentShader: FIRE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
  })));
  fire.name = 'torch-fire';
  const group = new THREE.Group();
  group.add(body, fire);
  return {
    group,
    update: (t) => (fire.material.uniforms.uTime.value = t % TIME_WRAP),
    dispose: () => disposeDecor(group),
  };
}
