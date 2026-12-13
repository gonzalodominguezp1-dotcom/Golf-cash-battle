// Muros del tema estadio (familia 'stadium'): vallas publicitarias LED de banda, como las que rodean un campo de
// fútbol. Solo visual: la física (WALL_HALF y los segmentos de wallSegmentsOf) no cambia; el muro mide lo mismo.
//
// Técnica:
// - Una sola malla por tramo: BoxGeometry de esquinas vivas de WALL_BODY_H_NEW de alto y 2·WALL_HALF de ancho (la
//   misma caja que el muro de neón: 12 triángulos y 1 llamada en todos los niveles).
// - Carcasa oscura (MeshStandardMaterial) y, en las dos caras largas, una pantalla de LED pintada por el sombreador
//   (onBeforeCompile): rejilla de LED de STADIUM_LED.pitch m, cada LED un punto redondo encendido con el color del
//   anuncio. Debajo, el zócalo; arriba, el marco con un filo blanco.
// - Anuncios: cada STADIUM_AD.slot s la pantalla cambia (barrido de abajo arriba) entre cuatro: texto sobre azul,
//   franjas en diagonal que corren, texto sobre oro y texto sobre blanco. El texto (GOLF CASH BATTLE, GOL! GOL!,
//   MINIGOLF ★ GCB ★) va en un mapa de bits de LED (DataTexture pintada en código con una fuente de 5 x 7, sin canvas:
//   sale igual en node) que se lee con texelFetch, un téxel por LED: nítido de cerca y sin costuras. Corre hacia la
//   izquierda, como en un estadio. Todas las vallas cambian a la vez (el campo entero anuncia lo mismo).
// - Cara de arriba (la que más se ve desde la cámara): carcasa algo más clara con una línea de LED oro por el
//   centro y destellos que corren a lo largo. Testeros: carcasa con una franja azul.
// - Brillo: el de la pantalla va por emissive (blanco, STADIUM_GLOW) multiplicado por el color del LED: course.js lo
//   atenúa con emissiveIntensity cuando el muro tapa la bola, como el resto de muros.
// - Golpe: hit(x, s) escribe en uno de STADIUM_HIT.slots huecos; una onda de luz blanca sale de x a lo largo de la
//   valla. stadiumFlashAt hace la misma cuenta en JS (tests).
// - Calidad: Bajo, LED cuadrados llenos (sin rejilla fina); Medio, LED redondos; Alto, además un brillo suave
//   alrededor de cada LED. Mismo número de triángulos en todos (customProgramCacheKey por nivel).
// - update(t) solo escribe un número (uSwTime): nada se crea por fotograma. Material uno por muro (golpe y
//   transparencia por tramo); el mapa de bits es uno solo, compartido entre hoyos (gcbShared: el dispose no lo libera).
// - Determinista: la semilla del muro (opts.seed o el largo) solo desplaza el texto; sin Math.random.
import * as THREE from 'three';
import { WALL_BODY_H_NEW, WALL_HALF } from './wallsCommon.js';
import { treeLevel } from './treeKit.js';

/** Rejilla de la pantalla: lado del LED (m), zócalo y marco (m). La pantalla tiene STADIUM_LED.rows filas. */
export const STADIUM_LED = Object.freeze({ base: 0.045, bezel: 0.035, rows: 9 });
const SCREEN_H = WALL_BODY_H_NEW - STADIUM_LED.base - STADIUM_LED.bezel;
/** Lado (m) de un LED: la pantalla tiene `rows` LED de alto (7 de texto y uno de margen arriba y abajo). */
export const STADIUM_LED_PITCH = SCREEN_H / STADIUM_LED.rows;
/** Anuncios: segundos por anuncio, duración del barrido (s), velocidad del texto (m/s) y número de anuncios. */
export const STADIUM_AD = Object.freeze({ slot: 6, wipe: 0.45, speed: 0.55, count: 4 });
/** Onda del golpe: huecos simultáneos, vida (s), velocidad del frente (m/s), anchura y fuerza máxima. */
export const STADIUM_HIT = Object.freeze({ slots: 2, life: 1.1, speed: 5, k: 5, maxStrength: 1.5 });
/** Brillo de la pantalla (emissiveIntensity de base). */
export const STADIUM_GLOW = 1;
/** Mensajes de las vallas (en el orden del mapa de bits). */
export const STADIUM_MESSAGES = Object.freeze(['GOLF CASH BATTLE', 'GOL! GOL! GOL!', 'MINIGOLF * GCB *']);

