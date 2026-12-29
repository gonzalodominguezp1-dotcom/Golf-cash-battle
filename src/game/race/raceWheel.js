// Modo carrera: el volante. Al pulsar se fija el centro; cuanto más se aparta el ratón o el dedo a los lados, más gira.
// Sin DOM: GolfGame le pasa los píxeles que se mueve.

const DEAD = 0.05; // junto al centro va recta
const CURVE = 1.7; // suave cerca del centro, entero en el tope

/** Volante nuevo. width: ancho de la pantalla; aim: sensibilidad de apuntado de Ajustes (negativa = invertido). */
export function grabWheel({ id, x = 0, width, aim = 1 }) {
  const range = Math.min(280, Math.max(100, (width || 1) * 0.3)) / Math.max(0.1, Math.abs(aim));
  return { id, x, range, dir: aim < 0 ? -1 : 1, off: 0 };
}

/** Mueve el volante dx píxeles. Tiene tope: al volver responde al momento, sin deshacer todo lo que se pasó. */
export function turnWheel(w, dx) {
  if (Number.isFinite(dx)) w.off = Math.min(w.range, Math.max(-w.range, w.off + dx));
}

/** Giro de -1 (izquierda) a 1 (derecha). Sin volante, 0. */
export function wheelSteer(w) {
  if (!w) return 0;
  const u = Math.abs(w.off) / w.range;
  if (u <= DEAD) return 0;
  return Math.sign(w.off) * w.dir * ((u - DEAD) / (1 - DEAD)) ** CURVE;
}
