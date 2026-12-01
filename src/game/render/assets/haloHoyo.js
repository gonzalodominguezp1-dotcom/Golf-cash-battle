import * as THREE from 'three';
import { CUP_R } from '../../physics.js';
import { decorLevel, disposeDecor, FOG_AMOUNT_GLSL } from './decorKit.js';

// Halo de luz que sale del hoyo en los temas con lava (volcano y caldera). Solo dibujo: ni física ni luces (la
// PointLight del cráter es de la fase F2). Visto bueno del usuario e integrado en el juego (2026-12-01).
//
// - UNA malla abierta (1 llamada; el de antes es 1 malla, pero three la dibuja en 2 pasadas) que nace en el aro y se abre un poco hacia arriba.
// - Se lee como luz y no como un tubo: se apaga hacia arriba y en los bordes de la silueta. Dentro suben ondas de
//   calor y unas pocas chispas. Desde arriba casi desaparece y no tapa el hoyo.
// - No escribe profundidad y su opacidad tiene un tope (`strength`): la bola se ve siempre a través.
// - La intensidad va en el alfa y el color, a tope: se ve igual con resplandor y sin él (Bajo).
// - Todo da vueltas enteras, en el tiempo (TIME_WRAP) y alrededor del hoyo: no hay saltos ni costura.
// - Sin rng (course.js no lo usa). La calidad solo cambia el número de lados.

export const CUP_HALO_CALLS = 1;
export const CUP_HALO_SIDES = { low: 12, medium: 16, high: 20 };
/** Triángulos = 2 · lados (el de antes: 48 en todas las calidades). */
export const CUP_HALO_BUDGET = Object.fromEntries(Object.entries(CUP_HALO_SIDES).map(([level, n]) => [level, n * 2]));
/** Opacidad máxima permitida: más taparía la bola. */
export const CUP_HALO_MAX_STRENGTH = 0.6;

const TIME_WRAP = 120;

const VERTEX = [
  '#include <fog_pars_vertex>',
  'varying vec2 vAt;', // vuelta (0..1) y altura (0 aro .. 1 arriba)
  'varying vec3 vN;',
  'varying vec3 vView;',
  'void main() {',
  '  vAt = uv;',
  '  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
  '  vN = normalMatrix * normal;',
  '  vView = -mvPosition.xyz;',
  '  gl_Position = projectionMatrix * mvPosition;',
  '  #include <fog_vertex>',
  '}',
].join('\n');

const FRAGMENT = [
  '#include <common>',
  '#include <fog_pars_fragment>',
  FOG_AMOUNT_GLSL,
  'uniform float uTime;',
  'uniform float uStrength;',
  'uniform vec3 uBase;',
  'uniform vec3 uTop;',
  'uniform vec3 uSpark;',
  'varying vec2 vAt;',
  'varying vec3 vN;',
  'varying vec3 vView;',
  'const float TURN = 6.28318531;',
  // chispa: un punto que sube en el ángulo `at`; `laps` vueltas enteras en TIME_WRAP
  'float spark(float at, float laps, float shift) {',
  `  float life = fract(uTime * laps / ${TIME_WRAP.toFixed(1)} + shift);`,
  '  float side = abs(fract(vAt.x - at + 0.02 * sin(life * 9.0) + 0.5) - 0.5);',
  // el haz mide unas cuatro veces más de contorno y alto que la chispa: se corrige para que salga redonda
  '  float d = length(vec2(side * 1.3, vAt.y - life));',
  '  return (1.0 - smoothstep(0.012, 0.035, d)) * smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.55, 0.95, life));',
  '}',
  'void main() {',
  `  float w = uTime * ${((2 * Math.PI) / TIME_WRAP).toFixed(8)};`,
  // en el borde de la silueta la superficie se ve de canto: ahí se apaga (sin borde duro)
  '  float face = abs(dot(normalize(vN), normalize(vView)));',
  '  float soft = smoothstep(0.05, 0.85, face);',
  '  float up = vAt.y;',
  '  float fade = (1.0 - up) * (1.0 - up);',
  '  float turn = vAt.x * TURN;',
  '  float heat = 0.5 + 0.25 * sin(turn * 3.0 + up * 7.0 - w * 46.0) + 0.25 * sin(turn * 5.0 - up * 11.0 + w * 62.0);',
  '  float breath = 0.85 + 0.15 * sin(w * 46.0);',
  '  float beam = soft * fade * (0.55 + 0.45 * heat) * breath * uStrength;',
  '  float sp = max(max(spark(0.12, 70.0, 0.0), spark(0.45, 58.0, 0.37)), spark(0.78, 81.0, 0.71)) * soft * uStrength;',
  '  float a = max(beam, sp);',
  '  if (a < 0.004) discard;',
  '  vec3 col = mix(mix(uBase, uTop, smoothstep(0.0, 0.8, up)), uSpark, sp / max(a, 0.0001));',
  '  gl_FragColor = vec4(col, a * (1.0 - fogAmount()));',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

/**
 * Halo del hoyo, con el centro del aro en el origen (y = 0, a ras del green).
 * opts: level y style (theme.decor.cupHalo). Devuelve { group, update(t), dispose() }.
 */
export function makeCupHalo({ level, style }) {
  const sides = CUP_HALO_SIDES[decorLevel(level)];
  const geo = new THREE.CylinderGeometry(CUP_R * style.flare, CUP_R * 0.95, style.height, sides, 1, true);
  geo.translate(0, style.height / 2, 0);
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uStrength: { value: Math.min(style.strength, CUP_HALO_MAX_STRENGTH) },
        uBase: { value: new THREE.Color(style.base) },
        uTop: { value: new THREE.Color(style.top) },
        uSpark: { value: new THREE.Color(style.spark) },
      },
    ]),
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: true,
  }));
  // una sola pasada: sin esto, three dibuja dos veces (dos llamadas) lo transparente a doble cara, como el de antes
  mesh.material.forceSinglePass = true;
  mesh.name = 'cup-halo';
  mesh.raycast = () => {}; // solo es dibujo
  const group = new THREE.Group();
  group.add(mesh);
  return {
    group,
    update: (t) => (mesh.material.uniforms.uTime.value = t % TIME_WRAP),
    dispose: () => disposeDecor(group),
  };
}
