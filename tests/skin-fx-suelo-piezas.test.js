import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installCanvasStub } from './helpers/canvasStub.js';
import { BALL_R, CUP_R } from '../src/game/physics.js';
import { skinById } from '../src/progress/skins.js';
import { setReducedMotionForTests } from '../src/game/render/skins/fxRules.js';
import { TRAIL_MAX_WIDTH } from '../src/game/render/skins/groundTrail.js';
import { HOLE_PROPS } from '../src/game/render/skins/holeProp.js';
import { STAMP } from '../src/game/render/skins/impactStamp.js';
import { PIECE_MAX_H, PIECE_TRAILS } from '../src/game/render/skins/pieceTrail.js';
import { SKIN_SIG, SkinFX } from '../src/game/render/skins/skinFx.js';
import { STAMP_LOOKS } from '../src/game/render/skins/stampLooks.js';
import { fitWall } from '../src/game/render/skins/wallFit.js';

// Esmeralda Real y Cima Mensual: rastro con piezas en 3D, choque y hoyo. Presupuesto, memoria, Baja, 1,8 s y golpe/aura:
// skin-fx-legendary.test.js.

installCanvasStub();
afterEach(() => setReducedMotionForTests(null));

const BALLS = [['emerald', STAMP.geode], ['rank_mensual', STAMP.avalanche]];
const QUALITIES = ['low', 'medium', 'high'];
const DT = 1 / 60;
const NORMAL = new THREE.Vector3(-1, 0, 0);

function rig(id, { quality = 'high', groundAt = () => 0, cup = null, ...o } = {}) {
  const scene = new THREE.Scene(), fx = new SkinFX(scene, skinById(id), { quality, groundAt, ...o });
  const pos = new THREE.Vector3(0, groundAt(0, 0) + BALL_R, 0), ctx = { pos, speed: 0, moving: false, camera: { position: new THREE.Vector3(0, 3, 4) }, cup };
  let t = 0;
  return {
    scene, fx, pos,
    run(seconds, speed = 0, each) {
      for (let k = 0; k < Math.round(seconds / DT); k++) {
        ctx.speed = speed; ctx.moving = speed > 0.5;
        pos.x += speed * DT;
        pos.y = groundAt(pos.x, pos.z) + BALL_R;
        t += DT;
        fx.update(t, DT, ctx);
        each?.(t);
      }
    },
  };
}
/** Huecos ocupados: [x, y, z, cuánto ha salido]. */
const live = (g) => Array.from({ length: g.slots }, (_, i) => Array.from(g.slotU.slice(i * 4, i * 4 + 4))).filter((s) => s[3] > 0);

test('avance: solo rastro en el suelo, sin estela ni chispas en ninguna calidad, y una sola malla', () => {
  for (const [id] of BALLS) for (const quality of QUALITIES) {
    const r = rig(id, { quality });
    r.run(1, 6);
    for (const x of ['ribbon', 'pointTrail', 'trailSpec', 'rollSpec', 'envelope']) assert.equal(r.fx[x], null, `${id} ${quality}: ${x}`);
    assert.ok(r.fx.ground.obj.visible && live(r.fx.ground).length > 8, `${id} ${quality}`);
    assert.equal(r.scene.children.filter((o) => o === r.fx.ground.obj).length, 1);
    assert.equal(r.fx.ground.obj.children.length, 0);
    assert.ok(Array.from(r.fx.ground.vp.array).every(Number.isFinite));
    r.fx.dispose();
    assert.equal(r.scene.children.length, 0);
  }
});

test('piezas: caben en 2,2 diámetros, no pasan de media bola de alto y gastan pocos triángulos', () => {
  for (const [id] of BALLS) for (const rich of [false, true]) {
    const d = PIECE_TRAILS[id];
    for (const kit of d.variants(rich)) {
      const g = kit.build(), p = g.attributes.position;
      for (const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite), id);
      assert.ok(p.count / 3 <= (rich ? 240 : 64), `${id}: ${p.count / 3} triángulos`);
      for (let i = 0; i < p.count; i++) {
        assert.ok(p.getY(i) * 1.09 <= PIECE_MAX_H + 1e-3 && PIECE_MAX_H <= BALL_R, `${id}: ${p.getY(i)} de alto`); // 1,09: rebote al salir
        for (const a of [-d.sway, 0, d.sway]) {
          const out = d.offset + Math.cos(a) * p.getX(i) + Math.sin(a) * p.getZ(i);
          assert.ok(out <= TRAIL_MAX_WIDTH / 2 && out > 0.05, `${id}: ${out}`); // ni se sale ni tapa el centro
        }
      }
      g.dispose();
    }
  }
});

