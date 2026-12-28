// El Estanque de las Luciérnagas (hoyo 27, índice 26): jardín de noche con un estanque koi amurallado que tapa la línea
// recta. El modelo sale de 01-TOOLS/blender/estanque/. La dificultad se mide con scripts/difficulty-lab.mjs, no aquí.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COURSE_SLOTS, MATCH_COURSE_COUNT } from '../src/game/courses.js';
import { maxStrokesOf } from '../src/config.js';
import { BALL_R, CUP_R, DT, WALL_HALF, insidePoly, isMoving, quantizeShot, segmentsOf, shotVelocity, step, wallSegmentsOf } from '../src/game/physics.js';
import { isSceneryNode, previewSceneryOf } from '../src/game/render/courseModelRules.js';

const GLB = new URL('../public/models/estanque-blender.glb', import.meta.url);
const index = COURSE_SLOTS.findIndex((c) => c?.name === 'El Estanque de las Luciérnagas');
const course = COURSE_SLOTS[index];
const segs = segmentsOf(course);
// el estanque son los cuatro primeros muros
const pond = course.walls.slice(0, 4).map(([a]) => a);

/** Un golpe desde (x, z), paso a paso. `each` ve la bola y el resultado de cada paso. */
function shoot(x, z, yaw, power, each) {
  const s = quantizeShot(yaw, power), v = shotVelocity(s.yaw, s.power);
  const ball = { x, z, vx: v.vx, vz: v.vz };
  for (let i = 1; i <= 120 * 25 && isMoving(ball); i++) {
    const r = step(course, segs, ball, i * DT, DT);
    each?.(ball, r);
    if (r.sunk) return { sunk: true, ball };
    if (r.lava) break;
  }
  return { sunk: false, ball };
}

/** true si el segmento p-q cruza el segmento a-b. */
function crosses(p, q, a, b) {
  const side = (o, u, v) => Math.sign((u[0] - o[0]) * (v[1] - o[1]) - (u[1] - o[1]) * (v[0] - o[0]));
  return side(p, q, a) * side(p, q, b) < 0 && side(a, b, p) * side(a, b, q) < 0;
}

/** Distancia de (x, z) al segmento a-b. */
function distToSegment(x, z, [ax, az], [bx, bz]) {
  const ux = bx - ax, uz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz)));
  return Math.hypot(ax + ux * t - x, az + uz * t - z);
}

test('es el hoyo 27 (índice 26), en Mapas y en mesas, jardín de noche, par 3 y máximo 6', () => {
  assert.equal(index, 26);
  assert.ok(!course.mapsOnly);
  assert.ok(index < MATCH_COURSE_COUNT, 'entra en el sorteo de las mesas');
  assert.equal(course.theme, 'gardenNight');
  assert.equal(course.par, 3);
  assert.equal(course.maxStrokes, 6);
  assert.equal(maxStrokesOf(course), 6);
});

test('salida, hoyo y puntos de paso: dentro del contorno y fuera del estanque', () => {
  for (const [x, z] of [course.tee, course.cup, ...course.waypoints]) {
    assert.ok(insidePoly(course.outline, x, z), `(${x}, ${z}) fuera del contorno`);
    assert.ok(!insidePoly(pond, x, z), `(${x}, ${z}) en el estanque`);
  }
});

test('no hay hoyo en uno directo: la línea recta al hoyo cruza los muros del estanque', () => {
  const hit = course.walls.slice(0, 4).filter(([a, b]) => crosses(course.tee, course.cup, a, b));
  assert.ok(hit.length > 0);
});

