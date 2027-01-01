import { test } from 'node:test';
import assert from 'node:assert/strict';

// Tercer bloque del decorado (2026-12-01): obstáculos de pista y borde del hoyo, por tema.
const ctx2d = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx2d()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d() }) };

const {
  BUMPER_BASE_H, bumperTop, makeBumper, makeMover, makeSpinner, MOVER_H, moverTop, OBSTACLE_CALLS, obstacleBudget,
  OBSTACLE_KINDS, SPINNER_H, SPINNER_LIFT, SPINNER_TOP,
} = await import('../src/game/render/assets/obstaculos.js');
const { CUP_RIM_BUDGET, CUP_RIM_CALLS, CUP_RIM_KINDS, CUP_RIM_REACH, CUP_RING_W, makeCupRim } = await import('../src/game/render/assets/bordeHoyo.js');
const { BALL_R, CUP_R, WALL_HALF } = await import('../src/game/physics.js');
const { ANTES: COURSES } = await import('./helpers/catalog.js');
const { THEMES } = await import('../src/game/themes.js');
const { qualityPreset } = await import('../src/game/render/quality.js');
const { getAsset, seededRng } = await import('../src/lab/assetRegistry.js');
const old = await import('../src/lab/assets/decorPatch.js');
await import('../src/lab/assets/decorExamples.js');

const THREE = await import('three');
const { mergeGeometries } = await import('three/examples/jsm/utils/BufferGeometryUtils.js');
const LEVELS = ['low', 'medium', 'high'];
// La Plaza de Las Ventas: sus piezas las cubre tests/ventas-piezas.test.js
const VENTAS = 'ventas';
const ALL = COURSES.filter((c) => c.theme !== VENTAS);
const radiiOf = (courses) => [...new Set(courses.flatMap((c) => c.bumpers.map((b) => b.r)))];
// la roca pequeña de El Gran Cañón (r 0,22) solo la lleva su familia (mine): las demás no llegan a ese tamaño
const RADII = radiiOf(ALL.filter((c) => c.theme !== 'granCanon')), CANON_RADII = radiiOf(ALL);
const radiiFor = (kind) => (kind === 'mine' ? CANON_RADII : RADII);
const LENS = [...new Set(ALL.flatMap((c) => c.spinners.map((s) => s.len)))];
const sizesOf = (courses) => [...new Set(courses.flatMap((c) => (c.movers ?? []).map((m) => `${m.w},${m.d}`)))].map((s) => s.split(',').map(Number));
// las filas de jugadores del estadio (3 o 4 en hilera, hasta 0,3 de fondo) solo las dibuja la familia stadium
// las hojas de péndulo de La Fortaleza de los Espectros (0,3 x 1) solo las dibuja la familia prison
// los bloques de La Tumba del Faraón (0,8 x 2,6, que salen del muro) solo los dibuja la familia scarab
const SIZES = sizesOf(ALL.filter((c) => !['stadium', 'fortaleza', 'tumba'].includes(c.theme)));
const PRISON_SIZES = [...SIZES, ...sizesOf(ALL.filter((c) => c.theme === 'fortaleza'))];
const STADIUM_SIZES = sizesOf(ALL.filter((c) => c.theme !== 'tumba'));
const SCARAB_SIZES = [...SIZES, ...sizesOf(ALL.filter((c) => c.theme === 'tumba'))];
const sizesFor = (kind) => (kind === 'stadium' ? STADIUM_SIZES : kind === 'prison' ? PRISON_SIZES : kind === 'scarab' ? SCARAB_SIZES : SIZES);
// medio grueso de las barras: el de las paredes y el propio de las barras de futbolín del estadio
const HALVES = [...new Set(ALL.flatMap((c) => c.spinners.map((s) => s.half ?? WALL_HALF)))];
const styles = Object.entries(THEMES).map(([id, t]) => [id, t.decor?.obstacles]);
// las fichas se miran en todos los temas; las mallas, sin la familia `toro` de Las Ventas (tests/ventas-piezas.test.js)
const piezas = styles.filter(([id]) => id !== VENTAS);
const KINDS = OBSTACLE_KINDS.filter((k) => k !== 'toro');
const triCount = (g) => (g.index?.count ?? g.attributes.position.count) / 3;
function cost(root) {
  const c = { tris: 0, calls: 0 };
  root.traverse((o) => {
    if (!o.isMesh) return;
    c.tris += triCount(o.geometry);
    c.calls++;
  });
  return c;
}
/** Finita, sin caras degeneradas y con las normales del lado de cada cara. */
function checkSurface(mesh, what) {
  const { position: p, normal } = mesh.geometry.attributes;
  for (const [k, at] of Object.entries(mesh.geometry.attributes)) for (const v of at.array) if (!Number.isFinite(v)) assert.fail(`${what}: ${k}`);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    const face = b.fromBufferAttribute(p, i + 1).sub(a).cross(c.fromBufferAttribute(p, i + 2).sub(a));
    if (!(face.length() > 1e-9)) assert.fail(`${what}: cara degenerada ${i / 3}`);
    let s = 0;
    for (let k = 0; k < 3; k++) s += face.dot(n.fromBufferAttribute(normal, i + k));
    if (!(s > 0)) assert.fail(`${what}: normal del revés ${i / 3}`);
  }
}
const bounds = (mesh) => (mesh.geometry.computeBoundingBox(), mesh.geometry.boundingBox);

