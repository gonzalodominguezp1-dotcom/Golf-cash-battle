import * as THREE from 'three';
import { DecorBuilder, decorLevel, disposeDecor, FOG_AMOUNT_GLSL, glowLambert, ownRng, POINT_SIZE_GLSL, trackViewport } from './decorKit.js';

// Farolillos y guirnalda del decorado. Solo dibujo: la física no los ve.
//
// - Farolillos: TODOS en una malla (poste con pie, gancho curvo y farolillo) y sus halos en un THREE.Points: 2
//   llamadas por hoyo, haya los que haya. La forma depende del tema (themeDecor.js): tonel, hexagonal, redondo con
//   costillas o boya de cristal.
// - Guirnalda: una malla (postes lisos, cable, casquillos y bombillas): 1 llamada. No lleva farolillos.
// - Sin luces: el brillo es emisivo (aGlow) y halo. Las PointLight del juego son de la fase F2 y van donde
//   cuelga el papel (lanternHang): si el farolillo mira a otro lado, su luz va con él.
// - El parpadeo del halo va en el sombreador: en JS solo cambia uTime.
// - La calidad solo cambia las caras: postes, perfiles y bombillas están en el mismo sitio en las tres.
// - rng: una tirada por elemento (la fase del parpadeo; el color de la primera bombilla).

/** Dónde cuelga el farolillo respecto al pie del poste, mirando a +x. */
export const LANTERN_AT = [0.34, 1.26, 0];
/** Punto donde cuelga el farolillo de un poste { x, y, z, face: [dx, dz] unitario, hacia dónde mira; def. +x }. */
export const lanternHang = ({ x, y, z, face = [1, 0] }) => [x + face[0] * LANTERN_AT[0], y + LANTERN_AT[1], z + face[1] * LANTERN_AT[0]];
export const LANTERN_SHAPES = ['barrel', 'hex', 'round', 'float'];
export const LANTERN_RNG_DRAWS = 1;
export const FESTOON_RNG_DRAWS = 1;
export const LANTERN_CALLS = 2;
export const FESTOON_CALLS = 1;
/** Tope de triángulos por farolillo (el de antes: 300 en todas las calidades). */
export const LANTERN_BUDGET = { low: 165, medium: 220, high: 290 };
/** Triángulos por tramo de guirnalda, sin postes (antes, 216), y por poste. */
export const FESTOON_BUDGET = { low: 132, medium: 162, high: 192 };
export const FESTOON_POST_BUDGET = { low: 28, medium: 35, high: 42 };
/** Más lejos que esto entre dos postes, la guirnalda no cuelga (como antes). */
export const FESTOON_MAX_SPAN = 6;

const SIDES = { low: 6, medium: 9, high: 12 };
const POST_SIDES = { low: 4, medium: 5, high: 6 };
const BULB_SIDES = { low: 3, medium: 4, high: 5 };
const HALO_MAX_PX = { low: 96, medium: 160, high: 256 };
const FESTOON_STEPS = 7, FESTOON_SAG = 0.35, FESTOON_TOP = 1.5;
const TIME_WRAP = 120;

// Perfil del papel (radio, altura sobre el centro del farolillo) y sus adornos
const SHAPES = {
  barrel: { body: [[0.08, -0.21], [0.14, -0.14], [0.165, 0], [0.14, 0.14], [0.08, 0.21]], tassel: true },
  round: { body: [[0.07, -0.17], [0.15, -0.1], [0.18, 0], [0.15, 0.1], [0.07, 0.17]], tassel: true, band: true },
  hex: { body: [[0.09, -0.2], [0.125, -0.02], [0.155, 0.16]], sides: 6, roof: 0.2, bars: true },
  float: { body: [[0.06, -0.16], [0.145, -0.1], [0.175, 0], [0.145, 0.1], [0.06, 0.16]], band: true },
};

