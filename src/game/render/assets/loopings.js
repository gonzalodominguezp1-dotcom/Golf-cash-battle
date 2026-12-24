import * as THREE from 'three';
import { LOOP_LANE_HALF, loopTable } from '../../physics.js';
import { loopPoint } from '../terrain.js';
import { DecorBuilder, decorLevel, glowLambert } from './decorKit.js';
import { SURF, rusticGeometry, rusticMaterial, rusticSurf } from './rustico.js';
import { buildBarrel } from './tonel.js';
import { add, beam, cross, dot, fader, flatQuad, flatTri, gem, mul, paint, shade, smoothTri, sub, tube, unit } from './atraccionesKit.js';

// Looping de minigolf por tema (laboratorio, 2026-12-01). SOLO ASPECTO: la física no lee nada de aquí.
//
// - Familias (theme.decor.loop.kind):
//   day   pista azul con líneas blancas, bordillos de carreras a rayas, casco y espinazo de madera, barandillas blancas,
//         bolardos en las bocas y banderines en la cima
//   night lo mismo con bombillas cálidas en los bordillos y balizas en la cima
//   neon  pista oscura, bordillos con tramos de luz del color del looping, barandillas de luz, espinazo de energía,
//         bolardos de luz en las bocas y balizas en la cima
//   barrel tonel gigante de madera (tonel.js): el carril es de césped con bordillos de tabla y alrededor van las duelas, los
//         zunchos de hierro y los caballetes; sin barandillas, espinazo, bolardos ni placas
// - Lo que se ve es lo que choca: el carril sigue a loopPoint (el de la física) con la sección de siempre: suelo a
//   ±(LOOP_LANE_HALF - 4,5 cm), bordillo de 7,5 cm y casco por fuera hasta LOOP_LANE_HALF (donde están las paredes de
//   choque de los tramos rectos). El suelo va 2 mm por encima (LOOP_BED_LIFT) para no mezclarse con el césped.
//   Placas, labios y luz, donde estaban; los bolardos y el espinazo van por fuera del carril (dentro del grueso de las
//   paredes de choque o por fuera de la vuelta).
// - DOS mallas: el looping (una, con color y brillo por vértice) y los cheurones animados (la textura de antes).
// - La luz (PointLight, fase F2) es la de antes: mismo color, intensidad, alcance y sitio, y baja igual al transparentarse.
// - Sin rng: todo sale de la ficha, del looping y de la calidad (que solo cambia tramos, caras y adornos).

export const LOOP_KINDS = ['day', 'night', 'neon', 'barrel'];
export const LOOP_CALLS = 2;
/**
 * Tope de triángulos por looping (con los cheurones). Hoy: unos 3.300 en Bajo, 4.950 en Medio y 6.600 en Alto.
 * Antes: 8.500-8.836 triángulos en 47-49 llamadas (ahora 2).
 */
export const LOOP_BUDGET = { low: 3500, medium: 5200, high: 6900 };
export const LOOP_BED_LIFT = 0.002;

const CURB_W = 0.045;
const HALF_W = LOOP_LANE_HALF - CURB_W;
const OUT_W = LOOP_LANE_HALF;
const CURB_H = 0.075;
const THK = 0.055;
const KEEL = THK + 0.025;
const RAIL_R = 0.024;
const RAIL_UP = CURB_H + 0.028;
const SPINE_OUT = KEEL + 0.09;
const STRIPE = 0.3;
const BOLLARD_H = 0.2;
const GATE_OUT = OUT_W + 0.04;

const SLICES = { low: 72, medium: 96, high: 128 };
const RAIL_SIDES = { low: 4, medium: 6, high: 6 };
const SPINE_SIDES = { low: 4, medium: 4, high: 6 };
const RIBS = { low: 8, medium: 10, high: 12 };

