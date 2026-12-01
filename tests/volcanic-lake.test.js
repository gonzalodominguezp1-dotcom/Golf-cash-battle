import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeVolcanicLake, volcanicLakeMaterial, VOLCANIC_LAKE_BUDGET, VOLCANIC_LAKE_GRID, VOLCANIC_LAKE_RNG_DRAWS,
  VOLCANIC_SMOKE_COUNT, VOLCANIC_SMOKE, setVolcanicLakeTime, volcanicSmokeMaterial,
} from '../src/game/render/assets/volcanicLake.js';
import { ROUND_TREE_BUDGET } from '../src/game/render/assets/roundTree.js';
import { seededRng } from '../src/lab/assetRegistry.js';

const LEVELS = ['low', 'medium', 'high'];
const SHAPES = ['disc', 'plane'];
const SEEDS = Array.from({ length: 30 }, (_, i) => 1 + i * 7919);
const meshesOf = (g) => {
  const out = [];
  g.traverse((o) => o.isMesh && out.push(o));
  return out;
};
const tris = (g) => meshesOf(g).reduce((n, m) => n + m.geometry.index.count / 3, 0);
const lake = (seed, level = 'medium', opts = {}) => makeVolcanicLake(seededRng(seed), level, { rx: 3, rz: 3, ...opts });
/** rng que cuenta sus tiradas y deja pasar la semilla */
function countingRng(seed) {
  const r = seededRng(seed);
  const c = { draws: 0, next: () => (c.draws++, r()) };
  return c;
}

test('lago de lava: presupuesto por calidad = 2·n² triángulos, por debajo del árbol redondo', () => {
  assert.deepEqual(VOLCANIC_LAKE_GRID, { low: 4, medium: 7, high: 10 });
  assert.deepEqual(VOLCANIC_LAKE_BUDGET, { low: 32, medium: 98, high: 200 });
  for (const level of LEVELS) assert.ok(VOLCANIC_LAKE_BUDGET[level] < ROUND_TREE_BUDGET[level], `lago ${level} no es menor que el redondo`);
});

test('lago de lava: cada lago usa exactamente su presupuesto (la malla no se recorta), en todas las semillas y formas', () => {
  for (const level of LEVELS) {
    for (const shape of SHAPES) {
      for (const seed of SEEDS) {
        const n = tris(lake(seed, level, { shape }));
        assert.equal(n, VOLCANIC_LAKE_BUDGET[level], `lago ${level} ${shape} s${seed}: ${n} tri`);
        assert.ok(n <= VOLCANIC_LAKE_BUDGET[level]);
      }
    }
  }
});

test('lago de lava: más calidad, más triángulos (misma semilla)', () => {
  for (const shape of SHAPES) {
    const [lo, me, hi] = LEVELS.map((l) => tris(lake(42, l, { shape })));
    assert.ok(lo < me && me < hi, `${shape}: ${lo} / ${me} / ${hi}`);
  }
});

test('lago de lava: una llamada de dibujo (una malla) en todas las calidades y formas', () => {
  for (const level of LEVELS) {
    for (const shape of SHAPES) {
      for (const seed of SEEDS.slice(0, 5)) {
        const ms = meshesOf(lake(seed, level, { shape }));
        assert.equal(ms.length, 1, `${level} ${shape} s${seed}`);
        assert.equal(ms[0].material, volcanicLakeMaterial(shape));
      }
    }
  }
});

