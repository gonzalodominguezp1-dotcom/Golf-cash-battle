import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FESTOON_BUDGET, FESTOON_CALLS, FESTOON_POST_BUDGET, FESTOON_RNG_DRAWS, festoonSpans, LANTERN_AT, LANTERN_BUDGET, LANTERN_CALLS,
  lanternHang, LANTERN_RNG_DRAWS, LANTERN_SHAPES, makeFestoon, makeLanterns,
} from '../src/game/render/assets/farolillos.js';
import { THEMES } from '../src/game/themes.js';
import { seededRng } from '../src/lab/assetRegistry.js';

const LEVELS = ['low', 'medium', 'high'];
const SEEDS = Array.from({ length: 30 }, (_, i) => 1 + i * 7919);
const OLD_LANTERN_TRIS = 300, OLD_SPAN_TRIS = 216;
const LANTERN_THEMES = Object.keys(THEMES).filter((id) => THEMES[id].lanterns);
// todas las formas, las use hoy un tema o no
const STYLES = Object.fromEntries(LANTERN_SHAPES.map((shape) => [shape, { ...THEMES.night.decor.lanterns, shape }]));
const FESTOON = THEMES.gardenNight.decor.festoon;
// 20 postes en un rectángulo, separados 3,2 m, como los hoyos 'many'
const SPOTS = Array.from({ length: 20 }, (_, i) => {
  const side = Math.floor(i / 5), k = (i % 5) * 3.2;
  const [x, z] = [[k, 0], [16, k], [16 - k, 16], [0, 16 - k]][side];
  return { x, y: Math.sin(i) * 0.2, z, i };
});

const drawables = (root) => {
  const out = [];
  root.traverse((o) => (o.isMesh || o.isPoints || o.isSprite || o.isLine) && out.push(o));
  return out;
};
const tris = (root) => drawables(root).filter((o) => o.isMesh).reduce((n, m) => n + m.geometry.attributes.position.count / 3, 0);
function counting(seed) {
  const r = seededRng(seed);
  const c = { draws: 0, next: () => (c.draws++, r()) };
  return c;
}
function assertFinite(root, what) {
  for (const o of drawables(root)) {
    for (const [name, attr] of Object.entries(o.geometry.attributes)) assert.ok(attr.array.every(Number.isFinite), `${what}: ${name}`);
  }
}

test('farolillos: todos los temas con farolillos tienen ficha, y la guirnalda también', () => {
  // gardenNight (solo guirnalda) y beachNight van sin farolillos: usuario, 2026-12-01
  assert.deepEqual([...LANTERN_THEMES].sort(), ['night', 'sunset']);
  const shapes = LANTERN_THEMES.map((id) => THEMES[id].decor.lanterns.shape);
  for (const s of shapes) assert.ok(LANTERN_SHAPES.includes(s), s);
  assert.equal(new Set(shapes).size, shapes.length, 'cada tema, su forma');
  for (const id of Object.keys(THEMES)) assert.equal(!!THEMES[id].festoon, !!THEMES[id].decor?.festoon, id);
});

test('farolillos: presupuesto por calidad, 2 llamadas, sin sprites ni luces', () => {
  for (const [id, style] of Object.entries(STYLES)) {
    let before = 0;
    for (const level of LEVELS) {
      for (const seed of SEEDS) {
        const { group } = makeLanterns({ rng: seededRng(seed), spots: SPOTS, level, style });
        const each = tris(group) / SPOTS.length;
        assert.ok(each <= LANTERN_BUDGET[level] && LANTERN_BUDGET[level] < OLD_LANTERN_TRIS, `${id} ${level} s${seed}: ${each}`);
        assert.equal(drawables(group).length, LANTERN_CALLS);
        group.traverse((o) => assert.ok(!o.isLight && !o.isSprite));
        if (seed === SEEDS[0]) {
          assert.ok(each >= before, `${id}: ${level} no baja`);
          before = each;
        }
      }
    }
  }
});

test('guirnalda: presupuesto exacto por tramo, 1 llamada, y solo entre postes cercanos', () => {
  const style = FESTOON;
  const spans = festoonSpans(SPOTS).length;
  assert.equal(spans, 20);
  assert.equal(festoonSpans([{ x: 0, y: 0, z: 0 }, { x: 7, y: 0, z: 0 }]).length, 0);
  for (const level of LEVELS) {
    assert.ok(FESTOON_BUDGET[level] < OLD_SPAN_TRIS);
    for (const seed of SEEDS) {
      const { group } = makeFestoon({ rng: seededRng(seed), spots: SPOTS, level, style });
      assert.equal(tris(group), FESTOON_BUDGET[level] * spans + FESTOON_POST_BUDGET[level] * SPOTS.length, `${level} s${seed}`);
      assert.equal(drawables(group).length, FESTOON_CALLS);
    }
  }
});

test('farolillos y guirnalda: una tirada del rng, también sin postes y en todas las calidades', () => {
  const lanterns = STYLES.round, festoon = FESTOON;
  for (const level of [...LEVELS, 0, 1, 2]) {
    for (const spots of [SPOTS, []]) {
      const a = counting(5), b = counting(5);
      const l = makeLanterns({ rng: a.next, spots, level, style: lanterns });
      const f = makeFestoon({ rng: b.next, spots, level, style: festoon });
      assert.equal(a.draws, LANTERN_RNG_DRAWS);
      assert.equal(b.draws, FESTOON_RNG_DRAWS);
      assert.equal(l === null, !spots.length);
      assert.equal(f === null, !spots.length);
    }
  }
});

