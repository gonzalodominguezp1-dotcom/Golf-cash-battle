// La Ruleta: un hoyo dentro de un casino cuyo campo es el paño de una mesa de ruleta europea.
//
// No va en COURSES (como el Modo Carrera): es local, sin servidor ni torneos, porque el hoyo cambia en cada giro.
// La física es la de siempre; lo único dinámico son la salida (tee) y el hoyo (cup), que fija rouletteCourse() tras girar.
//
// El paño: 12 filas de 3 números (a lo largo de z) y, en un extremo, la casilla del 0 de lado a lado.
//   0                       z +18,4 .. +22,4 (la casilla del 0)
//   1-12   (filas 1 a 4)    z +18,4 .. +4,8
//   13-24  (filas 5 a 8)    z  +4,8 .. -8,8
//   25-36  (filas 9 a 12)   z  -8,8 .. -22,4
// Cada número es una casilla de 3,6 x 3,4 m y el hoyo está en su centro. Los obstáculos van sobre las líneas
// del paño (nunca en el centro de una casilla), así que ningún número queda tapado.
//
// Las tres docenas se separan con barandillas de latón que dejan una puerta: al pasar de una docena a otra hay que
// rodear por la puerta (la de 1-12 a 13-24 a la derecha, la de 13-24 a 25-36 a la izquierda).
// La física no lleva Math.sin/cos: la ruleta no tiene curvas, todo son segmentos.

export const ROULETTE_NAME = 'La Ruleta';
export const ROULETTE_THEME = 'casino';
export const ROULETTE_MODEL = '/models/casino-blender.glb';

/** Ancho y largo de una casilla de número (m) y fondo de la casilla del 0. */
export const CELL_X = 3.6;
export const CELL_Z = 3.4;
export const ZERO_DEPTH = 4;
export const ROWS = 12;
const HALF_W = (3 * CELL_X) / 2; // 5,4
/** z del borde de la fila 0 (donde acaba la casilla del 0). */
const TABLE_TOP = 18.4;
const rowEdge = (k) => Math.round((TABLE_TOP - CELL_Z * k) * 100) / 100; // borde k: 0 = el del 0, 12 = el fondo

/** Las cuatro franjas que se pueden elegir. `edge` es el borde de la docena por donde se entra (la salida va dentro). */
export const ZONES = Object.freeze([
  Object.freeze({ id: 0, label: '0', from: 0, to: 0 }),
  Object.freeze({ id: 1, label: '1-12', from: 1, to: 12 }),
  Object.freeze({ id: 2, label: '13-24', from: 13, to: 24 }),
  Object.freeze({ id: 3, label: '25-36', from: 25, to: 36 }),
]);

/** Orden de los números en la rueda europea (sentido horario desde el 0). */
export const WHEEL_ORDER = Object.freeze([0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26]);

const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
/** 'green' (el 0), 'red' o 'black'. */
export const colorOf = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');

const validNumber = (n) => Number.isInteger(n) && n >= 0 && n <= 36;

/** Franja (0..3) a la que pertenece el número. */
export function zoneOf(n) {
  if (!validNumber(n)) throw new RangeError(`número de ruleta fuera de 0-36: ${n}`);
  return n === 0 ? 0 : Math.ceil(n / 12);
}

/** Centro de la casilla de un número [x, z]: es donde va el hoyo. */
export function cellCenter(n) {
  if (!validNumber(n)) throw new RangeError(`número de ruleta fuera de 0-36: ${n}`);
  if (n === 0) return [0, Math.round(((TABLE_TOP + ZERO_DEPTH / 2) * 100)) / 100];
  const row = Math.floor((n - 1) / 3);
  const col = (n - 1) % 3;
  return [(col - 1) * CELL_X, Math.round((TABLE_TOP - CELL_Z * (row + 0.5)) * 100) / 100];
}

/** Salida de cada franja [x, z]. La del 0 es el propio hoyo del 0 (si cae el 0, ganas sin tirar). */
export function teeOfZone(zone) {
  if (zone === 0) return cellCenter(0);
  if (zone < 0 || zone > 3 || !Number.isInteger(zone)) throw new RangeError(`franja de ruleta fuera de 0-3: ${zone}`);
  // 0,8 m dentro de la docena, en el centro del paño
  return [0, Math.round((rowEdge((zone - 1) * 4) - 0.8) * 100) / 100];
}

/** Quien elige el 0 y ve caer el 0 gana sin dar un golpe. */
export const isPlenary = (zone, number) => zone === 0 && number === 0;

/** Número ganador: entero uniforme 0..36. `rand` devuelve [0, 1) (para pruebas); sin él, crypto. */
export function spinNumber(rand) {
  if (rand) return Math.min(36, Math.floor(rand() * 37));
  const c = globalThis.crypto;
  if (c?.getRandomValues) {
    // sin sesgo: rechaza los valores del final que no caben en un múltiplo de 37
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / 37) * 37;
    do c.getRandomValues(buf); while (buf[0] >= limit);
    return buf[0] % 37;
  }
  return Math.floor(Math.random() * 37);
}

const seg = (x0, z0, x1, z1) => [[x0, z0], [x1, z1]];
const GATE = 4.6; // ancho de las puertas entre docenas
const GATE0 = 3.6; // ancho de la puerta de la casilla del 0

