// Oído del hoyo en La Tumba del Faraón: cuándo suena cada bloque y qué se ha tragado la bola.
// Misma forma que ventasObstaculos.js, para que GolfGame.js use todos igual. No usa WebAudio ni Three.js.
import { insidePoly } from '../physics.js';
import { GOLPE_S } from './tumbaSfx.js';

const TAU = Math.PI * 2;
const BLOQUE = { alcance: 7.5, vol: 0.7 }; // alcance en m

export function createTumbaSound(course, play) {
  const movers = course.movers ?? [], zs = movers.map((m) => m.z);
  const eje = (Math.min(...zs) + Math.max(...zs)) / 2; // el del corredor: cada bloque golpea en el extremo que queda más cerca
  const bloques = movers.map((m) => ({ m, z: m.z + Math.sign(eje - m.z) * m.range, sale: Math.sign(eje - m.z) || 1, vuelta: null }));
  let reloj = -1;

  return {
    /** En cada fotograma. `activo` false (pausa, intro, hoyo acabado): sigue contando, pero calla. */
    update(t, ball, activo) {
      if (t < reloj) for (const o of bloques) o.vuelta = null; // el hoyo ha vuelto a empezar
      reloj = t;
      for (const o of bloques) {
        // el efecto arranca GOLPE_S antes de que el bloque llegue al tope, para que el golpe caiga justo ahí
        const vuelta = Math.floor(((t + GOLPE_S) * o.m.speed + (o.m.phase ?? 0) - (o.sale * Math.PI) / 2) / TAU);
        const toca = o.vuelta !== null && vuelta > o.vuelta;
        o.vuelta = vuelta;
        if (!toca || !activo) continue;
        const cerca = 1 - Math.hypot(ball.x - o.m.x, ball.z - o.z) / BLOQUE.alcance;
        if (cerca > 0) play('bloque', BLOQUE.vol * Math.min(1, cerca * 1.4) ** 1.3, o.m.x, o.z);
      }
    },
    /** Dónde ha caído la bola (r.lava cuando r.pit): 'traga' en las arenas movedizas, 'fall' en el abismo. */
    foso(x, z) {
      const arena = (course.pits ?? []).some((p) => p.kind === 'quicksand' && (Math.hypot(x - p.x, z - p.z) <= p.r + 0.1 || (p.poly && insidePoly(p.poly, x, z))));
      return arena ? 'traga' : 'fall';
    },
    rastrillo: () => 0,
    choque: () => 'wall',
    agua: () => 'fall', // aquí no hay agua
    lugar: () => null,
    tension: () => null,
  };
}
