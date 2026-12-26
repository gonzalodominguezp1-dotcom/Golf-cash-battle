// Muros de pista de neón con caracteres ASCII (Paso M, tema cyber2078; el tema neon lleva los de recreativa, arcadeWalls.js). Solo visual: la física
// (WALL_HALF y los segmentos de wallSegmentsOf) no cambia; el ancho del muro es el mismo.
//
// Técnica:
// - Una sola malla por tramo: BoxGeometry de esquinas vivas (sin RoundedBox y sin remate aparte, regla del Paso M
//   para neón e hielo) de WALL_BODY_H_NEW de alto y 2·WALL_HALF de ancho. 12 triángulos y 1 llamada en todo nivel.
// - Panel oscuro metálico (MeshStandardMaterial). La cara se cubre de caracteres ASCII en el neón del tema con un
//   parche del sombreador (onBeforeCompile): rejilla de celdas sobre el atributo aNwWall (u a lo largo de la cara,
//   altura, máscara de cara, x real), glifo del atlas de asciiNeon.js (el mismo, ya pintado en JS) muestreado con
//   textureGrad. Cada fila se desplaza despacio a su velocidad; los glifos cambian de vez en cuando (paso entero).
//   Profundidad (NEON_WALL_DEPTH): copias del glifo, más tenues y desplazadas detrás, hacen de cara lateral y sombra.
// - Color: neon y cyber2078 llevan un color fijo (fixedNeonColor: el neón[0] de su paleta) en todo.
// - Tira emisiva: la cara de arriba y los últimos NEON_WALL_STRIP m de las caras brillan con `emissive` del material
//   (el neón del tema), así course.js la atenúa con emissiveIntensity igual que el remate de hoy. Una luz corre por
//   ella y se enciende con el golpe.
// - Golpe: hit(x, s) escribe en uno de NEON_WALL_HIT.slots huecos (x, t0, fuerza); el sombreador saca una onda que
//   sale de x a lo largo del muro: los caracteres cambian a toda prisa, parpadean y se tiñen del segundo neón antes de
//   volver. neonGlitchAt hace la misma cuenta en JS (tests y laboratorio).
// - update(t, dt) solo escribe un número (uNwTime): nada se crea por fotograma.
// - Material: uno por muro (el golpe y la transparencia que pone course.js son por tramo), pero el programa de GPU
//   es uno por nivel (customProgramCacheKey) y el atlas es el compartido de asciiNeon.
// - Determinista: la semilla del muro sale de opts.seed o del largo; sin Math.random.
import * as THREE from 'three';
import { WALL_BODY_H_NEW, WALL_HALF } from './wallsCommon.js';
import { asciiGlyphAtlas, glyphIndex } from './asciiNeon.js';
import { treeLevel } from './treeKit.js';
import { THEMES } from '../../themes.js';

/** Onda de glitch del golpe: huecos simultáneos, vida (s), velocidad del frente (m/s), anchura y fuerza máxima. */
export const NEON_WALL_HIT = Object.freeze({ slots: 2, life: 1.6, speed: 4, k: 6, core: 0.35, maxStrength: 1.5 });
/** Alto (m) de la tira emisiva en lo alto de las caras (más la cara de arriba entera). */
export const NEON_WALL_STRIP = 0.03;

/**
 * Profundidad del texto ASCII (2026-11-28), solo en el sombreador: detrás de cada glifo, `taps` copias suyas
 * desplazadas hacia abajo a la derecha hasta `offset` (en celdas: x a lo largo, y hacia arriba), repartidas a partes
 * iguales; cada copia más tenue (`fade` por capa). Brillan `side` del neón (cara lateral) y oscurecen el panel
 * `shadow` (sombra). Bajo: una copia (sombra); Medio y Alto: 2 y 3 (relieve). Sin geometría: 0 triángulos más.
 */
