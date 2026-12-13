// Línea de tiempo del giro de la ruleta: pura (sin DOM ni three.js) y determinista, así se prueba sin pantalla.
//
// Ángulos en radianes con 0 arriba (las 12) y creciendo en sentido horario, como se dibuja en el canvas.
// La rueda gira en sentido horario y frena; la bola da vueltas al revés (respecto a la rueda), baja por la pista y se
// queda en el bolsillo del número que ya ha salido. Se calcula en el ángulo RELATIVO a la rueda: al final la bola está
// exactamente en el centro de su bolsillo, sea cual sea el giro de la rueda.
import { WHEEL_ORDER } from './rouletteCourse.js';

export const TAU = Math.PI * 2;
export const POCKETS = WHEEL_ORDER.length; // 37
export const POCKET_ANGLE = TAU / POCKETS;
export const SPIN_SECONDS = 6.4;

/** Radios (fracción del radio de la rueda): la pista de la bola, el centro de los bolsillos y su rebote final. */
export const TRACK_R = 0.9;
export const POCKET_R = 0.69;

const easeOut = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/** Ángulo (en el marco de la rueda) del centro del bolsillo de un número. */
export function pocketCenter(number) {
  const i = WHEEL_ORDER.indexOf(number);
  if (i < 0) throw new RangeError(`número de ruleta fuera de 0-36: ${number}`);
  return (i + 0.5) * POCKET_ANGLE;
}

/**
 * Plan del giro para un número ya decidido. `rand` ([0, 1)) solo varía el aspecto (vueltas y arranque), nunca el
 * resultado.
 */
export function spinPlan(number, { rand = Math.random, seconds = SPIN_SECONDS } = {}) {
  return {
    number,
    seconds,
    wheelStart: rand() * TAU,
    wheelTurns: 2.4 + rand() * 0.8,
    ballTurns: 6 + Math.floor(rand() * 3) + rand() * 0.9,
    pocket: pocketCenter(number),
  };
}

/** Estado en el instante t (s): ángulo de la rueda, de la bola (absoluto), radio de la bola y si ya ha terminado. */
export function spinState(plan, t) {
  const x = Math.min(1, Math.max(0, t / plan.seconds));
  const wheel = plan.wheelStart + plan.wheelTurns * TAU * easeOut(x);
  // ángulo de la bola respecto a la rueda: empieza lejos y acaba en el bolsillo (sin velocidad relativa al final)
  const rel = plan.pocket + plan.ballTurns * TAU * (1 - easeOut(x));
  // la bola baja de la pista al bolsillo a partir del 62 % y rebota un poco antes de quedarse
  const drop = smooth((x - 0.62) / 0.3);
  let radius = TRACK_R + (POCKET_R - TRACK_R) * drop;
  if (x > 0.84 && x < 1) radius += (0.035 * Math.sin((x - 0.84) * 40) * (1 - x)) / 0.16;
  if (x >= 1) radius = POCKET_R;
  return { wheel, rel, ball: wheel + rel, radius, done: x >= 1, progress: x };
}

/** Número del bolsillo que hay bajo la bola en el estado dado (para probar que acaba en el ganador). */
export function pocketUnderBall(state) {
  const rel = ((state.rel % TAU) + TAU) % TAU;
  return WHEEL_ORDER[Math.floor(rel / POCKET_ANGLE) % POCKETS];
}

/** Con movimiento reducido o al saltar: el estado final, sin animación. */
export const finalState = (plan) => spinState(plan, plan.seconds);
