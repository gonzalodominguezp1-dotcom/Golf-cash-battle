import * as THREE from 'three';
import { BLOQUE_TOP, makeBloque } from './bloqueEscarabajo.js';
import { WALL_HALF } from '../../physics.js';
import { DecorBuilder, decorLevel, glowLambert } from './decorKit.js';
import { SURF, rusticGeometry, rusticMaterial, rusticSurf } from './rustico.js';
import { TORO_TOP, VENTAS_BUDGET, makeBanderilla, makeBolardo, makeToro } from './ventasPiezas.js';

// Obstáculos de pista por tema: setas rebotadoras, aspas giratorias y bloques móviles. SOLO ASPECTO: la física no lee
// nada de aquí. Los coloca course.js (visto bueno del 2026-12-01).
//
// - Familias (theme.decor.obstacles.kind), con los colores de cada tema (seta / aspa / bloque):
//   mushroom  seta con láminas que brillan y gema / eje con sombrero y refuerzos / cofre del tesoro
//   totem     troncos atados con un orbe bajo una red / tronco con cuerdas y tótem de plumas / carga con red de cuerdas
//   buoy      flotadores con una pelota de playa / eje de boya con farol / barca
//   ice       iglú con la puerta iluminada / estalagmitas / bloque de hielo tallado
//   cactus    cactus con brazos y flores / eje con estrella / vagoneta de oro
//   basalt    corona de obsidiana con el núcleo encendido / cuchillas con vetas de lava / gólem de magma
//   neon      reactor con anillo y cristal / barra de energía / cubo con circuitos
//   stadium   balón de fútbol (pentágonos y hexágonos) / barra de futbolín con dos jugadores / fila de jugadores del Madrid
//   mine      roca rojiza facetada / balancín de viga con contrapeso y tirantes / vagoneta de mina con ruedas (sobre los
//             raíles de makeMoverTrack). Madera, hierro y roca con su dibujo (rustico.js)
//   casino    pila de fichas de póker / rastrillo de crupier / dado (o fila de dados) de casino
//   arcade    rebote de pinball (destella y baja su anillo al golpearlo) / flipper con goma de neón / bloque biselado
//             sobre un raíl con flechas dobles (makeMoverTrack). Si a la ficha le faltan campos, valen los de ARCADE
//   mansion   lápida o cruz dentro de un bordillo redondo con musgo, un ramo y flores sueltas / lámpara de forja caída, con velas / fantasma de sábana
//             (o fila de fantasmas si el bloque es alargado). Más altos que los demás: bumperTop y moverTop
//   ship      barril de duelas con aros de hierro / cabrestante: barra de aviso con el tambor en medio / caja de carga con
//             cantoneras de latón
//   prison    basa de pilar gótico / barra con dos bolas de hierro encadenadas a un poste / según la planta del bloque: reja
//             de barrotes (más ancho que hondo), hoja de péndulo en media luna (más hondo que ancho; su vara la cuelga
//             fortaleza.js) o espectro preso (casi cuadrado). Más altos que los demás. El filo de escarcha marca el golpe
//   toro      (La Plaza de Las Ventas) bolardo de granito / banderilla de papel rizado / toro. Son de ventasPiezas.js: varias
//             mallas con luz física, y el toro se anima con userData.update(t). La ficha también vale con kind 'banderilla'
//   scarab    (La Tumba del Faraón) sillar de arenisca con el escarabajo alado tallado: solo el bloque (bloqueEscarabajo.js)
//   surgery   glóbulo rojo con otro inclinado encima / fémur sobre una férula de aviso, con un tornillo de cirugía en el
//             eje / cápsula de medicina de dos colores, tumbada a lo largo del lado mayor
// - Lo que se ve es lo que choca: a la altura de la bola la seta mide su radio (como mucho, 4 cm de hueco); el aspa, su
//   largo y 2 · WALL_HALF de grueso (como mucho, 1,2 cm de hueco a cada lado); y el bloque, su planta (la barca lleva
//   las esquinas achaflanadas 4,5 cm). Lo que sobresale va por encima de la bola.
// - SIN HUECOS: las caras solo se ven por fuera. `lathe` cierra sola el salto entre dos tramos de distinto radio, y un
//   test mira cada pieza desde muchos ángulos: nunca se ve una cara por dentro.
// - UNA malla y UN material propio por obstáculo: cada uno se transparenta por separado cuando tapa la bola. La sombra
//   de contacto de la seta la pone quien la coloca.
// - El aspa lleva siempre dos colores de aviso (`warn`) a tramos simétricos, para leer el giro en todos los temas.
// - Sin rng: las irregularidades salen del índice. La calidad solo cambia las caras.

export const OBSTACLE_KINDS = ['mushroom', 'totem', 'buoy', 'ice', 'cactus', 'basalt', 'neon', 'stadium', 'casino', 'mine', 'rune', 'arcade', 'mansion', 'ship', 'prison', 'toro', 'surgery', 'scarab'];
export const OBSTACLE_CALLS = 1;
/**
 * Tope de triángulos por pieza. Antes, en todas las calidades: seta 2.740 (2.540 con lava), aspa 364 y bloque 24, en
 * 5, 4 y 2 mallas (sin la sombra de contacto de la seta). El total de cada hoyo baja siempre (lo fija un test).
 */
export const BUMPER_BUDGET = { low: 860, medium: 960, high: 1300 };
export const SPINNER_BUDGET = { low: 520, medium: 600, high: 760 };
export const MOVER_BUDGET = { low: 330, medium: 330, high: 330 };
/** Medidas de siempre (m). Los adornos pueden subir hasta SPINNER_TOP y MOVER_TOP. */
export const BUMPER_BASE_H = 0.3;
export const bumperHeight = (r) => BUMPER_BASE_H + r * 0.75;
export const SPINNER_H = 0.32;
export const SPINNER_LIFT = 0.02;
export const SPINNER_TOP = 0.84;
export const MOVER_H = 0.42;
export const MOVER_TOP = 0.52;

// la mansión sube más (por encima de la bola) y gasta más: son pocas piezas por hoyo
const MANSION_BUDGET = { bumper: BUMPER_BUDGET, spinner: { low: 1900, medium: 2900, high: 3300 }, mover: { low: 1200, medium: 1200, high: 1200 } };
const MANSION_GHOST_H = 1.05;
const PRISON_BUDGET = { bumper: BUMPER_BUDGET, spinner: { low: 900, medium: 1100, high: 1400 }, mover: { low: 900, medium: 900, high: 900 } };
const isVentas = (style) => style?.kind === 'toro' || style?.kind === 'banderilla';
const VENTAS_PIECES = { bumper: VENTAS_BUDGET.bolardo, spinner: VENTAS_BUDGET.banderilla, mover: VENTAS_BUDGET.toro };
// superficies lisas (glóbulos, hueso y cápsula): más caras que las piezas de caras planas
const SURGERY_BUDGET = { bumper: BUMPER_BUDGET, spinner: { low: 1000, medium: 1400, high: 1900 }, mover: { low: 520, medium: 520, high: 520 } };
/** Bloques de la familia prison: hasta dónde llegan (la vara del péndulo sigue desde ahí). */
export const PRISON_TOP = 1.2;
/** Basa del pilar: de aquí para arriba, el fuste es del modelo. */
export const PILLAR_BASE_H = 0.8;
/** Alto de la seta y del bloque de una familia (style = theme.decor.obstacles): también, hasta dónde tapan la bola. */
export const bumperTop = (style, r) => (style?.kind === 'mansion' ? BUMPER_BASE_H + r * 1.2 : style?.kind === 'prison' ? PILLAR_BASE_H : bumperHeight(r));
export const moverTop = (style) => (style?.kind === 'mansion' ? MANSION_GHOST_H : style?.kind === 'prison' ? PRISON_TOP : isVentas(style) ? TORO_TOP : style?.kind === 'scarab' ? BLOQUE_TOP : MOVER_TOP);
/** Tope de triángulos de una pieza ('bumper' | 'spinner' | 'mover') de una familia. */
export const obstacleBudget = (style, piece) => (style?.kind === 'mansion' ? MANSION_BUDGET : style?.kind === 'prison' ? PRISON_BUDGET : isVentas(style) ? VENTAS_PIECES : style?.kind === 'surgery' ? SURGERY_BUDGET : { bumper: BUMPER_BUDGET, spinner: SPINNER_BUDGET, mover: MOVER_BUDGET })[piece];

const TAU = Math.PI * 2;
const SIDES = { low: 16, medium: 20, high: 28 };
const HUB_SIDES = { low: 10, medium: 12, high: 16 };
const DOT_SIDES = { low: 6, medium: 7, high: 10 };
// caras del tubo de los flotadores: múltiplo de 4 (una arista toca el suelo y otra da el radio exacto)
const TUBE = 8;
const HUB_R = 0.26;

/** Número fijo entre 0 y 1 a partir de enteros (para irregularidades sin rng). */
const fixed = (a, b = 0) => {
  const v = Math.sin(a * 127.1 + b * 311.7 + 17.3) * 43758.5453;
  return v - Math.floor(v);
};
const paint = (hex, glow = 0) => ({ color: new THREE.Color(hex), glow });
const shade = (hex, k, glow = 0) => ({ color: new THREE.Color(hex).multiplyScalar(k), glow });
const blend = (a, b, k, glow = 0) => ({ color: new THREE.Color(a).lerp(new THREE.Color(b), k), glow });

// ---------- piezas ----------
// Todas siguen el mismo orden de vértices: la cara se ve por fuera.

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (v) => {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
};
/** Base (u, v) perpendicular a `n`, con u x v = n. */
const basis = (n) => {
  const u = unit(Math.abs(n[1]) > 0.9 ? cross([1, 0, 0], n) : cross([0, 1, 0], n));
  return [u, cross(n, u)];
};
const polar = (r, a, y) => [Math.cos(a) * r, y, Math.sin(a) * r];

/** Triángulo plano; el orden da la cara. Un color por vértice o uno para los tres. */
function tri(b, p, q, r, c0, c1 = c0, c2 = c0) {
  const n = unit(cross(sub(q, p), sub(r, p)));
  b.vertex(p, n, c0.color, c0.glow);
  b.vertex(q, n, c1.color, c1.glow);
  b.vertex(r, n, c2.color, c2.glow);
}
const quad = (b, p, q, r, s, c, d = c) => {
  tri(b, p, q, r, c, c, d);
  tri(b, p, r, s, c, d, d);
};

/**
 * Pieza torneada por tramos: segs = [[r0, y0, r1, y1, color0, color1 = color0], ...] siguiendo el contorno de abajo
 * arriba. Cada banda puede tener su color. Si un tramo no empieza donde acaba el anterior, el escalón se cierra solo.
 * mod(ángulo) deforma el radio; flat = caras planas.
 */
function lathe(b, sides, segs, { mod = () => 1, flat = false } = {}) {
  const closed = [];
  segs.forEach((seg, i) => {
    const prev = segs[i - 1];
    if (prev && Math.hypot(seg[0] - prev[2], seg[1] - prev[3]) > 1e-6) closed.push([prev[2], prev[3], seg[0], seg[1], prev[5] ?? prev[4], seg[4]]);
    closed.push(seg);
  });
  const at = (r, y, a) => polar(r * mod(a), a, y);
  for (const [r0, y0, r1, y1, c0, c1 = c0] of closed) {
    const wide = Math.max(r0, r1);
    const normal = (a) => unit(cross(sub(at(r1, y1, a), at(r0, y0, a)), sub(at(wide, 0, a + 0.02), at(wide, 0, a - 0.02))));
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * TAU, d = (((j + 1) % sides) / sides) * TAU;
      const p0 = at(r0, y0, a), p1 = at(r1, y1, a), q0 = at(r0, y0, d), q1 = at(r1, y1, d);
      const na = flat ? null : normal(a), nd = flat ? null : normal(d);
      const face = (p, q, r, np, nq, nr, cp, cq, cr) => {
        if (flat) {
          tri(b, p, q, r, cp, cq, cr);
          return;
        }
        b.vertex(p, np, cp.color, cp.glow);
        b.vertex(q, nq, cq.color, cq.glow);
        b.vertex(r, nr, cr.color, cr.glow);
      };
      if (r0 > 1e-6) face(p0, p1, q0, na, na, nd, c0, c1, c0);
      if (r1 > 1e-6) face(q0, p1, q1, nd, na, nd, c0, c1, c1);
    }
  }
}

/** Superficie torneada lisa: pts = [[r, y], ...] y un color por cara con color(lado, tramo). */
function smooth(b, sides, pts, color) {
  const normal = (k, a) => {
    const [r0, y0] = pts[Math.max(0, k - 1)], [r1, y1] = pts[Math.min(pts.length - 1, k + 1)];
    return unit([(y1 - y0) * Math.cos(a), r0 - r1, (y1 - y0) * Math.sin(a)]);
  };
  for (let k = 0; k + 1 < pts.length; k++) {
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * TAU, d = (((j + 1) % sides) / sides) * TAU, c = color(j, k);
      const put = (i, g) => b.vertex(polar(pts[i][0], g, pts[i][1]), normal(i, g), c.color, c.glow);
      if (pts[k][0] > 1e-6) {
        put(k, a);
        put(k + 1, a);
        put(k, d);
      }
      if (pts[k + 1][0] > 1e-6) {
        put(k, d);
        put(k + 1, a);
        put(k + 1, d);
      }
    }
  }
}

/** Contorno de media esfera aplastada para `smooth`: de (r, y0) a la punta (0, y1). */
const dome = (r, y0, y1, steps) =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = (Math.PI / 2) * (i / steps);
    return [i === steps ? 0 : r * Math.cos(a), y0 + (y1 - y0) * Math.sin(a)];
  });

/** Anillo hinchado alrededor del eje: radio R, tubo t, altura y. Color por sector con color(lado). */
function torus(b, R, t, y, sides, tube, color) {
  for (let j = 0; j < sides; j++) {
    const a = (j / sides) * TAU, d = (((j + 1) % sides) / sides) * TAU, c = color(j);
    const put = (g, m) => b.vertex(polar(R + t * Math.cos(m), g, y + t * Math.sin(m)), [Math.cos(g) * Math.cos(m), Math.sin(m), Math.sin(g) * Math.cos(m)], c.color, c.glow);
    for (let k = 0; k < tube; k++) {
      const p = (k / tube) * TAU, q = (((k + 1) % tube) / tube) * TAU;
      put(a, p);
      put(a, q);
      put(d, p);
      put(d, p);
      put(a, q);
      put(d, q);
    }
  }
}

/** Punta: pirámide de `sides` caras de la base a la punta. La base queda abierta: va clavada en otra pieza. */
function spike(b, base, tip, w, sides, c0, c1 = c0) {
  const [u, v] = basis(unit(sub(tip, base)));
  const at = (j) => add(add(base, u, Math.cos((j / sides) * TAU) * w), v, Math.sin((j / sides) * TAU) * w);
  for (let j = 0; j < sides; j++) tri(b, at(j), at((j + 1) % sides), tip, c0, c0, c1);
}
/** Gema cerrada: dos puntas opuestas con la misma cintura. */
function gem(b, c, w, up, down, sides, top, low = top) {
  const at = (j) => add(c, polar(w, (j / sides) * TAU, 0));
  for (let j = 0; j < sides; j++) {
    const p = at(j), q = at((j + 1) % sides);
    tri(b, p, add(c, [0, up, 0]), q, low, top, low);
    tri(b, p, q, add(c, [0, -down, 0]), low);
  }
}

/** Cuerda o palo de tres caras que sigue los puntos sin abrirse en las curvas, con las dos puntas cerradas. */
function cord(b, pts, radius, color) {
  // referencia fija, lejos de la dirección general: los anillos no se retuercen entre punto y punto
  const whole = unit(sub(pts[pts.length - 1], pts[0]));
  const ref = Math.abs(whole[1]) < 0.7 ? [0, 1, 0] : Math.abs(whole[0]) < 0.6 ? [1, 0, 0] : [0, 0, 1];
  const rings = pts.map((p, i) => {
    const t = unit(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
    const u = unit(cross(ref, t)), v = cross(t, u);
    return [0, 1, 2].map((k) => add(add(p, u, Math.cos((k / 3) * TAU) * radius), v, Math.sin((k / 3) * TAU) * radius));
  });
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let k = 0; k < 3; k++) quad(b, rings[i][(k + 1) % 3], rings[i + 1][(k + 1) % 3], rings[i + 1][k], rings[i][k], color);
  }
  const first = rings[0], last = rings[rings.length - 1];
  tri(b, first[0], first[2], first[1], color);
  tri(b, last[0], last[1], last[2], color);
}

/** Lunar algo abombado, apoyado en el punto `c` de una superficie de normal `n`. */
function dot(b, c, n, radius, sides, color, rise = 0.008, bulge = 0.15) {
  const nn = unit(n), [u, v] = basis(nn);
  const rim = (k) => add(add(add(c, nn, rise), u, Math.cos(k) * radius), v, Math.sin(k) * radius);
  for (let j = 0; j < sides; j++) tri(b, add(c, nn, rise + radius * bulge), rim((j / sides) * TAU), rim((((j + 1) % sides) / sides) * TAU), color);
}

/** Tira plana de p a q sobre una cara de normal `n` (los puntos ya vienen despegados de la cara). */
function strip(b, p, q, n, half, c, d = c) {
  const s = unit(cross(n, sub(q, p))).map((x) => x * half);
  quad(b, sub(p, s), sub(q, s), add(q, s), add(p, s), c, d);
}

/** Caja sin cara de abajo: [x0, x1], [y0, y1], [z0, z1]. */
function box(b, [x0, x1], [y0, y1], [z0, z1], side, top = side) {
  quad(b, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], side);
  quad(b, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], side);
  quad(b, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], side);
  quad(b, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], side);
  quad(b, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top);
}

/** Bloque con la arista de arriba en chaflán, de planta w x d. `foot` = color del pie. */
function block(b, w, h, d, ch, foot, side, top) {
  const x = w / 2, z = d / 2, y = h - ch;
  const low = [[-x, 0, z], [x, 0, z], [x, 0, -z], [-x, 0, -z]], mid = low.map(([a, , c]) => [a, y, c]);
  const up = [[-x + ch, h, z - ch], [x - ch, h, z - ch], [x - ch, h, -z + ch], [-x + ch, h, -z + ch]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    quad(b, low[i], low[j], mid[j], mid[i], foot, side);
    quad(b, mid[i], mid[j], up[j], up[i], side, top);
  }
  quad(b, up[0], up[1], up[2], up[3], top);
}

/** Los cuatro lados de una planta w x d: punto de inicio (a y = 0), dirección a lo largo, normal hacia fuera y largo. */
const faces = (w, d) => [
  { o: [-w / 2, 0, d / 2], u: [1, 0, 0], n: [0, 0, 1], len: w },
  { o: [w / 2, 0, d / 2], u: [0, 0, -1], n: [1, 0, 0], len: d },
  { o: [w / 2, 0, -d / 2], u: [-1, 0, 0], n: [0, 0, -1], len: w },
  { o: [-w / 2, 0, -d / 2], u: [0, 0, 1], n: [-1, 0, 0], len: d },
];
/** Punto de un lado: `s` metros a lo largo, altura y, despegado `out` metros. */
const onFace = (f, s, y, out = 0.002) => add(add(add(f.o, f.u, s), [0, y, 0]), f.n, out);

/** Trozo de barra a lo largo de x, con chaflán arriba. caps = tapas [izquierda, derecha]. */
function log(b, x0, x1, { half = WALL_HALF, y0 = SPINNER_LIFT, y1 = SPINNER_LIFT + SPINNER_H, ch = 0.05, caps = [true, true] }, side, top = side) {
  const ring = [[y0, half], [y1 - ch, half], [y1, half - ch], [y1, ch - half], [y1 - ch, -half], [y0, -half]];
  for (let k = 0; k + 1 < ring.length; k++) {
    const [ya, za] = ring[k], [yb, zb] = ring[k + 1];
    quad(b, [x0, ya, za], [x1, ya, za], [x1, yb, zb], [x0, yb, zb], k === 0 || k === 4 ? side : top);
  }
  for (let k = 1; k + 1 < ring.length; k++) {
    const [p, q, r] = [ring[0], ring[k], ring[k + 1]];
    if (caps[1]) tri(b, [x1, ...p], [x1, ...r], [x1, ...q], side);
    if (caps[0]) tri(b, [x0, ...p], [x0, ...q], [x0, ...r], side);
  }
}
/**
 * Barra de aviso: tramos simétricos de dos colores. Con `inset` queda algo por dentro de la zona de choque y más corta,
 * para que los refuerzos (`band`, o los que ponga la familia) la envuelvan y den el tamaño exacto sin parpadear.
 */
function warnBar(b, len, s, { ch = 0.05, band = null, inset = 0, half: H = WALL_HALF, y0 = SPINNER_LIFT, top = SPINNER_LIFT + SPINNER_H } = {}) {
  const count = Math.max(3, Math.min(9, 2 * Math.round(len / 0.7) + 1));
  const colors = s.warn.map((c, i) => [shade(c, 0.85, i ? 0 : s.warnGlow), paint(c, i ? 0 : s.warnGlow)]);
  const body = len - (inset ? 0.02 : 0), half = H - inset, y1 = top - inset;
  for (let i = 0; i < count; i++) {
    log(b, -body / 2 + (body * i) / count, -body / 2 + (body * (i + 1)) / count, { half, y0, y1, ch, caps: [i === 0, i === count - 1] }, ...colors[i % 2]);
  }
  if (band === null) return;
  for (const side of [-1, 1]) {
    for (const [a, c] of [[len / 2 - 0.07, len / 2], [HUB_R + 0.02, HUB_R + 0.07]]) log(b, Math.min(side * a, side * c), Math.max(side * a, side * c), { ch }, shade(band, 0.8), paint(band));
  }
}

// ---------- futbolista del Madrid (familia stadium) ----------
// Figura de bloques con la equipación blanca (camiseta, pantalón y medias), botas negras y, en el pecho y en la espalda,
// el escudo del juego (el negro y oro del logo: escudo, corona y balón). Es de frente a +z, sin brazos, como los
// muñecos de un futbolín. Altura total PLAYER_H; la planta es la que se le da (la de choque).
const PLAYER_H = 0.5;
const KIT = { boots: 0.045, socks: 0.17, shorts: 0.26, torso: 0.4 };

/** Polígono convexo plano (CCW visto desde +z) en el plano z, mirando a `dir` (+1 delante, -1 detrás): abanico de n - 2 triángulos. */
function plate(b, pts, z, dir, color) {
  const at = (p) => [p[0], p[1], z];
  for (let i = 1; i + 1 < pts.length; i++) {
    if (dir > 0) tri(b, at(pts[0]), at(pts[i]), at(pts[i + 1]), color);
    else tri(b, at(pts[0]), at(pts[i + 1]), at(pts[i]), color);
  }
}
/** Escudo del logo: contorno oro, fondo negro, balón blanco y corona oro. (cx, cy) = centro; r = medio ancho. */
function crest(b, cx, cy, r, z, dir, s) {
  const gold = paint(s.colors[2] ?? 0xf2c94c, s.glow), ink = paint(s.colors[1] ?? 0x14161c), ball = paint(0xffffff, s.glow);
  const shield = (k) => [[cx - r * k, cy + r * 1.05 * k], [cx - r * k, cy - r * 0.1 * k], [cx, cy - r * 1.15 * k], [cx + r * k, cy - r * 0.1 * k], [cx + r * k, cy + r * 1.05 * k]];
  plate(b, shield(1), z, dir, gold);
  plate(b, shield(0.78), z + dir * 0.0015, dir, ink);
  plate(b, [[cx - r * 0.3, cy - r * 0.05], [cx + r * 0.3, cy - r * 0.05], [cx + r * 0.3, cy + r * 0.55], [cx - r * 0.3, cy + r * 0.55]], z + dir * 0.003, dir, ball);
  plate(b, [[cx - r * 0.55, cy + r * 1.05], [cx + r * 0.55, cy + r * 1.05], [cx, cy + r * 1.75]], z + dir * 0.0015, dir, gold);
}
/**
 * Un jugador entre x0 y x1 y z0 y z1 (planta de choque), con los pies en y0. `i` varía el pelo.
 * Medias y botas ocupan toda la planta (es lo que toca la bola); camiseta y cabeza van algo por dentro.
 */
