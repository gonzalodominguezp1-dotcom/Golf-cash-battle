import { dcos, dsin } from './physics.js';
import { ROULETTE_SLOT } from './roulette/rouletteCourse.js';

// Cada hoyo: contorno (polígono cerrado de paredes), paredes internas,
// setas, arena, aspas giratorias, aceleradores, bloques móviles, pendientes,
// montículos, loopings, molinos, portales y tubos (portales con salida
// dirigida). Solo se añaden hoyos al final: el servidor guarda el índice.
// Coordenadas en el plano del suelo (x, z); -z es "hacia delante".
// waypoints: puntos de paso que usan los rivales para rodear paredes.
// Un looping: la bola entra por un extremo (a lo largo de dir) y va por un
// carril que da una vuelta de radio radius mientras avanza len por el suelo.
// Si no llega con fuerza arriba, se cae y vuelve por donde ha entrado.
// Una rampa de salto: sube h a lo largo de dir (solo ejes) y lleva paredes a
// los lados, así solo se entra por el pie. Al pasar por el labio la bola vuela
// con salida lift (tangente del ángulo: el labio es un trampolín).
function ramp({ x, z, w = 1.7, d = 1.6, dir = [0, -1], h = 0.32, lift = 0.42, maxV }) {
  const along = dir[0] !== 0;
  const hw = along ? d / 2 : w / 2, hl = along ? w / 2 : d / 2;
  // lados: paralelos a dir, a hw del centro
  const sx = along ? 0 : hw, sz = along ? hw : 0, lx = dir[0] * hl, lz = dir[1] * hl;
  const walls = [
    [[x - sx - lx, z - sz - lz], [x - sx + lx, z - sz + lz]],
    [[x + sx - lx, z + sz - lz], [x + sx + lx, z + sz + lz]],
  ];
  return { ramp: { x, z, w, d, dir, h, lift, ...(maxV ? { maxV } : {}) }, walls };
}

// Dentro del Volcán: se sale en un sendero de la ladera, la cueva lleva por un
// tubo de lava que cae dentro, a una cámara en U con lava en medio. Al caer la
// bola queda entre dos rampas: la de delante salta el río del brazo izquierdo
// (el camino largo, por abajo) y la de la derecha cruza la U de un salto (atajo).
// El hoyo está al fondo a la derecha: por abajo se llega rodeando la curva de la
// U; por el atajo hay que bajar el brazo derecho saltando (o esquivando) su río.
// Jugando perfecto, los tres caminos (rampa, puente de roca y atajo) salen en 3.
const VOLCANO_RAMP_A = ramp({ x: -3.4, z: 4.2 });
const VOLCANO_SHORTCUT = ramp({ x: -2.15, z: 6.2, w: 1.6, d: 1.7, dir: [1, 0] });
const VOLCANO_RAMP_B = ramp({ x: 3.4, z: -1.4 });

// El Templo de la Selva: una U alrededor de la laguna de la selva. Tres
// maneras de llegar, parecidas en golpes pero con riesgos distintos:
// - la U entera (subir, cruzar el templo y bajar): larga pero segura;
// - el sendero del centro (por el paso de arriba de la calzada, bajando y
//   cruzando el puente): más corto, con aspa, charca y bloques en el puente;
// - saltar la escuadra de la calzada con la rampa: cae junto a la charca del
//   sendero, solo bien medido se libra del agua. La rampa frena (maxV): ni a
//   tope pasa del puente, así que no ahorra más de un golpe.
// Jugando perfecto: 4 golpes por arriba, 5 por el sendero y 4 saltando
// (scripts/route-planner.mjs).
// El hoyo está al fondo a la derecha, al final del templo: la U llega por
// arriba y el sendero, tras el puente, sube por la bajada derecha.
// water: es como la lava (vuelves al sitio del golpe), pero se ve agua. Nada
// toca el contorno: el agua se recorta en el césped y tiene que quedar dentro.
const JUNGLE_JUMP_W1 = ramp({ x: -10.4, z: 7.95, w: 1.6, d: 1.5 });
const JUNGLE_JUMP_W2 = ramp({ x: 10.4, z: -0.25, w: 1.6, d: 1.5 });
const JUNGLE_CORNER_L = ramp({ x: -9.6, z: 0.6, w: 1.5, d: 1.5, dir: [1, 0], maxV: 7.5 });
const waterBox = (x0, x1, z0, z1, flow) => ({ poly: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], flow, water: true });

// El Glaciar: tres pistas en zigzag casi todas de hielo, donde la bola apenas
// frena (ice). Abajo, un lago helado con un agujero de agua en medio; al final,
// una grieta de pared a pared que se salta con la rampa o se cruza por el
// puente de hielo estrecho de la derecha.
const GLACIER_RAMP = ramp({ x: -3, z: -5.1, w: 1.6, d: 1.6 });

// El Viejo Roble: el hoyo está en un rincón cerrado a la derecha, y por el
// campo se llega rodeando (subir por la izquierda, cruzar arriba y bajar por
// la entrada del rincón). Junto a la salida, una rampa apunta fuera del campo,
// hacia un roble enorme que hay detrás de la valla (trees: solo lo toca la
// bola que vuela). Si la bola sale de la rampa y le da al tronco por su cara
// de delante, vuelve por encima de la valla y cae en el rincón del hoyo: el
// hoyo en uno es posible (el hoyo está en un embudo que recoge la bola),
// pero hay que medir dirección y fuerza (ver tests/oak-tree.test.js). Si no
// le das al roble, la bola cae fuera y vuelves a tirar desde la salida.
const OAK_RAMP = ramp({ x: 2.6, z: 4.2, w: 1.5, d: 1.3, dir: [1, 0], lift: 0.55 });

// El Santuario Celestial: una isla de piedra que flota sobre las nubes. Se sale
// en un islote aparte: la rampa lanza la bola por el aro de luz dorado, por
// encima del vacío, hasta la plaza de la isla (si no llega, cae a las nubes y
// vuelve al sitio del golpe). Desde la plaza, tres caminos al santuario del
// hoyo (abajo a la derecha):
// - la espiral de la izquierda: se entra por el pasillo pegado al del looping,
//   tangente a la vuelta (de r 3,9 alrededor de (-3,1, -1,6)), y se da una
//   vuelta entera hasta el pozo de luz del centro (embudo y portal), que deja
//   la bola en el santuario de abajo;
// - el looping dorado del centro, con acelerador: cae arriba del santuario;
// - los muros estrechos de la derecha, en zigzag, también arriba del santuario.
// Arriba del santuario, una rampa apunta fuera de la isla, al Árbol de la Vida
// (trees): bien dada, la bola rebota en el tronco y cae en el rincón del hoyo,
// como en El Viejo Roble. Los puntos de los arcos van redondeados a mano (sin
// Math.sin: la física tiene que dar lo mismo en el navegador y en el servidor).
// el labio del aro usa el mismo salto que El Abismo (lift por defecto, sin tope de velocidad)
const CIELO_ARO = ramp({ x: 0, z: 16.6, w: 1.7, d: 1.6 });
// el aro de luz: a z 14,6, centro (0; 1,0) y radio 0,96. Son tubos en 3D
// (rods) que la bola choca en el aire. Los puntos van a mano (sin Math.sin): la física tiene que dar lo mismo en el
// navegador y en el servidor.
const CIELO_RING_Z = 14.6;
const CIELO_RING_PTS = [[0.96, 1], [0.91, 1.3], [0.78, 1.56], [0.56, 1.78], [0.3, 1.91], [0, 1.96], [-0.3, 1.91], [-0.56, 1.78], [-0.78, 1.56], [-0.91, 1.3], [-0.96, 1], [-0.91, 0.7], [-0.78, 0.44], [-0.56, 0.22], [-0.3, 0.09], [0, 0.04], [0.3, 0.09], [0.56, 0.22], [0.78, 0.44], [0.91, 0.7]];
const cieloRods = () => {
  const at = (p) => [p[0], CIELO_RING_Z, p[1]];
  const rods = [];
  for (let i = 0; i < CIELO_RING_PTS.length; i++) {
    rods.push({ a: at(CIELO_RING_PTS[i]), b: at(CIELO_RING_PTS[(i + 1) % CIELO_RING_PTS.length]), r: 0.07 });
  }
  return rods;
};
const CIELO_RODS = cieloRods();
const CIELO_ARBOL = ramp({ x: 6.6, z: -9.8, w: 1.5, d: 1.3, dir: [1, 0], lift: 0.55 });
const CIELO_LOOP = { x: 1.6, z: -1.6, dir: [0, -1], len: 4.4, w: 1.6, radius: 0.9 };
// la espiral: el muro del pasillo de entrada (x -0,65) y tres cuartos de vuelta de r 2,45 a r 1,4 alrededor de (-3,1, -1,6)
const CIELO_ESPIRAL = [[-0.65, 1.44], [-0.65, -1.6], [-0.87, -2.41], [-1.35, -3.07], [-2.0, -3.51], [-2.73, -3.7], [-3.46, -3.62], [-4.08, -3.3], [-4.54, -2.81], [-4.8, -2.22], [-4.83, -1.6], [-4.65, -1.04], [-4.3, -0.59], [-3.84, -0.32], [-3.34, -0.22]];
const polyline = (pts) => pts.slice(1).map((p, i) => [pts[i], p]);

// El Gran Estadio: un hoyo grande dentro de un estadio de fútbol clásico, sobre el césped del terreno de juego
// (26,8 x 41,6 m entre líneas, el campo a escala 0,4). Se sale de la portería sur y el hoyo está en el punto de penalti
// de la portería norte, con el portero (una fila de tres jugadores) detrás, en la línea de gol.
// - Tres vallas a lo ancho del campo, con la abertura alternando (izquierda, derecha, izquierda): se cruza el campo en
//   zigzag. En cada abertura gira una barra de futbolín.
// - Atajo: una rampa salta la primera valla y se ahorra la travesía por la izquierda (solo con fuerza).
// - Ante la portería, dos estanques a los lados dejan un pasillo central: hay que colocarse en el centro para tirar.
// Jugando perfecto y a tope de fuerza sale en 4-5 (scripts/route-planner.mjs); la media ronda 10.
// Los arcos van redondeados a mano (sin Math.sin: la física tiene que dar lo mismo en el navegador y en el servidor).
// el salto sobre la primera valla: sube de la zona de salida a la del medio sin dar la vuelta por la abertura
const ESTADIO_SALTO = ramp({ x: -2, z: 11.3, w: 1.6, d: 1.6, dir: [0, -1], lift: 0.5, maxV: 7 });

// La Estación Orbital: la rampa de lanzamiento salta el vacío desde la salida del hangar, a la derecha
const ESPACIO_RAMPA = ramp({ x: 0.6, z: 11.8, w: 1.6, d: 1.6, dir: [0, -1], lift: 0.5 });
// el hoyo, dentro del anillo de atraque (octógono de radio 1,5 abierto al este). Puntos a mano (sin Math.sin)
const ESPACIO_CUP = [5.8, -18.4];
const ESPACIO_ANILLO = [[7.19, -17.83], [6.37, -17.01], [5.23, -17.01], [4.41, -17.83], [4.41, -18.97], [5.23, -19.79], [6.37, -19.79], [7.19, -18.97]];
// heatbox de una portería: palos y red de fondo (medio ancho 1,5; fondo 1 m): z = línea de gol, s = hacia dónde se aleja el fondo
const goalWalls = (z, s) => [[[-1.5, z], [-1.5, z + s * 1]], [[-1.5, z + s * 1], [1.5, z + s * 1]], [[1.5, z + s * 1], [1.5, z]]];

// Islas en las Nubes: un anillo de islas flotantes unidas por puentes. Se sale en la isla del portal (abajo a la
// izquierda) y el hoyo está en la isla del arco (arriba a la derecha). Desde la isla del cristal hay tres caminos:
// - el seguro: el puente con barandilla a la isla de las cascadas, la cuesta, la cornisa (con precipicio a la
//   izquierda) y el puente del norte;
// - el atajo del salto: la rampa salta el vacío hasta el final de la cornisa. Hace falta darle fuerte (tres cuartos de potencia): floja cae a las nubes;
// - el puente roto: una tabla estrecha y sin barandilla, cuesta arriba, hasta el islote del mirador y de ahí al hoyo.
// Las alturas (levels) solo se ven: 0 m la salida, 1 m las islas del medio, 2,4 m la zona alta. Las cuestas (slopes con
// base) son las que frenan de verdad. El anillo encierra un vacío: es un hueco (pit) y su borde son muros (ISLAS_DENTRO_*)
// salvo donde el camino no lleva barandilla. Los huecos van `open`: el motor no dibuja su pozo, se ve el mar de nubes.
const islaPoly = (pts) => pts.slice(1).map((p, i) => [pts[i], p]);
/** Muro redondo cerrado (fuente, pilar): n lados alrededor de (cx, cz), con dsin/dcos (deterministas) y a cm. */
const islaRound = (cx, cz, r, n) => {
  const cm = (v) => Math.round(v * 100) / 100, pts = [];
  for (let i = 0; i < n; i++) pts.push([cm(cx + r * dcos((i * 2 * Math.PI) / n)), cm(cz + r * dsin((i * 2 * Math.PI) / n))]);
  return islaPoly([...pts, pts[0]]);
};
// cuesta que sube `rise` m hacia el norte (-z) desde la altura `base`: la bola floja vuelve rodando abajo
const islaCuesta = ({ x, z, w, d, base, rise }) => ({ x, z, w, d, dir: [0, 1], base, accel: Math.round(((rise * 9.8) / (d - Math.min(0.6, d / 4))) * 1000) / 1000 });
const ISLAS_SALTO = ramp({ x: 3.9, z: -2.5, w: 1.5, d: 1.5, dir: [1, 0], lift: 0.5 });
// el borde de dentro del anillo, en dos tramos: el de la isla del cristal y la de las cascadas, y el de la zona alta
const ISLAS_DENTRO_SUR = [
  [3.8, -5.75], [5.1, -4.9], [6, -3.3], [6.1, -1.4], [5.6, 0.9], [4.5, 2.53], [8.7, 6.33], [9.8, 5.4], [11.4, 5], [11.4, 1.2], [12.4, 1.2],
];
const ISLAS_DENTRO_NORTE = [
  [12.4, -1.3], [10.4, -1.4], [9.5, -3.1], [10, -5], [11.8, -5.8], [11.8, -9.4], [9.8, -10.2], [8.4, -11.4], [5.6, -11.4], [4.9, -10.3], [3.8, -9.65],
];

// La Galaxia Arcoíris: una sola cinta de arcoíris que flota en el espacio y acaba enroscándose como una galaxia, con el
// hoyo en el núcleo. No hay bifurcaciones; lo que cambia es cuánto se arriesga en cada zona:
// - la recta de salida baja y acelera hacia la horquilla. Una rampa ancha (al norte) salta a la ola y ahorra la horquilla;
// - la ola: curva y contracurva sin barandilla;
// - el andén: una plaza ancha, con un cometa que gira en el carril de abajo;
// - el corte: la rampa salta el hueco; por la derecha queda un paso estrecho;
// - la espiral: dos cuestas y dos tramos sin barandilla, y un meteorito que cruza antes del núcleo.
// El contorno, los bordes y las alturas de la espiral salen de la línea central (trazado.py), como números fijos.
// <galaxia: generado por 01-TOOLS/blender/galaxia/trazado.py>
const GALAXIA_OUTLINE = [
  [-2.02, -12.35], [-2.68, -11.5], [-3.16, -10.69], [-2.63, -10.4], [-3.05, -9.4], [-3.29, -8.53], [-3.38, -8.04], [-3.45, -6.93], [-3.41, -6.38],
  [-3.32, -5.83], [-3.18, -5.3], [-2.8, -4.42], [-2.43, -3.83], [-2.09, -3.4], [-1.39, -2.74], [-0.94, -2.42], [-0.47, -2.14], [0.18, -1.87],
  [0.71, -1.71], [1.25, -1.6], [1.8, -1.56], [2.35, -1.56], [2.9, -1.63], [3.82, -1.87], [4.33, -2.08], [4.82, -2.34], [5.39, -2.74],
  [5.81, -3.1], [6.18, -3.51], [6.51, -3.95], [6.8, -4.42], [7.18, -5.3], [7.32, -5.83], [7.41, -6.38], [7.44, -7.14], [7.4, -7.53],
  [7.24, -8.19], [7.13, -8.45], [6.78, -9.03], [6.33, -9.54], [6.03, -9.78], [5.45, -10.13], [4.81, -10.35], [4.14, -10.44], [3.86, -10.44],
  [3.19, -10.35], [2.81, -10.24], [2.21, -9.94], [1.67, -9.54], [1.22, -9.03], [0.83, -8.36], [0.73, -8.27], [0.44, -7.9], [0.26, -7.47],
  [0.2, -7], [0.26, -6.53], [0.44, -6.1], [0.73, -5.73], [1.1, -5.44], [1.53, -5.26], [2, -5.2], [2.47, -5.26], [2.9, -5.44],
  [3.27, -5.73], [3.56, -6.1], [3.74, -6.53], [3.8, -7], [3.74, -7.47], [3.89, -7.53], [4.11, -7.53], [4.38, -7.38], [4.53, -7.11],
  [4.5, -6.49], [4.34, -6], [4.09, -5.54], [3.76, -5.15], [3.56, -4.98], [3.12, -4.71], [2.64, -4.53], [2.13, -4.46], [1.61, -4.48],
  [1.12, -4.61], [0.65, -4.84], [0.44, -4.98], [0.07, -5.34], [-0.09, -5.54], [-0.34, -6], [-0.43, -6.24], [-0.54, -6.74], [-0.54, -7.3],
  [-0.39, -8.2], [-0.06, -9.05], [0.43, -9.82], [1.06, -10.47], [1.81, -10.99], [2.36, -11.25], [2.95, -11.43], [3.85, -11.55], [4.46, -11.53],
  [5.05, -11.43], [5.64, -11.25], [6.14, -11.01], [5.84, -10.5], [6.34, -10.18], [6.93, -9.65], [7.25, -9.23], [7.55, -8.72], [8.08, -9],
  [8.3, -8.49], [8.46, -7.91], [8.55, -6.98], [8.55, 1.95], [8.53, 2.2], [8.43, 2.59], [8.23, 2.94], [7.94, 3.23], [7.77, 3.34],
  [7.4, 3.49], [6.95, 3.55], [4.05, 3.55], [2.7, 2.2], [-3, 2.2], [-4.35, 3.55], [-5.66, 3.6], [-6.22, 3.71], [-6.77, 3.88],
  [-7.3, 4.12], [-7.79, 4.41], [-8.24, 4.76], [-8.66, 5.17], [-9.02, 5.61], [-9.33, 6.1], [-9.58, 6.62], [-9.86, 7.56], [-9.93, 8.13],
  [-9.94, 8.7], [-9.86, 9.44], [-9.72, 10], [-9.33, 10.9], [-9.02, 11.39], [-8.54, 11.96], [-8.12, 12.34], [-7.3, 12.88], [-6.77, 13.12],
  [-6.22, 13.29], [-5.66, 13.4], [-4.5, 13.45], [-3.95, 13.4], [-3.41, 13.29], [-2.88, 13.11], [-2.39, 12.86], [-1.92, 12.56], [-1.5, 12.2],
  [-1.07, 12.62], [-0.63, 12.16], [-0.31, 11.97], [0.07, 11.92], [0.45, 12], [0.61, 11.44], [1.04, 11.71], [1.51, 12.2], [1.93, 12.56],
  [2.39, 12.86], [2.89, 13.11], [3.42, 13.29], [3.96, 13.4], [5.47, 13.51], [5.7, 13.58], [6.13, 13.79], [6.49, 14.09], [6.64, 14.28],
  [6.77, 14.48], [6.96, 14.91], [7.04, 15.38], [7.02, 15.86], [6.96, 16.09], [6.77, 16.52], [6.49, 16.91], [6.32, 17.07], [5.92, 17.33],
  [5.47, 17.49], [5.24, 17.53], [4.2, 17.55], [4.2, 14.5], [1.4, 14.5], [1.4, 17.55], [-6.4, 17.55], [-6.4, 17.1], [-10.4, 17.1],
  [-10.4, 20.9], [-6.4, 20.9], [-6.4, 20.45], [5, 20.45], [5.49, 20.42], [6.06, 20.33], [6.61, 20.18], [7.3, 19.88], [7.79, 19.59],
  [8.54, 18.96], [8.92, 18.52], [9.24, 18.05], [9.58, 17.38], [9.76, 16.84], [9.89, 16.28], [9.94, 15.7], [9.93, 15.13], [9.76, 14.16],
  [9.58, 13.62], [9.33, 13.1], [9.02, 12.61], [8.66, 12.17], [8.24, 11.76], [7.79, 11.41], [7.3, 11.12], [6.77, 10.88], [6.06, 10.67],
  [5.49, 10.58], [4.41, 10.54], [3.86, 10.36], [3.55, 10.13], [3.07, 9.63], [2.61, 9.25], [2.1, 8.94], [1.38, 8.63], [1.54, 8.04],
  [0.88, 7.88], [0.48, 7.83], [-0.2, 7.81], [-0.87, 7.88], [-1.79, 8.13], [-2.41, 8.42], [-2.98, 8.78], [-3.5, 9.22], [-3.95, 9.69],
  [-4.25, 9.9], [-3.94, 10.4], [-4.4, 10.54], [-5.24, 10.53], [-5.47, 10.49], [-5.92, 10.33], [-6.32, 10.07], [-6.49, 9.91], [-6.64, 9.72],
  [-6.88, 9.31], [-7.02, 8.86], [-7.04, 8.38], [-6.96, 7.91], [-6.88, 7.69], [-6.64, 7.28], [-6.32, 6.93], [-6.13, 6.79], [-5.7, 6.58],
  [-5.24, 6.47], [-4.96, 6.45], [7, 6.45], [7.49, 6.42], [8.06, 6.32], [8.61, 6.14], [9.31, 5.8], [9.78, 5.47], [10.21, 5.08],
  [10.59, 4.63], [10.9, 4.14], [11.14, 3.61], [11.32, 3.06], [11.42, 2.49], [11.45, 2], [11.45, -7], [11.39, -7.94], [11.2, -8.92],
  [10.84, -9.95], [10.63, -10.4], [10.17, -11.18], [9.56, -11.96], [9.14, -12.39], [8.46, -12.97], [7.97, -13.3], [7.18, -13.74], [6.63, -13.97],
  [5.77, -14.24], [5.19, -14.35], [4.3, -14.44], [3.21, -14.41], [2.32, -14.26], [1.75, -14.1], [0.82, -13.74], [0.03, -13.3], [-0.46, -12.97],
  [-1.21, -12.32], [-1.64, -12.74],
];
// los lados sin barandilla: la ola (izquierda y derecha) y dos tramos de la espiral
const GALAXIA_BORDES = [[
  [0.9, 7.77], [0.21, 7.69], [-0.48, 7.71], [-1.16, 7.82], [-1.83, 8.03], [-2.46, 8.31], [-3.05, 8.69], [-3.57, 9.13], [-4.03, 9.61],
  [-4.33, 9.81], [-4.36, 9.94], [-4.03, 10.44], [-3.54, 10.13], [-2.92, 9.5], [-2.44, 9.14], [-1.92, 8.85], [-1.55, 8.69], [-0.98, 8.52],
  [-0.39, 8.43], [0.2, 8.41], [0.8, 8.48], [1.49, 8.67], [1.65, 8.07], [1.63, 7.98], [1.57, 7.93],
], [
  [0.51, 11.4], [0.11, 11.31], [-0.1, 11.31], [-0.51, 11.4], [-0.7, 11.48], [-1.04, 11.71], [-1.59, 12.28], [-1.14, 12.71], [-1.05, 12.73],
  [-0.55, 12.25], [-0.27, 12.08], [0.06, 12.03], [0.5, 12.11], [0.56, 12.04], [0.71, 11.48],
], [
  [8.13, -8.9], [7.75, -9.57], [7.16, -10.27], [6.7, -10.66], [6.04, -11.07], [5.73, -10.55], [5.74, -10.44], [6.27, -10.08], [6.84, -9.57],
  [7.16, -9.17], [7.47, -8.64], [7.6, -8.61],
], [
  [-2.1, -12.43], [-2.77, -11.57], [-3.27, -10.73], [-3.22, -10.59], [-2.68, -10.3], [-2.38, -10.84], [-1.88, -11.58], [-1.13, -12.4], [-1.57, -12.83],
  [-1.65, -12.86], [-1.73, -12.82],
]];
// alturas de la espiral, de dentro afuera (solo se ven)
const GALAXIA_NIVELES = [{ h: 2.6, poly: [
  [0.15, -7.99], [-0.1, -7], [0.06, -6.2], [0.52, -5.52], [1.01, -5.15], [1.59, -4.94], [2.22, -4.91], [3, -1.14], [4.53, -1.62],
  [5.56, -2.24], [6.45, -3.05], [7.25, -4.2], [7.85, -5.9], [7.95, -6.9], [7.87, -7.77], [7.65, -8.51], [7.17, -9.35], [6.65, -9.92],
  [5.68, -10.57], [4.77, -10.87], [4, -10.95], [2.49, -10.65], [1.81, -10.28], [1.08, -9.65], [0.62, -9.03],
] }, { h: 2.1, poly: [
  [3.14, -14.9], [0.59, -14.18], [-0.66, -13.44], [-1.57, -12.67], [-2.52, -11.55], [-3.12, -10.53], [-3.65, -9.16], [-3.89, -7.99], [-3.95, -6.9],
  [-3.81, -5.71], [-3.43, -4.56], [-2.83, -3.52], [-2.03, -2.62], [-1.23, -2], [-0.16, -1.46], [1, -1.14], [1.79, -4.96], [0.92, -5.26],
  [0.32, -5.83], [-0.01, -6.59], [-0.01, -7.54], [0.39, -8.83], [1.19, -9.91], [2.3, -10.67], [3.66, -11.04],
] }, { h: 1.5, poly: [
  [11.95, -7], [11.8, -8.52], [11.49, -9.67], [10.87, -10.99], [9.94, -12.28], [8.77, -13.36], [7.76, -14], [6.42, -14.57], [4.86, -14.9],
  [4.34, -11.04], [5.2, -10.87], [6.18, -10.41], [7, -9.72], [7.61, -8.83], [7.91, -8.07], [8.04, -7.27], [8.05, -4.14], [11.95, -4.14],
] }];
// </galaxia>
const GALAXIA_SALTO = ramp({ x: 2.8, z: 16.3, w: 2.4, d: 1.6, dir: [0, -1], lift: 0.5, maxV: 6 });
const GALAXIA_CORTE = ramp({ x: 9.1, z: 0.05, w: 1, d: 1.5, dir: [0, -1], maxV: 9 });
/** Cuesta de la galaxia: dir es hacia dónde baja; base, la altura del pie; rise, lo que sube. */
const galaxiaCuesta = ({ x, z, w, d, dir, base, rise }) => ({ x, z, w, d, dir, base, accel: Math.round(((rise * 9.8) / ((dir[0] ? w : d) - 0.6)) * 1000) / 1000 });
const galaxiaCaja = (x0, z0, x1, z1, h) => ({ h, poly: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] });

