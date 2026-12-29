import { test } from 'node:test';
import assert from 'node:assert/strict';

// Decorado del motor para El Gran Cañón (tema granCanon): tonel, vagoneta y su vía, muros de sillares. Solo aspecto.
// Presupuestos, superficies y choque de cada pieza ya los miran molinos-loopings, obstaculos-borde y walls-course.
const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };

const THREE = await import('three');
const { makeLoop, loopStyleOf } = await import('../src/game/render/assets/loopings.js');
const { BARREL_HALF } = await import('../src/game/render/assets/tonel.js');
const { SURF } = await import('../src/game/render/assets/rustico.js');
const { makeMover, makeMoverTrack, TRACK_BUDGET, TRACK_H } = await import('../src/game/render/assets/obstaculos.js');
const { attractionStyle } = await import('../src/game/render/attractions.js');
const { buildCourse, wallMiters } = await import('../src/game/render/course.js');
const { DECK_LAYER, deckAt, decksOf } = await import('../src/game/render/courseModelRules.js');
const { BALL_R, WALL_HALF, inPit, wallSegmentsOf } = await import('../src/game/physics.js');
const { COURSES } = await import('../src/game/courses.js');
const { THEMES } = await import('../src/game/themes.js');

const THEME = THEMES.granCanon, HOLE = COURSES.find((c) => c.theme === 'granCanon');
const LOOP = HOLE.loops[0], STYLE = THEME.decor.obstacles, LEVELS = ['low', 'medium', 'high'];
const barrel = (level) => makeLoop(LOOP, attractionStyle(THEME), { level, decor: loopStyleOf(THEME), index: 0 });
const surfOf = (mesh, i) => Math.round(mesh.geometry.attributes.aSurf.getZ(i));

test('tonel: duelas, hierro y césped, a lo ancho de BARREL_HALF, y se ve a través de punta a punta', () => {
  for (const level of LEVELS) {
    const { main } = barrel(level), p = main.geometry.attributes.position;
    main.updateMatrixWorld(true);
    const seen = new Set();
    for (let i = 0; i < p.count; i++) seen.add(surfOf(main, i));
    for (const k of ['wood', 'iron', 'turf']) assert.ok(seen.has(SURF[k]), `${level}: ${k}`);
    // mirando por el eje, desde un lado y desde el otro, no hay nada en medio
    const ray = new THREE.Raycaster(), side = [-LOOP.dir[1], 0, LOOP.dir[0]];
    main.material.side = THREE.DoubleSide;
    for (const s of [1, -1]) {
      const from = new THREE.Vector3(LOOP.x + side[0] * 3 * s, LOOP.radius, LOOP.z + side[2] * 3 * s);
      ray.set(from, new THREE.Vector3(-side[0] * s, 0, -side[2] * s));
      assert.equal(ray.intersectObject(main, false).length, 0, `${level}: el centro del tonel está libre`);
      // y las duelas llegan hasta el borde: justo por fuera del radio hay canto a ±BARREL_HALF
      const rim = from.clone().setY(LOOP.radius * 2 + 0.1);
      ray.set(rim, new THREE.Vector3(-side[0] * s, 0, -side[2] * s));
      const hit = ray.intersectObject(main, false)[0];
      assert.ok(hit && Math.abs(3 - hit.distance - BARREL_HALF) < 0.03, `${level}: canto a ${hit && 3 - hit.distance}`);
    }
  }
});

test('tonel: se transparenta cuando tapa la bola y vuelve; los demás loopings siguen sin hacerlo', () => {
  let blocked = true;
  const lp = makeLoop(LOOP, attractionStyle(THEME), { level: 'low', decor: loopStyleOf(THEME), index: 0, ghost: 0.22, blocks: () => blocked });
  const cam = new THREE.Vector3(0, 3, 6), ball = { x: LOOP.x, y: BALL_R, z: LOOP.z };
  for (let k = 0; k < 80; k++) lp.update(0, ball, cam);
  assert.ok(Math.abs(lp.main.material.opacity - 0.22) < 0.02 && !lp.main.material.depthWrite);
  blocked = false;
  for (let k = 0; k < 80; k++) lp.update(0, ball, cam);
  assert.ok(lp.main.material.opacity > 0.98 && lp.main.material.depthWrite);
});