function footballer(b, [x0, x1], [z0, z1], y0, i, s) {
  const white = paint(s.body), sock = shade(s.body, 0.94), boot = paint(s.colors[1] ?? 0x14161c), blue = paint(s.colors[0] ?? 0x1f4fd0, s.glow * 0.5);
  const skin = paint([0xe8b890, 0xc98e63, 0xf1c9a5, 0x9a6a46][i % 4]);
  const hair = paint([0x14161c, 0x5a3a22, 0xd9b44a, 0x2b1b12][(i * 3 + 1) % 4]);
  const cx = (x0 + x1) / 2, w = x1 - x0, d = z1 - z0, y = (k) => y0 + k;
  box(b, [x0, x1], [y(0), y(KIT.boots)], [z0, z1], boot);
  box(b, [x0, x1], [y(KIT.boots), y(KIT.socks)], [z0, z1], sock);
  // pantalón: algo por dentro, con la franja del lado en azul
  const e = 0.006;
  box(b, [x0 + e, x1 - e], [y(KIT.socks), y(KIT.shorts)], [z0 + e, z1 - e], white, white);
  // camiseta: cuerpo, cuello oro y escudo delante y detrás
  const ti = Math.min(0.03, w * 0.1), tz = Math.min(0.03, d * 0.12);
  box(b, [x0 + ti, x1 - ti], [y(KIT.shorts), y(KIT.torso)], [z0 + tz, z1 - tz], white, white);
  const zf = z1 - tz + 0.0015, zb = z0 + tz - 0.0015, cy = y(KIT.shorts) + 0.065, r = Math.min(0.038, (w - 2 * ti) * 0.28);
  crest(b, cx, cy, r, zf, 1, s);
  crest(b, cx, cy, r, zb, -1, s);
  // franja azul en la cintura, delante y detrás
  for (const [z, dir] of [[zf, 1], [zb, -1]]) plate(b, [[x0 + ti, y(KIT.shorts)], [x1 - ti, y(KIT.shorts)], [x1 - ti, y(KIT.shorts) + 0.016], [x0 + ti, y(KIT.shorts) + 0.016]], z, dir, blue);
  // cabeza: cuello, cara y pelo (la tapa de arriba)
  const hw = Math.min(0.09, w * 0.26), hz = Math.min(0.08, d / 2 - tz - 0.01);
  box(b, [cx - hw, cx + hw], [y(KIT.torso), y(PLAYER_H)], [-hz + (z0 + z1) / 2, hz + (z0 + z1) / 2], skin, hair);
}
/** Fila de jugadores a lo largo de x (n = 1 a 4), de planta w x d, pies en y0. */
function footballRow(b, w, d, y0, s) {
  const n = Math.max(1, Math.min(4, Math.round(w / 0.34))), pw = w / n;
  for (let i = 0; i < n; i++) footballer(b, [-w / 2 + i * pw, -w / 2 + (i + 1) * pw], [-d / 2, d / 2], y0, i, s);
}

// ---------- balón de fútbol (familia stadium) ----------

/** Icosaedro unidad: 12 vértices y 20 caras (cada vértice será un pentágono del balón). */
const ICO = (() => {
  const t = (1 + Math.sqrt(5)) / 2;
  const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(unit);
  const faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  return { v, faces };
})();

/**
 * Balón de fútbol de radio R con el centro en (0, cy, 0), recortado en y = 0 (apoya en el césped). Cada cara del
 * icosaedro se parte en N x N (N múltiplo de 3): los triángulos del tercio de cada vértice forman los 12 pentágonos
 * (color `patch`) y el resto los 20 hexágonos (color `leather`): un balón clásico exacto. `turn` gira el balón.
 */
function football(b, R, cy, N, turn, leather, patch, seam) {
  const ct = Math.cos(turn), st = Math.sin(turn), ct2 = Math.cos(turn * 0.7 + 0.4), st2 = Math.sin(turn * 0.7 + 0.4);
  const rot = ([x, y, z]) => {
    const x1 = x * ct - z * st, z1 = x * st + z * ct;
    return [x1, y * ct2 - z1 * st2, y * st2 + z1 * ct2];
  };
  const v = ICO.v.map(rot);
  const at = (p) => [p[0] * R, p[1] * R + cy, p[2] * R];
  const put = (poly, c) => {
    // recorte con el plano y = 0 (Sutherland-Hodgman) y abanico; se saltan las astillas sin área
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      if (p[1] >= 0) out.push(p);
      if ((p[1] >= 0) !== (q[1] >= 0)) {
        const k = p[1] / (p[1] - q[1]);
        out.push([p[0] + (q[0] - p[0]) * k, 0, p[2] + (q[2] - p[2]) * k]);
      }
    }
    for (let i = 1; i + 1 < out.length; i++) {
      const [p, q, r] = [out[0], out[i], out[i + 1]];
      const n = cross(sub(q, p), sub(r, p));
      if (Math.hypot(...n) < 1e-7) continue;
      const nrm = (w) => unit([w[0], w[1] - cy, w[2]]);
      b.vertex(p, nrm(p), c.color, c.glow);
      b.vertex(q, nrm(q), c.color, c.glow);
      b.vertex(r, nrm(r), c.color, c.glow);
    }
  };
  for (const [ia, ib, ic] of ICO.faces) {
    const A = v[ia], B = v[ib], C = v[ic];
    const pt = (i, j) => {
      const k = N - i - j;
      return at(unit([(A[0] * k + B[0] * i + C[0] * j) / N, (A[1] * k + B[1] * i + C[1] * j) / N, (A[2] * k + B[2] * i + C[2] * j) / N]));
    };
    // color por el centro del triángulo en baricéntricas: cerca de un vértice (más de 2/3), pentágono
    const color = (bi, bj) => {
      const bk = 1 - bi - bj, top = Math.max(bi, bj, bk);
      if (top > 2 / 3) return patch;
      return top > 2 / 3 - 0.75 / N && seam ? seam : leather;
    };
    for (let i = 0; i < N; i++) {
      for (let j = 0; j + i < N; j++) {
        put([pt(i, j), pt(i + 1, j), pt(i, j + 1)], color((i + 1 / 3) / N, (j + 1 / 3) / N));
        if (i + j + 1 < N) put([pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)], color((i + 2 / 3) / N, (j + 2 / 3) / N));
      }
    }
  }
}
const BALL_N = { low: 3, medium: 6, high: 6 };

// ---------- casino: fichas de póker, rastrillo de crupier y dados ----------

/**
 * Polígono convexo (en orden) con una normal por vértice; se parte en abanico y cada triángulo se da la vuelta si hace
 * falta para mirar hacia `out`. Los triángulos sin área (puntos que coinciden) se saltan.
 */
function facet(b, pts, nrm, cols, out) {
  for (let i = 1; i + 1 < pts.length; i++) {
    let o = [0, i, i + 1];
    const f = cross(sub(pts[o[1]], pts[o[0]]), sub(pts[o[2]], pts[o[0]]));
    if (Math.hypot(...f) < 1e-9) continue;
    if (f[0] * out[0] + f[1] * out[1] + f[2] * out[2] < 0) o = [0, i + 1, i];
    for (const k of o) b.vertex(pts[k], nrm[k], cols[k].color, cols[k].glow);
  }
}
const same = (v, n = 4) => Array.from({ length: n }, () => v);

/** Lados de una ficha según la calidad: caras, si lleva muescas (el canto de las rayas, metido) y su bisel arriba (m). */
const CHIP = { low: { sides: 18, notch: false }, medium: { sides: 18, notch: true }, high: { sides: 24, notch: true } };
const CHIP_BEVEL = 0.012;
const CHIP_NOTCH = 0.975; // radio del canto en las rayas (muescas)
const CHIP_TOP = 0.965; // radio del borde de arriba (bisel)

/**
 * Ficha de póker de radio R, de y0 a y1, centrada en (cx, cz) y girada `rot`. Canto con rayas (una de cada tres caras,
 * metidas como muescas en Medio y Alto) y cara de arriba: corona con las rayas y, si `full`, filete a trazos y centro
 * algo más claro (las de abajo, tapadas por la de encima, solo llevan la corona: el resto no se ve).
 */
function chip(b, { cx, cz, y0, y1, R, rot, L, color, stripe, label, full }) {
  const { sides: n, notch } = CHIP[L];
  const spot = (j) => j % 3 === 0;
  const rad = (j) => R * (notch && spot(j) ? CHIP_NOTCH : 1);
  const ang = (j) => rot + (j / n) * TAU;
  const at = (r, a, y) => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
  const yb = y1 - CHIP_BEVEL;
  const body = (j) => (spot(j) ? stripe : color);
  const low = (c) => ({ color: c.color.clone().multiplyScalar(0.72), glow: c.glow });
  for (let j = 0; j < n; j++) {
    const a = ang(j), d = ang(j + 1), r = rad(j), m = (a + d) / 2, c = body(j);
    const na = [Math.cos(a), 0, Math.sin(a)], nd = [Math.cos(d), 0, Math.sin(d)], out = [Math.cos(m), 0, Math.sin(m)];
    // canto (recto) y bisel de arriba
    facet(b, [at(r, a, y0), at(r, d, y0), at(r, d, yb), at(r, a, yb)], [na, nd, nd, na], [low(c), low(c), c, c], out);
    const ua = unit([Math.cos(a), 1.4, Math.sin(a)]), ud = unit([Math.cos(d), 1.4, Math.sin(d)]);
    facet(b, [at(r, a, yb), at(r, d, yb), at(r * CHIP_TOP, d, y1), at(r * CHIP_TOP, a, y1)], [na, nd, ud, ua], same(c), unit([out[0], 1.4, out[2]]));
    // corona de arriba (con las rayas)
    const up = [0, 1, 0];
    facet(b, [at(r * CHIP_TOP, a, y1), at(r * CHIP_TOP, d, y1), at(R * 0.74, d, y1), at(R * 0.74, a, y1)], same(up), same(c), up);
    if (full) {
      // filete a trazos y centro (la etiqueta de la ficha)
      const dash = j % 2 ? stripe : label;
      facet(b, [at(R * 0.74, a, y1), at(R * 0.74, d, y1), at(R * 0.68, d, y1), at(R * 0.68, a, y1)], same(up), same(dash), up);
      facet(b, [at(R * 0.68, a, y1), at(R * 0.68, d, y1), [cx, y1, cz]], same(up, 3), same(label, 3), up);
    }
    // muesca: pared entre una cara metida y su vecina (de abajo al borde de arriba)
    const r2 = rad(j + 1);
    if (Math.abs(r - r2) > 1e-9) {
      const tan = [-Math.sin(d), 0, Math.cos(d)], dir = r2 < r ? tan : tan.map((v) => -v);
      const wall = shade(stripe.color.getHex(), 0.6, stripe.glow);
      facet(b, [at(r, d, y0), at(r2, d, y0), at(r2, d, yb), at(r, d, yb)], same(dir), same(wall), dir);
      facet(b, [at(r, d, yb), at(r2, d, yb), at(r2 * CHIP_TOP, d, y1), at(r * CHIP_TOP, d, y1)], same(dir), same(wall), dir);
    }
  }
}

// ---------- mina: roca, balancín y vagoneta (familia mine) ----------

/** Remache: pirámide baja apoyada en `c`, con la cara hacia `n`. */
const rivet = (b, c, n, radius, color) => dot(b, c, n, radius, 5, color, 0.0005, 0.55);
/** Viga recta de p a q, de sección cuadrada (medio lado `h`), cerrada por las dos puntas. */
function girder(b, p, q, h, color, end = color) {
  const t = unit(sub(q, p)), [u, v] = basis(t);
  const ring = (o) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => add(add(o, u, i * h), v, j * h));
  const A = ring(p), B = ring(q);
  for (let k = 0; k < 4; k++) quad(b, A[k], A[(k + 1) % 4], B[(k + 1) % 4], B[k], color);
  quad(b, B[0], B[1], B[2], B[3], end);
  quad(b, A[3], A[2], A[1], A[0], end);
}
/** Rueda de vagoneta en una cara: llanta y buje de hierro, con cuatro radios. */
function wheel(b, f, s, R) {
  const c = onFace(f, s, R, 0), up = [0, 1, 0];
  dot(b, c, f.n, R, 12, shade(MINE_IRON, 0.62), 0.004, 0);
  dot(b, c, f.n, R * 0.74, 12, shade(MINE_IRON, 0.28), 0.006, 0);
  for (const [a, e] of [[1, 0], [0, 1]]) {
    const d = add(f.u.map((x) => x * a * R * 0.72), up, e * R * 0.72), o = add(c, f.n, 0.0075 + e * 0.0005);
    strip(b, sub(o, d), add(o, d), f.n, R * 0.1, shade(MINE_IRON, 0.8));
  }
  dot(b, c, f.n, R * 0.28, 6, paint(0x9aa0a8), 0.0085, 0.12);
}
const MINE_IRON = 0x6c737e;

/** Fichas de la pila. */
const CHIP_COUNT = 5;

/** Raya y centro de una ficha de color `hex`: rayas marfil (en la blanca, del primer color), centro algo más claro. */
function chipPaint(s, hex) {
  const light = new THREE.Color(hex);
  const pale = 0.2126 * light.r + 0.7152 * light.g + 0.0722 * light.b > 0.5;
  const stripeHex = pale ? s.colors[0] : s.body;
  return {
    color: paint(hex, s.glow * 0.3),
    stripe: paint(stripeHex, s.glow * 0.6),
    label: pale ? blend(hex, 0xffffff, 0.35, s.glow * 0.3) : blend(hex, s.body, 0.22, s.glow * 0.3),
  };
}

/**
 * Dado de casino: caja de esquinas redondeadas (cada vértice de una rejilla en la caja se lleva a la caja interior más
 * `rad` en la dirección que sale de ella: radio por eje, rx = rz en los cantos verticales y ry en los de arriba). Sin
 * cara de abajo. Puntos blancos en la cara de arriba y los lados (`faces`: [cara, valor], hasta que no quepan).
 */
const PIPS = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]],
};
function die(b, { cx, cz, ex, ez, h, rh, rv, body, edge, side, pip, faces, pipSides }) {
  const lo = [cx - ex + rh, 0, cz - ez + rh], hi = [cx + ex - rh, h - rv, cz + ez - rh], rr = [rh, rv, rh];
  const map = (v) => {
    const inner = v.map((x, k) => Math.min(hi[k], Math.max(lo[k], x)));
    const e = v.map((x, k) => (x - inner[k]) / rr[k]);
    const l = Math.hypot(...e);
    if (l < 1e-9) return { p: v, n: null, round: 0 };
    const n = e.map((x) => x / l);
    // normal de la superficie del elipsoide de la esquina
    const nn = unit(n.map((x, k) => x / rr[k]));
    const axis = Math.max(...nn.map(Math.abs));
    return { p: inner.map((x, k) => x + n[k] * rr[k]), n: nn, round: 1 - axis };
  };
  const xs = [cx - ex, cx - ex + rh, cx + ex - rh, cx + ex], zs = [cz - ez, cz - ez + rh, cz + ez - rh, cz + ez], ys = [0, h - rv, h];
  const color = (m, fallback) => (m.round > 0.05 ? edge : fallback);
  const grid = (us, vs, put, out, fallback) => {
    for (let i = 0; i + 1 < us.length; i++) {
      for (let j = 0; j + 1 < vs.length; j++) {
        const q = [put(us[i], vs[j]), put(us[i + 1], vs[j]), put(us[i + 1], vs[j + 1]), put(us[i], vs[j + 1])].map(map);
        facet(b, q.map((m) => m.p), q.map((m) => m.n ?? out), q.map((m) => color(m, fallback)), out);
      }
    }
  };
  grid(xs, zs, (x, z) => [x, h, z], [0, 1, 0], body);
  grid(xs, ys, (x, y) => [x, y, cz + ez], [0, 0, 1], side);
  grid(xs, ys, (x, y) => [x, y, cz - ez], [0, 0, -1], side);
  grid(zs, ys, (z, y) => [cx + ex, y, z], [1, 0, 0], side);
  grid(zs, ys, (z, y) => [cx - ex, y, z], [-1, 0, 0], side);
  // puntos: en la parte plana de cada cara
  const lift = 0.0025;
  for (const [face, value] of faces) {
    const flatU = (face === 'x+' || face === 'x-' ? ez : ex) - rh, flatV = face === 'top' ? ez - rh : (h - rv) / 2;
    const g = Math.min(flatU, flatV) * 0.62, pr = Math.min(flatU, flatV) * 0.24;
    for (const [u, v] of PIPS[value]) {
      let c, n;
      if (face === 'top') (c = [cx + u * g, h, cz + v * g]), (n = [0, 1, 0]);
      else if (face === 'z+') (c = [cx + u * g, (h - rv) / 2 + v * g, cz + ez]), (n = [0, 0, 1]);
      else if (face === 'z-') (c = [cx - u * g, (h - rv) / 2 + v * g, cz - ez]), (n = [0, 0, -1]);
      else if (face === 'x+') (c = [cx + ex, (h - rv) / 2 + v * g, cz - u * g]), (n = [1, 0, 0]);
      else (c = [cx - ex, (h - rv) / 2 + v * g, cz + u * g]), (n = [-1, 0, 0]);
      dot(b, c, n, pr, pipSides, pip, lift, 0);
    }
  }
}
/** Caras de un dado: [arriba, delante (+z), derecha (+x)] con caras opuestas que suman 7. */
const DIE_SETS = [[5, 3, 1], [6, 2, 4], [3, 1, 5], [4, 5, 6], [2, 6, 3], [1, 2, 3]];
const MOVER_DIE = { single: { rh: 0.055, rv: 0.06, pipSides: 8 }, row: { rh: 0.016, rv: 0.032, pipSides: 6 } };

/** Punta redondeada del rastrillo: de x0 a la punta x1, esquinas en planta de radio c y canto de arriba en chaflán ch. */
function rakeTip(b, x0, x1, c, ch, steps, side, top, sign) {
  const y0 = SPINNER_LIFT, y1 = SPINNER_LIFT + SPINNER_H, w = WALL_HALF;
  // contorno en planta (x, z) con su normal hacia fuera, de z = +w a z = -w por la punta
  const outline = [[x0, w, 0, 1]];
  for (let k = 0; k <= steps; k++) {
    const a = Math.PI / 2 - ((Math.PI / 2) * k) / steps;
    outline.push([x1 - c + Math.cos(a) * c, w - c + Math.sin(a) * c, Math.cos(a), Math.sin(a)]);
  }
  for (let k = 0; k <= steps; k++) {
    const a = -((Math.PI / 2) * k) / steps;
    outline.push([x1 - c + Math.cos(a) * c, -w + c + Math.sin(a) * c, Math.cos(a), Math.sin(a)]);
  }
  outline.push([x0, -w, 0, -1]);
  const X = (x) => sign * x;
  const P = (o, y, inset = 0) => [X(o[0] - o[2] * inset), y, o[1] - o[3] * inset];
  for (let i = 0; i + 1 < outline.length; i++) {
    const p = outline[i], q = outline[i + 1];
    const out = [X((p[2] + q[2]) / 2), 0, (p[3] + q[3]) / 2];
    const np = [X(p[2]), 0, p[3]], nq = [X(q[2]), 0, q[3]];
    facet(b, [P(p, y0), P(q, y0), P(q, y1 - ch), P(p, y1 - ch)], [np, nq, nq, np], [shade(side, 0.8), shade(side, 0.8), paint(side), paint(side)], out);
    const up = (n) => unit([n[0], 1, n[2]]);
    facet(b, [P(p, y1 - ch), P(q, y1 - ch), P(q, y1, ch), P(p, y1, ch)], [up(np), up(nq), up(nq), up(np)], same(paint(top)), up(out));
  }
  const ring = outline.map((o) => P(o, y1, ch));
  const mid = [ring.reduce((s, p) => s + p[0], 0) / ring.length, y1, 0];
  for (let i = 0; i + 1 < ring.length; i++) facet(b, [mid, ring[i], ring[i + 1]], same([0, 1, 0], 3), same(paint(top), 3), [0, 1, 0]);
  facet(b, [mid, ring[ring.length - 1], ring[0]], same([0, 1, 0], 3), same(paint(top), 3), [0, 1, 0]);
}

// ---------- mansión: velas y fantasma (familia mansion) ----------

/** Punto girado `a` rad en planta. */
const spun = ([x, y, z], a) => [x * Math.cos(a) + z * Math.sin(a), y, z * Math.cos(a) - x * Math.sin(a)];
const PETALS = [0xff5f7e, 0xffffff, 0xffd34f, 0xb98cff, 0x6fb7ff, 0xff9a4d, 0xff8fd0];
/** Cuña cerrada de cuatro caras: `top` (tres puntos) y la punta de abajo; colores de la cara de arriba (uno por punto) y de los costados. */
function wedge(b, [p, q, r], low, [cp, cq, cr], side) {
  const mid = [0, 1, 2].map((k) => (p[k] + q[k] + r[k] + low[k]) / 4);
  const face = (u, v, w, c0, c1, c2) => {
    const n = cross(sub(v, u), sub(w, u)), out = sub(u, mid);
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0) tri(b, u, v, w, c0, c1, c2);
    else tri(b, u, w, v, c0, c2, c1);
  };
  face(p, q, r, cp, cq, cr);
  face(p, q, low, side, side, side);
  face(q, r, low, side, side, side);
  face(r, p, low, side, side, side);
}
/** Flor de cinco pétalos en `at`, algo abierta hacia arriba e inclinada `tilt` [x, z]. Piezas cerradas: no se ve por dentro. */
function flower(b, [x, y, z], size, a0, tilt, hex) {
  const petal = paint(hex, 0.22), base = shade(hex, 0.62, 0.14), heart = paint(hex === 0xffd34f ? 0xb5602a : 0xffe27a, 0.3);
  const P = (R, a, h) => { const c = Math.cos(a) * R, s = Math.sin(a) * R; return [x + c, y + h + c * tilt[0] + s * tilt[1], z + s]; };
  for (let k = 0; k < 5; k++) {
    const a = a0 + (k / 5) * TAU;
    wedge(b, [P(0, 0, 0), P(size, a - 0.52, size * 0.28), P(size, a + 0.52, size * 0.28)], P(size * 0.3, a, -size * 0.12), [base, petal, petal], base);
  }
  const h = size * 0.2;
  wedge(b, [0, 1, 2].map((k) => P(size * 0.34, a0 + (k * TAU) / 3, h)), P(0, 0, -size * 0.05), [heart, heart, heart], heart);
}
/** Flores de una tumba: un ramo redondo delante de cada cara y flores sueltas por la tierra. Cada tumba, las suyas. */
function graveFlowers(b, r, kerb, turn, L, index) {
  const pick = (k) => PETALS[Math.floor(fixed(index * 13 + k, 41) * PETALS.length) % PETALS.length];
  for (const g of [1, -1]) {
    const [cx, , cz] = spun([0, 0, g * r * 0.55], turn), R = r * 0.27, around = L === 'low' ? 5 : 6, n = g > 0 ? 0 : 20;
    // hojas en corona y, encima, flores en cúpula
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU + index, leaf = blend(0x3f8a4c, 0x7cc060, fixed(k, index + n), 0.08);
      const at = (d, w, y) => { const p = polar(d, a + w, y); return [cx + p[0], p[1], cz + p[2]]; };
      const dim = shade(0x3f8a4c, 0.7);
      wedge(b, [at(R * 0.5, 0.45, kerb + 0.03), at(R * 1.25, 0, kerb + 0.028), at(R * 0.5, -0.45, kerb + 0.03)], at(R * 0.6, 0, kerb + 0.004), [dim, leaf, dim], dim);
    }
    const main = pick(n), other = pick(n + 1);
    flower(b, [cx, kerb + 0.075, cz], R * 0.5, index, [0, 0], pick(n + 2));
    for (let k = 0; k < around; k++) {
      const a = (k / around) * TAU + index * 0.7, c = Math.cos(a), s = Math.sin(a);
      flower(b, [cx + c * R * 0.68, kerb + 0.05, cz + s * R * 0.68], R * 0.42, a, [-c * 0.5, -s * 0.5], k % 2 ? main : other);
    }
    // sueltas, a los lados del ramo
    for (let k = 0; k < (L === 'low' ? 2 : 3); k++) {
      const side = k % 2 ? 1 : -1, x = side * r * (0.42 + 0.22 * fixed(k, index + n)), z = g * r * (0.3 + 0.24 * fixed(k + 5, index + n));
      const [fx, , fz] = spun([x, 0, z], turn);
      flower(b, [fx, kerb + 0.014, fz], r * (0.085 + 0.035 * fixed(k, n + 3)), k + index, [0.25 * side, -0.2 * g], pick(n + 5 + k));
    }
  }
}
/** Lo que dibuje `draw`, movido a (x, y, z). */
function moved(b, x, y, z, draw) {
  const from = b.pos.length;
  draw();
  for (let i = from; i < b.pos.length; i += 3) {
    b.pos[i] += x;
    b.pos[i + 1] += y;
    b.pos[i + 2] += z;
  }
}
const WAX = 0xf0e4c8;
/** Vela encendida con el pie en `at`: copa de latón (dish = su radio; 0, sin ella), cera de radio r y alto h, y llama. */
function candle(b, at, r, h, sides, { dish = 0, brass = 0xe0a944 } = {}) {
  moved(b, ...at, () => {
    if (dish) lathe(b, sides, [[dish * 0.35, 0, dish, 0.035, shade(brass, 0.55), paint(brass, 0.25)], [dish, 0.035, r, 0.022, shade(brass, 0.7)]]);
    lathe(b, sides, [[r, dish ? 0.022 : 0, r * 0.92, h, shade(WAX, 0.7, 0.1), paint(WAX, 0.45)], [r * 0.92, h, 0, h - 0.004, paint(0xffd890, 0.8)]]);
    gem(b, [0, h + 0.034, 0], r * 0.75, r * 2.3, 0.038, 5, paint(0xff9a2e, 1), paint(0xffe9a8, 1.1));
  });
}
/** Varilla que sigue una curva plana de normal `ref`; closed = aro. Sin tapas: las puntas van clavadas en otra pieza. */
function rail(b, pts, radius, ref, color, { sides = 4, closed = false } = {}) {
  const n = pts.length, at = (i) => pts[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
  const rings = pts.map((p, i) => {
    const t = unit(sub(at(i + 1), at(i - 1))), u = unit(cross(ref, t)), v = cross(t, u);
    return Array.from({ length: sides }, (_, k) => add(add(p, u, Math.cos(((k + 0.5) / sides) * TAU) * radius), v, Math.sin(((k + 0.5) / sides) * TAU) * radius));
  });
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const A = rings[i], B = rings[(i + 1) % n];
    for (let k = 0; k < sides; k++) quad(b, A[(k + 1) % sides], B[(k + 1) % sides], B[k], A[k], color);
  }
  if (closed) return;
  for (let k = 1; k + 1 < sides; k++) {
    tri(b, rings[0][0], rings[0][k + 1], rings[0][k], color);
    tri(b, rings[n - 1][0], rings[n - 1][k], rings[n - 1][k + 1], color);
  }
}