const HALO_VERTEX = [
  '#include <fog_pars_vertex>',
  POINT_SIZE_GLSL,
  'attribute vec3 color;',
  'attribute float aPhase;',
  'uniform float uSize;',
  'uniform float uTime;',
  'varying vec3 vCol;',
  'varying float vFlick;',
  'void main() {',
  '  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
  '  gl_Position = projectionMatrix * mvPosition;',
  '  gl_PointSize = clamp(pointPx(uSize, mvPosition), 1.0, uMaxPt);',
  // frecuencias con vueltas enteras en TIME_WRAP: no salta al volver a 0
  `  float w = uTime * ${((2 * Math.PI) / TIME_WRAP).toFixed(8)};`,
  '  vFlick = 1.0 + sin(w * 172.0 + aPhase) * 0.06 + sin(w * 439.0 + aPhase * 3.0) * 0.04;',
  '  vCol = color;',
  '  #include <fog_vertex>',
  '}',
].join('\n');

const HALO_FRAGMENT = [
  '#include <common>',
  '#include <fog_pars_fragment>',
  FOG_AMOUNT_GLSL,
  'varying vec3 vCol;',
  'varying float vFlick;',
  'void main() {',
  '  float d = length(gl_PointCoord * 2.0 - 1.0);',
  '  if (d >= 1.0) discard;',
  '  float k = 1.0 - d;',
  '  float a = (0.42 * k * k + 0.2 * k * k * k * k) * vFlick * (1.0 - fogAmount());',
  '  gl_FragColor = vec4(vCol, a);',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

/** Poste con pie y remate. */
const addPost = (b, x, y, z, level, paint) =>
  b.revolve([[0.11, 0], [0.1, 0.05], [0.055, 0.1], [0.045, 1.5], [0, 1.54]], POST_SIDES[level], [x, y, z], paint);

function addLantern(b, spot, { shape, frame, paper, level }) {
  const { x, y, z, face = [1, 0] } = spot;
  const S = SHAPES[shape];
  const sides = S.sides ?? SIDES[level];
  const iron = { color: frame, glow: 0 };
  const at = lanternHang(spot);
  const spin = Math.atan2(face[1], face[0]); // el farolillo gira con su gancho
  const out = (d, h) => [x + face[0] * d, y + h, z + face[1] * d]; // a `d` metros del poste, hacia donde mira
  const bottom = S.body[0], top = S.body[S.body.length - 1];

  // poste con pie y remate, y gancho curvo hasta encima del farolillo
  addPost(b, x, y, z, level, iron);
  b.rod([out(0, 1.4), out(0.08, 1.56), out(0.24, 1.6), out(LANTERN_AT[0], 1.54)], 0.018, iron);
  b.rod([out(LANTERN_AT[0], 1.54), [at[0], at[1] + top[1], at[2]]], 0.008, iron);

  // papel: más vivo en el centro (donde está la llama) y más oscuro en los bordes
  const reach = Math.max(-bottom[1], top[1]);
  const rings = S.body.map(([, h]) => {
    const k = 1 - Math.abs(h) / reach;
    return { color: paper.clone().multiplyScalar(0.6 + 0.4 * k), glow: 0.9 + 0.7 * k };
  });
  b.revolve(S.body, sides, at, rings, spin);
  // tapas: la de arriba es un tejadillo
  const roof = S.roof ?? top[0] + 0.02;
  b.revolve([[0, top[1] - 0.005], [roof, top[1]], [0.035, top[1] + 0.06], [0, top[1] + 0.07]], sides, at, iron, spin);
  b.revolve([[0, bottom[1] - 0.03], [bottom[0] + 0.012, bottom[1]]], sides, at, iron, spin);
  if (S.band) b.revolve([[0.178, -0.012], [0.186, 0], [0.178, 0.012]], sides, at, iron, spin);
  if (S.bars) {
    for (let j = 0; j < 6; j++) {
      const a = spin + (j / 6) * Math.PI * 2;
      b.rod([bottom, top].map(([r, h]) => [at[0] + Math.cos(a) * r, at[1] + h, at[2] + Math.sin(a) * r]), 0.009, iron);
    }
  }
  if (S.tassel) b.revolve([[0.024, bottom[1] - 0.14], [0.008, bottom[1] - 0.03]], 4, at, { color: paper.clone().multiplyScalar(0.7), glow: 0.3 }, spin);
}

/**
 * Farolillos de un hoyo.
 * opts: rng (del hoyo), spots [{ x, y, z, i, face }] (pie del poste; i = índice que elige el color, el mismo que su
 * luz; face = hacia dónde mira, ver lanternHang),
 * level y style (theme.decor.lanterns).
 * Devuelve { group, update(t), dispose() }, o null si no hay farolillos (la tirada del rng se gasta igual).
 */
export function makeLanterns({ rng, spots, level, style }) {
  const r = ownRng(rng);
  if (!spots.length) return null;
  const L = decorLevel(level);
  const shape = LANTERN_SHAPES.includes(style.shape) ? style.shape : 'round';
  const colors = style.colors.map((c) => new THREE.Color(c));
  const frame = new THREE.Color(style.frame);
  const b = new DecorBuilder();
  const haloPos = [], haloCol = [], phase = [];
  spots.forEach((spot, k) => {
    const paper = colors[(spot.i ?? k) % colors.length];
    addLantern(b, spot, { shape, frame, paper, level: L });
    haloPos.push(...lanternHang(spot));
    haloCol.push(paper.r, paper.g, paper.b);
    phase.push(r() * Math.PI * 2);
  });

  const body = new THREE.Mesh(b.geometry(), glowLambert());
  body.name = 'lanterns';
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(haloPos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(haloCol, 3));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phase, 1));
  const halos = trackViewport(new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uTime: { value: 0 }, uHalfH: { value: 360 }, uMaxPt: { value: HALO_MAX_PX[L] }, uSize: { value: style.halo } },
    ]),
    vertexShader: HALO_VERTEX,
    fragmentShader: HALO_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
  })));
  halos.name = 'lantern-halos';
  const group = new THREE.Group();
  group.add(body, halos);
  return {
    group,
    update: (t) => (halos.material.uniforms.uTime.value = t % TIME_WRAP),
    dispose: () => disposeDecor(group),
  };
}

