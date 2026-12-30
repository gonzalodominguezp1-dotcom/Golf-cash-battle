import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installCanvasStub } from './helpers/canvasStub.js';

// Piezas de La Plaza de Las Ventas: toros, banderillas, muleta, capotes, barro y bolardos (AC3 a AC6 de la spec).
installCanvasStub();
const THREE = await import('three');
const { BALL_R, windmillBlocks } = await import('../src/game/physics.js');
const V = await import('../src/game/render/assets/ventasPiezas.js');
const O = await import('../src/game/render/assets/obstaculos.js');
const { makeWindmill } = await import('../src/game/render/assets/molinos.js');
const { makeBoost } = await import('../src/game/render/assets/aceleradores.js');
const { makeBunker } = await import('../src/game/render/assets/bunkeres.js');
const { getAssets, seededRng } = await import('../src/lab/assetRegistry.js');
await import('../src/lab/assets/ventasEjemplos.js');

const PLAN = JSON.parse(readFileSync(new URL('../01-TOOLS/blender/ventas/trazado.json', import.meta.url), 'utf8'));
const LEVELS = ['low', 'medium', 'high'];
const style = V.VENTAS.obstacles;
const names = (root) => { const out = []; root.traverse((o) => o.isMesh && out.push(o.name)); return out; };
const tris = (root) => {
  let n = 0;
  root.traverse((o) => { if (o.isMesh) n += ((o.geometry.index ?? o.geometry.attributes.position).count / 3) * (o.isInstancedMesh ? o.count : 1); });
  return n;
};
/** Triángulos en el espacio de `root`: [[a, b, c], ...] con cada punto [x, y, z]. */
function triangles(root, only = () => true) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), M = new THREE.Matrix4(), v = new THREE.Vector3(), out = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.visible || !only(o)) return;
    const p = o.geometry.attributes.position, idx = o.geometry.index?.array ?? Array.from({ length: p.count }, (_, i) => i);
    for (let k = 0; k < (o.isInstancedMesh ? o.count : 1); k++) {
      M.identity();
      if (o.isInstancedMesh) o.getMatrixAt(k, M);
      M.premultiply(o.matrixWorld).premultiply(inv);
      const pts = Array.from({ length: p.count }, (_, i) => v.fromBufferAttribute(p, i).applyMatrix4(M).toArray());
      for (let i = 0; i < idx.length; i += 3) out.push([pts[idx[i]], pts[idx[i + 1]], pts[idx[i + 2]]]);
    }
  });
  return out;
}
/** Puntos de la superficie por debajo de `top`: los vértices y los cortes de cada arista con ese plano. */
function below(list, top) {
  const out = [];
  for (const t of list) for (let i = 0; i < 3; i++) {
    const a = t[i], b = t[(i + 1) % 3];
    if (a[1] < top) out.push(a);
    if (a[1] < top !== b[1] < top) { const k = (top - a[1]) / (b[1] - a[1]); out.push(a.map((x, j) => x + (b[j] - x) * k)); }
  }
  return out;
}
/** Corte con y = h, en puntos cada 1 cm. */
function slice(list, h) {
  const out = [];
  for (const t of list) {
    const cut = below([t], h).filter((p) => Math.abs(p[1] - h) < 1e-9);
    if (cut.length < 2) continue;
    const [a, b] = cut, n = Math.ceil(Math.hypot(a[0] - b[0], a[2] - b[2]) / 0.01) + 1;
    for (let k = 0; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[2] + ((b[2] - a[2]) * k) / n]);
  }
  return out;
}
/**
 * Lo más que la bola parece rebotar en el aire: la acerca de frente a cada lado de la caja y mide cuánto le falta para tocar
 * la malla cuando la física ya la ha parado. Devuelve [el peor de todo el contorno, el peor de los costados largos sin contar
 * los 8 cm de cada esquina].
 */
