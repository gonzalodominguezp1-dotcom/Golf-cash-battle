import { test } from 'node:test';
import assert from 'node:assert/strict';

// Tema casino (2026-12-09, La Ruleta): todos sus assets son propios (kind 'casino'), ninguno prestado de otro tema, y
// solo en los apartados que usa el mapa (muros, obstáculos, hoyo y terciopelo). Solo dibujo.
// course.js crea texturas con canvas: en node no hay, y un doble mínimo basta (como walls-course).
const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };

const THREE = await import('three');
const { THEMES } = await import('../src/game/themes.js');
const { THEME_DECOR } = await import('../src/game/themeDecor.js');
const { COURSES } = await import('../src/game/courses.js');
const { STATIC_COURSE_PREVIEWS } = await import('../src/game/render/coursePreviewStatic.js');
const { WALL_HALF, wallSegmentsOf } = await import('../src/game/physics.js');
const { buildCourse, WALL_FAMILY } = await import('../src/game/render/course.js');
const { cornerFamilyOf, makeWallCorner, CORNER_H } = await import('../src/game/render/assets/wallCorners.js');
const { grassMixOf, GRASS_MIXES } = await import('../src/game/render/assets/grass.js');
const { WALL_BODY_H_NEW } = await import('../src/game/render/assets/wallsCommon.js');
const { BUNKER_DECO_THEMES, bunkerStyleOf, makeBunker } = await import('../src/game/render/assets/bunkeres.js');
const { CUP_RIM_BUDGET, CUP_RIM_KINDS, makeCupRim } = await import('../src/game/render/assets/bordeHoyo.js');
const {
  BUMPER_BASE_H, BUMPER_BUDGET, bumperHeight, makeBumper, makeMover, makeSpinner, MOVER_BUDGET, MOVER_H, MOVER_TOP, OBSTACLE_CALLS,
  OBSTACLE_KINDS, SPINNER_BUDGET, SPINNER_TOP,
} = await import('../src/game/render/assets/obstaculos.js');
const { CASINO_HIT, CASINO_WALL_BUDGET, casinoFlashAt, casinoWallStyleOf, makeCasinoWall } = await import('../src/game/render/assets/casinoWalls.js');
const { rouletteCourse, ROULETTE_BASE } = await import('../src/game/roulette/rouletteCourse.js');

const KIND_FIELDS = ['walls', 'obstacles', 'cupRim'];
// lo que el mapa no usa no lleva diseño de casino (vendrán más mesas: blackjack, póker...)
const UNUSED = ['ramp', 'boost', 'motes', 'stars', 'portal', 'pit', 'loop', 'mill', 'clouds', 'lanterns', 'festoon', 'torches', 'mountains', 'snow', 'cupHalo', 'backVolcano'];
const LEVELS = ['low', 'medium', 'high'];
const casino = THEMES.casino;
const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const meshesOf = (root) => {
  const out = [];
  root.traverse((o) => o.isMesh && out.push(o));
  return out;
};
const cost = (root) => meshesOf(root).reduce((c, m) => ({ tris: c.tris + tris(m.geometry), calls: c.calls + 1 }), { tris: 0, calls: 0 });

test('casino: cada apartado del tema lleva su kind propio, ningún otro tema lo usa y no hay apartados que el mapa no use', () => {
  const d = casino.decor;
  assert.equal(d, THEME_DECOR.casino);
  for (const k of KIND_FIELDS) assert.equal(d[k]?.kind, 'casino', `casino.${k}`);
  assert.deepEqual(Object.keys(d).sort(), ['bunker', 'cupRim', 'obstacles', 'walls']);
  for (const k of UNUSED) assert.equal(d[k], undefined, `casino.${k}`);
  for (const [id, theme] of Object.entries(THEMES)) {
    if (id === 'casino') continue;
    for (const k of KIND_FIELDS) assert.notEqual(theme.decor?.[k]?.kind, 'casino', `${id}.${k}`);
    assert.notEqual(theme.grassMix, 'casino', `${id}: paño`);
    assert.ok(!theme.indoor, `${id}: interior`);
    assert.notEqual(theme.sound, 'casino', `${id}: sonido`);
    assert.notEqual(WALL_FAMILY[id], 'casino', `${id}: muros`);
  }
  assert.ok(OBSTACLE_KINDS.includes('casino') && CUP_RIM_KINDS.includes('casino'));
});

