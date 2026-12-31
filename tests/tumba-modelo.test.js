// La Tumba del Faraón: el modelo de Blender (public/models/tumba-blender.glb) contra el trazado y la física.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { COURSE_SLOTS } from '../src/game/courses.js';
import { insidePoly } from '../src/game/physics.js';
import { parseFires } from '../src/game/render/assets/fuegoModelo.js';
import { MODEL_LAYERS, isSceneryNode, nodeFlags, previewSceneryOf } from '../src/game/render/courseModelRules.js';
import { groundHeight } from '../src/game/render/terrain.js';

const course = COURSE_SLOTS.find((c) => c?.name === 'La Tumba del Faraón');
const GLB = new URL('../public/models/tumba-blender.glb', import.meta.url);
const buf = readFileSync(GLB), jsonLen = buf.readUInt32LE(12), json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')), bin = buf.subarray(28 + jsonLen);
const READ = { 5122: [2, 'readInt16LE'], 5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'], 5126: [4, 'readFloatLE'] };

/** Datos de un accessor, en filas de `n` números. */
function rows(index, n) {
  const a = json.accessors[index], v = json.bufferViews[a.bufferView], [size, read] = READ[a.componentType];
  const step = v.byteStride ?? size * (a.type === 'SCALAR' ? 1 : +a.type.slice(3)), at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return Array.from({ length: a.count }, (_, i) => Array.from({ length: n }, (_, j) => bin[read](at + i * step + j * size)));
}
/** Triángulos [[a, b, c], ...] de los nodos que cumplen `pick`, en metros del juego. */
function triangles(pick) {
  return json.nodes.filter((n) => n.mesh !== undefined && pick(n.name)).flatMap((n) => {
    const [tx, ty, tz] = n.translation ?? [0, 0, 0], k = n.scale?.[0] ?? 1;
    return json.meshes[n.mesh].primitives.flatMap((p) => {
      const pts = rows(p.attributes.POSITION, 3).map(([x, y, z]) => [x * k + tx, y * k + ty, z * k + tz]), idx = rows(p.indices, 1);
      return Array.from({ length: idx.length / 3 }, (_, i) => [0, 1, 2].map((j) => pts[idx[i * 3 + j][0]]));
    });
  });
}
/** Altura del triángulo sobre (x, z), o null si no lo cubre. */
function heightOn([a, b, c], x, z) {
  const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
  if (Math.abs(d) < 1e-9) return null;
  const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
  return u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6 ? null : a[1] * u + b[1] * v + c[1] * (1 - u - v);
}
const isFloor = (n) => /^nocast_floor_(cesped|arena)/.test(n);
const floor = triangles(isFloor), solid = triangles((n) => !/^nocast_floor/.test(n));
/** Los triángulos, repartidos en casillas de 1 m del plano: buscar uno por uno tardaba 20 s. */
function grid(list) {
  const cells = new Map();
  for (const t of list) {
    const xs = t.map((p) => p[0]), zs = t.map((p) => p[2]), box = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    if (box[1] < -22 || box[0] > 20 || box[3] < -10 || box[2] > 12) continue;
    for (let i = Math.floor(box[0]); i <= box[1]; i++) for (let j = Math.floor(box[2]); j <= box[3]; j++) {
      const k = `${i},${j}`;
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push({ t, box });
    }
  }
  return cells;
}
const cells = new Map([[floor, grid(floor)], [solid, grid(solid)]]);
/** Triángulos cuya caja en planta queda a menos de r (< 1 m) de (x, z). */
function near(list, x, z, r) {
  const out = new Set();
  for (let i = Math.floor(x - r); i <= x + r; i++) for (let j = Math.floor(z - r); j <= z + r; j++) {
    for (const { t, box } of cells.get(list).get(`${i},${j}`) ?? []) if (box[0] <= x + r && box[1] >= x - r && box[2] <= z + r && box[3] >= z - r) out.add(t);
  }
  return [...out];
}
const ring = course.outline.map((p, i) => [p, course.outline[(i + 1) % course.outline.length]]), segs = [...course.walls, ...ring];
const wallDist = (x, z) => Math.min(...segs.map(([[ax, az], [bx, bz]]) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}));
const inPits = (x, z, m = 0) => course.pits.some((p) => (p.r ? Math.hypot(x - p.x, z - p.z) < p.r + m : insidePoly(p.poly, x, z)));