function airGap(list, w, d) {
  const cuts = [0.05, 0.09, 0.13, 0.17, 0.21].map((h) => [Math.sqrt(BALL_R ** 2 - (h - BALL_R) ** 2), slice(list, h)]);
  let worst = 0, flank = 0;
  for (const [ax, sg] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
    const half = (ax ? d : w) / 2, wide = (ax ? w : d) / 2;
    for (let k = -20; k <= 20; k++) {
      const s = (k / 20) * (wide - 0.01);
      let touch = -9;
      for (const [rho, pts] of cuts) for (const p of pts) { const off = p[1 - ax] - s; if (Math.abs(off) < rho) touch = Math.max(touch, sg * p[ax] + Math.sqrt(rho * rho - off * off)); }
      const gap = half + BALL_R - touch;
      worst = Math.max(worst, gap);
      if (wide > half && Math.abs(s) < wide - 0.08) flank = Math.max(flank, gap);
    }
  }
  return [worst, flank];
}
const finite = (root, what) => root.traverse((o) => {
  if (!o.isMesh) return;
  for (const [k, a] of Object.entries(o.geometry.attributes)) assert.ok(a.array.every(Number.isFinite), `${what} ${o.name}: ${k}`);
  if (o.geometry.index) assert.ok(Math.max(...o.geometry.index.array) < o.geometry.attributes.position.count, `${what} ${o.name}: índice`);
});

// ---------- AC3: toros ----------
test('AC3 toros: todos con una cabeza (dos cuernos) y una cola en el otro extremo', () => {
  assert.equal(PLAN.movers.length, 3);
  for (const level of LEVELS) PLAN.movers.forEach((m, index) => {
    const g = O.makeMover({ ...m, style, index, level }), long = m.axis === 'x' ? 0 : 2;
    assert.equal(names(g).filter((n) => n === 'toro-cola').length, 1);
    const tips = below(triangles(g, (o) => o.name === 'toro-cuernos'), 9).filter((p) => p[1] > 1.1 && Math.abs(p[long]) > 0.88), tail = below(triangles(g, (o) => o.name === 'toro-cola'), 9);
    assert.equal(new Set(tips.map((p) => Math.sign(p[long]))).size, 1, `${level} #${index}: cuernos en un solo extremo`);
    assert.equal(new Set(tips.map((p) => Math.sign(p[2 - long]))).size, 2, 'un cuerno a cada lado');
    assert.ok(tail.every((p) => Math.sign(p[long]) === -Math.sign(tips[0][long])), 'la cola, detrás');
  });
});

test('AC3 toros: a la altura de la bola nada sale de la caja mientras corre, y la caja no pasa de 14 cm de sus pezuñas', () => {
  for (const level of LEVELS) PLAN.movers.forEach((m, index) => {
    const g = O.makeMover({ ...m, style, index, level }), what = `${level} #${index}`, feet = new THREE.Box3();
    for (let k = 0; k < 24; k++) {
      const t = k * 0.31, { turns } = V.toroRun(m, t);
      g.position[m.axis] = m.range * Math.sin(t * m.speed + m.phase);
      g.userData.update(t, m);
      const list = triangles(g), box = new THREE.Box3().setFromPoints(list.flat().map((p) => new THREE.Vector3(...p)));
      assert.ok(box.min.y > -0.03 && box.max.y <= O.moverTop(style) && box.max.y > 1.1, `${what}: de ${box.min.y} a ${box.max.y}`);
      if (Math.abs(turns - Math.round(turns)) > 1e-6) continue; // dándose la vuelta
      const low = below(list, V.TORO_LOW);
      for (const [x, y, z] of low) assert.ok(Math.abs(x) <= m.w / 2 + 1e-4 && Math.abs(z) <= m.d / 2 + 1e-4, `${what} t=${t}: (${x.toFixed(3)}, ${y.toFixed(3)}, ${z.toFixed(3)})`);
      feet.expandByPoint(new THREE.Vector3(...[0, 1, 2].map((q) => Math.max(...low.map((p) => p[q])))));
      feet.expandByPoint(new THREE.Vector3(...[0, 1, 2].map((q) => Math.min(...low.map((p) => p[q])))));
    }
    for (const [ax, half] of [['x', m.w / 2], ['z', m.d / 2]]) assert.ok(half - feet.max[ax] < 0.14 && half + feet.min[ax] < 0.14, `${what}: aire en ${ax}`);
  });
});

