// La Tumba del Faraón: su tema y lo que pone el motor (bloques, remolinos, cobra, hoyo, banderín y sonido).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { COURSE_SLOTS } from '../src/game/courses.js';
import { BALL_R, step, segmentsOf, shotVelocity } from '../src/game/physics.js';
import { THEMES } from '../src/game/themes.js';

// course.js crea texturas con canvas: en node basta un doble mínimo
const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };
const { buildCourse } = await import('../src/game/render/course.js');
const { makeMover, moverTop } = await import('../src/game/render/assets/obstaculos.js');
const { LIP, funnelY, makeQuicksand } = await import('../src/game/render/assets/arenasMovedizas.js');
const { SCARAB, makeCupScarab, scarabPose } = await import('../src/game/render/assets/escarabajoHoyo.js');
const { FLASH_S, isCobra, makeCobraPortal } = await import('../src/game/render/assets/portalCobra.js');

const course = COURSE_SLOTS.find((c) => c?.name === 'La Tumba del Faraón'), theme = THEMES.tumba, decor = theme.decor;
const otros = Object.entries(THEMES).filter(([id]) => id !== 'tumba');
const golf = readFileSync(new URL('../src/game/GolfGame.js', import.meta.url), 'utf8');
const LEVELS = ['low', 'medium', 'high'];

test('tema: lo que lee el motor, atardecer cálido con relleno azul y sonido propio', () => {
  for (const k of ['skyTop', 'skyHorizon', 'fogColor', 'fogNear', 'fogFar', 'sunColor', 'sunIntensity', 'hemiSky', 'hemiGround', 'ambient', 'exposure', 'groundLow', 'groundMid', 'groundHigh', 'terrainOffset', 'waterLevel']) assert.ok(Number.isFinite(theme[k]), k);
  assert.deepEqual([course.theme, theme.sound, theme.sfxSet, theme.music], ['tumba', 'tumba', 'tumba', 'tumba']);
  const sol = new THREE.Color(theme.sunColor), relleno = new THREE.Color(theme.fill.color);
  assert.ok(sol.r > sol.b * 1.5 && relleno.b > relleno.r * 1.5);
  assert.ok(theme.terrainOffset < -5, 'el fondo del abismo queda lejos');
});

test('exclusivo: ningún otro tema lleva el efecto del hoyo, los remolinos, el banderín, los bloques ni la cobra', () => {
  assert.ok(decor.cupScarab && decor.quicksand && decor.flag && decor.obstacles.kind === 'scarab' && isCobra(theme));
  for (const [id, t] of otros) assert.ok(!t.decor?.cupScarab && !t.decor?.quicksand && !t.decor?.flag && t.decor?.obstacles?.kind !== 'scarab' && !isCobra(t), id);
});

test('bloques: cerrados y con la planta exacta de la física', () => {
  for (const m of course.movers) {
    const mesh = makeMover({ w: m.w, d: m.d, style: decor.obstacles, axis: m.axis }).children[0], g = mesh.geometry, p = g.attributes.position;
    g.computeBoundingBox();
    const s = g.boundingBox.getSize(new THREE.Vector3());
    assert.ok(Math.abs(s.x - m.w) < 1e-6 && Math.abs(s.z - m.d) < 1e-6 && Math.abs(s.y - moverTop(decor.obstacles)) < 1e-6);
    // cerrado: el volumen por el teorema de la divergencia es el de la caja, menos el chaflán
    let v = 0;
    const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
    for (let i = 0; i < p.count; i += 3) v += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2))) / 6;
    const caja = s.x * s.y * s.z;
    assert.ok(v > caja * 0.98 && v <= caja + 1e-6, `${v} de ${caja}`);
    // a la altura de la bola, la pared es la de choque
    for (let i = 0; i < p.count; i++) if (p.getY(i) < BALL_R * 2) assert.ok(Math.abs(Math.abs(p.getX(i)) - m.w / 2) < 1e-6 || Math.abs(Math.abs(p.getZ(i)) - m.d / 2) < 1e-6);
  }
});

test('remolinos: un embudo por pit de arena, que tapa la junta, no asoma y gira despacio', () => {
  const arenas = course.pits.filter((p) => p.kind === 'quicksand');
  assert.equal(arenas.length, 4);
  for (const level of LEVELS) for (const pit of arenas) {
    const q = makeQuicksand(pit, { level, style: decor.quicksand }), g = q.group.children[0].geometry;
    g.computeBoundingBox();
    assert.ok(g.boundingBox.max.y <= -LIP.drop + 1e-6 && g.boundingBox.min.y < -0.4, 'hundido, con fondo');
    assert.ok(g.boundingBox.max.x > pit.r && g.boundingBox.max.x < pit.r + 0.08);
    const n = g.attributes.normal;
    let up = 0;
    for (let i = 0; i < n.count; i++) if (n.getY(i) > 0) up++;
    assert.equal(up, n.count, 'mira hacia arriba');
  }
  assert.ok(funnelY(0, 0.5) < funnelY(0.5, 0.5) && funnelY(0.5, 0.5) < funnelY(1, 0.5));
  assert.ok((decor.quicksand.spin * decor.quicksand.arms * 4) / (2 * Math.PI) < 3, 'ninguna estría pasa más de 3 veces por segundo');
});

