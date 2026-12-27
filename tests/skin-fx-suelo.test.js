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
import { SKIN_SIG, SkinFX } from '../src/game/render/skins/skinFx.js';
import { PIECE_MAX_H, SlabTrail } from '../src/game/render/skins/slabTrail.js';
import { STAMP_LOOKS } from '../src/game/render/skins/stampLooks.js';
import { fitWall } from '../src/game/render/skins/wallFit.js';

// Kintsugi Neón, Antimateria del Vacío y Criónova. Presupuesto, memoria, Baja, 1,8 s y golpe/aura: skin-fx-legendary.test.js.

installCanvasStub();
afterEach(() => setReducedMotionForTests(null));

const DT = 1 / 60, BALLS = [['kintsugi_neon', STAMP.neonCracks], ['antimatter_void', STAMP.crater], ['ice', STAMP.iceCrown]];
const WITH_PIECES = ['antimatter_void', 'ice'], NORMAL = new THREE.Vector3(-1, 0, 0);

function rig(id, quality = 'high', groundAt = () => 0) {
  const scene = new THREE.Scene(), fx = new SkinFX(scene, skinById(id), { quality, groundAt }), pos = new THREE.Vector3(0, groundAt(0, 0) + BALL_R, 0);
  const ctx = { pos, speed: 0, moving: false, camera: { position: new THREE.Vector3(0, 3, 4) }, cup: null };
  let t = 0;
  const run = (seconds, speed = 0, each) => {
    for (let k = 0; k < Math.round(seconds / DT); k++) {
      ctx.speed = speed;
      ctx.moving = speed > 0.5;
      pos.x += speed * DT;
      pos.y = groundAt(pos.x, pos.z) + BALL_R;
      fx.update((t += DT), DT, ctx);
      each?.(t);
    }
  };
  return { scene, fx, pos, ctx, run };
}

/** Piezas vivas: [x, y, z, segundos que les quedan]. */
function pieces(g) {
  const out = [];
  for (let i = 0; i < g.N; i++) { const o = i * 4, left = g.data[(g.N + i) * 4 + 3] - g.clock; if (left > 0) out.push([g.data[o], g.data[o + 1], g.data[o + 2], left]); }
  return out;
}

test('avance: rastro en el suelo y ninguna estela, en todas las calidades; se va solo', () => {
  for (const [id] of BALLS) for (const q of ['low', 'medium', 'high']) {
    const r = rig(id, q);
    r.run(0.6, 6);
    assert.equal(skinById(id).fx.trail.style, 'none');
    for (const k of ['ribbon', 'pointTrail', 'trailSpec', 'rollSpec', 'envelope']) assert.equal(r.fx[k], null, `${id} ${q}: ${k}`);
    assert.ok(r.fx.ground instanceof SlabTrail && r.fx.ground.obj.visible, `${id} ${q}`);
    assert.ok(r.fx.decals.items.every((it) => !(it.life > 0)), 'sin manchas al rodar');
    r.run(3.4, 0);
    assert.equal(r.fx.ground.obj.visible, false, `${id} ${q}: el suelo no se recupera`);
    assert.equal(pieces(r.fx.ground).length, 0);
    r.fx.dispose();
    assert.equal(r.scene.children.length, 0);
  }
});

test('Antimateria: sin aura, como siempre, y como mucho 18 partículas', () => {
  const { fx } = skinById('antimatter_void');
  assert.deepEqual([fx.hit, fx.aura, fx.lip, fx.sink, fx.maxParticles, fx.trailRate], ['burst', null, 'flash', 'cinematic', 18, 3]);
  const r = rig('antimatter_void');
  const look = () => assert.ok(r.fx.stats().particles <= 18);
  r.fx.onHit(1, r.pos, new THREE.Vector3(1, 0, 0));
  r.run(0.3, 9, look);
  r.fx.onWall(1, r.pos, NORMAL);
  r.fx.onSink(r.pos);
  r.run(1, 0, look);
  r.fx.dispose();
});