test('las piezas nacen a los dos lados, a la altura de su suelo, y nunca sobre el hoyo ni al otro lado de un escalón', () => {
  const slope = (x, z) => 0.25 * x + 0.15 * z;
  for (const [id] of BALLS) {
    const r = rig(id, { groundAt: slope, cup: [2, 0.1] }), d = PIECE_TRAILS[id];
    r.run(0.8, 6);
    const all = live(r.fx.ground);
    assert.ok(all.some((s) => s[2] > 0.1) && all.some((s) => s[2] < -0.1));
    for (const [x, y, z] of all) {
      assert.ok(Math.abs(y - slope(x, z)) < 1e-5);
      assert.ok(Math.abs(Math.abs(z) - d.offset) < 1e-5);
      assert.ok(Math.hypot(x - 2, z - 0.1) >= CUP_R + d.radius);
    }
    r.fx.dispose();
    const step = rig(id, { groundAt: (x, z) => (z > 0.1 ? 1 : 0) });
    step.run(0.8, 6);
    assert.ok(live(step.fx.ground).length > 5);
    assert.ok(live(step.fx.ground).every((s) => s[2] < 0 && s[1] === 0));
    step.fx.dispose();
  }
});

test('al parar la bola las piezas se hunden poco a poco en menos de un segundo; el suelo se recupera después', () => {
  for (const [id] of BALLS) for (const quality of QUALITIES) {
    const r = rig(id, { quality }), g = r.fx.ground;
    r.run(1, 5);
    let prev = Array.from(g.slotU), step = 0;
    r.run(0.95, 0, () => { for (let i = 3; i < prev.length; i += 4) { step = Math.max(step, prev[i] - g.slotU[i]); } prev = Array.from(g.slotU); });
    assert.ok(step < 0.2, `${id} ${quality}: desaparecen de golpe (${step})`);
    assert.equal(live(g).length, 0, `${id} ${quality}`);
    assert.ok(g.obj.visible, 'la tierra tarda un poco más');
    r.run(2.3);
    assert.equal(g.obj.visible, false, `${id} ${quality}`);
    // un tiro nuevo no resucita las viejas
    const x0 = r.pos.x;
    r.run(0.3, 6);
    assert.ok(live(g).length > 0 && live(g).every((s) => s[0] > x0 - 0.5));
    r.fx.onHazard('water', r.pos);
    assert.equal(g.obj.visible, false);
    assert.equal(live(g).length, 0);
    r.fx.dispose();
  }
});

test('rodando mucho rato, cada pieza se hunde antes de ceder su hueco: ninguna salta de sitio', () => {
  for (const [id] of BALLS) for (const quality of QUALITIES) for (const speed of [2, 6, 13]) {
    const r = rig(id, { quality }), g = r.fx.ground;
    let prev = Array.from(g.slotU);
    r.run(4, speed, () => {
      for (let i = 0; i < prev.length; i += 4) if (prev[i + 3] > 0 && prev[i] !== g.slotU[i]) assert.ok(prev[i + 3] < 0.45, `${id} ${quality} a ${speed}: ${prev[i + 3]}`);
      prev = Array.from(g.slotU);
    });
    r.fx.dispose();
  }
});

test('reducir movimiento: las piezas salen enteras y quietas y se van transparentándose', () => {
  setReducedMotionForTests(true);
  for (const [id] of BALLS) {
    const r = rig(id), g = r.fx.ground;
    r.run(0.4, 5);
    assert.equal(g.mat.uniforms.uStill.value, 1);
    assert.equal(g.mat.uniforms.uTime.value, 0);
    assert.ok(live(g).every((s) => s[3] === 1));
    r.run(1);
    assert.equal(live(g).length, 0);
    r.fx.dispose();
  }
});

