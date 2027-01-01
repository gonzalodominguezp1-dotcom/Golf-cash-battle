import { test } from 'node:test';
import assert from 'node:assert/strict';

// Decorado por tema (farolillos, guirnalda, nubes, estrellas y motas) dentro del juego (buildEnvironment).
const ctx2d = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx2d()), set: (t, k, v) => ((t[k] = v), true) });
const canvas = () => ({ width: 0, height: 0, style: {}, getContext: () => ctx2d() });
globalThis.document ??= { createElement: canvas, createElementNS: canvas };

const THREE = await import('three');
const { buildEnvironment } = await import('../src/game/render/environment.js');
const { getQuality, isAutoQuality, setQuality } = await import('../src/game/render/quality.js');
const { ANTES: COURSES } = await import('./helpers/catalog.js');
const { TORCH_FIRE_Y } = await import('../src/game/render/assets/antorchas.js');
const { THEMES } = await import('../src/game/themes.js');
const { VOLCANIC_SMOKE_COUNT, VOLCANIC_SMOKE_MARGIN, VOLCANIC_SMOKE_MASKED } = await import('../src/game/render/assets/volcanicLake.js');
const { motesCount } = await import('../src/game/render/assets/motas.js');
const { BACK_VOLCANO_MOUTH } = await import('../src/game/render/assets/volcanFondo.js');

const LEVELS = ['low', 'medium', 'high'];
const NAMES = /^(back-volcano|back-volcano-glow|lanterns|lantern-halos|torches|torch-fire|festoon|stars|decor-clouds|decor-mountains|motes-.+)$/;
const courseOf = (id) => COURSES.find((c) => c.theme === id) ?? COURSES.find((c) => c.theme === 'sunset');

function build(id, level, { theme = THEMES[id], seed = 4242, course = courseOf(id), ground = false } = {}) {
  const prev = isAutoQuality() ? null : getQuality();
  setQuality(level);
  try {
    let s = seed, draws = 0;
    const scene = new THREE.Scene();
    const env = buildEnvironment(scene, course, theme, () => (draws++, (s = (s * 16807) % 2147483647) / 2147483647), { plants: false, rocks: ground, ground }); // aquí no se miran (ver entorno-sin-plantas)
    const decor = {}, rest = [], lights = [];
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (NAMES.test(o.name)) {
        assert.ok(!decor[o.name], `${id}: ${o.name} repetido`);
        decor[o.name] = o;
      } else if (o.name !== 'decor-cloud' && o.name !== 'decor-mountain' && (o.isPoints || o.isMesh)) rest.push(o);
      if (o.isPointLight) lights.push(o);
    });
    return { scene, env, decor, rest, lights, draws };
  } finally {
    setQuality(prev);
  }
}

// la construcción normal de cada tema y calidad la comparten los dos tests que solo la leen
const full = new Map();
const shared = (id, level) => {
  const key = `${id}|${level}`;
  if (!full.has(key)) full.set(key, build(id, level, { ground: true }));
  return full.get(key);
};

test('juego: cada tema dibuja justo los elementos de su ficha, en las tres calidades', () => {
  for (const [id, theme] of Object.entries(THEMES)) {
    for (const level of LEVELS) {
      const { decor } = shared(id, level);
      const d = theme.decor ?? {};
      const expected = [];
      if (d.clouds) expected.push('decor-clouds');
      if (d.mountains) expected.push('decor-mountains');
      if (d.stars) expected.push('stars');
      if (d.motes) expected.push(`motes-${d.motes.kind}`);
      if (d.festoon) expected.push('festoon');
      if (d.torches) expected.push('torches', 'torch-fire');
      if (d.snow) expected.push('motes-snow');
      if (d.backVolcano) expected.push('back-volcano', 'back-volcano-glow');
      if (theme.lanterns === 'many') expected.push('lanterns', 'lantern-halos');
      // sunset coloca de 0 a 4 según la semilla: aquí no se exige
      const found = Object.keys(decor).filter((n) => theme.lanterns === 'many' || !n.startsWith('lantern'));
      assert.deepEqual(found.sort(), expected.sort(), `${id} ${level}`);
      if (d.motes) assert.equal(decor[`motes-${d.motes.kind}`].geometry.attributes.position.count, motesCount(d.motes, level));
    }
  }
});