const FALLBACK = {
  day: {
    kind: 'day', colors: [0xff5a4e, 0x3d8bff, 0xffc145], bed: 0x2262cc, line: 0xffffff, curb: 0xe8483a, curbAlt: 0xfffaf0, hull: 0x15357a,
    rail: 0xffffff, accentRails: false, frame: 0xe6e6e8, spine: 0x184499, plate: 0x8f949c, plateAlt: 0x6f747e, lip: 0xe6e6e8, sign: 0xfffaf0, glow: 0,
  },
  night: {
    kind: 'night', colors: [0xffc46b, 0x6bd5ff, 0xff7ad9], bed: 0x2f4a70, line: 0xffe6a3, curb: 0x7a5236, curbAlt: 0xd4af37, hull: 0x5e3e29,
    rail: 0xd4af37, accentRails: false, frame: 0x55555c, spine: 0x5e3e29, plate: 0x1c2030, plateAlt: 0x323a54, lip: 0x55555c, sign: 0x2a2430, glow: 0.9,
  },
};

/** Ficha del looping del tema; sin ella, la de su estilo de atracciones (attractions.js). */
export function loopStyleOf(theme) {
  if (theme.decor?.loop) return theme.decor.loop;
  if (theme.neon) {
    return {
      kind: 'neon', colors: [...theme.neon], bed: 0x1e2850, line: 0xffffff, curb: 0x2c3460, curbAlt: null, hull: 0x283058,
      rail: theme.neon[0], accentRails: true, frame: 0x2a3158, spine: theme.neon[1], plate: 0x1c2030, plateAlt: 0x323a54, lip: 0x2a3158, sign: 0x0c0e1e, glow: 0.9,
    };
  }
  const night = theme.attractions ? theme.attractions === 'night' : theme.lanterns || theme.stars;
  return night || theme.caldera ? FALLBACK.night : FALLBACK.day;
}

/** Textura de cheurones de avance animados en la pista del looping (la de antes, sin cambios). */
function loopChevronTexture(color, kind) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 64, 256);
  const hex = typeof color === 'string' ? color : `#${(color || 0x00ffff).toString(16).padStart(6, '0')}`;
  ctx.strokeStyle = hex;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind !== 'day') {
    ctx.shadowColor = hex;
    ctx.shadowBlur = 12;
  }
  for (let y = 32; y < 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(14, y + 18);
    ctx.lineTo(32, y - 6);
    ctx.lineTo(50, y + 18);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 4);
  return tex;
}

/** Tramos del carril: centro C, normal hacia dentro de la vuelta N, lateral L (a la derecha de la pista) y avance T. */
function slicesOf(loop, n) {
  const S = loopTable(loop).length, out = [];
  const sideDir = [-loop.dir[1], 0, loop.dir[0]];
  for (let k = 0; k <= n; k++) {
    const p = (S * k) / n, q = loopPoint(loop, p, 0);
    const N = unit([q.dx * q.nAlong, q.nY, q.dz * q.nAlong]);
    const a = loopPoint(loop, Math.min(S, p + 0.04), 0), b = loopPoint(loop, Math.max(0, p - 0.04), 0);
    const Tn = unit([a.x - b.x, a.y - b.y, a.z - b.z]);
    let L = unit(cross(Tn, N));
    if (dot(L, sideDir) < 0) L = mul(L, -1);
    let T = unit(cross(N, L));
    if (dot(T, Tn) < 0) T = mul(T, -1);
    out.push({ s: p, C: [q.x, q.y, q.z], N, L, T });
  }
  return out;
}
const at = (sl, u, v) => add(add(sl.C, sl.L, u), sl.N, v);