/** Tramos de guirnalda: pares de postes seguidos (el último con el primero) a menos de FESTOON_MAX_SPAN. */
export function festoonSpans(spots) {
  const out = [];
  for (let i = 0; i < spots.length; i++) {
    const a = spots[i], b = spots[(i + 1) % spots.length];
    const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    if (d > 0 && d <= FESTOON_MAX_SPAN) out.push([a, b, i]);
  }
  return out;
}

/**
 * Guirnalda de bombillas con sus postes lisos. opts: rng, spots [{ x, y, z }] (pies de los postes, en orden), level y
 * style (theme.decor.festoon). Solo llevan poste los sitios con algún tramo. Devuelve { group, dispose() } o null si no hay tramos (gasta la tirada igual).
 */
export function makeFestoon({ rng, spots, level, style }) {
  const r = ownRng(rng);
  const spans = festoonSpans(spots);
  if (!spans.length) return null;
  const L = decorLevel(level);
  const sides = BULB_SIDES[L];
  const first = Math.floor(r() * style.colors.length);
  const colors = style.colors.map((c) => new THREE.Color(c));
  const wire = { color: new THREE.Color(style.wire), glow: 0 };
  const socket = { color: new THREE.Color(style.socket), glow: 0 };
  const post = { color: new THREE.Color(style.post), glow: 0 };
  const b = new DecorBuilder();
  for (const p of new Set(spans.flatMap(([from, to]) => [from, to]))) addPost(b, p.x, p.y, p.z, L, post);
  for (const [p, q, i] of spans) {
    const nodes = [];
    for (let k = 0; k <= FESTOON_STEPS; k++) {
      const t = k / FESTOON_STEPS;
      nodes.push([p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t + FESTOON_TOP - Math.sin(t * Math.PI) * FESTOON_SAG, p.z + (q.z - p.z) * t]);
    }
    b.rod(nodes, 0.008, wire);
    for (let k = 1; k < FESTOON_STEPS; k++) {
      const color = colors[(first + i + k) % colors.length];
      b.revolve([[0.02, -0.035], [0.016, 0]], sides, nodes[k], socket);
      // bombilla en gota: la punta de abajo, más clara
      b.revolve([[0, -0.115], [0.045, -0.075], [0.018, -0.035]], sides, nodes[k], [
        { color: color.clone().lerp(new THREE.Color(0xffffff), 0.35), glow: 1.5 },
        { color, glow: 1.3 },
        { color, glow: 0.8 },
      ]);
    }
  }
  const mesh = new THREE.Mesh(b.geometry(), glowLambert());
  mesh.name = 'festoon';
  const group = new THREE.Group();
  group.add(mesh);
  return { group, dispose: () => disposeDecor(group) };
}
