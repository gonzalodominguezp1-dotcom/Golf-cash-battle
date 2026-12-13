import * as THREE from 'three';
import { applyWind, WIND_LAYERS } from './wind.js';
import { withRim } from './treeKit.js';
import { roundTreeMaterials } from './roundTree.js';
import { OAK_SIGHT, OAK_SIGHT_DISCARD, OAK_SIGHT_GLSL } from './oakSight.js';

// Detalle de los robles de un hoyo (course.trees, El Viejo Roble). Son el árbol redondo del decorado a lo grande,
// y de cerca el color liso del vértice se veía muy básico. Llevan sus propios materiales, iguales a los del árbol
// redondo (luz de borde y viento) más un dibujo hecho en el sombreador con la posición en el mundo (la geometría
// no tiene uv): corteza con vetas verticales y grietas, y copa con manchas de hojas a tres escalas y brillos
// amarillentos. Solo los robles: los demás árboles siguen con sus materiales compartidos.
// La copa y las tarjetas además se recortan con tramado donde tapan el rincón del hoyo o la bola (oakSight.js);
// el foco lo pone el entorno del hoyo en cada frame (setOakSight). El tronco no se recorta nunca.

const NOISE = `
varying vec3 vOakP;
float oakHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float oakNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(oakHash(i), oakHash(i + vec3(1, 0, 0)), f.x), mix(oakHash(i + vec3(0, 1, 0)), oakHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(oakHash(i + vec3(0, 0, 1)), oakHash(i + vec3(1, 0, 1)), f.x), mix(oakHash(i + vec3(0, 1, 1)), oakHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

const BARK = `
{
  vec3 q = vOakP;
  float ridge = smoothstep(0.25, 0.75, oakNoise(vec3(q.x * 6.0, q.y * 0.9, q.z * 6.0)));
  float fine = oakNoise(q * 18.0);
  float crack = smoothstep(0.6, 0.72, oakNoise(vec3(q.x * 11.0, q.y * 1.6, q.z * 11.0)));
  float moss = smoothstep(0.55, 0.8, oakNoise(q * 2.5)) * (1.0 - smoothstep(0.2, 1.4, q.y));
  diffuseColor.rgb *= (0.66 + 0.5 * ridge) * (0.86 + 0.28 * fine) * (1.0 - 0.5 * crack);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.42, 0.16), moss * 0.55);
}`;

const LEAVES = `
{
  vec3 q = vOakP;
  float big = oakNoise(q * 1.8), mid = oakNoise(q * 6.0), small = oakNoise(q * 15.0);
  // manojos de hojas: manchas oscuras entre racimos y motas claras de hojas al sol
  float clumps = smoothstep(0.25, 0.75, mid * 0.65 + small * 0.35);
  float speck = smoothstep(0.7, 0.85, oakNoise(q * 34.0));
  diffuseColor.rgb *= (0.62 + 0.38 * big) * (0.55 + 0.6 * clumps) * (1.0 + 0.35 * speck);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.2, 1.12, 0.65), smoothstep(0.6, 0.85, big) * 0.45);
}`;

// foco del recorte de la copa: uno para todos los robles (como el viento), apagado hasta que el juego lo pone
const SIGHT = {
  uOakBox: { value: new THREE.Vector4() },
  uOakSpan: { value: new THREE.Vector3() },
  uOakCup: { value: new THREE.Vector2() },
  uOakBall: { value: new THREE.Vector4() },
};

/** Los uniforms compartidos del recorte de la copa (los mismos objetos que llevan los sombreadores). */
export const oakSightUniforms = () => SIGHT;

/**
 * Pone el foco del recorte: focus (oakSightFocus, o null para apagarlo) y la bola dibujada ({ x, y, z } o null).
 * Lo llama el entorno del hoyo en cada frame (environment.js): con varios hoyos montados manda el que se juega.
 */
export function setOakSight(focus, ball = null) {
  if (focus?.on) {
    SIGHT.uOakBox.value.fromArray(focus.box);
    SIGHT.uOakSpan.value.set(focus.y0, focus.y1, 1);
    SIGHT.uOakCup.value.fromArray(focus.cup);
  } else SIGHT.uOakSpan.value.z = 0;
  if (focus?.on && ball) SIGHT.uOakBall.value.set(ball.x, ball.y, ball.z, OAK_SIGHT.ball);
  else SIGHT.uOakBall.value.w = 0;
}

function withOakDetail(material, kind) {
  const sight = kind === 'leaves';
  material.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOakP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvOakP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}${sight ? OAK_SIGHT_GLSL : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${kind === 'bark' ? BARK : LEAVES}`);
    if (sight) {
      // copa y tarjetas: se recortan donde tapan el rincón del hoyo o la bola (antes de pagar el dibujo de hojas)
      Object.assign(sh.uniforms, SIGHT);
      sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${OAK_SIGHT_DISCARD}`);
    }
  };
  material.customProgramCacheKey = () => `oak:${kind}${sight ? ':sight' : ''}`;
  return material;
}

let MATS = null;
/** { trunk, canopy, cards } de los robles: los del árbol redondo con el dibujo de corteza y hojas. */
export function oakMaterials() {
  if (MATS) return MATS;
  const base = (extra = {}) => new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, ...extra });
  const trunk = applyWind(withRim(withOakDetail(base(), 'bark'), 0.15), { layer: 'trunk' });
  const canopy = applyWind(withRim(withOakDetail(base(), 'leaves'), 0.6), { layer: 'canopy' });
  const cards = withOakDetail(base({ side: THREE.DoubleSide, alphaTest: 0.5, map: roundTreeMaterials().cards.map }), 'leaves');
  cards.userData.keepUv = true;
  applyWind(withRim(cards, 0.7, true), { layer: 'leaf', sway: WIND_LAYERS.canopy.sway });
  MATS = { trunk, canopy, cards };
  return MATS;
}

/** Cambia los materiales compartidos del árbol redondo por los de roble en este árbol. */
export function detailOak(tree) {
  const from = roundTreeMaterials(), to = oakMaterials();
  const swap = new Map([[from.trunk, to.trunk], [from.canopy, to.canopy], [from.cards, to.cards]]);
  tree.traverse((o) => {
    if (!o.isMesh) return;
    o.material = Array.isArray(o.material) ? o.material.map((m) => swap.get(m) ?? m) : swap.get(o.material) ?? o.material;
  });
  return tree;
}
