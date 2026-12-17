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


// La Galaxia Arcoíris: una pista de arcoíris que flota en el espacio y serpentea en siete tramos. Barandillas
// redondas de luz en todo el borde salvo en el puente sin barandilla (huecos a los lados). Dos saltos de atajo
// sobre el vacío: el de la salida cae dos tramos más abajo y el del último tramo, en la plataforma del hoyo (con
// el asteroide de detrás para rebotar, como el roble). Contorno sacado de 01-TOOLS/blender/arcoiris/layout.py
// (tramo de 3 m con las curvas redondeadas, el puente y la plataforma del hoyo), con números a mano (sin Math.sin)
const ARCOIRIS_SALTO = ramp({ x: -0.78, z: 15.4, w: 1.3, d: 1.6, dir: [0, -1], lift: 0.5 });
const ARCOIRIS_COMETA = ramp({ x: 4.5, z: -9.45, w: 1.3, d: 1.5, dir: [0, -1], h: 0.42, lift: 0.5 });
const ARCOIRIS_LOOP = { x: 3, z: 4.7, dir: [-1, 0], len: 4.4, w: 1.6, radius: 0.85 };
// La Ruta de las Cascadas: un recorrido largo de montaña, no un triángulo. Una serpentina de cuatro tramos unidos por
// curvas redondas que baja por terrazas: se sale arriba (3 m), se baja a 2,2 m, a 1,2 m y al valle (0 m), y al final
// se sube una cuesta hasta la terraza del hoyo (1 m). Las alturas son terrazas (levels: solo se ven) unidas por cuestas
// locales (slopes con base): la cuesta frena o empuja de verdad, y la de subida devuelve abajo la bola floja.
// - Río del segundo tramo: se cruza por el vado pegado al muro de arriba o se salta con la rampa de abajo.
// - El valle: una charca en medio de la curva; se pasa por dentro (estrecho) o por fuera.
// - Atajo 1: la rampa junto a la salida (hay que girar la cámara) salta el vacío al segundo tramo y se ahorra la
//   curva y el río. Si no llega o se pasa, cae al vacío y vuelve al sitio del golpe.
// - Atajo 2, como El Viejo Roble: la rampa del tercer tramo salta el vacío hacia el roble de fuera del cuarto tramo.
//   Recta cae en la cuesta de subida y vuelve al valle; un poco a la izquierda llega arriba de la cuesta; y rozando
//   el roble por su izquierda, a tope, rebota y cae junto al hoyo (hasta hoyo en uno).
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
// cuesta local: sube `rise` metros de su pie (base) a su labio. dir = hacia dónde baja
const climb = ({ x, z, w, d, dir, base, rise }) => {
  const len = dir[0] !== 0 ? w : d;
  return { x, z, w, d, dir, base, accel: r2((rise * 9.8) / (len - Math.min(0.6, len / 4))) };
};
const RUTA_W = 1.7; // medio ancho de cada tramo (entre centros de muro)
const RUTA_RI = 1.8, RUTA_RO = 5.2; // radios de dentro y de fuera de las curvas
// tramos (a lo largo de x, de -6 a 6) en z 21, 14, 7 y 0; curvas en (6; 17,5), (-6; 10,5) y (6; 3,5)
const RUTA_OUTLINE = [
  [-5, 22.7], [6, 22.7], ...arc(6, 17.5, RUTA_RO, 90, -90, 12),
  [-6, 12.3], ...arc(-6, 10.5, RUTA_RI, 90, 270, 6),
  [6, 8.7], ...arc(6, 3.5, RUTA_RO, 90, -90, 12),
  [-6, -1.7], ...arc(-6, 0, RUTA_W, -90, -270, 6),
  [6, 1.7], ...arc(6, 3.5, RUTA_RI, -90, 90, 6),
  [-6, 5.3], ...arc(-6, 10.5, RUTA_RO, -90, -270, 12),
  [6, 15.7], ...arc(6, 17.5, RUTA_RI, -90, 90, 6),
  [-5, 19.3], ...arc(-5, 21, RUTA_W, -90, -270, 6).slice(0, -1),
];
// atajo 1: desde la salida, hacia el vacío (-z): cae en el segundo tramo
const RUTA_VACIO = ramp({ x: -4, z: 20.65, w: 1.4, d: 1.4, lift: 0.5 });
// el salto del río del segundo tramo (hacia -x)
const RUTA_RIO = ramp({ x: 3.4, z: 13.2, w: 1.5, d: 1.4, dir: [-1, 0] });
// atajo 2: la rampa del roble, en el tercer tramo
const RUTA_PINO = ramp({ x: 0.2, z: 6.65, w: 1.4, d: 1.4, lift: 0.55 });
// la charca del valle: en medio de la curva de abajo (radios 2,9 a 3,9)
const RUTA_CHARCA = [...arc(6, 3.5, 2.9, -45, 45, 6), ...arc(6, 3.5, 3.9, 45, -45, 6), [r2(6 + 2.9 * dcos(-Math.PI / 4)), r2(3.5 + 2.9 * dsin(-Math.PI / 4))]];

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
    name: 'La Galaxia Arcoíris',
    tip: 'Sigue la pista de arcoíris por el espacio: el looping, el puente sin barandilla y la plataforma del hoyo. Atajos: la rampa de la salida salta dos tramos y la del cometa cae en la plataforma (o rebota en el asteroide)',
    par: 12,
    maxStrokes: 24,
    theme: 'rainbow',
    // de momento solo en Mapas: el servidor sortea 22 hoyos (course_count). Para las mesas: redesplegar submit-hole y
    // subir course_count y course_max_strokes con una migración
    mapsOnly: true,
    // la cinta de colores, su canto de luz, el asteroide del atajo, la cúpula de estrellas y nebulosas, los planetas,
    // el arco iris del cielo, las cintas de debajo y los asteroides que flotan son del modelo de Blender
    // (01-TOOLS/blender/arcoiris). Se ocultan el suelo, el terreno, el decorado, el fondo y los laterales del motor
    model: { url: '/models/arcoiris-blender.glb', hide: ['floor', 'terrain', 'decor', 'backdrop', 'banks'], far: 1300 },
    aimYaw: 0,
    tee: [0, 22.4],
    cup: [6.1, -19.7],
    outline: [[-10.89, 0.75], [-10.6, 1.1], [-10.5, 1.54], [-10.5, 3.95], [-10.41, 4.48], [-9.98, 5.12], [-9.48, 5.41], [-8.95, 5.5], [6.5, 5.5], [7, 5.63], [7.37, 6], [7.5, 6.5], [7.5, 9.5], [7.37, 10], [7, 10.37], [6.5, 10.5], [-0.05, 10.51], [-0.48, 10.59], [-0.98, 10.88], [-1.41, 11.52], [-1.5, 12.05], [-1.49, 23.05], [-1.33, 23.66], [-0.98, 24.12], [-0.66, 24.33], [-0.1, 24.48], [0.66, 24.33], [0.98, 24.12], [1.33, 23.66], [1.5, 22.95], [1.5, 14.5], [1.63, 14], [2, 13.63], [2.5, 13.5], [9.05, 13.49], [9.66, 13.33], [9.98, 13.12], [10.33, 12.66], [10.5, 11.95], [10.5, 4.05], [10.41, 3.52], [9.98, 2.88], [9.48, 2.59], [8.95, 2.5], [-6.36, 2.5], [-6.88, 2.35], [-7.25, 1.95], [-7.36, 1.42], [-7.17, 0.91], [-6.53, 0.47], [-6.4, 0.1], [-6.4, -5.3], [-6.48, -5.59], [-6.87, -6.05], [-6.97, -6.54], [-6.83, -7.02], [-6.46, -7.37], [-5.97, -7.5], [7.95, -7.5], [8.66, -7.67], [9.12, -8.02], [9.41, -8.52], [9.5, -9.05], [9.49, -16.05], [9.41, -16.48], [9.12, -16.98], [8.27, -17.61], [8.06, -18.04], [8.19, -19.34], [8.1, -20.16], [7.73, -21.05], [7.21, -21.7], [6.54, -22.2], [5.76, -22.5], [4.94, -22.59], [4.24, -22.5], [3.46, -22.2], [2.79, -21.7], [2.27, -21.05], [1.93, -20.29], [1.81, -19.46], [1.93, -18.51], [2.27, -17.75], [2.79, -17.1], [3.46, -16.6], [4.11, -16.33], [4.94, -16.21], [5.37, -16.25], [5.92, -16.16], [6.34, -15.79], [6.5, -15.26], [6.5, -11.5], [6.37, -11], [6, -10.63], [5.5, -10.5], [-8.95, -10.5], [-9.66, -10.33], [-10.12, -9.98], [-10.41, -9.48], [-10.5, -8.95], [-10.5, -6.74], [-10.6, -6.3], [-10.89, -5.95], [-11.3, -5.76], [-11.56, -5.5], [-11.6, -5.3], [-11.6, 0.1], [-11.56, 0.3], [-11.2, 0.61]],
    walls: [
      // el salto de la salida, en el carril izquierdo (por la derecha se sigue la pista)
      ...ARCOIRIS_SALTO.walls,
      // el cuarto tramo se parte en dos carriles: arriba el looping (1,6 m), abajo el carril del cometa
      [[5.6, 3.9], [0.4, 3.9]],
      // el salto del cometa, en el sexto tramo (se entra por arriba: el pie mira a z -8,8)
      ...ARCOIRIS_COMETA.walls,
    ],
    // estrellas: rebotan
    bumpers: [
      { x: 0.8, z: 20.4, r: 0.3 },
      { x: 5, z: 11, r: 0.3 },
      { x: 9.6, z: 7.4, r: 0.3 },
      { x: -3.4, z: 5, r: 0.3 },
      { x: 3.4, z: -18.4, r: 0.32 },
      { x: 7.3, z: -21.2, r: 0.3 },
    ],
    // polvo de estrellas: frena
    sand: [
      { x: -9, z: -9, w: 2.2, d: 2.2 },
      { x: 5, z: -17.2, w: 1.6, d: 0.9 },
    ],
    // cometas: aspas
    spinners: [
      { x: -2, z: -9.7, len: 1.5, speed: -1.1 },
    ],
    movers: [],
    // aceleradores de arcoíris
    boosts: [
      { x: 0.75, z: 18.2, w: 1.2, d: 1.4, dir: [0, -1], speed: 9 },
      { x: 9, z: 9.2, w: 1.6, d: 1.2, dir: [0, -1], speed: 8 },
      { x: -6.4, z: 4, w: 1.2, d: 1.6, dir: [-1, 0], speed: 7 },
      { x: 1.2, z: -8.2, w: 1.4, d: 0.9, dir: [1, 0], speed: 8 },
    ],
    loops: [ARCOIRIS_LOOP],
    ramps: [ARCOIRIS_SALTO.ramp, ARCOIRIS_COMETA.ramp],
    // el puente sin barandilla: a los lados, el vacío (la bola que cae vuelve al sitio del golpe)
    pits: [
      // edges: sin remate en el lado de fuera (allí acaba la pista, aunque no sea el borde del recuadro)
      { poly: [[-11.5, -0.1], [-9.8, -0.1], [-9.8, -5.2], [-11.5, -5.2]], edges: { x0: false } },
      { poly: [[-8.2, -0.1], [-6.46, -0.1], [-6.46, -5.2], [-8.2, -5.2]], edges: { x1: false } },
    ],
    // el asteroide detrás de la plataforma del hoyo: rebota la bola del salto largo del cometa
    trees: [{ x: 4.6, z: -23.5, r: 0.6, h: 2.5 }],
    waypoints: [[0.6, 13.4], [7.6, 12.2], [8.6, 5.2], [6.4, 3.2], [-0.4, 3.2], [-8.4, 3.4], [-9, -6.6], [-6, -8.2], [3.2, -8.2], [7.6, -8.6], [8, -15.2], [5.4, -18.2]],
  },
  {
    name: 'La Ruta de las Cascadas',
    tip: 'Un recorrido largo montaña abajo: baja las terrazas, cruza el río y la charca del valle y sube la última cuesta hasta el hoyo. Atajos: la rampa junto a la salida salta el vacío; la del tercer tramo, rebotando en el roble, cae junto al hoyo',
    par: 12,
    maxStrokes: 24,
    // aún no se sortea en las partidas online (hace falta redesplegar submit-hole): solo en Mapas
    mapsOnly: true,
    theme: 'meadowDay',
    // el decorado de Blender (01-TOOLS/blender/ruta): cascadas, poza y arroyos, rocas al pie de los muros de contención,
    // pinos y helechos de los huecos entre tramos, el cantil del fondo y la cabaña con su rueda de agua. Solo se ve:
    // césped, muros, agua del campo y todo lo que mueve la física son del motor
    model: { url: '/models/ruta-blender.glb', hide: [] },
    // la cámara sale mirando al camino (+x): para el atajo del vacío hay que girarla
    aimYaw: 1.5708,
    tee: [-4, 22],
    cup: [-5, -0.2],
    outline: RUTA_OUTLINE,
    // las curvas y las rocas son muros redondos: sin esquinas en sus empalmes
    roundWalls: true,
    // las terrazas (solo se ven): salida 3 m, segundo tramo 2,2 m, tercero 1,2 m, valle 0 m y el hoyo 1 m
    levels: [
      { poly: [[-7, 18.9], [-0.5, 18.9], [-0.5, 23.2], [-7, 23.2]], h: 3 },
      { poly: [[2.5, 11.9], [11.6, 11.9], [11.6, 23.2], [2.5, 23.2]], h: 2.2 },
      { poly: [[-2, 11.9], [2.5, 11.9], [2.5, 16.1], [-2, 16.1]], h: 2.2 },
      { poly: [[-11.6, 4.9], [-5, 4.9], [-5, 16.1], [-11.6, 16.1]], h: 1.2 },
      { poly: [[-5, 4.9], [1, 4.9], [1, 9.1], [-5, 9.1]], h: 1.2 },
      { poly: [[-8.2, -2.1], [-1, -2.1], [-1, 2.1], [-8.2, 2.1]], h: 1 },
    ],
    // las cuestas que unen las terrazas: tres de bajada y la última de subida (baja hacia el valle, +x)
    slopes: [
      climb({ x: 1, z: 21, w: 3, d: 3.4, dir: [1, 0], base: 2.2, rise: 0.8 }),
      climb({ x: -3.5, z: 14, w: 3, d: 3.4, dir: [-1, 0], base: 1.2, rise: 1 }),
      climb({ x: 2.5, z: 7, w: 3, d: 3.4, dir: [1, 0], base: 0, rise: 1.2 }),
      climb({ x: 0.5, z: 0, w: 3, d: 3.4, dir: [1, 0], base: 0, rise: 1 }),
    ],
    walls: [
      ...RUTA_VACIO.walls,
      ...RUTA_RIO.walls,
      ...RUTA_PINO.walls,
      // una roca redonda en la terraza de salida
      ...roundWall(-1.8, 20.2, 0.45),
    ],
    bumpers: [
      { x: 0.4, z: 20.2, r: 0.36 },
      { x: 3, z: 21.9, r: 0.34 },
      { x: -0.6, z: 13, r: 0.36 },
      { x: 5.6, z: 5.9, r: 0.36 },
    ],
    sand: [
      { x: 10.5, z: 17.5, w: 1, d: 2.4 },
      { x: -10.6, z: 13.2, w: 1.1, d: 1.6 },
    ],
    // un molino de agua en la curva del tercer tramo
    spinners: [{ x: -9.7, z: 10.5, len: 1.8, speed: 1.1 }],
    // un tronco que va y viene en la terraza del hoyo
    movers: [{ x: -2.8, z: 0, w: 0.5, d: 0.9, axis: 'z', range: 1, speed: 1.1 }],
    ramps: [RUTA_VACIO.ramp, RUTA_RIO.ramp, RUTA_PINO.ramp],
    lava: [
      // el río del segundo tramo: de lado a lado salvo el vado de arriba (z 14,4..15,55); cae al vacío por abajo
      { poly: [[0.5, 12.5], [1.9, 12.5], [2, 13.4], [1.8, 14.4], [0.7, 14.4], [0.5, 13.5]], flow: [0, -1], water: true },
      // la charca del valle
      { poly: RUTA_CHARCA, flow: [0, -1], water: true },
    ],
    // el roble viejo, fuera del cuarto tramo
    trees: [{ x: 0.6, z: -2.6, r: 0.5, h: 2.5 }],
    // el hoyo en un embudo
    mounds: [{ x: -5, z: -0.2, top: 0.25, base: 1, accel: -2.4 }],
    waypoints: [[4.6, 21], [9.7, 17.5], [8.5, 15], [4.8, 15], [0, 15], [-6, 14], [-8.4, 12.8], [-8.4, 8.2], [-6, 8], [0.2, 8.1], [4.6, 7.6], [9.2, 6.7], [10.6, 3.5], [9.7, 0.9], [7.6, -0.9], [5, 0.3], [-2.6, 0.6]],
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