test('juego: cada PointLight de farolillo sigue dentro de su farolillo y con su color', () => {
  for (const id of ['night', 'sunset']) {
    for (const level of LEVELS) {
      const { decor, lights, env } = build(id, level);
      const lamps = lights.filter((l) => l.intensity === 3.2 && l.distance === 6.5);
      const halos = decor['lantern-halos']?.geometry.attributes;
      assert.equal(!!halos, !!lamps.length, `${id} ${level}`);
      if (THEMES[id].lanterns === 'many') assert.equal(lamps.length, 6, `${id} ${level}`);
      const at = new THREE.Vector3();
      lamps.forEach((light, k) => {
        light.getWorldPosition(at);
        assert.ok(Math.hypot(at.x - halos.position.getX(k), at.y - halos.position.getY(k), at.z - halos.position.getZ(k)) < 1e-4);
        const c = [halos.color.getX(k), halos.color.getY(k), halos.color.getZ(k)];
        assert.ok(light.color.toArray().every((v, n) => Math.abs(v - c[n]) < 1e-6), `${id}: color ${k}`);
      });
      env.dispose();
    }
  }
});

/** Distancia de (x, z) al contorno y si está dentro. */
function toPoly(poly, x, z) {
  let d = Infinity, inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    const k = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    d = Math.min(d, Math.hypot(x - ax - (bx - ax) * k, z - az - (bz - az) * k));
  }
  return { d, inside };
}

test('juego: todos los farolillos miran a la pista (el papel queda 0,34 m más cerca que el poste) y no la pisan', () => {
  for (const id of ['night', 'sunset']) {
    for (const course of COURSES.filter((c) => c.theme === id)) {
      for (const level of LEVELS) {
        const { decor, env } = build(id, level, { course });
        const halos = decor['lantern-halos']?.geometry.attributes.position;
        if (halos) {
          const body = decor.lanterns.geometry.attributes, per = body.position.count / halos.count;
          for (let k = 0; k < halos.count; k++) {
            // el pie del poste: el centro de los vértices más bajos de ese farolillo
            let low = Infinity;
            for (let i = k * per; i < (k + 1) * per; i++) low = Math.min(low, body.position.getY(i));
            const foot = new Set();
            for (let i = k * per; i < (k + 1) * per; i++) if (body.position.getY(i) < low + 1e-4) foot.add(`${body.position.getX(i)},${body.position.getZ(i)}`);
            const pts = [...foot].map((s) => s.split(',').map(Number));
            const x = pts.reduce((n, p) => n + p[0], 0) / pts.length, z = pts.reduce((n, p) => n + p[1], 0) / pts.length;
            const post = toPoly(course.outline, x, z), paper = toPoly(course.outline, halos.getX(k), halos.getZ(k));
            assert.ok(!paper.inside && paper.d > 0.5, `${course.name} ${level} #${k}: sobre la pista`);
            assert.ok(Math.abs(post.d - paper.d - 0.34) < 0.01, `${course.name} ${level} #${k}: no mira a la pista (${post.d.toFixed(2)} → ${paper.d.toFixed(2)})`);
          }
        }
        env.dispose();
      }
    }
  }
});