/**
 * Corte de la malla con el plano y = h: un tramo [[x, z], [x, z]] por cada cara que lo cruza.
 */
function slice(mesh, h) {
  const p = mesh.geometry.attributes.position, out = [];
  for (let i = 0; i < p.count; i += 3) {
    const cut = [];
    for (let k = 0; k < 3; k++) {
      const a = i + k, b = i + ((k + 1) % 3), ya = p.getY(a) - h, yb = p.getY(b) - h;
      if (ya * yb >= 0) continue;
      const t = ya / (ya - yb);
      cut.push([p.getX(a) + (p.getX(b) - p.getX(a)) * t, p.getZ(a) + (p.getZ(b) - p.getZ(a)) * t]);
    }
    if (cut.length === 2) out.push(cut);
  }
  return out;
}
/** Distancia del eje al contorno del corte en la dirección `a` (lo más lejos que lo cruza; 0 si no lo cruza). */
function reach(cuts, a) {
  const dx = Math.cos(a), dz = Math.sin(a);
  let far = 0;
  for (const [[x0, z0], [x1, z1]] of cuts) {
    const ex = x1 - x0, ez = z1 - z0, det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-12) continue;
    const along = (x0 * ez - z0 * ex) / det, k = (x0 * dz - z0 * dx) / det;
    if (along > 0 && k >= -1e-9 && k <= 1 + 1e-9) far = Math.max(far, along);
  }
  return far;
}

/**
 * Huecos a la vista: rayos desde todo alrededor y desde arriba. Como las caras solo se dibujan por fuera, si lo primero
 * que toca un rayo es una cara por dentro, ahí se ve un agujero. Excepción: el reverso de un adorno pegado (tira, lunar
 * o puerta) no es un agujero. Se reconoce porque justo detrás, a menos de 3 cm, está la superficie de la pieza vista
 * por fuera; por dentro de un tubo abierto no la hay. Devuelve los rayos malos y los que dieron en algo.
 */
