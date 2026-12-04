import * as THREE from 'three';

// Erupción del volcán (lava y caldera): una columna de humo y ceniza que sube, se ensancha y
// se retuerce con el viento, y brasas que saltan del cráter. Solo es dibujo: la física no lo ve
// y no añade luces (las luces de la lava se quedan para la fase de luces).
//
// - Dos THREE.Points con ShaderMaterial (dos llamadas de dibujo). Puntos y no mallas: batch.js
//   deja los isPoints fuera de la fusión, no añaden triángulos y cada partícula es un vértice.
// - Ceniza (mezcla normal): cada punto es una bocanada grande (1,5-8 m) que no se ve redonda:
//   el fragmento lee una textura de ruido fbm horneada (64x64, se repite) dos veces, la primera
//   deforma la segunda (dominio deformado), y ese ruido come el disco (bordes deshilachados,
//   volutas) y lo sombrea (huecos oscuros, cara de arriba más clara). Cada bocanada gira y su
//   ruido corre con el tiempo. Gradiente de calor por altura: brasa cerca del cráter, gris
//   oscuro arriba. Se ordenan de atrás adelante antes de dibujar (índice, en onBeforeRender).
// - Brasas (aditivas): tiro parabólico desde el cráter. Cada punto se estira en pantalla a lo
//   largo de su velocidad (cabeza blanca-amarilla, cola que se apaga) y se enfría al envejecer.
// - La posición de cada partícula es una función pura del tiempo (se recalcula el búfer, no se
//   integra): mismo t, misma escena.
// - Determinista: UNA tirada del rng del hoyo (la semilla); el resto sale de un rng propio.
// - Presupuesto por calidad (ERUPTION_BUDGET, índice = quality().lod): medido por
//   tests/eruption.test.js, que compara con el número de partículas que realmente crea.

/** Partículas por calidad: [Bajo, Medio, Alto] (ceniza y brasas). */
export const ERUPTION_BUDGET = [
  { ash: 60, embers: 24 },
  { ash: 140, embers: 50 },
  { ash: 240, embers: 90 },
];
/** Llamadas de dibujo que añade la erupción (ceniza + brasas). */
export const ERUPTION_CALLS = 2;
/** Tiradas que la erupción toma del rng del hoyo (siempre la misma). */
export const ERUPTION_RNG_DRAWS = 1;
/** Altura (m) a la que sube la columna de ceniza antes de reciclarse. */
export const ERUPTION_TOP = 24;

const ASH_COLORS = [0x5a5552, 0x6e6864, 0x4a4645, 0x7d7670];
const EMBER_COLORS = [0xff7a1a, 0xff9a2a, 0xffc24a, 0xff5a10];
// Por calidad: tamaño máximo del punto en píxeles (coste de relleno) y aumento de las
// bocanadas (con menos partículas, más grandes para que la columna siga densa).
const ASH_MAX_PX = [160, 256, 384];
const ASH_GROW = [1.25, 1.1, 1];
const EMBER_MAX_PX = [48, 72, 96];
// El sombreador recibe el tiempo dando la vuelta cada TIME_WRAP s (precisión en móvil). Las
// velocidades de deriva del ruido son múltiplos de 1/TIME_WRAP: la vuelta no se nota.
const TIME_WRAP = 200;
const GRAVITY = 6; // m/s² de las brasas (flotan algo: son ligeras y las sube el calor)
const EMBER_WIND = 1.8; // m/s de deriva de las brasas con el viento
const STREAK = 0.07; // s de estela de las brasas (cuánto se estiran con su velocidad)

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const frac = (x) => x - Math.floor(x);

/**
 * Textura de ruido fbm que se repite (64x64, sin canvas: funciona también en node).
 * Dos ruidos independientes: R (forma) y G (deformación). Cada canal se estira a 0..1.
 */
