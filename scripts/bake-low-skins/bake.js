// Hornea la textura de calidad Baja de las skins con shader: renderiza su `skinPattern` real sobre un mapa equirrectangular
// (mismo mapeo UV que THREE.SphereGeometry) y devuelve un PNG. Calidad Baja no compila shaders: carga este PNG como textura.
// Uso (ver scripts/bake-low-skins/run.cjs): window.bake(id) -> dataURL.
import * as THREE from 'three';
import { SKINS } from '../../src/progress/skins.js';
import { getPattern } from '../../src/game/render/skins/patterns/index.js';
import { COMMON_UNIFORMS, GLSL_COMMON_DECL, GLSL_LIB, DEFAULT_PATTERN_FN, declareUniforms } from '../../src/game/render/skins/shaderLib.js';

// Vista con la que se hornea cada skin: 'head' mira de frente a cada punto (normal = vista); 'oblique' a 56° de la normal,
// para las skins con interior volumétrico (que de frente solo mostrarían el núcleo); 'fixed' usa una cámara fija
// repetida en los dos hemisferios (volumétricas con un centro: de frente saldrían negras). `t` = instante de la animación.
export const BAKE = {
  midas_touch: { view: 'head', t: 1.0, emis: 0.35 },
  event_horizon: { view: 'fixed', t: 1.2, emis: 0.8 },
  antimatter_void: { view: 'head', t: 1.0, emis: 0, gain: 1.2 },
  supernova_solar: { view: 'head', t: 1.0, emis: 0.9 },
  ice: { view: 'head', t: 1.0, emis: 0.12 },
  holo: { view: 'head', t: 1.0, emis: 0.15 },
  kintsugi_neon: { view: 'head', t: 1.0, emis: 0.7 },
  damascus_imperial: { view: 'head', t: 1.0, emis: 0.1 },
  tormenta_voltaica: { view: 'fixed', t: 0.4, emis: 0.9 },
  anima_errante: { view: 'oblique', t: 1.0, emis: 0.8 },
  lava: { view: 'oblique', t: 1.0, emis: 0.6 },
  crimson_dragon: { view: 'oblique', t: 5.0, emis: 0.7 },
  abyssal_tide: { view: 'head', t: 4.0, emis: 1.0 },
  rank_semanal: { view: 'oblique', t: 6.0, emis: 1.0 },
  rank_semanal_oro: { view: 'head', t: 0.0, emis: 0.8 },
  diana_neon: { view: 'head', t: 0.0, emis: 1.0 },
  fibra_veloz: { view: 'oblique', t: 0.3, emis: 0.8, speed: 0.4 },
  turquesa_pulida: { view: 'head', t: 0.0, emis: 0.15 },
  onix_veteado: { view: 'oblique', t: 0.0, emis: 0.3 },
  ambar_fosil: { view: 'head', t: 0.0, emis: 0.8 },
  colibri: { view: 'oblique', t: 3.0, emis: 0.3 },
  laurel_imperial: { view: 'oblique', t: 2.0, emis: 0.45 },
  doblon_oro: { view: 'head', t: 4.0, emis: 0.35 },
  galaxy: { view: 'oblique', t: 4.0, emis: 1.0 },
  prestigio_bronce: { view: 'oblique', t: 5.5, emis: 0.6 },
  prestigio_plata: { view: 'head', t: 5.5, emis: 0.65 },
  prestigio_oro: { view: 'head', t: 5.5, emis: 0.8 },
  prestigio_platino: { view: 'head', t: 5.5, emis: 0.9 },
  gold: { view: 'oblique', t: 1.5, emis: 0.15, gain: 0.45 },
  diamond: { view: 'head', t: 1.0, emis: 0.5, gain: 0.7 },
  emerald: { view: 'oblique', t: 2.0, emis: 0.5 },
  rank_mensual: { view: 'head', t: 1.0, emis: 0.5, gain: 0.9 },
  rank_mensual_oro: { view: 'head', t: 1.0, emis: 0.3, gain: 0.7 },
  rank_historico: { view: 'head', t: 0.0, emis: 0.2, gain: 0.7 },
};