/** Colores por defecto (los de la ficha walls del tema estadio). */
const DEFAULT_STYLE = {
  housing: 0x15181f, top: 0x2a2f3a, trim: 0xf4f6ff, stripe: 0x2f6fe0, lane: 0xf2c94c,
  screens: [0x1f4fd0, 0xf2c94c, 0xf4f6ff], ink: [0xffffff, 0x0b1a3c, 0x1f4fd0], glow: STADIUM_GLOW,
};

const LEVEL_Q = { low: 0, medium: 1, high: 2 };

const f = (n) => {
  const s = Number(n).toString();
  return /[.e]/.test(s) ? s : s + '.0';
};
const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const bodyGeometry = (len) => new THREE.BoxGeometry(len, WALL_BODY_H_NEW, WALL_HALF * 2);

/** Triángulos y llamadas de un tramo (medido de la geometría real; no depende del largo ni del nivel). */
export const STADIUM_WALL_BUDGET = Object.freeze(
  Object.fromEntries(
    Object.keys(LEVEL_Q).map((level) => {
      const b = bodyGeometry(1);
      const n = tris(b);
      b.dispose();
      return [level, Object.freeze({ tris: n, calls: 1 })];
    }),
  ),
);

/** Intensidad del destello del golpe en x (m desde el centro del tramo) en el tiempo t. hits: Vector4 (x, t0, fuerza, -). */
export function stadiumFlashAt(hits, t, x) {
  const { life, speed, k, maxStrength } = STADIUM_HIT;
  let g = 0;
  for (const h of hits) {
    const age = t - h.y;
    if (age < 0 || age > life) continue;
    const fr = Math.abs(Math.abs(x - h.x) - age * speed);
    g += h.z * (1 - age / life) * Math.exp(-fr * fr * k);
  }
  return Math.min(g, maxStrength);
}

// ---------- mapa de bits de los mensajes (un téxel por LED) ----------

// fuente de 5 x 7 de las vallas (de arriba abajo; # = LED encendido). '*' es una estrella.
const FONT = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '*': ['..#..', '..#..', '#####', '.###.', '.###.', '##.##', '#...#'],
};
/** LED de ancho de cada carácter (5 de letra y 1 de separación) y hueco al final de cada mensaje (en caracteres). */
const CHAR_W = 6;
const MSG_GAP = 4;
const BITMAP_W = 128;
const MSG_H = 8; // 7 filas de letra y una vacía

/** Ancho (en LED) de cada mensaje con su hueco final: es lo que tarda en repetirse a lo largo de la valla. */
export const STADIUM_MESSAGE_W = Object.freeze(STADIUM_MESSAGES.map((m) => (m.length + MSG_GAP) * CHAR_W));

let bitmap = null;
let bitmapBits = null;

/** ¿Está encendido el LED (x, fila desde abajo 0..6) del mensaje m? (la misma cuenta que lee el sombreador) */
export function stadiumLedOn(m, x, row) {
  stadiumMessageBitmap();
  const w = STADIUM_MESSAGE_W[m];
  const lx = ((x % w) + w) % w;
  return bitmapBits[(m * MSG_H + row) * BITMAP_W + lx] === 1;
}

/** Mapa de bits de los mensajes: DataTexture RGBA de BITMAP_W x (MSG_H · mensajes), R = LED encendido. Uno, compartido. */
export function stadiumMessageBitmap() {
  if (bitmap) return bitmap;
  const H = MSG_H * STADIUM_MESSAGES.length;
  const bits = new Uint8Array(BITMAP_W * H);
  STADIUM_MESSAGES.forEach((msg, m) => {
    [...msg].forEach((ch, i) => {
      const rows = FONT[ch];
      if (!rows) return; // espacio
      rows.forEach((line, r) => {
        for (let c = 0; c < 5; c++) if (line[c] === '#') bits[(m * MSG_H + (6 - r)) * BITMAP_W + i * CHAR_W + c] = 1;
      });
    });
  });
  const data = new Uint8Array(BITMAP_W * H * 4);
  for (let i = 0; i < bits.length; i++) data.set([bits[i] * 255, 0, 0, 255], i * 4);
  bitmapBits = bits;
  bitmap = new THREE.DataTexture(data, BITMAP_W, H, THREE.RGBAFormat);
  bitmap.magFilter = bitmap.minFilter = THREE.NearestFilter;
  bitmap.generateMipmaps = false;
  bitmap.needsUpdate = true;
  bitmap.name = 'stadium-led-text';
  bitmap.userData.gcbShared = true;
  return bitmap;
}

