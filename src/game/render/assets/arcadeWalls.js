// Muros de recreativa (theme.decor.walls.kind = 'arcade', tema neon). Solo visual: miden lo mismo que los demás
// (2·WALL_HALF de ancho y WALL_BODY_H_NEW de alto, tubo incluido) y la física no los lee.
//
// - Perfil: cuerpo de metal azul noche con zócalo, panel metido, labio y canto biselado; encima, un tubo de neón redondo
//   que acaba en un casquillo de metal en cada extremo suelto.
// - Barrido por cadena (arcadeRuns): los tramos que giran poco se juntan en una sola tira, con el tubo y el cuerpo
//   continuos. Hasta ARCADE_SMOOTH de giro las normales también casan (curva lisa); hasta ARCADE_MITER, inglete con la
//   arista marcada; más, esquina viva: los dos tramos acaban ahí y course.js pone el poste (wallCorners.js). Vale para
//   cadenas cerradas (círculos) y para tramos escritos en sentidos distintos.
// - En el juego todos los tramos van en UNA malla (mergeRuneWalls de runeWalls.js): una llamada para los muros, otra
//   para los postes y otra para el resplandor. El tramo que tapa la bola se saca de ella mientras se transparenta.
// - Color del tubo: recorre el espectro (ARCADE_CYCLE s por vuelta), desfasado a lo largo del recorrido (ARCADE_WAVE m
//   por vuelta; en un recorrido cerrado, vueltas enteras: sin salto). La fase va por vértice y el color sale de una tabla
//   de tonos saturados con el brillo percibido parejo (OKLab), no del arcoíris HSV, que apaga el azul y quema el amarillo.
// - Resplandor (Medio y Alto): una malla aditiva para todo el hoyo, con una cinta que mira a la cámara alrededor del tubo y
//   la luz que cae en el suelo junto al muro (arcadeGlowGeometry). Sin luces ni posprocesado; en Bajo no hay.
// - Golpe: hit(x, s) enciende un destello suave alrededor del punto, en coordenadas del mundo: pasa de un tramo a otro.
// - update(t) solo escribe números en uniformes compartidos por todos los muros del hoyo: nada se crea por fotograma.
// - Atributos: uv = (fase en vueltas, junta de panel) y color = (tubo 1 o metal 0, luz que le llega del tubo, tono del
//   metal). No es color de vértice de three (vertexColors apagado): lo lee solo este sombreador.
import * as THREE from 'three';
import { WALL_BODY_H_NEW, WALL_HALF } from './wallsCommon.js';
import { treeLevel } from './treeKit.js';

const T = WALL_HALF, H = WALL_BODY_H_NEW;

/** Segundos que tarda el tubo en recorrer el espectro. */
export const ARCADE_CYCLE = 12;
/** Metros de muro por vuelta del espectro. */
export const ARCADE_WAVE = 16;
/** Metros por panel del cuerpo (se ajusta para que quepan paneles enteros en cada tira). */
export const ARCADE_PANEL = 1.5;
/** Giro máximo (rad) de una curva lisa y de un inglete. */
export const ARCADE_SMOOTH = (26 * Math.PI) / 180;
export const ARCADE_MITER = (62 * Math.PI) / 180;
/** Destello del golpe: huecos simultáneos, vida (s), subida (s), radio (m) y fuerza máxima. */
export const ARCADE_HIT = Object.freeze({ slots: 3, life: 0.7, rise: 0.05, radius: 0.75, maxStrength: 1.5 });
/** Tubo: radio y altura del centro (m). El casquillo, algo más gordo, es lo más alto del muro: WALL_BODY_H_NEW. */
export const ARCADE_TUBE = Object.freeze({ r: 0.046, y: H - 0.06 });
const TOP = H - 0.1; // cara de arriba del cuerpo: el tubo asoma casi entero, apoyado en ella
const INSET = T + 0.1; // del vértice de una esquina al final del tubo
const COLLAR = { r: 0.06, back: 0.025, front: 0.05 };
/** Resplandor (Medio y Alto): media anchura del halo del tubo, y ancho y altura de la luz del suelo junto al muro (m). */
export const ARCADE_GLOW = Object.freeze({ halo: 0.22, floor: 0.6, lift: 0.012 });
const RELIEF_STEP = 0.3; // en cuesta, estaciones a lo largo

const DEFAULT_STYLE = { kind: 'arcade', metal: 0x3a446f, metalLight: 0x6f7db0, metalDark: 0x232a4c, glow: 1 };
/** Ficha del muro de recreativa del tema, o null si su muro no es este. */
export const arcadeWallStyleOf = (theme) => (theme?.decor?.walls?.kind === 'arcade' ? theme.decor.walls : null);