test('casino: interior cálido, luz cenital sin neón, niebla propia y sin cielo exterior ni decorado', () => {
  assert.equal(casino.sound, 'casino');
  assert.ok(!casino.neon && !('wallNeon' in casino), 'sin paleta de neón');
  assert.ok(!casino.stars && !casino.clouds && !casino.flowers && !casino.mountains && !casino.floaters && !casino.lanterns && !casino.torches);
  assert.equal(casino.indoor, true, 'el entorno no planta decorado');
  // luz de techo: casi vertical, blanca y cálida (más rojo que azul)
  const [x, y, z] = casino.sunDir;
  assert.ok(y / Math.hypot(x, y, z) > 0.95, 'cenital');
  const sun = new THREE.Color(casino.sunColor);
  assert.ok(sun.r >= sun.g && sun.g > sun.b && sun.b > 0.55, 'blanca cálida');
  assert.ok(casino.fogNear >= 30 && casino.fogFar <= 150 && casino.fogFar > casino.fogNear, 'niebla de sala (la vista del mapa, a ~67 m, tiene que verse)');
  for (const k of ['hemiSky', 'hemiGround']) {
    const c = new THREE.Color(casino[k]);
    assert.ok(c.r > c.b, `${k} cálida`);
  }
  assert.ok(casino.fill && new THREE.Color(casino.fill.color).r > new THREE.Color(casino.fill.color).b, 'relleno cálido');
});

test('casino: muros y esquinas de su familia y su paño (fieltro verde, sin franjas)', () => {
  assert.equal(WALL_FAMILY.casino, 'casino');
  assert.equal(cornerFamilyOf(casino), 'casino');
  assert.equal(grassMixOf(casino), GRASS_MIXES.casino);
  const felt = GRASS_MIXES.casino.felt;
  assert.ok(felt && Object.isFrozen(felt));
  const c = new THREE.Color(felt.color);
  assert.ok(c.g > c.r * 2 && c.g > c.b * 1.3, 'verde casino');
  assert.ok(felt.center > 0 && felt.centerR[0] < felt.centerR[1], 'centro más claro');
  for (const [id, mix] of Object.entries(GRASS_MIXES)) if (id !== 'casino') assert.equal(mix.felt, undefined, id);
  assert.equal(casinoWallStyleOf(casino), casino.decor.walls);
});

test('barandilla: 1 llamada y los triángulos de su presupuesto en las tres calidades, caja del muro y material propio', () => {
  let before = 0;
  for (const level of LEVELS) {
    const b = CASINO_WALL_BUDGET[level];
    assert.ok(b.tris >= before && b.tris <= 200, `${level}: ${b.tris}`);
    before = b.tris;
    for (const len of [0.5, 3.2, 12]) {
      const g = makeCasinoWall(len, casino, { level, seed: 4 });
      const ms = meshesOf(g);
      assert.equal(ms.length, b.calls);
      const geo = ms[0].geometry;
      assert.equal(tris(geo), b.tris, 'no depende del largo');
      geo.computeBoundingBox();
      const box = geo.boundingBox;
      assert.ok(Math.abs(box.min.y) < 1e-6 && Math.abs(box.max.y - WALL_BODY_H_NEW) < 1e-6, 'alto del muro');
      assert.ok(Math.abs(box.max.z - WALL_HALF) < 1e-6 && Math.abs(box.min.z + WALL_HALF) < 1e-6, 'ancho');
      assert.ok(Math.abs(box.max.x - len / 2) < 1e-6 && Math.abs(box.min.x + len / 2) < 1e-6, 'largo');
      assert.ok(geo.attributes.aCwWall, 'atributo del dibujo');
      // el orden de cada triángulo casa con sus normales (FrontSide: ninguna cara del revés)
      const p = geo.attributes.position, nrm = geo.attributes.normal, idx = geo.index.array;
      const v = (a, i) => new THREE.Vector3().fromBufferAttribute(a, i);
      for (let t = 0; t < idx.length; t += 3) {
        const [a, bb, c] = [v(p, idx[t]), v(p, idx[t + 1]), v(p, idx[t + 2])];
        const n = new THREE.Vector3().subVectors(bb, a).cross(new THREE.Vector3().subVectors(c, a));
        if (n.lengthSq() < 1e-14) continue;
        const vn = v(nrm, idx[t]).add(v(nrm, idx[t + 1])).add(v(nrm, idx[t + 2]));
        assert.ok(n.dot(vn) > 0, `${level}: cara ${t / 3} del revés`);
      }
    }
    const g = makeCasinoWall(3.2, casino, { level });
    const mat = meshesOf(g)[0].material;
    assert.equal(mat.name, 'casino-wall');
    assert.ok(mat.transparent);
    assert.equal(mat.customProgramCacheKey(), `gcb-casinowall|${level}`);
    assert.equal(g.userData.wall.mats[0], mat);
    assert.notEqual(makeCasinoWall(3.2, casino, { level }).userData.wall.mats[0], mat, 'un material por muro');
  }
});