// ---------- sombreador (parche de MeshStandardMaterial) ----------

function fragmentPatch(level) {
  const q = LEVEL_Q[level];
  const { base, rows } = STADIUM_LED;
  const P = STADIUM_LED_PITCH;
  const head = [
    'uniform float uSwTime;',
    'uniform float uSwSeed;',
    'uniform float uSwGlow;',
    'uniform vec3 uSwScreen[3];',
    'uniform vec3 uSwInk[3];',
    'uniform vec3 uSwTrim;',
    'uniform vec3 uSwTop;',
    'uniform vec3 uSwStripe;',
    'uniform vec3 uSwLane;',
    `uniform vec4 uSwHits[${STADIUM_HIT.slots}];`,
    'uniform sampler2D uSwText;',
    'varying vec4 vSwWall;',
    // la misma cuenta que stadiumFlashAt
    'float swFlash(float x) {',
    '  float g = 0.0;',
    `  for (int i = 0; i < ${STADIUM_HIT.slots}; i++) {`,
    '    vec4 h = uSwHits[i];',
    '    float age = uSwTime - h.y;',
    `    if (age < 0.0 || age > ${f(STADIUM_HIT.life)}) continue;`,
    `    float fr = abs(abs(x - h.x) - age * ${f(STADIUM_HIT.speed)});`,
    `    g += h.z * (1.0 - age / ${f(STADIUM_HIT.life)}) * exp(-fr * fr * ${f(STADIUM_HIT.k)});`,
    '  }',
    `  return min(g, ${f(STADIUM_HIT.maxStrength)});`,
    '}',
    // LED encendido del mensaje m en la columna lx (en LED) y la fila r (0..6 desde abajo)
    'float swText(int m, float lx, int r) {',
    `  float w = m == 0 ? ${f(STADIUM_MESSAGE_W[0])} : m == 1 ? ${f(STADIUM_MESSAGE_W[1])} : ${f(STADIUM_MESSAGE_W[2])};`,
    '  int x = int(mod(lx, w));',
    `  return texelFetch(uSwText, ivec2(x, m * ${MSG_H} + r), 0).r;`,
    '}',
    // color del LED (columna c, fila r de la pantalla) en el anuncio `ad`
    'vec3 swAd(float ad, vec2 led) {',
    '  float inside = step(1.0, led.y) * step(led.y, 7.0);',
    '  int r = int(clamp(led.y - 1.0, 0.0, 6.0));',
    `  float scroll = uSwTime * ${f(STADIUM_AD.speed / P)} + uSwSeed;`,
    '  if (ad < 0.5) {',
    '    float on = inside * swText(0, led.x + scroll, r);',
    '    return mix(uSwScreen[0], uSwInk[0], on);',
    '  } else if (ad < 1.5) {',
    // franjas en diagonal, azul y blanco, que corren a lo largo
    '    float s = fract((led.x + led.y * 1.4) / 18.0 - uSwTime * 0.45);',
    '    return mix(uSwScreen[0], uSwScreen[2], step(0.5, s));',
    '  } else if (ad < 2.5) {',
    '    float on = inside * swText(1, led.x + scroll * 1.3, r);',
    '    return mix(uSwScreen[1], uSwInk[1], on);',
    '  }',
    '  float on = inside * swText(2, led.x + scroll, r);',
    '  return mix(uSwScreen[2], uSwInk[2], on);',
    '}',
  ].join('\n');
  const body = [
    '{',
    `  float flash = swFlash(vSwWall.w);`,
    '  float face = vSwWall.z;',
    '  vec3 emit = vec3(0.0);',
    '  if (face > 0.5 && face < 1.5) {',
    // cara larga: zócalo, pantalla y marco con un filo blanco
    `    float sy = vSwWall.y - ${f(base)};`,
    `    float screen = step(0.0, sy) * step(sy, ${f(SCREEN_H)});`,
    `    vec2 g = vec2(vSwWall.x, sy) / ${f(P)};`,
    '    vec2 led = floor(g);',
    // anuncio de este momento y barrido de abajo arriba al cambiar
    `    float tt = uSwTime / ${f(STADIUM_AD.slot)};`,
    '    float slot = floor(tt);',
    `    float wipe = clamp(fract(tt) * ${f(STADIUM_AD.slot / STADIUM_AD.wipe)}, 0.0, 1.0);`,
    `    float ad = mod(slot, ${f(STADIUM_AD.count)});`,
    `    float prev = mod(slot + ${f(STADIUM_AD.count - 1)}, ${f(STADIUM_AD.count)});`,
    `    float cur = step(led.y, wipe * ${f(rows)});`,
    '    vec3 c = mix(swAd(prev, led), swAd(ad, led), cur);',
    // filo del barrido: una fila blanca
    `    c = mix(c, vec3(1.0), (1.0 - step(0.999, wipe)) * step(abs(led.y - floor(wipe * ${f(rows)})), 0.5) * 0.7);`,
    ...(q === 0
      ? ['    float dotm = 0.85;']
      : [
          '    vec2 cf = fract(g) - 0.5;',
          '    float aa = max(fwidth(g.x), 0.001);',
          '    float dotm = 1.0 - smoothstep(0.36 - aa, 0.36 + aa, length(cf));',
          // de lejos (LED más pequeño que el píxel) se ve el promedio, sin moiré
          '    dotm = mix(dotm, 0.55, smoothstep(0.35, 0.9, aa));',
          ...(q >= 2 ? ['    dotm += 0.18 * (1.0 - smoothstep(0.0, 0.5, length(cf))) * (1.0 - smoothstep(0.35, 0.9, aa));'] : []),
        ]),
    '    c = mix(c, vec3(1.0), clamp(flash, 0.0, 1.0) * 0.75);',
    '    emit = c * dotm * screen;',
    '    diffuseColor.rgb *= 1.0 - 0.85 * screen;',
    // filo blanco en lo alto del marco y una línea fina bajo la pantalla
    `    float lip = step(${f(WALL_BODY_H_NEW - 0.01)}, vSwWall.y);`,
    `    float sill = step(abs(vSwWall.y - ${f(base - 0.006)}), 0.004);`,
    '    diffuseColor.rgb = mix(diffuseColor.rgb, uSwTrim, max(lip, sill));',
    '    emit += uSwTrim * lip * 0.25;',
    '  } else if (face > 2.5) {',
    // arriba: carcasa clara con una línea de LED oro por el centro y destellos que corren
    `    float lane = 1.0 - step(0.025, abs(vSwWall.y));`,
    '    float run = step(0.62, fract(vSwWall.x / 0.6 - uSwTime * 1.2));',
    '    diffuseColor.rgb = mix(uSwTop, uSwLane * 0.4, lane);',
    '    emit = uSwLane * lane * (0.45 + 0.9 * run + flash);',
    `    float edge = step(${f(WALL_HALF - 0.012)}, abs(vSwWall.y));`,
    '    diffuseColor.rgb = mix(diffuseColor.rgb, uSwTrim, edge);',
    '  } else if (face > 1.5) {',
    // testeros: franja azul a media altura
    `    float band = step(abs(vSwWall.y - ${f(WALL_BODY_H_NEW * 0.55)}), 0.05);`,
    '    emit = uSwStripe * band * 0.8;',
    '    diffuseColor.rgb = mix(diffuseColor.rgb, uSwStripe * 0.3, band);',
    '  }',
    '  totalEmissiveRadiance = emit * totalEmissiveRadiance * uSwGlow;',
    '}',
  ].join('\n');
  return { head, body };
}