// El Gran Cañón: mesas de roca sobre el vacío. Se baja por el viaducto hasta la plaza del tonel (looping con viento a
// favor; por su derecha, el paso de la vagoneta). De la plaza salen tres caminos al green, arriba a la izquierda:
// - el molino: por la izquierda, cuesta arriba y con un balancín; el viento da el impulso del salto grande, al green;
// - el salto corto: la rampa de delante, a la mesa de en medio. Floja, la bola cae al vacío;
// - la torre: por los puentes de la derecha, el más largo y sin saltos; acaba en la mesa de en medio.
// La mesa de en medio y el green se unen con un puente en cuesta. Los números salen de
// 01-TOOLS/blender/canon/trazado.py (trazado.json); si se cambia algo aquí, se cambia allí: tests/gran-canon.test.js
// comprueba que coinciden.
const CANON_OUTLINE = [
  [-13.1, -9.3], [-13.1, -7.1], [-12.3, -7.1], [-12.3, -1.4], [-12.25, -0.76], [-11.99, 0.18], [-11.67, 0.84],
  [-11.36, 1.28], [-10.84, 1.82], [-10.24, 2.27], [-9.57, 2.6], [-8.85, 2.81], [-8, 2.9], [0.2, 2.9], [0.2, 4.2],
  [2.3, 4.2], [2.3, 8.97], [2.55, 9.04], [2.53, 10.45], [2.49, 10.59], [2.35, 10.84], [2.12, 11.03], [1.85, 11.13],
  [-0.74, 11.15], [-1, 11.13], [-1.37, 10.99], [-1.68, 10.74], [-1.88, 10.39], [-1.93, 10.2], [-2, 9.42],
  [-2.15, 8.74], [-2.56, 7.86], [-2.98, 7.31], [-3.49, 6.82], [-4.08, 6.44], [-4.74, 6.15], [-5.42, 6], [-6, 5.95],
  [-10.8, 5.95], [-11.38, 6], [-12.06, 6.15], [-12.72, 6.44], [-13.49, 6.98], [-13.98, 7.49], [-14.37, 8.09],
  [-14.64, 8.73], [-14.81, 9.43], [-14.85, 10], [-14.85, 11.9], [-16, 11.9], [-16, 15.9], [-11.95, 15.9],
  [-11.93, 9.8], [-11.88, 9.61], [-11.68, 9.26], [-11.37, 9.01], [-11, 8.87], [-6.06, 8.85], [-5.8, 8.87],
  [-5.43, 9.01], [-5.12, 9.26], [-4.92, 9.61], [-4.87, 9.8], [-4.8, 10.58], [-4.65, 11.26], [-4.24, 12.14],
  [-3.82, 12.69], [-3.31, 13.18], [-2.72, 13.56], [-2.07, 13.84], [-1.62, 13.96], [-0.92, 14.04], [1.7, 14.05],
  [2.47, 13.97], [3.11, 13.77], [3.68, 13.48], [4.2, 13.09], [4.65, 12.62], [5.01, 12.06], [5.26, 11.47],
  [5.41, 10.83], [5.45, 10.3], [5.45, 9], [8.1, 9], [8.1, 2.5], [12.8, 2.5], [12.8, 2.9], [14.5, 2.9], [15.18, 2.82],
  [15.48, 2.74], [15.98, 2.53], [16.65, 2.07], [16.87, 1.85], [17.2, 1.42], [17.54, 0.68], [17.67, 0.13], [17.7, -0.3],
  [17.7, -4.7], [17.66, -5.24], [17.51, -5.87], [17.25, -6.49], [16.72, -7.24], [16.43, -7.53], [15.92, -7.92],
  [15.08, -8.31], [14.68, -8.42], [14.03, -8.49], [11.6, -8.5], [11.6, -8.1], [5.65, -8.1], [5.57, -8.4], [1.53, -8.4],
  [1.39, -8.37], [1.22, -8.5], [1.01, -8.77], [0.26, -11.27], [-0.02, -11.95], [-0.39, -12.48], [-0.82, -12.93],
  [-1.15, -13.18], [-1.91, -13.55], [-2.54, -13.71], [-3.05, -13.75], [-6.5, -13.75], [-6.83, -14.49], [-7.31, -15.11],
  [-8, -15.67], [-8.79, -16.07], [-9.65, -16.31], [-10.59, -16.4], [-11.55, -16.31], [-12.41, -16.07], [-13.2, -15.67],
  [-13.89, -15.11], [-14.37, -14.49], [-14.69, -13.78], [-14.8, -12.98], [-14.69, -12.22], [-14.37, -11.51],
  [-13.87, -10.87], [-13.23, -10.35], [-12.3, -9.87], [-12.3, -9.3],
];
// los muros de dentro, por tramos seguidos (se cortan en los labios de los saltos)
const CANON_DENTRO = [
  [
    [-9.7, -9.3], [-9.7, -9.68], [-8.79, -9.93], [-8, -10.33], [-7.33, -10.87], [-7.03, -11.25], [-3.11, -11.25],
    [-2.88, -11.23], [-2.56, -11.1], [-2.3, -10.87], [-2.21, -10.73], [-1.43, -8.13], [-1.18, -7.55], [-0.95, -7.2],
    [-0.54, -6.72], [0.14, -6.21], [0.73, -5.94], [1.5, -5.76], [1.5, -4.9],
  ],
  [
    [2.2, -2.5], [2.2, -1], [0.2, -1], [0.2, 0.3], [-7.94, 0.3], [-8.29, 0.27], [-8.58, 0.19], [-8.85, 0.07],
    [-9.09, -0.1], [-9.3, -0.31], [-9.47, -0.55], [-9.59, -0.82], [-9.67, -1.11], [-9.7, -1.46], [-9.7, -7.1],
  ],
  [
    [5.1, -4.9], [5.6, -4.9], [5.6, -5.9], [11.6, -5.9], [11.6, -5.5], [13.83, -5.5], [14.04, -5.48], [14.3, -5.39],
    [14.59, -5.1], [14.68, -4.84], [14.7, -4.63], [14.7, -0.1], [12.8, -0.1], [12.8, 0.3], [8.1, 0.3], [8.1, -1],
    [4.3, -1], [4.3, -2.5],
  ],
];
// el vacío entre las mesas: a 5 cm del eje de los muros (openEdges no dibuja los que caen dentro) y justo en los labios
const CANON_VACIO = [
  [-13.13, -7.07], [-12.35, -7.07], [-12.35, -7.1], [-12.35, -7.1], [-12.34, -7.14], [-12.28, -7.15], [-12.25, -7.15],
  [-12.25, -7.1], [-9.75, -7.1], [-9.75, -7.15], [-9.72, -7.15], [-9.66, -7.14], [-9.65, -7.08], [-9.65, -1.46],
  [-9.62, -1.11], [-9.55, -0.84], [-9.42, -0.58], [-9.26, -0.34], [-9.06, -0.14], [-8.82, 0.02], [-8.56, 0.15],
  [-8.29, 0.22], [-7.94, 0.25], [0.15, 0.25], [0.15, -0.98], [0.16, -1.04], [0.22, -1.05], [2.15, -1.05],
  [2.15, -2.48], [2.16, -2.54], [2.22, -2.55], [2.25, -2.55], [2.25, -2.5], [4.25, -2.5], [4.25, -2.55], [4.28, -2.55],
  [4.34, -2.54], [4.35, -2.48], [4.35, -1.05], [8.08, -1.05], [8.14, -1.04], [8.15, -0.98], [8.15, 0.25],
  [12.75, 0.25], [12.75, -0.08], [12.76, -0.14], [12.82, -0.15], [14.65, -0.15], [14.65, -4.63], [14.63, -4.83],
  [14.6, -4.95], [14.54, -5.07], [14.47, -5.18], [14.38, -5.27], [14.27, -5.34], [14.15, -5.4], [14.03, -5.43],
  [13.83, -5.45], [11.62, -5.45], [11.56, -5.46], [11.55, -5.52], [11.55, -5.85], [5.65, -5.85], [5.65, -4.92],
  [5.64, -4.86], [5.58, -4.85], [5.05, -4.85], [5.05, -4.9], [4.25, -4.9], [2.25, -4.9], [1.55, -4.9], [1.55, -4.85],
  [1.52, -4.85], [1.46, -4.86], [1.45, -4.92], [1.45, -5.72], [1.1, -5.78], [1.09, -5.79], [0.71, -5.89], [0.7, -5.9],
  [0.49, -5.98], [0.48, -5.98], [0.13, -6.16], [0.11, -6.17], [-0.07, -6.28], [-0.09, -6.29], [-0.4, -6.53],
  [-0.41, -6.54], [-0.58, -6.68], [-0.59, -6.69], [-0.85, -6.98], [-0.86, -7], [-0.99, -7.17], [-1, -7.18],
  [-1.21, -7.52], [-1.22, -7.53], [-1.32, -7.72], [-1.32, -7.74], [-1.47, -8.11], [-1.47, -8.11], [-1.51, -8.22],
  [-1.51, -8.23], [-2.17, -10.49], [-2.25, -10.7], [-2.34, -10.84], [-2.45, -10.96], [-2.58, -11.06], [-2.73, -11.13],
  [-2.89, -11.18], [-3.11, -11.2], [-7, -11.2], [-7.27, -10.86], [-7.3, -10.83], [-7.94, -10.31], [-7.97, -10.29],
  [-8.74, -9.9], [-8.78, -9.89], [-9.65, -9.64], [-9.65, -9.32], [-9.66, -9.26], [-9.72, -9.25], [-9.75, -9.25],
  [-9.75, -9.3], [-12.25, -9.3], [-12.25, -9.25], [-12.28, -9.25], [-12.34, -9.26], [-12.35, -9.3], [-12.35, -9.3],
  [-12.35, -9.33], [-13.13, -9.33],
];
const CANON_SALTO_CORTO = ramp({ x: 3.24, z: -1.7, w: 1.6, d: 1.6, lift: 0.5, maxV: 7 });
const CANON_SALTO_GRANDE = ramp({ x: -11, z: -6.3, w: 1.6, d: 1.6, lift: 0.5, maxV: 7.2 });

