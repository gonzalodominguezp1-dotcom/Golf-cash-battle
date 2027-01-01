// Utilidad de tests/courses-rivales-*.test.js (no es una prueba): los rivales juegan enteros los hoyos que les toquen.
import assert from 'node:assert/strict';
import { Bot } from '../../src/game/bots.js';
import { segmentsOf } from '../../src/game/physics.js';
import { ANTES } from './catalog.js';

/** Los hoyos de la mitad `part` (0 o 1): uno sí y otro no, así un hoyo nuevo entra solo en una de las dos. */
export const mitad = (part) => ANTES.filter((_, i) => i % 2 === part);

export function rivalesTerminan(courses) {
  for (const c of courses) {
    // azar propio de cada hoyo: añadir o retirar otro no cambia su resultado
    let s = 777;
    const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const segs = segmentsOf(c);
    let total = 0, sunk = 0;
    for (let i = 0; i < 12; i++) {
      const bot = new Bot({ id: 'b', skill: 0.85 }, c, segs, rng);
      total += bot.finishInstantly(0);
      if (bot.strokes < (c.maxStrokes ?? 8)) sunk++;
    }
    assert.ok(total / 12 <= c.par + 2.5, `${c.name}: media ${(total / 12).toFixed(1)} golpes`);
    assert.ok(sunk >= 9, `${c.name}: solo ${sunk}/12 terminan`);
  }
}
