import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { COURSES } from '../src/game/courses.js';
import { DT, inPit, insidePoly, isMoving, segmentsOf, shotVelocity, step } from '../src/game/physics.js';
import { groundHeight, hasRelief } from '../src/game/render/terrain.js';
import { decksOf } from '../src/game/render/courseModelRules.js';
import { parseFlora } from '../src/game/render/assets/floraModelo.js';
import { makeModelFires, parseFires } from '../src/game/render/assets/fuegoModelo.js';
import { cornerFit } from '../src/game/render/assets/wallCorners.js';
import { wallSegmentsOf } from '../src/game/physics.js';

const c = COURSES.find((x) => x.name === 'Islas en las Nubes');
const segs = segmentsOf(c);
const still = { ...c, spinners: [], movers: [] };

/** Golpe desde (x, z): dónde para, si entra, si cae al vacío y por dónde ha pasado. */
function shot([x, z], yaw, power) {
  const b = { x, z, vx: 0, vz: 0, ...shotVelocity(yaw, power) };
  const path = [];
  let launch = false;
  for (let t = 1; isMoving(b) && t < 120 * 25; t++) {
    const r = step(still, segs, b, 0, DT);
    if (r.launch) launch = true;
    if (r.lava) return { lost: true, pit: r.pit, at: r.lava, x: b.x, z: b.z, vx: b.vx, vz: b.vz, path, launch };
    if (r.sunk) return { sunk: true, path, launch };
    if (!b.air) path.push([b.x, b.z]);
  }
  return { x: b.x, z: b.z, path, launch };
}

/** La altura no pega saltos al andar en línea recta de a a b. */
function continua(a, b) {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.02);
  // muestras a medio paso: en la raya exacta entre una cuesta y su nivel, insidePoly (par-impar) no ve ninguno
  let prev = groundHeight(c, ...a);
  for (let i = 0; i <= n; i++) {
    const f = Math.min(1, (i + 0.5) / n), x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f;
    const h = groundHeight(c, x, z);
    assert.ok(Math.abs(h - prev) < 0.03, `escalón de ${(h - prev).toFixed(3)} m en (${x.toFixed(2)}, ${z.toFixed(2)})`);
    prev = h;
  }
}

test('islas: el hoyo 23 (índice 22), solo en Mapas, con salida y hoyo dentro del contorno y en suelo', () => {
  assert.equal(COURSES.indexOf(c), 22);
  assert.equal(c.mapsOnly, true);
  for (const p of [c.tee, c.cup]) {
    assert.ok(insidePoly(c.outline, ...p), `${p} fuera del contorno`);
    assert.ok(!inPit(c, ...p), `${p} sobre el vacío`);
  }
  assert.ok(hasRelief(c));
  assert.equal(groundHeight(c, ...c.tee), 0);
  assert.equal(groundHeight(c, ...c.cup), 2.4);
});

test('islas: las cuestas empalman con los niveles y la ruta y los puentes no tienen escalones', () => {
  for (const s of c.slopes) {
    // toda cuesta de este hoyo sube hacia -z: un tramo que la cruza entera, con un metro por cada punta
    assert.deepEqual(s.dir, [0, 1]);
    continua([s.x, s.z + s.d / 2 + 0.5], [s.x, s.z - s.d / 2 - 0.5]);
  }
  const route = [c.tee, ...c.waypoints, c.cup];
  for (let i = 1; i < route.length; i++) continua(route[i - 1], route[i]);
  for (const d of decksOf(c)) continua(d.a, d.b);
});

// golpes [giro, potencia] de la salida al hoyo por el camino seguro
const SEGURO = [[-0.244, 1], [2.304, 1], [1.571, 0.9], [0, 1], [-2.653, 0.7]];

test('islas: el camino seguro llega de la salida al hoyo sin caer, sin rampa y sin el puente roto', () => {
  let p = c.tee;
  for (const [i, [yaw, power]] of SEGURO.entries()) {
    const r = shot(p, yaw, power);
    assert.ok(!r.lost && !r.launch, `golpe ${i + 1}: cae o salta`);
    assert.ok(r.path.every(([x, z]) => !(x > 2.05 && x < 3.65 && z < -5.75 && z > -9.65)), `golpe ${i + 1}: por el puente roto`);
    assert.equal(!!r.sunk, i === SEGURO.length - 1, `golpe ${i + 1}`);
    p = [r.x, r.z];
  }
});

test('islas: los puentes se cruzan rodando en los dos sentidos', () => {
  // potencia justa para pasar el tablero; el roto va cuesta arriba hacia -z
  const cruces = [
    ['oeste', [-9.1, -0.5], [1, 0], 0.4], ['oeste', [-5, -0.5], [-1, 0], 0.4],
    ['cascadas', [3.68, 3], [4.2, 3.8], 0.5], ['cascadas', [8.32, 7.2], [-4.2, -3.8], 0.5],
    ['roto', [3, -5.45], [0, -1], 0.6], ['roto', [3, -9.95], [0, 1], 0.3],
    ['mirador', [5.3, -12.3], [1, 0], 0.4], ['mirador', [8.7, -12.3], [-1, 0], 0.4],
    ['norte', [12.7, -5.5], [0, -1], 0.4], ['norte', [12.7, -9.7], [0, 1], 0.4],
  ];
  const decks = decksOf(c);
  assert.equal(decks.length, 5);
  for (const [id, from, [ux, uz], power] of cruces) {
    const len = Math.hypot(ux, uz), dx = ux / len, dz = uz / len;
    const d = decks.find((x) => x.id === id);
    const r = shot(from, Math.atan2(dx, -dz), power);
    assert.ok(!r.lost, `${id} desde ${from}: cae`);
    // acaba más allá de la punta contraria del tablero
    const far = Math.max(...[d.a, d.b].map(([x, z]) => (x - from[0]) * dx + (z - from[1]) * dz));
    assert.ok(r.path.some(([x, z]) => (x - from[0]) * dx + (z - from[1]) * dz > far), `${id} desde ${from}: no llega al otro lado`);
  }
});