// Un hueco por hoyo, en orden fijo: el servidor guarda la posición. Un hoyo retirado deja un null en su sitio (no se
// reutiliza) y los nuevos van al final.
export const COURSE_SLOTS = [
  null, // retirado: Zigzag
  null, // retirado: Turbo
  null, // retirado: Bloques
  null, // retirado: El Portal
  null, // retirado: Molinos
  null, // retirado: La Herradura
  null, // retirado: Looping Neón
  null, // retirado: Doble Looping
  null, // retirado: Tubos Neón
  null, // retirado: Molinos de Noche
  null, // retirado: Las Tuberías
  {
    name: 'Dentro del Volcán',
    tip: 'Entra por la cueva y, dentro, salta la lava: recto por el camino largo o a la derecha por el atajo',
    par: 5,
    theme: 'caldera',
    tee: [-3.4, 26],
    cup: [4.8, -10.2],
    // la cámara de magma en U (dentro del volcán)
    outline: [[-5.4, 10], [5.4, 10], [6.4, 9], [6.4, -11], [5.4, -12], [-5.4, -12], [-6.4, -11], [-6.4, 9]],
    // el sendero de fuera, en la ladera, 4 m por encima del suelo de la cámara
    tiers: [{ poly: [[-4.9, 16.2], [-1.9, 16.2], [-1.9, 26.6], [-2.6, 27.4], [-4.2, 27.4], [-4.9, 26.6]], h: 4 }],
    walls: [...VOLCANO_RAMP_A.walls, ...VOLCANO_SHORTCUT.walls, ...VOLCANO_RAMP_B.walls],
    bumpers: [
      { x: -2.6, z: 23.2, r: 0.32 },
      { x: -4.4, z: -6.4, r: 0.4 },
      { x: 3.3, z: -9.2, r: 0.38 },
      { x: 5.6, z: 6.4, r: 0.36 },
    ],
    sand: [],
    // un aspa vigila el camino hacia la cueva
    spinners: [{ x: -3.4, z: 20, len: 2.2, speed: 1.3 }],
    movers: [{ x: 0, z: -6.2, w: 1.2, d: 0.6, axis: 'x', range: 2.6, speed: 1.1 }],
    ramps: [VOLCANO_RAMP_A.ramp, VOLCANO_SHORTCUT.ramp, VOLCANO_RAMP_B.ramp],
    // la cueva: tubo de lava que atraviesa la roca y cae dentro (drop: altura de la boca)
    portals: [{ a: [-3.4, 17.2], b: [-3.4, 8.6], r: 0.45, out: [0, -1], tube: true, drop: 4, exit: 3 }],
    // flow: hacia dónde corre la lava (solo se ve)
    lava: [
      // la lava del centro de la U con un río hacia cada brazo
      {
        poly: [
          [-1.3, 9.9], [1.3, 9.9], [1.35, 7], [1.25, 4], [1.3, 0.5], [1.3, -2.25],
          [2.4, -2.2], [3.4, -2.4], [4.2, -2.25], [5, -2.35], [5, -3.78], [2.4, -3.78], [1.6, -3.9],
          [1.3, -4.2], [0.7, -4.6], [0, -4.7], [-0.7, -4.6], [-1.3, -4.2],
          [-1.3, -1], [-1.25, 2], [-2.3, 1.95], [-4.2, 2], [-5, 2.1], [-5, 3.38], [-2.4, 3.38], [-1.3, 3.5], [-1.35, 6.5],
        ],
        flow: [0, -1],
      },
      // charcos: abajo, en la curva de la U, y antes del hoyo
      { poly: [[-1.1, -8.6], [0.2, -8.3], [1.3, -8.8], [1.5, -9.9], [0.6, -10.6], [-0.7, -10.5], [-1.5, -9.8]], flow: [1, 0] },
      { poly: [[-6.3, -10], [-5.2, -9.8], [-4.6, -10.6], [-5.2, -11.5], [-6.3, -11.2]], flow: [1, 0] },
      { poly: [[1.6, 4.6], [2.4, 4.8], [2.9, 4.2], [2.7, 3.4], [2, 3.2], [1.5, 3.7]], flow: [0, -1] },
    ],
    // los rivales cogen el atajo
    waypoints: [[-3.4, 17.2], [3.6, 6.2], [5.75, -1.2], [5.75, -5]],
  },
  null, // retirado: El Molino del Prado
  null, // retirado: El Abismo
  null, // retirado: Cyberpunk2078
  {
    name: 'El Templo de la Selva',
    tip: 'El hoyo está al fondo a la derecha. Tres caminos: por arriba cruzando el templo, por el sendero y el puente, o saltando la escuadra de la calzada. Llega suave: si vas fuerte la bola rebota en el borde del hoyo',
    par: 10,
    maxStrokes: 20,
    theme: 'jungle',
    // las vallas de playa (tema beach) en vez de la piedra de la selva; el resto del mapa sigue siendo jungle
    wallTheme: 'beach',
    tee: [-10, 12.6],
    cup: [10.6, -11.2],
    // la U: calzada izquierda (x -12..-8), templo arriba (z -14..-10) y bajada
    // derecha (x 8..12) hasta el rincón del hoyo; el sendero (x -8..-4.6) y el
    // puente (z 2..4.5) rodean la laguna, encerrada por muros
    minimap: true,
    outline: [[-12, 14], [-12, -14], [12, -14], [12, 4.5], [-8, 4.5], [-8, 14]],
    walls: [
      // la laguna del centro
      [[-8, -4], [-8, -10]], [[-8, -10], [8, -10]], [[8, -10], [8, 2]], [[8, 2], [-4.6, 2]],
      [[-4.6, 2], [-4.6, -4]], [[-4.6, -4], [-8, -4]],
      // entre la calzada y el sendero (el paso queda arriba, de z -4 a -1.5)
      [[-8, -1.5], [-8, 4.5]],
      // las dos puertas del puente: solo se pasan pegado a la laguna (saltando la
      // primera, la segunda frena la bola)
      [[-4.6, 4.5], [-4.6, 3.1]],
      [[-1.6, 4.5], [-1.6, 3.1]],
      // el templo de arriba: una isla parte la galería en dos caminos
      [[-4.5, -12], [4.5, -12]],
      // escuadras en diagonal en las esquinas de arriba
      [[-12, -12.4], [-10.4, -14]], [[10.4, -14], [12, -12.4]],
      // recodos de piedra que cortan los tiros largos
      [[-8, 10.6], [-10.2, 10.6]],
      [[-12, -0.5], [-9.6, -0.5]],
      [[-8, -6.5], [-10.4, -6.5]],
      [[0, -14], [0, -12.9]],
      [[8, -6], [9.6, -6]],
      ...JUNGLE_JUMP_W1.walls,
      ...JUNGLE_JUMP_W2.walls,
      ...JUNGLE_CORNER_L.walls,
    ],
    bumpers: [
      { x: -5.5, z: -0.2, r: 0.34 },
      { x: -2, z: -10.5, r: 0.34 },
      { x: 2.4, z: -10.5, r: 0.34 },
      { x: 9, z: -8, r: 0.38 },
    ],
    sand: [
      { x: -6.3, z: -2.9, w: 2.4, d: 1.4 },
      { x: -0.8, z: -11, w: 1.4, d: 1.2 },
    ],
    spinners: [{ x: -6.3, z: 0.9, len: 2.4, speed: 1.3 }],
    movers: [
      { x: -2.5, z: -13, w: 0.6, d: 0.6, axis: 'x', range: 1.5, speed: 1.1 },
      { x: 2.6, z: -13, w: 0.6, d: 0.6, axis: 'x', range: 1.4, speed: -1.5 },
      { x: 1, z: 3.25, w: 0.6, d: 0.6, axis: 'z', range: 0.7, speed: 1.4 },
      { x: 4.2, z: 3.25, w: 0.6, d: 0.6, axis: 'z', range: 0.7, speed: -1.2, phase: 1 },
    ],
    ramps: [JUNGLE_JUMP_W1.ramp, JUNGLE_JUMP_W2.ramp, JUNGLE_CORNER_L.ramp],
    lava: [
      // los dos saltos de agua; junto al muro de dentro queda un paso estrecho
      waterBox(-11.95, -8.9, 6, 7.2, [-1, 0]),
      waterBox(8.9, 11.95, -2.2, -1, [1, 0]),
      // la charca del sendero, donde cae el salto de la escuadra si no va bien medido
      waterBox(-7.8, -6.1, 2.2, 4.3, [0, 1]),
      // la laguna (si saltas mal por encima de un muro, acabas aquí)
      { poly: [[-7.8, -9.8], [7.8, -9.8], [7.8, 1.8], [-4.4, 1.8], [-4.4, -4.2], [-7.8, -4.2]], flow: [0, 1], water: true },
    ],
    waypoints: [
      [-11, 10], [-10.4, 9.6], [-10.4, 5.2], [-8.45, 2.6], [-8.45, -1.6], [-11.3, -6],
      [-11.2, -7.8], [-10, -11.5], [-5, -11.5], [5, -11.5],
    ],
  },
  {
    name: 'El Glaciar',
    tip: 'El hielo resbala: la bola apenas frena. Salta la grieta con la rampa o arriésgate por el puente de hielo',
    par: 6,
    maxStrokes: 12,
    theme: 'glacier',
    tee: [-2.6, 13],
    cup: [1.2, -12.6],
    outline: [[-4, 15], [4, 15], [4, -15], [-4, -15]],
    walls: [
      // primera pista: se sale por la derecha; segunda: por la izquierda
      [[-4, 5], [2, 5]],
      [[-2, -3.6], [4, -3.6]],
      ...GLACIER_RAMP.walls,
    ],
    bumpers: [
      { x: -0.8, z: 9.8, r: 0.38 },
      { x: 2, z: 8.2, r: 0.38 },
      { x: -2.2, z: -11.4, r: 0.34 },
      { x: 2.8, z: -13.6, r: 0.34 },
    ],
    // nieve polvo: frena como la arena (detrás del hoyo, para el que llega pasado)
    sand: [{ x: 1.2, z: -14.3, w: 2.6, d: 1 }],
    // aspa en la salida de abajo del lago
    spinners: [{ x: 1.6, z: -2.2, len: 2.2, speed: 1.4 }],
    // bloque de hielo que cruza el paso de arriba del lago
    movers: [{ x: -0.6, z: 3.6, w: 0.7, d: 0.6, axis: 'x', range: 1.6, speed: 1.1 }],
    ice: [
      { x: 0, z: 9.6, w: 8, d: 4.6 },
      { x: 0, z: 0.7, w: 8, d: 6.4 },
      // franja antes de la grieta y el puente de hielo
      { x: 1, z: -4.75, w: 6, d: 2.3 },
      { x: 3.3, z: -7.05, w: 1.4, d: 2.3 },
      // placa delante del hoyo: hay que llegar suave
      { x: 0.2, z: -10.4, w: 5.4, d: 1.8 },
    ],
    ramps: [GLACIER_RAMP.ramp],
    // la grieta: de la pared izquierda al puente de la derecha
    pits: [{ poly: [[-4, -5.9], [2.6, -5.9], [2.6, -8.2], [-4, -8.2]] }],
    lava: [
      // el agujero del lago helado: agua (vuelves al sitio del golpe)
      { poly: [[-0.6, 2.4], [0.8, 2.6], [1.8, 1.6], [1.6, -0.6], [0.4, -1.3], [-0.9, -0.8], [-1.4, 0.8]], flow: [1, 0], water: true },
    ],
    waypoints: [[3, 6.4], [3, 3.6], [-2.8, 2.4], [-3, -2.6], [-3, -9.6]],
  },
  {
    name: 'El Viejo Roble',
    tip: 'Rodea los muros para llegar al rincón del hoyo... o sube la rampa, rebota en el roble de fuera y busca el hoyo en uno',
    par: 4,
    theme: 'meadowDay',
    grounded: true,
    tee: [-2.6, 4.2],
    // la cámara sale mirando al camino largo (el hueco de arriba): para ir al roble hay que girarla
    aimYaw: 0,
    cup: [2.6, -1],
    outline: [[-4, 6], [-4, -7], [4, -7], [4, 6]],
    walls: [
      // la salida queda separada del resto: se sube por el hueco de la izquierda
      [[-0.8, 2.4], [4, 2.4]],
      // el rincón del hoyo: solo se entra por arriba a la derecha
      [[1.2, 2.4], [1.2, -3.4]],
      [[1.2, -3.4], [2.6, -3.4]],
      ...OAK_RAMP.walls,
    ],
    bumpers: [
      { x: -2.2, z: -1.2, r: 0.38 },
      { x: -0.4, z: -4.6, r: 0.38 },
    ],
    // arena a la entrada del rincón: frena los tiros fuertes de banda (el embudo no los recoge)
    sand: [{ x: -2.4, z: -6.1, w: 2.4, d: 1.2 }, { x: 3.3, z: -3.95, w: 1.4, d: 1.1 }],
    spinners: [],
    movers: [{ x: 0.2, z: -1, w: 0.6, d: 0.6, axis: 'z', range: 1.2, speed: 1.2 }],
    ramps: [OAK_RAMP.ramp],
    // el roble, fuera del campo, detrás de la valla de la derecha
    trees: [{ x: 4.8, z: 4.2, r: 0.5, h: 2.5 }],
    waypoints: [[-2.4, 3.2], [-2.8, -3.2], [0.6, -5.9], [3.3, -5.2], [3.3, -2.6]],
  },
  null, // retirado: La Selva Esmeralda
  {
    name: 'El Santuario Celestial',
    tip: 'Pasa por el aro de luz hasta la isla. Luego, la espiral, el looping dorado o los muros estrechos. Atajo: sube la rampa y rebota en el Árbol de la Vida',
    par: 9,
    maxStrokes: 20,
    theme: 'heaven',
    // la isla, el aro de luz, el Árbol de la Vida, las cascadas y el mar de nubes son del modelo de Blender
    // (01-TOOLS/blender/cielo). Se ocultan el terreno, el decorado, el fondo y los laterales de tierra de la maqueta:
    // la roca de la isla los sustituye. El césped, los muros y todo lo que mueve la física siguen siendo del motor
    model: { url: '/models/cielo-blender.glb', hide: ['terrain', 'decor', 'backdrop', 'banks'] },
    aimYaw: 0,
    tee: [0, 20.2],
    cup: [6.6, -15],
    minimap: true,
    outline: [
      // el islote de salida y el vacío hasta la isla (pits)
      [-1.4, 21.2], [1.4, 21.2], [2, 20.6], [2, 12.6],
      // la plaza
      [3.4, 12.4], [5, 11.8], [6.4, 10.8], [7.4, 9.4], [8, 7.8],
      // el santuario, a la derecha y abajo
      [8, -20.4], [7.4, -21], [0.6, -21], [0, -20.4], [0, -8], [0.8, -8],
      // la espiral (arco de r 3,9 alrededor de (-3,1, -1,6)) y su pasillo de entrada (x -0,65..0,8)
      [0.8, -1.6], [0.56, -2.93], [-0.11, -4.11], [-1.15, -4.98], [-2.42, -5.44], [-3.78, -5.44], [-5.05, -4.98], [-6.09, -4.11],
      [-6.76, -2.93], [-7, -1.6], [-6.76, -0.27], [-6.09, 0.91], [-5.05, 1.78], [-3.78, 2.24], [-2.42, 2.24], [-1.15, 1.78],
      [-0.65, 1.44], [-0.65, 4.6],
      // la plaza, por la izquierda
      [-8, 4.6], [-8, 7.8], [-7.4, 9.4], [-6.4, 10.8], [-5, 11.8], [-3.4, 12.4], [-2, 12.6], [-2, 20.6],
    ],
    walls: [
      // el islote: solo se sale por la rampa del aro
      [[-2.1, 17.4], [-0.85, 17.4]],
      [[0.85, 17.4], [2.1, 17.4]],
      ...CIELO_ARO.walls,
      // la plaza se cierra abajo con tres puertas: la espiral (x -0,65..1,48, ancha), el looping (1,48..2,4, un
      // carril estrecho que acaba justo en la boca del looping) y el zigzag (5,6..8)
      [[2.4, 4.6], [5.6, 4.6]],
      // la espiral
      ...polyline(CIELO_ESPIRAL),
      // el carril del looping: sus dos muros van de la plaza a la boca (z -0,7); allí el pasillo de la espiral se
      // estrecha a 0,8 con un escalón y, por debajo de z -1,6, el muro izquierdo es el contorno
      [[1.48, 4.6], [1.48, -0.7]],
      [[0.8, -0.7], [1.48, -0.7]],
      [[0.8, -0.7], [0.8, -1.6]],
      [[2.4, 4.6], [2.4, -8]],
      // los muros estrechos (zigzag): pasos de 1,2 m, alternando izquierda y derecha
      [[3.6, 1.6], [8.1, 1.6]],
      [[2.3, -1.6], [6.8, -1.6]],
      [[3.6, -4.8], [8.1, -4.8]],
      [[4.4, -8], [8.1, -8]],
      // el santuario (El Viejo Roble a escala 1): arriba la rampa del árbol; el rincón del hoyo se abre abajo
      [[3.2, -11.6], [8.1, -11.6]],
      [[5.2, -11.6], [5.2, -17.4]],
      [[5.2, -17.4], [6.6, -17.4]],
      ...CIELO_ARBOL.walls,
    ],
    bumpers: [
      // orbes de luz
      { x: -4.2, z: 8.4, r: 0.4 },
      { x: 4.4, z: 8.6, r: 0.4 },
      { x: 4.6, z: 3.1, r: 0.34 },
      { x: 7.2, z: -3.2, r: 0.34 },
      { x: 3.4, z: -6.4, r: 0.34 },
      { x: 1.8, z: -15.2, r: 0.38 },
      { x: 3.6, z: -18.6, r: 0.38 },
    ],
    // nubes (arena): frenan
    sand: [
      // nube a la salida del looping: frena la bola para que el atajo del árbol cueste un golpe más
      { x: 1.6, z: -6.4, w: 1.56, d: 1.6 },
      { x: 1.6, z: -10.9, w: 2.4, d: 1.1 },
      { x: 1.6, z: -20.1, w: 2.4, d: 1.2 },
      { x: 7.3, z: -17.95, w: 1.4, d: 1.1 },
    ],
    // alas de ángel: un aspa en el tercer tramo del zigzag
    spinners: [{ x: 5.2, z: -3.2, len: 2.2, speed: 1.2 }],
    movers: [
      { x: 5, z: -0, w: 0.6, d: 0.6, axis: 'x', range: 1.6, speed: 1.2 },
      { x: 4.2, z: -15, w: 0.6, d: 0.6, axis: 'z', range: 1.2, speed: 1.2 },
    ],
    boosts: [
      { x: 1.96, z: 3.4, w: 0.7, d: 1.4, dir: [0, -1], speed: 9.5 },
      // la espiral: tres aceleradores de luz llevan la bola vuelta abajo hasta el pozo
      { x: -3.1, z: -4.55, w: 1, d: 1.5, dir: [-1, 0], speed: 6 },
      { x: -5.9, z: -1.6, w: 1.9, d: 1, dir: [0, 1], speed: 6 },
      { x: -3.1, z: 1, w: 1, d: 2.1, dir: [1, 0], speed: 5 },
    ],
    loops: [CIELO_LOOP],
    ramps: [CIELO_ARO.ramp, CIELO_ARBOL.ramp],
    rods: CIELO_RODS,
    // el vacío entre el islote y la isla: la bola que cae vuelve al sitio del golpe
    // (6 cm por dentro del contorno: el recorte de la plataforma no puede tocar su borde)
    pits: [{ poly: [[-1.94, 15.8], [1.94, 15.8], [1.94, 12.6], [-1.94, 12.6]] }],
    // el pozo de luz del centro de la espiral: lleva al santuario de abajo
    portals: [{ a: [-3.1, -1.6], b: [1.6, -18.6], r: 0.42 }],
    // el Árbol de la Vida, fuera de la isla, detrás del borde derecho
    trees: [{ x: 8.8, z: -9.8, r: 0.5, h: 2.5 }],
    mounds: [
      // el pozo de luz tira hacia dentro (ningún muro a menos de 1,4 m: la bola no se queda apretada contra uno)
      { x: -3.1, z: -1.6, top: 0.25, base: 1, accel: -2.4, tint: 0xfff1c4 },
    ],
    waypoints: [[0, 11], [1.95, 6.2], [1.95, 2.6], [1.6, -6], [1.6, -9.8], [1, -13.5], [1, -19.4], [4.8, -19.8], [7.3, -19.4], [7.3, -16.6]],
  },
  {
    name: 'El Gran Estadio',
    tip: 'Sal de la portería, cruza el campo en zigzag y mete la bola en el punto de penalti de la portería contraria. Atajo: la rampa salta la primera valla.',
    par: 10,
    maxStrokes: 30,
    theme: 'stadium',
    // el estadio, las gradas, la cubierta, las torres y el césped del campo (con sus rayas y líneas) son del modelo de
    // Blender (01-TOOLS/blender/estadio). Se ocultan el césped, el terreno, el decorado y el fondo del motor; los muros,
    // la rampa, los estanques, las calvas, las barras de futbolín, los jugadores y el hoyo son los assets del juego
    model: { url: '/models/estadio-blender.glb', hide: ['floor', 'terrain', 'decor', 'backdrop'], crowd: '/models/estadio-crowd.json' },
    // la vista general encuadra el estadio entero (con su cubierta), no solo el campo
    view: { minX: -44, maxX: 44, minZ: -52, maxZ: 52, maxY: 12 },
    aimYaw: 0,
    tee: [0, 21.2],
    cup: [0, -16.4],
    minimap: true,
    outline: [[-13.5, 22.8], [13.5, 22.8], [14.3, 22], [14.3, -22], [13.5, -22.8], [-13.5, -22.8], [-14.3, -22], [-14.3, 22]],
    walls: [
      // las tres vallas a lo ancho: la abertura va a la izquierda, a la derecha y otra vez a la izquierda
      [[-7.5, 9], [14.4, 9]],
      [[-14.4, -3], [7.5, -3]],
      [[-7.5, -10], [14.4, -10]],
      ...ESTADIO_SALTO.walls,
    ],
    // heatbox de las porterías: palos y red de fondo, invisibles (el modelo ya dibuja los palos y la red). La de arriba lleva
    // el hoyo; la de abajo, la salida
    hitWalls: [...goalWalls(-20.8, -1), ...goalWalls(20.8, 1)],
    // balones: rebotan
    bumpers: [
      { x: 5, z: 15.5, r: 0.35 },
      { x: -6, z: 2, r: 0.35 },
      { x: -1.5, z: -8.8, r: 0.35 },
      { x: 7, z: -11.5, r: 0.35 },
    ],
    // calvas de tierra: frenan
    sand: [
      { x: 6, z: 4.5, w: 2.4, d: 1.8 },
      { x: -4, z: -8, w: 2.4, d: 1.8 },
      { x: 9, z: -8, w: 2, d: 1.7 },
      { x: -11, z: -14.5, w: 2.3, d: 1.7 },
    ],
    // barras de futbolín (con un jugador a cada lado del eje), una en cada abertura de las vallas: aspas. `half` = medio
    // grueso de la barra (el de las paredes es 0,15): la barra mide 0,24 de ancho, lo que ocupan los jugadores
    spinners: [
      { x: -10.9, z: 9, len: 2.6, half: 0.12, speed: 1.1 },
      { x: 10.9, z: -3, len: 2, half: 0.12, speed: -1.2 },
      { x: -10.9, z: -10, len: 2, half: 0.12, speed: 1 },
    ],
    // filas de jugadores del Madrid que se deslizan de lado a lado (3 o 4 en hombro con hombro, de 0,33 m cada uno)
    movers: [
      // el portero: tres jugadores que van de palo a palo (±1,5), detrás del hoyo: lo que pasa de largo, rebota
      { x: 0, z: -18.2, w: 1, d: 0.3, axis: 'x', range: 1, speed: 1.3 },
      // entre las dos vallas: cuatro jugadores
      { x: 2, z: 3.5, w: 1.4, d: 0.3, axis: 'x', range: 2.2, speed: 1.1 },
      // la banda derecha, tras la segunda valla: una columna de tres que sube y baja
      { x: 12.6, z: -6.5, w: 0.3, d: 1, axis: 'z', range: 1.3, speed: 1.2 },
    ],
    ramps: [ESTADIO_SALTO.ramp],
    // aceleradores: empujan como en el resto de hoyos. Siguen el zigzag: cada uno lanza la bola hacia la siguiente abertura
    boosts: [
      { x: -4, z: 16, w: 1.8, d: 1, dir: [-1, 0], speed: 10 },
      { x: -4, z: 6.5, w: 2.6, d: 1.2, dir: [1, 0], speed: 10 },
      { x: 5.5, z: -5.2, w: 2.4, d: 1.2, dir: [-1, 0], speed: 10 },
      { x: -11, z: -7.2, w: 1.2, d: 1.8, dir: [0, -1], speed: 10 },
    ],
    // sin agua: el hoyo queda libre (antes había dos estanques ante la portería)
    lava: [],
    waypoints: [[-11, 6], [10.5, 1], [11, -6], [-11, -6.5], [-11, -12], [0, -12.5]],
  },
  {
    name: 'La Estación Orbital',
    tip: 'Sal del hangar y cruza el vacío por la pasarela de la izquierda. Atajos: la pasarela estrecha de la derecha o la rampa de lanzamiento. El salto de hiperespacio lleva a la cubierta de mando; el hoyo está dentro del anillo de atraque',
    par: 10,
    maxStrokes: 22,
    theme: 'space',
    // la estación (la cubierta de paneles de metal, el hangar, antenas, tuberías, la estructura bajo la cubierta) y el
    // espacio (Sol, Tierra, planetas, naves) son del modelo de Blender (01-TOOLS/blender/espacio). Se ocultan el suelo
    // (la cubierta del modelo, a altura 0, con los huecos del vacío y el del hoyo recortados), el terreno, el decorado,
    // el fondo y los laterales de tierra de la maqueta. Los muros de neón, los huecos del vacío (su pozo y su borde),
    // las placas, los propulsores, la rampa, los orbes, los radares, los droides, el portal y el hoyo son del motor.
    // far: la cámara ve hasta 2,5 km (el Sol, la Tierra, los planetas y las naves del modelo están lejos). ceilingY: el
    // techo del hangar (nocast_ceil_*) se oculta con la cámara por encima de 7 m (vista general)
    model: { url: '/models/espacio-blender.glb', hide: ['floor', 'terrain', 'decor', 'backdrop', 'banks'], far: 2500, ceilingY: 7 },
    aimYaw: 0,
    tee: [0, 21],
    cup: ESPACIO_CUP,
    minimap: true,
    outline: [
      // el hangar de salida (9,2 m de ancho)
      [-4, 22.6], [4, 22.6], [4.6, 22], [4.6, 13],
      // la cubierta principal (20 x 35 m)
      [9.4, 13], [10, 12.4], [10, -21.4], [9.4, -22], [-9.4, -22], [-10, -21.4], [-10, 12.4], [-9.4, 13],
      [-4.6, 13], [-4.6, 22],
    ],
    walls: [
      // la rampa de lanzamiento, ante la puerta del hangar: salta el vacío
      ...ESPACIO_RAMPA.walls,
      // el nicho del salto de hiperespacio (abajo a la izquierda del módulo del radar): se entra por la derecha
      [[-10.1, -4.8], [-7, -4.8]],
      [[-7, -4.8], [-7, -5.9]],
      // el módulo del radar se cierra abajo: solo se sigue por la esclusa de la derecha (x 6,4..10)
      [[-10.1, -8], [6.4, -8]],
      // la cubierta de carga se cierra abajo: se baja por la izquierda (x -10..-4,2) a la cubierta de mando
      [[-4.2, -14.6], [10.1, -14.6]],
      // el anillo de atraque alrededor del hoyo: solo se entra por el este
      ...polyline(ESPACIO_ANILLO),
    ],
    // orbes de energía: rebotan
    bumpers: [
      { x: -5.2, z: 1.6, r: 0.4 },
      { x: 6.4, z: 2.2, r: 0.4 },
      { x: 3.2, z: -5.2, r: 0.36 },
      { x: 1.6, z: -13.2, r: 0.36 },
      { x: 1.4, z: -15.8, r: 0.34 },
    ],
    // placas de gravedad: frenan
    sand: [
      { x: -7.6, z: -2.6, w: 2.4, d: 1.6 },
      { x: -6.8, z: -11.2, w: 2.2, d: 1.6 },
      // el carril norte del anillo de atraque
      { x: 3.8, z: -15.8, w: 2.2, d: 1.2 },
    ],
    // brazos de radar: aspas
    spinners: [
      // el radar guarda la entrada del nicho del salto de hiperespacio
      { x: -4.2, z: -6.4, len: 2.6, speed: 1 },
      { x: -1, z: -18.4, len: 2.2, speed: -1.2 },
    ],
    // droides de carga que patrullan
    movers: [
      // la esclusa: un droide que va de lado a lado
      { x: 8.2, z: -8, w: 0.8, d: 0.5, axis: 'x', range: 1, speed: 1.2 },
      // la cubierta de carga: una caja que sube y baja
      { x: -1.6, z: -11.3, w: 0.7, d: 0.7, axis: 'z', range: 1.6, speed: 1.1 },
    ],
    // propulsores
    boosts: [
      // hacia la esclusa
      { x: 3.4, z: -2.8, w: 1.2, d: 1.4, dir: [1, 0], speed: 8 },
      // la cubierta de carga, de vuelta a la izquierda
      { x: 4.8, z: -11.4, w: 1.8, d: 1.2, dir: [-1, 0], speed: 9 },
    ],
    ramps: [ESPACIO_RAMPA.ramp],
    // el vacío del espacio entre el hangar y el módulo del radar (z 6,6..10,2): la bola que cae vuelve al sitio del golpe.
    // Dos huecos dejan la pasarela segura de la izquierda (x -10..-7,6) y la estrecha de la derecha (x 2,2..3,4), sin
    // barandillas. Rectángulos: el motor dibuja el pozo del recuadro
    pits: [
      { poly: [[-7.6, 10.2], [2.2, 10.2], [2.2, 6.6], [-7.6, 6.6]] },
      { poly: [[3.4, 10.2], [9.94, 10.2], [9.94, 6.6], [3.4, 6.6]] },
    ],
    // el salto de hiperespacio: del nicho del módulo del radar a la cubierta de mando, a la izquierda
    portals: [{ a: [-8.7, -6.6], b: [-7.6, -19.6], r: 0.42 }],
    waypoints: [[-3.4, 12], [-8.8, 10.8], [-8.8, 5.6], [8.2, -5.6], [8.2, -10.6], [-7, -12.8], [-7, -16.4], [-2, -21], [8.6, -20.6], [8.8, -18.4]],
  },
  {
    name: 'Islas en las Nubes',
    tip: 'Sube por las ruinas y cruza a la isla del cristal. Desde allí, el puente con barandilla es lo seguro; la rampa salta el vacío y el puente roto va derecho al hoyo, pero sin barandilla',
    par: 9,
    maxStrokes: 20,
    theme: 'skyIsles',
    // las islas (césped, roca, ruinas, puentes, cascadas, cristal, portal, arcos y vegetación) son del modelo de Blender
    // (01-TOOLS/blender/islas); el mar de nubes es del motor (assets/marNubes.js, theme.cloudSea). Los muros de piedra,
    // la rampa, los obstáculos y el hoyo son del motor. decks: los puentes (ver decksOf en courseModelRules.js)
    model: {
      url: '/models/islas-blender.glb',
      hide: ['floor', 'terrain', 'decor', 'backdrop', 'banks', 'slopes'],
      far: 700,
      decks: [
        { id: 'oeste', a: [-8.8, -0.5], b: [-5.3, -0.5], w: 1.8, rail: true },
        { id: 'cascadas', a: [3.9, 3.2], b: [8.1, 7], w: 1.8, rail: true },
        { id: 'roto', a: [3, -5.75], b: [3, -9.65], w: 1.3, rail: false },
        { id: 'mirador', a: [5.6, -12.3], b: [8.4, -12.3], w: 1.8, rail: true },
        { id: 'norte', a: [12.7, -5.8], b: [12.7, -9.4], w: 1.8, rail: true },
      ],
    },
    minimap: true,
    aimYaw: 0,
    tee: [-12.5, 13.8],
    cup: [13, -14.8],
    outline: [
      // la isla del portal
      [-14.4, 16.4], [-16.2, 14.6], [-16.3, 11.6], [-15, 9.5], [-14, 8.8],
      // la cuesta de las ruinas y su isla
      [-14, 5], [-15.4, 3.6], [-15.9, 0.8], [-14.8, -1.9], [-12.2, -3], [-9.8, -2.4], [-8.8, -1.4],
      // el puente del oeste y la isla del cristal, por arriba
      [-5.3, -1.4], [-4.4, -3.9], [-1.8, -5.5], [2.05, -5.75],
      // el puente roto (por la izquierda) y el islote del mirador
      [2.05, -9.65], [0.6, -10.8], [0.4, -13.1], [1.9, -14.6], [4.4, -14.5], [5.6, -13.2],
      // la isla del arco, con el hoyo
      [8.4, -13.2], [8.6, -16], [10.6, -17.8], [13.4, -18.1], [15.7, -16.6], [16.4, -13.8], [15.6, -11], [13.6, -9.4],
      // el puente del norte, el final de la cornisa y la cornisa
      [13.6, -5.8], [15.2, -4.9], [15.7, -2.8], [14.4, -1.1], [14.4, 5],
      // la isla de las cascadas
      [15.8, 6.4], [16, 9.2], [14.4, 11.4], [11.6, 12.2], [9, 11.2], [7.5, 9.4], [7.5, 7.67],
      // el puente de las cascadas y la isla del cristal, por abajo
      [3.3, 3.87], [1, 4.9], [-2.2, 4.5], [-4.5, 2.8], [-5.3, 0.4],
      // el puente del oeste, la isla de las ruinas y la del portal, por la derecha
      [-8.8, 0.4], [-9.2, 2.8], [-11, 5], [-11, 8.8], [-9.6, 9.8], [-8.7, 12.2], [-9.4, 14.8], [-11.4, 16.4],
    ],
    levels: [
      // la zona alta: el islote del mirador, la isla del arco y la cornisa con su final
      { poly: [[-0.5, -19], [17.5, -19], [17.5, -9.4], [-0.5, -9.4]], h: 2.4 },
      { poly: [[9, -9.4], [17.5, -9.4], [17.5, 1.5], [9, 1.5]], h: 2.4 },
      // las islas de las ruinas, del cristal y de las cascadas
      { poly: [[-17, -7], [9, -7], [9, 5.2], [-17, 5.2]], h: 1 },
      { poly: [[2, 3], [17.5, 3], [17.5, 13.5], [2, 13.5]], h: 1 },
    ],
    slopes: [
      islaCuesta({ x: -12.5, z: 6.9, w: 3, d: 3.4, base: 0, rise: 1 }),
      islaCuesta({ x: 12.9, z: 3.1, w: 3, d: 3.4, base: 1, rise: 1.4 }),
      islaCuesta({ x: 2.93, z: -7.7, w: 1.75, d: 3.6, base: 1, rise: 1.4 }),
    ],
    walls: [
      ...islaPoly(ISLAS_DENTRO_SUR),
      ...islaPoly(ISLAS_DENTRO_NORTE),
      // la fuente del cristal
      ...islaRound(0, -0.5, 1.6, 8),
      ...ISLAS_SALTO.walls,
      // muros caídos: la isla de las ruinas y la de las cascadas
      [[-13.6, 1.1], [-11.6, 1.1]],
      [[10.2, 8.4], [11.9, 7.6]],
    ],
    // tambores de columna: rebotan
    bumpers: [
      { x: -10.6, z: 2.6, r: 0.34 },
      { x: -2.9, z: 2.6, r: 0.36 },
      { x: -2.6, z: -3.6, r: 0.34 },
      { x: 13.9, z: 8.8, r: 0.38 },
      { x: 2.7, z: -12.9, r: 0.34 },
      { x: 10.4, z: -14.2, r: 0.36 },
      { x: 14.6, z: -12.8, r: 0.34 },
    ],
    // arena
    sand: [
      { x: -14.2, z: -0.6, w: 1.6, d: 1.4 },
      { x: 12.4, z: 10.4, w: 2.4, d: 1.3 },
      { x: 11.4, z: -16.4, w: 1.8, d: 1.1 },
    ],
    // una viga que gira ante el puente de las cascadas
    spinners: [{ x: 3.1, z: 1.4, len: 1.7, speed: 1 }],
    // un sillar que patrulla la entrada de la isla del arco
    movers: [{ x: 12.7, z: -11.2, w: 0.6, d: 0.6, axis: 'x', range: 1.1, speed: 1.1 }],
    ramps: [ISLAS_SALTO.ramp],
    pits: [
      // el vacío del centro del anillo
      { open: true, poly: [...ISLAS_DENTRO_SUR, [12.55, 1.2], [12.55, -1.3], ...ISLAS_DENTRO_NORTE, [3.65, -9.65], [3.65, -5.75]] },
      // el otro lado del puente roto
      { open: true, poly: [[2.11, -5.75], [2.35, -5.75], [2.35, -9.65], [2.11, -9.65]] },
    ],
    waypoints: [[-12.5, 3], [-9.8, -0.4], [-4, -0.5], [-1.4, 2.9], [1.6, 2.9], [4.6, 3.9], [9, 8], [12.9, 6], [13.5, 0], [13, -4], [12.7, -10.2]],
  },
  {
    name: 'La Galaxia Arcoíris',
    tip: 'Una sola cinta hasta el núcleo de la galaxia. La rampa de la recta salta a la ola y ahorra la horquilla; en el andén, ojo al cometa; y en la espiral, cuidado con los bordes sin barandilla',
    par: 13,
    maxStrokes: 20,
    theme: 'galaxia',
    // la cinta, sus barandillas y el espacio son del modelo de Blender (01-TOOLS/blender/galaxia). El motor pone lo que
    // mueve la física: rampas, aceleradores, estrellas, cometa, meteorito y el hoyo
    model: { url: '/models/galaxia-blender.glb', hide: ['floor', 'walls', 'slopes', 'terrain', 'decor', 'backdrop', 'banks'], far: 2500, ceilingY: 5 },
    aimYaw: 1.5708,
    tee: [-8.8, 19],
    cup: [2, -7],
    minimap: true,
    outline: GALAXIA_OUTLINE,
    roundWalls: true,
    openEdges: true,
    liftTracks: true,
    walls: [...GALAXIA_SALTO.walls, ...GALAXIA_CORTE.walls],
    bumpers: [{ x: -9, z: 10.7, r: 0.26 }, { x: 10.7, z: -10.4, r: 0.26 }],
    // polvo de estrellas: frena
    sand: [{ x: -5, z: 11.5, w: 1.4, d: 0.9 }],
    // el cometa del carril de abajo del andén
    spinners: [{ x: 0.6, z: 5.75, len: 1.2, speed: 1.1 }],
    // el meteorito que cruza la cinta antes del núcleo
    movers: [{ x: 6.2, z: -8, w: 0.5, d: 0.5, axis: 'x', range: 0.6, speed: 1.2 }],
    boosts: [
      { x: -0.6, z: 19, w: 1.6, d: 1.6, dir: [1, 0], speed: 12 },
      { x: 2.8, z: 17.7, w: 2.4, d: 1.1, dir: [0, -1], speed: 9.5 },
      { x: 8.5, z: 15.3, w: 1.7, d: 1.2, dir: [0, -1], speed: 10 },
      { x: -8.5, z: 8.7, w: 1.7, d: 1.2, dir: [0, -1], speed: 10 },
      { x: 9.1, z: 1.5, w: 0.9, d: 1.2, dir: [0, -1], speed: 8.5 },
      { x: 6.3, z: -12.2, w: 1.1, d: 1.9, dir: [-1, 0], speed: 10 },
      { x: -2, z: -6.6, w: 1.5, d: 1.5, dir: [0, 1], speed: 10 },
    ],
    slopes: [
      galaxiaCuesta({ x: -4, z: 19, w: 2.8, d: 3.1, dir: [1, 0], base: 0, rise: 0.9 }),
      galaxiaCuesta({ x: 5.7, z: 5, w: 2.6, d: 3.1, dir: [-1, 0], base: 0, rise: 0.6 }),
      galaxiaCuesta({ x: 10, z: -4.6, w: 3.1, d: 2.8, dir: [0, 1], base: 0.6, rise: 0.9 }),
      galaxiaCuesta({ x: 4, z: -12.95, w: 2.8, d: 3.2, dir: [1, 0], base: 1.5, rise: 0.6 }),
      galaxiaCuesta({ x: 2, z: -3.05, w: 2.8, d: 3.2, dir: [-1, 0], base: 2.1, rise: 0.5 }),
    ],
    levels: [
      ...GALAXIA_NIVELES,
      galaxiaCaja(-12, 16, -5.4, 22, 0.9),
      galaxiaCaja(6.9, -3.2, 13, 8, 0.6),
      galaxiaCaja(-12, 2, 12, 22, 0),
    ],
    ramps: [GALAXIA_SALTO.ramp, GALAXIA_CORTE.ramp],
    // el vacío: los lados sin barandilla y el hueco del corte. Van open: el motor no dibuja pozo, se ve el espacio
    pits: [
      ...GALAXIA_BORDES.map((poly) => ({ open: true, poly })),
      { open: true, poly: [[8.4, -0.7], [9.7, -0.7], [9.7, -2.2], [8.4, -2.2]] },
      { open: true, poly: [[1.3, 15.48], [4.3, 15.48], [4.3, 14.4], [1.3, 14.4]] },
    ],
    waypoints: [[4.6, 18.4], [7.8, 17.1], [7.3, 13.8], [1.4, 10.9], [-6.8, 11.2], [-8.2, 7.1], [-4.2, 5], [4.4, 4.7], [9.6, 3.6], [10.5, 0], [8.6, -12.2], [-0.3, -12.9], [-1.5, -4], [5.2, -3.7], [4.9, -9.1]],
  },
  {
    name: 'El Gran Cañón',
    tip: 'Tres caminos desde la plaza: el molino, donde el viento te lanza al salto grande, directo al green; el tonel y el salto corto, que si vas flojo cae al vacío; o la torre, por los puentes, más larga y sin saltos',
    par: 10,
    maxStrokes: 22,
    theme: 'granCanon',
    // las mesas de roca, el césped, los puentes y el decorado son del modelo de Blender (01-TOOLS/blender/canon). Los
    // muros, las rampas, el tonel, los obstáculos, el viento y el hoyo son del motor. decks: los puentes, de punta a
    // punta de sus muros (ver decksOf en courseModelRules.js)
    model: {
      url: '/models/canon-blender.glb',
      hide: ['floor', 'terrain', 'decor', 'backdrop', 'banks', 'slopes'],
      far: 700,
      decks: [
        { id: 'torre', a: [8.15, 1.4], b: [12.75, 1.4], w: 2.2, rail: true },
        { id: 'vuelta', a: [11.55, -7], b: [5.7, -7], w: 2.2, rail: true },
        { id: 'green', a: [-3.05, -12.5], b: [-6.6, -12.5], w: 2.5, rail: true },
      ],
    },
    minimap: true,
    aimYaw: 0.13,
    tee: [-14, 14.4],
    cup: [-11.9, -14],
    outline: CANON_OUTLINE,
    openEdges: true,
    walls: [
      ...CANON_DENTRO.flatMap(polyline),
      ...CANON_SALTO_CORTO.walls,
      ...CANON_SALTO_GRANDE.walls,
      // separa el tonel del paso de la vagoneta
      [[5.1, 7.6], [5.1, 4.2]],
    ],
    // rocas: rebotan
    bumpers: [
      { x: -9.8, z: -12.4, r: 0.34 },
      { x: 16.1, z: -6.8, r: 0.3 },
      { x: -10.42, z: -1.9, r: 0.22 },
      { x: 2.25, z: -5.5, r: 0.28 },
    ],
    // arena
    sand: [
      { x: -9.6, z: -15.2, w: 1.8, d: 1 },
      { x: -13.2, z: -11.9, w: 1.5, d: 1.1 },
      { x: 17, z: -1.6, w: 1, d: 1.6 },
      { x: 13.8, z: -7.9, w: 1.6, d: 0.7 },
    ],
    // el balancín del molino
    spinners: [{ x: -7.6, z: 1.6, len: 1.3, speed: 1 }],
    // la vagoneta
    movers: [{ x: 6.6, z: 5.6, w: 0.7, d: 0.6, axis: 'x', range: 0.7, speed: 1.2 }],
    // el viento: ante el tonel y ante el salto grande
    boosts: [
      { x: 3.96, z: 7.95, w: 1.1, d: 2, dir: [0, -1], speed: 9 },
      { x: -11, z: -3.6, w: 1.7, d: 1.8, dir: [0, -1], speed: 8.6 },
    ],
    // el tonel
    loops: [{ x: 3.6, z: 5.6, dir: [0, -1], len: 4.4, w: 1.6, radius: 1 }],
    ramps: [CANON_SALTO_CORTO.ramp, CANON_SALTO_GRANDE.ramp],
    // el viaducto, la cuesta del molino, el puente de la torre y el del green
    slopes: [
      galaxiaCuesta({ x: -8.3, z: 7.4, w: 3.8, d: 2.9, dir: [1, 0], base: 0, rise: 1.2 }),
      galaxiaCuesta({ x: -2.9, z: 1.6, w: 5, d: 2.6, dir: [1, 0], base: 0, rise: 0.7 }),
      galaxiaCuesta({ x: 10.6, z: 1.4, w: 4, d: 2.2, dir: [-1, 0], base: 0, rise: 0.8 }),
      galaxiaCuesta({ x: -4.75, z: -12.5, w: 3.7, d: 2.5, dir: [1, 0], base: 0.8, rise: 0.6 }),
    ],
    // alturas (solo se ven): el green, la salida, la mesa del molino y las de en medio y la torre
    levels: [
      galaxiaCaja(-17, -17.5, -6.3, -9.2, 1.4),
      galaxiaCaja(-17, 5.5, -10.2, 17, 1.2),
      galaxiaCaja(-14, -8.2, -5.4, 3.4, 0.7),
      galaxiaCaja(-6.6, -14.5, 18.5, -3.6, 0.8),
      galaxiaCaja(12.6, -4, 18.5, 3.5, 0.8),
    ],
    pits: [{ open: true, poly: CANON_VACIO }],
    waypoints: [[-13.2, 8.4], [-4.3, 8], [-2.6, 11.9], [2.4, 12.3], [3.96, 9.8], [6.4, 8.2], [6.6, 3], [7.4, 1.6], [3.9, -0.7], [13.8, 1.4], [15.9, 0], [16, -5.4], [14, -6.8], [4.4, -7], [0.4, -7.2], [-1.3, -12.4], [-8.2, -12.7]],
  },
  // <runas: generado por 01-TOOLS/blender/runas/trazado.py>
  {
    name: 'El Umbral Rúnico',
    tip: 'Acierta en el arco de la derecha y saldrás en la plataforma, sobre la rampa del hoyo. Si fallas, la runa te empuja por el este: ojo con los bloques y el borde roto. Por el oeste es más largo, pero con muros',
    par: 8,
    maxStrokes: 20,
    theme: 'runas',
    model: { url: '/models/runas-blender.glb', hide: ['floor', 'terrain', 'decor', 'backdrop', 'banks', 'slopes'], far: 400, decks: [{ id: 'oeste', a: [-11, -1], b: [-11, -5], w: 2.2, rail: true }, { id: 'piedra', a: [8, -12], b: [4.2, -12], w: 2.2, rail: true }] },
    minimap: true,
    roundWalls: true,
    openEdges: true,
    aimYaw: 0.6,
    tee: [-5, 13.2],
    cup: [0, 0.8],
    outline: [
      [2.08, -14.1], [2.08, -15.05], [-0.08, -15.05], [-0.08, -14.1], [-1.9, -14.1], [-1.9, -13.5], [-8.4, -13.5],
      [-8.88, -13.47], [-9.09, -13.44], [-9.45, -13.36], [-9.66, -13.3], [-10, -13.17], [-10.2, -13.08], [-10.52, -12.9],
      [-10.7, -12.79], [-11, -12.57], [-11.16, -12.43], [-11.43, -12.16], [-11.57, -12], [-11.79, -11.7], [-11.9, -11.52],
      [-12.08, -11.2], [-12.17, -11], [-12.3, -10.66], [-12.36, -10.45], [-12.44, -10.09], [-12.47, -9.88], [-12.5, -9.4],
      [-12.5, -5], [-12.1, -5], [-12.1, -1], [-12.5, -1], [-12.5, 7.4], [-12.47, 7.88], [-12.44, 8.09], [-12.36, 8.45],
      [-12.3, 8.66], [-12.17, 9], [-12.08, 9.2], [-11.9, 9.52], [-11.79, 9.7], [-11.57, 10], [-11.43, 10.16],
      [-11.16, 10.43], [-11, 10.57], [-10.7, 10.79], [-10.52, 10.9], [-10.2, 11.08], [-10, 11.17], [-9.66, 11.3],
      [-9.45, 11.36], [-9.09, 11.44], [-8.88, 11.47], [-8.4, 11.5], [-6.4, 11.5], [-6.4, 14.5], [-3.6, 14.5], [-3.6, 11.5],
      [8.51, 11.5], [8.88, 11.47], [9.09, 11.44], [9.45, 11.36], [9.66, 11.3], [10, 11.17], [10.2, 11.08], [10.52, 10.9],
      [10.7, 10.79], [11.03, 10.54], [11.42, 11], [11.66, 10.78], [11.89, 10.54], [12.1, 10.29], [12.3, 10.03],
      [12.47, 9.75], [12.62, 9.46], [12.08, 9.2], [12.17, 9], [12.3, 8.66], [12.36, 8.45], [12.44, 8.09], [12.47, 7.88],
      [12.5, 7.51], [12.5, 7.2], [14.2, 5.4], [14.2, 2.4], [12.5, 0.5], [12.5, -9.51], [12.47, -9.88], [12.44, -10.09],
      [12.36, -10.45], [12.3, -10.66], [12.17, -11], [12.08, -11.2], [11.9, -11.52], [11.79, -11.7], [11.57, -12],
      [11.43, -12.16], [11.16, -12.43], [11, -12.57], [10.7, -12.79], [10.52, -12.9], [10.2, -13.08], [10, -13.17],
      [9.66, -13.3], [9.45, -13.36], [9.09, -13.44], [8.88, -13.47], [8.4, -13.5], [8, -13.5], [8, -13.1], [3.9, -13.1],
      [3.9, -14.1],
    ],
    walls: [
      [[8, -10.9], [8, -10.5]], [[8, -10.5], [8.35, -10.5]], [[8.35, -10.5], [8.56, -10.49]],
      [[8.56, -10.49], [8.71, -10.45]], [[8.71, -10.45], [8.86, -10.4]], [[8.86, -10.4], [8.99, -10.32]],
      [[8.99, -10.32], [9.12, -10.23]], [[9.12, -10.23], [9.23, -10.12]], [[9.23, -10.12], [9.32, -9.99]],
      [[9.32, -9.99], [9.4, -9.86]], [[9.4, -9.86], [9.45, -9.71]], [[9.45, -9.71], [9.49, -9.56]],
      [[9.49, -9.56], [9.5, -9.35]], [[9.5, -9.35], [9.5, -5.7]], [[9.5, -4.5], [9.5, 7.35]], [[9.5, 7.35], [9.49, 7.56]],
      [[9.49, 7.56], [9.45, 7.71]], [[9.45, 7.71], [9.4, 7.86]], [[9.4, 7.86], [9.32, 7.99]], [[9.32, 7.99], [9.23, 8.12]],
      [[9.23, 8.12], [9.12, 8.23]], [[9.12, 8.23], [8.99, 8.32]], [[8.99, 8.32], [8.86, 8.4]], [[8.86, 8.4], [8.71, 8.45]],
      [[8.71, 8.45], [8.56, 8.49]], [[8.56, 8.49], [8.35, 8.5]], [[8.35, 8.5], [-0.9, 8.5]], [[-3.4, 8.5], [-8.35, 8.5]],
      [[-8.35, 8.5], [-8.56, 8.49]], [[-8.56, 8.49], [-8.71, 8.45]], [[-8.71, 8.45], [-8.86, 8.4]],
      [[-8.86, 8.4], [-8.99, 8.32]], [[-8.99, 8.32], [-9.12, 8.23]], [[-9.12, 8.23], [-9.23, 8.12]],
      [[-9.23, 8.12], [-9.32, 7.99]], [[-9.32, 7.99], [-9.4, 7.86]], [[-9.4, 7.86], [-9.45, 7.71]],
      [[-9.45, 7.71], [-9.49, 7.56]], [[-9.49, 7.56], [-9.5, 7.35]], [[-9.5, 7.35], [-9.5, -1]], [[-9.5, -1], [-9.9, -1]],
      [[-9.9, -1], [-9.9, -5]], [[-9.9, -5], [-9.5, -5]], [[-9.5, -5], [-9.5, -9.35]], [[-9.5, -9.35], [-9.49, -9.56]],
      [[-9.49, -9.56], [-9.45, -9.71]], [[-9.45, -9.71], [-9.4, -9.86]], [[-9.4, -9.86], [-9.32, -9.99]],
      [[-9.32, -9.99], [-9.23, -10.12]], [[-9.23, -10.12], [-9.12, -10.23]], [[-9.12, -10.23], [-8.99, -10.32]],
      [[-8.99, -10.32], [-8.86, -10.4]], [[-8.86, -10.4], [-8.71, -10.45]], [[-8.71, -10.45], [-8.56, -10.49]],
      [[-8.56, -10.49], [-8.35, -10.5]], [[-8.35, -10.5], [-1.9, -10.5]], [[-1.9, -10.5], [-1.9, -9.3]],
      [[-1.9, -9.3], [-0.1, -9.3]], [[-0.1, -9.3], [-0.1, -2.19]], [[-0.1, -2.19], [-0.52, -2.15]],
      [[-0.52, -2.15], [-1.03, -2.02]], [[-1.03, -2.02], [-1.5, -1.8]], [[-1.5, -1.8], [-1.93, -1.5]],
      [[-1.93, -1.5], [-2.3, -1.13]], [[-2.3, -1.13], [-2.6, -0.7]], [[-2.6, -0.7], [-2.82, -0.23]],
      [[-2.82, -0.23], [-2.95, 0.28]], [[-2.95, 0.28], [-3, 0.8]], [[-3, 0.8], [-2.95, 1.32]],
      [[-2.95, 1.32], [-2.82, 1.83]], [[-2.82, 1.83], [-2.6, 2.3]], [[-2.6, 2.3], [-2.3, 2.73]],
      [[-2.3, 2.73], [-1.93, 3.1]], [[-1.93, 3.1], [-1.5, 3.4]], [[-1.5, 3.4], [-1.03, 3.62]],
      [[-1.03, 3.62], [-0.52, 3.75]], [[-0.52, 3.75], [-0.2, 3.78]], [[2.2, 2.83], [2.3, 2.73]], [[2.3, 2.73], [2.6, 2.3]],
      [[2.6, 2.3], [2.82, 1.83]], [[2.82, 1.83], [2.95, 1.32]], [[2.95, 1.32], [3, 0.8]], [[3, 0.8], [2.95, 0.28]],
      [[2.95, 0.28], [2.82, -0.23]], [[2.82, -0.23], [2.6, -0.7]], [[2.6, -0.7], [2.3, -1.13]], [[2.3, -1.13], [2.1, -1.33]],
      [[2.1, -1.33], [2.1, -9.3]], [[2.1, -9.3], [3.9, -9.3]], [[3.9, -9.3], [3.9, -10.9]], [[3.9, -10.9], [8, -10.9]],
      [[2.05, 11.35], [2.5, 10.05]], [[6.15, 8.65], [5.7, 9.95]], [[-6.45, -10.65], [-6, -11.95]],
      [[9.87, 3.25], [10.17, 3.25]], [[10.17, 3.25], [10.17, 3.55]], [[10.17, 3.55], [9.87, 3.55]],
      [[9.87, 3.55], [9.87, 3.25]], [[11.83, 3.25], [12.13, 3.25]], [[12.13, 3.25], [12.13, 3.55]],
      [[12.13, 3.55], [11.83, 3.55]], [[11.83, 3.55], [11.83, 3.25]], [[10.17, 3.04], [11.83, 3.04]],
    ],
    bumpers: [{ x: 0.5, z: -0.6, r: 0.28 }],
    sand: [
      { x: 1, z: -12.9, w: 2.2, d: 1.8 }, { x: 4.1, z: 10, w: 1.2, d: 2.7 }, { x: -11, z: 1.9, w: 2.7, d: 1 },
    ],
    spinners: [],
    movers: [{ x: 10.6, z: -3.7, w: 0.5, d: 0.5, axis: 'x', range: 0.3, speed: 0.8 }, { x: 11.4, z: -5.3, w: 0.5, d: 0.5, axis: 'x', range: 0.3, speed: 0.8, phase: 1.6 }],
    boosts: [{ x: 11, z: 1, w: 2.4, d: 1, dir: [0, -1], speed: 7 }],
    slopes: [
      { x: -11, z: 4.45, w: 3, d: 3.5, dir: [0, 1], base: 0, accel: 3.379 },
      { x: -11, z: -7.15, w: 3, d: 3.5, dir: [0, 1], base: 1, accel: 4.731 },
      { x: 11, z: -1.2, w: 3, d: 3.2, dir: [0, 1], base: 0, accel: 3.769 },
      { x: 11, z: -7.7, w: 3, d: 3.4, dir: [0, 1], base: 1, accel: 4.9 },
      { x: 1, z: -7.2, w: 2.2, d: 4, dir: [0, 1], base: 1, accel: 4.035 },
    ],
    mounds: [{ x: 0, z: 0.8, top: 0.3, base: 1.3, accel: -1.3 }],
    levels: [
      { h: 2.4, poly: [[-15, -17], [15, -17], [15, -8], [-15, -8]] },
      { h: 1, poly: [[-15, -8], [-7, -8], [-7, 4], [-15, 4]] }, { h: 1, poly: [[-7, -8], [7, -8], [7, 6], [-7, 6]] },
      { h: 1, poly: [[7, -8], [15, -8], [15, -1.2], [7, -1.2]] },
    ],
    pits: [{ open: true, poly: [[9.45, -9.34], [9.44, -9.55], [9.4, -9.69], [9.35, -9.83], [9.28, -9.97], [9.19, -10.09], [9.09, -10.19], [8.97, -10.28], [8.83, -10.35], [8.69, -10.4], [8.55, -10.44], [8.34, -10.45], [7.95, -10.45], [7.95, -10.85], [3.95, -10.85], [3.95, -9.25], [2.15, -9.25], [2.15, -1.35], [2.34, -1.16], [2.64, -0.73], [2.87, -0.24], [3, 0.27], [3.05, 0.8], [3, 1.33], [2.87, 1.84], [2.64, 2.33], [2.34, 2.76], [2.15, 2.95], [2.15, 2.88], [1.93, 3.1], [1.5, 3.4], [1.03, 3.62], [0.52, 3.75], [0, 3.8], [-0.15, 3.79], [-0.15, 3.84], [-0.53, 3.8], [-1.04, 3.67], [-1.53, 3.44], [-1.96, 3.14], [-2.34, 2.76], [-2.64, 2.33], [-2.87, 1.84], [-3, 1.33], [-3.05, 0.8], [-3, 0.27], [-2.87, -0.24], [-2.64, -0.73], [-2.34, -1.16], [-1.96, -1.54], [-1.53, -1.84], [-1.04, -2.07], [-0.53, -2.2], [-0.15, -2.24], [-0.15, -9.25], [-1.95, -9.25], [-1.95, -10.45], [-8.34, -10.45], [-8.55, -10.44], [-8.69, -10.4], [-8.83, -10.35], [-8.97, -10.28], [-9.09, -10.19], [-9.19, -10.09], [-9.28, -9.97], [-9.35, -9.83], [-9.4, -9.69], [-9.44, -9.55], [-9.45, -9.34], [-9.45, -4.95], [-9.85, -4.95], [-9.85, -1.05], [-9.45, -1.05], [-9.45, 7.34], [-9.44, 7.55], [-9.4, 7.69], [-9.35, 7.83], [-9.28, 7.97], [-9.19, 8.09], [-9.09, 8.19], [-8.97, 8.28], [-8.83, 8.35], [-8.69, 8.4], [-8.55, 8.44], [-8.34, 8.45], [-3.35, 8.45], [-3.35, 8.5], [-0.95, 8.5], [-0.95, 8.45], [8.34, 8.45], [8.55, 8.44], [8.69, 8.4], [8.83, 8.35], [8.97, 8.28], [9.09, 8.19], [9.19, 8.09], [9.28, 7.97], [9.35, 7.83], [9.4, 7.69], [9.44, 7.55], [9.45, 7.34], [9.45, -4.55], [9.5, -4.55], [9.5, -5.65], [9.45, -5.65]] }, { open: true, poly: [[11.77, 9.68], [11.61, 9.91], [11.42, 10.12], [11.23, 10.33], [11.04, 10.5], [11.08, 10.54], [11.06, 10.56], [11.1, 10.61], [11.07, 10.64], [11.06, 10.65], [11.06, 10.65], [11.42, 11.07], [11.7, 10.82], [11.93, 10.58], [12.14, 10.32], [12.34, 10.06], [12.51, 9.78], [12.69, 9.44], [12.19, 9.19], [12.17, 9.24], [12.12, 9.21], [12.08, 9.25], [12.04, 9.21], [11.92, 9.43]] }],
    portals: [{ a: [11, 3.4], b: [1, -14.1], r: 0.55, face: [0, 1], arch: { b: [1, -14.8] } }],
    waypoints: [
      [-3.6, 10], [2.4, 9.2], [5.7, 10.8], [9.6, 9.7], [11, 3.4], [11, 1.9], [11, -4.5], [10.9, -11.7], [1, -11.4],
      [1, -3.6], [1.4, 0.3],
    ],
  },
  // </runas>
  {
    // Jardín de noche con un estanque koi en medio. El estanque tapa la línea recta: el hoyo en uno solo sale de rebote.
    // Medido con scripts/difficulty-lab.mjs (600 partidas): ver 02-DOCS/wiki/ftd/mapa-estanque-luciernagas.md
    name: 'El Estanque de las Luciérnagas',
    tip: 'Sube por la izquierda, esquiva la seta y gira hacia el hoyo. Por la derecha acabas en la arena. El hoyo en uno existe, pero solo de rebote',
    par: 3,
    maxStrokes: 6,
    theme: 'gardenNight',
    grounded: true,
    model: { url: '/models/estanque-blender.glb', hide: ['floor', 'walls', 'water', 'banks', 'terrain', 'decor', 'backdrop'] },
    aimYaw: 0,
    tee: [-2.6, 6.6],
    cup: [2.3, -5.3],
    outline: [[-4, 8], [4, 8], [4, -7], [-4, -7]],
    walls: [
      // el estanque
      [[-1.62, -1.74], [1.62, -1.74]], [[1.62, -1.74], [1.62, 4.02]], [[1.62, 4.02], [-1.62, 4.02]], [[-1.62, 4.02], [-1.62, -1.74]],
      // el muro que separa el green de la calle derecha
      [[0.4, -3.7], [4, -3.7]],
    ],
    bumpers: [{ x: -2.4, z: -4.3, r: 0.4 }],
    sand: [{ x: 2.85, z: -2.65, w: 1.9, d: 1.7 }],
    spinners: [],
    // agua amurallada: la bola no llega; con el modelo la dibuja Blender
    lava: [{ water: true, poly: [[-1.5, -1.62], [1.5, -1.62], [1.5, 3.9], [-1.5, 3.9]] }],
    waypoints: [[-2.8, -2.6], [-1.1, -5.1]],
  },
  // <arcade: generado por 01-TOOLS/blender/arcade/trazado.py>
  {
    name: 'Salón Arcade',
    tip: 'El puente no tiene bordes: para la bola en el freno de la izquierda, enfílalo recto y la placa te lanzará al otro lado. Torcida, caes y repites el golpe. Sin riesgo de caer: sube la rampa, pasa entre los rebotes y mete la bola en el túnel, que la deja al fondo del green, de cara al hoyo',
    par: 6,
    maxStrokes: 10,
    theme: 'neon',
    model: { url: '/models/arcade-blender.glb', hide: ['floor', 'terrain', 'decor', 'backdrop', 'banks', 'slopes'], far: 400 },
    minimap: true,
    roundWalls: true,
    openEdges: true,
    aimYaw: 0,
    tee: [-6.15, 9.4],
    cup: [6.15, 9.3],
    outline: [
      [-7.8, 11.2], [-7.8, -10.6], [-7.78, -10.86], [-7.72, -11.11], [-7.62, -11.35], [-7.48, -11.57], [-7.32, -11.77],
      [-7.12, -11.93], [-6.9, -12.07], [-6.66, -12.17], [-6.41, -12.23], [-6.15, -12.25], [6.15, -12.25], [6.41, -12.23],
      [6.66, -12.17], [6.9, -12.07], [7.12, -11.93], [7.32, -11.77], [7.48, -11.57], [7.62, -11.35], [7.72, -11.11],
      [7.78, -10.86], [7.8, -10.6], [7.8, 6.92], [8.15, 7.2], [8.45, 7.53], [8.69, 7.9], [8.88, 8.31], [9, 8.74],
      [9.05, 9.18], [9.03, 9.63], [8.95, 10.07], [8.8, 10.49], [8.58, 10.88], [8.31, 11.24], [7.99, 11.54], [7.62, 11.8],
      [7.22, 12], [6.79, 12.13], [6.35, 12.19], [5.9, 12.19], [5.46, 12.12], [5.04, 11.98], [4.64, 11.78], [4.28, 11.51],
      [3.96, 11.2], [-4.5, 11.2],
    ],
    walls: [
      [[-4.5, 1.05], [-4.5, -6.75]], [[-4.5, -6.75], [4.5, -6.75]], [[4.5, -6.75], [4.5, 1.05]],
      [[3.96, 11.2], [3.7, 10.84]], [[3.7, 10.84], [3.49, 10.45]], [[3.49, 10.45], [3.34, 10.03]],
      [[3.34, 10.03], [3.27, 9.6]], [[3.27, 9.6], [3.25, 9.16]], [[3.25, 9.16], [3.31, 8.72]], [[3.31, 8.72], [3.43, 8.29]],
      [[3.43, 8.29], [3.62, 7.89]], [[3.62, 7.89], [3.86, 7.52]], [[3.86, 7.52], [4.16, 7.19]], [[4.16, 7.19], [4.5, 6.92]],
      [[4.5, 6.92], [4.5, 2.55]], [[-4.5, 2.55], [-4.5, 11.2]], [[-4.5, -12.25], [-4.5, -10.65]],
      [[-4.5, -6.75], [-4.5, -8.25]], [[-4.5, -11.6], [-2.7, -12.25]], [[-4.5, -7.4], [-2.7, -6.75]],
      [[4.5, -12.25], [4.5, -10.65]], [[4.5, -6.75], [4.5, -8.25]], [[4.5, -11.6], [2.7, -12.25]],
      [[4.5, -7.4], [2.7, -6.75]],
    ],
    bumpers: [
      { x: 0, z: -10.45, r: 0.5 }, { x: -1.2, z: -8.75, r: 0.5 }, { x: 1.2, z: -8.75, r: 0.5 },
    ],
    sand: [
      { x: -6.15, z: 5.5, w: 3, d: 1 }, { x: -6.83, z: 1.8, w: 1.65, d: 1.2 }, { x: 5.5, z: 3.75, w: 1.7, d: 5.1 },
    ],
    spinners: [],
    movers: [{ x: 6.15, z: -0.4, w: 0.95, d: 1, axis: 'x', range: 0.7, speed: 1.4 }],
    boosts: [{ x: -5, z: 1.8, w: 2, d: 1, dir: [1, 0], speed: 10 }],
    portals: [{ a: [3.4, -9.45], b: [6.15, 11.5], r: 0.55, face: [0, -1] }],
    slopes: [{ x: -6.15, z: -4.6, w: 3, d: 3.4, dir: [0, 1], base: 0, accel: 4.2 }, { x: 6.15, z: -4.9, w: 3, d: 2.8, dir: [0, 1], base: 0, accel: 5.345 }],
    levels: [{ h: 1.2, poly: [[-9, -14], [9, -14], [9, -6.3], [-9, -6.3]] }],
    pits: [{ open: true, poly: [[-4.45, -6.7], [4.45, -6.7], [4.45, 1.2], [-4.45, 1.2]] }, { open: true, poly: [[-4.45, 2.4], [4.45, 2.4], [4.45, 6.89], [4.1, 7.18], [3.8, 7.51], [3.56, 7.89], [3.37, 8.3], [3.26, 8.73], [3.2, 9.18], [3.22, 9.63], [3.3, 10.07], [3.45, 10.49], [3.67, 10.89], [3.94, 11.25], [-4.45, 11.25]] }],
    waypoints: [[-6.8, 1.8], [7, 1.8]],
  },
  // </arcade>
  // <mansion: generado por 01-TOOLS/blender/mansion/trazado.py>
  {
    name: 'La Mansión Encantada',
    tip: 'Cruza el cementerio entre las lápidas y salta el puente roto; o arriesga: acelera entre las dos primeras, sube la rampa y rebota en el árbol muerto, que te lanza al otro lado del foso. En el puente, a media fuerza caes frente a la puerta; flojo, al foso; a tope, lejos de la escalinata. Dentro, espera a la lámpara y elige: el espejo del fondo a la derecha deja en la cripta, pero la entrada es estrecha; por la biblioteca y la escalera es más largo, con fantasmas y una corriente que empuja',
    par: 14,
    maxStrokes: 25,
    theme: 'mansion',
    model: { url: '/models/mansion-blender.glb', hide: ['floor', 'terrain', 'decor', 'backdrop', 'banks', 'slopes'], far: 400, ceilingY: 4.6, indoor: [-13, -25, 13, -2.3] },
    minimap: true,
    roundWalls: true,
    openEdges: true,
    aimYaw: -0.6,
    tee: [8.8, 20],
    cup: [7.9, -4.5],
    outline: [
      [5.6, -24], [-8.2, -24], [-12, -20.2], [-12, -4.8], [-9.6, -2.4], [-5.4, -2.4], [-5.4, -3.45], [-4.6, -3.45],
      [-4.6, -3.4], [-3.6, -2.4], [-1.8, -2.4], [-1.8, 0.6], [-2.5, 2.8], [-2.5, 4.8], [-10, 4.8], [-11, 5.8], [-11, 11.4],
      [-9.6, 11.4], [-9.6, 12.3], [-9.5, 12.3], [-11, 13.8], [-11, 19.4], [-7.4, 22.4], [9.8, 22.4], [11, 21.2], [11, 13.8],
      [9.2, 12.2], [-7.2, 12.2], [-7.2, 11.4], [7.6, 11.4], [11, 8], [11, 2.6], [8.6, 0.6], [4, 0.6], [1.7, 2.8], [1, 0.6],
      [1, -2.4], [3.2, -2.4], [4.2, -3.4], [4.2, -10.83], [5, -10.83], [5, -12.37], [4.2, -12.37], [4.2, -13], [-3.6, -13],
      [-4.6, -12], [-4.6, -6.35], [-5.4, -6.35], [-5.4, -15.5], [-8.6, -15.5], [-8.6, -19.5], [6, -19.5], [6, -15.5],
      [5.8, -15.5], [5.8, -4.8], [6.8, -3], [8.9, -2.4], [11, -3], [12, -4.8], [12, -15.5], [9.6, -15.5], [9.6, -20],
    ],
    walls: [
      [[0.1, 15.4], [-1.5, 15.4]], [[0.1, 13.6], [-1.5, 13.6]], [[3.4, 22.25], [3.4, 17.85]], [[3.4, 17.85], [5.4, 17.85]],
      [[5.4, 17.85], [5.4, 22.25]], [[-7.05, 12.35], [-4.4, 14.6]], [[-4.4, 14.6], [-4.4, 16.45]],
      [[-4.4, 16.45], [-2.4, 16.45]], [[-2.4, 16.45], [-2.4, 12.35]], [[-3.6, 4.95], [-3.6, 5.9]],
      [[-3.6, 5.9], [-6.3, 5.9]], [[-6.3, 8.5], [-3.6, 8.5]], [[-3.6, 8.5], [-3.6, 11.25]], [[-2.5, 4.95], [-2.5, 5.3]],
      [[-2.5, 9.1], [-2.5, 11.25]], [[-5.55, -8.6], [-7.3, -8.6]], [[0.3, -10.2], [4.05, -10.2]],
      [[8.9, -11.6], [11.85, -11.6]], [[5.95, -7.3], [9.5, -7.3]],
    ],
    bumpers: [
      { x: 4.4, z: 14, r: 0.27 }, { x: 4.4, z: 15.5, r: 0.27 }, { x: -3.4, z: 18.5, r: 0.27 }, { x: -3.4, z: 20.6, r: 0.27 },
      { x: 0.9, z: 19.6, r: 0.27 }, { x: -7.4, z: 20.2, r: 0.27 }, { x: 10.4, z: -4.4, r: 0.27 },
      { x: -7.4, z: 9.1, r: 0.3 },
    ],
    sand: [
      { x: -8.4, z: 10.8, w: 4.4, d: 1 }, { x: 7.4, z: 7.2, w: 2.4, d: 3.6 }, { x: 10.6, z: -13.3, w: 2.3, d: 1.4 },
      { x: 7.3, z: -11.4, w: 2.6, d: 1 },
    ],
    mounds: [{ x: -8.4, z: 7.2, top: 0.3, base: 1.5, accel: -1.6 }, { x: 0, z: 7.2, top: 0.3, base: 2, accel: -1.6 }],
    spinners: [{ x: -0.4, z: -7.2, len: 2.8, speed: 0.9 }],
    movers: [{ x: -7.7, z: -11.6, w: 0.6, d: 0.6, axis: 'x', range: 1.4, speed: 0.8 }, { x: -1, z: -22, w: 0.6, d: 0.6, axis: 'z', range: 1.2, speed: 0.7 }],
    boosts: [
      { x: 6.6, z: 14.75, w: 1.8, d: 1.3, dir: [-1, 0], speed: 10 },
      { x: -10.3, z: -13.9, w: 2.6, d: 1.6, dir: [0, -1], speed: 10 },
      { x: 2.2, z: -21.75, w: 1.2, d: 4.2, dir: [1, 0], speed: 10 },
    ],
    slopes: [
      { x: -0.4, z: -0.55, w: 2.8, d: 2.5, dir: [0, 1], base: 0, accel: 2.321 },
      { x: -10.3, z: -17.5, w: 3.4, d: 4, dir: [0, 1], base: 0.45, accel: 2.738 },
      { x: 7.8, z: -17.5, w: 3.6, d: 4, dir: [0, 1], base: 0, accel: 4.035 },
    ],
    levels: [{ h: 1.4, poly: [[-13, -25], [13, -25], [13, -19.5], [-13, -19.5]] }, { h: 0.45, poly: [[-13, -15.5], [5.3, -15.5], [5.3, -1.8], [-13, -1.8]] }],
    ramps: [{ x: -4.6, z: 7.2, w: 2, d: 2.6, dir: [1, 0], h: 0.32, lift: 0.5, maxV: 8.5 }, { x: -0.7, z: 14.5, w: 1.6, d: 1.8, dir: [-1, 0], h: 0.4, lift: 0.78, maxV: 6.85 }],
    trees: [{ x: -3.3, z: 14.3, r: 0.66, h: 3.2 }],
    pits: [
      { open: true, poly: [[-2.5, 4.85], [-3.6, 4.85], [-3.6, 4.9], [-3.55, 4.9], [-3.55, 4.95], [-3.55, 5.85], [-3.55, 5.95], [-3.6, 5.95], [-3.6, 8.45], [-3.55, 8.45], [-3.55, 8.5], [-3.55, 8.55], [-3.55, 11.3], [-3.6, 11.3], [-3.6, 11.35], [-2.5, 11.35], [-2.5, 11.3], [-2.55, 11.3], [-2.55, 11.25], [-2.55, 9.05], [-2.5, 9.05], [-2.5, 5.35], [-2.55, 5.35], [-2.55, 5.3], [-2.55, 4.9], [-2.5, 4.9]] },
      { open: true, poly: [[7.4, -8.3], [5.85, -8.3], [5.85, -7.3], [5.9, -7.3], [5.9, -7.35], [5.95, -7.35], [7.4, -7.35]] },
      { open: true, poly: [[10.4, -10.6], [11.95, -10.6], [11.95, -11.6], [11.9, -11.6], [11.9, -11.55], [11.85, -11.55], [10.4, -11.55]] },
      { open: true, poly: [[-2.4, 12.25], [-7.05, 12.25], [-7.05, 12.28], [-7.02, 12.31], [-4.38, 14.55], [-4.35, 14.55], [-4.35, 14.58], [-4.33, 14.59], [-4.35, 14.62], [-4.35, 16.4], [-2.45, 16.4], [-2.45, 12.3], [-2.4, 12.3]] },
    ],
    portals: [{ a: [4.5, -11.6], b: [10.4, -14.8], r: 0.51, face: [0, 1], arch: { face: [-1, 0] } }],
    waypoints: [
      [8, 16.2], [1, 16.2], [-7, 17.4], [-8.8, 10.4], [-8.8, 7.2], [0.4, 7.2], [-0.4, -4.2], [-2.4, -11.6], [4.5, -11.6],
      [7.4, -12.4], [10.7, -8.2],
    ],
  },
  // </mansion>
  // <barco: generado por 01-TOOLS/blender/barco/trazado.py>
  {
    name: 'El Barco del Kraken',
    tip: 'Rodea el palo de proa: por la izquierda hay sitio; por la derecha es estrecho, pero el acelerador te lanza. En cubierta, los tentáculos golpean por turnos: tira por el lado que quede libre. En la brecha, salta el tentáculo por la rampa con fuerza o cruza la pasarela, que no tiene barandilla. Arriba, el hoyo está delante del timón',
    par: 11,
    maxStrokes: 24,
    theme: 'barco',
    model: { url: '/models/barco-blender.glb', hide: ['floor', 'terrain', 'decor', 'backdrop', 'banks', 'slopes', 'walls', 'water'], far: 500, ceilingY: 5.6, bridges: [{ x0: 3.07, x1: 4.13, z0: -6.8, z1: -3.4, h: 0.42, axis: 'z' }] },
    minimap: true,
    roundWalls: true,
    aimYaw: -0.62,
    tee: [0, 26.2],
    cup: [0, -22.7],
    outline: [
      [-6.4, -11.6], [-7.2, -10.6], [-7.2, 10], [-6.2, 11], [-5.9, 11], [-5.9, 14.6], [-6.2, 20.4], [-1.45, 25.1],
      [-1.2, 27.5], [1.2, 27.5], [1.45, 24.9], [5.35, 20.6], [5.35, 11], [6.2, 11], [7.2, 10], [7.2, -10.6], [6.1, -11.6],
      [5.9, -11.6], [5.9, -15.4], [6.2, -15.4], [6.2, -20.5], [5.6, -23.2], [4.2, -25.4], [2.2, -26.7], [-2.2, -26.7],
      [-4.2, -25.4], [-5.6, -23.2], [-6.4, -20.5], [-6.4, -15.4], [-6.2, -15.4], [-6.2, -11.6],
    ],
    walls: [
      [[3.9, -15.4], [3.9, -11.6]], [[3.9, -11.6], [-3.2, -11.6]], [[-3.2, -11.6], [-3.2, -15.4]],
      [[-3.2, -15.4], [3.9, -15.4]], [[3.65, 14.6], [2.4, 15.5]], [[2.4, 15.5], [-2, 15.5]], [[-2, 15.5], [-2.9, 14.6]],
      [[-2.9, 14.6], [-2.9, 11]], [[-2.9, 11], [3.65, 11]], [[3.65, 11], [3.65, 14.6]], [[0.5, 23.3], [3, 20.9]],
      [[3, 20.9], [3.75, 19.6]], [[3.75, 19.6], [3.75, 16.6]], [[3.75, 16.6], [2.2, 17]], [[2.2, 17], [-1.3, 17]],
      [[-1.3, 17], [-2.2, 19.4]], [[-2.2, 19.4], [0.5, 23.3]], [[-1.3, 7.9], [1.3, 7.9]], [[1.3, 7.9], [1.3, 0.2]],
      [[1.3, 0.2], [0, -0.6]], [[0, -0.6], [-1.3, 0.2]], [[-1.3, 0.2], [-1.3, 7.9]], [[-7.05, 2.6], [-3.9, 2.6]],
      [[-1.45, 0.6], [-4.6, 0.6]], [[1.45, 3], [4.7, 3]], [[7.05, 0.6], [3.9, 0.6]], [[-7.05, -1.25], [-4.9, -1.45]],
      [[-4.9, -1.45], [-4.9, -3.4]], [[-2.7, -3.4], [-2.7, -1.45]], [[-2.7, -1.45], [1, -3.25]], [[1, -3.25], [2.92, -3.25]],
      [[4.28, -3.25], [5.6, -3.25]], [[5.6, -3.25], [7.05, -1.9]], [[-7.05, -9.9], [-4.4, -9.9]],
      [[-1.5, -17.2], [1.5, -17.2]], [[1.5, -17.2], [1.5, -18.6]], [[1.5, -18.6], [-1.5, -18.6]],
      [[-1.5, -18.6], [-1.5, -17.2]], [[-0.45, -25], [0.45, -25]], [[0.45, -25], [0.45, -25.4]],
      [[0.45, -25.4], [-0.45, -25.4]], [[-0.45, -25.4], [-0.45, -25]], [[1.7, -20.7], [-2, -20.7]],
      [[-2, -20.7], [-2, -23.9]], [[1.7, -20.7], [1.7, -21.7]],
    ],
    bumpers: [
      { x: -2.4, z: 4, r: 0.36 }, { x: 6.3, z: 4.2, r: 0.36 }, { x: 2.4, z: -1.5, r: 0.36 }, { x: -1.9, z: -7.6, r: 0.36 },
      { x: 3.4, z: -19.6, r: 0.36 },
    ],
    sand: [
      { x: 4.6, z: 19.9, w: 1.25, d: 1.5 }, { x: 6, z: -0.4, w: 2, d: 1.4 }, { x: -3.4, z: -24.2, w: 1.8, d: 1.6 },
    ],
    spinners: [{ x: 0.2, z: -9.2, len: 2.8, speed: 0.9 }],
    movers: [{ x: -3.9, z: -18.2, w: 0.8, d: 0.8, axis: 'x', range: 1.3, speed: 0.9 }],
    boosts: [{ x: 4.5, z: 17.2, w: 1.3, d: 1.4, dir: [0, -1], speed: 9 }],
    slopes: [
      { x: -4.4, z: 12.8, w: 3, d: 3.6, dir: [0, -1], base: 0, accel: 3.267 },
      { x: 4.5, z: 12.8, w: 1.7, d: 3.6, dir: [0, -1], base: 0, accel: 3.267 },
      { x: -4.7, z: -13.5, w: 3, d: 3.8, dir: [0, 1], base: 0, accel: 3.981 },
      { x: 4.9, z: -13.5, w: 2, d: 3.8, dir: [0, 1], base: 0, accel: 3.981 },
    ],
    levels: [{ h: 1, poly: [[-9, 14.6], [9, 14.6], [9, 32], [-9, 32]] }, { h: 1.3, poly: [[-9, -32], [9, -32], [9, -15.4], [-9, -15.4]] }],
    ramps: [{ x: -3.8, z: -2.4, w: 2.2, d: 1.9, dir: [0, -1], h: 0.34, lift: 0.52, maxV: 8 }],
    windmills: [{ x: -4.25, z: 5.6, w: 5.9, depth: 0.6, gateZ: 5.6, face: 1, blades: 3, speed: 0.62, phase: 0, half: 0.24, side: -1 }, { x: 4.25, z: 5.6, w: 5.9, depth: 0.6, gateZ: 5.6, face: 1, blades: 3, speed: 0.62, phase: 1.0472, half: 0.24, side: 1 }],
    lava: [{ water: true, poly: [[3.07, -6.8], [3.07, -3.4], [-7.2, -3.4], [-7.2, -6.8]] }, { water: true, poly: [[7.2, -6.8], [7.2, -3.4], [4.13, -3.4], [4.13, -6.8]] }],
    waypoints: [
      [-4.1, 20.5], [-5.2, 12.9], [-4.2, 9.6], [0.1, 9.3], [2.6, 9.1], [5.9, 3], [3.5, 1.9], [3.3, 0.5], [3.4, -2.6],
      [3.6, -7.4], [5, -11.3], [4.9, -16.4], [4.1, -21.7],
    ],
  },
  // </barco>
  // <fortaleza: generado por 01-TOOLS/blender/fortaleza/trazado.py>
  {
    name: 'La Fortaleza de los Espectros',
    tip: 'Cruza el portón con el rastrillo levantado. En el patio, elige: por la izquierda, la galería de celdas, con rejas que siempre dejan un lado libre; por la derecha, la mazmorra, un atajo junto al agua. En la torre, sube la cuesta con fuerza o mete la bola en la jaula. Salta el puente roto o rodéalo por la pasarela: el hoyo está en la cima',
    par: 15,
    maxStrokes: 26,
    theme: 'fortaleza',
    model: { url: '/models/fortaleza-blender.glb', hide: ['floor', 'terrain', 'decor', 'backdrop', 'banks', 'slopes', 'walls', 'water', 'pits'], far: 600, ceilingY: 5.4 },
    minimap: true,
    roundWalls: true,
    aimYaw: 0,
    tee: [0, 30],
    cup: [0, 4.4],
    outline: [
      [-10.2, -19.6], [-10.2, 19.2], [-8.4, 20.81], [-1.2, 20.81], [-1.2, 22], [-1.7, 22], [-1.7, 31], [1.7, 31], [1.7, 22],
      [1.2, 22], [1.2, 20.81], [9.4, 20.81], [11, 19.2], [11, 10.4], [9.61, 9.01], [10.8, 9.01], [10.8, -12.99],
      [11, -12.99], [11, -19.6],
    ],
    walls: [
      [[-7.8, -12.99], [-1, -12.99]], [[-1, -12.99], [-1, -12.4]], [[-1, -12.4], [-4.5, -12.4]],
      [[-4.5, -12.4], [-4.5, -5.39]], [[-4.5, -5.39], [-3.8, -5.39]], [[-3.8, -5.39], [-3.8, 0.2]],
      [[-3.8, 0.2], [-4.5, 0.2]], [[-4.5, 0.2], [-4.5, 8.2]], [[-4.5, 8.2], [4.5, 8.2]], [[4.5, 8.2], [4.5, 0.2]],
      [[4.5, 0.2], [3.6, 0.2]], [[3.6, 0.2], [3.6, -5.39]], [[3.6, -5.39], [4.5, -5.39]], [[4.5, -5.39], [4.5, -12.4]],
      [[4.5, -12.4], [2.2, -12.4]], [[2.2, -12.4], [2.2, -12.99]], [[2.2, -12.99], [6.2, -12.99]], [[6.2, -12.99], [6.2, 9]],
      [[6.2, 9], [-7.8, 9]], [[-7.8, 9], [-7.8, -12.99]], [[8.8, 9], [10.8, 9]], [[6.2, -13], [7.8, -13]],
      [[7.8, -13], [7.8, -10.8]], [[6.2, -2.4], [7.7, -2.4]], [[9, 0.4], [10.8, 0.4]], [[-3.7, -10.6], [0.6, -10.6]],
      [[-4.5, -7.4], [0.6, -7.4]], [[0.6, -10.9], [0.6, -7.4]], [[-4.5, 13], [-2.7, 13]], [[-2.7, 13], [-2.7, 14.2]],
      [[-2.7, 14.2], [-4.5, 14.2]], [[-4.5, 14.2], [-4.5, 13]], [[-0.7, -18.85], [1.9, -18.85]],
      [[1.9, -18.85], [1.9, -17.95]], [[1.9, -17.95], [-0.7, -17.95]], [[-0.7, -17.95], [-0.7, -18.85]],
      [[-3.45, -4.8], [-3.45, -3.3]], [[-1.75, -4.8], [-1.75, -3.3]],
    ],
    ramps: [{ x: -2.6, z: -4.05, w: 1.7, d: 1.5, dir: [0, 1], h: 0.34, lift: 0.5, maxV: 5.8 }],
    windmills: [{ x: 0, z: 21.4, w: 2.4, depth: 0.6, gateZ: 21.4, face: 1, blades: 3, speed: 0.5, phase: 0, half: 0.12 }],
    movers: [
      { x: -9, z: 3.5, w: 0.9, d: 0.24, axis: 'x', range: 0.75, speed: 0.8, phase: 0 },
      { x: -9, z: -4.5, w: 0.9, d: 0.24, axis: 'x', range: 0.75, speed: 0.8, phase: 2.6 },
      { x: -5, z: -14.7, w: 0.3, d: 1, axis: 'z', range: 1, speed: 1.1, phase: 0 },
      { x: 5.4, z: -14.7, w: 0.3, d: 1, axis: 'z', range: 1, speed: 1.1, phase: 2 },
      { x: 0, z: 1.4, w: 0.6, d: 0.6, axis: 'x', range: 2.2, speed: 0.7, phase: 0 },
    ],
    spinners: [{ x: 4, z: 14.4, len: 2.8, speed: 0.8 }],
    bumpers: [
      { x: -6.4, z: -17.2, r: 0.5 }, { x: -3.2, z: -17.2, r: 0.5 }, { x: 4.2, z: -17.2, r: 0.5 }, { x: 7, z: -17.2, r: 0.5 },
    ],
    sand: [{ x: 8.6, z: 17.6, w: 2.4, d: 1.6 }, { x: 8.4, z: -18.4, w: 2.4, d: 1.4 }],
    ice: [
      { x: 0, z: 17.6, w: 3, d: 2.2 }, { x: -7, z: 11.4, w: 2.6, d: 1.8 }, { x: -9, z: -10.4, w: 2.4, d: 4.2 },
    ],
    boosts: [],
    mounds: [{ x: 1.2, z: 12, top: 0.5, base: 1.5, accel: -1.8 }],
    portals: [{ a: [-3.7, -11.5], b: [-3.5, -6.4], r: 0.5, face: [1, 0] }],
    slopes: [
      { x: 7.5, z: 6.8, w: 2.6, d: 3.6, dir: [0, -1], base: 0, accel: 2.94 },
      { x: 9.35, z: -9.6, w: 2.9, d: 3.6, dir: [0, 1], base: 0, accel: 2.94 },
      { x: 2.55, z: -8.95, w: 3.9, d: 3.9, dir: [0, -1], base: 0.9, accel: 3.861 },
    ],
    lava: [
      { water: true, poly: [[0.9, 25.4], [1.9, 25.4], [1.9, 27], [0.9, 27]] },
      { water: true, poly: [[8.8, 0.4], [10.9, 0.4], [10.9, 9], [8.8, 9]] },
      { water: true, poly: [[6.1000000000000005, -13], [7.9, -13], [7.9, -2.4], [6.1000000000000005, -2.4]] },
      { water: true, poly: [[-3.9, -3.3], [-1.4, -3.3], [-1.4, -1.2], [-3.9, -1.2]] },
      { water: true, poly: [[-1.4, -5.2], [2.3, -5.2], [2.3, 0.1], [-1.4, 0.1]] },
    ],
    pits: [{ open: true, poly: [[-4.5, -10.6], [0.6, -10.6], [0.6, -7.4], [-4.5, -7.4]] }],
    levels: [
      { h: 2.2, poly: [[-4.75, -7.45], [4.75, -7.45], [4.75, 8.5], [-4.75, 8.5]] },
      { h: 0, poly: [[6, -7.8], [11, -7.8], [11, 5], [6, 5]] },
      { h: 0.9, poly: [[-40, -40], [40, -40], [40, 50], [-40, 50]] },
    ],
    waypoints: [
      [0, 23], [0, 18.5], [-6.5, 15.5], [-9, 9.4], [-9, -2], [-9, -13.8], [0.6, -14], [2.4, -11.6], [2.95, -6.2],
      [2.95, 1.2],
    ],
  },
  // </fortaleza>
  // La Ruleta: el hoyo sale del número que sortea el servidor y la salida, de la franja de cada jugador
  ROULETTE_SLOT,
  // <ventas: generado por 01-TOOLS/blender/ventas/trazado.py>
  {
    name: 'La Plaza de Las Ventas',
    tip: 'Sal del burladero por la izquierda o por la derecha. Cruza los medios entre toros y banderillas, o rodea por el callejón: más largo, pero sin toros. El capote rosa lanza la bola. Pasa la Puerta Grande con la muleta levantada y busca el hoyo fuera, junto a la fachada',
    par: 9,
    maxStrokes: 22,
    theme: 'ventas',
    mapsOnly: true,
    model: { url: '/models/ventas-blender.glb', hide: ['floor', 'terrain', 'decor', 'backdrop', 'banks', 'walls', 'slopes'], far: 600, ceilingY: 4.1, intro: { from: [9, 5.5, -46], to: [3.5, 3, -36], look: [0, 5.6, -18.6] } },
    minimap: true,
    roundWalls: true,
    aimYaw: 0,
    tee: [0, 19],
    cup: [-8, -21.6],
    outline: [
      [1.6, -4.86], [1.6, -7.09], [1.5, -7.09], [1.5, -18.6], [9, -18.6], [9, -29.6], [7, -31.6], [-9, -31.6], [-11, -29.6],
      [-11, -18.6], [-1.5, -18.6], [-1.5, -7.09], [-1.72, -7.09], [-5.05, -6.2], [-8.04, -4.47], [-10.47, -2.04],
      [-12.2, 0.95], [-13.09, 4.28], [-13.09, 7.72], [-12.2, 11.05], [-10.47, 14.04], [-8.04, 16.47], [-5.05, 18.2],
      [-1.72, 19.09], [-1.6, 19.09], [-1.6, 20.4], [1.6, 20.4], [1.6, 16.86], [4.21, 16.16], [6.7, 14.73], [8.73, 12.7],
      [10.16, 10.21], [10.91, 7.44], [10.91, 4.56], [10.16, 1.79], [8.73, -0.7], [6.7, -2.73], [4.21, -4.16],
    ],
    walls: [
      [[1.45, -4.9], [1.6, -4.86]], [[1.6, 16.86], [1.45, 16.9]], [[-1.45, 16.9], [-4.21, 16.16]],
      [[-4.21, 16.16], [-6.7, 14.73]], [[-6.7, 14.73], [-8.73, 12.7]], [[-8.73, 12.7], [-10.16, 10.21]],
      [[-10.16, 10.21], [-10.91, 7.44]], [[-10.91, 7.44], [-10.91, 4.56]], [[-10.91, 4.56], [-10.16, 1.79]],
      [[-10.16, 1.79], [-8.73, -0.7]], [[-8.73, -0.7], [-6.7, -2.73]], [[-6.7, -2.73], [-4.21, -4.16]],
      [[-4.21, -4.16], [-1.45, -4.9]], [[-1.15, 15.55], [1.15, 15.55]], [[-2.4, -18.6], [-2.4, -20.95]],
      [[-2.4, -22.65], [-2.4, -27]], [[-2.4, -22.65], [-0.9, -22.65]], [[-2.4, -20.95], [-0.9, -20.95]],
    ],
    ramps: [{ x: -1.65, z: -21.8, w: 1.5, d: 1.7, dir: [-1, 0], h: 0.36, lift: 0.5, maxV: 6.5 }],
    windmills: [{ x: 0, z: -9, w: 3, depth: 0.6, gateZ: -9, face: 1, blades: 3, speed: 0.5, phase: 0, half: 0.12 }],
    movers: [
      { x: 0, z: 11.2, w: 1.6, d: 0.7, axis: 'x', range: 4.2, speed: 0.9, phase: 0 },
      { x: -5.2, z: 5.4, w: 0.7, d: 1.6, axis: 'z', range: 2.4, speed: 0.8, phase: 1.5 },
      { x: 0.6, z: 2.2, w: 1.6, d: 0.7, axis: 'x', range: 3.6, speed: 1, phase: 2.4 },
    ],
    spinners: [
      { x: 4.8, z: 7.2, len: 3.3, speed: 0.9, half: 0.13 }, { x: -4.4, z: -0.6, len: 2.9, speed: -1, half: 0.13 },
      { x: -5.6, z: -28.2, len: 2.9, speed: 0.8, half: 0.13 },
    ],
    bumpers: [
      { x: 3.2, z: -23.1, r: 0.3 }, { x: 5.6, z: -26.6, r: 0.3 }, { x: -8.6, z: -26.2, r: 0.3 },
      { x: -5.2, z: -23.8, r: 0.3 },
    ],
    sand: [
      { x: 0.2, z: 6.8, w: 3.4, d: 2 }, { x: 6.4, z: 1.6, w: 2.4, d: 1.8 }, { x: -7.6, z: 9.6, w: 2.2, d: 1.8 },
      { x: -8.6, z: -2.4, w: 1.6, d: 1.4 }, { x: 1.4, z: -25.8, w: 3, d: 1.8 }, { x: -9.4, z: -29, w: 2, d: 1.8 },
    ],
    boosts: [{ x: 0, z: -2.4, w: 1.6, d: 1.4, dir: [0, -1], speed: 9 }, { x: -11.99, z: 6, w: 1.5, d: 1.6, dir: [0, -1], speed: 6.5 }],
    waypoints: [
      [1, 16.6], [2.4, 14.4], [3.2, 9.4], [2.8, 4.4], [0, -1], [0, -7], [0, -13.5], [0, -20], [-1.2, -25.1], [-1.3, -28.3],
      [-3.8, -30], [-7, -25],
    ],
  },
  // </ventas>
  // <operacion: generado por 01-TOOLS/blender/operacion/trazado.py>
  {
    name: 'La Gran Operación',
    tip: 'Sube por la tela y cuélate cuando el asterisco se abra. Dentro, elige: por la derecha, el colon te empuja, pero hay una úlcera; por la izquierda, afina hasta la vía del fondo, un tubo que va directo al pulmón, o baja por el intestino delgado, más lento. En el estómago, esquiva el hueso y el ácido. Al final, salta el foso del pecho o rodéalo por el pulmón: el hoyo está en el corazón',
    par: 10,
    maxStrokes: 22,
    theme: 'operacion',
    mapsOnly: true,
    model: { url: '/models/operacion-blender.glb', hide: ['floor', 'terrain', 'decor', 'backdrop', 'banks', 'slopes', 'walls', 'pits'], far: 300 },
    minimap: true,
    roundWalls: true,
    liftTracks: true,
    aimYaw: 0,
    tee: [0, 27.6],
    cup: [0.5, -18.4],
    outline: [
      [-9.4, 12.05], [-9.4, 13.75], [-5.88, 13.75], [-5.19, 13.98], [-4.59, 14.07], [-2.92, 14.21], [-1.36, 14.25],
      [-1.27, 14.3], [-1.25, 21.58], [-3.8, 24.4], [-3.8, 28.7], [-3.2, 29.4], [3.2, 29.4], [3.8, 28.7], [3.8, 24.4],
      [1.25, 21.59], [1.25, 14.3], [1.35, 14.21], [2.33, 14.19], [3.49, 14.23], [5.51, 14.45], [6.5, 14.37], [7.12, 14.2],
      [7.89, 13.83], [8.4, 13.45], [9.03, 12.79], [9.33, 12.33], [9.56, 11.83], [9.72, 11.3], [9.81, 10.75], [9.85, 10.06],
      [9.72, 8.56], [9.71, 7.21], [9.78, 6.3], [10.07, 4.23], [10.17, 2.52], [10.16, 1.33], [10.07, -0.41], [9.76, -3.71],
      [9.63, -4.31], [9.44, -4.87], [9.04, -5.58], [8.64, -6.04], [8.15, -6.41], [7.62, -6.69], [7.05, -6.85], [6.15, -6.98],
      [4.88, -7.06], [2.86, -6.96], [2.8, -7.01], [2.64, -7.42], [2.21, -8.05], [2.01, -8.27], [2, -8.84], [2.09, -8.94],
      [5.92, -9.13], [6.9, -9.37], [7.8, -9.82], [8.56, -10.46], [9.17, -11.25], [9.61, -12.12], [9.85, -12.93],
      [9.93, -13.42], [9.96, -14.53], [9.86, -15.43], [9.69, -16.29], [9.47, -17.04], [9.16, -17.81], [8.98, -18.18],
      [8.65, -18.65], [8.04, -19.22], [7.56, -19.5], [7.05, -19.72], [6.08, -19.94], [4.8, -20.01], [4.74, -20.08],
      [4.66, -20.46], [4.22, -21.13], [3.56, -21.6], [2.79, -21.81], [2.03, -21.73], [1.38, -21.41], [0.9, -20.93],
      [0.6, -20.37], [0.5, -20.32], [0.4, -20.37], [0.1, -20.93], [-0.38, -21.41], [-1.03, -21.73], [-1.79, -21.81],
      [-2.56, -21.6], [-3.22, -21.13], [-3.66, -20.46], [-3.82, -19.68], [-3.78, -19.42], [-3.84, -19.34], [-7.29, -18.55],
      [-7.6, -18.6], [-7.99, -18.53], [-8.37, -18.32], [-8.71, -17.99], [-9.01, -17.55], [-9.26, -17], [-9.45, -16.37],
      [-9.56, -15.71], [-9.6, -15], [-9.56, -14.3], [-9.45, -13.63], [-9.26, -13], [-9.01, -12.45], [-8.71, -12.01],
      [-8.37, -11.67], [-7.99, -11.47], [-7.6, -11.4], [-7.21, -11.47], [-6.83, -11.67], [-6.49, -12], [-6.19, -12.45],
      [-5.94, -13], [-5.75, -13.63], [-5.64, -14.29], [-5.6, -15], [-5.64, -15.71], [-5.79, -16.53], [-5.74, -16.64],
      [-2.6, -17.37], [-1.03, -16.01], [-0.8, -15.75], [-0.82, -9.69], [-0.92, -9.64], [-1.7, -9.7], [-2.62, -9.63],
      [-3.5, -9.42], [-4.31, -9.08], [-5.02, -8.62], [-5.61, -8.06], [-6.04, -7.42], [-6.31, -6.72], [-6.4, -6],
      [-6.31, -5.28], [-6.04, -4.58], [-5.61, -3.94], [-5.02, -3.38], [-4.53, -3.06], [-4.48, -2.96], [-6.15, 0.75],
      [-6.47, 1.61], [-6.71, 2.54], [-6.89, 3.54], [-6.96, 4.6], [-6.93, 4.98], [-6.82, 5.51], [-6.58, 6.04], [-6.22, 6.51],
      [-5.73, 6.88], [-5.17, 7.12], [-4.59, 7.24], [4.04, 7.25], [4.14, 7.34], [4.14, 7.67], [4.03, 7.75], [-4.85, 7.75],
      [-5.65, 7.88], [-6.21, 8.12], [-6.7, 8.49], [-7.08, 8.96], [-7.24, 9.24], [-7.44, 9.82], [-7.54, 10.41],
      [-7.54, 11.18], [-7.41, 11.92], [-7.44, 12.01], [-7.53, 12.05],
    ],
    walls: [
      [[-4.99, 10.36], [-4.93, 10.28]], [[-4.93, 10.28], [-4.75, 10.25]], [[-4.75, 10.25], [4.36, 10.24]],
      [[4.36, 10.24], [4.9, 10.13]], [[4.9, 10.13], [5.42, 9.91]], [[5.42, 9.91], [5.64, 9.77]],
      [[5.64, 9.77], [6.05, 9.38]], [[6.05, 9.38], [6.36, 8.9]], [[6.36, 8.9], [6.59, 8.18]], [[6.59, 8.18], [6.65, 7.31]],
      [[6.65, 7.31], [6.59, 6.82]], [[6.59, 6.82], [6.36, 6.1]], [[6.36, 6.1], [6.05, 5.62]], [[6.05, 5.62], [5.64, 5.23]],
      [[5.64, 5.23], [5.17, 4.96]], [[5.17, 4.96], [4.67, 4.81]], [[4.67, 4.81], [4.17, 4.75]], [[4.17, 4.75], [-4.3, 4.75]],
      [[-4.3, 4.75], [-4.43, 4.69]], [[-4.43, 4.69], [-4.46, 4.49]], [[-4.46, 4.49], [-4.4, 3.82]],
      [[-4.4, 3.82], [-4.28, 3.1]], [[-4.28, 3.1], [-3.97, 2.03]], [[-3.97, 2.03], [-3.13, 0.1]],
      [[-3.13, 0.1], [-2, -2.29]], [[-2, -2.29], [-0.78, -2.37]], [[-0.78, -2.37], [0.1, -2.58]],
      [[0.1, -2.58], [0.91, -2.92]], [[0.91, -2.92], [1.63, -3.39]], [[1.63, -3.39], [2.21, -3.94]],
      [[2.21, -3.94], [2.56, -4.4]], [[2.56, -4.4], [3.79, -4.52]], [[3.79, -4.52], [4.82, -4.56]],
      [[4.82, -4.56], [6.28, -4.44]], [[6.28, -4.44], [6.58, -4.4]], [[6.58, -4.4], [6.85, -4.28]],
      [[6.85, -4.28], [7.12, -3.92]], [[7.12, -3.92], [7.29, -3.34]], [[7.29, -3.34], [7.54, -0.78]],
      [[7.54, -0.78], [7.67, 1.96]], [[7.67, 1.96], [7.58, 4]], [[7.58, 4], [7.3, 5.98]], [[7.3, 5.98], [7.21, 7.12]],
      [[7.21, 7.12], [7.2, 8.21]], [[7.2, 8.21], [7.33, 9.76]], [[7.33, 9.76], [7.33, 10.42]],
      [[7.33, 10.42], [7.23, 10.91]], [[7.23, 10.91], [7.04, 11.27]], [[7.04, 11.27], [6.77, 11.56]],
      [[6.77, 11.56], [6.41, 11.78]], [[6.41, 11.78], [6.04, 11.91]], [[6.04, 11.91], [5.6, 11.95]],
      [[5.6, 11.95], [4.1, 11.78]], [[4.1, 11.78], [2.8, 11.7]], [[2.8, 11.7], [-1.68, 11.75]],
      [[-1.68, 11.75], [-3.15, 11.69]], [[-3.15, 11.69], [-4.6, 11.55]], [[-4.6, 11.55], [-4.87, 11.45]],
      [[-4.87, 11.45], [-4.98, 11.31]], [[-4.98, 11.31], [-5.05, 10.95]], [[-5.05, 10.95], [-4.99, 10.36]],
      [[2, -15.93], [2.04, -16.02]], [[2.04, -16.02], [3.41, -17.2]], [[3.41, -17.2], [5.66, -17.17]],
      [[5.66, -17.17], [6.17, -17.06]], [[6.17, -17.06], [6.41, -16.93]], [[6.41, -16.93], [6.61, -16.65]],
      [[6.61, -16.65], [6.9, -15.88]], [[6.9, -15.88], [7.04, -15.29]], [[7.04, -15.29], [7.17, -14.33]],
      [[7.17, -14.33], [7.12, -13.55]], [[7.12, -13.55], [6.99, -13.11]], [[6.99, -13.11], [6.77, -12.7]],
      [[6.77, -12.7], [6.37, -12.24]], [[6.37, -12.24], [6.08, -12.06]], [[6.08, -12.06], [5.73, -11.94]],
      [[5.73, -11.94], [4.08, -11.82]], [[4.08, -11.82], [2.06, -11.76]], [[2.06, -11.76], [2, -11.87]],
      [[2, -11.87], [2, -15.93]], [[-0.25, -12.4], [-0.25, -10.9]], [[1.45, -12.4], [1.45, -10.9]],
      [[-1.25, 17], [-0.95, 17]], [[1.25, 17], [0.95, 17]],
    ],
    ramps: [{ x: 0.6, z: -11.65, w: 1.7, d: 1.5, dir: [0, -1], h: 0.34, lift: 0.5, maxV: 5.8 }],
    windmills: [{ x: 0, z: 17, w: 1.6, depth: 0.6, gateZ: 17, face: 1, blades: 3, speed: 0.5, phase: 0, half: 0.12 }],
    movers: [{ x: -4.2, z: 12.9, w: 0.4, d: 0.9, axis: 'z', range: 0.55, speed: 1.1, phase: 0 }, { x: 0, z: 6, w: 0.4, d: 0.9, axis: 'z', range: 0.5, speed: 1.2, phase: 1 }],
    spinners: [{ x: -0.9, z: -5.9, len: 2.6, speed: 1 }, { x: -7.6, z: -15.4, len: 1.6, speed: -1.1 }],
    bumpers: [
      { x: 6.5, z: -10.9, r: 0.4 }, { x: 8.9, z: -13.6, r: 0.45 }, { x: 7.3, z: -16.8, r: 0.4 },
      { x: -1.3, z: -19.3, r: 0.38 }, { x: 2.3, z: -19.3, r: 0.38 },
    ],
    sand: [
      { x: -2.6, z: 25.6, w: 1.4, d: 1.4 }, { x: 2.7, z: 27.8, w: 1.4, d: 1.4 }, { x: -2.4, z: -8.7, w: 1.8, d: 1 },
    ],
    boosts: [
      { x: 3.8, z: 13, w: 1.6, d: 1.8, dir: [1, 0], speed: 10.5 }, { x: 8.5, z: 8, w: 1.8, d: 1.6, dir: [0, -1], speed: 11 },
      { x: 8.9, z: 3.2, w: 1.8, d: 1.6, dir: [0, -1], speed: 11 }, { x: -3, z: 9, w: 1.6, d: 1.8, dir: [1, 0], speed: 9 },
      { x: 3, z: 6, w: 1.6, d: 1.8, dir: [-1, 0], speed: 9 }, { x: 6.4, z: -5.8, w: 1.6, d: 1.8, dir: [-1, 0], speed: 6 },
    ],
    portals: [{ a: [-8.75, 12.9], b: [-7.6, -12.9], r: 0.4, out: [0, -1], tube: true }],
    slopes: [{ x: 0, z: 19.3, w: 2.5, d: 3.6, dir: [0, 1], base: 0, accel: 2.94 }],
    pits: [
      { open: true, poly: [[-3, -7], [-3.14, -7.73], [-3.56, -8.34], [-4.17, -8.76], [-4.9, -8.9], [-5.63, -8.76], [-6.24, -8.34], [-6.66, -7.73], [-6.8, -7], [-6.66, -6.27], [-6.24, -5.66], [-5.63, -5.24], [-4.9, -5.1], [-4.17, -5.24], [-3.56, -5.66], [-3.14, -6.27]] },
      { open: true, poly: [[10.45, -1], [10.32, -1.72], [10.12, -2.08], [9.85, -2.28], [9.7, -2.3], [9.55, -2.28], [9.28, -2.08], [9.08, -1.72], [8.95, -1], [9.08, -0.28], [9.41, 0.2], [9.7, 0.3], [9.85, 0.28], [10.12, 0.08], [10.32, -0.28]] },
      { open: true, poly: [[-0.8, -14.7], [2, -14.7], [2, -12.45], [-0.8, -12.45]] },
    ],
    levels: [{ h: 0.9, poly: [[-40, -40], [40, -40], [40, 17.5], [-40, 17.5]] }, { h: 0, poly: [[-40, 17.5], [40, 17.5], [40, 50], [-40, 50]] }],
    waypoints: [
      [0, 22.5], [0, 14], [3.8, 13], [8.2, 11], [8.6, 6], [8.6, 0.5], [7.8, -5.2], [2.2, -6.2], [0.6, -9.6], [4, -10.4],
      [8.2, -13], [7.4, -18.2],
    ],
  },
  // </operacion>
  // <tumba: generado por 01-TOOLS/blender/tumba/trazado.py>
  {
    name: 'La Tumba del Faraón',
    tip: 'Entra con buen pulso por la puerta y baja la galería. En las arenas, elige: recto entre los remolinos, que se tragan la bola, o el rodeo de la derecha. Espera a que los bloques se abran y cruza el puente sin caerte, o cuélate por la boca de la cobra: sale por el tesoro, junto al sarcófago',
    par: 10,
    maxStrokes: 22,
    theme: 'tumba',
    mapsOnly: true,
    model: { url: '/models/tumba-blender.glb', hide: ['floor', 'terrain', 'decor', 'backdrop', 'banks', 'slopes', 'walls', 'sand', 'pits'], far: 600, intro: { from: [-31, 7, -1], to: [-24.5, 4.6, -6], look: [-11, 4.6, -7.1] } },
    minimap: true,
    roundWalls: true,
    liftTracks: true,
    aimYaw: 1.5708,
    tee: [-19.4, -7.1],
    cup: [-13, 3.4],
    outline: [
      [-20.7, -5.7], [-18, -5.7], [-17.99, -5.85], [-17.9, -5.9], [-11.19, -5.9], [-11.19, -6.13], [-11.09, -6.2],
      [-9.09, -6.2], [-9.01, -6.12], [-9.01, -5.75], [5.91, -5.75], [5.97, -5.72], [6, -5.65], [6, -1.7], [7.85, -1.7],
      [7.94, -1.64], [7.95, 2.95], [7.93, 3.01], [7.86, 3.05], [7, 3.05], [7, 2.75], [6.2, 2.75], [6.2, 3.05], [2.2, 3.05],
      [2.2, 2.75], [1.4, 2.75], [1.4, 3.05], [0.98, 3.05], [0.9, 2.96], [0.9, 2.1], [-2.36, 2.08], [-2.4, 2], [-2.4, 0.6],
      [-10.75, 0.6], [-10.75, 2.15], [-10.78, 2.21], [-10.84, 2.24], [-10.92, 2.21], [-11.06, 1.99], [-11.3, 1.7],
      [-11.59, 1.46], [-11.91, 1.26], [-12.26, 1.12], [-12.63, 1.03], [-13, 1], [-13.37, 1.03], [-13.74, 1.12],
      [-14.09, 1.26], [-14.41, 1.46], [-14.7, 1.7], [-14.94, 1.99], [-15.14, 2.31], [-15.28, 2.66], [-15.37, 3.02],
      [-15.4, 3.4], [-15.37, 3.78], [-15.28, 4.14], [-15.14, 4.49], [-14.94, 4.81], [-14.7, 5.1], [-14.41, 5.34],
      [-14.09, 5.54], [-14.05, 5.6], [-14.05, 10.4], [-11.95, 10.4], [-11.95, 5.6], [-11.91, 5.54], [-11.59, 5.34],
      [-11.3, 5.1], [-11.06, 4.81], [-10.93, 4.6], [-10.87, 4.56], [-10.79, 4.58], [-10.75, 4.66], [-10.75, 8], [-2.4, 8],
      [-2.4, 7.09], [-2.33, 7], [0.9, 7], [0.9, 5.64], [0.93, 5.58], [0.99, 5.55], [3.8, 5.55], [3.8, 5.85], [4.6, 5.85],
      [4.6, 5.55], [9.91, 5.55], [10, 5.6], [15.36, 5.6], [16.17, 5.5], [16.57, 5.39], [17.13, 5.15], [17.65, 4.79],
      [17.86, 4.59], [18.25, 4.07], [18.51, 3.51], [18.63, 3.12], [18.72, 2.48], [18.71, 1.86], [18.6, 1.24], [18.32, 0.47],
      [18.01, -0.07], [17.63, -0.56], [17.19, -1.02], [16.78, -1.37], [16.28, -1.73], [16.21, -1.84], [16.25, -1.92],
      [17, -2.46], [17.44, -2.85], [17.91, -3.42], [18.22, -3.92], [18.44, -4.46], [18.57, -5.03], [18.61, -5.6],
      [18.53, -6.27], [18.42, -6.61], [18.28, -6.92], [18.09, -7.2], [17.88, -7.46], [17.62, -7.69], [17.04, -8.06],
      [16.23, -8.34], [15.6, -8.45], [14.92, -8.5], [12.12, -8.48], [10.08, -8.41], [10, -8.45], [-9.01, -8.45],
      [-9.01, -8.08], [-9.09, -8], [-11.09, -8], [-11.19, -8.07], [-11.19, -8.3], [-17.9, -8.3], [-17.99, -8.35],
      [-18, -8.5], [-20.7, -8.5],
    ],
    walls: [
      [[-4.47, -7.35], [-4.51, -7.26]], [[-4.51, -7.26], [-4.6, -7.22]], [[-4.6, -7.22], [-4.69, -7.26]],
      [[-4.69, -7.26], [-4.73, -7.35]], [[-4.73, -7.35], [-4.69, -7.44]], [[-4.69, -7.44], [-4.6, -7.48]],
      [[-4.6, -7.48], [-4.51, -7.44]], [[-4.51, -7.44], [-4.47, -7.35]], [[-0.47, -6.85], [-0.51, -6.76]],
      [[-0.51, -6.76], [-0.6, -6.72]], [[-0.6, -6.72], [-0.69, -6.76]], [[-0.69, -6.76], [-0.73, -6.85]],
      [[-0.73, -6.85], [-0.69, -6.94]], [[-0.69, -6.94], [-0.6, -6.98]], [[-0.6, -6.98], [-0.51, -6.94]],
      [[-0.51, -6.94], [-0.47, -6.85]], [[15.76, -5.76], [16, -5.65]], [[16, -5.65], [15.99, -5.38]],
      [[15.99, -5.38], [15.88, -5.07]], [[15.88, -5.07], [15.6, -4.7]], [[15.6, -4.7], [15.38, -4.49]],
      [[15.38, -4.49], [14.52, -3.88]], [[14.52, -3.88], [13.99, -3.38]], [[13.99, -3.38], [13.77, -3.08]],
      [[13.77, -3.08], [13.59, -2.73]], [[13.59, -2.73], [13.49, -2.42]], [[13.49, -2.42], [13.42, -1.95]],
      [[13.42, -1.95], [13.43, -1.64]], [[13.43, -1.64], [13.53, -1.21]], [[13.53, -1.21], [13.65, -0.89]],
      [[13.65, -0.89], [13.82, -0.59]], [[13.82, -0.59], [14.22, -0.09]], [[14.22, -0.09], [14.58, 0.24]],
      [[14.58, 0.24], [15.45, 0.91]], [[15.45, 0.91], [15.87, 1.41]], [[15.87, 1.41], [15.99, 1.63]],
      [[15.99, 1.63], [16.11, 2.06]], [[16.11, 2.06], [16.1, 2.51]], [[16.1, 2.51], [16.01, 2.76]],
      [[16.01, 2.76], [15.9, 2.85]], [[15.9, 2.85], [15.78, 2.91]], [[15.78, 2.91], [15.29, 3]], [[15.29, 3], [10, 3]],
      [[-3.35, 4.9], [-4.35, 4.9]], [[-4.35, 4.9], [-4.35, 6.5]], [[-4.35, 6.5], [-3.35, 6.5]],
    ],
    sand: [
      { x: 7.05, z: -3.76, w: 2.1, d: 4 }, { x: 12.562, z: -5.635, w: 6.724, d: 0.25 },
      { x: 12.643, z: -5.385, w: 6.885, d: 0.25 }, { x: 12.585, z: -5.135, w: 6.77, d: 0.25 },
      { x: 12.492, z: -4.885, w: 6.584, d: 0.25 }, { x: 12.366, z: -4.635, w: 6.332, d: 0.25 },
      { x: 12.206, z: -4.385, w: 6.012, d: 0.25 }, { x: 12.012, z: -4.135, w: 5.624, d: 0.25 },
      { x: 11.854, z: -3.885, w: 5.308, d: 0.25 }, { x: 11.72, z: -3.635, w: 5.039, d: 0.25 },
      { x: 11.616, z: -3.385, w: 4.831, d: 0.25 }, { x: 11.531, z: -3.135, w: 4.661, d: 0.25 },
      { x: 11.466, z: -2.885, w: 4.532, d: 0.25 }, { x: 11.42, z: -2.635, w: 4.44, d: 0.25 },
      { x: 11.393, z: -2.385, w: 4.385, d: 0.25 }, { x: 11.375, z: -1.885, w: 4.349, d: 0.75 },
      { x: 11.391, z: -1.385, w: 4.383, d: 0.25 }, { x: 11.418, z: -1.135, w: 4.436, d: 0.25 },
      { x: 11.465, z: -0.885, w: 4.529, d: 0.25 }, { x: 11.526, z: -0.635, w: 4.652, d: 0.25 },
      { x: 11.605, z: -0.385, w: 4.811, d: 0.25 }, { x: 11.701, z: -0.135, w: 5.001, d: 0.25 },
      { x: 11.822, z: 0.115, w: 5.244, d: 0.25 }, { x: 11.959, z: 0.365, w: 5.517, d: 0.25 },
      { x: 12.127, z: 0.615, w: 5.853, d: 0.25 }, { x: 12.29, z: 0.865, w: 6.18, d: 0.25 },
      { x: 12.427, z: 1.115, w: 6.453, d: 0.25 }, { x: 12.537, z: 1.365, w: 6.674, d: 0.25 },
      { x: 12.621, z: 1.615, w: 6.841, d: 0.25 }, { x: 12.679, z: 1.865, w: 6.957, d: 0.25 },
      { x: 12.711, z: 2.24, w: 7.023, d: 0.5 }, { x: 12.67, z: 2.615, w: 6.941, d: 0.25 },
      { x: 12.388, z: 2.865, w: 6.377, d: 0.25 },
    ],
    boosts: [{ x: 13.1, z: -7.15, w: 1.8, d: 1.3, dir: [1, 0], speed: 6.5 }, { x: 16.95, z: 0.75, w: 1.2, d: 1.7, dir: [0, 1], speed: 6.5 }],
    pits: [
      { kind: 'quicksand', x: 7.1, z: -2.9, r: 0.97, poly: [[8.07, -2.9], [8, -2.53], [7.79, -2.21], [7.47, -2], [7.1, -1.93], [6.73, -2], [6.41, -2.21], [6.2, -2.53], [6.13, -2.9], [6.2, -3.27], [6.41, -3.59], [6.73, -3.8], [7.1, -3.87], [7.47, -3.8], [7.79, -3.59], [8, -3.27]] },
      { kind: 'quicksand', x: 10.35, z: -4.2, r: 1.2, poly: [[11.55, -4.2], [11.46, -3.74], [11.2, -3.35], [10.81, -3.09], [10.35, -3], [9.89, -3.09], [9.5, -3.35], [9.24, -3.74], [9.15, -4.2], [9.24, -4.66], [9.5, -5.05], [9.89, -5.31], [10.35, -5.4], [10.81, -5.31], [11.2, -5.05], [11.46, -4.66]] },
      { kind: 'quicksand', x: 10.1, z: -1.85, r: 0.85, poly: [[10.95, -1.85], [10.89, -1.52], [10.7, -1.25], [10.43, -1.06], [10.1, -1], [9.77, -1.06], [9.5, -1.25], [9.31, -1.52], [9.25, -1.85], [9.31, -2.18], [9.5, -2.45], [9.77, -2.64], [10.1, -2.7], [10.43, -2.64], [10.7, -2.45], [10.89, -2.18]] },
      { kind: 'quicksand', x: 10.35, z: 0.5, r: 1.2, poly: [[11.55, 0.5], [11.46, 0.96], [11.2, 1.35], [10.81, 1.61], [10.35, 1.7], [9.89, 1.61], [9.5, 1.35], [9.24, 0.96], [9.15, 0.5], [9.24, 0.04], [9.5, -0.35], [9.89, -0.61], [10.35, -0.7], [10.81, -0.61], [11.2, -0.35], [11.46, 0.04]] },
      { kind: 'abyss', open: true, poly: [[-2.4, 0.3], [-10.85, 0.3], [-10.85, 2.4], [-2.4, 2.4]] },
      { kind: 'abyss', open: true, poly: [[-2.4, 4.4], [-10.85, 4.4], [-10.85, 8.3], [-2.4, 8.3], [-2.4, 6.4], [-3.9, 6.4], [-3.9, 5], [-2.4, 5]] },
    ],
    slopes: [
      { x: -6.825, z: -7.1, w: 3.15, d: 2.7, dir: [1, 0], base: 1.589, accel: 1.8 },
      { x: -2.925, z: -7.1, w: 3.35, d: 2.7, dir: [1, 0], base: 1.084, accel: 1.8 },
      { x: 2.65, z: -7.1, w: 6.5, d: 2.7, dir: [1, 0], base: 0, accel: 1.8 },
    ],
    movers: [
      { x: 6.6, z: 6.865, w: 0.8, d: 2.6, axis: 'z', range: 2.235, speed: 1.1, phase: 3.142 },
      { x: 4.2, z: 1.735, w: 0.8, d: 2.6, axis: 'z', range: 2.235, speed: 1.1, phase: 5.383 },
      { x: 1.8, z: 6.865, w: 0.8, d: 2.6, axis: 'z', range: 2.235, speed: 1.1, phase: 1.342 },
    ],
    portals: [{ a: [-3.6, 5.7], b: [-13, 9.5], r: 0.38, out: [0, -1], tube: true, exit: 4.71 }],
    spinners: [],
    bumpers: [],
    levels: [
      { h: 2.057, poly: [[-40, -30], [-8.4, -30], [-8.4, -3.5], [-40, -3.5]] },
      { h: 1.589, poly: [[-40, -30], [-4.6, -30], [-4.6, -3.5], [-40, -3.5]] },
      { h: 1.084, poly: [[-40, -30], [-0.6, -30], [-0.6, -3.5], [-40, -3.5]] },
    ],
    waypoints: [
      [-11.8, -7.1], [-8.7, -7.1], [-4.6, -6.35], [-0.6, -7.85], [3.4, -7.1], [8.8, -7.1], [16.5, -6.9], [16.3, -4.3],
      [15.7, -1.9], [16.7, 0.9], [16.4, 3.9], [8.6, 4.3], [-0.6, 3.4], [-10.9, 3.4],
    ],
  },
  // </tumba>
];

