// Tema de las ruinas rúnicas: ficha, portal de arco, muros unidos, niebla, espiral del hoyo y llamas de color.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };

const { buildCourse } = await import('../src/game/render/course.js');
const { THEMES } = await import('../src/game/themes.js');
const { CUP_R, WALL_HALF } = await import('../src/game/physics.js');
const { ARCH_CALLS, archOf, buildArchPortal } = await import('../src/game/render/assets/portalArco.js');
const { runeJoint, runeRuns, runeWallGeometry, runeWallMaterial } = await import('../src/game/render/assets/runeWalls.js');
const { makeWallCorner } = await import('../src/game/render/assets/wallCorners.js');
const { MIST_LAYERS, makeMistSea } = await import('../src/game/render/assets/marNiebla.js');
const { makeCupSwirl } = await import('../src/game/render/assets/espiralHoyo.js');
const { FIRE_PALETTE, makeModelFires, parseFires } = await import('../src/game/render/assets/fuegoModelo.js');
const { WALL_BODY_H_NEW } = await import('../src/game/render/assets/wallsCommon.js');

const T = THEMES.runas;
const LEVELS = ['low', 'medium', 'high'];
const HOLE = {
  name: 'prueba runas', theme: 'runas', par: 3, tee: [0, 4], cup: [0, -4],
  outline: [[-3, 6], [3, 6], [3, -6], [-3, -6]], walls: [], bumpers: [], sand: [], spinners: [],
  portals: [{ a: [2, 0], b: [-2, 2], r: 0.55, face: [0, 1] }],
  movers: [{ x: 0, z: 0, w: 0.5, d: 0.5, axis: 'x', range: 0.3, speed: 1 }],
};
const build = (course) => {
  const scene = new THREE.Scene();
  return { scene, view: buildCourse(scene, course, THEMES[course.theme]) };
};
const named = (root, name) => {
  const out = [];
  root.traverse((o) => o.name === name && out.push(o));
  return out;
};

test('tema: ficha propia, brillo de noche y bruma que sigue a la cámara', () => {
  assert.equal(T.sound, 'runas');
  assert.ok(T.sunIntensity < 2);
  // la bruma se traga el bosque, pero ni la bola (6 m) ni la pista cercana; de lejos se aparta con la cámara (GolfGame)
  assert.ok(T.fogFollow && T.fogNear >= 12 && T.fogFar >= 90);
  assert.ok(T.sunDir[2] < 0 && T.sunDir[1] > 0, 'luna por detrás y arriba: las sombras vienen hacia el jugador');
  for (const [id, t] of Object.entries(THEMES)) {
    if (id === 'runas') continue;
    assert.notEqual(t.decor?.portal?.kind, 'arch', `${id}: portal de siempre`);
    for (const k of ['flagCheck', 'felt', 'sandMoss']) assert.ok(!(k in t), `${id}: sin ${k}`);
    // La Mansión Encantada comparte la bruma y la sillería (con pletina en lugar de greca)
    if (id === 'mansion') {
      assert.ok(Number.isInteger(t.decor.walls.inlay));
      continue;
    }
    for (const k of ['mistSea', 'fogFollow']) assert.ok(!(k in t), `${id}: sin ${k}`);
    for (const k of ['cupSwirl']) assert.ok(!(k in (t.decor ?? {})), `${id}: sin ${k}`);
    assert.notEqual(t.decor?.walls?.kind, 'rune');
  }
});

test('archOf: sin arch usa a, b y el radio; con arch, sus medidas; la salida mira hacia face', () => {
  const p = { a: [1, 2], b: [3, 4], r: 0.55, face: [1, 0] };
  assert.deepEqual(archOf(p, 'a'), { at: [1, 2], w: 0.55 * 2 + 0.26, h: 2, face: [0, 1] });
  assert.deepEqual(archOf(p, 'b').face, [1, 0]);
  const q = { ...p, arch: { a: [5, 5], b: [3, 3.3], w: 1.36, h: 2.2 } };
  assert.deepEqual([archOf(q, 'a').at, archOf(q, 'b').at, archOf(q, 'b').w, archOf(q, 'b').h], [[5, 5], [3, 3.3], 1.36, 2.2]);
});

