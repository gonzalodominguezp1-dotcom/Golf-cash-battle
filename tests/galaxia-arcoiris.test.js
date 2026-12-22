import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { COURSES } from './helpers/catalog.js';
import { GALAXIA_HOLES, MATCH_COURSE_COUNT } from '../src/game/courses.js';
import { THEMES } from '../src/game/themes.js';
import { DT, inPit, insidePoly, isMoving, segmentsOf, shotVelocity, step } from '../src/game/physics.js';
import { ballPose, groundHeight } from '../src/game/render/terrain.js';

// La Galaxia Arcoíris (hoyo 23, índice 22): seis islas flotantes unidas por puentes de arcoíris. Solo en Mapas
const c = COURSES[23];
const still = { ...c, spinners: [], movers: [] };
const segs = segmentsOf(c);
const EAST = Math.PI / 2, WEST = -Math.PI / 2, NORTH = 0;

function shoot(from, yaw, power) {
  const ball = { x: from[0], z: from[1], vx: 0, vz: 0, ...shotVelocity(yaw, power) };
  let lost = false, sunk = false;
  const used = new Set();
  for (let t = 1; isMoving(ball) && t < 120 * 40; t++) {
    const r = step(still, segs, ball, t * DT, DT);
    if (r.launch) used.add(`rampa ${r.ramp}`);
    if (r.portal >= 0) used.add(`portal ${r.portal}`);
    if (ball.track?.kind === 'loop') used.add('looping');
    if (r.lava || r.outside) lost = true;
    if (r.sunk) { sunk = true; break; }
    if (lost) break;
  }
  return { x: ball.x, z: ball.z, lost, sunk, used, ball };
}

/** ¿Está la bola en suelo de verdad? (dentro del contorno, fuera de los huecos cerrados y de los fosos). */
const onFloor = (x, z) => insidePoly(c.outline, x, z) && !GALAXIA_HOLES.some((h) => insidePoly(h, x, z)) && !inPit(c, x, z);

test('es el hoyo 24 (índice 23), solo de Mapas, par 10 y 20 golpes, con tema prisma y su modelo de Blender', () => {
  assert.equal(c.name, 'La Galaxia Arcoíris');
  assert.equal(c.theme, 'prisma');
  assert.ok(THEMES.prisma);
  assert.equal(THEMES.rainbow, undefined, 'el tema antiguo ya no existe');
  assert.equal(THEMES.prisma.sound, 'prisma');
  assert.equal(c.mapsOnly, true);
  assert.equal(MATCH_COURSE_COUNT, 23);
  assert.equal(c.par, 10);
  assert.equal(c.maxStrokes, 20);
  assert.equal(c.model.url, '/models/arcoiris-blender.glb');
  assert.deepEqual([...c.model.hide].sort(), ['backdrop', 'banks', 'decor', 'floor', 'slopes', 'terrain', 'walls']);
  assert.equal(THEMES.prisma.decor.pit.floor.open, true, 'el vacío no tiene fondo: se ve el espacio del modelo');
  assert.equal(THEMES.prisma.decor.walls.kind, 'prisma');
});

test('salida, hoyo, puntos de paso y piezas están en suelo de verdad', () => {
  for (const p of [c.tee, c.cup, ...c.waypoints]) assert.ok(onFloor(...p), `${p}`);
  for (const o of [...c.boosts, ...c.sand, ...c.bumpers, ...c.spinners]) assert.ok(onFloor(o.x, o.z), `${o.x},${o.z}`);
  for (const p of c.portals) assert.ok(onFloor(...p.a) && onFloor(...p.b));
});

test('salto del puerto: por el aro de luz se llega a los asteroides; torcido se cae o no salta', () => {
  for (const power of [0.3, 0.6, 1]) {
    const r = shoot(c.tee, EAST, power);
    assert.ok(!r.lost && r.used.has('rampa 0') && r.x > 0 && r.z > 13, `${power}: ${r.x.toFixed(1)}, ${r.z.toFixed(1)}`);
  }
  // sin el empuje de la placa y con poca fuerza, desde el pie de la rampa, al vacío
  assert.ok(shoot([-7.8, 21.5], EAST, 0.4).lost);
});

test('salto de los asteroides: cae en la isla del prisma; con poca fuerza y sin la placa, al vacío', () => {
  const r = shoot([5.4, 18], NORTH, 0.5);
  assert.ok(!r.lost && r.used.has('rampa 1') && r.z < 9, `${r.x.toFixed(1)}, ${r.z.toFixed(1)}`);
  assert.ok(shoot([5.4, 15.45], NORTH, 0.55).lost);
});

test('rayo rojo: por el centro se pasa de largo el anillo; abierto, se cae al vacío y la bola vuelve', () => {
  const r = shoot([4, 5.85], WEST, 0.9);
  assert.ok(!r.lost && r.x < -4, `${r.x.toFixed(1)}, ${r.z.toFixed(1)}`);
  const bad = shoot([4, 5.85], WEST + 0.3, 0.7);
  assert.ok(bad.lost);
  assert.deepEqual([bad.ball.x, bad.ball.z], [4, 5.85]);
});

test('looping del planeta: centrado sale por un agujero de luz al pie del pozo; fuera del carril, no entra', () => {
  const r = shoot([-4.8, -2.94], WEST, 0.9);
  assert.ok(r.used.has('looping') && r.used.has('portal 1') && r.z < -9, `${r.x.toFixed(1)}, ${r.z.toFixed(1)}`);
  assert.ok(!shoot([-4.8, -1], WEST, 0.9).used.has('looping'));
  assert.ok(!shoot([-4.8, -2.94], WEST, 0.3).used.has('portal 1'), 'sin fuerza no da la vuelta');
});

