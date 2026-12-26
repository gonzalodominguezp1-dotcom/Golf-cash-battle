// Muros de recreativa del tema neon (src/game/render/assets/arcadeWalls.js), sus curvas (src/game/arcos.js) y el tema
// unificado. Solo visual: la física sigue con WALL_HALF y los tramos de siempre.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as THREE from 'three';

const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };

const { ARC_MAX_TURN, arcPoints, circlePoints, wallsAlong } = await import('../src/game/arcos.js');
const A = await import('../src/game/render/assets/arcadeWalls.js');
const { ARCADE_CYCLE, ARCADE_HIT, ARCADE_SMOOTH, ARCADE_SPECTRUM, ARCADE_WALL_BUDGET, arcadeColorAt, arcadeFlashAt, arcadeRuns, arcadeWallGeometry, makeArcadeChain, makeArcadeWall } = A;
const { makeAsciiNeonWall } = await import('../src/game/render/assets/neonWalls.js');
const { makeWallCorner } = await import('../src/game/render/assets/wallCorners.js');
const { CUP_RIM_BUDGET, makeCupRim } = await import('../src/game/render/assets/bordeHoyo.js');
const { WALL_BODY_H_NEW, WALL_HALF } = await import('../src/game/render/assets/wallsCommon.js');
const { buildCourse } = await import('../src/game/render/course.js');
const { wallSegmentsOf } = await import('../src/game/physics.js');
const { groundHeight } = await import('../src/game/render/terrain.js');
const { THEMES } = await import('../src/game/themes.js');

const LEVELS = ['low', 'medium', 'high'];
const NEON = THEMES.neon;
const meshesOf = (root) => {
  const out = [];
  root.traverse((o) => o.isMesh && out.push(o));
  return out;
};
const trisOf = (g) => meshesOf(g).reduce((n, m) => n + m.geometry.index.count / 3, 0);
const len = ([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// ---------- arcos ----------
test('arcPoints: extremos exactos, cuerdas dentro del paso y giro de curva lisa', () => {
  const q = arcPoints(-1.5, 0, 1.5, Math.PI, Math.PI * 1.5);
  assert.deepEqual(q[0], [-3, 0], 'empalma con el punto escrito a mano');
  assert.deepEqual(q.at(-1), [-1.5, -1.5]);
  assert.ok(q.flat().every((v) => !Object.is(v, -0) && Math.round(v * 1000) / 1000 === v), 'al milímetro');
  for (const [r, step] of [[0.5, 0.4], [2, 0.4], [6, 0.5], [3, 1]]) {
    const p = arcPoints(1, 2, r, 0.3, 2.9, step), segs = wallsAlong(p);
    assert.equal(segs.length, p.length - 1);
    for (const s of segs) assert.ok(len(s) <= step + 0.002, `r ${r}: cuerda ${len(s)}`);
    for (const [x, z] of p) assert.ok(Math.abs(Math.hypot(x - 1, z - 2) - r) < 0.001);
    assert.ok(2.6 / segs.length <= ARC_MAX_TURN + 1e-9 && ARC_MAX_TURN < ARCADE_SMOOTH);
  }
  // al revés, los mismos puntos en el otro orden
  assert.deepEqual(arcPoints(0, 0, 2, 1, 0), arcPoints(0, 0, 2, 0, 1).reverse());
  assert.throws(() => arcPoints(0, 0, 0, 0, 1));
  assert.throws(() => arcPoints(0, 0, 1, 0, 1, 0));
});

test('circlePoints: vuelta entera sin repetir el primer punto; wallsAlong la cierra', () => {
  const p = circlePoints(4, -1, 2);
  assert.equal(new Set(p.map(String)).size, p.length);
  assert.deepEqual(p[0], [6, -1]);
  const segs = wallsAlong(p, true);
  assert.equal(segs.length, p.length);
  assert.deepEqual(segs.at(-1)[1], p[0]);
  assert.deepEqual(wallsAlong([[0, 0], [1, 0], [1, 0], [2, 0]]), [[[0, 0], [1, 0]], [[1, 0], [2, 0]]], 'sin muros de largo cero');
});

// ---------- pieza recta ----------
test('recta: mide lo que un muro, normales unitarias, caras hacia fuera y triángulos dentro del presupuesto', () => {
  const max = { low: 60, medium: 140, high: 170 };
  for (const level of LEVELS) {
    const g = makeArcadeWall(6, NEON, { level });
    const b = new THREE.Box3().setFromObject(g);
    for (const [v, w] of [[b.min.x, -3], [b.max.x, 3], [b.min.y, 0], [b.min.z, -WALL_HALF], [b.max.z, WALL_HALF]]) assert.ok(Math.abs(v - w) < 2e-3, `${level}: ${v} ${w}`);
    assert.ok(b.max.y <= WALL_BODY_H_NEW + 1e-6 && b.max.y > WALL_BODY_H_NEW - 0.016, `${level}: alto ${b.max.y}`);
    assert.equal(meshesOf(g).length, ARCADE_WALL_BUDGET[level].calls);
    assert.equal(trisOf(g), ARCADE_WALL_BUDGET[level].tris);
    assert.ok(ARCADE_WALL_BUDGET[level].tris <= max[level], `${level}: ${ARCADE_WALL_BUDGET[level].tris}`);
    assert.ok(ARCADE_WALL_BUDGET[level].curve <= 48, `${level}: curva ${ARCADE_WALL_BUDGET[level].curve}`);
    assert.equal(trisOf(makeArcadeWall(30, NEON, { level })), ARCADE_WALL_BUDGET[level].tris, 'no depende del largo');
    const { position: p, normal: n } = meshesOf(g)[0].geometry.attributes, idx = meshesOf(g)[0].geometry.index;
    const v = [0, 1, 2].map(() => new THREE.Vector3()), m = new THREE.Vector3();
    for (let i = 0; i < n.count; i++) assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 1e-5);
    for (let i = 0; i < idx.count; i += 3) {
      v.forEach((w, k) => w.fromBufferAttribute(p, idx.getX(i + k)));
      const face = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));
      assert.ok(face.length() > 1e-9, `${level}: triángulo sin área`);
      assert.ok(face.dot(m.fromBufferAttribute(n, idx.getX(i))) > 0, `${level}: cara del revés`);
    }
  }
  assert.ok(ARCADE_WALL_BUDGET.low.tris < ARCADE_WALL_BUDGET.medium.tris);
});