test('barandilla: el sombreador se engancha (color, rugosidad, metal y brillo) en las tres calidades', () => {
  for (const level of LEVELS) {
    const mat = meshesOf(makeCasinoWall(2, casino, { level }))[0].material;
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    mat.onBeforeCompile(sh);
    assert.match(sh.vertexShader, /vCwWall = aCwWall/);
    assert.match(sh.fragmentShader, /diffuseColor\.rgb = cwCol/);
    assert.match(sh.fragmentShader, /roughnessFactor = cwRough/);
    assert.match(sh.fragmentShader, /metalnessFactor = cwMetal/);
    assert.match(sh.fragmentShader, /totalEmissiveRadiance = cwEmit \* totalEmissiveRadiance/);
    assert.ok(sh.uniforms.uCwTime && sh.uniforms.uCwHits && sh.uniforms.uCwLeather);
    assert.equal(sh.uniforms.uCwLeather.value.getHex(), casino.decor.walls.leather);
    // capitoné y tachuelas solo en Medio y Alto
    assert.equal(/studM = \(1\.0 - cwEnd\)/.test(sh.fragmentShader), level !== 'low', level);
  }
});

test('barandilla: golpe y animación (hit, update) y el destello dorado', () => {
  const w = makeCasinoWall(4, casino).userData.wall;
  w.update(3);
  assert.equal(w.uniforms.uCwTime.value, 3);
  w.hit(10, 9);
  const h = w.uniforms.uCwHits.value.find((v) => v.z > 0);
  assert.deepEqual([h.x, h.y, h.z], [2, 3, CASINO_HIT.maxStrength]);
  const hits = [new THREE.Vector4(0, 1, 1, 0)];
  assert.ok(casinoFlashAt(hits, 1, 0) > 0.9, 'destello en el punto del golpe');
  assert.ok(casinoFlashAt(hits, 1.2, 0.9) > 0.5, 'y corre por la barandilla');
  assert.equal(casinoFlashAt(hits, 1 + CASINO_HIT.life + 0.1, 0), 0, 'y se apaga');
});

test('poste de la barandilla: latón con bola, 2·WALL_HALF y 0,5 m, colores de la ficha', () => {
  for (const level of LEVELS) {
    const g = makeWallCorner(casino, { level });
    assert.equal(g.userData.corner.family, 'casino');
    const names = meshesOf(g).map((m) => m.name).sort();
    assert.deepEqual(names, ['wall-corner-casino-brass', 'wall-corner-casino-wood']);
    const box = new THREE.Box3().setFromObject(g);
    assert.ok(Math.abs(box.max.y - CORNER_H) < 1e-6 && Math.abs(box.max.x - WALL_HALF) < 1e-6);
    const mat = Object.fromEntries(meshesOf(g).map((m) => [m.name, m.material]));
    assert.equal(mat['wall-corner-casino-brass'].color.getHex(), casino.decor.walls.brass);
    assert.ok(mat['wall-corner-casino-brass'].metalness > 0.5, 'latón metálico');
    assert.equal(mat['wall-corner-casino-wood'].color.getHex(), casino.decor.walls.wood);
    assert.ok(cost(g).tris <= 500 && cost(g).calls === 2, `${level}: ${JSON.stringify(cost(g))}`);
  }
});

