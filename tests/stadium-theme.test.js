import { test } from 'node:test';
import assert from 'node:assert/strict';

// Tema estadio (2026-12-09): todos sus assets son propios (kind 'stadium'), ninguno prestado de otro tema. Solo dibujo.
// course.js crea texturas con canvas: en node no hay, y un doble mínimo basta (como walls-course).
const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };

const THREE = await import('three');
const { THEMES } = await import('../src/game/themes.js');
const { COURSES } = await import('../src/game/courses.js');
const { WALL_HALF, wallSegmentsOf } = await import('../src/game/physics.js');
const { buildCourse, WALL_FAMILY } = await import('../src/game/render/course.js');
const { cornerFamilyOf, makeWallCorner } = await import('../src/game/render/assets/wallCorners.js');
const { grassMixOf, GRASS_MIXES } = await import('../src/game/render/assets/grass.js');
const { WALL_BODY_H_NEW } = await import('../src/game/render/assets/wallsCommon.js');
const {
  makeStadiumWall, STADIUM_HIT, STADIUM_MESSAGES, STADIUM_MESSAGE_W, STADIUM_WALL_BUDGET, stadiumFlashAt, stadiumLedOn,
  stadiumMessageBitmap, stadiumWallStyleOf,
} = await import('../src/game/render/assets/stadiumWalls.js');

const KIND_FIELDS = ['walls', 'obstacles', 'cupRim', 'motes', 'ramp', 'boost'];
const LEVELS = ['low', 'medium', 'high'];
const stadium = THEMES.stadium;
const course = COURSES.find((c) => c.theme === 'stadium');
const meshesOf = (root) => {
  const out = [];
  root.traverse((o) => o.isMesh && out.push(o));
  return out;
};

test('estadio: cada apartado del tema lleva su kind propio y ningún otro tema lo usa', () => {
  const d = stadium.decor;
  for (const k of KIND_FIELDS) assert.equal(d[k]?.kind, 'stadium', `stadium.${k}`);
  assert.equal(d.bunker.deco.shape, 'turf', 'calvas con matas de césped');
  assert.deepEqual([d.portal.in, d.portal.out], [0x2f6fe0, 0xf2c94c], 'gol azul, salida oro');
  for (const [id, theme] of Object.entries(THEMES)) {
    if (id === 'stadium') continue;
    for (const k of KIND_FIELDS) assert.notEqual(theme.decor?.[k]?.kind, 'stadium', `${id}.${k}`);
    assert.notEqual(theme.decor?.bunker?.deco?.shape, 'turf', `${id}: matas de césped`);
    assert.notEqual(theme.grassMix, 'stadium', `${id}: césped`);
  }
});

test('estadio: muros y esquinas de su familia, su césped y nada del neón', () => {
  assert.equal(WALL_FAMILY.stadium, 'stadium');
  assert.equal(cornerFamilyOf(stadium), 'stadium');
  assert.equal(grassMixOf(stadium), GRASS_MIXES.stadium);
  assert.ok(!('wallNeon' in stadium) && !stadium.neon, 'sin paleta de neón');
  assert.equal(stadiumWallStyleOf(stadium), stadium.decor.walls);
  // el confeti cae
  assert.ok(stadium.floaters.speed < 0 && stadium.decor.motes.rise === stadium.floaters.speed);
});

test('valla LED: 12 triángulos y 1 llamada en las tres calidades, caja del muro y material propio', () => {
  for (const level of LEVELS) {
    const g = makeStadiumWall(3.2, stadium, { level, seed: 4 });
    const ms = meshesOf(g);
    assert.equal(ms.length, STADIUM_WALL_BUDGET[level].calls);
    const geo = ms[0].geometry;
    assert.equal((geo.index ? geo.index.count : geo.attributes.position.count) / 3, STADIUM_WALL_BUDGET[level].tris);
    geo.computeBoundingBox();
    const b = geo.boundingBox;
    assert.ok(Math.abs(b.min.y) < 1e-6 && Math.abs(b.max.y - WALL_BODY_H_NEW) < 1e-6, 'alto del muro');
    assert.ok(Math.abs(b.max.z - WALL_HALF) < 1e-6 && Math.abs(b.max.x - 1.6) < 1e-6, 'ancho y largo');
    assert.equal(ms[0].material.name, 'stadium-wall');
    assert.ok(ms[0].material.transparent);
    assert.equal(ms[0].material.customProgramCacheKey(), `gcb-stadiumwall|${level}`);
    assert.equal(g.userData.wall.mats[0], ms[0].material);
    assert.notEqual(makeStadiumWall(3.2, stadium, { level }).userData.wall.mats[0], ms[0].material, 'un material por muro');
  }
});