/**
 * Perfil de la sábana: [altura (0..1 del alto), tamaño, cuánto tiene de óvalo]. Con óvalo 0 el contorno es la planta de
 * choque; con 1, un óvalo de medios lados RX x RZ (hombros y cabeza).
 */
const SHEET = [[0, 1, 0], [0.17, 1, 0], [0.31, 0.95, 0.12], [0.45, 0.97, 0.8], [0.58, 0.8, 1], [0.7, 0.82, 1], [0.83, 0.77, 1], [0.93, 0.5, 1]];
/**
 * Fantasma de sábana de alto h, centrado en (cx, cz) y de planta ex x ez (medios lados). Hasta por encima de la bola la
 * sábana baja recta por la planta de choque, con pliegues de 2 cm; arriba se estrecha en hombros y cabeza redonda. El bajo
 * va ondulado sobre una sombra metida hacia dentro: parece que flota. Cara y brazos, a lo largo de `face` ('x' o 'z').
 * folds = pliegues por lado; mood cambia los brazos y la boca.
 */
function sheetGhost(b, { cx, cz, ex, ez, h, folds, face, body, hem, mood = 0 }) {
  // en fila, esquinas y pliegues más finos: la junta entre dos no deja hueco
  const out = [], c = folds > 1 ? 0.03 : 0.018, fold = folds > 1 ? 0.022 : 0.012;
  // contorno: por cada lado, crestas (en la planta) y valles (metidos); las esquinas, siempre crestas achaflanadas
  for (const f of faces(ex * 2, ez * 2)) {
    const run = f.len - 2 * c, steps = folds * 2;
    for (let i = 0; i <= steps; i++) out.push({ p: add(add(f.o, f.u, c + (run * i) / steps), f.n, i % 2 ? -fold : 0), dip: i % 2 });
  }
  const n = out.length, rx = Math.min(ex, 0.3), rz = Math.min(ez, 0.27);
  const ring = ([y, size, round], r) => out.map(({ p, dip }) => {
    const l = Math.hypot(p[0] / ex, p[2] / ez), o = [(p[0] / ex / l) * rx, (p[2] / ez / l) * rz];
    // los pliegues se pierden hacia los hombros
    const wave = r < 4 ? 1 - (dip ? 0.03 * Math.max(0, r - 1) : 0) : 1;
    return [(p[0] + (o[0] - p[0]) * round) * size * wave, r ? y * h : dip * 0.055, (p[2] + (o[1] - p[2]) * round) * size * wave];
  });
  const rings = SHEET.map(ring), top = [0, h, 0];
  const at = (r, j) => (r >= rings.length ? top : rings[r][(j + n) % n]);
  const normal = (r, j) => unit(cross(sub(at(r + 1, j), at(Math.max(0, r - 1), j)), sub(at(r, j - 1), at(r, j + 1))));
  const tone = (r, j) => {
    const k = 1 - (out[j % n].dip ? [0.34, 0.34, 0.3, 0.16, 0.05][r] ?? 0 : 0);
    return r === 0 ? blend(shade(body, k).color, hem, 0.6, 0.5) : r === 1 ? blend(shade(body, k).color, hem, 0.22, 0.3) : shade(body, k, 0.26 + 0.02 * r);
  };
  moved(b, cx, 0, cz, () => {
    // sombra bajo la sábana: una pared oscura metida 2 cm, que cierra las ondas del bajo
    const inner = out.map(({ p }) => [p[0] * (1 - 0.022 / ex), p[2] * (1 - 0.022 / ez)]), dark = shade(hem, 0.12);
    for (let j = 0; j < n; j++) {
      const [ax, az] = inner[j], [bx, bz] = inner[(j + 1) % n];
      quad(b, [ax, 0, az], [bx, 0, bz], [bx, 0.09, bz], [ax, 0.09, az], dark);
    }
    const put = (r, j) => {
      const { color, glow } = tone(r, j);
      b.vertex(at(r, j), r >= rings.length ? [0, 1, 0] : normal(r, j), color, glow);
    };
    for (let r = 0; r < rings.length; r++) {
      for (let j = 0; j < n; j++) {
        put(r, j);
        put(r, j + 1);
        put(r + 1, j);
        if (r + 1 >= rings.length) continue;
        put(r, j + 1);
        put(r + 1, j + 1);
        put(r + 1, j);
      }
    }
    // cara y brazos: `along` es el eje de lado a lado y `deep` hacia donde mira
    const along = face === 'z' ? 0 : 2, deep = 2 - along;
    const depth = (u, y) => {
      let r = 1;
      while (r + 2 < rings.length && rings[r + 1][0][1] < y) r++;
      const m = (y - rings[r][0][1]) / (rings[r + 1][0][1] - rings[r][0][1]);
      let far = 0;
      for (let j = 0; j < n; j++) {
        const p = add(at(r, j), sub(at(r + 1, j), at(r, j)), m), q = add(at(r, j + 1), sub(at(r + 1, j + 1), at(r, j + 1)), m);
        if ((p[along] - u) * (q[along] - u) > 0 || Math.abs(p[along] - q[along]) < 1e-9) continue;
        far = Math.max(far, p[deep] + ((q[deep] - p[deep]) * (u - p[along])) / (q[along] - p[along]));
      }
      return far;
    };
    const wide = along ? rz : rx, k = wide / 0.28, up = h / 1.05, dir = (u, y, d) => (along ? [d, y, u] : [u, y, d]);
    for (const side of [1, -1]) {
      const oval = (u, y, ru, ry, sides, rise, color) => {
        const rim = (j) => {
          const a = (j / sides) * TAU, v = u + Math.cos(a) * ru, w = y + Math.sin(a) * ry;
          return dir(v, w, side * (depth(v, w) + rise));
        };
        for (let j = 0; j < sides; j++) {
          const pts = [dir(u, y, side * (depth(u, y) + rise)), rim(j), rim(j + 1)];
          tri(b, ...((side > 0) === (along === 0) ? pts : [pts[0], pts[2], pts[1]]), color);
        }
      };
      const ink = paint(0x17122a), eye = h * 0.775;
      for (const g of [-1, 1]) {
        oval(g * 0.085 * k, eye, 0.05 * k, 0.074 * up, 10, 0.007, ink);
        oval(g * 0.085 * k + 0.016 * k, eye + 0.03 * up, 0.014 * k, 0.019 * up, 5, 0.012, paint(0xffffff, 0.9));
      }
      oval(0, h * 0.635, 0.044 * k, (mood % 2 ? 0.036 : 0.062) * up, 9, 0.008, ink);
    }
    // brazos cortos en alto: del hombro hacia fuera y arriba, con la mano redonda
    const reach = along ? ez : ex;
    for (const g of [-1, 1]) {
      const lift = (g > 0) === (mood % 2 > 0) ? 0.07 : 0.02, tip = Math.min(reach - 0.012, wide * 1.03 + 0.06);
      const path = [[wide * 0.55, 0.5, 0.085], [(wide * 0.85 + tip) / 2, 0.545 + lift * 0.5, 0.075], [tip - 0.035, 0.6 + lift, 0.058], [tip - 0.004, 0.645 + lift, 0.028]];
      const sides = 7, hoop = path.map(([u, y, rad], i) => {
        const a = path[Math.max(0, i - 1)], d = path[Math.min(path.length - 1, i + 1)], tan = unit([g * (d[0] - a[0]), (d[1] - a[1]) * h, 0]);
        // la punta no pasa de la planta de choque
        return Array.from({ length: sides }, (_, q) => {
          const w = (q / sides) * TAU, v = g * u - tan[1] * Math.cos(w) * rad;
          return dir(Math.max(-reach, Math.min(reach, v)), y * h + tan[0] * Math.cos(w) * rad, Math.sin(w) * rad);
        });
      });
      const end = dir(g * Math.min(reach, tip + 0.012), (0.67 + lift) * h, 0), white = shade(body, 1, 0.34), low = shade(body, 0.86, 0.26);
      // el sentido depende del eje de la cara; las normales salen del centro de cada aro
      const heart = hoop.map((ring) => ring.reduce((m, v) => add(m, v, 1 / sides), [0, 0, 0])), flip = along !== 0;
      const turn = (...v) => {
        for (const [i, q] of flip ? [v[0], v[2], v[1]] : v) {
          const o = i < 4 ? hoop[i][q % sides] : end, c = i ? white : low;
          b.vertex(o, i < 4 ? unit(sub(o, heart[i])) : unit(sub(end, heart[3])), c.color, c.glow);
        }
      };
      for (let i = 0; i < hoop.length; i++) {
        for (let q = 0; q < sides; q++) {
          turn([i, q], [i, q + 1], [i + 1, q]);
          if (i < 3) turn([i, q + 1], [i + 1, q + 1], [i + 1, q]);
        }
      }
    }
  });
}

// ---------- presos y hierros (familia prison) ----------

/** Triángulo que mira hacia `out`, venga en el orden que venga. */
function triOut(b, p, q, r, out, c) {
  const n = cross(sub(q, p), sub(r, p));
  if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0) tri(b, p, q, r, c);
  else tri(b, p, r, q, c);
}
const quadOut = (b, p, q, r, s, out, c) => {
  triOut(b, p, q, r, out, c);
  triOut(b, p, r, s, out, c);
};
/** Caja con su cara de abajo. */
function slab(b, x, y, z, side, top = side) {
  box(b, x, y, z, side, top);
  quadOut(b, [x[0], y[0], z[0]], [x[1], y[0], z[0]], [x[1], y[0], z[1]], [x[0], y[0], z[1]], [0, -1, 0], side);
}

/** Reja corredera: zócalo de hierro (lo que toca la bola) y encima barrotes con punta. A lo largo del lado mayor. */
function prisonGrate(b, w, d, s, main) {
  const iron = shade(s.body, 0.62), dark = shade(s.body, 0.4), rust = paint(s.trim), rusty = shade(s.trim, 0.72), frost = paint(main, s.glow);
  const sill = 0.27, alongX = w >= d, long = alongX ? w : d, slim = Math.min(0.045, (alongX ? d : w) * 0.3);
  const at = (u, y, half, hz = half) => (alongX ? [[u - half, u + half], y, [-hz, hz]] : [[-hz, hz], y, [u - half, u + half]]);
  box(b, [-w / 2, w / 2], [0, sill], [-d / 2, d / 2], iron, dark);
  for (const f of faces(w, d)) {
    strip(b, onFace(f, 0, 0.03, 0.004), onFace(f, f.len, 0.03, 0.004), f.n, 0.03, frost); // filo de escarcha: por aquí pega
    strip(b, onFace(f, 0, sill - 0.025, 0.004), onFace(f, f.len, sill - 0.025, 0.004), f.n, 0.025, rusty);
    const n = Math.max(1, Math.round(f.len / 0.3));
    for (let k = 0; k < n; k++) dot(b, onFace(f, (f.len * (k + 0.5)) / n, 0.15, 0), f.n, 0.024, 6, rust, 0.001, 0.4);
  }
  const bars = Math.max(3, Math.min(9, Math.round(long / 0.15)));
  for (let k = 0; k < bars; k++) {
    const u = -long / 2 + 0.035 + ((long - 0.07) * k) / (bars - 1), edge = k === 0 || k === bars - 1;
    box(b, ...at(u, [sill - 0.01, 1.03], edge ? 0.03 : 0.02), k % 2 ? rust : rusty);
    const p = alongX ? [u, 1.03, 0] : [0, 1.03, u];
    spike(b, p, add(p, [0, PRISON_TOP - 1.035, 0]), edge ? 0.042 : 0.032, 4, rust, frost);
  }
  for (const [y0, y1] of [[0.58, 0.63], [0.93, 0.99]]) slab(b, ...at(0, [y0, y1], long / 2, slim), iron, shade(s.body, 0.8));
}

/** Hoja de péndulo: media luna de hierro a lo largo de z, tan gruesa como choca, con su mango. */
function prisonBlade(b, w, d, s, main) {
  const x = w / 2, iron = shade(s.body, 0.72), dark = shade(s.body, 0.42), rust = shade(s.trim, 0.85), frost = paint(main, s.glow);
  const half = [[0.42, 0], [0.5, 0.11], [0.5, 0.27], [0.485, 0.44], [0.3, 0.35], [0.1, 0.33]];
  const rim = [...half, ...half.map(([z, y]) => [-z, y]).reverse()].map(([z, y]) => [z * d, y]), heart = [0, 0.12];
  for (let i = 0; i < rim.length; i++) {
    const p = rim[i], q = rim[(i + 1) % rim.length], edge = [q[1] - p[1], p[0] - q[0]];
    for (const g of [-1, 1]) triOut(b, [g * x, heart[1], heart[0]], [g * x, p[1], p[0]], [g * x, q[1], q[0]], [g, 0, 0], iron);
    // canto: el de abajo y las puntas, escarchados
    quadOut(b, [-x, p[1], p[0]], [x, p[1], p[0]], [x, q[1], q[0]], [-x, q[1], q[0]], [0, -edge[1], edge[0]], Math.max(p[1], q[1]) < 0.3 ? frost : dark);
  }
  const outer = [[-0.5, 0.27], [-0.5, 0.11], [-0.42, 0], [0.42, 0], [0.5, 0.11], [0.5, 0.27]], inner = [[-0.455, 0.27], [-0.455, 0.125], [-0.39, 0.045], [0.39, 0.045], [0.455, 0.125], [0.455, 0.27]];
  for (const g of [-1, 1]) {
    const P = ([z, y]) => [g * (x + 0.003), y, z * d];
    for (let i = 0; i + 1 < outer.length; i++) quadOut(b, P(outer[i]), P(outer[i + 1]), P(inner[i + 1]), P(inner[i]), [g, 0, 0], frost);
    for (const z of [-0.26, 0, 0.26]) dot(b, [g * x, 0.2, z * d], [g, 0, 0], 0.03, 6, rust, 0.001, 0.3);
  }
  const t = Math.min(0.05, x * 0.5);
  box(b, [-t * 1.7, t * 1.7], [0.31, 0.46], [-0.1, 0.1], rust);
  box(b, [-t, t], [0.44, 1.12], [-0.055, 0.055], dark);
  for (const y of [0.66, 0.9]) slab(b, [-t * 1.35, t * 1.35], [y, y + 0.05], [-0.075, 0.075], rust);
  box(b, [-t * 1.5, t * 1.5], [1.1, PRISON_TOP], [-0.08, 0.08], iron);
}

/** Perfil del preso: [altura, tamaño, cuánto tiene de óvalo], como SHEET: hasta por encima de la bola, la planta de choque. */
const SHROUD = [[0, 1, 0], [0.145, 1, 0], [0.24, 0.92, 0.25], [0.4, 0.8, 0.8], [0.54, 0.74, 1], [0.655, 0.76, 1], [0.71, 0.54, 1], [0.79, 0.53, 1], [0.88, 0.5, 1], [0.95, 0.32, 1]];
/**
 * Espectro preso: túnica negra que llena la planta, capucha honda sin rostro, collar de barrotes, grilletes rotos y las
 * cadenas que arrastra. Mira a -z (o a -x si se mueve a lo largo de z): hacia quien llega.
 */
function prisonWraith(b, w, d, s, main, axis) {
  const ex = w / 2, ez = d / 2, h = PRISON_TOP, rx = Math.min(ex, 0.3), rz = Math.min(ez, 0.3), k = Math.min(rx, rz) / 0.3;
  const cloth = 0x2c343d, frost = paint(main, s.glow), rust = paint(s.trim, 0.12), iron = shade(s.body, 0.7, 0.08);
  const out = [], c = 0.03, fold = 0.024, folds = 3;
  for (const f of faces(w, d)) for (let i = 0; i <= folds * 2; i++) out.push({ p: add(add(f.o, f.u, c + ((f.len - 2 * c) * i) / (folds * 2)), f.n, i % 2 ? -fold : 0), dip: i % 2 });
  const n = out.length, front = axis === 'x' ? [0, -1] : [-1, 0];
  const rings = SHROUD.map(([y, size, round], r) => out.map(({ p, dip }) => {
    const l = Math.hypot(p[0] / ex, p[2] / ez), o = [p[0] / ex / l, p[2] / ez / l];
    const wave = r < 6 ? 1 - (dip ? 0.05 * Math.max(0, Math.min(2, r - 1)) : 0) : 1;
    const deep = r >= 7 && r <= 8 && o[0] * front[0] + o[1] * front[1] > 0.72; // el hueco de la capucha
    const m = size * wave * (deep ? 0.35 : 1);
    return { at: [(p[0] + (o[0] * rx - p[0]) * round) * m, y * h, (p[2] + (o[1] * rz - p[2]) * round) * m], deep, dip };
  }));
  const top = [0, h, 0], at = (r, j) => (r >= rings.length ? top : rings[r][(j + n) % n].at);
  const normal = (r, j) => (r >= rings.length ? [0, 1, 0] : unit(cross(sub(at(r + 1, j), at(Math.max(0, r - 1), j)), sub(at(r, j - 1), at(r, j + 1)))));
  const tone = (r, j) => {
    const o = r < rings.length && rings[r][j % n];
    if (o?.deep) return paint(0x030406);
    if (r === 0) return o.dip ? shade(cloth, 0.5) : frost; // jirones escarchados
    if (r === 1) return o.dip ? shade(cloth, 0.55) : blend(cloth, main, 0.4, 0.25);
    return shade(cloth, o?.dip ? 0.6 : r > 5 ? 1.25 : 1, 0.05);
  };
  const put = (r, j) => { const t = tone(r, j); b.vertex(at(r, j), normal(r, j), t.color, t.glow); };
  for (let r = 0; r < rings.length; r++) {
    for (let j = 0; j < n; j++) {
      put(r, j); put(r, j + 1); put(r + 1, j);
      if (r + 1 < rings.length) { put(r, j + 1); put(r + 1, j + 1); put(r + 1, j); }
    }
  }
  // (de lado, alto, hacia delante) -> punto
  const P = (u, y, f) => (axis === 'x' ? [u * k, y * h, -f * k] : [-f * k, y * h, u * k]);
  // collar de barrotes: un aro en los hombros y ocho hierros alrededor de la capucha
  const R = 0.205 * k, N = 8;
  torus(b, R, 0.018 * k, 0.69 * h, 16, 4, () => iron);
  for (let j = 0; j < N; j++) {
    const a = ((j + 0.5) / N) * TAU, foot = polar(R, a, 0.69 * h), tip = polar(R * 1.06, a, 0.86 * h);
    cord(b, [foot, tip], 0.012 * k, rust);
    spike(b, add(tip, [0, -0.01, 0]), add(tip, [0, 0.07 * h, 0]), 0.022 * k, 4, rust, frost);
  }
  for (const g of [-1, 1]) {
    // brazo, grillete y mano helada
    cord(b, [P(g * 0.15, 0.62, 0.02), P(g * 0.225, 0.53, 0.12), P(g * 0.15, 0.47, 0.235)], 0.05 * k, shade(cloth, 1.15, 0.05));
    cord(b, [P(g * 0.17, 0.485, 0.2), P(g * 0.145, 0.465, 0.24)], 0.062 * k, rust);
    gem(b, P(g * 0.13, 0.44, 0.245), 0.026 * k, 0.03, 0.075, 4, frost);
    // cadena rota: cae del grillete por delante de la túnica
    for (let q = 0; q < 5; q++) gem(b, P(g * (0.185 + 0.008 * q), 0.41 - q * 0.05, 0.255 + 0.006 * q), (q % 2 ? 0.012 : 0.02) * k, 0.028, 0.028, 4, q % 2 ? rust : iron);
  }
}

// ---------- setas (una función por familia) ----------
// r = radio de choque; H = alto total. Por debajo de BUMPER_BASE_H nada pasa de 1,06 r; por encima, de 1,26 r.

// ---------- quirófano: glóbulos, hueso y cápsula (familia surgery) ----------

/**
 * Piel lisa entre anillos cerrados con el mismo número de puntos. Se orienta sola (volumen positivo), las normales salen
 * de las caras vecinas y se saltan las caras sin área (anillos encogidos a un punto o a una línea).
 * color(anillo, punto, tramo, lado) = color de un vértice dentro de una cara. caps = tapas [primera, última].
 */
function skin(b, rings, color, { caps = [false, false] } = {}) {
  const n = rings[0].length, faces = [], sums = new Map(), key = (p) => p.map((v) => Math.round(v * 1e5)).join();
  const push = (...f) => {
    const [p, q, r] = f.map((v) => v[0]), area = cross(sub(q, p), sub(r, p));
    if (Math.hypot(...area) > 1e-7) faces.push([f, area]);
  };
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n, v = (a, c) => [rings[a][c], color(a, c, i, j)];
      push(v(i, j), v(i + 1, j), v(i, k));
      push(v(i, k), v(i + 1, j), v(i + 1, k));
    }
  }
  caps.forEach((on, end) => {
    if (!on) return;
    const i = end ? rings.length - 1 : 0, mid = rings[i].reduce((a, p) => add(a, p, 1 / n), [0, 0, 0]);
    for (let j = 0; j < n; j++) {
      const p = [rings[i][j], color(i, j, i, j)], q = [rings[i][(j + 1) % n], color(i, (j + 1) % n, i, j)], c = [mid, p[1]];
      if (end) push(p, c, q);
      else push(q, c, p);
    }
  });
  const o = rings.flat().reduce((a, p, i, all) => add(a, p, 1 / all.length), [0, 0, 0]);
  const volume = faces.reduce((t, [[[p]], a]) => t + a.reduce((u, v, k) => u + v * (p[k] - o[k]), 0), 0), g = volume < 0 ? -1 : 1;
  for (const [f, area] of faces) for (const [p] of f) sums.set(key(p), add(sums.get(key(p)) ?? [0, 0, 0], area, g));
  for (const [f] of faces) for (const [p, c] of g > 0 ? f : [f[0], f[2], f[1]]) b.vertex(p, unit(sums.get(key(p))), c.color, c.glow);
}

/** Medio grosor de un glóbulo rojo (disco bicóncavo de Evans y Fung) a la fracción k del radio: 1 en el borde gordo. */
const cellShape = (k) => Math.sqrt(Math.max(0, 1 - k * k)) * (0.2072 + 2.0026 * k * k - 1.1228 * k ** 4);
const cellHalf = (k) => cellShape(k) / cellShape(0.72);
/**
 * Glóbulo rojo de radio R y medio grosor T; `at` lo coloca (parte del centro del disco). La cara de arriba lleva el
 * hoyuelo oscuro y un filo claro en el borde gordo. low = puntos de la cara de abajo, de dentro afuera.
 */
