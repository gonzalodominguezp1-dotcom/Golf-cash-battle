// La Tumba del Faraón: su tema y lo que pone el motor (bloques, remolinos, cobra y sonido).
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
const { GULP, LIP, SWALLOW, funnelY, makeQuicksand, swallowPose } = await import('../src/game/render/assets/arenasMovedizas.js');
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

test('exclusivo: ningún otro tema lleva los remolinos, los bloques ni la cobra', () => {
  assert.ok(decor.cupGlyphs && decor.quicksand && !decor.flag && decor.obstacles.kind === 'scarab' && isCobra(theme));
  for (const [id, t] of otros) assert.ok(!t.decor?.cupGlyphs && !t.decor?.quicksand && !t.decor?.flag && t.decor?.obstacles?.kind !== 'scarab' && !isCobra(t), id);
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
  // sobre el hoyo no hay rayo de sol ni nada que brille, y al embocar la celebración es la de los demás mapas
  const [hx, hz] = course.cup, brillos = [];
  for (const o of scene.children) if (Math.hypot(o.position.x - hx, o.position.z - hz) < 0.1) o.traverse((q) => { if (q.material?.blending === THREE.AdditiveBlending) brillos.push(q.name); });
  assert.deepEqual(brillos, []);
  assert.equal(view.onSink, undefined);
  for (const p of course.pits) view.swallow(p); // un foso sin remolino no molesta
});

test('arena movediza: la bola gira hacia el centro, se hunde del todo y el remolino se acelera sin marear', () => {
  const [pit] = course.pits, { depth } = decor.quicksand, o = { depth, ballR: BALL_R }, x = pit.x + pit.r * 0.95, z = pit.z;
  const en = (age, extra) => swallowPose(pit, x, z, age, { ...o, ...extra }), lejos = (p) => Math.hypot(p.x - pit.x, p.z - pit.z);
  const a = en(0);
  assert.ok(Math.hypot(a.x - x, a.z - z) < 1e-9 && Math.abs(a.y - BALL_R) < 0.03, 'empieza donde ha caído');
  let antes = a, vueltas = 0;
  for (let t = 1 / 60; t < SWALLOW.s; t += 1 / 60) {
    const p = en(t);
    assert.ok(lejos(p) <= lejos(antes) + 1e-9 && p.y <= antes.y + 1e-9, 'siempre hacia dentro y hacia abajo');
    if (lejos(p) > 1e-3) { let d = Math.atan2(p.z - pit.z, p.x - pit.x) - Math.atan2(antes.z - pit.z, antes.x - pit.x); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; vueltas += d; }
    antes = p;
  }
  assert.ok(vueltas < -Math.PI, 'da vueltas, en el sentido de la arena');
  assert.ok(antes.y + BALL_R < funnelY(0, depth), 'al final no asoma');
  assert.equal(en(SWALLOW.s), null);
  assert.equal(en(-0.1), null);
  // con movimiento reducido baja recta
  for (const t of [0.2, 0.5, 0.7]) assert.ok(Math.abs(en(t, { still: true }).z - z) < 1e-9);
  const { spin, arms } = decor.quicksand;
  assert.ok(((spin + (1.5 * GULP.turn) / GULP.s) * arms * 4) / (2 * Math.PI) < 3, 'ni acelerado pasan más de 3 estrías por segundo');
});