function noiseTexture() {
  const N = 64, data = new Uint8Array(N * N * 4);
  const hash = (x, y, s) => {
    let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const value = (x, y, P, s) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const at = (a, b) => hash(((a % P) + P) % P, ((b % P) + P) % P, s);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * u;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * u;
    return a + (b - a) * v;
  };
  const chan = [new Float32Array(N * N), new Float32Array(N * N)];
  for (let c = 0; c < 2; c++) {
    let lo = Infinity, hi = -Infinity;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        let f = 0, amp = 0.5;
        for (let o = 0; o < 4; o++) {
          const P = 4 << o; // celdas por vuelta: entero, así se repite sin costura
          f += value((x / N) * P, (y / N) * P, P, c * 16 + o) * amp;
          amp *= 0.5;
        }
        chan[c][y * N + x] = f;
        lo = Math.min(lo, f);
        hi = Math.max(hi, f);
      }
    }
    const span = hi - lo || 1;
    for (let i = 0; i < N * N; i++) data[i * 4 + c] = Math.round(((chan[c][i] - lo) / span) * 255);
  }
  for (let i = 0; i < N * N; i++) {
    data[i * 4 + 2] = data[i * 4];
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// niebla: la ceniza se funde con el color de la niebla; las brasas (aditivas) se apagan con ella
const FOG_DIM = [
  '#ifdef USE_FOG',
  '  #ifdef FOG_EXP2',
  '    float fogK = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);',
  '  #else',
  '    float fogK = smoothstep(fogNear, fogFar, vFogDepth);',
  '  #endif',
  '  a *= 1.0 - fogK;',
  '#endif',
];

const ASH_VERTEX = [
  '#include <fog_pars_vertex>',
  'attribute vec3 color;',
  'attribute vec2 aState;', // vida (0 cráter → 1 cima), giro de la bocanada (rad)
  'attribute float aSeed;',
  'uniform vec2 uHalf;', // mitad del lienzo en píxeles
  'uniform float uMaxPt;',
  'uniform float uSize0;',
  'uniform float uSize1;',
  'varying vec3 vCol;',
  'varying float vLife;',
  'varying float vSeed;',
  'varying vec2 vRot;',
  'void main() {',
  '  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
  '  gl_Position = projectionMatrix * mvPosition;',
  '  float life = clamp(aState.x, 0.0, 1.0);',
  '  float hf = 1.0 - pow(1.0 - life, 1.5);', // fracción de altura (sube frenando)
  '  float size = mix(uSize0, uSize1, sqrt(hf)) * (0.7 + 0.6 * aSeed);',
  '  float px = size * projectionMatrix[1][1] * uHalf.y;',
  '  if (projectionMatrix[2][3] == -1.0) px /= max(-mvPosition.z, 0.1);',
  '  gl_PointSize = clamp(px, 1.0, uMaxPt);',
  '  vCol = color;',
  '  vLife = life;',
  '  vSeed = aSeed;',
  '  vRot = vec2(cos(aState.y), sin(aState.y));',
  '  #include <fog_vertex>',
  '}',
].join('\n');

const ASH_FRAGMENT = [
  '#include <fog_pars_fragment>',
  'uniform sampler2D uNoise;',
  'uniform float uTime;',
  'uniform float uOpacity;',
  'uniform vec3 uGlow;', // brasa oscura (la base de la columna, iluminada por la lava)
  'uniform vec3 uHot;', // brasa viva (el corazón de las bocanadas que salen del cráter)
  'varying vec3 vCol;',
  'varying float vLife;',
  'varying float vSeed;',
  'varying vec2 vRot;',
  'void main() {',
  '  vec2 p = gl_PointCoord * 2.0 - 1.0;', // y hacia abajo
  '  float r2 = dot(p, p);',
  '  if (r2 >= 1.0) discard;',
  '  vec2 q = vec2(vRot.x * p.x - vRot.y * p.y, vRot.y * p.x + vRot.x * p.y);',
  '  vec2 uv = q * 0.32 + vSeed * vec2(7.31, 3.17);',
  // dominio deformado: el primer ruido desplaza el segundo (volutas que se retuercen)
  `  vec2 w = texture2D(uNoise, uv + vec2(0.0, -uTime * ${(6 / TIME_WRAP).toFixed(4)})).rg - 0.5;`,
  `  float n = texture2D(uNoise, uv * 1.7 + w * 0.55 + vec2(uTime * ${(4 / TIME_WRAP).toFixed(4)}, -uTime * ${(10 / TIME_WRAP).toFixed(4)})).r;`,
  '  float hf = 1.0 - pow(1.0 - vLife, 1.5);',
  // borde deshilachado: el ruido come el disco
  '  float dens = (1.0 - r2) * (0.2 + 1.25 * n);',
  '  float a = smoothstep(0.12, 0.62, dens);',
  '  a *= smoothstep(0.0, 0.07, vLife) * (1.0 - smoothstep(0.78, 1.0, vLife)) * uOpacity;',
  '  if (a < 0.01) discard;',
  // volumen: huecos oscuros, cara de arriba algo más clara; más oscura cuanto más sube
  '  float light = 0.62 + 0.55 * n - 0.12 * p.y;',
  '  vec3 col = vCol * light * mix(1.0, 0.62, hf);',
  // calor: cerca del cráter la ceniza es brasa; la columna baja recibe el resplandor por debajo
  '  float heat = 1.0 - smoothstep(0.0, 0.32, hf);',
  '  col = mix(col, uGlow * (0.5 + 0.7 * n), heat * 0.75);',
  '  col += uHot * (heat * heat * smoothstep(0.45, 0.85, n) * (1.0 - r2) * 0.9);',
  '  col += uGlow * (0.25 * (1.0 - smoothstep(0.2, 0.6, hf)) * (0.4 + 0.3 * (p.y + 1.0)));',
  '  gl_FragColor = vec4(col, a);',
  '  #include <fog_fragment>',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

const EMBER_VERTEX = [
  '#include <fog_pars_vertex>',
  'attribute vec3 color;',
  'attribute vec3 aVel;', // velocidad (m/s) en el mundo
  'attribute float aLife;', // 0 sale del cráter → 1 apagada
  'attribute float aSeed;',
  'uniform vec2 uHalf;',
  'uniform float uMaxPt;',
  'uniform float uStreak;',
  'varying vec3 vCol;',
  'varying float vLife;',
  'varying float vSeed;',
  'varying vec2 vDir;', // de la cola a la cabeza, en pantalla (y arriba)
  'varying float vLen;', // media estela, en unidades del punto (0..1)
  'varying float vW;', // medio grosor, en unidades del punto
  'void main() {',
  '  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
  '  vec4 head = projectionMatrix * mvPosition;',
  '  vec4 tail = projectionMatrix * (modelViewMatrix * vec4(position - aVel * uStreak, 1.0));',
  '  float hw = max(head.w, 1e-3);',
  '  vec2 h = head.xy / hw;',
  '  vec2 t = tail.w > 1e-3 ? tail.xy / tail.w : h;',
  '  vec2 d = (h - t) * uHalf;', // en píxeles
  '  float len = min(length(d), 4.0 * uMaxPt);',
  '  vDir = len > 1e-3 ? d / len : vec2(0.0, 1.0);',
  '  float wpx = 0.09 * projectionMatrix[1][1] * uHalf.y;',
  '  if (projectionMatrix[2][3] == -1.0) wpx /= max(-mvPosition.z, 0.1);',
  '  wpx = max(wpx, 0.75);',
  '  float raw = len + 2.0 * wpx + 2.0;',
  '  float size = clamp(raw, 2.0, uMaxPt);',
  '  float k = size / raw;', // si el punto se recorta, la estela se encoge entera
  // el punto se centra a media estela (la cabeza queda sobre la brasa): la cola cabe sin agrandar el cuadrado
  '  vec2 mid = h - vDir * (0.5 * len * k) / max(uHalf, vec2(1.0));',
  '  gl_Position = vec4(mid * head.w, head.z, head.w);',
  '  gl_PointSize = size;',
  '  vLen = len * k / size;',
  '  vW = 2.0 * wpx * k / size;',
  '  vCol = color;',
  '  vLife = aLife;',
  '  vSeed = aSeed;',
  '  #include <fog_vertex>',
  '}',
].join('\n');

const EMBER_FRAGMENT = [
  '#include <fog_pars_fragment>',
  'uniform float uTime;',
  'uniform float uOpacity;',
  'varying vec3 vCol;',
  'varying float vLife;',
  'varying float vSeed;',
  'varying vec2 vDir;',
  'varying float vLen;',
  'varying float vW;',
  'void main() {',
  '  vec2 p = gl_PointCoord * 2.0 - 1.0;',
  '  p.y = -p.y;', // gl_PointCoord va hacia abajo; la pantalla, hacia arriba
  '  float al = dot(p, vDir);',
  '  float ac = dot(p, vec2(-vDir.y, vDir.x));',
  // cápsula de la cola a la cabeza
  '  float s = clamp(al, -vLen, vLen);',
  '  float dist = length(vec2(al - s, ac)) / max(vW, 1e-3);',
  '  float core = 1.0 - smoothstep(0.3, 1.0, dist);',
  '  float g = vLen > 1e-3 ? clamp((al + vLen) / (2.0 * vLen), 0.0, 1.0) : 1.0;', // 0 cola → 1 cabeza
  '  float a = core * (0.2 + 0.8 * g * g);',
  // se enfría: blanca-amarilla al salir, su color, rojo oscuro y fuera
  '  vec3 col = mix(vec3(1.0, 0.92, 0.65), vCol, smoothstep(0.0, 0.35, vLife));',
  '  col *= (1.0 - 0.75 * smoothstep(0.55, 1.0, vLife)) * (1.0 + 0.8 * g * (1.0 - vLife));',
  `  float flick = 0.75 + 0.25 * sin(uTime * ${((2 * Math.PI * 730) / TIME_WRAP).toFixed(5)} + vSeed * 40.0);`,
  '  a *= flick * smoothstep(0.0, 0.04, vLife) * (1.0 - smoothstep(0.7, 1.0, vLife)) * uOpacity;',
  ...FOG_DIM,
  '  if (a < 0.003) discard;',
  '  gl_FragColor = vec4(col, a);',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

const tmpSize = new THREE.Vector2();
const tmpMv = new THREE.Matrix4();

/**
 * Crea la erupción alrededor del cráter.
 * opts: rng (del hoyo), center [x, z], radius (m, dispersión de la ceniza), base (y del
 * cráter, m), level (0/1/2 = Bajo/Medio/Alto) y wind [x, z] (dirección de la deriva).
 * Devuelve { group, counts: {ash, embers}, update(t), dispose() }.
 */
export function makeEruption({ rng, center = [0, 0], radius = 20, base = 8, level = 1, wind = [1, 0.3] }) {
  const L = Math.max(0, Math.min(2, Math.round(Number(level) || 0)));
  const B = ERUPTION_BUDGET[L];
  const r = mulberry32(Math.floor(rng() * 4294967296));
  const [cx, cz] = center;
  const wlen = Math.hypot(wind[0], wind[1]) || 1;
  const wx = wind[0] / wlen, wz = wind[1] / wlen;
  const c = new THREE.Color();

  // ceniza: cada bocanada tiene su ángulo y distancia al eje, su altura de salida, su fase,
  // su ritmo de subida, su giro y su semilla de ruido
  const nA = B.ash;
  const ash = new Float32Array(nA * 3), ashCol = new Float32Array(nA * 3);
  const ashState = new Float32Array(nA * 2), ashSeed = new Float32Array(nA);
  const ashP = new Float32Array(nA * 6); // a0, d0, y0, fase, ritmo, giro (rad/s)
  for (let i = 0; i < nA; i++) {
    ashP[i * 6] = r() * Math.PI * 2;
    ashP[i * 6 + 1] = Math.sqrt(r()) * radius * 0.3;
    ashP[i * 6 + 2] = base + 0.6 + r() * 1.4; // base + hasta 2 m: la cima queda en base + ERUPTION_TOP
    ashP[i * 6 + 3] = r();
    ashP[i * 6 + 4] = 0.05 + r() * 0.04; // una vuelta cada 11-20 s
    ashP[i * 6 + 5] = (r() - 0.5) * 0.6;
    ashSeed[i] = r();
    c.set(ASH_COLORS[Math.floor(r() * ASH_COLORS.length)]).multiplyScalar(0.9 + r() * 0.2).toArray(ashCol, i * 3);
  }
  // brasas: salen del fondo del cráter con un tiro parabólico (arriba y algo hacia fuera)
  const nE = B.embers;
  const emb = new Float32Array(nE * 3), embCol = new Float32Array(nE * 3);
  const embVel = new Float32Array(nE * 3), embLife = new Float32Array(nE), embSeed = new Float32Array(nE);
  const embP = new Float32Array(nE * 8); // x0, y0, z0, vx, vy, vz, vuelo (s), fase
  for (let i = 0; i < nE; i++) {
    const a = r() * Math.PI * 2, d = radius * (0.08 + r() * 0.22);
    const dir = a + (r() - 0.5) * 1.2, hs = 0.8 + r() * 2.6, vy = 7 + r() * 6;
    embP.set([cx + Math.cos(a) * d, base + r(), cz + Math.sin(a) * d, Math.cos(dir) * hs, vy, Math.sin(dir) * hs], i * 8);
    embP[i * 8 + 6] = ((2 * vy) / GRAVITY) * (0.55 + r() * 0.35); // se apaga antes de caer al cráter
    embP[i * 8 + 7] = r();
    embSeed[i] = r();
    c.set(EMBER_COLORS[Math.floor(r() * EMBER_COLORS.length)]).toArray(embCol, i * 3);
  }

  // uniformes compartidos por los dos materiales (merge clona: se ponen después)
  const shared = { uTime: { value: 0 }, uHalf: { value: new THREE.Vector2(400, 400) } };
  const noise = noiseTexture();
  const size0 = (1.4 + radius * 0.04) * ASH_GROW[L], size1 = (4 + radius * 0.25) * ASH_GROW[L];

  const group = new THREE.Group();
  group.name = 'eruption';
  const ashGeo = new THREE.BufferGeometry();
  ashGeo.setAttribute('position', new THREE.BufferAttribute(ash, 3));
  ashGeo.setAttribute('color', new THREE.BufferAttribute(ashCol, 3));
  ashGeo.setAttribute('aState', new THREE.BufferAttribute(ashState, 2));
  ashGeo.setAttribute('aSeed', new THREE.BufferAttribute(ashSeed, 1));
  const order = new Uint16Array(nA).map((_, i) => i);
  ashGeo.setIndex(new THREE.BufferAttribute(order, 1)); // orden de dibujo: de atrás adelante
  const ashUni = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uMaxPt: { value: ASH_MAX_PX[L] }, uSize0: { value: size0 }, uSize1: { value: size1 }, uOpacity: { value: 0.62 },
    uGlow: { value: new THREE.Color(0x7a2410) }, uHot: { value: new THREE.Color(0xff7a1a) },
  }]);
  Object.assign(ashUni, shared, { uNoise: { value: noise } });
  const ashMat = new THREE.ShaderMaterial({ uniforms: ashUni, vertexShader: ASH_VERTEX, fragmentShader: ASH_FRAGMENT, fog: true, transparent: true, depthWrite: false });
  ashMat.name = 'eruption-ash';
  const ashPts = new THREE.Points(ashGeo, ashMat);
  ashPts.name = 'eruption-ash';

  const embGeo = new THREE.BufferGeometry();
  embGeo.setAttribute('position', new THREE.BufferAttribute(emb, 3));
  embGeo.setAttribute('color', new THREE.BufferAttribute(embCol, 3));
  embGeo.setAttribute('aVel', new THREE.BufferAttribute(embVel, 3));
  embGeo.setAttribute('aLife', new THREE.BufferAttribute(embLife, 1));
  embGeo.setAttribute('aSeed', new THREE.BufferAttribute(embSeed, 1));
  const embUni = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uMaxPt: { value: EMBER_MAX_PX[L] }, uStreak: { value: STREAK }, uOpacity: { value: 0.95 } }]);
  Object.assign(embUni, shared);
  const embMat = new THREE.ShaderMaterial({ uniforms: embUni, vertexShader: EMBER_VERTEX, fragmentShader: EMBER_FRAGMENT, fog: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  embMat.name = 'eruption-embers';
  const embPts = new THREE.Points(embGeo, embMat);
  embPts.name = 'eruption-embers';

  // tamaño del lienzo y límite de tamaño de punto de la GPU (se pregunta una vez)
  let gpuMax = 0;
  const viewport = (renderer) => {
    renderer.getDrawingBufferSize(tmpSize);
    shared.uHalf.value.set(tmpSize.x / 2, tmpSize.y / 2);
    if (!gpuMax) {
      const gl = renderer.getContext();
      gpuMax = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)?.[1] || 64;
      ashUni.uMaxPt.value = Math.min(ASH_MAX_PX[L], gpuMax);
      embUni.uMaxPt.value = Math.min(EMBER_MAX_PX[L], gpuMax);
    }
  };
  // la ceniza se mezcla en normal: de atrás adelante (casi ordenada del fotograma anterior,
  // la inserción es casi lineal)
  const depth = new Float32Array(nA);
  ashPts.onBeforeRender = (renderer, scene, camera) => {
    viewport(renderer);
    const e = tmpMv.multiplyMatrices(camera.matrixWorldInverse, ashPts.matrixWorld).elements;
    for (let i = 0; i < nA; i++) depth[i] = e[2] * ash[i * 3] + e[6] * ash[i * 3 + 1] + e[10] * ash[i * 3 + 2] + e[14];
    for (let i = 1; i < nA; i++) {
      const v = order[i], d = depth[v];
      let j = i - 1;
      while (j >= 0 && depth[order[j]] > d) {
        order[j + 1] = order[j];
        j--;
      }
      order[j + 1] = v;
    }
    ashGeo.index.needsUpdate = true;
  };
  embPts.onBeforeRender = (renderer) => viewport(renderer);
  ashPts.raycast = embPts.raycast = () => {}; // solo es dibujo

  group.add(ashPts, embPts);
  group.frustumCulled = false;
  ashPts.frustumCulled = false;
  embPts.frustumCulled = false;

  const H = ERUPTION_TOP;
  const update = (t) => {
    shared.uTime.value = frac(t / TIME_WRAP) * TIME_WRAP;
    // ceniza: sube frenando, el viento dobla la columna, se ensancha y gira con la altura; la
    // columna entera serpentea (seno de la altura) y cada bocanada tiene su propio remolino
    for (let i = 0; i < nA; i++) {
      const o = i * 6, a0 = ashP[o], d0 = ashP[o + 1], y0 = ashP[o + 2], ph = ashP[o + 3];
      const k = frac(t * ashP[o + 4] + ph);
      const e = 1 - Math.pow(1 - k, 1.5);
      const h = y0 + e * (H - 2);
      const drift = e * e * 14; // el viento la empuja más arriba
      const rad = d0 * (0.6 + 2.2 * e) + e * radius * 0.15;
      const ang = a0 + e * 2.5 + t * 0.12;
      const snake = Math.sin(h * 0.3 - t * 0.7) * 1.5 * e;
      const amp = 0.3 + 1.2 * e;
      const tx = (Math.sin(h * 0.45 + t * 0.5 + a0 * 3) + 0.5 * Math.sin(h * 1.1 - t * 0.9 + ph * 9)) * amp;
      const tz = (Math.cos(h * 0.38 - t * 0.45 + a0 * 2) + 0.5 * Math.cos(h * 0.95 + t * 0.8 + ph * 7)) * amp;
      ash[i * 3] = cx + wx * drift - wz * snake + Math.cos(ang) * rad + tx;
      ash[i * 3 + 1] = h;
      ash[i * 3 + 2] = cz + wz * drift + wx * snake + Math.sin(ang) * rad + tz;
      ashState[i * 2] = k;
      ashState[i * 2 + 1] = frac(ashSeed[i] + (t * ashP[o + 5]) / (Math.PI * 2)) * Math.PI * 2;
    }
    // brasas: tiro parabólico con deriva de viento; la velocidad va al sombreador (estela)
    for (let i = 0; i < nE; i++) {
      const o = i * 8, T = embP[o + 6];
      const k = frac(t / T + embP[o + 7]), s = k * T;
      const vx = embP[o + 3] + wx * EMBER_WIND, vz = embP[o + 5] + wz * EMBER_WIND, vy = embP[o + 4];
      emb[i * 3] = embP[o] + vx * s;
      emb[i * 3 + 1] = embP[o + 1] + vy * s - 0.5 * GRAVITY * s * s;
      emb[i * 3 + 2] = embP[o + 2] + vz * s;
      embVel[i * 3] = vx;
      embVel[i * 3 + 1] = vy - GRAVITY * s;
      embVel[i * 3 + 2] = vz;
      embLife[i] = k;
    }
    ashGeo.attributes.position.needsUpdate = true;
    ashGeo.attributes.aState.needsUpdate = true;
    embGeo.attributes.position.needsUpdate = true;
    embGeo.attributes.aVel.needsUpdate = true;
    embGeo.attributes.aLife.needsUpdate = true;
  };
  update(0);
  return {
    group,
    counts: { ash: nA, embers: nE },
    update,
    dispose() {
      ashGeo.dispose();
      embGeo.dispose();
      noise.dispose();
      ashMat.dispose();
      embMat.dispose();
    },
  };
}