// Hoyos en juego, y sus posiciones en COURSE_SLOTS (lo que viaja en match.courses y guarda el servidor)
// COURSES son los de salida y hoyo fijos: sin La Ruleta, que tiene su propia tarjeta en Mapas
export const COURSES = COURSE_SLOTS.filter((c) => c && !c.rouletteTable);
// Hoyos que sortean las partidas: los primeros, hasta el primero marcado mapsOnly (esos van al final y solo salen en
// la pantalla Mapas)
const firstMapsOnly = COURSE_SLOTS.findIndex((c) => c?.mapsOnly);
export const MATCH_COURSE_COUNT = firstMapsOnly < 0 ? COURSE_SLOTS.length : firstMapsOnly;
export const MATCH_COURSE_IDS = [...Array(MATCH_COURSE_COUNT).keys()].filter((i) => COURSE_SLOTS[i]);

// ---------- desempate ----------
// Los empatados juegan un hoyo más en un mapa al azar. El mapa sale del id de la partida, así el móvil de cada
// jugador y el servidor eligen el mismo sin preguntarse.
// Los mapas que puede tocar el desempate, en el orden de MATCH_COURSE_IDS: lo que gira la ruleta.
export const TIEBREAK_POOL = MATCH_COURSE_IDS.map((i) => COURSE_SLOTS[i]);