// perfil de un lado, de abajo arriba: [z, y, luz del tubo 0..1, tono del metal (0 oscuro, 1 claro)]. Una cara por par
const SIDE = {
  low: [[T, 0, 0, 0.3], [T, TOP - 0.024, 0.3, 0.6], [0.128, TOP, 0.4, 1]],
  medium: [[T, 0, 0, 0.1], [T, 0.05, 0.05, 0.3], [0.135, 0.061, 0.08, 0.4], [0.135, 0.2, 0.36, 0.6], [T, 0.211, 0.36, 0.8], [T, TOP - 0.024, 0.42, 1], [0.128, TOP, 0.4, 1]],
};
SIDE.high = SIDE.medium;
const TUBE_SIDES = { low: 4, medium: 6, high: 8 };
const COLLAR_SIDES = { low: 0, medium: 5, high: 7 }; // en Bajo el tubo acaba en una tapa, sin casquillo

// ---------- color ----------
const HUES = 24;
const okToLinear = (L, C, h) => {
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
};
const inside = (c) => c.every((v) => v >= 0 && v <= 1);
/** Tabla del espectro (rgb lineal): en cada tono, el color más saturado con luminosidad OKLab entre 0,7 y 0,8. */
export const ARCADE_SPECTRUM = Object.freeze(Array.from({ length: HUES }, (_, k) => {
  const h = ((200 + (360 * k) / HUES) * Math.PI) / 180; // la vuelta empieza en cian y va hacia azul, violeta y magenta
  let best = null, bestC = -1;
  for (let L = 0.7; L <= 0.8001; L += 0.01) {
    let lo = 0, hi = 0.4;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (inside(okToLinear(L, mid, h))) lo = mid;
      else hi = mid;
    }
    if (lo > bestC) (bestC = lo), (best = okToLinear(L, lo, h));
  }
  return Object.freeze(best.map((v) => Math.round(v * 1e4) / 1e4));
}));

/** Color (rgb lineal) del tubo con fase `turn` (vueltas) en el segundo t: la misma cuenta que el sombreador. */
export function arcadeColorAt(turn, t = 0, out = [0, 0, 0]) {
  const v = turn - t / ARCADE_CYCLE, u = (v - Math.floor(v)) * HUES, i = Math.floor(u) % HUES, f = u - Math.floor(u);
  const a = ARCADE_SPECTRUM[i], b = ARCADE_SPECTRUM[(i + 1) % HUES];
  for (let c = 0; c < 3; c++) out[c] = a[c] + (b[c] - a[c]) * f;
  return out;
}

// ---------- cadenas ----------
const keyOf = (p) => p.join(',');

/**
 * Cómo se encadena cada tramo de una lista de muros [[a, b], ...]. spots (opcional): dónde cae cada uno; dos vecinos de
 * sitios distintos (altura, puente) no se juntan, y uno con null no se dibuja: no cuenta como vecino. Devuelve { runs, joined }: joined, los puntos 'x,z' sin poste;
 * runs, por tramo, { ma, mb (tangente del medio giro en cada extremo, positiva hacia el +z local), sa, sb (true: curva
 * lisa), openA, openB (extremo sin empalme), pa, pb (fase del color, en vueltas), ua, ub (paneles; junta en los enteros) }.
 */
