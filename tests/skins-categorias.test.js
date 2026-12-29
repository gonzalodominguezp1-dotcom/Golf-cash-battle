import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { skinById } from '../src/progress/skins.js';
import { createInstance, ensureInstances } from '../src/progress/inventory.js';

const SUBEN = ['rank_mensual', 'ice', 'tormenta_voltaica'];
const BAJAN = ['culo_chileno', 'ojo_loco_drogao', 'oro_diamante', 'illuminati'];

test('categorías: cuatro bajan a épica, tres suben a legendaria y Galaxia es épica', () => {
  for (const id of [...BAJAN, 'galaxy']) assert.equal(skinById(id).tier, 'epic', id);
  for (const id of SUBEN) assert.equal(skinById(id).tier, 'legendary', id);
});

test('marcador: quien ya tenía una bola que sube lo recibe activado y desde 0', () => {
  const inv = {};
  for (const id of SUBEN) inv[id] = { ...createInstance('yo', skinById(id)), counter: { enabled: false, aces: 0, sinks: 0, birdies: 0 } };
  assert.equal(ensureInstances(inv, 'yo', SUBEN.map(skinById)), true);
  for (const id of SUBEN) assert.deepEqual(inv[id].counter, { enabled: true, aces: 0, sinks: 0, birdies: 0 }, id);
  assert.equal(ensureInstances(inv, 'yo', SUBEN.map(skinById)), false); // ya no cambia nada
});

test('marcador: las que bajan conservan el suyo y las nuevas salen sin él', () => {
  for (const id of BAJAN) {
    const old = { ...createInstance('yo', skinById(id)), counter: { enabled: true, aces: 2, sinks: 9, birdies: 4 } };
    const inv = { [id]: old };
    ensureInstances(inv, 'yo', [skinById(id)]);
    assert.deepEqual(inv[id].counter, { enabled: true, aces: 2, sinks: 9, birdies: 4 }, id);
    assert.equal(createInstance('yo', skinById(id)).counter.enabled, false, id);
  }
});

test('evolución apagada: la partida no le pasa nivel a la bola (la regla está sin decidir)', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.doesNotMatch(main, /\bevolution:\s|skinEvolution\(/);
});
