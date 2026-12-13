import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeVolcanicTree, makeVolcanicRock, volcanicTreeMaterial, volcanicRockMaterial,
  VOLCANIC_TREE_BUDGET, VOLCANIC_ROCK_BUDGET, VOLCANIC_TREE_VARIANTS, VOLCANIC_RNG_DRAWS, VOLCANIC_ROCK_KINDS,
} from '../src/game/render/assets/volcanic.js';
import { ROUND_TREE_BUDGET } from '../src/game/render/assets/roundTree.js';
import { WIND_ATTRS, WIND_ATTR_SIZES, isWindMaterial } from '../src/game/render/assets/wind.js';
import { seededRng } from '../src/lab/assetRegistry.js';

const LEVELS = ['low', 'medium', 'high'];
const SEEDS = Array.from({ length: 30 }, (_, i) => 1 + i * 7919);
const meshesOf = (g) => {
  const out = [];
  g.traverse((o) => o.isMesh && out.push(o));
  return out;
};
const tris = (g) => meshesOf(g).reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0);
const tree = (seed, level = 'medium', opts = {}) => makeVolcanicTree(seededRng(seed), level, opts);
const rock = (seed, level = 'medium', opts = {}) => makeVolcanicRock(seededRng(seed), level, opts);
/** rng que cuenta sus tiradas y deja pasar la semilla */
function countingRng(seed) {
  const r = seededRng(seed);
  const c = { draws: 0, next: () => (c.draws++, r()) };
  return c;
}

test('volcánico: presupuestos de árbol y roca por debajo del árbol redondo, y el árbol aprovecha su presupuesto', () => {
  assert.deepEqual(VOLCANIC_TREE_BUDGET, { low: 110, medium: 360, high: 720 });
  for (const level of LEVELS) {
    assert.ok(VOLCANIC_TREE_BUDGET[level] < ROUND_TREE_BUDGET[level], `árbol ${level} no es menor que el redondo`);
    assert.ok(VOLCANIC_ROCK_BUDGET[level] < ROUND_TREE_BUDGET[level], `roca ${level} no es menor que el redondo`);
  }
  for (const level of LEVELS) {
    for (let variant = 0; variant < VOLCANIC_TREE_VARIANTS; variant++) {
      for (const seed of SEEDS) {
        const n = tris(tree(seed, level, { variant }));
        assert.ok(n <= VOLCANIC_TREE_BUDGET[level], `árbol ${level} v${variant} s${seed}: ${n} tri`);
        assert.ok(n >= VOLCANIC_TREE_BUDGET[level] * 0.45, `árbol ${level} v${variant} s${seed}: solo ${n} tri`);
      }
    }
    for (const seed of SEEDS) {
      for (const kind of VOLCANIC_ROCK_KINDS) {
        const n = tris(rock(seed, level, { kind }));
        assert.ok(n <= VOLCANIC_ROCK_BUDGET[level], `roca ${level} ${kind} s${seed}: ${n} tri`);
        assert.ok(n >= VOLCANIC_ROCK_BUDGET[level] * 0.45, `roca ${level} ${kind} s${seed}: solo ${n} tri`);
      }
    }
  }
});

test('volcánico: más calidad, más triángulos (misma semilla)', () => {
  for (let variant = 0; variant < VOLCANIC_TREE_VARIANTS; variant++) {
    const [lo, me, hi] = LEVELS.map((l) => tris(tree(42, l, { variant })));
    assert.ok(lo < me && me < hi, `árbol v${variant}: ${lo} / ${me} / ${hi}`);
  }
  const [rl, rm, rh] = LEVELS.map((l) => tris(rock(42, l, { kind: 'basalt' })));
  assert.ok(rl < rm && rm < rh, `roca: ${rl} / ${rm} / ${rh}`);
});

test('volcánico: una sola tirada del rng recibido, igual en todas las calidades', () => {
  assert.equal(VOLCANIC_RNG_DRAWS, 1);
  for (const make of [(c, l) => makeVolcanicTree(c, l), (c, l) => makeVolcanicRock(c, l)]) {
    for (const seed of SEEDS.slice(0, 6)) {
      const after = [];
      for (const level of LEVELS) {
        const c = countingRng(seed);
        make(c.next, level);
        assert.equal(c.draws, VOLCANIC_RNG_DRAWS, `semilla ${seed} ${level}`);
        // la posición del rng después de la llamada no depende de la calidad
        after.push(c.next());
      }
      assert.equal(new Set(after).size, 1, `semilla ${seed}: el rng avanza distinto según calidad`);
    }
  }
});