// Sección del carril (u = lateral, v = hacia dentro de la vuelta), en orden alrededor; cada lado lleva su papel.
// El suelo se parte también por el centro: el carril va girado (la espiral lo inclina) y un tramo ancho se combaría
// hasta 6 mm hacia la bola entre dos cortes; partido, como mucho 3,6 mm en Bajo, 2,6 en Medio y 2 en Alto.
const SECTION = [
  [[HALF_W, LOOP_BED_LIFT], 'bed'],
  [[HALF_W - 0.028, LOOP_BED_LIFT], 'line'],
  [[HALF_W - 0.042, LOOP_BED_LIFT], 'bed'],
  [[0, LOOP_BED_LIFT], 'bed'],
  [[-(HALF_W - 0.042), LOOP_BED_LIFT], 'line'],
  [[-(HALF_W - 0.028), LOOP_BED_LIFT], 'bed'],
  [[-HALF_W, LOOP_BED_LIFT], 'curbIn'],
  [[-HALF_W, CURB_H], 'curbTop'],
  [[-OUT_W, CURB_H], 'hull'],
  [[-OUT_W, -THK], 'keel'],
  [[0, -KEEL], 'keel'],
  [[OUT_W, -THK], 'hull'],
  [[OUT_W, CURB_H], 'curbTop'],
  [[HALF_W, CURB_H], 'curbIn'],
];
// tapas de las dos bocas: el cuerpo (abanico desde la quilla) y los dos bordillos
const CAP = [[10, 11, 0], [10, 0, 1], [10, 1, 2], [10, 2, 3], [10, 3, 4], [10, 4, 5], [10, 5, 6], [10, 6, 9], [6, 7, 8], [6, 8, 9], [0, 11, 12], [0, 12, 13]];
const OUTWARD = (() => {
  let area = 0;
  SECTION.forEach(([[u0, v0]], i) => {
    const [[u1, v1]] = SECTION[(i + 1) % SECTION.length];
    area += u0 * v1 - u1 * v0;
  });
  return SECTION.map(([[u0, v0]], i) => {
    const [[u1, v1]] = SECTION[(i + 1) % SECTION.length], len = Math.hypot(u1 - u0, v1 - v0);
    const eu = (u1 - u0) / len, ev = (v1 - v0) / len;
    return area > 0 ? [ev, -eu] : [-ev, eu];
  });
})();

/** ¿Está p más cerca de a que de c? */
const nearer = (p, a, c) => Math.hypot(...sub(p, a)) < Math.hypot(...sub(p, c));

function lane(b, sl, s, accent) {
  const alt = s.curbAlt == null ? paint(accent, s.glow) : paint(s.curbAlt, s.kind === 'neon' ? s.glow * 0.6 : 0);
  const curb = paint(s.curb), glowLine = s.kind === 'day' ? 0 : s.glow * 0.4;
  // tonel: la superficie de cada vértice (césped o tabla), con la veta a lo largo de la vuelta
  const surf = s.kind === 'barrel' ? rusticSurf(b) : null;
  const colorOf = (role, k) => {
    const striped = Math.floor((sl[k].s + sl[k + 1].s) / 2 / STRIPE) % 2 === 1;
    switch (role) {
      case 'bed': return paint(s.bed);
      case 'line': return paint(s.line, glowLine);
      case 'curbTop': return striped ? alt : curb;
      case 'curbIn': return striped ? { color: alt.color.clone().multiplyScalar(0.85), glow: alt.glow } : shade(s.curb, 0.85);
      case 'hull': return paint(s.hull);
      default: return shade(s.hull, 0.7);
    }
  };
  for (let k = 0; k + 1 < sl.length; k++) {
    SECTION.forEach(([[u0, v0], role], i) => {
      const [[u1, v1]] = SECTION[(i + 1) % SECTION.length], [nu, nv] = OUTWARD[i], c = colorOf(role, k);
      const A = sl[k], B = sl[k + 1];
      const nA = add(mul(A.L, nu), A.N, nv), nB = add(mul(B.L, nu), B.N, nv);
      const p0 = at(A, u0, v0), p1 = at(A, u1, v1), q0 = at(B, u0, v0), q1 = at(B, u1, v1);
      const write = () => {
        smoothTri(b, p0, p1, q0, nA, nA, nB, c);
        smoothTri(b, p1, q1, q0, nA, nB, nB, c);
      };
      if (!surf) write();
      else if (role === 'bed' || role === 'line') surf.as(SURF.turf, write, (p) => [nearer(p, B.C, A.C) ? B.s : A.s, dot(sub(p, A.C), A.L)]);
      else surf.as(SURF.wood, write, (p) => [nearer(p, B.C, A.C) ? B.s : A.s, 0.5], Math.floor((A.s + B.s) / 2 / STRIPE));
    });
  }
  // tapas en las bocas
  for (const [sx, out] of [[sl[0], mul(sl[0].T, -1)], [sl[sl.length - 1], sl[sl.length - 1].T]]) {
    const pts = SECTION.map(([[u, v]]) => at(sx, u, v));
    for (const [i, j, k] of CAP) flatTri(b, pts[i], pts[j], pts[k], out, shade(s.hull, 0.8));
  }
}