export function tiebreakCourseId(matchId) {
  let h = 2166136261;
  // el id en minúsculas: el mismo uuid escrito en otra forma no puede dar otro mapa
  for (const c of String(matchId).toLowerCase()) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return MATCH_COURSE_IDS[((h ^ (h >>> 16)) >>> 0) % MATCH_COURSE_IDS.length];
}

// El resultado del desempate en un solo número (menor gana; es lo que guarda la columna tiebreak): menos golpes; a
// igualdad, quien emboca antes y, sin embocar, quien queda más cerca del hoyo.
const MISS = 500; // separa a quien no emboca de quien sí, con los mismos golpes
export function tiebreakScore({ strokes, sunk, sunkTick, distance }) {
  const rest = sunk ? Math.min(MISS - 1, (sunkTick ?? 0) / 120) : MISS + Math.min(MISS - 1, distance ?? MISS);
  return strokes * 1000 + Math.round(rest * 1e4) / 1e4;
}

/** Lo que hay dentro de un tiebreakScore: { strokes, sunk, seconds | distance }. Un valor menor de 1000 es el formato antiguo (distancia en metros, sin golpes): se lee como legacy. */
export function readTiebreak(score) {
  if (score === 0) return { strokes: 0, sunk: true, seconds: 0 }; // pleno en La Ruleta: 0 golpes
  if (score < 1000) return { strokes: 0, sunk: false, distance: score, legacy: true };
  const strokes = Math.floor(score / 1000), rest = score - strokes * 1000;
  return rest < MISS ? { strokes, sunk: true, seconds: rest } : { strokes, sunk: false, distance: rest - MISS };
}
