import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installCanvasStub } from './helpers/canvasStub.js';
import { BALL_R, CUP_R } from '../src/game/physics.js';
import { SKINS, skinById } from '../src/progress/skins.js';
import { skinEvolution } from '../src/progress/skinEvolution.js';
import { envelopeOn, mythicOn, setReducedMotionForTests } from '../src/game/render/skins/fxRules.js';
import { TRAIL_MAX_WIDTH } from '../src/game/render/skins/groundTrail.js';
import { WALL_VIEW_D, WALL_VIEW_H, fitWall } from '../src/game/render/skins/wallFit.js';
import { RibbonTrail } from '../src/game/render/effects.js';
import { SkinFX } from '../src/game/render/skins/skinFx.js';

installCanvasStub();
afterEach(() => setReducedMotionForTests(null));

const DT = 1 / 60;
const QUALITIES = ['low', 'medium', 'high'];
const MYTHIC = ['event_horizon', 'midas_touch', 'anima_errante', 'abyssal_tide', 'prestigio_platino'];
const NORMAL = new THREE.Vector3(-1, 0, 0);

/** SkinFX con una bola que rueda en línea recta por un suelo a la altura `h`. */
function rig(id, quality = 'high', h = 0) {
  const scene = new THREE.Scene();
  const fx = new SkinFX(scene, skinById(id), { quality, groundAt: () => h });
  const pos = new THREE.Vector3(0, h + BALL_R, 0);
  const ctx = { pos, speed: 0, moving: false, camera: { position: new THREE.Vector3(0, 3, 4) }, cup: null };
  let t = 0;
  return {
    scene, fx, pos, ctx,
    run(seconds, speed = 0, each) {
      for (let k = 0; k < Math.round(seconds / DT); k++) {
        ctx.speed = speed;
        ctx.moving = speed > 0.5;
        pos.x += speed * DT;
        t += DT;
        fx.update(t, DT, ctx);
        each?.(t);
      }
    },
  };
}

/** Todos los momentos seguidos, sin esperar a que se apaguen. */
function everyMoment({ fx, pos, run }) {
  fx.onCharge(1);
  run(0.1);
  fx.onCharge(0);
  fx.onHit(1, pos, new THREE.Vector3(1, 0, 0));
  run(0.5, 12);
  fx.onBoost(pos);
  fx.onSurface('sand');
  fx.onSurface('ice');
  fx.onLaunch(pos);
  fx.onLand(pos, 1);
  fx.onWall(1, pos, NORMAL);
  fx.onBumper(pos);
  fx.onLip(pos);
  run(0.1, 12);
  fx.onPortal(pos, pos.clone().setX(pos.x + 5));
  fx.onHazard('water', pos);
  run(0.3, 12);
  fx.onRest(pos);
}

test('Midas y Platino no crean estela, capa envolvente ni aura en ninguna calidad', () => {
  for (const id of ['midas_touch', 'prestigio_platino']) {
    assert.equal(skinById(id).fx.trail.style, 'none');
    const r = rig(id, 'low');
    for (const q of [...QUALITIES, 'low', 'high']) { // también al cambiar de calidad en marcha
      r.fx.setLevel(q);
      everyMoment(r);
      for (const k of ['ribbon', 'pointTrail', 'aura', 'shell', 'envelope', 'disc', 'trailSpec', 'rollSpec']) assert.equal(r.fx[k], null, `${id} ${q}: ${k}`);
    }
    r.fx.dispose();
  }
});

test('Horizonte, Ánima y Marea llevan estela y capa envolvente, y nada en el suelo', () => {
  for (const id of ['event_horizon', 'anima_errante', 'abyssal_tide']) for (const [q, env] of [['low', false], ['medium', true], ['high', true]]) {
    const { fx } = rig(id, q);
    assert.equal(fx.ground, null);
    assert.equal(!!fx.envelope, env, q);
    assert.ok(fx.ribbon || fx.pointTrail, q);
    assert.equal(fx.aura, null); // la sustituye la capa
    fx.dispose();
  }
});