function rails(b, sl, s, L, accent) {
  const pick = sl.filter((_, k) => k % 2 === 0);
  const color = s.accentRails ? paint(accent, s.glow) : paint(s.rail, s.kind === 'night' ? 0.15 : 0);
  for (const sgn of [-1, 1]) {
    tube(b, pick.map((x) => at(x, sgn * OUT_W, RAIL_UP)), pick.map((x) => x.L), pick.map((x) => x.N), RAIL_R, RAIL_SIDES[L], () => color);
  }
  if (L === 'low') return;
  // pilaretes que sujetan la barandilla al bordillo (los de antes, en los mismos sitios)
  const post = paint(s.frame);
  for (let j = 0; j < 15; j++) {
    const k = 2 * Math.round((((4 + 10 * j) / 150) * (sl.length - 1)) / 2), x = sl[k];
    for (const sgn of [-1, 1]) beam(b, at(x, sgn * OUT_W, CURB_H), at(x, sgn * OUT_W, RAIL_UP), 0.011, 0.011, post, { side: x.L, caps: [false, false] });
  }
}

function spine(b, sl, s, L) {
  // por fuera de la vuelta, solo donde queda por encima del suelo
  const over = sl.filter((x, k) => k % 2 === 0 && at(x, 0, -SPINE_OUT)[1] > 0.05);
  if (over.length < 2) return;
  const glow = s.kind === 'neon' ? s.glow * 0.5 : 0;
  tube(b, over.map((x) => at(x, 0, -SPINE_OUT)), over.map((x) => x.L), over.map((x) => x.N), 0.028, SPINE_SIDES[L], () => paint(s.spine, glow));
  // costillas en V del casco al espinazo
  const n = RIBS[L], frame = paint(s.frame);
  for (let j = 0; j < n; j++) {
    const x = over[Math.round(((j + 0.5) * (over.length - 1)) / n)];
    for (const sgn of [-1, 1]) beam(b, at(x, sgn * (OUT_W - 0.03), -THK + 0.012), at(x, 0, -SPINE_OUT + 0.02), 0.013, 0.013, frame, { side: x.T, caps: [false, false] });
  }
}

function crown(b, sl, s, accent) {
  const x = sl[Math.floor(sl.length / 2)], up = mul(x.N, -1);
  beam(b, at(x, -0.39, -0.075), at(x, 0.39, -0.075), 0.035, 0.06, paint(s.frame), { side: x.N });
  for (const sgn of [-1, 1]) {
    const base = at(x, sgn * 0.39, -0.11);
    if (s.kind === 'day') {
      // banderín en un mástil, hacia delante
      const tip = add(base, up, 0.3), col = paint(s.colors[sgn < 0 ? 0 : 2 % s.colors.length]);
      beam(b, add(base, up, -0.02), tip, 0.01, 0.01, paint(s.frame), { side: x.L });
      const f0 = add(tip, up, -0.01), f1 = add(tip, up, -0.12), f2 = add(add(tip, up, -0.065), x.T, 0.2);
      const n = cross(sub(f1, f0), sub(f2, f0));
      flatTri(b, f0, f1, f2, n, col);
      flatTri(b, f0, f1, f2, mul(n, -1), shade(s.colors[sgn < 0 ? 0 : 2 % s.colors.length], 0.8));
    } else gem(b, add(base, up, 0.04), up, 0.045, 0.09, 0.04, 6, paint(accent, s.glow + 0.4), paint(accent, s.glow));
  }
}

function bulbs(b, sl, s) {
  if (s.kind !== 'night') return;
  const bulb = paint(0xffe6a3, 1.2);
  for (let k = Math.round(sl.length * 0.066); k <= sl.length - 1 - Math.round(sl.length * 0.066); k += Math.max(1, Math.round(sl.length * 0.093))) {
    for (const sgn of [-1, 1]) gem(b, at(sl[k], sgn * OUT_W, CURB_H + 0.06), sl[k].N, 0.03, 0.035, 0.02, 4, bulb);
  }
}

/**
 * Bolardos en una boca: dos postes bajos con su remate, dentro del grueso de las paredes de choque. Bajos a propósito:
 * en el looping grande (radio 1,2) la vuelta pasa por encima de las bocas a unos 30 cm.
 */