test('portal de arco: en pie, a la altura del suelo, mirando a face y con 2 llamadas y 1 luz', () => {
  for (const level of LEVELS) {
    const scene = new THREE.Scene();
    const p = buildArchPortal(scene, { at: [1, -14.8], y: 2.4, w: 1.36, h: 2, face: [1, 0], style: T.decor.portal.b, level });
    let meshes = 0, lights = 0;
    p.group.traverse((o) => ((meshes += !!o.isMesh), (lights += !!o.isLight)));
    assert.deepEqual([meshes, lights], [ARCH_CALLS, 1]);
    assert.deepEqual(p.group.position.toArray(), [1, 2.4, -14.8]);
    const n = new THREE.Vector3(0, 0, 1).applyQuaternion(p.group.quaternion);
    assert.ok(n.distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-9);
    const v = named(p.group, 'arch-vortex')[0];
    assert.equal(!!v.material.defines.RICH, level !== 'low');
    p.update(3);
    p.setOpen(0);
    assert.equal(p.group.visible, false);
    p.setOpen(1);
    assert.equal(p.group.visible, true);
  }
  // con movimiento reducido gira mucho más despacio
  const spin = (still) => {
    const p = buildArchPortal(new THREE.Scene(), { at: [0, 0], w: 1, h: 2, style: T.decor.portal.a, still });
    p.update(10);
    return named(p.group, 'arch-vortex')[0].material.uniforms.uTime.value;
  };
  assert.ok(spin(true) < spin(false) / 5);
});

test('hoyo: los arcos solo salen con el tema rúnico; los demás temas conservan su portal', () => {
  assert.equal(named(build(HOLE).scene, 'arch-portal').length, 2);
  for (const theme of ['meadow', 'space', 'stadium']) {
    const { scene } = build({ ...HOLE, theme });
    for (const n of ['arch-portal', 'cup-swirl', 'rune-walls']) assert.equal(named(scene, n).length, 0, `${theme}: ${n}`);
  }
});

test('muros: miden lo de siempre, no bajan del suelo y las normales miran hacia fuera', () => {
  for (const level of LEVELS) {
    const g = runeWallGeometry(3.3, { level });
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    assert.ok(Math.abs(min.x + 1.65) < 1e-6 && Math.abs(max.x - 1.65) < 1e-6);
    assert.ok(max.z <= WALL_HALF + 1e-6 && max.z > WALL_HALF - 0.01 && min.z >= -WALL_HALF - 1e-6);
    assert.ok(min.y >= -1e-6 && max.y <= WALL_BODY_H_NEW + 1e-6 && max.y > WALL_BODY_H_NEW - 0.016);
    const p = g.attributes.position, n = g.attributes.normal, ix = g.index.array;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3();
    for (let i = 0; i < ix.length; i += 3) {
      a.fromBufferAttribute(p, ix[i]);
      b.fromBufferAttribute(p, ix[i + 1]).sub(a);
      c.fromBufferAttribute(p, ix[i + 2]).sub(a);
      assert.ok(b.cross(c).dot(m.fromBufferAttribute(n, ix[i])) >= -1e-9);
    }
    for (let i = 0; i < p.count; i++) if (n.getZ(i) > 0.9) assert.ok(p.getZ(i) > 0);
  }
  for (let k = -50; k < 50; k++) assert.ok(runeJoint(k + 1) - runeJoint(k) > 0.25, 'juntas en orden');
});

