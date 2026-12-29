import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLOUD_COUNT, CLOUD_GRID, CLOUD_LAPS, CLOUD_PUFFS, CLOUD_WRAP, CLOUDS_BUDGET, CLOUDS_CALLS, CLOUDS_RNG_DRAWS, makeDecorClouds,
} from '../src/game/render/assets/nubesDecor.js';
import { THEMES } from '../src/game/themes.js';
import { seededRng } from '../src/lab/assetRegistry.js';

const LEVELS = ['low', 'medium', 'high'];
const SEEDS = Array.from({ length: 30 }, (_, i) => 1 + i * 7919);
const OLD_MIN_TRIS = 7560; // lo mínimo medido el 2026-12-01 (30 semillas)
const CLOUD_THEMES = Object.keys(THEMES).filter((id) => THEMES[id].decor?.clouds);
const make = (id, level, seed = 1) => makeDecorClouds({ rng: seededRng(seed), level, style: THEMES[id].decor.clouds, sunDir: THEMES[id].sunDir });
const clouds = (c) => c.group.children;

test('nubes: están en los 14 temas de la rama antigua (jungle, glacier y heaven también) y en el barco, no en neón ni meadowDay', () => {
  assert.deepEqual([...CLOUD_THEMES].sort(), [
    'autumn', 'barco', 'beach', 'beachNight', 'caldera', 'canyon', 'gardenNight', 'glacier', 'heaven', 'jungle', 'meadow', 'night', 'snow', 'sunset', 'volcano',
  ]);
});

test('nubes: presupuesto exacto, por debajo de lo mínimo de antes en las tres calidades, y una malla por nube', () => {
  assert.deepEqual(CLOUDS_BUDGET, { low: 2880, medium: 3840, high: 4320 });
  assert.ok(CLOUDS_BUDGET.high < OLD_MIN_TRIS);
  for (const id of CLOUD_THEMES) {
    for (const level of LEVELS) {
      for (const seed of SEEDS) {
        const c = make(id, level, seed);
        assert.equal(CLOUDS_CALLS, CLOUD_COUNT);
        assert.equal(clouds(c).length, CLOUD_COUNT);
        // se descartan por cámara (cada una con su esfera) y comparten material
        assert.ok(clouds(c).every((m) => m.frustumCulled && m.geometry.boundingSphere.radius > 0));
        assert.equal(new Set(clouds(c).map((m) => m.material)).size, 1);
        // ninguna nube llega a lo que costaba la más pequeña de antes: 3 bultos de 180
        for (const m of clouds(c)) assert.ok(m.geometry.attributes.position.count / 3 < 540);
        assert.equal(clouds(c).reduce((n, m) => n + m.geometry.attributes.position.count / 3, 0), CLOUDS_BUDGET[level], `${id} ${level} s${seed}`);
      }
    }
  }
});

test('nubes: una tirada del rng en todas las calidades (por nombre y por número)', () => {
  for (const id of CLOUD_THEMES) {
    for (const level of [...LEVELS, 0, 1, 2]) {
      const r = seededRng(8);
      let draws = 0;
      makeDecorClouds({ rng: () => (draws++, r()), level, style: THEMES[id].decor.clouds });
      assert.equal(draws, CLOUDS_RNG_DRAWS);
    }
  }
});

test('nubes: mismo sitio, altura y deriva en todas las calidades; deterministas', () => {
  // por nube: deriva, base y cima
  const shape = (id, level, seed) => {
    return clouds(make(id, level, seed)).map((m) => {
      m.geometry.computeBoundingBox();
      const { min, max } = m.geometry.boundingBox;
      return [...m.position.toArray(), m.userData.laps, min.y, max.y].map((v) => Math.round(v * 1e3) / 1e3);
    });
  };
  for (const id of CLOUD_THEMES) {
    const ref = shape(id, 'high', 5);
    for (const level of LEVELS) assert.deepEqual(shape(id, level, 5), ref, `${id} ${level}`);
    const points = () => clouds(make(id, 'low', 5)).map((m) => m.geometry.attributes.position.array);
    assert.deepEqual(points(), points());
    assert.notDeepEqual(shape(id, 'high', 6), ref);
  }
});

