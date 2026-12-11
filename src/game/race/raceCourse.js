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
 * Turbos: los coloca 01-TOOLS/blender/karting/trace.py (kartTrack.data.js: x, z, w, d, dir, r, pieces) sobre las 9 marcas
 * del circuito. Cada uno es un tramo de pista de 2,6 m x 2,6 m que sigue la curva y empuja en el sentido de carrera. speed: velocidad a la que el turbo deja de empujar (m/s).
 */
export const BOOST_SPEED = 18;
// cada turbo va en piezas convexas que siguen la curva (pieces: p = 4 vértices, dir = tangente local): cada pieza lleva
// también la velocidad, que es lo que devuelve onBoost
const boosts = () => T.boosts.map((b) => ({ ...b, speed: BOOST_SPEED, pieces: b.pieces.map((pc) => ({ ...pc, speed: BOOST_SPEED })) }));

/** Huellas del modelo (01-TOOLS/blender/karting/layout.json y la tribuna que imprime build_karting.py), con margen. */
const MODEL_ZONES = [
  { x0: -1, z0: -50.5, x1: 19, z1: -39.5 }, // edificio principal y terraza
  { x0: -29, z0: -51, x1: -5, z1: -39 }, // nave gris con marquesina
  { x0: -5, z0: -38, x1: 25.5, z1: -30 }, // aparcamiento y su acceso
  { x0: 20.5, z0: -67, x1: 25.5, z1: -30 },
  { x0: -130, z0: -67, x1: 130, z1: -57 }, // carretera
  { x0: 35.5, z0: -6, x1: 46, z1: 12 }, // tribuna
];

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
    // el decorado del tema (árboles con viento, arbustos, rocas, hierba) lo pone el motor alrededor del circuito; las zonas
    // son lo que ocupa el modelo (edificios, aparcamiento, carretera, tribuna) para que no salga nada dentro
    model: { url: '/models/karting-blender.glb', hide: ['floor', 'banks', 'walls', 'terrain'], zones: MODEL_ZONES },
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
