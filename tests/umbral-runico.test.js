// El Umbral Rúnico (hoyo 26, índice 25): alta del mapa, portal orientado hacia la rampa y sonido propio. El trazado sale
// de 01-TOOLS/blender/runas/trazado.py, así que aquí no se fija ninguna coordenada. La dificultad se mide con
// scripts/difficulty-lab.mjs, no en los tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COURSE_SLOTS, MATCH_COURSE_COUNT } from '../src/game/courses.js';
import { DT, inPit, insidePoly, isMoving, portalAt, segmentsOf, step, wallSegmentsOf, WALL_HALF } from '../src/game/physics.js';
import { THEMES } from '../src/game/themes.js';

const index = COURSE_SLOTS.findIndex((c) => c?.name === 'El Umbral Rúnico');
const course = COURSE_SLOTS[index];
const trazado = JSON.parse(readFileSync(new URL('../01-TOOLS/blender/runas/trazado.json', import.meta.url), 'utf8'));
const [portal] = course.portals;

test('es el hoyo 26 (índice 25), en mesas y con su tema', () => {
  assert.equal(index, 25);
  assert.ok(!course.mapsOnly);
  assert.ok(index < MATCH_COURSE_COUNT, 'entra en el sorteo de las mesas');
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

// el foso no puede ir por el eje de los muros: openEdges oculta los que caen dentro y lo decidiría el redondeo
test('muros: se ven todos menos el límite del borde roto de fuera, con holgura en los dos casos', () => {
  const segs = wallSegmentsOf(course), n = course.outline.length, posts = new Set();
  const toPits = (x, z) => Math.min(...course.pits.flatMap(({ poly }) => poly.map(([ax, az], i) => {
    const [bx, bz] = poly[(i + 1) % poly.length], ux = bx - ax, uz = bz - az, l2 = ux * ux + uz * uz;
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / l2)) : 0;
    return Math.hypot(ax + ux * t - x, az + uz * t - z);
  })));
  let hidden = 0;
  segs.forEach(([a, b], i) => {
    const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, what = `${a} > ${b}`;
    assert.ok(toPits(x, z) > 0.02, `${what}: en el borde del foso`);
    if (inPit(course, x, z)) {
      hidden++;
      assert.ok(i < n && x > 11, `${what}: muro sin dibujar`);
    } else posts.add(a.join()).add(b.join());
  });
  assert.equal(hidden, 8);
  // los postes de los muros que se ven también se dibujan (su extremo no cae en el foso)
  for (const p of posts) assert.ok(!inPit(course, ...p.split(',').map(Number)), `poste ${p}`);
});

// solo se cae por estas cuatro zonas; el borde este y los lados de la rampa llevan muro
test('límites: la bola cae solo por las zonas de caída y vuelve al punto del golpe', () => {
  const segs = segmentsOf(course);
  const shoot = (x, z, vx, vz) => {
    const ball = { x, z, vx, vz };
    for (let i = 1; i <= 120 * 3; i++) if (step(course, segs, ball, i * DT, DT).pit) return [ball.x, ball.z];
    return null;
  };
  for (const [what, x, z, vx, vz] of [
    ['este, por dentro', 10, -5.1, -3, 0], ['esquina del sureste', 10.6, 9.1, 3, 2.5],
    ['desagüe de la plaza', 1, 3, 0, 3], ['escalera rota', -2, 9.5, 0, -3],
  ]) assert.deepEqual(shoot(x, z, vx, vz), [x, z], what);
  for (const [what, x, z, vx, vz] of [
    ['este, por fuera', 12, -4, 3, 0], ['plataforma, al este de la rampa', 3, -10, 0, 3], ['plataforma, al oeste de la rampa', -1, -10, 0, 3],
  ]) assert.equal(shoot(x, z, vx, vz), null, what);
});

test('muros sueltos: ninguno asoma por fuera del muro del contorno', () => {
  for (const [a, b] of course.walls) for (const [x, z] of [a, b]) {
    if (!insidePoly(course.outline, x, z)) assert.fail(`(${x}, ${z}) fuera del contorno`);
    course.outline.forEach(([ax, az], i) => {
      const [bx, bz] = course.outline[(i + 1) % course.outline.length], ux = bx - ax, uz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz)));
      assert.ok(Math.hypot(ax + ux * t - x, az + uz * t - z) >= WALL_HALF - 0.01, `(${x}, ${z}) pisa el borde`);
    });
  }
});