const LEVEL_HIGH = 'high';
function defines(pattern) {
  const q = pattern.quality?.[LEVEL_HIGH];
  let out = '#define SK_Q 2\n';
  if (q && typeof q === 'object') for (const [k, v] of Object.entries(q)) {
    if (typeof v !== 'number') continue;
    const K = k.toUpperCase();
    out += `#define SK_${K} ${Number.isInteger(v) ? v : v.toFixed(4)}\n#define SK_${K}_F ${v.toFixed(4)}\n`;
  }
  return out;
}

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true, antialias: false });
renderer.setSize(1024, 512, false);
const scene = new THREE.Scene();
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
scene.add(quad);

window.bake = (id) => {
  const skin = SKINS.find((s) => s.id === id);
  const cfg = BAKE[id];
  const pattern = getPattern(skin.shader ?? id);
  const pal = skin.palette ?? { base: skin.base, accent: skin.accent, secondary: skin.secondary ?? skin.accent, glow: skin.shimmer ?? skin.accent };
  const U = {};
  for (const [k, v] of Object.entries(COMMON_UNIFORMS)) U[k] = { value: v };
  U.uTime.value = cfg.t;
  U.uSeed.value = 0;
  U.uSpeed.value = cfg.speed ?? 0;
  U.uPalBase = { value: new THREE.Color(pal.base ?? '#ffffff') };
  U.uPalAccent = { value: new THREE.Color(pal.accent ?? '#ffffff') };
  U.uPalSecondary = { value: new THREE.Color(pal.secondary ?? pal.accent ?? '#ffffff') };
  U.uPalGlow = { value: new THREE.Color(pal.glow ?? pal.accent ?? '#ffffff') };
  U.uRevealColor = { value: new THREE.Color('#ffffff') };
  const patU = {};
  for (const [k, u] of Object.entries(pattern.uniforms ?? {})) patU[k] = { value: u.value?.clone ? u.value.clone() : u.value };
  const decl = GLSL_COMMON_DECL
    .replace(/varying vec3 vObjPos;/, 'vec3 vObjPos;')
    .replace(/varying vec3 vObjX;/, 'vec3 vObjX = vec3(1.0, 0.0, 0.0);')
    .replace(/varying vec3 vObjY;/, 'vec3 vObjY = vec3(0.0, 1.0, 0.0);')
    .replace(/varying vec3 vObjZ;/, 'vec3 vObjZ = vec3(0.0, 0.0, 1.0);');
  const frag = `precision highp float;
varying vec2 vUv;
vec3 vViewPosition;
${defines(pattern)}
${decl}
${declareUniforms(patU)}
${GLSL_LIB}
${pattern.glsl && pattern.glsl.trim() ? pattern.glsl : DEFAULT_PATTERN_FN}
void main() {
  float phi = vUv.x * 6.2831853;
  float theta = (1.0 - vUv.y) * 3.14159265;
  vec3 p = vec3(-cos(phi) * sin(theta), cos(theta), sin(phi) * sin(theta));
  vObjPos = p;
  vec3 t = normalize(cross(p, vec3(0.0, 1.0, 0.0001)) + vec3(0.0001));
  vec3 F = normalize(vec3(0.1, 0.25, 1.0));
  vViewPosition = ${{ oblique: 'normalize(p * 0.56 + t * 0.83)', fixed: 'dot(p, F) >= 0.0 ? F : -F' }[cfg.view] ?? 'p'};
  sk_dRough = 0.0; sk_dMetal = 0.0; sk_emis = vec3(0.0); sk_nPert = vec3(0.0);
  vec4 diffuse = vec4(uPalBase, 1.0);
  skinPattern(p, diffuse);
  vec3 c = diffuse.rgb * ${(0.8 * (cfg.gain ?? 1)).toFixed(3)} + sk_emis * ${cfg.emis.toFixed(3)};
  c = 1.0 - exp(-c * 1.35);                       // filmic suave: las emisiones HDR no queman
  gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}`;
  quad.material?.dispose?.();
  quad.material = new THREE.ShaderMaterial({
    uniforms: { ...U, ...patU },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: frag,
  });
  renderer.render(scene, cam);
  return canvas.toDataURL('image/png');
};
window.BAKE_IDS = Object.keys(BAKE);
