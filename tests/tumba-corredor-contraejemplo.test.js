// La Tumba del Faraón, AC8: el examen del corredor tiene que suspender un trazado estropeado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { c, corredor, lado } from './helpers/tumba-corredor.js';

test('AC8: con un bloque que llega 0,6 m más allá, el examen ve que saca la bola', () => {
  const largo = { ...c, movers: c.movers.map((m) => ({ ...m, z: m.z + lado(m) * 0.6 })) };
  assert.ok(corredor(largo, [0.13, 2.8]).males.length > 0, 'el examen distingue un bloque que saca la bola');
});
