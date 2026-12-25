// Modo carrera: los circuitos (raceTracks.js) como «hoyo» para el motor del juego.
//
// No va en COURSES: no entra en torneos, ni en el servidor ni en la vista de mapas de siempre (es solo local).
// La física es la de siempre (paredes = barreras del circuito); course.race quita el hoyo (physics.js no emboca) y
// el juego cuenta vueltas con raceRules.js. El dibujo es el modelo de Blender de cada uno
// (01-TOOLS/blender/karting y 01-TOOLS/blender/nurburgring).
import { KART_TRACK } from './kartTrack.data.js';
import { NURBURGRING_TRACK } from './nurburgringTrack.data.js';
import { nearestSample } from './raceRules.js';
import { BURGUENO_ID, NURBURGRING_ID, RACE_TRACKS, raceTrackId } from './raceTracks.js';

export const RACE_LAPS = 1;
/** Sin acabar en este tiempo (s), fuera de carrera. */
export const RACE_TIME_LIMIT = 7 * 60; // los bots tardan ~2:30; con 3,2 m de ancho un humano torpe tarda bastante más
/** Cuenta atrás del semáforo antes de la salida (s). */
export const RACE_COUNTDOWN = 3;
/** Rivales en pista (bots). */
export const RACE_RIVALS = 7;

const at = (T, i) => T.center[((i % T.center.length) + T.center.length) % T.center.length];

function tangent(T, i) {
  const a = at(T, i + 2), b = at(T, i - 2);
  const dx = a[0] - b[0], dz = a[1] - b[1], l = Math.hypot(dx, dz);
  return [dx / l, dz / l];
}

/**
 * Turbos: los coloca el trace.py de cada circuito (*Track.data.js: x, z, w, d, dir, r, pieces) sobre las marcas de su plano
 * (9 en el Burgueño, los 15 números en Nürburgring). Cada uno es un tramo de pista de 2,6 m x 2,6 m que sigue la curva y empuja en el sentido de carrera. speed: velocidad a la que el turbo deja de empujar (m/s).
 */
export const BOOST_SPEED = 18;
// cada turbo va en piezas convexas que siguen la curva (pieces: p = 4 vértices, dir = tangente local): cada pieza lleva
// también la velocidad, que es lo que devuelve onBoost
const boosts = (T) => T.boosts.map((b) => ({ ...b, speed: BOOST_SPEED, pieces: b.pieces.map((pc) => ({ ...pc, speed: BOOST_SPEED })) }));

/** Huellas del modelo (01-TOOLS/blender/karting/layout.json y la tribuna que imprime build_karting.py), con margen. */
const KARTING_ZONES = [
  { x0: -1, z0: -50.5, x1: 19, z1: -39.5 }, // edificio principal y terraza
  { x0: -29, z0: -51, x1: -5, z1: -39 }, // nave gris con marquesina
  { x0: -5, z0: -38, x1: 25.5, z1: -30 }, // aparcamiento y su acceso
  { x0: 20.5, z0: -67, x1: 25.5, z1: -30 },
  { x0: -130, z0: -67, x1: 130, z1: -57 }, // carretera
  { x0: 35.5, z0: -6, x1: 46, z1: 12 }, // tribuna
];

