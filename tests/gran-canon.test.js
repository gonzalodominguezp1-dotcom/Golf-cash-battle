// El Gran Cañón: tres caminos de la plaza al green (molino, salto corto y puentes). Se comprueba que los tres sirven,
// que el vacío devuelve la bola, que nada pisa los muros y que trazado.json y layout.json (Blender) son la misma pista.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COURSE_SLOTS, MATCH_COURSE_COUNT } from '../src/game/courses.js';
import {
  BALL_R, DT, MIN_SLOPE_ACCEL, WALL_HALF, inPit, insidePoly, isMoving, moverPos, quantizeShot, rampAccel, segmentsOf, shotVelocity, step, wallSegmentsOf,
} from '../src/game/physics.js';
import { Bot } from '../src/game/bots.js';
import { replayHole } from '../src/game/replay.js';
import { groundHeight } from '../src/game/render/terrain.js';
import { deckAt, decksOf, resolveHide } from '../src/game/render/courseModelRules.js';

const index = COURSE_SLOTS.findIndex((c) => c?.name === 'El Gran Cañón');
const c = COURSE_SLOTS[index];
const segs = segmentsOf(c);
const still = { ...c, spinners: [], movers: [] };
const OESTE = -Math.PI / 2, ESTE = Math.PI / 2;
const canon = (f) => JSON.parse(readFileSync(new URL(`../01-TOOLS/blender/canon/${f}`, import.meta.url), 'utf8'));
const firm = (x, z) => insidePoly(c.outline, x, z) && !inPit(c, x, z);

/** Golpe desde (x, z): dónde para y qué le ha pasado. Sin balancín ni vagoneta, salvo que se pase el hoyo entero. */
function shot([x, z], yaw, power, course = still, t0 = 0) {
  const b = { x, z, ...shotVelocity(yaw, power) };
  const ev = { ramps: [], loop: false, pit: false, sunk: false };
  let t = 0;
  for (; isMoving(b) && t < 120 * 30; t++) {
    const r = step(course, segs, b, (t0 + t) * DT, DT);
    if (r.launch) ev.ramps.push(r.ramp);
    if (b.track) ev.loop = true;
    if (r.pit) { ev.pit = true; break; }
    if (r.sunk) { ev.sunk = true; break; }
  }
  return { x: b.x, z: b.z, vx: b.vx, vz: b.vz, stopped: t < 120 * 30, ...ev };
}

const segDist = (x, z, [[ax, az], [bx, bz]]) => {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
};
/** Lo que queda libre de (x, z) a la cara del muro más cercano. */
const clear = (x, z) => Math.min(...segs.map((s) => segDist(x, z, s))) - WALL_HALF;

test('es el hoyo 25 (índice 24), en mesas, con tema, minimapa y modelo propios', () => {
  assert.equal(index, 24);
  assert.ok(!c.mapsOnly && index < MATCH_COURSE_COUNT, 'entra en el sorteo de las mesas');
  assert.equal(c.theme, 'granCanon');
  assert.ok(c.minimap && c.openEdges);
  assert.equal(c.par, 10);
  assert.equal(c.maxStrokes, 22);
  assert.equal(c.model.url, '/models/canon-blender.glb');
  assert.deepEqual(resolveHide(c.model.hide).unknown, []);
});

test('courses.js, trazado.json y layout.json son la misma pista', () => {
  const now = JSON.parse(JSON.stringify(c));
  assert.deepEqual(now, canon('trazado.json'), 'python 01-TOOLS/blender/canon/trazado.py y copia los números a courses.js');
  const { index: _i, segments, ...layout } = canon('layout.json');
  assert.deepEqual(now, layout, 'node 01-TOOLS/blender/canon/export_layout.mjs');
  assert.deepEqual(JSON.parse(JSON.stringify(wallSegmentsOf(c))), segments);
});

test('límites: salida, hoyo, puntos de paso y elementos en suelo firme', () => {
  for (const [x, z] of [c.tee, c.cup, ...c.waypoints]) assert.ok(firm(x, z), `(${x}, ${z})`);
  for (const o of [...c.bumpers, ...c.sand, ...c.spinners, ...c.movers, ...c.boosts, ...c.loops, ...c.ramps]) assert.ok(firm(o.x, o.z), `(${o.x}, ${o.z})`);
  for (const s of [...c.slopes.map((q) => q.accel), ...c.ramps.map(rampAccel)]) assert.ok(s >= MIN_SLOPE_ACCEL, `cuesta demasiado suave: ${s}`);
});

