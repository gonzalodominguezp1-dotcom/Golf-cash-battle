import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installCanvasStub } from './helpers/canvasStub.js';
import { BALL_R, CUP_R } from '../src/game/physics.js';
import { SKINS, skinById } from '../src/progress/skins.js';
import { setReducedMotionForTests } from '../src/game/render/skins/fxRules.js';
import { DRAGON_WIDTH } from '../src/game/render/skins/dragonRibbon.js';
import { ROLL_R, TRAIL_MAX_WIDTH } from '../src/game/render/skins/groundTrail.js';
import { HOLE_PROPS, HOLE_SECONDS, HoleProp } from '../src/game/render/skins/holeProp.js';
import { STAMP } from '../src/game/render/skins/impactStamp.js';
import { WALL_VIEW_H, fitWall } from '../src/game/render/skins/wallFit.js';
import { SKIN_SIG, SkinFX } from '../src/game/render/skins/skinFx.js';

installCanvasStub();
afterEach(() => setReducedMotionForTests(null));

const DT = 1 / 60;
const QUALITIES = ['low', 'medium', 'high'];
const READY = ['crimson_dragon', 'rank_mensual_oro', 'supernova_solar', 'tormenta_voltaica', 'galaxy']; // con diseño nuevo ya hecho
READY.push('prestigio_oro', 'damascus_imperial', 'diamond'); // detalle en skin-fx-joyas.test.js
READY.push('kintsugi_neon', 'antimatter_void', 'ice'); // detalle en skin-fx-suelo.test.js
READY.push('emerald', 'rank_mensual'); // detalle en skin-fx-suelo-piezas.test.js
const NORMAL = new THREE.Vector3(-1, 0, 0);

function rig(id, quality = 'high', groundAt = () => 0) {
  const scene = new THREE.Scene();
  const fx = new SkinFX(scene, skinById(id), { quality, groundAt });
  const pos = new THREE.Vector3(0, groundAt(0, 0) + BALL_R, 0);
  const ctx = { pos, speed: 0, moving: false, camera: { position: new THREE.Vector3(0, 3, 4) }, cup: null };
  let t = 0;
  return {
    scene, fx, pos, ctx,
    run(seconds, speed = 0, each) {
      for (let k = 0; k < Math.round(seconds / DT); k++) {
        ctx.speed = speed;
        ctx.moving = speed > 0.5;
        pos.x += speed * DT;
        pos.y = groundAt(pos.x, pos.z) + BALL_R;
        t += DT;
        fx.update(t, DT, ctx);
        each?.(t);
      }
    },
  };
}

function everyMoment({ fx, pos, run }, each) {
  fx.onCharge(1);
  run(0.1, 0, each);
  fx.onCharge(0);
  fx.onHit(1, pos, new THREE.Vector3(1, 0, 0));
  run(0.5, 12, each);
  fx.onBoost(pos);
  fx.onLaunch(pos);
  fx.onLand(pos, 1);
  fx.onWall(1, pos, NORMAL);
  fx.onBumper(pos);
  fx.onLip(pos);
  run(0.1, 12, each);
}

test('presupuesto: máximo 5 llamadas persistentes en Alta y Media y 2 en Baja, con todos los momentos seguidos', () => {
  const MAX = { low: 2, medium: 5, high: 5 }, PART = { low: 40, medium: 120, high: 300 };
  for (const id of READY) for (const q of QUALITIES) {
    const r = rig(id, q);
    let peak = 0;
    const look = () => { const s = r.fx.stats(); peak = Math.max(peak, s.persistentDrawCalls); assert.ok(s.particles <= PART[q]); };
    everyMoment(r, look);
    for (let i = 0; i < 8; i++) { r.fx.onWall(1, r.pos, NORMAL); r.run(0.1, 12, look); }
    r.fx.onSink(r.pos);
    look();
    r.run(0.4, 0, look);
    r.fx.setLevel('low'); // el gobernador puede bajar y subir la calidad en plena embocada
    r.fx.setLevel(q);
    r.run(1.5, 0, look);
    r.fx.reset();
    everyMoment(r, look);
    assert.ok(peak >= 1 && peak <= MAX[q], `${id} ${q}: ${peak} llamadas`);
    r.fx.dispose();
  }
});