test('recta: tramos muy cortos y con cuesta no salen rotos', () => {
  for (const level of LEVELS) for (const l of [0.31, 0.5, 0.9]) {
    assert.ok(Array.from(arcadeWallGeometry(l, { level }).attributes.position.array).every(Number.isFinite));
  }
  // rampa de 1 en 4: el tubo sube con el suelo y la base sin raise se queda en 0
  const lift = (x) => Math.max(0, Math.min(1, (x + 2) / 4));
  const g = arcadeWallGeometry(6, { lift, raise: false, sink: 0.05 }), p = g.attributes.position;
  let top = 0, low = 1;
  for (let i = 0; i < p.count; i++) {
    top = Math.max(top, p.getY(i) - lift(p.getX(i)));
    low = Math.min(low, p.getY(i));
  }
  assert.ok(Math.abs(top - WALL_BODY_H_NEW) < 0.02, `${top}`);
  assert.ok(Math.abs(low + 0.05) < 1e-6);
});

// ---------- cadenas ----------
/** Cada empalme: los dos tramos ponen los mismos vértices (y, en curva lisa, las mismas normales), en el mundo. */
function assertSeamless(segs, level) {
  const { runs } = arcadeRuns(segs), chain = makeArcadeChain(segs, NEON, { level });
  chain.updateMatrixWorld(true);
  const rings = new Map();
  meshesOf(chain).filter((m) => m.name !== 'arcade-walls-glow').forEach((mesh, i) => {
    const geo = mesh.geometry, { position: p, normal: n, uv } = geo.attributes, seg = len(segs[i]) / 2, nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    for (const [end, open, m, smooth, x0] of [[0, runs[i].openA, runs[i].ma, runs[i].sa, -seg], [1, runs[i].openB, -runs[i].mb, runs[i].sb, seg]]) {
      if (open) continue;
      const set = new Map();
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
        if (Math.abs(x - (x0 + m * z)) > 1e-5) continue;
        const w = new THREE.Vector3(x, y, z).applyMatrix4(mesh.matrixWorld), d = new THREE.Vector3().fromBufferAttribute(n, k).applyMatrix3(nm).normalize();
        const key = (smooth ? [w.x, w.y, w.z, d.x, d.y, d.z] : [w.x, w.y, w.z]).map((v) => (Math.round(v * 1e3) / 1e3 + 0).toFixed(3)).join();
        set.set(key, ((uv.getX(k) % 1) + 1) % 1);
      }
      const at = segs[i][end].join(',');
      rings.set(at, [...(rings.get(at) ?? []), set]);
    }
  });
  assert.ok(rings.size > 0);
  for (const [at, [a, b, more]] of rings) {
    assert.ok(b && !more, at);
    assert.ok(a.size > 6 && a.size === b.size, `${at}: ${a.size} y ${b.size} vértices`);
    for (const [k, phase] of a) {
      assert.ok(b.has(k), `${at}: sin pareja ${k}`);
      const d = Math.abs(phase - b.get(k));
      assert.ok(Math.min(d, 1 - d) < 1e-4, `${at}: salto de color ${d}`);
    }
  }
}