test('cinta y piezas en una sola malla, dentro de 2,2 diámetros y de media bola de alto', () => {
  assert.equal(PIECE_MAX_H, BALL_R);
  for (const [id] of BALLS) {
    const r = rig(id), g = r.fx.ground, a = g.geo.attributes, n = a.position.count;
    assert.equal(g.half * 2, TRAIL_MAX_WIDTH);
    assert.equal(g.N > 0, WITH_PIECES.includes(id));
    assert.ok((n - g.n * 2) / 3 <= 20000, `${id}: ${(n - g.n * 2) / 3} triángulos`);
    for (const x of Object.values(a)) { assert.equal(x.count, n); assert.ok(x.array.every(Number.isFinite), id); }
    let top = 0, out = 0;
    for (let i = g.n * 2; i < n; i++) { top = Math.max(top, a.position.getY(i)); out = Math.max(out, a.position.getX(i)); }
    // brotan pasándose un 12 % como mucho
    assert.ok(top * 1.12 <= PIECE_MAX_H, `${id}: ${top} de alto`);
    if (g.N) assert.ok(g.slabs.side + out <= TRAIL_MAX_WIDTH / 2 + 1e-6, `${id}: ${g.slabs.side + out}`);
    r.run(1.5, 9);
    assert.equal(g.geo.drawRange.count, g.idx.count);
    assert.ok(g.idx.array.every((i) => i < n));
    r.fx.dispose();
  }
});

test('las piezas siguen la altura del suelo, van a los dos lados, se saltan el hoyo y se hunden al parar la bola', () => {
  for (const id of WITH_PIECES) for (const speed of [3, 13]) {
    const slope = (x) => 2 + 0.2 * x, r = rig(id, 'high', slope), g = r.fx.ground;
    r.ctx.cup = [2, 0.1];
    r.run(4 / speed, speed);
    const on = pieces(g);
    assert.ok(on.length >= 2 * Math.floor(3 / g.gap) - 8, `${id} a ${speed}: ${on.length}`);
    for (let i = 0; i < g.N; i++) { const q = (g.N + i) * 4; if (g.data[q + 3] > 0) assert.ok(Math.hypot(g.data[q], g.data[q + 1]) <= 1 + 1e-6, 'piezas agrandadas'); }
    assert.ok(on.some((p) => p[2] > 0.1) && on.some((p) => p[2] < -0.1));
    for (const [x, y, z] of on) {
      assert.ok(Math.abs(y - slope(x)) < 1e-4, `${id}: no toca el suelo`);
      assert.ok(Math.hypot(x - 2, z - 0.1) > CUP_R, 'sobre el hoyo');
    }
    r.run(0.7, 0);
    assert.equal(pieces(g).length, 0, `${id}: siguen en pie con la bola parada`);
    assert.ok(g.obj.visible, 'la placa del suelo tarda más en irse');
    r.fx.dispose();
  }
});

test('agua, reset y corte: no queda ninguna pieza colgada ni salta a otro sitio', () => {
  for (const id of WITH_PIECES) {
    const r = rig(id), g = r.fx.ground;
    r.run(0.4, 8);
    r.pos.x += 20; // portal
    r.run(0.2, 8);
    assert.ok(pieces(g).every((p) => p[0] < 3.4 || p[0] > 22.9), 'piezas por el camino del portal');
    r.fx.onHazard('water', r.pos);
    assert.equal(pieces(g).length, 0);
    r.run(0.3, 8);
    assert.ok(pieces(g).length > 0);
    r.fx.reset();
    assert.equal(pieces(g).length, 0);
    const tex = g.tex;
    let freed = 0;
    tex.addEventListener('dispose', () => freed++);
    r.fx.setLevel('low');
    assert.equal(freed, 1, 'la textura de las piezas se libera');
    r.fx.dispose();
  }
});

test('al rodar no se acumula nada: mismos arrays y un solo tramo de subida por atributo', () => {
  const r = rig('antimatter_void'), g = r.fx.ground, { data, vp, vi, idx } = g, ranges = g.parts.map((p) => p[1]);
  r.run(3, 9);
  assert.ok(g.data === data && g.vp === vp && g.vi === vi && g.idx === idx);
  g.parts.forEach(([attr], i) => assert.ok(attr.updateRanges.length === 1 && attr.updateRanges[0] === ranges[i]));
  r.fx.dispose();
});

