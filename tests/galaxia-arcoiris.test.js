import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, MATCH_COURSE_COUNT } from '../src/game/courses.js';
import { THEMES } from '../src/game/themes.js';
import { DT, inPit, insidePoly, isMoving, segmentsOf, shotVelocity, step } from '../src/game/physics.js';

// La Galaxia Arcoíris (hoyo 23, índice 22): pista de arcoíris que flota en el espacio. Solo en Mapas de momento
const c = COURSES[22];
const still = { ...c, spinners: [], movers: [] };
const segs = segmentsOf(c);

function shoot(from, yaw, power) {
  const ball = { x: from[0], z: from[1], vx: 0, vz: 0, ...shotVelocity(yaw, power) };
  let lost = false, sunk = false;
  for (let t = 1; isMoving(ball) && t < 120 * 40; t++) {
    const r = step(still, segs, ball, t * DT, DT);
    if (r.lava || r.outside) lost = true;
    if (r.sunk) { sunk = true; break; }
  }
  return { x: ball.x, z: ball.z, lost, sunk };
}

test('La Galaxia Arcoíris es el hoyo 23 (índice 22), solo de Mapas, con tema rainbow y su modelo de Blender', () => {
  assert.equal(c.name, 'La Galaxia Arcoíris');
  assert.equal(c.theme, 'rainbow');
  assert.ok(THEMES.rainbow);
  assert.equal(c.mapsOnly, true, 'el servidor sortea 22 hoyos: hasta subir course_count no entra en las mesas');
  assert.equal(MATCH_COURSE_COUNT, 22);
  assert.equal(c.par, 12);
  assert.equal(c.maxStrokes, 24);
  assert.equal(c.model.url, '/models/arcoiris-blender.glb');
  assert.deepEqual([...c.model.hide].sort(), ['backdrop', 'banks', 'decor', 'floor', 'terrain']);
  assert.equal(THEMES.rainbow.decor.pit.floor.open, true, 'el vacío no tiene fondo: se ve el espacio del modelo');
  assert.equal(THEMES.rainbow.decor.walls.kind, 'rainbow', 'barandillas redondas de arcoíris');
});

test('un recorrido largo: salida, hoyo, aceleradores, estrellas y polvo dentro de la pista y fuera del vacío', () => {
  const inside = ([x, z]) => insidePoly(c.outline, x, z);
  for (const p of [c.tee, c.cup, ...c.waypoints]) assert.ok(inside(p) && !inPit(c, ...p), `${p}`);
  for (const o of [...c.boosts, ...c.sand, ...c.bumpers, ...c.spinners]) assert.ok(inside([o.x, o.z]) && !inPit(c, o.x, o.z), `${o.x},${o.z}`);
  // el asteroide del atajo está fuera de la pista (como el roble)
  for (const t of c.trees) assert.ok(!inside([t.x, t.z]));
  // largo: más de 80 m de recorrido entre puntos de paso
  const pts = [c.tee, ...c.waypoints, c.cup];
  const len = pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
  assert.ok(len > 80, `${len.toFixed(1)} m`);
});

test('el puente sin barandilla: hay suelo de punta a punta en el centro y vacío a los dos lados', () => {
  for (let z = 0.4; z >= -5.6; z -= 0.2) assert.ok(!inPit(c, -9, z), `puente: ${z}`);
  assert.ok(inPit(c, -10.6, -2.6) && inPit(c, -7.4, -2.6));
  // la bola que cae al vacío vuelve al sitio del golpe
  const r = shoot([-9, 0.4], 0.7, 0.35);
  assert.ok(r.lost);
});

test('atajo de la salida: con fuerza casi máxima, la rampa salta dos tramos; con menos, la bola cae al vacío', () => {
  const foot = [-0.78, 17.4];
  const full = shoot(foot, 0, 1);
  assert.ok(!full.lost && full.z < 5.5 && full.z > 2.5, `cae en el cuarto tramo (${full.x.toFixed(2)}, ${full.z.toFixed(2)})`);
  assert.ok(shoot(foot, 0, 0.8).lost, 'a 0,8 se queda corta y cae al vacío');
});

test('atajo del cometa: la rampa del sexto tramo cae en la plataforma del hoyo (y a veces dentro, como el roble)', () => {
  let landed = 0, aces = 0;
  for (let p = 0.8; p <= 1.0001; p += 0.02) {
    const r = shoot([4.5, -7.9], 0, p);
    if (!r.lost) landed++;
    if (r.sunk) aces++;
  }
  assert.ok(landed >= 8, `${landed} golpes caen en la plataforma`);
  assert.ok(aces <= 1, 'el hoyo en uno es raro');
  assert.ok(shoot([4.5, -7.9], 0, 0.6).lost, 'sin fuerza, al vacío');
});