test('arco: una tira sin postes ni cortes, con normales y color continuos', () => {
  const segs = wallsAlong([[-3, 3], [-3, 0], ...arcPoints(-1.5, 0, 1.5, Math.PI, Math.PI * 1.5), [2, -1.5]]);
  const { runs, joined } = arcadeRuns(segs);
  assert.equal(joined.size, segs.length - 1);
  assert.ok(runs[0].openA && runs.at(-1).openB && runs.slice(1).every((r) => !r.openA && r.sa));
  for (const level of LEVELS) assertSeamless(segs, level);
  assert.equal(makeArcadeChain(segs, NEON).userData.posts.length, 2, 'postes solo en las puntas');
});

test('círculo cerrado: sin extremos, sin postes y con vueltas enteras de color; en los dos sentidos de giro', () => {
  for (const pts of [circlePoints(0, 0, 2), circlePoints(3, 1, 0.8).reverse()]) {
    const segs = wallsAlong(pts, true), { runs, joined } = arcadeRuns(segs);
    assert.equal(joined.size, segs.length);
    assert.ok(runs.every((r) => !r.openA && !r.openB && r.sa && r.sb));
    const turns = runs.reduce((s, r) => s + r.pb - r.pa, 0), panels = runs.reduce((s, r) => s + r.ub - r.ua, 0);
    assert.ok(turns > 0.5 && Math.abs(turns - Math.round(turns)) < 1e-9, `${turns}`);
    assert.ok(Math.abs(panels - Math.round(panels)) < 1e-9);
    for (const level of LEVELS) assertSeamless(segs, level);
    assert.equal(makeArcadeChain(segs, NEON).userData.posts.length, 0);
  }
});

test('tramos escritos en sentidos distintos: la cadena casa igual', () => {
  const segs = wallsAlong(arcPoints(0, 0, 2, 0, Math.PI)).map(([a, b], i) => (i % 2 ? [b, a] : [a, b]));
  assert.equal(arcadeRuns(segs).joined.size, segs.length - 1);
  assertSeamless(segs, 'high');
});

test('un muro que no se dibuja (null, cae en un vacío) no corta la unión de los que sí se ven', () => {
  const c = Math.SQRT1_2 * 3, segs = [[[0, 0], [3, 0]], [[3, 0], [3 + c, c]], [[3, 0], [3, -2]]];
  assert.equal(arcadeRuns(segs, ['a', 'a', 'a']).joined.size, 0);
  assert.deepEqual([...arcadeRuns(segs, ['a', 'a', null]).joined], ['3,0']);
});

