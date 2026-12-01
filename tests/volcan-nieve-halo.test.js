import { test } from 'node:test';
import assert from 'node:assert/strict';

// Segundo bloque del decorado (2026-12-01): volcán de fondo, nieve que cae y halo del hoyo.
const ctx2d = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx2d()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d() }) };

const {
  BACK_VOLCANO_BREACH, BACK_VOLCANO_BUDGET, BACK_VOLCANO_CALLS, BACK_VOLCANO_RNG_DRAWS, BACK_VOLCANO_SIZE, makeBackVolcano,
} = await import('../src/game/render/assets/volcanFondo.js');
const { CUP_HALO_BUDGET, CUP_HALO_CALLS, CUP_HALO_MAX_STRENGTH, makeCupHalo } = await import('../src/game/render/assets/haloHoyo.js');
const { makeMotes, MOTES_BOX, MOTES_WRAP, motesCount } = await import('../src/game/render/assets/motas.js');
const { CUP_R } = await import('../src/game/physics.js');
const { THEMES } = await import('../src/game/themes.js');
const { qualityPreset } = await import('../src/game/render/quality.js');
const { getAsset, seededRng } = await import('../src/lab/assetRegistry.js');
await import('../src/lab/assets/decorExamples.js');

const LEVELS = ['low', 'medium', 'high'];
const SEEDS = Array.from({ length: 30 }, (_, i) => 1 + i * 7919);
const withPart = (part) => Object.keys(THEMES).filter((id) => THEMES[id].decor?.[part]).sort();
const triCount = (g) => (g.index?.count ?? g.attributes.position.count) / 3;
const finite = (root) => root.traverse((o) => {
  for (const [k, at] of Object.entries(o.geometry?.attributes ?? {})) assert.ok(at.array.every(Number.isFinite), `${o.name} ${k}`);
});
function counted(seed, build) {
  const r = seededRng(seed);
  let draws = 0;
  build(() => (draws++, r()));
  return draws;
}

test('fichas: volcán de fondo en volcano, nieve en los temas con nevada y halo en los temas con lava', () => {
  assert.deepEqual(withPart('backVolcano'), ['volcano']);
  assert.deepEqual(withPart('snow'), Object.keys(THEMES).filter((id) => THEMES[id].snowfall).sort());
  assert.deepEqual(withPart('cupHalo'), Object.keys(THEMES).filter((id) => THEMES[id].lava).sort());
});

// ---------- volcán de fondo ----------
const VOLCANO = THEMES.volcano.decor.backVolcano;
const volcano = (level, seed = 1) => makeBackVolcano({ rng: seededRng(seed), level, style: VOLCANO });

test('volcán de fondo: presupuesto exacto, por debajo del de antes (472), 2 llamadas (antes 3), sin luces y una tirada', () => {
  assert.deepEqual(BACK_VOLCANO_BUDGET, { low: 240, medium: 340, high: 456 });
  for (const level of LEVELS) {
    assert.ok(BACK_VOLCANO_BUDGET[level] < 472);
    for (const seed of SEEDS) {
      const { group } = volcano(level, seed);
      assert.equal(group.children.length, BACK_VOLCANO_CALLS);
      assert.equal(triCount(group.children[0].geometry), BACK_VOLCANO_BUDGET[level], `${level} s${seed}`);
      assert.equal(group.children[1].geometry.attributes.position.count, 1);
      group.traverse((o) => assert.ok(!o.isLight && !o.isSprite));
    }
  }
  for (const level of [...LEVELS, 0, 1, 2]) assert.equal(counted(3, (rng) => makeBackVolcano({ rng, level, style: VOLCANO })), BACK_VOLCANO_RNG_DRAWS);
});

test('volcán de fondo: sin NaN ni caras degeneradas, por fuera mira hacia fuera y el lago hacia arriba; determinista', () => {
  for (const level of LEVELS) {
    for (const seed of SEEDS.slice(0, 10)) {
      const { group, mouth } = volcano(level, seed);
      finite(group);
      const { position: p, aPool } = group.children[0].geometry.attributes;
      assert.deepEqual(p.array, volcano(level, seed).group.children[0].geometry.attributes.position.array);
      let lake = 0;
      for (let i = 0; i < p.count; i += 3) {
        const v = (k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)];
        const [a, b, c] = [v(0), v(1), v(2)];
        const u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]);
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        assert.ok(Math.hypot(...n) > 1e-6, `${level} s${seed}: degenerada ${i / 3}`);
        const mid = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3);
        const inner = [0, 1, 2].map((k) => aPool.getX(i + k));
        const radial = n[0] * mid[0] + n[2] * mid[2];
        if (inner.every((x) => x === 1)) {
          lake++;
          assert.ok(n[1] > 0, 'lago hacia arriba');
          assert.ok(Math.abs(a[1] - mouth.y) < 1e-5, 'el lago, a la altura de la boca');
        } else if (inner.some((x) => x === 1)) assert.ok(radial < 0, `${level} s${seed}: la pared del cráter mira hacia dentro`);
        else assert.ok(radial > 0, `${level} s${seed}: la ladera mira hacia fuera`);
      }
      assert.ok(lake > 0);
    }
  }
});