export const NEON_WALL_DEPTH = Object.freeze({
  taps: Object.freeze({ low: 1, medium: 2, high: 3 }),
  offset: Object.freeze([0.16, -0.115]),
  fade: 0.25,
  side: 0.3,
  shadow: 0.6,
  addedTris: 0,
});

/** Detalle del sombreador por calidad (la geometría es la misma): filas de caracteres y desplazamiento de filas. */
const LEVEL_CFG = {
  low: { rows: 4, rowGlitch: false },
  medium: { rows: 5, rowGlitch: true },
  high: { rows: 6, rowGlitch: true },
};
const GLYPH_ASPECT = 0.72; // ancho / alto de una celda (la fuente es de 5 x 7)
const SCROLL = 0.55; // celdas por segundo (media) que se desplaza una fila
const CHANGE = 0.7; // cambios de glifo por segundo y celda (media)
const BLANK = 0.32; // parte de celdas vacías
const GLOW = 1.15; // brillo de los caracteres
const STRIP_GLOW = 0.9; // emissiveIntensity de la tira
const PANEL = 0x0d0c1c; // el mismo panel oscuro de hoy (course.js)
/** Glifos de la cara (en reposo) y los del glitch (bloques y signos densos). */
const FACE_GLYPHS = ['0', '1', '|', ':', '.', '=', '+', '-', '<', '>', '/', '\\', '[', ']', '*', '░'];
const GLITCH_GLYPHS = ['▓', '█', '■', '#', '▒', '*'];

const f = (n) => {
  const s = Number(n).toString();
  return /[.e]/.test(s) ? s : s + '.0';
};
const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const bodyGeometry = (len) => new THREE.BoxGeometry(len, WALL_BODY_H_NEW, WALL_HALF * 2);

/** Triángulos y llamadas de dibujo de un segmento (medido de la geometría real; no depende del largo ni del nivel). */
export const NEON_WALL_BUDGET = Object.freeze(
  Object.fromEntries(
    Object.keys(LEVEL_CFG).map((level) => {
      const b = bodyGeometry(1);
      const n = tris(b);
      b.dispose();
      return [level, Object.freeze({ tris: n, calls: 1 })];
    }),
  ),
);

/** Intensidad del glitch en x (m desde el centro del tramo) en el tiempo t. hits: Vector4 (x, t0, fuerza, -). */
export function neonGlitchAt(hits, t, x) {
  const { life, speed, k, core, maxStrength } = NEON_WALL_HIT;
  let g = 0;
  for (const h of hits) {
    const age = t - h.y;
    if (age < 0 || age > life) continue;
    const d = Math.abs(x - h.x);
    const fr = Math.abs(d - age * speed);
    const wave = Math.exp(-fr * fr * k);
    const burst = Math.exp(-d * d * 8) * Math.max(0, 1 - age / core);
    g += h.z * (1 - age / life) * Math.max(wave, burst);
  }
  return Math.min(g, maxStrength);
}

// ---------- sombreador (parche de MeshStandardMaterial) ----------

const ATLAS_GRID = [8, 4]; // columnas y filas del atlas de asciiNeon (32 px por tesela)

