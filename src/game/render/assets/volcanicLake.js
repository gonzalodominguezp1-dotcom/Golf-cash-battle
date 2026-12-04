import * as THREE from 'three';
import { treeLevel } from './treeKit.js';

// Lago de lava (Paso V3 de 02-DOCS/wiki/ftd/assets-entorno-1a1.md). Solo lava (`volcano`, plano de magma) y caldera
// (lago del cráter, disco). Solo visual: no cambia física, colisiones ni luces.
//
// - MALLA: una rejilla de n x n celdas sobre un cuadrado [-1, 1]². Con forma `disc` el cuadrado se aplana en un
//   círculo (mapa cuadrado-disco, sin polos) con un borde irregular (dos armónicos, fase propia); con forma `plane`
//   queda rectangular. La malla cuenta 2·n² triángulos, siempre.
// - ORILLA: atributo `aEdge` (0 en el centro, 1 en el borde). El sombreador enciende la orilla; dentro, la costra y el
//   magma de lavaMaterial (lava.js). La superficie se mece muy poco (0,01-0,02 m, más en el centro, quieta en la orilla).
// - HUMO: bocanadas de calor (una nube de puntos, una llamada) que salen del lago y suben sin parar. Cada punto dibuja
//   una columna irregular con ruido (no un círculo): ver la sección del humo. Caliente abajo, gris oscuro arriba.
// - TIEMPO: `setVolcanicLakeTime(t)` mueve a la vez la lava y el humo (el hoyo lo llama cada fotograma).
// - RNG: una sola tirada del rng recibido (semilla propia para forma y humo): la forma no depende de la calidad.

export const VOLCANIC_LAKE_RNG_DRAWS = 1;
export const VOLCANIC_LAKE_SHAPES = ['disc', 'plane'];
/** Celdas por lado de la rejilla (por calidad). */
export const VOLCANIC_LAKE_GRID = { low: 4, medium: 7, high: 10 };
/** Triángulos = 2·n² (la malla no se recorta). Por debajo del árbol redondo (250/600/1200). */
export const VOLCANIC_LAKE_BUDGET = Object.fromEntries(Object.entries(VOLCANIC_LAKE_GRID).map(([l, n]) => [l, 2 * n * n]));
/** Amplitud del borde irregular (fracción del radio): armónicos 3 y 5. */
export const VOLCANIC_LAKE_RIM = { a3: 0.06, a5: 0.04 };
/** Parámetros de la lava del lago (los mismos que el lago de la caldera de hoy, environment.js). */
export const VOLCANIC_LAKE_LAVA = { flow: [0.15, 0.1], scale: 0.35, heat: -0.08 };
/** Bocanadas de humo por calidad (una llamada de puntos). */
export const VOLCANIC_SMOKE_COUNT = { low: 24, medium: 48, high: 80 };
/** Con `smokeAt` (solo sobre lava) hay menos sitio: la mitad de bocanadas, para que no se amontonen. */
export const VOLCANIC_SMOKE_MASKED = 0.5;
/** Aire (m) entre el nacimiento de una bocanada y lo que no es lava: lo que se abre y deriva al subir. */
export const VOLCANIC_SMOKE_MARGIN = 1.2;
/**
 * Humo: altura (m) a la que sube, deriva lateral (m), píxeles por metro a 1 m (foco de la cámara), ciclo (vueltas/s)
 * y ancho de la bocanada al nacer (m; crece hasta ×2,6 arriba).
 */
export const VOLCANIC_SMOKE = { height: 3.2, drift: 0.3, focal: 520, rate: [0.1, 0.2], size: [0.45, 0.85] };

const TAU = Math.PI * 2;