test('toros: van siempre de frente y se dan la vuelta en los extremos, sin saltos', () => {
  for (const m of PLAN.movers) {
    let was = V.toroRun(m, 0);
    for (let t = 1 / 60; t < 20; t += 1 / 60) {
      const now = V.toroRun(m, t), v = Math.cos(t * m.speed + m.phase);
      assert.ok(now.run >= was.run - 1e-9 && now.run - was.run < 0.12, `t=${t}: ${was.run} a ${now.run}`);
      assert.ok(now.turns - was.turns < 0.08);
      if (Math.abs(now.turns - Math.round(now.turns)) < 1e-9) assert.equal(Math.sign(v), Math.round(now.turns) % 2 ? -1 : 1, 'mira hacia donde va');
      was = now;
    }
  }
});

test('patas: la pezuña no resbala mientras pisa, los huesos no se estiran y nunca se hunde', () => {
  for (let leg = 0; leg < 4; leg++) {
    let was = null, bones = null;
    for (let run = 0; run < 3.2; run += 0.01) {
      const p = V.toroPose(run, leg), long = [Math.hypot(p.foot[0] - p.knee[0], p.foot[1] - p.knee[1])];
      assert.ok(p.foot[1] >= 0.075 - 1e-9 && p.knee[1] > p.foot[1] + 0.1);
      if (was?.down && p.down) assert.ok(Math.abs(p.foot[0] - was.foot[0] + 0.01) < 1e-6, `pata ${leg}: resbala`);
      if (bones) assert.ok(Math.abs(long[0] - bones[0]) < 0.02, `pata ${leg}: la caña cambia de largo`);
      bones ??= long;
      was = p;
    }
  }
});

test('toros: la piel no tiene agujeros en ninguna calidad', () => {
  for (const level of LEVELS) {
    const { array } = V.makeToro({ w: 1.6, d: 0.7, level }).getObjectByName('toro-piel').geometry.index, edges = new Map();
    for (let i = 0; i < array.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const k = [array[i + a], array[i + b]].sort((x, y) => x - y).join(); edges.set(k, (edges.get(k) ?? 0) + 1); }
    assert.equal([...edges.values()].filter((n) => n === 1).length, 0, level);
  }
});

test('toros: la cola se balancea aunque esté quieto', () => {
  const g = V.makeToro({ w: 1.6, d: 0.7, index: 1, level: 'medium' }), tail = g.getObjectByName('toro-cola').geometry.attributes.position;
  g.userData.update(0);
  const a = Array.from(tail.array).join();
  g.userData.update(0.8);
  assert.notEqual(Array.from(tail.array).join(), a);
});

