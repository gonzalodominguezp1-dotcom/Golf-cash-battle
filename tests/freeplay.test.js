import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COURSES } from '../src/game/courses.js';
import { DT, segmentsOf, step, isMoving, shotVelocity } from '../src/game/physics.js';

test('catálogo de juego libre: 19 hoyos en juego y ningún hueco retirado', () => {
  assert.equal(COURSES.length, 19, 'los 35 huecos menos los 15 retirados y La Ruleta');
  assert.ok(COURSES.every(Boolean), 'sin huecos vacíos');
  for (let i = 0; i < COURSES.length; i++) {
    const c = COURSES[i];
    assert.ok(c.name && typeof c.name === 'string', `hoyo ${i + 1} debe tener nombre`);
    assert.ok(typeof c.par === 'number' && c.par >= 2 && c.par <= (c.maxStrokes ? c.maxStrokes - 1 : 5), `hoyo ${i + 1} debe tener par válido`);
    assert.ok(Array.isArray(c.tee) && c.tee.length === 2, `hoyo ${i + 1} debe tener tee`);
    assert.ok(Array.isArray(c.cup) && c.cup.length === 2, `hoyo ${i + 1} debe tener cup`);
    assert.ok(c.theme && typeof c.theme === 'string', `hoyo ${i + 1} debe tener tema`);
  }
});

test('juego libre: en todos los hoyos en juego un tiro desde la salida se simula sin errores', () => {
  for (const course of COURSES) {
    const segs = segmentsOf(course);
    const ball = { x: course.tee[0], z: course.tee[1], vx: 0, vz: 0 };
    const shot = shotVelocity(0, 0.4);
    Object.assign(ball, shot);

    let steps = 0;
    while (isMoving(ball) && steps < 600) {
      step(course, segs, ball, ++steps * DT, DT);
    }
    assert.ok(steps > 0, `el hoyo ${course.name} debe poder simular pasos físicos`);
    assert.ok(Number.isFinite(ball.x) && Number.isFinite(ball.z), `coordenadas válidas en ${course.name}`);
  }
});

// Lo que se juega hoy (2026-12-26, tras retirar los ocho hoyos sencillos).
test('hoyos en juego: los diecinueve, y con qué mecánicas cuentan', () => {
  assert.deepEqual(COURSES.map((c) => c.name), [
    'Dentro del Volcán', 'El Templo de la Selva', 'El Glaciar', 'El Viejo Roble', 'El Santuario Celestial',
    'El Gran Estadio', 'La Estación Orbital', 'Islas en las Nubes', 'La Galaxia Arcoíris', 'El Gran Cañón', 'El Umbral Rúnico',
    'El Estanque de las Luciérnagas', 'Salón Arcade', 'La Mansión Encantada', 'El Barco del Kraken', 'La Fortaleza de los Espectros',
    'La Plaza de Las Ventas',
    'La Gran Operación',
    'La Tumba del Faraón',
  ]);
  const withKey = (key) => COURSES.filter((c) => c[key]?.length).map((c) => c.name);
  assert.deepEqual(withKey('windmills'), ['El Barco del Kraken', 'La Fortaleza de los Espectros', 'La Plaza de Las Ventas', 'La Gran Operación'], 'los tentáculos del barco, el rastrillo de la fortaleza, las muletas de la plaza y el asterisco del quirófano');
  assert.deepEqual(withKey('loops'), ['El Santuario Celestial', 'El Gran Cañón']);
  assert.ok(withKey('portals').length >= 3 && withKey('boosts').length >= 3 && withKey('ramps').length >= 1);
});
