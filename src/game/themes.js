// Ambientación de cada hoyo: cielo, luz, terreno y decorado. Solo visual:
// cambiar el tema de un hoyo no toca la física ni el replay del servidor.
// flagTint (opcional, hex): tiñe el banderín del hoyo (el logo queda igual); sin él, el banderín va tal cual.
//
// Cada tema lleva escrito todo lo suyo y no hereda de otro. grassMix, flowerPalette, fishPalette y attractions
// fijan césped, flores, peces y atracciones: stars y lanterns ya solo deciden si hay estrellas o farolillos.
import { THEME_DECOR } from './themeDecor.js';

export const THEMES = {
  meadow: {
    rim: [0x00f076, 0x38bdf8], // contraluces esmeralda y cian
    sound: 'birds',
    skyTop: 0x050f17,
    skyHorizon: 0x0e2b30,
    sunColor: 0x7ee787,
    sunIntensity: 1.5,
    sunDir: [0.5, 0.8, 0.35],
    ambient: 0.65,
    groundLow: 0x071317,
    groundMid: 0x0e241c,
    groundHigh: 0x153b2a,
    grass: ['#00f076', '#00b853'], // fairway esmeralda vibrante
    terrainOffset: -0.4,
    waterLevel: -1.6,
    trees: ['round', 'pine'],
    flowers: true,
    clouds: 0x182c38,
    grassMix: 'meadow', flowerPalette: 'night', fishPalette: 'temperate', attractions: 'day',
  },
  // pradera de día: cielo azul, sol cálido arriba a la izquierda, colinas en terrazas y
  // montañas lejanas; las paredes brillan esmeralda (izquierda) y cian (derecha)
  meadowDay: {
    rim: [0x00f076, 0x38bdf8], // esmeralda y cian: el color de las paredes que brillan
    sound: 'birds',
    music: 'roble',
    skyTop: 0x2f8fe3,
    skyHorizon: 0xcdeedd,
    sunColor: 0xfff0c2,
    sunIntensity: 2.6,
    sunDir: [-0.55, 0.8, -0.35],
    ambient: 0.95,
    groundLow: 0x3f8f3a,
    groundMid: 0x5db04b,
    groundHigh: 0x86c95a,
    grass: ['#4fbe4a', '#35a041'],
    terrainOffset: -0.4,
    waterLevel: -1.6,
    trees: ['round', 'pine', 'round'],
    leaves: [0x7cc83f, 0x5db83e, 0x9ad24a, 0x3f9f45],
    flowers: true,
    clouds: 0xffffff,
    lowClouds: true,
    terraces: true,
    mountains: 0x5b8f95,
    glowWalls: true,
    woodMill: true, // molino de madera en lugar de torre blanca con tejado rojo
    lushEnv: true, // árboles, rocas y montañas lisos (ver lushEnvironment.js)
    grassMix: 'lush', flowerPalette: 'day', fishPalette: 'temperate', attractions: 'day',
  },
  // hora dorada (modo carrera, el motor la usa siempre que course.race existe): sol bajo y naranja dorado que da
  // sombras largas, cielo y niebla anaranjados con el horizonte azul-violeta del lado opuesto, hemisférica cálida
  // y un relleno violeta sin sombras. sunIntensity >= 2: sin resplandor (bloom) ni imagen intermedia (noBloom).
  goldenHour: {
    sound: 'birds',
    skyTop: 0x3b4f9c,
    skyHorizon: 0xffa65c,
    skyAway: 0x6f6fc4, // horizonte del lado opuesto al sol
    fogColor: 0xf0a87a,
    sunColor: 0xffa24a,
    sunIntensity: 3.1,
    sunGlow: 3.2, // halo ancho del sol en el cielo
    sunDir: [-0.74, 0.3, 0.6], // ~17 grados sobre el horizonte
    ambient: 0.8,
    hemiSky: 0xffc89a,
    hemiGround: 0x7a4f3c,
    fill: { color: 0x7d7bff, intensity: 0.45, dir: [14, 6, -9] },
    exposure: 1,
    noBloom: true,
    groundLow: 0x56742e,
    groundMid: 0x7c9a3a,
    groundHigh: 0xa0b648,
    grass: ['#93a73f', '#7a9034'],
    terrainOffset: -0.4,
    waterLevel: -1.6,
    trees: ['round', 'pine', 'round'],
    leaves: [0xb8a23a, 0x8f9a3a, 0xd0a040, 0x6f8a3a],
    flowers: false,
    clouds: 0xffc79a,
    lowClouds: true,
    terraces: true,
    mountains: 0x6a5a9a,
    woodMill: true,
    lushEnv: true,
    grassMix: 'lush', flowerPalette: 'day', fishPalette: 'temperate', attractions: 'day',
  },
  // selva: cielo verdoso de mediodía, césped a cuadros y muros de piedra arenisca
  jungle: {
    sound: 'birds',
    music: 'selva',
    skyTop: 0x37b5c2,
    skyHorizon: 0xbfe6cf,
    sunColor: 0xfff1cc,
    sunIntensity: 2.5,
    sunDir: [-0.45, 0.85, 0.3],
    ambient: 0.95,
    groundLow: 0x2f6a2a,
    groundMid: 0x3f7f2f,
    groundHigh: 0x5c9a3a,
    grass: ['#5f9a2c', '#4d8524'],
    terrainOffset: -0.4,
    waterLevel: -1.6,
    water: 0x2aa6b8,
    trees: ['round', 'round', 'pine'],
    leaves: [0x2f7d32, 0x3e8e2f, 0x1f6b3a, 0x5a9e2f],
    flowers: true,
    clouds: 0xeefaf2,
    lowClouds: true,
    mountains: 0x4f8a72,
    stoneWalls: true, // muros de piedra arenisca, como un templo
    torches: true,
    grassMix: 'jungle', flowerPalette: 'jungle', fishPalette: 'jungle', attractions: 'day',
  },
  beach: {
    rim: [0xff007f, 0x00f5d4], // contraluces magenta y turquesa bioluminiscente
    sound: 'waves',
    skyTop: 0x020817,
    skyHorizon: 0x081f3d,
    sunColor: 0x48dbfb,
    sunIntensity: 1.5,
    sunDir: [-0.4, 0.85, 0.3],
    ambient: 0.6,
    groundLow: 0x0e1320,
    groundMid: 0x151c2e,
    groundHigh: 0x0f2938,
    grass: ['#00e5ff', '#0099cc'], // pista cian eléctrico de alto contraste
    terrainOffset: -1.4,
    waterLevel: -0.9,
    water: 0x00f5d4,
    trees: ['palm'],
    flowers: false,
    clouds: 0x12233a,
    grassMix: 'beach', fishPalette: 'tropical', attractions: 'day',
  },
  sunset: {
    rim: [0xff2bd6, 0xffb703], // contraluces fucsia y ámbar synthwave
    sound: 'crickets',
    skyTop: 0x110426,
    skyHorizon: 0x6a1378,
    sunColor: 0xff7a18,
    sunIntensity: 1.6,
    sunDir: [-0.7, 0.5, -0.6],
    ambient: 0.65,
    groundLow: 0x1a0a24,
    groundMid: 0x291038,
    groundHigh: 0x38154a,
    grass: ['#ffb703', '#fb8500'], // pista de oro radiante sobre fondo violeta
    terrainOffset: -0.2,
    waterLevel: -1.8,
    trees: ['pine', 'pine', 'round'],
    flowers: true,
    clouds: 0x381448,
    lanterns: true,
    grassMix: 'meadow', flowerPalette: 'sunset', fishPalette: 'temperate', attractions: 'night',
  },
  snow: {
    rim: [0x00ffa3, 0x9d4edd], // contraluces aurora verde y violeta
    sound: 'wind',
    skyTop: 0x020614,
    skyHorizon: 0x081d33,
    sunColor: 0x70d6ff,
    sunIntensity: 1.4,
    sunDir: [0.4, 0.7, 0.5],
    ambient: 0.6,
    groundLow: 0x0b1626,
    groundMid: 0x15283d,
    groundHigh: 0x223d5c,
    grass: ['#00ffa3', '#00b870'], // fairway aurora boreal de máxima visibilidad
    terrainOffset: -0.6,
    waterLevel: -1.5,
    water: 0x00f5d4,
    trees: ['snowpine', 'snowpine', 'pine'],
    flowers: false,
    clouds: 0x112338,
    snowfall: true,
    grassMix: 'snow', fishPalette: 'cold', attractions: 'day',
  },
  // glaciar: mañana fría de cielo azul pálido, pista nevada, placas de hielo
  // azul, muros de hielo con remate de nieve, pinos nevados y montañas blancas
  glacier: {
    sound: 'wind',
    music: 'glaciar',
    skyTop: 0x5d9fd6,
    skyHorizon: 0xe4f1fa,
    sunColor: 0xfff6ea,
    sunIntensity: 2.3,
    sunDir: [0.45, 0.75, 0.4],
    ambient: 1,
    groundLow: 0xb7cad8,
    groundMid: 0xd5e3ee,
    groundHigh: 0xf1f6fa,
    grass: ['#e3edf4', '#d3e1ec'], // nieve pisada, un poco azulada para que se vea la bola
    terrainOffset: -0.6,
    waterLevel: -1.5,
    water: 0x3f9fc9,
    trees: ['snowpine', 'snowpine', 'pine'],
    flowers: false,
    clouds: 0xffffff,
    lowClouds: true,
    mountains: 0xc9dceb,
    snowfall: true,
    iceWalls: true, // muros de hielo azul con remate de nieve
    snowSand: true, // la "arena" es nieve polvo
    grassMix: 'snow', attractions: 'day',
  },
  canyon: {
    rim: [0xff2a6d, 0xffa000], // contraluces carmesí y ámbar cósmico
    sound: 'wind',
    skyTop: 0x0a0414,
    skyHorizon: 0x330f1e,
    sunColor: 0xff7a3d,
    sunIntensity: 1.5,
    sunDir: [0.6, 0.75, -0.2],
    ambient: 0.6,
    groundLow: 0x17070f,
    groundMid: 0x290d19,
    groundHigh: 0x3d1425,
    grass: ['#ff5500', '#c82800'], // pista ámbar-cobre de alto contraste sobre roca oscura
    terrainOffset: -0.8,
    waterLevel: -4,
    trees: ['cactus', 'cactus', 'rockpile'],
    flowers: false,
    clouds: 0x260d1c,
    grassMix: 'desert', fishPalette: 'temperate', attractions: 'day',
  },
  autumn: {
    rim: [0xff7b00, 0x9d4edd], // contraluces fuego y amatista
    sound: 'birds',
    skyTop: 0x080414,
    skyHorizon: 0x291024,
    sunColor: 0xffb703,
    sunIntensity: 1.5,
    sunDir: [0.55, 0.7, 0.4],
    ambient: 0.6,
    groundLow: 0x140a16,
    groundMid: 0x241220,
    groundHigh: 0x33192c,
    grass: ['#ff9e00', '#d45000'], // pista oro fundido brillante
    terrainOffset: -0.5,
    waterLevel: -1.7,
    trees: ['round', 'round', 'pine'],
    leaves: [0xff6b35, 0xf72585, 0xffb703, 0xd00000],
    flowers: false,
    clouds: 0x221124,
    floaters: { color: 0xffa200, count: 90, size: 0.09, speed: -0.35 },
    grassMix: 'autumn', fishPalette: 'temperate', attractions: 'day',
  },
  night: {
    rim: [0x00f0ff, 0x9d4edd],
    sound: 'crickets',
    skyTop: 0x020412,
    skyHorizon: 0x09142e,
    sunColor: 0x7cb3ff,
    sunIntensity: 1.4,
    sunDir: [-0.5, 0.75, -0.4],
    ambient: 0.55,
    groundLow: 0x0b1224,
    groundMid: 0x14203d,
    groundHigh: 0x1b2b4e,
    grass: ['#00f076', '#00a84f'],
    terrainOffset: -0.4,
    waterLevel: -1.6,
    water: 0x00b8ff,
    trees: ['pine', 'round'],
    flowers: false,
    clouds: 0x16223d,
    lanterns: 'many',
    stars: true,
    floaters: { color: 0xd6ff7a, count: 60, size: 0.08, speed: 0.05, glow: true },
    grassMix: 'meadow', fishPalette: 'temperate', attractions: 'night',
  },
  volcano: {
    rim: [0xff2200, 0xffae00],
    sound: 'wind',
    skyTop: 0x070103,
    skyHorizon: 0x2a0604,
    sunColor: 0xff5a20,
    sunIntensity: 1.6,
    sunDir: [0.75, 0.5, 0.3],
    ambient: 0.55,
    groundLow: 0x120708,
    groundMid: 0x1e0b0e,
    groundHigh: 0x2a1014,
    grass: ['#ff4800', '#d82200'], // pista magma incandescente de máximo contraste
    terrainOffset: -1.8, // por debajo de la lava: un lago rodea la pista (con -0.8 la tapaba toda)
    waterLevel: -1.9,
    water: 0xff2a00,
    lava: true,
    trees: ['rockpile', 'rockpile', 'deadtree'],
    flowers: false,
    clouds: 0x24080a,
    floaters: { color: 0xff7a2a, count: 140, size: 0.07, speed: 0.9, glow: true },
    eruption: true, // columna de ceniza y brasas (assets/eruption.js)
    attractions: 'day',
  },
  // dentro del volcán: cámara de magma con paredes de roca, lago de lava
  // alrededor y la boca del cráter arriba (caldera: se construye la cueva)
  caldera: {
    rim: [0xff6a1a, 0xffa040],
    sound: 'wind',
    music: 'volcan',
    skyTop: 0x0c0610,
    skyHorizon: 0x5a1a10,
    sunColor: 0xff9a5a,
    sunIntensity: 1.3,
    sunDir: [0.2, 0.9, 0.35],
    ambient: 0.55,
    groundLow: 0x1a1214,
    groundMid: 0x2e2224,
    groundHigh: 0x3a2c2a,
    grass: ['#4a3a36', '#43332f'],
    rockFloor: true,
    terrainOffset: -2.6,
    waterLevel: -0.7,
    water: 0xff5a1f,
    lava: true,
    caldera: true,
    trees: ['rockpile', 'rockpile', 'deadtree'],
    flowers: false,
    clouds: 0x4a2a2a,
    floaters: { color: 0xff8a3a, count: 180, size: 0.06, speed: 0.7, glow: true },
    eruption: true, // columna de ceniza y brasas (assets/eruption.js)
  },
  // neón (Salón Arcade): máquina recreativa de los 80. Metal azul noche, tubos de luz y un atardecer de índigo a rosa con
  // sol coral. `neon`: cian, magenta, violeta, ámbar y menta. El suelo es casi negro azulado con una rejilla tenue
  // (`floorGrid`), pero siempre más claro que el vacío: la pista, la bola blanca y el hoyo se distinguen
  neon: {
    rim: [0x35d6ff, 0xff4fd8],
    sound: 'arcade',
    sfxSet: 'arcade',
    music: 'arcade',
    skyTop: 0x0d0a33,
    skyHorizon: 0x8a2f86,
    sunColor: 0xff8a6b,
    sunIntensity: 1.35,
    sunDir: [-0.35, 0.38, -0.75], // bajo, al fondo: el sol coral entra en el cielo que ve la cámara
    // relleno azul: con la luz rosa del horizonte el metal y el suelo salían negros
    ambient: 1.5,
    hemiSky: 0x8f9dff,
    hemiGround: 0x2c2a66,
    groundLow: 0x07061a,
    groundMid: 0x120b30,
    groundHigh: 0x22124a,
    grass: ['#1d2850', '#1a2449'],
    floorGrid: { line: '#5a78c8', alpha: 0.42, width: 3, step: 1 },
    terrainOffset: -0.6,
    waterLevel: -1.6,
    water: 0x7a4cff,
    trees: ['rockpile'],
    flowers: false,
    clouds: 0x3a1a5c,
    stars: true,
    floaters: { color: 0x35d6ff, count: 120, size: 0.07, speed: 0.25, glow: true },
    neon: [0x35d6ff, 0xff4fd8, 0x9a5cff, 0xffd07a, 0x4dffb8],
  },
  // noche de verano en el prado: farolillos de papel alrededor de la pista y guirnaldas
  gardenNight: {
    rim: [0xff4fd8, 0x3dd8ff],
    sound: 'crickets',
    music: 'estanque',
    skyTop: 0x030517,
    skyHorizon: 0x1c1240,
    sunColor: 0xa3b8ff,
    sunIntensity: 1.2,
    sunDir: [0.45, 0.7, 0.4],
    ambient: 0.5,
    groundLow: 0x0d1426,
    groundMid: 0x132420,
    groundHigh: 0x18332a,
    grass: ['#00f076', '#00b853'],
    terrainOffset: -0.4,
    waterLevel: -1.6,
    water: 0x2a3fa8,
    trees: ['round', 'pine'],
    flowers: true,
    clouds: 0x241d4a,
    festoon: true,
    stars: true,
    floaters: { color: 0xd6ff7a, count: 90, size: 0.08, speed: 0.05, glow: true },
    grassMix: 'meadow', flowerPalette: 'night', fishPalette: 'koi', attractions: 'night',
  },
  // playa de noche con luna sobre el mar y antorchas en la orilla (sin farolillos: salían del agua)
  beachNight: {
    rim: [0xff7a00, 0x00f5d4],
    sound: 'waves',
    skyTop: 0x020617,
    skyHorizon: 0x0a1c3b,
    sunColor: 0x7ad7ff,
    sunIntensity: 1.2,
    sunDir: [-0.4, 0.6, -0.5],
    ambient: 0.5,
    groundLow: 0x0f1522,
    groundMid: 0x162033,
    groundHigh: 0x112d3b,
    grass: ['#00f5d4', '#00b89f'],
    terrainOffset: -1.4,
    waterLevel: -0.9,
    water: 0x00f5d4,
    trees: ['palm'],
    flowers: false,
    clouds: 0x162445,
    stars: true,
    floaters: { color: 0x7affea, count: 50, size: 0.07, speed: 0.04, glow: true },
    torches: true,
    grassMix: 'beach', fishPalette: 'tropical', attractions: 'night',
  },
  // cielo angelical (El Santuario Celestial): amanecer dorado sobre un mar de nubes. La isla flotante, el aro de luz,
  // el Árbol de la Vida y las nubes de abajo son del modelo de Blender (course.model): el hoyo oculta el terreno, el
  // decorado y el fondo del motor. Muros de mármol (piedra clara), nubes que frenan en lugar de arena y motas de luz.
  heaven: {
    sound: 'wind',
    music: 'santuario',
    skyTop: 0x6fa8ec,
    skyHorizon: 0xffe9cf,
    sunColor: 0xfff0c8,
    sunIntensity: 2.6,
    sunDir: [0.5, 0.7, -0.5],
    ambient: 1.05,
    groundLow: 0xcbb89a,
    groundMid: 0xe6dcc6,
    groundHigh: 0xfff6e4,
    grass: ['#9fd98a', '#8acb78'], // césped claro del paraíso; la bola blanca sigue viéndose
    terrainOffset: -0.4,
    waterLevel: -6,
    trees: ['round'],
    leaves: [0xfff1b8, 0xffe08a, 0xf8f4e8, 0xffd27a],
    bark: 0xf2ead8,
    flowers: false,
    clouds: 0xffffff,
    floaters: { color: 0xfff1b0, count: 90, size: 0.06, speed: 0.12, glow: true },
    // la isla mide 42 m y en horizontal la cámara queda lejos: con la niebla por defecto (40-120 m) el hoyo se lava
    fogNear: 70, fogFar: 190,
    grassMix: 'lush', attractions: 'day',
  },
  // noche de partido (El Gran Estadio): cielo azul marino con el último naranja del ocaso sobre la cubierta, focos
  // blancos y frescos desde lo alto de la cubierta. El estadio, las gradas y el césped del campo son del modelo de
  // Blender (course.model): el hoyo oculta el césped, el terreno, el decorado y el fondo del motor. La niebla empieza
  // lejos (fogNear/fogFar): las gradas están a 30-60 m y tienen que verse nítidas. Confeti blanco y dorado. Los
  // assets del juego (vallas, balones, aspersores, rampa, calvas, hoyo...) son los del tema: ficha stadium de themeDecor.js.
  stadium: {
    sound: 'stadium',
    skyTop: 0x0b1a3c,
    skyHorizon: 0xf09a5a,
    sunColor: 0xf4f6ff,
    sunIntensity: 2.4,
    sunDir: [-0.35, 0.85, 0.3],
    ambient: 0.95,
    groundLow: 0x1f5a2a,
    groundMid: 0x2e7a36,
    groundHigh: 0x3f9444,
    grass: ['#3f9a3c', '#2f8a33'],
    terrainOffset: -0.4,
    waterLevel: -6,
    water: 0x3fa9e0,
    trees: ['round'],
    flowers: false,
    stars: true,
    // confeti que cae (decor.motes 'stadium'): velocidad negativa
    floaters: { color: 0xffffff, count: 70, size: 0.06, speed: -0.35, glow: true },
    // las vallas de publicidad LED y sus postes son la familia de muro 'stadium' (WALL_FAMILY, stadiumWalls.js), con
    // los colores de decor.walls
    fogNear: 150,
    fogFar: 420,
    grassMix: 'stadium', attractions: 'night',
  },
  // casino cerrado (La Ruleta, src/game/roulette/rouletteCourse.js): el campo es el paño de una mesa de ruleta. La sala,
  // el techo, las lámparas y los dibujos del paño son del modelo de Blender (course.model): el hoyo oculta el terreno, el
  // decorado y el fondo del motor. Luz principal cenital (las lámparas del techo), blanca y cálida, con la sombra corta;
  // relleno cálido sin sombras y hemisférica de sala (techo crema, moqueta burdeos). Niebla propia, lejos: la sala mide
  // ~35 x 70 m y no se puede lavar. Interior: sin estrellas, nubes, árboles, flores ni montañas (indoor: el entorno no
  // planta decorado). Los assets del juego (barandillas, fichas, rastrillos, dados, terciopelo, hoyo) son los del
  // tema: ficha casino de themeDecor.js; el paño (fieltro) es GRASS_MIXES.casino.felt.
  casino: {
    sound: 'casino',
    skyTop: 0x120a07,
    skyHorizon: 0x3a2216,
    sunColor: 0xfff0d6,
    sunIntensity: 2.2,
    sunDir: [0.12, 1, 0.18],
    ambient: 0.7,
    hemiSky: 0xffe2bc,
    hemiGround: 0x4a1418,
    fill: { color: 0xffc98a, intensity: 0.35, dir: [-8, 5, 10] },
    groundLow: 0x2a0c10,
    groundMid: 0x3a1218,
    groundHigh: 0x4a1a1e,
    grass: ['#0d7442', '#0a6238'], // paño de ruleta (fieltro verde casino)
    terrainOffset: -0.4,
    waterLevel: -6,
    trees: ['round'],
    flowers: false,
    indoor: true,
    // bruma cálida de sala: la vista del mapa (~67 m de la mesa de 45 m) quedaba toda de niebla con 14-60
    fogNear: 45,
    fogFar: 130,
    grassMix: 'casino', attractions: 'night',
  },
  // Cyberpunk2078 (hoyo 15): ficha propia. Empezó igual que neon, pero no hereda nada: cambiar uno no toca al otro
  cyber2078: {
    rim: [0x00f0ff, 0xff007f],
    sound: 'crickets',
    skyTop: 0x04010a,
    skyHorizon: 0x200742,
    sunColor: 0x00f0ff,
    sunIntensity: 1.2,
    sunDir: [-0.3, 0.8, 0.4],
    ambient: 0.5,
    groundLow: 0x0a0417,
    groundMid: 0x14082b,
    groundHigh: 0x1e0d3d,
    grass: ['#00f0ff', '#0099cc'],
    terrainOffset: -0.6,
    waterLevel: -1.6,
    water: 0x00b8ff,
    trees: ['rockpile'],
    flowers: false,
    clouds: 0x200a3d,
    stars: true,
    floaters: { color: 0x00f0ff, count: 120, size: 0.07, speed: 0.25, glow: true },
    neon: [0x00f0ff, 0xff007f, 0xffd23f],
    cyberCity: true,
    cyberFog: 0x6a1758,
  },
  // La Estación Orbital (hoyo 22): una estación en el espacio. Cielo negro azulado, el Sol blanco y duro desde la
  // izquierda y algo por delante (el Sol del modelo de Blender está en esa dirección: sunDir apunta hacia él), luz de
  // relleno azul de la Tierra desde la derecha y algo por delante, y mamparos de casco con franja de aviso y tira LED
  // cian (familia de muro 'space', spaceWalls.js; colores en decor.walls). Todo lo de fuera de la pista es del modelo
  space: {
    sound: 'space',
    music: 'orbital',
    skyTop: 0x010208,
    skyHorizon: 0x070d22,
    skyAway: 0x03060f,
    sunColor: 0xfff3e0,
    sunIntensity: 3.1,
    // 0,8 (no 1,6): con 1,6 el halo ancho del cielo velaba todo el fondo de beige en la salida
    sunGlow: 0.8,
    // el cielo se dibuja primero: si no, pinta sobre el Sol, la Tierra y las naves del modelo (lejos de la pista)
    skyFirst: true,
    // hacia el Sol del modelo (PLATAFORMA, 2026-12-15): a la izquierda y por delante, bajo; se ve desde la salida
    sunDir: [-0.405, 0.105, -0.909],
    ambient: 0.6,
    hemiSky: 0x5a78b8,
    hemiGround: 0x161c2c,
    // relleno azul desde la Tierra del modelo, dirección (0,437; 0,07; -0,897): a la derecha y por delante, algo por
    // encima del horizonte para que alcance la cubierta
    fill: { color: 0x6fa8ff, intensity: 0.7, dir: [8.74, 1.4, -17.94] },
    groundLow: 0x1a1f2b,
    groundMid: 0x2a3140,
    groundHigh: 0x3c4556,
    grass: ['#5c6676', '#4c5566'], // chapa gris azulada (solo se ve si el modelo no carga: la cubierta es del modelo)
    terrainOffset: -0.4,
    waterLevel: -6,
    trees: ['round'],
    flowers: false,
    stars: true,
    // sin suelo natural: ni hierba ni río (el terreno, el decorado y el fondo del motor los oculta el modelo)
    flora: { ground: null, grass: 0, river: false },
    // casi sin niebla: el espacio no tiene aire. Los planetas y las naves del modelo están a cientos de metros
    fogColor: 0x02040c,
    fogNear: 400,
    fogFar: 2200,
    // un poco más de exposición: la cubierta de metal oscuro se lee bien con el Sol duro
    exposure: 1.15,
    // reparto fijo (no plantan hierba: flora.grass 0); así no depende de las estrellas
    grassMix: 'meadow', attractions: 'night',
  },
  // Islas en las Nubes (hoyo 23): islas de piedra sobre un mar de nubes en una mañana dorada. Azul intenso arriba y bruma
  // clara en el horizonte, sol cálido desde la izquierda y por detrás (la cara de las islas que se ve al jugar queda
  // iluminada) y relleno azul del cielo. Las islas y su vegetación son del modelo; el mar de nubes, de marNubes.js
  skyIsles: {
    sound: 'wind',
    music: 'nubes',
    skyTop: 0x2580e6,
    skyHorizon: 0xc0e2ff,
    skyEven: true, // mismo cielo con y sin resplandor (Alto y Medio)
    sunColor: 0xffe2b0,
    sunIntensity: 3.3,
    sunDir: [-0.62, 0.62, 0.36],
    // el cielo se dibuja primero: si no, taparía el mar de nubes y las islas lejanas (a más de 180 m)
    skyFirst: true,
    ambient: 0.85,
    hemiSky: 0xbfdcff,
    hemiGround: 0x8fa3b8,
    fill: { color: 0x9cc8ff, intensity: 0.5, dir: [10, 5, -12] },
    groundLow: 0x5f8f3c,
    groundMid: 0x6fae45,
    groundHigh: 0x8cc95a,
    grass: ['#63b233', '#57a52c'],
    terrainOffset: -0.4,
    waterLevel: -6,
    trees: ['round'],
    leaves: [0x4fa32f, 0x69b83a, 0x86c94a, 0x3c8a2c],
    flowers: false,
    flora: { ground: null, grass: 0, river: false },
    // alturas en metros respecto a la salida: y, el nivel medio de las nubes
    cloudSea: { y: -11, light: 0xffffff, warm: 0xffe9cc, shade: 0x86aee0, deep: 0x5f93d6 },
    fogNear: 110,
    fogFar: 620,
    grassMix: 'lush', attractions: 'day',
  },
  // El Gran Cañón: tarde en el Gran Cañón. Sol dorado a unos 35° por la izquierda y algo por detrás de la salida (entra en
  // el tonel, que mira de lado): sombras largas hacia la derecha, con un relleno frío y sin sombras del lado contrario y el
  // rebote rojizo de la roca por debajo. La bruma anaranjada funde el fondo del cañón y las mesas lejanas (el modelo llega
  // a unos 150 m). La roca, los puentes y el atrezo son del modelo (01-TOOLS/blender/canon)
  granCanon: {
    sound: 'wind',
    music: 'canon',
    skyTop: 0xe6cdb4,
    skyHorizon: 0xffc88c,
    skyAway: 0xffb988,
    skyEven: true,
    skyFirst: true, // las mesas lejanas están cerca de la cúpula del cielo (180 m)
    sunColor: 0xffd6a4,
    // sin pasarse: el tono de película (ACES) lava a rosa la roca roja en cuanto se quema
    sunIntensity: 2.4,
    exposure: 0.95,
    sunDir: [-0.7, 0.56, 0.34],
    ambient: 0.62,
    hemiSky: 0xe6d8cc,
    hemiGround: 0xa8603e,
    fill: { color: 0xc3cde6, intensity: 0.4, dir: [12, 7, -7] },
    groundLow: 0x8f5a48,
    groundMid: 0xa86c54,
    groundHigh: 0xc08c70,
    grass: ['#45832f', '#3e782a'],
    terrainOffset: -0.4,
    waterLevel: -30,
    trees: ['cactus', 'cactus', 'rockpile'],
    flowers: false,
    flora: { ground: null, grass: 0, river: false },
    fogColor: 0xd9824e,
    fogNear: 60,
    fogFar: 330,
    grassMix: 'lush', attractions: 'day',
  },
  // La Galaxia Arcoíris (hoyo 24): espacio profundo casi negro para que mande la cinta. Luz blanca alta desde la derecha y
  // relleno turquesa desde la izquierda. La cinta, sus barandillas, los planetas, la nebulosa y las estrellas son del
  // modelo (01-TOOLS/blender/galaxia)
  galaxia: {
    sound: 'space',
    music: 'galaxia',
    skyTop: 0x060818,
    skyHorizon: 0x101738,
    skyAway: 0x0a0e26,
    skyFirst: true,
    sunColor: 0xfff4e6,
    sunIntensity: 2.1,
    sunGlow: 0.3,
    sunDir: [0.5, 0.72, 0.48], // no por detrás de la pista: el reflejo lavaba los colores de la cinta
    ambient: 0.6,
    hemiSky: 0x9fb4ff,
    hemiGround: 0x2a1a48,
    fill: { color: 0x6fe3ff, intensity: 0.6, dir: [-10, 5, 7] },
    groundLow: 0x0a0e26,
    groundMid: 0x141a3c,
    groundHigh: 0x222a5c,
    grass: ['#4a6cf0', '#8b55e0'], // solo si el modelo no carga: la cinta es del modelo
    terrainOffset: -0.4,
    waterLevel: -6,
    trees: ['round'],
    flowers: false,
    flora: { ground: null, grass: 0, river: false },
    fogColor: 0x0a0e26,
    fogNear: 400,
    fogFar: 2200,
    grassMix: 'meadow', attractions: 'night',
  },
  // El Umbral Rúnico: ruinas de piedra en un bosque lúgubre, de noche. Luna fría por detrás y arriba (las sombras vienen
  // hacia el jugador), relleno verde azulado desde la salida para que la cara que se ve al jugar no quede negra, y el
  // color vivo solo en lo mágico: runas cian y magenta, llamas azul y violeta y los vórtices de los arcos.
  runas: {
    sound: 'runas',
    music: 'runas',
    // cielo casi del color de la bruma: si es más oscuro, los troncos lejanos salen claros sobre negro
    // (el cielo se ve más oscuro que su número: 0x7d9da4 sale como 0x34565e)
    skyTop: 0x69858d,
    skyHorizon: 0x8babb1,
    skyAway: 0x82a2a9,
    skyEven: true, // mismo cielo con y sin resplandor
    skyFirst: true, // el bosque lejano del modelo no queda detrás del cielo
    sunColor: 0xc8dbf6,
    sunIntensity: 1.95, // menos de 2: brillo de noche y sin reflejos de estudio
    sunGlow: 0.35,
    sunDir: [-0.42, 0.78, -0.5],
    ambient: 1,
    hemiSky: 0x9fbdc8,
    hemiGround: 0x333a34,
    fill: { color: 0x9cc8bd, intensity: 0.6, dir: [6, 7, 12] },
    groundLow: 0x1c2a20,
    groundMid: 0x2c4028,
    groundHigh: 0x3f5a30,
    grass: ['#2a7a44', '#1b5530'],
    // fieltro (feltMaps de textures.js): color, fibra, pelusa y cuánto se aclara el centro de la pista
    felt: { color: 0x2c6e34, fiber: 0.1, lint: 0.025, center: 0.1, centerR: [3, 17] },
    sandMoss: true, // las zonas `sand` son musgo húmedo (bunkeres.js)
    terrainOffset: -2.2,
    // agua y árboles de reserva: con el modelo de Blender no se ven (él trae su arroyo, a -2,5, y su bosque)
    waterLevel: -2.95,
    water: 0x5fa3a0,
    trees: ['round', 'rockpile'],
    leaves: [0x2d4a2a, 0x3a5a2e, 0x24402c],
    flowers: false,
    flora: { ground: null, grass: 0, river: false },
    // manto de niebla por debajo de la pista (assets/marNiebla.js): y, el nivel medio en metros respecto a la salida
    mistSea: { y: -1.5, light: 0x8fa8a4, deep: 0x3f5552, glow: 0x4fbfc4, opacity: 0.56, clear: 9, radius: 95 },
    // bruma azul verdosa que se traga el bosque. fogFollow: las distancias valen con la cámara junto a la bola; al alejarse
    // (vista general) se alejan con ella, y la pista no se vela (GolfGame)
    fogColor: 0x45666e,
    fogNear: 14,
    fogFar: 100,
    fogFollow: true,
    exposure: 1.12,
    floaters: { color: 0x4fd8ff, count: 90, size: 0.09, speed: 0.05, glow: true },
    grassMix: 'jungle', attractions: 'night',
  },
  // La Mansión Encantada: noche de luna sobre un cementerio y, después, dentro de la casa (sin `indoor`: el mismo tema vale
  // para los dos). Luna fría y grande por detrás a la izquierda, cielo azul violeta, bruma verdosa y un relleno naranja
  // desde la derecha, como el de unas ventanas encendidas: ese calor se ve también en Bajo, que no tiene luces puntuales
  mansion: {
    sound: 'mansion',
    music: 'mansion',
    // el cielo se ve bastante más oscuro que su número
    skyTop: 0x5a4588,
    skyHorizon: 0x7a88ac,
    skyAway: 0x8a7ab8,
    skyEven: true, // mismo cielo con y sin resplandor
    skyFirst: true, // lo lejano del modelo no queda detrás del cielo
    sunColor: 0xc3d2ff,
    sunIntensity: 1.9, // menos de 2: brillo de noche y sin reflejos de estudio
    sunGlow: 0.6,
    sunDir: [-0.45, 0.7, -0.5],
    ambient: 0.95,
    hemiSky: 0x9aa6dc,
    hemiGround: 0x3d3a40,
    fill: { color: 0xffa860, intensity: 0.55, dir: [11, 6, 9] },
    groundLow: 0x26333a,
    groundMid: 0x364a42,
    groundHigh: 0x4a604c,
    grass: ['#467c58', '#356850'],
    terrainOffset: -2.2,
    waterLevel: -2.95,
    water: 0x4a7a72,
    trees: ['rockpile'],
    leaves: [0x3a4a3a, 0x4a4038, 0x2f3d36],
    flowers: false,
    flora: { ground: null, grass: 0, river: false },
    stars: true, // con su luna
    // bruma baja y verdosa por debajo de la pista (assets/marNiebla.js): el foso y los huecos la enseñan. En Bajo no hay
    mistSea: { y: -1.5, light: 0x8fb09a, deep: 0x33483f, glow: 0x7dffb0, opacity: 0.5, clear: 9, radius: 95 },
    // la misma bruma a lo lejos; fogFollow, como en las ruinas: al alejarse la cámara, la pista no se vela
    fogColor: 0x3f5a5e,
    fogNear: 15,
    fogFar: 105,
    fogFollow: true,
    exposure: 1.12,
    floaters: { color: 0x8dffc8, count: 70, size: 0.1, speed: 0.06, glow: true },
    grassMix: 'meadow', attractions: 'night',
  },
  // El Barco del Kraken: ocaso de tormenta en alta mar. El sol, bajo, a popa y a babor (se juega hacia él): horizonte
  // naranja por ese lado y nubarrones verde azulados por el otro. El mar y el kraken los pone assets/kraken.js
  barco: {
    sound: 'barco',
    sfxSet: 'barco', // golpe de los tentáculos (audio/krakenSfx.js)
    music: 'kraken', // dos capas: la segunda crece junto a la brecha (audio/krakenScore.js)
    skyTop: 0x46618a,
    skyHorizon: 0xffa860,
    skyAway: 0x5f7f92,
    skyEven: true,
    skyFirst: true,
    sunColor: 0xffcf98,
    sunIntensity: 2.4,
    sunGlow: 1.3,
    sunDir: [-0.62, 0.5, -0.5],
    ambient: 1.0,
    hemiSky: 0xa9bfe0,
    hemiGround: 0x8a6a50,
    fill: { color: 0x9cc4ff, intensity: 0.6, dir: [9, 7, 12] },
    groundLow: 0x1c5a66,
    groundMid: 0x237480,
    groundHigh: 0x2f8a92,
    grass: ['#4f9f3c', '#458f34'],
    terrainOffset: -3.4,
    waterLevel: -6, // el mar es de assets/kraken.js
    trees: ['round'],
    leaves: [0x4f8f3c, 0x5fa04a, 0x3f7a34],
    flowers: false,
    flora: { ground: null, grass: 0, river: false },
    clouds: 0x6a6480,
    fogColor: 0xb88f7c,
    fogNear: 60,
    fogFar: 260,
    exposure: 0.95,
    floaters: { color: 0xffd08a, count: 40, size: 0.06, speed: 0.03, glow: true },
    grassMix: 'meadow', attractions: 'day',
  },
  // La Fortaleza de los Espectros: tormenta perpetua en un mar helado. No hay sol a la vista (sunGlow 0): una luz gris y
  // difusa, algo más fuerte por la izquierda para que se lean los volúmenes, y un relleno azul acero. La luz ambiente es
  // alta a propósito: el gris oscuro lo ponen las piedras, y la bola, los bordes y el hoyo se ven con brillo medio.
  // El mar, las nubes, la niebla y los espectros los pone assets/fortaleza.js
  fortaleza: {
    sound: 'fortaleza',
    sfxSet: 'fortaleza', // golpe del rastrillo
    music: 'fortaleza',
    skyTop: 0x55616e,
    skyHorizon: 0x9aa7b3,
    skyAway: 0x7f8d9a,
    skyEven: true,
    skyFirst: true,
    sunColor: 0xc6d6e6,
    sunIntensity: 1.85, // menos de 2: brillo de noche en la bola y sin reflejos de estudio
    sunGlow: 0,
    sunDir: [-0.5, 0.78, 0.38],
    ambient: 1.35,
    hemiSky: 0xa9bccf,
    hemiGround: 0x4a535d,
    fill: { color: 0x86a8cc, intensity: 0.6, dir: [9, 6, -11] },
    groundLow: 0x1d242b,
    groundMid: 0x2c353e,
    groundHigh: 0x46515c,
    grass: ['#59636d', '#4e5862'], // losas: solo se ve si el modelo no carga
    terrainOffset: -13.4,
    waterLevel: -14, // el mar es de assets/fortaleza.js
    water: 0x3a4a54,
    trees: ['rockpile'],
    leaves: [0x3b4540, 0x46504a, 0x323b37],
    flowers: false,
    flora: { ground: null, grass: 0, river: false },
    // lejos: envuelve el horizonte sin velar la pista, tampoco en la vista general
    fogColor: 0x76838f,
    fogNear: 48,
    fogFar: 340,
    exposure: 1.16,
    floaters: { color: 0xc4def0, count: 60, size: 0.07, speed: 0.05, glow: true },
    grassMix: 'meadow', attractions: 'night',
  },
  // La Plaza de Las Ventas: tarde despejada de Madrid. El sol entra bajo por el este del juego (el suroeste real), a 32°: detrás del
  // graderío del este, que deja en sombra su tendido y su lado del ruedo. Luz cálida y sombras de cielo azul, con contraste:
  // por eso la luz ambiente es baja. La calima (niebla) empieza pasada la plaza y deja ver los edificios de alrededor hasta
  // unos 150 m. El polvo, el público, las banderas y los pájaros los pone assets/ventasAire.js; todo el suelo es del modelo
  ventas: {
    sound: 'ventas',
    sfxSet: 'ventas',
    music: 'ventas',
    skyTop: 0x5590cc,
    skyHorizon: 0xd6e2e8, // el azul se lava hacia el horizonte
    skyAway: 0xb4cde2,
    skyEven: true,
    skyFirst: true, // los edificios lejanos rozan la cúpula del cielo (180 m)
    sunColor: 0xffe2b4,
    sunIntensity: 3,
    sunGlow: 1.3,
    sunDir: [0.775, 0.53, -0.345], // 32° de alto y girado hacia la Puerta Grande (-z), que mira al sureste: le da de lado y saca su relieve
    ambient: 1.05, // el resto de la luz de sombra la pone el reflejo del cielo (skyEnv)
    skyEnv: { ground: 0xb39a74, intensity: 0.5 },
    ao: true, // oclusión ambiental, solo en Alto
    hemiSky: 0xd6dbdf,
    hemiGround: 0xb39a74, // rebote del albero
    fill: { color: 0xa9c4e6, intensity: 0.3, dir: [-11, 8, -4] },
    // asfalto y acera: solo se ve donde no llega el modelo
    groundLow: 0x837c72,
    groundMid: 0x938b7f,
    groundHigh: 0xa39a8c,
    grass: ['#d0b48a', '#c8ab80'], // albero: solo se ve si el modelo no carga
    terrainOffset: -0.4,
    waterLevel: -30,
    trees: ['round'],
    leaves: [0x5f7a3e, 0x6d8547, 0x536c38],
    flowers: false,
    flora: { ground: null, grass: 0, river: false },
    fogColor: 0xcdd6da,
    fogNear: 50,
    fogFar: 330,
    exposure: 1.08,
    grassMix: 'meadow', attractions: 'day',
  },
  // La Gran Operación (índice 33): quirófano a oscuras con la lámpara encima. El paciente y la sala son del modelo
  operacion: {
    sound: 'operacion',
    sfxSet: 'operacion', // pitidos del monitor: muro y foso
    music: 'operacion',
    skyTop: 0x4b8790,
    skyHorizon: 0xa5cdd0,
    skyAway: 0x7fb0b6,
    skyEven: true,
    skyFirst: true,
    sunColor: 0xfff4e2,
    sunIntensity: 2.3,
    sunGlow: 0,
    sunDir: [-0.34, 0.86, 0.38],
    ambient: 1.15,
    hemiSky: 0xd6f0f2,
    hemiGround: 0x7a5a58,
    fill: { color: 0xa9dcec, intensity: 0.7, dir: [9, 7, -8] },
    groundLow: 0x1f434c,
    groundMid: 0x28535d,
    groundHigh: 0x32626c,
    grass: ['#e08a80', '#d67d74'], // tejido: solo se ve si el modelo no carga
    terrainOffset: -7.4,
    waterLevel: -9,
    trees: ['round'],
    leaves: [0x4f8f86, 0x5a9a90, 0x447a72],
    flowers: false,
    flora: { ground: null, grass: 0, river: false },
    fogColor: 0x93bfc3,
    fogNear: 60,
    fogFar: 220,
    exposure: 1.08,
    grassMix: 'meadow', attractions: 'day',
  },
  // La Tumba del Faraón (índice 34): atardecer cálido y bajo sobre el desierto; el relleno azulado enfría las sombras de
  // dentro de la pirámide. El suelo del motor queda muy abajo: es el fondo del abismo, el terreno es del modelo.
  // El rayo de sol, las llamas y los remolinos los pone assets/tumba.js
  tumba: {
    sound: 'tumba',
    sfxSet: 'tumba',
    music: 'tumba',
    skyTop: 0xa596c8,
    skyHorizon: 0xffc98a,
    skyAway: 0xeab8b0,
    skyEven: true, // el mismo cielo en las tres calidades
    skyFirst: true,
    sunColor: 0xffb163,
    sunIntensity: 2.6,
    sunGlow: 1.2,
    sunDir: [-0.78, 0.5, 0.38], // por el lado del patio y de la cámara: los muros altos quedan detrás
    ambient: 0.85,
    hemiSky: 0x9a98dc,
    hemiGround: 0x8a6048, // rebote de la arena
    fill: { color: 0x7f86ee, intensity: 0.75, dir: [10, 7, -6] },
    groundLow: 0x8a6a50,
    groundMid: 0xb8925f,
    groundHigh: 0xdcb57c,
    grass: ['#3f9a45', '#378d3e'],
    terrainOffset: -9,
    waterLevel: -30,
    trees: ['round'],
    leaves: [0x6d8547, 0x5f7a3e, 0x7a9150],
    flowers: false,
    flora: { ground: null, grass: 0, river: false },
    fogColor: 0xdc9468,
    fogNear: 45,
    fogFar: 260,
    exposure: 1.0,
    floaters: { color: 0xffe0a0, count: 40, size: 0.05, speed: 0.03, glow: true },
    grassMix: 'meadow', attractions: 'day',
  },
};

/** Tema de un hoyo: el modo carrera (course.race) usa siempre la hora dorada, sea cual sea su course.theme. */
export const themeOf = (course) => (course?.race ? THEMES.goldenHour : THEMES[course?.theme]) ?? THEMES.meadow;

// Aspecto del decorado (farolillos, guirnalda, estrellas, motas y nubes): una ficha por tema en themeDecor.js
for (const [id, theme] of Object.entries(THEMES)) theme.decor = THEME_DECOR[id] ?? null;