function fragmentPatch(level) {
  const { rows, rowGlitch } = LEVEL_CFG[level];
  const faceH = WALL_BODY_H_NEW - NEON_WALL_STRIP;
  const ch = faceH / rows, cw = ch * GLYPH_ASPECT;
  const list = (arr) => `float[${arr.length}](${arr.map((c) => f(glyphIndex(c))).join(', ')})`;
  const head = [
    'uniform float uNwTime;',
    'uniform float uNwSeed;',
    'uniform vec3 uNwColA;',
    'uniform vec3 uNwColB;',
    `uniform vec4 uNwHits[${NEON_WALL_HIT.slots}];`,
    'uniform sampler2D uNwAtlas;',
    'uniform float uNwGlow;',
    'varying vec4 vNwWall;',
    `const float NW_FACE[${FACE_GLYPHS.length}] = ${list(FACE_GLYPHS)};`,
    `const float NW_GLITCH[${GLITCH_GLYPHS.length}] = ${list(GLITCH_GLYPHS)};`,
    'float nwHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }',
    // la misma cuenta que neonGlitchAt
    'float nwGlitch(float x) {',
    '  float g = 0.0;',
    `  for (int i = 0; i < ${NEON_WALL_HIT.slots}; i++) {`,
    '    vec4 h = uNwHits[i];',
    '    float age = uNwTime - h.y;',
    `    if (age < 0.0 || age > ${f(NEON_WALL_HIT.life)}) continue;`,
    '    float d = abs(x - h.x);',
    `    float fr = abs(d - age * ${f(NEON_WALL_HIT.speed)});`,
    `    float wave = exp(-fr * fr * ${f(NEON_WALL_HIT.k)});`,
    `    float burst = exp(-d * d * 8.0) * max(0.0, 1.0 - age / ${f(NEON_WALL_HIT.core)});`,
    `    g += h.z * (1.0 - age / ${f(NEON_WALL_HIT.life)}) * max(wave, burst);`,
    '  }',
    `  return min(g, ${f(NEON_WALL_HIT.maxStrength)});`,
    '}',
    // glifo de la posición g0 de la rejilla (antes de desplazar filas): (trazo, halo, brillo de la celda). Fuera de las
    // filas de caracteres (debajo de la base o en la tira) no hay glifo: la profundidad no saca sombras de ahí.
    'vec3 nwGlyph(vec2 g0, vec2 gx, vec2 gy, float gl) {',
    '  vec2 g = g0;',
    '  float row = floor(g.y);',
    '  float dir = mod(row, 2.0) < 0.5 ? 1.0 : -1.0;',
    `  g.x += dir * ${f(SCROLL)} * (0.6 + 0.8 * nwHash(vec2(row, uNwSeed))) * uNwTime;`,
    ...(rowGlitch ? ['  g.x += (nwHash(vec2(row + uNwSeed, floor(uNwTime * 24.0))) - 0.5) * gl * 4.0;'] : []),
    '  vec2 cell = floor(g), fr = fract(g);',
    '  float hc = nwHash(cell + uNwSeed);',
    '  float fast = floor(uNwTime * 30.0);',
    `  float tick = floor(uNwTime * ${f(CHANGE)} * (0.5 + hc) + hc * 9.0) + step(0.08, gl) * fast;`,
    '  float h = nwHash(cell * 1.37 + vec2(tick * 0.173, uNwSeed));',
    `  float idx = NW_FACE[int(h * ${f(FACE_GLYPHS.length - 0.001)})];`,
    `  if (gl > 0.08 && nwHash(cell + fast * 0.31) < gl * 0.8) idx = NW_GLITCH[int(nwHash(cell.yx + fast) * ${f(GLITCH_GLYPHS.length - 0.001)})];`,
    `  float on = max(step(${f(BLANK)}, nwHash(cell.yx * 1.9 + uNwSeed + tick * 0.07)), step(0.3, gl));`,
    `  float b = (0.45 + 0.55 * nwHash(cell + 7.1)) * on * step(0.0, row) * step(row, ${f(rows - 1)});`,
    '  b *= 1.0 + gl * (2.0 * step(0.5, nwHash(cell + floor(uNwTime * 40.0))) - 0.4);',
    `  vec2 AG = vec2(${f(ATLAS_GRID[0])}, ${f(ATLAS_GRID[1])});`,
    '  vec2 tile = vec2(mod(idx, AG.x), floor((idx + 0.5) / AG.x));',
    '  vec4 s = textureGrad(uNwAtlas, (tile + fr) / AG, gx / AG, gy / AG);',
    '  return vec3(s.r, s.g, b);',
    '}',
  ].join('\n');
  const taps = NEON_WALL_DEPTH.taps[level];
  const [sx, sy] = NEON_WALL_DEPTH.offset.map((v) => v / taps); // paso entre copias
  const body = [
    '{',
    '  float gl = nwGlitch(vNwWall.w);',
    // tira emisiva: cara de arriba y lo alto de las caras (emissive del material; course.js lo atenúa)
    `  float strip = step(${f(faceH)}, vNwWall.y);`,
    '  float run = 0.22 * smoothstep(0.75, 1.0, sin(vNwWall.w * 1.3 - uNwTime * 1.6));',
    '  totalEmissiveRadiance *= strip * (1.0 + run + 2.5 * gl);',
    '  totalEmissiveRadiance = mix(totalEmissiveRadiance, uNwColB * 2.0 * strip, clamp(gl * 0.5, 0.0, 0.6));',
    // caracteres
    `  vec2 g0 = vec2(vNwWall.x / ${f(cw)}, vNwWall.y / ${f(ch)});`,
    // gradiente de la rejilla continua (los saltos por fila no deben tocar el mip)
    '  vec2 gx = dFdx(g0), gy = dFdy(g0);',
    '  float face = (1.0 - strip) * vNwWall.z;',
    '  vec3 gm = nwGlyph(g0, gx, gy, gl);',
    // profundidad: copias del glifo desplazadas hacia abajo a la derecha (detrás), cada una más tenue; el trazo del
    // glifo de delante las tapa. Hacen de cara lateral (brillo bajo del mismo neón) y oscurecen el panel (sombra).
    '  float side = 0.0;',
    `  for (int k = 1; k <= ${taps}; k++) {`,
    `    vec3 gd = nwGlyph(g0 - float(k) * vec2(${f(sx)}, ${f(sy)}), gx, gy, gl);`,
    `    side = max(side, gd.x * gd.z * (1.0 - ${f(NEON_WALL_DEPTH.fade)} * float(k - 1)));`,
    '  }',
    '  side *= 1.0 - clamp(gm.x * gm.z * 2.0, 0.0, 1.0);',
    `  diffuseColor.rgb *= 1.0 - ${f(NEON_WALL_DEPTH.shadow)} * clamp(side, 0.0, 1.0) * face;`,
    '  vec3 nwCol = mix(uNwColA, uNwColB, clamp(gl, 0.0, 1.0));',
    `  totalEmissiveRadiance += nwCol * ((gm.x + 0.55 * gm.y) * gm.z + ${f(NEON_WALL_DEPTH.side)} * side) * uNwGlow * face;`,
    '}',
  ].join('\n');
  return { head, body };
}