// ---------- AC4: banderillas ----------
test('AC4 banderillas: papel, palo y arpón; todo dentro de len y half, y el papel llega al grueso de choque', () => {
  const seen = new Set();
  for (const level of LEVELS) PLAN.spinners.forEach((sp, index) => {
    const g = O.makeSpinner({ len: sp.len, half: sp.half, level, style, index }), what = `${level} #${index}`;
    for (const part of ['banderilla-papel', 'banderilla-palo', 'banderilla-arpon']) assert.ok(names(g).includes(part), `${what}: ${part}`);
    const all = triangles(g), pts = below(all, 9);
    for (const [x, , z] of pts) assert.ok(Math.abs(x) <= sp.len / 2 + 1e-5 && Math.abs(z) <= sp.half + 1e-5, `${what}: (${x}, ${z})`);
    assert.ok(Math.max(...pts.map((p) => p[0])) > sp.len / 2 - 1e-3 && Math.min(...pts.map((p) => p[0])) < 1e-3 - sp.len / 2, `${what}: largo entero`);
    // el papel cubre casi todo el palo y roza el grueso de choque a los dos lados, a tramos de 20 cm
    const paper = below(triangles(g, (o) => o.name === 'banderilla-papel'), 9);
    for (let x = -sp.len / 2 + 0.12; x < sp.len / 2 - 0.4; x += 0.2) for (const e of [1, -1]) {
      const reach = Math.max(...paper.filter((p) => p[0] >= x && p[0] < x + 0.2).map((p) => e * p[2]));
      assert.ok(sp.half - reach <= sp.half * 0.17, `${what}: papel corto en x=${x.toFixed(2)} (${reach.toFixed(3)})`);
    }
    // el arpón: la lengüeta llega al grueso de choque por los dos lados
    const barb = below(triangles(g, (o) => o.name === 'banderilla-arpon'), 9).filter((p) => p[0] > sp.len / 2 - 0.11);
    for (const e of [1, -1]) assert.ok(sp.half - Math.max(...barb.map((p) => e * p[2])) <= 0.015, `${what}: lengüeta`);
    // a la altura de la bola
    const ys = paper.map((p) => p[1]);
    assert.ok(Math.min(...ys) > 0 && Math.min(...ys) < BALL_R && Math.max(...ys) > BALL_R);
    seen.add(Array.from(g.getObjectByName('banderilla-papel').geometry.attributes.color.array.slice(0, 3)).join());
  });
  assert.equal(seen.size, 3, 'cada banderilla lleva sus colores');
});

// ---------- AC5: muleta y capotes ----------
test('AC5 muleta: toca el suelo si y solo si la física cierra; fuera del margen, abierta deja pasar la bola', () => {
  const { margin, clear } = V.MULETA, base = PLAN.windmills[0];
  for (const wm of [base, { ...base, phase: 1.3 }, { ...base, speed: 1.2, blades: 2 }]) {
    let shut = 0, open = 0, prev = null;
    for (let t = 0; t < 30; t += 1 / 120) {
      const blocks = windmillBlocks(wm, t), { y } = V.muletaPose(wm, t);
      assert.equal(y === 0, blocks, `t=${t.toFixed(3)}: bajo a ${y}`);
      blocks ? shut++ : open++;
      if (!blocks && !windmillBlocks(wm, t - margin) && !windmillBlocks(wm, t + margin)) assert.ok(y >= clear, `t=${t.toFixed(3)}: ${y.toFixed(3)}`);
      if (prev !== null && t > 0) assert.ok(Math.abs(y - prev) < 0.16, 'sin saltos');
      prev = y;
    }
    assert.ok(shut > 100 && open > 100);
  }
});

test('AC5 muleta: la malla cumple lo mismo que la postura, y cerrada mide lo que choca', () => {
  const wm = PLAN.windmills[0];
  for (const level of LEVELS) {
    const m = makeWindmill(wm, { kind: 'day', colors: [0] }, { level, decor: V.VENTAS.mill }), p = m.pano.geometry.attributes.position;
    assert.deepEqual(m.group.position.toArray(), [wm.x, 0, wm.gateZ]);
    let x0 = 9, x1 = -9;
    for (let t = 0; t < 8.4; t += 0.07) {
      m.update(t, null, null);
      let low = 9;
      for (let i = 0; i < p.count; i++) {
        low = Math.min(low, p.getY(i));
        if (!windmillBlocks(wm, t)) continue;
        assert.ok(Math.abs(p.getZ(i)) <= wm.half + 1e-6, `${level} t=${t}: grueso ${p.getZ(i)}`);
        x0 = Math.min(x0, p.getX(i));
        x1 = Math.max(x1, p.getX(i));
      }
      const { y } = V.muletaPose(wm, t); // la malla nunca va más baja que la postura; el vuelo la separa unos centímetros
      assert.ok(low >= y - 1e-6 && low <= y + (y ? 0.06 : 1e-6), `${level} t=${t.toFixed(2)}: ${low} y ${y}`);
      assert.ok(new THREE.Box3().setFromBufferAttribute(p).max.y <= V.MULETA.top, 'cabe bajo la bóveda');
    }
    assert.ok(Math.abs(x0 + wm.w / 2) < 1e-6 && Math.abs(x1 - wm.w / 2) < 1e-6, 'cierra todo el ancho');
  }
});