test('obstáculos casino: fichas, rastrillos y dados del mapa en las tres calidades, dentro de presupuesto', () => {
  const style = casino.decor.obstacles;
  const c = rouletteCourse({ zone: 2, number: 17 });
  for (const level of LEVELS) {
    c.bumpers.forEach((b, index) => {
      const g = makeBumper({ r: b.r, level, style, index });
      const k = cost(g);
      assert.equal(k.calls, OBSTACLE_CALLS);
      assert.ok(k.tris <= BUMPER_BUDGET[level], `ficha ${level}: ${k.tris}`);
      const box = new THREE.Box3().setFromObject(g);
      assert.ok(Math.abs(box.min.y) < 1e-6 && Math.abs(box.max.y - bumperHeight(b.r)) < 1e-6, 'alto de la pila');
      // la de abajo, centrada y del radio de choque
      const p = g.children[0].geometry.attributes.position;
      let far = 0;
      for (let i = 0; i < p.count; i++) if (p.getY(i) < BUMPER_BASE_H * 0.3) far = Math.max(far, Math.hypot(p.getX(i), p.getZ(i)));
      assert.ok(Math.abs(far - b.r) < 1e-6, `radio ${far}`);
    });
    c.spinners.forEach((sp, index) => {
      const g = makeSpinner({ len: sp.len, level, style, index });
      const k = cost(g);
      assert.equal(k.calls, OBSTACLE_CALLS);
      assert.ok(k.tris <= SPINNER_BUDGET[level], `rastrillo ${level}: ${k.tris}`);
      const box = new THREE.Box3().setFromObject(g);
      assert.ok(Math.abs(box.max.x - sp.len / 2) < 1e-6 && box.max.y <= SPINNER_TOP + 1e-6);
    });
  }
  c.movers.forEach((m, index) => {
    const g = makeMover({ w: m.w, d: m.d, style, index });
    const k = cost(g);
    assert.equal(k.calls, OBSTACLE_CALLS);
    assert.ok(k.tris <= MOVER_BUDGET.low, `dado: ${k.tris}`);
    const box = new THREE.Box3().setFromObject(g);
    assert.ok(box.max.y >= MOVER_H - 0.005 && box.max.y <= MOVER_TOP + 1e-6, `alto del dado ${box.max.y}`);
    // el dado es rojo (su color) con puntos marfil
    const col = g.children[0].geometry.attributes.color;
    const hexes = new Set();
    for (let i = 0; i < col.count; i++) hexes.add(new THREE.Color(col.getX(i), col.getY(i), col.getZ(i)).getHex());
    assert.ok(hexes.has(style.die) && hexes.has(style.body), 'rojo y marfil');
  });
  // una fila de dados en las plantas alargadas
  const row = makeMover({ w: 1.8, d: 0.5, style });
  assert.ok(cost(row).tris <= MOVER_BUDGET.low);
});

test('obstáculos casino: la pila de fichas lleva los colores de la ficha (rojo, negro, verde, azul y blanco) con rayas', () => {
  const style = casino.decor.obstacles;
  const seen = new Set();
  for (let index = 0; index < 5; index++) {
    const col = makeBumper({ r: 0.35, level: 'high', style, index }).children[0].geometry.attributes.color;
    for (let i = 0; i < col.count; i++) seen.add(new THREE.Color(col.getX(i), col.getY(i), col.getZ(i)).getHex());
  }
  for (const hex of style.colors) assert.ok(seen.has(hex), hex.toString(16));
});

test('borde del hoyo casino: plato de ruleta en las tres calidades, dentro de presupuesto, con rojo, negro y verde', () => {
  const style = casino.decor.cupRim;
  let before = 0;
  for (const level of LEVELS) {
    const rim = makeCupRim({ level, style });
    const mesh = rim.group.children[0], n = tris(mesh.geometry);
    assert.ok(n <= CUP_RIM_BUDGET[level] && n >= before, `${level}: ${n}`);
    before = n;
    const col = mesh.geometry.attributes.color, hexes = new Set();
    for (let i = 0; i < col.count; i++) hexes.add(new THREE.Color(col.getX(i), col.getY(i), col.getZ(i)).getHex());
    for (const k of ['a', 'b', 'c', 'tip', 'ring']) assert.ok(hexes.has(style[k]), `${level}: ${k}`);
    rim.update(1.3);
    assert.ok(mesh.userData.pulse.value <= 1 && mesh.userData.pulse.value >= 1 - style.pulse);
    rim.dispose();
  }
});