test('farolillos: mismo sitio, color y fase del halo en todas las calidades, sobre la luz del juego', () => {
  const style = THEMES.night.decor.lanterns;
  const halo = (level, seed = 9) => drawables(makeLanterns({ rng: seededRng(seed), spots: SPOTS, level, style }).group).find((o) => o.isPoints).geometry.attributes;
  const ref = halo('high');
  for (const level of LEVELS) for (const k of ['position', 'color', 'aPhase']) assert.deepEqual(halo(level)[k].array, ref[k].array);
  assert.notDeepEqual(halo('high', 10).aPhase.array, ref.aPhase.array);
  SPOTS.forEach((s, i) => {
    assert.ok(Math.abs(ref.position.getX(i) - s.x - LANTERN_AT[0]) < 1e-5);
    assert.ok(Math.abs(ref.position.getY(i) - s.y - LANTERN_AT[1]) < 1e-5);
  });
});

test('farolillos: giran hacia donde miran (poste en su sitio; papel y halo, en lanternHang)', () => {
  const base = { x: 2, y: 0.5, z: -3, i: 0 };
  assert.deepEqual(lanternHang(base), [base.x + LANTERN_AT[0], base.y + LANTERN_AT[1], base.z]);
  for (const [shape, style] of Object.entries(STYLES)) {
    for (const face of [[1, 0], [-1, 0], [0, 1], [0, -1], [Math.SQRT1_2, -Math.SQRT1_2]]) {
      const [body, halos] = makeLanterns({ rng: seededRng(1), spots: [{ ...base, face }], level: 'medium', style }).group.children;
      const hang = lanternHang({ ...base, face });
      assert.ok(Math.abs(hang[0] - base.x - face[0] * LANTERN_AT[0]) < 1e-9 && Math.abs(hang[2] - base.z - face[1] * LANTERN_AT[0]) < 1e-9);
      [0, 1, 2].forEach((k) => assert.ok(Math.abs(halos.geometry.attributes.position.array[k] - hang[k]) < 1e-5));
      // lo que brilla (el papel) queda alrededor de ese punto
      const { position, aGlow } = body.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        if (aGlow.getX(i) === 0) continue;
        assert.ok(Math.hypot(position.getX(i) - hang[0], position.getZ(i) - hang[2]) < 0.2, `${shape} ${face}`);
      }
    }
  }
});

test('guirnalda: un poste liso en cada sitio con tramo y ninguno suelto', () => {
  // dos postes juntos y uno a 50 m: un solo par con tramo (ida y vuelta no cuenta: el tercero corta la cadena)
  const spots = [{ x: 0, y: 0, z: 0 }, { x: 3, y: 0, z: 0 }, { x: 50, y: 0, z: 0 }];
  assert.equal(festoonSpans(spots).length, 1);
  const { group } = makeFestoon({ rng: seededRng(1), spots, level: 'low', style: FESTOON });
  assert.equal(tris(group), FESTOON_BUDGET.low + 2 * FESTOON_POST_BUDGET.low);
  group.children[0].geometry.computeBoundingBox();
  const { min, max } = group.children[0].geometry.boundingBox;
  assert.ok(Math.abs(min.y) < 1e-6 && max.y < 1.6 && max.x < 4);
});

test('farolillos y guirnalda: la altura no depende de la calidad', () => {
  for (const id of LANTERN_SHAPES) {
    const box = LEVELS.map((level) => {
      const g = makeLanterns({ rng: seededRng(3), spots: [SPOTS[0]], level, style: STYLES[id] }).group.children[0].geometry;
      g.computeBoundingBox();
      return [g.boundingBox.min.y, g.boundingBox.max.y];
    });
    assert.deepEqual(box[0], box[1], id);
    assert.deepEqual(box[1], box[2], id);
  }
});

test('farolillos y guirnalda: sin NaN, normales hacia fuera y la misma geometría con la misma semilla', () => {
  const turned = SPOTS.map((s) => ({ ...s, face: [Math.cos(s.i), Math.sin(s.i)] }));
  const make = (level, id) => [
    makeLanterns({ rng: seededRng(4), spots: turned, level, style: STYLES[id] }).group,
    makeFestoon({ rng: seededRng(4), spots: SPOTS, level, style: FESTOON }).group,
  ];
  for (const id of LANTERN_SHAPES) {
    for (const level of LEVELS) {
      const again = make(level, id);
      make(level, id).forEach((root, n) => {
        assertFinite(root, `${id} ${level}`);
        const { position: p, normal, color } = root.children[0].geometry.attributes;
        assert.deepEqual(p.array, again[n].children[0].geometry.attributes.position.array);
        assert.deepEqual(color.array, again[n].children[0].geometry.attributes.color.array);
        for (let i = 0; i < p.count; i += 3) {
          const v = (k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)];
          const [a, b, c] = [v(0), v(1), v(2)];
          const u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]);
          const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
          assert.ok(Math.hypot(...f) > 1e-9, `${id} ${level}: triángulo degenerado ${i / 3}`);
          const s = [0, 1, 2].reduce((t, k) => t + f[0] * normal.getX(i + k) + f[1] * normal.getY(i + k) + f[2] * normal.getZ(i + k), 0);
          assert.ok(s > 0, `${id} ${level}: cara del revés ${i / 3}`);
        }
      });
    }
  }
});

test('farolillos: el tiempo solo mueve uTime (acotado) y dispose los saca de la escena', () => {
  const l = makeLanterns({ rng: seededRng(1), spots: SPOTS, level: 'low', style: THEMES.sunset.decor.lanterns });
  l.update(1e6 + 0.5);
  const t = l.group.children[1].material.uniforms.uTime.value;
  assert.ok(t >= 0 && t < 121);
  let freed = 0;
  for (const o of l.group.children) {
    o.geometry.addEventListener('dispose', () => freed++);
    o.material.addEventListener('dispose', () => freed++);
  }
  l.dispose();
  assert.equal(freed, 4);
});
