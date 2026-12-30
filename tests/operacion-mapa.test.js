// La Gran Operación: trazado, rutas, tema y modelo. El asterisco, los obstáculos y el sonido van en sus propias pruebas.
import test from 'node:test';
import { groundHeight } from '../src/game/render/terrain.js';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { Bot } from '../src/game/bots.js';
import { COURSE_SLOTS, MATCH_COURSE_COUNT } from '../src/game/courses.js';
import { BALL_R, DT, inPit, insidePoly, isMoving, segmentsOf, step } from '../src/game/physics.js';
import { THEMES } from '../src/game/themes.js';

const index = COURSE_SLOTS.findIndex((c) => c?.name === 'La Gran Operación'), course = COURSE_SLOTS[index], segs = segmentsOf(course);
const trazado = JSON.parse(readFileSync(new URL('../01-TOOLS/blender/operacion/trazado.json', import.meta.url), 'utf8'));
const GLB = new URL('../public/models/operacion-blender.glb', import.meta.url);
const calm = { ...course, movers: [], spinners: [] };
/** Suelta la bola con una velocidad y cuenta qué le pasa. */
function roll(x, z, vx, vz, c = calm) {
  const ball = { x, z, vx, vz }, seen = { pit: false, portal: false, launch: false };
  for (let i = 0; i < 3000 && isMoving(ball); i++) {
    const r = step(c, segs, ball, i * DT, DT);
    if (r.pit) { seen.pit = true; break; }
    if (r.portal >= 0) seen.portal = true;
    if (r.launch) seen.launch = true;
    if (r.sunk) { seen.sunk = true; break; }
  }
  return { ...seen, x: ball.x, z: ball.z };
}

test('courses.js lleva el mismo hoyo que trazado.json (trazado.py --courses)', () => assert.deepEqual(course, trazado));

test('va detrás de La Ruleta, que conserva su índice, y solo sale en Mapas', () => {
  assert.ok(COURSE_SLOTS[31].rouletteTable);
  assert.equal(index, 33, 'detrás de La Plaza de Las Ventas');
  assert.ok(course.mapsOnly && MATCH_COURSE_COUNT === 32, 'las mesas no cambian');
  assert.deepEqual([course.par, course.maxStrokes], [10, 22]);
});

test('la vía: un tiro recto y fino desde la bifurcación cruza el tubo y sale en el pulmón', () => {
  const r = roll(0, 12.9, -9, 0);
  assert.ok(r.portal && !r.pit && r.x < -4 && r.z < -11, JSON.stringify(r));
  assert.ok(!roll(0, 12.9, -9, -2.6).portal, 'torcido, no entra');
});

test('el foso del pecho: despacio se cae; por la rampa se salta', () => {
  assert.ok(roll(0.6, -10, 0, -3.4).pit || !roll(0.6, -10, 0, -3.4).launch, 'sin fuerza no llega');
  const jumps = Array.from({ length: 30 }, (_, i) => roll(0.6, -9.6, 0, -4 - i * 0.2)).filter((r) => r.launch && !r.pit && (r.sunk || r.z < -14.7));
  assert.ok(jumps.length >= 5, `${jumps.length}`);
});

test('ningún obstáculo empieza ni pasa por encima de un foso, de la salida o del hoyo, y todos están en la pista', () => {
  for (const b of course.bumpers) assert.ok(insidePoly(course.outline, b.x, b.z) && !inPit(course, b.x, b.z));
  for (const s of course.spinners) for (let a = 0; a < 6.3; a += 0.2) {
    const x = s.x + (Math.cos(a) * s.len) / 2, z = s.z + (Math.sin(a) * s.len) / 2;
    assert.ok(insidePoly(course.outline, x, z), `hueso en ${x.toFixed(1)}, ${z.toFixed(1)}`);
  }
  for (const b of [...course.bumpers]) assert.ok(Math.hypot(b.x - course.cup[0], b.z - course.cup[1]) > b.r + BALL_R * 3);
});

