import * as THREE from 'three';
import { decorLevel, disposeDecor, FOG_AMOUNT_GLSL, ownRng, POINT_SIZE_GLSL, trackViewport } from './decorKit.js';

// Volcán de fondo (tema volcano: El Abismo). Solo dibujo. Visto bueno del usuario e integrado en el juego (2026-12-01).
//
// - Montaña: UNA malla, con el cráter por dentro. Laderas cóncavas con crestas y barrancos, borde irregular con una
//   brecha hacia la pista (+z) por donde rebosa la lava, y color por altura (roca, ceniza y labio quemado).
// - Lava: las coladas y el fondo del cráter van en el sombreador (no dependen de las caras de cada calidad). Bajan
//   desde el borde, serpentean, se ensanchan y se enfrían; una corteza oscura se mueve con ellas.
// - Resplandor: un THREE.Points con un punto sobre la boca. Con la malla, 2 llamadas (antes, 3).
// - Sin luces: la PointLight es de la fase F2 y la pone el juego en BACK_VOLCANO_MOUTH.light. La ceniza sale de esa
//   boca, que es fija (no depende del rng): se puede usar antes de crear el volcán.
// - Movimiento: solo cambia uTime, con vueltas enteras en TIME_WRAP. La forma es la misma función en las tres
//   calidades; solo cambia en cuántos puntos se mide. rng: una tirada.

export const BACK_VOLCANO_RNG_DRAWS = 1;
export const BACK_VOLCANO_CALLS = 2;
/** [lados, anillos de ladera]. Más un anillo de boca y el fondo del cráter. */
export const BACK_VOLCANO_GRID = { low: [16, 6], medium: [20, 7], high: [24, 8] };
/** Triángulos = lados · (2 · anillos + 3). El de antes: 472 en todas las calidades. */
export const BACK_VOLCANO_BUDGET = Object.fromEntries(
  Object.entries(BACK_VOLCANO_GRID).map(([level, [sides, rings]]) => [level, sides * (2 * rings + 3)]),
);
/** Medidas (m) de siempre: alto, radio de la base y de la boca. `floor` = cuánto queda la lava por debajo del borde. */
export const BACK_VOLCANO_SIZE = { height: 15, base: 17, mouth: 3, floor: 1.6 };
/** Boca, desde la base: altura y radio de su lago de lava, y altura de la luz. El lago queda bajo todo el borde. */
export const BACK_VOLCANO_MOUTH = {
  y: BACK_VOLCANO_SIZE.height - 2.4 - 0.7 - BACK_VOLCANO_SIZE.floor,
  radius: BACK_VOLCANO_SIZE.mouth * 0.62,
  light: BACK_VOLCANO_SIZE.height + 2,
};
/** Ángulo (rad) de la brecha del borde: mira a la pista (+z). */
export const BACK_VOLCANO_BREACH = Math.PI / 2;

const TAU = Math.PI * 2;
const TIME_WRAP = 120;
const GLOW_MAX_PX = { low: 160, medium: 256, high: 384 };
// coladas: ángulo respecto a la brecha, medio ancho junto al borde (rad) y hasta dónde bajan (0 base .. 1 borde)
const FLOWS = [[0, 0.16, 0.06], [0.85, 0.07, 0.34], [-1.05, 0.08, 0.22]];

const num = (v) => v.toFixed(4);
const FLOW_GLSL = FLOWS.map(([a, w, end]) => `  lava = max(lava, flow(ang, h, ${num(BACK_VOLCANO_BREACH + a)}, ${num(w)}, ${num(end)}));`);

const LAVA_PARS = [
  '#include <common>',
  'varying vec3 vRock;',
  'varying float vPool;',
  'uniform float uTime;',
  'uniform vec3 uLava;',
  'uniform vec3 uLavaHot;',
  // colada en el ángulo `at`: serpentea, se ensancha al bajar y acaba en `end`
  'float flow(float ang, float h, float at, float w, float end) {',
  '  float d = ang - at - 0.07 * sin(h * 13.0 + at * 5.0) - 0.03 * sin(h * 31.0 + at);',
  `  d = abs(mod(d + ${num(Math.PI)}, ${num(TAU)}) - ${num(Math.PI)});`,
  '  float wide = w * (0.75 + 0.5 * (1.0 - h));',
  '  return (1.0 - smoothstep(wide * 0.55, wide, d)) * smoothstep(end, end + 0.14, h);',
  '}',
].join('\n');