test('vagoneta: su vía cubre todo el recorrido, casi a ras del césped; las demás familias no llevan', () => {
  for (const axis of ['x', 'z']) {
    const m = { ...HOLE.movers[0], axis }, track = makeMoverTrack(m, STYLE, 'high');
    track.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(track), along = m.range + (axis === 'x' ? m.w : m.d) / 2;
    assert.ok(box.max[axis] >= along && box.min[axis] <= -along, `${axis}: la vagoneta no se sale de la vía`);
    assert.ok(box.max.y <= TRACK_H + 1e-6 && box.max.y < BALL_R / 5, `${axis}: a ras`);
    assert.ok(track.geometry.attributes.position.count / 3 <= TRACK_BUDGET);
  }
  for (const id of ['meadowDay', 'casino', 'skyIsles']) assert.equal(makeMoverTrack(HOLE.movers[0], THEMES[id].decor.obstacles), null, id);
});

test('vagoneta: las ruedas van en las dos caras que siguen la vía', () => {
  const { w, d } = HOLE.movers[0];
  for (const [axis, half, other] of [['x', d / 2, w / 2], ['z', w / 2, d / 2]]) {
    const p = makeMover({ w, d, style: STYLE, axis }).children[0].geometry.attributes.position;
    // por debajo de la caja (8,5 cm) solo asoman las ruedas
    let wheels = 0, wrong = 0;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > 0.08) continue;
      if (Math.abs(axis === 'x' ? p.getZ(i) : p.getX(i)) >= half - 1e-6) wheels++;
      if (Math.abs(axis === 'x' ? p.getX(i) : p.getZ(i)) > other + 1e-6) wrong++;
    }
    assert.ok(wheels > 20 && wrong === 0, `${axis}: ${wheels} / ${wrong}`);
  }
});

test('muros: los tramos de una curva casan a inglete (mismo plano de corte en los dos)', () => {
  const segs = wallSegmentsOf(HOLE), miters = wallMiters(segs);
  let joints = 0;
  /** Dónde corta el inglete la cara de fuera (z local = ±WALL_HALF), en el mundo. */
  const cut = (i, end, z) => {
    const [[ax, az], [bx, bz]] = segs[i], len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
    const x = end ? len - z * miters[i][1] : z * miters[i][0];
    return [ax + dx * x - dz * z, az + dz * x + dx * z];
  };
  segs.forEach((seg, i) => seg.forEach((p, end) => {
    if (miters[i][end] === null) return;
    const j = segs.findIndex((s, k) => k !== i && s.some((q) => q.join() === p.join())), e2 = segs[j].findIndex((q) => q.join() === p.join());
    const flip = end === e2 ? -1 : 1;
    for (const z of [WALL_HALF, -WALL_HALF]) {
      const a = cut(i, end, z), b = cut(j, e2, z * flip);
      assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6, `tramo ${i}.${end} con ${j}.${e2}`);
    }
    joints++;
  }));
  assert.ok(joints > 100, `${joints} extremos con inglete`);
});

test('muros: con puentes del modelo y openEdges a la vez, todo muro se ve o lo pone el puente, salvo el límite del salto grande', () => {
  const pits = HOLE.pits.filter((p) => !p.hidden), decks = decksOf(HOLE), { scene } = (() => {
    const scene = new THREE.Scene();
    buildCourse(scene, HOLE, THEME);
    return { scene };
  })();
  const drawn = [];
  let hidden = 0;
  scene.traverse((o) => o.userData.courseWall && drawn.push(o));
  for (const [[ax, az], [bx, bz]] of wallSegmentsOf(HOLE)) {
    const x = (ax + bx) / 2, z = (az + bz) / 2, what = `${ax},${az} > ${bx},${bz}`;
    const g = drawn.find((o) => Math.hypot(o.position.x - x, o.position.z - z) < 1e-6);
    // los del límite del salto grande caen en el vacío: sin barandilla
    const open = !!inPit({ pits }, x, z);
    assert.equal(!g, open, `${what}: ${open ? 'dibujado en el vacío' : 'sin dibujar'}`);
    if (open) {
      hidden++;
      continue;
    }
    // los de puente llevan la capa que se esconde al salir el modelo, que trae sus barandillas
    assert.equal(g.userData.gcbLayer === DECK_LAYER, !!deckAt(decks, x, z), `${what}: capa`);
  }
  assert.equal(hidden, 3);
});
