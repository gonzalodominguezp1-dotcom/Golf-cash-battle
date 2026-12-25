import * as THREE from 'three';
import { decorLevel, disposeDecor } from './decorKit.js';
import { THEME_DECOR } from '../../themeDecor.js';

// Aceleradores de pista (course.boosts), rediseño por tema (2026-12-02). Solo en el laboratorio: course.js no cambia.
// Solo dibujo: la zona física es el rectángulo w × d (onBoost en physics.js) y aquí no se toca.
//
// - UNA placa de 10 triángulos y una llamada (antes: pad y marco, 2 mallas y 4 triángulos). Cara de arriba a BOOST_TOP
//   (8 mm) sobre el green y bisel en los cuatro cantos que baja hasta BOOST_SINK (6 mm) bajo el green: no hay dos planos
//   a la misma altura (parpadeaban según la cámara) ni rendija por debajo. Todo el dibujo va en el sombreador: suelo del
//   tema, flechas que corren hacia `dir` y marco de 6 cm alrededor (como el marco de antes); el bisel, con el canto del marco.
// - Con `pieces` (modo carrera, 2026-12-11) la malla sigue las piezas curvas de la física: a lo largo = metros de línea central
//   y a lo ancho = distancia a ella, así las flechas giran con la pista. El racing además late (uBreath).
// - La malla va alineada con el mundo (x y z del rectángulo físico, sin girar): el interior es exactamente la zona
//   física y el marco queda por fuera. La dirección solo cambia el dibujo (coordenada «a lo largo» = proyección en dir).
// - Plana y sin luces (como el MeshBasicMaterial de antes): no recibe sombras ni le afectan las luces de F2.
// - Opaca, con niebla. La física es plana: la bola rueda a ras del green y se hunde como mucho BOOST_TOP en la placa.
// - Hoyo 15 (cyber): mismo amarillo y el mismo pulso de antes, y polygonOffset para ganar al césped a 30-40 m.
// - Segunda vuelta (revisión del usuario, 2026-12-02): neon, neonPink y meadowDay rediseñados del todo, con el lenguaje de
//   su tema: `ascii` (neon: matriz de LED como los caracteres de sus muros), `sign` (neonPink: rótulo de tubos de neón
//   sobre un circuito) y `fair` (meadowDay: pista de feria como su looping, con bordillo rojo y blanco). snow (`ice`),
//   beachNight (`planks`) y cyber2078 (`cyber`) se quedan como estaban (lo fija el test con su huella).
// - `stadium` (tema estadio, 2026-12-09): césped artificial con franjas de segado, flechas de cal blanca con el filo oro
//   encendido y marco de LED azul con puntos oro que corren hacia `dir`, como las vallas del estadio.
// - `dust` (granCanon): ráfaga de polvo dorado sobre tierra pisada: vetas que corren hacia `dir` entre flechas claras con
//   filo oscuro, y marco de tabla con pletinas.
// - Sin rng. La calidad cambia solo el detalle del sombreador (Bajo: sin ruido ni destellos), no las flechas.
// - El tiempo va en fases calculadas en la CPU (módulo 1 o 2π): sin saltos aunque la partida dure horas.

export const BOOST_CALLS = 1;
/** Triángulos por acelerador en cada calidad (antes: 4 en las tres): cara de arriba (2) y bisel (8). */
export const BOOST_BUDGET = { low: 10, medium: 10, high: 10 };
/** Ancho del marco por fuera de la zona física (el de antes: 0,12 / 2). */
export const BOOST_FRAME = 0.06;
/** Altura sobre el green a la que lo coloca course.js: la placa ya lleva su grosor, así que va a ras. */
export const BOOST_LIFT = 0;
/** Modo carrera: el modelo de Blender pinta capas sobre el suelo (pianos 1,4 cm, chevrones 2 cm); la placa sube esto para no fundirse con ellas. */
export const RACE_BOOST_LIFT = 0.04;
/** Cara de arriba de la placa sobre el green (m). */
export const BOOST_TOP = 0.008;
/** Cuánto se entierra el pie del bisel bajo el green (m). */
export const BOOST_SINK = 0.006;
/** Cuánto sale el pie del bisel por fuera del marco (m). */
export const BOOST_BEVEL = 0.01;
/** Detalle del sombreador por calidad: 0 = Bajo (sin ruido ni destellos), 1 = Medio (ruido), 2 = Alto (ruido y destellos). */
const DETAIL = { low: 0, medium: 1, high: 2 };
// 3 y 4 eran meadow y neon (primera vuelta, sustituidos por fair y ascii): no se reutilizan esos números
const KINDS = { plain: 0, ice: 1, planks: 2, cyber: 5, ascii: 6, sign: 7, fair: 8, stadium: 9, racing: 10, dust: 11, rune: 12 };
export const BOOST_KINDS = Object.keys(KINDS);
const TWINKLE_PERIOD = 60;