test('AC5 muleta: avisa una vez por cierre y se aclara si tapa la bola', () => {
  const wm = PLAN.windmills[0], hits = [], m = V.makeMuleta(wm, { level: 'low', onHit: (h) => hits.push(h) });
  let starts = 0;
  for (let t = 0; t < 20; t += 1 / 60) { m.update(t, null, null); if (t && windmillBlocks(wm, t) && !windmillBlocks(wm, t - 1 / 60)) starts++; }
  assert.equal(hits.length, starts);
  for (let k = 0; k < 60; k++) m.update(0, { x: 0, y: 0.13, z: -11 }, { x: 0, y: 2, z: -6 });
  assert.ok(m.pano.material.opacity < 0.3);
  m.dispose();
});

test('AC5 capotes: dentro del rectángulo, lo llenan y apuntan a dir; la bola les saca la verónica', () => {
  assert.ok(PLAN.boosts.length >= 2);
  const all = [...PLAN.boosts, ...[[1, 0], [-1, 0], [0, 1]].map((dir) => ({ x: 0, z: 0, w: 1.6, d: 1.4, dir }))];
  for (const level of LEVELS) for (const b of all) {
    const c = makeBoost(b, { level, style: V.VENTAS.boost }), what = `${level} ${b.dir}`, p = c.mesh.geometry.attributes.position;
    c.group.position.set(b.x, 0, b.z);
    const height = () => { let h = 0; for (let i = 0; i < p.count; i++) { assert.ok(Math.abs(p.getX(i)) <= b.w / 2 + 1e-5 && Math.abs(p.getZ(i)) <= b.d / 2 + 1e-5 && p.getY(i) > 0, what); h = Math.max(h, p.getY(i)); } return h; };
    const box = new THREE.Box3().setFromBufferAttribute(p);
    assert.ok(box.max.x - box.min.x > b.w * 0.95 && box.max.z - box.min.z > b.d * 0.95, `${what}: llena`);
    // caras hacia arriba
    const n = c.mesh.geometry.attributes.normal;
    let up = 0;
    for (let i = 0; i < n.count; i++) up += n.getY(i);
    assert.ok(up / n.count > 0.7, `${what}: del revés`);
    // punta de flecha: en una fila de en medio, el centro va por delante de los lados, en el sentido de dir
    const nu = c.mesh.userData.cols - 1, along = (i) => p.getX(i) * b.dir[0] + p.getZ(i) * b.dir[1], row = 8 * (nu + 1);
    assert.ok(along(row + nu / 2) > along(row) + 0.15 && along(row + nu / 2) > along(row + nu) + 0.15, `${what}: no señala dir`);
    c.update(1, null);
    assert.ok(height() < 0.09, `${what}: en reposo va a ras`);
    let top = 0;
    for (let k = 0; k < 40; k++) { const t = 2 + k * 0.05; c.update(t, { x: b.x, y: BALL_R, z: b.z + (k ? 9 : 0) }); top = Math.max(top, height()); }
    assert.ok(top > 0.25 && top < 0.6, `${what}: verónica de ${top}`);
    assert.ok(height() < 0.09, `${what}: vuelve al suelo`);
    c.dispose();
  }
});

test('capote colgado: abraza la barrera, cae por los dos lados y cambia con la semilla', () => {
  for (const level of LEVELS) {
    const g = V.makeCapoteColgado({ level, seed: 2 }), pts = below(triangles(g), 9);
    assert.ok(tris(g) <= V.VENTAS_BUDGET.colgado[level], `${level}: ${tris(g)}`);
    assert.ok(Math.min(...pts.map((p) => p[1])) < -0.3 && Math.max(...pts.map((p) => p[1])) < 0.1);
    assert.ok(pts.some((p) => p[2] > 0.15 && p[1] < -0.1) && pts.some((p) => p[2] < -0.15 && p[1] < -0.1));
    // no se mete en la tabla
    for (const p of pts) assert.ok(p[1] > -0.02 || Math.abs(p[2]) > 0.15, `${p}`);
  }
  const shape = (seed) => Array.from(V.makeCapoteColgado({ level: 'low', seed }).children[0].geometry.attributes.position.array).join();
  assert.notEqual(shape(0), shape(1));
  assert.equal(shape(1), shape(1));
});

