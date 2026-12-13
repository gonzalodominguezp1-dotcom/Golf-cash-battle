import * as THREE from 'three';
import { DecorBuilder, decorLevel, disposeDecor, ownRng } from './decorKit.js';

// Montañas lejanas: el fondo del horizonte. Solo dibujo: nada de aquí llega a la física.
// Propuesta del 2026-12-01 para El Templo de la Selva (jungle) y El Glaciar (glacier). Estado: laboratorio.
//
// - Cada montaña es un cuerpo de revolución con un perfil fijo (MOUNTAIN_KINDS): de abajo arriba, [radio, altura] en
//   fracciones de su base y de su alto.
// - Una malla y un material sin luces y sin niebla: el color de cada cara lleva la luz del sol del tema y el aire.
//   La niebla del juego las tapaba casi enteras a 90-110 m; aquí el aire va pintado en la cara:
//     · bruma (hazeAmt) igual en toda la montaña, y más en las lejanas (hazeFar): capas de montañas, como en un grabado;
//     · neblina al pie (mist, hasta mistTop): la base se funde con el horizonte y con el suelo.
//   La cima queda limpia: el contraste va en la silueta, no al pie (que está junto a la pista).
// - Lados según la calidad (MOUNTAIN_SIDES). Sin tapa de abajo: la base queda bajo el terreno.
// - Rng: una tirada (ownRng) para todo. Sustituye a las 96 tiradas de distantMountains: en el juego, replaceDraws(96, ...).
// - El estilo va en la ficha del tema (themeDecor.js, apartado `mountains`).

export const MOUNTAIN_CALLS = 1;
export const MOUNTAIN_RNG_DRAWS = 1;
/** Altura (m) de la base: bajo el terreno, como en el juego de antes. */
export const MOUNTAIN_BASE_Y = -3;
export const MOUNTAIN_SIDES = { low: 6, medium: 7, high: 8 };

// lean: cuánto se desplaza el eje hacia arriba (en fracciones del radio de la base).
// jag: ruido del radio en cada vértice de los anillos interiores (aristas rotas: picos).
// jagCol: ruido del radio por columna, igual en todos los anillos (planta irregular sin romper los cantiles).
// Los radios no suben nunca: así las caras miran hacia fuera. La ficha puede cambiar lean, jag y jagCol de su tipo.
// terraces · torre de selva escalonada (templo-montaña): pie de bosque, tres cantiles de piedra con repisas de selva
//            entre ellos y una copa redonda. bands: el color de cada tramo (número = tiers[n], 'stone' = cantil).
// peaks    · aguja alpina: cuatro tramos con aristas rotas y el eje inclinado (cuerno).
// mesas    · otero de cañón: talud al pie, cantil, repisa, cantil alto y labio; la tapa plana.
// hills    · colina: domo de cuatro tramos.
export const MOUNTAIN_KINDS = {
  terraces: {
    profile: [[1, 0], [0.64, 0.22], [0.58, 0.38], [0.44, 0.5], [0.4, 0.64], [0.27, 0.76], [0.2, 0.92], [0.05, 1]],
    bands: [0, 'stone', 1, 'stone', 2, 3, 3],
    jag: 0, jagCol: 0.14, lean: 0.06,
  },
  peaks: { profile: [[1, 0], [0.66, 0.3], [0.42, 0.58], [0.22, 0.82], [0.03, 1]], jag: 0.12, jagCol: 0, lean: 0.18 },
  mesas: { profile: [[1, 0], [0.72, 0.3], [0.66, 0.62], [0.6, 0.66], [0.56, 0.94], [0.5, 1]], jag: 0, jagCol: 0.16, lean: 0 },
  hills: { profile: [[1, 0], [0.75, 0.35], [0.45, 0.7], [0.18, 0.92], [0.04, 1]], jag: 0.05, jagCol: 0, lean: 0.05 },
};