test('islas: al caer al vacío la bola vuelve parada al sitio del golpe', () => {
  // desde la mitad del puente roto, por cada lado
  for (const yaw of [Math.PI / 2, -Math.PI / 2]) {
    const r = shot([3, -7.7], yaw, 0.6);
    assert.ok(r.lost && r.pit, `giro ${yaw}: no cae`);
    assert.ok(inPit(c, ...r.at), `cae en ${r.at}`);
    assert.deepEqual([r.x, r.z, r.vx, r.vz], [3, -7.7, 0, 0]);
  }
});

test('islas: la rampa salta el vacío con fuerza y floja cae a las nubes', () => {
  const from = [2, -2.5], yaw = Math.PI / 2;
  const floja = shot(from, yaw, 0.65);
  assert.ok(floja.launch && floja.lost && floja.pit, 'floja no cae');
  assert.deepEqual([floja.x, floja.z], from);
  const fuerte = shot(from, yaw, 0.85);
  assert.ok(fuerte.launch && !fuerte.lost, 'fuerte cae');
  assert.ok(fuerte.x > 12.4, `para en ${fuerte.x}, ${fuerte.z}`);
  assert.equal(groundHeight(c, fuerte.x, fuerte.z), 2.4);
});

test('islas: el modelo existe y trae el suelo y la vegetación', () => {
  const url = new URL(`../public${c.model.url}`, import.meta.url);
  assert.ok(existsSync(url), c.model.url);
  const glb = readFileSync(url);
  assert.equal(glb.toString('latin1', 0, 4), 'glTF');
  assert.equal(glb.toString('latin1', 16, 20), 'JSON');
  const gltf = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  const nodes = gltf.nodes ?? [];
  const floors = nodes.filter((n) => /nocast_floor_/.test(n.name ?? '') && n.mesh !== undefined);
  assert.ok(floors.length > 0, 'sin nodos de suelo');

  // la caja del suelo (posiciones cuantizadas: escala y traslado del nodo) alcanza la salida y el hoyo
  const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const n of floors) {
    for (const prim of gltf.meshes[n.mesh].primitives) {
      const acc = gltf.accessors[prim.attributes.POSITION];
      const k = acc.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[acc.componentType] ?? 1 : 1;
      [0, 2].forEach((axis, i) => {
        const s = n.scale?.[axis] ?? 1, t = n.translation?.[axis] ?? 0;
        lo[i] = Math.min(lo[i], (acc.min[axis] / k) * s + t);
        hi[i] = Math.max(hi[i], (acc.max[axis] / k) * s + t);
      });
    }
  }
  for (const [x, z] of [c.tee, c.cup]) assert.ok(x > lo[0] && x < hi[0] && z > lo[1] && z < hi[1], `sin suelo en ${x}, ${z}`);

  const root = nodes.find((n) => n.extras?.flora);
  assert.ok(root, 'ningún nodo trae `flora`');
  const flora = parseFlora(root.extras.flora);
  assert.ok(flora && flora.trees.length + flora.shrubs.length > 0, 'flora vacía o mal formada');
  assert.ok(nodes.some((n) => /proto_(tree|bush)_/.test(n.name ?? '')), 'faltan los tipos de planta');

  // el fuego de las antorchas de piedra
  const fires = parseFires(root.extras.fires);
  assert.ok(fires.length >= 10, `solo ${fires.length} llamas`);
  for (const [x, , z] of fires) assert.ok(!insidePoly(c.outline, x, z) || inPit(c, x, z), `una antorcha dentro del juego en ${x}, ${z}`);
});

test('islas: las llamas van en una sola malla y una lista mal formada no rompe nada', () => {
  assert.deepEqual(parseFires('{mal'), []);
  assert.deepEqual(parseFires([[1, 2, 3], [1, 2, 3, 0], [1, 2, NaN, 1], [1, 2, 3, 0.8]]), [[1, 2, 3, 0.8]]);
  assert.equal(makeModelFires([]), null);
  const f = makeModelFires([[0, 1, 0, 1], [4, 2, -3, 0.8]]);
  assert.equal(f.mesh.geometry.instanceCount, 2);
  f.update(3);
  assert.equal(f.mesh.material.uniforms.uTime.value, 3);
  f.dispose();
});

test('islas: cada pilar tapa las puntas de todos los muros que llegan a él', () => {
  assert.deepEqual(cornerFit([0, Math.PI / 2]), { angle: 0, scale: 1 });
  const at = new Map();
  for (const [a, b] of wallSegmentsOf(c)) for (const p of [a, b]) at.set(p.join(), [...(at.get(p.join()) ?? []), Math.atan2(b[1] - a[1], b[0] - a[0])]);
  for (const [k, dirs] of at) {
    const { angle, scale } = cornerFit(dirs);
    assert.ok(scale <= Math.SQRT2 + 1e-9, k);
    // las cuatro esquinas de la punta de cada muro (medio lado 1), dentro del cuadrado girado
    for (const d of dirs) for (const q of [1, 3, 5, 7]) {
      const r = d + (q * Math.PI) / 4 - angle;
      assert.ok(Math.SQRT2 * Math.max(Math.abs(Math.cos(r)), Math.abs(Math.sin(r))) <= scale + 1e-9, `asoma en ${k}`);
    }
  }
});