function bloodCell(b, R, T, sides, low, up, main, glow, at) {
  const pts = [...low.map((k) => [k, -1]), [1, 0], ...up.map((k) => [k, 1])];
  const tone = pts.map(([k, g]) => {
    if (g <= 0) return shade(main, 0.5 + 0.4 * (g ? k * k * 0.6 : 1), glow);
    if (k > 0.8 && k < 0.95) return blend(main, 0xffcfc4, 0.36, glow * 2);
    return shade(main, k >= 0.7 ? 1 : 0.36 + 0.75 * k ** 1.3, k >= 0.7 ? glow : glow * 0.4);
  });
  skin(b, pts.map(([k, g]) => Array.from({ length: sides }, (_, j) => at(polar(R * k, (j / sides) * TAU, g * T * cellHalf(k))))), (i) => tone[i]);
}

/** Cabeza del fémur: centro (cx, cz), medio largo a y medio ancho c. Cuadrada a la altura de la bola y redonda arriba. */
function boneKnob(b, cx, cz, a, c, sides, rows, tone) {
  const rings = rows.map(([y, k, n]) => Array.from({ length: sides }, (_, j) => {
    const t = (j / sides) * TAU, e = (v) => (Math.abs(v) < 1e-9 ? 0 : Math.sign(v) * Math.abs(v) ** (2 / n));
    return [cx + a * k * e(Math.cos(t)), y, cz + c * k * e(Math.sin(t))];
  }));
  skin(b, rings, (i) => tone(rows[i][0]));
}

const BUMPERS = {
  // glóbulo rojo tumbado (su canto, justo a la altura de la bola, es el radio de choque) y otro menor apoyado encima,
  // inclinado hacia un lado que cambia con el índice
  surgery(b, r, H, s, main, L, index) {
    const n = { low: 16, medium: 18, high: 24 }[L], T = 0.13, glow = s.glow;
    bloodCell(b, r, T, n, [0.72, 0.93], [0.97, 0.88, 0.72, 0.45, 0], main, glow, (p) => add(p, [0, T, 0]));
    const R = r * 0.82, t = R * 0.31, tilt = 0.3, turn = index * 2.4 + 0.6, y = 0.2 + R * 0.85 * Math.sin(tilt) + t;
    const other = s.colors[(index + 1) % s.colors.length], ct = Math.cos(tilt), st = Math.sin(tilt);
    bloodCell(b, R, t, n, L === 'low' ? [0, 0.72, 0.93] : [0, 0.45, 0.72, 0.93], L === 'low' ? [0.97, 0.88, 0.72, 0.45, 0] : [0.97, 0.88, 0.72, 0.5, 0.25, 0], other, glow,
      ([x, h, z]) => add(spun([x * ct - h * st, x * st + h * ct, z], turn), polar(r * 0.06, -turn, y)));
  },
  // roca de arenisca: anillos de vértices irregulares y caras planas. A la altura de la bola no se aparta del radio de
  // choque (como mucho 4 cm por dentro y un 5 % por fuera); por arriba se tumba hacia un lado
  mine(b, r, H, s, main, L, index) {
    const n = { low: 8, medium: 9, high: 9 }[L] + (r > 0.36 ? 2 : 0), stone = s.colors[index % 2], turn = fixed(index, 3) * TAU, lean = fixed(index, 5) * TAU;
    const top = 0.33 + (H - 0.3) * (0.3 + 0.3 * fixed(index, 8));
    // [radio, altura, cuánto varía el radio, cuánto varía la altura, cuánto se tumba]
    const rings = [[1.04, 0, 0.02, 0, 0], [1.035, 0.17, 0.02, 0.02, 0], [0.92, 0.27, 0.06, 0.03, 0.02], [0.56, top - 0.03, 0.14, 0.03, 0.1]];
    const at = rings.map(([k, y, dr, dy, tilt], i) => Array.from({ length: n }, (_, j) => {
      const a = turn + ((j + (i % 2) * 0.5 + 0.22 * (fixed(j + index * 13, i) - 0.5)) / n) * TAU;
      const p = polar(r * (k + dr * (2 * fixed(j + index * 7, i + 20) - 1)), a, y + dy * (2 * fixed(j + index * 5, i + 40) - 1));
      return add(p, polar(r * tilt, lean, 0));
    }));
    // cada cara, de un tono; las que miran arriba, con el polvo claro del cañón
    const rock = (p, q, t, k) => {
      const up = Math.max(0, unit(cross(sub(q, p), sub(t, p)))[1]);
      tri(b, p, q, t, blend(shade(stone, 0.7 + 0.42 * fixed(k, index)).color, s.trim, up * 0.55));
    };
    rusticSurf(b).as(SURF.rock, () => {
      for (let i = 0; i + 1 < rings.length; i++) {
        for (let j = 0; j < n; j++) {
          const j1 = (j + 1) % n, [lo, hi] = [at[i], at[i + 1]], id = i * 50 + j;
          // las filas van al tresbolillo: el triángulo de abajo apunta al vértice de arriba que cae en medio
          if (i % 2) {
            rock(lo[j], hi[j1], lo[j1], id);
            rock(lo[j], hi[j], hi[j1], id + 25);
          } else {
            rock(lo[j], hi[j], lo[j1], id);
            rock(lo[j1], hi[j], hi[j1], id + 25);
          }
        }
      }
      const last = at[rings.length - 1], peak = add(polar(r * 0.14, lean, top), [0, 0, 0]);
      for (let j = 0; j < n; j++) rock(last[j], peak, last[(j + 1) % n], 300 + j);
    });
  },
  mushroom(b, r, H, s, main, L) {
    const n = SIDES[L], y = BUMPER_BASE_H, top = H - 0.055, skirt = y + (top - y) * 0.12, h = top - skirt, R = r * 1.25;
    lathe(b, n, [
      [r * 1.05, 0, r * 0.98, 0.05, shade(s.body, 0.45), shade(s.body, 0.8)],
      [r * 0.98, 0.05, r * 0.95, 0.19, shade(s.body, 0.8), paint(s.body)],
      [r * 1.04, 0.2, r * 1.0, 0.235, shade(s.trim, 0.8), paint(s.trim)], // volante
      [r * 0.93, 0.25, r * 0.93, y - 0.015, shade(s.body, 0.75)],
    ]);
    // láminas que brillan bajo el sombrero
    smooth(b, n, [[r * 0.93, y - 0.015], [r * 1.22, y + 0.005]], (j) => (j % 2 ? paint(main, s.glow * 1.6) : shade(main, 0.35, s.glow)));
    const steps = L === 'high' ? 6 : 4;
    smooth(b, n, [[r * 1.22, y + 0.005], ...dome(R, skirt, top, steps)], (j, k) => (k === 0 ? shade(main, 0.55, s.glow) : blend(shade(main, 0.8).color, main, k / steps, s.glow)));
    // lunares sobre la copa, en el centro de las caras: seis abajo y cuatro arriba
    for (let k = 0; k < 10; k++) {
      const high = k >= 6, count = high ? 4 : 6, el = high ? 0.95 : 0.5;
      const a = ((Math.floor((((k % 6) + (high ? 0.5 : 0)) / count) * n) % n) + 0.5) * (TAU / n);
      dot(b, polar(R * Math.cos(el) * 0.96, a, skirt + h * Math.sin(el) * 0.96), [(Math.cos(a) * Math.cos(el)) / R, Math.sin(el) / h, (Math.sin(a) * Math.cos(el)) / R], r * (high ? 0.11 : k % 2 ? 0.13 : 0.19), DOT_SIDES[L], paint(s.trim, s.glow));
    }
    gem(b, [0, top + 0.012, 0], 0.045, 0.043, 0.04, 6, paint(0xffffff, s.glow + 0.3), paint(s.trim, s.glow + 0.2));
  },
  totem(b, r, H, s, main, L) {
    // empalizada de diez troncos: los lados son múltiplo de 20, cresta y valle en cada uno
    const n = L === 'high' ? 40 : 20, mod = (a) => 1 + 0.028 * Math.cos(a * 10);
    const y = BUMPER_BASE_H, rope = (j) => (j % 2 ? paint(s.trim) : shade(s.trim, 0.68));
    lathe(b, n, [
      [r, 0, r, 0.1, shade(s.wood, 0.45), shade(s.wood, 0.85)],
      [r, 0.1, r * 0.99, y, shade(s.wood, 0.85), paint(s.wood)],
      [r * 0.99, y, r * 0.62, y + 0.012, shade(s.body, 1.1), paint(s.body)],
      [r * 0.62, y + 0.012, 0, y + 0.012, shade(s.wood, 0.4)],
    ], { mod });
    for (let k = 0; k < 10; k++) dot(b, polar(r * 0.85, (k / 10) * TAU, y + 0.004), [0, 1, 0], r * 0.12, DOT_SIDES[L], k % 2 ? paint(s.body) : shade(s.body, 0.85));
    // dos vueltas de cuerda trenzada
    for (const h of [0.085, 0.215]) torus(b, r * 0.99, 0.018, h, 20, 3, rope);
    // orbe encendido bajo una red
    const R = r * 0.64, h = H - 0.03 - y;
    smooth(b, SIDES[L], dome(R, y, H - 0.03, L === 'high' ? 6 : 4), (j, k) => blend(main, 0xffffff, 0.12 * k, 0.35 + s.glow));
    const net = (el, a) => polar((R + 0.012) * Math.cos(el), a, y + (h + 0.012) * Math.sin(el));
    const twine = paint(s.trim);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU, w = (TAU / 6) * (k % 2 ? 0.5 : -0.5);
      cord(b, [net(0.05, a), net(0.5, a + w), net(1.0, a), net(1.45, a)], 0.011, twine);
    }
    for (const el of [0.5, 1.0]) torus(b, net(el, 0)[0], 0.011, net(el, 0)[1], 14, 3, () => twine);
    gem(b, [0, H - 0.014, 0], 0.04, 0.03, 0.03, 6, twine);
  },
  buoy(b, r, H, s, main, L) {
    const n = SIDES[L], tube = TUBE, white = paint(s.trim), red = paint(main), t = BUMPER_BASE_H * 0.43;
    // salvavidas: ocho franjas, con su cabo por encima; dentro, una lona
    torus(b, r - t, t, t, n, tube, (j) => (Math.floor((j / n) * 8) % 2 ? white : red));
    lathe(b, n, [[r - t * 1.2, t * 0.9, 0, t * 0.95, shade(s.body, 1.2), paint(s.lamp, s.glow * 0.3)]]);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + TAU / 16, span = TAU / 8;
      cord(b, Array.from({ length: 4 }, (_, i) => {
        const arch = Math.sin((i / 3) * Math.PI) * 0.018;
        return polar(r - t * 0.55 + arch, a + (span * i) / 3, t * 1.87 + arch);
      }), 0.012, paint(s.lamp));
    }
    // flotador de arriba, a rayas
    torus(b, r * 0.74, 0.068, t * 2 + 0.042, n, tube, (j) => (j % 4 < 2 ? paint(s.lamp) : paint(s.body)));
    // pelota de playa con seis gajos
    const R = Math.min(r * 0.5, (H - t * 1.5) / 2), yc = H - R, steps = L === 'high' ? 8 : 6;
    const ball = Array.from({ length: steps + 1 }, (_, i) => {
      const e = -Math.PI / 2 + (i / steps) * Math.PI;
      return [i === 0 || i === steps ? 0 : R * Math.cos(e), yc + R * Math.sin(e)];
    });
    const m = { low: 12, medium: 12, high: 18 }[L], gores = [red, white, paint(s.lamp, s.glow * 0.2), white, paint(s.body), white];
    smooth(b, m, ball, (j) => gores[Math.floor((j / m) * 6)]);
  },
  ice(b, r, H, s, main, L, index) {
    // iglú: cinco hiladas de doce bloques de nieve con junta, puerta encendida y cristales en lo alto
    const n = L === 'high' ? 36 : 24, per = n / 12, joint = 0.012, crown = H - 0.06;
    const R = (y) => (y <= 0.16 ? r : r * Math.sqrt(Math.max(0, 1 - ((y - 0.16) / (H - 0.21)) ** 2)));
    const tones = [paint(s.body), blend(s.body, main, 0.12), blend(s.body, main, 0.24)], gap = shade(main, 0.75);
    const edge = [0, 0.15, 0.28, 0.28 + (H - 0.33) * 0.4, 0.28 + (H - 0.33) * 0.72, crown];
    for (let k = 0; k < 5; k++) {
      const y0 = edge[k], y1 = edge[k + 1];
      const pts = [[R(y0) - (k ? joint : 0), y0], [R(y0 + 0.008), y0 + 0.008], [R(y1 - 0.008), y1 - 0.008], [R(y1) - joint, y1]];
      smooth(b, n, pts, (j, seg) => (seg === 1 ? tones[(Math.floor(((j + (k % 2 ? per / 2 : 0)) % n) / per) + k) % 3] : gap));
    }
    const neck = R(crown) - joint;
    lathe(b, n, [[neck, crown, neck * 0.85, H - 0.035, gap, tones[0]], [neck * 0.85, H - 0.035, 0, H - 0.02, tones[0]]]);
    // puerta: un arco encendido pegado a la pared y su marco de hielo
    const turn = fixed(index, 3) * TAU, cols = 8, wide = 0.42, tall = 0.25;
    const arch = (k, w, h) => {
      const u = -1 + (2 * k) / cols;
      return [turn + u * w, h * Math.sqrt(Math.max(0, 1 - u * u))];
    };
    const wall = ([a, y], out) => polar(R(y) + out, a, y);
    const warm = paint(0xffb14a, 1), hot = paint(0xffe6a0, 1.2);
    for (let k = 0; k < cols; k++) {
      const p = arch(k, wide, tall), q = arch(k + 1, wide, tall);
      const P = wall(p, 0.006), Q = wall(q, 0.006), P0 = wall([p[0], 0], 0.006), Q0 = wall([q[0], 0], 0.006);
      if (p[1] > 1e-6) tri(b, Q0, P0, P, hot, hot, warm);
      if (q[1] > 1e-6) tri(b, Q0, P, Q, hot, warm, warm);
      const outer = [arch(k, wide + 0.13, tall + 0.05), arch(k + 1, wide + 0.13, tall + 0.05)];
      quad(b, wall(q, 0.014), wall(p, 0.014), wall(outer[0], 0.014), wall(outer[1], 0.014), k % 2 ? paint(s.trim, s.glow) : paint(main, s.glow));
    }
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU + turn, base = k ? polar(R(H - 0.1) * 0.5, a, H - 0.1) : [0, H - 0.1, 0];
      spike(b, base, add(base, [k ? Math.cos(a) * 0.03 : 0, k ? 0.085 : 0.115, k ? Math.sin(a) * 0.03 : 0]), k ? 0.024 : 0.036, 5, paint(main, s.glow), paint(0xffffff, s.glow + 0.35));
    }
  },
  cactus(b, r, H, s, main, L) {
    // ocho costillas: los lados son múltiplo de 8 para que cada una tenga cresta y valle
    const n = L === 'high' ? 32 : 16, mod = (a) => 0.98 + 0.05 * Math.cos(a * 8), top = H - 0.06;
    const green = paint(s.body), dark = shade(s.body, 0.8), tip = shade(s.body, 1.3);
    lathe(b, n, [
      [r * 0.97, 0, r, 0.1, shade(s.body, 0.5), dark],
      [r, 0.1, r * 0.99, 0.25, dark, green],
      [r * 0.99, 0.25, r * 0.78, top * 0.82, green],
      [r * 0.78, top * 0.82, r * 0.4, top * 0.97, green, tip],
      [r * 0.4, top * 0.97, 0, top, tip],
    ], { mod });
    for (let k = 0; k < 16; k++) {
      const a = (Math.floor(k / 2) / 8) * TAU, y = k % 2 ? 0.11 : 0.22;
      spike(b, polar(r * 0.98, a, y), polar(r * 1.055, a, y + 0.015), 0.011, 3, paint(s.trim));
    }
    // dos brazos: salen por encima de la bola, hacen codo y apuntan arriba
    for (const a of [0.35, 0.35 + Math.PI * 0.94]) {
      const m = 7, w = r * 0.17, out = polar(1, a, 0), side = [-out[2], 0, out[0]];
      const elbow = polar(r * 1.02, a, H * 0.7), end = add(elbow, [0, H * 0.12, 0]);
      const ring = ([c, up], k) => {
        const g = ((k % m) / m) * TAU;
        return add(add(c, side, Math.cos(g) * w), up, Math.sin(g) * w);
      };
      const path = [[polar(r * 0.7, a, H * 0.66), [0, 1, 0]], [elbow, unit([-out[0], 1, -out[2]])], [end, [-out[0], 0, -out[2]]]];
      for (let k = 0; k < m; k++) {
        for (let i = 0; i < 2; i++) quad(b, ring(path[i], k), ring(path[i + 1], k), ring(path[i + 1], k + 1), ring(path[i], k + 1), k % 2 ? green : dark, k % 2 ? tip : green);
        tri(b, ring(path[2], k), add(end, [0, w * 0.7, 0]), ring(path[2], k + 1), tip);
      }
      gem(b, add(end, [0, w * 0.75, 0]), 0.028, 0.03, 0.02, 5, paint(main, s.glow + 0.2));
    }
    // corona de flores
    for (let k = 0; k < 5; k++) {
      const c = polar(r * 0.3, (k / 5) * TAU, top * 0.975);
      for (let j = 0; j < 5; j++) spike(b, c, add(c, polar(0.05, (j / 5) * TAU, 0.04)), 0.016, 3, shade(main, 0.75, s.glow), paint(main, s.glow + 0.15));
      gem(b, add(c, [0, 0.014, 0]), 0.016, 0.016, 0.012, 4, paint(s.trim, s.glow + 0.2));
    }
  },
  basalt(b, r, H, s, main, L, index) {
    const n = { low: 13, medium: 16, high: 20 }[L], turn = fixed(index, 7) * TAU;
    const mod = (a) => 1 + 0.025 * Math.cos(a * 3 + turn) + 0.015 * Math.cos(a * 5 - turn);
    const rock = paint(s.body), dark = shade(s.body, 0.45), ember = paint(main, s.glow), hot = paint(0xffe08a, s.glow * 1.2);
    const lip = 0.3 + (H - 0.3) * 0.3;
    lathe(b, n, [
      [r, 0, r, 0.075, dark, rock],
      // dos grietas encendidas, poco hondas: están a la altura de la bola
      [r, 0.075, r * 0.985, 0.09, ember],
      [r * 0.985, 0.09, r, 0.105, ember],
      [r, 0.105, r, 0.195, rock],
      [r, 0.195, r * 0.975, 0.215, ember],
      [r * 0.975, 0.215, r, 0.235, ember],
      [r, 0.235, r * 0.97, 0.3, rock, paint(s.trim)],
      [r * 0.97, 0.3, r * 0.8, lip, paint(s.trim), dark],
      // por dentro: el cráter baja hasta el magma
      [r * 0.62, lip, r * 0.56, lip - 0.045, dark, ember],
      [r * 0.56, lip - 0.045, 0, lip - 0.03, ember, hot],
    ], { mod, flat: true });
    // corona de obsidiana, inclinada hacia fuera, con las puntas altas al rojo
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TAU + turn, tall = k % 3 === 0;
      const tip = polar(r * (tall ? 1.1 : 1.0), a + 0.12 * (fixed(index, k) - 0.5), tall ? H : H - 0.07 - 0.04 * fixed(index, k + 9));
      spike(b, polar(r * 0.74, a, lip - 0.07), tip, r * (tall ? 0.19 : 0.15), 4, shade(s.body, 0.35), tall ? ember : paint(s.trim, s.glow * 0.3));
    }
    gem(b, [0, lip + 0.05, 0], r * 0.2, Math.max(0.05, H - lip - 0.07), 0.1, 6, hot, ember);
  },
  neon(b, r, H, s, main, L, index) {
    const n = SIDES[L], panel = paint(s.body), dark = shade(s.body, 0.6), light = paint(main, s.glow);
    const other = paint(s.colors[(index + 1) % s.colors.length], s.glow);
    lathe(b, n, [
      [r * 1.04, 0, r * 1.04, 0.03, light],
      [r, 0.03, r, 0.2, dark, panel],
      [r * 1.04, 0.21, r * 1.04, 0.245, light],
      [r, 0.255, r, 0.3, panel],
      [r * 1.12, 0.31, r * 1.16, 0.345, panel],
      [r * 1.16, 0.345, r * 1.1, 0.37, other],
      [r * 1.1, 0.37, r * 0.62, 0.385, panel, dark],
      [r * 0.62, 0.385, r * 0.55, 0.36, light],
      [r * 0.55, 0.36, 0, 0.36, dark, light],
    ]);
    // columnas de luz en el tambor, en el centro de las caras
    for (let k = 0; k < 8; k++) {
      const a = (Math.floor((k / 8) * n) + 0.5) * (TAU / n), R = r * Math.cos(Math.PI / n) + 0.004;
      strip(b, polar(R, a, 0.05), polar(R, a, 0.19), polar(1, a, 0), r * 0.06, k % 2 ? other : light);
    }
    // cristal y anillo de energía
    const mid = (H + 0.37) / 2;
    gem(b, [0, mid, 0], r * 0.26, H - mid, mid - 0.365, 6, paint(0xffffff, s.glow), light);
    torus(b, r * 0.5, 0.014, mid, n, 4, (j) => (Math.floor((j / n) * 8) % 2 ? other : light));
  },
  // pila de fichas de póker: cinco fichas de radio r con rayas y muescas en el canto, algo desalineadas (las de abajo
  // casi nada: lo que se ve a la altura de la bola es lo que choca) y de colores de la lista
  casino(b, r, H, s, main, L, index) {
    const t = H / CHIP_COUNT;
    for (let k = 0; k < CHIP_COUNT; k++) {
      const y0 = t * k, y1 = k === CHIP_COUNT - 1 ? H : t * (k + 1);
      // desalineo: nada en la de abajo, poco mientras la ficha baja de BUMPER_BASE_H y algo más arriba
      const mag = k === 0 ? 0 : y0 < BUMPER_BASE_H ? 0.04 * r : (0.07 + 0.05 * fixed(index, k + 20)) * r;
      const phi = fixed(index, k) * TAU;
      const hex = s.colors[(index * 2 + k) % s.colors.length];
      chip(b, { cx: Math.cos(phi) * mag, cz: Math.sin(phi) * mag, y0, y1, R: r, rot: fixed(index, k + 9) * TAU, L, ...chipPaint(s, hex), full: k === CHIP_COUNT - 1 });
    }
  },
  // balón de fútbol apoyado en el césped: radio de choque y el mismo alto que las setas (como mucho 1,5 cm más)
  stadium(b, r, H, s, main, L, index) {
    const R = r, cy = H + 0.015 - R;
    football(b, R, cy, BALL_N[L], 0.9 * index + 0.3, paint(s.body), paint(main, s.glow), L === 'high' ? shade(s.body, 0.82) : null);
  },
  // menhir de ruina: tambor de piedra con un anillo de luz tallado y, encima, un cristal
  rune(b, r, H, s, main, L) {
    const n = SIDES[L], light = paint(main, s.glow), y = BUMPER_BASE_H;
    lathe(b, n, [
      [r * 1.04, 0, r * 1.04, 0.05, shade(s.warn[1], 0.9), shade(s.body, 0.9)],
      [r, 0.06, r, 0.16, shade(s.body, 0.75), paint(s.body)],
      [r * 0.985, 0.165, r * 0.985, 0.19, light],
      [r, 0.195, r, y - 0.03, paint(s.body), shade(s.body, 1.15)],
      [r, y - 0.03, r * 0.9, y, paint(s.trim)],
      [r * 0.9, y, r * 0.5, y + 0.02, paint(s.trim), shade(s.body, 0.9)],
      [r * 0.5, y + 0.02, 0, y + 0.02, light, shade(s.body, 0.6)],
    ]);
    for (let k = 0; k < 6; k++) dot(b, polar(r * 0.7, (k / 6) * TAU, y + 0.012), [0, 1, 0], r * 0.07, DOT_SIDES[L], light);
    const mid = y + 0.02 + (H - y - 0.02) * 0.45;
    gem(b, [0, mid, 0], r * 0.32, H - mid, mid - y - 0.018, 6, paint(s.warn[0], 0.5), light);
  },
  // basa de pilar gótico: zócalo redondo del radio de choque con filo de escarcha, dado de ocho caras y el toro del fuste
  prison(b, r, H, s, main, L) {
    const n = SIDES[L], stone = paint(s.body), dark = shade(s.body, 0.55), pale = shade(s.body, 1.25), frost = paint(main, s.glow);
    lathe(b, n, [
      [r, 0, r, 0.05, frost],
      [r, 0.05, r, 0.24, dark, stone],
      [r, 0.24, r * 0.93, 0.29, pale],
      [r * 0.93, 0.29, r * 0.84, 0.33, stone, dark],
    ]);
    lathe(b, 8, [
      [r * 0.86, 0.32, r * 0.86, 0.52, dark, stone],
      [r * 0.86, 0.52, r * 0.76, 0.58, pale],
      [r * 0.76, 0.58, 0, 0.58, stone],
    ], { flat: true });
    lathe(b, n, [
      [r * 0.7, 0.575, r * 0.76, 0.615, dark, stone],
      [r * 0.76, 0.615, r * 0.7, 0.655, pale, stone],
      [r * 0.6, 0.665, r * 0.6, 0.69, dark],
      [r * 0.67, 0.71, r * 0.62, 0.745, pale, stone],
      [r * 0.56, 0.75, r * 0.55, H, stone],
      [r * 0.55, H, 0, H, stone],
    ]);
    // hueco apuntado en cada cara del dado
    for (let k = 0; k < 8; k++) {
      const a = ((k + 0.5) / 8) * TAU, o = polar(1, a, 0), u = [-o[2], 0, o[0]], m = r * 0.86 * Math.cos(Math.PI / 8) + 0.003;
      const P = (x, y) => add(add([0, y, 0], o, m), u, x * r);
      const c = shade(s.body, 0.36);
      quadOut(b, P(-0.17, 0.36), P(0.17, 0.36), P(0.17, 0.43), P(-0.17, 0.43), o, c);
      triOut(b, P(-0.17, 0.43), P(0.17, 0.43), P(0, 0.5), o, c);
    }
  },
  // barril de barco: duelas de dos tonos, tres aros de hierro y la tapa hundida
  ship(b, r, H, s, main, L, index) {
    const n = SIDES[L], iron = paint(s.trim), dark = shade(s.trim, 0.55), wood = (k) => shade(main, 0.82 + 0.3 * fixed(k, index + 3));
    // panza: el radio de choque está a la altura de la bola
    const belly = [[r * 0.93, 0], [r * 0.985, 0.07], [r, 0.14], [r, H * 0.5], [r * 0.965, H * 0.78], [r * 0.9, H]];
    smooth(b, n, belly, (j) => wood(Math.floor(j / 2)));
    lathe(b, n, [[r * 0.9, H, r * 0.79, H, shade(main, 1.15)], [r * 0.79, H, r * 0.77, H - 0.035, shade(main, 0.45)], [r * 0.77, H - 0.035, 0, H - 0.035, shade(main, 0.75), shade(main, 0.9)]]);
    // aros: tiras anchas pegadas a la panza
    const at = (y) => { const k = belly.findIndex((p, i) => i && p[1] >= y), [r0, y0] = belly[k - 1], [r1, y1] = belly[k]; return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0); };
    for (const [y0, y1] of [[0.035, 0.085], [H * 0.46, H * 0.56], [H * 0.86, H * 0.96]]) {
      const a = at(y0), c = at(y1), out = 0.01;
      lathe(b, n, [[a, y0, a + out, y0, dark], [a + out, y0, c + out, y1, dark, iron], [c + out, y1, c, y1, iron]]);
    }
    // tapón y juntas de la tapa
    for (const g of [-0.36, 0, 0.36]) strip(b, [g * r, H - 0.031, -r * 0.62], [g * r, H - 0.031, r * 0.62], [0, 1, 0], 0.006, shade(main, 0.35));
    dot(b, polar(r * 0.4, 1 + index, H - 0.035), [0, 1, 0], r * 0.12, 6, paint(s.warn[0]), 0.012, 0.3);
  },
  // cementerio: lápidas y cruces por turnos, algo vencidas. Abajo, un bordillo bajo de piedra con musgo, del radio de choque
  mansion(b, r, H, s, main, L, index) {
    const n = SIDES[L], light = paint(main, s.glow), stone = paint(s.body), pale = paint(s.trim, 0.08), moss = 0x6f9455;
    const kerb = 0.16, foot = kerb - 0.01, turn = 0.3 * (fixed(index, 31) - 0.5), lean = 0.12 * (fixed(index, 33) - 0.5);
    const wet = blend(shade(s.body, 0.8).color, moss, 0.4, 0.05), green = blend(s.body, moss, 0.75, 0.05);
    lathe(b, n, [
      [r * 1.02, 0, r, 0.04, shade(s.body, 0.4), wet],
      [r, 0.04, r * 0.985, kerb - 0.018, wet, green],
      [r * 0.985, kerb - 0.018, r * 0.93, kerb, green],
      [r * 0.93, kerb, r * 0.8, kerb - 0.006, green, shade(moss, 0.7)],
      [r * 0.8, kerb - 0.006, 0, kerb + 0.012, shade(0x5f5040, 1), paint(moss, 0.05)],
    ], { mod: (a) => 1 + 0.012 * Math.sin(a * 5 + index) });
    // juntas entre las piedras del bordillo
    for (let k = 0; k < 9; k++) {
      const a = (Math.floor(((k + 0.3 * fixed(k, index)) / 9) * n) + 0.5) * (TAU / n), R = r * (1 + 0.012 * Math.sin(a * 5 + index)) + 0.003;
      strip(b, polar(R, a, 0.03), polar(R * 0.985, a, kerb - 0.022), polar(1, a, 0), 0.007, shade(s.body, 0.25));
    }
    // todo lo de arriba, girado y vencido hacia un lado
    const spin = ([x, y, z]) => spun([x + lean * (y - foot), y, z], turn), face = shade(s.body, 1, 0.16), shadow = shade(s.body, 0.62, 0.06);
    graveFlowers(b, r, kerb, turn, L, index);
    if (index % 2) {
      // cruz: palo ancho por abajo, brazos y, en el cruce, un rombo que brilla
      const t = r * 0.2, w = r * 0.25, arm = r * 0.82, lo = foot + (H - foot) * 0.5, hi = lo + r * 0.5, base = r * 0.4;
      const half = [[base, foot], [w, lo], [arm, lo - 0.012], [arm, hi + 0.012], [w, hi], [w * 1.12, H]];
      for (const g of [1, -1]) {
        const P = ([x, h], z) => spin([x * g, h, z * g]), M = ([x, h]) => [-x, h];
        const [f, e, a0, a1, c, top] = half;
        quad(b, P(M(f), t), P(f, t), P(e, t), P(M(e), t), shadow, face);
        quad(b, P(M(e), t), P(e, t), P(c, t), P(M(c), t), face);
        quad(b, P(M(c), t), P(c, t), P(top, t), P(M(top), t), face, pale);
        quad(b, P(e, t), P(a0, t), P(a1, t), P(c, t), face, pale);
        quad(b, P(M(a0), t), P(M(e), t), P(M(c), t), P(M(a1), t), face, pale);
        // canto de la mitad derecha de cada cara: entre las dos vueltas, el contorno entero
        const edge = [...half, [0, H]];
        for (let k = 0; k + 1 < edge.length; k++) quad(b, P(edge[k], t), P(edge[k], -t), P(edge[k + 1], -t), P(edge[k + 1], t), k === 1 ? shade(s.body, 0.5) : stone, pale);
        const cy = (lo + hi) / 2, z = t + 0.004, d = r * 0.19;
        quad(b, P([0, cy - d], z), P([d, cy], z), P([0, cy + d], z), P([-d, cy], z), light);
        strip(b, P([0, foot + 0.09], z), P([0, cy - d * 1.25], z), spun([0, 0, g], turn), r * 0.035, light);
      }
      return;
    }
    // lápida: losa de medio punto con marco y una cruz grabada por cada lado
    const hw = r * 0.82, t = r * 0.21, spring = H - hw * 0.86, arc = { low: 8, medium: 10, high: 14 }[L];
    const curve = [[hw, foot], ...Array.from({ length: arc + 1 }, (_, k) => [hw * Math.cos((k / arc) * Math.PI), spring + (H - spring) * Math.sin((k / arc) * Math.PI)]), [-hw, foot]];
    const inner = curve.map(([x, h], k) => (k === 0 || k === curve.length - 1 ? [x * 0.84, h] : [x * 0.84, spring + (h - spring) * 0.84]));
    const up = [0, foot], rise = ([, h]) => blend(shadow.color, face.color, Math.min(1, (h - foot) / ((H - foot) * 0.6)), 0.14);
    for (const g of [1, -1]) {
      const P = ([x, h], z) => spin([x * g, h, z * g]);
      for (let k = 0; k + 1 < curve.length; k++) {
        // marco en relieve, su canto y el fondo de la losa
        const tall = (h) => (h[1] > foot + 0.01 ? pale : blend(s.body, moss, 0.5));
        quad(b, P(curve[k], t), P(curve[k + 1], t), P(inner[k + 1], t), P(inner[k], t), tall(curve[k]), pale);
        tri(b, P(up, t), P(inner[k], t), P(inner[k + 1], t), shadow, rise(inner[k]), rise(inner[k + 1]));
        if (g > 0) quad(b, P(curve[k], t), P(curve[k], -t), P(curve[k + 1], -t), P(curve[k + 1], t), stone, pale);
      }
      const mid = foot + (H - foot) * 0.68, z = t + 0.004, n1 = spun([0, 0, g], turn);
      strip(b, P([0, foot + (H - foot) * 0.36], z), P([0, H - r * 0.26], z), n1, r * 0.06, light);
      strip(b, P([-hw * 0.4, mid], z + 0.001), P([hw * 0.4, mid], z + 0.001), n1, r * 0.06, light);
    }
  },
  // rebote de pinball: base metálica, cuello luminoso, anillo de solenoide, tapa ancha abombada con bombillitas y disco
  // central encendido. b.parts marca lo que se anima al golpearlo (aHit: 1 destella; 2 destella y baja)
  arcade(b, r, H, s, unused, L, index) {
    const main = s.lamps[index % s.lamps.length];
    const n = SIDES[L], capY = H - 0.15, metal = paint(s.body), dark = shade(s.body, 0.6), steel = paint(s.trim);
    const neck = paint(main, s.glow * 0.75), light = paint(main, s.glow), white = blend(main, 0xffffff, 0.7, s.glow);
    const part = (value, draw) => {
      const from = b.pos.length / 3;
      draw();
      b.parts.push([from, b.pos.length / 3, value]);
    };
    b.parts = [];
    lathe(b, n, [
      [r * 1.03, 0, r * 1.03, 0.03, steel],
      [r, 0.03, r, 0.18, dark, metal],
      [r, 0.18, r * 0.9, 0.2, steel],
      [r * 0.9, 0.2, r * 0.7, 0.2, dark],
    ]);
    part(1, () => lathe(b, n, [[r * 0.7, 0.2, r * 0.7, capY, neck, light]]));
    // anillo: aro metálico que abraza el cuello, justo bajo la tapa
    part(2, () => lathe(b, n, [
      [r * 0.68, capY - 0.07, r * 0.94, capY - 0.07, dark],
      [r * 0.94, capY - 0.07, r * 0.94, capY - 0.035, steel],
      [r * 0.94, capY - 0.035, r * 0.68, capY - 0.035, steel],
    ]));
    lathe(b, n, [[r * 0.68, capY, r * 1.14, capY, shade(s.body, 0.8)]]);
    part(1, () => lathe(b, n, [
      [r * 1.14, capY, r * 1.14, capY + 0.045, light],
      [r * 1.14, capY + 0.045, r * 0.95, capY + 0.095, shade(main, 0.85, s.glow * 0.3), shade(main, 0.95, s.glow * 0.35)],
      [r * 0.95, capY + 0.095, r * 0.55, H - 0.012, shade(main, 0.7, s.glow * 0.2), shade(main, 0.85, s.glow * 0.3)],
    ]));
    lathe(b, n, [[r * 0.55, H - 0.012, r * 0.44, H - 0.012, steel], [r * 0.44, H - 0.012, r * 0.4, H, steel]]);
    part(1, () => {
      lathe(b, n, [[r * 0.4, H, 0, H, light, white]]);
      // bombillitas en el hombro de la tapa, en el centro de sus caras
      const count = L === 'low' ? 8 : 10, t = 0.4, R = r * (0.95 - 0.4 * t), y = capY + 0.095 + (H - 0.012 - capY - 0.095) * t;
      const up = r * 0.4, rise = H - 0.012 - capY - 0.095;
      for (let k = 0; k < count; k++) {
        const a = (Math.floor((k / count) * n) + 0.5) * (TAU / n);
        dot(b, polar(R * Math.cos(Math.PI / n), a, y), [Math.cos(a) * rise, up, Math.sin(a) * rise], r * 0.075, DOT_SIDES[L], white, 0.006);
      }
    });
  },
};