test('hoyo: la arena escribe tres frases de ocho signos sin tapar el hoyo, y quieta con movimiento reducido', async () => {
  const { GLYPHS, GLYPH_COUNT, GLYPH_RING, GLYPH_SLOTS, GLYPH_TIME, PHRASES, makeCupGlyphs, phraseAt, pointOn, toGround } = await import('../src/game/render/assets/arenaJeroglificos.js');
  for (const s of Object.values(GLYPHS)) for (const p of s.flat()) assert.ok(Math.abs(p[0]) <= 0.5 && Math.abs(p[1]) <= 0.5);
  for (const [k, f] of PHRASES.entries()) {
    assert.equal(f.length, GLYPH_SLOTS);
    assert.equal(new Set(f).size, GLYPH_SLOTS, 'sin signos repetidos en la frase');
    f.forEach((g, i) => { assert.ok(GLYPHS[g], g); assert.notEqual(g, PHRASES[(k + 1) % 3][i], `sitio ${i}: cambia de signo`); });
  }
  // leído desde fuera hacia el hoyo, la cabeza del signo queda más cerca del hoyo
  assert.ok(Math.hypot(...toGround([0, 0.5], 3)) < Math.hypot(...toGround([0, -0.5], 3)));
  assert.deepEqual(pointOn([[[0, 0], [1, 0]], [[1, 0], [1, 1]]], 0.75), [1, 0.5]);
  const { phrase, sweep, loose, flight } = GLYPH_TIME;
  assert.ok(sweep + loose + flight < phrase - 2, 'cada frase se queda escrita más de 2 s');
  assert.deepEqual([phraseAt(0).n, phraseAt(phrase).n, phraseAt(phrase * 3).n, phraseAt(20, true).n], [0, 1, 0, 0]);
  for (const level of LEVELS) {
    const g = makeCupGlyphs({ level, style: decor.cupGlyphs }), a = g.group.children[0].geometry.attributes;
    assert.equal(a.position.count, GLYPH_COUNT[level]);
    for (const k of ['position', 'aB', 'aC']) for (let i = 0; i < a[k].count; i++) {
      const d = Math.hypot(a[k].getX(i), a[k].getZ(i));
      assert.ok(d > 0.35 && d < GLYPH_RING.outer + 0.1, `${level} ${k}: ${d}`);
    }
    g.update(12, { x: 1, z: 1 });
    g.dispose();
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
  assert.match(golf, /#cobraTarget\(\) \?\? this\.#swallowTarget\(\) \?\? this\.#followTarget\(\)/);
  assert.match(golf, /#startSwallow\(this, r\.lava\)/);
  assert.match(golf, /#startSwallow\(b, r\.lava\)/);
});

test('cámara: el bloque se funde si tapa la bola, su aro o lo de delante, y no cuando es la trampa que viene', async () => {
  const { blockHides } = await import('../src/game/render/assets/vidaTumba.js');
  const [m] = course.movers.filter((v) => v.x === 1.8), h = moverTop(decor.obstacles), at = (x, z = 5.7) => ({ x, z, w: m.w, d: m.d, y: 0, h });
  const ball = { x: -0.5, y: BALL_R, z: 5.7 }, cam = { x: 3, y: 1.6, z: 5.7 };
  assert.equal(blockHides(cam, ball, at(1.8, 5.4)), true, 'E2: el bloque cerrado entre cámara y bola');
  assert.equal(blockHides(cam, ball, at(1.8, 9.1)), false, 'metido en su nicho no estorba');
  assert.equal(blockHides(cam, ball, at(-2)), false, 'más allá de la bola se ve entero');
  assert.equal(blockHides(cam, ball, at(5)), false, 'detrás de la cámara');
});

test('cámara: la cara de la pirámide y el muro que tapan se van; de lado o jugando, se quedan', async () => {
  const { darVidaTumba } = await import('../src/game/render/assets/vidaTumba.js');
  assert.equal(darVidaTumba(new THREE.Group(), course), null, 'los demás modelos, ni tocarlos');
  const root = new THREE.Group(), mat = new THREE.MeshStandardMaterial();
  const malla = (name, [w, hh, d], [x, y, z], extra) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d).translate(x, y, z), mat); o.name = name; Object.assign(o.userData, extra); root.add(o); return o; };
  malla('nocast_vis_alto_piramide_norte', [36, 20, 1], [7, 10, -14], { pieza: 'piramide_norte' });
  malla('nocast_vis_alto_piramide_este_sillar', [1, 10, 30], [27, 5, -8], { pieza: 'piramide_este' });
  malla('vis_wall_28_camara_sillar', [2, 3.6, 1.4], [-13.7, 1.4, -1.4], { seg: [-14.65, -1.605, -12.736, -1.863] });
  const v = darVidaTumba(root, course), op = (n) => v.list.find((s) => s.name === n).opacity, bola = { x: -13, y: BALL_R, z: 2 };
  const quieta = (cam, over) => { for (let i = 0; i < 60; i++) v.update(i / 60, bola, cam, over); };
  quieta({ x: 0, y: 25, z: -45 }, true);
  assert.deepEqual([op('piramide_norte'), op('piramide_este')], [0, 1]);
  quieta({ x: 0, y: 30, z: 35 }, true);
  assert.deepEqual([op('piramide_norte'), op('piramide_este')], [1, 1]);
  const norte = { model: true, a: [0, -9.5], b: [2.95, -9.5], front: [0, 1], thick: 0.12 }, camara = { model: true, a: [-14.65, -1.605], b: [-12.736, -1.863], front: null, thick: 0.3 };
  assert.equal(v.wallGoal(norte), null);
  quieta({ x: 0, y: 25, z: -45 }, true);
  assert.equal(v.wallGoal(norte), 0);
  quieta({ x: -13, y: 1.6, z: -1.5 }, false);
  assert.deepEqual([op('piramide_norte'), v.wallGoal(camara), v.wallGoal(norte)], [1, 0, null], 'Fs: la columna pegada a la cámara');
  quieta({ x: -31, y: 7, z: -1 }, true);
  assert.equal(op('piramide_norte'), 1, 'en la presentación la pirámide se ve entera');
});