test('juego: gardenNight lleva solo la guirnalda y beachNight ni farolillos ni guirnalda, sin luces', () => {
  for (const level of LEVELS) {
    const garden = build('gardenNight', level), beach = build('beachNight', level);
    assert.ok(garden.decor.festoon && !garden.decor.lanterns && !garden.decor['lantern-halos']);
    assert.equal(garden.lights.length, 0);
    assert.ok(!beach.decor.lanterns && !beach.decor['lantern-halos'] && !beach.decor.festoon);
    assert.equal(beach.lights.length, 0, 'sin farolillos, y las antorchas no llevan luz (F2)');
    garden.env.dispose();
    beach.env.dispose();
  }
});

test('caldera: el humo del lago solo nace sobre lava (lago o canales), con aire hasta la pista', () => {
  const course = courseOf('caldera');
  for (const level of LEVELS) {
    for (const seed of [4242, 1, 7920, 15839]) {
      const { scene, env } = build('caldera', level, { seed });
      const smoke = scene.getObjectByName('volcanic-smoke'), p = smoke.geometry.attributes.position;
      assert.equal(p.count, Math.ceil(VOLCANIC_SMOKE_COUNT[level] * VOLCANIC_SMOKE_MASKED), `${level} s${seed}`);
      let lake = 0;
      for (let i = 0; i < p.count; i++) {
        const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(smoke.matrixWorld);
        const track = toPoly(course.outline, v.x, v.z);
        if (track.inside) {
          const channel = course.lava.some((l) => { const c = toPoly(l.poly, v.x, v.z); return c.inside && c.d >= VOLCANIC_SMOKE_MARGIN - 1e-4; });
          assert.ok(channel, `${level} s${seed}: humo sobre la pista en (${v.x.toFixed(1)}, ${v.z.toFixed(1)})`);
          assert.ok(Math.abs(v.y + 0.09) < 1e-5, 'nace en la lava del canal');
        } else {
          lake++;
          assert.ok(track.d >= VOLCANIC_SMOKE_MARGIN - 1e-4);
          assert.ok(Math.abs(v.y - THEMES.caldera.waterLevel) < 1e-5, 'nace en el lago');
        }
        for (const t of course.tiers) assert.ok(!toPoly(t.poly, v.x, v.z).inside, 'sobre el sendero');
      }
      assert.ok(lake > p.count / 2, 'casi todo sale del lago');
      env.dispose();
    }
  }
});

test('catálogo de pruebas: antorchas solo en La Herradura y El Templo de la Selva, en tierra firme, lejos de la pista y del tee, y sin luces', () => {
  assert.deepEqual(COURSES.filter((c) => THEMES[c.theme].torches).map((c) => c.name).sort(), ['El Templo de la Selva', 'La Herradura']);
  for (const id of ['beachNight', 'jungle']) {
    const course = courseOf(id), theme = THEMES[id], { near, far, gap } = theme.decor.torches;
    let ref = null;
    for (const level of LEVELS) {
      for (const seed of [4242, 1, 7920]) {
        const { decor, env, lights } = build(id, level, { seed });
        const p = decor['torch-fire'].geometry.attributes.position;
        const feet = [...Array(p.count).keys()].map((i) => [p.getX(i), p.getY(i) - TORCH_FIRE_Y, p.getZ(i)]);
        assert.ok(feet.length >= 8, `${id}: ${feet.length} antorchas`);
        if (id === 'beachNight') assert.equal(lights.length, 0);
        feet.forEach(([x, y, z], i) => {
          const track = toPoly(course.outline, x, z), what = `${id} ${level} s${seed} #${i}`;
          assert.ok(Math.abs(y - env.heightAt(x, z)) < 1e-4, `${what}: no toca el suelo`);
          assert.ok(y > theme.waterLevel + 0.25, `${what}: en el agua (${y.toFixed(2)})`);
          if (env.river) assert.ok(env.river.dist(x, z) > env.river.w + 0.5, `${what}: en el río`);
          assert.ok(!track.inside && track.d >= near - 1e-3 && track.d <= far + 1e-3, `${what}: a ${track.d.toFixed(2)} m de la pista`);
          assert.ok(Math.hypot(x - course.tee[0], z - course.tee[1]) > 4.5, `${what}: junto al tee`);
          for (const [a, , b] of feet.slice(0, i)) assert.ok(Math.hypot(a - x, b - z) >= gap * 0.7 - 1e-3, `${what}: pegada a otra`);
        });
        // el río sale del rng: solo con la misma semilla los sitios tienen que coincidir
        if (seed === 4242) {
          ref ??= [...p.array];
          assert.deepEqual([...p.array], ref, `${id} ${level}: mismos sitios en todas las calidades`);
        }
        env.dispose();
      }
    }
  }
});

