// La Gran Operación: glóbulos rojos, huesos y cápsulas (familia surgery de obstaculos.js). Lo que se ve es lo que choca.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BALL_R, WALL_HALF } from '../src/game/physics.js';
import { bumperTop, makeBumper, makeMover, makeMoverTrack, makeSpinner, moverTop, obstacleBudget, OBSTACLE_CALLS, OBSTACLE_KINDS, SPINNER_TOP } from '../src/game/render/assets/obstaculos.js';

// ficha propia: la prueba no depende de los colores del tema
const style = { kind: 'surgery', colors: [0xd3202a, 0xc21a26, 0xdf2f33], body: 0xf3e8cf, trim: 0xb9c3c9, wood: 0xf39a1f, warn: [0xffc52e, 0x23262a], glow: 0.08, warnGlow: 0.15 };
const LEVELS = ['low', 'medium', 'high'], RADII = [0.3, 0.38, 0.4, 0.45], LENS = [1.1, 1.6, 2.6, 3.4], SIZES = [[0.4, 0.9], [0.9, 0.4], [0.6, 0.6], [1.8, 0.5]];
const EPS = 1e-6;

const meshesOf = (g) => { const out = []; g.traverse((o) => o.isMesh && out.push(o)); return out; };
const points = (mesh) => {
  const p = mesh.geometry.attributes.position;
  return Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)]);
};
/** Tramos [[x, z], [x, z]] del corte de la malla a la altura h. */
function slice(mesh, h) {
  const pts = points(mesh), out = [];
  for (let i = 0; i < pts.length; i += 3) {
    const cut = [];
    for (let k = 0; k < 3; k++) {
      const a = pts[i + k], b = pts[i + ((k + 1) % 3)], ya = a[1] - h, yb = b[1] - h;
      if (ya * yb < 0) { const t = ya / (ya - yb); cut.push([a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t]); }
    }
    if (cut.length === 2) out.push(cut);
  }
  return out;
}
/** Hasta dónde llega el corte desde el centro en la dirección a. */
function reach(cuts, a) {
  const dx = Math.cos(a), dz = Math.sin(a);
  let far = 0;
  for (const [[x0, z0], [x1, z1]] of cuts) {
    const ex = x1 - x0, ez = z1 - z0, det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-12) continue;
    const along = (x0 * ez - z0 * ex) / det, k = (x0 * dz - z0 * dx) / det;
    if (k >= -1e-9 && k <= 1 + 1e-9) far = Math.max(far, along);
  }
  return far;
}
const BALL_Y = BALL_R + 0.0007; // casi a la altura del centro de la bola, sin cortar justo por un anillo de vértices
/** Una malla, dentro del presupuesto, sin caras degeneradas ni normales del revés, igual cada vez y con material propio. */
function checkPiece(make, piece, level, what) {
  const g = make(), [mesh, ...rest] = meshesOf(g), pts = points(mesh), n = mesh.geometry.attributes.normal;
  assert.ok(mesh && rest.length === 0 && OBSTACLE_CALLS === 1, `${what}: una malla`);
  assert.ok(!Array.isArray(mesh.material) && mesh.material.transparent && g.userData.mats[0] === mesh.material, what);
  assert.ok(pts.length / 3 <= obstacleBudget(style, piece)[level], `${what}: ${pts.length / 3} triángulos`);
  for (let i = 0; i < pts.length; i += 3) {
    const [a, b, c] = pts.slice(i, i + 3).map((p) => new THREE.Vector3(...p)), f = b.sub(a).cross(c.sub(a));
    assert.ok(f.length() > 1e-9, `${what}: cara sin área`);
    for (let k = 0; k < 3; k++) assert.ok(f.dot(new THREE.Vector3().fromBufferAttribute(n, i + k)) > 0, `${what}: normal del revés`);
  }
  const again = make();
  assert.deepEqual(mesh.geometry.attributes.position.array, meshesOf(again)[0].geometry.attributes.position.array);
  assert.notEqual(again.userData.mats[0], mesh.material, `${what}: cada pieza se transparenta sola`);
  return { mesh, pts };
}

test('la familia surgery existe y no lleva raíles', () => {
  assert.ok(OBSTACLE_KINDS.includes('surgery'));
  assert.equal(makeMoverTrack({ w: 0.4, d: 0.9, axis: 'z', range: 0.5 }, style), null);
});

test('glóbulo rojo: su canto a la altura de la bola es el radio de choque y nada se sale por ahí', () => {
  for (const level of LEVELS) for (const r of RADII) for (const index of [0, 1, 2, 3, 4]) {
    const what = `${level} r=${r} #${index}`, { mesh, pts } = checkPiece(() => makeBumper({ r, level, style, index }), 'bumper', level, what);
    const low = Math.max(...pts.filter((p) => p[1] <= 2 * BALL_R).map(([x, , z]) => Math.hypot(x, z)));
    assert.ok(Math.abs(low - r) < EPS, `${what}: mide ${low}`);
    assert.ok(pts.every(([x, , z]) => Math.hypot(x, z) <= r * 1.06), `${what}: el de arriba se sale`);
    const ys = pts.map((p) => p[1]);
    assert.ok(Math.abs(Math.min(...ys)) < EPS && Math.max(...ys) <= bumperTop(style, r), `${what}: alto`);
    const cuts = slice(mesh, BALL_Y);
    for (let k = 0; k < 96; k++) assert.ok(r - reach(cuts, (k / 96) * Math.PI * 2 + 0.003) <= 0.01, `${what}: hueco`);
  }
});