export function arcadeRuns(segs, spots = []) {
  const dirs = segs.map(([a, b]) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, l];
  });
  const at = new Map();
  segs.forEach((seg, i) => spots[i] !== null && seg.forEach((p, e) => {
    const k = keyOf(p);
    if (!at.has(k)) at.set(k, []);
    at.get(k).push([i, e]);
  }));
  // vecino de cada extremo: solo donde se juntan dos tramos justos
  const links = segs.map(() => [null, null]), joins = segs.map(() => [null, null]);
  const joined = new Set();
  for (const [k, ends] of at) {
    if (ends.length !== 2 || ends[0][0] === ends[1][0]) continue;
    const [[i, e], [j, f]] = ends;
    links[i][e] = [j, f];
    links[j][f] = [i, e];
    // sentido de marcha: se llega por i y se sigue por j
    const u = dirs[i].map((v) => (e ? v : -v)), w = dirs[j].map((v) => (f ? -v : v));
    const dot = u[0] * w[0] + u[1] * w[1], turn = Math.acos(Math.max(-1, Math.min(1, dot)));
    if (turn > ARCADE_MITER || spots[i] !== spots[j]) continue;
    // tramos tan cortos que el inglete se los comería: esquina
    if (T * Math.tan(turn / 2) > 0.45 * Math.min(dirs[i][2], dirs[j][2])) continue;
    const m = (u[0] * w[1] - u[1] * w[0]) / (1 + dot), smooth = turn <= ARCADE_SMOOTH;
    // visto desde cada tramo en su propio sentido: al revés, el giro cambia de lado
    joins[i][e] = [j, f, e ? m : -m, smooth];
    joins[j][f] = [i, e, f ? -m : m, smooth];
    joined.add(k);
  }
  // recorre las cadenas: [tramo, al revés, metros desde el principio] y largo de cada una
  const walk = (next, done) => {
    const seen = new Set();
    const go = (from, rev) => {
      const list = [];
      let i = from, back = rev, s = 0, closed = false;
      while (true) {
        seen.add(i);
        list.push([i, back, s]);
        s += dirs[i][2];
        const n = next[i][back ? 0 : 1];
        if (!n) break;
        if (seen.has(n[0])) {
          closed = n[0] === from;
          break;
        }
        i = n[0];
        back = n[1] === 1;
      }
      done(list, s, closed);
    };
    segs.forEach((_, i) => {
      if (seen.has(i)) return;
      if (!next[i][0]) go(i, false);
      else if (!next[i][1]) go(i, true);
    });
    segs.forEach((_, i) => !seen.has(i) && go(i, false));
  };
  const runs = segs.map((_, i) => {
    const [a, b] = joins[i];
    return { ma: a?.[2] ?? 0, mb: b?.[2] ?? 0, sa: !!a?.[3], sb: !!b?.[3], openA: !a, openB: !b, pa: 0, pb: 0, ua: 0, ub: 0 };
  });
  // fase del color: sigue también por las esquinas vivas; en un recorrido cerrado da vueltas enteras
  let path = 0;
  walk(links, (list, total, closed) => {
    const turns = closed ? Math.max(1, Math.round(total / ARCADE_WAVE)) : total / ARCADE_WAVE, p0 = (path++ * 0.381966) % 1;
    for (const [i, back, s] of list) {
      const from = p0 + (turns * s) / total, to = p0 + (turns * (s + dirs[i][2])) / total;
      [runs[i].pa, runs[i].pb] = back ? [to, from] : [from, to];
    }
  });
  walk(joins, (list, total) => {
    const n = Math.max(1, Math.round(total / ARCADE_PANEL));
    for (const [i, back, s] of list) {
      const from = (n * s) / total, to = (n * (s + dirs[i][2])) / total;
      [runs[i].ua, runs[i].ub] = back ? [to, from] : [from, to];
    }
  });
  return { runs, joined };
}

// ---------- geometría ----------
/**
 * Tramo centrado en x y z, eje +x. len: largo dibujado (tramo + 2·WALL_HALF). run: el de arcadeRuns (sin él, muro
 * suelto). lift(x): altura del suelo a lo largo; raise: la base también sube (muro sobre el vacío); sink: cuánto se
 * entierra la base.
 */