/** Triángulos del conjunto: por montaña, un cuerpo de (tramos · 2 · lados) más la tapa (lados). */
export function mountainBudget(style, level) {
  const segments = MOUNTAIN_KINDS[style.kind].profile.length - 1;
  return style.count * (segments * 2 + 1) * MOUNTAIN_SIDES[decorLevel(level)];
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const col = (hex) => new THREE.Color(hex);
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
// ruido fijo por cara (sin tiradas del rng): depende solo de la posición
const wobble = (x, z) => {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s) - 0.5;
};

/**
 * Color de una cara antes del aire. seg = tramo del perfil (-1 la tapa), t = altura relativa (0 base, 1 cima),
 * L = luz (0..1), ny = componente vertical de la normal (1 = plana), wob = ruido fijo de la cara (-0,5..0,5).
 * Cada tipo de montaña tiene su paleta en la ficha.
 */
function faceColor(style, kind, seg, t, L, ny, wob) {
  let c;
  if (style.kind === 'terraces') {
    // la selva, más clara cuanto más alta; en los cantiles asoma la piedra del templo a trozos (la selva la cubre a medias)
    const tier = (n) => col(style.tiers[Math.min(n, style.tiers.length - 1)]);
    const band = seg === -1 ? kind.bands[kind.bands.length - 1] : kind.bands[seg];
    if (band === 'stone') {
      const below = kind.bands.slice(0, seg).filter((x) => x !== 'stone').pop() ?? 0;
      c = tier(below).lerp(col(style.stone), 0.3 + 0.7 * smooth(-0.25, 0.25, wob));
    } else c = tier(band);
  } else if (style.kind === 'mesas') {
    // capas de roca: un color por tramo; la tapa, el de arriba
    c = seg === -1 ? col(style.top) : col(style.strata[Math.min(seg, style.strata.length - 1)]);
  } else if (style.kind === 'peaks') {
    // roca a sombra o a sol; la nieve agarra en las caras tendidas antes que en las de cantil.
    // La nieve a sombra es azul: así la cima no se pierde contra un horizonte blanco.
    const rock = col(style.shade).lerp(col(style.lit), L);
    const snowC = col(style.snowShade ?? style.snow).lerp(col(style.snow), L);
    const snow = seg === -1 ? 1 : smooth(style.snowFrom - 0.1, style.snowFrom + 0.1, t + (ny - 0.6) * 0.9 + wob * 0.4);
    return rock.multiplyScalar(style.ambient + (1 - style.ambient) * L).lerp(snowC, snow);
  } else {
    // colinas: la ladera a sol tira a medio; la cresta que mira al sol se enciende (borde de luz)
    c = col(style.dark).lerp(col(style.mid), L);
    c.lerp(col(style.light), smooth(0.55, 1, t) * L * (style.rim ?? 0.6));
  }
  return c.multiplyScalar(style.ambient + (1 - style.ambient) * L);
}

/** El aire: bruma de la distancia (u = 0 la más cercana, 1 la más lejana) y neblina al pie. */
function atmosphere(style, c, t, u) {
  const haze = col(style.haze);
  c.lerp(haze, clamp01(style.hazeAmt + (style.hazeFar ?? 0) * u));
  return c.lerp(haze, (style.mist ?? 0) * (1 - smooth(0, style.mistTop ?? 0.4, t)));
}

/**
 * Montañas lejanas según la ficha `style` (themeDecor.js, `mountains`). Devuelve { group, sites } con una sola malla
 * (MOUNTAIN_CALLS) y el eje de cada montaña (para los tests).
 */
