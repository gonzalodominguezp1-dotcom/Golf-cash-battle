import { test } from 'node:test';
import assert from 'node:assert/strict';

// Montañas lejanas (2026-12-01): El Templo de la Selva (terraces) y El Glaciar (peaks); propuestas de laboratorio.
const ctx2d = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx2d()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d() }) };

const { MOUNTAIN_CALLS, MOUNTAIN_KINDS, MOUNTAIN_RNG_DRAWS, MOUNTAIN_SIDES, makeMountains, mountainBudget } = await import('../src/game/render/assets/montanas.js');
const { THEMES } = await import('../src/game/themes.js');
const { seededRng } = await import('../src/lab/assetRegistry.js');

const LEVELS = ['low', 'medium', 'high'];
const SEEDS = Array.from({ length: 30 }, (_, i) => 1 + i * 7919);
const withPart = (part) => Object.keys(THEMES).filter((id) => THEMES[id].decor?.[part]).sort();
const STYLES = Object.fromEntries(['jungle', 'glacier', 'canyon', 'sunset', 'autumn', 'beachNight'].map((id) => [id, THEMES[id].decor.mountains]));

/** Triángulos del conjunto: posiciones, normales y centroides, leídos de la malla. */
function triangles(group) {
  const out = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position.array, nr = o.geometry.attributes.normal.array;
    for (let i = 0; i < p.length; i += 9) {
      const v = (k) => [p[i + k * 3], p[i + k * 3 + 1], p[i + k * 3 + 2]];
      const n = [nr[i], nr[i + 1], nr[i + 2]]; // normal del primer vértice (plana: la misma en los tres)
      const [a, b, c] = [v(0), v(1), v(2)];
      out.push({ a, b, c, n, cen: [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3) });
    }
  });
  return out;
}
const make = (style, level, seed = 1) => makeMountains({ rng: seededRng(seed), level, style });
function counted(seed, build) {
  const r = seededRng(seed);
  let draws = 0;
  build(() => (draws++, r()));
  return draws;
}

test('fichas: montañas en jungle, glacier y las cuatro propuestas aprobadas (canyon, sunset, autumn, beachNight)', () => {
  assert.deepEqual(withPart('mountains'), ['autumn', 'beachNight', 'canyon', 'glacier', 'jungle', 'sunset']);
  assert.equal(THEMES.jungle.decor.mountains.kind, 'terraces');
  assert.equal(THEMES.glacier.decor.mountains.kind, 'peaks');
});

test('presupuesto exacto por calidad: una malla, una llamada y una tirada del rng, para todos los estilos', () => {
  assert.deepEqual(MOUNTAIN_SIDES, { low: 6, medium: 7, high: 8 });
  for (const [id, style] of Object.entries(STYLES)) {
    for (const level of LEVELS) {
      const want = mountainBudget(style, level);
      for (const seed of SEEDS.slice(0, 5)) {
        const { group } = make(style, level, seed);
        assert.equal(group.children.length, MOUNTAIN_CALLS, `${id} ${level}`);
        assert.equal(group.children[0].geometry.attributes.position.count / 3, want, `${id} ${level} s${seed}`);
      }
    }
    for (const level of LEVELS) {
      assert.equal(counted(3, (rng) => makeMountains({ rng, level, style })), MOUNTAIN_RNG_DRAWS, `${id} ${level}`);
    }
  }
  assert.equal(MOUNTAIN_RNG_DRAWS, 1);
});

test('presupuesto de jungle y glacier por calidad (fijado; el de antes eran 192 triángulos en 16 conos)', () => {
  const sum = (style) => LEVELS.map((level) => mountainBudget(style, level));
  assert.deepEqual(sum(THEMES.jungle.decor.mountains), [900, 1050, 1200]);
  assert.deepEqual(sum(THEMES.glacier.decor.mountains), [594, 693, 792]);
});

test('sin NaN, sin caras degeneradas y con normales unitarias', () => {
  for (const [id, style] of Object.entries(STYLES)) {
    for (const level of LEVELS) {
      for (const seed of SEEDS.slice(0, 10)) {
        const { group } = make(style, level, seed);
        group.traverse((o) => {
          for (const [k, at] of Object.entries(o.geometry?.attributes ?? {})) assert.ok(at.array.every(Number.isFinite), `${id} ${k}`);
        });
        for (const t of triangles(group)) {
          const e1 = t.b.map((x, k) => x - t.a[k]), e2 = t.c.map((x, k) => x - t.a[k]);
          const area2 = Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]);
          assert.ok(area2 > 1e-6, `${id} ${level} s${seed}: cara degenerada`);
          assert.ok(Math.abs(Math.hypot(...t.n) - 1) < 1e-4, `${id}: normal no unitaria`);
        }
      }
    }
  }
});

test('normales hacia fuera: en los lados, la normal apunta lejos del eje; en la cima, hacia arriba', () => {
  for (const [id, style] of Object.entries(STYLES)) {
    for (const level of LEVELS) {
      for (const seed of SEEDS.slice(0, 6)) {
        const { group, sites } = make(style, level, seed);
        const base = -3; // MOUNTAIN_BASE_Y
        const tris = triangles(group);
        for (const s of sites) {
          for (const t of tris.slice(s.tri0, s.tri1)) {
            if (t.n[1] > 0.999) {
              assert.ok(t.n[1] > 0, `${id}: tapa hacia abajo`);
              continue;
            }
            // cada cara frente al eje de SU montaña (a la altura de su centroide)
            const yf = Math.min(1, Math.max(0, (t.cen[1] - base) / s.h));
            const ax = s.cx + Math.cos(s.tilt) * s.lean * s.w * yf, az = s.cz + Math.sin(s.tilt) * s.lean * s.w * yf;
            const out = (t.cen[0] - ax) * t.n[0] + (t.cen[2] - az) * t.n[2];
            assert.ok(out >= -1e-3, `${id} ${level} s${seed}: cara hacia dentro (${out.toFixed(4)})`);
          }
        }
        assert.equal(sites.reduce((k, s) => k + s.tri1 - s.tri0, 0), tris.length);
      }
    }
  }
});

test('determinista: la misma semilla da la misma geometría', () => {
  for (const [id, style] of Object.entries(STYLES)) {
    const a = make(style, 'medium', 77).group.children[0].geometry.attributes.position.array;
    const b = make(style, 'medium', 77).group.children[0].geometry.attributes.position.array;
    assert.deepEqual(Array.from(a), Array.from(b), id);
  }
});

test('las montañas quedan a la distancia de la ficha y no suben por encima de su alto', () => {
  for (const [id, style] of Object.entries(STYLES)) {
    const { sites } = make(style, 'high', 5);
    assert.equal(sites.length, style.count);
    for (const s of sites) {
      const r = Math.hypot(s.cx, s.cz);
      assert.ok(r >= style.dist[0] && r <= style.dist[1], `${id} r=${r}`);
      assert.ok(s.h >= style.height[0] && s.h <= style.height[1], `${id} h=${s.h}`);
    }
  }
});

test('los perfiles no suben de radio (las caras miran hacia fuera)', () => {
  for (const [name, kind] of Object.entries(MOUNTAIN_KINDS)) {
    for (let k = 0; k + 1 < kind.profile.length; k++) {
      assert.ok(kind.profile[k + 1][0] <= kind.profile[k][0], `${name} tramo ${k}`);
      assert.ok(kind.profile[k + 1][1] >= kind.profile[k][1], `${name} altura ${k}`);
    }
  }
});