test('volcán de fondo: medidas de siempre, brecha hacia la pista y lava por debajo de todo el borde, en todas las calidades', () => {
  const { height, base } = BACK_VOLCANO_SIZE;
  assert.ok(Math.abs(Math.sin(BACK_VOLCANO_BREACH) - 1) < 1e-9, 'la brecha mira a +z');
  for (const level of LEVELS) {
    for (const seed of SEEDS) {
      const { group, mouth } = volcano(level, seed);
      const { position: p, aPool } = group.children[0].geometry.attributes;
      let top = -Infinity, wide = 0, rimLow = Infinity, rimAngle = 0;
      for (let i = 0; i < p.count; i++) {
        const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
        top = Math.max(top, y);
        wide = Math.max(wide, Math.hypot(x, z));
        // borde: los vértices que no son del lago en las caras de la pared de dentro (las que tocan los dos)
        const face = i - (i % 3);
        const wall = [0, 1, 2].some((k) => aPool.getX(face + k) === 1);
        if (wall && aPool.getX(i) === 0 && y < rimLow) {
          rimLow = y;
          rimAngle = Math.atan2(z, x);
        }
      }
      assert.ok(top > height - 0.5 && top < height + 1, `${level} s${seed}: alto ${top.toFixed(1)}`);
      assert.ok(wide > base * 0.9 && wide < base * 1.3, `${level} s${seed}: ancho ${wide.toFixed(1)}`);
      assert.ok(Math.abs(rimAngle - BACK_VOLCANO_BREACH) < 0.5, `${level} s${seed}: brecha en ${rimAngle.toFixed(2)}`);
      assert.ok(mouth.y < rimLow - 0.5, `${level} s${seed}: la lava asoma por encima del borde`);
      assert.ok(mouth.radius > 1 && mouth.light > height);
    }
  }
});

// ---------- nieve ----------
test('nieve: menos copos que antes en Bajo y Medio, los mismos en Alto, 1 llamada y una tirada', () => {
  for (const id of withPart('snow')) {
    const style = THEMES[id].decor.snow;
    assert.deepEqual(LEVELS.map((l) => motesCount(style, l)), [510, 558, 600]);
    for (const level of LEVELS) {
      for (const seed of SEEDS.slice(0, 10)) {
        const m = makeMotes({ rng: seededRng(seed), level, style });
        const [points] = m.group.children;
        assert.equal(m.group.children.length, 1);
        assert.equal(points.name, 'motes-snow');
        assert.equal(points.material.defines.KIND, 4);
        assert.equal(points.geometry.attributes.position.count, motesCount(style, level));
        finite(m.group);
        const { position, aMove } = points.geometry.attributes;
        for (let i = 0; i < position.count; i++) {
          assert.ok(position.getY(i) >= 0 && position.getY(i) <= MOTES_BOX.height);
          assert.ok(aMove.getY(i) < 0, 'cae');
          for (const v of [aMove.getY(i), aMove.getZ(i), aMove.getW(i)]) assert.ok(Number.isInteger(v) && v !== 0);
        }
      }
      assert.equal(counted(2, (rng) => makeMotes({ rng, level, style })), 1);
    }
  }
});

test('nieve: la CPU no mueve los copos (solo cambia uTime) y las ráfagas dan vueltas enteras', () => {
  const m = makeMotes({ rng: seededRng(1), level: 'low', style: THEMES.snow.decor.snow });
  const [points] = m.group.children, p = points.geometry.attributes.position, before = p.array.slice(), version = p.version;
  m.update(MOTES_WRAP * 3 + 4);
  assert.deepEqual(p.array, before);
  assert.equal(p.version, version);
  assert.ok(Math.abs(points.material.uniforms.uTime.value - 4) < 1e-6);
  const laps = [...points.material.vertexShader.matchAll(/fract\(u \* ([\d.]+)\)/g)].map((x) => Number(x[1]));
  assert.ok(laps.length >= 2 && laps.every(Number.isInteger), laps.join());
});

