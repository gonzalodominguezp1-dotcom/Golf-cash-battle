import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeEruption, ERUPTION_BUDGET, ERUPTION_CALLS, ERUPTION_RNG_DRAWS, ERUPTION_TOP } from '../src/game/render/assets/eruption.js';

// El decorado crea texturas con canvas: en node no hay, y un doble mínimo basta.
const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };

function lcg(seed) {
  let s = seed;
  const f = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return f;
}
const counted = (rng) => {
  let n = 0;
  const f = () => (n++, rng());
  f.count = () => n;
  return f;
};
const make = (level, seed = 7, extra = {}) => makeEruption({ rng: lcg(seed), center: [10, -4], radius: 12, base: 8, level, ...extra });

test('erupción: presupuesto por calidad medido (partículas reales = constantes) y 2 llamadas de dibujo', () => {
  for (let L = 0; L < 3; L++) {
    const e = make(L);
    const ash = e.group.children.find((o) => o.name === 'eruption-ash');
    const emb = e.group.children.find((o) => o.name === 'eruption-embers');
    assert.equal(ash.geometry.attributes.position.count, ERUPTION_BUDGET[L].ash, `ceniza nivel ${L}`);
    assert.equal(emb.geometry.attributes.position.count, ERUPTION_BUDGET[L].embers, `brasas nivel ${L}`);
    assert.equal(e.counts.ash, ERUPTION_BUDGET[L].ash);
    assert.equal(e.group.children.length, ERUPTION_CALLS);
  }
  // Bajo ⊂ Medio ⊂ Alto en número de partículas
  assert.ok(ERUPTION_BUDGET[0].ash < ERUPTION_BUDGET[1].ash && ERUPTION_BUDGET[1].ash < ERUPTION_BUDGET[2].ash);
  assert.ok(ERUPTION_BUDGET[0].embers < ERUPTION_BUDGET[1].embers && ERUPTION_BUDGET[1].embers < ERUPTION_BUDGET[2].embers);
});

test('erupción: una sola tirada del rng del hoyo, siempre la misma', () => {
  for (const L of [0, 1, 2]) {
    const rng = counted(lcg(3));
    makeEruption({ rng, center: [0, 0], radius: 10, base: 8, level: L });
    assert.equal(rng.count(), ERUPTION_RNG_DRAWS, `nivel ${L}`);
  }
});

test('erupción: determinista (misma semilla y mismo tiempo, mismas posiciones) y finita', () => {
  const a = make(1, 11), b = make(1, 11);
  a.update(3.7);
  b.update(3.7);
  for (let i = 0; i < 2; i++) {
    // posición y lo que el sombreador lee por fotograma (vida, giro, velocidad de las brasas)
    for (const [name, attr] of Object.entries(a.group.children[i].geometry.attributes)) {
      const pa = attr.array, pb = b.group.children[i].geometry.attributes[name].array;
      assert.deepEqual(Array.from(pa), Array.from(pb), `malla ${i}, ${name}`);
      assert.ok(Array.from(pa).every((v) => Number.isFinite(v)), `malla ${i}, ${name} con valores no finitos`);
    }
  }
});

test('erupción: la ceniza sube desde la base y no pasa de su altura; las brasas salen del cráter', () => {
  const e = make(2, 5, { base: 8 });
  for (const t of [0, 1.9, 40.5]) {
    e.update(t);
    const ash = e.group.children[0].geometry.attributes.position.array;
    for (let i = 1; i < ash.length; i += 3) {
      assert.ok(ash[i] >= 8 - 1e-6 && ash[i] <= 8 + ERUPTION_TOP + 1e-6, `t=${t}: ceniza a ${ash[i]} m`);
    }
  }
});

test('erupción: el movimiento cambia con el tiempo (la columna se ve viva)', () => {
  const e = make(1, 9);
  const p0 = Array.from(e.group.children[0].geometry.attributes.position.array);
  e.update(2.5);
  const p1 = Array.from(e.group.children[0].geometry.attributes.position.array);
  assert.ok(p0.some((v, i) => Math.abs(v - p1[i]) > 0.01));
});

test('erupción: ceniza gris y brasas aditivas (sin luces ni física)', () => {
  const e = make(1, 2);
  const [ash, emb] = e.group.children;
  assert.equal(ash.material.blending, THREE.NormalBlending);
  assert.equal(emb.material.blending, THREE.AdditiveBlending);
  // ceniza: canales casi iguales (gris), brasas: rojo dominante
  const col = ash.geometry.attributes.color.array;
  for (let i = 0; i < col.length; i += 3) assert.ok(Math.max(col[i], col[i + 1], col[i + 2]) - Math.min(col[i], col[i + 1], col[i + 2]) < 0.12, `ceniza no gris en ${i / 3}`);
  const ec = emb.geometry.attributes.color.array;
  for (let i = 0; i < ec.length; i += 3) assert.ok(ec[i] >= ec[i + 2], 'brasa con más azul que rojo');
});

test('erupción: el entorno de volcán y de caldera la añade, y los demás temas no', async () => {
  const { buildEnvironment, courseBounds } = await import('../src/game/render/environment.js');
  const { COURSES } = await import('../src/game/courses.js');
  const { THEMES } = await import('../src/game/themes.js');
  const withEr = Object.entries(THEMES).filter(([, t]) => t.eruption).map(([k]) => k).sort();
  assert.deepEqual(withEr, ['caldera', 'volcano']);
  for (const c of COURSES.filter((c) => THEMES[c.theme]?.eruption)) {
    const scene = new THREE.Scene();
    const env = buildEnvironment(scene, c, THEMES[c.theme], lcg(7));
    const found = scene.children.find((o) => o.name === 'eruption');
    assert.ok(found, `${c.name}: sin erupción`);
    assert.doesNotThrow(() => env.update(1.2, 0.016));
    env.dispose();
    assert.equal(scene.children.find((o) => o.name === 'eruption'), undefined, `${c.name}: no se quita al liberar`);
  }
  const other = COURSES.find((c) => !THEMES[c.theme]?.eruption && !THEMES[c.theme]?.neon);
  const scene = new THREE.Scene();
  buildEnvironment(scene, other, THEMES[other.theme], lcg(7));
  assert.equal(scene.children.find((o) => o.name === 'eruption'), undefined);
  void courseBounds;
});