function bollards(b, x, s, accent) {
  const up = [0, 1, 0], side = unit([x.L[0], 0, x.L[2]]), frame = paint(s.frame);
  const band = s.kind === 'day' ? paint(s.sign) : paint(accent, s.glow);
  for (const sgn of [-1, 1]) {
    const base = add([x.C[0], 0, x.C[2]], side, sgn * GATE_OUT);
    beam(b, base, add(base, up, BOLLARD_H - 0.05), 0.03, 0.03, frame, { side, caps: [false, false] });
    beam(b, add(base, up, BOLLARD_H - 0.05), add(base, up, BOLLARD_H - 0.02), 0.032, 0.032, band, { side, caps: [false, false] });
    beam(b, add(base, up, BOLLARD_H - 0.02), add(base, up, BOLLARD_H), 0.03, 0.03, frame, { side, caps: [false, true] });
    gem(b, add(base, up, BOLLARD_H + 0.02), up, 0.026, 0.045, 0.02, 6, s.kind === 'day' ? paint(s.colors[0]) : paint(accent, s.glow + 0.4));
  }
}

/** Placa de la boca (la misma planta que antes) con su labio. shift: cuánto se corre el centro hacia fuera. */
function plate(b, x, s, loop, plainPlate, { depth = 0.55, shift = 0 } = {}) {
  const up = [0, 1, 0], side = unit([x.L[0], 0, x.L[2]]), fwd = unit(cross(side, up));
  const w = (HALF_W + CURB_W) * 2 + 0.16, c = [x.C[0] - loop.dir[0] * shift, 0, x.C[2] - loop.dir[1] * shift];
  const hw = w / 2, hd = depth / 2, h = 0.016, ch = 0.008;
  const P = (u, v, y) => add(add(add(c, side, u), fwd, v), up, y);
  const metal = paint(s.plate), dark = shade(s.plate, 0.75);
  // cara de arriba por bandas antideslizantes
  const bands = plainPlate ? 1 : 6;
  for (let i = 0; i < bands; i++) {
    const v0 = -(hd - ch) + (2 * (hd - ch) * i) / bands, v1 = -(hd - ch) + (2 * (hd - ch) * (i + 1)) / bands;
    flatQuad(b, P(-(hw - ch), v0, h), P(hw - ch, v0, h), P(hw - ch, v1, h), P(-(hw - ch), v1, h), up, plainPlate || i % 2 === 0 ? metal : paint(s.plateAlt));
  }
  // cantos achaflanados
  const lo = [P(-hw, -hd, 0), P(hw, -hd, 0), P(hw, hd, 0), P(-hw, hd, 0)];
  const hi = [P(-(hw - ch), -(hd - ch), h), P(hw - ch, -(hd - ch), h), P(hw - ch, hd - ch, h), P(-(hw - ch), hd - ch, h)];
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4, out = sub(add(lo[k], lo[j]), mul(c, 2));
    flatQuad(b, lo[k], lo[j], hi[j], hi[k], add(out, up, 0.01), dark);
  }
  // labio: cuña baja a lo ancho, en el centro de la boca (no se corre)
  const lc = [x.C[0], 0, x.C[2]], lw = (w + 0.06) / 2;
  const Q = (u, v, y) => add(add(add(lc, side, u), fwd, v), up, y);
  const sec = [[-0.025, 0], [-0.01, 0.024], [0.01, 0.024], [0.025, 0]];
  const lip = paint(s.lip);
  for (let k = 0; k < 3; k++) {
    const [v0, y0] = sec[k], [v1, y1] = sec[k + 1];
    flatQuad(b, Q(-lw, v0, y0), Q(lw, v0, y0), Q(lw, v1, y1), Q(-lw, v1, y1), add(mul(fwd, (v0 + v1) / 2), up, (y0 + y1) / 2 + 0.001), lip);
  }
  for (const sgn of [-1, 1]) flatQuad(b, ...sec.map(([v, y]) => Q(sgn * lw, v, y)), mul(side, sgn), lip);
}

/**
 * Looping nuevo. loop = el de courses.js; style = attractionStyle(theme) (da la luz y los cheurones, como antes);
 * decor = ficha del tema (loopStyleOf). opts: index (orden del looping en el hoyo), outReach, plainPlate y blocks(cam,
 * ball), como buildLoop; ghost = opacidad al tapar la bola. Devuelve { group, main, chevrons, light, update(t, ball, cam) }.
 */