// ---------- halo del hoyo ----------
test('halo del hoyo: presupuesto por debajo del de antes (48), 1 llamada, no tapa y cabe sobre el hoyo', () => {
  assert.deepEqual(CUP_HALO_BUDGET, { low: 24, medium: 32, high: 40 });
  for (const id of withPart('cupHalo')) {
    const style = THEMES[id].decor.cupHalo;
    assert.ok(style.strength > 0 && style.strength <= CUP_HALO_MAX_STRENGTH);
    for (const level of [...LEVELS, 0, 1, 2]) {
      const { group } = makeCupHalo({ level, style });
      const [mesh] = group.children;
      const name = LEVELS.includes(level) ? level : LEVELS[level];
      assert.equal(group.children.length, CUP_HALO_CALLS);
      assert.equal(triCount(mesh.geometry), CUP_HALO_BUDGET[name]);
      assert.ok(mesh.material.transparent && !mesh.material.depthWrite && mesh.material.forceSinglePass);
      finite(group);
      mesh.geometry.computeBoundingBox();
      const { min, max } = mesh.geometry.boundingBox;
      assert.ok(Math.abs(min.y) < 1e-6 && Math.abs(max.y - style.height) < 1e-6 && style.height <= 1.2);
      assert.ok(max.x <= CUP_R * 1.5 + 1e-6);
    }
  }
  const tooStrong = makeCupHalo({ level: 'low', style: { ...THEMES.volcano.decor.cupHalo, strength: 5 } });
  assert.equal(tooStrong.group.children[0].material.uniforms.uStrength.value, CUP_HALO_MAX_STRENGTH);
});

test('halo del hoyo: sin costura ni saltos (vueltas enteras alrededor y en el tiempo)', () => {
  const h = makeCupHalo({ level: 'low', style: THEMES.caldera.decor.cupHalo });
  const { material } = h.group.children[0];
  const around = [...material.fragmentShader.matchAll(/turn \* ([\d.]+)/g)].map((x) => Number(x[1]));
  const time = [...material.fragmentShader.matchAll(/\bw \* ([\d.]+)/g)].map((x) => Number(x[1]));
  const sparks = [...material.fragmentShader.matchAll(/spark\([\d.]+, ([\d.]+),/g)].map((x) => Number(x[1]));
  for (const list of [around, time, sparks]) assert.ok(list.length >= 2 && list.every(Number.isInteger), list.join());
  h.update(120 * 70 + 1.25);
  assert.ok(Math.abs(material.uniforms.uTime.value - 1.25) < 1e-6);
});

// ---------- laboratorio ----------
test('laboratorio: volcán, nieve y halo, con antes y después solo en sus temas, mismas luces y sin costar más', () => {
  const cost = (root) => {
    const c = { tris: 0, points: 0, calls: 0 };
    root.traverse((o) => {
      if (o.isMesh) c.tris += triCount(o.geometry);
      if (o.isPoints) c.points += o.geometry.attributes.position.count;
      if (o.isMesh || o.isPoints || o.isSprite) c.calls++;
    });
    return c;
  };
  const lights = (root) => {
    const out = [];
    root.traverse((o) => o.isPointLight && out.push([o.color.getHex(), o.intensity, ...o.position.toArray()]));
    return out;
  };
  for (const [id, part] of Object.entries({ 'back-volcano': 'backVolcano', snowfall: 'snow', 'cup-halo': 'cupHalo' })) {
    const asset = getAsset(id);
    for (const [themeId, sceneTheme] of Object.entries(THEMES)) {
      for (const level of LEVELS) {
        const preset = { level, ...qualityPreset(level), sceneTheme };
        const sides = [asset.makeOld(seededRng(1), preset), asset.makeNew(seededRng(1), preset)];
        for (const s of sides) assert.equal(!!s, !!sceneTheme.decor?.[part], `${id} ${themeId}`);
        if (!sides[0]) continue;
        sides.forEach((s) => s.userData.wall.update(2.5, 0.016));
        const [before, after] = sides.map((s) => cost(s.userData.lab.measure));
        assert.ok(after.tris <= before.tris && after.calls <= before.calls, `${id} ${level}: ${JSON.stringify({ before, after })}`);
        if (id === 'snowfall') assert.ok(after.points <= before.points);
        assert.deepEqual(lights(sides[0]), lights(sides[1]));
      }
    }
  }
});