test('presupuesto: segmentos, marcas y llamadas persistentes por calidad', () => {
  const MAX = { low: 2, medium: 5, high: 7 }, SEG = { low: 24, medium: 48, high: 96 }, ST = { low: 0, medium: 3, high: 6 }, PART = { low: 40, medium: 120, high: 300 };
  for (const id of MYTHIC) for (const q of QUALITIES) {
    const r = rig(id, q);
    let peak = 0;
    const look = () => { const s = r.fx.stats(); peak = Math.max(peak, s.persistentDrawCalls); assert.ok(s.particles <= PART[q]); };
    everyMoment(r);
    for (let i = 0; i < 8; i++) { r.fx.onWall(1, r.pos, NORMAL); r.run(0.1, 12, look); }
    r.fx.onSink(r.pos);
    r.run(1, 0, look);
    assert.ok(peak >= 1 && peak <= MAX[q], `${id} ${q}: ${peak} llamadas`);
    assert.equal(r.fx.stamps?.max ?? 0, ST[q], `${id} ${q}: marcas`);
    if (r.fx.ground) assert.equal(r.fx.ground.n, SEG[q]);
    r.fx.dispose();
  }
});

test('el rastro de Midas existe también en Baja, cabe en 2,2 diámetros y no pinta sobre el hoyo', () => {
  const r = rig('midas_touch', 'low');
  r.ctx.cup = [2, 0];
  r.run(0.5, 6);
  const g = r.fx.ground;
  assert.ok(g.obj.visible);
  const e = g.E, w = Math.hypot(e[6] - e[9], e[7] - e[10], e[8] - e[11]);
  assert.ok(w > BALL_R * 2 && w <= BALL_R * 2 * 2.2 + 1e-6, String(w));
  assert.equal(TRAIL_MAX_WIDTH, BALL_R * 2 * 2.2);
  assert.ok(g.mat.uniforms.uCup.value.z >= CUP_R);
  r.fx.dispose();
});

test('altura real del suelo en rastro, anillos, manchas y marcas', () => {
  const r = rig('midas_touch', 'high', 2);
  r.run(0.4, 6);
  for (let i = 0; i < r.fx.ground.count; i++) assert.ok(Math.abs(r.fx.ground.E[i * 6 + 1] - 2) < 0.05);
  r.fx.onSink(new THREE.Vector3(0, 2, 0));
  const m = new THREE.Matrix4();
  r.fx.stamps.obj.getMatrixAt(0, m);
  assert.ok(Math.abs(m.elements[13] - 2) < 0.05);
  assert.ok(Math.abs(r.fx.sheet.obj.position.y - 2) < 0.05);
  r.run(1.2);
  for (const s of r.fx.solids) for (let i = 0; i < s.n; i++) assert.ok(s.p[i * 3 + 1] > 1.95, `${s.kind} bajo el suelo`);
  r.fx.dispose();
  // una bola con manchas de siempre: solo cambia la altura
  const f = rig('crimson_dragon', 'high', 2); // ninguna bola mancha ya al rodar (Criónova deja su placa de hielo): la del hoyo
  f.fx.onSink(new THREE.Vector3(0, 2, 0));
  f.run(0.1);
  const spots = f.fx.decals.items.filter((it) => it.life > 0);
  assert.ok(spots.length > 0 && spots.every((it) => Math.abs(it.m.position.y - 2) < 0.05));
  f.fx.dispose();
});

test('el rastro se corta en pared, salto y portal, y se vacía al caer al agua', () => {
  const r = rig('midas_touch', 'high');
  const gaps = () => r.fx.ground.G.slice(0, r.fx.ground.count).reduce((a, b) => a + b, 0);
  r.run(0.3, 6);
  const base = gaps();
  r.fx.onWall(1, r.pos, NORMAL);
  r.run(0.1, 6);
  assert.equal(gaps(), base + 1);
  r.pos.x += 6; // portal
  r.run(0.1, 6);
  assert.equal(gaps(), base + 2);
  r.pos.y = 1.5; // en el aire no pinta
  const n = r.fx.ground.count;
  r.run(0.1, 6);
  assert.ok(r.fx.ground.count <= n);
  r.fx.onHazard('water', r.pos);
  assert.equal(r.fx.ground.count, 0);
  assert.equal(r.fx.ground.obj.visible, false);
  r.fx.dispose();
});

test('reducir movimiento: sin anillos, destellos ni ecos; queda un rastro quieto', () => {
  setReducedMotionForTests(true);
  for (const id of MYTHIC) {
    const r = rig(id, 'high');
    const quiet = () => {
      assert.equal(r.fx.shock.activeCount(), 0, `${id}: anillo`);
      assert.equal(r.fx.echo, null, `${id}: eco`);
      assert.equal(r.fx.light.intensity, 0, `${id}: luz`);
    };
    everyMoment(r);
    quiet();
    r.run(0.3, 12, quiet);
    if (r.fx.ground) {
      assert.ok(r.fx.ground.obj.visible);
      assert.equal(r.fx.ground.mat.uniforms.uTime.value, 0);
      assert.equal(r.fx.ground.mat.uniforms.uStill.value, 1);
    }
    if (r.fx.envelope) assert.equal(r.fx.envelope.mat.uniforms.uMythic.value, 0);
    r.fx.onSink(r.pos);
    r.run(1.8, 0, quiet);
    r.fx.dispose();
  }
});