test('nubes: sin NaN, caras hacia fuera, dentro de su capa y con la velocidad de hoy', () => {
  for (const id of CLOUD_THEMES) {
    const { y } = THEMES[id].decor.clouds;
    for (const level of LEVELS) {
      for (const m of clouds(make(id, level, 11))) {
      const { position: p, normal, aGlow } = m.geometry.attributes;
      const { laps, dist } = m.userData, { r } = THEMES[id].decor.clouds;
      assert.ok(m.position.toArray().every(Number.isFinite) && dist >= r[0] && dist <= r[1]);
      assert.ok(Number.isInteger(laps) && laps >= CLOUD_LAPS[0] && laps <= CLOUD_LAPS[1]);
      for (const at of [p, normal, aGlow]) assert.ok(at.array.every(Number.isFinite), `${id} ${level}`);
      for (let i = 0; i < p.count; i++) {
        assert.ok(m.position.y + p.getY(i) >= y[0] - 1e-3, `${id}: bajo su capa`);
        assert.ok(aGlow.getX(i) >= 0 && aGlow.getX(i) <= 1);
      }
      for (let i = 0; i < p.count; i += 3) {
        const v = (k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)];
        const [a, b, c] = [v(0), v(1), v(2)];
        const u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]);
        const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        const s = [0, 1, 2].reduce((t, k) => t + f[0] * normal.getX(i + k) + f[1] * normal.getY(i + k) + f[2] * normal.getZ(i + k), 0);
        assert.ok(s > 0, `${id} ${level}: cara del revés ${i / 3}`);
      }
      }
    }
  }
});

test('nubes: los bultos de cada nube se tocan (no hay trozos sueltos)', () => {
  for (const id of CLOUD_THEMES) {
    for (const seed of SEEDS) {
      const list = clouds(make(id, 'low', seed));
      const [sides, rings] = CLOUD_GRID.low, per = 2 * sides * rings * 3;
      for (let c = 0; c < CLOUD_COUNT; c++) {
        const { position } = list[c].geometry.attributes;
        const spans = Array.from({ length: CLOUD_PUFFS }, (_, k) => {
          let lo = Infinity, hi = -Infinity;
          for (let i = k * per; i < (k + 1) * per; i++) {
            lo = Math.min(lo, position.getX(i));
            hi = Math.max(hi, position.getX(i));
          }
          return [lo, hi];
        }).sort((a, b) => a[0] - b[0]);
        let end = spans[0][1];
        for (const [lo, hi] of spans.slice(1)) {
          assert.ok(lo < end, `${id} s${seed}: nube ${c} partida`);
          end = Math.max(end, hi);
        }
      }
    }
  }
});

test('nubes: giran alrededor del hoyo sin cambiar de altura ni de distancia, repartidas y sin salto', () => {
  const center = [3, -2];
  const c = makeDecorClouds({ rng: seededRng(9), level: 'low', style: THEMES.night.decor.clouds, center });
  const at = (t) => (c.update(t), clouds(c).map((m) => m.position.toArray()));
  const start = at(0);
  for (const t of [0, 10, 600, 1799, CLOUD_WRAP * 50 + 10]) {
    const now = at(t);
    now.forEach((p, i) => {
      assert.ok(Math.abs(Math.hypot(p[0] - center[0], p[2] - center[1]) - clouds(c)[i].userData.dist) < 1e-6);
      assert.equal(p[1], start[i][1]);
    });
    // ninguna vista se queda sin nubes: el mayor hueco entre dos seguidas es de menos de 60°
    const angles = now.map((p) => Math.atan2(p[2] - center[1], p[0] - center[0])).sort((a, b) => a - b);
    const gaps = angles.map((a, i) => (i ? a - angles[i - 1] : a + 2 * Math.PI - angles.at(-1)));
    assert.ok(Math.max(...gaps) < Math.PI / 3, `hueco de ${((Math.max(...gaps) * 180) / Math.PI).toFixed(0)}° en t=${t}`);
  }
  const before = at(CLOUD_WRAP - 0.01), after = at(CLOUD_WRAP + 0.01);
  before.forEach((p, i) => assert.ok(Math.hypot(p[0] - after[i][0], p[2] - after[i][2]) < 0.05));
  const step = at(10);
  assert.ok(Math.hypot(step[0][0] - start[0][0], step[0][2] - start[0][2]) > 1, 'se mueven');
  c.dispose();
});

test('nubes: la base queda en la franja de cielo que ve la cámara (3-14° desde 1,6 m) y la niebla no las borra', () => {
  for (const id of CLOUD_THEMES) {
    const { r, haze } = THEMES[id].decor.clouds;
    assert.ok(haze > 0 && haze <= 0.35, `${id}: niebla`);
    assert.ok(r[0] >= 50, `${id}: lejos de la pista`);
    for (const seed of SEEDS) {
      for (const m of clouds(make(id, 'low', seed))) {
        const deg = (Math.atan2(m.position.y - 1.6, m.userData.dist) * 180) / Math.PI;
        assert.ok(deg >= 3 && deg <= 14, `${id} s${seed}: ${deg.toFixed(1)}°`);
      }
    }
  }
});
