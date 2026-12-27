import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BALL_R, WALL_HALF } from '../src/game/physics.js';
import { SKINS, skinById } from '../src/progress/skins.js';
import { mythicOn, setReducedMotionForTests } from '../src/game/render/skins/fxRules.js';
import { HOLE_PROPS, HOLE_SECONDS } from '../src/game/render/skins/holeProp.js';
import { SKIN_SIG, SkinFX } from '../src/game/render/skins/skinFx.js';
import { FX_MOMENTS, FX_VIEWS, FX_WALL, FxRun, frameMoment, fxCaption, fxCells, fxMoment, fxViewMoments } from '../src/ui/skinFxScenes.js';
import { installCanvasStub } from './helpers/canvasStub.js';

installCanvasStub();
afterEach(() => setReducedMotionForTests(null));

const DT = 1 / 60;
const BALLS = SKINS.filter((s) => SKIN_SIG[s.id]).map((s) => s.id);

function rig(id, moment, o) {
  const scene = new THREE.Scene(), m = fxMoment(moment);
  const fx = new SkinFX(scene, skinById(id), FxRun.options('high'));
  const run = new FxRun(m, fx, THREE.Vector3, o), cam = new THREE.PerspectiveCamera(36, 1);
  const f = frameMoment(m, 1, 36);
  cam.position.set(...f.target.map((v, i) => v + f.dir[i] * f.dist));
  let time = 0;
  return { scene, fx, run, m, play(seconds, each) { for (let i = 0; i < Math.round(seconds / DT); i++) { time += DT; run.step(time, DT, cam); each?.(run); } } };
}

test('vistas: los cuatro momentos y «Todos»; una vista desconocida enseña el avance', () => {
  assert.deepEqual(FX_VIEWS.map((v) => v.name), ['Golpe', 'Avance', 'Choque', 'Hoyo', 'Todos']);
  assert.equal(fxViewMoments('todos').length, 4);
  assert.deepEqual(fxViewMoments('hoyo').map((m) => m.id), ['hoyo']);
  assert.deepEqual(fxViewMoments('xx').map((m) => m.id), ['avance']);
});

test('avance: pasa por lento y por el tramo mítico, sin saltos, y nada le hace hueco como si hubiera un hoyo', () => {
  const r = rig('midas_touch', 'avance');
  let slow = 0, top = 0;
  r.play(r.run.loop - 0.1, ({ ctx, moved }) => {
    if (ctx.moving && ctx.speed < 2) slow += DT;
    top = Math.max(top, ctx.speed);
    assert.ok(moved < 1.5);
    assert.equal(ctx.cup, null);
  });
  assert.ok(slow > 0.8);
  assert.equal(mythicOn(top), 1);
  assert.ok(r.run.pos.x > 9, 'recorrido de sobra para el rastro entero');
  r.fx.dispose();
});

test('avance: cada bola enseña su rastro o su estela, y el nombre lo dice', () => {
  for (const id of BALLS) {
    const r = rig(id, 'avance'), { fx } = r;
    let ground = 0, trail = 0;
    r.play(4, () => { if (fx.ground?.obj.visible) ground++; if (fx.ribbon?.obj.visible) trail++; });
    if (fx.ground) assert.ok(ground > 120, id);
    if (fx.ribbon) assert.ok(trail > 120, id);
    assert.equal(fxCaption(r.m, fx), fx.ground ? 'Avance · rastro' : fx.ribbon ? 'Avance · estela' : 'Avance', id);
    fx.dispose();
  }
});

test('choque: toca la cara del muro, la marca se pega a él y acaba en sus extremos', () => {
  for (const id of BALLS) {
    const r = rig(id, 'choque'), { fx } = r, hits = [], onWall = fx.onWall;
    let near = -Infinity;
    fx.onWall = (p, pos, n) => { hits.push(pos.clone()); onWall.call(fx, p, pos, n); };
    r.play(r.run.loop - 0.1, ({ pos }) => { near = Math.max(near, pos.x); });
    assert.equal(hits.length, 1, id);
    assert.ok(Math.abs(hits[0].x + WALL_HALF + BALL_R) < 1e-9 && Math.abs(hits[0].z) < 1e-9);
    assert.ok(near <= -(WALL_HALF + BALL_R) + 1e-9, 'la bola no entra en el muro');
    assert.ok(Math.abs(fx.fit.x + WALL_HALF) < 1e-9 || !fx.stamps, id);
    if (fx.stamps) {
      assert.equal(fx.stamps.size.getW(0), 1, `${id}: marca de muro`);
      const half = FX_WALL[1][1] + WALL_HALF;
      assert.ok(Math.abs(fx.fit.left - half) < 1e-6 && Math.abs(fx.fit.right - half) < 1e-6, id);
    }
    fx.dispose();
  }
});

