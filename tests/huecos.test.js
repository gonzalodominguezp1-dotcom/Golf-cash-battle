import { test } from 'node:test';
import assert from 'node:assert/strict';

// Huecos de la pista por tema (2026-12-02, solo laboratorio): huecos.js frente a buildPits (copia en huecosPatch.js).
const ctx2d = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx2d()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d() }) };

const THREE = await import('three');
const { makePit, pitEdges, pitStyleOf, PIT_FICHAS, PIT_BUDGET_PER_M, PIT_CALLS, RIM_MAX_Y, RIM_Y } = await import('../src/game/render/assets/huecos.js');
const { oldPits, pitRect, PLATFORM_DEPTH } = await import('../src/lab/assets/huecosPatch.js');
const { COURSES, TIEBREAK_COURSE } = await import('../src/game/courses.js');
const { THEMES } = await import('../src/game/themes.js');
const { getAsset, seededRng } = await import('../src/lab/assetRegistry.js');
await import('../src/lab/assets/huecosEjemplos.js');

const LEVELS = ['low', 'medium', 'high'];
const SEEDS = Array.from({ length: 30 }, (_, i) => 1 + i * 7919);
const DEPTH = PLATFORM_DEPTH - 0.2;
const ALL = [...COURSES, TIEBREAK_COURSE];
// (los `open` de Islas en las Nubes dan al vacío del modelo: el motor no les dibuja pozo)
/** Los huecos reales: hoyo, polígono físico, rectángulo del recorte, bordes con remate y ficha. */
const PITS = ALL.flatMap((c) => (c.pits ?? []).filter((p) => !p.hidden && !p.open).map((p, i) => {
  const rect = pitRect(c, p);
  return { course: c, poly: p.poly, rect, edges: { ...pitEdges(c.outline, rect), ...p.edges }, style: pitStyleOf(THEMES[c.theme]), name: `${c.name} #${i}` };
}));
const build = (p, level) => makePit(p.rect, { level, style: p.style, depth: DEPTH, edges: p.edges });
const perimeter = (r) => 2 * (r.x1 - r.x0 + (r.z1 - r.z0));

/** Llamadas de dibujo: una por malla, o una por grupo con material visible si lleva varios. */
function cost(root) {
  const c = { tris: 0, calls: 0 };
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry, all = (g.index?.count ?? g.attributes.position.count) / 3;
    if (Array.isArray(o.material)) {
      for (const gr of g.groups) if (o.material[gr.materialIndex]?.visible !== false) (c.calls++, (c.tris += gr.count / 3));
    } else if (o.material.visible !== false) (c.calls++, (c.tris += all));
  });
  return c;
}
function worldVerts(mesh) {
  mesh.updateWorldMatrix(true, false);
  const p = mesh.geometry.attributes.position, v = new THREE.Vector3(), out = [];
  for (let i = 0; i < p.count; i++) out.push(v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).toArray());
  return out;
}
function insidePoly(poly, x, z) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
/** Estrictamente dentro: a más de 1 mm de cada borde. */
const deepInside = (poly, x, z) => [[0, 0], [1e-3, 0], [-1e-3, 0], [0, 1e-3], [0, -1e-3]].every(([dx, dz]) => insidePoly(poly, x + dx, z + dz));
function faceNormal(p, i) {
  const v = (k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)];
  const [a, b, c] = [v(0), v(1), v(2)];
  const u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]);
  return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
}

test('hay 9 huecos reales (El Abismo ×2, El Glaciar ×1, El Santuario Celestial ×1, La Estación Orbital ×2, La Galaxia Arcoíris ×3) y todos tienen ficha', () => {
  assert.deepEqual(PITS.map((p) => p.course.theme), ['volcano', 'volcano', 'glacier', 'heaven', 'space', 'space', 'prisma', 'prisma', 'prisma']);
  for (const p of PITS) assert.ok(p.style, p.name);
});