test('choque: marca propia en el muro, en el suelo si no hay muro fijo, y siempre una sola malla', () => {
  const segs = [[[0, 0], [0, 2]]], wallAt = (x, z, nx, nz, o) => fitWall(segs, x, z, nx, nz, o);
  for (const [id, kind] of BALLS) {
    assert.ok(kind >= 80);
    const r = rig(id, { groundAt: () => 1, wallAt }), s = r.fx.stamps, g = s.geo;
    for (const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite), id);
    assert.ok(g.index.count / 3 <= 4800, `${id}: ${g.index.count / 3} triángulos`);
    r.fx.onWall(1, new THREE.Vector3(-0.28, 1 + BALL_R, 1), NORMAL);
    r.fx.onWall(1, new THREE.Vector3(3, 1 + BALL_R, 3), NORMAL); // aspa o bloque móvil
    r.fx.onBumper(new THREE.Vector3(3, 1 + BALL_R, 3));
    assert.deepEqual([0, 1, 2].map((i) => s.info.getX(i)), [kind, kind, kind]);
    assert.deepEqual([0, 1, 2].map((i) => s.size.getW(i)), [1, 0, 0]);
    for (const k of ['wall', 'floor']) assert.ok(STAMP_LOOKS[id].frag.includes(`LIFE = ${SKIN_SIG[id].stamps[k].life.toFixed(3)};`), `${id} ${k}`);
    r.fx.dispose();
  }
});

test('choques seguidos: el fogonazo, como mucho dos veces por segundo', () => {
  for (const [id] of BALLS) {
    const { fx } = rig(id);
    assert.ok(SKIN_SIG[id].flash && STAMP_LOOKS[id].frag.includes('vI.w'), id);
    let bright = 0;
    for (let i = 0; i < 10; i++) {
      fx.t = i * 0.1;
      const n = fx.stamps.next;
      fx.onWall(1, new THREE.Vector3(0, BALL_R, 0), NORMAL);
      if (fx.stamps.info.getW(n) === 0) bright++;
    }
    assert.ok(bright >= 1 && bright <= 2, `${id}: ${bright} en un segundo`);
    fx.dispose();
  }
});

test('hoyo: volumen real, pocos polígonos, deja libre el hoyo, y entra y sale sin saltos', () => {
  const size = new THREE.Vector3();
  for (const [id] of BALLS) {
    const def = HOLE_PROPS[id], g = def.solid.geometry(), f = def.fx.geometry(), p = g.attributes.position;
    assert.ok(p.count / 3 <= 3000, `${id}: ${p.count / 3} triángulos`);
    for (const a of [...Object.values(g.attributes), ...Object.values(f.attributes)]) assert.ok(a.array.every(Number.isFinite), id);
    new THREE.Box3().setFromBufferAttribute(p).getSize(size);
    assert.ok(size.x > 0.6 && size.y > 0.15 && size.z > 0.6, id);
    if (id === 'emerald') for (let i = 0; i < p.count; i++) if (p.getY(i) >= 0) assert.ok(Math.hypot(p.getX(i), p.getZ(i)) > CUP_R, 'cristal sobre el hoyo');
    if (id === 'rank_mensual') assert.match(def.solid.frag, /< 0\.0576\) discard/); // las faldas se recortan en el borde
    const u = def.uniforms(), prev = {};
    for (let t = 0; t < def.life; t += DT) {
      def.pose(u, t, def.life, false);
      for (const [k, { value }] of Object.entries(u)) {
        assert.ok(Number.isFinite(value));
        if (k in prev) assert.ok(Math.abs(value - prev[k]) < 0.25, `${id} ${k} salta en ${t.toFixed(2)}`);
        prev[k] = value;
      }
    }
    assert.ok(prev.uDown > 0.95 && prev.uLight < 0.05, 'al acabar ya no se ve nada');
    g.dispose();
    f.dispose();
  }
});