export function arcadeWallGeometry(len, { level = 'medium', run = null, lift = null, raise = true, sink = 0 } = {}) {
  const L = treeLevel(level), half = len / 2, seg = Math.max(half - T, 1e-4);
  const r = run ?? { ma: 0, mb: 0, sa: false, sb: false, openA: true, openB: true, pa: 0, pb: (seg * 2) / ARCADE_WAVE, ua: 0, ub: Math.max(1, Math.round((seg * 2) / ARCADE_PANEL)) };
  const xa = r.openA ? -half : -seg, xb = r.openB ? half : seg;
  const inset = Math.min(INSET, seg * 0.6);
  const ta = r.openA ? -seg + inset : xa, tb = r.openB ? seg - inset : xb; // extremos del tubo
  const up = lift ?? (() => 0);
  const slope = lift ? (x) => (lift(x + 0.05) - lift(x - 0.05)) / 0.1 : () => 0;
  const lerp = (a, b, x) => a + ((b - a) * (x + seg)) / (seg * 2);
  const pos = [], nor = [], uv = [], col = [], idx = [];
  // vértice: (x a lo largo, z e y del perfil), normal del perfil (nz, ny) y sus datos; foot: no sube con el suelo
  const put = (x, z, y, nx, nz, ny, tube, glow, tone, foot = false) => {
    const atA = x === xa && !r.openA, atB = x === xb && !r.openB;
    const px = atA ? x + r.ma * z : atB ? x - r.mb * z : x;
    // normal en la bisectriz del giro: los dos tramos del empalme dan la misma
    const h = atA && r.sa ? -Math.atan(r.ma) : atB && r.sb ? Math.atan(r.mb) : 0;
    let vx = nx - nz * Math.sin(h) - ny * slope(x), vz = nz * Math.cos(h);
    const l = Math.hypot(vx, ny, vz) || 1;
    pos.push(px, y + (foot ? 0 : up(x)), z);
    nor.push(vx / l, ny / l, vz / l);
    uv.push(lerp(r.pa, r.pb, x), lerp(r.ua, r.ub, x));
    // pasado el final del tubo no hay luz: el brillo del cuerpo se apaga hasta el extremo
    const lit = tube ? 1 : x < ta ? (x - xa) / (ta - xa) : x > tb ? (xb - x) / (xb - tb) : 1;
    col.push(tube, glow * lit, tone);
    return pos.length / 3 - 1;
  };
  // tira a lo largo de `xs` entre dos puntos del perfil, p y q (q, a la izquierda de p mirando desde fuera hacia +x)
  const strip = (xs, p, q) => {
    let prev = null;
    for (const x of xs) {
      const now = [put(x, ...p), put(x, ...q)];
      if (prev) idx.push(prev[0], now[0], now[1], prev[0], now[1], prev[1]);
      prev = now;
    }
  };
  // estaciones: extremos, un corte cerca de cada curva lisa (el giro de la normal no se corre por una recta larga) y, en
  // cuesta, puntos intermedios
  const cuts = (from, to, extra = []) => {
    const list = [from, to, ...extra];
    if (r.sa && seg > 0.5) list.push(-seg + T);
    if (r.sb && seg > 0.5) list.push(seg - T);
    if (lift) {
      const n = Math.ceil((to - from) / RELIEF_STEP);
      for (let k = 1; k < n; k++) {
        const x = from + ((to - from) * k) / n;
        if (Math.abs(slope(x + RELIEF_STEP / 2) - slope(x - RELIEF_STEP / 2)) > 0.004) list.push(x);
      }
    }
    const s = [...new Set(list)].filter((x) => x >= from && x <= to).sort((a, b) => a - b);
    // sin cortes pegados (triángulos como agujas), pero siempre con los extremos
    return s.filter((x, i) => i === 0 || i === s.length - 1 || (x - s[i - 1] > 1e-3 && s[s.length - 1] - x > 1e-3));
  };
  const body = cuts(xa, xb), top = cuts(xa, xb, [ta, tb]), pipe = cuts(ta, tb);

  // cuerpo: las caras de cada lado y media cara de arriba
  const side = SIDE[L];
  for (const sz of [1, -1]) {
    for (let k = 0; k + 1 < side.length; k++) {
      const [z0, y0, g0, t0] = side[k], [z1, y1, g1, t1] = side[k + 1];
      const l = Math.hypot(y1 - y0, z1 - z0), nz = ((y1 - y0) / l) * sz, ny = (z0 - z1) / l;
      const tone = (t0 + t1) / 2;
      const lo = [sz * z0, k ? y0 : -sink, 0, nz, ny, 0, g0, tone, k === 0 && !raise], hi = [sz * z1, y1, 0, nz, ny, 0, g1, tone];
      if (sz > 0) strip(body, lo, hi);
      else strip(body, hi, lo);
    }
    const [z, , g, tone] = side[side.length - 1];
    const edge = [sz * z, TOP, 0, 0, 1, 0, g * 0.5, tone * 0.6], mid = [0, TOP, 0, 0, 1, 0, 1, tone * 0.6];
    if (sz > 0) strip(top, edge, mid);
    else strip(top, mid, edge);
  }
  // tubo (y casquillo): arco del círculo que asoma por encima del cuerpo
  const round = (xs, radius, sides, tube, tone) => {
    const { y } = ARCADE_TUBE, a0 = Math.asin((TOP - y) / radius), a1 = Math.PI - a0;
    const at = (k) => {
      const a = a0 + ((a1 - a0) * k) / sides, c = Math.cos(a), s = Math.sin(a);
      return [radius * c, y + radius * s, 0, c, s, tube, tube ? 1 : 0.2, tone];
    };
    for (let k = 0; k < sides; k++) strip(xs, at(k), at(k + 1));
    return at;
  };
  // tapa redonda en x que mira hacia `sx`
  const lid = (x, at, sides, sx) => {
    const c = put(x, 0, TOP, sx, 0, 0, ...at(0).slice(5));
    for (let k = 0; k < sides; k++) {
      const p = [at(k), at(k + 1)].map(([z, y, , , , ...rest]) => put(x, z, y, sx, 0, 0, ...rest));
      if (sx > 0) idx.push(c, p[1], p[0]);
      else idx.push(c, p[0], p[1]);
    }
  };
  const n = TUBE_SIDES[L], ring = COLLAR_SIDES[L];
  const tube = round(pipe, ARCADE_TUBE.r, n, 1, 1);
  for (const [open, x, sx, end] of [[r.openA, ta, -1, xa], [r.openB, tb, 1, xb]]) {
    if (!open) continue;
    if (ring) {
      const out = x + sx * COLLAR.back, inn = x - sx * COLLAR.front;
      const at = round(sx > 0 ? [inn, out] : [out, inn], COLLAR.r, ring, 0, 0);
      lid(out, at, ring, sx);
      lid(inn, at, ring, -sx);
    } else lid(x, tube, n, sx);
    // tapa del cuerpo (la esquina la cubre; sin esquina, el muro no queda hueco)
    const outline = [...side.map(([z, y], k) => [z, k ? y : -sink, k === 0 && !raise]), ...side.map(([z, y], k) => [-z, k ? y : -sink, k === 0 && !raise]).reverse()];
    const c = put(end, 0, 0.14, sx, 0, 0, 0, 0, 0.4);
    const p = outline.map(([z, y, foot]) => put(end, z, y, sx, 0, 0, 0, 0, 0.4, foot));
    for (let k = 0; k < p.length; k++) {
      const q = p[(k + 1) % p.length];
      if (sx > 0) idx.push(c, q, p[k]);
      else idx.push(c, p[k], q);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

/**
 * Resplandor de un tramo, en las mismas coordenadas y con el mismo `run` que arcadeWallGeometry: la cinta del halo y, en
 * los lados de `sides` ([hacia +z, hacia -z]) que tengan suelo, la luz que cae en él. ground(x, z): altura del suelo.
 */
export function arcadeGlowGeometry(len, { run, lift = null, ground = null, sides = [true, true] }) {
  const seg = Math.max(len / 2 - T, 1e-4), inset = Math.min(INSET, seg * 0.6), fade = 0.06;
  const lerp = (x) => run.pa + ((run.pb - run.pa) * (x + seg)) / (seg * 2);
  const up = lift ?? (() => 0), steps = lift ? Math.max(1, Math.ceil((seg * 2) / RELIEF_STEP)) : 1;
  const pos = [], dir = [], glow = [], idx = [];
  const put = (x, y, z, across, kind, lit, turn = 0) => {
    pos.push(x, y, z);
    dir.push(Math.cos(turn), 0, Math.sin(turn));
    glow.push(lerp(x), across, kind, lit);
  };
  // tira de pares de vértices, uno por estación
  const strip = (stations, pair) => {
    stations.forEach((s, k) => {
      const at = pos.length / 3;
      pair(s);
      if (k) idx.push(at - 2, at, at + 1, at - 2, at + 1, at - 1);
    });
  };
  const from = run.openA ? -seg + inset : -seg, to = run.openB ? seg - inset : seg;
  const mids = (a, b) => Array.from({ length: steps - 1 }, (_, k) => a + ((b - a) * (k + 1)) / steps);
  // en los extremos con poste el halo crece ya dentro del tubo: no se dibuja encima de la tapa
  const grow = Math.min(0.3, (to - from) * 0.4), ha = run.openA ? from + grow : from, hb = run.openB ? to - grow : to;
  strip([...(run.openA ? [[from - fade, 0]] : []), ...[ha, ...mids(ha, hb), hb].map((x) => [x, 1]), ...(run.openB ? [[to + fade, 0]] : [])], ([x, lit]) => {
    const turn = x === -seg && !run.openA ? -Math.atan(run.ma) : x === seg && !run.openB ? Math.atan(run.mb) : 0;
    for (const a of [-1, 1]) put(x, ARCADE_TUBE.y + up(x), 0, a, 0, lit, turn);
  });
  sides.forEach((on, i) => {
    if (!on) return;
    const sz = i ? -1 : 1, close = sz * (run.ma + run.mb); // por dentro de una curva la tira se estrecha hacia el centro
    const w = Math.max(0, Math.min(ARCADE_GLOW.floor, close > 0 ? (seg * 1.96) / close - T : Infinity));
    if (w < 0.05) return;
    // en los extremos con poste se apaga: la luz no acaba en seco ni se suma dos veces en la esquina
    const soft = Math.min(0.7, seg * 0.8), a = run.openA ? -seg + soft : -seg, b = run.openB ? seg - soft : seg;
    strip([...(run.openA ? [-seg] : []), a, ...mids(a, b), b, ...(run.openB ? [seg] : [])], (x) => {
      const lit = (run.openA && x === -seg) || (run.openB && x === seg) ? 0 : 1;
      for (const d of [0, w]) {
        const z = sz * (T + d), k = (x + seg) / (seg * 2), px = x + (1 - k) * run.ma * z - k * run.mb * z;
        put(px, (ground ? ground(px, z) : 0) + ARCADE_GLOW.lift, z, d / ARCADE_GLOW.floor, 1, lit);
      }
    });
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 3));
  geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(glow, 4));
  geo.setIndex(idx);
  return geo;
}

/**
 * Resplandor de todos los tramos en una malla (una llamada). items: [{ matrix (del tramo en el mundo), geometry, entry
 * (opcional: la de course.js; mientras su tramo se transparenta, su resplandor se apaga) }].
 */
export function mergeArcadeGlow(items, material) {
  const sum = (k) => items.reduce((n, { geometry: g }) => n + (k ? g.attributes[k].array.length : g.index.count), 0);
  const pos = new Float32Array(sum('position')), dir = new Float32Array(sum('aDir')), glow = new Float32Array(sum('aGlow')), idx = new Uint32Array(sum());
  const geo = new THREE.BufferGeometry(), index = new THREE.BufferAttribute(idx, 1), v = new THREE.Vector3();
  let at = 0, ix = 0;
  for (const { matrix, geometry: g, entry } of items) {
    const n = g.attributes.position.count, start = ix, own = g.index.array.map((i) => i + at);
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(matrix).toArray(pos, (at + i) * 3);
      v.fromBufferAttribute(g.attributes.aDir, i).transformDirection(matrix).toArray(dir, (at + i) * 3);
    }
    glow.set(g.attributes.aGlow.array, at * 4);
    idx.set(own, start);
    at += n;
    ix += own.length;
    g.dispose();
    if (!entry) continue;
    const solo = entry.solo;
    let off = false;
    entry.solo = (on) => {
      solo?.(on);
      if (on === off) return;
      off = on;
      if (on) idx.fill(0, start, start + own.length);
      else idx.set(own, start);
      index.addUpdateRange(start, own.length);
      index.needsUpdate = true;
    };
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
  geo.setAttribute('aGlow', new THREE.BufferAttribute(glow, 4));
  geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'arcade-walls-glow';
  mesh.renderOrder = 2;
  return mesh;
}

const trisOf = (geo) => {
  const n = geo.index.count / 3;
  geo.dispose();
  return n;
};
/** Triángulos por nivel (medidos): muro suelto llano, tramo de curva, resplandor (como mucho, en llano) y llamadas de dibujo de una pieza. */
export const ARCADE_WALL_BUDGET = Object.freeze(Object.fromEntries(['low', 'medium', 'high'].map((level) => {
  const mid = { ma: 0.1, mb: 0.1, sa: true, sb: true, openA: false, openB: false, pa: 0, pb: 0.1, ua: 0, ub: 0.3 };
  return [level, Object.freeze({ tris: trisOf(arcadeWallGeometry(6, { level })), curve: trisOf(arcadeWallGeometry(0.4 + 2 * T, { level, run: mid })), glow: level === 'low' ? 0 : trisOf(arcadeGlowGeometry(6, { run: { ...mid, ma: 0, mb: 0, openA: true, openB: true } })), calls: 1 })];
})));

// ---------- material ----------
/**
 * Luz propia del metal: una parte de su color que no depende de las luces del tema (el tema es de noche), más en lo que
 * mira arriba y algo distinta en cada lado, para que se lean las aristas. También la llevan los postes (wallCorners.js).
 */
export const ARCADE_SELF_GLSL = [
  'vec3 awUp = inverseTransformDirection(normal, viewMatrix);',
  'float awSelf = 0.26 + 0.16 * max(awUp.y, 0.0) + 0.1 * dot(awUp.xz, vec2(0.45, 0.9));',
].join('\n');
const f = (n) => {
  const s = Number(n).toString();
  return /[.e]/.test(s) ? s : s + '.0';
};
const VERT_HEAD = 'attribute vec3 color;\nvarying vec2 vAwRun;\nvarying vec3 vAwMat;\nvarying vec2 vAwAt;';
const VERT_BODY = 'vAwRun = uv;\nvAwMat = color;\nvAwAt = (modelMatrix * vec4(position, 1.0)).xz;';
const LIGHT_GLSL = [
  'varying vec2 vAwAt;',
  'uniform float uAwCycle;',
  `uniform vec3 uAwHits[${ARCADE_HIT.slots}];`,
  `const vec3 AW_HUES[${HUES}] = vec3[${HUES}](${ARCADE_SPECTRUM.map((c) => `vec3(${c.map(f).join(', ')})`).join(', ')});`,
  // la misma cuenta que arcadeColorAt
  'vec3 awSpectrum(float turn) {',
  `  float u = fract(turn - uAwCycle) * ${f(HUES)};`,
  `  int i = int(u) % ${HUES};`,
  `  return mix(AW_HUES[i], AW_HUES[(i + 1) % ${HUES}], fract(u));`,
  '}',
  // la misma cuenta que arcadeFlashAt
  'float awFlash(vec2 at) {',
  '  float e = 0.0;',
  `  for (int i = 0; i < ${ARCADE_HIT.slots}; i++) {`,
  '    vec2 d = at - uAwHits[i].xy;',
  `    e += uAwHits[i].z * exp(-dot(d, d) * ${f(1 / ARCADE_HIT.radius ** 2)});`,
  '  }',
  `  return min(e, ${f(ARCADE_HIT.maxStrength)});`,
  '}',
].join('\n');
const FRAG_HEAD = `varying vec2 vAwRun;\nvarying vec3 vAwMat;\nuniform vec3 uAwDark;\nuniform vec3 uAwLight;\n${LIGHT_GLSL}`;
// resplandor. aGlow: fase del color, de través (halo: -1..1; suelo: 0 en el muro, 1 lejos), 0 halo o 1 suelo, y cuánto luce.
// El halo es una cinta que siempre mira a la cámara: una sola cara por tramo, desde cualquier sitio
const GLOW_VERT = `attribute vec3 aDir;
attribute vec4 aGlow;
varying vec4 vGlow;
varying vec2 vAwAt;
void main() {
  vGlow = aGlow;
  vAwAt = position.xz;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  if (aGlow.z < 0.5) {
    vec3 s = cross(mat3(modelViewMatrix) * aDir, normalize(mv.xyz));
    mv.xyz += s / max(length(s), 0.05) * aGlow.y * ${f(ARCADE_GLOW.halo)};
    // hacia la cámara (más cuanto más se mira a lo largo): el propio muro no lo corta
    float along = abs(dot(normalize(mat3(modelViewMatrix) * aDir), normalize(mv.xyz)));
    mv.xyz *= 1.0 - min(0.2 + 0.5 * along * along, length(mv.xyz) * 0.5) / length(mv.xyz);
  }
  gl_Position = projectionMatrix * mv;
}`;
const GLOW_FRAG = `varying vec4 vGlow;
uniform float uAwGlow;
${LIGHT_GLSL}
void main() {
  float far = 1.0 - abs(vGlow.y);
  float hit = awFlash(vAwAt);
  float k = vGlow.z < 0.5 ? 0.34 * far * far * far * (1.0 + 2.2 * hit) : 0.24 * far * far * (1.0 + 2.6 * hit);
  gl_FragColor = vec4(awSpectrum(vGlow.x) * k * vGlow.w * uAwGlow, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const metalPatch = (rich) => [
  // tono del metal: oscuro en el zócalo, claro en el labio y los remates
  'diffuseColor.rgb = vAwMat.z < 0.5 ? mix(uAwDark, diffuseColor.rgb, vAwMat.z * 2.0) : mix(diffuseColor.rgb, uAwLight, vAwMat.z * 2.0 - 1.0);',
  ...(rich ? [
    // junta entre paneles: raya oscura con un filo claro al lado
    `float awSeam = (fract(vAwRun.y + 0.5) - 0.5) * ${f(ARCADE_PANEL)};`,
    `float awSoft = fwidth(vAwRun.y) * ${f(ARCADE_PANEL * 0.7)};`,
    'diffuseColor.rgb *= 1.0 - 0.8 * (1.0 - smoothstep(0.008, 0.012 + awSoft, abs(awSeam)));',
    'diffuseColor.rgb += uAwLight * 0.4 * (1.0 - smoothstep(0.004, 0.008 + awSoft, abs(abs(awSeam) - 0.02)));',
  ] : []),
  'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), step(0.5, vAwMat.x));',
].join('\n');
const glowPatch = (rich) => [
  '{',
  '  vec3 awCol = awSpectrum(vAwRun.x);',
  '  float awHit = awFlash(vAwAt);',
  // tubo: lleno de color, con el centro algo más claro (el gas) y los bordes más hondos: se lee redondo
  `  float awFace = ${rich ? 'clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0)' : '0.7'};`,
  '  vec3 awTube = mix(awCol * awCol * 0.75, awCol, smoothstep(0.1, 0.65, awFace));',
  '  awTube = mix(awTube, vec3(1.0), clamp(0.34 * pow(awFace, 8.0) + 0.4 * awHit, 0.0, 0.8));',
  // metal: su luz propia y la del tubo, que cae pegada a él y se apaga deprisa: el metal azul se ve a los dos lados
  ARCADE_SELF_GLSL,
  '  vec3 awSpill = diffuseColor.rgb * awSelf + awCol * pow(max(vAwMat.y, 0.0), 2.6) * (0.5 + 1.6 * awHit);',
  '  totalEmissiveRadiance *= mix(awSpill, awTube, step(0.5, vAwMat.x));',
  '}',
].join('\n');

/**
 * Lo que comparten todos los muros de un hoyo: el reloj y los golpes (uniformes) y un material. style: ficha walls.
 * Devuelve { uniforms, material, glowMaterial, hit(x, z, fuerza), update(t), dispose() }; x y z, en el mundo.
 */
export function createArcadeShared(style = DEFAULT_STYLE, level = 'medium') {
  const rich = treeLevel(level) !== 'low';
  const uniforms = {
    uAwCycle: { value: 0 },
    uAwHits: { value: Array.from({ length: ARCADE_HIT.slots }, () => new THREE.Vector3(0, 0, 0)) },
    uAwDark: { value: new THREE.Color(style.metalDark) },
    uAwLight: { value: new THREE.Color(style.metalLight) },
  };
  const material = new THREE.MeshStandardMaterial({ color: style.metal, roughness: 0.42, metalness: 0.35, emissive: 0xffffff, emissiveIntensity: style.glow });
  material.name = 'arcade-wall';
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms); // por referencia: hit y update escriben aquí
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${metalPatch(rich)}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${glowPatch(rich)}`);
  };
  material.customProgramCacheKey = () => `gcb-arcade-wall|${rich}`;
  // resplandor: mismas cuentas de color y golpe, sumado a lo que haya detrás
  const glowMaterial = new THREE.ShaderMaterial({
    uniforms: { uAwCycle: uniforms.uAwCycle, uAwHits: uniforms.uAwHits, uAwGlow: { value: style.glow } },
    vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, // de lejos y a ras, el suelo tapaba su luz
  });
  glowMaterial.name = 'arcade-glow';
  const hits = Array.from({ length: ARCADE_HIT.slots }, () => ({ t0: 0, s: 0 }));
  let now = 0, next = 0;
  return {
    uniforms,
    material,
    glowMaterial,
    hit(x, z, strength = 1) {
      hits[next].t0 = now;
      hits[next].s = Math.max(0, Math.min(ARCADE_HIT.maxStrength, strength));
      uniforms.uAwHits.value[next].set(x, z, 0);
      next = (next + 1) % hits.length;
    },
    update(t) {
      if (t === now) return;
      const back = t < now; // el reloj vuelve atrás (repetición): los golpes de antes ya no valen
      now = t;
      uniforms.uAwCycle.value = (t / ARCADE_CYCLE) % 1;
      for (let i = 0; i < hits.length; i++) {
        const h = hits[i], age = t - h.t0;
        if (back || age >= ARCADE_HIT.life) h.s = 0;
        const fall = 1 - age / ARCADE_HIT.life;
        uniforms.uAwHits.value[i].z = h.s ? h.s * Math.min(1, age / ARCADE_HIT.rise) * fall * fall : 0;
      }
    },
    dispose() {
      material.dispose();
      glowMaterial.dispose();
    },
  };
}

