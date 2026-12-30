import { test } from 'node:test';
import assert from 'node:assert/strict';

// Rampas nuevas (laboratorio, 2026-12-02): solo aspecto. La física (rampHeight) y las luces (F2) no cambian.
const ctx2d = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx2d()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx2d(), addEventListener() {} }) };

const THREE = await import('three');
const { RAMP_CALLS, RAMP_FICHAS, RAMP_KINDS, RAMP_SURF, RAMP_TRIS, makeRamp, rampRotation, rampSize, rampStyleOf } = await import('../src/game/render/assets/rampas.js');
const { rampHeight } = await import('../src/game/physics.js');
const { ANTES: COURSES } = await import('./helpers/catalog.js');
// el laboratorio enseña solo hoyos en juego
const { COURSES: JUEGO } = await import('../src/game/courses.js');
const { THEMES } = await import('../src/game/themes.js');
const { qualityPreset } = await import('../src/game/render/quality.js');
const { getAsset, seededRng } = await import('../src/lab/assetRegistry.js');
const { oldRamp } = await import('../src/lab/assets/rampasPatch.js');
await import('../src/lab/assets/rampasEjemplos.js');

const LEVELS = ['low', 'medium', 'high'];
const SEEDS = Array.from({ length: 30 }, (_, i) => 1 + i * 7919);
const ALL = COURSES;
const WITH_RAMPS = ALL.filter((c) => c.ramps?.length);
const RAMP_THEMES = [...new Set(WITH_RAMPS.map((c) => c.theme))];

const triCount = (g) => (g.index?.count ?? g.attributes.position.count) / 3;
function cost(root) {
  const c = { tris: 0, calls: 0, lights: 0 };
  root.traverse((o) => {
    if (o.isMesh) c.tris += triCount(o.geometry);
    if (o.isMesh || o.isLine || o.isPoints) c.calls++;
    if (o.isLight) c.lights++;
  });
  return c;
}
const rampOf = (course, r, level) => makeRamp(r, { level, style: rampStyleOf(THEMES[course.theme]) });
/** Grupo colocado como en el juego (suelo a 0). */
const placed = (course, r, level) => {
  const ramp = rampOf(course, r, level);
  ramp.group.position.set(r.x, 0, r.z);
  ramp.group.updateMatrixWorld(true);
  return ramp;
};

/** ¿Está p (en local) dentro del sólido de la rampa? Cubierta, losa de grosor slab y apoyo metido inset. */
function insideWedge(p, W, L, h, slab, inset) {
  const [x, y, z] = p;
  if (Math.abs(x) > W / 2 || Math.abs(z) > L / 2 || y < 0) return false;
  const top = (h * (L / 2 - z)) / L;
  if (y > top) return false;
  return Math.abs(x) <= W / 2 - inset || y >= top - slab;
}

test('fichas: cada tema con rampas tiene la suya, completa y sin compartir objetos', () => {
  assert.deepEqual(RAMP_THEMES.sort(), ['barco', 'caldera', 'fortaleza', 'galaxia', 'glacier', 'granCanon', 'heaven', 'jungle', 'mansion', 'meadowDay', 'operacion', 'skyIsles', 'space', 'stadium', 'ventas', 'volcano']);
  const keys = Object.keys(RAMP_FICHAS.caldera).sort();
  for (const id of RAMP_THEMES) {
    const s = RAMP_FICHAS[id];
    assert.ok(s, id);
    assert.deepEqual(Object.keys(s).sort(), keys, `${id}: mismos campos`);
    assert.ok(RAMP_KINDS.includes(s.kind), id);
    assert.equal(rampStyleOf(THEMES[id]), THEMES[id].decor?.ramp ?? s, `${id}: rampStyleOf`);
  }
  const objs = RAMP_THEMES.map((id) => RAMP_FICHAS[id]);
  assert.equal(new Set(objs).size, objs.length);
  assert.equal(rampStyleOf({}), RAMP_FICHAS.volcano, 'tema suelto: la de volcano');
});

test('presupuesto: 16 triángulos y 1 llamada en las tres calidades, sin luces (F2)', () => {
  for (const course of WITH_RAMPS) for (const r of course.ramps) for (const level of LEVELS) {
    const c = cost(rampOf(course, r, level).group);
    assert.equal(c.tris, RAMP_TRIS, `${course.name} ${level}`);
    assert.equal(c.calls, RAMP_CALLS, `${course.name} ${level}`);
    assert.equal(c.lights, 0);
  }
  // antes: 368 triángulos en 4 mallas, en las tres calidades
  const o = cost(oldRamp(WITH_RAMPS[0].ramps[0]).group);
  assert.deepEqual([o.tris, o.calls], [368, 4]);
});