function gapsOf(mesh, size) {
  mesh.updateMatrixWorld(true);
  const pos = mesh.geometry.attributes.position, idx = mesh.geometry.index, n = idx ? idx.count : pos.count;
  const corners = Array.from({ length: n }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(mesh.matrixWorld));
  const tris = [];
  for (let i = 0; i + 2 < n; i += 3) tris.push(new THREE.Triangle(corners[i], corners[i + 1], corners[i + 2]));
  const normals = tris.map((t) => t.getNormal(new THREE.Vector3()));
  const boxes = tris.map((t) => new THREE.Box3().setFromPoints([t.a, t.b, t.c]).expandByScalar(0.031));
  const point = new THREE.Vector3(), rel = new THREE.Vector3(), center = new THREE.Vector3(0, 0.3, 0);
  let bad = 0, hit = 0;
  for (let a = 0; a < 8; a++) {
    for (const el of [8, 30, 50, 75]) {
      const an = (a / 8) * Math.PI * 2 + 0.13, e = (el * Math.PI) / 180;
      const dir = new THREE.Vector3(-Math.cos(an) * Math.cos(e), -Math.sin(e), -Math.sin(an) * Math.cos(e));
      const u = new THREE.Vector3(-Math.sin(an), 0, Math.cos(an)), v = new THREE.Vector3().crossVectors(u, dir);
      const rays = Array.from({ length: 25 * 15 }, (_, k) => {
        const x = Math.floor(k / 15) - 12, y = (k % 15) - 7;
        return { ray: new THREE.Ray(new THREE.Vector3(0, 0.3, 0).addScaledVector(dir, -4).addScaledVector(u, (x / 12) * size).addScaledVector(v, (y / 7) * 0.55), dir), dist: Infinity, tri: -1 };
      });
      // los rayos van en paralelo y en rejilla: cada triángulo solo se prueba con los que caen en su sombra sobre ella
      tris.forEach((t, i) => {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const p of [t.a, t.b, t.c]) {
          rel.subVectors(p, center);
          const x = (rel.dot(u) / size) * 12, y = (rel.dot(v) / 0.55) * 7;
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
        for (let x = Math.max(-12, Math.ceil(x0 - 1e-6)); x <= Math.min(12, x1 + 1e-6); x++) {
          for (let y = Math.max(-7, Math.ceil(y0 - 1e-6)); y <= Math.min(7, y1 + 1e-6); y++) {
            const r = rays[(x + 12) * 15 + y + 7];
            if (!r.ray.intersectTriangle(t.a, t.b, t.c, false, point)) continue;
            const dist = point.distanceTo(r.ray.origin);
            if (dist < r.dist) (r.dist = dist), (r.tri = i);
          }
        }
      });
      for (const r of rays) {
        if (r.tri < 0) continue;
        hit++;
        if (normals[r.tri].dot(dir) <= 0) continue;
        const inward = normals[r.tri].clone().negate();
        const under = new THREE.Ray(r.ray.at(r.dist, new THREE.Vector3()).addScaledVector(inward, 1e-4), inward);
        const backed = tris.some((t, i) => normals[i].dot(inward) < 0 && boxes[i].containsPoint(under.origin)
          && under.intersectTriangle(t.a, t.b, t.c, false, point) && point.distanceTo(under.origin) <= 0.03);
        if (!backed) bad++;
      }
    }
  }
  return { bad, hit };
}

test('huecos: el control ve un agujero en un tubo con un escalón sin cerrar, y no lo ve en un cuerpo cerrado', () => {
  const open = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.5, 12, 1, true).translate(0, 0.25, 0), new THREE.MeshBasicMaterial());
  const shut = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.5, 12).translate(0, 0.25, 0), new THREE.MeshBasicMaterial());
  assert.ok(gapsOf(open, 0.4).bad > 20);
  assert.equal(gapsOf(shut, 0.4).bad, 0);
  // tres tubos de distinto radio, uno sobre otro y sin cerrar el escalón: el fallo del eje de las aspas (captura del usuario)
  const parts = [[0.234, 0.1, 0.05], [0.203, 0.4, 0.3], [0.239, 0.06, 0.53]].map(([r, h, y]) => new THREE.CylinderGeometry(r, r, h, 10, 1, true).translate(0, y, 0));
  const step = new THREE.Mesh(mergeGeometries([...parts, new THREE.SphereGeometry(0.2, 10, 6).translate(0, 0.62, 0)]), new THREE.MeshBasicMaterial());
  assert.ok(gapsOf(step, 0.4).bad > 0, 'el escalón abierto se detecta');
});

// los bloques de tamaño intermedio se montan igual: bastan el más pequeño, el más ancho y el más hondo
const extremes = (sizes) => {
  const by = (f) => sizes.reduce((a, b) => (f(b) > f(a) ? b : a));
  return [...new Set([by(([w, d]) => -w * d), by(([w]) => w), by(([, d]) => d)])];
};