/** Huellas del modelo de Nürburgring (las imprime build_nurburgring.py). */
const NURBURGRING_ZONES = [
  { poly: [[38.2, -10.9], [10.3, -1.4], [13.0, 6.4], [40.8, -3.1]] }, // recta
  { poly: [[41.6, -1.9], [31.7, 0.5], [14.1, 6.5], [15.0, 9.7], [17.6, 14.1], [43.7, 4.5]] }, // fan
  { poly: [[42.4, 7.1], [15.1, 16.4], [18.5, 26.2], [45.8, 16.9]] }, // parking
  { poly: [[0.3, 6.9], [-11.2, 12.1], [-9.5, 15.9], [2.0, 10.7]] }, // noria
  { poly: [[0.4, 0.4], [-1.2, 1.3], [2.0, 7.3], [3.6, 6.4]] }, // pantalla
  { poly: [[27.7, -22.4], [12.2, -17.1], [13.7, -12.6], [29.3, -17.9], [31.6, -19.5], [30.7, -22.4]] }, // boxes
  { poly: [[10.5, -26.5], [5.9, -25.6], [5.3, -22.8], [20.4, -19.7], [26.2, -21.5], [26.6, -23.3]] }, // paddock
  { poly: [[-46.8, -28.0], [-50.5, -27.6], [-53.6, -25.5], [-55.3, -22.2], [-58.4, -9.7], [-57.7, -6.2], [-55.6, -3.3], [-50.0, 0.6], [-46.9, 1.9], [-43.4, 2.2], [-40.2, 1.0], [-29.0, -5.9], [-27.5, -9.4], [-27.9, -13.1], [-34.3, -24.5], [-37.1, -26.3]] }, // colina
  { poly: [[58.3, -20.3], [48.6, -12.6], [52.4, -7.8], [62.1, -15.5]] }, // tribuna 15
  { poly: [[-2.4, -39.0], [-17.1, -31.9], [-14.5, -26.5], [0.3, -33.6]] }, // tribuna 12
  { poly: [[14.9, -39.7], [13.9, -34.4], [24.7, -32.3], [35.7, -32.0], [36.0, -33.7], [25.7, -37.5]] }, // tribuna 13
  { poly: [[-37.1, 30.1], [-48.5, 37.1], [-45.4, 42.3], [-33.9, 35.3]] }, // tribuna 7
  { poly: [[-20.1, 27.3], [-30.5, 27.9], [-30.2, 33.2], [-19.8, 32.6]] }, // tribuna 6
  { poly: [[-24.7, -6.7], [-32.0, 0.7], [-28.2, 4.4], [-20.9, -3.0]] }, // tribuna 10
  { poly: [[-37.4, 13.8], [-43.0, 15.8], [-42.3, 17.6], [-36.7, 15.6]] }, // pantalla 8
  { poly: [[22.5, 36.2], [16.3, 37.1], [17.7, 46.0], [23.8, 45.0]] }, // pasarela
  { poly: [[63.0, -10.5], [60.2, -9.3], [59.0, -6.5], [62.7, 3.9], [67.2, 2.5], [66.8, -7.7], [65.5, -9.6]] }, // helipuerto
  { poly: [[-24.0, -14.3], [-26.7, -13.3], [-28.0, -9.8], [-27.1, -7.4], [-25.0, -6.5], [-22.0, -7.1], [-20.6, -9.1], [-22.2, -13.7]] }, // estanque
  { poly: [[-76.0, 2.4], [-84.5, 7.7], [-86.9, 13.2], [-90.2, 31.6], [-84.4, 40.2], [-68.4, 41.8], [-65.6, 40.7], [-59.8, 13.4], [-59.8, 7.8], [-61.4, 4.5]] }, // pueblo
  { poly: [[2.9, 17.0], [-8.0, 17.7], [-11.7, 25.4], [-12.4, 29.2], [-11.2, 38.0], [-8.9, 39.3], [-5.2, 40.4], [-0.6, 39.7], [14.3, 35.6], [17.5, 32.9], [17.0, 30.7], [9.8, 23.1]] }, // camping sur
  { poly: [[-15.2, 31.7], [-33.1, 33.5], [-44.2, 42.1], [-44.1, 43.7], [-36.9, 43.8], [-15.1, 41.4]] }, // camping 7
  { poly: [[18.1, -51.4], [8.6, -50.7], [9.4, -45.2], [11.5, -41.9], [16.6, -39.5], [33.2, -36.5], [56.2, -38.4], [56.2, -43.9], [48.7, -47.6], [38.0, -49.4]] }, // camping norte
  { poly: [[-36.3, 4.8], [-45.1, 4.6], [-48.4, 5.8], [-51.2, 6.9], [-58.3, 11.5], [-57.0, 20.3], [-42.9, 15.9], [-37.2, 12.9], [-34.7, 8.6], [-34.4, 6.4]] }, // camping 9
  { poly: [[58.1, 3.7], [45.2, 8.6], [48.9, 18.3], [61.8, 13.4]] }, // campo 0
  { poly: [[38.5, 26.0], [23.5, 31.1], [25.5, 37.0], [40.5, 31.9]] }, // campo 1
  { poly: [[-60.9, -48.4], [-67.0, -37.2], [-53.1, -29.6], [-47.0, -40.8]] }, // campo 2
  { poly: [[-30.9, -43.9], [-43.3, -37.9], [-39.1, -29.1], [-26.7, -35.1]] }, // campo 3
  { poly: [[-61.4, -22.6], [-76.2, -21.1], [-74.6, -5.4], [-59.8, -6.9]] }, // campo 4
  { poly: [[53.7, 18.7], [44.1, 22.7], [45.4, 26.0], [55.0, 22.0]] }, // granja
  { poly: [[-82.4, 55.8], [-78.9, 55.1], [-80.3, 48.0], [-113.2, 54.9], [-116.7, 55.6], [-115.3, 62.6]] }, // carretera
  { poly: [[-53.0, 51.7], [-49.4, 51.2], [-50.4, 44.0], [-83.6, 48.7], [-87.2, 49.2], [-86.2, 56.3]] }, // carretera
  { poly: [[-23.3, 49.8], [-19.7, 49.6], [-20.2, 42.4], [-53.7, 44.5], [-57.3, 44.7], [-56.8, 51.9]] }, // carretera
  { poly: [[6.7, 46.7], [10.3, 46.3], [9.5, 39.2], [-23.9, 42.7], [-27.5, 43.0], [-26.7, 50.2]] }, // carretera
  { poly: [[36.5, 41.7], [40.0, 41.1], [38.8, 34.0], [5.7, 39.6], [2.2, 40.2], [3.4, 47.3]] }, // carretera
  { poly: [[62.8, 25.7], [65.8, 23.8], [62.0, 17.7], [34.0, 35.1], [30.9, 37.0], [34.7, 43.1]] }, // carretera
  { poly: [[74.6, -3.9], [75.8, -7.3], [69.1, -9.8], [57.5, 21.4], [56.2, 24.8], [63.0, 27.3]] }, // carretera
  { poly: [[77.7, -34.6], [78.1, -38.2], [70.9, -38.9], [67.6, -5.5], [67.3, -1.9], [74.4, -1.2]] }, // carretera
  { poly: [[87.7, -61.8], [88.9, -65.2], [82.2, -67.6], [70.8, -36.2], [69.5, -32.8], [76.3, -30.4]] }, // carretera
  { poly: [[105.0, -84.7], [107.1, -87.6], [101.4, -91.9], [81.4, -65.2], [79.3, -62.3], [85.0, -58.0]] }, // carretera
];