test('valla LED: el sombreador se engancha y comparte un único mapa de bits de mensajes', () => {
  const g = makeStadiumWall(2, stadium, { level: 'high' });
  const mat = meshesOf(g)[0].material;
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  mat.onBeforeCompile(sh);
  assert.match(sh.vertexShader, /vSwWall = aSwWall/);
  assert.match(sh.fragmentShader, /totalEmissiveRadiance = emit \* totalEmissiveRadiance/);
  assert.ok(sh.uniforms.uSwTime && sh.uniforms.uSwText && sh.uniforms.uSwHits);
  assert.equal(sh.uniforms.uSwText.value, stadiumMessageBitmap());
  assert.equal(stadiumMessageBitmap().userData.gcbShared, true, 'el dispose del hoyo no lo libera');
});

test('valla LED: los mensajes salen en el mapa de bits (una G de 5 x 7 al principio) y se repiten', () => {
  assert.equal(STADIUM_MESSAGES[0], 'GOLF CASH BATTLE');
  // G: arriba .###. (fila 6) y abajo .###. (fila 0); columna 0 encendida en medio
  assert.deepEqual([0, 1, 2, 3, 4].map((x) => stadiumLedOn(0, x, 6)), [false, true, true, true, false]);
  assert.deepEqual([0, 1, 2, 3, 4].map((x) => stadiumLedOn(0, x, 0)), [false, true, true, true, false]);
  assert.equal(stadiumLedOn(0, 0, 3), true);
  // separación entre letras y repetición cada STADIUM_MESSAGE_W
  for (let r = 0; r < 7; r++) assert.equal(stadiumLedOn(0, 5, r), false);
  for (let m = 0; m < STADIUM_MESSAGES.length; m++) for (let x = 0; x < 12; x++) for (let r = 0; r < 7; r++) {
    assert.equal(stadiumLedOn(m, x, r), stadiumLedOn(m, x + STADIUM_MESSAGE_W[m], r));
  }
});

test('valla LED: golpe y animación (hit, update) y la onda del destello', () => {
  const g = makeStadiumWall(4, stadium);
  const w = g.userData.wall;
  w.update(3);
  assert.equal(w.uniforms.uSwTime.value, 3);
  w.hit(10, 9); // fuera del muro y por encima del tope: se limita
  const h = w.uniforms.uSwHits.value.find((v) => v.z > 0);
  assert.deepEqual([h.x, h.y, h.z], [2, 3, STADIUM_HIT.maxStrength]);
  const hits = [new THREE.Vector4(0, 1, 1, 0)];
  assert.ok(stadiumFlashAt(hits, 1, 0) > 0.9, 'destello en el punto del golpe');
  assert.ok(stadiumFlashAt(hits, 1.2, 1) > 0.5, 'la onda llega a 1 m a los 0,2 s');
  assert.equal(stadiumFlashAt(hits, 1 + STADIUM_HIT.life + 0.1, 0), 0, 'y se apaga');
});

test('poste de la valla: cuadrado 2·WALL_HALF, 0,5 m, azul y oro de la ficha', () => {
  const g = makeWallCorner(stadium);
  assert.equal(g.userData.corner.family, 'stadium');
  const names = meshesOf(g).map((m) => m.name).sort();
  assert.deepEqual(names, ['wall-corner-stadium-blue', 'wall-corner-stadium-body', 'wall-corner-stadium-cap', 'wall-corner-stadium-gold']);
  const glow = Object.fromEntries(meshesOf(g).map((m) => [m.name, m.material.emissive.getHex()]));
  assert.equal(glow['wall-corner-stadium-blue'], stadium.decor.walls.stripe);
  assert.equal(glow['wall-corner-stadium-gold'], stadium.decor.walls.lane);
});

test('El Gran Estadio: vallas LED por segmento, conectadas al golpe y a la animación', () => {
  const scene = new THREE.Scene();
  const v = buildCourse(scene, course, stadium);
  const groups = scene.children.filter((o) => o.userData.courseWall);
  assert.equal(groups.length, wallSegmentsOf(course).length);
  const mats = new Set();
  for (const g of groups) {
    assert.equal(g.userData.courseWall.family, 'stadium');
    for (const m of g.userData.courseWall.entry.mats) {
      assert.ok(!mats.has(m), 'material propio por muro');
      mats.add(m);
    }
  }
  const [[ax, az], [bx, bz]] = wallSegmentsOf(course)[0];
  v.update(2, new THREE.Vector3(0, 6, 6), { x: 0, z: 0 }, null, false);
  const hit = v.hitWall((ax + bx) / 2, (az + bz) / 2, 1);
  assert.equal(hit, groups[0].userData.courseWall.wall);
  assert.equal(hit.uniforms.uSwTime.value, 2);
  assert.ok(hit.uniforms.uSwHits.value.some((h) => h.z > 0));
  v.dispose();
});