/**
 * Fichas por tema (temas con acelerador y neon, por coherencia con neonPink). Una ficha completa por tema, sin
 * herencia ni objetos compartidos: se pasan a themeDecor.js como theme.decor.boost.
 * - kind: estilo (ice, planks, cyber, ascii, sign, fair, stadium, rune; plain sin adornos).
 * - base / baseAlt: suelo (en ascii, panel y celda apagada; en sign, panel y relleno de la flecha; en fair, pista y su centro).
 * - arrow / arrowEdge: flecha y su canto (en ascii, celda encendida y cabeza; en sign, tubo y su núcleo; en fair, pintura y
 *   su borde). frame / frameAlt: marco y canto (en sign, el tubo del borde; en fair, el bordillo rojo y su bisel).
 * - accent: detalles (destellos; en ascii, los carriles de guiones; en sign, las pistas del circuito; en fair, el blanco
 *   del bordillo y de las líneas).
 * - speed: metros por segundo que corren las flechas. glow: brillo extra de la flecha (0..1; en Medio y Alto resplandece).
 * - pulse: el pulso de antes del hoyo 15 (solo cyber2078).
 */
// las fichas viven en themeDecor.js (theme.decor.boost): aquí solo se leen, por id de tema
export const BOOST_FICHAS = Object.fromEntries(Object.entries(THEME_DECOR).filter(([, d]) => d.boost).map(([id, d]) => [id, d.boost]));

const themeIdOf = (theme, themes) => (themes ? Object.keys(themes).find((k) => themes[k] === theme) : null);

/** Ficha del acelerador de un tema: la de su decor; si no tiene, la de BOOST_FICHAS por id (themes opcional). */
export function boostStyleOf(theme, themes) {
  if (theme?.decor?.boost) return theme.decor.boost;
  const id = themeIdOf(theme, themes) ?? theme?.id;
  return BOOST_FICHAS[id] ?? (theme?.cyberCity ? BOOST_FICHAS.cyber2078 : theme?.neon ? BOOST_FICHAS.neon : BOOST_FICHAS.meadowDay);
}

const VERTEX = [
  '#include <common>',
  '#include <fog_pars_vertex>',
  'attribute vec2 aAt;', // (a lo ancho, a lo largo) en metros desde el centro
  'attribute float aSide;', // 0 = cara de arriba, 1 = bisel
  'varying vec2 vAt;',
  'varying float vSide;',
  'void main() {',
  '  vAt = aAt;',
  '  vSide = aSide;',
  '  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
  '  gl_Position = projectionMatrix * mvPosition;',
  '  #include <fog_vertex>',
  '}',
].join('\n');

