import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COURSES, MATCH_COURSE_COUNT } from '../src/game/courses.js';
import { THEMES } from '../src/game/themes.js';
import { DT, inPit, insidePoly, isMoving, portalAt, segmentsOf, shotVelocity, step, wallSegmentsOf } from '../src/game/physics.js';

// La Estación Orbital (hoyo 22, índice 21): spec en 02-DOCS/wiki/ftd/mapa-estacion-orbital.md
const c = COURSES[21];
const segs = segmentsOf(c);

function shoot(from, yaw, power) {
  const ball = { x: from[0], z: from[1], vx: 0, vz: 0, ...shotVelocity(yaw, power) };
  let fell = false, sunk = false;
  for (let t = 1; isMoving(ball) && t < 120 * 30; t++) {
    const r = step(c, segs, ball, t * DT, DT);
    if (r.lava) fell = true;
    if (r.sunk) { sunk = true; break; }
  }
  return { x: ball.x, z: ball.z, fell, sunk };
}

test('La Estación Orbital es el hoyo 22 (índice 21), el último de las mesas de torneo y con tema space', () => {
  assert.equal(c.name, 'La Estación Orbital');
  // detrás solo van hoyos de Mapas
  assert.ok(COURSES.slice(22).every((x) => x.mapsOnly));
  assert.equal(c.theme, 'space');
  assert.ok(THEMES.space);
  assert.ok(!c.mapsOnly, 'entra en las partidas de mesa');
  // las partidas sortean los 22 hoyos (migración 20261216120000)
  assert.equal(MATCH_COURSE_COUNT, 22);
  assert.equal(c.par, 10);
  assert.ok(c.maxStrokes >= 20 && c.maxStrokes <= 25);
});

test('modelo: el glb dibuja la cubierta y el espacio; el motor ve hasta 2,5 km, techo del hangar y vacío sin fondo', () => {
  assert.equal(c.model.url, '/models/espacio-blender.glb');
  assert.deepEqual([...c.model.hide].sort(), ['backdrop', 'banks', 'decor', 'floor', 'terrain']);
  assert.equal(c.model.far, 2500);
  // el techo del hangar se oculta en la vista general
  assert.equal(c.model.ceilingY, 7);
  // los huecos del vacío no tienen fondo del motor: se ve el espacio del modelo
  assert.equal(THEMES.space.decor.pit.floor.open, true);
});

test('tamaño: unos 20 x 45 m, como el Santuario', () => {
  const xs = c.outline.map((p) => p[0]), zs = c.outline.map((p) => p[1]);
  assert.equal(Math.max(...xs) - Math.min(...xs), 20);
  assert.ok(Math.abs(Math.max(...zs) - Math.min(...zs) - 44.6) < 1e-9);
});

test('límites: salida, hoyo, portal, aceleradores, placas y orbes dentro de la pista y fuera del vacío', () => {
  const inside = ([x, z]) => insidePoly(c.outline, x, z);
  for (const p of [c.tee, c.cup, ...c.portals.flatMap((q) => [q.a, q.b])]) {
    assert.ok(inside(p), `${p} fuera`);
    assert.ok(!inPit(c, ...p), `${p} en el vacío`);
  }
  for (const p of c.portals) assert.equal(portalAt(c, ...p.b), -1);
  for (const o of [...c.boosts, ...c.sand, ...c.bumpers, ...c.movers, ...c.spinners]) {
    assert.ok(inside([o.x, o.z]), `${o.x},${o.z} fuera`);
    assert.ok(!inPit(c, o.x, o.z), `${o.x},${o.z} en el vacío`);
  }
});

test('el vacío: dos rectángulos dentro del contorno que dejan las dos pasarelas', () => {
  const xs = c.outline.map((p) => p[0]);
  for (const { poly } of c.pits) {
    assert.equal(poly.length, 4, 'rectángulo (el motor dibuja el recuadro)');
    for (const [x] of poly) assert.ok(x > Math.min(...xs) + 0.05 && x < Math.max(...xs) - 0.05, 'a más de 5 cm del borde');
  }
  // pasarela segura de la izquierda y estrecha de la derecha: hay suelo de punta a punta del vacío
  for (const x of [-8.8, 2.8]) for (let z = 10.2; z >= 6.6; z -= 0.2) assert.ok(!inPit(c, x, z), `pasarela ${x}: ${z}`);
  // entre ellas, vacío
  assert.ok(inPit(c, -3, 8.4) && inPit(c, 6, 8.4));
});

test('el vacío: la bola que cae vuelve al sitio del golpe', () => {
  const r = shoot([-3, 12.4], Math.PI, 0); // potencia 0: no se mueve
  assert.ok(!r.fell);
  const from = [-5, 12];
  const fall = shoot(from, 0, 0.5);
  assert.ok(fall.fell, 'cae al vacío');
  assert.deepEqual([fall.x, fall.z], from);
});

test('rampa de lanzamiento: floja cae al vacío, a tope salta al módulo del radar', () => {
  const r = c.ramps[0];
  assert.deepEqual(r.dir, [0, -1]);
  const weak = shoot([r.x, 14], 0, 0.55);
  assert.ok(weak.fell);
  const full = shoot([r.x, 14], 0, 1);
  assert.ok(!full.fell && full.z < 6.6, `acaba en ${full.z}`);
});