test('superficie: finita, sin caras degeneradas, normales del lado de cada cara y hacia fuera del sólido', () => {
  for (const course of WITH_RAMPS) for (const r of course.ramps) for (const level of LEVELS) {
    const { mesh } = rampOf(course, r, level);
    const s = rampStyleOf(THEMES[course.theme]);
    const { L, W } = rampSize(r);
    const { position: p, normal, aSurf } = mesh.geometry.attributes;
    for (const [k, at] of Object.entries(mesh.geometry.attributes)) assert.ok(at.array.every(Number.isFinite), `${course.name}: ${k}`);
    assert.equal(aSurf.count, p.count);
    for (let i = 0; i < p.count; i += 3) {
      const v = (k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)];
      const [a, b, c] = [v(0), v(1), v(2)];
      const u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]);
      const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      assert.ok(Math.hypot(...f) > 1e-9, `${course.name}: cara degenerada ${i / 3}`);
      const n = [normal.getX(i), normal.getY(i), normal.getZ(i)];
      assert.ok(f[0] * n[0] + f[1] * n[1] + f[2] * n[2] > 0, `${course.name}: normal del revés ${i / 3}`);
      // un milímetro hacia la normal queda fuera; hacia dentro, dentro
      const m = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3);
      const off = (d) => m.map((x, k) => x + n[k] * d);
      assert.ok(!insideWedge(off(0.001), W, L, r.h, s.slab, s.inset), `${course.name}: cara ${i / 3} no mira fuera`);
      assert.ok(insideWedge(off(-0.001), W, L, r.h, s.slab, s.inset), `${course.name}: cara ${i / 3} sin sólido detrás`);
    }
  }
});

test('cubierta = cuña física: desde arriba, lo primero que se toca está a la altura de rampHeight (±2 mm)', () => {
  const ray = new THREE.Raycaster();
  for (const course of WITH_RAMPS) for (const r of course.ramps) {
    const { mesh } = placed(course, r, 'high');
    const one = { ramps: [r] };
    let n = 0;
    for (let i = 1; i < 20; i++) for (let j = 1; j < 20; j++) {
      // de borde a borde, dejando 1 cm (la física usa < en el rectángulo)
      const x = r.x - r.w / 2 + 0.01 + ((r.w - 0.02) * i) / 20, z = r.z - r.d / 2 + 0.01 + ((r.d - 0.02) * j) / 20;
      ray.set(new THREE.Vector3(x, 5, z), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObject(mesh)[0];
      assert.ok(hit, `${course.name}: sin cubierta en ${x}, ${z}`);
      const want = rampHeight(one, x, z);
      assert.ok(Math.abs(hit.point.y - want) < 0.002, `${course.name}: cubierta a ${hit.point.y.toFixed(4)} y física a ${want.toFixed(4)}`);
      n++;
    }
    assert.equal(n, 361);
  }
});

test('nada sale del rectángulo w × d ni sube por encima de la cubierta', () => {
  const v = new THREE.Vector3();
  for (const course of WITH_RAMPS) for (const r of course.ramps) {
    const { mesh } = placed(course, r, 'medium');
    const p = mesh.geometry.attributes.position;
    const one = { ramps: [r] };
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
      assert.ok(Math.abs(v.x - r.x) <= r.w / 2 + 1e-6 && Math.abs(v.z - r.z) <= r.d / 2 + 1e-6, `${course.name}: vértice fuera`);
      assert.ok(v.y >= -1e-6, `${course.name}: bajo el suelo`);
      // dentro del rectángulo (por dentro de 1 mm) ningún vértice pasa de la altura física
      const ix = Math.abs(v.x - r.x) < r.w / 2 - 0.001, iz = Math.abs(v.z - r.z) < r.d / 2 - 0.001;
      if (ix && iz) assert.ok(v.y <= rampHeight(one, v.x, v.z) + 1e-4, `${course.name}: vértice por encima`);
    }
  }
});

test('giro y labio: el labio (lo más alto) queda en la dirección del impulso, como antes', () => {
  for (const course of WITH_RAMPS) for (const r of course.ramps) {
    const { group } = placed(course, r, 'low');
    const neu = new THREE.Box3().setFromObject(group);
    const o = oldRamp(r).group;
    o.updateMatrixWorld(true);
    const old = new THREE.Box3().setFromObject(o);
    assert.equal(group.rotation.y, o.rotation.y);
    assert.equal(group.rotation.y, rampRotation(r));
    // misma huella que el cuerpo de antes (los remaches de antes sobresalían unos milímetros)
    for (const k of ['x', 'z']) {
      assert.ok(Math.abs(neu.min[k] - (r[k] - (k === 'x' ? r.w : r.d) / 2)) < 1e-6);
      assert.ok(Math.abs(neu.max[k] - (r[k] + (k === 'x' ? r.w : r.d) / 2)) < 1e-6);
    }
    assert.ok(Math.abs(neu.max.y - r.h) < 1e-6);
    assert.ok(old.max.y > r.h, 'antes los remaches pasaban de la cubierta');
  }
});

