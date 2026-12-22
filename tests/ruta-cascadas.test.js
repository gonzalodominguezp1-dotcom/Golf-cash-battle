import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { COURSES } from './helpers/catalog.js';
import { MATCH_COURSE_COUNT } from '../src/game/courses.js';
import { THEMES } from '../src/game/themes.js';
import { DT, inLava, insidePoly, isMoving, segmentsOf, shotVelocity, step, windmillBlocks } from '../src/game/physics.js';
import { groundHeight } from '../src/game/render/terrain.js';

// La Ruta de las Cascadas (hoyo 24, índice 23): bajar la montaña siguiendo el río. Solo en Mapas de momento
const c = COURSES[24];
const segs = segmentsOf(c);
// sin lo que depende del momento del golpe
const still = { ...c, movers: [], windmills: [] };

/** Golpe desde (x, z): dónde para, si entra, si cae al agua (vuelve al sitio), si salta o toma la cueva. */
function shoot([x, z], yaw, power, course = still, t0 = 0) {
  const b = { x, z, vx: 0, vz: 0, ...shotVelocity(yaw, power) };
  let ramp = false, portal = false;
  for (let t = 1; isMoving(b) && t < 120 * 30; t++) {
    const r = step(course, segs, b, t0 + t * DT, DT);
    if (r.launch) ramp = true;
    if (r.portal >= 0) portal = true;
    if (r.sunk) return { x: b.x, z: b.z, sunk: true, ramp, portal };
    if (r.lava) return { x: b.x, z: b.z, lost: true, ramp, portal };
  }
  return { x: b.x, z: b.z, ramp, portal, moving: isMoving(b) };
}

test('La Ruta de las Cascadas es el hoyo 25 (índice 24), solo de Mapas, par 10 y 20 golpes, con tema y modelo propios', () => {
  assert.equal(c.name, 'La Ruta de las Cascadas');
  assert.equal(c.mapsOnly, true);
  assert.equal(MATCH_COURSE_COUNT, 23);
  assert.equal(c.par, 10);
  assert.equal(c.maxStrokes, 20);
  assert.equal(c.theme, 'cascadas');
  assert.equal(THEMES.cascadas.sound, 'waterfall');
  assert.equal(c.model.url, '/models/ruta-blender.glb');
  for (const layer of ['floor', 'banks', 'water', 'walls']) assert.ok(c.model.hide.includes(layer), layer);
});

test('modelo: como mucho 60.000 triángulos y 3 MB', () => {
  const file = new URL('../public/models/ruta-blender.glb', import.meta.url);
  assert.ok(statSync(file).size <= 3 * 1024 * 1024);
  const raw = readFileSync(file);
  const gltf = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)));
  const tris = gltf.meshes.flatMap((m) => m.primitives).reduce((s, p) => s + gltf.accessors[p.indices].count / 3, 0);
  assert.ok(tris > 10000 && tris <= 60000, `${tris} triángulos`);
});

test('salida, hoyo, puntos de paso y obstáculos en suelo firme; la montaña baja de la salida al templo', () => {
  const firm = (x, z) => insidePoly(c.outline, x, z) && !inLava(c, x, z);
  for (const p of [c.tee, c.cup, ...c.waypoints]) assert.ok(firm(...p), `${p}`);
  for (const o of [...c.bumpers, ...c.sand, ...c.ramps]) assert.ok(firm(o.x, o.z), `${o.x}, ${o.z}`);
  const h = (z) => groundHeight(c, 0, z);
  assert.ok(h(30) > h(20) && h(20) > h(-10), `${h(30)} ${h(20)} ${h(-10)}`);
  assert.ok(groundHeight(c, ...c.cup) < h(-37), 'el hoyo va en el fondo del embudo');
});

test('puente colgante: recto cruza el barranco; torcido, al río', () => {
  const from = [-0.2, 19.4];
  const ok = shoot(from, -0.255, 0.65);
  assert.ok(!ok.lost && ok.z < 10.8 + 0.22 * ok.x, `para en ${ok.x}, ${ok.z}`);
  assert.ok(shoot(from, -0.155, 0.65).lost && shoot(from, -0.355, 0.65).lost);
});

test('salto a la balsa: medido llega; flojo, a tope o torcido, al río', () => {
  const from = [5.2, 22.4];
  const ok = shoot(from, -0.015, 0.825);
  assert.ok(ok.ramp && !ok.lost && ok.z > 8 && ok.z < 13.4, `para en ${ok.x}, ${ok.z}`);
  for (const [yaw, p] of [[-0.015, 0.5], [-0.015, 1], [0.085, 0.825], [-0.115, 0.825]]) assert.ok(shoot(from, yaw, p).lost, `${yaw} ${p}`);
});

test('la Gran Caída: desde la rampa se salta el cantil; sin rampa no se puede pasar', () => {
  const ok = shoot([7.4, 6.2], -0.105, 0.925);
  assert.ok(ok.ramp && !ok.lost && ok.z < -1.3, `para en ${ok.x}, ${ok.z}`);
  assert.ok(shoot([7.4, 6.2], -0.205, 0.925).lost, 'torcido, al agua');
  // a ras de suelo, desde los lados de la rampa, nadie cruza el muro del cantil por ese canal
  for (const x of [5, 5.8, 6.3, 8.5]) {
    for (const z of [0, 1.5, 3, 4.5]) {
      for (let k = -10; k <= 10; k++) {
        const r = shoot([x, z], k * 0.1, 0.8);
        if (!r.lost && !r.ramp && !r.portal) assert.ok(r.z > -1.2 || r.x < 5, `desde ${x}, ${z} para en ${r.x}, ${r.z}`);
      }
    }
  }
});