test('la embocada ha terminado a los 1,8 s', () => {
  for (const id of MYTHIC) {
    const r = rig(id, 'high');
    r.fx.onSink(new THREE.Vector3(0, 0, 0));
    r.run(0.1);
    assert.ok(r.fx.stamps.alive > 0, id);
    let drawn = 0;
    r.run(1.75, 0);
    drawn = r.fx.stamps.alive + r.fx.shock.activeCount() + r.fx.solids.reduce((n, x) => n + x.n, 0);
    for (const k of ['sheet', 'souls', 'jellies', 'rings', 'ghosts']) assert.ok(!r.fx[k]?.obj.visible, `${id}: ${k}`);
    assert.equal(drawn, 0, id);
    assert.equal(r.fx.sinkT, -1, id);
    r.fx.dispose();
  }
});

test('reset lo vacía todo y dispose libera geometrías, materiales y texturas', () => {
  for (const id of MYTHIC) for (const q of QUALITIES) {
    const r = rig(id, q);
    everyMoment(r);
    r.fx.onSink(r.pos);
    r.run(0.1);
    r.fx.reset();
    assert.equal(r.fx.particles.n, 0);
    assert.equal(r.fx.ground?.count ?? 0, 0);
    assert.equal(r.fx.stamps?.alive ?? 0, 0);
    assert.equal(r.fx.envelope?.obj.visible ?? false, false);
    assert.equal(r.fx.charge, 0);
    const pending = new Set();
    const watch = (x) => { if (x && !pending.has(x)) { pending.add(x); x.addEventListener('dispose', () => pending.delete(x)); } };
    for (const p of [r.fx.ground, r.fx.envelope, r.fx.stamps, r.fx.ribbon, ...r.fx.solids, r.fx.sheet, r.fx.ghosts, r.fx.souls, r.fx.jellies, r.fx.rings, r.fx.jets, r.fx.disc && { geo: r.fx.disc.geometry, mat: r.fx.disc.material }]) if (p) { watch(p.geo); watch(p.mat); }
    if (r.fx.groundMap) watch(r.fx.groundMap);
    r.fx.dispose();
    assert.equal(pending.size, 0, `${id} ${q}: sin liberar`);
    assert.equal(r.scene.children.length, 0, `${id} ${q}: objetos en la escena`);
    r.fx.dispose(); // repetirlo no falla
  }
});

test('todas las bolas aceptan todos los avisos; las que no son míticas no reaccionan a los nuevos', () => {
  for (const s of SKINS) {
    const r = rig(s.id, 'medium');
    everyMoment(r);
    if (!['event_horizon', 'anima_errante', 'abyssal_tide'].includes(s.id)) assert.equal(r.fx.envelope, null, `${s.id}: capa envolvente`);
    if (s.tier !== 'mythic') {
      r.fx.reset();
      r.run(0.05);
      r.fx.onCharge(1);
      r.fx.onBoost(r.pos);
      r.fx.onLaunch(r.pos);
      r.fx.onLand(r.pos, 1);
      r.fx.onHazard('lava', r.pos);
      r.fx.onPortal(r.pos, r.pos);
      r.fx.onRest(r.pos);
      assert.equal(r.fx.particles.n, 0, s.id);
      assert.equal(r.fx.charge + r.fx.boostT, 0, s.id);
    }
    r.fx.dispose();
  }
});

test('tramos de velocidad: la capa nace a 5 y el rasgo mítico a 9', () => {
  assert.equal(envelopeOn(5), 0);
  assert.ok(envelopeOn(7) > 0.3 && envelopeOn(9) === 1);
  assert.equal(mythicOn(9), 0);
  assert.equal(mythicOn(13), 1);
});