test('esquina viva: poste; giro mediano: inglete sin poste; cruce de tres y alturas distintas: poste', () => {
  const L = [[[0, 0], [3, 0]], [[3, 0], [3, 3]]];
  const sharp = arcadeRuns(L);
  assert.equal(sharp.joined.size, 0);
  assert.ok(sharp.runs[0].openB && sharp.runs[1].openA);
  assert.ok(Math.abs(sharp.runs[0].pb - sharp.runs[1].pa) < 1e-9, 'el color sigue al otro lado del poste');
  const c = Math.SQRT1_2 * 3, soft = [[[0, 0], [3, 0]], [[3, 0], [3 + c, c]]], mid = arcadeRuns(soft);
  assert.deepEqual([...mid.joined], ['3,0']);
  assert.ok(!mid.runs[0].sb && !mid.runs[0].openB && Math.abs(mid.runs[0].mb - Math.tan(Math.PI / 8)) < 1e-9);
  assertSeamless(soft, 'high');
  assert.equal(arcadeRuns(soft, ['a', 'b']).joined.size, 0);
  assert.equal(arcadeRuns([...soft, [[3, 0], [3, -2]]]).joined.size, 0);
  // el tubo acaba antes del vértice, en su casquillo: no atraviesa el poste
  const p = arcadeWallGeometry(3.3, { run: sharp.runs[0] }).attributes;
  let end = -9;
  for (let i = 0; i < p.position.count; i++) if (p.color.getX(i) === 1) end = Math.max(end, p.position.getX(i));
  assert.ok(end < 1.5 - WALL_HALF, `${end}`);
});

// ---------- color ----------
const okL = ([r, g, b]) => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
};
test('ciclo: recorre el espectro en 12 s, sin saltos, con brillo parejo y colores saturados', () => {
  assert.equal(ARCADE_CYCLE, 12);
  const at = (t) => arcadeColorAt(0.2, t), dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  assert.ok(dist(at(0), at(12)) < 1e-6, 'una vuelta');
  for (const t of [2, 4, 6, 8, 10]) assert.ok(dist(at(0), at(t)) > 0.2, `a los ${t} s es otro color`);
  for (let t = 0; t < 12; t += 1 / 60) {
    const c = at(t), L = okL(c);
    assert.ok(dist(c, at(t + 1 / 60)) < 0.02, 'sin parpadeo');
    assert.ok(L > 0.66 && L < 0.82, `luminosidad ${L}`);
    assert.ok((Math.max(...c) - Math.min(...c)) / Math.max(...c) > 0.6, `saturación en ${t}`);
  }
  // pasa por rojo, verde y azul dominantes
  assert.equal(new Set(ARCADE_SPECTRUM.map((c) => c.indexOf(Math.max(...c)))).size, 3);
  // y cambia a lo largo del muro
  assert.ok(dist(arcadeColorAt(0, 0), arcadeColorAt(0.3, 0)) > 0.2);
});

test('sombreador: los parches encajan en el material de three y el nivel bajo es la versión simple con el mismo ciclo', () => {
  const src = (level) => {
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    const w = makeArcadeWall(3, NEON, { level }).userData.wall;
    w.mats[0].onBeforeCompile(sh);
    assert.equal(sh.uniforms.uAwCycle, w.uniforms.uAwCycle, 'uniformes por referencia');
    return sh;
  };
  for (const level of LEVELS) {
    const { vertexShader: v, fragmentShader: f } = src(level);
    for (const s of ['attribute vec3 color;', 'vAwRun = uv;']) assert.ok(v.includes(s), s);
    for (const s of ['uniform float uAwCycle;', 'awSpectrum(vAwRun.x)', 'uAwDark, diffuseColor.rgb', 'totalEmissiveRadiance *= mix(awSpill, awTube']) assert.ok(f.includes(s), `${level}: ${s}`);
    assert.equal((f.match(/\{/g) || []).length, (f.match(/\}/g) || []).length);
    assert.equal(f.includes('awSeam'), level !== 'low');
  }
});

