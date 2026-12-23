// La cara de atrás de las rampas (el labio visto desde detrás) es una pared: la bola que llega por detrás rebota y
// no entra en la cuña. Por el pie se sigue subiendo y saltando, y en el aire, por encima de la rampa, se pasa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BALL_R, DT, isMoving, segmentsOf, step } from '../src/game/physics.js';
import { COURSES } from '../src/game/courses.js';

const ALL = COURSES;
const len = (r) => (r.dir[0] !== 0 ? r.w : r.d);
const across = (r) => (r.dir[0] !== 0 ? r.d : r.w);
const along = (r, x, z) => (x - r.x) * r.dir[0] + (z - r.z) * r.dir[1] + len(r) / 2;
const lateral = (r, x, z) => (x - r.x) * r.dir[1] - (z - r.z) * r.dir[0];
/** Punto a `a` del pie (a lo largo) y `l` del eje (a lo ancho). */
const at = (r, a, l = 0) => [r.x + r.dir[0] * (a - len(r) / 2) + r.dir[1] * l, r.z + r.dir[1] * (a - len(r) / 2) - r.dir[0] * l];

/** Pista de prueba: un cuadrado de 24 m con una rampa en el centro y sus paredes laterales (como ramp() de courses.js). */
function lab(r) {
  const hw = across(r) / 2, hl = len(r) / 2;
  const sx = r.dir[0] !== 0 ? 0 : hw, sz = r.dir[0] !== 0 ? hw : 0, lx = r.dir[0] * hl, lz = r.dir[1] * hl;
  return {
    name: 'lab', outline: [[-12, -12], [12, -12], [12, 12], [-12, 12]], cup: [11, 11], noCup: true,
    walls: [[[r.x - sx - lx, r.z - sz - lz], [r.x - sx + lx, r.z - sz + lz]], [[r.x + sx - lx, r.z + sz - lz], [r.x + sx + lx, r.z + sz + lz]]],
    ramps: [r], sand: [], bumpers: [], spinners: [],
  };
}

/** Tira la bola desde (x, z) con velocidad v en (dx, dz) y la sigue; `each` ve cada paso. */
function roll(c, [x, z], [dx, dz], v, each = () => {}, air = null) {
  const segs = segmentsOf(c);
  const ball = { x, z, vx: dx * v, vz: dz * v, air };
  const ev = { launch: false, hit: 0, out: false };
  for (let t = 1; isMoving(ball) && t < 120 * 20; t++) {
    const px = ball.x, pz = ball.z;
    const res = step(c, segs, ball, t * DT, DT);
    ev.launch ||= !!res.launch;
    ev.hit = Math.max(ev.hit, res.hit ?? 0);
    if (res.lava || res.pit || res.outside) return { ball, ...ev, out: true };
    each(ball, px, pz, res);
  }
  return { ball, ...ev };
}

const RAMPS = ALL.flatMap((c) => (c.ramps ?? []).map((r, i) => ({ c, r, i })));

test("hay rampas en los hoyos (23) y todas en ejes", () => {
  // 17 + las 6 de El Valle de los Molinos Perdidos
  assert.equal(RAMPS.length, 23);
  for (const { r } of RAMPS) assert.ok(Math.abs(r.dir[0]) + Math.abs(r.dir[1]) === 1);
});

test('por detrás: la bola rebota en el labio y nunca entra en la cuña (rampa sola, varias velocidades y carriles)', () => {
  for (const { c, r } of RAMPS) {
    const lc = lab({ ...r, x: 0, z: 0 });
    const rr = lc.ramps[0];
    for (const v of [0.6, 2, 5, 9, 14]) {
      for (const l of [0, 0.3, -0.3, across(rr) / 2 - 0.05]) {
        // las lentas salen pegadas al labio (si no, se paran antes de llegar)
        const start = at(rr, len(rr) + BALL_R + (v < 1 ? 0.05 : v < 3 ? 0.6 : 1.5), l);
        const res = roll(lc, start, [-rr.dir[0], -rr.dir[1]], v, (ball) => {
          if (ball.air) return;
          const inside = Math.abs(lateral(rr, ball.x, ball.z)) <= across(rr) / 2;
          if (inside) assert.ok(along(rr, ball.x, ball.z) >= len(rr) + BALL_R - 1e-9, `${c.name} v=${v} l=${l}: dentro de la cuña`);
        });
        assert.ok(!res.launch, `${c.name} v=${v}: no despega por detrás`);
        assert.ok(res.hit > 0, `${c.name} v=${v} l=${l}: choca`);
        assert.ok(along(rr, res.ball.x, res.ball.z) >= len(rr) + BALL_R - 1e-9, `${c.name} v=${v}: para detrás`);
      }
    }
  }
});