const FRAGMENT = [
  '#include <common>',
  '#include <fog_pars_fragment>',
  'uniform vec2 uHalf;', // semiancho y semilargo de la zona física
  'uniform float uFrame;',
  'uniform float uPhase;', // 0..1: avance de las flechas (en espaciados)
  'uniform float uPulse;', // fase del pulso del hoyo 15 (radianes)
  'uniform float uTwinkle;', // 0..1 en TWINKLE_PERIOD
  'uniform float uSpacing;',
  'uniform float uGlow;',
  'uniform vec3 uBase;',
  'uniform vec3 uBaseAlt;',
  'uniform vec3 uArrow;',
  'uniform vec3 uArrowEdge;',
  'uniform vec3 uFrameC;',
  'uniform vec3 uFrameAlt;',
  'uniform vec3 uAccent;',
  '#if KIND == 10',
  'uniform float uBreath;', // racing: fase (radianes) del pulso de luz suave de la placa
  '#endif',
  'varying vec2 vAt;',
  'varying float vSide;',
  'float bHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
  'float bNoise(vec2 p) {',
  '  vec2 i = floor(p), f = fract(p);',
  '  f = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(bHash(i), bHash(i + vec2(1.0, 0.0)), f.x), mix(bHash(i + vec2(0.0, 1.0)), bHash(i + vec2(1.0, 1.0)), f.x), f.y);',
  '}',
  // rectángulo redondeado: distancia con signo (negativa dentro)
  'float rrect(vec2 p, vec2 h, float r) { vec2 q = abs(p) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }',
  '#if KIND >= 6',
  // cheurón como región: banda [0,04; 0,30] del espaciado, hasta `lim` del semiancho. Distancia con signo (m) a su borde
  'float chevD(vec2 at, float lim) {',
  '  float across = at.x / uHalf.x;',
  '  float s = at.y / uSpacing + abs(across) * 0.55 - uPhase;',
  '  float fd = fract(s) - 0.17;',
  '  fd -= floor(fd + 0.5);',
  '  float k = uSpacing / sqrt(1.0 + pow(0.55 * uSpacing / uHalf.x, 2.0));', // de espaciados a metros, perpendicular al trazo
  '  vec2 q = vec2((abs(across) - lim) * uHalf.x, (abs(fd) - 0.13) * k);',
  '  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);',
  '}',
  'vec3 boostStyle() {',
  '  float aa = max(fwidth(vAt.x), 0.002);',
  '  float inner = rrect(vAt, uHalf, 0.02);',
  '  float pad = 1.0 - smoothstep(-aa, aa, inner);',
  '  float across = vAt.x / uHalf.x;',
  '  vec3 col = uBase;',
  '  vec3 frameCol = uFrameAlt;',
  '  #if KIND == 6',
  // neon: matriz de LED de 6 cm (los muros de neón son caracteres): flechas y carriles se encienden por celdas
  '    float cs = 0.06;',
  '    vec2 cell = floor(vAt / cs);',
  '    vec2 cc = (cell + 0.5) * cs;',
  '    vec2 cf = fract(vAt / cs) - 0.5;',
  '    float ca = cc.x / uHalf.x;',
  '    float f = fract(cc.y / uSpacing + abs(ca) * 0.55 - uPhase);',
  '    float lit = step(f, 0.32) * step(abs(ca), 0.78);',
  '    float head = smoothstep(0.0, 0.32, f);', // 0 cola, 1 cabeza (hacia dir)
  // carriles: guiones del segundo neón en los bordes, que corren con las flechas (medio espaciado: sin saltos al dar la vuelta)
  '    float rail = step(0.86, abs(ca)) * step(abs(ca), 0.97) * step(0.5, fract(cc.y / (uSpacing * 0.5) - uPhase * 2.0));',
  '    vec3 on = mix(uArrow * 0.35, mix(uArrow, uArrowEdge, smoothstep(0.8, 1.0, head)), head) * (1.0 + uGlow * 0.6);',
  '    vec3 cellCol = mix(uBaseAlt, on, lit);',
  '    cellCol = mix(cellCol, uAccent * (1.0 + uGlow * 0.4), rail * (1.0 - lit));',
  '    #if DETAIL >= 2',
  // alguna celda apagada se enciende un instante, como un carácter que cambia
  '      float tw = step(0.985, bHash(cell + floor(uTwinkle * 240.0)));',
  '      cellCol = mix(cellCol, uArrow * 0.5, tw * (1.0 - lit) * (1.0 - rail));',
  '    #endif',
  '    #if DETAIL >= 1',
  '      float dotm = 1.0 - smoothstep(0.32, 0.32 + aa / cs, max(abs(cf.x), abs(cf.y)));', // separación entre LED
  '    #else',
  '      float dotm = 1.0;', // Bajo: celdas llenas, sin rejilla fina
  '    #endif',
  '    col = mix(uBase, cellCol, dotm);',
  // marco: metal oscuro con una línea de luz (la tira de sus muros)
  '    float fl = 1.0 - smoothstep(0.008, 0.008 + aa, abs(inner - uFrame * 0.55));',
  '    frameCol = mix(uFrameAlt, uFrameC * (1.0 + uGlow * 0.5), fl);',
  '  #elif KIND == 7',
  // neonPink: rótulo de neón. Pistas de circuito en el panel y flechas huecas de tubo (núcleo blanco y halo)
  '    #if DETAIL >= 1',
  '      float tx = abs(abs(vAt.x) - uHalf.x * 0.9);',
  '      float trace = 1.0 - smoothstep(0.006, 0.006 + aa, tx);',
  '      float node = 1.0 - smoothstep(0.016, 0.016 + aa, length(vec2(tx, (fract(vAt.y / 0.25) - 0.5) * 0.25)));',
  '      float run = pow(fract(vAt.y / uSpacing - uPhase), 8.0);', // pulso de datos que corre con las flechas
  '      col = mix(col, uAccent * (0.4 + 1.4 * run), max(trace, node));',
  '    #endif',
  '    float d = chevD(vAt, 0.74);',
  '    float w = 0.022;',
  '    float body = 1.0 - smoothstep(w, w + aa, abs(d));',
  '    float core = 1.0 - smoothstep(w * 0.35, w * 0.35 + aa, abs(d));',
  '    col = mix(col, uBaseAlt, (1.0 - smoothstep(-aa, aa, d)) * 0.7);', // relleno tenue dentro del tubo
  '    col += uArrow * uGlow * 0.45 * exp(-max(abs(d) - w, 0.0) / 0.035) * (1.0 - body);', // halo
  '    col = mix(col, uArrow * (1.0 + uGlow * 0.6), body);',
  '    col = mix(col, uArrowEdge, core);',
  // marco: tubo del segundo neón por el centro del marco
  '    float fd = abs(inner - uFrame * 0.5);',
  '    frameCol += uFrameC * uGlow * 0.35 * exp(-fd / 0.02);',
  '    frameCol = mix(frameCol, uFrameC * (1.0 + uGlow * 0.5), 1.0 - smoothstep(0.012, 0.012 + aa, fd));',
  '    frameCol = mix(frameCol, mix(uFrameC, vec3(1.0), 0.7), 1.0 - smoothstep(0.004, 0.004 + aa, fd));',
  '  #elif KIND == 8',
  // meadowDay: pista de feria (el azul del looping), líneas de carril blancas y flechas pintadas, blancas con borde rojo
  '    #if DETAIL >= 1',
  '      col = mix(uBaseAlt, uBase, smoothstep(0.0, 0.7, abs(across)));', // centro algo más claro
  '    #endif',
  '    float lane = 1.0 - smoothstep(0.012, 0.012 + aa, abs(abs(vAt.x) - uHalf.x * 0.88));',
  '    col = mix(col, uAccent, lane);',
  '    float d = chevD(vAt, 0.74);',
  '    #if DETAIL >= 1',
  '      float sh = chevD(vAt + vec2(0.0, 0.035), 0.74);', // sombra pintada detrás de la flecha
  '      col *= 1.0 - 0.28 * (1.0 - smoothstep(-aa, 0.02, sh));',
  '    #endif',
  '    col = mix(col, uArrowEdge, 1.0 - smoothstep(-aa, aa, d));',
  '    col = mix(col, uArrow, 1.0 - smoothstep(-0.024 - aa, -0.024 + aa, d));',
  // marco: bordillo a franjas rojas y blancas (como los del looping), más oscuro hacia dentro
  '    vec2 q = abs(vAt) - uHalf;',
  '    float coord = q.x > q.y ? vAt.y : vAt.x;',
  '    float aw = aa / 0.24;',
  '    float stripe = smoothstep(0.25 - aw, 0.25 + aw, abs(fract(coord / 0.24) - 0.5));',
  '    frameCol = mix(uFrameC, uAccent, stripe);',
  '    frameCol *= mix(0.72, 1.0, smoothstep(0.0, uFrame * 0.35, inner));',
  '  #elif KIND == 9',
  // estadio: césped artificial segado a franjas, líneas de cal a los lados y flechas de cal con el filo oro encendido
  '    float mow = smoothstep(0.5 - aa * 4.0, 0.5 + aa * 4.0, abs(fract(vAt.y / 0.6) - 0.5) * 2.0);',
  '    col = mix(uBase, uBaseAlt, mow);',
  '    float lane = 1.0 - smoothstep(0.014, 0.014 + aa, abs(abs(vAt.x) - uHalf.x * 0.9));',
  '    col = mix(col, vec3(0.93), lane);',
  '    float d = chevD(vAt, 0.72);',
  '    float rimC = 1.0 - smoothstep(0.012, 0.012 + aa, abs(d));',
  '    col = mix(col, uArrow, 1.0 - smoothstep(-aa, aa, d));',
  '    col = mix(col, uArrowEdge * (1.0 + uGlow * 0.8), rimC * (1.0 - smoothstep(-0.03, 0.0, -d)));',
  // marco: tira de LED azul (puntos) con puntos oro que corren hacia dir
  '    vec2 q = abs(vAt) - uHalf;',
  '    float coord = q.x > q.y ? vAt.y : vAt.x;',
  '    float cellF = fract(coord / 0.05) - 0.5;',
  '    float ledM = 1.0 - smoothstep(0.28, 0.28 + aa / 0.05, abs(cellF));',
  '    float runner = step(0.8, fract(floor(coord / 0.05) / 6.0 - uPhase * 2.0));',
  '    frameCol = mix(uFrameAlt, mix(uFrameC, uAccent, runner) * (1.0 + uGlow * 0.5), ledM);',
  '  #elif KIND == 10',
  // racing: asfalto azul de karting con grano, carriles de luz a los lados y flechas blancas con el filo cian encendido
  '    #if DETAIL >= 2',
  '      col = mix(uBase, uBaseAlt, 0.35 + 0.65 * bNoise(vAt * 40.0));', // el grano solo en Alto: es lo más caro del sombreador en el móvil
  '    #else',
  '      col = mix(uBase, uBaseAlt, 0.5);',
  '    #endif',
  '    col = mix(col, uBaseAlt, 0.5 * (1.0 - smoothstep(0.0, 0.9, abs(across))));', // centro algo más claro
  '    float lane = 1.0 - smoothstep(0.012, 0.012 + aa, abs(abs(vAt.x) - uHalf.x * 0.9));',
  '    col = mix(col, uAccent, lane);',
  '    float breath = 0.5 + 0.5 * sin(uBreath);',
  '    col += uArrowEdge * 0.05 * breath * (1.0 - abs(across));', // el pulso: la placa respira, más en el centro
  '    float d = chevD(vAt, 0.74);',
  '    float glowK = 1.0 + uGlow * (0.55 + 0.4 * breath);',
  '    col += uArrowEdge * 0.22 * breath * exp(-max(d, 0.0) / 0.07);', // halo suave alrededor de cada cheurón
  '    col = mix(col, uArrowEdge * glowK, 1.0 - smoothstep(-aa, aa, d));',
  '    col = mix(col, uArrow, 1.0 - smoothstep(-0.03 - aa, -0.03 + aa, d));',
  // relieve pintado: la placa se oscurece hacia el borde, como si el marco la encajara (sin luces)
  '    col *= mix(0.74, 1.0, smoothstep(0.0, 0.16, -inner));',
  // marco: tablero de meta (cuadros de 3 cm, dos filas)
  '    vec2 q = abs(vAt) - uHalf;',
  '    float coord = q.x > q.y ? vAt.y : vAt.x;',
  '    float chk = mod(floor(coord / 0.03) + floor(max(inner, 0.0) / 0.03), 2.0);',
  '    frameCol = mix(uFrameAlt, uFrameC, chk);',
  '  #elif KIND == 11',
  // granCanon: tierra pisada y, encima, vetas de polvo que corren con las flechas (la rápida, al doble) y ondulan un poco
  '    float side = smoothstep(1.0, 0.55, abs(across));',
  '    #if DETAIL >= 1',
  '      col = mix(uBaseAlt, uBase, 0.6 * bNoise(vAt * 7.0) + 0.4 * bNoise(vAt * 45.0));',
  '      col = mix(col, uAccent, 0.5 * smoothstep(0.35, 0.9, bNoise(vec2(vAt.x * 5.0, vAt.y * 3.0 + 7.0))) * side);', // polvo posado
  '    #endif',
  '    float gust = 0.0;',
  '    for (int i = 0; i < 2; i++) {',
  '      float fi = float(i);',
  '      float w = 0.075 - 0.03 * fi;',
  '      float gx = (vAt.x + 0.05 * sin(vAt.y * 3.4 + fi * 2.0 + vAt.x * 5.0)) / w + fi * 0.37;',
  '      float h = bHash(vec2(floor(gx), 3.0 + fi));',
  '      float gy = fract(vAt.y / uSpacing + h - (1.0 + fi) * uPhase);', // 0 cola, 1 cabeza de la veta
  '      float across2 = 1.0 - abs(fract(gx) - 0.5) * 2.0;',
  '      gust += smoothstep(0.0, 0.8, gy) * (1.0 - smoothstep(0.86, 1.0, gy)) * smoothstep(0.15, 0.9, across2) * smoothstep(0.35, 0.8, h) * (0.8 - 0.15 * fi);',
  '    }',
  '    col = mix(col, uAccent * (1.0 + uGlow * 0.5), clamp(gust, 0.0, 1.0) * side);',
  '    float d = chevD(vAt, 0.72);',
  '    col *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.05, d));', // sombra pegada a la flecha: se lee sobre el polvo
  '    col = mix(col, uArrowEdge, 1.0 - smoothstep(-aa, aa, d));',
  '    col = mix(col, uArrow * (1.0 + uGlow * 0.25), 1.0 - smoothstep(-0.02 - aa, -0.02 + aa, d));',
  '    col *= mix(0.72, 1.0, smoothstep(0.0, 0.12, -inner));',
  // marco: tablas cosidas con una pletina en cada junta
  '    vec2 q = abs(vAt) - uHalf;',
  '    float coord = q.x > q.y ? vAt.y : vAt.x;',
  '    float plankK = coord / 0.42;',
  '    frameCol = uFrameC * (0.82 + 0.3 * bHash(vec2(floor(plankK), 7.0)));',
  '    #if DETAIL >= 1',
  '      frameCol *= 0.86 + 0.24 * bNoise(vec2(coord * 9.0, inner * 90.0));',
  '    #endif',
  '    frameCol = mix(frameCol, uFrameAlt, 1.0 - smoothstep(0.05, 0.05 + aa / 0.42, min(fract(plankK), 1.0 - fract(plankK))));',
  '  #elif KIND == 12',
  // rune: losa de piedra oscura con las flechas talladas; dentro del surco corre la luz hacia dir
  '    float grain = 0.5;',
  '    #if DETAIL >= 1',
  '      grain = 0.6 * bNoise(vAt * 9.0) + 0.4 * bNoise(vAt * 46.0);',
  '    #endif',
  '    col = mix(uBaseAlt, uBase, grain);',
  // juntas de tres losas a lo ancho y canto gastado
  '    float jx = abs(abs(vAt.x) - uHalf.x / 3.0);',
  '    col *= mix(0.4, 1.0, smoothstep(0.004, 0.012 + aa, jx));',
  '    col *= mix(0.6, 1.0, smoothstep(0.0, 0.07, -inner));',
  // flechas quietas (están talladas): cheurón doble por losa, con su punta y dos trazos de runa
  '    vec2 q = vec2((fract((vAt.x + uHalf.x) / (uHalf.x * 2.0 / 3.0)) - 0.5) * (uHalf.x * 2.0 / 3.0), vAt.y);',
  '    float d = 1.0;',
  '    for (int i = 0; i < 2; i++) {',
  '      vec2 k = vec2(abs(q.x), q.y + abs(q.x) * 0.8 - (float(i) * 0.3 - 0.02) * uHalf.y * 2.0);',
  '      d = min(d, max(abs(k.y) * 0.78 - 0.026, k.x - 0.24));',
  '    }',
  '    d = min(d, max(abs(q.x) - 0.016, abs(q.y + uHalf.y * 0.56) - uHalf.y * 0.26));',
  '    d = min(d, max(abs(abs(q.x) - 0.12) - 0.012, abs(q.y + uHalf.y * 0.62) - uHalf.y * 0.13));',
  '    float run = pow(0.5 + 0.5 * cos(6.2831853 * (vAt.y / (uHalf.y * 2.0) - uPhase)), 3.0);',
  '    col *= mix(0.35, 1.0, smoothstep(0.0, 0.022 + aa, d));', // hondura del surco
  '    col += uArrow * uGlow * (0.1 + 0.3 * run) * exp(-max(d, 0.0) / 0.035);',
  '    col = mix(col, mix(uArrow, uArrowEdge, run * 0.6) * (0.55 + 0.45 * run), 1.0 - smoothstep(-aa, aa, d));',
  '    frameCol = mix(uFrameAlt, uFrameC, 0.35 + 0.5 * grain);',
  '  #endif',
  '  col = mix(frameCol, col, pad);',
  '  col = mix(col, uFrameAlt * 0.6, step(0.5, vSide));', // bisel: el canto del marco, más oscuro
  '  return col;',
  '}',
  '#endif',
  'void main() {',
  '  #if KIND >= 6',
  '  vec3 col = boostStyle();',
  '  #else',
  '  float aa = max(fwidth(vAt.x), 0.002);',
  '  float inner = rrect(vAt, uHalf, 0.02);',
  '  float pad = 1.0 - smoothstep(-aa, aa, inner);', // 1 dentro de la zona física
  // --- suelo del tema ---
  '  vec3 col = uBase;',
  '  float across = vAt.x / uHalf.x;', // -1..1
  '  #if KIND == 1', // hielo: vetas en la dirección del impulso y brillo central
  '    col = mix(uBaseAlt, uBase, 0.55 + 0.45 * cos(across * 1.4));',
  '    #if DETAIL >= 1',
  '      col = mix(col, uAccent, 0.18 * smoothstep(0.55, 0.95, bNoise(vec2(vAt.x * 22.0, vAt.y * 2.0))));',
  '    #endif',
  '  #elif KIND == 2', // tablas a lo largo, con juntas
  '    float plank = vAt.x / 0.16;',
  '    float seam = smoothstep(0.0, 0.08, abs(fract(plank) - 0.5) * 2.0 - 0.86);',
  '    col = mix(uBase, uBaseAlt, 0.35 * bHash(vec2(floor(plank), 3.0)));',
  '    #if DETAIL >= 1',
  '      col *= 0.9 + 0.2 * bNoise(vec2(plank * 3.0, vAt.y * 9.0));',
  '    #endif',
  '    col = mix(col, uBaseAlt * 0.6, seam);',
  '  #endif',
  // --- flechas (cheurones) que corren hacia +a lo largo ---
  '  float s = vAt.y / uSpacing + abs(across) * 0.55 - uPhase;',
  '  float f = fract(s);',
  '  float band = smoothstep(0.0, 0.05, f) * (1.0 - smoothstep(0.32, 0.38, f));',
  '  float edge = band * (1.0 - smoothstep(0.04, 0.12, f) * (1.0 - smoothstep(0.24, 0.32, f)));',
  '  float inside = 1.0 - smoothstep(0.78, 0.86, abs(across));', // las flechas no tocan el marco
  '  float arrow = band * inside;',
  '  vec3 arrowCol = mix(uArrow, uArrowEdge, edge);',
  '  #if KIND == 5', // hoyo 15: el pulso de antes recorre la flecha hacia el impulso
  '    float pulse = 0.7 + 0.5 * pow(0.5 + 0.5 * sin(vAt.y / (2.0 * uHalf.x) * 7.0 - uPulse), 3.0);',
  '    col *= pulse;',
  '    arrowCol *= pulse;',
  '  #endif',
  '  arrowCol *= 1.0 + uGlow * 0.6;',
  '  col = mix(col, arrowCol, arrow);',
  '  #if DETAIL >= 2 && (KIND == 1 || KIND == 2)', // destellos de escarcha o de plancton
  '    vec2 gc = floor(vAt / 0.05);',
  '    float tw = 0.5 + 0.5 * sin(6.2831853 * (uTwinkle * 7.0 + bHash(gc + 3.0)));',
  '    float glint = step(0.93, bHash(gc)) * tw * (1.0 - smoothstep(0.004, 0.012, length(fract(vAt / 0.05) - 0.5) * 0.05));',
  '    col = mix(col, uAccent, glint);',
  '  #endif',
  // --- marco: cara del marco, con el canto interior más oscuro (bisel pintado) ---
  '  float bevel = smoothstep(0.0, uFrame * 0.45, inner);',
  '  vec3 frameCol = mix(uFrameAlt, uFrameC, bevel);',
  '  col = mix(frameCol, col, pad);',
  // bisel: el canto del marco, más oscuro (sin luces, la sombra va pintada)
  '  col = mix(col, uFrameAlt * 0.6, step(0.5, vSide));',
  '  #endif',
  '  gl_FragColor = vec4(col, 1.0);',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '  #include <fog_fragment>',
  '}',
].join('\n');

