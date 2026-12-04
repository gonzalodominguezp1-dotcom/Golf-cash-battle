import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { LAYER_ALIASES, MODEL_LAYERS, createModelCache, flattenZones, inZones, modelSpecOf, modelZonesOf, nearestSegment, nodeFlags, resolveHide, tagLayer, withTimeout, zoneDistance } from '../src/game/render/courseModelRules.js';

// Modelo glTF por hoyo (course.model = { url, hide }): reglas puras (capas, nombres, caché) y montaje en la pista.

// canvas mínimo para las texturas procedurales (node puro no tiene document)
const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };

test('resolveHide: capas válidas, atajo environment, mayúsculas y desconocidas aparte', () => {
  const { layers, unknown } = resolveHide(['Floor', 'walls', 'environment', 'bola', 'walls']);
  assert.deepEqual([...layers].sort(), ['decor', 'floor', 'terrain', 'walls']);
  assert.deepEqual(unknown, ['bola']);
  assert.equal(resolveHide(undefined).layers.size, 0);
  assert.equal(resolveHide('floor').layers.size, 0, 'hide tiene que ser una lista');
  for (const l of LAYER_ALIASES.environment) assert.ok(MODEL_LAYERS.includes(l));
});

test('modelSpecOf: solo con url; hide por defecto vacío', () => {
  assert.equal(modelSpecOf({}), null);
  assert.equal(modelSpecOf({ model: { hide: ['floor'] } }), null);
  assert.deepEqual(modelSpecOf({ model: { url: '/m.glb' } }), { url: '/m.glb', hide: [] });
});

test('nodeFlags: prefijos encadenados y tipos', () => {
  assert.deepEqual(nodeFlags('vis_rock_01'), { cast: true, anim: false, kind: null });
  assert.deepEqual(nodeFlags('nocast_fern'), { cast: false, anim: false, kind: null });
  assert.deepEqual(nodeFlags('anim_leaves_03'), { cast: true, anim: true, kind: 'leaves' });
  assert.deepEqual(nodeFlags('nocast_anim_leaves_03'), { cast: false, anim: true, kind: 'leaves' });
  assert.deepEqual(nodeFlags('anim_water_01'), { cast: false, anim: true, kind: 'water' }, 'el agua no da sombra');
  assert.equal(nodeFlags('vis_wall_07').kind, 'wall');
  assert.equal(nodeFlags('vis_wallcorner_02').kind, null, 'las esquinas no se transparentan');
  assert.equal(nodeFlags('nocast_wall_ao').kind, null, 'la franja de sombra del muro no es un muro');
  assert.equal(nodeFlags('vis_wall12').kind, 'wall');
  assert.equal(nodeFlags('vis_floor').cast, false, 'el suelo solo recibe sombra');
  assert.equal(nodeFlags('nocast_floor').cast, false);
  assert.deepEqual(nodeFlags(''), { cast: true, anim: false, kind: null });
});

test('nearestSegment: el segmento más cercano y su distancia', () => {
  const segs = [[[0, 0], [4, 0]], [[4, 0], [4, 4]]];
  const n = nearestSegment(segs, 2, 0.3);
  assert.equal(n.index, 0);
  assert.ok(Math.abs(n.dist - 0.3) < 1e-9);
  assert.equal(nearestSegment(segs, 4.2, 3).index, 1);
  assert.equal(nearestSegment([], 0, 0).index, -1);
});

test('createModelCache: una descarga por url, peek/status y fallo guardado', async () => {
  let calls = 0;
  const cache = createModelCache(async (url) => { calls++; if (url === 'mal') throw new Error('404'); return { url }; }, { onError: () => {} });
  assert.equal(cache.status('a'), 'none');
  const p1 = cache.get('a'), p2 = cache.get('a');
  assert.equal(p1, p2, 'misma promesa');
  assert.equal(cache.status('a'), 'loading');
  assert.equal(cache.peek('a'), null);
  assert.deepEqual(await p1, { url: 'a' });
  assert.equal(cache.status('a'), 'ready');
  assert.deepEqual(cache.peek('a'), { url: 'a' });
  assert.equal(await cache.get('mal'), null, 'un fallo resuelve null (no rechaza)');
  assert.equal(cache.status('mal'), 'error');
  await cache.get('mal');
  assert.equal(calls, 2, 'ni repite la buena ni reintenta la mala');
  cache.forget('mal');
  await cache.get('mal');
  assert.equal(calls, 3, 'forget permite reintentar');
  cache.set('x', { url: 'x' });
  assert.equal(cache.status('x'), 'ready');
});