export function makeMountains({ rng, level, style }) {
  const S = MOUNTAIN_SIDES[decorLevel(level)];
  // la ficha puede afinar la forma de su tipo (lean, jag, jagCol)
  const kind = { ...MOUNTAIN_KINDS[style.kind], ...pick(style, ['lean', 'jag', 'jagCol']) };
  const K = kind.profile.length;
  const rnd = ownRng(rng);
  const b = new DecorBuilder();
  const sun = new THREE.Vector3(...style.sun).normalize();
  const sites = [];
  const [dMin, dMax] = style.dist, [hMin, hMax] = style.height, [wMin, wMax] = style.width;

  for (let i = 0; i < style.count; i++) {
    // un sector por montaña, con un poco de azar para que no salgan en fila
    const a = ((i + rnd() * 0.6) / style.count) * Math.PI * 2;
    const r = dMin + rnd() * (dMax - dMin);
    const m = {
      cx: Math.cos(a) * r,
      cz: Math.sin(a) * r,
      w: wMin + rnd() * (wMax - wMin),
      // alturas sesgadas hacia abajo: muchas bajas y alguna alta que manda en la silueta
      h: hMin + Math.pow(rnd(), 1.6) * (hMax - hMin),
      tilt: rnd() * Math.PI * 2,
      phase: rnd() * Math.PI * 2,
      tint: 0.92 + rnd() * 0.16,
      u: dMax > dMin ? (r - dMin) / (dMax - dMin) : 0,
    };
    // eje y triángulos de esta montaña (las montañas se solapan: el más cercano no siempre es el suyo)
    const site = { cx: m.cx, cz: m.cz, w: m.w, h: m.h, tilt: m.tilt, lean: kind.lean, tri0: b.pos.length / 9 };
    sites.push(site);
    // ruido fijo del radio: por columna (todos los anillos) y por vértice (solo anillos interiores)
    const colJit = Array.from({ length: S }, () => 1 + (rnd() * 2 - 1) * kind.jagCol);
    const jit = kind.profile.map((_, k) => Array.from({ length: S }, (_, j) => colJit[j] * (k > 0 && k < K - 1 ? 1 + (rnd() * 2 - 1) * kind.jag : 1)));
    const off = (yf) => kind.lean * m.w * yf;
    const center = (yf) => [m.cx + Math.cos(m.tilt) * off(yf), MOUNTAIN_BASE_Y + m.h * yf, m.cz + Math.sin(m.tilt) * off(yf)];
    const at = (k, j) => {
      const [rf, yf] = kind.profile[k];
      const [px, py, pz] = center(yf);
      const th = (j / S) * Math.PI * 2 + m.phase;
      const rr = m.w * rf * jit[k][j];
      return [px + Math.cos(th) * rr, py, pz + Math.sin(th) * rr];
    };
    // triángulo con el orden de la cara; la normal sale de ese orden (hacia fuera si el perfil no sube de radio)
    const tri = (p0, p1, p2, seg) => {
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
      const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      const n = [nx / len, ny / len, nz / len];
      const t = clamp01(((p0[1] + p1[1] + p2[1]) / 3 - MOUNTAIN_BASE_Y) / m.h);
      const L = clamp01(n[0] * sun.x + n[1] * sun.y + n[2] * sun.z);
      const c = atmosphere(style, faceColor(style, kind, seg, t, L, n[1], wobble(p0[0] + p1[0] + p2[0], p0[2] + p1[2] + p2[2])).multiplyScalar(m.tint), t, m.u);
      for (const p of [p0, p1, p2]) b.vertex(p, n, c, 0);
    };
    // cuerpo: por cada tramo, cuatro vértices por lado y dos triángulos
    for (let k = 0; k < K - 1; k++) {
      for (let j = 0; j < S; j++) {
        const j1 = (j + 1) % S;
        const A = at(k, j), B = at(k, j1), C = at(k + 1, j1), D = at(k + 1, j);
        tri(A, D, C, k);
        tri(A, C, B, k);
      }
    }
    // tapa de la cima (en el último anillo, hacia arriba)
    const top = K - 1, P = center(kind.profile[top][1]);
    for (let j = 0; j < S; j++) tri(P, at(top, (j + 1) % S), at(top, j), -1);
    site.tri1 = b.pos.length / 9;
  }

  const mesh = new THREE.Mesh(b.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  mesh.name = 'decor-mountain';
  const group = new THREE.Group().add(mesh);
  group.name = 'decor-mountains';
  return { group, sites, dispose: () => disposeDecor(group) };
}
