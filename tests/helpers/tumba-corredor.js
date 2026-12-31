// Utilidad de las pruebas de la tumba (no es una prueba): el trazado, sus medidas y el examen del corredor (AC8), que
// se reparten tests/tumba-corredor-*.test.js.
import { readFileSync } from 'node:fs';
import { BALL_R, DT, WALL_HALF, inPit, insidePoly, isMoving, moverPos, segmentsOf, shotVelocity, step } from '../../src/game/physics.js';

export const c = JSON.parse(readFileSync(new URL('../../01-TOOLS/blender/tumba/trazado.json', import.meta.url), 'utf8'));
export const segs = segmentsOf(c);
export const TAU = Math.PI * 2;
export const EJE = 4.3; // el del corredor (ZC en trazado.py); el puente va en la vertical del hoyo
export const aMuro = (x, z, lista = segs) => Math.min(...lista.map(([[ax, az], [bx, bz]]) => {
  const dx = bx - ax, dz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(ax + dx * u - x, az + dz * u - z);
}));
/** Un sitio donde la bola cabe parada: dentro, sin tocar muros y con suelo. */
export const libre = (x, z) => insidePoly(c.outline, x, z) && aMuro(x, z) >= BALL_R + WALL_HALF && !inPit(c, x, z);

export const lado = (m) => Math.sign(EJE - m.z); // hacia dónde sale: +1 hacia +z

/** Bolas paradas por todo el corredor, 30 s: qué va mal (vacío si nada). */
export function corredor(curso, instantes) {
  const s = segmentsOf(curso), males = [];
  // los bloques repiten su ciclo: si pasa uno entero sin que toquen la bola, ya no la tocarán
  const ciclo = Math.max(...curso.movers.map((m) => TAU / m.speed)) * 120 + 2;
  let n = 0, empujadas = 0;
  for (let x = 0.5; x <= 10; x += 0.25) for (let z = EJE - 1.6; z <= EJE + 1.6; z += 0.15) {
    if (!libre(x, z)) continue;
    for (const t0 of instantes) {
      if (curso.movers.some((m) => { const p = moverPos(m, t0); return Math.abs(p.x - x) < m.w / 2 + BALL_R && Math.abs(p.z - z) < m.d / 2 + BALL_R; })) continue;
      n++;
      const b = { x, z, vx: 0, vz: 0 }, donde = `(${x.toFixed(2)}, ${z.toFixed(2)}) t0 ${t0.toFixed(2)}`;
      let mal = null, i = 0;
      const paso = () => {
        const r = step(curso, s, b, t0 + i++ * DT, DT);
        if (r.pit) mal ??= `${donde}: cae al foso`;
        if (!insidePoly(curso.outline, b.x, b.z)) mal ??= `${donde}: sale en (${b.x.toFixed(2)}, ${b.z.toFixed(2)})`;
      };
      for (let quieta = 0; i < 30 * 120 && !mal && quieta < ciclo;) {
        paso();
        quieta = isMoving(b) ? 0 : quieta + 1;
      }
      if (Math.hypot(b.x - x, b.z - z) > 0.05) empujadas++;
      // se puede golpear: en menos de un ciclo está quieta, y un golpe la mueve
      for (let k = 0; k < 6 * 120 && isMoving(b) && !mal; k++) paso();
      if (!mal && isMoving(b)) mal = `${donde}: no se queda quieta`;
      if (!mal) {
        // en algún momento del ciclo, un golpe la saca de ahí
        const [gx, gz] = [b.x, b.z];
        const sale = [0, 1, 2, 3, 4, 5].some((w) => [0, 1, 2, 3].some((q) => {
          const g = { ...b, from: null, ...shotVelocity((q * Math.PI) / 2, 0.4) };
          for (let k = 0; k < 360 && isMoving(g); k++) step(curso, s, g, t0 + (i + k + w * 109) * DT, DT);
          return Math.hypot(g.x - gx, g.z - gz) >= 0.5;
        }));
        if (!sale) mal = `${donde}: no se puede sacar de ahí`;
      }
      if (mal) males.push(mal);
    }
  }
  return { males, n, empujadas };
}

const T = TAU / c.movers[0].speed;
/** Los cuatro instantes de inicio, repartidos por el ciclo de los bloques. */
export const INSTANTES = Array.from({ length: 4 }, (_, i) => (i * T) / 4 + 0.13);