/**
 * Acelerador de una pista: placa con el centro de su zona física en el origen y la base (el green) en y = 0. El
 * llamante lo coloca en (b.x, suelo + BOOST_LIFT, b.z).
 * @param {{ w: number, d: number, dir: [number, number], pieces?: object[] }} b el acelerador de courses.js. Con `pieces`
 *   (modo carrera) la placa sigue sus cuadriláteros convexos: curva, con el mismo marco, bisel y animación
 * @param {{ level?: string, style: object, cyber?: boolean }} opts calidad, ficha (theme.decor.boost) y hoyo 15
 * @returns {{ group: THREE.Group, mesh: THREE.Mesh, update(t: number): void, dispose(): void }}
 */
export function makeBoost(b, { level, style, cyber = false, bias = false } = {}) {
  const lv = decorLevel(level);
  const F = BOOST_FRAME;
  const H = BOOST_TOP, S = -BOOST_SINK, E = BOOST_BEVEL;
  const pos = [], nor = [], aAt = [], side = [];
  const n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  // un cuadrilátero (a, b, c, d en orden) como dos triángulos, con la cara hacia `out` y la normal plana. `ats` (opcional):
  // las coordenadas (a lo ancho, a lo largo) de cada vértice; sin ellas se proyectan sobre los ejes de dir
  const [dx, dz] = b.dir;
  const quad = (q, out, sd, ats) => {
    const v = q.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const a = ats ?? q.map(([x, , z]) => [x * -dz + z * dx, x * dx + z * dz]);
    n.crossVectors(e1.subVectors(v[1], v[0]), e2.subVectors(v[2], v[0])).normalize();
    if (n.dot(out) < 0) v.reverse(), a.reverse(), n.negate();
    for (const k of [0, 1, 2, 0, 2, 3]) {
      pos.push(v[k].x, v[k].y, v[k].z);
      nor.push(n.x, n.y, n.z);
      aAt.push(...a[k]);
      side.push(sd);
    }
  };
  let halfAcross, halfAlong;
  if (b.pieces) {
    // Curvo (modo carrera): una placa que sigue las piezas de la física. Secciones transversales (borde izquierdo y derecho
    // compartidos entre piezas contiguas: sin rendijas); a lo largo = metros de línea central desde el centro (p.s).
    const ps = b.pieces, K = ps.length;
    const secs = [];
    for (let k = 0; k <= K; k++) {
      const L = k < K ? ps[k].p[0] : ps[k - 1].p[1], R = k < K ? ps[k].p[3] : ps[k - 1].p[2];
      const s = k < K ? ps[k].s[0] : ps[k - 1].s[1];
      const wx = L[0] - R[0], wz = L[1] - R[1], len = Math.hypot(wx, wz);
      const nx = wx / len, nz = wz / len, tx = nz, tz = -nx; // normal hacia el lado izquierdo y tangente (sentido de carrera)
      const half = len / 2, end = k === 0 ? -1 : k === K ? 1 : 0;
      const pt = (sg, ex, ey) => [(sg > 0 ? L[0] : R[0]) - b.x + sg * nx * ex + tx * ey, (sg > 0 ? L[1] : R[1]) - b.z + sg * nz * ex + tz * ey];
      // contorno (marco por fuera de la zona física) y pie del bisel (enterrado, más fuera aún)
      const top = [1, -1].map((sg) => pt(sg, F, end * F));
      const foot = [1, -1].map((sg) => pt(sg, F + E, end * (F + E)));
      secs.push({ top, foot, nx, nz, tx, tz, end, s, lat: half + F, latF: half + F + E });
    }
    const Y = (p, y) => [p[0], y, p[1]];
    const sc = (k) => secs[k];
    for (let k = 0; k < K; k++) {
      const a = sc(k), c = sc(k + 1);
      const sA = a.s + a.end * F, sB = c.s + c.end * F;
      quad([Y(a.top[0], H), Y(c.top[0], H), Y(c.top[1], H), Y(a.top[1], H)], new THREE.Vector3(0, 1, 0), 0,
        [[a.lat, sA], [c.lat, sB], [-c.lat, sB], [-a.lat, sA]]);
      for (const [i, sg] of [[0, 1], [1, -1]]) {
        quad([Y(a.top[i], H), Y(c.top[i], H), Y(c.foot[i], S), Y(a.foot[i], S)], new THREE.Vector3(sg * a.nx, 0.5, sg * a.nz), 1,
          [[sg * a.lat, sA], [sg * c.lat, sB], [sg * c.latF, sB + c.end * E], [sg * a.latF, sA + a.end * E]]);
      }
    }
    for (const k of [0, K]) {
      const a = sc(k), sg = a.end;
      quad([Y(a.top[0], H), Y(a.top[1], H), Y(a.foot[1], S), Y(a.foot[0], S)], new THREE.Vector3(sg * a.tx, 0.5, sg * a.tz), 1,
        [[a.lat, a.s + sg * F], [-a.lat, a.s + sg * F], [-a.latF, a.s + sg * (F + E)], [a.latF, a.s + sg * (F + E)]]);
    }
    halfAcross = b.w / 2;
    halfAlong = b.d / 2;
  } else {
    const x0 = -b.w / 2 - F, x1 = b.w / 2 + F, z0 = -b.d / 2 - F, z1 = b.d / 2 + F;
    // cara de arriba
    quad([[x0, H, z1], [x1, H, z1], [x1, H, z0], [x0, H, z0]], new THREE.Vector3(0, 1, 0), 0);
    // bisel: de cada borde de arriba al pie, que sale E por fuera y baja hasta S (las esquinas comparten vértices: cerrado)
    quad([[x0, H, z0], [x1, H, z0], [x1 + E, S, z0 - E], [x0 - E, S, z0 - E]], new THREE.Vector3(0, 0.5, -1), 1);
    quad([[x1, H, z1], [x0, H, z1], [x0 - E, S, z1 + E], [x1 + E, S, z1 + E]], new THREE.Vector3(0, 0.5, 1), 1);
    quad([[x0, H, z1], [x0, H, z0], [x0 - E, S, z0 - E], [x0 - E, S, z1 + E]], new THREE.Vector3(-1, 0.5, 0), 1);
    quad([[x1, H, z0], [x1, H, z1], [x1 + E, S, z1 + E], [x1 + E, S, z0 - E]], new THREE.Vector3(1, 0.5, 0), 1);
    // semiancho y semilargo según la dirección
    const alongX = dx !== 0;
    halfAcross = (alongX ? b.d : b.w) / 2;
    halfAlong = (alongX ? b.w : b.d) / 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('aAt', new THREE.Float32BufferAttribute(aAt, 2));
  geo.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
  geo.computeBoundingSphere();
  const spacing = Math.max(0.24, halfAcross * 0.9);
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uHalf: { value: new THREE.Vector2(halfAcross, halfAlong) },
        uFrame: { value: F },
        uPhase: { value: 0 },
        uPulse: { value: 0 },
        uTwinkle: { value: 0 },
        uSpacing: { value: spacing },
        uGlow: { value: style.glow ?? 0 },
        uBase: { value: new THREE.Color(style.base) },
        uBaseAlt: { value: new THREE.Color(style.baseAlt) },
        uArrow: { value: new THREE.Color(style.arrow) },
        uArrowEdge: { value: new THREE.Color(style.arrowEdge) },
        uFrameC: { value: new THREE.Color(style.frame) },
        uFrameAlt: { value: new THREE.Color(style.frameAlt) },
        uAccent: { value: new THREE.Color(style.accent) },
        ...(style.kind === 'racing' ? { uBreath: { value: 0 } } : {}),
      },
    ]),
    defines: { KIND: KINDS[style.kind] ?? 0, DETAIL: DETAIL[lv] },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    fog: true,
    // hoyo 15: gana al césped a distancia (1 mm no basta con la profundidad de 24 bits), como el pad de antes
    ...(cyber || bias ? { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 } : {}),
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'track-boost';
  mesh.raycast = () => {}; // solo es dibujo
  const group = new THREE.Group();
  group.add(mesh);
  const u = mat.uniforms;
  const speed = style.speed ?? 1.4;
  // pulso de antes: sin(vMapUv.y * 7 - t * 9) con vMapUv.y = a lo largo / w - 1,5 t (repeat d/w, offset -1,5 t)
  const pulse = !!style.pulse;
  return {
    group,
    mesh,
    update(t) {
      u.uPhase.value = ((t * speed) / spacing) % 1;
      if (pulse) u.uPulse.value = (t * (9 + 1.5 * 7)) % (Math.PI * 2);
      u.uTwinkle.value = (t % TWINKLE_PERIOD) / TWINKLE_PERIOD;
      if (u.uBreath) u.uBreath.value = (t * 2.4) % (Math.PI * 2);
    },
    dispose: () => disposeDecor(group),
  };
}
