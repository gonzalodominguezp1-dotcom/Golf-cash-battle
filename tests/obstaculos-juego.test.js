import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// Obstáculos y borde del hoyo ya colocados en la pista (course.js, 2026-12-01). Las piezas por separado se prueban en
// obstaculos-borde.test.js.
const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };

const { buildCourse } = await import('../src/game/render/course.js');
const { bumperTop, moverTop, SPINNER_TOP } = await import('../src/game/render/assets/obstaculos.js');
const { groundHeight, hasRelief, tierHeight } = await import('../src/game/render/terrain.js');
const { BALL_R, CUP_R, moverPos } = await import('../src/game/physics.js');
const { ANTES: COURSES } = await import('./helpers/catalog.js');
const { THEMES } = await import('../src/game/themes.js');
const { balanceo, pendulos } = await import('../src/game/render/assets/fortaleza.js');
/** Lo que sube un bloque: solo las hojas de péndulo de la familia `prison`, que se balancean con su vara. */
const rise = (course, m, t) => (THEMES[course.theme].decor.obstacles.kind === 'prison' && pendulos(course).includes(m) ? balanceo(m, t).up : 0);
/** ¿El suelo llega hasta el filo del hoyo, sin aro ni dibujo (cupRim.plain)? */
const plain = (course) => !!THEMES[course.theme].decor.cupRim.plain;