test('ficha: solo volcano, glacier, heaven, space y prisma, completas y sin objetos compartidos', () => {
  assert.deepEqual(Object.keys(PIT_FICHAS).sort(), ['glacier', 'heaven', 'prisma', 'space', 'volcano']);
  const keys = (o) => Object.keys(o).sort().join(',');
  assert.equal(keys(PIT_FICHAS.volcano), keys(PIT_FICHAS.glacier));
  const seen = new Set();
  const walk = (o, id) => {
    if (!o || typeof o !== 'object') return;
    assert.ok(!seen.has(o), `objeto compartido en ${id}`);
    seen.add(o);
    for (const v of Object.values(o)) walk(v, id);
  };
  for (const [id, f] of Object.entries(PIT_FICHAS)) walk(f, id);
  for (const [id, t] of Object.entries(THEMES)) if (!PIT_FICHAS[id]) assert.equal(pitStyleOf(t), null, id);
});

test('bordes con remate: la regla de buildPits (mismas franjas que antes)', () => {
  // La Galaxia Arcoíris es la primera pista con forma cuyos huecos llegan a un borde de dentro del recuadro: el antes
  // (solo el recuadro) le pondría remate fuera de la pista. Sus bordes se miran abajo
  for (const p of PITS.filter((q) => q.course.theme !== 'prisma')) {
    const g = new THREE.Group();
    oldPits(g, p.course, [p.rect], THEMES[p.course.theme]);
    const strips = g.children.filter((o) => o.material?.map && !Array.isArray(o.material)).length;
    assert.equal(Object.values(p.edges).filter(Boolean).length, strips, p.name);
  }
  // El Abismo: solo los dos lados largos; El Glaciar: los dos largos y el del puente (x1)
  assert.deepEqual(PITS[0].edges, { z0: true, z1: true, x0: false, x1: false });
  assert.deepEqual(PITS[2].edges, { z0: true, z1: true, x0: false, x1: true });
  // La Galaxia Arcoíris: la bahía del salto, con remate solo en sus dos cantos; el rayo rojo sin barandilla, sin remate
  // por el lado que da al vacío de fuera de la pista
  const rb = PITS.filter((q) => q.course.theme === 'prisma');
  assert.deepEqual(rb.map((q) => q.edges), [{ z0: false, z1: false, x0: true, x1: true }, { z0: true, z1: false, x0: true, x1: true }, { z0: false, z1: true, x0: true, x1: true }]);
});

test('coste: 1 llamada y dentro del presupuesto en las tres calidades; antes, 7-8 llamadas', () => {
  const rows = [];
  for (const p of PITS) {
    const g = new THREE.Group();
    oldPits(g, p.course, [p.rect], THEMES[p.course.theme]);
    const before = cost(g);
    assert.ok(before.calls >= 7, `${p.name}: antes ${before.calls}`);
    const row = { hueco: p.name, antes: `${before.tris} tri / ${before.calls}` };
    for (const lv of LEVELS) {
      const { group } = build(p, lv);
      const c = cost(group);
      assert.equal(c.calls, PIT_CALLS, `${p.name} ${lv}`);
      assert.ok(c.tris <= PIT_BUDGET_PER_M[lv] * perimeter(p.rect), `${p.name} ${lv}: ${c.tris} tri (${(c.tris / perimeter(p.rect)).toFixed(1)} por m)`);
      row[lv] = `${c.tris} tri / ${c.calls}`;
    }
    rows.push(row);
  }
  console.table(rows);
  // la calidad sube los triángulos
  for (const p of PITS) {
    const t = LEVELS.map((lv) => cost(build(p, lv).group).tris);
    assert.ok(t[0] < t[1] && t[1] < t[2], `${p.name}: ${t}`);
  }
});