test('avance: el Dragón lleva estela y nada en el suelo; el Rey, alfombra y ninguna estela en ninguna calidad', () => {
  for (const q of QUALITIES) {
    const d = rig('crimson_dragon', q), k = rig('rank_mensual_oro', q);
    everyMoment(d);
    everyMoment(k);
    assert.equal(d.fx.ground, null);
    assert.equal(!!d.fx.ribbon, q !== 'low');
    assert.equal(!!d.fx.pointTrail, q === 'low');
    for (const x of ['ribbon', 'pointTrail', 'trailSpec', 'rollSpec']) assert.equal(k.fx[x], null, `${q}: ${x}`);
    assert.ok(k.fx.ground.obj.visible, q);
    for (const r of [d, k]) assert.equal(r.fx.envelope, null);
    d.fx.dispose();
    k.fx.dispose();
  }
  assert.equal(skinById('rank_mensual_oro').fx.trail.style, 'none');
});

test('golpe, reposo y aura siguen como estaban; sin maxParticles ni trailRate', () => {
  for (const id of READY) {
    if (id === 'antimatter_void') continue; // nunca tuvo aura y sí tiene tope de partículas: skin-fx-suelo.test.js
    const { fx, tier } = skinById(id), epic = tier === 'epic'; // Galaxia es épica: sin aura, como siempre
    assert.equal(fx.hit, 'burst');
    assert.equal(fx.aura, epic ? null : 'soft');
    assert.equal(fx.lip, epic ? null : 'flash');
    assert.equal(fx.sink, epic ? 'burst' : 'cinematic');
    assert.equal(fx.maxParticles, id === 'tormenta_voltaica' ? 18 : undefined);
    assert.equal(fx.trailRate, id === 'tormenta_voltaica' ? 8 : undefined);
    assert.equal(SKIN_SIG[id].rest, undefined);
    if (epic) continue;
    const r = rig(id, 'high');
    r.run(0.1);
    assert.ok(r.fx.aura.visible && r.fx.shell.visible);
    r.fx.onSink(r.pos);
    assert.ok(!r.fx.aura.visible && !r.fx.shell.visible, 'la bola ya está en el hoyo');
    r.fx.reset();
    assert.ok(r.fx.aura.visible && r.fx.shell.visible);
    r.fx.dispose();
  }
});

test('la estela del Dragón y la alfombra caben en 2,2 diámetros', () => {
  const d = rig('crimson_dragon');
  assert.ok(d.fx.ribbon.width * 2 <= TRAIL_MAX_WIDTH + 1e-9);
  assert.equal(skinById('crimson_dragon').fx.trail.width, DRAGON_WIDTH, 'el dibujo mide en metros: los dos anchos van juntos');
  d.fx.dispose();
});

test('el objeto del hoyo se crea al embocar, dura 1,8 s o menos y se libera al terminar', () => {
  for (const id of READY) for (const q of ['medium', 'high']) {
    const r = rig(id, q, () => 2);
    everyMoment(r);
    assert.equal(r.fx.hole, null, 'antes de embocar no existe');
    r.fx.onSink(new THREE.Vector3(1, 2, 3));
    const { hole } = r.fx;
    assert.ok(hole && hole.obj.parent === r.scene);
    assert.deepEqual(hole.obj.position.toArray(), [1, 2, 3]);
    const pending = new Set();
    for (const m of hole.meshes) for (const x of [m.geometry, m.material]) { pending.add(x); x.addEventListener('dispose', () => pending.delete(x)); }
    assert.equal(pending.size, hole.calls * 2);
    r.run(1);
    assert.equal(r.fx.hole, hole);
    r.run(0.8);
    assert.equal(r.fx.hole, null, `${id}: sigue tras 1,8 s`);
    assert.equal(hole.obj.parent, null);
    assert.equal(pending.size, 0);
    r.fx.dispose();
  }
  for (const def of Object.values(HOLE_PROPS)) assert.ok(def.life <= HOLE_SECONDS);
  // aunque una definición pida más, se recorta
  const p = new HoleProp(new THREE.Scene(), { ...HOLE_PROPS.rank_mensual_oro, life: 9 }, { x: 0, y: 0, z: 0 });
  assert.equal(p.life, HOLE_SECONDS);
  p.dispose();
});

test('en Baja el hoyo no lleva objeto', () => {
  for (const id of READY) {
    const r = rig(id, 'low');
    r.fx.onSink(r.pos);
    r.run(0.2);
    assert.equal(r.fx.hole, null);
    assert.equal(r.fx.holePrimer, null);
    r.fx.dispose();
  }
});