export function makeLoop(loop, style, { level = 'medium', decor = null, index = 0, outReach, plainPlate = false, blocks = null, ghost = 0.1 } = {}) {
  const L = decorLevel(level), s = decor ?? FALLBACK.day;
  // tonel: las flechas, del color de la ficha (las de su estilo de atracciones, rojas y azules, no se leen en el césped)
  const color = s.kind === 'barrel' ? s.sign : style.colors[index % style.colors.length], accent = s.colors[index % s.colors.length];
  const sl = slicesOf(loop, SLICES[L]);
  const g = new THREE.Group();
  g.name = 'loop';

  const b = new DecorBuilder();
  lane(b, sl, s, accent);
  const barrel = s.kind === 'barrel';
  if (barrel) buildBarrel(b, loop, s, L);
  else {
    rails(b, sl, s, L, accent);
    spine(b, sl, s, L);
    crown(b, sl, s, accent);
    bulbs(b, sl, s);
  }
  const first = sl[0], last = sl[sl.length - 1];
  for (const x of barrel ? [] : [first, last]) {
    bollards(b, x, s, accent);
    // como antes: opts.outReach acorta la placa de entrada por fuera (hoyo 15)
    const out = x === first && outReach !== undefined ? outReach : null;
    plate(b, x, s, loop, plainPlate, out === null ? {} : { depth: 0.275 + out, shift: (out - 0.275) / 2 });
  }
  const mat = barrel ? rusticMaterial(L) : glowLambert();
  const main = new THREE.Mesh(barrel ? rusticGeometry(b) : b.geometry(), mat);
  main.name = 'loop-body';
  main.castShadow = main.receiveShadow = true;
  g.add(main);

  // cheurones de avance (los de antes): 3 mm sobre el suelo, 8 mm y polygonOffset en el hoyo 15
  const chevronTex = loopChevronTexture(color, style.kind);
  const isNeon = style.kind === 'neon', isNight = style.kind === 'night';
  const chevronMat = new THREE.MeshStandardMaterial({
    map: chevronTex,
    transparent: true,
    opacity: 0.85,
    emissive: color,
    emissiveIntensity: isNeon ? 0.45 : isNight ? 0.3 : 0.2,
    roughness: 0.3,
    depthWrite: false,
    ...(plainPlate ? { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 } : {}),
  });
  const off = LOOP_BED_LIFT + (plainPlate ? 0.008 : 0.003), cw = 0.12;
  const pos = [], uvs = [], idx = [];
  sl.forEach((x, k) => {
    pos.push(...at(x, -cw, off), ...at(x, cw, off));
    const v = k / (sl.length - 1);
    uvs.push(0, v, 1, v);
    if (k < sl.length - 1) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
  });
  const chevronGeo = new THREE.BufferGeometry();
  chevronGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  chevronGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  chevronGeo.setIndex(idx);
  chevronGeo.computeVertexNormals();
  const chevrons = new THREE.Mesh(chevronGeo, chevronMat);
  chevrons.name = 'loop-chevrons';
  g.add(chevrons);

  // la luz de antes (F2), sin cambios: en la cima, a media altura
  let light = null;
  const baseLightIntensity = isNeon ? 2.2 : isNight ? 1.8 : 1.0;
  if (style.kind !== 'day') {
    const S = loopTable(loop).length, top = loopPoint(loop, S / 2, 0);
    light = new THREE.PointLight(color, baseLightIntensity, 5.5, 1.4);
    light.position.set(top.x, top.y * 0.55, top.z);
    g.add(light);
  }

  // transparencia cuando el anillo tapa la bola (solo con opts.blocks, como antes)
  const fade = blocks ? fader([mat, chevronMat]) : null;
  let amount = 1;
  return {
    group: g,
    main,
    chevrons,
    light,
    update(t, ball, cam) {
      chevronTex.offset.y = -t * 1.6;
      if (!blocks) return;
      const hidden = !!ball && !!cam && blocks(cam, ball);
      amount += ((hidden ? ghost : 1) - amount) * 0.2;
      fade(amount);
      if (light) light.intensity = baseLightIntensity * (0.1 + (0.9 * (amount - 0.1)) / 0.9);
    },
  };
}