test('ni rocas, arena, balancín ni vagoneta pisan los muros, y por las rocas cabe la bola', () => {
  for (const b of c.bumpers) assert.ok(clear(b.x, b.z) - b.r > 2 * BALL_R, `roca (${b.x}, ${b.z})`);
  for (const s of c.spinners) assert.ok(clear(s.x, s.z) - s.len / 2 - WALL_HALF > 2 * BALL_R, 'balancín');
  const corners = (o, w = o.w, d = o.d) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [o.x + (u * w) / 2, o.z + (v * d) / 2]);
  for (const s of c.sand) for (const [x, z] of corners(s)) assert.ok(firm(x, z) && clear(x, z) > 0, `arena (${s.x}, ${s.z})`);
  for (const m of c.movers) for (let t = 0; t < 6; t += 0.1) {
    for (const [x, z] of corners({ ...moverPos(m, t), w: m.w, d: m.d })) assert.ok(clear(x, z) > 2 * BALL_R, 'vagoneta');
  }
});

test('se ven todos los muros: los que caen en el vacío (openEdges) son solo el límite del salto grande', () => {
  const hidden = wallSegmentsOf(c).filter(([a, b]) => inPit(c, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2));
  assert.equal(hidden.length, 3);
  for (const s of hidden) for (const [x, z] of s) assert.ok(x <= -12.3 && z <= -7.1 && z >= -9.3, `(${x}, ${z})`);
});

