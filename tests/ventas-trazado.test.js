// La Plaza de Las Ventas: el recorrido (spec 02-DOCS/wiki/sdd/specs/plaza-de-las-ventas.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { COURSE_SLOTS, COURSES, MATCH_COURSE_COUNT, MATCH_COURSE_IDS, TIEBREAK_POOL } from '../src/game/courses.js';
import { BALL_R, DT, inSand, insidePoly, isMoving, onBoost, segmentsOf, shotVelocity, step, windmillBlocks } from '../src/game/physics.js';

import { Bot } from '../src/game/bots.js';

const NOMBRE = 'La Plaza de Las Ventas';
const c = COURSES.find((k) => k.name === NOMBRE), segs = segmentsOf(c);
const CENTRO = [0, 6], R_BARRERA = 11, R_GALERIA = 22; // trazado.py
const lejos = ([x, z]) => Math.hypot(x - CENTRO[0], z - CENTRO[1]);
const azar = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

test('va al final de la lista y solo sale en Mapas (AC13)', () => {
  assert.equal(COURSE_SLOTS.indexOf(c), 32);
  assert.equal(c.mapsOnly, true);
  assert.equal(MATCH_COURSE_COUNT, 32, 'las mesas no cambian');
  assert.ok(!MATCH_COURSE_IDS.includes(32) && !TIEBREAK_POOL.includes(c));
  assert.ok(c.maxStrokes > c.par && c.minimap);
});

test('courses.js es lo que genera trazado.py', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(c)), JSON.parse(readFileSync(new URL('../01-TOOLS/blender/ventas/trazado.json', import.meta.url), 'utf8')));
});

test('AC1: sin pasar por la Puerta Grande no se llega al hoyo', () => {
  // con la muleta siempre cerrada, miles de golpes al azar encadenados no salen de la plaza
  const [wm] = c.windmills, cerrada = { ...c, windmills: [], walls: [...c.walls, [[wm.x - wm.w / 2, wm.gateZ], [wm.x + wm.w / 2, wm.gateZ]]] };
  const s2 = segmentsOf(cerrada), rng = azar(41), b = { x: c.tee[0], z: c.tee[1], vx: 0, vz: 0 };
  for (let n = 0; n < 1500; n++) {
    Object.assign(b, shotVelocity(rng() * Math.PI * 2, 0.3 + rng() * 0.7));
    const t0 = rng() * 60;
    for (let i = 0; i < 2400 && isMoving(b); i++) step(cerrada, s2, b, t0 + i * DT, DT);
    assert.ok(b.z > wm.gateZ, `ha salido por (${b.x.toFixed(2)}, ${b.z.toFixed(2)})`);
  }
  assert.ok(c.tee[1] > CENTRO[1] + R_BARRERA, 'la salida está detrás de la barrera');
});

test('AC1: el burladero tapa el tiro recto de la salida', () => {
  const b = { x: c.tee[0], z: c.tee[1], vx: 0, vz: -10 };
  let z = b.z;
  for (let i = 0; i < 200 && b.vz < 0; i++) { step(c, segs, b, i * DT, DT); z = Math.min(z, b.z); }
  assert.ok(z > 15.4, `ha llegado a z ${z.toFixed(2)}`);
});

test('AC2: el hoyo está fuera del edificio y dentro de la explanada', () => {
  assert.ok(lejos(c.cup) > R_GALERIA + 1);
  assert.ok(insidePoly(c.outline, ...c.cup) && insidePoly(c.outline, ...c.tee));
});

test('la muleta deja pasar unos 3 s y cierra unos 1,2 s', () => {
  const [wm] = c.windmills;
  const cambios = [];
  for (let t = 0, antes = windmillBlocks(wm, 0); t < 40; t += DT) { const ya = windmillBlocks(wm, t); if (ya !== antes) cambios.push([t, ya]); antes = ya; }
  for (let i = 1; i < cambios.length; i++) {
    const dura = cambios[i][0] - cambios[i - 1][0];
    assert.ok(cambios[i][1] ? Math.abs(dura - 3) < 0.1 : Math.abs(dura - 1.2) < 0.1, `${dura.toFixed(2)} s`);
  }
});

test('AC3 a AC6: hay toros, banderillas, muleta, dos capotes y barro', () => {
  assert.ok(c.movers.length >= 3 && c.spinners.length >= 2 && c.windmills.length === 1 && c.boosts.length === 2 && c.sand.length >= 5);
  for (const m of c.movers) assert.ok(m.axis === 'x' ? m.w > m.d : m.d > m.w, 'el toro embiste a lo largo');
  for (const b of c.boosts) assert.ok(onBoost(c, b.x, b.z) && !inSand(c, b.x, b.z));
});

