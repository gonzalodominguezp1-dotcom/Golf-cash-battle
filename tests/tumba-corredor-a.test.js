// La Tumba del Faraón, AC8: instantes de inicio 1 y 2 de los cuatro (tests/helpers/tumba-corredor.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { INSTANTES, c, corredor } from './helpers/tumba-corredor.js';

test('AC8: una bola parada en el corredor sigue dentro a los 30 s, sin caer al foso, y se puede golpear', () => {
  const r = corredor(c, INSTANTES.slice(0, 2));
  assert.deepEqual(r.males.slice(0, 5), [], `${r.males.length} de ${r.n}`);
  assert.ok(r.n > 500 && r.empujadas > 50, `${r.n} bolas, ${r.empujadas} empujadas`);
});