// ---------- aspas ----------

/** Eje del aspa: los tramos van en fracciones de HUB_R y de `top` (alto del eje, m). */
function hub(b, L, top, segs, flat = false) {
  lathe(b, HUB_SIDES[L], segs.map(([r0, y0, r1, y1, ...c]) => [r0 * HUB_R, y0 * top, r1 * HUB_R, y1 * top, ...c]), { flat });
}

const SPINNERS = {
  // fémur: a la altura de la bola, las dos cabezas de cada punta y, entre ellas, una férula con los colores de aviso que
  // llena el grueso de choque; la caña del hueso va encima, más estrecha en medio, clavada con un tornillo de acero
  surgery(b, len, s, main, L, half) {
    const a = Math.min(0.125, len * 0.09), end = len / 2 - a, bone = (k) => shade(s.body, k, 0.06), dark = shade(s.body, 0.6);
    const count = Math.max(7, Math.min(9, 2 * Math.round(len / 0.7) + 1)), e = end - 0.01;
    for (let i = 0; i < count; i++) {
      const g = i % 2 ? 0 : s.warnGlow, c = s.warn[i % 2];
      log(b, -e + (2 * e * i) / count, -e + (2 * e * (i + 1)) / count, { half: half - 0.003, y1: 0.16, ch: 0.02, caps: [i === 0, i === count - 1] }, shade(c, 0.85, g), paint(c, g));
    }
    // caña: punto de la superficie en x, con el ángulo q desde arriba
    const at = (x, q, out = 0) => {
      const k = Math.abs(x / end) ** 4, ry = 0.115 + 0.03 * k + out, rz = half * (0.5 + 0.44 * k) + out;
      return [x, 0.2 + ry * Math.cos(q), rz * Math.sin(q)];
    };
    const steps = { low: 8, medium: 12, high: 16 }[L], sides = { low: 8, medium: 10, high: 14 }[L];
    skin(b, Array.from({ length: steps + 1 }, (_, i) => {
      const u = (2 * i) / steps - 1; // más anillos hacia las puntas, donde se ensancha
      return Array.from({ length: sides }, (_, j) => at(end * Math.sign(u) * Math.abs(u) ** 0.7, (j / sides) * TAU));
    }), (i, j) => bone(0.8 + 0.2 * Math.cos((j / sides) * TAU)), { caps: [true, true] });
    // cabezas: [altura, tamaño, lo cuadradas que son]
    const rows = { low: [[0.02, 1, 7], [0.19, 1, 7], [0.31, 0.9, 2.6], [0.38, 0.58, 2], [0.405, 0, 2]], medium: [[0.02, 0.96, 7], [0.05, 1, 7], [0.18, 1, 7], [0.27, 0.96, 3], [0.34, 0.8, 2.2], [0.385, 0.5, 2], [0.405, 0, 2]] };
    rows.high = rows.medium;
    for (const g of [-1, 1]) {
      for (const f of [-1, 1]) boneKnob(b, g * end, f * half * 0.5, a, half * 0.5 + 0.003, { low: 12, medium: 12, high: 16 }[L], rows[L], (y) => bone(y < 0.1 ? 0.72 : y < 0.25 ? 0.9 : 1.02));
      // surcos y poros cerca de las cabezas
      const x = end - a - 0.03, run = Math.min(0.2, (x - 0.16) * 0.6);
      for (const q of [-0.62, 0.62]) strip(b, at(g * x, q, 0.004), at(g * (x - run), q * 0.95, 0.004), [0, Math.cos(q), Math.sin(q)], 0.006, dark, bone(0.85));
      for (const [k, q, w] of [[0, 0.1, 0.013], [0.3, -0.22, 0.009], [0.55, 0.16, 0.008]]) dot(b, at(g * (x - run * k), q), [0, Math.cos(q), Math.sin(q)], w, 6, dark, 0.004, 0.05);
    }
    // tornillo: arandela, cuello con rosca y cabeza con su cruz
    const steel = paint(s.trim), shadow = shade(s.trim, 0.45), top = 0.46;
    lathe(b, HUB_SIDES[L], [
      [0.13, 0.28, 0.13, 0.33, shadow, steel], [0.13, 0.33, 0.07, 0.338, steel],
      [0.055, 0.338, 0.066, 0.353, shadow, steel], [0.066, 0.353, 0.055, 0.368, steel, shadow],
      [0.085, 0.37, 0.11, 0.395, shadow, steel], [0.11, 0.395, 0.1, 0.43, steel], [0.1, 0.43, 0.075, top, steel, shade(s.trim, 1.2)], [0.075, top, 0, top, shade(s.trim, 1.2)],
    ]);
    strip(b, [-0.055, top + 0.002, 0], [0.055, top + 0.002, 0], [0, 1, 0], 0.013, shade(s.trim, 0.22));
    strip(b, [0, top + 0.003, -0.055], [0, top + 0.003, 0.055], [0, 1, 0], 0.013, shade(s.trim, 0.22));
  },
  // bola de preso: un poste con argolla y, a cada lado, la cadena tirante hasta su bola de hierro. La barra de aviso es lo
  // que choca, de punta a punta
  prison(b, len, s, main, L, half) {
    const iron = shade(s.body, 0.6), dark = shade(s.body, 0.38), rust = paint(s.trim), rusty = shade(s.trim, 0.7), frost = paint(main, s.glow);
    warnBar(b, len, s, { ch: 0.04, half });
    lathe(b, HUB_SIDES[L], [
      [0.25, 0, 0.25, 0.36, dark, iron], [0.25, 0.36, 0.15, 0.42, iron], [0.11, 0.42, 0.09, 0.68, rusty, rust],
      [0.15, 0.68, 0.15, 0.75, frost], [0.15, 0.75, 0, 0.84, iron, rust],
    ]);
    const top = SPINNER_LIFT + SPINNER_H, R = Math.min(0.148, half), ball = Math.max(0.3, len / 2 - 0.152), steps = { low: 6, medium: 8, high: 10 }[L];
    const pts = Array.from({ length: steps + 1 }, (_, i) => { const a = -0.9 + ((Math.PI / 2 + 0.9) * i) / steps; return [i === steps ? 0 : Math.cos(a) * R, top + 0.1 + Math.sin(a) * R]; });
    for (const g of [-1, 1]) {
      moved(b, g * ball, 0, 0, () => {
        smooth(b, HUB_SIDES[L], pts, (j, k) => (k === 2 ? rust : iron));
        torus(b, 0.03, 0.012, top + 0.1 + R + 0.005, 8, 4, () => rust);
      });
      // eslabones: tumbado y de canto, por turnos
      const from = 0.24, run = ball - R * 0.7 - from, n = Math.max(1, Math.round(run / 0.13));
      for (let k = 0; k < n; k++) {
        const x = g * (from + (run * (k + 0.5)) / n), hx = (run / n) * 0.58;
        if (k % 2) box(b, [x - hx, x + hx], [top - 0.01, top + 0.075], [-0.016, 0.016], rust);
        else box(b, [x - hx, x + hx], [top - 0.01, top + 0.035], [-0.045, 0.045], rusty, rust);
      }
    }
  },
  // cabrestante: la barra con franjas de aviso y zunchos de latón, y en medio el tambor de madera con sus duelas
  ship(b, len, s, main, L) {
    warnBar(b, len, s, { ch: 0.05, band: s.warn[0], inset: 0.008 });
    hub(b, L, 0.8, [
      [1.02, 0, 0.98, 0.08, shade(s.trim, 0.5), paint(s.trim)],
      [0.9, 0.09, 0.66, 0.36, shade(s.wood, 0.6), paint(s.wood)],
      [0.66, 0.36, 0.62, 0.62, paint(s.wood), shade(s.wood, 1.15)],
      [0.92, 0.64, 1.02, 0.76, shade(s.wood, 0.8), paint(s.wood)],
      [1.02, 0.76, 1.02, 0.88, paint(s.warn[0], s.warnGlow)],
      [0.98, 0.9, 0.4, 0.97, paint(s.wood), shade(s.wood, 1.2)],
      [0.4, 0.97, 0, 1, paint(s.warn[0], s.warnGlow)],
    ]);
    // guardainfantes: los refuerzos verticales del tambor
    const ribs = L === 'low' ? 5 : 8;
    for (let k = 0; k < ribs; k++) {
      const a = ((k + 0.5) / ribs) * TAU, out = polar(1, a, 0);
      strip(b, polar(HUB_R * 0.72, a, 0.3), polar(HUB_R * 0.68, a, 0.5), out, 0.022, shade(s.wood, 0.45), shade(s.wood, 0.7));
    }
  },
  // flipper: cuerpo de metal con la goma de neón a todo el largo (lo que toca la bola) y, encima, dos palas afiladas
  arcade(b, len, s, main, L) {
    const H = WALL_HALF, end = len / 2, y0 = SPINNER_LIFT, top = SPINNER_LIFT + SPINNER_H, ch = 0.035;
    const skirt = paint(s.warn[1]), rubber = paint(s.warn[0], s.warnGlow), steel = paint(s.trim), light = paint(main, s.glow);
    // sección de la barra: [y, z] de un costado al otro, y el color de cada banda
    const side = [[y0, H], [0.11, H], [0.24, H], [top - ch, H], [top, H - ch]];
    const ring = [...side, ...side.map(([y, z]) => [y, -z]).reverse()];
    const bands = [skirt, rubber, skirt, steel, shade(s.body, 1.2), steel, skirt, rubber, skirt];
    for (let k = 0; k + 1 < ring.length; k++) {
      const [ya, za] = ring[k], [yb, zb] = ring[k + 1];
      quad(b, [-end, ya, za], [end, ya, za], [end, yb, zb], [-end, yb, zb], bands[k]);
    }
    // tapas: abanico desde el centro de la sección (sus costados tienen varios puntos en línea)
    const mid = [(y0 + top) / 2, 0];
    for (let k = 0; k < ring.length; k++) {
      const q = ring[k], r = ring[(k + 1) % ring.length];
      tri(b, [end, ...mid], [end, ...r], [end, ...q], skirt);
      tri(b, [-end, ...mid], [-end, ...q], [-end, ...r], skirt);
    }
    // palas: anchas junto al eje y redondeadas en la punta, con canto de neón y tornillo
    const far = end - 0.012, deck = top + 0.07;
    const half = [[HUB_R * 0.8, H - 0.012], [Math.max(HUB_R * 0.9, far - 0.09), H * 0.55], [far - 0.03, H * 0.42], [far, H * 0.18]];
    const outline = [...half, ...half.map(([x, z]) => [x, -z]).reverse()];
    for (const g of [-1, 1]) {
      // en el lado -x se recorre al revés para que las caras sigan mirando hacia fuera
      const pts = g > 0 ? outline : [...outline].reverse();
      const at = ([x, z], y) => [g * x, y, z];
      for (let k = 0; k < pts.length; k++) {
        const p = pts[k], q = pts[(k + 1) % pts.length];
        quad(b, at(p, top), at(q, top), at(q, deck), at(p, deck), light);
      }
      for (let k = 1; k + 1 < pts.length; k++) tri(b, at(pts[0], deck), at(pts[k], deck), at(pts[k + 1], deck), steel);
      dot(b, [g * (far - 0.06), deck, 0], [0, 1, 0], H * 0.24, DOT_SIDES[L], paint(s.body), 0.002, 0.3);
    }
    hub(b, L, 0.56, [
      [1, 0, 1, 0.12, skirt],
      [1, 0.12, 1, 0.24, rubber],
      [1, 0.24, 0.8, 0.3, skirt],
      [0.62, 0.3, 0.62, 0.8, shade(s.body, 0.8), paint(s.body)],
      [0.86, 0.8, 0.86, 0.88, light],
      [0.86, 0.88, 0.55, 1, steel],
      [0.55, 1, 0, 1, paint(s.body)],
    ]);
    dot(b, [0, 0.56, 0], [0, 1, 0], HUB_R * 0.3, DOT_SIDES[L], rubber, 0.002, 0.4);
  },
  // lámpara de forja caída. A la altura de la bola, un brazo macizo de hierro que llena el largo y el grueso de choque, con
  // un filete de latón; encima, volutas y velas en copas (su luz tiñe el hierro: es lo que avisa del peligro) y, en el
  // centro, el aro con lágrimas de cristal y la cadena de la que colgaba
  mansion(b, len, s, main, L) {
    const [brass, iron] = s.warn, low = L === 'low', high = L === 'high', end = len / 2, metal = paint(iron), bright = shade(iron, 1.7), gold = paint(brass, s.warnGlow);
    // velas: de la punta hacia el eje, a cada lado
    const from = HUB_R + 0.1, tip = end - 0.092, spots = Math.max(1, Math.round((tip - from) / (low ? 0.42 : 0.4))), step = (tip - from) / spots;
    const flames = [-1, 1].flatMap((g) => Array.from({ length: spots }, (_, k) => g * (tip - k * step))).sort((p, q) => p - q);
    // brazo: sección moldurada (medio círculo a la altura de la bola y nervio arriba); más estaciones donde cae la luz
    const near = (x) => Math.max(0, ...flames.map((f) => 1 - Math.abs(x - f) / 0.12));
    const xs = [...new Set([-end, end, ...flames.flatMap((f) => [f - 0.12, f, f + 0.12])])].filter((x) => Math.abs(x) <= end).sort((p, q) => p - q);
    const H = WALL_HALF, half = [[0.02, H * 0.5], [0.07, H * 0.74], [0.1, H], [0.162, H], [0.19, H * 0.66], [0.225, H * 0.3], [0.285, H * 0.26]];
    const ring = [...half, ...half.map(([y, z]) => [y, -z]).reverse()], base = [0.5, 0.9, 1.2, 1.4, 1.9, 1.4, 2];
    const lit = (x, k) => {
      const i = k < half.length ? k : ring.length - 1 - k, w = near(x) ** 2 * [0, 0, 0, 0.12, 0.5, 0.75, 1][i];
      return blend(shade(iron, base[i]).color, 0xff9a3c, 0.55 * w, 0.05 + 0.55 * w);
    };
    for (let i = 0; i + 1 < xs.length; i++) {
      for (let k = 0; k + 1 < ring.length; k++) {
        const [ya, za] = ring[k], [yb, zb] = ring[k + 1], [x0, x1] = [xs[i], xs[i + 1]];
        const v = [[x0, ya, za], [x1, ya, za], [x1, yb, zb], [x0, yb, zb]], c = [lit(x0, k), lit(x1, k), lit(x1, k + 1), lit(x0, k + 1)];
        tri(b, v[0], v[1], v[2], c[0], c[1], c[2]);
        tri(b, v[0], v[2], v[3], c[0], c[2], c[3]);
      }
    }
    for (let k = 0; k < ring.length; k++) {
      const p = ring[k], q = ring[(k + 1) % ring.length];
      tri(b, [end, 0.13, 0], [end, ...q], [end, ...p], metal);
      tri(b, [-end, 0.13, 0], [-end, ...p], [-end, ...q], metal);
    }
    for (const g of [-1, 1]) strip(b, [-end, 0.131, g * (H + 0.002)], [end, 0.131, g * (H + 0.002)], [0, 0, g], 0.007, gold);
    // volutas de forja en relieve por los costados: una C a cada lado de cada vela
    const arcs = low ? 4 : 8, relief = shade(iron, 3, 0.15);
    for (const x of flames) {
      for (const g of [-1, 1]) {
        for (const e of [-1, 1]) {
          const at = (i) => {
            const a = Math.PI * (0.5 + (1.5 * i) / arcs), R = 0.027 * (1 - 0.35 * (i / arcs));
            return [Math.max(-end + 0.01, Math.min(end - 0.01, x + e * (0.052 - Math.cos(a) * R))), 0.131 + Math.sin(a) * R, g * (H + 0.003)];
          };
          for (let i = 0; i < arcs; i++) strip(b, at(i), at(i + 1), [0, 0, g], 0.0055, relief);
        }
      }
    }
    // velas en sus copas, con pie, y entre una y otra una voluta doble con su lágrima
    const sides = high ? 7 : low ? 5 : 6, curl = low ? 7 : high ? 14 : 10;
    const drop = (c, k = 1) => gem(b, c, 0.021 * k, 0.026 * k, 0.062 * k, low ? 4 : 5, paint(0xffffff, 0.8), paint(0xa9cdf5, 0.55));
    flames.forEach((x, k) => candle(b, [x, 0.275, 0], 0.034, 0.15 + 0.06 * fixed(k, 6), sides, { dish: 0.088, brass }));
    for (const g of [-1, 1]) {
      for (let k = 0; k < spots; k++) {
        // voluta: sube del brazo, se arquea y se enrosca hacia la vela de fuera
        const mid = tip - (k + 0.5) * step, R = Math.min(0.1, step * 0.3), cy = 0.29 + R;
        const pts = [[g * (mid - R * 1.25), 0.262, 0]];
        for (let i = 0; i <= curl; i++) {
          const a = Math.PI * (1.15 - (2.35 * i) / curl), rad = R * (1 - 0.62 * (i / curl));
          pts.push([g * (mid + Math.cos(a) * rad), cy + Math.sin(a) * rad, 0]);
        }
        rail(b, pts, 0.0145, [0, 0, 1], bright, { sides: low ? 3 : 4 });
        drop([g * mid, cy - 0.012, 0], 0.8);
      }
    }
    // centro: fuste de forja, aro con velas y lágrimas, y remate de latón
    hub(b, L, 0.7, [
      [0.95, 0, 0.8, 0.12, shade(iron, 0.6), metal],
      [0.8, 0.12, 0.42, 0.42, metal, blend(iron, 0xff9a3c, 0.3, 0.3)],
      [0.42, 0.42, 0.3, 0.74, blend(iron, 0xff9a3c, 0.45, 0.45), bright],
      [0.46, 0.76, 0.46, 0.83, gold],
      [0.3, 0.83, 0.16, 0.97, bright, gold],
      [0.16, 0.97, 0, 1, gold],
    ]);
    const hoop = 0.225, hoopY = 0.44, round = low ? 10 : 16, crown = low ? 4 : 6;
    rail(b, Array.from({ length: round }, (_, k) => polar(hoop, (k / round) * TAU, hoopY)), 0.02, [0, 1, 0], bright, { closed: true });
    for (let k = 0; k < crown; k++) {
      const a = ((k + 0.5) / crown) * TAU, next = a + TAU / crown / 2;
      candle(b, polar(hoop, a, hoopY + 0.008), 0.026, 0.1 + 0.025 * fixed(k, 12), sides - 1, { dish: 0.05, brass });
      drop(polar(hoop + 0.004, next, hoopY - 0.045));
      // radios que sujetan el aro al fuste
      if (k % 2 === 0) rail(b, [polar(0.06, a, 0.52), polar(0.15, a, 0.5), polar(hoop, a, hoopY)], 0.012, [-Math.sin(a), 0, Math.cos(a)], bright, { sides: 3 });
    }
    // cadena: sale del remate y cae sobre el brazo, eslabón a eslabón
    const links = low ? 4 : 7, reach = Math.min(0.62, end - 0.2);
    const hang = (u) => [0.03 + reach * u, 0.7 - 0.36 * u ** 0.8 - 0.05 * Math.sin(u * Math.PI), 0.02 + 0.075 * u];
    for (let k = 0; k < links; k++) {
      const p = hang(k / links), q = hang((k + 1) / links), t = unit(sub(q, p)), l = Math.hypot(...sub(q, p)) * 0.62, c = p.map((v, i) => (v + q[i]) / 2);
      const u = unit(cross(k % 2 ? [0, 0, 1] : [0, 1, 0], t)), m = low ? 6 : 8;
      rail(b, Array.from({ length: m }, (_, i) => add(add(c, t, Math.cos((i / m) * TAU) * l), u, Math.sin((i / m) * TAU) * l * 0.5)), 0.011, cross(t, u), k % 2 ? bright : gold, { sides: 3, closed: true });
    }
  },
  // balancín: viga a tramos claros y oscuros con zunchos, sobre un poste con herraje; dos tirantes de hierro a las
  // puntas y, en una, el contrapeso (una piedra zunchada, por encima de la bola)
  mine(b, len, s, main, L) {
    const surf = rusticSurf(b), top = 0.7, y = SPINNER_LIFT + SPINNER_H, iron = paint(MINE_IRON), dark = shade(MINE_IRON, 0.65);
    surf.as(SURF.wood, () => warnBar(b, len, s, { ch: 0.03, inset: 0.008 }), (p) => [p[0], (p[1] + p[2]) / 0.17 + 0.3], 2);
    surf.as(SURF.iron, () => {
      for (const side of [-1, 1]) {
        for (const [a, c] of [[len / 2 - 0.075, len / 2], [HUB_R + 0.03, HUB_R + 0.085]]) log(b, Math.min(side * a, side * c), Math.max(side * a, side * c), { ch: 0.03 }, dark, iron);
        // tirante de la cabeza del poste a la punta
        cord(b, [[side * 0.06, top - 0.07, 0], [side * (len / 2 - 0.04), y - 0.004, 0]], 0.014, iron);
        for (const z of [-0.09, 0.09]) rivet(b, [side * (len / 2 - 0.0375), y, z], [0, 1, 0], 0.018, paint(0x9aa0a8));
      }
    });
    surf.as(SURF.wood, () => hub(b, L, top, [
      [1, 0, 0.98, 0.1, shade(s.wood, 0.5), shade(s.wood, 0.8)],
      [0.72, 0.12, 0.62, 0.86, shade(s.wood, 0.75), paint(s.wood)],
    ]), (p) => [p[1], (Math.atan2(p[2], p[0]) / TAU) * 8 + 8], 4);
    surf.as(SURF.iron, () => hub(b, L, top, [
      [0.74, 0.86, 0.74, 0.96, dark, iron],
      [0.74, 0.96, 0.3, 1, iron],
      [0.3, 1, 0.24, 1.07, paint(0x9aa0a8)],
      [0.24, 1.07, 0, 1.09, paint(0x9aa0a8)],
    ]));
    const cx = len / 2 - 0.17, hx = 0.085, hz = 0.1;
    surf.as(SURF.rock, () => {
      const start = b.pos.length;
      block(b, hx * 2, 0.17, hz * 2, 0.025, shade(main, 0.7), paint(main), blend(main, s.trim, 0.4));
      for (let i = start; i < b.pos.length; i += 3) {
        b.pos[i] += cx;
        b.pos[i + 1] += y - 0.002;
      }
    });
    surf.as(SURF.iron, () => {
      for (const g of [-1, 1]) strip(b, [cx, y, g * (hz + 0.002)], [cx, y + 0.148, g * (hz + 0.002)], [0, 0, g], 0.022, dark, iron);
      strip(b, [cx, y + 0.17, -hz + 0.024], [cx, y + 0.17, hz - 0.024], [0, 1, 0], 0.022, iron);
    });
  },
  mushroom(b, len, s, main, L) {
    const gold = 0xe8b83c;
    warnBar(b, len, s, { band: gold, inset: 0.008 });
    hub(b, L, 0.62, [
      [1, 0, 0.92, 0.12, shade(s.wood, 0.5), shade(s.wood, 0.9)],
      [0.84, 0.14, 0.8, 0.72, shade(s.wood, 0.9), paint(s.wood)],
      [0.92, 0.74, 0.92, 0.84, paint(gold)],
      [0.74, 0.86, 0.72, 1, paint(s.body)],
      [0.72, 1, 0, 1, shade(s.body, 0.7)],
    ]);
    // sombrero de seta, con láminas y lunares
    const y = 0.6, skirt = y + 0.03, top = y + 0.2, R = HUB_R, n = HUB_SIDES[L] + 4;
    smooth(b, n, [[HUB_R * 0.6, y], [R, y + 0.01]], (j) => (j % 2 ? paint(main, s.glow * 1.5) : shade(main, 0.4, s.glow)));
    smooth(b, n, [[R, y + 0.01], ...dome(R, skirt, top, 4)], (j, k) => (k === 0 ? shade(main, 0.6, s.glow) : paint(main, s.glow)));
    for (let k = 0; k < 5; k++) {
      const a = (Math.floor((k / 5) * n) + 0.5) * (TAU / n), el = 0.6, h = top - skirt;
      dot(b, polar(R * Math.cos(el) * 0.97, a, skirt + h * Math.sin(el) * 0.97), [(Math.cos(a) * Math.cos(el)) / R, Math.sin(el) / h, (Math.sin(a) * Math.cos(el)) / R], k % 2 ? 0.026 : 0.036, DOT_SIDES[L], paint(s.trim, s.glow));
    }
  },
  totem(b, len, s, main, L) {
    // tronco a franjas pintadas, con vueltas de cuerda en las puntas y junto al eje
    const round = { ch: 0.09 };
    warnBar(b, len, s, { ...round, inset: 0.01 });
    for (const side of [-1, 1]) {
      for (const end of [len / 2, HUB_R + 0.13]) {
        for (let k = 0; k < 2; k++) {
          const a = side * (end - 0.04 * (k + 1)), c = side * (end - 0.04 * k);
          log(b, Math.min(a, c), Math.max(a, c), round, k % 2 ? shade(s.trim, 0.7) : paint(s.trim));
        }
      }
    }
    // tótem: dos caras con ojos encendidos y corona de plumas
    const top = 0.66;
    hub(b, L, top, [
      [1, 0, 0.95, 0.1, shade(s.wood, 0.5), shade(s.wood, 0.8)],
      [0.88, 0.12, 0.84, 0.55, shade(s.wood, 0.9), paint(s.wood)],
      [0.98, 0.57, 0.98, 0.64, paint(s.trim)],
      [0.84, 0.66, 0.9, 0.96, paint(s.body), shade(s.body, 1.15)],
      [0.9, 0.96, 0, 1, paint(main)],
    ]);
    for (const face of [Math.PI / 2, -Math.PI / 2]) {
      for (const e of [face - 0.42, face + 0.42]) {
        dot(b, polar(HUB_R * 0.86, e, 0.54), polar(1, e, 0), 0.036, DOT_SIDES[L], shade(s.wood, 0.35), 0.012);
        dot(b, polar(HUB_R * 0.86, e, 0.54), polar(1, e, 0), 0.021, DOT_SIDES[L], paint(main, 0.9), 0.02);
      }
    }
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TAU;
      spike(b, polar(HUB_R * 0.7, a, top - 0.045), polar(HUB_R * 0.95, a, k % 3 ? SPINNER_TOP - 0.05 : SPINNER_TOP), 0.034, 4, paint(s.colors[k % s.colors.length]), paint(s.warn[k % 2]));
    }
  },
  buoy(b, len, s, main, L) {
    // la que gustó al usuario, con los escalones del eje ya cerrados
    warnBar(b, len, s);
    hub(b, L, SPINNER_TOP, [
      [1, 0, 1, 0.12, shade(main, 0.6)],
      [0.8, 0.12, 0.8, 0.45, paint(s.trim)],
      [0.8, 0.45, 0.8, 0.75, paint(main)],
      [0.62, 0.75, 0.62, 0.92, paint(s.lamp, s.glow)],
      [0.75, 0.92, 0, 1, paint(main)],
    ]);
  },
  ice(b, len, s, main, L) {
    // banco de hielo a dos tonos (da el grueso de choque) del que salen estalagmitas: altas en el eje y bajas en la punta
    warnBar(b, len, s, { ch: 0.06 });
    const y = SPINNER_LIFT + SPINNER_H - 0.08, rows = Math.max(3, Math.round(len / 0.24));
    const white = paint(0xffffff, s.glow + 0.35), ice = paint(main, s.glow);
    for (const side of [-1, 1]) {
      for (let k = 0; k < rows; k++) {
        const u = (k + 0.6) / rows, x = side * (HUB_R * 0.7 + (len / 2 - HUB_R * 0.7 - 0.09) * u), z = k % 2 ? 0.045 : -0.045;
        const tall = 0.18 + (1 - u) * 0.26 + 0.07 * fixed(k, side + 2), w = 0.048 + 0.028 * (1 - u);
        spike(b, [x, y, z], [x + side * 0.02, Math.min(SPINNER_TOP, y + tall), z * 0.5], w, 6, ice, white);
        spike(b, [x - side * 0.05, y, -z], [x - side * 0.05, y + tall * 0.55, -z], w * 0.65, 5, paint(s.trim, s.glow), white);
      }
    }
    // aguja central, rodeada de otras seis
    hub(b, L, 0.44, [
      [1, 0, 0.94, 0.5, shade(main, 0.6), ice],
      [0.94, 0.5, 0.6, 1, ice, paint(s.body)],
      [0.6, 1, 0, 1, paint(s.body)],
    ], true);
    for (let k = 0; k < 6; k++) spike(b, polar(HUB_R * 0.48, (k / 6) * TAU, 0.32), polar(HUB_R * 0.7, (k / 6) * TAU, 0.6 + 0.1 * fixed(k, 5)), 0.055, 6, ice, white);
    spike(b, [0, 0.34, 0], [0, SPINNER_TOP, 0], 0.1, 6, ice, white);
  },
  cactus(b, len, s, main, L) {
    const gold = 0xf2b632, iron = 0x4a4048, top = 0.62;
    warnBar(b, len, s, { band: iron, inset: 0.008 });
    hub(b, L, top, [
      [1, 0, 0.9, 0.14, shade(s.wood, 0.5), shade(s.wood, 0.9)],
      [0.84, 0.16, 0.8, 0.7, shade(s.wood, 0.9), paint(s.wood)],
      [0.95, 0.72, 0.95, 0.84, paint(iron)],
      [0.8, 0.86, 0.78, 1, paint(s.wood)],
      [0.78, 1, 0, 1, shade(s.wood, 1.25)],
    ]);
    // estrella dorada de cinco puntas, gruesa y cerrada, sobre el eje
    const y0 = top + 0.004, y1 = top + 0.05, at = (k, y) => polar(k % 2 ? 0.1 : 0.25, (k / 10) * TAU, y);
    for (let k = 0; k < 10; k++) {
      const j = (k + 1) % 10;
      tri(b, at(k, y1), [0, top + 0.13, 0], at(j, y1), paint(gold, 0.3), paint(0xfff0b0, 0.5), paint(gold, 0.3));
      quad(b, at(k, y0), at(k, y1), at(j, y1), at(j, y0), shade(gold, 0.7, 0.15));
      tri(b, at(k, y0), at(j, y0), [0, y0, 0], shade(gold, 0.5));
    }
    for (let k = 0; k < 5; k++) gem(b, polar(0.235, (k / 5) * TAU, top + 0.06), 0.02, 0.022, 0.022, 5, paint(main, s.glow + 0.2));
  },
  basalt(b, len, s, main, L) {
    warnBar(b, len, s, { ch: 0.07 });
    const y = SPINNER_LIFT + SPINNER_H, ember = paint(main, s.glow), hot = paint(0xffe08a, s.glow);
    // veta de lava en zigzag y cuchillas de obsidiana a lo largo
    const steps = Math.max(4, Math.round(len / 0.25));
    for (const side of [-1, 1]) {
      const vein = (i) => [side * (HUB_R * 0.8 + ((len / 2 - 0.03 - HUB_R * 0.8) * i) / steps), y + 0.003, i % 2 ? 0.03 : -0.03];
      for (let k = 0; k < steps; k++) {
        strip(b, vein(k), vein(k + 1), [0, 1, 0], 0.016, ember, hot);
        if (k % 2) continue;
        for (const g of [-1, 1]) {
          const x = side * (HUB_R + 0.04 + ((len / 2 - HUB_R - 0.16) * (k + 0.5)) / steps);
          spike(b, [x, y - 0.07, g * 0.085], [x + side * 0.07, y + 0.13 + 0.06 * fixed(k, g + 2), g * 0.1], 0.04, 4, shade(s.body, 0.4), ember);
        }
      }
    }
    hub(b, L, 0.56, [
      [1, 0, 0.94, 0.3, shade(s.body, 0.45), paint(s.body)],
      [0.94, 0.3, 0.88, 0.36, ember],
      [0.88, 0.36, 0.94, 0.42, ember],
      [0.94, 0.42, 0.72, 0.92, paint(s.body), paint(s.trim)],
      [0.72, 0.92, 0, 1, ember, hot],
    ], true);
    // garras alrededor de un núcleo
    gem(b, [0, 0.66, 0], 0.1, 0.13, 0.13, 6, hot, ember);
    for (let k = 0; k < 6; k++) spike(b, polar(HUB_R * 0.54, (k / 6) * TAU, 0.44), polar(HUB_R * 0.8, (k / 6) * TAU, 0.78), 0.042, 4, shade(s.body, 0.35), paint(s.trim, s.glow * 0.4));
  },
  neon(b, len, s, main, L) {
    warnBar(b, len, s, { ch: 0.03 });
    const y = SPINNER_LIFT + SPINNER_H + 0.003, light = paint(main, s.glow), other = paint(s.colors[1], s.glow);
    // flechas de energía hacia las puntas y líneas de luz en los costados
    const count = Math.max(2, Math.round((len / 2 - HUB_R) / 0.22));
    for (const side of [-1, 1]) {
      for (const g of [-1, 1]) {
        for (let k = 0; k < count; k++) {
          const x = side * (HUB_R + 0.05 + ((len / 2 - HUB_R - 0.14) * k) / count);
          strip(b, [x, y, g * 0.1], [x + side * 0.09, y, 0], [0, 1, 0], 0.014, light);
        }
        strip(b, [side * HUB_R, 0.24, g * (WALL_HALF + 0.003)], [side * (len / 2 - 0.01), 0.24, g * (WALL_HALF + 0.003)], [0, 0, g], 0.012, other);
      }
    }
    hub(b, L, 0.56, [
      [1, 0, 1, 0.07, light],
      [0.86, 0.07, 0.86, 0.7, shade(s.body, 0.7), paint(s.body)],
      [0.96, 0.72, 0.96, 0.82, light],
      [0.8, 0.84, 0.72, 1, paint(s.body)],
      [0.72, 1, 0, 1, shade(s.body, 0.6)],
    ]);
    gem(b, [0, 0.7, 0], 0.09, 0.14, 0.14, 6, paint(0xffffff, s.glow), light);
    torus(b, 0.17, 0.016, 0.7, HUB_SIDES[L] * 2, 4, (j) => (j % 4 < 2 ? light : other));
  },
  // rastrillo de crupier: brazo de caoba con virolas de latón (los dos colores de aviso, en tramos simétricos), puntas
  // de latón redondeadas con la pala del rastrillo de pie, vetas a lo largo y el eje de latón torneado con su bola
  casino(b, len, s, main, L) {
    const ch = 0.03, half = len / 2, brass = s.warn[0], wood = s.warn[1], tipLen = 0.07;
    const ferrule = [HUB_R + 0.02, HUB_R + 0.075], far = [Math.max(HUB_R + 0.1, half - 0.24), Math.max(HUB_R + 0.15, half - 0.19)];
    const cuts = [0, ferrule[0], ferrule[1], far[0], far[1], half - tipLen];
    const col = [wood, brass, wood, brass, wood];
    for (const side of [-1, 1]) {
      for (let i = 0; i + 1 < cuts.length; i++) {
        const a = side * cuts[i], c = side * cuts[i + 1];
        log(b, Math.min(a, c), Math.max(a, c), { ch, caps: [false, false] }, shade(col[i], col[i] === wood ? 0.75 : 0.8, col[i] === brass ? s.warnGlow : 0), paint(col[i], col[i] === brass ? s.warnGlow : 0));
      }
      rakeTip(b, half - tipLen, half, 0.03, ch, L === 'low' ? 2 : 3, brass, s.trim, side);
      // vetas de la caoba por arriba
      const y = SPINNER_LIFT + SPINNER_H + 0.0015;
      for (const [x0, x1] of [[ferrule[1], far[0]], [far[1], half - tipLen]]) {
        if (x1 - x0 < 0.04) continue;
        for (const [z, k] of [[-0.06, 0.55], [0.015, 0.62], [0.07, 0.5]]) strip(b, [side * (x0 + 0.01), y, z], [side * (x1 - 0.01), y, z + 0.012 * Math.sin(x1 * 9 + k * 5)], [0, 1, 0], 0.0035, shade(s.wood, k));
      }
      // pala del rastrillo: hoja de latón de pie junto a la punta, con el canto de arriba más claro
      const px = side * (half - tipLen - 0.035), yy = SPINNER_LIFT + SPINNER_H;
      box(b, [px - 0.014, px + 0.014], [yy - 0.002, yy + 0.12], [-WALL_HALF + 0.012, WALL_HALF - 0.012], shade(s.trim, 0.85, s.warnGlow), paint(s.warn[0], s.warnGlow));
    }
    // eje: base ancha de latón, fuste, collar de caoba y bola de latón pulido
    hub(b, L, 0.7, [
      [1, 0, 0.94, 0.08, shade(s.trim, 0.55), shade(s.trim, 0.85)],
      [0.6, 0.1, 0.5, 0.78, shade(s.trim, 0.85), paint(s.trim)],
      [0.72, 0.8, 0.72, 0.9, paint(s.wood), shade(s.wood, 0.8)],
      [0.72, 0.9, 0.3, 1, paint(s.warn[0])],
    ]);
    const R = 0.085, cy = SPINNER_TOP - R - 0.002, steps = L === 'high' ? 8 : 6;
    smooth(b, HUB_SIDES[L], Array.from({ length: steps + 1 }, (_, i) => {
      const e = -Math.PI / 2 + (i / steps) * Math.PI;
      return [i === 0 || i === steps ? 0 : R * Math.cos(e), cy + R * Math.sin(e)];
    }), (j, k) => (k > steps / 2 ? paint(s.warn[0], s.warnGlow + 0.1) : paint(s.trim, s.warnGlow)));
  },
  // aspersor de riego: tubo a franjas de aviso (azul y blanco), boquillas con chorros de agua que suben y se abren
  // hacia las puntas, y el cabezal del aspersor en el eje con su tapa del color del obstáculo
  // barra de futbolín: barra a franjas de aviso (azul y blanco) con empuñaduras negras en las puntas y un jugador del
  // Madrid a cada lado del eje, de pie sobre la barra. El eje (cabezal del aspersor) sigue siendo el de siempre.
  // La barra choca con su grueso `half` (2 · half de ancho), que es lo que ocupan los jugadores.
  stadium(b, len, s, main, L, half) {
    const y0 = 0.03, top = 0.2, ink = s.colors[1] ?? 0x14161c;
    // empuñaduras negras de 16 cm en las puntas (solo en las barras largas: en las cortas no cabrían los dos avisos)
    const grip = len >= 2 ? 0.16 : 0;
    warnBar(b, len - 2 * grip, s, { ch: 0.04, half, y0, top });
    if (grip) {
      for (const side of [-1, 1]) {
        log(b, Math.min(side * (len / 2 - grip), side * (len / 2)), Math.max(side * (len / 2 - grip), side * (len / 2)), { half, y0, y1: top, ch: 0.04, caps: [side < 0, side > 0] }, shade(ink, 1.2), paint(ink, 0));
      }
    }
    // un jugador por brazo, centrado entre el eje y la empuñadura
    const arm = len / 2 - grip - HUB_R, pw = Math.min(0.3, arm * 0.9), inset = 0.006;
    if (arm >= 0.12) {
      for (const side of [-1, 1]) {
        const cx = side * (HUB_R + arm / 2);
        footballer(b, [cx - pw / 2, cx + pw / 2], [-half + inset, half - inset], top, side > 0 ? 0 : 1, s);
      }
    }
    // cabezal: base ancha, cuerpo gris, anillo del color del obstáculo y tapa giratoria con su boquilla
    hub(b, L, 0.6, [
      [1, 0, 0.96, 0.12, shade(s.trim, 0.45), shade(s.trim, 0.7)],
      [0.72, 0.14, 0.68, 0.62, shade(s.trim, 0.75), paint(s.trim)],
      [0.86, 0.64, 0.86, 0.76, paint(main, s.glow)],
      [0.7, 0.78, 0.5, 0.94, paint(s.body), shade(s.body, 0.85)],
      [0.5, 0.94, 0, 1, shade(s.trim, 0.6)],
    ]);
    gem(b, [0, 0.62, 0], 0.05, 0.12, 0.03, 6, paint(0xffffff, 0.5 + s.glow), paint(0xbfe6ff, 0.35 + s.glow));
  },
  // viga de piedra con tramos encendidos y, en el eje, un pilar con cristal
  rune(b, len, s, main, L) {
    warnBar(b, len, s, { ch: 0.03 });
    const light = paint(main, s.glow), y = SPINNER_LIFT + SPINNER_H + 0.003;
    for (const side of [-1, 1]) strip(b, [side * HUB_R, y, 0], [side * (len / 2 - 0.05), y, 0], [0, 1, 0], 0.012, light);
    hub(b, L, 0.6, [
      [1, 0, 1, 0.12, shade(s.body, 0.7), paint(s.body)],
      [0.86, 0.13, 0.86, 0.62, shade(s.body, 0.8), paint(s.body)],
      [0.88, 0.63, 0.88, 0.68, light],
      [1, 0.7, 1, 0.9, paint(s.trim)],
      [1, 0.9, 0.8, 1, paint(s.trim)],
      [0.8, 1, 0, 1, shade(s.body, 0.8)],
    ]);
    gem(b, [0, 0.69, 0], 0.08, 0.13, 0.1, 6, paint(s.warn[0], 0.5), light);
  },
};

