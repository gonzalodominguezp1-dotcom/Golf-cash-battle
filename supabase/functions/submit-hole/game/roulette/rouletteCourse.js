// La Ruleta: un hoyo dentro de un casino cuyo campo ES una rueda de ruleta europea (circular).
//
// En Mapas es local: gira en el propio móvil. En las partidas ocupa un puesto del sorteo (ROULETTE_SLOT, courses.js) y el
// número lo sortea el servidor; cada jugador sale de su franja (tableRouletteCourse). No va en COURSES, que es la lista
// de hoyos con salida y hoyo fijos.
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
// La física no lleva Math.sin/cos: el contorno es un polígono de 36 lados (los puntos se redondean al mm).

export const ROULETTE_NAME = 'La Ruleta';
export const ROULETTE_THEME = 'casino';
export const ROULETTE_MODEL = '/models/casino-blender.glb';
/** Altura del techo de la sala (m): la vista aérea lo oculta (debe coincidir con CZ de build_casino.py). */
export const ROULETTE_CEILING = 12;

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
const SIDES = 36;
const ring = (r, n, a0 = 0) => Array.from({ length: n }, (_, i) => polar(r, a0 + (i * Math.PI * 2) / n));

// Barandillas: la torreta (aro de 8 lados) y tres radios de latón entre las salidas
const HUB = ring(R_HUB, 8);
const SPOKES = [90, 210, 330].map((d) => seg(polar(2.9, deg(d)), polar(4.7, deg(d))));
const WALLS = [...HUB.map((p, i) => seg(p, HUB[(i + 1) % HUB.length])), ...SPOKES];

// Reparto del cuenco por sectores (ángulos en grados, horario desde arriba) para que nada se pise ni toque un muro:
//   salidas 60/180/300 (r 3,4) · radios 90/210/330 · terciopelo 60/180/300 (r 6,4) · rastrillos 0/120/240 (r 6,0)
//   fichas 30/90/150/210/270/330 (r 8,4, justo antes de los bolsillos) · dados en 90 y 270 (r 5,6) cruzando en z
const at = (r, d) => polar(r, deg(d));
const BUMPERS = [30, 90, 150, 210, 270, 330].map((d) => { const [x, z] = at(8.4, d); return { x, z, r: 0.35 }; });
// Terciopelo (frena)
const SAND = [60, 180, 300].map((d) => { const [x, z] = at(6.4, d); return { x, z, w: 1.8, d: 1.4 }; });
// Rastrillos de crupier (aspas)
const SPINNERS = [[0, 1.3], [120, -1.2], [240, 1.1]].map(([d, speed]) => { const [x, z] = at(6.0, d); return { x, z, len: 2.4, speed }; });
// Dados que cruzan el cuenco
const MOVERS = [90, 270].map((d, i) => {
  const [x, z] = at(5.8, d);
  return { x, z, w: 0.7, d: 0.7, axis: 'z', range: 0.8, speed: 1.0 + 0.2 * i, ...(i ? { phase: Math.PI } : {}) };
});

const BASE = Object.freeze({
  name: ROULETTE_NAME,
  tip: 'Elige una franja, mira dónde cae la bola en la rueda y juega hasta ese bolsillo. ¡Si eliges el 0 y sale, ganas sin tirar!',
  par: 3,
  maxStrokes: 12,
  theme: ROULETTE_THEME,
  // el casino (sala, techo, lámparas) es del modelo de Blender (01-TOOLS/blender/casino); el motor pone el paño
  // (con el hoyo recortado), las barandillas, las fichas, los rastrillos, los dados y el terciopelo
  model: { url: ROULETTE_MODEL, hide: ['terrain', 'decor', 'backdrop'], ceilingY: ROULETTE_CEILING },
  // la vista general encuadra la rueda (el techo se oculta desde arriba)
  view: { minX: -15, maxX: 15, minZ: -15, maxZ: 15, maxY: 3 },
  outline: ring(R_FIELD, SIDES, Math.PI / SIDES),
  walls: WALLS,
  bumpers: BUMPERS,
  sand: SAND,
  spinners: SPINNERS,
  movers: MOVERS,
  // puntos de paso de los rivales: ocho puntos del cuenco, a 8 m del centro
  waypoints: [30, 90, 150, 210, 270, 330].map((d) => polar(7.6, deg(d))),
});

/**
 * El hoyo listo para GolfGame.load: la salida de la franja elegida y el hoyo en el número que ha salido.
 * `roulette` lleva la jugada (para la interfaz y las pruebas).
 */
export function rouletteCourse({ zone, number, cine = null }) {
  const cup = cellCenter(number);
  const tee = teeOfZone(zone);
  return {
    ...BASE,
    tee,
    cup,
    aimYaw: Math.atan2(cup[0] - tee[0], -(cup[1] - tee[1])),
    roulette: { zone, number, color: colorOf(number), plenary: isPlenary(zone, number), zoneOfNumber: zoneOf(number) },
    // entrada dentro del juego (render/rouletteCine.js): solo al llegar del giro, no al reiniciar el hoyo. `text` lo pone
    // quien conoce el idioma (main.js)
    ...(cine ? { cine: { number, plenary: isPlenary(zone, number), ...cine } } : {}),
  };
}

/** Máximo de golpes de La Ruleta en las partidas (en Mapas, el de BASE). El mismo que course_max_strokes en la base. */
export const ROULETTE_TABLE_MAX = 8;
/** El hoyo de un jugador en una partida: su franja y el número de la mesa. Lo usan el juego y la función submit-hole. */
export const tableRouletteCourse = (play) => ({ ...rouletteCourse(play), maxStrokes: ROULETTE_TABLE_MAX });
/**
 * Su puesto en el sorteo (COURSE_SLOTS): lleva nombre, par y tema, pero no se juega tal cual. `rouletteTable` avisa de
 * que antes hay que elegir franja y tener el número.
 */
export const ROULETTE_SLOT = Object.freeze({ ...tableRouletteCourse({ zone: 1, number: 0 }), rouletteTable: true });

/** Lo que pasa tras el giro: acierta la franja (el número cae en ella) o no. */
export const hitsZone = (zone, number) => zoneOf(number) === zone;

/** El hoyo base (sin jugada): para la vista previa y las pruebas del trazado. */
export const ROULETTE_BASE = BASE;
