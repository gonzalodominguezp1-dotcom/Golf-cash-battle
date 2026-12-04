// Paso M — muro de hielo opaco (src/game/render/assets/iceWalls.js). Solo visual: la mitad de ancho sale de
// WALL_HALF (física) y la altura del cuerpo es WALL_BODY_H_NEW.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WALL_BODY_H_NEW, WALL_HALF } from '../src/game/render/assets/wallsCommon.js';
import { makeIceWall, ICE_WALL_BUDGET, ICE_SHARD_POOL, iceTextureData, iceCrackTextureData } from '../src/game/render/assets/iceWalls.js';
import { THEMES } from '../src/game/themes.js';

const LEVELS = ['low', 'medium', 'high'];
const EPS = 1e-6;
const trisOf = (m) => (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
/** Triángulos que se dibujan (las instancias cuentan) y llamadas de dibujo de lo visible. */
const drawn = (g) => {
  let tris = 0, calls = 0;
  g.traverse((m) => {
    if (!m.isMesh || !m.visible) return;
    calls++;
    tris += trisOf(m) * (m.isInstancedMesh ? m.count : 1);
  });
  return { tris, calls };
};
const allTris = (g) => {
  let n = 0;
  g.traverse((m) => m.isMesh && (n += trisOf(m) * (m.isInstancedMesh ? m.count : 1)));
  return n;
};
const box = (m) => new THREE.Box3().setFromObject(m);
const bodyOf = (g) => g.getObjectByName('ice-wall-body');

test('presupuesto medido: triángulos y llamadas por segmento en Bajo/Medio/Alto', () => {
  for (const level of LEVELS) {
    const b = ICE_WALL_BUDGET[level];
    assert.ok(b, level);
    assert.equal(b.callsRest, 1, `${level}: en reposo solo el cuerpo`);
    assert.equal(b.callsHit, 3, `${level}: con golpe, cuerpo + grietas + esquirlas`);
    assert.ok(b.pool <= ICE_SHARD_POOL);
    for (const len of [0.4, 2, 6, 14, 40]) {
      const g = makeIceWall(len, THEMES.glacier, { level });
      const rest = drawn(g);
      assert.equal(rest.calls, b.callsRest, `${level} len ${len}`);
      assert.ok(rest.tris <= b.trisRest, `${level} len ${len}: ${rest.tris} > ${b.trisRest}`);
      assert.ok(allTris(g) <= b.trisMax, `${level} len ${len}: con golpe ${allTris(g)} > ${b.trisMax}`);
      g.userData.wall.update(1, 0.016);
      g.userData.wall.hit(0, 1);
      g.userData.wall.update(1.05, 0.05);
      const hit = drawn(g);
      assert.equal(hit.calls, b.callsHit, `${level} len ${len} golpe`);
      assert.ok(hit.tris <= b.trisMax);
    }
  }
  assert.ok(ICE_WALL_BUDGET.low.trisMax < ICE_WALL_BUDGET.medium.trisMax);
  assert.ok(ICE_WALL_BUDGET.medium.trisMax < ICE_WALL_BUDGET.high.trisMax);
  assert.ok(ICE_WALL_BUDGET.medium.trisRest <= 600, 'Medio (móvil) no supera el muro de hoy');
});

test('colisiones: el cuerpo mide WALL_BODY_H_NEW de alto y 2·WALL_HALF de ancho (dentelladas por debajo)', () => {
  for (const level of LEVELS) {
    for (const len of [1, 6, 13.7]) {
      const g = makeIceWall(len, THEMES.glacier, { level });
      const body = bodyOf(g);
      assert.equal(body.geometry.type, 'BoxGeometry', 'esquinas vivas, sin RoundedBox');
      assert.equal(g.children.filter((m) => m.isMesh && !m.isInstancedMesh && m !== g.userData.wall.crack).length, 1, 'sin remate aparte');
      const b = box(body);
      assert.ok(Math.abs(b.min.y) < EPS && Math.abs(b.max.y - WALL_BODY_H_NEW) < EPS, `${level} ${len} alto ${b.max.y}`);
      assert.ok(Math.abs(b.max.z - WALL_HALF) < EPS && Math.abs(b.min.z + WALL_HALF) < EPS, `${level} ${len} ancho`);
      assert.ok(Math.abs(b.max.x - len / 2) < EPS && Math.abs(b.min.x + len / 2) < EPS, `${level} ${len} largo`);
      // borde de arriba irregular: no todos los vértices altos están a la misma altura
      const P = body.geometry.attributes.position;
      const tops = new Set();
      for (let i = 0; i < P.count; i++) if (P.getY(i) > WALL_BODY_H_NEW * 0.75) tops.add(P.getY(i).toFixed(4));
      assert.ok(tops.size >= 3, `${level} ${len}: dentelladas`);
    }
  }
});

test('hielo opaco y firme: materiales no transparentes, expuestos en mats', () => {
  const g = makeIceWall(5, THEMES.glacier);
  const w = g.userData.wall;
  assert.equal(w.len, 5);
  assert.ok(w.mats.length >= 1);
  for (const m of w.mats) assert.equal(m.transparent, false);
  const [body] = w.mats;
  assert.ok(body.map, 'facetas y grietas pintadas en textura');
  assert.equal(body.flatShading, true, 'caras con facetas');
  // azul-blanco
  const hsl = body.color.getHSL({});
  assert.ok(hsl.l > 0.6 && hsl.h > 0.5 && hsl.h < 0.62, `color ${body.color.getHexString()}`);
});

test('texturas deterministas (misma semilla, mismos píxeles)', () => {
  for (const fn of [iceTextureData, iceCrackTextureData]) {
    const a = fn(), b = fn();
    assert.equal(a.length, b.length);
    assert.ok(a.every((v, i) => v === b[i]));
    assert.notDeepEqual(a, fn(7));
  }
  const pos = (g) => Array.from(bodyOf(g).geometry.attributes.position.array);
  assert.deepEqual(pos(makeIceWall(6, THEMES.glacier)), pos(makeIceWall(6, THEMES.glacier)));
  assert.notDeepEqual(pos(makeIceWall(6, THEMES.glacier)), pos(makeIceWall(6, THEMES.glacier, { seed: 3 })));
  // y los golpes también (mismas esquirlas)
  const run = () => {
    const g = makeIceWall(6, THEMES.glacier);
    const w = g.userData.wall;
    w.update(0, 0);
    w.hit(1, 1);
    for (let i = 1; i <= 10; i++) w.update(i / 30, 1 / 30);
    return Array.from(w.shards.instanceMatrix.array);
  };
  assert.deepEqual(run(), run());
});

test('hit(x): grietas radiales desde el impacto y esquirlas que caen y se desvanecen', () => {
  const g = makeIceWall(6, THEMES.glacier);
  const w = g.userData.wall;
  assert.equal(w.crack.visible, false, 'grietas ocultas hasta el golpe');
  assert.equal(w.shards.visible, false);
  assert.doesNotThrow(() => w.update(2, 0.016));
  assert.doesNotThrow(() => w.hit(1.2, 1));
  w.update(2.05, 0.05);
  assert.equal(w.crack.visible, true);
  assert.ok(Math.abs(w.crack.position.x - 1.2) < EPS, 'la grieta sale del punto de impacto');
  const a0 = w.crack.material.alphaTest;
  w.update(2.12, 0.07);
  assert.ok(w.crack.material.alphaTest < a0, 'la grieta se abre (más trazo visible)');
  assert.equal(w.shards.visible, true);
  assert.ok(w.activeShards() > 0);
  // las esquirlas caen
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  const yOf = () => {
    let best = -Infinity;
    for (let i = 0; i < w.shards.count; i++) {
      w.shards.getMatrixAt(i, m);
      m.decompose(p, q, s);
      if (s.x > 1e-4) best = Math.max(best, p.y);
    }
    return best;
  };
  // (pasado el punto más alto, ~0,2 s, todas bajan hasta el suelo)
  let t = 2.12;
  for (let i = 0; i < 4; i++) w.update((t += 1 / 30), 1 / 30);
  const y1 = yOf();
  for (let i = 0; i < 6; i++) w.update((t += 1 / 30), 1 / 30);
  assert.ok(yOf() < y1, 'la gravedad las baja');
  // y todo se apaga y se oculta
  for (let i = 0; i < 200; i++) w.update((t += 1 / 30), 1 / 30);
  assert.equal(w.activeShards(), 0);
  assert.equal(w.shards.visible, false);
  assert.equal(w.crack.visible, false);
  // valores por defecto y golpes fuera del muro: la grieta no se sale del tramo
  assert.doesNotThrow(() => w.hit());
  assert.doesNotThrow(() => w.hit(50, 4));
  w.update(t + 0.05, 0.05);
  const cb = box(w.crack);
  assert.ok(cb.max.x <= 3 + EPS && cb.min.x >= -3 - EPS);
  assert.ok(cb.max.y < WALL_BODY_H_NEW, 'no asoma por las dentelladas');
});

test('el número de esquirlas nunca pasa del tope (pool reutilizado)', () => {
  for (const level of LEVELS) {
    const g = makeIceWall(8, THEMES.glacier, { level });
    const w = g.userData.wall;
    const mesh = w.shards;
    const pool = ICE_WALL_BUDGET[level].pool;
    assert.equal(mesh.count, pool);
    let t = 0;
    w.update(t, 0);
    for (let i = 0; i < 40; i++) {
      w.hit(i * 0.17 - 3, 1.5);
      w.update((t += 0.02), 0.02);
      assert.ok(w.activeShards() <= pool, `${level}: ${w.activeShards()} > ${pool}`);
      assert.ok(w.activeShards() <= ICE_SHARD_POOL);
    }
    assert.equal(w.shards, mesh, 'misma malla siempre');
    assert.equal(mesh.count, pool);
  }
});

test('la fuerza del golpe cambia el número de esquirlas', () => {
  const count = (s) => {
    const w = makeIceWall(6, THEMES.glacier, { level: 'high' }).userData.wall;
    w.update(0, 0);
    w.hit(0, s);
    w.update(0.01, 0.01);
    return w.activeShards();
  };
  assert.ok(count(0.2) < count(1));
  assert.ok(count(0) >= 0);
});
