import { dcos, dsin } from './physics.js';

// Cada hoyo: contorno (polígono cerrado de paredes), paredes internas,
// setas, arena, aspas giratorias, aceleradores, bloques móviles, pendientes,
// montículos, loopings, molinos, portales y tubos (portales con salida
// dirigida). Solo se añaden hoyos al final: el servidor guarda el índice.
// Coordenadas en el plano del suelo (x, z); -z es "hacia delante".
// waypoints: puntos de paso que usan los rivales para rodear paredes.
// Un looping: la bola entra por un extremo (a lo largo de dir) y va por un
// carril que da una vuelta de radio radius mientras avanza len por el suelo.
// Si no llega con fuerza arriba, se cae y vuelve por donde ha entrado.
// Un molino: casa que cruza la pista con una puerta de ancho w (a lo largo de
// x) y aspas delante (del lado face) que tapan la puerta al pasar por abajo.
function windmill({ x, z, w = 0.9, depth = 1.4, face = 1, left, right, speed, blades = 4, phase = 0 }) {
  const back = z - face * depth, l = x - w / 2, r = x + w / 2;
  const walls = [
    [[left, z], [l, z]], [[r, z], [right, z]],
    [[l, z], [l, back]], [[r, z], [r, back]],
    [[left, back], [l, back]], [[r, back], [right, back]],
  ];
  return { windmill: { x, z, w, depth, face, left, right, speed, blades, phase, gateZ: z + face * 0.3 }, walls };
}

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

// El Abismo: dos agujeros de pared a pared; cada uno se salta desde su rampa
const ABYSS_RAMP_A = ramp({ x: -1.3, z: 7.2, w: 1.4 });
const ABYSS_RAMP_B = ramp({ x: 0, z: -5.4, w: 2 });
const band = (z0, z1) => ({ poly: [[-3, z0], [3, z0], [3, z1], [-3, z1]] });

const LOOP_A = { x: 0, z: 1, dir: [0, -1], len: 4.4, w: 1.6, radius: 0.8 };
const LOOP_B1 = { x: -3.6, z: 3, dir: [0, -1], len: 4.4, w: 1.6, radius: 0.8 };
// el carril de entrada (a la derecha según dir) queda en línea con el acelerador (z = -7.8)
const LOOP_B2 = { x: -0.2, z: -8.16, dir: [1, 0], len: 4.4, w: 2, radius: 0.8 };
const MILL_N1 = windmill({ x: -1.2, z: 2.6, w: 1, left: -2.6, right: 2.6, speed: 1.2, blades: 3 });
const MILL_N2 = windmill({ x: 1.2, z: -4, w: 1, left: -2.6, right: 2.6, speed: -1.3, blades: 3, phase: 0.7 });
const MILL_PRADO = windmill({ x: 0, z: 0.8, w: 1.1, depth: 1.6, left: -1.6, right: 1.6, speed: 1.2 });
const LOOP_PRADO = { x: 2.4, z: -6.6, dir: [0, -1], len: 4.4, w: 1.6, radius: 0.8 };
// Cyberpunk2078: looping grande (radio 1,2) con la boca de entrada en z 0,6. El carril de entrada (x + LOOP_LANE = -1) queda en línea con el acelerador.
const LOOP_CYBER = { x: -1.36, z: -0.3, dir: [0, -1], len: 4.4, w: 2.6, radius: 1.2 };
const MILL_CYBER = windmill({ x: 2.2, z: -5.0, w: 1.0, depth: 1.4, left: 0.4, right: 4.0, speed: 1.2, blades: 3 });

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

// La Selva Esmeralda: cuatro terrazas de selva en zigzag (se baja por la
// derecha, por la izquierda y otra vez por la derecha) con el hoyo abajo a la
// izquierda. Dos maneras de empezar:
// - el camino seguro: por el paso de la derecha y el puente de troncos del río
//   (x 5,2..6,8), que hay que cruzar recto;
// - el atajo: la rampa de la liana, justo delante de la salida, salta el primer
//   muro y el río. Floja no despega o rebota en el muro; a medias (60-75 %)
//   cae al agua y vuelve al sitio del golpe; fuerte cruza (frena con maxV, así
//   que nunca pasa del segundo muro).
// En la tercera terraza unas ruinas obligan a subir antes de bajar por la
// derecha; abajo, la charca tapa el hoyo: se entra por debajo de ella.
// Jugando perfecto: 4 golpes por el atajo y 5 por el puente
// (scripts/route-planner.mjs, y con --no-ramp 0). Rivales: unos 7-8.
// El modelo de Blender (model) solo se ve: la física sigue siendo esta.
const SELVA_LIANA = ramp({ x: -2.2, z: 11.3, w: 1.6, d: 1.5, maxV: 6.7 });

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

