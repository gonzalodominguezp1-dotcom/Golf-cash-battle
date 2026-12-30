// Oído de los obstáculos de La Fortaleza de los Espectros: mira por dónde van y pide su efecto solo al pasar cerca de la
// bola. No usa WebAudio ni Three.js: `play(efecto, volumen, x, z)` lo pone GolfGame.js.
import { WALL_HALF, windmillBlocks } from '../physics.js';
import { MAZMORRA, cercaDeLaCima, lugar } from './fortalezaZonas.js';

const TAU = Math.PI * 2;
// alcance (m), volumen al lado y descanso (s) de cada obstáculo: lo que evita que canse
const OIDO = {
  reja: { alcance: 6, vol: 0.5, descanso: 6 },
  pendulo: { alcance: 5.5, vol: 0.65, descanso: 2 },
  cadena: { alcance: 5, vol: 0.5, descanso: 3.5 },
  susurro: { alcance: 3, vol: 0.6, descanso: 7 },
};
const PASO_PENDULO = 0.42; // s: su sonido empieza antes, para que la hoja corte el aire justo al pasar por el centro (fortalezaSfx.js)
const VIGIA = { x: -9, z: -19, alcance: 7 }; // el espectro que se ve al fondo de la galería: no se mueve ni choca
const ROCE = 0.35; // m entre la bola y el hierro para dar el choque por suyo

/** Qué es cada bloque móvil, por su forma: los que van en z son péndulos; los finos, rejas; el otro, el espectro. */
export const tipoDeBloque = (m) => (m.axis === 'z' ? 'pendulo' : Math.min(m.w, m.d) < 0.4 ? 'reja' : 'susurro');

export function createFortalezaSound(course, play) {
  const lista = [
    ...(course.movers ?? []).map((m) => ({ m, tipo: tipoDeBloque(m), antes: NaN, libre: -1e9, x: m.x, z: m.z })),
    ...(course.spinners ?? []).map((m) => ({ m, tipo: 'cadena', antes: NaN, baja: false, libre: -1e9, x: m.x, z: m.z })),
    { m: null, tipo: 'susurro', antes: NaN, libre: -1e9, x: VIGIA.x, z: VIGIA.z },
  ];
  const donde = { interior: 0, agua: 0 };
  let golpes = 0, ultimo = -1e9, reloj = 0;

  /** Coloca el obstáculo en `t` y dice si acaba de hacer el gesto que suena. */
  const gesto = (o, t, ball) => {
    const { m } = o, antes = o.antes;
    if (!m) return true;
    if (o.tipo === 'cadena') {
      // la bola de hierro: la punta que pasa por delante de la bola de golf
      const a = m.speed * t, dx = (Math.cos(a) * m.len) / 2, dz = (Math.sin(a) * m.len) / 2;
      const lado = Math.hypot(ball.x - m.x - dx, ball.z - m.z - dz) <= Math.hypot(ball.x - m.x + dx, ball.z - m.z + dz) ? 1 : -1;
      o.x = m.x + dx * lado;
      o.z = m.z + dz * lado;
      const d = Math.hypot(ball.x - o.x, ball.z - o.z), pasa = o.baja && d > antes;
      if (d !== antes) o.baja = d < antes;
      o.antes = d;
      return pasa;
    }
    const ph = t * m.speed + (m.phase ?? 0), off = Math.sin(ph) * m.range;
    o.x = m.axis === 'x' ? m.x + off : m.x;
    o.z = m.axis === 'x' ? m.z : m.z + off;
    if (o.tipo === 'susurro') return true; // basta con estar cerca
    // la reja chirría al arrancar desde un tope (una vez por vuelta); el péndulo, en cada paso por el centro
    const ahora = Math.floor(o.tipo === 'reja' ? (ph - Math.PI / 2) / TAU : (ph + m.speed * PASO_PENDULO) / Math.PI);
    o.antes = ahora;
    return ahora > antes;
  };

  return {
    /** En cada fotograma. `activo` false (pausa, hoyo acabado): sigue mirando, pero calla. */
    update(t, ball, activo) {
      if (t < reloj) for (const o of lista) { o.antes = NaN; o.libre = -1e9; } // el hoyo ha vuelto a empezar
      reloj = t;
      for (const o of lista) {
        if (!gesto(o, t, ball) || !activo || t < o.libre) continue;
        const { alcance, vol, descanso } = OIDO[o.tipo], cerca = 1 - Math.hypot(ball.x - o.x, ball.z - o.z) / (o.m ? alcance : VIGIA.alcance);
        if (cerca <= 0) continue;
        o.libre = t + descanso;
        play(o.tipo, vol * Math.min(1, cerca * 1.25) ** 1.5, o.x, o.z);
      }
    },
    /** Volumen del rastrillo al caer (onStrike): por distancia, y baja si la bola se queda esperando al lado. */
    rastrillo(t, x, z, ball) {
      const cerca = 1 - Math.max(0, Math.hypot(x - ball.x, z - ball.z) - 1.5) / 11;
      if (cerca <= 0) return 0;
      if (t - ultimo > 15 || t < ultimo) golpes = 0;
      ultimo = t;
      return 0.9 * Math.min(1, cerca) ** 1.5 * Math.max(0.55, 1 - 0.15 * golpes++);
    },
    /** Contra qué ha dado la bola: 'hierro', 'nada' (el espectro: apenas hay cuerpo) o 'wall' (piedra). */
    choque(t, ball) {
      for (const { m, tipo, x, z } of lista) {
        if (!m) continue;
        if (tipo === 'cadena') {
          const a = m.speed * t, ux = Math.cos(a), uz = Math.sin(a), bx = ball.x - m.x, bz = ball.z - m.z;
          const s = Math.max(-m.len / 2, Math.min(m.len / 2, bx * ux + bz * uz));
          if (Math.hypot(bx - s * ux, bz - s * uz) < (m.half ?? WALL_HALF) + ROCE) return 'hierro';
        } else if (Math.abs(ball.x - x) < m.w / 2 + ROCE && Math.abs(ball.z - z) < m.d / 2 + ROCE) return tipo === 'susurro' ? 'nada' : 'hierro';
      }
      for (const w of course.windmills ?? []) if (windmillBlocks(w, t) && Math.abs(ball.x - w.x) < w.w / 2 && Math.abs(ball.z - w.gateZ) < (w.half ?? 0.08) + ROCE) return 'hierro';
      return 'wall';
    },
    /** Dónde ha caído al agua: la de la mazmorra está al lado; la demás es el mar, abajo. */
    agua: (x, z) => (x > MAZMORRA[0] - 0.5 && z > MAZMORRA[1] - 0.5 && z < 9.5 ? 'chapuzon' : 'mar'),
    lugar: (ball) => lugar(ball.x, ball.z, donde),
    tension: (ball) => cercaDeLaCima(ball.x, ball.z),
  };
}