// ---------- bloques ----------
// Planta w x d (la de choque), con los adornos pegados a cada cara. Hasta MOVER_TOP de alto.

const MOVERS = {
  // cápsula tumbada a lo largo del lado mayor: media naranja y media blanca. A la altura de la bola llena la planta (las
  // esquinas, apenas redondeadas); de ahí para arriba se cierra en media caña con las puntas redondas
  surgery(b, w, d, s, main) {
    const alongX = w >= d, a = Math.max(w, d) / 2, m = Math.min(w, d) / 2, y1 = 0.2, H = MOVER_H + 0.04, R = Math.min(0.065, m * 0.5), e = 0.009, arc = 4;
    const to = ([x, y, z]) => (alongX ? [x, y, z] : [z, y, -x]);
    // anillo a la altura y, metido i metros: rectángulo redondeado con dos puntos de junta en cada lado largo
    const ring = (y, i) => {
      const q = Math.min(m - i, R + 1.6 * i), x = a - i - q, z = m - i - q, j = Math.min(e, x), out = [];
      for (const [gx, gz, from] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) {
        for (let k = 0; k <= arc; k++) {
          const t = ((from + k / arc) * Math.PI) / 2;
          out.push([gx * x + q * Math.cos(t), y, gz * z + q * Math.sin(t)]);
        }
        if (from % 2 === 0) out.push([gx * j, y, gz * m - gz * i], [-gx * j, y, gz * m - gz * i]);
      }
      return out.map(to);
    };
    const bend = [18, 38, 58, 76, 90].map((g) => (g * Math.PI) / 180);
    const rows = [[0, 0.015], [0.045, 0], [y1, 0], ...bend.map((t) => [y1 + (H - y1) * Math.sin(t), m * (1 - Math.cos(t))])];
    // lado del anillo -> mitad: 0-4 y 19-23 a la derecha; 5 y 17 son la junta
    const half = (j) => (j === 5 || j === 17 ? 0x4a3a30 : j > 5 && j < 17 ? 0xffffff : s.wood);
    skin(b, rows.map(([y, i]) => ring(y, i)), (i, j, seg, side) => shade(half(side), i === 0 ? 0.62 : i < 3 ? 0.84 : 0.94, s.glow));
    // brillo: una raya clara en el hombro de cada mitad, a los dos lados
    const on = (x, z, out = 0.003) => to([x, y1 + (H - y1) * Math.sqrt(Math.max(0, 1 - (z / m) ** 2)) + out, z]), flat = a - m;
    if (flat < 0.05) return;
    const line = (x0, x1, z0, z1, c) => quadOut(b, on(x0, z0), on(x1, z0), on(x1, z1), on(x0, z1), [0, 1, 0], c);
    const z0 = m * Math.cos(bend[1]), z1 = m * Math.cos(bend[2]), mix = (k) => z1 + (z0 - z1) * k;
    for (const g of [-1, 1]) for (const f of [-1, 1]) line(g * 0.035, g * (flat - 0.005), f * mix(0.35), f * mix(0.72), blend(g > 0 ? s.wood : 0xffffff, 0xffffff, 0.75, 0.3));
    // cruz roja impresa en la mitad blanca
    const c = -(flat + 0.03) / 2, k = Math.min(0.055, flat / 2 - 0.02, m * 0.34), t = k * 0.34, red = paint(main, 0.1);
    if (k < 0.03) return;
    line(c - k, c + k, 0, t, red);
    line(c - k, c + k, -t, 0, red);
    for (const f of [-1, 1]) line(c - t, c + t, f * t, f * k, red);
  },
  // la planta dice qué es: ancha, una reja; honda, la hoja de un péndulo; casi cuadrada, un espectro
  prison(b, w, d, s, main, L, index, axis = 'x') {
    if (Math.max(w, d) / Math.min(w, d) < 1.6) prisonWraith(b, w, d, s, main, axis);
    else if (w > d) prisonGrate(b, w, d, s, main);
    else prisonBlade(b, w, d, s, main);
  },
  // caja de carga: tablas, marco, aspa en cada cara y cantoneras de latón
  ship(b, w, d, s, main) {
    const h = MOVER_H - 0.004, frame = shade(s.wood, 1.35), gap = shade(s.wood, 0.4), brass = paint(s.warn[0], s.warnGlow), up = [0, 1, 0];
    box(b, [-w / 2, w / 2], [0, h], [-d / 2, d / 2], paint(s.wood), shade(s.wood, 1.1));
    for (const f of faces(w, d)) {
      for (const y of [h * 0.36, h * 0.64]) strip(b, onFace(f, 0, y, 0.0015), onFace(f, f.len, y, 0.0015), f.n, 0.006, gap);
      strip(b, onFace(f, 0.05, 0.05, 0.003), onFace(f, f.len - 0.05, h - 0.05, 0.003), f.n, 0.035, frame);
      for (const y of [0.035, h - 0.035]) strip(b, onFace(f, 0, y, 0.004), onFace(f, f.len, y, 0.004), f.n, 0.035, frame);
      for (const e of [0.035, f.len - 0.035]) {
        strip(b, onFace(f, e, 0.07, 0.004), onFace(f, e, h - 0.07, 0.004), f.n, 0.035, frame);
        for (const y of [0.045, h - 0.045]) {
          strip(b, onFace(f, e - 0.02, y, 0.006), onFace(f, e + 0.02, y, 0.006), f.n, 0.045, brass);
          dot(b, onFace(f, e, y, 0.006), f.n, 0.012, 4, paint(s.trim), 0.001, 0.2);
        }
      }
    }
    for (const k of [-1, 0, 1]) strip(b, [-w / 2 + 0.07, h + 0.002, (k * d) / 4], [w / 2 - 0.07, h + 0.002, (k * d) / 4], up, 0.006, gap);
    for (const g of [-1, 1]) {
      strip(b, [-w / 2, h + 0.004, g * (d / 2 - 0.035)], [w / 2, h + 0.004, g * (d / 2 - 0.035)], up, 0.035, frame);
      strip(b, [g * (w / 2 - 0.035), h + 0.005, -d / 2 + 0.07], [g * (w / 2 - 0.035), h + 0.005, d / 2 - 0.07], up, 0.035, frame);
      for (const e of [-1, 1]) strip(b, [g * (w / 2 - 0.09), h + 0.007, e * (d / 2 - 0.045)], [g * (w / 2), h + 0.007, e * (d / 2 - 0.045)], up, 0.045, brass);
    }
  },
  // fantasma de sábana, de un metro: llena la planta hasta por encima de la bola. Si el bloque es alargado van varios en
  // fila, cada uno de su alto y con el bajo unido. Miran de frente al que cruza su camino: la cara va en los lados que no
  // son los de su recorrido
  mansion(b, w, d, s, main, L, index, axis = 'x') {
    const alongX = w >= d, long = alongX ? w : d, short = alongX ? d : w;
    const n = Math.max(1, Math.min(3, Math.floor(long / short + 0.2))), cell = long / n;
    const face = n > 1 ? (alongX ? 'z' : 'x') : axis === 'x' ? 'z' : 'x';
    const tall = n > 1 ? [0.9, 1, 0.8] : [1];
    for (let k = 0; k < n; k++) {
      const off = -long / 2 + cell * (k + 0.5);
      sheetGhost(b, {
        cx: alongX ? off : 0, cz: alongX ? 0 : off, ex: alongX ? cell / 2 : w / 2, ez: alongX ? d / 2 : cell / 2,
        h: MANSION_GHOST_H * tall[k], folds: n > 1 ? 1 : 2, face, body: 0xe4e9ff, hem: s.colors[(index + k) % s.colors.length], mood: index + k,
      });
    }
  },
  // bloque de metal biselado con filo de neón, tornillos en las esquinas y flechas dobles en la tapa hacia donde va
  arcade(b, w, d, s, main, L, index, axis) {
    const h = MOVER_H, ch = 0.04, light = paint(main, s.glow), steel = paint(s.trim);
    block(b, w, h, d, ch, shade(s.body, 0.6), paint(s.body), shade(s.body, 1.25));
    for (const f of faces(w, d)) {
      strip(b, onFace(f, 0.015, h - ch - 0.02), onFace(f, f.len - 0.015, h - ch - 0.02), f.n, 0.016, light);
      strip(b, onFace(f, 0.05, 0.05), onFace(f, f.len - 0.05, 0.05), f.n, 0.008, steel);
    }
    const x = w / 2 - ch - 0.03, z = d / 2 - ch - 0.03, up = [0, 1, 0], y = h + 0.003;
    for (const g of [-1, 1]) {
      strip(b, [-x, y, g * z], [x, y, g * z], up, 0.01, light);
      strip(b, [g * x, y + 0.001, -z], [g * x, y + 0.001, z], up, 0.01, light);
      for (const e of [-1, 1]) dot(b, [g * (x - 0.04), h, e * (z - 0.04)], up, 0.018, 6, steel, 0.004, 0.4);
    }
    // flechas: en la tapa, a lo largo del eje del recorrido
    const [along, across] = axis === 'x' ? [x, z] : [z, x];
    const at = (u, v) => (axis === 'x' ? [u, y + 0.002, v] : [v, y + 0.002, u]);
    const size = Math.max(0.03, Math.min(0.07, across - 0.07, (along - 0.06) / 3));
    for (const g of [-1, 1]) {
      for (const k of [1, 2]) {
        const u = k * size * 1.1;
        for (const e of [-1, 1]) strip(b, at(g * u, e * size), at(g * (u + size * 0.8), 0), up, 0.009, paint(s.warn[0], s.warnGlow));
      }
    }
  },
  // vagoneta de mina: caja de tablas con cercos y esquineras de hierro, ruedas en las dos caras que siguen los raíles y
  // un montón de mineral con pepitas. La caja llega a la altura de la bola en todo el contorno
  mine(b, w, d, s, main, L, index, axis = 'x') {
    const surf = rusticSurf(b), x = w / 2, z = d / 2, y0 = 0.085, h = 0.375, t = 0.035, sides = faces(w, d);
    const iron = paint(MINE_IRON), dark = shade(MINE_IRON, 0.6), bolt = paint(0x9aa0a8);
    surf.as(SURF.iron, () => {
      box(b, [-x + 0.03, x - 0.03], [0, y0], [-z + 0.03, z - 0.03], shade(MINE_IRON, 0.32));
      // vuelo del suelo de la caja sobre el bastidor
      const low = [[-x, y0, z], [x, y0, z], [x, y0, -z], [-x, y0, -z]], inn = [[-x + 0.03, y0, z - 0.03], [x - 0.03, y0, z - 0.03], [x - 0.03, y0, -z + 0.03], [-x + 0.03, y0, -z + 0.03]];
      for (let k = 0; k < 4; k++) quad(b, low[(k + 1) % 4], low[k], inn[k], inn[(k + 1) % 4], shade(MINE_IRON, 0.3));
    });
    for (const f of sides) {
      surf.as(SURF.wood, () => quad(b, onFace(f, 0, y0, 0), onFace(f, f.len, y0, 0), onFace(f, f.len, h, 0), onFace(f, 0, h, 0), shade(s.wood, 0.72), paint(s.wood)), (p) => [p[0] * f.u[0] + p[2] * f.u[2], (p[1] - y0) / 0.0967], 1);
      surf.as(SURF.iron, () => {
        for (const [yy, half, c] of [[y0 + 0.02, 0.02, dark], [h - 0.022, 0.022, iron]]) strip(b, onFace(f, 0, yy, 0.004), onFace(f, f.len, yy, 0.004), f.n, half, c);
        for (const e of [0.026, f.len - 0.026]) {
          strip(b, onFace(f, e, y0, 0.006), onFace(f, e, h, 0.006), f.n, 0.026, dark, iron);
          for (const yy of [0.2]) dot(b, onFace(f, e, yy, 0.006), f.n, 0.012, 3, bolt, 0.0005, 0.35);
        }
      });
    }
    surf.as(SURF.iron, () => {
      const along = axis === 'x' ? [sides[0], sides[2]] : [sides[1], sides[3]];
      for (const f of along) for (const u of [0.24, 0.76]) wheel(b, f, f.len * u, 0.084);
    });
    const plan = (k, y) => [[-x + k, y, z - k], [x - k, y, z - k], [x - k, y, -z + k], [-x + k, y, -z + k]];
    const rim = plan(0, h), lip = plan(t, h), heap = plan(t, h - 0.03), mid = plan(Math.min(x, z) * 0.55, h + 0.055);
    const tone = (k) => shade(main, 0.6 + 0.35 * fixed(k, 71));
    surf.as(SURF.iron, () => {
      for (let k = 0; k < 4; k++) {
        const j = (k + 1) % 4;
        quad(b, rim[k], rim[j], lip[j], lip[k], shade(MINE_IRON, 1.15));
        quad(b, heap[j], heap[k], lip[k], lip[j], dark);
      }
    });
    surf.as(SURF.rock, () => {
      for (let k = 0; k < 4; k++) quad(b, heap[k], heap[(k + 1) % 4], mid[(k + 1) % 4], mid[k], tone(k), tone(k + 4));
      quad(b, ...mid, tone(9));
      for (let k = 0; k < 7; k++) {
        const size = 0.06 + 0.035 * fixed(k, 62), gold = k % 3 === 1;
        const at = [(fixed(k, 63) - 0.5) * w * 0.62, h + 0.03 + 0.018 * fixed(k, 60), (((k * 3) % 7) / 6 - 0.5) * d * 0.55];
        gem(b, at, size, size * 0.85, size, 5, gold ? paint(s.colors[2] ?? 0xe0a83a, s.glow) : blend(tone(k + 11).color, s.trim, 0.35), gold ? shade(s.colors[2] ?? 0xe0a83a, 0.7) : tone(k + 20));
      }
    });
  },
  // cofre del tesoro: cuerpo de tablas, tapa curva, bandas doradas y gema en el cierre
  mushroom(b, w, d, s, main) {
    const x = w / 2, z = d / 2, y = 0.25, gold = paint(0xe8b83c, 0.08), bronze = shade(0xe8b83c, 0.7);
    box(b, [-x, x], [0, y], [-z, z], paint(s.wood));
    for (const f of faces(w, d)) {
      for (const h of [0.085, 0.165]) strip(b, onFace(f, 0.02, h), onFace(f, f.len - 0.02, h), f.n, 0.006, shade(s.wood, 0.45));
      strip(b, onFace(f, 0, y - 0.018, 0.004), onFace(f, f.len, y - 0.018, 0.004), f.n, 0.018, gold);
      for (const e of [0.03, f.len - 0.03]) strip(b, onFace(f, e, 0, 0.005), onFace(f, e, y, 0.005), f.n, 0.03, bronze);
    }
    // tapa: media caña a lo largo de x, con tres bandas
    const steps = 6;
    const lid = (x0, x1, out, color) => {
      const arc = (k) => [y + (MOVER_H - y - 0.01 + out) * Math.sin((k / steps) * Math.PI), k === 0 ? z : k === steps ? -z : z * Math.cos((k / steps) * Math.PI) * (1 + out)];
      for (let k = 0; k < steps; k++) quad(b, [x0, ...arc(k)], [x1, ...arc(k)], [x1, ...arc(k + 1)], [x0, ...arc(k + 1)], color(k));
      for (let k = 1; k < steps; k++) {
        tri(b, [x1, ...arc(0)], [x1, ...arc(k + 1)], [x1, ...arc(k)], color(1));
        tri(b, [x0, ...arc(0)], [x0, ...arc(k)], [x0, ...arc(k + 1)], color(1));
      }
    };
    lid(-x, x, 0, (k) => shade(s.wood, k % 2 ? 1.25 : 1.05));
    for (const c of [0.037 - x, 0, x - 0.037]) lid(c - 0.032, c + 0.032, 0.01, (k) => (k % 2 ? gold : bronze));
    for (const f of [faces(w, d)[0], faces(w, d)[2]]) dot(b, onFace(f, f.len / 2, y - 0.04, 0), f.n, 0.04, 6, paint(main, s.glow + 0.4), 0.0055, 0.12);
  },
  // carga de madera: tablas, red de cuerda con nudos por los lados y por arriba, y un sello encendido debajo
  totem(b, w, d, s, main) {
    const h = MOVER_H - 0.004, twine = paint(s.trim), knot = shade(s.trim, 0.75), sides = faces(w, d);
    box(b, [-w / 2, w / 2], [0, h], [-d / 2, d / 2], paint(s.wood), shade(s.wood, 1.2));
    for (const f of sides) {
      strip(b, onFace(f, 0, 0.2, 0.0015), onFace(f, f.len, 0.2, 0.0015), f.n, 0.007, shade(s.wood, 0.4));
      strip(b, onFace(f, 0, 0.04, 0.0025), onFace(f, f.len, 0.04, 0.0025), f.n, 0.04, paint(s.warn[0], s.warnGlow));
      const n = Math.max(2, Math.round(f.len / 0.26)), at = (i) => (f.len * i) / n, e = 0.013;
      for (let i = 0; i < n; i++) {
        strip(b, onFace(f, at(i) + e, 0.1, 0.004), onFace(f, at(i + 1) - e, h - 0.02, 0.004), f.n, 0.011, twine);
        strip(b, onFace(f, at(i) + e, h - 0.02, 0.005), onFace(f, at(i + 1) - e, 0.1, 0.005), f.n, 0.011, twine);
        dot(b, onFace(f, at(i + 0.5), (h + 0.08) / 2, 0), f.n, 0.024, 6, knot, 0.006, 0.2);
      }
    }
    for (const f of [sides[0], sides[2]]) dot(b, onFace(f, f.len / 2, 0.14, 0), f.n, 0.045, 6, paint(main, s.glow + 0.4), 0.0035, 0);
    const n = Math.max(2, Math.round(w / 0.26)), up = [0, 1, 0], X = (i) => 0.013 - w / 2 + ((w - 0.026) * i) / n, z = d / 2 - 0.02;
    for (let i = 0; i < n; i++) {
      strip(b, [X(i), h + 0.003, -z], [X(i + 1), h + 0.003, z], up, 0.011, twine);
      strip(b, [X(i), h + 0.004, z], [X(i + 1), h + 0.004, -z], up, 0.011, twine);
      dot(b, [X(i + 0.5), h, 0], up, 0.026, 6, knot, 0.006, 0.4);
    }
  },
  // barca: casco con las esquinas achaflanadas y la proa alta (+x), bancos, remos y farol
  buoy(b, w, d, s, main) {
    const x = w / 2, z = d / 2, c = 0.045, t = Math.min(0.045, d * 0.1), floor = 0.12;
    const corners = [[-x + c, z], [x - c, z], [x, z - c], [x, -z + c], [x - c, -z], [-x + c, -z], [-x, -z + c], [-x, z - c]];
    // los lados largos van partidos para que se vea la curva de la borda
    const outer = [];
    corners.forEach(([a, g], i) => {
      const [e, f] = corners[(i + 1) % 8], parts = i === 0 || i === 4 ? 4 : 1;
      for (let j = 0; j < parts; j++) outer.push([a + ((e - a) * j) / parts, g + ((f - g) * j) / parts]);
    });
    const inner = outer.map(([a, g]) => [a * (1 - t / x), g * (1 - t / z)]);
    const sheer = (px) => 0.28 + 0.12 * Math.max(0, px / x) ** 2 + 0.05 * Math.max(0, -px / x) ** 2;
    const red = paint(main), white = paint(s.trim), wood = paint(s.wood), deck = shade(s.wood, 1.3);
    for (let i = 0; i < outer.length; i++) {
      const j = (i + 1) % outer.length, [ax, az] = outer[i], [bx, bz] = outer[j], [cx, cz] = inner[i], [dx, dz] = inner[j];
      const ya = sheer(ax), yb = sheer(bx);
      quad(b, [ax, 0, az], [bx, 0, bz], [bx, 0.1, bz], [ax, 0.1, az], red);
      quad(b, [ax, 0.1, az], [bx, 0.1, bz], [bx, 0.14, bz], [ax, 0.14, az], white);
      quad(b, [ax, 0.14, az], [bx, 0.14, bz], [bx, yb, bz], [ax, ya, az], paint(s.body));
      quad(b, [ax, ya, az], [bx, yb, bz], [dx, yb, dz], [cx, ya, cz], deck);
      quad(b, [dx, floor, dz], [cx, floor, cz], [cx, ya, cz], [dx, yb, dz], wood);
      tri(b, [cx, floor, cz], [dx, floor, dz], [0, floor, 0], shade(s.wood, 0.75));
    }
    // bancos y remos apoyados en la borda
    const seat = z - t - 0.002;
    for (const u of [-0.45, 0.2]) box(b, [u * x - 0.045, u * x + 0.045], [0.2, 0.235], [-seat, seat], deck);
    for (const g of [-1, 1]) {
      const end = [x * 0.5, 0.36, g * (z - 0.06)];
      cord(b, [[-x * 0.62, 0.3, g * z * 0.3], end], 0.014, white);
      gem(b, end, 0.034, 0.02, 0.02, 6, paint(s.warn[0], s.warnGlow));
    }
    // farol en la proa
    const px = x - t - 0.05;
    cord(b, [[px, floor, 0], [px, 0.44, 0]], 0.015, wood);
    gem(b, [px, 0.465, 0], 0.036, 0.05, 0.05, 6, paint(0xffffff, s.glow), paint(s.lamp, s.glow));
  },
  // bloque de hielo tallado en facetas, con grietas encendidas, nieve que chorrea y cristales encima
  ice(b, w, d, s, main) {
    const h = MOVER_H - 0.03, snow = paint(s.body), deep = shade(main, 0.7).color;
    const facet = (k) => blend(deep, s.trim, fixed(k, 3), s.glow * (0.4 + 0.6 * fixed(k, 4)));
    faces(w, d).forEach((f, side) => {
      const nu = Math.max(2, Math.round(f.len / 0.3));
      const at = (i, j) => onFace(
        f,
        (f.len * (i + (i > 0 && i < nu ? 0.5 * (fixed(i + side * 5, j) - 0.5) : 0))) / nu,
        (h / 2) * (j + (j === 1 ? 0.4 * (fixed(i, side + 7) - 0.5) : 0)),
        0,
      );
      for (let i = 0; i < nu; i++) {
        for (let j = 0; j < 2; j++) {
          const k = side * 40 + i * 4 + j * 2;
          tri(b, at(i, j), at(i + 1, j), at(i + 1, j + 1), facet(k));
          tri(b, at(i, j), at(i + 1, j + 1), at(i, j + 1), facet(k + 1));
        }
      }
      let from = onFace(f, f.len * 0.2, 0.05);
      for (let k = 1; k <= 4; k++) {
        const to = onFace(f, f.len * (0.2 + 0.15 * k), (k % 2 ? 0.2 : 0.09) + 0.06 * fixed(k, side));
        strip(b, from, to, f.n, 0.006, paint(0xffffff, s.glow + 0.35));
        from = to;
      }
      for (let k = 0; k < nu * 2; k++) {
        const a = (f.len * k) / (nu * 2), e = (f.len * (k + 1)) / (nu * 2);
        tri(b, onFace(f, a, h, 0.004), onFace(f, (a + e) / 2, h - 0.05 - 0.06 * fixed(k, side + 20), 0.004), onFace(f, e, h, 0.004), snow);
      }
    });
    const x = w / 2, z = d / 2, ch = 0.03, plan = (k, y) => [[-x + k, y, z - k], [x - k, y, z - k], [x - k, y, -z + k], [-x + k, y, -z + k]];
    const low = plan(0, h), up = plan(ch, MOVER_H);
    for (let i = 0; i < 4; i++) quad(b, low[i], low[(i + 1) % 4], up[(i + 1) % 4], up[i], shade(s.body, 0.92), snow);
    quad(b, ...up, snow);
    for (let k = 0; k < 5; k++) {
      const base = [(0.15 * k - 0.3) * w, MOVER_H - 0.02, (fixed(k, 40) - 0.5) * d * 0.4];
      spike(b, base, add(base, [0.03 * (fixed(k, 41) - 0.5), k % 2 ? 0.08 : 0.115, 0]), 0.03, 5, paint(s.warn[0], s.warnGlow), paint(0xffffff, s.warnGlow + 0.2));
    }
  },
  // vagoneta de mina llena de oro
  cactus(b, w, d, s, main) {
    const x = w / 2, z = d / 2, h = 0.36, t = 0.035, iron = paint(0x4a4048), dark = shade(0x4a4048, 0.6), sides = faces(w, d);
    for (const f of sides) {
      quad(b, onFace(f, 0, 0, 0), onFace(f, f.len, 0, 0), onFace(f, f.len, h, 0), onFace(f, 0, h, 0), shade(s.wood, 0.8), paint(s.wood));
      for (const y of [0.1, 0.24]) strip(b, onFace(f, 0, y, 0.0015), onFace(f, f.len, y, 0.0015), f.n, 0.006, shade(s.wood, 0.4));
      strip(b, onFace(f, 0.05, 0.17, 0.0025), onFace(f, f.len - 0.05, 0.17, 0.0025), f.n, 0.03, paint(s.warn[0], s.warnGlow));
      strip(b, onFace(f, 0, h - 0.025, 0.004), onFace(f, f.len, h - 0.025, 0.004), f.n, 0.025, iron);
      for (const e of [0.025, f.len - 0.025]) strip(b, onFace(f, e, 0, 0.005), onFace(f, e, h, 0.005), f.n, 0.025, dark);
    }
    // borde y montón de oro
    const plan = (k, y) => [[-x + k, y, z - k], [x - k, y, z - k], [x - k, y, -z + k], [-x + k, y, -z + k]];
    const [rim, lip, heap] = [plan(0, h), plan(t, h), plan(t, h - 0.02)], low = shade(0xd9971e, 0.8, 0.1);
    for (let k = 0; k < 4; k++) {
      const j = (k + 1) % 4;
      quad(b, rim[k], rim[j], lip[j], lip[k], iron);
      quad(b, heap[j], heap[k], lip[k], lip[j], dark);
      tri(b, heap[k], heap[j], [0, h + 0.03, 0], low, low, paint(0xf2b632, 0.25));
    }
    for (let k = 0; k < 9; k++) {
      const size = 0.045 + 0.02 * fixed(k, 62), jewel = k === 4;
      gem(b, [(-0.36 + 0.09 * k) * w, h + 0.02 + 0.03 * fixed(k, 60), (fixed(k, 61) - 0.5) * d * 0.5], size, size * 1.1, size, 5, paint(jewel ? main : 0xffe08a, 0.5), paint(jewel ? main : 0xf2b632, 0.25));
    }
    // ruedas
    for (const f of [sides[0], sides[2]]) {
      for (const u of [0.24, 0.76]) {
        const R = Math.min(0.08, f.len * 0.14);
        dot(b, onFace(f, f.len * u, 0.086, 0), f.n, R, 10, shade(0x4a4048, 0.45), 0.006, 0.02);
        dot(b, onFace(f, f.len * u, 0.086, 0), f.n, R * 0.45, 6, paint(0x9a8f98), 0.0085, 0.05);
      }
    }
  },
  // gólem de magma: grietas encendidas, ojos, cuernos de obsidiana y un charco de lava encima
  basalt(b, w, d, s, main) {
    const h = MOVER_H - 0.01, ch = 0.06, ember = paint(main, s.glow), hot = paint(0xffe08a, s.glow), sides = faces(w, d);
    block(b, w, h, d, ch, shade(s.body, 0.45), paint(s.body), paint(s.trim));
    sides.forEach((f, side) => {
      const n = Math.max(3, Math.round(f.len / 0.16));
      let from = onFace(f, 0.005, 0.05 + 0.04 * fixed(side, 3));
      for (let k = 1; k <= n; k++) {
        const to = onFace(f, 0.005 + ((f.len - 0.01) * k) / n, (k % 2 ? 0.14 : 0.05) + 0.03 * fixed(k, side));
        strip(b, from, to, f.n, 0.01, ember, hot);
        if (k % 2 && k < n) strip(b, to, onFace(f, (f.len * (k + 0.35)) / n, h - ch - 0.015), f.n, 0.007, ember);
        from = to;
      }
    });
    // ojos en los lados largos, del color de aviso
    for (const f of [sides[0], sides[2]]) for (const u of [0.34, 0.66]) dot(b, onFace(f, f.len * u, 0.26, 0), f.n, 0.045, 4, paint(s.warn[0], s.warnGlow + 0.5), 0.005, 0.1);
    const x = w / 2 - 0.08, z = d / 2 - 0.08;
    quad(b, [-x * 0.7, h + 0.003, 0], [0, h + 0.003, z * 0.75], [x * 0.7, h + 0.003, 0], [0, h + 0.003, -z * 0.75], ember, hot);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) spike(b, [sx * x, h - 0.075, sz * z], [sx * (x + 0.04), MOVER_TOP, sz * (z + 0.04)], 0.055, 4, shade(s.body, 0.35), ember);
  },
  // cubo con circuitos y núcleo
  neon(b, w, d, s, main) {
    const h = MOVER_H - 0.01, ch = 0.035, light = paint(main, s.glow), other = paint(s.colors[1], s.glow), warn = paint(s.warn[0], s.warnGlow);
    block(b, w, h, d, ch, shade(s.body, 0.6), paint(s.body), shade(s.body, 1.4));
    for (const f of faces(w, d)) {
      strip(b, onFace(f, 0, 0.025), onFace(f, f.len, 0.025), f.n, 0.018, light);
      strip(b, onFace(f, 0, h - ch - 0.015), onFace(f, f.len, h - ch - 0.015), f.n, 0.01, other);
      // circuitos: dos pistas que suben y se juntan en un nodo
      const n = Math.max(1, Math.round(f.len / 0.4));
      for (let k = 0; k < n; k++) {
        const c = (f.len * (k + 0.5)) / n, e = Math.min(0.11, f.len / n / 3);
        for (const g of [-1, 1]) {
          strip(b, onFace(f, c + g * e, 0.045), onFace(f, c + g * e, 0.15), f.n, 0.008, light);
          strip(b, onFace(f, c + g * e, 0.15), onFace(f, c + g * e * 0.35, 0.22), f.n, 0.008, light);
        }
        dot(b, onFace(f, c, 0.25, 0), f.n, 0.05, 6, warn, 0.004, 0.08);
      }
    }
    const x = w / 2 - ch - 0.03, z = d / 2 - ch - 0.03, up = [0, 1, 0];
    for (const g of [-1, 1]) {
      strip(b, [-x, h + 0.003, g * z], [x, h + 0.003, g * z], up, 0.012, light);
      strip(b, [g * x, h + 0.004, -z], [g * x, h + 0.004, z], up, 0.012, other);
    }
    gem(b, [0, h + 0.02, 0], Math.min(0.1, z * 0.7), MOVER_TOP - h - 0.02, 0.06, 6, paint(0xffffff, s.glow), warn);
  },
  // dados de casino: rojos translúcidos (cantos más claros, como la luz que los atraviesa) con puntos blancos. Un dado
  // si la planta es casi cuadrada; si es alargada, una fila de dados que la llenan. El alto, el de un cubo, entre MOVER_H
  // y MOVER_TOP
  casino(b, w, d, s, main, L, index) {
    const alongX = w >= d, long = alongX ? w : d, short = alongX ? d : w;
    const n = Math.max(1, Math.round(long / short));
    const cell = long / n, h = Math.min(MOVER_TOP - 0.004, Math.max(MOVER_H, Math.min(cell, short)));
    const kind = n === 1 ? MOVER_DIE.single : MOVER_DIE.row;
    const red = s.die ?? main;
    const body = paint(red, s.glow), side = shade(red, 0.82, s.glow * 0.6), edge = blend(red, 0xffb0a0, 0.4, s.glow + 0.3), pip = paint(s.body, s.glow * 0.5);
    // presupuesto: el cuerpo (66 triángulos) y los puntos que quepan
    const per = Math.floor(MOVER_BUDGET.low / n) - 66;
    for (let k = 0; k < n; k++) {
      const off = -long / 2 + cell * (k + 0.5);
      const cx = alongX ? off : 0, cz = alongX ? 0 : off, ex = alongX ? cell / 2 : w / 2, ez = alongX ? d / 2 : cell / 2;
      // caras con puntos: arriba y los lados que se ven, mientras quepan (las de una fila, solo arriba)
      const cost = (v) => v * kind.pipSides;
      const fits = DIE_SETS.filter((x) => cost(x[0]) <= per);
      const set = fits.length ? fits[(index * 3 + k) % fits.length] : [1, 2, 3];
      const faces = [], wish = [['top', set[0]], ['z+', set[1]], ['x+', set[2]], ['z-', 7 - set[1]], ['x-', 7 - set[2]]];
      // caras que tocan al dado vecino: no se ven
      const inner = (face) => n > 1 && ((face === (alongX ? 'x+' : 'z+') && k < n - 1) || (face === (alongX ? 'x-' : 'z-') && k > 0));
      let used = 0;
      for (const [face, v] of wish) {
        if (inner(face) || used + cost(v) > per) continue;
        faces.push([face, v]);
        used += cost(v);
      }
      die(b, { cx, cz, ex, ez, h, rh: kind.rh, rv: kind.rv, body, edge, side, pip, faces, pipSides: kind.pipSides });
    }
  },
  // peto acolchado del portero: bloque blando con dos franjas blancas, el número 1 en los lados largos, el canto de
  // arriba en blanco y dos guantes de portero encima (oro, con la palma blanca)
  // fila de jugadores del Madrid, como una línea de futbolín: 3 o 4 de pie, hombro con hombro, con la equipación
  // blanca y el escudo del juego en el pecho y la espalda. Se construye a lo largo de x; si la planta es más larga en z
  // (una columna) se gira un cuarto de vuelta y mira hacia -x. Medias y botas llenan la planta (lo que toca la bola).
  stadium(b, w, d, s) {
    const start = b.pos.length;
    footballRow(b, Math.max(w, d), Math.min(w, d), 0, s);
    if (d <= w) return;
    for (let i = start; i < b.pos.length; i += 3) {
      const x = b.pos[i], z = b.pos[i + 2];
      b.pos[i] = -z;
      b.pos[i + 2] = x;
      const nx = b.nor[i], nz = b.nor[i + 2];
      b.nor[i] = -nz;
      b.nor[i + 2] = nx;
    }
  },
  // cubo rúnico: sillar oscuro con dos marcos cuadrados de luz, uno dentro del otro, en cada cara
  rune(b, w, d, s, main) {
    const h = MOVER_H, ch = 0.03, stone = shade(s.body, 0.82), foot = shade(s.body, 0.5), light = paint(main, s.glow), soft = paint(main, s.glow * 0.55);
    block(b, w, h, d, ch, foot, stone, paint(s.trim));
    // marco cuadrado centrado en c, con lados sobre u y v y las puntas a inglete
    const frame = (c, u, v, n, half, t, color) => {
      const at = (a, e, k) => add(add(c, u, a * k), v, e * k), o = half, i = half - t;
      const turn = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      const up = cross(u, v).reduce((q, x, k) => q + x * n[k], 0) > 0;
      for (let k = 0; k < 4; k++) {
        const [a, e] = turn[k], [p, q] = turn[(k + 1) % 4];
        const pts = [at(a, e, o), at(p, q, o), at(p, q, i), at(a, e, i)];
        quad(b, ...(up ? pts : pts.reverse()), color);
      }
    };
    const y = (h - ch) / 2 + 0.005, max = (h - ch) / 2 - 0.025;
    const pair = (c, u, v, n, k) => {
      frame(c, u, v, n, k + 0.016, 0.016, foot); // surco alrededor de la luz
      frame(c, u, v, n, k, 0.024, light);
      frame(c, u, v, n, k * 0.52, 0.02, soft);
    };
    for (const f of faces(w, d)) {
      const n = Math.max(1, Math.round(f.len / 0.55)), half = Math.min(max, f.len / n / 2 - 0.045);
      for (let i = 0; i < n; i++) pair(onFace(f, (f.len * (i + 0.5)) / n, y, 0.003), f.u, [0, 1, 0], f.n, half);
    }
    pair([0, h + 0.003, 0], [1, 0, 0], [0, 0, -1], [0, 1, 0], Math.min(w, d) / 2 - ch - 0.04);
  },
};