test('withTimeout: da el valor o el de reserva al pasarse', async () => {
  assert.equal(await withTimeout(Promise.resolve(5), 50, null), 5);
  assert.equal(await withTimeout(new Promise(() => {}), 10, 'tarde'), 'tarde');
});

test('zonas del modelo: formatos válidos, distancia (polígono, círculo, rectángulo) y margen', () => {
  const zones = modelZonesOf({ model: { zones: [
    { poly: [[0, 0], [4, 0], [4, 2], [0, 2]] },
    { x: 10, z: 0, r: 1 },
    { x0: -5, z0: -5, x1: -3, z1: -3 },
    { x: 1 }, null, { poly: [[0, 0], [1, 1]] },
  ] } });
  assert.equal(zones.length, 3, 'las mal formadas se ignoran');
  assert.deepEqual(modelZonesOf({}), []);
  assert.equal(zoneDistance(zones[0], 2, 1), 0, 'dentro del polígono');
  assert.ok(Math.abs(zoneDistance(zones[0], 2, 3) - 1) < 1e-9);
  assert.ok(Math.abs(zoneDistance(zones[1], 12, 0) - 1) < 1e-9);
  assert.equal(zoneDistance(zones[2], -4, -4), 0);
  assert.ok(Math.abs(zoneDistance(zones[2], -2, -4) - 1) < 1e-9);
  assert.equal(inZones(zones, 2, 3, 0.5), false);
  assert.equal(inZones(zones, 2, 3, 1), true, 'con margen');
});

test('flattenZones: allana a y (o a la altura del centro con flat) y funde alrededor; sin zonas, igual', () => {
  const slope = (x) => x; // terreno en rampa
  assert.equal(flattenZones(slope, []), slope);
  assert.equal(flattenZones(slope, [{ x: 0, z: 0, r: 1 }]), slope, 'sin y ni flat no allana');
  const h = flattenZones(slope, [{ x: 10, z: 0, r: 2, y: 3, blend: 4 }]);
  assert.equal(h(10.5, 0), 3, 'dentro: y');
  assert.equal(h(20, 0), 20, 'lejos: el de siempre');
  const mid = h(14, 0); // 2 m fuera del borde, a mitad del fundido
  assert.ok(mid > 3 && mid < 14);
  const f = flattenZones(slope, [{ poly: [[4, -1], [6, -1], [6, 1], [4, 1]], flat: true }]);
  assert.equal(f(4.2, 0), 5, 'flat: altura del centro');
  assert.equal(f(5.9, 0.5), 5);
});

test('tagLayer: marca lo añadido desde `from` sin pisar capas ya puestas', () => {
  const scene = new THREE.Scene();
  scene.add(new THREE.Object3D());
  const from = scene.children.length;
  const a = new THREE.Object3D(), b = new THREE.Object3D();
  b.userData.gcbLayer = 'backdrop';
  scene.add(a, b);
  assert.equal(tagLayer(scene, from, 'decor'), 3);
  assert.equal(scene.children[0].userData.gcbLayer, undefined);
  assert.equal(a.userData.gcbLayer, 'decor');
  assert.equal(b.userData.gcbLayer, 'backdrop');
});

// --- montaje en la pista (buildCourse) con un glTF de prueba metido en la caché ---
const { buildCourse } = await import('../src/game/render/course.js');
const { primeCourseModel } = await import('../src/game/render/courseModel.js');
const { COURSES } = await import('../src/game/courses.js');
const { THEMES } = await import('../src/game/themes.js');
const { wallSegmentsOf } = await import('../src/game/physics.js');

/** glTF falso como el del artista: suelo, un muro sobre el primer segmento, hojas que se mecen y agua. */
function fakeGltf(course) {
  const root = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), mat);
  floor.name = 'nocast_floor';
  const [[ax, az], [bx, bz]] = wallSegmentsOf(course)[0];
  const wall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.3), mat);
  wall.name = 'vis_wall_00';
  wall.position.set((ax + bx) / 2, 0.18, (az + bz) / 2);
  const leaves = new THREE.Group();
  leaves.name = 'anim_leaves_01';
  leaves.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 1, 0.2), mat));
  const tex = new THREE.Texture();
  const water = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshStandardMaterial({ map: tex }));
  water.name = 'anim_water_01';
  root.add(floor, wall, leaves, water, new THREE.PointLight());
  return { scene: root, animations: [] };
}

