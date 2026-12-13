import { test } from 'node:test';
import assert from 'node:assert/strict';

// softDotTexture pinta en un canvas: aquí basta con uno que no haga nada
const ctx2d = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx2d()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d() }) };

const { getAsset, seededRng } = await import('../src/lab/assetRegistry.js');
await import('../src/lab/assets/decorExamples.js');
const { THEMES } = await import('../src/game/themes.js');
const { qualityPreset } = await import('../src/game/render/quality.js');

const ENTRIES = { 'decor-lanterns': 'lanterns', 'decor-festoon': 'festoon', 'decor-stars': 'stars', 'decor-motes': 'motes', 'decor-clouds': 'clouds' };
const LEVELS = ['low', 'medium', 'high'];

function cost(root) {
  const c = { tris: 0, points: 0, calls: 0 };
  root.traverse((o) => {
    if (o.isMesh) c.tris += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
    if (o.isPoints) c.points += o.geometry.attributes.position.count;
    if (o.isMesh || o.isPoints || o.isSprite || o.isLine) c.calls++;
  });
  return c;
}

test('laboratorio del decorado: cada entrada sale solo en los temas con ese elemento, con antes y después', () => {
  for (const [id, part] of Object.entries(ENTRIES)) {
    const asset = getAsset(id);
    assert.ok(asset, id);
    for (const [themeId, sceneTheme] of Object.entries(THEMES)) {
      for (const level of LEVELS) {
        const preset = { level, ...qualityPreset(level), sceneTheme };
        const sides = [asset.makeOld(seededRng(1), preset), asset.makeNew(seededRng(1), preset)];
        for (const side of sides) {
          assert.equal(!!side, !!sceneTheme.decor?.[part], `${id} ${themeId} ${level}`);
          if (!side) continue;
          side.userData.wall.update(1.5, 0.016);
          assert.ok(side.userData.lab.measure.parent === side && side.userData.lab.dist > 0);
        }
        if (!sides[0]) continue;
        const [before, after] = sides.map((s) => cost(s.userData.lab.measure));
        assert.ok(after.calls <= before.calls && after.tris <= before.tris, `${id} ${themeId} ${level}: ${JSON.stringify({ before, after })}`);
      }
    }
  }
});

test('laboratorio: las antorchas salen en todos los temas, con antes y después, y no cuestan más', () => {
  const asset = getAsset('decor-torches');
  for (const [id, sceneTheme] of Object.entries(THEMES)) {
    for (const level of LEVELS) {
      const preset = { level, ...qualityPreset(level), sceneTheme };
      const sides = [asset.makeOld(seededRng(1), preset), asset.makeNew(seededRng(1), preset)];
      sides.forEach((s) => s.userData.wall.update(1.5, 0.016));
      const [before, after] = sides.map((s) => cost(s.userData.lab.measure));
      assert.ok(after.calls < before.calls && after.tris <= before.tris, `${id} ${level}: ${JSON.stringify({ before, after })}`);
      const lights = sides.map((s) => {
        const out = [];
        s.traverse((o) => o.isPointLight && out.push([o.color.getHex(), o.intensity, ...o.position.toArray()]));
        return out;
      });
      assert.deepEqual(lights[0], lights[1]);
      assert.equal(lights[0].length, Math.min(3, preset.maxLights));
    }
  }
});

test('laboratorio del decorado: las luces son las mismas en los dos lados', () => {
  const asset = getAsset('decor-lanterns');
  const lights = (root) => {
    const out = [];
    root.traverse((o) => o.isPointLight && out.push([o.color.getHex(), o.intensity, o.distance, ...o.position.toArray()]));
    return out;
  };
  for (const level of LEVELS) {
    const preset = { level, ...qualityPreset(level), sceneTheme: THEMES.night };
    const a = lights(asset.makeOld(seededRng(1), preset));
    assert.deepEqual(a, lights(asset.makeNew(seededRng(1), preset)));
    assert.equal(a.length, Math.min(5, preset.maxLights));
  }
});