test('huecos: en ninguna seta, aspa ni bloque se ve una cara por dentro (todas las familias y calidades)', () => {
  const kinds = new Map(piezas.map(([, s]) => [s.kind, s]));
  assert.equal(kinds.size, KINDS.length);
  for (const [kind, style] of kinds) {
    for (const level of LEVELS) {
      const pieces = [
        ...[Math.min(...radiiFor(kind)), Math.max(...radiiFor(kind))].map((r, index) => ['seta', makeBumper({ r, level, style, index }), r * 1.3]),
        ...[Math.min(...LENS), Math.max(...LENS)].map((len) => ['aspa', makeSpinner({ len, level, style }), len / 2 + 0.1]),
        ...(level === 'low' ? extremes(sizesFor(kind)).map(([w, d]) => ['bloque', makeMover({ w, d, style }), Math.max(w, d) / 2 + 0.2]) : []),
      ];
      for (const [what, g, size] of pieces) {
        const { bad, hit } = gapsOf(g.children[0], size);
        assert.ok(hit > 300, `${what} ${kind}: solo ${hit} rayos`);
        assert.equal(bad, 0, `${what} ${kind} ${level}: ${bad} de ${hit} rayos ven un hueco`);
      }
    }
  }
});

test('fichas: cada tema tiene sus obstáculos y su borde de hoyo, y se usan todas las familias y dibujos', () => {
  for (const [id, theme] of Object.entries(THEMES)) {
    const { obstacles: o, cupRim: c } = theme.decor ?? {};
    assert.ok(o && OBSTACLE_KINDS.includes(o.kind), `${id}: obstáculos`);
    assert.ok(o.colors.length >= 2 && o.warn.length === 2 && o.warn[0] !== o.warn[1], id);
    for (const k of ['body', 'trim', 'glow', 'warnGlow', ...(['mushroom', 'totem', 'buoy', 'cactus'].includes(o.kind) ? ['wood'] : []), ...(o.kind === 'buoy' ? ['lamp'] : [])]) {
      assert.ok(Number.isFinite(o[k]), `${id}: obstacles.${k}`);
    }
    assert.ok(c && CUP_RIM_KINDS.includes(c.kind), `${id}: borde`);
    for (const k of ['ring', 'ringGlow', 'a', 'b', 'c', 'tip', 'glow', 'pulse']) assert.ok(Number.isFinite(c[k]), `${id}: cupRim.${k}`);
    assert.ok(c.pulse >= 0 && c.pulse <= 0.5);
    if (theme.lava) assert.equal(c.kind, 'magma', id);
    if (theme.neon) assert.ok(['tech', 'arcade'].includes(c.kind), id); // 'arcade': el tema neon unificado
  }
  assert.deepEqual([...new Set(styles.map(([, s]) => s.kind))].sort(), [...OBSTACLE_KINDS].sort());
  assert.deepEqual([...new Set(Object.values(THEMES).map((t) => t.decor.cupRim.kind))].sort(), [...CUP_RIM_KINDS].sort());
});

// ---------- setas ----------
// la seta que miden los dos tests, hecha una vez
const medidas = new Map();
const seta = (id, level, style, r, index) => {
  const key = `${id}|${level}|${r}|${index}`;
  if (!medidas.has(key)) medidas.set(key, makeBumper({ r, level, style, index }));
  return medidas.get(key);
};
test('setas: presupuesto, 1 malla con su propio material, superficie correcta e iguales cada vez', () => {
  for (const [id, style] of piezas) {
    for (const level of LEVELS) {
      for (const r of radiiFor(style.kind)) {
        for (const index of [0, 1, 2]) {
          const g = seta(id, level, style, r, index), what = `${id} ${level} r=${r} #${index}`;
          const c = cost(g);
          assert.equal(c.calls, OBSTACLE_CALLS);
          assert.ok(c.tris <= obstacleBudget(style, 'bumper')[level], `${what}: ${c.tris}`);
          checkSurface(g.children[0], what);
          const again = makeBumper({ r, level, style, index });
          assert.deepEqual(g.children[0].geometry.attributes.position.array, again.children[0].geometry.attributes.position.array);
          assert.notEqual(g.userData.mats[0], again.userData.mats[0], 'cada una se transparenta sola');
          assert.ok(g.userData.mats[0].transparent && g.children[0].material === g.userData.mats[0]);
        }
      }
    }
  }
});