test('pesa 5 MB y tiene 250.000 triángulos como mucho', () => {
  assert.ok(statSync(GLB).size <= 5e6, `${statSync(GLB).size}`);
  assert.ok(floor.length > 1000 && solid.length + floor.length <= 250000, `${solid.length + floor.length}`);
});

test('el hoyo oculta solo capas que existen, y el modelo trae sus llamas y sus capas de suelo', () => {
  assert.equal(course.model.url, '/models/tumba-blender.glb');
  for (const l of course.model.hide) assert.ok(MODEL_LAYERS.includes(l), l);
  const root = json.nodes.find((n) => n.extras?.fires), fires = parseFires(root?.extras.fires);
  assert.ok(fires.length >= 12, `${fires.length} llamas`);
  const flats = json.nodes.filter((n) => /^nocast_floor_/.test(n.name));
  assert.ok(flats.length >= 5 && flats.every((n) => Number.isFinite(n.extras?.capa)), 'cada capa plana, con su orden');
});

test('el suelo dibujado está donde el juego pone la bola: menos de 4 mm', () => {
  let n = 0, worst = 0;
  for (let x = -20.4; x < 18.6; x += 0.53) for (let z = -8.3; z < 10.3; z += 0.47) {
    if (!insidePoly(course.outline, x, z) || wallDist(x, z) < 0.17 || inPits(x, z, 0.03) || Math.hypot(x - course.cup[0], z - course.cup[1]) < 0.26) continue;
    const h = near(floor, x, z, 0).map((t) => heightOn(t, x, z)).filter((v) => v !== null);
    assert.ok(h.length, `sin suelo en ${x.toFixed(2)}, ${z.toFixed(2)}`);
    worst = Math.max(worst, ...h.map((v) => Math.abs(v - groundHeight(course, x, z)))); n++;
  }
  assert.ok(n > 500 && worst < 0.004, `${n} puntos, ${(worst * 1000).toFixed(1)} mm`);
});

test('ni salida, ni hoyo, ni remolinos, ni foso tapados por el suelo, y nada encima de la pista', () => {
  const over = (x, z, list) => near(list, x, z, 0).map((t) => heightOn(t, x, z)).filter((v) => v !== null);
  for (const p of course.pits) if (p.r) assert.equal(over(p.x, p.z, floor).length, 0, 'remolino con suelo encima');
  assert.equal(over(...course.cup, floor).length, 0, 'hoyo con suelo encima');
  for (const [x, z] of [[-6, 1.4], [-6, 6]]) assert.equal(over(x, z, floor).length, 0, 'foso con suelo encima');
  for (const [x, z] of [course.tee, course.cup]) assert.ok(over(x, z, solid).every((y) => y < groundHeight(course, x, z)), 'algo tapa la salida o el hoyo');
  // de pie en cualquier sitio de la pista no hay nada hasta 3 m (el morro de la cobra vuela sobre su lengua de césped)
  for (let x = -20.4; x < 18.6; x += 0.41) for (let z = -8.3; z < 10.3; z += 0.37) {
    if (!insidePoly(course.outline, x, z) || wallDist(x, z) < 0.24 || inPits(x, z) || (x < -2 && x > -5.6 && z > 4.3 && z < 7.2)) continue;
    const g = groundHeight(course, x, z), hit = over(x, z, solid).find((y) => y > g + 0.012 && y < g + 3);
    assert.equal(hit, undefined, `algo a ${hit} m en ${x.toFixed(2)}, ${z.toFixed(2)}`);
  }
});

test('ningún muro invisible: cada tramo de la física tiene su piedra', () => {
  for (const [[ax, az], [bx, bz]] of segs) {
    const len = Math.hypot(bx - ax, bz - az);
    for (let d = Math.min(0.1, len / 2); d <= len; d += 0.4) {
      const x = ax + ((bx - ax) * d) / len, z = az + ((bz - az) * d) / len, y = groundHeight(course, x, z);
      // caras de pie a menos de 22 cm del eje (la piedra tiene 15 de medio grueso)
      const tops = near(solid, x, z, 0.22).filter(([a, b, c]) => Math.abs((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])) < 0.02).map((t) => Math.max(...t.map((p) => p[1])));
      assert.ok(tops.some((v) => v > y + 0.13), `muro sin dibujar en ${x.toFixed(2)}, ${z.toFixed(2)}`);
    }
  }
});

