import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import * as THREE from 'three';

// Las pruebas del decorado que no miran árboles ni arbustos lo montan con plants: false (environment.js), que es mucho más
// rápido, y las que tampoco miran las rocas o el suelo, con rocks o ground: false. Esta es la que les da derecho a hacerlo: todo lo demás tiene
// que salir idéntico.
const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };

const { buildEnvironment } = await import('../src/game/render/environment.js');
const { COURSES } = await import('./helpers/catalog.js');
const { THEMES } = await import('../src/game/themes.js');

// calidad del juego: sale del almacén de ajustes (settings); se fija y se restaura
const { setQuality, isAutoQuality, getQuality } = await import('../src/game/render/quality.js');
function withQuality(level, fn) {
  const prev = isAutoQuality() ? null : getQuality();
  setQuality(level);
  const restore = () => setQuality(prev);
  let out;
  try {
    out = fn();
  } catch (e) {
    restore();
    throw e;
  }
  if (out && typeof out.then === 'function') return out.finally(restore);
  restore();
  return out;
}

function lcg(seed) {
  let s = seed;
  const f = () => (f.calls++, (s = (s * 16807) % 2147483647) / 2147483647);
  f.calls = 0;
  f.state = () => s;
  return f;
}
function build(course, seed, opts) {
  const scene = new THREE.Scene();
  const rng = lcg(seed);
  const env = buildEnvironment(scene, course, THEMES[course.theme], rng, opts);
  return { scene, rng, env };
}

test('sin plantas (plants: false) y sin rocas ni suelo (rocks y ground: false) todo lo demás del decorado sale idéntico, en todos los hoyos y en las tres calidades', async () => {
  const mats = async (file, ...names) => Object.values(await import(`../src/game/render/assets/${file}.js`)).filter((f) => names.includes(f.name)).flatMap((f) => { const m = f(); return m.isMaterial ? [m] : Object.values(m); });
  const green = new Set([
    ...(await mats('roundTree', 'roundTreeMaterials')), ...(await mats('pine', 'pineMaterials')), ...(await mats('palm', 'palmMaterials')), ...(await mats('shrub', 'shrubMaterials')),
    ...(await mats('specials', 'cactusMaterial', 'deadTreeMaterial')), ...(await mats('volcanic', 'volcanicTreeMaterial')),
  ]);
  const rock = new Set([...(await mats('rock', 'rockMaterial')), ...(await mats('volcanic', 'volcanicRockMaterial'))]);
  // el suelo: lo que cuelga de la capa del terreno (con su agua y sus peces) y la hierba
  const isGround = (o) => { for (; o; o = o.parent) if (o.userData.gcbLayer === 'terrain' || o.name === 'grass') return true; return false; };
  const rest = ({ scene }, { rocks = true, ground = true }) => {
    const out = [];
    scene.traverse((o) => {
      if ((!ground && isGround(o)) || (!rocks && rock.has(o.material))) return;
      if (!o.isMesh && !o.isPoints && !o.isLight) return;
      if (green.has(o.material)) return;
      out.push([o.type, o.name, o.castShadow, o.matrixWorld.elements, ...Object.values(o.geometry?.attributes ?? {}).map((a) => a.array), o.instanceMatrix?.array]);
    });
    return out;
  };
  let trees = 0, stones = 0, pieces = 0;
  // la calidad no interviene en lo que se quita: cada hoyo se compara en una, y por turnos salen las tres
  ['low', 'medium', 'high'].forEach((level, turn) => {
    withQuality(level, () => {
      COURSES.forEach((c, i) => {
        if (i % 3 !== turn) return;
        const full = build(c, 31 + i), builds = [{ plants: false }, { plants: false, rocks: false }, { plants: false, ground: false }, { plants: false, rocks: false, ground: false }];
        full.scene.traverse((o) => { trees += green.has(o.material); stones += rock.has(o.material); });
        // las combinaciones que usan las pruebas, cada una contra el decorado entero
        for (const opts of builds) {
          const part = build(c, 31 + i, opts), what = `${c.name} ${level} ${JSON.stringify(opts)}`;
          assert.equal(part.rng.calls, full.rng.calls, `${what}: tiradas`);
          assert.equal(part.rng.state(), full.rng.state(), `${what}: rng`);
          for (let x = -60; x <= 60; x += 7) for (let z = -60; z <= 60; z += 7) assert.equal(part.env.heightAt(x, z), full.env.heightAt(x, z), `${what}: altura`);
          part.scene.traverse((o) => {
            assert.ok(!green.has(o.material) || c.trees, `${what}: una planta`);
            assert.ok(opts.rocks !== false || !rock.has(o.material), `${what}: una roca`);
          });
          const kept = rest(full, opts);
          pieces += kept.length;
          assert.ok(isDeepStrictEqual(rest(part, opts), kept), `${what}: el resto cambia`);
        }
      });
    });
  });
  assert.ok(pieces > 1200, 'sin suelo queda con qué comparar: ' + pieces);
  assert.ok(trees > 50, 'con plantas sí las hay');
  assert.ok(stones > 30, 'y rocas: ' + stones);
});
