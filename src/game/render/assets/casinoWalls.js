// Muros del tema casino (familia 'casino'): barandilla de mesa de casino. Solo visual: la física (WALL_HALF y los
// segmentos de wallSegmentsOf) no cambia; el muro mide lo mismo que los demás (2·WALL_HALF de ancho y WALL_BODY_H_NEW
// de alto).
//
// Técnica (como la valla LED del estadio, stadiumWalls.js):
// - Una sola malla por tramo: el perfil de la barandilla (CASINO_RAIL) extruido a lo largo del tramo, sin tramos a lo
//   largo (los triángulos no dependen del largo) y con las dos tapas. De abajo arriba: zócalo de caoba, chaflán con un
//   junquillo de latón, cuerpo de caoba lacada, cenefa de latón pulido y la almohadilla de cuero, redondeada (media
//   superelipse) y algo metida sobre la cenefa. Bajo, Medio y Alto solo cambian los tramos de la curva del cuero.
// - Todo el dibujo va en el sombreador (onBeforeCompile de MeshStandardMaterial), con un atributo por vértice (aCwWall:
//   x real, altura, ancho y cara) que sobrevive al troceado del relieve: caoba con vetas que corren a lo largo y poros,
//   latón con estrías finas y sus filos, cuero granate con grano, acolchado en rombos (capitoné: pliegues y botones) y
//   una fila de tachuelas de latón al pie del cuero. El latón es metálico y poco rugoso; la caoba, lacada (rugosidad
//   baja); el cuero, satinado. Testeros: veta de testa (anillos) y el mismo cuero.
// - Calidad: Bajo, vetas simples, sin capitoné ni tachuelas (el cuero liso con dos tonos); Medio, vetas con ruido,
//   capitoné y tachuelas; Alto, además poros de la madera, grano del cuero y un brillo en botones y tachuelas.
//   customProgramCacheKey por nivel.
// - Brillo: el latón lleva un brillo propio muy suave (emissive blanco x CASINO_GLOW x latón) para leerse bajo la luz
//   de sala; course.js lo atenúa con emissiveIntensity cuando el muro tapa la bola, como el resto de muros.
// - Golpe: hit(x, s) escribe en uno de CASINO_HIT.slots huecos; un destello dorado sale de x a lo largo de la
//   barandilla (fuerte en el latón, suave en la madera y el cuero). casinoFlashAt hace la misma cuenta en JS (tests).
// - update(t) solo escribe un número (uCwTime): nada se crea por fotograma. Un material por muro (golpe y transparencia
//   por tramo). Determinista: la semilla (opts.seed o el largo) solo desplaza vetas y rombos; sin Math.random.
import * as THREE from 'three';
import { WALL_BODY_H_NEW, WALL_HALF } from './wallsCommon.js';
import { treeLevel } from './treeKit.js';

const W = WALL_HALF;
const H = WALL_BODY_H_NEW;

/**
 * Perfil de la barandilla (m): zócalo hasta `foot`, chaflán con junquillo de latón hasta `bead`, cuerpo de caoba metido
 * `inset` hasta `band[0]`, cenefa de latón de `band[0]` a `band[1]` (a ras de WALL_HALF), y cuero desde `cushion`
 * (metido `tuck`) hasta arriba. `bulge`: exponente de la superelipse del cuero (2 = elipse; más, más lleno).
 */
export const CASINO_RAIL = Object.freeze({ foot: 0.022, bead: 0.03, inset: 0.014, band: Object.freeze([0.165, 0.2]), cushion: 0.207, tuck: 0.006, bulge: 2.6 });
/** Tramos de la curva del cuero por lado y calidad. */
export const CASINO_ARC = Object.freeze({ low: 3, medium: 5, high: 7 });
/** Capitoné: periodo a lo largo (m), separación entre filas (m) y radio del botón (m); tachuelas: paso y radio (m). */
export const CASINO_TUFT = Object.freeze({ period: 0.2, rows: 0.18, button: 0.011, stud: 0.034, studR: 0.0062 });
/** Destello del golpe: huecos simultáneos, vida (s), velocidad del frente (m/s), anchura y fuerza máxima. */
export const CASINO_HIT = Object.freeze({ slots: 2, life: 0.9, speed: 4.5, k: 6, maxStrength: 1.5 });
/** Brillo propio del latón (emissiveIntensity de base). */
export const CASINO_GLOW = 1;

/** Colores por defecto (los de la ficha walls del tema casino). */
const DEFAULT_STYLE = {
  wood: 0x5a2a18, woodDark: 0x3a1a10, brass: 0xd8a845, brassHi: 0xf2d48a, leather: 0x6e0f1a, glow: CASINO_GLOW,
};