test('estanque cerrado: ningún golpe desde la salida o las calles mete la bola dentro ni la moja', () => {
  const spots = [course.tee, [-2.8, 1.2], [2.8, 1.2]];
  for (const [x, z] of spots) {
    const corners = pond.map(([px, pz]) => Math.atan2(px - x, -(pz - z)));
    const yaws = [...Array(180).keys()].map((i) => -Math.PI + (i * Math.PI) / 90).concat(corners);
    for (const yaw of yaws) {
      for (let p = 1; p <= 10; p++) {
        let bad = null;
        shoot(x, z, yaw, p / 10, (ball, r) => {
          if (r.lava || insidePoly(pond, ball.x, ball.z)) bad ??= [ball.x, ball.z, !!r.lava];
        });
        assert.equal(bad, null, `desde (${x}, ${z}), yaw ${yaw}, potencia ${p / 10}`);
      }
    }
  }
});

// Encontrado barriendo la salida: 10 golpes de 64.836 (ángulos cada 0,0035 rad y potencias de 0,30 a 1) embocan de una vez
test('el hoyo en uno existe: un golpe de rebote desde la salida', () => {
  let wet = false;
  const { sunk } = shoot(...course.tee, -0.3176, 0.9, (ball, r) => { wet ||= !!r.lava; });
  assert.equal(sunk, true);
  assert.equal(wet, false);
});

test('seta, arena y hoyo no pisan los muros', () => {
  wallSegmentsOf(course).forEach(([a, b]) => {
    const what = `muro ${a} > ${b}`;
    for (const m of course.bumpers) assert.ok(distToSegment(m.x, m.z, a, b) >= m.r + WALL_HALF, `seta y ${what}`);
    assert.ok(distToSegment(...course.cup, a, b) >= CUP_R + WALL_HALF + BALL_R, `hoyo y ${what}`);
    // los muros van rectos (en x o en z): basta comparar cajas
    for (const s of course.sand) {
      const apartX = Math.min(a[0], b[0]) - WALL_HALF >= s.x + s.w / 2 || Math.max(a[0], b[0]) + WALL_HALF <= s.x - s.w / 2;
      const apartZ = Math.min(a[1], b[1]) - WALL_HALF >= s.z + s.d / 2 || Math.max(a[1], b[1]) + WALL_HALF <= s.z - s.d / 2;
      assert.ok(apartX || apartZ, `arena en (${s.x}, ${s.z}) y ${what}`);
    }
  });
});

test('modelo: un nodo por muro, césped, agua, koi y sin banderín (lo pone el juego)', () => {
  const b = readFileSync(GLB);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  const names = json.nodes.map((n) => n.name ?? '');
  // vis_wall_NN sigue el orden de wallSegmentsOf
  const walls = wallSegmentsOf(course).map((_, i) => `vis_wall_${String(i).padStart(2, '0')}`);
  assert.equal(walls.length, 9);
  assert.deepEqual(names.filter((n) => /^vis_wall_\d+$/.test(n)).sort(), walls);
  assert.ok(names.some((n) => /floor_cesped/.test(n)), 'césped');
  assert.ok(names.some((n) => /anim_water_estanque/.test(n)), 'agua');
  assert.ok(names.filter((n) => /anim_orbit_koi/.test(n)).length >= 3, 'koi');
  assert.deepEqual(names.filter((n) => /bandera|flag/i.test(n)), []);
});

test('miniatura: se ocultan terreno, árboles y guirnaldas; el campo y el estanque no', () => {
  const b = readFileSync(GLB);
  const names = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')).nodes.map((n) => n.name ?? '');
  const list = previewSceneryOf(course);
  const hidden = (re) => {
    const found = names.filter((n) => re.test(n));
    assert.ok(found.length > 0, `el modelo no tiene nodos ${re}`);
    return found.map((name) => isSceneryNode({ name }, list));
  };
  for (const re of [/terreno/, /arboleda/, /proto_/, /postes/, /bombillas/, /cable/, /halos/, /piedras_jardin/, /hierba_muro/]) assert.ok(hidden(re).every(Boolean), `debería ocultarse ${re}`);
  for (const re of [/floor_cesped/, /vis_wall_/, /anim_water_estanque/, /estanque_(fondo|cantos|root)/, /koi/, /nenufares/]) {
    assert.ok(!hidden(re).some(Boolean), `no debería ocultarse ${re}`);
  }
});