test('catálogo de pruebas, volcano (El Abismo): la erupción sale del volcán de fondo, no de la pista, y la lava rodea la pista', () => {
  const course = COURSES.find((c) => c.name === 'El Abismo'), theme = THEMES.volcano;
  assert.equal(course.theme, 'volcano');
  for (const level of LEVELS) {
    const { scene, env } = build('volcano', level, { course });
    let clouds = 0;
    for (const t of [1, 8, 20]) {
      env.update(t, 0.016);
      scene.traverse((o) => {
        if (!o.isPoints || !o.geometry.attributes.aState) return;
        clouds++;
        const p = o.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const d = toPoly(course.outline, p.getX(i), p.getZ(i));
          assert.ok(!d.inside && d.d > 8, `${level} t=${t}: ceniza a ${d.d.toFixed(1)} m de la pista`);
        }
      });
    }
    assert.equal(clouds, 3, 'una nube de ceniza en cada instante');
    for (const [x, z] of [[-4.5, 0], [4.5, 0], [0, 15], [0, -19]]) assert.ok(env.heightAt(x, z) < theme.waterLevel - 0.1, `sin lava en (${x}, ${z})`);
    const smoke = scene.getObjectByName('volcanic-smoke').geometry.attributes.position;
    assert.ok(smoke.count > 0, 'el lago echa humo');
    for (let i = 0; i < smoke.count; i++) assert.ok(env.heightAt(smoke.getX(i), smoke.getZ(i)) < theme.waterLevel && !toPoly(course.outline, smoke.getX(i), smoke.getZ(i)).inside);
    env.dispose();
  }
});

test('juego: los farolillos no usan sprites', () => {
  const sprites = (id) => {
    const { scene, env } = build(id, 'high');
    let n = 0;
    scene.traverse((o) => o.isSprite && n++);
    env.dispose();
    return n;
  };
  assert.equal(sprites('night'), 0);
  assert.equal(sprites('gardenNight'), 0);
  assert.equal(sprites('beachNight'), 0);
});

test('rng: nubes, estrellas y motas no cambian el total de tiradas (guirnalda, antorchas y volcán de fondo suman una); el resto del hoyo es idéntico', () => {
  const sig = (objects) => objects.map((o) => {
    const p = o.geometry.attributes.position;
    return `${o.name}:${p.count}:${p.getX(0)}:${p.getY(p.count - 1)}:${o.matrixWorld.elements.join()}`;
  });
  for (const [id, theme] of Object.entries(THEMES)) {
    // los farolillos no se quitan: su luz y su sitio dependen de la ficha
    const decor = theme.decor?.lanterns ? { lanterns: theme.decor.lanterns } : {};
    // el árbol muerto de la mansión tampoco: es el árbol de rebote del hoyo (sin él sale un roble en su sitio)
    if (theme.decor?.deadTree) decor.deadTree = theme.decor.deadTree;
    for (const level of LEVELS) {
      const full = shared(id, level), bare = build(id, level, { theme: { ...theme, decor }, ground: true });
      // las montañas de jungle y glacier ocupan las 96 de antes (no cuentan); las de los temas sin fondo gastan una
      const mountainDraw = theme.decor?.mountains && !theme.mountains ? 1 : 0;
      assert.equal(full.draws - bare.draws, ['festoon', 'torches', 'backVolcano'].filter((k) => theme.decor?.[k]).length + mountainDraw, `${id} ${level}`);
      assert.deepEqual(sig(full.rest), sig(bare.rest), `${id} ${level}`);
      bare.env.dispose();
    }
  }
});

