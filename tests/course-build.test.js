import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// buildCourse se ejecuta en cada hoyo de la partida (GolfGame) y en cada vista previa. Este test lo llama en
// todos los hoyos y el desempate, con su tema real, para que un error de ejecución (p. ej. una variable sin
// importar) salte aquí y no en el juego. Además comprueba que la salida es la misma alfombrilla circular.

// canvas mínimo para las texturas procedurales (node puro no tiene document)
const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };

const { buildCourse } = await import('../src/game/render/course.js');
const { COURSES, TIEBREAK_COURSE } = await import('../src/game/courses.js');
const { THEMES } = await import('../src/game/themes.js');

const ALL = [...COURSES, TIEBREAK_COURSE];

test('buildCourse construye todos los hoyos con su tema sin lanzar', () => {
  for (const course of ALL) {
    const theme = THEMES[course.theme] ?? THEMES.meadow;
    const scene = new THREE.Scene();
    assert.doesNotThrow(() => buildCourse(scene, course, theme), `${course.name}: buildCourse lanza`);
    assert.ok(scene.children.length > 0, `${course.name}: escena vacía`);
  }
});

test('la salida es la misma alfombrilla circular en todos los temas', () => {
  for (const course of ALL) {
    const theme = THEMES[course.theme] ?? THEMES.meadow;
    const scene = new THREE.Scene();
    buildCourse(scene, course, theme);
    const [tx, tz] = course.tee;
    const discs = [];
    scene.traverse((o) => {
      if (o.isMesh && o.geometry.type === 'CircleGeometry' && Math.abs(o.position.x - tx) < 1e-6 && Math.abs(o.position.z - tz) < 1e-6) {
        discs.push(o.geometry.parameters.radius);
      }
    });
    assert.deepEqual(discs, [0.35], `${course.name}: la salida no es un único disco de radio 0.35`);
  }
});

test('ningún tema lleva losa de salida cuadrada (teePad retirado)', () => {
  for (const [name, theme] of Object.entries(THEMES)) {
    assert.equal(theme.teePad, undefined, `${name}: teePad debería estar retirado`);
  }
});
