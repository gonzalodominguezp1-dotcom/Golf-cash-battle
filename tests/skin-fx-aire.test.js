import { safeGlsl } from '../src/game/render/finite.js';
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installCanvasStub } from './helpers/canvasStub.js';
import { BALL_R } from '../src/game/physics.js';
import { skinById } from '../src/progress/skins.js';
import { FLASH_GAP, FlashGate, setReducedMotionForTests } from '../src/game/render/skins/fxRules.js';
import { TRAIL_MAX_WIDTH } from '../src/game/render/skins/groundTrail.js';
import { GALAXY_WIDTH } from '../src/game/render/skins/galaxyFx.js';
import { HOLE_PROPS } from '../src/game/render/skins/holeProp.js';
import { ImpactStamp, STAMP } from '../src/game/render/skins/impactStamp.js';
import { SKIN_SIG, SkinFX } from '../src/game/render/skins/skinFx.js';
import { CRACKLE_HZ, STORM_WIDTH } from '../src/game/render/skins/stormFx.js';
import { NOVA_WIDTH } from '../src/game/render/skins/supernovaFx.js';

// Supernova Solar, Tormenta Voltaica y Galaxia: estela en el aire, choque y hoyo.
installCanvasStub();
afterEach(() => setReducedMotionForTests(null));

const DT = 1 / 60;
const AIR = { supernova_solar: NOVA_WIDTH, tormenta_voltaica: STORM_WIDTH, galaxy: GALAXY_WIDTH };
const NORMAL = new THREE.Vector3(-1, 0, 0);

function rig(id, quality = 'high', opts = {}) {
  const scene = new THREE.Scene(), fx = new SkinFX(scene, skinById(id), { quality, ...opts });
  const pos = new THREE.Vector3(0, BALL_R, 0), ctx = { pos, speed: 0, moving: false, camera: { position: new THREE.Vector3(0, 3, 4) }, cup: null };
  let t = 0;
  const run = (seconds, speed = 0, each) => {
    for (let k = 0; k < Math.round(seconds / DT); k++) {
      ctx.speed = speed;
      ctx.moving = speed > 0.5;
      pos.x += speed * DT;
      fx.update((t += DT), DT, ctx);
      each?.(t);
    }
  };
  return { scene, fx, pos, run };
}

/** Máximo de instantes de `times` dentro de cualquier segundo. */
const perSecond = (times) => Math.max(0, ...times.map((a) => times.filter((b) => b >= a && b < a + 1).length));

test('avance: cinta propia de 2,2 diámetros como mucho y nada en el suelo; en Baja, estela simple', () => {
  for (const [id, width] of Object.entries(AIR)) for (const q of ['low', 'medium', 'high']) {
    const r = rig(id, q);
    r.run(1, 9);
    assert.equal(r.fx.ground, null);
    assert.equal(r.fx.envelope, null, 'sin capa envolvente');
    assert.ok(r.fx.decals.items.every((it) => !(it.life > 0)), `${id}: mancha en el suelo al rodar`);
    assert.equal(!!r.fx.pointTrail, q === 'low');
    assert.equal(!!r.fx.ribbon, q !== 'low');
    if (r.fx.ribbon) {
      assert.equal(skinById(id).fx.trail.width, width, 'el dibujo mide en metros: los dos anchos van juntos');
      assert.ok(r.fx.ribbon.width * 2 <= TRAIL_MAX_WIDTH + 1e-9);
      assert.equal(r.fx.ribbon.mat.fragmentShader, safeGlsl(SKIN_SIG[id].ribbonLook));
    }
    r.fx.dispose();
  }
});

test('la marca de cada bola trae solo su dibujo; las míticas siguen con el suyo', () => {
  const s = new THREE.Scene(), old = new ImpactStamp(s, 2);
  for (const id of Object.keys(AIR)) {
    const r = rig(id), { stamps } = SKIN_SIG[id];
    r.fx.onWall(1, r.pos, NORMAL);
    assert.equal(r.fx.stamps.info.getX(0), STAMP.own);
    assert.equal(r.fx.stamps.size.getW(0), 1, 'pegada al muro');
    const src = r.fx.stamps.mat.fragmentShader;
    assert.ok(src.includes(safeGlsl(stamps.look).slice(safeGlsl('').length)) && !src.includes('vec4 vortex('));
    assert.ok(src.includes('edgeOf() <= 0.0'), 'recortada al muro real');
    r.fx.onBumper(r.pos);
    assert.equal(r.fx.stamps.size.getW(1), 0);
    r.fx.dispose();
  }
  assert.ok(old.mat.fragmentShader.includes('vec4 vortex(') && !old.mat.fragmentShader.includes('vec4 mark('));
  old.dispose();
});

test('FlashGate: deja medio segundo entre fogonazos y se recupera si el reloj vuelve atrás', () => {
  const g = new FlashGate();
  assert.equal(g.ok(1), true);
  assert.equal(g.ok(1 + FLASH_GAP * 0.9), false);
  assert.equal(g.ok(1 + FLASH_GAP), true);
  assert.equal(g.ok(0.2), true);
});