test('evolución: una por hoyo al par o mejor, tope 5 y solo en míticas', () => {
  const midas = skinById('midas_touch');
  const card = [{ strokes: 2, par: 3 }, null, { strokes: 3, par: 3 }, { strokes: 4, par: 3 }, { strokes: 1, par: null }];
  assert.equal(skinEvolution(midas, card), 2);
  assert.equal(skinEvolution(midas, null), 0);
  assert.equal(skinEvolution(midas, Array(9).fill({ strokes: 1, par: 3 })), 5);
  assert.equal(skinEvolution(skinById('ice'), card), 0);
  // el nivel que recibe SkinFX sobrevive al reset del hoyo y hace crecer el disco
  const r = rig('event_horizon', 'high');
  r.fx.setState(5);
  r.fx.reset();
  r.run(0.05);
  assert.equal(r.fx.disc.material.uniforms.uGrow.value, 1);
  assert.ok(r.fx.disc.scale.x > 1.3);
  r.fx.dispose();
});

test('la marca se ajusta al muro golpeado: cara, extremos, suelo y canto', () => {
  const out = {};
  // muro de 2 m a lo largo de z; la bola llega por la izquierda, a 0,5 m de un extremo
  const segs = [[[0, 0], [0, 2]], [[5, 5], [9, 5]]];
  assert.ok(fitWall(segs, -0.28, 0.5, -1, 0, out));
  assert.ok(Math.abs(out.x + 0.15) < 1e-9 && Math.abs(out.z - 0.5) < 1e-9);
  assert.deepEqual([out.nx, Math.abs(out.nz)], [-1, 0]);
  // la derecha es (nz, -nx) = +z: queda el resto del muro más medio grueso
  assert.ok(Math.abs(out.right - 1.65) < 1e-9 && Math.abs(out.left - 0.65) < 1e-9);
  // un muro que sigue recto en otro tramo cuenta entero
  assert.ok(fitWall([[[0, 0], [0, 2]], [[0, 2], [0.1, 4]]], -0.28, 1.9, -1, 0, out));
  assert.ok(out.right > 2);
  // aspa o bloque móvil: no hay muro fijo cerca
  assert.equal(fitWall(segs, 3, 3, -1, 0, out), false);

  const scene = new THREE.Scene();
  const fx = new SkinFX(scene, skinById('midas_touch'), { quality: 'high', groundAt: () => 1, wallAt: (x, z, nx, nz, o) => fitWall(segs, x, z, nx, nz, o) });
  fx.onWall(1, new THREE.Vector3(-0.28, 1 + BALL_R, 0.5), NORMAL);
  const { fit, size } = fx.stamps;
  assert.ok(Math.abs(fit.getX(0) - BALL_R) < 1e-6, 'suelo');
  assert.ok(Math.abs(fit.getY(0) - (WALL_VIEW_H - BALL_R)) < 1e-6, 'canto');
  assert.ok(Math.abs(size.getZ(0) - WALL_VIEW_D) < 1e-6 && size.getW(0) === 1);
  // contra algo que se mueve, la marca va al suelo
  fx.onWall(1, new THREE.Vector3(3, 1 + BALL_R, 3), NORMAL);
  assert.equal(size.getW(1), 0);
  fx.dispose();
});

test('las monedas rebotan en el suelo, no atraviesan el muro y caen por el hoyo', () => {
  const r = rig('midas_touch', 'high');
  r.pos.x = -BALL_R;
  r.fx.onWall(1, r.pos, NORMAL); // cara del muro en x = 0
  const coins = r.fx.solids[0];
  assert.ok(coins.n > 0);
  r.run(0.9, 0, () => { for (let i = 0; i < coins.n; i++) if (coins.p[i * 3 + 1] < WALL_VIEW_H - 0.02) assert.ok(coins.p[i * 3] < 0.05, 'dentro del muro'); });
  for (let i = 0; i < coins.n; i++) assert.ok(coins.p[i * 3 + 1] >= 0);
  r.fx.reset();
  r.ctx.cup = [0, 0];
  coins.spawn(0, 0.3, 0, 0, 0, 0, 0.05, 5, Math.random);
  r.run(1);
  assert.equal(coins.n, 0);
  r.fx.dispose();
});

test('Marea en reposo: chorrillos finos y burbujas que salen de la bola y nada pintado en el suelo', () => {
  const r = rig('abyssal_tide', 'high');
  let most = 0;
  r.run(3, 0, () => { most = Math.max(most, r.fx.jets.n); });
  assert.ok(most >= 8 && most <= 17, String(most));
  assert.equal(r.fx.stamps.alive, 0);
  assert.equal(r.fx.decals.items.some((it) => it.life > 0), false);
  // al rodar dejan de nacer y los que quedan caen
  r.run(1.6, 6);
  assert.equal(r.fx.jets.obj.visible, false);
  r.fx.dispose();
  setReducedMotionForTests(true);
  const q = rig('abyssal_tide', 'high');
  q.run(2, 0);
  assert.equal(q.fx.jets.obj.visible, false);
  q.fx.dispose();
});