const TRACKS = {
  [NURBURGRING_ID]: {
    data: NURBURGRING_TRACK, url: '/models/nurburgring-blender.glb', zones: NURBURGRING_ZONES,
    tip: 'Una vuelta a Nürburgring. ¡Gana el mejor tiempo! Hay un turbo azul en cada una de las 15 curvas',
  },
  [BURGUENO_ID]: {
    data: KART_TRACK, url: '/models/karting-blender.glb', zones: KARTING_ZONES,
    tip: 'Una vuelta al circuito de karting. ¡Gana el mejor tiempo! Los turbos azules te lanzan',
  },
};

/**
 * El circuito listo para GolfGame.load. slot: casilla de la parrilla de tu bola (0 = pole). Los bots salen de las
 * demás casillas (course.race.grid). track: id del circuito (raceTracks.js).
 */
export function raceCourse({ slot = 0, track } = {}) {
  const id = raceTrackId(track);
  const { data: T, url, zones, tip } = TRACKS[id];
  const N = T.center.length;
  const grid = T.grid;
  const tee = grid[Math.min(slot, grid.length - 1)];
  const start = nearestSample(T.center, tee[0], tee[1]);
  // puntos de paso de los bots: la línea central desde la parrilla hasta pasada la meta (cada 1,5 m)
  const waypoints = [];
  for (let i = start + 3; i <= N * RACE_LAPS + 4; i += 3) waypoints.push(at(T, i));
  const cup = waypoints.pop(); // 2 m pasada la meta: los bots apuntan ahí al final (sin hoyo: no emboca)
  return {
    name: RACE_TRACKS.find((t) => t.id === id).name,
    tip,
    par: 0,
    maxStrokes: 400,
    theme: 'meadowDay',
    fog: { near: 110, far: 360 },
    race: {
      id, laps: RACE_LAPS, center: T.center, length: T.length, width: T.width,
      grid: grid.filter((_, i) => i !== Math.min(slot, grid.length - 1)),
      timeLimit: RACE_TIME_LIMIT, countdown: RACE_COUNTDOWN,
    },
    // los bots solo miran unos pocos puntos por delante: la pista da muchas vueltas y no se ven los de otro tramo
    lookahead: 10,
    // el decorado del tema (árboles con viento, arbustos, rocas, hierba) lo pone el motor alrededor del circuito; las zonas
    // son lo que ocupa el modelo (edificios, aparcamiento, carretera, tribuna) para que no salga nada dentro
    model: { url, hide: ['floor', 'banks', 'walls', 'terrain'], zones },
    aimYaw: Math.atan2(tangent(T, start)[0], -tangent(T, start)[1]),
    tee,
    cup,
    outline: T.outline,
    walls: T.islands.flatMap((h) => h.map((p, i) => [p, h[(i + 1) % h.length]])),
    bumpers: [],
    sand: [],
    spinners: [],
    movers: [],
    boosts: boosts(T),
    waypoints,
  };
}