test('muros en curva: la longitud sigue de un tramo a otro y los extremos se juntan sin rendija', () => {
  const R = 2, pts = Array.from({ length: 7 }, (_, i) => [R * Math.cos((i / 6) * 1.5), R * Math.sin((i / 6) * 1.5)]);
  const segs = pts.slice(1).map((p, i) => [pts[i], p]);
  const runs = runeRuns(segs, () => true);
  const len = (s) => Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]);
  for (let i = 1; i < segs.length; i++) assert.ok(Math.abs(runs[i].s0 - runs[i - 1].s0 - len(segs[i - 1])) < 1e-9);
  assert.ok(runs[0].openA && runs.at(-1).openB && runs.slice(1).every((r) => !r.openA));
  // puntos del extremo b del tramo 0 y del a del 1, en el mundo
  const end = (i, side) => {
    const s = segs[i], L = len(s), g = runeWallGeometry(L + 2 * WALL_HALF, { run: runs[i] });
    const u = [(s[1][0] - s[0][0]) / L, (s[1][1] - s[0][1]) / L], mid = [(s[0][0] + s[1][0]) / 2, (s[0][1] + s[1][1]) / 2];
    const p = g.attributes.position, out = new Set();
    for (let k = 0; k < p.count; k++) {
      const [x, y, z] = [p.getX(k), p.getY(k), p.getZ(k)];
      if (Math.abs(x - side * (L / 2)) < 0.06 && y < 1e-6 && Math.abs(Math.abs(z) - 0.122) < 1e-6) {
        out.add([mid[0] + u[0] * x - u[1] * z, mid[1] + u[1] * x + u[0] * z].map((v) => v.toFixed(5)).join());
      }
    }
    return [...out].sort();
  };
  assert.deepEqual(end(0, 1), end(1, -1));
  assert.equal(end(0, 1).length, 2);
});

test('muros del hoyo: dos mallas; el que tapa la bola sale de la suya y vuelve; dispose los quita', () => {
  const { scene, view } = build(HOLE);
  const merged = named(scene, 'rune-walls')[0];
  assert.equal(merged.children.length, 2);
  const body = named(merged, 'rune-walls-body')[0], full = body.geometry.index.array.slice();
  const solo = () => scene.children.filter((o) => o.userData.courseWall && o.children[0].layers.mask);
  assert.equal(solo().length, 0);
  // cámara fuera del muro sur, a ras: tapa la bola
  const cam = new THREE.Vector3(0, 0.25, 9), ball = new THREE.Vector3(0, 0, 5.4), look = new THREE.Vector3(0, 0, 0);
  for (let k = 0; k < 40; k++) view.update(k / 60, cam, ball, look, false);
  assert.equal(solo().length, 1);
  assert.ok(solo()[0].children[0].material.opacity < 0.3);
  // la copia transparente y la esquina conservan el sombreador (musgo; el alfa de la textura no es transparencia)
  for (const m of [solo()[0].children[0].material, merged.children[1].material]) assert.equal(m.customProgramCacheKey(), 'gcb-rune-wall');
  assert.notDeepEqual(body.geometry.index.array, full);
  for (let k = 0; k < 80; k++) view.update(k / 60, new THREE.Vector3(0, 6, 2), ball, look, false);
  assert.equal(solo().length, 0);
  assert.deepEqual(body.geometry.index.array, full);
  view.dispose();
  assert.equal(named(scene, 'rune-walls').length, 0);
});

test('esquina: llena el cuadrado del muro y sobresale por encima', () => {
  for (const level of LEVELS) {
    const box = new THREE.Box3().setFromObject(makeWallCorner('stone', { theme: T, level }) ?? new THREE.Group());
    assert.ok(Math.abs(box.max.x - WALL_HALF) < 0.002 && Math.abs(box.min.z + WALL_HALF) < 0.002);
    assert.ok(box.max.y > WALL_BODY_H_NEW);
  }
});