test('los rivales lo acaban con habilidad 0,5, 0,75 y 0,9', () => {
  for (const skill of [0.5, 0.75, 0.9]) {
    let sunk = 0;
    for (let k = 0; k < 6; k++) {
      let n = 100 + k;
      const bot = new Bot({ id: 'b', skill }, course, segs, () => ((n = (n * 16807) % 2147483647) / 2147483647));
      bot.finishInstantly(k * 1.7);
      if (bot.result().sunk) sunk++;
    }
    assert.ok(sunk >= 4, `habilidad ${skill}: ${sunk} de 6`);
  }
});

test('tema y modelo: sonido propio y glb dentro del presupuesto', () => {
  const t = THEMES.operacion;
  assert.deepEqual([course.theme, t.sfxSet, t.sound, t.music], ['operacion', 'operacion', 'operacion', 'operacion']);
  assert.ok(existsSync(GLB) && statSync(GLB).size <= 5e6);
  const buf = readFileSync(GLB), json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
  const tris = json.meshes.reduce((a, m) => a + m.primitives.reduce((b, p) => b + json.accessors[p.indices].count / 3, 0), 0);
  assert.ok(tris <= 250000, `${tris}`);
  for (const n of ['nocast_floor_carne', 'nocast_borde_acero', 'vis_cabeza_piel', 'nocast_luz_acido', 'nocast_luz_pulso', 'nocast_pulmones', 'nocast_corazon', 'vis_arterias', 'vis_asas']) assert.ok(json.nodes.some((x) => x.name === n), n);
});

test('ningún muro invisible: cada tramo de muro de la física tiene su borde en el modelo', () => {
  const buf = readFileSync(GLB), n = buf.readUInt32LE(12), json = JSON.parse(buf.subarray(20, 20 + n).toString('utf8')), bin = buf.subarray(28 + n), pts = [];
  for (const node of json.nodes.filter((x) => x.name.startsWith('nocast_borde'))) for (const p of json.meshes[node.mesh].primitives) {
    const a = json.accessors[p.attributes.POSITION], v = json.bufferViews[a.bufferView], float = a.componentType === 5126, s = v.byteStride ?? (float ? 12 : 6), at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const [tx, ty, tz] = node.translation ?? [0, 0, 0], k = node.scale?.[0] ?? 1;
    for (let i = 0; i < a.count; i++) {
      const g = (j) => (float ? bin.readFloatLE(at + i * s + j * 4) : bin.readInt16LE(at + i * s + j * 2)) * k;
      pts.push([g(0) + tx, g(1) + ty, g(2) + tz]);
    }
  }
  const ring = course.outline.map((p, i) => [p, course.outline[(i + 1) % course.outline.length]]);
  for (const [[ax, az], [bx, bz]] of [...course.walls, ...ring]) {
    const x = (ax + bx) / 2, z = (az + bz) / 2, floor = groundHeight(course, x, z);
    assert.ok(pts.some((p) => Math.hypot(p[0] - x, p[2] - z) < 0.4 && p[1] > floor + 0.2), `muro sin dibujar en ${x.toFixed(2)}, ${z.toFixed(2)}`);
  }
  // los costados del foso del pecho suben por encima de lo que vuela la bola
  for (const x of [-0.8, 2]) assert.ok(Math.max(...pts.filter((p) => Math.abs(p[0] - x) < 0.2 && Math.abs(p[2] + 13.5) < 0.5).map((p) => p[1])) > 1.8);
});

test('todos los muros del modelo son del mismo acero, y la salida es la de siempre', () => {
  const buf = readFileSync(GLB), n = buf.readUInt32LE(12), json = JSON.parse(buf.subarray(20, 20 + n).toString('utf8'));
  const mats = json.nodes.filter((x) => /^(nocast_borde_(?!carne)|vis_aro)/.test(x.name)).flatMap((x) => json.meshes[x.mesh].primitives.map((p) => json.materials[p.material].name));
  assert.deepEqual([...new Set(mats)], ['op_acero']);
  assert.ok(!json.nodes.some((x) => /salida/.test(x.name)), 'la salida es el círculo del motor, como en los demás mapas');
});