/** Generador propio de 32 bits (una tirada del rng recibido lo siembra). */
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const VERT = `attribute float aEdge; varying float vEdge; varying vec2 vP;
  uniform float uTime;
  #include <fog_pars_vertex>
  void main(){
    vEdge = aEdge;
    // ligero movimiento: la superficie se mece (más en el centro, quieta en la orilla)
    vec3 p = position;
    p.y += 0.012 * sin(uTime * 1.3 + p.x * 1.7 + p.z * 0.9) * (1.0 - 0.6 * aEdge)
         + 0.006 * sin(uTime * 2.3 - p.z * 2.9);
    vec4 w = modelMatrix * vec4(p, 1.0);
    vP = w.xz;
    vec4 mvPosition = viewMatrix * w;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

// Lava de lava.js (costra, magma y vetas) + orilla incandescente (uRim = 1 en el disco, 0 en el plano).
const FRAG = `uniform float uTime; uniform vec2 uFlow; uniform float uScale; uniform float uHeat; uniform float uRim;
  varying float vEdge; varying vec2 vP;
  #include <fog_pars_fragment>
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
  void main(){
    vec2 p = vP * uScale - uFlow * uTime * 0.4;
    float n = fbm(p * 0.9);
    float m = fbm(p * 2.2 + vec2(n * 2.0, -n) + uFlow * uTime * 0.2) + uHeat;
    vec3 col = mix(vec3(0.07, 0.015, 0.01), vec3(1.1, 0.26, 0.03), smoothstep(0.42, 0.7, m));
    col = mix(col, vec3(1.6, 0.75, 0.16), smoothstep(0.72, 0.92, m));
    // orilla: la costra se rompe y el borde arde (pulsa despacio)
    float band = smoothstep(0.8, 1.0, vEdge) * uRim;
    float pulse = 0.85 + 0.15 * sin(uTime * 1.7 + vP.x * 0.9);
    col = mix(col, vec3(1.5, 0.45, 0.08) * pulse, band * 0.75);
    col *= 0.9 + 0.12 * sin(uTime * 2.2 + vP.x * 0.8 + vP.y * 0.5);
    gl_FragColor = vec4(col, 1.0);
    #include <fog_fragment>
  }`;

// ── HUMO ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// Diseño: seguimos con THREE.Points (un objeto, un material, 0 triángulos; batch.js no fusiona puntos), pero cada punto
// ya no es un círculo: es una BOCANADA, una columna dibujada con ruido fbm dentro del cuadrado del sprite.
// - Forma: estrecha abajo (sale del magma) y abierta arriba; el ruido deforma el dominio (ondula más cuanto más alto) y
//   rompe los bordes en volutas deshilachadas. El ruido se desplaza hacia arriba dentro del sprite: el humo fluye.
// - Movimiento: sube acelerando (aire caliente), se abre, lo arrastran ráfagas lentas y se inclina con ellas.
// - Calor: anaranjado brillante abajo y al nacer, brasa en medio, gris oscuro arriba; el humo oscuro recibe el
//   resplandor de la lava por debajo. Las bocanadas se solapan en altura y se leen como columnas, no como bolas.
// aSeed = (fase, velocidad, ancho al nacer en m, semilla de ruido y ráfaga).
const SMOKE_VERT = `uniform float uTime; uniform float uH; uniform float uDrift; uniform float uFocal;
  attribute vec4 aSeed;
  varying float vLife; varying float vA; varying float vSeed; varying vec2 vRot;
  void main(){
    float life = fract(uTime * aSeed.y + aSeed.x);
    vLife = life;
    vSeed = aSeed.w;
    // la bocanada se abre al subir (metros)
    float size = aSeed.z * (0.8 + 1.8 * life);
    // sube sin parar, acelerando un poco (aire caliente), y el aire la arrastra en ráfagas lentas
    float rise = life * (0.75 + 0.25 * life);
    vec3 p = position;
    p.x += uDrift * life * (sin(aSeed.w + life * 6.0 + uTime * 0.7) + 0.4 * sin(aSeed.w * 2.1 + uTime * 1.9));
    p.z += uDrift * life * cos(aSeed.w * 1.3 + life * 5.0 + uTime * 0.6);
    p.y += 0.02 + uH * rise + size * 0.35;
    // se inclina con la ráfaga, más cuanto más alto
    float tilt = 0.4 * life * sin(aSeed.w * 2.0 + uTime * 0.5 + life * 3.0);
    vRot = vec2(cos(tilt), sin(tilt));
    vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = size * uFocal / max(-mv.z, 0.1);
    vA = smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.6, 1.0, life));
  }`;

const SMOKE_FRAG = `uniform float uTime;
  varying float vLife; varying float vA; varying float vSeed; varying vec2 vRot;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p){ float a = 0.5, s = 0.0;
    for (int i = 0; i < 3; i++){ s += a * vnoise(p); p = p * 2.07 + vec2(1.7, -3.1); a *= 0.5; }
    return s / 0.875; }
  void main(){
    // coordenadas de la bocanada: x en [-1, 1] e y hacia arriba en [-1, 1] (gl_PointCoord.y crece hacia abajo)
    vec2 q0 = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y) * 2.0;
    vec2 q = vec2(vRot.x * q0.x - vRot.y * q0.y, vRot.y * q0.x + vRot.x * q0.y);
    float yN = clamp(q.y * 0.5 + 0.5, 0.0, 1.0);
    vec2 o = vec2(vSeed * 3.1, vSeed * 1.7);
    // ondula al subir: deformación de dominio que crece con la altura y con la vida
    float w1 = fbm(vec2(q.x * 1.3, q.y * 1.1 - uTime * 0.45) + o);
    q.x += (w1 - 0.5) * (0.35 + 0.6 * yN + 0.4 * vLife);
    // columna: estrecha abajo, ancha arriba; se apaga al pie y en la punta
    float wid = mix(0.25, 0.8, yN);
    float core = (1.0 - smoothstep(wid * 0.35, wid, abs(q.x))) * smoothstep(0.0, 0.22, yN) * (1.0 - smoothstep(0.5, 1.0, yN));
    // volutas: el ruido sube dentro de la bocanada y deshilacha los bordes
    float n = fbm(vec2(q.x * 2.4, q.y * 1.6 - uTime * 0.8) + o);
    float n2 = fbm(vec2(q.x * 5.5 + n * 1.8, q.y * 3.8 - uTime * 1.4) + o.yx);
    float dens = core * (0.35 + n) - 0.35 * n2 + 0.08;
    // nada toca el borde del cuadrado del sprite (no se ve el recorte)
    float border = (1.0 - smoothstep(0.8, 1.0, abs(q0.x))) * (1.0 - smoothstep(0.8, 1.0, abs(q0.y)));
    float a = smoothstep(0.12, 0.55, dens) * border * vA;
    if (a < 0.01) discard;
    // calor: anaranjado brillante abajo y al nacer, brasa, gris oscuro arriba
    float h = clamp(1.0 - vLife * 1.5 - yN * 0.35 + (n - 0.5) * 0.5, 0.0, 1.0);
    vec3 col = mix(vec3(0.13, 0.11, 0.1), vec3(0.8, 0.24, 0.07), smoothstep(0.08, 0.5, h));
    col = mix(col, vec3(1.7, 0.72, 0.18), smoothstep(0.5, 0.95, h));
    // el humo oscuro recibe el resplandor de la lava por debajo
    col += vec3(0.3, 0.08, 0.02) * (1.0 - yN) * (1.0 - vLife);
    gl_FragColor = vec4(col, a * mix(0.9, 0.6, vLife));
  }`;

const MATS = {};
/** El material compartido del lago de una forma ('disc' o 'plane'). Su uniform uTime lo mueve el hoyo. */
export function volcanicLakeMaterial(shape = 'disc') {
  const key = shape === 'plane' ? 'plane' : 'disc';
  return (MATS[key] ??= new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uFlow: { value: new THREE.Vector2(...VOLCANIC_LAKE_LAVA.flow) },
        uScale: { value: VOLCANIC_LAKE_LAVA.scale },
        uHeat: { value: VOLCANIC_LAKE_LAVA.heat },
        uRim: { value: key === 'disc' ? 1 : 0 },
      },
    ]),
    vertexShader: VERT,
    fragmentShader: FRAG,
    fog: true,
  }));
}

let SMOKE_MAT = null;
/** El material compartido del humo (todas las bocanadas, todos los lagos). */
export function volcanicSmokeMaterial() {
  return (SMOKE_MAT ??= new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uH: { value: VOLCANIC_SMOKE.height },
      uDrift: { value: VOLCANIC_SMOKE.drift },
      uFocal: { value: VOLCANIC_SMOKE.focal },
    },
    vertexShader: SMOKE_VERT,
    fragmentShader: SMOKE_FRAG,
    transparent: true,
    depthWrite: false,
  }));
}

/** Tiempo de todo el lago (lava y humo). El hoyo lo llama cada fotograma con el reloj del viento. */
export function setVolcanicLakeTime(t) {
  volcanicLakeMaterial('disc').uniforms.uTime.value = t;
  volcanicLakeMaterial('plane').uniforms.uTime.value = t;
  volcanicSmokeMaterial().uniforms.uTime.value = t;
}

/**
 * Bocanadas del humo: dentro de la huella del lago (disco o rectángulo), con fase, velocidad, ancho y semilla.
 * smokeAt(x, z) (opcional, coordenadas del lago): altura a la que nace ahí el humo, o null si ahí no hay lava.
 */
function makeSmoke(r, level, shape, rx, rz, smokeAt) {
  const want = smokeAt ? Math.ceil(VOLCANIC_SMOKE_COUNT[level] * VOLCANIC_SMOKE_MASKED) : VOLCANIC_SMOKE_COUNT[level];
  const pos = [], seed = [];
  const [s0, s1] = VOLCANIC_SMOKE.rate;
  const [w0, w1] = VOLCANIC_SMOKE.size;
  // cada intento gasta las mismas tiradas: las bocanadas de Bajo son las primeras de Alto
  for (let tries = 0; pos.length < want * 3 && tries < want * 200; tries++) {
    let x, z;
    if (shape === 'disc') {
      const rad = Math.sqrt(r()) * 0.9, ang = r() * TAU;
      x = Math.cos(ang) * rad * rx;
      z = Math.sin(ang) * rad * rz;
    } else {
      x = (r() * 2 - 1) * 0.9 * rx;
      z = (r() * 2 - 1) * 0.9 * rz;
    }
    const own = [r(), s0 + (s1 - s0) * r(), w0 + (w1 - w0) * r(), r() * TAU];
    const y = smokeAt ? smokeAt(x, z) : 0;
    if (y === null) continue;
    pos.push(x, y, z);
    seed.push(...own);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4));
  const pts = new THREE.Points(geo, volcanicSmokeMaterial());
  pts.name = 'volcanic-smoke';
  pts.frustumCulled = false; // el humo sube fuera de la caja de la posición inicial
  return pts;
}

/**
 * Lago de lava: un grupo con la malla del lago y el humo (dos llamadas de dibujo). opts: { shape: 'disc' | 'plane'
 * (def. 'disc'), rx, rz (radios del disco, o semilados del plano; def. 1), smokeAt (dónde hay humo, ver makeSmoke) }. Una tirada del rng recibido.
 */
export function makeVolcanicLake(rng, level, opts = {}) {
  const L = treeLevel(level);
  const shape = opts.shape === 'plane' ? 'plane' : 'disc';
  const rx = opts.rx ?? 1, rz = opts.rz ?? 1;
  const n = VOLCANIC_LAKE_GRID[L], W = n + 1;
  // siempre las 4 tiradas de la forma (no dependen de la calidad); el generador propio usa la única tirada del rng recibido
  const r = mulberry(Math.floor(rng() * 4294967296));
  const R = [r(), r(), r(), r()];
  const p3 = R[0] * TAU, p5 = R[1] * TAU;
  const a3 = VOLCANIC_LAKE_RIM.a3 * (0.8 + 0.4 * R[2]), a5 = VOLCANIC_LAKE_RIM.a5 * (0.8 + 0.4 * R[3]);

  const pos = new Float32Array(W * W * 3), edge = new Float32Array(W * W);
  for (let iz = 0; iz < W; iz++) {
    for (let ix = 0; ix < W; ix++) {
      const u = -1 + (2 * ix) / n, v = -1 + (2 * iz) / n;
      const e = Math.max(Math.abs(u), Math.abs(v)); // 1 en el borde del cuadrado (= el borde del disco)
      let x = u, z = v;
      if (shape === 'disc') {
        // cuadrado -> disco (el borde del cuadrado cae en la circunferencia) y borde irregular que crece con e²
        x = u * Math.sqrt(1 - (v * v) / 2);
        z = v * Math.sqrt(1 - (u * u) / 2);
        const th = Math.atan2(z, x);
        const k = 1 + a3 * Math.sin(3 * th + p3) + a5 * Math.sin(5 * th + p5);
        const s = 1 + (k - 1) * e * e;
        x *= s;
        z *= s;
      }
      const k = iz * W + ix;
      pos[k * 3] = x * rx;
      pos[k * 3 + 1] = 0;
      pos[k * 3 + 2] = z * rz;
      edge[k] = e;
    }
  }
  const idx = [];
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      // (a, c, d) y (a, d, b): normal hacia +y (la cara de arriba)
      const a = iz * W + ix, b = a + 1, c = a + W, d = c + 1;
      idx.push(a, c, d, a, d, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aEdge', new THREE.BufferAttribute(edge, 1));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, volcanicLakeMaterial(shape));
  mesh.name = 'volcanic-lake';
  const g = new THREE.Group();
  g.name = 'volcanic-lake';
  const smoke = makeSmoke(r, L, shape, rx, rz, opts.smokeAt);
  g.add(mesh, smoke);
  g.userData.volcanicLake = { shape, level: L, grid: n, rx, rz, smoke: smoke.geometry.attributes.position.count };
  return g;
}