/** Destello en el punto (x, z) del mundo: la misma cuenta que el sombreador. */
export function arcadeFlashAt(uniforms, x, z) {
  let e = 0;
  for (const h of uniforms.uAwHits.value) e += h.z * Math.exp(-((x - h.x) ** 2 + (z - h.y) ** 2) / ARCADE_HIT.radius ** 2);
  return Math.min(e, ARCADE_HIT.maxStrength);
}

const at = new THREE.Vector3();
/**
 * Muro de recreativa: un Group con una malla y userData.wall = { len, mats, baseEmissive, placed, uniforms, hit(x = 0,
 * strength = 1), update(t, dt) }. shared: lo de createArcadeShared (sin él, uno propio); run, lift, raise y sink, como
 * en arcadeWallGeometry.
 */
export function makeArcadeWall(len, theme, { level = 'medium', shared = null, run = null, lift = null, raise = true, sink = 0 } = {}) {
  const L = treeLevel(level), style = arcadeWallStyleOf(theme) ?? DEFAULT_STYLE, half = len / 2;
  const s = shared ?? createArcadeShared(style, L);
  const group = new THREE.Group();
  group.name = 'arcade-wall';
  const mesh = new THREE.Mesh(arcadeWallGeometry(len, { level: L, run, lift, raise, sink }), s.material);
  mesh.name = 'arcade-wall-body';
  group.add(mesh);
  group.userData.wall = {
    len,
    mats: [s.material],
    baseEmissive: style.glow,
    placed: true, // la geometría ya sigue el relieve (course.js no la trocea)
    uniforms: s.uniforms,
    /** Golpe en x (m desde el centro del tramo, se limita al muro) con fuerza 0..1,5. */
    hit(x = 0, strength = 1) {
      group.updateWorldMatrix(true, false);
      at.set(Math.max(-half, Math.min(half, x)), 0, 0).applyMatrix4(group.matrixWorld);
      s.hit(at.x, at.z, strength);
    },
    /** Avanza el ciclo de color y los destellos al tiempo t (s). Sin asignaciones. */
    update(t, _dt) {
      s.update(t);
    },
  };
  return group;
}

