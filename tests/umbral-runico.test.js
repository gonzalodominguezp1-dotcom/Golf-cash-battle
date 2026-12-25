// El Umbral Rúnico (hoyo 26, índice 25): alta del mapa, portal orientado hacia la rampa y sonido propio. El trazado sale
// de 01-TOOLS/blender/runas/trazado.py, así que aquí no se fija ninguna coordenada. La dificultad se mide con
// scripts/difficulty-lab.mjs, no en los tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COURSE_SLOTS, MATCH_COURSE_COUNT } from '../src/game/courses.js';
import { DT, inPit, insidePoly, isMoving, portalAt, segmentsOf, step } from '../src/game/physics.js';
import { THEMES } from '../src/game/themes.js';

const index = COURSE_SLOTS.findIndex((c) => c?.name === 'El Umbral Rúnico');
const course = COURSE_SLOTS[index];
const trazado = JSON.parse(readFileSync(new URL('../01-TOOLS/blender/runas/trazado.json', import.meta.url), 'utf8'));
const [portal] = course.portals;

test('es el hoyo 26 (índice 25), solo en Mapas y con su tema', () => {
  assert.equal(index, 25);
  assert.equal(course.mapsOnly, true);
  assert.ok(index >= MATCH_COURSE_COUNT);
  assert.equal(course.theme, 'runas');
  assert.equal(course.maxStrokes, 20);
});

test('courses.js lleva el mismo hoyo que trazado.json (trazado.py --courses)', () => {
  assert.deepEqual(course, trazado);
});

test('un solo portal, orientado y con su arco', () => {
  assert.equal(course.portals.length, 1);
  assert.equal(portal.face.length, 2);
  assert.ok(Math.abs(Math.hypot(...portal.face) - 1) < 1e-9);
  assert.ok(portal.arch, 'arco');
});

test('salida, hoyo y puntos de paso en suelo firme; uno de los puntos es la entrada del portal', () => {
  for (const [x, z] of [course.tee, course.cup, ...course.waypoints]) {
    assert.ok(insidePoly(course.outline, x, z) && !inPit(course, x, z), `(${x}, ${z})`);
  }
  assert.ok(course.waypoints.some(([x, z]) => x === portal.a[0] && z === portal.a[1]));
});

test('el portal: sale mirando a face, baja hacia la rampa y no vuelve a entrar', () => {
  const segs = segmentsOf(course), [fx, fz] = portal.face;
  // face apunta desde la salida del portal hacia el hoyo
  assert.ok(fx * (course.cup[0] - portal.b[0]) + fz * (course.cup[1] - portal.b[1]) > 0);
  for (const speed of [2, 4, 7, 10, 13]) {
    // se entra de frente, al revés de como se sale
    const ball = { x: portal.a[0] + fx * (portal.r + 0.3), z: portal.a[1] + fz * (portal.r + 0.3), vx: -fx * speed, vz: -fz * speed };
    let crossings = 0, exit = null;
    for (let i = 1; i <= 120 * 25 && (i === 1 || isMoving(ball)); i++) {
      const r = step(course, segs, ball, i * DT, DT);
      if (r.portal >= 0) {
        crossings++;
        exit = { ...ball };
      }
      if (r.sunk || r.lava) break;
    }
    assert.equal(crossings, 1, `${speed} m/s`);
    assert.deepEqual([exit.x, exit.z], portal.b);
    const v = Math.hypot(exit.vx, exit.vz);
    assert.ok(v > 0 && Math.abs(exit.vx - fx * v) < 1e-9 && Math.abs(exit.vz - fz * v) < 1e-9);
    assert.equal(portalAt(course, ball.x, ball.z), -1, `${speed} m/s: acaba fuera del portal`);
  }
});

test('ambiente: el tema suena a runas y audio.js lo sintetiza', () => {
  assert.equal(THEMES[course.theme].sound, 'runas');
  const audio = readFileSync(new URL('../src/game/audio.js', import.meta.url), 'utf8');
  assert.match(audio, /kind === 'runas'/);
});
