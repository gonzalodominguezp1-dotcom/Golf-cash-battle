import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeStars, STARS_BUDGET, STARS_CALLS, STARS_MAX, STARS_MIN_Y, STARS_RADIUS, STARS_RNG_DRAWS } from '../src/game/render/assets/estrellas.js';
import { THEMES } from '../src/game/themes.js';
import { seededRng } from '../src/lab/assetRegistry.js';

const LEVELS = ['low', 'medium', 'high'];
const SEEDS = Array.from({ length: 30 }, (_, i) => 1 + i * 7919);
const OLD_POINTS = 500;
const STAR_THEMES = Object.keys(THEMES).filter((id) => THEMES[id].stars);
const make = (id, level, seed = 1) => makeStars({ rng: seededRng(seed), level, style: THEMES[id].decor.stars });
const attrs = (s) => s.group.children[0].geometry.attributes;

test('estrellas: en Bajo se dibujan al menos 8 de cada 10 (con menos se notaba: usuario, 2026-12-01)', () => {
  assert.ok(STARS_BUDGET.low >= 0.8 * STARS_BUDGET.high);
});

test('estrellas: presupuesto por calidad (Bajo y Medio por debajo de hoy, Alto igual) y 1 llamada', () => {
  assert.ok(STARS_BUDGET.low < OLD_POINTS && STARS_BUDGET.medium < OLD_POINTS && STARS_BUDGET.high <= OLD_POINTS);
  assert.ok(STARS_BUDGET.low < STARS_BUDGET.medium && STARS_BUDGET.medium < STARS_BUDGET.high);
  assert.equal(STARS_MAX, STARS_BUDGET.high);
  for (const id of STAR_THEMES) {
    for (const level of LEVELS) {
      for (const seed of SEEDS) {
        const s = make(id, level, seed);
        assert.equal(s.group.children.length, STARS_CALLS);
        assert.ok(s.group.children[0].isPoints);
        assert.equal(attrs(s).position.count, STARS_BUDGET[level], `${id} ${level} s${seed}`);
        assert.equal(s.count, STARS_BUDGET[level]);
      }
    }
  }
});

test('estrellas: una tirada del rng en todas las calidades (por nombre y por número)', () => {
  for (const id of STAR_THEMES) {
    for (const level of [...LEVELS, 0, 1, 2]) {
      const r = seededRng(8);
      let draws = 0;
      makeStars({ rng: () => (draws++, r()), level, style: THEMES[id].decor.stars });
      assert.equal(draws, STARS_RNG_DRAWS);
    }
  }
});

test('estrellas: cada calidad dibuja las primeras de Alto (las más brillantes)', () => {
  for (const id of STAR_THEMES) {
    const full = attrs(make(id, 'high', 5));
    for (const level of LEVELS) {
      const a = attrs(make(id, level, 5));
      for (const k of ['position', 'color', 'aStar']) assert.deepEqual(a[k].array, full[k].array.slice(0, a[k].array.length), `${id} ${level} ${k}`);
    }
    for (let i = 1; i < full.aStar.count; i++) assert.ok(full.aStar.getX(i) <= full.aStar.getX(i - 1));
  }
});

test('estrellas: sin NaN, sobre la bóveda y por encima de las colinas; deterministas', () => {
  for (const id of STAR_THEMES) {
    for (const seed of SEEDS) {
      const a = attrs(make(id, 'high', seed));
      for (const k of Object.keys(a)) assert.ok(a[k].array.every(Number.isFinite), `${id} ${k}`);
      for (let i = 0; i < a.position.count; i++) {
        const [x, y, z] = [a.position.getX(i), a.position.getY(i), a.position.getZ(i)];
        assert.ok(Math.abs(Math.hypot(x, y, z) - STARS_RADIUS) < 0.01);
        assert.ok(y >= STARS_MIN_Y * STARS_RADIUS - 0.01);
        assert.equal(a.aStar.getZ(i), Math.round(a.aStar.getZ(i)), 'vueltas enteras: el parpadeo no salta');
      }
    }
    assert.deepEqual(attrs(make(id, 'low', 3)).position.array, attrs(make(id, 'low', 3)).position.array);
    assert.notDeepEqual(attrs(make(id, 'low', 3)).position.array, attrs(make(id, 'low', 4)).position.array);
  }
});

test('estrellas: el tiempo solo mueve uTime (acotado); sin niebla', () => {
  const s = make('night', 'low');
  const mat = s.group.children[0].material;
  s.update(1e6 + 0.25);
  assert.ok(mat.uniforms.uTime.value >= 0 && mat.uniforms.uTime.value < 240);
  assert.equal(mat.fog, false);
  s.dispose();
});