const LAVA_MAIN = [
  '#include <emissivemap_fragment>',
  '{',
  `  float h = clamp(vRock.y / ${num(BACK_VOLCANO_SIZE.height)}, 0.0, 1.0);`,
  '  float ang = atan(vRock.z, vRock.x);',
  '  float lava = 0.0;',
  ...FLOW_GLSL,
  '  lava *= 1.0 - vPool;', // dentro del cráter manda el lago
  `  float w = uTime * ${((2 * Math.PI) / TIME_WRAP).toFixed(8)};`,
  // corteza que baja con la colada y parches que se mueven en el lago (vueltas enteras: no salta)
  '  float crust = 0.5 + 0.5 * sin(vRock.y * 2.6 + w * 14.0 + 2.0 * sin(ang * 23.0 + vRock.y * 0.9));',
  '  float pool = 0.5 + 0.5 * sin(vRock.x * 2.1 + w * 9.0 + sin(vRock.z * 2.7 - w * 6.0));',
  '  float heat = max(lava * (0.45 + 0.55 * smoothstep(0.15, 0.7, crust)) * (0.45 + 0.55 * h), smoothstep(0.55, 1.0, vPool) * (0.6 + 0.4 * pool));',
  // el labio y los bordes de las coladas reciben su luz
  '  float lit = 0.22 * smoothstep(0.82, 1.0, h) + 0.25 * smoothstep(0.0, 0.6, vPool);',
  '  diffuseColor.rgb *= 1.0 - 0.8 * max(lava, smoothstep(0.55, 1.0, vPool));',
  '  totalEmissiveRadiance += mix(uLava, uLavaHot, smoothstep(0.55, 1.0, heat)) * heat * 1.5 + uLava * lit * 0.5;',
  '}',
].join('\n');

const GLOW_VERTEX = [
  '#include <fog_pars_vertex>',
  POINT_SIZE_GLSL,
  'uniform float uSize;',
  'void main() {',
  '  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
  '  gl_Position = projectionMatrix * mvPosition;',
  '  gl_PointSize = clamp(pointPx(uSize, mvPosition), 1.0, uMaxPt);',
  '  #include <fog_vertex>',
  '}',
].join('\n');

const GLOW_FRAGMENT = [
  '#include <common>',
  '#include <fog_pars_fragment>',
  FOG_AMOUNT_GLSL,
  'uniform vec3 uColor;',
  'uniform float uTime;',
  'void main() {',
  '  float k = 1.0 - length(gl_PointCoord * 2.0 - 1.0);',
  '  if (k <= 0.0) discard;',
  `  float pulse = 0.85 + 0.15 * sin(uTime * ${((2 * Math.PI * 44) / TIME_WRAP).toFixed(6)});`,
  '  gl_FragColor = vec4(uColor, 0.5 * k * k * pulse * (1.0 - fogAmount()));',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

/** Forma: (ángulo, u) -> [x, y, z] de la ladera; u = 0 en la base y 1 en el borde. */
function makeShape(r) {
  const { height: H, base: R, mouth: M } = BACK_VOLCANO_SIZE;
  const p = Array.from({ length: 6 }, () => r() * TAU);
  // diferencia de ángulo con la brecha, entre -PI y PI
  const toBreach = (a) => THREE.MathUtils.euclideanModulo(a - BACK_VOLCANO_BREACH + Math.PI, TAU) - Math.PI;
  const rimDrop = (a) => -2.4 * Math.exp(-((toBreach(a) / 0.42) ** 2)) + 0.45 * Math.sin(3 * a + p[0]) + 0.25 * Math.sin(7 * a + p[1]);
  return {
    slope(a, u) {
      // cóncava: se abre mucho al pie y se empina arriba; crestas y barrancos, suaves en la base y en el borde
      const ridge = 0.13 * Math.sin(5 * a + p[2]) + 0.08 * Math.sin(8 * a + p[3] + u * 1.4) + 0.04 * Math.sin(13 * a + p[4]);
      const radius = (M + (R - M) * (1 - u) ** 1.65) * (1 + ridge * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, u * 0.85 + 0.12))));
      return [Math.cos(a) * radius, H * u + rimDrop(a) * u ** 4, Math.sin(a) * radius];
    },
    // orilla del lago del cráter, por debajo del punto más bajo del borde
    pool: (a) => [Math.cos(a) * BACK_VOLCANO_MOUTH.radius, BACK_VOLCANO_MOUTH.y, Math.sin(a) * BACK_VOLCANO_MOUTH.radius],
  };
}