test('puentes: cada uno lleva exactamente sus dos muros', () => {
  const decks = decksOf(c);
  assert.deepEqual(decks.map((d) => d.id), ['torre', 'vuelta', 'green']);
  const count = new Map();
  for (const [a, b] of wallSegmentsOf(c)) {
    const d = deckAt(decks, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    if (d) count.set(d.id, (count.get(d.id) ?? 0) + 1);
  }
  assert.deepEqual(Object.fromEntries(count), { torre: 2, vuelta: 2, green: 2 });
});

test('alturas: sin escalones en suelo firme', () => {
  for (let x = -16.5; x < 18; x += 0.15) for (let z = -16.8; z < 16; z += 0.15) {
    if (!firm(x, z)) continue;
    const h = groundHeight(c, x, z);
    for (const [ax, az] of [[x + 0.1, z], [x, z + 0.1]]) {
      if (firm(ax, az)) assert.ok(Math.abs(groundHeight(c, ax, az) - h) < 0.12, `escalón en (${x.toFixed(1)}, ${z.toFixed(1)})`);
    }
  }
  assert.deepEqual([c.tee, [3.2, 1], [-11, -3], [16, -3], [3, -7], c.cup].map((p) => groundHeight(c, ...p)), [1.2, 0, 0.7, 0.8, 0.8, 1.4]);
});

test('el tonel: el viento da para la vuelta entera y deja la bola ante la rampa', () => {
  for (const power of [0.2, 0.4, 0.8]) {
    const r = shot([3.96, 10], 0, power);
    assert.ok(r.loop && !r.pit && r.z < 1 && r.z > -0.9, `fuerza ${power}: para en z ${r.z.toFixed(1)}`);
  }
  // la que se queda en la boca puede seguir: un golpe fuerte da la vuelta
  assert.ok(shot([3.96, 6.9], 0, 0.7).z < 1);
  // y por la derecha se pasa sin tonel
  const side = shot([6.6, 8], 0, 0.4);
  assert.ok(!side.loop && side.z < 4.2);
});

test('camino del salto corto: fuerte llega a la mesa de en medio; floja cae al vacío', () => {
  for (const power of [0.6, 0.8, 1]) {
    const r = shot([3.24, 1], 0, power);
    assert.ok(r.ramps[0] === 0 && !r.pit && r.z < -4.9, `fuerza ${power}: z ${r.z.toFixed(1)}`);
  }
  const weak = shot([3.24, 1], 0, 0.45);
  assert.ok(weak.ramps.length === 1 && weak.pit);
});

test('camino del molino: de la plaza a la mesa, y el viento da el salto grande hasta el green', () => {
  const up = shot([2, 1.6], OESTE, 0.9);
  assert.ok(!up.pit && up.x < -9.7, `cuesta: x ${up.x.toFixed(1)}`);
  for (const power of [0.4, 0.6, 0.8]) {
    const r = shot([-11, 0.5], 0, power);
    assert.ok(r.ramps[0] === 1 && !r.pit && r.z < -9.3, `fuerza ${power}: z ${r.z.toFixed(1)}`);
  }
});

test('camino de la torre: se llega de la plaza al green por los puentes, sin saltos ni caídas', () => {
  for (const [from, yaw, power, ok] of [
    [[7, 1.4], ESTE, 0.7, (r) => r.x > 12.8],
    [[15.9, 0.6], 0.02, 0.5, (r) => r.z < -4],
    [[14, -7], OESTE, 0.6, (r) => r.x < 5.6],
    [[4.4, -7], OESTE, 0.5, (r) => r.x < 0 && r.z < -7],
    [[-1.4, -12.5], OESTE, 0.7, (r) => r.x < -6.6],
  ]) {
    const r = shot(from, yaw, power);
    assert.ok(!r.pit && !r.ramps.length && ok(r), `desde ${from}: (${r.x.toFixed(1)}, ${r.z.toFixed(1)})`);
  }
});

test('el vacío devuelve la bola, parada, al sitio exacto del golpe', () => {
  const r = shot([3.24, 1], 0, 0.45);
  assert.deepEqual([r.x, r.z, r.vx, r.vz], [3.24, 1, 0, 0]);
  // nada queda en pie en los labios de los saltos
  for (const [x, z] of [[-11, -7.15], [-11, -9.25], [3.2, -2.55], [3.2, -4.85]]) assert.ok(inPit(c, x, z), `(${x}, ${z})`);
});

test('la bola siempre se para, en suelo firme, y de donde para se puede salir', () => {
  let s = 4321;
  const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const spots = [c.tee, ...c.waypoints];
  for (let i = 0; i < 150; i++) {
    const from = spots[Math.floor(rng() * spots.length)];
    const r = shot(from, rng() * 6.28, 0.1 + rng() * 0.9, c, Math.floor(rng() * 5000));
    assert.ok(r.stopped, `no se para desde ${from}`);
    if (r.sunk) continue;
    assert.ok(firm(r.x, r.z), `para en (${r.x}, ${r.z})`);
    if (r.pit) assert.deepEqual([r.x, r.z], from);
    else spots.push([r.x, r.z]);
  }
  for (const p of spots) {
    const out = Array.from({ length: 48 }, (_, k) => k).some((k) => {
      const r = shot(p, (k % 24) * 0.2618, k < 24 ? 0.4 : 0.8);
      return r.sunk || (!r.pit && Math.hypot(r.x - p[0], r.z - p[1]) > 1.5);
    });
    assert.ok(out, `atrapada en ${p}`);
  }
});

test('determinismo: el servidor repite igual el tonel, los saltos y las caídas', () => {
  const shots = [{ tick: 10, ...quantizeShot(0.13, 0.5) }, { tick: 2400, ...quantizeShot(1.5, 0.8) }];
  const a = replayHole(c, shots, { endTick: 5000 });
  assert.ok(a.ok, a.reason);
  assert.deepEqual(replayHole(structuredClone(c), structuredClone(shots), { endTick: 5000 }), a);
  for (const [from, power] of [[[3.96, 10], 0.4], [[3.24, 1], 0.8], [[-11, 0.5], 0.6], [[3.24, 1], 0.45]]) {
    assert.deepEqual(shot(from, 0, power, c, 77), shot(from, 0, power, structuredClone(c), 77));
  }
});

// la media de los rivales (par + 2,5) ya la vigila courses.test.js con sus 12 partidas: aquí, que uno flojo no se atasca
test('un rival flojo emboca siempre por debajo del máximo', () => {
  let s = 777;
  const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 4; i++) {
    const bot = new Bot({ id: 'b', skill: 0.7 }, c, segs, rng);
    const strokes = bot.finishInstantly(0);
    assert.ok(bot.sunk && strokes < c.maxStrokes, `${strokes} golpes`);
  }
});