test('pasarela estrecha de la derecha: un tiro recto por ella cruza el vacío', () => {
  const r = shoot([2.8, 12], 0, 0.7);
  assert.ok(!r.fell && r.z < 6.6, `acaba en ${r.x},${r.z}`);
});

test('anillo de atraque: el hoyo solo se ve desde el este', () => {
  const [cx, cz] = c.cup;
  const walls = wallSegmentsOf(c);
  const cross = (ax, az, bx, bz, [[px, pz], [qx, qz]]) => {
    const o = (x1, z1, x2, z2, x3, z3) => (x2 - x1) * (z3 - z1) - (z2 - z1) * (x3 - x1);
    return o(ax, az, bx, bz, px, pz) * o(ax, az, bx, bz, qx, qz) < 0 && o(px, pz, qx, qz, ax, az) * o(px, pz, qx, qz, bx, bz) < 0;
  };
  const open = (ang) => !walls.some((w) => cross(cx, cz, cx + 3 * Math.cos(ang), cz + 3 * Math.sin(ang), w));
  assert.ok(open(0), 'abierto al este');
  for (const deg of [60, 90, 135, 180, 225, 270, 300]) assert.ok(!open((deg * Math.PI) / 180), `cerrado a ${deg}°`);
  // y un golpe suave desde el este entra
  assert.ok(shoot([cx + 2.4, cz], -Math.PI / 2, 0.34).sunk);
});

test('sin carriles muertos: desde todo el suelo se llega al hoyo sin cruzar muros ni el vacío', () => {
  const G = 0.25, xs = c.outline.map((p) => p[0]), zs = c.outline.map((p) => p[1]);
  const X0 = Math.min(...xs), Z0 = Math.min(...zs);
  const NX = Math.ceil((Math.max(...xs) - X0) / G) + 1, NZ = Math.ceil((Math.max(...zs) - Z0) / G) + 1;
  // las paredes engordadas: el centro de la bola no pasa a menos de WALL_HALF + radio
  const near = (x, z) => segs.some(([[ax, az], [bx, bz]]) => {
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(ax + dx * t - x, az + dz * t - z) < 0.28;
  });
  const free = (i, j) => {
    const x = X0 + i * G, z = Z0 + j * G;
    return insidePoly(c.outline, x, z) && !inPit(c, x, z) && !near(x, z);
  };
  const seen = new Uint8Array(NX * NZ);
  const ci = Math.round((c.cup[0] - X0) / G), cj = Math.round((c.cup[1] - Z0) / G);
  const q = [[ci, cj]];
  seen[cj * NX + ci] = 1;
  while (q.length) {
    const [i, j] = q.pop();
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= NX || b >= NZ || seen[b * NX + a] || !free(a, b)) continue;
      seen[b * NX + a] = 1;
      q.push([a, b]);
    }
  }
  let dead = 0;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (free(i, j) && !seen[j * NX + i]) dead++;
  assert.equal(dead, 0, `${dead} celdas sin salida`);
  const ti = Math.round((c.tee[0] - X0) / G), tj = Math.round((c.tee[1] - Z0) / G);
  assert.ok(seen[tj * NX + ti], 'la salida llega al hoyo');
});

test('layout.json de Blender está al día con courses.js', () => {
  const layout = JSON.parse(readFileSync(new URL('../01-TOOLS/blender/espacio/layout.json', import.meta.url), 'utf8'));
  assert.equal(layout.index, 21);
  for (const k of ['outline', 'walls', 'pits', 'cup', 'tee', 'ramps', 'portals', 'sand', 'boosts', 'bumpers', 'spinners', 'movers']) {
    assert.deepEqual(layout[k], JSON.parse(JSON.stringify(c[k])), k);
  }
  assert.deepEqual(layout.segments, JSON.parse(JSON.stringify(wallSegmentsOf(c))));
});

test('tema space: Sol duro desde la izquierda, relleno azul de la Tierra, mamparos de casco propios, niebla lejana', () => {
  const t = THEMES.space;
  const [x, y, z] = t.sunDir;
  assert.ok(x < 0 && y > 0 && z < 0, 'el Sol a la izquierda, por delante y sobre el horizonte');
  // el Sol y la Tierra del modelo de Blender (PLATAFORMA): misma dirección que las luces
  const unit = (v) => v.map((k) => k / Math.hypot(...v));
  unit(t.sunDir).forEach((k, i) => assert.ok(Math.abs(k - unit([-0.405, 0.105, -0.909])[i]) < 1e-3, 'Sol'));
  unit(t.fill.dir).forEach((k, i) => assert.ok(Math.abs(k - unit([0.437, 0.07, -0.897])[i]) < 1e-3, 'Tierra'));
  assert.ok(t.fill.dir[1] > 0, 'relleno por encima del horizonte');
  assert.ok(t.sunIntensity >= 2.5);
  assert.ok(t.fill && t.fill.dir[0] > 0, 'relleno desde la derecha');
  assert.equal(t.decor.walls.kind, 'space', 'mamparos de casco propios, no el neón de ciudad');
  assert.ok(!t.neon && !t.wallNeon, 'sin el entorno neón ni sus muros');
  assert.ok(t.fogNear >= 300 && t.fogFar >= 2000);
  assert.equal(t.flora.grass, 0);
});