const VERT_HEAD = 'attribute vec4 aNwWall;\nvarying vec4 vNwWall;';

function patch(mat, uniforms, frag, key) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms); // por referencia: hit/update escriben aquí
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvNwWall = aNwWall;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${frag.head}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${frag.body}`);
  };
  mat.customProgramCacheKey = () => key;
}

/**
 * aNwWall por vértice: u (m a lo largo de la cara, de izquierda a derecha según se mira: el glifo no sale en espejo),
 * altura (m desde la base), máscara de caracteres (1 caras largas, 0,6 testeros, 0 arriba y abajo) y x real (onda).
 */
function wallAttribute(geo) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const out = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    let u = x, mask = 0;
    if (az >= ax && az >= ay) {
      mask = 1;
      u = nor.getZ(i) > 0 ? x : 40 - x; // cara de atrás: x crece hacia la izquierda del que mira
    } else if (ax >= ay) {
      mask = 0.6;
      u = nor.getX(i) > 0 ? 80 - z : 120 + z; // testeros
    }
    out.set([u, y, mask, x], i * 4);
  }
  geo.setAttribute('aNwWall', new THREE.BufferAttribute(out, 4));
}

/** Semilla del muro (0..999), determinista. */
function wallSeed(seed, len) {
  let a = (seed ?? Math.round(len * 1000)) >>> 0;
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  return ((a ^ (a >>> 16)) >>> 0) % 1000;
}

// wallNeon: tema que solo lleva los muros de neón, sin el entorno neón (La Estación Orbital: cian y blanco)
const neonOf = (theme) => (theme?.neon?.length ? theme.neon : theme?.wallNeon?.length ? theme.wallNeon : [0x00f0ff, 0xff007f, 0xffd23f]);

// temas neón de color fijo (2026-11-28, cyber2078 incluido): un solo color por tema, el de su paleta (neon[0]: cian).
// neon ya no usa estos muros en el juego, pero la regla vale si se le piden.
const FIXED_NEON_THEMES = ['neon', 'cyber2078'];

/** Color fijo del neón del tema (todo el muro, la esquina y el texto ASCII) o null si el tema reparte por índice. */
export function fixedNeonColor(theme) {
  if (!theme?.neon?.length) return null;
  return FIXED_NEON_THEMES.some((k) => THEMES[k] === theme) ? theme.neon[0] : null;
}

/**
 * Segmento de muro de neón ASCII. Mismo sitio y pivote que el muro de hoy: el cuerpo va de y=0 a y=WALL_BODY_H_NEW,
 * centrado en x y z; sin remate aparte (la tira de luz va en lo alto del cuerpo). opts: { level ('low'|'medium'|
 * 'high' o 0..2), colorIndex (neón del tema; se ignora en los temas de color fijo), seed }. Devuelve un Group con
 * userData.wall = { len, mats: [cuerpo], baseEmissive, uniforms, hit(x = 0, strength = 1), update(t, dt) }.
 */
export function makeAsciiNeonWall(len, theme, { level = 'medium', colorIndex = 0, seed } = {}) {
  level = treeLevel(level);
  const neon = neonOf(theme);
  const fixed = fixedNeonColor(theme);
  const colA = fixed ?? neon[colorIndex % neon.length];
  const colB = fixed ?? neon[(colorIndex + 1) % neon.length];
  const half = len / 2;

  const uniforms = {
    uNwTime: { value: 0 },
    uNwSeed: { value: wallSeed(seed, len) },
    uNwColA: { value: new THREE.Color(colA) },
    uNwColB: { value: new THREE.Color(colB) },
    uNwHits: { value: Array.from({ length: NEON_WALL_HIT.slots }, () => new THREE.Vector4(0, -1e4, 0, 0)) },
    uNwAtlas: { value: asciiGlyphAtlas() },
    uNwGlow: { value: GLOW },
  };

  const mat = new THREE.MeshStandardMaterial({ color: PANEL, roughness: 0.4, metalness: 0.5, emissive: colA, emissiveIntensity: STRIP_GLOW, transparent: true });
  mat.name = 'neon-wall';
  patch(mat, uniforms, fragmentPatch(level), `gcb-neonwall2|${level}`);

  const geo = bodyGeometry(len);
  geo.translate(0, WALL_BODY_H_NEW / 2, 0);
  wallAttribute(geo);
  const body = new THREE.Mesh(geo, mat);
  body.name = 'neon-wall-body';

  const group = new THREE.Group();
  group.name = 'neon-wall';
  group.add(body);

  const hits = uniforms.uNwHits.value;
  let next = 0;
  group.userData.wall = {
    len,
    mats: [mat],
    baseEmissive: STRIP_GLOW,
    uniforms,
    /** Golpe en x (m desde el centro del tramo, se limita al muro) con fuerza 0..1,5. */
    hit(x = 0, strength = 1) {
      const h = hits[next];
      next = (next + 1) % hits.length;
      h.set(Math.max(-half, Math.min(half, x)), uniforms.uNwTime.value, Math.max(0, Math.min(NEON_WALL_HIT.maxStrength, strength)), 0);
    },
    /** Avanza la animación al tiempo t (s). Sin asignaciones. */
    update(t, _dt) {
      uniforms.uNwTime.value = t;
    },
  };
  return group;
}