test('reset, dispose y el cambio de calidad liberan el objeto del hoyo a medias y todo lo demás', () => {
  for (const id of READY) for (const end of ['reset', 'dispose', 'level', 'again']) {
    const r = rig(id, 'high');
    everyMoment(r);
    r.fx.onSink(r.pos);
    r.run(0.3);
    const pending = new Set();
    const watch = (x) => { if (x && !pending.has(x)) { pending.add(x); x.addEventListener('dispose', () => pending.delete(x)); } };
    const old = r.fx.hole;
    for (const m of old.meshes) { watch(m.geometry); watch(m.material); }
    if (end === 'reset') r.fx.reset();
    if (end === 'dispose') r.fx.dispose();
    if (end === 'level') r.fx.setLevel('low');
    if (end === 'again') r.fx.onSink(r.pos);
    assert.equal(pending.size, 0, `${id} ${end}`);
    assert.equal(old.obj.parent, null);
    for (const p of [r.fx.ground, r.fx.stamps, r.fx.ribbon]) if (p && end !== 'dispose') { watch(p.geo); watch(p.mat); }
    if (r.fx.holePrimer && end !== 'dispose') for (const x of [r.fx.holePrimer.geo, r.fx.holePrimer.mats.solid, r.fx.holePrimer.mats.fx]) watch(x);
    r.fx.dispose();
    assert.equal(pending.size, 0, `${id} ${end}: sin liberar`);
    assert.equal(r.scene.children.length, 0, `${id} ${end}: objetos en la escena`);
  }
});

test('modelos: pocos polígonos, sin números rotos, y ni la cabeza ni la corona son un plano', () => {
  const box = new THREE.Box3(), size = new THREE.Vector3();
  for (const [id, max] of [['crimson_dragon', 4000], ['rank_mensual_oro', 9000]]) {
    const g = HOLE_PROPS[id].solid.geometry();
    assert.ok(g.attributes.position.count / 3 <= max, `${id}: ${g.attributes.position.count / 3} triángulos`);
    for (const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite), id);
    box.setFromBufferAttribute(g.attributes.position).getSize(size);
    assert.ok(size.x > 0.25 && size.y > 0.25 && size.z > 0.25, `${id}: ${size.toArray()}`);
    g.dispose();
  }
  // la corona rodea el hoyo sin taparlo
  const c = HOLE_PROPS.rank_mensual_oro.solid.geometry(), p = c.attributes.position;
  for (let i = 0; i < p.count; i++) assert.ok(Math.hypot(p.getX(i), p.getZ(i)) > CUP_R);
  c.dispose();
});

test('el dragón asoma, abre la boca y vuelve a hundirse; el cuello sale siempre por dentro del hoyo', () => {
  const def = HOLE_PROPS.crimson_dragon, u = def.uniforms(), top = (t) => { def.pose(u, t, def.life, false); return u.uBone.value.at(-1).y; };
  assert.ok(top(0) < -0.3);
  const shut = u.uJaw.value;
  assert.ok(top(0.8) > 0.4);
  assert.ok(u.uJaw.value > shut + 0.4, 'boca abierta');
  assert.ok(top(def.life) < -0.2);
  for (let t = 0; t < def.life; t += 0.05) {
    def.pose(u, t, def.life, false);
    for (const b of u.uBone.value) { assert.ok(Number.isFinite(b.x + b.y + b.z)); if (b.y <= 0.02) assert.ok(Math.abs(b.x) < 0.05, 'bajo el césped, recto'); }
  }
});

test('reducir movimiento: sin anillos, luz ni ecos, y el objeto del hoyo queda quieto', () => {
  setReducedMotionForTests(true);
  for (const id of READY) {
    const r = rig(id, 'high');
    const quiet = () => {
      assert.equal(r.fx.shock.activeCount(), 0, `${id}: anillo`);
      assert.equal(r.fx.echo, null);
      assert.equal(r.fx.light.intensity, 0);
    };
    everyMoment(r, quiet);
    if (r.fx.ground) assert.equal(r.fx.ground.mat.uniforms.uStill.value, 1);
    if (r.fx.ribbon) assert.equal(r.fx.ribbon.mat.uniforms.uTime.value, 0);
    assert.equal(r.fx.stamps.mat.uniforms.uStill.value, 1);
    r.fx.onSink(r.pos);
    const shot = () => { const u = r.fx.hole.mats.uniforms; assert.equal(u.uStill.value, 1); return JSON.stringify(Object.entries(u).filter(([k]) => k !== 'uT' && k !== 'uK')); };
    r.run(0.1, 0, quiet);
    const first = shot();
    r.run(0.8, 0, quiet);
    assert.equal(shot(), first, `${id}: se mueve`);
    r.run(0.95, 0, quiet);
    assert.equal(r.fx.hole, null);
    r.fx.dispose();
  }
});