// La Galaxia Arcoíris: un mapa estelar en S. Seis islas de silueta distinta (puerto en T, asteroides, prisma, anillo
// planetario, rombo de gravedad y supernova) unidas por puentes de arcoíris que se ruedan. Cinco atajos: el salto por
// el aro de luz, el salto de los asteroides al prisma, el rayo rojo sin barandilla, el looping que atraviesa el
// planeta y entra en un agujero de luz, y el chorro del pozo hasta el agujero de luz de la corona. Los puntos salen
// de unir las formas (islas y puentes) y van escritos como números fijos: el servidor repite la física con ellos.
const GALAXIA_OUTLINE = [
  [-1.02, -20.08], [-4.1, -18.72], [-7.74, -22.36], [-13.76, -16.34], [-11.1, -14.06], [-13.56, -11.29], [-13.92, -10.47], [-14.35, -6.17],
  [-13.19, -2.26], [-12.81, 2.31], [-12.28, 3.24], [-7.96, 6], [-2.15, 7.05], [3.44, 6.94], [3.44, 10.84], [8.43, 10.84],
  [8.43, 7.31], [8.72, 7.31], [9.14, 9.7], [9.84, 10.67], [11.4, 11.51], [11.48, 12.8], [9.78, 14.22], [9.35, 13.68],
  [7.76, 12.91], [6, 12.91], [4.41, 13.68], [4.12, 14.04], [1.63, 11.23], [-1.81, 9.08], [-2.93, 8.9], [-8.09, 10.19],
  [-9.16, 11.26], [-10.32, 15.48], [-10.45, 16.42], [-10.32, 18.49], [-13.76, 18.49], [-13.76, 24.08], [-6.02, 24.08], [-6.02, 22.7],
  [0.86, 22.7], [0.86, 21.86], [1.46, 22.46], [3.01, 22.88], [4.56, 22.46], [5.69, 21.33], [5.88, 20.63], [7.45, 20.63],
  [7.8, 21.73], [9.09, 22.66], [10.69, 22.66], [11.98, 21.73], [12.47, 20.21], [11.98, 18.69], [10.62, 17.71], [10.8, 16.95],
  [13.78, 14.48], [14.27, 13.33], [14.1, 10.58], [13.38, 9.45], [11.73, 8.56], [11.51, 7.31], [12.9, 7.31], [8.17, -0.43],
  [8.03, -0.2], [7.39, -5.33], [6.81, -6.29], [2.51, -9.3], [1.71, -9.55], [0.92, -9.29], [-2.09, -7.14], [-3.2, -5.56],
  [-3.52, -6.12], [-4.99, -7.35], [-6.78, -8], [-8.7, -8], [-10.49, -7.35], [-11.37, -6.61], [-11.06, -9.7], [-8.88, -12.16],
  [-7.74, -11.18], [-1.72, -16.34], [1.61, -17.83], [3.56, -15.17], [6.9, -14.1], [10.24, -15.2], [12.29, -18.05], [12.27, -21.56],
  [10.2, -24.39], [6.86, -25.46], [3.52, -24.36], [1.47, -21.51], [1.48, -20.85],
];
// huecos cerrados entre puentes: barandilla alrededor (salvo donde un foso la quita)
export const GALAXIA_HOLES = [
  [[2.49, 4.64], [-2.04, 4.64], [-7.28, 3.68], [-8.53, 2.84], [-6.78, 2.84], [-4.99, 2.19], [-3.52, 0.96], [-2.85, -0.21], [1.19, 2.13], [5.51, 3.93], [5.32, 4.23]],
  [[4.73, -4.38], [5.39, 0.9], [2.33, -0.37], [-1.72, -2.74], [-0.27, -5.06], [1.73, -6.48]],
  [[-7.74, 17.09], [-6.53, 12.82], [-2.83, 11.89], [-0.11, 13.59], [2.62, 16.79], [1.46, 17.1], [0.33, 18.23], [-0.09, 19.78], [0.05, 20.3], [-6.02, 20.3], [-6.02, 18.49], [-7.74, 18.49]],
];
// el salto del puerto (por el aro de luz) y el de los asteroides al prisma
const GALAXIA_SALTO = ramp({ x: -7.22, z: 21.5, w: 1.4, d: 1.8, dir: [1, 0], maxV: 8 });
const GALAXIA_ASTRO = ramp({ x: 5.4, z: 14.7, w: 1.9, d: 1.4, dir: [0, -1], maxV: 10 });
// el looping que atraviesa el planeta
const GALAXIA_LOOP = { x: -7.74, z: -2.58, dir: [-1, 0], len: 4.4, w: 1.6, radius: 0.85 };
// el aro de luz del salto (plano x -4,6; centro z 21,5 a 0,98 de alto; 2,2 de ancho y 1,96 de alto): tubos 3D que la
// bola choca en el aire
const GALAXIA_ARO = [[1.11, 0], [0.96, 0.49], [0.56, 0.85], [0, 0.98], [-0.56, 0.85], [-0.96, 0.49], [-1.1, 0], [-0.96, -0.49], [-0.56, -0.85], [0, -0.98], [0.56, -0.85], [0.96, -0.49]];
const GALAXIA_RODS = GALAXIA_ARO.map((p, i) => {
  const q = GALAXIA_ARO[(i + 1) % GALAXIA_ARO.length];
  const at = ([u, v]) => [-4.6, Math.round((21.5 + u) * 100) / 100, Math.round((0.98 + v) * 100) / 100];
  return { a: at(p), b: at(q), r: 0.07 };
});
// Los arcos se calculan con dsin/dcos (deterministas) y se redondean a cm: la física da lo mismo en el navegador y en
// el servidor. Muros redondos: las curvas, los extremos y las rocas del camino son polígonos de muchos lados.
const r2 = (v) => Math.round(v * 100) / 100;
/** Puntos de un arco de centro (cx, cz) y radio r, de a0 a a1 grados (sin el primero), en n tramos. */
const arc = (cx, cz, r, a0, a1, n) => {
  const pts = [];
  for (let i = 1; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    pts.push([r2(cx + r * dcos(a)), r2(cz + r * dsin(a))]);
  }
  return pts;
};
/** Muro redondo cerrado (una roca o un pilar): n lados alrededor de (cx, cz). */
const roundWall = (cx, cz, r, n = 8) => polyline([[r2(cx + r), cz], ...arc(cx, cz, r, 0, 360, n)]);
// La Ruta de las Cascadas: bajar una montaña siguiendo un río, del manantial al templo (-z). Seis zonas con forma propia
// y una decisión en cada una:
// 1. Manantial (cumbre redonda): paso oeste hacia el puente de piedra, o la lengua de hielo del este.
// 2. Barranco en diagonal: puente de piedra quebrado (seguro), colgante estrecho o salto a una balsa.
// 3. Cornisa: escalera en zigzag (segura), cueva tras la cascada (tobogán) o la Gran Caída.
// 4. Meandro: vado al oeste, puente al este o la puerta del molino.
// 5. Poza: rodeo por el islote (con un tronco que va y viene) o troncos en codo.
// 6. Templo: foso en anillo con dos pasos; el hoyo, en el islote, sobre un embudo.
// El agua del río y del barranco es lava con water: true (se vuelve al sitio del golpe). El suelo, los muros, el agua y
// el decorado los dibuja el modelo de Blender (01-TOOLS/blender/ruta); las alturas (levels) solo se ven.
/** Arco como arc, pero con el primer punto. */
const rutaArc = (cx, cz, r, a0, a1, n) => [[r2(cx + r * dcos((a0 * Math.PI) / 180)), r2(cz + r * dsin((a0 * Math.PI) / 180))], ...arc(cx, cz, r, a0, a1, n)];
const rutaCirculo = (cx, cz, r, n = 10) => rutaArc(cx, cz, r, 0, 360, n).slice(1);
/** Trozos de cauce: un rectángulo de medio ancho hw por cada tramo de la línea (con 0,3 m de solape). */
const rutaCauce = (pts, hw) => pts.slice(1).map((b, i) => {
  const a = pts[i], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.sqrt(dx * dx + dz * dz);
  const nx = (-dz / l) * hw, nz = (dx / l) * hw, ex = (dx / l) * 0.3, ez = (dz / l) * 0.3;
  return { poly: [[r2(a[0] - ex + nx), r2(a[1] - ez + nz)], [r2(b[0] + ex + nx), r2(b[1] + ez + nz)], [r2(b[0] + ex - nx), r2(b[1] + ez - nz)], [r2(a[0] - ex - nx), r2(a[1] - ez - nz)]], water: true };
});
const rutaAgua = (poly) => ({ poly, water: true });
// barranco: franja en diagonal entre rutaNorte(x) y rutaSur(x)
const rutaNorte = (x) => r2(17.6 + 0.22 * x), rutaSur = (x) => r2(10.8 + 0.22 * x);
const RUTA_HW_COLGANTE = 0.36; // medio ancho del puente colgante
// río del meandro, en diagonal
const rutaRio = (x0, x1, hw = 0.6) => rutaAgua([[x0, r2(-9.6 + 0.22 * x0 + hw)], [x1, r2(-9.6 + 0.22 * x1 + hw)], [x1, r2(-9.6 + 0.22 * x1 - hw)], [x0, r2(-9.6 + 0.22 * x0 - hw)]]);
const RUTA_SALTO = ramp({ x: 5.2, z: 20.4, w: 1.4, d: 1.6, maxV: 11 });
const RUTA_CAIDA = ramp({ x: 7.4, z: 3.9, w: 1.4, d: 1.6, maxV: 9 });
const RUTA_MOLINO = windmill({ x: 0, z: -8.4, w: 1.1, depth: 2.4, left: -0.8, right: 0.8, speed: 1.3 });
const RUTA_CUP = [0.5, -34.2];
// foso del templo: sectores de anillo (radios 2,1 a 3,5) entre dos ángulos
const rutaFoso = (a0, a1) => rutaAgua([...rutaArc(RUTA_CUP[0], RUTA_CUP[1], 2.1, a0, a1, 6), ...rutaArc(RUTA_CUP[0], RUTA_CUP[1], 3.5, a1, a0, 6)]);
// la mancha de agua del centro de la poza: entre los troncos del este y el rodeo del oeste
const RUTA_ISLOTE = [[-0.5, -20.4], [0.5, -22.8], [-0.4, -25.8], [-1, -25.8], [-1.8, -22.8], [-1.2, -20.4]];
// pretiles: los caminos seguros llevan barandilla (la bola no cae al agua); los atajos, no
const rutaLinea = (pts) => polyline(pts.map(([x, z]) => [r2(x), r2(z)]));
const rutaLabio = (f, x0, x1) => [[x0, f(x0)], [x1, f(x1)]];
const RUTA_PRETILES = [
  // labios del barranco (libres ante el colgante y ante la rampa del salto)
  ...rutaLinea(rutaLabio(rutaNorte, -12.5, -8.2)), ...rutaLinea(rutaLabio(rutaNorte, -5.6, -1.25)),
  ...rutaLinea(rutaLabio(rutaNorte, 0.05, 4.3)), ...rutaLinea(rutaLabio(rutaNorte, 6.2, 11.5)),
  ...rutaLinea(rutaLabio(rutaSur, -12.5, -8.6)), ...rutaLinea(rutaLabio(rutaSur, -6, -3.05)), ...rutaLinea(rutaLabio(rutaSur, -1.75, 2)),
  // la grieta de la cornisa
  ...rutaLinea([[-8.5, 0.9], [-3.2, 0.9]]), ...rutaLinea([[-3.2, 0.9], [-5, 5.5], [-8.5, 5.5]]), ...rutaLinea([[-8.5, 5.5], [-8.5, 0.9]]),
  // orillas del río del este, en la cornisa y el meandro
  ...rutaLinea([[10.3, 8], [8.75, 8], [8.75, -1]]),
  // vado y puente del meandro
  ...rutaLinea([[-9, -11], [-9, -12.2]]), ...rutaLinea([[-6, -10.3], [-6, -11.5]]),
  ...rutaLinea([[4.8, -7.9], [4.8, -9.1]]), ...rutaLinea([[8.8, -7.1], [8.8, -8.3]]),
  // el rodeo de la poza, por las dos orillas
  ...rutaLinea([[-4.6, -17.3], [-7, -22.6], [-3.8, -28.6]]), ...rutaLinea([RUTA_ISLOTE[3], RUTA_ISLOTE[4], RUTA_ISLOTE[5]]),
];
const RUTA_OUTLINE = [
  ...rutaArc(-1, 29, 7.2, -35, 215, 14),
  [-7.6, 22.5], [-11.5, 19], [-12, 11], [-11.5, 7.5], [-12.5, 5], [-12.5, -4], [-11.5, -6],
  ...rutaArc(-1, -9.5, 11.2, 185, 218, 4),
  ...rutaArc(-0.5, -22.5, 7.8, 112, 252, 9),
  [-3, -30.5], ...rutaArc(0.5, -33.8, 7, 160, 380, 14), [3.6, -30.2],
  ...rutaArc(-0.5, -22.5, 7.8, -70, 68, 9),
  [4, -15.5], [8.5, -13.5], [11.5, -11], [11.5, 3], [11, 7], [9.5, 8.5], [10.8, 11], [10.8, 21], [6, 22.5],
];
// alturas (solo se ven): la cumbre a 2,2 m, el barranco y la cornisa a 1,4 m, y del cantil para abajo, 0. Los escalones de
// piedra son niveles pequeños; el primero que contiene el punto manda
const rutaCaja = (x0, z0, x1, z1, h) => ({ poly: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], h });
const RUTA_LEVELS = [
  // nicho de la cueva (dentro de la roca, a la altura de la cornisa)
  { poly: [[-3.4, -1], [-2.6, -2.6], [-0.8, -2.6], [0, -1]], h: 1.4 },
  // escalera de piedra, de 1,4 m a 0
  rutaCaja(-14, 3, -9.6, 7, 1.4), rutaCaja(-14, 1.6, -9.6, 3, 1.15), rutaCaja(-14, 0.2, -9.6, 1.6, 0.9),
  rutaCaja(-14, -1.2, -9.6, 0.2, 0.68), rutaCaja(-14, -2.6, -9.6, -1.2, 0.45), rutaCaja(-14, -4, -9.6, -2.6, 0.22),
  rutaCaja(-14, 25, 14, 40, 2.2), rutaCaja(-14, 24, 14, 25, 1.93), rutaCaja(-14, 23, 14, 24, 1.66),
  rutaCaja(-14, -1, 14, 23, 1.4),
];