test('lago de lava: con smokeAt el humo solo nace donde hay lava, a su altura, y son las mismas bocanadas en las tres calidades', () => {
  const smokeAt = (x, z) => (Math.hypot(x, z) > 1.5 ? 0.25 : null);
  const at = (level, opts) => {
    let pts = null;
    lake(7, level, opts).traverse((o) => o.isPoints && (pts = o));
    return pts.geometry.attributes;
  };
  const full = at('high', { smokeAt });
  for (const level of LEVELS) {
    const { position, aSeed } = at(level, { smokeAt });
    assert.equal(position.count, Math.ceil(VOLCANIC_SMOKE_COUNT[level] / 2));
    for (let i = 0; i < position.count; i++) {
      assert.ok(Math.hypot(position.getX(i), position.getZ(i)) > 1.5);
      assert.equal(position.getY(i), 0.25);
    }
    assert.deepEqual(position.array, full.position.array.slice(0, position.array.length));
    assert.deepEqual(aSeed.array, full.aSeed.array.slice(0, aSeed.array.length));
  }
  // sin sitio para el humo no se queda colgado ni falla
  assert.equal(at('high', { smokeAt: () => null }).position.count, 0);
});

test('lago de lava: una sola tirada del rng recibido, igual en todas las calidades', () => {
  assert.equal(VOLCANIC_LAKE_RNG_DRAWS, 1);
  for (const shape of SHAPES) {
    for (const seed of SEEDS.slice(0, 6)) {
      const after = [];
      for (const level of LEVELS) {
        const c = countingRng(seed);
        makeVolcanicLake(c.next, level, { shape, rx: 3, rz: 3 });
        assert.equal(c.draws, VOLCANIC_LAKE_RNG_DRAWS, `semilla ${seed} ${level} ${shape}`);
        after.push(c.next());
      }
      assert.equal(new Set(after).size, 1, `semilla ${seed} ${shape}: el rng avanza distinto según calidad`);
    }
  }
});

test('lago de lava: determinista (misma semilla, misma geometría) y la semilla cambia el borde del disco', () => {
  for (const level of LEVELS) {
    const a = meshesOf(lake(5, level))[0].geometry.attributes.position.array;
    const b = meshesOf(lake(5, level))[0].geometry.attributes.position.array;
    assert.deepEqual(a, b);
    assert.notDeepEqual(meshesOf(lake(6, level))[0].geometry.attributes.position.array, a);
  }
});

test('lago de lava: sin NaN, orilla en [0, 1] y el borde del disco a su radio', () => {
  for (const level of LEVELS) {
    for (const seed of SEEDS.slice(0, 8)) {
      const disc = meshesOf(lake(seed, level, { shape: 'disc', rx: 3, rz: 2 }))[0].geometry;
      const pos = disc.attributes.position.array, edge = disc.attributes.aEdge.array;
      for (const v of pos) assert.ok(Number.isFinite(v), `NaN en ${level} s${seed}`);
      let rimMin = Infinity, rimMax = -Infinity;
      for (let i = 0; i < edge.length; i++) {
        assert.ok(edge[i] >= 0 && edge[i] <= 1, `orilla fuera de [0, 1]: ${edge[i]}`);
        if (edge[i] === 1) {
          const r = Math.hypot(pos[i * 3] / 3, pos[i * 3 + 2] / 2);
          rimMin = Math.min(rimMin, r);
          rimMax = Math.max(rimMax, r);
        }
      }
      // el borde irregular se queda en ±12 % del radio (armónicos 3 y 5, amplitud 0,06 y 0,04)
      assert.ok(rimMin > 0.85 && rimMax < 1.15, `borde ${level} s${seed}: ${rimMin.toFixed(3)}..${rimMax.toFixed(3)}`);
    }
  }
});

test('lago de lava: el plano es rectangular y sus caras miran hacia arriba (+y)', () => {
  const g = lake(3, 'medium', { shape: 'plane', rx: 3, rz: 3 });
  const geo = meshesOf(g)[0].geometry;
  const pos = geo.attributes.position.array, idx = geo.index.array;
  for (let i = 0; i < pos.length; i += 3) {
    assert.ok(Math.abs(pos[i]) <= 3 + 1e-9 && Math.abs(pos[i + 2]) <= 3 + 1e-9, 'vértice fuera del rectángulo');
  }
  for (let t = 0; t < idx.length; t += 3) {
    const P = [idx[t], idx[t + 1], idx[t + 2]].map((k) => [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]]);
    const u = [0, 1, 2].map((i) => P[1][i] - P[0][i]), w = [0, 1, 2].map((i) => P[2][i] - P[0][i]);
    // normal = u × w (regla de la mano derecha): su componente y debe ser positiva (cara de arriba)
    const ny = u[2] * w[0] - u[0] * w[2];
    assert.ok(ny > 0, `triángulo ${t / 3} mira hacia abajo (ny=${ny})`);
  }
});

