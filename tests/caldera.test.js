import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  makeCaldera, calderaMaterial, calderaHaloMaterial, setCalderaTime, calderaShapeOf, calderaLakeRadius, calderaDistPoly,
  calderaTriangles, CALDERA_BUDGET, CALDERA_CALLS, CALDERA_RNG_DRAWS, CALDERA_SHAPE, CALDERA_UNIFORMS,
} from '../src/game/render/assets/caldera.js';
import { COURSES } from '../src/game/courses.js';
import { seededRng } from '../src/lab/assetRegistry.js';

const LEVELS = ['low', 'medium', 'high'];
const SEEDS = Array.from({ length: 30 }, (_, i) => 1 + i * 7919);
const COURSE = COURSES.find((c) => c.name === 'Dentro del Volcán');
const V = calderaShapeOf(COURSE);
const OPTS = { cx: V.cx, cz: V.cz, rx: V.rx, rz: V.rz, tiers: COURSE.tiers, rim: 9, foot: -7 };
const make = (seed, level = 'medium', opts = OPTS) => makeCaldera(seededRng(seed), level, opts);
const shellOf = (g) => g.getObjectByName('caldera-shell');
const trisOf = (g) => shellOf(g).geometry.index.count / 3;
/** rng que cuenta sus tiradas */
function countingRng(seed) {
  const r = seededRng(seed);
  const c = { draws: 0, next: () => (c.draws++, r()) };
  return c;
}
/** Recorre los triángulos de la envoltura: fn(A, B, C, fila) */
function eachTri(g, fn) {
  const geo = shellOf(g).geometry;
  const p = geo.attributes.position.array, idx = geo.index.array;
  const cols = g.userData.caldera.columns;
  const P = (i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
  for (let k = 0; k < idx.length / 3; k++) fn(P(idx[k * 3]), P(idx[k * 3 + 1]), P(idx[k * 3 + 2]), Math.floor(k / (2 * cols)));
}
const normalOf = (A, B, C) => {
  const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
  return [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
};

test('caldera: el hoyo real da la misma elipse que volcanoShape y la forma no cambia (RIM 9, FOOT -7)', () => {
  assert.ok(COURSE, 'falta el hoyo «Dentro del Volcán»');
  assert.deepEqual([V.cx, V.cz, V.rx, V.rz], [0, -1, 9.4, 14]);
  assert.equal(CALDERA_SHAPE.rim, 9);
  assert.equal(CALDERA_SHAPE.foot, -7);
  assert.equal(V.slope(1.22), 9);
  assert.ok(Math.abs(V.slope(2.8) - -7) < 1e-9);
});

test('caldera: presupuesto por calidad (30 semillas), piezas que suman el total', () => {
  assert.deepEqual(CALDERA_BUDGET, { low: 2000, medium: 4000, high: 6000 });
  for (const level of LEVELS) {
    for (const seed of SEEDS) {
      const g = make(seed, level);
      const n = trisOf(g);
      assert.ok(n <= CALDERA_BUDGET[level], `caldera ${level} s${seed}: ${n} tri`);
      assert.equal(n, calderaTriangles(level));
      const { pieces, triangles } = g.userData.caldera;
      assert.equal(pieces.wall + pieces.lip + pieces.slope, triangles);
      assert.equal(triangles, n);
      g.dispose();
    }
  }
});

test('caldera: más calidad, más triángulos', () => {
  assert.ok(calderaTriangles('low') < calderaTriangles('medium'));
  assert.ok(calderaTriangles('medium') < calderaTriangles('high'));
  for (const seed of SEEDS.slice(0, 5)) assert.ok(trisOf(make(seed, 'low')) < trisOf(make(seed, 'medium')) && trisOf(make(seed, 'medium')) < trisOf(make(seed, 'high')));
});

test('caldera: llamadas de dibujo por calidad (como mucho 3; envoltura y halo)', () => {
  for (const level of LEVELS) {
    assert.ok(CALDERA_CALLS[level] <= 3);
    const g = make(1, level);
    let calls = 0;
    g.traverse((o) => (o.isMesh || o.isPoints || o.isSprite || o.isLine) && calls++);
    assert.equal(calls, CALDERA_CALLS[level], `${level}: ${calls} llamadas`);
    assert.ok(g.getObjectByName('caldera-shell') && g.getObjectByName('caldera-halo'));
  }
});

test('caldera: una sola tirada del rng recibido, en todas las calidades y semillas', () => {
  assert.equal(CALDERA_RNG_DRAWS, 1);
  for (const level of LEVELS) {
    for (const seed of SEEDS) {
      const c = countingRng(seed);
      makeCaldera(c.next, level, OPTS);
      assert.equal(c.draws, CALDERA_RNG_DRAWS, `${level} s${seed}: ${c.draws} tiradas`);
    }
  }
});

test('caldera: determinista (misma semilla, misma malla; otra semilla, otra malla)', () => {
  for (const level of LEVELS) {
    const a = shellOf(make(5, level)).geometry, b = shellOf(make(5, level)).geometry, c = shellOf(make(6, level)).geometry;
    for (const name of ['position', 'color', 'aLava', 'aCrackUv']) assert.deepEqual(a.attributes[name].array, b.attributes[name].array, `${level} ${name}`);
    assert.notDeepEqual(a.attributes.position.array, c.attributes.position.array);
  }
  // las tiradas propias no dependen de la calidad: mismo número de cascadas y vetas en todas
  const k = LEVELS.map((l) => make(9, l).userData.caldera);
  for (const u of k) assert.deepEqual([u.cascades.length, u.veins.length], [k[0].cascades.length, k[0].veins.length]);
});

test('caldera: sin NaN en ningún atributo', () => {
  for (const level of LEVELS) {
    for (const seed of SEEDS) {
      const geo = shellOf(make(seed, level)).geometry;
      for (const name of ['position', 'normal', 'color', 'aLava', 'aCrackUv']) {
        for (const v of geo.attributes[name].array) assert.ok(Number.isFinite(v), `${level} s${seed} ${name}`);
      }
    }
  }
});

test('caldera: terraza sobre el hoyo real (ningún vértice por encima de t.h - 0,3 en la zona elevada ni a 1 m)', () => {
  for (const level of LEVELS) {
    for (const seed of SEEDS) {
      const p = shellOf(make(seed, level)).geometry.attributes.position.array;
      for (let i = 0; i < p.length; i += 3) {
        for (const t of COURSE.tiers) {
          if (calderaDistPoly(t.poly, p[i], p[i + 2]) <= 1) assert.ok(p[i + 1] <= t.h - 0.3, `${level} s${seed}: y ${p[i + 1].toFixed(2)} en la terraza`);
        }
      }
    }
  }
});

test('caldera: la roca no tapa el sendero (superficie bajo t.h en toda la zona elevada)', () => {
  for (const level of LEVELS) {
    for (const seed of SEEDS.slice(0, 6)) {
      let worst = -Infinity;
      eachTri(make(seed, level), (A, B, C) => {
        const den = (B[2] - C[2]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[2] - C[2]);
        if (Math.abs(den) < 1e-12) return;
        const x0 = Math.min(A[0], B[0], C[0]), x1 = Math.max(A[0], B[0], C[0]), z0 = Math.min(A[2], B[2], C[2]), z1 = Math.max(A[2], B[2], C[2]);
        for (const t of COURSE.tiers) {
          for (let x = Math.ceil(x0 * 5) / 5; x <= x1; x += 0.2) {
            for (let z = Math.ceil(z0 * 5) / 5; z <= z1; z += 0.2) {
              if (calderaDistPoly(t.poly, x, z) > 0) continue;
              const l1 = ((B[2] - C[2]) * (x - C[0]) + (C[0] - B[0]) * (z - C[2])) / den;
              const l2 = ((C[2] - A[2]) * (x - C[0]) + (A[0] - C[0]) * (z - C[2])) / den;
              const l3 = 1 - l1 - l2;
              if (l1 < 0 || l2 < 0 || l3 < 0) continue;
              worst = Math.max(worst, l1 * A[1] + l2 * B[1] + l3 * C[1] - t.h);
            }
          }
        }
      });
      assert.ok(worst < 0, `${level} s${seed}: la roca sube ${worst.toFixed(3)} m sobre el sendero`);
    }
  }
});

test('caldera: junta con el terreno en q 2,8-3 (la ladera queda en el terreno o por debajo, sin huecos)', () => {
  const terrainMin = CALDERA_SHAPE.foot - 0.4; // environment.js: el terreno del volcán nunca baja de FOOT - 0.4
  for (const level of LEVELS) {
    for (const seed of SEEDS) {
      const p = shellOf(make(seed, level)).geometry.attributes.position.array;
      let qMax = 0;
      for (let i = 0; i < p.length; i += 3) {
        const q = V.q(p[i], p[i + 2]);
        qMax = Math.max(qMax, q);
        if (q >= 2.8) assert.ok(p[i + 1] <= terrainMin, `${level} s${seed}: q ${q.toFixed(2)} y ${p[i + 1].toFixed(2)} sobre el terreno`);
      }
      assert.ok(qMax >= 2.999, `${level} s${seed}: la ladera acaba en q ${qMax.toFixed(3)}`);
    }
  }
});

test('caldera: la base de la pared coincide con el radio del disco del lago (V3)', () => {
  const g = make(3, 'medium');
  const { lake, columns, shape } = g.userData.caldera;
  assert.deepEqual({ rx: lake.rx, rz: lake.rz }, calderaLakeRadius(V));
  assert.equal(lake.y, CALDERA_SHAPE.lakeY);
  // anillo 1 = base de la pared, a ras del lago; su q medio es el de la base (con entrantes y salientes)
  const p = shellOf(g).geometry.attributes.position.array;
  let qs = 0;
  for (let i = 0; i < columns; i++) {
    const o = (columns + 1 + i) * 3;
    qs += Math.hypot((p[o] - V.cx) / lake.rx, (p[o + 2] - V.cz) / lake.rz);
    assert.ok(Math.abs(p[o + 1] - shape.lakeY) < 0.2);
  }
  assert.ok(Math.abs(qs / columns - 1) < 0.03, `q medio de la base ${qs / columns}`);
});

test('caldera: lados de las caras (pared hacia dentro; labio y ladera hacia fuera y arriba), material de una cara', () => {
  for (const level of LEVELS) {
    for (const seed of SEEDS.slice(0, 10)) {
      const g = make(seed, level);
      const { rows } = g.userData.caldera;
      let bad = 0;
      eachTri(g, (A, B, C, row) => {
        const n = normalOf(A, B, C);
        const mx = (A[0] + B[0] + C[0]) / 3 - V.cx, mz = (A[2] + B[2] + C[2]) / 3 - V.cz;
        if (row < rows.wall[1]) bad += n[0] * mx + n[2] * mz < 0 ? 0 : 1; // pared: mira al eje
        else bad += n[1] > 0 ? 0 : 1; // labio y ladera: miran arriba (y hacia fuera)
      });
      assert.equal(bad, 0, `${level} s${seed}: ${bad} caras del revés`);
    }
  }
  assert.equal(calderaMaterial().side, THREE.FrontSide);
});

test('caldera: materiales compartidos, uniform de tiempo compartido, sin luces ni sombras propias', () => {
  const a = make(1, 'low'), b = make(2, 'high');
  assert.equal(shellOf(a).material, shellOf(b).material);
  assert.equal(shellOf(a).material, calderaMaterial());
  assert.equal(a.getObjectByName('caldera-halo').material, calderaHaloMaterial());
  assert.equal(a.getObjectByName('caldera-halo').material, b.getObjectByName('caldera-halo').material);
  const uTime = calderaMaterial().userData.uniforms.uTime;
  assert.equal(uTime, CALDERA_UNIFORMS.uTime);
  assert.equal(calderaHaloMaterial().uniforms.uTime, CALDERA_UNIFORMS.uTime);
  setCalderaTime(12.5);
  assert.equal(uTime.value, 12.5);
  assert.equal(calderaHaloMaterial().uniforms.uTime.value, 12.5);
  setCalderaTime(0);
  for (const g of [a, b]) {
    g.traverse((o) => {
      assert.ok(!o.isLight, 'la caldera no lleva luces');
      if (o.isMesh) assert.equal(o.castShadow, false);
    });
  }
});

test('caldera: dispose() no lanza y la calidad se acepta como texto, preset, lod o número', () => {
  for (const q of ['low', 'medium', 'high', { level: 'high' }, { lod: 0 }, 1, undefined]) {
    const g = makeCaldera(seededRng(4), q, OPTS);
    assert.ok(LEVELS.includes(g.userData.caldera.level));
    assert.doesNotThrow(() => g.dispose());
  }
  assert.doesNotThrow(() => makeCaldera(seededRng(4), 'low').dispose()); // sin opciones (sin terraza)
});
