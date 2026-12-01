import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeTorches, TORCH_BUDGET, TORCH_CALLS, TORCH_FIRE_Y, TORCH_RNG_DRAWS, TORCH_STYLES,
} from '../src/game/render/assets/antorchas.js';
import { seededRng } from '../src/lab/assetRegistry.js';

const LEVELS = ['low', 'medium', 'high'];
const SEEDS = Array.from({ length: 30 }, (_, i) => 1 + i * 7919);
const OLD_TRIS = 72;
const SPOTS = Array.from({ length: 10 }, (_, i) => ({ x: i * 2 - 9, y: Math.sin(i) * 0.3, z: (i % 3) - 1 }));
const STYLES = Object.entries(TORCH_STYLES);
const make = (style, level, seed = 1, spots = SPOTS) => makeTorches({ rng: seededRng(seed), spots, level, style });

test('antorchas: presupuesto exacto (Bajo y Medio por debajo de la de antes, Alto igual) y 2 llamadas', () => {
  assert.ok(TORCH_BUDGET.low < TORCH_BUDGET.medium && TORCH_BUDGET.medium < OLD_TRIS && TORCH_BUDGET.high <= OLD_TRIS);
  for (const [id, style] of STYLES) {
    for (const level of LEVELS) {
      for (const seed of SEEDS) {
        for (const n of [1, 10]) {
          const { group } = make(style, level, seed, SPOTS.slice(0, n));
          const [body, fire] = group.children;
          assert.equal(group.children.length, TORCH_CALLS);
          assert.ok(body.isMesh && fire.isPoints);
          assert.equal(body.geometry.attributes.position.count / 3, TORCH_BUDGET[level] * n, `${id} ${level} s${seed}`);
          assert.equal(fire.geometry.attributes.position.count, n);
          group.traverse((o) => assert.ok(!o.isLight && !o.isSprite));
        }
      }
    }
  }
});

test('antorchas: una tirada del rng en todas las calidades, también sin sitios', () => {
  for (const [, style] of STYLES) {
    for (const level of [...LEVELS, 0, 1, 2]) {
      for (const spots of [SPOTS, []]) {
        const r = seededRng(3);
        let draws = 0;
        const t = makeTorches({ rng: () => (draws++, r()), spots, level, style });
        assert.equal(draws, TORCH_RNG_DRAWS);
        assert.equal(t === null, !spots.length);
      }
    }
  }
});

test('antorchas: el fuego nace en las brasas de su antorcha, igual en las tres calidades', () => {
  for (const [, style] of STYLES) {
    const ref = make(style, 'high', 5).group.children[1].geometry.attributes;
    for (const level of LEVELS) {
      const { position, aPhase } = make(style, level, 5).group.children[1].geometry.attributes;
      assert.deepEqual(position.array, ref.position.array);
      assert.deepEqual(aPhase.array, ref.aPhase.array);
      SPOTS.forEach((s, i) => {
        assert.ok(Math.abs(position.getX(i) - s.x) < 1e-5 && Math.abs(position.getZ(i) - s.z) < 1e-5);
        assert.ok(Math.abs(position.getY(i) - s.y - TORCH_FIRE_Y) < 1e-5);
      });
    }
    assert.notDeepEqual(make(style, 'high', 6).group.children[1].geometry.attributes.aPhase.array, ref.aPhase.array);
  }
});

test('antorchas: la altura no depende de la calidad y la base entra en el suelo', () => {
  for (const [, style] of STYLES) {
    const boxes = LEVELS.map((level) => {
      const g = make(style, level, 2, [{ x: 0, y: 0, z: 0 }]).group.children[0].geometry;
      g.computeBoundingBox();
      return [g.boundingBox.min.y, g.boundingBox.max.y];
    });
    assert.deepEqual(boxes[0], boxes[1]);
    assert.deepEqual(boxes[1], boxes[2]);
    assert.ok(boxes[0][0] < 0 && boxes[0][0] > -0.1 && boxes[0][1] > TORCH_FIRE_Y && boxes[0][1] < 1.6);
  }
});

test('antorchas: sin NaN ni triángulos degenerados, caras hacia fuera y deterministas', () => {
  for (const [id, style] of STYLES) {
    for (const level of LEVELS) {
      const [body, fire] = make(style, level, 4).group.children;
      for (const o of [body, fire]) for (const at of Object.values(o.geometry.attributes)) assert.ok(at.array.every(Number.isFinite));
      const { position: p, normal } = body.geometry.attributes;
      assert.deepEqual(p.array, make(style, level, 4).group.children[0].geometry.attributes.position.array);
      for (let i = 0; i < p.count; i += 3) {
        const v = (k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)];
        const [a, b, c] = [v(0), v(1), v(2)];
        const u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]);
        const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        assert.ok(Math.hypot(...f) > 1e-9, `${id} ${level}: degenerado ${i / 3}`);
        const s = [0, 1, 2].reduce((t, k) => t + f[0] * normal.getX(i + k) + f[1] * normal.getY(i + k) + f[2] * normal.getZ(i + k), 0);
        assert.ok(s > 0, `${id} ${level}: cara del revés ${i / 3}`);
      }
    }
  }
});

test('antorchas: el fuego se atenúa con el alfa, no con el color (mismo halo con y sin resplandor)', () => {
  const { material } = make(TORCH_STYLES.tiki, 'low').group.children[1];
  assert.match(material.fragmentShader, /gl_FragColor = vec4\(light \/ power, min\(power, 1\.0\) \* \(1\.0 - fogAmount\(\)\)\);/);
  assert.ok(material.transparent && !material.depthWrite && material.fog);
});

test('antorchas: el tiempo solo mueve uTime (acotado) y dispose libera todo', () => {
  const t = make(TORCH_STYLES.tiki, 'low');
  const before = t.group.children.map((o) => o.geometry.attributes.position.array.slice());
  t.update(120 * 900 + 2.5);
  t.group.children.forEach((o, i) => assert.deepEqual(o.geometry.attributes.position.array, before[i]));
  assert.ok(Math.abs(t.group.children[1].material.uniforms.uTime.value - 2.5) < 1e-6);
  let freed = 0;
  for (const o of t.group.children) for (const x of [o.geometry, o.material]) x.addEventListener('dispose', () => freed++);
  t.dispose();
  assert.equal(freed, 4);
});