test('máximo tres destellos por segundo: golpe, choques seguidos y embocada', () => {
  assert.ok(CRACKLE_HZ <= 3, 'los codos del rayo');
  for (const id of Object.keys(AIR)) {
    const def = HOLE_PROPS[id], r = rig(id), seen = [];
    let t = 0, prev = 0, lit = 0;
    const watch = (now) => {
      t = now;
      const f = r.fx.hole && def.flash ? def.flash(r.fx.hole.mats.uniforms) : 0;
      if (f > 0.3 && prev <= 0.3) seen.push(now);
      prev = f;
      const l = r.fx.light.intensity;
      if (l > 1 && lit <= 1) seen.push(now);
      lit = l;
    };
    r.run(0.1, 8, watch);
    seen.push(t); // el golpe
    r.fx.onHit(1, r.pos, new THREE.Vector3(1, 0, 0));
    const before = seen.length;
    for (let i = 0; i < 20; i++) {
      // rebotes en una esquina, 10 por segundo
      const slot = r.fx.stamps.next;
      r.fx.onWall(1, r.pos, NORMAL);
      if (r.fx.stamps.info.getW(slot) === 0) seen.push(t);
      r.run(0.1, 8, watch);
    }
    assert.ok(seen.length - before >= 3, `${id}: el primer choque sí lleva fogonazo`);
    r.fx.onSink(r.pos);
    const at = seen.length;
    r.run(1.8, 0, watch);
    if (def.flash) assert.ok(seen.length > at, `${id}: el hoyo sí tiene fogonazo`);
    assert.ok(perSecond(seen) <= 3, `${id}: ${perSecond(seen)} en un segundo`);
    r.fx.dispose();
  }
});

test('reducir movimiento: el hoyo no tiene fogonazos ni estallido', () => {
  for (const id of ['supernova_solar', 'tormenta_voltaica']) {
    const def = HOLE_PROPS[id], u = def.uniforms(), all = new Set();
    for (let t = 0; t < def.life; t += DT) { def.pose(u, t, def.life, true); all.add(def.flash(u)); }
    assert.equal(all.size, 1, id);
  }
  const u = HOLE_PROPS.supernova_solar.uniforms();
  HOLE_PROPS.supernova_solar.pose(u, 1.4, 1.75, true);
  assert.equal(u.uSun.value.z, 0);
});

test('Galaxia conserva sus asteroides en Media y Alta y el choque suelta más; en Baja, solo la estela', () => {
  for (const q of ['medium', 'high']) {
    const r = rig('galaxy', q);
    r.fx.onWall(1, r.pos, NORMAL); // sin haber rodado: las rocas se crean aquí
    const { rocks } = r.fx;
    assert.equal(rocks.life.filter((x) => x > 0).length, SKIN_SIG.galaxy.rocks.wall);
    r.run(0.2, 0);
    for (let i = 0; i < rocks.N; i++) if (rocks.life[i] > 0) assert.ok(rocks.px[i * 3] < BALL_R, 'salen hacia la bola, no dentro del muro');
    r.run(3, 0);
    assert.equal(rocks.mesh.visible, false);
    r.run(1, 8);
    assert.ok(rocks.alive > 0);
    r.fx.dispose();
    assert.equal(r.scene.children.length, 0);
  }
  const low = rig('galaxy', 'low');
  low.run(1, 8);
  low.fx.onWall(1, low.pos, NORMAL);
  assert.equal(low.fx.rocks, null);
  low.fx.dispose();
  setReducedMotionForTests(true);
  const calm = rig('galaxy', 'high');
  calm.fx.onWall(1, calm.pos, NORMAL);
  assert.equal(calm.fx.rocks, null);
  calm.fx.dispose();
});

test('objetos del hoyo: pocos polígonos, sin números rotos; Galaxia gasta una sola llamada', () => {
  assert.equal(HOLE_PROPS.galaxy.solid, undefined);
  for (const id of Object.keys(AIR)) for (const part of ['solid', 'fx']) {
    const g = HOLE_PROPS[id][part]?.geometry();
    if (!g) continue;
    const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
    assert.ok(tris > 0 && tris <= 9000, `${id} ${part}: ${tris} triángulos`);
    if (g.index) assert.ok(g.index.array.every((i) => i < g.attributes.position.count));
    for (const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite), id);
    g.dispose();
  }
  for (const id of Object.keys(AIR)) {
    const def = HOLE_PROPS[id], u = def.uniforms();
    for (let t = 0; t <= def.life; t += 0.02) {
      def.pose(u, t, def.life, false);
      for (const x of Object.values(u)) for (const n of typeof x.value === 'number' ? [x.value] : x.value.toArray()) assert.ok(Number.isFinite(n), `${id} ${t}`);
    }
  }
});