/**
 * Volcán de fondo con la base en y = 0 y el eje en el origen.
 * opts: rng (del hoyo), level y style (theme.decor.backVolcano).
 * Devuelve { group, mouth (BACK_VOLCANO_MOUTH), update(t), dispose() }.
 */
export function makeBackVolcano({ rng, level, style }) {
  const L = decorLevel(level);
  const [sides, rings] = BACK_VOLCANO_GRID[L];
  const r = ownRng(rng);
  const shape = makeShape(r);
  const H = BACK_VOLCANO_SIZE.height;
  const rock = new THREE.Color(style.rock), ash = new THREE.Color(style.ash), burnt = new THREE.Color(style.burnt);
  const pos = [], col = [], pool = [];
  const c = new THREE.Color();
  const put = (q, inner) => {
    const h = THREE.MathUtils.clamp(q[1] / H, 0, 1);
    // roca abajo, ceniza a media ladera en bandas irregulares y labio quemado
    const band = 0.5 + 0.5 * Math.sin(q[1] * 1.3 + Math.sin(q[0] * 0.5) * 1.5 + q[2] * 0.25);
    c.copy(rock).lerp(ash, 0.65 * band * Math.sin(Math.PI * h)).lerp(burnt, THREE.MathUtils.smoothstep(h, 0.78, 1));
    pos.push(...q);
    col.push(c.r, c.g, c.b);
    pool.push(inner);
  };
  const tri = (a, b, d, ia = 0, ib = 0, id = 0) => {
    put(a, ia);
    put(b, ib);
    put(d, id);
  };
  const angle = (j) => ((j % sides) / sides) * TAU;
  const center = [0, shape.pool(0)[1], 0];
  for (let j = 0; j < sides; j++) {
    const a = angle(j), b = angle(j + 1);
    for (let k = 0; k < rings; k++) {
      const u0 = k / rings, u1 = (k + 1) / rings;
      const a0 = shape.slope(a, u0), a1 = shape.slope(a, u1), b0 = shape.slope(b, u0), b1 = shape.slope(b, u1);
      tri(a0, a1, b0);
      tri(b0, a1, b1);
    }
    // pared de dentro del cráter y lago
    const ra = shape.slope(a, 1), rb = shape.slope(b, 1), pa = shape.pool(a), pb = shape.pool(b);
    tri(ra, pa, rb, 0, 1, 0);
    tri(rb, pa, pb, 0, 1, 1);
    tri(pa, center, pb, 1, 1, 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aPool', new THREE.Float32BufferAttribute(pool, 1));
  geo.computeVertexNormals(); // sin índices: caras planas, de roca
  geo.computeBoundingSphere();

  const time = { value: 0 };
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const uniforms = { uTime: time, uLava: { value: new THREE.Color(style.lava) }, uLavaHot: { value: new THREE.Color(style.lavaHot) } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPool;\nvarying vec3 vRock;\nvarying float vPool;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRock = position;\n  vPool = aPool;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', LAVA_PARS).replace('#include <emissivemap_fragment>', LAVA_MAIN);
  };
  mat.customProgramCacheKey = () => 'back-volcano';
  mat.userData.uniforms = uniforms;
  const body = new THREE.Mesh(geo, mat);
  body.name = 'back-volcano';

  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, H + 0.6, 0], 3));
  const glow = trackViewport(new THREE.Points(glowGeo, new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTime: time, uHalfH: { value: 360 }, uMaxPt: { value: GLOW_MAX_PX[L] }, uSize: { value: style.glowSize },
      uColor: { value: new THREE.Color(style.glow) },
    },
    vertexShader: GLOW_VERTEX,
    fragmentShader: GLOW_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
  })));
  glow.name = 'back-volcano-glow';

  const group = new THREE.Group();
  group.add(body, glow);
  return {
    group,
    mouth: BACK_VOLCANO_MOUTH,
    update: (t) => (time.value = t % TIME_WRAP),
    dispose: () => disposeDecor(group),
  };
}