// ---------- API ----------

/** Valores de la ficha arcade para los campos que falten. */
// (lamps: las luces del rebote, cian, magenta y amarillo por índice, aparte de los colores de aspa y bloque)
const ARCADE = { colors: [0x35d6ff, 0xff4fd8, 0xffd23f], lamps: [0x35d6ff, 0xff4fd8, 0xffd23f], body: 0x2a3050, trim: 0x8a92b0, warn: [0xffd07a, 0x16142a], glow: 0.9, warnGlow: 0.6 };
const styleOf = (style) => (style?.kind === 'arcade' ? { ...ARCADE, ...style } : style);
/** squash con el que el destello va a tope (GolfGame pone 0,18 y course.js lo encoge un 15 % por fotograma). */
const HIT_FULL = 0.15;
/** Lo que baja el anillo del rebote al golpearlo (m). */
const HIT_DROP = 0.06;

/**
 * El material de siempre más el golpe del pinball: uHit (0..1, propio de cada seta) enciende las partes marcadas en aHit
 * y baja el anillo (aHit = 2). Sigue siendo una malla y una llamada.
 */
function pinballMaterial() {
  const mat = glowLambert(), glow = mat.onBeforeCompile, uHit = { value: 0 };
  mat.onBeforeCompile = (sh) => {
    glow(sh);
    sh.uniforms.uHit = uHit;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aHit;\nuniform float uHit;\nvarying float vHit;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n  transformed.y -= step(1.5, aHit) * uHit * ${HIT_DROP};\n  vHit = step(0.5, aHit) * uHit;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHit;')
      .replace('totalEmissiveRadiance += vColor.rgb * vGlow;', 'totalEmissiveRadiance += vColor.rgb * vGlow;\n  totalEmissiveRadiance += vColor.rgb * vHit * 1.3;');
  };
  mat.customProgramCacheKey = () => 'arcade-bumper';
  mat.userData.hit = uHit;
  return mat;
}

