import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installCanvasStub } from './helpers/canvasStub.js';
import { BALL_R } from '../src/game/physics.js';
import { skinById } from '../src/progress/skins.js';
import { setReducedMotionForTests } from '../src/game/render/skins/fxRules.js';
import { TRAIL_MAX_WIDTH } from '../src/game/render/skins/groundTrail.js';
import { HOLE_PROPS } from '../src/game/render/skins/holeProp.js';
import { STAMP } from '../src/game/render/skins/impactStamp.js';
import { SKIN_SIG, SkinFX } from '../src/game/render/skins/skinFx.js';
import { STAMP_LOOKS } from '../src/game/render/skins/stampLooks.js';
import { fitWall } from '../src/game/render/skins/wallFit.js';
import { ORO_WIDTH } from '../src/game/render/skins/aroOro.js';
import { DAMASCO_WIDTH } from '../src/game/render/skins/damasco.js';
import { DIAMANTE_WIDTH } from '../src/game/render/skins/diamante.js';

// Aro de Oro, Damasco Imperial y Diamante. Presupuesto, memoria, Baja, 1,8 s y golpe/aura: skin-fx-legendary.test.js.

installCanvasStub();
afterEach(() => setReducedMotionForTests(null));

const BALLS = [['prestigio_oro', STAMP.astrolabe, ORO_WIDTH], ['damascus_imperial', STAMP.slashes, DAMASCO_WIDTH], ['diamond', STAMP.cutStar, DIAMANTE_WIDTH]];
const NORMAL = new THREE.Vector3(-1, 0, 0);
const make = (id, o = {}) => new SkinFX(new THREE.Scene(), skinById(id), { quality: 'high', ...o });

test('estela en el aire a la medida de su dibujo; nada en el suelo; en Baja, la simple', () => {
  for (const [id, , width] of BALLS) {
    assert.equal(skinById(id).fx.trail.width, width, 'el dibujo mide en metros: los dos anchos van juntos');
    for (const q of ['low', 'medium', 'high']) {
      const fx = make(id, { quality: q });
      assert.equal(fx.ground, null);
      assert.equal(fx.envelope, null);
      assert.equal(!!fx.ribbon, q !== 'low');
      assert.equal(!!fx.pointTrail, q === 'low');
      assert.equal(!!fx.stamps, q !== 'low');
      if (fx.ribbon) assert.ok(fx.ribbon.width * 2 <= TRAIL_MAX_WIDTH + 1e-9);
      fx.dispose();
    }
  }
});

test('choque: marca propia en el muro, en el suelo si no hay muro fijo, y siempre una sola malla', () => {
  const segs = [[[0, 0], [0, 2]]], wallAt = (x, z, nx, nz, o) => fitWall(segs, x, z, nx, nz, o);
  for (const [id, kind] of BALLS) {
    const fx = make(id, { groundAt: () => 1, wallAt }), s = fx.stamps;
    assert.ok(kind >= 40);
    fx.onWall(1, new THREE.Vector3(-0.28, 1 + BALL_R, 1), NORMAL);
    fx.onWall(1, new THREE.Vector3(3, 1 + BALL_R, 3), NORMAL); // aspa o bloque móvil
    fx.onBumper(new THREE.Vector3(3, 1 + BALL_R, 3));
    assert.deepEqual([0, 1, 2].map((i) => s.info.getX(i)), [kind, kind, kind]);
    assert.deepEqual([0, 1, 2].map((i) => s.size.getW(i)), [1, 0, 0]);
    assert.ok(s.fit.getZ(0) >= 0 && s.fit.getZ(0) < 1.5 && s.fit.getW(0) < 1.5, 'acaba donde acaba el muro');
    assert.equal(s.obj.geometry, s.geo);
    fx.dispose();
  }
});

test('la malla del choque junta la rejilla del muro y las piezas, sin números rotos y con pocos polígonos', () => {
  const plain = make('crimson_dragon'), grid = plain.stamps.geo.attributes.position.count;
  assert.equal(plain.stamps.mat.depthWrite, false, 'las demás bolas siguen con la malla común');
  assert.equal(plain.stamps.geo.attributes.aRig, undefined);
  for (const [id] of BALLS) {
    const fx = make(id), g = fx.stamps.geo, rig = g.attributes.aRig, n = g.attributes.position.count;
    for (const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite), id);
    for (let i = 0; i < n; i++) assert.equal(rig.getX(i) < 0, i < grid, `${id}: vértice ${i}`);
    assert.ok(n > grid && (n - grid) / 3 <= 1600, `${id}: ${(n - grid) / 3} triángulos en piezas`);
    assert.ok(Math.max(...g.index.array) < n);
    assert.ok(STAMP_LOOKS[id].vert('void main() { }').includes('void fold() { }'));
    fx.dispose();
  }
  plain.dispose();
});

test('la vida de la marca coincide con la que usa su dibujo', () => {
  for (const [id] of BALLS) for (const k of ['wall', 'floor']) {
    assert.ok(STAMP_LOOKS[id].frag.includes(`LIFE = ${SKIN_SIG[id].stamps[k].life.toFixed(3)};`), `${id} ${k}`);
  }
});

test('hoyo: volumen real, pocos polígonos, y entra y sale sin saltos', () => {
  const box = new THREE.Box3(), size = new THREE.Vector3();
  for (const [id] of BALLS) {
    const def = HOLE_PROPS[id], g = def.solid.geometry(), f = def.fx.geometry();
    assert.ok(g.attributes.position.count / 3 <= 6500, `${id}: ${g.attributes.position.count / 3} triángulos`);
    for (const a of [...Object.values(g.attributes), ...Object.values(f.attributes)]) assert.ok(a.array.every(Number.isFinite), id);
    box.setFromBufferAttribute(g.attributes.position).getSize(size);
    assert.ok(Math.min(size.x, size.y, size.z) > 0.03, `${id}: es un plano`);
    const u = def.uniforms(), prev = {};
    for (let t = 0; t < def.life; t += 1 / 60) {
      def.pose(u, t, def.life, false);
      for (const [k, { value }] of Object.entries(u)) {
        assert.ok(Number.isFinite(value), `${id} ${k}`);
        if (k in prev) assert.ok(Math.abs(value - prev[k]) < 0.25, `${id} ${k} salta en ${t.toFixed(2)}`);
        prev[k] = value;
      }
    }
    g.dispose();
    f.dispose();
  }
});

test('choques seguidos: el fogonazo blanco de la marca, como mucho dos veces por segundo', () => {
  for (const id of ['prestigio_oro', 'damascus_imperial', 'diamond']) {
    const fx = new SkinFX(new THREE.Scene(), skinById(id), { quality: 'high' });
    assert.ok(SKIN_SIG[id].flash && STAMP_LOOKS[id].frag.includes('vI.w'), id);
    let bright = 0;
    for (let i = 0; i < 10; i++) {
      fx.t = i * 0.1;
      const n = fx.stamps.next;
      fx.onWall(1, new THREE.Vector3(0, BALL_R, 0), new THREE.Vector3(-1, 0, 0));
      if (fx.stamps.info.getW(n) === 0) bright++;
    }
    assert.ok(bright >= 1 && bright <= 2, `${id}: ${bright} en un segundo`);
    fx.dispose();
  }
});