test('cada bloque corre por un canal vacío y se esconde del todo', () => {
  for (const m of course.movers) {
    const z0 = m.z - m.range - m.d / 2, z1 = m.z + m.range + m.d / 2, sill = m.z > 4.3 ? 5.55 : 3.05; // el umbral cabe dentro del bloque
    for (let x = m.x - 0.38; x < m.x + 0.39; x += 0.19) for (let z = z0; z <= z1; z += 0.2) {
      if (Math.abs(z - sill) < 0.17) continue;
      const hit = near(solid, x, z, 0).map((t) => heightOn(t, x, z)).find((y) => y !== null && y > 0.005 && y < 0.95);
      assert.equal(hit, undefined, `choca en ${x.toFixed(2)}, ${z.toFixed(2)}`);
    }
    // escondido, tiene techo encima
    const hidden = m.z > 4.3 ? z1 - 0.3 : z0 + 0.3;
    assert.ok(near(solid, m.x, hidden, 0).some((t) => (heightOn(t, m.x, hidden) ?? 0) > 0.95));
  }
});

test('el túnel de la cobra está libre: ni la peña de detrás ni nada ajeno entra en su boca', () => {
  // el cuerpo de la cobra forma el túnel y el bordillo del fondo es muro de la física: lo demás, fuera
  const mine = (n) => /^nocast_floor|^vis_bordillo/.test(n) || /_cobra(?!_arena)/.test(n);
  assert.ok(json.nodes.some((n) => /_cobra_arena$/.test(n.name)), 'la peña va en su propio nodo');
  const box = [[-5.2, -2], [0.02, 1.8], [5.1, 6.3]]; // x, y, z
  for (const t of triangles((n) => !mine(n))) {
    if (box.some(([lo, hi], i) => Math.max(...t.map((p) => p[i])) < lo || Math.min(...t.map((p) => p[i])) > hi)) continue;
    const k = Math.min(60, Math.ceil(Math.max(...t.map((p, i) => Math.hypot(...p.map((v, j) => v - t[(i + 1) % 3][j])))) / 0.04));
    for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) {
      const p = [0, 1, 2].map((a) => (t[0][a] * i + t[1][a] * j + t[2][a] * (k - i - j)) / k);
      assert.ok(box.some(([lo, hi], a) => p[a] <= lo || p[a] >= hi), `algo dentro del túnel en ${p.map((v) => v.toFixed(2))}`);
    }
  }
});

test('el hoyo está en una tarima: las losas que rodean el círculo quedan 15 cm o más por debajo del césped', () => {
  const slabs = triangles((n) => /^nocast_floor_losa/.test(n)), step = triangles((n) => /^vis_camara_tarima/.test(n)), [cx, cz] = course.cup;
  let n = 0, stones = 0;
  for (let a = 0; a < 360; a += 6) {
    const at = (r) => [cx + Math.cos((a * Math.PI) / 180) * r, cz + Math.sin((a * Math.PI) / 180) * r], [x, z] = at(3.2);
    if (x > -10.95 || insidePoly(course.outline, x, z) || wallDist(x, z) < 0.3) continue; // la calle del tesoro y el puente
    const h = slabs.map((t) => heightOn(t, x, z)).filter((v) => v !== null);
    assert.ok(h.length && h.every((v) => v <= groundHeight(course, cx, cz) - 0.15), `losa a ${h} en ${a} grados`);
    n++;
    const s = step.map((t) => heightOn(t, ...at(2.72))).filter((v) => v !== null);
    if (s.some((v) => v > Math.max(...h) + 0.05 && v < -0.05)) stones++;
  }
  assert.ok(n >= 30 && stones >= n * 0.8, `${n} losas, ${stones} con escalón`);
});

test('lo alto junto a la pista se aclara: columnas, cobra, torres y muros llevan su segmento', () => {
  const walls = json.nodes.filter((n) => nodeFlags(n.name).kind === 'wall');
  for (const n of walls) assert.ok(n.extras?.seg?.length === 4 && n.extras.h > 0, n.name);
  for (const k of ['columna', 'cobra', 'torre', 'norte', 'este', 'camara', 'guia', 'patio']) assert.ok(walls.some((n) => n.name.includes(k)), k);
});

test('la miniatura enseña el campo y oculta el escenario', () => {
  const list = previewSceneryOf(course), seen = json.nodes.filter((n) => n.mesh !== undefined && !isSceneryNode({ name: n.name }, list)).map((n) => n.name);
  for (const k of ['cesped', 'arena', 'hilo', 'bordillo', 'columna', 'cobra']) assert.ok(seen.some((n) => n.includes(k)), k);
  assert.ok(!seen.some((n) => /fondo|piramide|torre|norte|este|tesoro|camara/.test(n)), seen.join(' '));
});