test('la nieve que cae sigue en snow y glacier: baja, la mueve el sombreador y no quedan los copos de antes', () => {
  for (const id of ['snow', 'glacier']) {
    for (const level of LEVELS) {
      const { decor, rest, env } = build(id, level);
      const snow = decor['motes-snow'], { position, aMove } = snow.geometry.attributes;
      assert.equal(position.count, motesCount(THEMES[id].decor.snow, level));
      assert.ok([...Array(aMove.count).keys()].every((i) => aMove.getY(i) < 0), 'baja');
      assert.equal(rest.filter((o) => o.isPoints && o.geometry.attributes.position.count === 600 && o !== snow).length, 0);
      const before = position.array.slice();
      env.update(3, 0.1);
      assert.deepEqual(position.array, before);
      assert.ok(Math.abs(snow.material.uniforms.uTime.value - 3) < 1e-6);
      env.dispose();
    }
  }
});

test('volcán de fondo en el juego: en su sitio, con su luz sobre la boca y la ceniza naciendo dentro', () => {
  const course = COURSES.find((c) => c.name === 'El Abismo');
  for (const level of LEVELS) {
    const { scene, env, decor, lights } = build('volcano', level, { course });
    const at = new THREE.Vector3().setFromMatrixPosition(decor['back-volcano'].matrixWorld);
    assert.ok(Math.abs(at.y - env.heightAt(at.x, at.z) + 3) < 1e-4, 'hundido 3 m');
    assert.ok(toPoly(course.outline, at.x, at.z).d > 20);
    const light = lights.find((l) => l.intensity === 30 && l.distance === 45);
    assert.ok(light && Math.hypot(light.position.x - at.x, light.position.z - at.z) < 1e-4);
    assert.ok(Math.abs(light.position.y - at.y - BACK_VOLCANO_MOUTH.light) < 1e-4);
    env.update(6, 0.016);
    let ash = null;
    scene.traverse((o) => o.isPoints && o.geometry.attributes.aState && (ash = o.geometry.attributes.position));
    let low = Infinity, i0 = 0;
    for (let i = 0; i < ash.count; i++) if (ash.getY(i) < low) (low = ash.getY(i)), (i0 = i);
    assert.ok(low > at.y + BACK_VOLCANO_MOUTH.y - 0.5 && low < at.y + 17, `nace a ${(low - at.y).toFixed(1)} m de la base`);
    assert.ok(Math.hypot(ash.getX(i0) - at.x, ash.getZ(i0) - at.z) < 4, 'sobre la boca');
    env.dispose();
  }
});

test('juego: update mueve el tiempo de los elementos y dispose los saca de la escena y los libera una vez', () => {
  for (const id of ['gardenNight', 'caldera', 'neon', 'autumn']) {
    const { scene, env, decor } = build(id, 'low');
    env.update(12.5, 0.016);
    const freed = [];
    for (const [name, o] of Object.entries(decor)) {
      if (o.material?.uniforms?.uTime) assert.ok(Math.abs(o.material.uniforms.uTime.value - 12.5) < 1e-6, `${id} ${name}`);
      // las nubes son un grupo: basta con mirar la primera
      (o.geometry ?? o.children[0].geometry).addEventListener('dispose', () => freed.push(name));
    }
    env.dispose();
    env.dispose(); // repetirlo no hace nada
    assert.deepEqual(freed.sort(), Object.keys(decor).sort(), id);
    scene.traverse((o) => assert.ok(!NAMES.test(o.name), `${id}: ${o.name} sigue en la escena`));
  }
});