test('chorro del pozo: recto entra en el agujero de luz y sale dentro de la corona; torcido, choca con la muralla', () => {
  const r = shoot([-7.74, -14.2], NORTH, 0.7);
  assert.ok(r.used.has('portal 0') && r.x > 2 && r.z < -12, `${r.x.toFixed(1)}, ${r.z.toFixed(1)}`);
  assert.ok(!shoot([-7.74, -14.2], NORTH + 0.6, 0.7).used.has('portal 0'));
});

test('ninguna bola se queda encerrada ni fuera del suelo: miles de golpes desde todo el recorrido', () => {
  let seed = 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let from = [c.tee, ...c.waypoints];
  for (let round = 0; round < 2; round++) {
    const next = [];
    for (const p of from) {
      for (let i = 0; i < 36; i++) {
        const r = shoot(p, rnd() * 2 * Math.PI, 0.3 + 0.7 * rnd());
        if (r.sunk) continue;
        assert.ok(onFloor(r.x, r.z), `desde ${p}: queda en ${r.x.toFixed(2)}, ${r.z.toFixed(2)}`);
        if (i % 9 === 0 && !r.lost) next.push([r.x, r.z]);
      }
    }
    from = next;
  }
});

test('mínimo de 6 golpes: una búsqueda en haz con la física real no emboca antes', () => {
  let frontier = [c.tee];
  const seen = new Set();
  const goal = (x, z) => Math.hypot(x - c.cup[0], z - c.cup[1]);
  for (let depth = 1; depth <= 5; depth++) {
    const next = new Map();
    for (const p of frontier) {
      for (let y = 0; y < 48; y++) {
        for (let q = 1; q <= 10; q++) {
          const r = shoot(p, (y / 48) * 2 * Math.PI, q / 10);
          assert.ok(!r.sunk, `dentro en ${depth} golpes desde ${p}`);
          const key = `${Math.round(r.x / 1.2)},${Math.round(r.z / 1.2)}`;
          if (!r.lost && !seen.has(key)) next.set(key, [r.x, r.z]);
        }
      }
    }
    // los más adelantados (z menor o más cerca del hoyo)
    frontier = [...next.entries()].sort((a, b) => (a[1][1] + goal(...a[1])) - (b[1][1] + goal(...b[1]))).slice(0, 16).map(([k, p]) => (seen.add(k), p));
  }
});

// yaw y potencia de cada golpe de una partida completa (encontrada con una búsqueda en haz)
const SOLUTION = [[1.3744467859455345,0.3],[5.988660995905543,0.7],[0.4908738521234052,0.6],[4.417864669110647,0.9],[4.516039439535327,0.9],[1.0799224746714913,1],[1.8653206380689396,0.8]];

test('el recorrido se completa (una partida grabada con la física real)', () => {
  let p = c.tee, sunk = false;
  for (const [yaw, power] of SOLUTION) {
    const r = shoot(p, yaw, power);
    assert.ok(!r.lost);
    sunk = r.sunk;
    p = [r.x, r.z];
  }
  assert.ok(sunk);
});

test('alturas: el looping y los agujeros de luz se dibujan a la altura de su terraza', () => {
  assert.equal(c.liftTracks, true);
  assert.equal(groundHeight(c, ...c.tee), 0);
  assert.ok(groundHeight(c, ...c.cup) > 2.5, 'la supernova está arriba del todo');
  const loop = ballPose(c, { x: -7.74, z: -2.58, track: { kind: 'loop', i: 0, s: 0, lat: 0 } });
  assert.ok(loop.y > 0.8, `${loop.y}`);
  const end = ballPose(c, { x: 0, z: 0, track: { kind: 'tube', i: 0, s: 1e9, u: 4 } });
  assert.ok(end.y > groundHeight(c, ...c.portals[0].b), `${end.y}`);
});

test('el modelo: menos de 60.000 triángulos y de 3 MB, sin compresión que no lea el juego, con suelo sobre el relieve', () => {
  const url = new URL('../public/models/arcoiris-blender.glb', import.meta.url);
  assert.ok(statSync(url).size <= 3 * 1048576, `${statSync(url).size} bytes`);
  const raw = readFileSync(url);
  const json = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString());
  let tris = 0;
  for (const m of json.meshes) for (const p of m.primitives) tris += json.accessors[p.indices ?? p.attributes.POSITION].count / 3;
  assert.ok(tris <= 60000, `${tris} triángulos`);
  assert.ok(json.meshes.length <= 12, 'pocas llamadas de dibujo');
  const used = json.extensionsUsed ?? [];
  assert.ok(!used.includes('KHR_draco_mesh_compression') && !used.includes('EXT_meshopt_compression'));
  assert.ok(json.nodes.some((n) => n.name === 'nocast_floor_field'));
  assert.ok(statSync(new URL('../01-TOOLS/blender/arcoiris/arcoiris.blend', import.meta.url)).size > 0);
  // el modelo se exportó del mismo hoyo que juega la física
  const layout = JSON.parse(readFileSync(new URL('../01-TOOLS/blender/arcoiris/layout.json', import.meta.url), 'utf8'));
  for (const k of ['outline', 'pits', 'levels', 'slopes', 'rods', 'tee', 'cup']) assert.deepEqual(layout[k], JSON.parse(JSON.stringify(c[k])), k);
});
