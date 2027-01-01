import { DT, isMoving, movingPartsReach, newBall, segmentsOf, shotVelocity, step, quantizeShot } from './physics.js';

// Repite un hoyo a partir de los golpes del jugador. El servidor lo usa para
// calcular los golpes de verdad: el cliente solo manda qué tiro hizo y cuándo.
//
// Cada golpe es { tick, yaw, power }: tick es el número de pasos de física
// que llevaba el hoyo cuando se soltó el dedo.

export const MAX_HOLE_TICKS = 120 * 60 * 10; // 10 minutos por hoyo
// Tope de golpes que acepta el servidor en una petición (solo protege el tamaño). El máximo real de cada hoyo
// es course.maxStrokes (hasta 30 en El Gran Estadio) y lo comprueba replayHole; no debe ser menor que ninguno.
export const MAX_SHOTS_PER_HOLE = 40;
const SETTLE_TICKS = 120 * 30; // tras el último golpe se espera a que pare la bola

/**
 * Devuelve { ok, reason?, strokes, sunk, sunkTick, timedOut, distance, waits }.
 * distance es lo que queda hasta el hoyo cuando la
 * bola se para. sunkTick es el paso en el que entró (para el contador de
 * tiempo). waits[i] son los pasos que llevaba la bola parada antes del golpe i
 * (el antibots lo usa para ver si alguien tira sin pararse a apuntar).
 *
 * endTick: el cliente se quedó sin tiempo en ese paso. Lo que no entre hasta
 * entonces queda descalificado (timedOut) y cuenta como maxStrokes.
 */
export function replayHole(course, shots, { maxStrokes: base = 8, endTick = null } = {}) {
  // los hoyos largos llevan su propio máximo de golpes
  const maxStrokes = course.maxStrokes ?? base;
  const fail = (reason) => ({ ok: false, reason, strokes: 0, sunk: false, sunkTick: null, timedOut: false, distance: null, waits: [] });
  const timed = endTick !== null && endTick !== undefined;
  if (timed && (!Number.isInteger(endTick) || endTick < 1 || endTick > MAX_HOLE_TICKS)) return fail('bad_end');
  if (!Array.isArray(shots) || (shots.length === 0 && !timed)) return fail('no_shots');
  if (shots.length > maxStrokes) return fail('too_many_shots');
  let prev = -1;
  for (const s of shots) {
    if (!s || !Number.isInteger(s.tick) || s.tick <= prev || s.tick > MAX_HOLE_TICKS) return fail('bad_tick');
    if (timed && s.tick >= endTick) return fail('bad_tick');
    if (!Number.isFinite(s.yaw) || !Number.isFinite(s.power) || Math.abs(s.yaw) > 1e4) return fail('bad_shot');
    const q = quantizeShot(s.yaw, s.power);
    if (q.yaw !== s.yaw || q.power !== s.power || s.power < 0.05) return fail('bad_shot');
    prev = s.tick;
  }

  const segs = segmentsOf(course);
  const ball = newBall(course.tee[0], course.tee[1]);
  const dist = () => Math.sqrt((ball.x - course.cup[0]) * (ball.x - course.cup[0]) + (ball.z - course.cup[1]) * (ball.z - course.cup[1]));
  const end = timed ? endTick - 1 : shots[shots.length - 1].tick + SETTLE_TICKS;
  const timeout = () => ({ ok: true, strokes: maxStrokes, sunk: false, sunkTick: null, timedOut: true, distance: dist(), waits });
  const waits = [];
  let restSince = 0;
  let next = 0;
  for (let tick = 0; tick <= end; tick++) {
    if (next < shots.length && shots[next].tick === tick) {
      // como en el juego: solo se puede golpear con la bola parada
      if (isMoving(ball)) return fail('ball_moving');
      waits.push(tick - restSince);
      const v = shotVelocity(shots[next].yaw, shots[next].power);
      ball.vx = v.vx;
      ball.vz = v.vz;
      next++;
    }
    const wasMoving = isMoving(ball), x = ball.x, z = ball.z;
    const r = step(course, segs, ball, (tick + 1) * DT, DT);
    if (r.sunk) {
      if (next < shots.length) return fail('shots_after_sunk');
      return { ok: true, strokes: shots.length, sunk: true, sunkTick: tick + 1, timedOut: false, distance: 0, waits };
    }
    if (wasMoving && !isMoving(ball)) restSince = tick + 1;
    // parada, sin que este paso la haya tocado y sin nada móvil a su alcance: seguirá igual hasta el próximo golpe. Se
    // salta la espera (la mayor parte de los pasos de un hoyo) y el resultado es el mismo
    if (!wasMoving && !isMoving(ball) && ball.x === x && ball.z === z && !movingPartsReach(course, x, z)) {
      tick = Math.min(next < shots.length ? shots[next].tick : Infinity, end + 1) - 1;
    }
    if (next === shots.length && wasMoving && !isMoving(ball)) {
      // la bola se ha parado tras el último golpe
      if (shots.length >= maxStrokes) return { ok: true, strokes: maxStrokes, sunk: false, sunkTick: null, timedOut: false, distance: dist(), waits };
    }
  }
  if (next < shots.length) return fail('bad_tick');
  if (timed) return timeout();
  // el hoyo no está terminado: faltan golpes
  return fail('unfinished');
}