test('sombreador: metal con luz propia, sin potencias de valores negativos (con antialias dan NaN y el bloom lo extiende)', () => {
  const frag = (mat) => {
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    mat.onBeforeCompile(sh);
    return sh.fragmentShader;
  };
  for (const level of LEVELS) {
    const f = frag(makeArcadeWall(3, NEON, { level }).userData.wall.mats[0]);
    assert.ok(f.includes('diffuseColor.rgb * awSelf'), level);
    assert.ok(!/pow\(vAw/.test(f), 'pow con un varying sin acotar');
  }
  assert.ok(frag(meshesOf(makeWallCorner(NEON))[0].material).includes('diffuseColor.rgb * awSelf'), 'también los postes');
});

test('resplandor: una malla aditiva en Medio y Alto, nada en Bajo; se apaga en los extremos y solo cae donde hay suelo', () => {
  const segs = wallsAlong([[-3, 3], [-3, 0], ...arcPoints(-1.5, 0, 1.5, Math.PI, Math.PI * 1.5), [2, -1.5]]);
  const glows = (level) => meshesOf(makeArcadeChain(segs, NEON, { level })).filter((m) => m.name === 'arcade-walls-glow');
  assert.deepEqual(LEVELS.map((l) => glows(l).length), [0, 1, 1]);
  const { material: m, geometry: geo } = glows('high')[0];
  assert.ok(m.blending === THREE.AdditiveBlending && m.transparent && !m.depthWrite);
  for (const k of ['position', 'aDir', 'aGlow']) assert.ok(Array.from(geo.attributes[k].array).every(Number.isFinite), k);
  const run = { ...arcadeRuns([[[0, 0], [4, 0]]]).runs[0] };
  const tris = (sides) => A.arcadeGlowGeometry(4, { run, sides }).index.count / 3;
  assert.deepEqual([tris([false, false]), tris([true, false]), tris([true, true])], [6, 12, 18]);
  const g = A.arcadeGlowGeometry(4, { run }).attributes;
  for (let i = 0; i < g.position.count; i++) if (Math.abs(g.position.getX(i)) > 1.8) assert.equal(g.aGlow.getW(i), 0, 'apagado junto al poste');
});

test('golpe: destello local suave que se apaga, compartido por los tramos vecinos; sin crear objetos', () => {
  const segs = wallsAlong([[0, 0], [2, 0], [4, 0.2]]), chain = makeArcadeChain(segs, NEON);
  const [a] = chain.children, w = a.userData.wall, u = w.uniforms, slots = u.uAwHits.value.slice();
  w.update(5, 0.016);
  assert.ok(Math.abs(u.uAwCycle.value - 5 / 12) < 1e-9);
  assert.equal(arcadeFlashAt(u, 2, 0), 0);
  w.hit(1, 1); // en el vértice (2, 0)
  assert.equal(arcadeFlashAt(u, 2, 0), 0, 'sube desde cero, sin golpe de luz');
  w.update(5 + ARCADE_HIT.rise, 0.016);
  const peak = arcadeFlashAt(u, 2, 0);
  assert.ok(peak > 0.7, `${peak}`);
  assert.ok(arcadeFlashAt(u, 2.3, 0.03) > 0.5 && arcadeFlashAt(u, 4, 0.2) < 0.01, 'local, y pasa al tramo de al lado');
  w.update(5.5, 0.016);
  assert.ok(arcadeFlashAt(u, 2, 0) < peak / 2);
  w.update(5 + ARCADE_HIT.life, 0.016);
  assert.equal(arcadeFlashAt(u, 2, 0), 0);
  // el reloj vuelve atrás (repetición): nada se enciende solo después
  w.hit(0, 1);
  w.update(1, 0);
  w.update(6, 0);
  assert.equal(arcadeFlashAt(u, 1, 0), 0);
  for (let i = 0; i < 9; i++) w.hit(99, 9), w.update(6.1 + i * 0.01, 0.01);
  u.uAwHits.value.forEach((v, i) => assert.equal(v, slots[i]));
  assert.ok(arcadeFlashAt(u, 2, 0) <= ARCADE_HIT.maxStrength);
});

// ---------- en el hoyo ----------
const COURSE = {
  name: 'Prueba arcade', theme: 'neon', tee: [0, 4], cup: [0, -2], par: 3,
  outline: [[-3, 6], [-3, 0], ...arcPoints(0, 0, 3, Math.PI, Math.PI * 2).slice(1), [3, 6]],
  walls: wallsAlong(circlePoints(0, 1.5, 0.8), true), bumpers: [], spinners: [], sand: [],
};
test('hoyo: un muro por tramo unidos en una malla, postes solo en las esquinas vivas, transparencia y golpe por tramo', () => {
  const scene = new THREE.Scene(), v = buildCourse(scene, COURSE, NEON), segs = wallSegmentsOf(COURSE);
  const groups = scene.children.filter((o) => o.userData.courseWall);
  assert.equal(groups.length, segs.length);
  assert.ok(groups.every((g) => g.userData.courseWall.family === 'arcade' && meshesOf(g)[0].material.name === 'arcade-wall'));
  const merged = scene.children.find((o) => o.name === 'arcade-walls');
  assert.deepEqual(merged.children.map((m) => m.name), ['arcade-walls-body', 'arcade-walls-corners', 'arcade-walls-glow'], 'tres llamadas en total');
  const glow = merged.children[2], lights = glow.geometry.index.array.slice();
  assert.ok(!glow.castShadow && trisOf(glow) <= segs.length * ARCADE_WALL_BUDGET.high.glow, `${trisOf(glow)} triángulos de resplandor`);
  // solo las dos esquinas de la salida: ni la curva ni el círculo llevan postes
  const post = meshesOf(makeWallCorner(NEON))[0].geometry.attributes.position.count;
  assert.equal(merged.children[1].geometry.attributes.position.count, post * 2);
  const total = trisOf(merged.children[0]);
  assert.ok(total < segs.length * 48 + 6 * 100, `${total} triángulos`);

  const entry = groups[0].userData.courseWall.entry, body = merged.children[0], full = body.geometry.index.array.slice();
  const frame = (t, cam, ball) => v.update(t, new THREE.Vector3(...cam), { x: ball[0], z: ball[1] }, null, false);
  for (let k = 1; k < 40; k++) frame(k / 60, [-4.5, 0.3, 3], [-1.5, 3]);
  assert.ok(entry.opacity < 0.2 && entry.mats[0].opacity < 0.2);
  assert.ok(groups.slice(3, 6).every((g) => g.userData.courseWall.entry.opacity > 0.95));
  assert.notDeepEqual(body.geometry.index.array, full, 'sale de la malla común');
  assert.notDeepEqual(glow.geometry.index.array, lights, 'y su resplandor con él');
  assert.equal(body.material.opacity, 1);
  for (let k = 40; k < 120; k++) frame(k / 60, [0, 9, 9], [0, 4]);
  assert.deepEqual(body.geometry.index.array, full, 'y vuelve');
  assert.deepEqual(glow.geometry.index.array, lights);

  const wall = v.hitWall(-2.9, 4, 1);
  assert.equal(wall, groups[0].userData.courseWall.wall);
  frame(2 + ARCADE_HIT.rise, [0, 9, 9], [0, 4]);
  assert.ok(arcadeFlashAt(wall.uniforms, -3, 4) > 0.5 && arcadeFlashAt(wall.uniforms, 3, 4) < 1e-6);
  v.dispose();
  assert.equal(scene.children.filter((o) => o.userData.courseWall || o.name === 'arcade-walls').length, 0);
  assert.doesNotThrow(() => v.dispose());
});

test('hoyo con zonas a distinta altura y con cuesta: se construye y los muros siguen el suelo', () => {
  const tier = { ...COURSE, walls: [], tiers: [{ h: 0.6, poly: circlePoints(0, 1, 1.2) }] };
  const slope = { ...COURSE, walls: [], slopes: [{ x: 0, z: 2.5, w: 8, d: 3, dir: [0, -1], accel: 2.6 }] };
  for (const c of [tier, slope]) {
    const scene = new THREE.Scene();
    let v;
    assert.doesNotThrow(() => (v = buildCourse(scene, c, NEON)));
    const g = scene.children.find((o) => o.name === 'arcade-walls').children[0].geometry;
    const p = g.attributes.position;
    assert.ok(Array.from(p.array).every(Number.isFinite));
    if (c === slope) {
      let max = 0;
      for (let i = 0; i < p.count; i++) {
        max = Math.max(max, p.getY(i));
        assert.ok(p.getY(i) <= groundHeight(c, p.getX(i), p.getZ(i)) + WALL_BODY_H_NEW + 0.06, `alto en ${p.getX(i)}, ${p.getZ(i)}`);
      }
      assert.ok(max > WALL_BODY_H_NEW + 0.1, 'la cuesta sube los muros');
    }
    v.dispose();
  }
});

// ---------- tema ----------
test('tema: neonPink ya no existe y neon lleva el contrato de recreativa', () => {
  assert.equal('neonPink' in THEMES, false);
  assert.deepEqual([NEON.sound, NEON.sfxSet, NEON.music], ['arcade', 'arcade', 'arcade']);
  assert.deepEqual(['walls', 'obstacles', 'boost', 'cupRim'].map((k) => NEON.decor[k].kind), Array(4).fill('arcade'));
  assert.deepEqual(NEON.neon, [0x35d6ff, 0xff4fd8, 0x9a5cff, 0xffd07a, 0x4dffb8]);
});

test('tema: la pista es oscura pero más clara que el vacío, y la bola y el aro del hoyo destacan', () => {
  const lum = (c) => {
    const k = new THREE.Color(c);
    return 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b;
  };
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  for (const g of NEON.grass) {
    assert.ok(lum(g) < 0.03, 'casi negro azulado');
    for (const k of ['groundLow', 'groundMid', 'skyTop']) assert.ok(lum(g) > lum(NEON[k]) * 1.8, `${g} frente a ${k}`);
    assert.ok(ratio(lum(0xffffff), lum(g)) > 12);
    assert.ok(lum(NEON.floorGrid.line) > lum(g) * 3, 'la rejilla se ve');
  }
  assert.equal(NEON.decor.cupRim.ring, 0xffffff);
  for (const level of LEVELS) {
    const g = makeCupRim({ level, style: NEON.decor.cupRim }).group.children[0].geometry;
    assert.ok((g.index ? g.index.count : g.attributes.position.count) / 3 <= CUP_RIM_BUDGET[level], level);
  }
});

test('cyber2078 no cambia: mismo tema, mismos muros ASCII y misma esquina que antes de los de recreativa', () => {
  const h = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
  assert.equal(h(JSON.stringify(THEMES.cyber2078)), '7ad6b34384ac1694');
  for (const [level, want] of [['low', '5086084412ab02d2'], ['medium', 'f6e1431d4a9c6750'], ['high', '8f9ee9a4df20b5ac']]) {
    const g = makeAsciiNeonWall(5, THEMES.cyber2078, { level, seed: 3 });
    const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <emissivemap_fragment>' };
    g.userData.wall.mats[0].onBeforeCompile(sh);
    assert.equal(h(sh.vertexShader + sh.fragmentShader + JSON.stringify(Array.from(g.children[0].geometry.attributes.aNwWall.array))), want, level);
  }
  const parts = meshesOf(makeWallCorner(THEMES.cyber2078));
  const look = parts.map((m) => [m.name, m.matrixWorld.elements.map((v) => +v.toFixed(5)), m.material.name, m.material.color.getHex(), m.material.emissive.getHex(), Array.from(m.geometry.attributes.position.array).map((v) => +v.toFixed(5))]);
  assert.equal(h(JSON.stringify(look)), '32b375b17b9335e8', 'esquina');
});