// ---------- AC6: barro ----------
const lin = (hex) => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
test('AC6 barro: no sale del rectángulo, no deja esquinas grandes limpias y se distingue del albero', () => {
  assert.equal(PLAN.sand.length, 6);
  for (const level of LEVELS) PLAN.sand.forEach((s, seed) => {
    const { mesh } = makeBunker(s, { level, style: V.VENTAS.bunker, seed }), what = `${level} #${seed}`;
    for (const [x, y, z] of below(triangles(mesh, (o) => o === mesh), 9)) assert.ok(Math.abs(x) <= s.w / 2 + 1e-5 && Math.abs(z) <= s.d / 2 + 1e-5 && y >= 0 && y < 0.03, what);
    const { data, width: W, height: H } = mesh.material.map.image, rough = mesh.material.roughnessMap.image.data;
    let area = 0, wet = 0, r = 0, g = 0, b = 0;
    for (let i = 0; i < W * H; i++) {
      const x = i % W, y = Math.floor(i / W), a = data[i * 4 + 3];
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) assert.equal(a, 0, `${what}: el borde del rectángulo queda fundido`);
      if (a < 128) continue;
      area++;
      if (rough[i * 4 + 1] < 90) wet++;
      r += data[i * 4]; g += data[i * 4 + 1]; b += data[i * 4 + 2];
    }
    assert.ok(area / (W * H) > 0.52 && area / (W * H) < 0.97, `${what}: cubre ${(area / (W * H)).toFixed(2)}`);
    // cada esquina: hay barro a menos de 65 cm
    for (const sx of [1, -1]) for (const sz of [1, -1]) assert.ok(V.barroInside(sx * (s.w / 2 - 0.45), sz * (s.d / 2 - 0.45), s.w, s.d, seed) > 0, `${what}: esquina limpia`);
    if (level === 'high') assert.ok(wet / area > 0.01 && wet / area < 0.4, `${what}: charcos ${(wet / area).toFixed(3)}`);
    const mud = lin((Math.round(r / area) << 16) | (Math.round(g / area) << 8) | Math.round(b / area)), albero = lin(0xc8ab80);
    assert.ok((albero + 0.05) / (mud + 0.05) >= 3, `${what}: contraste con el albero ${((albero + 0.05) / (mud + 0.05)).toFixed(2)}`);
  });
});

test('barro: salpica una vez al entrar rodando, no al estar parada, y las gotas no salen del rectángulo', () => {
  const s = PLAN.sand[0], { mesh, update } = makeBunker(s, { level: 'high', style: V.VENTAS.bunker, seed: 0 }), drops = mesh.getObjectByName('barro-gotas');
  mesh.position.set(s.x, 0, s.z);
  let shown = 0;
  for (let k = 0; k < 120; k++) {
    const t = k / 60;
    update(t, { x: s.x - s.w / 2 - 0.3 + 3 * Math.min(t, 0.4), y: BALL_R, z: s.z });
    if (!drops.visible) continue;
    shown++;
    for (const [x, , z] of below(triangles(mesh, (o) => o === drops), 9)) assert.ok(Math.abs(x) <= s.w / 2 + 0.01 && Math.abs(z) <= s.d / 2 + 0.01);
  }
  assert.ok(shown > 30 && shown < 60, `${shown} fotogramas`);
  update(9);
  assert.ok(!drops.visible, 'sin bola no hay salpicadura');
});