test('por detrás y en diagonal: tampoco entra (ni por las esquinas del labio)', () => {
  const rr = lab({ ...RAMPS[0].r, x: 0, z: 0 }).ramps[0];
  const lc = lab(rr);
  for (const ang of [-1.1, -0.6, -0.25, 0.25, 0.6, 1.1]) {
    for (const l of [-1, -0.5, 0, 0.5, 1]) {
      const [bx, bz] = [-rr.dir[0], -rr.dir[1]];
      const dir = [bx * Math.cos(ang) - bz * Math.sin(ang), bx * Math.sin(ang) + bz * Math.cos(ang)];
      const start = at(rr, len(rr) + 1.2, l);
      roll(lc, start, dir, 6, (ball, px, pz) => {
        if (ball.air || along(rr, px, pz) < len(rr)) return;
        // venía de detrás: dentro del ancho de la rampa no puede cruzar el labio
        if (Math.abs(lateral(rr, ball.x, ball.z)) <= across(rr) / 2) assert.ok(along(rr, ball.x, ball.z) >= len(rr) + BALL_R - 1e-9, `ang=${ang} l=${l}`);
      });
    }
  }
});

test('por el pie se sigue subiendo y saltando igual (el choque de atrás no toca el salto)', () => {
  for (const { c, r } of RAMPS) {
    const lc = lab({ ...r, x: 0, z: 0 });
    const rr = lc.ramps[0];
    const jump = roll(lc, at(rr, -1), rr.dir, 7);
    assert.ok(jump.launch, `${c.name}: despega`);
    const weak = roll(lc, at(rr, -0.6), rr.dir, 1.6);
    assert.ok(!weak.launch && along(rr, weak.ball.x, weak.ball.z) < 0.05, `${c.name}: flojo vuelve rodando al pie`);
  }
});

test('en el aire: por encima de la rampa pasa; por debajo de su altura choca con el labio', () => {
  const rr = lab({ ...RAMPS[0].r, x: 0, z: 0 }).ramps[0];
  const lc = lab(rr);
  const back = [-rr.dir[0], -rr.dir[1]];
  // alta: la salta (cae al otro lado o sobre la cubierta, sin rebotar en el labio)
  const high = roll(lc, at(rr, len(rr) + 0.4), back, 5, () => {}, { y: rr.h + 0.3, vy: 0.5 });
  assert.ok(along(rr, high.ball.x, high.ball.z) < len(rr), 'pasa por encima');
  // baja: rebota como en el suelo
  const low = roll(lc, at(rr, len(rr) + 0.4), back, 5, () => {}, { y: 0.1, vy: 0.2 });
  assert.ok(low.hit > 0 && along(rr, low.ball.x, low.ball.z) >= len(rr) + BALL_R - 1e-9, 'rebota');
});

test('hoyos reales: desde detrás de cada rampa la bola nunca acaba dentro de la cuña', () => {
  for (const { c, r } of RAMPS) {
    for (const v of [2, 6]) {
      const start = at(r, len(r) + 0.9);
      roll(c, start, [-r.dir[0], -r.dir[1]], v, (ball, px, pz) => {
        if (ball.air || along(r, px, pz) < len(r)) return;
        if (Math.abs(lateral(r, ball.x, ball.z)) <= across(r) / 2) assert.ok(along(r, ball.x, ball.z) >= len(r) + BALL_R - 1e-9, `${c.name} v=${v}`);
      });
    }
  }
});