const LEVEL_Q = { low: 0, medium: 1, high: 2 };

const f = (n) => {
  const s = Number(n).toString();
  return /[.e]/.test(s) ? s : s + '.0';
};

/** Perfil (lado +z, de abajo arriba): [z, y, suave]. Los puntos suaves comparten normal con sus vecinos de la curva. */
export function casinoRailProfile(level = 'medium') {
  const { foot, bead, inset, band, cushion, tuck, bulge } = CASINO_RAIL;
  const n = CASINO_ARC[treeLevel(level)];
  const a = W - tuck, b = H - cushion, e = 2 / bulge;
  const pts = [
    [W, 0, false],
    [W, foot, false],
    [W - inset, bead, false],
    [W - inset, band[0] - 0.003, false],
    [W, band[0], false],
    [W, band[1], false],
    [a, cushion, false],
  ];
  for (let k = 1; k <= n; k++) {
    const t = ((Math.PI / 2) * k) / n;
    const c = Math.cos(t), s = Math.sin(t);
    pts.push([k === n ? 0 : a * Math.pow(c, e), cushion + b * (k === n ? 1 : Math.pow(s, e)), true]);
  }
  return pts;
}

/** Geometría del tramo (de y = 0 a WALL_BODY_H_NEW, centrada en x y z), con aCwWall = (x, y, z, cara). */
function railGeometry(len, level) {
  const right = casinoRailProfile(level);
  // contorno completo en el plano (z, y), en sentido antihorario: lado +z arriba, por encima, lado -z abajo
  const loop = [...right, ...right.slice(0, -1).reverse().map(([z, y, s]) => [-z, y, s])];
  const h = len / 2;
  const pos = [], nor = [], att = [], idx = [];
  const segN = (i) => {
    const [z0, y0] = loop[i], [z1, y1] = loop[i + 1];
    const l = Math.hypot(z1 - z0, y1 - y0);
    return [(y1 - y0) / l, -(z1 - z0) / l]; // normal hacia fuera (nz, ny)
  };
  const vNormal = (i, seg) => {
    const [, , smooth] = loop[i];
    if (!smooth) return segN(seg);
    const parts = [];
    if (i > 0 && loop[i - 1][2]) parts.push(segN(i - 1));
    if (i < loop.length - 1 && loop[i + 1][2]) parts.push(segN(i));
    if (!parts.length) return segN(seg);
    const nz = parts.reduce((s, p) => s + p[0], 0), ny = parts.reduce((s, p) => s + p[1], 0), l = Math.hypot(nz, ny);
    return [nz / l, ny / l];
  };
  const put = (x, y, z, nx, ny, nz, face) => {
    pos.push(x, y, z);
    nor.push(nx, ny, nz);
    att.push(x, y, z, face);
    return pos.length / 3 - 1;
  };
  // caras largas: un quad por tramo del perfil
  for (let i = 0; i + 1 < loop.length; i++) {
    const [z0, y0] = loop[i], [z1, y1] = loop[i + 1];
    const [az, ay] = vNormal(i, i), [bz, by] = vNormal(i + 1, i);
    const a0 = put(-h, y0, z0, 0, ay, az, 0), a1 = put(h, y0, z0, 0, ay, az, 0);
    const b0 = put(-h, y1, z1, 0, by, bz, 0), b1 = put(h, y1, z1, 0, by, bz, 0);
    idx.push(a0, a1, b1, a0, b1, b0);
  }
  // testeros: el perfil cerrado por abajo, triangulado
  const contour = loop.map(([z, y]) => new THREE.Vector2(z, y));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  for (const sx of [-1, 1]) {
    const base = loop.map(([z, y]) => put(sx * h, y, z, sx, 0, 0, 1));
    for (const [p, q, r] of tris) {
      // que mire hacia fuera (+x o -x)
      const [zp, yp] = loop[p], [zq, yq] = loop[q], [zr, yr] = loop[r];
      const cx = (yq - yp) * (zr - zp) - (zq - zp) * (yr - yp); // componente x de (q - p) x (r - p) en (x, y, z)
      if (cx * sx >= 0) idx.push(base[p], base[q], base[r]);
      else idx.push(base[p], base[r], base[q]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('aCwWall', new THREE.Float32BufferAttribute(att, 4));
  geo.setIndex(idx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

/** Triángulos y llamadas de un tramo por calidad (medido de la geometría real; no depende del largo). */
export const CASINO_WALL_BUDGET = Object.freeze(
  Object.fromEntries(
    Object.keys(LEVEL_Q).map((level) => {
      const g = railGeometry(1, level);
      const n = tris(g);
      g.dispose();
      return [level, Object.freeze({ tris: n, calls: 1 })];
    }),
  ),
);

/** Intensidad del destello del golpe en x (m desde el centro del tramo) en el tiempo t. hits: Vector4 (x, t0, fuerza, -). */
export function casinoFlashAt(hits, t, x) {
  const { life, speed, k, maxStrength } = CASINO_HIT;
  let g = 0;
  for (const h of hits) {
    const age = t - h.y;
    if (age < 0 || age > life) continue;
    const fr = Math.abs(Math.abs(x - h.x) - age * speed);
    g += h.z * (1 - age / life) * Math.exp(-fr * fr * k);
  }
  return Math.min(g, maxStrength);
}

// ---------- sombreador (parche de MeshStandardMaterial) ----------

function fragmentPatch(level) {
  const q = LEVEL_Q[level];
  const { foot, bead, band, cushion } = CASINO_RAIL;
  const { period, rows, button, stud, studR } = CASINO_TUFT;
  const head = [
    'uniform float uCwTime;',
    'uniform float uCwSeed;',
    'uniform float uCwGlow;',
    'uniform vec3 uCwWood;',
    'uniform vec3 uCwWoodDark;',
    'uniform vec3 uCwBrass;',
    'uniform vec3 uCwBrassHi;',
    'uniform vec3 uCwLeather;',
    `uniform vec4 uCwHits[${CASINO_HIT.slots}];`,
    'varying vec4 vCwWall;',
    'float cwHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float cwNoise(vec2 p) {',
    '  vec2 i = floor(p), u = fract(p);',
    '  u = u * u * (3.0 - 2.0 * u);',
    '  return mix(mix(cwHash(i), cwHash(i + vec2(1.0, 0.0)), u.x), mix(cwHash(i + vec2(0.0, 1.0)), cwHash(i + vec2(1.0, 1.0)), u.x), u.y);',
    '}',
    // la misma cuenta que casinoFlashAt
    'float cwFlash(float x) {',
    '  float g = 0.0;',
    `  for (int i = 0; i < ${CASINO_HIT.slots}; i++) {`,
    '    vec4 h = uCwHits[i];',
    '    float age = uCwTime - h.y;',
    `    if (age < 0.0 || age > ${f(CASINO_HIT.life)}) continue;`,
    `    float fr = abs(abs(x - h.x) - age * ${f(CASINO_HIT.speed)});`,
    `    g += h.z * (1.0 - age / ${f(CASINO_HIT.life)}) * exp(-fr * fr * ${f(CASINO_HIT.k)});`,
    '  }',
    `  return min(g, ${f(CASINO_HIT.maxStrength)});`,
    '}',
    // caoba: vetas que corren a lo largo (u) y cruzan en altura (v); en los testeros, anillos
    'vec3 cwWoodColor(vec2 uv, float endGrain) {',
    ...(q === 0
      ? ['  float w = uv.y * 46.0 + sin(uv.x * 2.3 + uCwSeed) * 1.4;']
      : ['  float w = uv.y * 46.0 + (cwNoise(vec2(uv.x * 1.1 + uCwSeed, uv.y * 7.0)) - 0.5) * 6.0 + sin(uv.x * 2.3 + uCwSeed) * 1.2;']),
    '  w = mix(w, length(uv - vec2(0.03, -0.12)) * 90.0 + cwNoise(uv * 30.0) * 2.0, endGrain);',
    '  float streak = pow(0.5 + 0.5 * sin(w * 3.14159), 3.0);',
    '  vec3 c = mix(uCwWood, uCwWoodDark, 0.25 + 0.55 * streak);',
    ...(q >= 1 ? ['  c *= 0.9 + 0.2 * cwNoise(vec2(uv.x * 3.0 + uCwSeed, uv.y * 60.0));'] : []),
    ...(q >= 2 ? ['  c *= 1.0 - 0.18 * step(0.93, cwHash(floor(vec2(uv.x * 520.0, uv.y * 1500.0))));'] : []),
    '  return c;',
    '}',
  ].join('\n');
  const body = [
    '{',
    '  float cwX = vCwWall.x, cwY = vCwWall.y, cwZ = vCwWall.z;',
    '  float cwEnd = step(0.5, vCwWall.w);',
    '  float aa = max(fwidth(cwY), 0.0005);',
    // zonas por altura: junquillo de latón en el chaflán, cenefa, cuero
    `  float isBead = step(${f(foot - 0.0005)}, cwY) * (1.0 - step(${f(bead + 0.0005)}, cwY)) * (1.0 - cwEnd);`,
    `  float isBand = smoothstep(${f(band[0] - 0.003)} - aa, ${f(band[0] - 0.003)} + aa, cwY) * (1.0 - smoothstep(${f(band[1] + 0.004)} - aa, ${f(band[1] + 0.004)} + aa, cwY));`,
    `  float isLeather = smoothstep(${f(cushion)} - aa, ${f(cushion)} + aa, cwY);`,
    '  float isBrass = max(isBead, isBand) * (1.0 - isLeather);',
    '  float isWood = (1.0 - isBrass) * (1.0 - isLeather);',
    // caoba (lacada): el zócalo algo más oscuro
    '  vec2 wuv = cwEnd > 0.5 ? vec2(cwZ, cwY) : vec2(cwX, cwY);',
    '  vec3 wood = cwWoodColor(wuv, cwEnd);',
    `  wood *= 1.0 - 0.25 * (1.0 - step(${f(foot)}, cwY));`,
    // latón: estrías finas en la cenefa, filos más oscuros y un brillo que corre con la altura
    `  float bandV = (cwY - ${f(band[0])}) / ${f(band[1] - band[0])};`,
    '  vec3 brass = mix(uCwBrass, uCwBrassHi, 0.35 + 0.45 * sin(clamp(bandV, 0.0, 1.0) * 3.14159));',
    ...(q >= 1 ? ['  brass *= 0.86 + 0.14 * smoothstep(0.2, 0.8, abs(sin(cwX * 3.14159 / 0.012)));'] : []),
    '  brass *= 1.0 - 0.4 * isBand * (1.0 - smoothstep(0.0, 0.08, bandV) * (1.0 - smoothstep(0.92, 1.0, bandV)));',
    // cuero: granate con grano; capitoné en rombos por encima (x a lo largo, z a lo ancho)
    '  vec3 leather = uCwLeather;',
    '  float tuft = 0.0, btn = 0.0, studM = 0.0;',
    ...(q === 0
      ? [`  leather *= 0.85 + 0.25 * smoothstep(0.0, 0.14, cwY - ${f(cushion)} - abs(cwZ) * 0.4);`]
      : [
          `  vec2 tp = vec2((cwX + uCwSeed * 0.013) / ${f(period)}, cwZ / ${f(rows)});`,
          '  float la = tp.x + tp.y, lb = tp.x - tp.y;',
          // distancia (m) al pliegue más cercano (líneas la = n y lb = n) y al botón (cruces de las dos)
          `  float sc = 1.0 / sqrt(${f(1 / (period * period))} + ${f(1 / (rows * rows))});`,
          '  float dA = abs(fract(la + 0.5) - 0.5) * sc, dB = abs(fract(lb + 0.5) - 0.5) * sc;',
          '  vec2 bc = vec2(floor(la + 0.5), floor(lb + 0.5));',
          `  vec2 bxz = vec2((bc.x + bc.y) * 0.5 * ${f(period)} - uCwSeed * 0.013, (bc.x - bc.y) * 0.5 * ${f(rows)});`,
          '  float dBtn = length(vec2(cwX, cwZ) - bxz);',
          // el capitoné vive arriba (lo que se ve desde la cámara); hacia los lados se alisa
          `  float top = (1.0 - cwEnd) * smoothstep(${f(cushion + 0.07)}, ${f(cushion + 0.13)}, cwY);`,
          '  tuft = top * (1.0 - smoothstep(0.0, 0.007, min(dA, dB)));',
          '  float puff = top * smoothstep(0.0, 0.05, min(dA, dB));',
          `  btn = top * (1.0 - smoothstep(${f(button * 0.8)}, ${f(button)}, dBtn));`,
          '  leather *= (0.78 + 0.3 * puff) * (1.0 - 0.45 * tuft);',
          '  leather *= 1.0 - 0.35 * btn;',
          // tachuelas de latón al pie del cuero (por fuera, en las caras largas)
          `  float sx = (fract(cwX / ${f(stud)} + 0.5) - 0.5) * ${f(stud)};`,
          `  float dStud = length(vec2(sx, cwY - ${f(cushion + 0.011)}));`,
          `  studM = (1.0 - cwEnd) * (1.0 - smoothstep(${f(studR * 0.85)}, ${f(studR)}, dStud));`,
        ]),
    ...(q >= 2 ? ['  leather *= 0.92 + 0.16 * cwNoise(vec2(cwX, cwZ + cwY) * 260.0);'] : []),
    '  vec3 cwCol = wood * isWood + brass * isBrass + leather * isLeather;',
    '  cwCol = mix(cwCol, brass, studM * isLeather);',
    '  diffuseColor.rgb = cwCol;',
    // rugosidad y metal de cada material (se aplican tras roughnessmap/metalnessmap)
    '  float metalM = max(isBrass, studM * isLeather);',
    '  float cwRough = mix(mix(0.32, 0.5, isLeather) - 0.12 * btn, 0.24, metalM);',
    '  float cwMetal = 0.85 * metalM;',
    // brillo propio: latón muy suave y destello dorado del golpe
    '  float flash = cwFlash(cwX);',
    '  vec3 cwEmit = brass * metalM * 0.09;',
    ...(q >= 2 ? ['  cwEmit += uCwBrassHi * metalM * 0.05 * smoothstep(0.6, 1.0, cwNoise(vec2(cwX * 6.0, cwY * 40.0)));'] : []),
    '  cwEmit += uCwBrassHi * flash * mix(0.35, 1.1, metalM);',
    '}',
  ].join('\n');
  return { head, body };
}

const VERT_HEAD = 'attribute vec4 aCwWall;\nvarying vec4 vCwWall;';

function patch(mat, uniforms, frag, key) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms); // por referencia: hit/update escriben aquí
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCwWall = aCwWall;');
    // las variables del parche (cwRough, cwMetal, cwEmit) se declaran en main al pintar el color: se usan después
    const bodyOpen = frag.body.replace(/^\{\n/, '').replace(/\n\}$/, '');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${frag.head}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${bodyOpen}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = cwRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = cwMetal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = cwEmit * totalEmissiveRadiance * uCwGlow;');
  };
  mat.customProgramCacheKey = () => key;
}

/** Desplazamiento de vetas y rombos del muro, determinista. */
function wallSeed(seed, len) {
  let a = (seed ?? Math.round(len * 1000)) >>> 0;
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  return ((a ^ (a >>> 16)) >>> 0) % 89;
}

/** Ficha de la barandilla del tema (theme.decor.walls) o la de por defecto. */
export const casinoWallStyleOf = (theme) => (theme?.decor?.walls?.kind === 'casino' ? theme.decor.walls : DEFAULT_STYLE);

/**
 * Barandilla de mesa de casino. Mismo sitio y pivote que los demás muros: el cuerpo va de y = 0 a y = WALL_BODY_H_NEW,
 * centrado en x y z. opts: { level ('low'|'medium'|'high' o 0..2), seed }. Devuelve un Group con userData.wall =
 * { len, mats: [cuerpo], baseEmissive, uniforms, hit(x = 0, strength = 1), update(t, dt) }.
 */
export function makeCasinoWall(len, theme, { level = 'medium', seed } = {}) {
  level = treeLevel(level);
  const s = casinoWallStyleOf(theme);
  const half = len / 2;
  const uniforms = {
    uCwTime: { value: 0 },
    uCwSeed: { value: wallSeed(seed, len) },
    uCwGlow: { value: 1 },
    uCwWood: { value: new THREE.Color(s.wood) },
    uCwWoodDark: { value: new THREE.Color(s.woodDark) },
    uCwBrass: { value: new THREE.Color(s.brass) },
    uCwBrassHi: { value: new THREE.Color(s.brassHi) },
    uCwLeather: { value: new THREE.Color(s.leather) },
    uCwHits: { value: Array.from({ length: CASINO_HIT.slots }, () => new THREE.Vector4(0, -1e4, 0, 0)) },
  };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0, emissive: 0xffffff, emissiveIntensity: s.glow, transparent: true });
  mat.name = 'casino-wall';
  patch(mat, uniforms, fragmentPatch(level), `gcb-casinowall|${level}`);

  const body = new THREE.Mesh(railGeometry(len, level), mat);
  body.name = 'casino-wall-body';

  const group = new THREE.Group();
  group.name = 'casino-wall';
  group.add(body);

  const hits = uniforms.uCwHits.value;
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
      h.set(Math.max(-half, Math.min(half, x)), uniforms.uCwTime.value, Math.max(0, Math.min(CASINO_HIT.maxStrength, strength)), 0);
    },
    /** Avanza la animación al tiempo t (s). Sin asignaciones. */
    update(t, _dt) {
      uniforms.uCwTime.value = t;
    },
  };
  return group;
}