test('superficies: cada tipo aparece y la cubierta son 2 triángulos', () => {
  const { mesh } = rampOf(WITH_RAMPS[0], WITH_RAMPS[0].ramps[0], 'medium');
  const s = Array.from(mesh.geometry.attributes.aSurf.array);
  const per = (id) => s.filter((x) => x === id).length / 3;
  assert.equal(per(RAMP_SURF.deck), 2);
  assert.equal(per(RAMP_SURF.edge), 4);
  assert.equal(per(RAMP_SURF.under), 4);
  assert.equal(per(RAMP_SURF.support), 2);
  assert.equal(per(RAMP_SURF.lip), 2);
  assert.equal(per(RAMP_SURF.lipLow), 2);
});

test('sombreador: los puntos de enganche existen y cada tipo y calidad tiene su programa', () => {
  const keys = new Set();
  for (const id of RAMP_THEMES) for (const level of LEVELS) {
    const { mesh } = makeRamp(WITH_RAMPS[0].ramps[0], { level, style: RAMP_FICHAS[id] });
    const mat = mesh.material;
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    mat.onBeforeCompile(sh);
    assert.match(sh.vertexShader, /vLoc = position/);
    assert.match(sh.fragmentShader, /totalEmissiveRadiance \+= glow/);
    assert.match(sh.fragmentShader, /diffuseColor\.rgb = col/);
    assert.ok(sh.uniforms.uTime && sh.uniforms.uRamp);
    assert.equal(mat.defines.RAMP_Q, { low: 0, medium: 1, high: 2 }[level]);
    keys.add(mat.customProgramCacheKey());
  }
  // basalto (caldera y volcano), madera, hielo, estadio, tablones (granCanon) y el puente de la mansión, por 3 calidades
  assert.equal(keys.size, 18);
});

test('update(t) solo mueve el tiempo del sombreador', () => {
  const ramp = rampOf(WITH_RAMPS[0], WITH_RAMPS[0].ramps[0], 'high');
  const before = Array.from(ramp.mesh.geometry.attributes.position.array);
  ramp.update(3.5);
  assert.equal(ramp.mesh.material.userData.uniforms.uTime.value, 3.5);
  assert.deepEqual(Array.from(ramp.mesh.geometry.attributes.position.array), before);
});

test('laboratorio: 30 semillas, determinista, sin tiradas de rng, solo en los temas con rampas', () => {
  const asset = getAsset('track-ramp');
  assert.ok(asset);
  for (const [id, theme] of Object.entries(THEMES)) {
    for (const level of LEVELS) {
      const preset = { level, ...qualityPreset(level), sceneTheme: theme };
      const has = JUEGO.some((c) => c.theme === id && c.ramps?.length);
      let first = null;
      for (const seed of SEEDS) {
        let draws = 0;
        const base = seededRng(seed);
        const rng = () => (draws++, base());
        const neu = asset.makeNew(rng, preset);
        const old = asset.makeOld(rng, preset);
        assert.equal(!!neu, has, `${id}: nuevo`);
        assert.equal(!!old, has, `${id}: antes`);
        assert.equal(draws, 0, `${id}: tiradas`);
        if (!has) break;
        const m = neu.userData.lab.measure;
        assert.deepEqual([cost(m).tris, cost(m).calls], [RAMP_TRIS, RAMP_CALLS]);
        const pos = [];
        m.traverse((o) => o.isMesh && pos.push(...o.geometry.attributes.position.array));
        if (first) assert.deepEqual(pos, first, `${id}: determinista`);
        else first = pos;
        // mismas luces en los dos lados (ninguna)
        assert.equal(cost(neu).lights, cost(old).lights);
        neu.userData.wall.update(1.2);
        old.userData.wall.update(1.2);
      }
    }
  }
});

test('ninguna definición del sombreador vale false: three no la escribe y la rampa no se pinta', async () => {
  const { makeRamp, RAMP_KINDS, RAMP_FICHAS } = await import('../src/game/render/assets/rampas.js');
  for (const kind of RAMP_KINDS) {
    const style = { ...Object.values(RAMP_FICHAS)[0], kind };
    for (const level of ['low', 'medium', 'high']) {
      const ramp = makeRamp({ x: 0, z: 0, w: 2, d: 3, h: 0.5, dir: [0, -1] }, { level, style });
      ramp.group.traverse((o) => {
        for (const [name, v] of Object.entries(o.material?.defines ?? {})) assert.notEqual(v, false, `${kind}/${level}: ${name}`);
      });
    }
  }
});