test('el choque de Ánima suelta una sola alma que se queda en la pared, sube y se apaga', () => {
  const r = rig('anima_errante', 'high'), g = r.fx.souls, m = new THREE.Matrix4(), v = new THREE.Vector3();
  const alive = () => { const out = []; for (let i = 0; i < g.max; i++) if (g.info.getW(i) > 0) { g.obj.getMatrixAt(i, m); out.push(v.setFromMatrixColumn(m, 1).length()); } return out; };
  const hitAt = r.pos.clone();
  r.fx.onWall(1, r.pos, NORMAL);
  r.run(0.3);
  assert.equal(alive().length, 1);
  assert.equal(r.fx.ghosts.t.some((k) => k < 1), false, 'ningún otro fantasma');
  const where = () => { g.obj.getMatrixAt(3, m); return v.setFromMatrixPosition(m).toArray(); }, was = where(), up = g.info.getZ(3);
  r.run(0.15, 6); // la bola se va; el alma no
  assert.deepEqual(where(), was);
  assert.ok(g.info.getZ(3) > up, 'sube');
  r.fx.onWall(1, hitAt, NORMAL); // otro toque enseguida no saca un segundo fantasma
  r.run(0.1);
  assert.equal(alive().length, 1);
  r.run(1.3);
  assert.equal(g.obj.visible, false);
  r.fx.onSink(r.pos);
  r.run(0.5);
  assert.equal(alive().length, 3);
  r.fx.dispose();
});

test('la cinta no se retuerce al rebotar: se estrecha y se apaga en la esquina', () => {
  const trail = new RibbonTrail(new THREE.Scene(), { segments: 48, width: 2, taper: 0, step: 0.095, look: 'void main() {}' });
  const pos = new THREE.Vector3(0, 0.1, 0), cam = new THREE.Vector3(1, 3, 3);
  for (let i = 0; i < 40; i++) { pos.x += i < 20 ? 0.1 : -0.1; pos.z += 0.03; trail.update(i / 60, 1 / 60, pos, true, cam); }
  const p = trail.vp.array, c = trail.vc.array, wide = [];
  for (let i = 0; i < trail.count; i++) wide.push(Math.hypot(p[i * 6] - p[i * 6 + 3], p[i * 6 + 1] - p[i * 6 + 4], p[i * 6 + 2] - p[i * 6 + 5]));
  const at = wide.indexOf(Math.min(...wide));
  assert.ok(wide[at] < Math.max(...wide) * 0.3 && c[at * 8 + 3] < 0.05);
  // ningún cruce: el mismo borde queda siempre del mismo lado
  for (let i = 1; i < trail.count; i++) {
    let d = 0;
    for (let k = 0; k < 3; k++) d += (p[i * 6 + k] - p[i * 6 + 3 + k]) * (p[i * 6 - 6 + k] - p[i * 6 - 3 + k]);
    assert.ok(d >= 0, String(i));
  }
  trail.dispose();
});

test('al cortarse, la cinta vieja se disuelve y la nueva nace en punta', () => {
  const trail = new RibbonTrail(new THREE.Scene(), { segments: 48, width: 2, taper: 0, step: 0.095, look: 'void main() {}' });
  const pos = new THREE.Vector3(0, 0.1, 0), cam = new THREE.Vector3(1, 3, 3), go = (n, v) => { for (let i = 0; i < n; i++) { pos.x += v; trail.update(i / 60, 1 / 60, pos, true, cam); } };
  go(15, 0.1);
  trail.sever();
  go(14, -0.1);
  const c = trail.vc.array, p = trail.vp.array, w = (i) => Math.hypot(p[i * 6] - p[i * 6 + 3], p[i * 6 + 1] - p[i * 6 + 4], p[i * 6 + 2] - p[i * 6 + 5]);
  let first = -1;
  for (let i = 0; i < trail.count; i++) {
    if (trail.dist[i] <= trail.cutAt) assert.ok(c[i * 8 + 3] < 1e-6, 'lo viejo ya no se ve');
    else first = i;
  }
  assert.ok(w(first) < w(0) * 0.3 && c[first * 8 + 3] < 0.1 && c[3] > 0.9);
  trail.dispose();
});