test('setas: lo que se ve es lo que choca (radio a la altura de la bola) y el sombrero sobresale como antes', () => {
  for (const [id, style] of piezas) {
    for (const level of LEVELS) {
      for (const r of radiiFor(style.kind)) {
        const mesh = seta(id, level, style, r, 1).children[0], what = `${id} ${level} r=${r}`;
        const p = mesh.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const d = Math.hypot(p.getX(i), p.getZ(i)), y = p.getY(i);
          if (!(d <= r * (y <= BUMPER_BASE_H + 1e-6 ? 1.06 : 1.26) + 1e-6)) assert.fail(`${what}: ${(d / r).toFixed(3)} r a ${y.toFixed(2)} m`);
        }
        const box = bounds(mesh);
        assert.ok(Math.abs(box.min.y) < 1e-6 && box.max.y <= bumperTop(style, r) + 0.02, `${what}: alto ${box.max.y.toFixed(3)}`);
        // en todas las direcciones hay pared cerca del radio de choque, a la altura del centro de la bola
        // (también en el centro de cada cara, que es lo más hundido): como mucho, 4 cm de hueco
        const cuts = slice(mesh, BALL_R + 0.0007);
        for (let k = 0; k < 96; k++) {
          const d = reach(cuts, (k / 96) * Math.PI * 2 + 0.003);
          assert.ok(r - d <= 0.04, `${what}: hueco de ${((r - d) * 100).toFixed(1)} cm`);
        }
      }
    }
  }
});