test('la pista entera se monta sin modelo: cuatro remolinos, sin pozos ni tubo, y los sigue enseñando con el modelo', () => {
  const scene = new THREE.Scene(), view = buildCourse(scene, course, theme), names = (n) => scene.children.filter((o) => o.name === n);
  assert.equal(names('quicksand').length, 4);
  for (const o of names('quicksand')) assert.equal(o.userData.gcbLayer, undefined);
  assert.equal(scene.children.filter((o) => o.userData.gcbLayer === 'pits').length, 0);
  assert.equal(names('cobra-portal').length, 1);
  assert.equal(names('cup-scarab').length, 1);
  const cam = new THREE.Vector3(-10, 2, 3.4), ball = { x: -11, z: 3.4, vx: 0, vz: 0 }, bug = names('cup-scarab')[0].getObjectByName('cup-scarab-bug');
  view.update(1, cam, ball, cam, false);
  assert.equal(bug.visible, false);
  assert.equal(view.onSink(), true);
  for (const t of [1.1, 2, 3]) view.update(t, cam, ball, cam, false);
  assert.ok(bug.visible && bug.position.y > 0.6);
  view.update(9, cam, ball, cam, false);
  assert.equal(bug.visible, false);
  const otro = buildCourse(new THREE.Scene(), COURSE_SLOTS.find((c) => c && c.theme === 'meadowDay' && !c.race), THEMES.meadowDay);
  assert.equal(otro.onSink(), false);
});

test('hoyo: el escarabajo sube y abre las alas una vez, dentro del plano de celebración; el rayo no parpadea', () => {
  let picos = 0, antes = -1, sube = true;
  for (let t = 0; t <= SCARAB.end; t += 1 / 60) {
    const { glow, y, scale } = scarabPose(t);
    if (t <= 2.2) assert.ok(y <= 1.6, `a ${t.toFixed(2)} s está a ${y.toFixed(2)} m`);
    assert.ok(scale >= 0 && scale <= 1);
    if (glow < antes - 1e-9 && sube) picos++;
    sube = glow >= antes;
    antes = glow;
  }
  assert.equal(picos, 1);
  assert.ok(SCARAB.flap <= 3);
  assert.equal(scarabPose(1.5).open, 1);
  assert.equal(scarabPose(1).y !== scarabPose(1.5).y && scarabPose(1, true).y === scarabPose(1.5, true).y, true, 'con movimiento reducido no se mueve');
  let tris = 0;
  for (const level of LEVELS) {
    const s = makeCupScarab({ level, style: decor.cupScarab }), n = [];
    s.group.traverse((o) => { if (o.isMesh) n.push((o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3); });
    const sum = n.reduce((a, b) => a + b, 0);
    assert.ok(sum >= tris && sum < 9000, `${level}: ${sum}`);
    tris = sum;
  }
});

test('cobra: un destello en la boca y otro en el tesoro, con la bola de verdad', () => {
  const [p] = course.portals, c = makeCobraPortal(p, { style: decor.portal }), [boca, tesoro] = c.group.children.map((m) => m.material.uniforms.uK);
  const segs = segmentsOf(course), ball = { x: p.a[0] + 0.9, z: p.a[1], ...shotVelocity(Math.atan2(-1, 0), 0.35) };
  let entra = null, sale = null;
  for (let i = 0, t = 0; i < 1200 && sale === null; i++, t += 1 / 120) {
    step(course, segs, ball, t, 1 / 120);
    c.update(t, ball);
    if (entra === null && ball.track) { entra = t; assert.equal(boca.value, 0); assert.equal(tesoro.value, 1); }
    if (entra !== null && !ball.track) { sale = t; assert.equal(tesoro.value, 0); assert.equal(boca.value, 1); }
  }
  assert.ok(entra !== null && sale - entra > FLASH_S, `${entra} ${sale}`);
});

test('sonido, bola escondida y cámara: conectados en GolfGame', () => {
  assert.match(golf, /sfxSet === 'tumba' \? createTumbaSound\(course,/);
  assert.match(golf, /this\.fortSound\?\.foso\?\.\(lx, lz\)/);
  assert.match(golf, /if \(foso\) sfx\.splash\(foso\);\s+else sfx\.fall\(\);/);
  assert.match(golf, /ballRoot\.visible = !this\.cine && !cobra/);
  assert.match(golf, /#cobraTarget\(\) \?\? this\.#followTarget\(\)/);
  assert.match(golf, /genericFx\.sink && !ownFx/);
});