test('superficie: finita, sin caras degeneradas y con la normal del lado de cada cara', () => {
  for (const p of PITS) for (const lv of LEVELS) {
    const { mesh } = build(p, lv), g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal;
    for (const [k, at] of Object.entries(g.attributes)) assert.ok(at.array.every(Number.isFinite), `${p.name} ${lv}: ${k}`);
    for (let i = 0; i < pos.count; i += 3) {
      const f = faceNormal(pos, i);
      assert.ok(Math.hypot(...f) > 1e-9, `${p.name} ${lv}: cara degenerada ${i / 3}`);
      const s = [0, 1, 2].reduce((t, k) => t + f[0] * nor.getX(i + k) + f[1] * nor.getY(i + k) + f[2] * nor.getZ(i + k), 0);
      assert.ok(s > 0, `${p.name} ${lv}: normal del revés ${i / 3}`);
    }
  }
});

test('normales: paredes y vetas hacia dentro del hueco; pestaña, fondo y remate hacia arriba', () => {
  for (const p of PITS) for (const lv of LEVELS) {
    const { mesh } = build(p, lv), pos = mesh.geometry.attributes.position, nor = mesh.geometry.attributes.normal;
    const { parts } = mesh.userData;
    const each = (name, fn) => {
      const [start, n] = parts[name];
      for (let t = start; t < start + n; t++) fn(t * 3);
    };
    for (const name of ['walls', 'veins']) each(name, (i) => {
      const n = [nor.getX(i), nor.getY(i), nor.getZ(i)];
      const c = [0, 1, 2].map((k) => (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3 * (k === 0) + (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3 * (k === 2));
      assert.ok(Math.abs(n[1]) < 1e-6, `${p.name} ${lv} ${name}: pared inclinada`);
      assert.ok(-(n[0] * c[0] + n[2] * c[2]) > 0, `${p.name} ${lv} ${name}: mira hacia fuera`);
    });
    for (const name of ['flange', 'floor', 'rim']) each(name, (i) => assert.ok(nor.getY(i) > 0.999, `${p.name} ${lv} ${name}`));
    // space y prisma: sin fondo (floor.open), por el hueco se ve el espacio del modelo de Blender
    assert.ok(parts.walls[1] > 0 && parts.floor[1] === (['space', 'prisma'].includes(p.course.theme) ? 0 : 2) && parts.flange[1] === 8, `${p.name} ${lv}`);
    // heaven: sin vetas en calidad baja (el vacío es largo y el presupuesto de triángulos no da para ellas)
    if (p.course.theme === 'heaven' && lv === 'low') assert.ok(parts.veins[1] === 0 && parts.icicles[1] === 0);
    else if (['volcano', 'heaven', 'space', 'prisma'].includes(p.course.theme)) assert.ok(parts.veins[1] > 0 && parts.icicles[1] === 0);
    else assert.ok(parts.icicles[1] > 0 && parts.veins[1] === 0);
  }
});

test('choques: nada sobre y = 0 dentro del hueco físico; el remate no pasa de 1 cm ni sale de la pista', () => {
  for (const p of PITS) for (const lv of LEVELS) {
    const { mesh } = build(p, lv);
    const xs = p.course.outline.map((q) => q[0]), zs = p.course.outline.map((q) => q[1]);
    let top = -Infinity;
    for (const [x, y, z] of worldVerts(mesh)) {
      top = Math.max(top, y);
      if (deepInside(p.poly, x, z)) assert.ok(y <= 0, `${p.name} ${lv}: (${x}, ${y}, ${z}) sobresale dentro del hueco`);
      assert.ok(x >= Math.min(...xs) && x <= Math.max(...xs) && z >= Math.min(...zs) && z <= Math.max(...zs), `${p.name} ${lv}: fuera de la pista`);
      assert.ok(y >= -DEPTH - 1e-6, `${p.name} ${lv}: por debajo del fondo`);
    }
    assert.ok(Math.abs(top - RIM_Y) < 1e-6, `${p.name} ${lv}: ${top}`);
    assert.ok(top <= RIM_MAX_Y);
    // el remate queda fuera del hueco físico (y por encima del suelo, para no parpadear con él)
    const [start, n] = mesh.userData.parts.rim, wv = worldVerts(mesh);
    for (let k = start * 3; k < (start + n) * 3; k++) assert.ok(!deepInside(p.poly, wv[k][0], wv[k][2]), `${p.name} ${lv}: remate dentro`);
  }
});

test('las paredes tapan el recorte: llegan del borde al fondo y la pestaña cierra la rendija', () => {
  for (const p of PITS) for (const lv of LEVELS) {
    const { mesh } = build(p, lv);
    const [start, n] = mesh.userData.parts.walls, wv = worldVerts(mesh).slice(start * 3, (start + n) * 3);
    const ys = wv.map((v) => v[1]);
    assert.ok(Math.max(...ys) > -0.005 && Math.min(...ys) <= -DEPTH + 1e-6, `${p.name} ${lv}`);
    const [fs, fn] = mesh.userData.parts.flange, fv = worldVerts(mesh).slice(fs * 3, (fs + fn) * 3);
    const fx = fv.map((v) => v[0]), fz = fv.map((v) => v[2]);
    assert.ok(Math.abs(Math.min(...fx) - p.rect.x0) < 1e-5 && Math.abs(Math.max(...fx) - p.rect.x1) < 1e-5);
    assert.ok(Math.abs(Math.min(...fz) - p.rect.z0) < 1e-5 && Math.abs(Math.max(...fz) - p.rect.z1) < 1e-5);
  }
});

test('determinismo: igual en cada construcción, aunque Math.random cambie (three solo lo usa para los uuid)', () => {
  const random = Math.random;
  let k = 0;
  Math.random = () => (k = (k * 9301 + 49297) % 233280) / 233280;
  try {
    for (const p of PITS) for (const lv of LEVELS) {
      const a = build(p, lv).mesh.geometry.attributes, b = build(p, lv).mesh.geometry.attributes;
      for (const k of Object.keys(a)) assert.deepEqual(Array.from(a[k].array), Array.from(b[k].array), `${p.name} ${lv} ${k}`);
    }
  } finally {
    Math.random = random;
  }
});

test('laboratorio: 30 semillas, 0 tiradas del rng y la misma geometría con cualquier semilla', () => {
  const asset = getAsset('track-pit');
  assert.ok(asset);
  for (const lv of LEVELS) for (const id of ['volcano', 'glacier', 'heaven', 'space', 'prisma']) {
    let ref = null;
    for (const seed of SEEDS) {
      let draws = 0;
      const base = seededRng(seed), rng = () => (draws++, base());
      const root = asset.makeNew(rng, { level: lv, sceneTheme: THEMES[id] });
      assert.equal(draws, 0, `${id} ${lv}: tiradas`);
      const arr = Array.from(root.userData.lab.measure.children[0].geometry.attributes.position.array);
      if (ref) assert.deepEqual(arr, ref);
      else ref = arr;
      const old = asset.makeOld(rng, { level: lv, sceneTheme: THEMES[id] });
      assert.equal(draws, 0, `${id} ${lv}: tiradas del antes`);
      assert.ok(old.userData.lab.noGround && root.userData.lab.noGround);
    }
  }
  for (const id of Object.keys(THEMES)) if (!['volcano', 'glacier', 'heaven', 'space', 'prisma'].includes(id)) {
    assert.equal(asset.makeNew(seededRng(1), { level: 'medium', sceneTheme: THEMES[id] }), null, id);
    assert.equal(asset.makeOld(seededRng(1), { level: 'medium', sceneTheme: THEMES[id] }), null, id);
  }
});

test('latido: update no deja NaN y el brillo se queda dentro de su margen', () => {
  for (const p of PITS) {
    const pit = build(p, 'medium');
    const u = pit.mesh.material.userData.uPulse, a = p.style.pulse.amount;
    for (const t of [0, 0.3, 7.1, 119.9, 5000]) {
      pit.update(t);
      assert.ok(Number.isFinite(u.value) && u.value >= 1 - a - 1e-9 && u.value <= 1 + a + 1e-9, `${p.name} t=${t}`);
    }
  }
});