// ---------- calidad, recursos y laboratorio ----------
const PIECES = {
  toro: (level) => V.makeToro({ w: 1.6, d: 0.7, index: 0, level }),
  banderilla: (level) => V.makeBanderilla({ len: 3.3, level }),
  bolardo: (level) => O.makeBumper({ r: 0.3, level, style }),
  muleta: (level) => V.makeMuleta(PLAN.windmills[0], { level }).group,
  capote: (level) => V.makeCapote(PLAN.boosts[0], { level }).group,
  colgado: (level) => V.makeCapoteColgado({ level }),
  barro: (level) => V.makeBarro(PLAN.sand[0], { level }).mesh,
};
test('calidad: menos triángulos y texturas más pequeñas en Bajo, dentro de su tope; Bajo sin material físico', () => {
  const pixels = (root) => { const seen = new Map(); root.traverse((o) => { if (o.material) for (const v of Object.values(o.material)) if (v?.isTexture) seen.set(v.source.uuid, v.image.width * v.image.height); }); return [...seen.values()].reduce((a, b) => a + b, 0); };
  for (const [name, make] of Object.entries(PIECES)) {
    const all = LEVELS.map(make), n = all.map(tris), px = all.map(pixels);
    console.log(`${name}: ${n.join(' / ')} triángulos`);
    LEVELS.forEach((l, i) => { finite(all[i], `${name} ${l}`); assert.ok(n[i] <= V.VENTAS_BUDGET[name][l], `${name} ${l}: ${n[i]}`); });
    assert.ok(n[0] < n[1] && n[1] < n[2] && n[0] < n[2] * 0.45, `${name}: ${n}`);
    assert.ok(px[0] < px[2], `${name}: texturas ${px}`);
    all[0].traverse((o) => assert.ok(!o.material?.isMeshPhysicalMaterial, name));
  }
});

test('mismo contrato que las demás piezas: mats para transparentar, sombras, y dos iguales no comparten material', () => {
  for (const make of [PIECES.toro, PIECES.banderilla, PIECES.bolardo]) {
    const a = make('medium'), b = make('medium');
    a.traverse((o) => o.isMesh && assert.ok(a.userData.mats.includes(o.material) && o.castShadow && o.receiveShadow));
    assert.ok(a.userData.mats.every((m) => m.transparent && !b.userData.mats.includes(m)));
  }
  assert.ok(new THREE.Box3().setFromObject(PIECES.bolardo('high')).max.y <= O.bumperTop(style, 0.3) + 1e-4);
});

test('dispose libera geometrías, materiales y texturas', () => {
  for (const piece of [V.makeMuleta(PLAN.windmills[0], { level: 'medium' }), V.makeCapote(PLAN.boosts[0], { level: 'medium' })]) {
    const left = new Set(), scene = new THREE.Scene();
    scene.add(piece.group);
    piece.group.traverse((o) => { for (const r of [o.geometry, o.material, ...Object.values(o.material ?? {}).filter((v) => v?.isTexture)]) if (r) { left.add(r); r.addEventListener('dispose', () => left.delete(r)); } });
    assert.ok(left.size > 3);
    piece.dispose();
    assert.equal(left.size, 0);
    assert.equal(scene.children.length, 0);
  }
});

test('sin azar: el módulo no usa Math.random y dos piezas iguales salen iguales', () => {
  assert.ok(!/Math\.random/.test(readFileSync(new URL('../src/game/render/assets/ventasPiezas.js', import.meta.url), 'utf8')));
  for (const [name, make] of Object.entries(PIECES)) assert.deepEqual(triangles(make('low')), triangles(make('low')), name);
});

test('laboratorio: todas las piezas se montan y se animan en las tres calidades', () => {
  const list = getAssets().filter((a) => a.id.startsWith('ventas-'));
  assert.equal(list.length, 8);
  for (const a of list) for (const level of LEVELS) {
    const root = a.makeNew(seededRng(1), { level });
    assert.ok(tris(root.userData.lab.measure) > 0, a.id);
    for (const t of [0, 0.3, 1.1, 4.2]) root.userData.wall?.update(t, 0.1);
    assert.equal(a.makeOld(seededRng(1), { level }), null);
  }
});
