import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraNear } from '../src/game/gestureRules.js';

test('cameraNear: cerca de la bola se queda en 0,05; lejos sube para que no parpadeen las caras juntas', () => {
  assert.equal(cameraNear(1), 0.05);
  assert.equal(cameraNear(4), 0.08);
  assert.equal(cameraNear(100), 2);
  assert.equal(cameraNear(500), 2);
  // la profundidad útil (far/near) en la vista general del estadio queda por debajo de 1000
  assert.ok(400 / cameraNear(110) < 1000);
});