const ALL = COURSES;
// La Plaza de Las Ventas: sus piezas las cubre tests/ventas-piezas.test.js
const VENTAS = 'ventas';
const build = (course, theme = THEMES[course.theme]) => {
  const scene = new THREE.Scene();
  return { scene, view: buildCourse(scene, course, theme) };
};
// los tests que solo miran la pista recién montada comparten la construcción
const built = new Map();
const still = (course) => {
  if (!built.has(course)) built.set(course, build(course));
  return built.get(course);
};
const liftOf = (c) => (hasRelief(c) ? (x, z) => groundHeight(c, x, z) : c.tiers ? (x, z) => tierHeight(c, x, z) : () => 0);
const FAR = new THREE.Vector3(0, 60, 60);
const frame = (view, t, cam, ball) => view.update(t, cam, ball, null, false);
// los bloques no salen en la vista: son los grupos con planta (w y d) en userData
const moversIn = (scene) => scene.children.filter((o) => o.userData.mats && o.userData.w && o.userData.d);
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} != ${b}`);

test('Las Ventas: bolardos, banderillas y toros, cada uno en su sitio y con su material', () => {
  const course = ALL.find((c) => c.theme === VENTAS), { scene, view } = still(course), movers = moversIn(scene);
  assert.deepEqual([view.bumpers.length, view.spinners.length, movers.length], [course.bumpers.length, course.spinners.length, course.movers.length]);
  course.bumpers.forEach((b, i) => assert.deepEqual([view.bumpers[i].position.x, view.bumpers[i].position.z, view.bumpers[i].userData.r], [b.x, b.z, b.r]));
  course.spinners.forEach((s, i) => assert.deepEqual([view.spinners[i].position.x, view.spinners[i].position.z], [s.x, s.z]));
  course.movers.forEach((m, i) => {
    assert.deepEqual([movers[i].userData.w, movers[i].userData.d], [m.w, m.d]);
    const { x, z } = movers[i].position;
    assert.ok(Math.abs(x - m.x) <= (m.axis === 'x' ? m.range : 0) + 1e-6 && Math.abs(z - m.z) <= (m.axis === 'z' ? m.range : 0) + 1e-6, `toro ${i}`);
  });
  const mats = [...view.bumpers, ...view.spinners, ...movers].flatMap((g) => g.userData.mats);
  assert.equal(new Set(mats).size, mats.length, 'materiales propios');
});

test('cada hoyo coloca sus setas, aspas y bloques en su sitio, a la altura del suelo y con su altura real', () => {
  for (const course of ALL.filter((c) => c.theme !== VENTAS)) {
    const { scene, view } = still(course);
    const lift = liftOf(course), movers = moversIn(scene);
    assert.equal(view.bumpers.length, course.bumpers.length, course.name);
    assert.equal(view.spinners.length, course.spinners.length, course.name);
    assert.equal(movers.length, (course.movers ?? []).length, course.name);
    const check = (g, what, y, top, up = 0) => {
      near(g.position.y, y + up, `${what} altura`);
      near(g.userData.h, y + top, `${what} altura que tapa`);
      assert.equal(g.userData.opacity, 1, what);
      assert.equal(g.userData.mats.length, 1, what);
      const solid = g.children.filter((o) => o.isMesh && !o.userData.noShadow);
      assert.equal(solid.length, 1, `${what}: una malla`);
      assert.equal(solid[0].material, g.userData.mats[0], `${what}: se transparenta su material`);
      assert.ok(solid[0].castShadow, `${what}: sombra`);
    };
    course.bumpers.forEach((b, i) => {
      const g = view.bumpers[i], what = `${course.name} seta ${i}`;
      check(g, what, lift(b.x, b.z), bumperTop(THEMES[course.theme].decor.obstacles, b.r));
      assert.deepEqual([g.position.x, g.position.z, g.userData.x, g.userData.z, g.userData.r], [b.x, b.z, b.x, b.z, b.r], what);
      const contact = g.children.filter((o) => o.userData.noShadow);
      assert.equal(contact.length, 1, `${what}: sombra de contacto`);
      assert.equal(contact[0].castShadow, false, what);
      near(contact[0].position.y, 0.007, what);
      near(contact[0].geometry.parameters.width, b.r * 3.6, what);
    });
    course.spinners.forEach((s, i) => {
      const g = view.spinners[i], what = `${course.name} aspa ${i}`;
      check(g, what, lift(s.x, s.z), SPINNER_TOP);
      assert.deepEqual([g.position.x, g.position.z, g.userData.x, g.userData.z], [s.x, s.z, s.x, s.z], what);
      near(g.userData.r, s.len / 2 + 0.1, what);
    });
    (course.movers ?? []).forEach((m, i) => {
      check(movers[i], `${course.name} bloque ${i}`, lift(m.x, m.z), moverTop(THEMES[course.theme].decor.obstacles), rise(course, m, 0));
      assert.deepEqual([movers[i].userData.w, movers[i].userData.d], [m.w, m.d]);
    });
    // ningún material compartido: cada pieza se transparenta sola
    const mats = [...view.bumpers, ...view.spinners, ...movers].map((g) => g.userData.mats[0]);
    assert.equal(new Set(mats).size, mats.length, `${course.name}: materiales propios`);
  }
});

test('el rebote hincha la seta y vuelve a su tamaño', () => {
  const course = ALL.find((c) => c.bumpers.length);
  const { view } = build(course);
  const ball = { x: course.tee[0], z: course.tee[1] };
  view.bumpers[0].userData.squash = 0.18; // lo mismo que hace GolfGame
  frame(view, 0, FAR, ball);
  near(view.bumpers[0].scale.x, 1.18, 'hinchada');
  for (let i = 1; i < 80; i++) frame(view, i / 60, FAR, ball);
  assert.ok(Math.abs(view.bumpers[0].scale.x - 1) < 1e-3, 'vuelve a su tamaño');
});

test('transparencia: con dos setas separadas, la que no tapa sigue opaca', () => {
  const base = ALL.find((c) => !hasRelief(c) && !c.tiers);
  const course = { ...base, bumpers: [{ x: 0, z: 0, r: 0.35 }, { x: 1.5, z: 0, r: 0.35 }], spinners: [], movers: [] };
  const { view } = build(course, THEMES[base.theme]);
  for (let i = 0; i < 60; i++) frame(view, 0, new THREE.Vector3(0, 0.4, 1), { x: 0, z: -1 });
  assert.ok(view.bumpers[0].userData.mats[0].opacity < 0.11, 'la que tapa');
  assert.equal(view.bumpers[1].userData.mats[0].opacity, 1, 'la otra');
});

test('borde del hoyo: uno por hoyo con copa, en su sitio y por debajo de la sombra de la bola', () => {
  for (const course of ALL) {
    const { scene } = still(course);
    const rims = [];
    scene.traverse((o) => o.name === 'cup-rim' && rims.push(o));
    assert.equal(rims.length, plain(course) ? 0 : 1, course.name);
    if (plain(course)) continue;
    scene.updateMatrixWorld(true);
    const p = rims[0].getWorldPosition(new THREE.Vector3());
    const theme = THEMES[course.theme], hc = liftOf(course)(...course.cup);
    near(p.x, course.cup[0], course.name);
    near(p.z, course.cup[1], course.name);
    near(p.y - hc, theme.cyberCity ? 0.006 : 0.003, `${course.name}: altura`);
    // se pinta antes que la sombra y el brillo de la bola (renderOrder 0) y no los tapa
    assert.equal(rims[0].renderOrder, -1, course.name);
    assert.ok(rims[0].material.transparent && !rims[0].material.depthWrite, course.name);
  }
});

/** Copia de las mallas con solo los triángulos a menos de `r` de (x, z): los rayos verticales de ahí dan en los mismos sitios. */
function closeTo(scene, x, z, r) {
  const out = [], box = new THREE.Box3(), [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
  scene.traverse((o) => {
    const pos = o.geometry?.attributes.position;
    // lo que no es una malla suelta y corriente se prueba entero
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.geometry.drawRange.count !== Infinity) return void (o.raycast !== THREE.Object3D.prototype.raycast && out.push(o));
    const { index } = o.geometry, n = index ? index.count : pos.count, keep = [];
    for (let i = 0; i + 2 < n; i += 3) {
      const t = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(pos, t[k]).applyMatrix4(o.matrixWorld));
      box.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c);
      if (box.min.x < x + r && box.max.x > x - r && box.min.z < z + r && box.max.z > z - r) keep.push(...t);
    }
    if (!keep.length) return;
    const near = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', pos).setIndex(keep), o.material);
    near.matrixWorld.copy(o.matrixWorld);
    near.userData.of = o;
    out.push(near);
  });
  return out;
}

test('borde del hoyo: nada opaco lo tapa en ningún hoyo, y lo que se pinta encima no escribe profundidad', () => {
  for (const course of COURSES.filter((c) => !plain(c))) {
    const { scene } = still(course);
    scene.updateMatrixWorld(true);
    const rim = scene.getObjectByName('cup-rim');
    const y = rim.getWorldPosition(new THREE.Vector3()).y;
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 0.3);
    // hoyo a ras del césped (El Viejo Roble, El Santuario): el césped sube alrededor del borde, eso no lo tapa
    const lift = liftOf(course);
    let ground = 0;
    const targets = closeTo(scene, ...course.cup, CUP_R + 0.7);
    for (let r = CUP_R + 0.01; r < CUP_R + 0.62; r += 0.1) {
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2 + 0.05;
        // 2,5 cm por encima del borde: lo más alto es el césped, la arena u otra lámina
        ray.ray.origin.set(course.cup[0] + Math.cos(ang) * r, y + 0.025, course.cup[1] + Math.sin(ang) * r);
        for (const hit of ray.intersectObjects(targets, false)) {
          if ((hit.object.userData.of ?? hit.object) === rim) continue;
          if (hit.point.y < y - 1e-4 || Math.abs(hit.point.y - lift(hit.point.x, hit.point.z)) < 0.01) {
            ground++;
            continue;
          }
          for (const m of [hit.object.material].flat()) assert.ok(m.transparent && !m.depthWrite, `${course.name}: algo tapa el borde`);
        }
      }
    }
    assert.ok(ground > 0, `${course.name}: el rayo encuentra el césped`);
  }
});

test('borde del hoyo: late en el juego; los hoyos con lava conservan su luz y su halo, sin la roca ni las grietas de antes', () => {
  for (const id of Object.keys(THEMES)) {
    const course = COURSES.find((c) => c.theme === id);
    if (!course || plain(course)) continue;
    const { scene, view } = build(course);
    const { pulse } = scene.getObjectByName('cup-rim').userData;
    const values = new Set();
    for (let i = 0; i < 12; i++) {
      frame(view, i * 0.21, FAR, { x: course.tee[0], z: course.tee[1] });
      values.add(pulse.value.toFixed(4));
    }
    const { cupRim } = THEMES[id].decor;
    assert.equal(values.size > 1, cupRim.pulse > 0, `${id}: latido`);
    if (!THEMES[id].lava) continue;
    const at = (o) => o.getWorldPosition(new THREE.Vector3());
    scene.updateMatrixWorld(true);
    const lights = [], rings = [];
    scene.traverse((o) => {
      const p = at(o), here = Math.hypot(p.x - course.cup[0], p.z - course.cup[1]) < 1.2;
      if (o.isPointLight && here) lights.push(o);
      if (o.isMesh && here && o.geometry.type === 'RingGeometry') rings.push(o);
    });
    assert.equal(lights.length, 1, `${id}: la luz del hoyo`);
    assert.ok(scene.getObjectByName('cup-halo'), `${id}: el halo del hoyo`);
    assert.equal(rings.length, 0, `${id}: sin los anillos de antes`);
    const seen = new Set();
    for (let i = 0; i < 6; i++) {
      frame(view, i * 0.4, FAR, { x: course.tee[0], z: course.tee[1] });
      seen.add(lights[0].intensity.toFixed(3));
    }
    assert.ok(seen.size > 1, `${id}: la luz parpadea`);
  }
});

test('un tema suelto sin ficha de decorado usa la de la pradera', () => {
  const { decor, ...loose } = THEMES.sunset;
  const course = COURSES.find((c) => c.theme === 'sunset');
  assert.ok(decor);
  const { scene } = build(course, loose);
  assert.ok(scene.getObjectByName('cup-rim'));
});

// estas dos mueven la pista compartida: van las últimas, cuando ya nadie más la mira, y empiezan poniéndola en su instante
test('los bloques siguen a la física, sin cambiar de altura (salvo las hojas de péndulo, que se balancean)', () => {
  let seen = 0;
  for (const course of ALL.filter((c) => c.movers?.length)) {
    const { scene, view } = still(course);
    const movers = moversIn(scene);
    for (const t of [0, 0.7, 3.1, 9.4]) {
      frame(view, t, FAR, { x: course.tee[0], z: course.tee[1] });
      course.movers.forEach((m, i) => {
        const p = moverPos(m, t);
        near(movers[i].position.x, p.x, `${course.name} x`);
        near(movers[i].position.z, p.z, `${course.name} z`);
        near(movers[i].position.y, liftOf(course)(m.x, m.z) + rise(course, m, t), `${course.name} y`);
        near(movers[i].rotation.x, rise(course, m, t) ? balanceo(m, t).angle : 0, `${course.name} giro`);
        seen++;
      });
    }
  }
  assert.ok(seen > 0, 'hay hoyos con bloques');
});

test('setas, aspas y bloques: solo se transparenta la pieza que tapa la bola, y luego vuelve', () => {
  const done = { seta: 0, aspa: 0, bloque: 0 };
  for (const course of ALL) {
    const { scene, view } = still(course);
    const movers = moversIn(scene), lift = liftOf(course);
    frame(view, 0, FAR, { x: course.tee[0], z: course.tee[1] }); // coloca los bloques
    const pieces = [
      ...view.bumpers.map((g) => ['seta', g, g.userData.r]),
      ...view.spinners.map((g) => ['aspa', g, g.userData.r]),
      ...movers.map((g) => ['bloque', g, Math.hypot(g.userData.w, g.userData.d) / 2 + 0.1]),
    ];
    const all = pieces.map((p) => p[1]);
    for (const [kind, g, r] of pieces) {
      const { x, z } = g.position, gap = r + 0.3;
      const ball = { x, z: z - gap };
      // cámara baja al otro lado: la línea hasta la bola pasa por el centro de la pieza, a media altura
      const ballY = lift(ball.x, ball.z) + BALL_R, mid = (g.position.y + g.userData.h) / 2;
      const cam = new THREE.Vector3(x, 2 * mid - ballY, z + gap);
      for (let i = 0; i < 60; i++) frame(view, 0, cam, ball);
      const [mat] = g.userData.mats, what = `${course.name} ${kind}`;
      assert.ok(mat.transparent && mat.opacity < 0.11 && !mat.depthWrite, `${what}: no se transparenta (${mat.opacity})`);
      // por encima de la pieza no la tapa
      // (los bloques de La Tumba del Faraón también se funden si tapan el aro o el césped de delante: ahí, desde bien arriba)
      const high = new THREE.Vector3(x, course.theme === 'tumba' ? 60 : 2 * (g.userData.h + 0.1) - ballY, z + gap);
      for (let i = 0; i < 60; i++) frame(view, 0, high, ball);
      assert.ok(mat.opacity > 0.99 && mat.depthWrite, `${what}: no vuelve`);
      done[kind]++;
    }
    // la bola lejos de todo, vista desde arriba: todas opacas
    for (let i = 0; i < 60; i++) frame(view, 0, new THREE.Vector3(course.tee[0], 60, course.tee[1]), { x: course.tee[0], z: course.tee[1] });
    for (const g of all) assert.ok(g.userData.mats[0].opacity > 0.99, course.name);
  }
  for (const [kind, n] of Object.entries(done)) assert.ok(n > 0, `probado: ${kind}`);
});