export const COURSES = [
  {
    name: 'Zigzag',
    par: 4,
    theme: 'sunset',
    aimYaw: 0.73,
    tee: [-2, 8.5],
    cup: [2, -8.5],
    outline: [[-3.5, 10], [3.5, 10], [3.5, -10], [-3.5, -10]],
    walls: [
      [[-3.5, 3.5], [1.6, 3.5]],
      [[-1.6, -3.5], [3.5, -3.5]],
    ],
    bumpers: [{ x: -2.4, z: -7, r: 0.35 }],
    sand: [{ x: 2.3, z: 6.6, w: 2, d: 2 }, { x: 0.2, z: -8.6, w: 1.6, d: 1.4 }],
    spinners: [{ x: 0, z: 0, len: 2.6, speed: 1.4 }],
    waypoints: [[2.5, 3.5], [-2.5, -3.5], [-2, -6]],
  },
  {
    name: 'Turbo',
    par: 4,
    theme: 'snow',
    aimYaw: 0.69,
    tee: [-1.2, 9.6],
    cup: [1.3, -10],
    outline: [[-2.6, 11.5], [2.6, 11.5], [2.6, -11.5], [-2.6, -11.5]],
    walls: [
      [[-2.6, 4.5], [0.9, 4.5]],
      [[-0.9, -3.5], [2.6, -3.5]],
    ],
    bumpers: [{ x: -1.6, z: 0.5, r: 0.35 }, { x: 0.2, z: -7.5, r: 0.4 }],
    sand: [{ x: -1.5, z: -8.8, w: 2, d: 2.2 }, { x: 1.4, z: 1, w: 1.4, d: 1.6 }],
    spinners: [],
    boosts: [
      { x: 1.75, z: 6.2, w: 1, d: 1.6, dir: [0, -1], speed: 9 },
      { x: -1.75, z: -1.5, w: 1, d: 1.6, dir: [0, -1], speed: 9 },
    ],
    waypoints: [[1.75, 4.5], [-1.75, -3.5], [1.4, -6]],
  },
  {
    name: 'Bloques',
    par: 3,
    theme: 'canyon',
    tee: [0, 9],
    cup: [0, -8.8],
    outline: [[-3, 10.5], [3, 10.5], [3, -10.5], [-3, -10.5]],
    walls: [
      [[-3, -5.8], [-1.1, -5.8]],
      [[1.1, -5.8], [3, -5.8]],
    ],
    bumpers: [{ x: -1.6, z: 5, r: 0.35 }, { x: 1.6, z: 5, r: 0.35 }],
    sand: [{ x: 0, z: 0.2, w: 2.4, d: 1.4 }, { x: -1.9, z: -8.6, w: 1.6, d: 1.6 }],
    spinners: [],
    movers: [
      { x: 0, z: 2.8, w: 1.8, d: 0.5, axis: 'x', range: 1.9, speed: 1.3 },
      { x: 0, z: -2.4, w: 1.8, d: 0.5, axis: 'x', range: 1.9, speed: 1.7, phase: Math.PI },
      { x: 0, z: -5.8, w: 0.6, d: 0.6, axis: 'x', range: 0.5, speed: 2 },
    ],
    waypoints: [[0, -4]],
  },
  {
    name: 'El Portal',
    tip: 'Entra en el portal morado para salir al otro lado',
    par: 3,
    theme: 'meadow',
    tee: [-1.6, 8.2],
    cup: [1.6, -7.4],
    outline: [[-3.2, 9.8], [3.2, 9.8], [3.2, -9.8], [-3.2, -9.8]],
    walls: [[[-3.2, 0], [3.2, 0]]],
    bumpers: [{ x: 0.2, z: -6, r: 0.4 }, { x: -1.8, z: 4.6, r: 0.35 }],
    sand: [{ x: -1.7, z: -8.2, w: 2.2, d: 1.8 }, { x: -2, z: 1.6, w: 1.8, d: 1.6 }],
    spinners: [],
    portals: [{ a: [1.8, 2.6], b: [-1.8, -2.2], r: 0.42 }],
    waypoints: [[1.8, 2.6]],
  },
  {
    name: 'Molinos',
    tip: 'Espera el hueco entre las aspas',
    par: 3,
    theme: 'gardenNight',
    tee: [0, 9.2],
    cup: [0, -9],
    outline: [[-2.8, 10.6], [2.8, 10.6], [2.8, -10.6], [-2.8, -10.6]],
    walls: [],
    bumpers: [{ x: -2, z: 0, r: 0.35 }, { x: 2, z: 0, r: 0.35 }, { x: 0, z: -6.4, r: 0.3 }],
    sand: [{ x: -1.6, z: -8.4, w: 1.6, d: 1.4 }, { x: 1.7, z: 6.6, w: 1.4, d: 1.6 }],
    spinners: [
      { x: 0, z: 3.4, len: 3, speed: 1.3 },
      { x: 0, z: -3.4, len: 3, speed: -1.7 },
    ],
    waypoints: [],
  },
  {
    name: 'La Herradura',
    tip: 'Usa el acelerador y sube la cuesta del final',
    par: 4,
    theme: 'beachNight',
    aimYaw: 0,
    tee: [-2.5, 8.6],
    cup: [2.5, 8],
    outline: [[-4, 10], [-1, 10], [-1, -3.6], [1, -3.6], [1, 10], [4, 10], [4, -10], [-4, -10]],
    walls: [],
    bumpers: [{ x: -3.2, z: -8.6, r: 0.35 }, { x: 3.2, z: -8.6, r: 0.35 }],
    sand: [{ x: 3.25, z: -1, w: 1.3, d: 2.4 }, { x: -3.3, z: 5.4, w: 1.2, d: 2 }],
    spinners: [{ x: 0, z: -7, len: 2.4, speed: 1.2 }],
    boosts: [{ x: -2.5, z: 2.5, w: 1, d: 1.6, dir: [0, -1], speed: 9 }],
    slopes: [{ x: 2.5, z: 3.6, w: 3, d: 2.4, dir: [0, -1], accel: 2.6 }],
    waypoints: [[-2.5, -6.8], [2.5, -6.8]],
  },
  {
    name: 'Looping Neón',
    tip: 'Dale fuerte para completar el looping',
    par: 2,
    theme: 'neon',
    tee: [0, 8.4],
    cup: [0.6, -7.4],
    outline: [[-1.6, 10], [1.6, 10], [1.6, 4.2], [0.8, 3.6], [0.8, -1.6], [2, -2.4], [2, -10], [-2, -10], [-2, -2.4], [-0.8, -1.6], [-0.8, 3.6], [-1.6, 4.2]],
    walls: [],
    bumpers: [{ x: -0.8, z: -4.6, r: 0.35 }, { x: 1.1, z: -5.2, r: 0.3 }],
    sand: [{ x: -1.1, z: -8.7, w: 1.6, d: 1.4 }],
    spinners: [],
    loops: [LOOP_A],
    waypoints: [[0.36, 3.6], [0.36, -2.8]],
  },
  {
    name: 'Doble Looping',
    tip: 'Pasa el primer looping: el acelerador te lanza al segundo',
    par: 3,
    theme: 'neonPink',
    tee: [-3.24, 8.6],
    cup: [4.6, -6],
    outline: [[-4.4, 10], [-2.8, 10], [-2.8, -7], [2.4, -7], [2.4, -4.6], [5.8, -4.6], [5.8, -10.6], [2.4, -10.6], [2.4, -9], [-4.4, -9]],
    walls: [],
    bumpers: [{ x: 4.2, z: -7.8, r: 0.35 }, { x: 5, z: -9.6, r: 0.3 }],
    sand: [{ x: 3.4, z: -9.9, w: 1.6, d: 1.2 }],
    spinners: [],
    boosts: [{ x: -3.6, z: -7.8, w: 1.4, d: 1.4, dir: [1, 0], speed: 9 }],
    loops: [LOOP_B1, LOOP_B2],
    waypoints: [[-3.24, 5], [-3.6, -7.8], [-2, -7.8], [3.4, -7.8], [3.2, -6.2]],
  },
  {
    name: 'Tubos Neón',
    tip: 'Mete la bola en un tubo para cruzar el muro',
    par: 3,
    theme: 'neonPink',
    tee: [0, 8.5],
    cup: [1.6, -7.2],
    outline: [[-3, 10], [3, 10], [3, -10], [-3, -10]],
    walls: [[[-3, 0], [3, 0]]],
    bumpers: [{ x: 1.6, z: -4.6, r: 0.4 }, { x: -0.2, z: -6.4, r: 0.35 }, { x: 0, z: 5.2, r: 0.4 }],
    sand: [{ x: -1.7, z: -7.9, w: 2, d: 1.8 }, { x: 2.2, z: -9, w: 1.4, d: 1.4 }],
    spinners: [],
    portals: [
      { a: [-1.8, 2.6], b: [1.8, -1.8], r: 0.42, out: [0, -1], tube: true },
      { a: [1.8, 2.6], b: [-1.8, -1.8], r: 0.42, out: [0, -1], tube: true },
    ],
    waypoints: [[-1.8, 2.6], [0.4, -4.6]],
  },
  {
    name: 'Molinos de Noche',
    tip: 'Dos molinos: busca el ritmo de cada uno',
    par: 4,
    theme: 'night',
    tee: [-1.2, 9],
    cup: [-0.6, -8.6],
    outline: [[-2.6, 10.4], [2.6, 10.4], [2.6, -10.4], [-2.6, -10.4]],
    walls: [...MILL_N1.walls, ...MILL_N2.walls],
    bumpers: [{ x: 1.2, z: 6, r: 0.4 }, { x: -1.6, z: -1.2, r: 0.35 }, { x: -1.6, z: -6.8, r: 0.3 }],
    sand: [{ x: 1.4, z: -9.2, w: 1.8, d: 1.4 }],
    spinners: [],
    windmills: [MILL_N1.windmill, MILL_N2.windmill],
    waypoints: [[-1.2, 0.4], [1.2, -0.8], [1.2, -6.4]],
  },
  {
    name: 'Las Tuberías',
    tip: 'Por el pasadizo o por la tubería: tú eliges',
    par: 3,
    theme: 'beach',
    tee: [0, 8.6],
    cup: [-1, -7.6],
    outline: [[-3, 10], [3, 10], [3, -10], [-3, -10]],
    walls: [[[-2.1, 1.2], [-2.1, -1.2]], [[-2.1, 0], [3, 0]]],
    bumpers: [{ x: 0.4, z: -4.6, r: 0.4 }, { x: -2.2, z: -6.4, r: 0.3 }],
    sand: [{ x: 1.6, z: -8.2, w: 2, d: 1.8 }],
    spinners: [{ x: 0.8, z: 5.2, len: 2.2, speed: 1.2 }],
    portals: [{ a: [1.8, 2.4], b: [2.2, -2.4], r: 0.42, out: [-1, 0], tube: true }],
    tunnels: [{ x: -2.55, z: 0, w: 0.9, d: 2.4 }],
    waypoints: [[-2.55, 2.2], [-2.55, -2.2]],
  },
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
  {
    name: 'El Molino del Prado',
    tip: 'Cruza la puerta del molino o arriésgate por el carril del looping',
    par: 5,
    theme: 'meadowDay',
    tee: [0, 11.5],
    cup: [0, -11.6],
    // salida estrecha, ensanche con arena y setas, carriles a los lados del
    // molino, zona alta con montículo y pasillo hasta el green
    outline: [
      [-1.4, 13], [-1.4, 9], [-3.2, 7], [-3.2, -10.2],
      [-0.75, -10.2], [-0.75, -10.7], [-1.55, -11.3], [-1.55, -12.2], [-0.75, -12.9],
      [0.75, -12.9], [1.55, -12.2], [1.55, -11.3], [0.75, -10.7], [0.75, -10.2],
      [3.2, -10.2], [3.2, 6.5], [1.4, 9], [1.4, 13],
    ],
    grounded: true,
    // paredes del molino y las que separan los carriles laterales de la zona central
    walls: [...MILL_PRADO.walls, [[-1.6, 0.8], [-1.6, -5]], [[1.6, 0.8], [1.6, -9]]],
    bumpers: [{ x: -1, z: 3.8, r: 0.4 }, { x: 1.15, z: 5.6, r: 0.4 }],
    sand: [{ x: -2.35, z: 4, w: 1.5, d: 4 }],
    // aspas pegadas a la pared derecha del carril: hay que subir por la izquierda
    spinners: [{ x: 3, z: -1.6, len: 1.1, speed: 1.5 }, { x: 3, z: -3, len: 1.1, speed: -1.9 }],
    boosts: [{ x: 2.4, z: 3.4, w: 1, d: 2.4, dir: [0, -1], speed: 9 }],
    movers: [{ x: -2.4, z: -2.6, w: 0.6, d: 0.5, axis: 'x', range: 0.4, speed: 1.6 }],
    // montículo suave al centro-izquierda: con poca fuerza desvía, con fuerza se sube
    mounds: [{ x: -0.9, z: -7, top: 0.4, base: 1, accel: 5, tint: 0xdcffb0 }],
    loops: [LOOP_PRADO],
    windmills: [MILL_PRADO.windmill],
    // al salir del looping, el portal deja la bola frente al pasillo del green
    portals: [{ a: [2.4, -9.6], b: [0, -8.3], r: 0.42 }],
    waypoints: [[0, 2.6], [0, -2.4], [0.6, -8]], // delante de la puerta, detrás y la zona alta
  },
  {
    name: 'El Abismo',
    tip: 'Salta los agujeros con las rampas: si caes, vuelves a tirar desde donde estabas',
    par: 4,
    theme: 'volcano',
    tee: [-1.3, 11.6],
    cup: [-0.8, -15],
    outline: [[-3, 13.2], [3, 13.2], [3, -17.4], [-3, -17.4]],
    walls: [...ABYSS_RAMP_A.walls, ...ABYSS_RAMP_B.walls],
    bumpers: [{ x: 1.4, z: -13, r: 0.35 }],
    sand: [],
    spinners: [],
    ramps: [ABYSS_RAMP_A.ramp, ABYSS_RAMP_B.ramp],
    // de pared a pared: sin rampa no se puede pasar
    pits: [band(6.4, 3.8), band(-6.2, -9)],
    waypoints: [[-1.3, 9.6], [-1.3, 0.6], [0, -2.6], [0.8, -11.4]],
  },
  {
    name: 'Cyberpunk2078',
    tip: 'Ruta A: el portal te deja en el acelerador y el looping te lanza a la cup. Ruta B: rodea por la derecha entre el bloque y el molino',
    par: 4,
    theme: 'cyber2078',
    tee: [-1.0, 8.6],
    cup: [2.4, -8.4],
    outline: [[-4, 10], [4, 10], [4, -10], [-4, -10]],
    walls: [
      // W1 y W2 (en L) separan la bolsa del looping del tee. Los muros de la bolsa se quitaron por orden de la persona (spec, enmienda 2026-10-30)
      [[-4, 4.2], [0.4, 4.2]],
      [[0.4, 4.2], [0.4, 0.6]],
      ...MILL_CYBER.walls,
    ],
    bumpers: [{ x: 3.2, z: 2.6, r: 0.4 }, { x: 1.2, z: -0.8, r: 0.4 }],
    sand: [{ x: -0.6, z: -8.1, w: 1.8, d: 3.0 }],
    spinners: [],
    movers: [{ x: 2.2, z: 1.2, w: 1.2, d: 0.6, axis: 'x', range: 1.0, speed: 1.2 }],
    windmills: [MILL_CYBER.windmill],
    boosts: [{ x: -1.0, z: 1.5, w: 0.6, d: 1.4, dir: [0, -1], speed: 11 }],
    loops: [LOOP_CYBER],
    // el único acceso al looping: la entrada por la boca sin portal es rara (ver test)
    portals: [{ a: [-1.0, 5.6], b: [-1.0, 3.0], r: 0.42 }],
    waypoints: [[-1.0, 5.6], [2.4, 3.2], [2.2, 0.2], [1.0, -3.6], [2.2, -4.0]],
  },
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
  {
    name: 'La Selva Esmeralda',
    tip: 'Baja las terrazas en zigzag. Atajo: salta el muro y el río con la rampa de la liana, ¡con fuerza o al agua! Si no, cruza por el puente de la derecha',
    par: 6,
    maxStrokes: 12,
    theme: 'jungle',
    // el glb pone solo el césped del campo (capa 'floor': los laterales y orillas del agua siguen siendo del motor) y
    // las estructuras; muros, rampa, arena, agua, terreno y decorado son los del motor. zones: huellas de las estructuras (templo, arco, columnas, cabezas, bloques) en el
    // mismo orden que 01-TOOLS/blender/selva/zones.json, que las genera: sin decorado dentro y, con flat, terreno
    // allanado para que asienten. Solo visual
    model: {
      url: '/models/selva-blender.glb',
      hide: ['floor'],
      // puente de madera arqueado (nodo vis_bridge) sobre el paso seco del río: solo visual, la física sigue plana.
      // La bola se dibuja sobre su tablero, y = h·sin(π·t) de z0 a z1 (courseModelRules.js, bridgeHeight)
      bridges: [{ x0: 5.2, x1: 6.8, z0: 6.1, z1: 9.0, h: 0.25, axis: 'z' }],
      zones: [
        { poly: [[-1.55, -23.25], [8.0, -20.29], [11.25, -30.8], [1.7, -33.75]], flat: true },
        { poly: [[-4.99, -22.01], [-0.54, -23.15], [-1.01, -24.99], [-5.46, -23.85]], flat: true },
        { x: -6.5, z: -24.0, r: 0.95, flat: true },
        { x: 11.0, z: -24.5, r: 0.95, flat: true },
        { x: 11.0, z: -21.0, r: 0.95, flat: true },
        { x: -11.5, z: -20.5, r: 0.95, flat: true },
        { poly: [[-12.86, -2.84], [-12.86, -5.16], [-15.05, -5.16], [-15.05, -2.84]], flat: true },
        { poly: [[11.66, 3.84], [11.66, 6.16], [13.85, 6.16], [13.85, 3.84]], flat: true },
        { x: -16.86, z: 8.65, r: 1.06 },
        { x: -11.09, z: 18.04, r: 0.88 },
        { x: 12.92, z: 14.62, r: 1.06 },
        { x: 11.09, z: -6.3, r: 0.88 },
        { x: 8.64, z: 23.84, r: 1.1 },
        { x: 5.38, z: 23.96, r: 0.95 },
        { x: -10.77, z: -10.15, r: 0.89 },
        { x: -13.54, z: -13.26, r: 1.14 },
        { x: -12.03, z: -17.47, r: 0.84 },
        { x: -14.73, z: -1.23, r: 0.97 },
        { x: -7.58, z: -20.24, r: 0.92 },
        { x: -11.5, z: -2.09, r: 0.84 },
      ],
    },
    tee: [-2.2, 15.2],
    cup: [-5.2, -14.2],
    outline: [[-6.6, 17], [6.6, 17], [8, 15.6], [8, -15.6], [6.6, -17], [-6.6, -17], [-8, -15.6], [-8, 15.6]],
    walls: [
      // las terrazas: se baja por la derecha, por la izquierda y por la derecha
      // (sobresalen 0,1 m del contorno: así route-planner no cuela el camino por la esquina)
      [[-8.1, 9.4], [3.6, 9.4]],
      [[-3.6, -0.1], [8.1, -0.1]],
      [[-8.1, -9.1], [3.6, -9.1]],
      // las ruinas de la tercera terraza: obligan a subir antes de bajar por la derecha
      [[0.2, -9.1], [0.2, -3.4]],
      ...SELVA_LIANA.walls,
    ],
    bumpers: [
      { x: 0.6, z: 11, r: 0.38 },
      { x: 2.2, z: 2.2, r: 0.36 },
      { x: -3.4, z: -6, r: 0.36 },
      { x: 3.4, z: -15, r: 0.34 },
    ],
    sand: [
      { x: 5.9, z: 15.3, w: 2.4, d: 2.2 },
      { x: -6.8, z: -2.7, w: 2.2, d: 1.6 },
      { x: -7.25, z: -14.2, w: 1.3, d: 2.4 },
    ],
    spinners: [{ x: 5.8, z: -4.8, len: 2.4, speed: 1.3 }],
    movers: [{ x: -1, z: 1.8, w: 0.6, d: 0.6, axis: 'x', range: 1.6, speed: 1.1 }],
    ramps: [SELVA_LIANA.ramp],
    lava: [
      // el río de la segunda terraza: cruza de lado a lado bajo el primer muro;
      // por la derecha se pasa por el puente de troncos (x 5,2..6,8)
      { poly: [[-7.85, 9.2], [-1.6, 9.2], [-0.6, 8.3], [5.2, 8.3], [5.2, 6.8], [3.4, 6.6], [1.4, 7], [-0.6, 6.7], [-2.6, 6.5], [-5, 6.8], [-7.85, 6.5]], flow: [1, 0], water: true },
      { poly: [[6.8, 8.3], [7.85, 8.3], [7.85, 6.8], [6.8, 6.8]], flow: [1, 0], water: true },
      // la charca que tapa el hoyo por arriba: se llega por debajo
      { poly: [[-3.8, -10.9], [-1.6, -10.8], [-0.8, -12], [-1.4, -13.4], [-3, -13.7], [-4, -12.4]], flow: [0, 1], water: true },
    ],
    waypoints: [[6, 8.9], [6, 6.2], [-5.8, -0.7], [1.6, -1.8], [5.8, -9.7], [0.6, -15.3]],
  },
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
  },  {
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
    // de momento solo en Mapas: el servidor sortea 22 hoyos (course_count). Para las mesas hay que redesplegar submit-hole
    // y subir course_count y course_max_strokes con una migración
    mapsOnly: true,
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
    tip: 'Cruza la galaxia de isla en isla por los puentes de arcoíris. Cada isla guarda un atajo: el aro de luz, el salto de los asteroides, el rayo rojo sin barandilla, el looping del planeta y el agujero de luz del pozo',
    par: 10,
    maxStrokes: 20,
    theme: 'prisma',
    // de momento solo en Mapas: el servidor sortea 22 hoyos (course_count). Para las mesas: redesplegar submit-hole y
    // subir course_count y course_max_strokes con una migración
    mapsOnly: true,
    // el suelo de las islas y los puentes, el aro de luz, el prisma, el planeta, los pozos, la supernova y el fondo de
    // espacio son del modelo de Blender (01-TOOLS/blender/arcoiris). Se ocultan el suelo, el terreno, el decorado, el
    // fondo y los laterales del motor
    model: { url: '/models/arcoiris-blender.glb', hide: ['floor', 'walls', 'slopes', 'terrain', 'decor', 'backdrop', 'banks'], far: 1300 },
    // de salida se mira a la rampa y al aro de luz (+x); el puente largo sale a la izquierda
    aimYaw: 1.5708,
    tee: [-10.9, 21.5],
    cup: [6.88, -19.78],
    outline: GALAXIA_OUTLINE,
    roundWalls: true,
    walls: [
      ...GALAXIA_SALTO.walls,
      ...GALAXIA_ASTRO.walls,
      // asteroides: rocas que rebotan
      ...roundWall(3.1, 18.58, 0.7),
      ...roundWall(8.94, 16.34, 0.7),
      // el embudo que mete la bola en el looping
      [[-5.16, -1.63], [-6.7, -2.46]],
      [[-5.16, -3.91], [-6.7, -3.42]],
      // el prisma gigante que parte el haz en tres
      ...polyline([[8.17, 1.89], [6.79, 4.3], [9.55, 4.3], [8.17, 1.89]]),
      // el planeta, partido por el túnel del looping, y sus cortinas de meteoritos
      ...polyline([[r2(-7.74 + 2.75 * dcos(Math.PI / 9)), r2(-2.58 + 2.75 * dsin(Math.PI / 9))], ...arc(-7.74, -2.58, 2.75, 20, 160, 8)]),
      ...polyline([[r2(-7.74 + 2.75 * dcos((10 * Math.PI) / 9)), r2(-2.58 + 2.75 * dsin((10 * Math.PI) / 9))], ...arc(-7.74, -2.58, 2.75, 200, 340, 8)]),
      [[-10.75, -1.63], [-5.16, -1.63]],
      [[-10.75, -3.91], [-5.16, -3.91]],
      [[-10.75, -3.91], [-10.75, -1.63]],
      // la muralla del pozo de gravedad: chorro central entre dos paredes y la rampa suave a la derecha
      [[-13.76, -16.34], [-8.51, -16.34]],
      [[-6.97, -16.34], [-4.3, -16.34]],
      [[-8.51, -15.14], [-8.51, -17.54]],
      [[-6.97, -15.14], [-6.97, -17.54]],
      // la corona de la supernova: tapa el lado del puente, se entra rodeándola o por el agujero de luz
      ...polyline([[r2(6.88 + 2.35 * dcos((105 * Math.PI) / 180)), r2(-19.78 + 2.35 * dsin((105 * Math.PI) / 180))], ...arc(6.88, -19.78, 2.35, 105, 232, 6)]),
      // barandillas de los huecos entre puentes
      ...GALAXIA_HOLES.flatMap((h) => polyline([...h, h[0]])),
    ],
    // estrellas: rebotan
    bumpers: [
      { x: -11.18, z: 19.61, r: 0.3 },
      { x: 10.32, z: 19.44, r: 0.28 },
    ],
    // polvo de estrellas: frena
    sand: [
      { x: 0.69, z: 0.26, w: 1.38, d: 1.38 },
      { x: -1.29, z: 9.98, w: 1.2, d: 1.2 },
    ],
    // cometas: aspas
    spinners: [
      { x: 10.84, z: -19.78, len: 1.6, speed: 0.9 },
    ],
    movers: [],
    // aceleradores: los dos de las rampas de salto, el rayo rojo (sin barandilla), el rayo violeta, el puente del anillo
    // y el chorro del pozo
    boosts: [
      { x: -8.75, z: 21.5, w: 1.5, d: 1.9, dir: [1, 0], speed: 10 },
      { x: 5.4, z: 16.4, w: 1.9, d: 1.6, dir: [0, -1], speed: 11 },
      { x: 0.52, z: 5.85, w: 1.6, d: 0.8, dir: [-1, 0], speed: 9 },
      { x: 6.5, z: -1.3, w: 1.6, d: 1.4, dir: [-0.12, -0.99], speed: 8 },
      { x: -12.9, z: -5, w: 1.7, d: 1.3, dir: [0.02, -1], speed: 9 },
      { x: -7.74, z: -16.4, w: 1.5, d: 1.4, dir: [0, -1], speed: 9 },
    ],
    // las cuestas empujan de verdad (dir = hacia dónde bajan): puente del puerto, puente de los asteroides, chorro y
    // rampa suave del pozo, subida a la supernova y puente al pozo. El hoyo está en lo alto de un montículo
    // base = altura del pie de cada cuesta (solo se ve): encadenan las alturas de levels
    slopes: [
      { x: -8.6, z: 13.59, w: 3.6, d: 3.44, dir: [0, 1], accel: 1.8, base: 0 },
      { x: 13.3, z: 11.87, w: 4, d: 2.58, dir: [0, 1], accel: 1.6, base: 0.52 },
      { x: -7.74, z: -16.34, w: 1.55, d: 2.41, dir: [0, 1], accel: 3.6, base: 1.58 },
      { x: -3.45, z: -16.34, w: 2.08, d: 4.2, dir: [0, 1], accel: 1.8, base: 1.58 },
      { x: -0.69, z: -18.66, w: 3.44, d: 3.4, dir: [-1, 0], accel: 1.8, base: 2.25 },
      { x: -12.6, z: -7.8, w: 3.6, d: 4.4, dir: [0, 1], accel: 1.9, base: 0.84 },
    ],
    // alturas (solo se ven; las cuestas de arriba las unen): puerto 0 m, asteroides 0,52, prisma y anillo 0,84, pozo
    // 1,58 y 2,25 y supernova 2,77. liftTracks: el looping y los agujeros de luz también se dibujan a su altura
    levels: [
      { poly: [[-16, 15.31], [-4.4, 15.31], [-4.4, 26], [-16, 26]], h: 0 },
      { poly: [[-12, 8], [3.4, 8], [3.4, 13.16], [17, 13.16], [17, 26], [-4.4, 26], [-4.4, 15.31], [-6.8, 15.31], [-6.8, 11.87], [-12, 11.87]], h: 0.52 },
      { poly: [[-6, -10.75], [1.03, -10.75], [17, -10.75], [17, 13.16], [-17, 13.16], [-17, -10], [-6, -10]], h: 0.84 },
      { poly: [[-17, -16.34], [1.03, -16.34], [1.03, -10.75], [-6, -10.75], [-6, -10], [-17, -10]], h: 1.58 },
      { poly: [[-17, -28], [1.03, -28], [1.03, -16.34], [-17, -16.34]], h: 2.25 },
      { poly: [[1.03, -28], [17, -28], [17, -10.75], [1.03, -10.75]], h: 2.77 },
    ],
    liftTracks: true,
    mounds: [{ x: 6.88, z: -19.78, top: 0.3, base: 1.3, accel: -2.4 }],
    loops: [GALAXIA_LOOP],
    ramps: [GALAXIA_SALTO.ramp, GALAXIA_ASTRO.ramp],
    rods: GALAXIA_RODS,
    // agujeros de luz: el del final del looping (al pie del pozo) y el del chorro del pozo (dentro de la corona)
    portals: [
      { a: [-7.74, -20.3], b: [6.88, -17.89], out: [-1, 0], exit: 1.2, r: 0.55 },
      { a: [-10.1, -2.22], b: [-10.32, -14.28], out: [-1, 0], exit: 1.2, r: 0.5 },
    ],
    // el vacío: la bahía del salto, los dos lados del rayo rojo y (hidden, no se dibuja) una red bajo el hueco
    // grande para que un salto torcido no deje la bola encerrada
    pits: [
      // edges: sin remate en los lados que ya dan al vacío de fuera de la pista
      { poly: [[-5.8, 20.1], [-4.4, 20.1], [-4.4, 22.9], [-5.8, 22.9]], edges: { z0: false, z1: false } },
      { poly: [[-1, 6.75], [1.4, 6.75], [1.4, 7.8], [-1, 7.8]], edges: { z1: false } },
      { poly: [[-1, 3.9], [1.4, 3.9], [1.4, 4.95], [-1, 4.95]], edges: { z0: false } },
      // los huecos cerrados entre puentes: solo se llega volando; la bola que cae dentro vuelve al sitio del golpe
      ...GALAXIA_HOLES.map((poly) => ({ poly, hidden: true })),
    ],
    // sin barandilla donde el muro cae dentro de un foso: no se dibuja (la física no cambia: la bola cae antes)
    openEdges: true,
    // la ruta de los rivales: el salto del puerto, el puente de los asteroides, el rayo rojo y el agujero de luz del pozo
    waypoints: [[1.5, 21.5], [7, 19.6], [11, 18.2], [12.9, 14], [13, 11], [10.8, 9.6], [9.9, 6.3], [7, 6], [3, 5.85], [-2.5, 5.85], [-7.7, 4.9], [-11, 2.5], [-11.9, -2], [-12.3, -3.6], [-12.9, -6], [-12.4, -10.3], [-11.4, -11.8], [-10.2, -13.2], [-9, -14.3], [-7.74, -15], [-7.74, -20.3], [6.88, -17.9]],
  },
  {
    name: 'La Ruta de las Cascadas',
    tip: 'Baja la montaña siguiendo el río: puente de piedra o colgante, escalera, cueva tras la cascada o la Gran Caída, el molino, los troncos y el templo',
    par: 10,
    maxStrokes: 20,
    // aún no se sortea en las partidas online (hace falta redesplegar submit-hole): solo en Mapas
    mapsOnly: true,
    theme: 'cascadas',
    // todo el escenario es de Blender (01-TOOLS/blender/ruta): suelo por zonas, muros, barranco, río, cascadas,
    // puentes, templo y montaña. El motor pone lo que mueve la física (rampas, setas, molino, portal, troncos, arena,
    // hielo) y el hoyo
    model: { url: '/models/ruta-blender.glb', hide: ['floor', 'banks', 'water', 'walls', 'terrain', 'decor', 'backdrop'] },
    aimYaw: 0,
    tee: [-4.6, 32],
    cup: RUTA_CUP,
    outline: RUTA_OUTLINE,
    // las curvas y las rocas son muros redondos: sin esquinas en sus empalmes
    roundWalls: true,
    levels: RUTA_LEVELS,
    walls: [
      ...RUTA_SALTO.walls,
      ...RUTA_CAIDA.walls,
      ...RUTA_MOLINO.walls,
      ...RUTA_PRETILES,
      // cumbre | barranco: paso oeste (x -7,4..-4,4) y lengua de hielo del este (x 2,2..3,8)
      [[-7.6, 23], [-7.4, 23]], [[-4.4, 23], [2.2, 23]], [[3.8, 23], [6.6, 23]], [[2.2, 23], [2.2, 25.8]], [[3.8, 23], [3.8, 25.8]],
      // pretiles del puente de piedra (quebrado, con mirador)
      [[-8.2, rutaNorte(-8.2)], [-10, 13.4]], [[-10, 13.4], [-8.6, rutaSur(-8.6)]],
      [[-5.6, rutaNorte(-5.6)], [-7.1, 13.5]], [[-7.1, 13.5], [-6, rutaSur(-6)]],
      // barranco | cornisa: dos pilares de roca
      ...roundWall(-3.2, 6.8, 0.9),
      ...roundWall(3.4, 6.4, 0.8),
      // cantil: hueco de la escalera (x < -9,6), nicho de la cueva y labio de la caída (x 6,5..7,9)
      [[-9.6, -1], [-3.4, -1]], [[-3.4, -1], [-2.6, -2.6]], [[-2.6, -2.6], [-0.8, -2.6]], [[-0.8, -2.6], [0, -1]], [[0, -1], [6.7, -1]], [[8.1, -1], [11.5, -1]],
      // el canal de la Gran Caída: a la brecha del cantil solo se llega volando desde la rampa
      [[6.7, 3.1], [6.7, -1]], [[8.1, 3.1], [8.1, -1]],
      // roca ante la boca de la cueva
      [[-3.4, 0.7], [-0.7, 0.7]], [[-3.4, 0.7], [-3.4, -1]],
      // escalera de piedra en zigzag
      [[-9.6, -1], [-9.6, 4.6]], [[-9.6, 3], [-10.9, 3]], [[-12.5, 1], [-11.2, 1]], [[-9.6, -1.4], [-10.9, -1.4]], [[-9.6, -1], [-9.6, -4]],
      // meandro | poza
      [[3, -15.4], [8.5, -13.5]],
      // columnas del templo
      ...roundWall(-2.9, -29.6, 0.45),
      ...roundWall(4, -29.6, 0.45),
    ],
    // rocas redondas que rebotan
    bumpers: [{ x: -9.4, z: 20.5, r: 0.4 }, { x: 2.4, z: 2.6, r: 0.4 }],
    // arena: la orilla de la balsa del salto
    sand: [{ x: 5.2, z: 10.5, w: 4, d: 1 }],
    // nieve helada junto a la salida y la lengua de hielo (dos placas: cada una a la altura de su terraza)
    ice: [{ x: -4, z: 34, w: 3, d: 2 }, { x: 2.9, z: 21.65, w: 1.4, d: 2.7 }, { x: 2.9, z: 24.4, w: 1.4, d: 2.8 }],
    spinners: [],
    // la compuerta ante la cueva y el tronco que flota en el rodeo de la poza
    movers: [
      { x: 1.6, z: -0.2, w: 0.35, d: 0.5, axis: 'z', range: 0.5, speed: 1.3 },
      { x: -5.1, z: -22.6, w: 0.8, d: 0.5, axis: 'x', range: 0.8, speed: 1 },
    ],
    windmills: [RUTA_MOLINO.windmill],
    // la cueva tras la cortina de agua: tobogán que sale antes del río
    portals: [{ a: [-1.7, -1.9], b: [2, -5.6], r: 0.42, out: [0, -1], drop: 1.85, exit: 2.2 }],
    ramps: [RUTA_SALTO.ramp, RUTA_CAIDA.ramp],
    lava: [
      // el manantial y el río hasta el barranco
      rutaAgua(rutaCirculo(-1, 30, 1.3)),
      ...rutaCauce([[-1, 29], [-0.2, 26], [-1.8, 23.3]], 0.6),
      ...rutaCauce([[-1.8, 22.6], [-3.6, 19.5], [-4, 17.3]], 0.6),
      // el barranco: tres huecos con el río al fondo (entre el puente de piedra, el colgante y la balsa del salto)
      rutaAgua([[-12.5, rutaNorte(-12.5)], [-8.2, rutaNorte(-8.2)], [-10, 13.4], [-8.6, rutaSur(-8.6)], [-12.5, rutaSur(-12.5)]]),
      rutaAgua([[-5.6, rutaNorte(-5.6)], [r2(-0.6 - RUTA_HW_COLGANTE), rutaNorte(-1.1)], [r2(-2.4 - RUTA_HW_COLGANTE), rutaSur(-2.9)], [-6, rutaSur(-6)], [-7.1, 13.5]]),
      rutaAgua([[r2(-0.6 + RUTA_HW_COLGANTE), rutaNorte(-0.1)], [11.5, rutaNorte(11.5)], [11.5, 13.2], [3.2, 13.2], [3.2, rutaSur(3.2)], [r2(-2.4 + RUTA_HW_COLGANTE), rutaSur(-1.9)]]),
      rutaAgua([[2, 8.6], [9, 8.6], [9, 10], [2, 10]]),
      rutaAgua([[2, 10], [3.2, 10], [3.2, 13.2], [2, 13.2]]),
      rutaAgua([[7.2, 10], [11.5, 10], [11.5, 13.3], [7.2, 13.3]]),
      // la grieta de la cornisa
      rutaAgua([[-8.4, 0.9], [-3.2, 0.9], [-5, 5.4], [-8.4, 5.4]]),
      // el río sigue por el borde este y cae por el cantil
      ...rutaCauce([[10.5, 13], [9.8, 8], [9.6, 2], [9.6, -5], [10, -7]], 0.75),
      // la poza de la gran cascada, a un lado del salto
      rutaAgua([[7.9, -1.4], [9.2, -1.4], [9.2, -5.6], [7.9, -5.6]]),
      // meandro: vado (x -9..-6), puerta del molino (x -0,75..0,75) y puente (x 4,8..8,8)
      rutaRio(-12, -9), rutaRio(-6, -0.75), rutaRio(0.75, 4.8), rutaRio(8.8, 11.5),
      // poza: troncos en codo (no hay tiro recto) y camino ancho por el islote del oeste
      rutaAgua([[0.8, -17.6], [3, -22.8], [1.4, -28], ...rutaArc(-0.5, -22.5, 7.5, -62, 50, 8)]),
      rutaAgua(RUTA_ISLOTE),
      rutaAgua([[-4.6, -17.3], [-7, -22.6], [-3.8, -28.6], ...rutaArc(-0.5, -22.5, 7.5, 250, 122, 8)]),
      // foso del templo
      rutaFoso(-55, 58),
      rutaFoso(102, 235),
    ],
    // el hoyo, sobre un montículo que hace de embudo
    mounds: [{ x: RUTA_CUP[0], z: RUTA_CUP[1], top: 0.25, base: 1.5, accel: -2.4 }],
    // la ruta segura
    waypoints: [[-4.75, 24.25], [-7, 16.75], [-7.75, 9.75], [-11.75, 3], [-10.3, 1], [-11.7, -1.4], [-11, -3], [-7.6, -10.5], [-6, -13.8], [-2.5, -15], [-2.75, -22], [0, -29.5], [0.75, -33]],
  },
];

// Desempate: sin agujero. Un tiro cada uno y gana quien pare más cerca de la diana.
// Hoyos que sortean las partidas: los primeros, hasta el primero marcado mapsOnly (esos van al final y solo salen en
// la pantalla Mapas)
const firstMapsOnly = COURSES.findIndex((c) => c.mapsOnly);
export const MATCH_COURSE_COUNT = firstMapsOnly < 0 ? COURSES.length : firstMapsOnly;

export const TIEBREAK_COURSE = {
  name: 'Desempate',
  par: 1,
  theme: 'autumn',
  noCup: true,
  tee: [0, 9],
  cup: [0, -6],
  outline: [[-3, 10.5], [3, 10.5], [3, -10.5], [-3, -10.5]],
  walls: [],
  bumpers: [{ x: -1.3, z: 0, r: 0.4 }, { x: 1.3, z: 0, r: 0.4 }],
  sand: [{ x: 0, z: -9, w: 3.2, d: 1.6 }],
  spinners: [],
  waypoints: [],
};