test('lago de lava: el material es compartido por forma y el uniform uTime existe', () => {
  assert.equal(volcanicLakeMaterial('disc'), volcanicLakeMaterial('disc'));
  assert.equal(volcanicLakeMaterial('plane'), volcanicLakeMaterial('plane'));
  assert.notEqual(volcanicLakeMaterial('disc'), volcanicLakeMaterial('plane'));
  assert.equal(volcanicLakeMaterial('disc').uniforms.uRim.value, 1);
  assert.equal(volcanicLakeMaterial('plane').uniforms.uRim.value, 0);
  assert.ok('uTime' in volcanicLakeMaterial('disc').uniforms);
});

test('lago de lava: humo de puntos por calidad, dentro de la huella, dos llamadas en total (lava + humo)', () => {

  for (const level of LEVELS) {
    for (const shape of SHAPES) {
      for (const seed of SEEDS.slice(0, 6)) {
        const g = lake(seed, level, { shape, rx: 3, rz: 2 });
        const pts = [];
        g.traverse((o) => o.isPoints && pts.push(o));
        assert.equal(pts.length, 1, `humo ${level} ${shape} s${seed}`);
        const p = pts[0];
        assert.equal(p.geometry.attributes.position.count, VOLCANIC_SMOKE_COUNT[level]);
        assert.equal(p.material, volcanicSmokeMaterial());
        assert.equal(g.userData.volcanicLake.smoke, VOLCANIC_SMOKE_COUNT[level]);
        const pa = p.geometry.attributes.position.array;
        for (let i = 0; i < pa.length; i += 3) {
          const inside = shape === 'disc' ? Math.hypot(pa[i] / 3, pa[i + 2] / 2) <= 0.9 + 1e-6 : Math.abs(pa[i]) <= 0.9 * 3 + 1e-6 && Math.abs(pa[i + 2]) <= 0.9 * 2 + 1e-6;
          assert.ok(inside, `partícula fuera de la huella ${shape} s${seed}`);
        }
        const sa = p.geometry.attributes.aSeed.array;
        for (const v of sa) assert.ok(Number.isFinite(v), 'NaN en el humo');
        // ciclo de vida: la velocidad está dentro del rango
        for (let i = 1; i < sa.length; i += 4) assert.ok(sa[i] >= VOLCANIC_SMOKE.rate[0] && sa[i] <= VOLCANIC_SMOKE.rate[1]);
        // ancho de la bocanada al nacer dentro del rango
        for (let i = 2; i < sa.length; i += 4) assert.ok(sa[i] >= VOLCANIC_SMOKE.size[0] - 1e-6 && sa[i] <= VOLCANIC_SMOKE.size[1] + 1e-6);
      }
    }
    // lava + humo: dos llamadas de dibujo por lago
    let calls = 0;
    lake(3, level).traverse((o) => (o.isMesh || o.isPoints) && calls++);
    assert.equal(calls, 2);
  }
  assert.ok(VOLCANIC_SMOKE_COUNT.low < VOLCANIC_SMOKE_COUNT.medium && VOLCANIC_SMOKE_COUNT.medium < VOLCANIC_SMOKE_COUNT.high);
  setVolcanicLakeTime(12.5);
  assert.equal(volcanicSmokeMaterial().uniforms.uTime.value, 12.5);
  assert.equal(volcanicLakeMaterial('disc').uniforms.uTime.value, 12.5);
  assert.equal(volcanicLakeMaterial('plane').uniforms.uTime.value, 12.5);
  setVolcanicLakeTime(0);
});