test('la cueva: la boca lleva por el tobogán antes del río; torcido, se queda en la cornisa', () => {
  const ok = shoot([0.6, 3], -0.36, 0.5);
  assert.ok(ok.portal && !ok.lost && ok.z < -5 && ok.z > -9, `para en ${ok.x}, ${ok.z}`);
  assert.ok(!shoot([0.6, 3], -0.56, 0.5).portal);
});

test('el molino: con la puerta libre se pasa; flojo se queda corto y el aspa la cierra', () => {
  const ok = shoot([0, -5.4], -0.06, 0.55);
  assert.ok(!ok.lost && ok.z < -11 && Math.abs(ok.x) < 2, `para en ${ok.x}, ${ok.z}`);
  assert.ok(shoot([0, -5.4], -0.06, 0.33).z > -11);
  // en algún momento el aspa tapa la puerta: ese golpe no cruza
  const wm = c.windmills[0];
  const blocked = Array.from({ length: 80 }, (_, i) => i * 0.1).filter((t0) => shoot([0, -5.4], -0.06, 0.55, c, t0).z > -10);
  assert.ok(windmillBlocks(wm, 0) !== undefined && blocked.length > 0 && blocked.length < 60, `${blocked.length}/80`);
});

test('los troncos de la poza: el codo bien medido cruza; torcido o a tope, al agua', () => {
  const ok = shoot([0.2, -16.4], -0.45, 0.95);
  assert.ok(!ok.lost && ok.z < -27.5, `para en ${ok.x}, ${ok.z}`);
  for (const [yaw, p] of [[-0.35, 0.95], [-0.25, 0.95]]) assert.ok(shoot([0.2, -16.4], yaw, p).lost, `${yaw} ${p}`);
});

test('ninguna reaparición atrapa la bola: desde cualquier sitio donde para hay un golpe que avanza', () => {
  let s = 4321;
  const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const spots = new Map([[`${c.tee}`, c.tee]]);
  let cur = c.tee;
  for (let i = 0; i < 1500; i++) {
    const r = shoot(cur, rng() * 6.283, 0.2 + rng() * 0.8);
    assert.ok(!r.moving, `la bola no se para desde ${cur}`);
    if (r.sunk) cur = c.tee;
    else if (!r.lost) {
      cur = [r.x, r.z];
      spots.set(`${Math.round(r.x)},${Math.round(r.z)}`, cur);
    }
  }
  assert.ok(spots.size > 150, `${spots.size} sitios`);
  for (const from of spots.values()) {
    let free = false;
    for (let i = 0; i < 48 && !free; i++) {
      for (const p of [0.15, 0.3, 0.5, 0.75]) {
        const r = shoot(from, (i / 48) * 6.283, p);
        if (!r.lost && (r.sunk || Math.hypot(r.x - from[0], r.z - from[1]) > 1)) {
          free = true;
          break;
        }
      }
    }
    assert.ok(free, `atrapada en ${from}`);
  }
});

// Golpes ([yaw, potencia]) con los molinos y troncos móviles apartados; el primero sale de scripts/route-planner.mjs
const ROUTES = {
  'todo permitido': [[6.1850105367549055, 0.9285714285714286], [5.988660995905543, 1], [4.614214209960009, 0.42857142857142855], [5.301437602932776, 0.6428571428571429], [0.09817477042468103, 1], [0, 0.9285714285714286]],
  // (de un rival simulado siguiendo los puntos de paso: sin rampas ni cueva)
  'camino seguro': [[-0.14530172052376839, 0.83502134752245], [-0.1433305541527602, 0.680161219235168], [-0.5716046011018956, 0.5104932567318052], [0.5091614565958074, 0.19750215813131883], [-0.39605648412083905, 0.2609769432613799], [0.43364663427155314, 0.7592678440225872], [1.2382139707103457, 0.2813725912761735], [0.004861268102275993, 0.5168122730863479], [0.3631047269359709, 0.7312404519039598]],
};

test('el recorrido se completa, con atajos y por lo seguro, en 6 golpes o más; los atajos ahorran', () => {
  for (const [name, shots] of Object.entries(ROUTES)) {
    let from = c.tee, sunk = false;
    for (const [yaw, power] of shots) {
      assert.ok(!sunk, name);
      const r = shoot(from, yaw, power);
      assert.ok(!r.lost, `${name}: al agua desde ${from}`);
      sunk = !!r.sunk;
      from = [r.x, r.z];
    }
    assert.ok(sunk, `${name}: no entra (para en ${from})`);
    assert.ok(shots.length >= 6, `${name}: ${shots.length}`);
  }
  assert.ok(ROUTES['camino seguro'].length > ROUTES['todo permitido'].length);
});

test('mínimo de 6 golpes o más: una búsqueda corta desde la salida no encuentra nada en 5', () => {
  let frontier = [c.tee];
  for (let depth = 1; depth <= 5; depth++) {
    const next = new Map();
    for (const from of frontier) {
      for (let yi = 0; yi < 48; yi++) {
        for (let pi = 3; pi <= 10; pi++) {
          const r = shoot(from, (yi / 48) * Math.PI * 2, pi / 10);
          assert.ok(!r.sunk, `entra en ${depth}`);
          if (!r.lost) next.set(`${Math.round(r.x)},${Math.round(r.z)}`, [r.x, r.z]);
        }
      }
    }
    // los más adelantados (la montaña baja hacia -z)
    frontier = [...next.values()].sort((a, b) => a[1] - b[1]).slice(0, 10);
  }
});
