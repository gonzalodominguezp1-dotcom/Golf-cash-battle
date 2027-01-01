import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// Rampas, aceleradores, huecos y búnkeres de los hoyos reales (course.js), en las tres calidades.
// Cada pieza la monta su módulo de assets/; aquí se comprueba que course.js las coloca donde dice courses.js.
const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };

// los muros (tests/entorno/muros.js) miran las mismas pistas: en este proceso, y antes, que usan la calidad de partida
await import('./entorno/muros.js');
const { still } = await import('./helpers/pista.js');
const { BOOST_LIFT } = await import('../src/game/render/assets/aceleradores.js');
const { groundHeight, hasRelief, tierHeight } = await import('../src/game/render/terrain.js');
const { COURSES } = await import('../src/game/courses.js');
const { THEMES } = await import('../src/game/themes.js');
const { QUALITY_LEVELS, setQuality } = await import('../src/game/render/quality.js');

const ALL = COURSES;
const FAR = new THREE.Vector3(0, 60, 60);
const liftOf = (c) => (hasRelief(c) ? (x, z) => groundHeight(c, x, z) : c.tiers ? (x, z) => tierHeight(c, x, z) : () => 0);
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} != ${b}`);

// todas las mallas de la escena con un nombre dado (la rampa va en un grupo que se llama 'ramp')
const named = (scene, name, type = 'isMesh') => {
  const out = [];
  scene.traverse((o) => {
    if (o.name === name && o[type]) out.push(o);
  });
  return out;
};

// buildCourse se ejecuta en cada hoyo de la partida (GolfGame) y en cada vista previa: aquí, en todos los hoyos con su tema
// real, para que un error de ejecución (p. ej. una variable sin importar) salte aquí y no en el juego.
test('buildCourse construye todos los hoyos con su tema sin lanzar, y la salida es la misma alfombrilla circular', () => {
  for (const course of ALL) {
    let scene;
    assert.doesNotThrow(() => ({ scene } = still(course)), `${course.name}: buildCourse lanza`);
    assert.ok(scene.children.length > 0, `${course.name}: escena vacía`);
    const [tx, tz] = course.tee;
    const discs = [];
    scene.traverse((o) => {
      if (o.isMesh && o.geometry.type === 'CircleGeometry' && Math.abs(o.position.x - tx) < 1e-6 && Math.abs(o.position.z - tz) < 1e-6) {
        discs.push(o.geometry.parameters.radius);
      }
    });
    assert.deepEqual(discs, [0.35], `${course.name}: la salida no es un único disco de radio 0.35`);
  }
});

test('ningún tema lleva losa de salida cuadrada (teePad retirado)', () => {
  for (const [name, theme] of Object.entries(THEMES)) {
    assert.equal(theme.teePad, undefined, `${name}: teePad debería estar retirado`);
  }
});

test('cada hoyo monta una malla por rampa, acelerador, hueco y búnker, en x/z de courses.js, en las tres calidades', () => {
  const before = QUALITY_LEVELS.slice();
  try {
    for (const level of QUALITY_LEVELS) {
      setQuality(level);
      for (const course of ALL) {
        const { scene } = still(course);
        const lift = liftOf(course), what = `${course.name} (${level})`;

        // rampas: un grupo 'ramp' por rampa, girado en el origen y colocado en su x/z; ninguna suelta fuera del grupo
        const rampGroups = named(scene, 'ramp', 'isGroup');
        assert.equal(rampGroups.length, (course.ramps ?? []).length, `${what}: rampas`);
        assert.equal(named(scene, 'ramp').filter((m) => !rampGroups.some((g) => g.children.includes(m))).length, 0, `${what}: ramp suelta`);
        (course.ramps ?? []).forEach((r, i) => {
          const g = rampGroups[i];
          near(g.position.x, r.x, `${what} rampa ${i} x`);
          near(g.position.z, r.z, `${what} rampa ${i} z`);
          near(g.position.y, lift(r.x, r.z), `${what} rampa ${i} y`);
        });

        // aceleradores: una malla 'track-boost' por acelerador, a su altura de suelo
        const boosts = named(scene, 'track-boost');
        assert.equal(boosts.length, (course.boosts ?? []).length, `${what}: aceleradores`);
        (course.boosts ?? []).forEach((b, i) => {
          const g = boosts[i].parent;
          near(g.position.x, b.x, `${what} acelerador ${i} x`);
          near(g.position.z, b.z, `${what} acelerador ${i} z`);
          near(g.position.y, lift(b.x, b.z) + BOOST_LIFT, `${what} acelerador ${i} y`);
        });

        // huecos: un grupo 'pit' por hueco, sobre el origen de altura (la caja baja desde el suelo)
        const pits = named(scene, 'pit', 'isGroup');
        // los huecos `open` (vacío a la vista) no llevan pozo; las arenas movedizas (decor.quicksand), su embudo en vez de pozo
        const sunk = THEMES[course.theme].decor.quicksand ? (course.pits ?? []).filter((p) => p.kind === 'quicksand' && !p.hidden) : [];
        assert.equal(pits.length, (course.pits ?? []).filter((p) => !p.open && !p.hidden && !sunk.includes(p)).length, `${what}: huecos`);
        const funnels = named(scene, 'quicksand', 'isGroup');
        assert.equal(funnels.length, sunk.length, `${what}: remolinos`);
        sunk.forEach((p, i) => {
          near(funnels[i].position.x, p.x, `${what} remolino ${i} x`);
          near(funnels[i].position.z, p.z, `${what} remolino ${i} z`);
        });
        pits.forEach((p, i) => near(p.position.y, 0, `${what} hueco ${i} y`));

        // búnkeres: una malla 'bunker' por arena, en su x/z y encima del suelo
        const bunkers = named(scene, 'bunker');
        assert.equal(bunkers.length, course.sand.length, `${what}: búnkeres`);
        course.sand.forEach((s, i) => {
          near(bunkers[i].position.x, s.x, `${what} búnker ${i} x`);
          near(bunkers[i].position.z, s.z, `${what} búnker ${i} z`);
          assert.ok(bunkers[i].position.y >= lift(s.x, s.z), `${what} búnker ${i} y`);
          assert.equal(bunkers[i].renderOrder, 1, `${what} búnker ${i} renderOrder`);
        });

        // ninguna rampa lleva la textura vieja (chevron/stripe de buildRamp): sus mallas usan material propio
        for (const m of named(scene, 'ramp')) {
          assert.ok(m.material.userData?.uniforms, `${what}: rampa con material viejo`);
          assert.equal(m.material.map ?? null, null, `${what}: rampa con textura de flechas`);
        }
      }
    }
  } finally {
    for (const level of before) setQuality(level);
  }
});

test('update(t) de la pista corre sin errores para t = 0, 1 y 100 en todos los hoyos y calidades', () => {
  for (const level of QUALITY_LEVELS) {
    setQuality(level);
    for (const course of ALL) {
      const { v: view } = still(course);
      const ball = { x: course.tee[0], z: course.tee[1] };
      for (const t of [0, 1, 100]) {
        assert.doesNotThrow(() => view.update(t, FAR, ball, null, false), `${course.name} ${level} t=${t}`);
      }
    }
  }
});