test('terciopelo: ficha bunker propia (burdeos, grano fino, sin adornos ni glitch)', () => {
  const s = bunkerStyleOf(casino);
  assert.equal(s, casino.decor.bunker);
  const c = new THREE.Color(s.tint);
  assert.ok(c.r > c.g * 3 && c.r > c.b * 1.5, 'burdeos');
  assert.equal(s.deco.shape, 'none');
  assert.equal(s.glitch.amount, 0);
  assert.ok(s.grain[1] >= 200, 'grano fino');
  assert.ok(!Object.values(BUNKER_DECO_THEMES).flat().includes('casino'));
  for (const level of LEVELS) assert.ok(makeBunker({ w: 1.8, d: 1.4 }, { level, style: s }).mesh);
});

test('La Ruleta: rouletteCourse se construye entero con buildCourse (barandillas, fichas, rastrillos, dados, terciopelo y hoyo)', () => {
  const course = rouletteCourse({ zone: 2, number: 17 });
  assert.equal(course.theme, 'casino');
  assert.ok(!COURSES.includes(course) && !COURSES.some((c) => c.name === course.name), 'no está en COURSES');
  assert.equal(STATIC_COURSE_PREVIEWS[course.name], '/courses/ruleta-casino.webp', 'en el sorteo del desempate, la foto de su tarjeta');
  const scene = new THREE.Scene();
  const v = buildCourse(scene, course, casino);
  const groups = scene.children.filter((o) => o.userData.courseWall);
  assert.equal(groups.length, wallSegmentsOf(course).length);
  const mats = new Set();
  for (const g of groups) {
    assert.equal(g.userData.courseWall.family, 'casino');
    for (const m of g.userData.courseWall.entry.mats) {
      assert.ok(!mats.has(m), 'material propio por muro');
      mats.add(m);
    }
  }
  assert.equal(v.bumpers.length, ROULETTE_BASE.bumpers.length);
  assert.equal(v.spinners.length, ROULETTE_BASE.spinners.length);
  assert.equal(scene.children.filter((o) => o.name === 'bunker' || o.userData.gcbLayer === 'sand').length, ROULETTE_BASE.sand.length);
  // el paño: fieltro, no el césped a franjas
  const floor = scene.children.find((o) => o.userData.gcbLayer === 'floor' && o.isMesh);
  const felt = Array.isArray(floor.material) ? floor.material[0] : floor.material;
  assert.equal(felt.customProgramCacheKey(), 'gcb-felt');
  assert.ok(felt.sheen > 0);
  // golpe contra una barandilla y animación
  const [[ax, az], [bx, bz]] = wallSegmentsOf(course)[0];
  v.update(2, new THREE.Vector3(0, 6, 6), { x: 0, z: 0 }, null, false);
  const hit = v.hitWall((ax + bx) / 2, (az + bz) / 2, 1);
  assert.equal(hit, groups[0].userData.courseWall.wall);
  assert.equal(hit.uniforms.uCwTime.value, 2);
  assert.ok(hit.uniforms.uCwHits.value.some((h) => h.z > 0));
  v.dispose();
  // las cuatro franjas y el 0 también se construyen
  for (const [zone, number] of [[0, 0], [1, 5], [3, 36]]) {
    const s2 = new THREE.Scene();
    buildCourse(s2, rouletteCourse({ zone, number }), casino).dispose();
  }
});

test('los demás temas no cambian: muros, esquinas, paño y apartados siguen como estaban', () => {
  for (const [id, theme] of Object.entries(THEMES)) {
    if (id === 'casino') continue;
    assert.notEqual(cornerFamilyOf(theme), 'casino', id);
    assert.ok(grassMixOf(theme) === null || !grassMixOf(theme).felt, id);
    if (theme.decor?.bunker) assert.notEqual(theme.decor.bunker, casino.decor.bunker, id);
  }
  // un hoyo de otro tema sigue con su césped a franjas (no el fieltro)
  const scene = new THREE.Scene();
  const meadow = COURSES.find((c) => c.theme === 'meadowDay');
  buildCourse(scene, meadow, THEMES.meadowDay).dispose();
  const floor = scene.children.find((o) => o.userData.gcbLayer === 'floor' && o.isMesh);
  const mat = Array.isArray(floor.material) ? floor.material[0] : floor.material;
  assert.ok(!mat.isMeshPhysicalMaterial && mat.customProgramCacheKey() !== 'gcb-felt');
});