test('el hoyo con modelo: monta el modelo, oculta sus capas y nunca la copa, bandera, tee ni obstáculos', () => {
  const course = COURSES.find((c) => c.model);
  assert.ok(course, 'hay un hoyo con modelo');
  const theme = THEMES[course.theme];
  primeCourseModel(course.model.url, fakeGltf(course));
  const scene = new THREE.Scene();
  const view = buildCourse(scene, course, theme);
  const root = scene.getObjectByName('course-model');
  assert.ok(root && view.model?.root === root, 'modelo en la escena');
  let lights = 0;
  root.traverse((o) => o.isLight && lights++);
  assert.equal(lights, 0, 'sin luces del glb');
  const { layers } = resolveHide(course.model.hide);
  for (const o of scene.children) {
    const l = o.userData.gcbLayer;
    if (l) assert.equal(o.visible, !layers.has(l), `capa ${l}`);
  }
  for (const l of layers) {
    if (['slopes'].includes(l)) continue;
    // las capas que este hoyo tiene, ocultas (la de 'decor' es del entorno: buildEnvironment)
    if (l === 'decor' || l === 'terrain' || l === 'backdrop') continue;
    if (l === 'sand' && !course.sand.length) continue;
    if (l === 'ramps' && !course.ramps?.length) continue;
    if (l === 'water' && !(course.lava ?? []).some((w) => w.water)) continue;
    assert.ok(scene.children.some((o) => o.userData.gcbLayer === l && !o.visible), `hay piezas de ${l} ocultas`);
  }
  // con modelo el césped y los laterales (orillas del agua) van aparte: ocultar 'floor' deja los laterales
  const banks = scene.children.filter((o) => o.userData.gcbLayer === 'banks');
  assert.ok(banks.length >= 1, 'laterales en su capa');
  assert.equal(banks.every((o) => o.visible), !layers.has('banks'));
  // nunca ocultables: ni capa ni ocultos
  assert.equal(view.flag.pole.visible, true);
  assert.equal(view.flag.pole.userData.gcbLayer, undefined);
  for (const g of [...view.bumpers, ...view.spinners]) assert.ok(g.visible && !g.userData.gcbLayer);
  // muro del modelo emparejado con un segmento y con material propio transparente
  const w = view.model.walls;
  assert.equal(w.length, 1);
  assert.ok(w[0].mats.every((m) => m.transparent));
  const meshWall = root.getObjectByName('vis_wall_00');
  assert.notEqual(meshWall.material, fakeGltf(course).scene.children[1].material);
  assert.equal(root.getObjectByName('nocast_floor').castShadow, false);
  assert.equal(root.getObjectByName('anim_water_01').castShadow, false);
  // update (hojas y agua) no lanza
  assert.doesNotThrow(() => view.update(1.5, new THREE.Vector3(0, 8, 10), new THREE.Vector3(...[course.tee[0], 0, course.tee[1]]), new THREE.Vector3(), false));
  // geometrías del modelo compartidas con la caché: la escena retirada no las libera
  assert.equal(root.getObjectByName('nocast_floor').geometry.userData.gcbShared, true);
});

test('sin modelo cargado (falló o no ha llegado): la pista de siempre, nada oculto', () => {
  const course = COURSES.find((c) => c.model);
  primeCourseModel(course.model.url, null);
  const scene = new THREE.Scene();
  const view = buildCourse(scene, course, THEMES[course.theme]);
  assert.equal(view.model, null);
  assert.equal(scene.getObjectByName('course-model'), undefined);
  assert.ok(scene.children.every((o) => o.visible), 'nada oculto');
  assert.equal(view.attachModel(), null, 'attachModel tardío sin modelo: nada');
});