/**
 * Muros de una lista de tramos [[a, b], ...] ya colocados, con un solo material, para el laboratorio: un Group con
 * userData.wall (hit y update de todos) y userData.posts (puntos [x, z] donde el juego pone un poste).
 */
export function makeArcadeChain(segs, theme, { level = 'medium' } = {}) {
  const shared = createArcadeShared(arcadeWallStyleOf(theme) ?? DEFAULT_STYLE, level), { runs, joined } = arcadeRuns(segs);
  const group = new THREE.Group(), walls = [], posts = new Map();
  segs.forEach(([a, b], i) => {
    const wall = makeArcadeWall(Math.hypot(b[0] - a[0], b[1] - a[1]) + T * 2, theme, { level, shared, run: runs[i] });
    wall.position.set((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
    wall.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    wall.children[0].castShadow = wall.children[0].receiveShadow = true;
    group.add(wall);
    walls.push(wall);
    for (const p of [a, b]) if (!joined.has(keyOf(p))) posts.set(keyOf(p), p);
  });
  if (treeLevel(level) !== 'low') {
    const items = walls.map((w, i) => (w.updateMatrix(), { matrix: w.matrix, geometry: arcadeGlowGeometry(w.userData.wall.len, { run: runs[i] }) }));
    const glow = mergeArcadeGlow(items, shared.glowMaterial);
    group.add(glow);
  }
  group.userData.posts = [...posts.values()];
  group.userData.wall = { mats: [shared.material], uniforms: shared.uniforms, hit: (x = 0, s = 1) => walls[0].userData.wall.hit(x, s), update: (t) => shared.update(t) };
  return group;
}