/**
 * Lee el golpe del propio objeto (userData.squash, que pone GolfGame y course.js va apagando) justo antes de dibujarlo:
 * así course.js y GolfGame no cambian.
 */
function wireHit(group, mesh, b) {
  const hit = new Float32Array(b.pos.length / 3);
  for (const [from, to, value] of b.parts) hit.fill(value, from, to);
  mesh.geometry.setAttribute('aHit', new THREE.BufferAttribute(hit, 1));
  const uHit = mesh.material.userData.hit;
  mesh.onBeforeRender = () => {
    const k = (group.userData.squash ?? 0) / HIT_FULL;
    uHit.value = k < 0.01 ? 0 : Math.min(1, k);
  };
}

function finish(b, name, level = 'low') {
  // con superficies apuntadas (familia mine) el material lleva su dibujo; si no, el de siempre
  const mat = b.surf ? rusticMaterial(decorLevel(level)) : b.parts ? pinballMaterial() : glowLambert();
  mat.transparent = true; // el juego baja su opacidad cuando tapa la bola
  const mesh = new THREE.Mesh(b.surf ? rusticGeometry(b) : b.geometry(), mat);
  mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.add(mesh);
  group.userData.mats = [mat];
  if (b.parts) wireHit(group, mesh, b);
  return group;
}
// la familia scarab (La Tumba del Faraón) solo tiene bloque propio (bloqueEscarabajo.js): seta y aspa, las de basalto
BUMPERS.scarab = BUMPERS.basalt;
SPINNERS.scarab = SPINNERS.basalt;
const familyOf = (style) => (OBSTACLE_KINDS.includes(style.kind) ? style.kind : 'mushroom');
const mainOf = (style, index) => style.colors[index % style.colors.length];

/** Seta rebotadora con el pie en el origen. r = radio de choque. style = theme.decor.obstacles. */
export function makeBumper({ r, level, style: ficha, index = 0 }) {
  if (isVentas(ficha)) return makeBolardo({ r, level, style: ficha, top: bumperTop(ficha, r) });
  const b = new DecorBuilder(), style = styleOf(ficha);
  BUMPERS[familyOf(style)](b, r, bumperTop(style, r), style, mainOf(style, index), decorLevel(level), index);
  return finish(b, 'obstacle-bumper', level);
}

/**
 * Aspa giratoria con el eje en el origen y la barra a lo largo de x. len = largo de choque; half = medio grueso de
 * choque (el de las paredes salvo que el aspa lleve el suyo: course.spinners[i].half, la barra de futbolín).
 */
export function makeSpinner({ len, level, style: ficha, index = 0, half = WALL_HALF }) {
  if (isVentas(ficha)) return makeBanderilla({ len, level, style: ficha, index, half });
  const b = new DecorBuilder(), style = styleOf(ficha);
  SPINNERS[familyOf(style)](b, len, style, mainOf(style, index), decorLevel(level), half);
  return finish(b, 'obstacle-spinner', level);
}

/**
 * Bloque móvil con la base en el origen, de planta w x d (la de choque). La misma malla en las tres calidades; level y
 * axis (por dónde se mueve) solo los usa la vagoneta: su dibujo y las caras que llevan ruedas.
 */
export function makeMover({ w, d, style: ficha, index = 0, level = 'low', axis = 'x' }) {
  if (ficha.kind === 'scarab') return makeBloque({ w, d, style: ficha });
  if (isVentas(ficha)) return makeToro({ w, d, style: ficha, index, level, axis });
  const b = new DecorBuilder(), style = styleOf(ficha);
  MOVERS[familyOf(style)](b, w, d, style, mainOf(style, index), 'low', index, axis);
  return finish(b, 'obstacle-mover', level);
}

/** Alto de los raíles (m): la bola rueda por encima, la física no los ve. */
export const TRACK_H = 0.014;
/** Tope de triángulos de la vía de una vagoneta. */
export const TRACK_BUDGET = 260;

/** Raíl del bloque arcade: chapa oscura, dos perfiles de acero y flechas dobles hacia fuera en cada extremo. */
function arcadeTrack(m, s) {
  const b = new DecorBuilder(), [along, across] = m.axis === 'x' ? [m.w, m.d] : [m.d, m.w];
  // mismo margen que la vía de la mina: el raíl no atraviesa los muros que cierran el recorrido
  const L = m.range + along / 2 + 0.05, half = Math.max(0.08, across / 2 - 0.04), up = [0, 1, 0], y = TRACK_H * 0.6;
  box(b, [-L, L], [-0.004, TRACK_H * 0.4], [-half, half], shade(s.body, 0.5), shade(s.body, 0.7));
  for (const g of [-1, 1]) box(b, [-L, L], [-0.004, TRACK_H], [g * half - 0.016, g * half + 0.016], shade(s.trim, 0.7), paint(s.trim));
  const size = Math.min(0.1, half - 0.035), light = paint(s.warn[0], s.warnGlow);
  for (const g of [-1, 1]) {
    for (const k of [0, 1]) {
      const tip = g * (L - 0.04 - k * 0.11);
      for (const e of [-1, 1]) strip(b, [tip - g * size * 0.8, y, e * size], [tip, y, 0], up, 0.014, light);
    }
  }
  const mesh = new THREE.Mesh(b.geometry(), glowLambert());
  mesh.name = 'mover-track';
  mesh.receiveShadow = true;
  if (m.axis !== 'x') mesh.rotation.y = Math.PI / 2;
  return mesh;
}

/**
 * Vía de una vagoneta (familia mine; la arcade lleva su raíl y las demás nada): dos raíles y traviesas casi a ras del
 * césped, a lo largo de todo el recorrido del bloque (m.range a cada lado de su centro). Quieta, con el centro del recorrido en el origen.
 * Devuelve la malla, o null si el tema no la lleva.
 */
export function makeMoverTrack(m, style, level = 'medium') {
  if (style?.kind === 'arcade') return arcadeTrack(m, styleOf(style));
  if (style?.kind !== 'mine') return null;
  const b = new DecorBuilder(), surf = rusticSurf(b), [along, across] = m.axis === 'x' ? [m.w, m.d] : [m.d, m.w];
  const L = m.range + along / 2 + 0.05, gauge = across / 2 - 0.02, n = Math.max(4, Math.min(12, Math.round((2 * L) / 0.24)));
  const y1 = TRACK_H * 0.55;
  surf.as(SURF.wood, () => {
    for (let k = 0; k < n; k++) {
      const c = -L + 0.06 + ((2 * L - 0.12) * k) / (n - 1), e = 0.03 * (fixed(k, 81) - 0.5), o = gauge + 0.075 + e;
      box(b, [c - 0.042, c + 0.042], [-0.004, y1], [-o, o], shade(style.wood, 0.5), shade(style.wood, 0.62 + 0.2 * fixed(k, 80)));
    }
  }, (p) => [p[2], 0.5], 3);
  surf.as(SURF.iron, () => {
    for (const g of [-1, 1]) box(b, [-L, L], [-0.004, TRACK_H], [g * gauge - 0.016, g * gauge + 0.016], shade(MINE_IRON, 0.7), shade(0x9aa0a8, 0.95));
  });
  const mesh = new THREE.Mesh(rusticGeometry(b), rusticMaterial(decorLevel(level)));
  mesh.name = 'mover-track';
  mesh.receiveShadow = true;
  if (m.axis !== 'x') mesh.rotation.y = Math.PI / 2;
  return mesh;
}