// ---------- aspas ----------
test('aspas: presupuesto, 1 malla, miden lo que chocan a lo largo de toda la barra y llevan los dos colores de aviso', () => {
  for (const [id, style] of piezas) {
    for (const level of LEVELS) {
      for (const [len, half] of LENS.flatMap((l) => (style.kind === 'stadium' ? HALVES : [WALL_HALF]).map((h) => [l, h]))) {
        const g = makeSpinner({ len, level, style, half }), mesh = g.children[0], what = `${id} ${level} len=${len} half=${half}`;
        const c = cost(g);
        assert.equal(c.calls, OBSTACLE_CALLS);
        assert.ok(c.tris <= obstacleBudget(style, 'spinner')[level], `${what}: ${c.tris}`);
        checkSurface(mesh, what);
        const box = bounds(mesh), { position: p, color } = mesh.geometry.attributes;
        assert.ok(Math.abs(box.max.x - len / 2) < 1e-6 && Math.abs(box.min.x + len / 2) < 1e-6, `${what}: largo`);
        assert.ok(box.max.y <= SPINNER_TOP + 1e-6);
        const bar = new Set();
        for (let i = 0; i < p.count; i++) {
          const x = Math.abs(p.getX(i));
          if (x <= 0.27) continue; // eje
          // los adornos suben por encima de la barra, nunca a los lados
          assert.ok(Math.abs(p.getZ(i)) <= half + 0.0035, `${what}: barra`);
          const key = [color.getX(i), color.getY(i), color.getZ(i)].map((v) => v.toFixed(3)).join();
          bar.add(key);
        }
        for (const hex of style.warn) {
          const c = new THREE.Color(hex);
          assert.ok(bar.has([c.r, c.g, c.b].map((v) => v.toFixed(3)).join()), `${what}: falta un color de aviso`);
        }
        const lum = style.warn.map((hex) => new THREE.Color(hex)).map((c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b).sort((a, z) => z - a);
        assert.ok((lum[0] + 0.05) / (lum[1] + 0.05) >= 1.9, `${id}: los colores de aviso se parecen`);
        // a la altura de la bola la barra tiene su grueso en todo el largo: como mucho, 1,2 cm de hueco por lado
        const cuts = slice(mesh, BALL_R + 0.0007);
        for (let k = 0; k <= 40; k++) {
          const x = (len / 2 - 0.012) * (-1 + k / 20) + 0.0003;
          const z = cuts.filter(([a, c]) => (a[0] - x) * (c[0] - x) <= 0 && a[0] !== c[0]).map(([a, c]) => a[1] + ((c[1] - a[1]) * (x - a[0])) / (c[0] - a[0]));
          assert.ok(z.length && Math.max(...z) >= half - 0.012 && Math.min(...z) <= 0.012 - half, `${what}: hueco en x=${x.toFixed(2)}`);
        }
      }
    }
  }
});

// ---------- bloques ----------
test('bloques: presupuesto, 1 malla y su planta de choque (4 cm de hueco y 1,2 cm de adorno como mucho)', () => {
  for (const [id, style] of piezas) {
    for (const [w, d] of sizesFor(style.kind)) {
      const g = makeMover({ w, d, style }), mesh = g.children[0], what = `${id} ${w}x${d}`;
      const c = cost(g);
      assert.equal(c.calls, OBSTACLE_CALLS);
      assert.ok(LEVELS.every((l) => c.tris <= obstacleBudget(style, 'mover')[l]), `${what}: ${c.tris}`);
      checkSurface(mesh, what);
      const box = bounds(mesh);
      for (const [got, want, axis] of [[box.max.x, w / 2, 'x'], [-box.min.x, w / 2, 'x'], [box.max.z, d / 2, 'z'], [-box.min.z, d / 2, 'z']]) {
        assert.ok(got >= want - 1e-6 && got <= want + 0.012, `${what}: ${axis} ${got} en vez de ${want}`);
      }
      assert.ok(Math.abs(box.min.y) < 1e-6 && box.max.y >= MOVER_H - 0.005 && box.max.y <= moverTop(style) + 1e-6, `${what}: alto ${box.max.y}`);
      // a la altura de la bola, la pared está en su sitio en todo el contorno, esquinas incluidas
      const cuts = slice(mesh, BALL_R + 0.0007);
      for (let k = 0; k < 120; k++) {
        const a = (k / 120) * Math.PI * 2 + 0.003, cos = Math.abs(Math.cos(a)), sin = Math.abs(Math.sin(a));
        const want = Math.min(w / 2 / cos, d / 2 / sin), gap = want - reach(cuts, a);
        assert.ok(gap <= 0.04, `${what}: hueco de ${(gap * 100).toFixed(1)} cm`);
      }
    }
  }
});

// ---------- borde del hoyo ----------
test('borde del hoyo: presupuesto, 1 llamada, plano, mira hacia arriba y no entra en el hoyo', () => {
  for (const [id, theme] of Object.entries(THEMES)) {
    const style = theme.decor.cupRim;
    let before = 0;
    for (const level of LEVELS) {
      const rim = makeCupRim({ level, style }), mesh = rim.group.children[0], what = `${id} ${level} (${style.kind})`;
      const c = cost(rim.group);
      assert.equal(c.calls, CUP_RIM_CALLS);
      assert.ok(c.tris <= CUP_RIM_BUDGET[level] && c.tris >= before, `${what}: ${c.tris}`);
      before = c.tris;
      checkSurface(mesh, what);
      const { position: p, normal } = mesh.geometry.attributes;
      for (let i = 0; i < p.count; i++) {
        assert.equal(p.getY(i), 0);
        assert.equal(normal.getY(i), 1);
        assert.ok(Math.hypot(p.getX(i), p.getZ(i)) <= CUP_R + CUP_RIM_REACH, `${what}: llega demasiado lejos`);
      }
      // ningún triángulo del dibujo tapa el hoyo: se mira el punto más cercano de cada arista al centro
      for (let i = 0; i < p.count; i += 3) {
        for (let k = 0; k < 3; k++) {
          const a = i + k, b = i + ((k + 1) % 3), ax = p.getX(a), az = p.getZ(a), dx = p.getX(b) - ax, dz = p.getZ(b) - az;
          const t = Math.max(0, Math.min(1, -(ax * dx + az * dz) / (dx * dx + dz * dz)));
          assert.ok(Math.hypot(ax + dx * t, az + dz * t) >= CUP_R * 0.985, `${what}: entra en el hoyo`);
        }
      }
      assert.ok(mesh.material.transparent && !mesh.material.depthWrite && mesh.material.polygonOffset);
      assert.deepEqual(p.array, makeCupRim({ level, style }).group.children[0].geometry.attributes.position.array);
    }
  }
});

test('borde del hoyo: el aro va entero y lo último (encima del dibujo), y contrasta con el césped de su tema', async () => {
  const lum = (hex) => {
    const c = new THREE.Color(hex);
    return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  };
  for (const [id, theme] of Object.entries(THEMES)) {
    const style = theme.decor.cupRim;
    for (const [level, segs] of [['low', 24], ['medium', 32], ['high', 40]]) {
      const p = makeCupRim({ level, style }).group.children[0].geometry.attributes.position;
      for (let i = p.count - segs * 6; i < p.count; i++) {
        const r = Math.hypot(p.getX(i), p.getZ(i));
        assert.ok(Math.abs(r - CUP_R) < 1e-6 || Math.abs(r - CUP_R - CUP_RING_W) < 1e-6, `${id} ${level}`);
      }
    }
    // relación de contraste (WCAG) del aro con el color más parecido del césped; en neón el aro es el de siempre
    if (theme.neon) {
      if (style.kind === 'tech') assert.equal(style.ring, theme.neon[0], id); // el arcade lleva el suyo
      continue;
    }
    const ratio = Math.min(...theme.grass.map((g) => {
      const [a, b] = [lum(style.ring), lum(g)].sort((x, y) => y - x);
      return (a + 0.05) / (b + 0.05);
    }));
    const today = Math.min(...theme.grass.map((g) => (1.05) / (lum(g) + 0.05)));
    assert.ok(ratio >= Math.min(3, today * 0.9), `${id}: contraste ${ratio.toFixed(2)} (hoy ${today.toFixed(2)})`);
  }
});

test('borde del hoyo: late sin salto, dentro de su margen, y el sombreador recibe el latido', async () => {
  for (const [id, theme] of Object.entries(THEMES)) {
    const style = theme.decor.cupRim, rim = makeCupRim({ level: 'low', style });
    const mesh = rim.group.children[0], { pulse } = mesh.userData;
    for (const t of [0, 0.7, 1.9, 60, 119.99, 1e5]) {
      rim.update(t);
      assert.ok(pulse.value <= 1 + 1e-9 && pulse.value >= 1 - style.pulse - 1e-9, id);
    }
    rim.update(120 - 1e-4);
    const before = pulse.value;
    rim.update(120 + 1e-4);
    assert.ok(Math.abs(before - pulse.value) < 1e-3);
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    mesh.material.onBeforeCompile(sh);
    assert.equal(sh.uniforms.uPulse, pulse);
    assert.ok(sh.fragmentShader.includes('uniform float uPulse;') && sh.fragmentShader.includes('vGlow * uPulse;'));
    rim.dispose();
  }
});

// ---------- coste por hoyo y laboratorio ----------
test('cada hoyo, con sus obstáculos y su borde, gasta menos triángulos y llamadas que antes en todas las calidades', () => {
  for (const course of ALL) {
    const theme = THEMES[course.theme], { obstacles: style, cupRim } = theme.decor;
    const sum = (parts) => parts.map(cost).reduce((a, c) => ({ tris: a.tris + c.tris, calls: a.calls + c.calls }), { tris: 0, calls: 0 });
    const before = sum([
      ...course.bumpers.map((b, i) => old.oldBumper(b.r, theme, i)),
      ...course.spinners.map((s) => old.oldSpinner(s.len, theme)),
      ...(course.movers ?? []).map((m) => old.oldMover(m.w, m.d)),
      old.oldCupRim(theme),
    ]);
    for (const level of LEVELS) {
      const after = sum([
        ...course.bumpers.map((b, index) => makeBumper({ r: b.r, level, style, index })),
        ...course.spinners.map((s, index) => makeSpinner({ len: s.len, level, style, index })),
        ...(course.movers ?? []).map((m, index) => makeMover({ w: m.w, d: m.d, style, index })),
        ...(cupRim.plain ? [] : [makeCupRim({ level, style: cupRim }).group]), // con `plain`, course.js no lo dibuja
      ]);
      assert.ok(after.tris < before.tris && after.calls < before.calls, `${course.name} ${level}: ${JSON.stringify({ before, after })}`);
    }
  }
});

test('laboratorio: obstáculos y borde del hoyo salen en todos los temas, con antes y después animados', () => {
  for (const id of ['obstacles', 'cup-rim']) {
    const asset = getAsset(id);
    for (const [themeId, sceneTheme] of Object.entries(THEMES)) {
      for (const level of LEVELS) {
        const preset = { level, ...qualityPreset(level), sceneTheme };
        for (const make of [asset.makeOld, asset.makeNew]) {
          const side = make(seededRng(1), preset);
          assert.ok(side, `${id} ${themeId} ${level}`);
          side.userData.wall.update(1.5, 0.016);
          assert.ok(cost(side.userData.lab.measure).tris > 0);
        }
      }
    }
  }
});
