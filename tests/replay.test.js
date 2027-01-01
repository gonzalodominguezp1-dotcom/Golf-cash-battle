import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dcos, dsin } from '../src/game/physics.js';
import { replayHole } from '../src/game/replay.js';
import { ANTES as COURSES } from './helpers/catalog.js';
import { playLikeClient } from './helpers/partida.js';

test('seno y coseno deterministas casi iguales a Math', () => {
  for (let x = -1300; x < 1300; x += 0.737) {
    assert.ok(Math.abs(dsin(x) - Math.sin(x)) < 1e-12, `sin ${x}`);
    assert.ok(Math.abs(dcos(x) - Math.cos(x)) < 1e-12, `cos ${x}`);
  }
});

// el servidor obtiene los mismos golpes que el cliente en todos los hoyos: tests/replay-hoyos-a.test.js y -b

test('no se puede inventar el resultado', () => {
  const course = COURSES[0];
  let seed = 1, game;
  while (!(game = playLikeClient(course, seed)).result?.sunk) seed++;
  const { shots } = game;
  // quitar el último golpe: el hoyo queda sin terminar
  if (shots.length > 1) assert.equal(replayHole(course, shots.slice(0, -1)).reason, 'unfinished');
  // golpear con la bola en movimiento
  const moving = [...shots.slice(0, 1), { ...shots[0], tick: shots[0].tick + 5 }];
  assert.equal(replayHole(course, moving).reason, 'ball_moving');
  // valores sin redondear, potencia fuera de rango o ticks desordenados
  assert.equal(replayHole(course, [{ tick: 10, yaw: 0.00001234, power: 0.5 }]).ok, false);
  assert.equal(replayHole(course, [{ tick: 10, yaw: 0, power: 1.5 }]).ok, false);
  assert.equal(replayHole(course, [{ tick: 10, yaw: 0, power: 0.5 }, { tick: 10, yaw: 0, power: 0.5 }]).reason, 'bad_tick');
  // un solo golpe flojo no termina el hoyo
  assert.equal(replayHole(course, [{ tick: 10, yaw: 0, power: 0.1 }]).reason, 'unfinished');
});

test('ocho golpes sin embocar cuentan como el máximo', () => {
  const course = COURSES[2];
  const shots = Array.from({ length: 8 }, (_, i) => ({ tick: 10 + i * 1500, yaw: 1.5708, power: 0.1 }));
  const r = replayHole(course, shots);
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.strokes, 8);
  assert.equal(r.sunk, false);
});