test('niebla: nunca sube de su altura, por debajo de la pista, y en Bajo no hay', () => {
  assert.equal(makeMistSea({ rng: Math.random, level: 'low', style: T.mistSea }), null);
  assert.ok(T.mistSea.y < -1);
  for (const level of ['medium', 'high']) {
    let draws = 0;
    const m = makeMistSea({ rng: () => (draws++, 0.5), level, style: T.mistSea, center: [1, 2] });
    assert.equal(draws, 1);
    const mesh = m.group.children[0], g = mesh.geometry;
    g.computeBoundingBox();
    assert.ok(g.boundingBox.max.y <= 0);
    assert.equal(mesh.position.y, T.mistSea.y);
    // la lámina más baja, con su ondulación, no toca el agua
    assert.ok(T.mistSea.y + g.boundingBox.min.y - 0.2 > T.waterLevel, level);
    assert.equal(new Set(g.attributes.aLayer.array).size, MIST_LAYERS[level]);
    m.dispose();
  }
});

test('espiral del hoyo: empieza en el borde, sigue el césped y no lo tapa', () => {
  const drape = (x, z) => 0.1 * Math.hypot(x, z);
  const s = makeCupSwirl({ level: 'medium', style: T.decor.cupSwirl, drape });
  const p = s.group.children[0].geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    assert.ok(Math.hypot(x, z) >= CUP_R - 1e-6);
    assert.ok(Math.abs(y - drape(x, z) - 0.007) < 1e-6);
  }
  s.dispose();
});

test('llamas: cuatro datos como siempre; el quinto, color en hex o de la paleta', () => {
  const plain = [[0, 0, 0, 1], [1, 2, 3, 0.5]];
  assert.deepEqual(parseFires(JSON.stringify(plain)), plain);
  assert.ok(!makeModelFires(plain).mesh.material.defines?.TINTED);
  assert.equal(makeModelFires(plain).mesh.geometry.attributes.aTint, undefined);
  const mixed = [[0, 0, 0, 1], [1, 0, 0, 1, '#8F5BFF'], [2, 0, 0, 1, 1], [3, 0, 0, 1, 0]];
  const bad = [[0, 0, 0, 1, '#fff'], [0, 0, 0, 1, 99], [0, 0, 0, 1, null], [0, 0, 0, 0, 1]];
  assert.deepEqual(parseFires(JSON.stringify([...mixed, ...bad])), mixed);
  const { mesh } = makeModelFires(mixed), tint = mesh.geometry.attributes.aTint;
  assert.deepEqual([0, 1, 2, 3].map((i) => tint.getW(i)), [0, 1, 1, 0]);
  assert.ok(Math.abs(tint.getZ(2) - new THREE.Color(FIRE_PALETTE[1]).b) < 1e-6);
  assert.ok([...mesh.geometry.attributes.aFire.array].every(Number.isFinite));
});

test('musgo: matas bajas en una malla, dentro de sus zonas, y runa de impulso propia', async () => {
  const { makeMossTufts, MOSS_TUFT_H } = await import('../src/game/render/assets/matasMusgo.js');
  const zones = [{ x: 4, z: 10, w: 1.2, d: 2.7 }, { x: -11, z: 2, w: 2.7, d: 1 }];
  const tris = {};
  for (const level of ['low', 'medium', 'high']) {
    const { group } = makeMossTufts(zones, { level, lift: () => 1, color: 0x55783a, tip: 0x86a856 });
    assert.equal(group.children.length, 1);
    const p = group.children[0].geometry.attributes.position;
    tris[level] = p.count / 3;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      assert.ok(y >= 1 && y <= 1 + MOSS_TUFT_H + 0.005, 'más bajas que la bola');
      assert.ok(zones.some((s) => Math.abs(x - s.x) < s.w / 2 + 0.15 && Math.abs(z - s.z) < s.d / 2 + 0.15), 'no invaden el césped');
    }
  }
  assert.ok(tris.low < tris.medium && tris.medium < tris.high && tris.high < 3000);
  assert.equal(T.decor.boost.kind, 'rune');
});

test('textura del muro: se repite en los dos ejes (el musgo la lee por posición en el mundo; si no, sale a rayas)', () => {
  const { map } = runeWallMaterial(T.decor.walls);
  assert.deepEqual([map.wrapS, map.wrapT], [THREE.RepeatWrapping, THREE.RepeatWrapping]);
});
