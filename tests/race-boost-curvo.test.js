// Turbos del modo carrera: uno por marca de la foto, curvos (piezas convexas que siguen la pista) y con la física
// del servidor idéntica a la del cliente.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { raceCourse } from '../src/game/race/raceCourse.js';
import { KART_TRACK as T } from '../src/game/race/kartTrack.data.js';
import { onBoost } from '../src/game/physics.js';
import { onBoost as onBoostServer } from '../supabase/functions/submit-hole/game/physics.js';

// las 9 marcas rojas de la foto (metros del juego); BOOST_MARKS de trace.py
const MARKS = [[-31.99, -1.25], [-22.39, 16.41], [-3.68, 3.61], [8.9, -5.65], [10.57, 12.76], [20.34, -18.43], [23.69, -9.26], [24.93, 0.98], [34.05, 7.11]];
const course = raceCourse({ slot: 0 });
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const near = (p) => Math.min(...T.center.map((c) => dist(c, p)));

const inRing = (ring, x, z) => {
  let ins = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ins = !ins;
  }
  return ins;
};
const onTrack = (x, z) => inRing(T.outline, x, z) && !T.islands.some((h) => inRing(h, x, z));

test('hay 9 turbos y cada uno es el tramo de línea central más cercano a su marca', () => {
  assert.equal(course.boosts.length, 9);
  course.boosts.forEach((b, k) => {
    // el centro del turbo está en la línea central, en su punto más cercano a la marca (la línea central va cada 0,5 m en kartTrack)
    assert.ok(near([b.x, b.z]) < 0.26, `turbo ${k + 1}: centro sobre la línea central`);
    const dMark = dist([b.x, b.z], MARKS[k]);
    assert.ok(dMark < 3, `turbo ${k + 1}: a ${dMark.toFixed(2)} m de su marca`);
    // y no hay ningún punto de la línea central (el turbo no puede salirse de la pista) más cerca de la marca que su centro
    assert.ok(near(MARKS[k]) >= dMark - 0.26, `turbo ${k + 1}: es lo más cerca que se puede estar de la marca`);
  });
  // seis de las nueve marcas están a menos de 0,55 m del centro; las otras (R1, R5, R8, R9) quedan fuera de la pista en la foto
  assert.ok(course.boosts.filter((b, k) => dist([b.x, b.z], MARKS[k]) < 0.55).length >= 5);
});

test('las piezas de cada turbo están dentro de la pista y son convexas y contiguas', () => {
  for (const b of course.boosts) {
    assert.ok(b.pieces.length >= 2 && b.pieces.length <= 4);
    b.pieces.forEach((pc, k) => {
      assert.equal(pc.p.length, 4);
      for (const [x, z] of pc.p) assert.ok(onTrack(x, z), `vértice (${x}, ${z}) fuera de la pista`);
      const cr = pc.p.map((a, i) => { const bb = pc.p[(i + 1) % 4], c = pc.p[(i + 2) % 4]; return (bb[0] - a[0]) * (c[1] - bb[1]) - (bb[1] - a[1]) * (c[0] - bb[0]); });
      assert.ok(cr.every((c) => c > 0) || cr.every((c) => c < 0), 'convexa');
      assert.ok(Math.abs(Math.hypot(...pc.dir) - 1) < 0.01);
      if (k) assert.deepEqual([b.pieces[k - 1].p[1], b.pieces[k - 1].p[2]], [pc.p[0], pc.p[3]], 'comparte el borde con la anterior');
      for (const [x, z] of pc.p) assert.ok(dist([x, z], [b.x, b.z]) <= b.r, 'dentro del radio de descarte');
    });
  }
});

test('un punto dentro de un turbo curvo recibe el impulso en la dirección local de su pieza', () => {
  let curvos = 0;
  for (const b of course.boosts) {
    const dirs = new Set();
    for (const pc of b.pieces) {
      const cx = pc.p.reduce((a, q) => a + q[0], 0) / 4, cz = pc.p.reduce((a, q) => a + q[1], 0) / 4;
      const hit = onBoost(course, cx, cz);
      assert.ok(hit, 'el centro de la pieza es turbo');
      assert.deepEqual(hit.dir, pc.dir);
      assert.equal(hit.speed, 18);
      dirs.add(pc.dir.join());
    }
    if (dirs.size > 1) curvos++;
  }
  assert.ok(curvos >= 5, `turbos con la dirección girando: ${curvos}`);
  // fuera de todos los turbos no hay empujón: 3 m a un lado del centro de cada uno
  for (const b of course.boosts) assert.equal(onBoost(course, b.x + 8, b.z + 8), undefined);
  // el rectángulo viejo (cuadrado girado) ya no vale: la esquina del AABB que queda fuera de las piezas no empuja
  for (const b of course.boosts) {
    const out = [[b.w / 2, b.d / 2], [-b.w / 2, b.d / 2], [b.w / 2, -b.d / 2], [-b.w / 2, -b.d / 2]].map(([x, z]) => [b.x + x * 1.05, b.z + z * 1.05]);
    for (const [x, z] of out) {
      const inPiece = b.pieces.some((pc) => !!onBoost({ boosts: [{ x: b.x, z: b.z, r: b.r, pieces: [pc] }] }, x, z));
      assert.equal(!!onBoost(course, x, z), inPiece);
    }
  }
});

test('la copia de la física del servidor es idéntica en lo relativo a los turbos', () => {
  const body = (src) => {
    const a = src.indexOf('const inConvex'), z = src.indexOf('export function inSand');
    return src.slice(a, z);
  };
  const cli = readFileSync(new URL('../src/game/physics.js', import.meta.url), 'utf8');
  const srv = readFileSync(new URL('../supabase/functions/submit-hole/game/physics.js', import.meta.url), 'utf8');
  assert.ok(body(cli).includes('export function onBoost'));
  assert.equal(body(srv), body(cli));
  assert.equal(srv, cli);
  for (let i = 0; i < 400; i++) {
    const x = -40 + Math.random() * 80, z = -25 + Math.random() * 50;
    assert.equal(onBoostServer(course, x, z), onBoost(course, x, z));
  }
});