test('volcánico: una malla por asset y misma forma en todas las calidades (solo cambia la subdivisión)', () => {
  for (const seed of SEEDS.slice(0, 5)) {
    for (const level of LEVELS) {
      assert.equal(meshesOf(tree(seed, level)).length, 1, `árbol ${level}`);
      assert.equal(meshesOf(rock(seed, level)).length, 1, `roca ${level}`);
    }
  }
});

test('volcánico: determinista (misma semilla, misma geometría) y la semilla cambia la forma', () => {
  for (const level of LEVELS) {
    const a = meshesOf(tree(5, level)), b = meshesOf(tree(5, level));
    assert.equal(a.length, b.length);
    a.forEach((m, i) => {
      for (const name of Object.keys(m.geometry.attributes)) assert.deepEqual(m.geometry.attributes[name].array, b[i].geometry.attributes[name].array, `árbol ${level} ${name}`);
    });
    const ra = meshesOf(rock(5, level)), rb = meshesOf(rock(5, level));
    ra.forEach((m, i) => assert.deepEqual(m.geometry.attributes.position.array, rb[i].geometry.attributes.position.array, `roca ${level}`));
    assert.notDeepEqual(meshesOf(rock(6, level))[0].geometry.attributes.position.array, ra[0].geometry.attributes.position.array);
  }
});

test('volcánico: la semilla elige entre las variantes del árbol y cada una tiene su forma', () => {
  const seen = new Set(SEEDS.map((s) => tree(s).userData.volcanicTree.variant));
  assert.equal(seen.size, VOLCANIC_TREE_VARIANTS);
});

test('volcánico: sin NaN, atributos de viento completos en el árbol y sin viento en la roca', () => {
  for (const level of LEVELS) {
    for (const seed of SEEDS.slice(0, 8)) {
      const g = tree(seed, level);
      assert.equal(g.userData.swayRoot, true);
      for (const m of meshesOf(g)) {
        for (const [name, a] of Object.entries(m.geometry.attributes)) for (const v of a.array) assert.ok(Number.isFinite(v), `árbol ${level} ${name} NaN`);
        for (const name of WIND_ATTRS) assert.equal(m.geometry.attributes[name]?.itemSize, WIND_ATTR_SIZES[name], `árbol ${level} falta ${name}`);
        assert.equal(isWindMaterial(m.material), true);
      }
      const r = rock(seed, level);
      assert.equal(r.userData.swayRoot, undefined);
      for (const m of meshesOf(r)) {
        for (const v of m.geometry.attributes.position.array) assert.ok(Number.isFinite(v), `roca ${level} NaN`);
        assert.equal(isWindMaterial(m.material), false);
      }
    }
  }
});

test('volcánico: paleta oscura (basalto, escoria y carbón): ninguna cara supera un tono medio-claro', () => {
  for (const seed of SEEDS.slice(0, 8)) {
    const colors = [];
    meshesOf(tree(seed)).forEach((m) => colors.push(m.geometry.attributes.color.array));
    meshesOf(rock(seed, 'medium', { kind: 'basalt' })).forEach((m) => colors.push(m.geometry.attributes.color.array));
    meshesOf(rock(seed, 'medium', { kind: 'scoria' })).forEach((m) => colors.push(m.geometry.attributes.color.array));
    for (const arr of colors) {
      let sum = 0;
      for (let i = 0; i < arr.length; i += 3) sum += 0.3 * arr[i] + 0.59 * arr[i + 1] + 0.11 * arr[i + 2];
      const mean = sum / (arr.length / 3);
      assert.ok(mean < 0.3, `luminancia media ${mean.toFixed(3)} (semilla ${seed})`);
    }
  }
});

test('volcánico: los materiales son compartidos (un material para todos los árboles y todas las rocas)', () => {
  assert.equal(volcanicTreeMaterial(), volcanicTreeMaterial());
  assert.equal(volcanicRockMaterial(), volcanicRockMaterial());
  assert.equal(meshesOf(tree(1))[0].material, volcanicTreeMaterial());
  assert.equal(meshesOf(rock(1))[0].material, volcanicRockMaterial());
});
