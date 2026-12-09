// Modo carrera: el circuito de karting Ángel Burgueño como «hoyo» para el motor del juego.
//
// No va en COURSES: no entra en torneos, ni en el servidor ni en la vista de mapas de siempre (es solo local).
// La física es la de siempre (paredes = barreras del circuito); course.race quita el hoyo (physics.js no emboca) y
// el juego cuenta vueltas con raceRules.js. El dibujo es el modelo de Blender (01-TOOLS/blender/karting).
import { KART_TRACK } from './kartTrack.data.js';
import { nearestSample } from './raceRules.js';

export const RACE_TRACK_ID = 'angel-burgueno';
export const RACE_LAPS = 1;
/** Sin acabar en este tiempo (s), fuera de carrera. */
export const RACE_TIME_LIMIT = 7 * 60; // los bots tardan ~2:30; con 3,2 m de ancho un humano torpe tarda bastante más
/** Cuenta atrás del semáforo antes de la salida (s). */
export const RACE_COUNTDOWN = 3;
/** Rivales en pista (bots). */
export const RACE_RIVALS = 7;

const T = KART_TRACK;
const N = T.center.length;
const at = (i) => T.center[((i % N) + N) % N];

function tangent(i) {
  const a = at(i + 2), b = at(i - 2);
  const dx = a[0] - b[0], dz = a[1] - b[1], l = Math.hypot(dx, dz);
  return [dx / l, dz / l];
}

/**
 * Placas de turbo: las elige y dibuja 01-TOOLS/blender/karting/trace.py (kartTrack.data.js: x, z, w, d, dir) en
 * rectas y salidas de curva repartidas por la vuelta. Cuadradas (~0,8 del ancho de pista) y empujan en el sentido de
 * carrera. speed: velocidad a la que el turbo deja de empujar (m/s).
 */
export const BOOST_SPEED = 18;
const boosts = () => T.boosts.map((b) => ({ ...b, speed: BOOST_SPEED }));

const islands = T.islands.flatMap((h) => h.map((p, i) => [p, h[(i + 1) % h.length]]));

/**
 * El circuito listo para GolfGame.load. slot: casilla de la parrilla de tu bola (0 = pole). Los bots salen de las
 * demás casillas (course.race.grid).
 */
export function raceCourse({ slot = 0 } = {}) {
  const grid = T.grid;
  const tee = grid[Math.min(slot, grid.length - 1)];
  const start = nearestSample(T.center, tee[0], tee[1]);
  // puntos de paso de los bots: la línea central desde la parrilla hasta pasada la meta (cada 1,5 m)
  const waypoints = [];
  for (let i = start + 3; i <= N * RACE_LAPS + 4; i += 3) waypoints.push(at(i));
  const cup = waypoints.pop(); // 2 m pasada la meta: los bots apuntan ahí al final (sin hoyo: no emboca)
  return {
    name: 'Circuito Ángel Burgueño',
    tip: 'Una vuelta al circuito de karting. ¡Gana el mejor tiempo! Los turbos azules te lanzan',
    par: 0,
    maxStrokes: 400,
    theme: 'meadowDay',
    fog: { near: 110, far: 360 },
    race: {
      id: RACE_TRACK_ID, laps: RACE_LAPS, center: T.center, length: T.length, width: T.width,
      grid: grid.filter((_, i) => i !== Math.min(slot, grid.length - 1)),
      timeLimit: RACE_TIME_LIMIT, countdown: RACE_COUNTDOWN,
    },
    // los bots solo miran unos pocos puntos por delante: la pista da muchas vueltas y no se ven los de otro tramo
    lookahead: 10,
    model: { url: '/models/karting-blender.glb', hide: ['floor', 'banks', 'walls', 'terrain', 'decor'] },
    aimYaw: Math.atan2(tangent(start)[0], -tangent(start)[1]),
    tee,
    cup,
    outline: T.outline,
    walls: islands,
    bumpers: [],
    sand: [],
    spinners: [],
    movers: [],
    boosts: boosts(),
    waypoints,
  };
}