test('choque: marca propia en el muro, y en el suelo si no hay muro fijo; misma vida en el dibujo', () => {
  const segs = [[[0, 0], [0, 2]]], wallAt = (x, z, nx, nz, o) => fitWall(segs, x, z, nx, nz, o);
  for (const [id, kind] of BALLS) {
    const fx = new SkinFX(new THREE.Scene(), skinById(id), { quality: 'high', groundAt: () => 1, wallAt }), s = fx.stamps;
    assert.ok(kind >= 60);
    fx.onWall(1, new THREE.Vector3(-0.28, 1 + BALL_R, 1), NORMAL);
    fx.onWall(1, new THREE.Vector3(3, 1 + BALL_R, 3), NORMAL);
    fx.onBumper(new THREE.Vector3(3, 1 + BALL_R, 3));
    assert.deepEqual([0, 1, 2].map((i) => s.info.getX(i)), [kind, kind, kind]);
    assert.deepEqual([0, 1, 2].map((i) => s.size.getW(i)), [1, 0, 0]);
    for (const k of ['wall', 'floor']) assert.ok(STAMP_LOOKS[id].frag.includes(`LIFE = ${SKIN_SIG[id].stamps[k].life.toFixed(3)};`));
    assert.ok(s.mat.vertexShader.includes('nudge((viewMatrix'), 'por encima del rastro');
    assert.ok(s.geo.attributes.position.count / 3 < 9000);
    for (const a of Object.values(s.geo.attributes)) assert.ok(a.array.every(Number.isFinite), id);
    fx.dispose();
  }
});

test('choques seguidos: el fogonazo, como mucho dos veces por segundo', () => {
  for (const [id] of BALLS) {
    const fx = new SkinFX(new THREE.Scene(), skinById(id), { quality: 'high' });
    assert.ok(SKIN_SIG[id].flash && STAMP_LOOKS[id].frag.includes('1.0 - vI.w'), id);
    let bright = 0;
    for (let i = 0; i < 10; i++) {
      fx.t = i * 0.1;
      const n = fx.stamps.next;
      fx.onWall(1, new THREE.Vector3(0, BALL_R, 0), NORMAL);
      if (fx.stamps.info.getW(n) === 0) bright++;
    }
    assert.ok(bright >= 1 && bright <= 2, `${id}: ${bright}`);
    fx.dispose();
  }
});

test('reducir movimiento: rastro quieto, choque sin fogonazo y hoyo ya abierto', () => {
  setReducedMotionForTests(true);
  for (const [id] of BALLS) {
    const r = rig(id);
    r.run(0.3, 6);
    r.fx.onWall(1, r.pos, NORMAL);
    r.fx.onSink(new THREE.Vector3(r.pos.x, 0, 0));
    r.run(0.1);
    assert.equal(r.fx.ground.mat.uniforms.uStill.value, 1, id);
    assert.equal(r.fx.stamps.mat.uniforms.uStill.value, 1, id);
    for (const m of [r.fx.hole.mats.solid, r.fx.hole.mats.fx]) assert.equal(m.uniforms.uStill.value, 1, id);
    r.fx.dispose();
  }
});

test('hoyo: volumen real que no tapa el agujero, pocos polígonos, y entra y sale sin saltos', () => {
  const box = new THREE.Box3(), size = new THREE.Vector3();
  for (const [id] of BALLS) {
    const def = HOLE_PROPS[id], g = def.solid.geometry(), f = def.fx.geometry();
    assert.ok(g.attributes.position.count / 3 <= 7000, `${id}: ${g.attributes.position.count / 3} triángulos`);
    for (const a of [...Object.values(g.attributes), ...Object.values(f.attributes)]) assert.ok(a.array.every(Number.isFinite), id);
    box.setFromBufferAttribute(g.attributes.position).getSize(size);
    assert.ok(Math.min(size.x, size.y, size.z) > 0.1, `${id}: es un plano`);
    if (id !== 'ice') for (let i = 0; i < g.attributes.position.count; i++) { // las losas; bloques sueltos y púas los coloca el shader
      if (g.attributes.aRig.getX(i) <= 1) assert.ok(Math.hypot(g.attributes.position.getX(i), g.attributes.position.getZ(i)) > CUP_R - 0.005, id);
    }
    const u = def.uniforms(), prev = {};
    for (let t = 0; t < def.life; t += DT) {
      def.pose(u, t, def.life, false);
      for (const [k, { value }] of Object.entries(u)) {
        assert.ok(Number.isFinite(value));
        if (k in prev) assert.ok(Math.abs(value - prev[k]) < 0.25, `${id} ${k} salta en ${t.toFixed(2)}`);
        prev[k] = value;
      }
    }
    assert.ok(u.uGone.value > 0.95, `${id}: queda a la vista al acabar`);
    g.dispose();
    f.dispose();
  }
});
