// La Ruleta: un hoyo dentro de un casino cuyo campo ES una rueda de ruleta europea (circular).
//
// No va en COURSES (como el Modo Carrera): es local, sin servidor ni torneos, porque el hoyo cambia en cada giro.
// La física es la de siempre; lo único dinámico son la salida (tee) y el hoyo (cup), que fija rouletteCourse() tras girar.
//
// La rueda (centro en el origen, 0 arriba = z+, ángulos en sentido horario como en la pantalla del giro):
//   - Anillo de 37 bolsillos en el orden europeo, entre r 9,3 y r 12,5: el hoyo va en el centro del bolsillo del
//     número que ha salido (r 10,9). Cada bolsillo mide 9,73° (unos 1,85 m de ancho a la altura del hoyo).
//   - Cuenco central (r < 9,3): aquí aparece cada franja, entre la torreta (un aro de barandilla en el centro) y
//     los bolsillos, con obstáculos: radios de latón, fichas, terciopelo, rastrillos y dados.
// Las franjas (0, 1-12, 13-24, 25-36) se reparten por la rueda en el orden europeo, así que cada una sale en un
// punto distinto del cuenco y la distancia al hoyo cambia con el número. La del 0 sale DENTRO del bolsillo del 0
// (si cae el 0, ganas sin dar un golpe). Ningún obstáculo cubre un bolsillo ni una salida.
// La física no lleva Math.sin/cos: el contorno es un polígono de 48 lados (los puntos se redondean al mm).

export const ROULETTE_NAME = 'La Ruleta';
export const ROULETTE_THEME = 'casino';
export const ROULETTE_MODEL = '/models/casino-blender.glb';

/** Radios (m): campo jugable, borde exterior/interior del anillo de bolsillos, centro del hoyo y torreta. */
export const R_FIELD = 13;
export const R_POCKET_OUT = 12.5;
export const R_POCKET_IN = 9.3;
export const R_CUP = 10.9;
export const R_HUB = 1.3;
export const POCKET_COUNT = 37;
const POCKET_ARC = (Math.PI * 2) / POCKET_COUNT;
const mm = (v) => Math.round(v * 1000) / 1000;
/** Punto [x, z] a radio r y ángulo a (rad, 0 = arriba/z+, horario). */
export const polar = (r, a) => [mm(r * Math.sin(a)), mm(r * Math.cos(a))];
const deg = (d) => (d * Math.PI) / 180;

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

/** Ángulo (rad) del centro del bolsillo de un número: 0 arriba, horario, igual que en la pantalla del giro. */
export function pocketAngle(n) {
  if (!validNumber(n)) throw new RangeError(`número de ruleta fuera de 0-36: ${n}`);
  return (WHEEL_ORDER.indexOf(n) + 0.5) * POCKET_ARC;
}

/** Centro del bolsillo de un número [x, z]: es donde va el hoyo. */
export const cellCenter = (n) => polar(R_CUP, pocketAngle(n));

/** Ángulos (grados) de las tres salidas del cuenco, a 3,4 m de la torreta. */
const TEE_ANGLES = [60, 180, 300];
const TEE_R = 3.4;

/** Salida de cada franja [x, z]. La del 0 es el propio hoyo del 0 (si cae el 0, ganas sin tirar). */
export function teeOfZone(zone) {
  if (zone === 0) return cellCenter(0);
  if (zone < 0 || zone > 3 || !Number.isInteger(zone)) throw new RangeError(`franja de ruleta fuera de 0-3: ${zone}`);
  return polar(TEE_R, deg(TEE_ANGLES[zone - 1]));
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

const seg = (p, q) => [p, q];
const SIDES = 48;
const ring = (r, n, a0 = 0) => Array.from({ length: n }, (_, i) => polar(r, a0 + (i * Math.PI * 2) / n));

// Barandillas: la torreta (aro de 16 lados) y cuatro radios de latón que parten el cuenco
const HUB = ring(R_HUB, 16);
const SPOKES = [45, 135, 225, 315].map((d) => seg(polar(5.4, deg(d)), polar(7.4, deg(d))));
const WALLS = [...HUB.map((p, i) => seg(p, HUB[(i + 1) % HUB.length])), ...SPOKES];

// Fichas de póker (rebotan) en el cuenco y sobre los filetes entre bolsillos (r 8,3: nunca sobre un hoyo)
const BUMPERS = [
  [8.3, 10], [8.3, 70], [8.3, 130], [8.3, 190], [8.3, 250], [8.3, 310],
  [4.6, 0], [4.6, 120], [4.6, 240],
].map(([r, d]) => { const [x, z] = polar(r, deg(d)); return { x, z, r: 0.35 }; });

// Terciopelo (frena): parches en el cuenco
const SAND = [20, 110, 200, 290].map((d) => { const [x, z] = polar(6.5, deg(d)); return { x, z, w: 1.8, d: 1.4 }; });

// Rastrillos de crupier (aspas)
const SPINNERS = [[75, 1.3], [195, -1.2], [315, 1.1]].map(([d, speed]) => {
  const [x, z] = polar(6.9, deg(d));
  return { x, z, len: 2.4, speed };
});

// Dados que cruzan el cuenco
const MOVERS = [
  { x: 0, z: 7.6, w: 0.7, d: 0.7, axis: 'x', range: 2.6, speed: 1.0 },
  { x: 0, z: -7.6, w: 0.7, d: 0.7, axis: 'x', range: 2.6, speed: 1.2, phase: Math.PI },
];

const BASE = Object.freeze({
  name: ROULETTE_NAME,
  tip: 'Elige una franja, mira dónde cae la bola en la rueda y juega hasta ese bolsillo. ¡Si eliges el 0 y sale, ganas sin tirar!',
  par: 3,
  maxStrokes: 12,
  theme: ROULETTE_THEME,
  // el casino (sala, techo, lámparas) es del modelo de Blender (01-TOOLS/blender/casino); el motor pone el paño
  // (con el hoyo recortado), las barandillas, las fichas, los rastrillos, los dados y el terciopelo
  model: { url: ROULETTE_MODEL, hide: ['terrain', 'decor', 'backdrop'] },
  // la vista general encuadra la sala entera
  view: { minX: -20, maxX: 20, minZ: -22, maxZ: 22, maxY: 9 },
  outline: ring(R_FIELD, SIDES, Math.PI / SIDES),
  walls: WALLS,
  bumpers: BUMPERS,
  sand: SAND,
  spinners: SPINNERS,
  movers: MOVERS,
  // puntos de paso de los rivales: ocho puntos del cuenco, a 8 m del centro
  waypoints: [22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5].map((d) => polar(8.0, deg(d))),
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