test('glóbulo rojo: el de encima tiene un hoyuelo hundido y más oscuro que el borde', () => {
  const mesh = makeBumper({ r: 0.4, level: 'medium', style }).children[0], { position: p, color: c } = mesh.geometry.attributes;
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 2, 0), new THREE.Vector3(0, -1, 0));
  mesh.updateMatrixWorld(true);
  const lum = (i) => c.getX(i) + c.getY(i) + c.getZ(i), [hit] = ray.intersectObject(mesh, false);
  let top = 0;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > p.getY(top)) top = i;
  assert.ok(hit.point.y < p.getY(top) - 0.06, 'hundido');
  assert.ok(lum(hit.face.a) < lum(top) * 0.7, 'oscuro');
});

test('hueso: no se sale de la cápsula de choque y la llena a la altura de la bola', () => {
  for (const level of LEVELS) for (const len of LENS) for (const half of [WALL_HALF, 0.12]) {
    const what = `${level} len=${len} half=${half}`, { mesh, pts } = checkPiece(() => makeSpinner({ len, level, style, half }), 'spinner', level, what);
    for (const [x, y, z] of pts) {
      const past = Math.max(0, Math.abs(x) - len / 2);
      assert.ok(Math.hypot(past, z) <= half + 0.01 + EPS, `${what}: se sale en ${x.toFixed(2)}, ${z.toFixed(2)}`);
      assert.ok(y >= 0 && y <= SPINNER_TOP, what);
    }
    assert.ok(Math.abs(Math.max(...pts.map((p) => p[0])) - len / 2) < EPS, `${what}: largo`);
    const cuts = slice(mesh, BALL_Y);
    for (let k = 0; k <= 60; k++) {
      const x = (len / 2 - 0.012) * (k / 30 - 1) + 0.0003;
      const z = cuts.filter(([a, c]) => (a[0] - x) * (c[0] - x) <= 0 && a[0] !== c[0]).map(([a, c]) => a[1] + ((c[1] - a[1]) * (x - a[0])) / (c[0] - a[0]));
      assert.ok(z.length && Math.max(...z) >= half - 0.012 && Math.min(...z) <= 0.012 - half, `${what}: hueco en x=${x.toFixed(2)}`);
    }
  }
});

test('hueso: visto desde arriba, la caña es más estrecha que las cabezas y es del color del hueso', () => {
  const len = 2.6, mesh = makeSpinner({ len, level: 'high', style }).children[0], { color: c } = mesh.geometry.attributes, pts = points(mesh);
  const width = (x0, x1) => Math.max(...pts.filter(([x, y]) => x >= x0 && x <= x1 && y > 0.18).map((p) => Math.abs(p[2])));
  assert.ok(width(0.2, 0.7) < width(1.1, 1.3) * 0.7, 'cintura');
  const head = pts.findIndex(([x, y]) => x > 1.1 && y > 0.36);
  assert.ok(c.getX(head) > 0.7 && c.getX(head) > c.getZ(head), 'marfil');
});

test('cápsula: llena su caja de choque, con las esquinas apenas redondeadas y sin salirse', () => {
  for (const level of LEVELS) for (const [w, d] of SIZES) {
    const what = `${level} ${w}x${d}`, { mesh, pts } = checkPiece(() => makeMover({ w, d, level, style }), 'mover', level, what);
    for (const [x, y, z] of pts) assert.ok(Math.abs(x) <= w / 2 + EPS && Math.abs(z) <= d / 2 + EPS && y >= -EPS && y <= moverTop(style), `${what}: se sale`);
    const cuts = slice(mesh, BALL_Y);
    for (let k = 0; k < 180; k++) {
      const a = (k / 180) * Math.PI * 2 + 0.003, box = Math.min(w / 2 / Math.abs(Math.cos(a)), d / 2 / Math.abs(Math.sin(a)));
      assert.ok(box - reach(cuts, a) <= 0.06, `${what}: hueco de ${box - reach(cuts, a)}`);
    }
  }
});

test('cápsula: una mitad naranja y otra blanca, a lo largo del lado mayor', () => {
  for (const [w, d] of SIZES.slice(0, 2)) {
    const mesh = makeMover({ w, d, style }).children[0], { color: c } = mesh.geometry.attributes, tint = [[], []];
    points(mesh).forEach(([x, y, z], i) => {
      const u = w > d ? x : -z;
      if (Math.abs(u) > 0.35 && y < 0.3) tint[u > 0 ? 0 : 1].push(c.getZ(i) / c.getX(i));
    });
    assert.ok(tint.every((t) => t.length) && Math.max(...tint[0]) < 0.2 && Math.min(...tint[1]) > 0.95, `${w}x${d}`);
  }
});