const VERT_HEAD = 'attribute vec4 aSwWall;\nvarying vec4 vSwWall;';

function patch(mat, uniforms, frag, key) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms); // por referencia: hit/update escriben aquí
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSwWall = aSwWall;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${frag.head}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${frag.body}`);
  };
  mat.customProgramCacheKey = () => key;
}

/**
 * aSwWall por vértice: (a, b, cara, x real). Caras largas (cara 1): a = m a lo largo, de izquierda a derecha según se
 * mira (el texto no sale en espejo), b = altura. Testeros (2): a = z, b = altura. Arriba (3): a = x, b = z. Abajo: 0.
 */
function wallAttribute(geo) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const out = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    let a = x, b = y, face = 0;
    if (az >= ax && az >= ay) {
      face = 1;
      a = nor.getZ(i) > 0 ? x : 40 - x;
    } else if (ax >= ay) {
      face = 2;
      a = z;
    } else if (nor.getY(i) > 0) {
      face = 3;
      b = z;
    }
    out.set([a, b, face, x], i * 4);
  }
  geo.setAttribute('aSwWall', new THREE.BufferAttribute(out, 4));
}

/** Desplazamiento del texto del muro (en LED), determinista. */
function wallSeed(seed, len) {
  let a = (seed ?? Math.round(len * 1000)) >>> 0;
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  return ((a ^ (a >>> 16)) >>> 0) % 97;
}

/** Ficha de la valla del tema (theme.decor.walls) o la de por defecto. */
export const stadiumWallStyleOf = (theme) => (theme?.decor?.walls?.kind === 'stadium' ? theme.decor.walls : DEFAULT_STYLE);

/**
 * Valla LED de estadio. Mismo sitio y pivote que los demás muros: el cuerpo va de y = 0 a y = WALL_BODY_H_NEW,
 * centrado en x y z. opts: { level ('low'|'medium'|'high' o 0..2), seed }. Devuelve un Group con userData.wall =
 * { len, mats: [cuerpo], baseEmissive, uniforms, hit(x = 0, strength = 1), update(t, dt) }.
 */
export function makeStadiumWall(len, theme, { level = 'medium', seed } = {}) {
  level = treeLevel(level);
  const s = stadiumWallStyleOf(theme);
  const half = len / 2;
  const uniforms = {
    uSwTime: { value: 0 },
    uSwSeed: { value: wallSeed(seed, len) },
    uSwGlow: { value: 1 },
    uSwScreen: { value: s.screens.map((c) => new THREE.Color(c)) },
    uSwInk: { value: s.ink.map((c) => new THREE.Color(c)) },
    uSwTrim: { value: new THREE.Color(s.trim) },
    uSwTop: { value: new THREE.Color(s.top) },
    uSwStripe: { value: new THREE.Color(s.stripe) },
    uSwLane: { value: new THREE.Color(s.lane) },
    uSwHits: { value: Array.from({ length: STADIUM_HIT.slots }, () => new THREE.Vector4(0, -1e4, 0, 0)) },
    uSwText: { value: stadiumMessageBitmap() },
  };
  const mat = new THREE.MeshStandardMaterial({ color: s.housing, roughness: 0.55, metalness: 0.35, emissive: 0xffffff, emissiveIntensity: s.glow, transparent: true });
  mat.name = 'stadium-wall';
  patch(mat, uniforms, fragmentPatch(level), `gcb-stadiumwall|${level}`);

  const geo = bodyGeometry(len);
  geo.translate(0, WALL_BODY_H_NEW / 2, 0);
  wallAttribute(geo);
  const body = new THREE.Mesh(geo, mat);
  body.name = 'stadium-wall-body';

  const group = new THREE.Group();
  group.name = 'stadium-wall';
  group.add(body);

  const hits = uniforms.uSwHits.value;
  let next = 0;
  group.userData.wall = {
    len,
    mats: [mat],
    baseEmissive: s.glow,
    uniforms,
    /** Golpe en x (m desde el centro del tramo, se limita al muro) con fuerza 0..1,5. */
    hit(x = 0, strength = 1) {
      const h = hits[next];
      next = (next + 1) % hits.length;
      h.set(Math.max(-half, Math.min(half, x)), uniforms.uSwTime.value, Math.max(0, Math.min(STADIUM_HIT.maxStrength, strength)), 0);
    },
    /** Avanza la animación al tiempo t (s). Sin asignaciones. */
    update(t, _dt) {
      uniforms.uSwTime.value = t;
    },
  };
  return group;
}