test('nada en el camino deja a la bola encajada', () => {
  const rng = azar(7), b = { x: 0, z: 0, vx: 0, vz: 0 }, [r] = c.ramps;
  for (let n = 0; n < 1200; n++) { // saltos a la rampa: antes, un hueco tras el labio se tragaba la bola
    const x = 0.6 + rng() * 2, z = r.z + (rng() - 0.5) * 3, yaw = Math.atan2(r.x - x, -(r.z - z));
    Object.assign(b, { x, z, air: null, from: null }, shotVelocity(yaw, 0.2 + rng() * 0.8));
    for (let i = 0; i < 3000 && isMoving(b); i++) step(c, segs, b, i * DT, DT);
    const borde = r.x - r.w / 2;
    assert.ok(!(b.x < borde + 0.01 && b.x > borde - BALL_R && Math.abs(b.z - r.z) < r.d / 2), `encajada en (${b.x.toFixed(2)}, ${b.z.toFixed(2)})`);
  }
});

test('no hay muros invisibles: todo el contorno, cada 25 cm, tiene bordillo, muro, fachada o túnel', () => {
  const f = readFileSync(new URL('../public/models/ventas-blender.glb', import.meta.url)), j = JSON.parse(f.subarray(20, 20 + f.readUInt32LE(12)).toString());
  const vistos = j.nodes.filter((n) => /^vis_wall/.test(n.name) && n.extras?.seg).map((n) => n.extras.seg), [r] = c.ramps;
  const cerca = (x, z, [x0, z0, x1, z1]) => { const L = (x1 - x0) ** 2 + (z1 - z0) ** 2, t = Math.max(0, Math.min(1, ((x - x0) * (x1 - x0) + (z - z0) * (z1 - z0)) / L)); return Math.hypot(x - x0 - t * (x1 - x0), z - z0 - t * (z1 - z0)) < 0.2; };
  for (const [[ax, az], [bx, bz]] of [...c.outline.map((p, i) => [p, c.outline[(i + 1) % c.outline.length]]), ...c.walls]) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25);
    for (let k = 0; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
      if (Math.abs(z + 18.6) < 0.1 && Math.abs(x) <= 5.95) continue; // la fachada
      if (Math.abs(x - r.x) <= r.w / 2 + 0.1 && Math.abs(z - r.z) <= r.d / 2 + 0.1) continue; // los costados de la rampa los pone el juego
      assert.ok(vistos.some((s) => cerca(x, z, s)), `muro invisible en (${x.toFixed(2)}, ${z.toFixed(2)})`);
    }
  }
});

test('AC9: los rivales embocan con habilidad 0,5, 0,75 y 0,9', () => {
  for (const skill of [0.5, 0.75, 0.9]) {
    const rng = azar(777);
    let dentro = 0;
    for (let i = 0; i < 30; i++) { const bot = new Bot({ id: 'b', skill }, c, segs, rng); bot.finishInstantly(0); if (bot.strokes < c.maxStrokes) dentro++; }
    assert.ok(dentro >= 28, `habilidad ${skill}: ${dentro}/30`);
  }
});

test('AC10: el modelo pesa 5 MB o menos y trae lo que el juego necesita', () => {
  const f = new URL('../public/models/ventas-blender.glb', import.meta.url);
  assert.ok(statSync(f).size <= 5e6);
  const raw = readFileSync(f), j = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString());
  const nombres = j.nodes.map((n) => n.name);
  for (const p of ['nocast_floor_ruedo', 'nocast_ceil_tunel', 'vis_alto_puerta', 'vis_alto_grada', 'vis_alto_palco', 'nocast_barrio', 'nocast_arboles']) assert.ok(nombres.some((n) => n.startsWith(p)), p);
  // cada muro de la física lleva su pieza (los de la fachada y los de la rampa van aparte)
  const muros = j.nodes.filter((n) => /^vis_wall/.test(n.name)).map((n) => n.extras.seg);
  for (const [a, b] of c.outline.map((p, i) => [p, c.outline[(i + 1) % c.outline.length]])) {
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (Math.abs(m[1] + 18.6) < 0.1 && Math.abs(m[0]) < 5.9) continue;
    assert.ok(muros.some(([x0, z0, x1, z1]) => { const L = (x1 - x0) ** 2 + (z1 - z0) ** 2, t = Math.max(0, Math.min(1, ((m[0] - x0) * (x1 - x0) + (m[1] - z0) * (z1 - z0)) / L)); return Math.hypot(m[0] - x0 - t * (x1 - x0), m[1] - z0 - t * (z1 - z0)) < 0.2; }), `muro sin dibujar en (${m.map((v) => v.toFixed(1))})`);
  }
});