// Barandillas: el 0 se separa de las filas con una puerta central; entre docenas, una puerta alternada
const E0 = rowEdge(0), E4 = rowEdge(4), E8 = rowEdge(8);
const WALLS = [
  // casilla del 0: barandilla con puerta en el centro
  seg(-HALF_W, E0, -GATE0 / 2, E0),
  seg(GATE0 / 2, E0, HALF_W, E0),
  // 1-12 / 13-24: puerta a la derecha
  seg(-HALF_W, E4, HALF_W - GATE, E4),
  // 13-24 / 25-36: puerta a la izquierda
  seg(-HALF_W + GATE, E8, HALF_W, E8),
];

// Fichas de póker (rebotan) sobre las líneas del paño: x ±1,8 (entre columnas), z en el borde de una fila
const BUMPERS = [
  [-1.8, rowEdge(2)], [1.8, rowEdge(1)], [1.8, rowEdge(3)],
  [-1.8, rowEdge(5)], [1.8, rowEdge(5)],
  [-1.8, rowEdge(6)], [-1.8, rowEdge(9)], [1.8, rowEdge(10)], [-1.8, rowEdge(11)],
].map(([x, z]) => ({ x, z, r: 0.35 }));

// Terciopelo (frena): parches sobre las líneas, nunca sobre un hoyo
const SAND = [
  { x: -1.8, z: rowEdge(1), w: 1.8, d: 1.4 },
  { x: 1.8, z: rowEdge(6), w: 1.8, d: 1.4 },
  { x: -1.8, z: rowEdge(8) + 0.0, w: 1.6, d: 1.2 },
  { x: 1.8, z: rowEdge(11), w: 1.8, d: 1.4 },
];

// Rastrillos de crupier (aspas): radio 1,2, a 2,5 m del centro de la casilla más cercana
const SPINNERS = [
  { x: 1.8, z: rowEdge(2), len: 2.4, speed: 1.3 },
  { x: -1.8, z: rowEdge(7), len: 2.4, speed: -1.2 },
  { x: 1.8, z: rowEdge(9) + 0.0, len: 2.4, speed: 1.1 },
];

// Dados que cruzan el paño por una línea entre filas
const MOVERS = [
  { x: 0, z: rowEdge(6), w: 0.7, d: 0.7, axis: 'x', range: 3, speed: 1.0 },
  { x: 0, z: rowEdge(10), w: 0.7, d: 0.7, axis: 'x', range: 3, speed: 1.2, phase: Math.PI },
];

const BASE = Object.freeze({
  name: ROULETTE_NAME,
  tip: 'Elige una franja, mira dónde cae la bola y juega hasta ese número. ¡Si eliges el 0 y sale, ganas sin tirar!',
  par: 3,
  maxStrokes: 12,
  theme: ROULETTE_THEME,
  // el casino (sala, techo, lámparas) es del modelo de Blender (01-TOOLS/blender/casino); el motor pone el paño
  // (con el hoyo recortado), las barandillas, las fichas, los rastrillos, los dados y el terciopelo
  model: { url: ROULETTE_MODEL, hide: ['terrain', 'decor', 'backdrop'] },
  // la vista general encuadra la sala entera
  view: { minX: -17, maxX: 17, minZ: -34, maxZ: 34, maxY: 9 },
  outline: [
    [-HALF_W + 0.4, rowEdge(0) + ZERO_DEPTH], [HALF_W - 0.4, rowEdge(0) + ZERO_DEPTH], [HALF_W, rowEdge(0) + ZERO_DEPTH - 0.4],
    [HALF_W, rowEdge(12) + 0.4], [HALF_W - 0.4, rowEdge(12)], [-HALF_W + 0.4, rowEdge(12)], [-HALF_W, rowEdge(12) + 0.4],
    [-HALF_W, rowEdge(0) + ZERO_DEPTH - 0.4],
  ],
  walls: WALLS,
  bumpers: BUMPERS,
  sand: SAND,
  spinners: SPINNERS,
  movers: MOVERS,
  // puntos de paso de los rivales: el centro de cada puerta entre docenas (y los dos lados de cada una)
  waypoints: [
    [0, E0 + 0.6], [0, E0 - 0.6],
    [HALF_W - GATE / 2, E4 + 0.6], [HALF_W - GATE / 2, E4 - 0.6],
    [-HALF_W + GATE / 2, E8 + 0.6], [-HALF_W + GATE / 2, E8 - 0.6],
  ],
});

/**
 * El hoyo listo para GolfGame.load: la salida de la franja elegida y el hoyo en el número que ha salido.
 * `roulette` lleva la jugada (para la interfaz y las pruebas).
 */
export function rouletteCourse({ zone, number }) {
  const cup = cellCenter(number);
  const tee = teeOfZone(zone);
  return {
    ...BASE,
    tee,
    cup,
    aimYaw: Math.atan2(cup[0] - tee[0], -(cup[1] - tee[1])),
    roulette: { zone, number, color: colorOf(number), plenary: isPlenary(zone, number), zoneOfNumber: zoneOf(number) },
  };
}

/** Lo que pasa tras el giro: acierta la franja (el número cae en ella) o no. */
export const hitsZone = (zone, number) => zoneOf(number) === zone;

/** El hoyo base (sin jugada): para la vista previa y las pruebas del trazado. */
export const ROULETTE_BASE = BASE;