test('montaje diferido (show: false) y dispose: libera solo los materiales propios de los muros', () => {
  const course = COURSES.find((c) => c.model);
  primeCourseModel(course.model.url, fakeGltf(course));
  const scene = new THREE.Scene();
  primeCourseModel(course.model.url, null);
  const view = buildCourse(scene, course, THEMES[course.theme]);
  assert.equal(view.model, null);
  primeCourseModel(course.model.url, fakeGltf(course));
  const m = view.attachModel({ show: false });
  assert.ok(m && !m.root.parent, 'montado sin añadir');
  assert.equal(view.model, null, 'aún no se enseña');
  assert.ok(scene.children.every((o) => o.visible), 'nada oculto hasta enseñarlo');
  view.showModel();
  assert.equal(view.model, m);
  assert.equal(m.root.parent, scene);
  let disposed = 0;
  for (const mat of m.walls.flatMap((w) => w.mats)) mat.addEventListener('dispose', () => disposed++);
  const shared = [];
  m.root.traverse((o) => o.isMesh && !/wall_/.test(o.name) && shared.push(o.material));
  let sharedDisposed = 0;
  for (const mat of shared) mat.addEventListener('dispose', () => sharedDisposed++);
  view.dispose();
  assert.equal(disposed, m.walls.length, 'materiales clonados liberados');
  assert.equal(sharedDisposed, 0, 'los de la caché no');
  assert.equal(m.root.parent, null);
});

test('un fallo al montar el modelo no rompe la pista: null y aviso', () => {
  const course = COURSES.find((c) => c.model);
  const bad = fakeGltf(course);
  bad.scene.clone = () => { throw new Error('roto'); };
  primeCourseModel(course.model.url, bad);
  const warn = console.warn;
  let warned = 0;
  console.warn = () => warned++;
  try {
    const scene = new THREE.Scene();
    const view = buildCourse(scene, course, THEMES[course.theme]);
    assert.equal(view.model, null);
    assert.ok(scene.children.every((o) => o.visible));
    assert.ok(warned > 0);
  } finally {
    console.warn = warn;
  }
});

test('las estructuras vis_struct_* asientan en el terreno del motor (si la escena lo tiene)', () => {
  const course = COURSES.find((c) => c.model);
  const g = fakeGltf(course);
  const temple = new THREE.Group();
  temple.name = 'vis_struct_temple';
  temple.position.set(5, 0, -30);
  temple.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshStandardMaterial()));
  g.scene.add(temple);
  primeCourseModel(course.model.url, g);
  const scene = new THREE.Scene();
  scene.userData.terrainHeightAt = (x, z) => 0.1 * x - 0.05 * z; // 2 en (5, -30)
  const view = buildCourse(scene, course, THEMES[course.theme]);
  const t = view.model.root.getObjectByName('vis_struct_temple');
  const p = t.getWorldPosition(new THREE.Vector3());
  assert.ok(Math.abs(p.y - 2) < 1e-9, `y=${p.y}`);
  // sin terreno (vista previa): se queda a la altura del glb
  const plain = new THREE.Scene();
  const v2 = buildCourse(plain, course, THEMES[course.theme]);
  assert.equal(v2.model.root.getObjectByName('vis_struct_temple').position.y, 0);
});

test('los hoyos sin modelo no cambian (sin capas ocultas ni modelo)', () => {
  for (const course of COURSES.filter((c) => !c.model)) {
    const scene = new THREE.Scene();
    buildCourse(scene, course, THEMES[course.theme] ?? THEMES.meadow);
    assert.ok(scene.children.every((o) => o.visible), course.name);
  }
});

test('physics.js y replay.js no conocen el modelo; sin Draco ni meshopt (CSP sin wasm)', () => {
  for (const f of ['physics.js', 'replay.js']) {
    const src = readFileSync(new URL(`../src/game/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /courseModel|\.model\b/, f);
  }
  const src = readFileSync(new URL('../src/game/render/courseModel.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /DRACOLoader|MeshoptDecoder|setDRACOLoader|setMeshoptDecoder/);
});

test('zonas: blend 0 allana igual y un poly mal formado no deja muerta la zona círculo', async () => {
  const { modelZonesOf, flattenZones, zoneDistance } = await import('../src/game/render/courseModelRules.js');
  const h = flattenZones(() => 10, [{ x: 10, z: 0, r: 2, y: 3, blend: 0 }]);
  assert.equal(h(10, 0), 3);
  assert.equal(h(20, 0), 10);
  const [zn] = modelZonesOf({ model: { zones: [{ poly: [], x: 0, z: 0, r: 1 }] } });
  assert.equal(zoneDistance(zn, 0, 0), 0);
  assert.equal(modelZonesOf({ model: { zones: [{ x: 0, z: 0, r: 0 }] } }).length, 1);
});