test('hoyo: el objeto sale una vez, mira a la cámara y termina antes de que se repita', () => {
  for (const id of Object.keys(HOLE_PROPS)) {
    const r = rig(id, 'hoyo'), { fx } = r;
    let alive = 0, at = -1;
    r.play(r.run.loop - 0.05, ({ t }) => { if (fx.hole) { alive += DT; at = t; } });
    assert.ok(alive > Math.min(HOLE_PROPS[id].life, HOLE_SECONDS) - 0.1, `${id}: ${alive}`);
    assert.ok(at < r.run.loop - 0.3 && fx.hole === null, id);
    assert.equal(r.run.pose.sunk, true);
    fx.dispose();
  }
});

test('golpe: apunta con potencia creciente, suelta y golpea una vez', () => {
  const r = rig('event_horizon', 'golpe'), log = [], { fx } = r, onHit = fx.onHit;
  let max = 0;
  fx.onHit = (...a) => { log.push(fx.charge); onHit.apply(fx, a); };
  r.play(r.run.loop - 0.1, () => { max = Math.max(max, fx.charge); });
  assert.deepEqual(log, [0]);
  assert.ok(max > 0.7);
  assert.ok(r.run.pos.x > 2);
  fx.dispose();
});

test('repetir: vuelve al principio limpio y los avisos salen otra vez; sin repetición se queda quieto hasta pulsar', () => {
  const r = rig('crimson_dragon', 'choque', { repeat: false }), { fx, run } = r, onWall = fx.onWall;
  let n = 0;
  fx.onWall = (...a) => { n++; onWall.apply(fx, a); };
  r.play(run.loop * 2.5);
  assert.deepEqual([n, run.done], [1, true]);
  run.restart();
  assert.equal(run.done, false);
  assert.equal(fx.ribbon.count, 0);
  r.play(1.2);
  assert.equal(n, 2);
  run.restart(); // a medias
  r.play(1.2);
  assert.equal(n, 3);
  fx.dispose();
  const loop = rig('crimson_dragon', 'choque');
  let m = 0;
  loop.fx.onWall = () => { m++; };
  loop.play(loop.run.loop * 2.5);
  assert.equal(m, 3);
  loop.fx.dispose();
});

test('encuadre: la caja de cada momento cabe en móvil, cuadrado y escritorio', () => {
  const v = new THREE.Vector3();
  for (const m of FX_MOMENTS) for (const aspect of [0.4, 0.6, 1, 1.6, 3]) {
    const f = frameMoment(m, aspect, 36), cam = new THREE.PerspectiveCamera(36, aspect, 0.1, 80);
    cam.position.set(...f.target.map((c, i) => c + f.dir[i] * f.dist));
    cam.lookAt(...f.target);
    cam.updateMatrixWorld();
    let edge = 0;
    for (let i = 0; i < 8; i++) {
      v.set(...[0, 1, 2].map((a) => m.box[(i >> a) & 1][a])).project(cam);
      edge = Math.max(edge, Math.abs(v.x), Math.abs(v.y));
      assert.ok(v.z < 1);
    }
    assert.ok(edge <= 0.921 && edge > 0.85, `${m.id} ${aspect}: ${edge}`);
  }
});

test('celdas: una entera o 2×2 en el orden de los botones, dentro del hueco', () => {
  assert.deepEqual(fxCells(1, 360, 700, 96, 110, 6), [{ x: 6, y: 116, w: 348, h: 482 }]);
  const c = fxCells(4, 360, 700, 100, 100, 5);
  assert.deepEqual(c.map(({ x, y }) => [x, y]), [[5, 355], [185, 355], [5, 105], [185, 105]]);
  assert.ok(c.every(({ w, h }) => w === 170 && h === 240));
});
