// Puntos de arcos y círculos para el trazado de los hoyos (outline, tiers.poly y walls de courses.js). Módulo puro: sin
// three ni DOM, lo leen también la física y el servidor.
//
// - Ángulos en radianes, en planta: 0 apunta a +x y crece hacia +z (en pantalla, hacia el jugador).
// - Los puntos salen redondeados al milímetro: así el último decimal del seno, que cambia de un motor de JavaScript a
//   otro, no llega a la física, y un extremo coincide exactamente con el punto escrito a mano (los muros se empalman por
//   coordenada exacta).

/** Giro máximo entre dos cuerdas seguidas (rad): 18°, dentro de lo que los muros dibujan como curva lisa. */
export const ARC_MAX_TURN = Math.PI / 10;
/** Largo máximo de cada cuerda por defecto (m). */
export const ARC_STEP = 0.4;

const TAU = Math.PI * 2;
const mm = (v) => Math.round(v * 1000) / 1000 + 0; // + 0: sin ceros negativos

/**
 * Puntos [x, z] de un arco de centro (cx, cz) y radio r, de a0 a a1 (si a1 < a0, en el otro sentido). step: largo máximo
 * de cada cuerda (m); el arco se parte en trozos iguales. Incluye los dos extremos, salvo en la vuelta entera
 * (|a1 - a0| >= 2π), que va sin repetir el primero: vale tal cual como outline.
 */
export function arcPoints(cx, cz, r, a0 = 0, a1 = TAU, step = ARC_STEP) {
  if (![cx, cz, r, a0, a1, step].every(Number.isFinite) || !(r > 0) || !(step > 0)) throw new Error('arcPoints: centro, radio, ángulos o paso no válidos');
  const full = Math.abs(a1 - a0) >= TAU - 1e-9;
  const span = full ? Math.sign(a1 - a0) * TAU : a1 - a0;
  const n = Math.max(1, Math.ceil((r * Math.abs(span)) / step - 1e-9), Math.ceil(Math.abs(span) / ARC_MAX_TURN - 1e-9));
  const out = [];
  for (let k = 0; k < (full ? n : n + 1); k++) {
    const a = a0 + (span * k) / n;
    out.push([mm(cx + r * Math.cos(a)), mm(cz + r * Math.sin(a))]);
  }
  return out;
}

/** Círculo entero, sin repetir el primer punto. */
export const circlePoints = (cx, cz, r, step = ARC_STEP) => arcPoints(cx, cz, r, 0, TAU, step);

/**
 * Muros sueltos (walls) que recorren una lista de puntos: [[p0, p1], [p1, p2], ...]; closed: vuelve al primero. Un punto
 * repetido seguido (recta que acaba donde empieza un arco) cuenta una vez: no sale un muro de largo cero.
 */
export function wallsAlong(list, closed = false) {
  const points = list.filter((p, i) => i === 0 || String(p) !== String(list[i - 1]));
  const n = points.length, out = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) out.push([points[i], points[(i + 1) % n]]);
  return out;
}