test('en el hoyo no hay destello blanco: lo cuenta el objeto', () => {
  for (const id of READY) assert.ok(SKIN_SIG[id].quietSink && SKIN_SIG[id].calm, id);
});

test('choques: zarpazos en el muro o en el suelo, y escudo entero en la cara del muro', () => {
  const segs = [[[0, 0], [0, 2]]], wallAt = (x, z, nx, nz, o) => fitWall(segs, x, z, nx, nz, o);
  for (const [id, kind] of [['crimson_dragon', STAMP.claws], ['rank_mensual_oro', STAMP.shield]]) for (const power of [0.2, 1]) {
    const fx = new SkinFX(new THREE.Scene(), skinById(id), { quality: 'high', groundAt: () => 1, wallAt });
    fx.onWall(power, new THREE.Vector3(-0.28, 1 + BALL_R, 1), NORMAL);
    const { info, fit, size } = fx.stamps;
    assert.equal(info.getX(0), kind);
    assert.equal(size.getW(0), 1, 'pegada al muro');
    assert.ok(Math.abs(fit.getX(0) + fit.getY(0) - WALL_VIEW_H) < 1e-6);
    if (kind === STAMP.shield) {
      // el dibujo va de -0,92 a +0,73 del semialto: ni pisa el césped ni se dobla por el canto
      const h = size.getY(0) / 2;
      assert.ok(fit.getX(0) >= h * 0.92 - 1e-6 && fit.getY(0) >= h * 0.72, 'se sale de la cara');
    }
    fx.onWall(1, new THREE.Vector3(3, 1 + BALL_R, 3), NORMAL); // aspa o bloque móvil
    assert.equal(info.getX(1), kind);
    assert.equal(size.getW(1), 0);
    fx.dispose();
  }
});

test('la alfombra acaba en un rollo pegado al suelo, bajo y continuo, que la va recogiendo', () => {
  assert.ok(ROLL_R * 2 <= BALL_R, 'como mucho media bola de alto');
  const slope = (x) => 0.2 * x, r = rig('rank_mensual_oro', 'high', slope);
  r.run(1, 5);
  const g = r.fx.ground, n = g.n * 2, p = g.vp.array;
  const u = g.mat.uniforms;
  assert.ok(Math.abs(u.uTail.value) < 1e-6, 'al principio, donde empezó el tiro');
  const width = Math.hypot(p[n * 3] - p[(n + 35) * 3], p[n * 3 + 2] - p[(n + 35) * 3 + 2]);
  assert.ok(width > 0.4 && width <= TRAIL_MAX_WIDTH, String(width));
  for (let i = n; i < n + 70; i++) { const y = p[i * 3 + 1] - slope(p[i * 3]); assert.ok(y > -0.02 && y < BALL_R + 0.02, String(y)); }
  // al pararse la bola avanza sin saltos hasta ella y desaparece todo
  let last = u.uTail.value, step = 0;
  r.run(1.7, 0);
  last = u.uTail.value;
  r.run(1, 0, () => { step = Math.max(step, u.uTail.value - last); assert.ok(u.uTail.value >= last - 1e-6); last = u.uTail.value; });
  assert.ok(last > 3 && step < 0.12, `${last} ${step}`);
  r.run(0.6, 0);
  assert.equal(g.obj.visible, false);
  r.fx.dispose();
});

test('el rollo respeta los cortes de la alfombra y su límite de largo', () => {
  const r = rig('rank_mensual_oro', 'high'), g = r.fx.ground;
  r.run(0.5, 6);
  r.fx.onWall(1, r.pos, NORMAL);
  r.run(3.2, 12, () => { assert.ok(Number.isFinite(g.tail) && g.tail <= g.D[0]); assert.ok(g.D[0] - g.tail <= 9.01, 'largo'); });
  assert.ok(g.geo.drawRange.count <= g.idx.count);
  r.fx.onHazard('water', r.pos);
  assert.equal(g.obj.visible, false);
  r.fx.dispose();
});

test('las demás bolas no llevan objeto en el hoyo; Midas y Platino, sin rollo', () => {
  for (const s of SKINS.filter((x) => !READY.includes(x.id))) assert.equal(HOLE_PROPS[s.id], undefined, s.id);
  for (const id of ['midas_touch', 'prestigio_platino']) {
    const r = rig(id);
    assert.equal(r.fx.holePrimer, null);
    assert.equal(r.fx.ground.roll, false);
    assert.equal(r.fx.ground.mat.defines.ROLL, undefined);
    r.fx.dispose();
  }
});
