// Oído del hoyo en La Plaza de Las Ventas: clarín al empezar, toros cerca, latigazo de la muleta y contra qué ha dado la bola.
// Misma forma que fortalezaObstaculos.js, para que GolfGame.js use los dos igual. No usa WebAudio ni Three.js.
import { WALL_HALF, moverPos, windmillBlocks } from '../physics.js';

const TORO = { alcance: 4.6, resoplido: 0.6, pezunas: 0.5, descanso: 5 }; // alcance en m y descanso en s de cada toro
const MULETA = { alcance: 10, vol: 0.85 };
const ROCE = 0.35; // m entre la bola y la pieza para dar el choque por suyo
const TUNEL = [-5, -19]; // z en que la bola deja el ruedo y en que sale a la explanada

export function createVentasSound(course, play) {
  const toros = (course.movers ?? []).map((m) => ({ m, x: m.x, z: m.z, v: 0, libre: -1e9, turno: 0 }));
  const muletas = (course.windmills ?? []).map((w) => ({ w, cerrada: null, golpes: 0, ultimo: -1e9 }));
  const donde = { interior: 0, agua: 0 };
  let reloj = -1, abierta = false;

  return {
    /** En cada fotograma. `activo` false (pausa, intro, hoyo acabado): sigue mirando, pero calla. */
    update(t, ball, activo) {
      if (t < reloj) { // el hoyo ha vuelto a empezar
        abierta = false;
        for (const o of toros) o.libre = -1e9;
        for (const o of muletas) { o.cerrada = null; o.golpes = 0; o.ultimo = -1e9; }
      }
      const dt = t - reloj;
      reloj = t;
      if (activo && !abierta) {
        abierta = play('clarin', 0.6, ball.x, ball.z) !== false; // sin audio todavía (falta el primer toque): se reintenta
      }
      for (const o of toros) {
        const p = moverPos(o.m, t);
        if (dt > 0) o.v = Math.hypot(p.x - o.x, p.z - o.z) / dt;
        o.x = p.x;
        o.z = p.z;
        const cerca = 1 - Math.hypot(ball.x - o.x, ball.z - o.z) / TORO.alcance;
        if (!activo || t < o.libre || cerca <= 0) continue;
        o.libre = t + TORO.descanso;
        // galopa si va lanzado; en los extremos, casi parado, resopla
        const que = o.v > 0.6 * o.m.speed * o.m.range ? 'pezunas' : 'resoplido';
        play(que, TORO[que] * Math.min(1, cerca * 1.6), o.x, o.z);
      }
      for (const o of muletas) {
        const cierra = windmillBlocks(o.w, t), cae = cierra && o.cerrada === false;
        o.cerrada = cierra;
        if (!cae || !activo) continue;
        const cerca = 1 - Math.hypot(ball.x - o.w.x, ball.z - o.w.gateZ) / MULETA.alcance;
        if (cerca <= 0) { o.golpes = 0; continue; }
        if (t - o.ultimo > 15) o.golpes = 0;
        o.ultimo = t;
        play('muleta', MULETA.vol * Math.min(1, cerca * 1.3) ** 1.5 * Math.max(0.5, 1 - 0.12 * o.golpes++), o.w.x, o.w.gateZ); // afloja si la bola espera delante
      }
    },
    /** El aviso de golpe del motor (onStrike) no suena: la muleta ya la lleva update. */
    rastrillo: () => 0,
    /** Contra qué ha dado la bola: 'toro', 'banderilla', 'muleta' o 'wall' (la barrera). */
    choque(t, ball) {
      for (const m of course.movers ?? []) {
        const p = moverPos(m, t);
        if (Math.abs(ball.x - p.x) < m.w / 2 + ROCE && Math.abs(ball.z - p.z) < m.d / 2 + ROCE) return 'toro';
      }
      for (const s of course.spinners ?? []) {
        const a = s.speed * t + (s.phase ?? 0), ux = Math.cos(a), uz = Math.sin(a), bx = ball.x - s.x, bz = ball.z - s.z;
        const k = Math.max(-s.len / 2, Math.min(s.len / 2, bx * ux + bz * uz));
        if (Math.hypot(bx - k * ux, bz - k * uz) < (s.half ?? WALL_HALF) + ROCE) return 'banderilla';
      }
      for (const w of course.windmills ?? []) if (windmillBlocks(w, t) && Math.abs(ball.x - w.x) < w.w / 2 && Math.abs(ball.z - w.gateZ) < (w.half ?? 0.08) + ROCE) return 'muleta';
      return 'wall';
    },
    agua: () => 'mar', // aquí no hay agua: suena la caída de siempre
    /** Para el ambiente: 0 en el ruedo, 1 en la explanada, poco a poco por el túnel. */
    lugar(ball) {
      const k = Math.min(1, Math.max(0, (ball.z - TUNEL[0]) / (TUNEL[1] - TUNEL[0])));
      donde.interior = k * k * (3 - 2 * k);
      return donde;
    },
    tension: () => null,
  };
}
