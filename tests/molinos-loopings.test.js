import { test } from 'node:test';
import assert from 'node:assert/strict';

// Molinos y loopings nuevos (laboratorio, 2026-12-01): solo aspecto. La física, las paredes y las luces (F2) no cambian.
const ctx2d = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx2d()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx2d(), addEventListener() {} }) };

const THREE = await import('three');
const { MILL_BUDGET, MILL_CALLS, MILL_DOOR_H, MILL_KINDS, MILL_W, makeWindmill, millStyleOf } = await import('../src/game/render/assets/molinos.js');
const { LOOP_BED_LIFT, LOOP_BUDGET, LOOP_CALLS, LOOP_KINDS, loopStyleOf, makeLoop } = await import('../src/game/render/assets/loopings.js');
const { attractionStyle } = await import('../src/game/render/attractions.js');
const { BALL_R, LOOP_LANE_HALF, LOOP_PAD, loopTable, windmillBlocks } = await import('../src/game/physics.js');
const { loopPoint } = await import('../src/game/render/terrain.js');
const { COURSES } = await import('./helpers/catalog.js');
// el laboratorio enseña solo hoyos en juego: los temas de los retirados se quedan sin maqueta
const { COURSES: LIVE } = await import('../src/game/courses.js');
const { THEMES } = await import('../src/game/themes.js');
const { qualityPreset } = await import('../src/game/render/quality.js');
const { getAsset, seededRng } = await import('../src/lab/assetRegistry.js');
const old = await import('../src/lab/assets/atraccionesPatch.js');
await import('../src/lab/assets/atraccionesEjemplos.js');

const LEVELS = ['low', 'medium', 'high'];
const SEEDS = Array.from({ length: 30 }, (_, i) => 1 + i * 7919);
const ALL = COURSES;
const WITH_MILLS = ALL.filter((c) => c.windmills?.length);
const WITH_LOOPS = ALL.filter((c) => c.loops?.length);
// opciones del looping del hoyo 15, como en course.js
const loopOpts = (theme) => (theme.cyberCity ? { outReach: 0.15, plainPlate: true } : {});

const triCount = (g) => (g.index?.count ?? g.attributes.position.count) / 3;
function cost(root) {
  const c = { tris: 0, calls: 0 };
  root.traverse((o) => {
    if (o.isMesh) c.tris += triCount(o.geometry);
    if (o.isMesh || o.isLine || o.isPoints) c.calls++;
  });
  return c;
}
const lightsOf = (root) => {
  const out = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isPointLight) return;
    const p = o.getWorldPosition(new THREE.Vector3());
    out.push({ color: o.color.getHex(), intensity: o.intensity, distance: o.distance, decay: o.decay, p: [p.x, p.y, p.z].map((v) => +v.toFixed(6)) });
  });
  return out;
};
/** Finita, sin caras degeneradas y con las normales del lado de cada cara. */
function checkSurface(mesh, what) {
  const { position: p, normal } = mesh.geometry.attributes;
  for (const [k, at] of Object.entries(mesh.geometry.attributes)) assert.ok(at.array.every(Number.isFinite), `${what}: ${k}`);
  assert.equal(mesh.geometry.index, null, `${what}: sin índice`);
  for (let i = 0; i < p.count; i += 3) {
    const v = (k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)];
    const [a, b, c] = [v(0), v(1), v(2)];
    const u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]);
    const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    assert.ok(Math.hypot(...f) > 1e-9, `${what}: cara degenerada ${i / 3}`);
    const s = [0, 1, 2].reduce((t, k) => t + f[0] * normal.getX(i + k) + f[1] * normal.getY(i + k) + f[2] * normal.getZ(i + k), 0);
    assert.ok(s > 0, `${what}: normal del revés ${i / 3}`);
  }
}
const meshes = (root) => {
  const out = [];
  root.traverse((o) => o.isMesh && out.push(o));
  return out;
};
const posOf = (root) => meshes(root).map((m) => Array.from(m.geometry.attributes.position.array));
const millOf = (course, wm, level) => {
  const theme = THEMES[course.theme];
  return makeWindmill(wm, attractionStyle(theme), { level, decor: millStyleOf(theme), lift: 0 });
};
const loopOf = (course, l, index, level) => {
  const theme = THEMES[course.theme];
  return makeLoop(l, attractionStyle(theme), { level, decor: loopStyleOf(theme), index, ...loopOpts(theme) });
};
const FAR_BALL = { x: 99, z: 99 };

// ---------- fichas ----------
test('fichas: los temas con molinos o loopings llevan su ficha, del tipo que toca', () => {
  for (const course of WITH_MILLS) {
    const s = THEMES[course.theme].decor?.mill;
    assert.ok(s && MILL_KINDS.includes(s.kind), `${course.theme}: mill`);
    for (const k of ['base', 'body', 'bodyAlt', 'trim', 'roof', 'roofAlt', 'window', 'arm', 'sail', 'sailAlt', 'glow']) assert.ok(Number.isFinite(s[k]), `${course.theme}: mill.${k}`);
  }
  for (const course of WITH_LOOPS) {
    const theme = THEMES[course.theme], s = theme.decor?.loop;
    assert.ok(s && LOOP_KINDS.includes(s.kind), `${course.theme}: loop`);
    for (const k of ['bed', 'line', 'curb', 'hull', 'rail', 'frame', 'plate', 'lip', 'glow']) assert.ok(Number.isFinite(s[k]), `${course.theme}: loop.${k}`);
    // los acentos del looping van con el color de su luz (F2)
    if (attractionStyle(theme).kind !== 'day') assert.deepEqual(s.colors, attractionStyle(theme).colors, course.theme);
  }
  // un tema sin ficha usa la de su estilo de atracciones
  const { decor, ...loose } = THEMES.sunset;
  assert.ok(decor && MILL_KINDS.includes(millStyleOf(loose).kind) && LOOP_KINDS.includes(loopStyleOf(loose).kind));
});

// ---------- antes ----------
test('antes: la copia de atraccionesPatch.js es lo que hace hoy attractions.js (mallas, triángulos y luces)', async () => {
  const live = await import('../src/game/render/attractions.js');
  for (const course of [...WITH_MILLS, ...WITH_LOOPS]) {
    const style = attractionStyle(THEMES[course.theme]);
    for (const wm of course.windmills ?? []) {
      const scene = new THREE.Group();
      live.buildWindmill(scene, wm, style, 0);
      const copy = old.oldWindmill(wm, style, 0);
      assert.deepEqual(cost(copy.group), cost(scene), course.name);
      assert.deepEqual(lightsOf(copy.group), lightsOf(scene), course.name);
    }
    (course.loops ?? []).forEach((l, i) => {
      const scene = new THREE.Group(), opts = loopOpts(THEMES[course.theme]);
      live.buildLoop(scene, l, style, i, opts);
      const copy = old.oldLoop(l, style, i, opts);
      assert.deepEqual(cost(copy.group), cost(scene), course.name);
      assert.deepEqual(lightsOf(copy.group), lightsOf(scene), course.name);
    });
  }
});

// ---------- molinos ----------
test('molinos: 2 llamadas, presupuesto, superficie correcta, iguales cada vez y la misma luz que antes', () => {
  for (const course of WITH_MILLS) {
    const style = attractionStyle(THEMES[course.theme]);
    for (const wm of course.windmills) {
      for (const level of LEVELS) {
        const m = millOf(course, wm, level), what = `${course.name} ${level}`;
        const c = cost(m.group);
        assert.equal(c.calls, MILL_CALLS, what);
        assert.ok(c.tris <= MILL_BUDGET[level], `${what}: ${c.tris}`);
        for (const mesh of meshes(m.group)) checkSurface(mesh, what);
        assert.deepEqual(posOf(m.group), posOf(millOf(course, wm, level).group), `${what}: determinista`);
        assert.deepEqual(lightsOf(m.group), lightsOf(old.oldWindmill(wm, style, 0).group), `${what}: luz`);
        assert.deepEqual([m.group.position.x, m.group.position.z], [wm.x, wm.z]);
        // dos materiales propios, transparentes como los de antes
        assert.equal(new Set(meshes(m.group).map((o) => o.material)).size, 2, what);
        for (const o of meshes(m.group)) assert.ok(o.material.transparent && o.castShadow, what);
      }
    }
  }
});

test('molinos: la puerta mide lo que choca (paredes de dentro a ±(w/2 - WALL_HALF)) y nada la estrecha', () => {
  for (const course of WITH_MILLS) {
    for (const wm of course.windmills) {
      for (const level of LEVELS) {
        const m = millOf(course, wm, level), door = wm.w / 2 - 0.15, what = `${course.name} ${level}`;
        m.group.updateMatrixWorld(true);
        for (const mesh of meshes(m.group)) {
          const p = mesh.geometry.attributes.position, v = new THREE.Vector3();
          for (let i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
            if (v.y >= MILL_DOOR_H - 1e-6 || mesh === m.hub) continue;
            // por debajo del dintel: nada dentro del paso ni fuera del grueso de las paredes del molino
            const x = v.x - wm.x, z = (v.z - wm.z) * wm.face;
            assert.ok(Math.abs(x) >= door - 1e-6, `${what}: algo dentro de la puerta (x ${x.toFixed(3)})`);
            assert.ok(Math.abs(x) <= MILL_W / 2 + 0.06 && z <= 0.15 + 1e-6 && z >= -wm.depth - 0.15 - 1e-6, `${what}: fuera de las paredes (${x.toFixed(2)}, ${z.toFixed(2)})`);
          }
        }
        // las caras del paso están justo en las paredes de choque, a la altura de la bola y en todo el fondo
        const body = m.body, side = body.material.side, ray = new THREE.Raycaster();
        body.material.side = THREE.DoubleSide;
        for (let k = 1; k < 8; k++) {
          const z = wm.z - wm.face * (wm.depth * k) / 8;
          for (const dir of [1, -1]) {
            ray.set(new THREE.Vector3(wm.x, 0.13, z), new THREE.Vector3(dir, 0, 0));
            const hit = ray.intersectObject(body, false)[0];
            assert.ok(hit && Math.abs(hit.distance - door) < 1e-4, `${what}: pared del paso a ${hit?.distance}`);
          }
        }
        body.material.side = side;
      }
    }
  }
});

test('molinos: las aspas giran como en la física y tapan la puerta cuando la física la cierra', () => {
  for (const course of WITH_MILLS) {
    for (const wm of course.windmills) {
      const m = millOf(course, wm, 'medium');
      const ray = new THREE.Raycaster(), door = wm.w / 2 - 0.15;
      let closed = 0;
      for (let i = 0; i < 400; i++) {
        const t = i * 0.031;
        m.update(t, FAR_BALL, null);
        assert.equal(m.hub.rotation.z, wm.speed * t + (wm.phase ?? 0));
        // si la física cierra la puerta, algún rayo hacia la puerta, a media altura, da en un aspa
        if (!windmillBlocks(wm, t)) continue;
        closed++;
        m.group.updateMatrixWorld(true);
        const side = m.hub.material.side;
        m.hub.material.side = THREE.DoubleSide;
        let any = false;
        for (let dx = -door; dx <= door + 1e-9; dx += door / 6) {
          ray.set(new THREE.Vector3(wm.x + dx, 0.45, wm.gateZ + wm.face * 2), new THREE.Vector3(0, 0, -wm.face));
          any ||= ray.intersectObject(m.hub, false).length > 0;
        }
        m.hub.material.side = side;
        assert.ok(any, `${course.name} t=${t}: la puerta está cerrada y no se ve aspa`);
      }
      assert.ok(closed > 10, `${course.name}: probado con la puerta cerrada`);
    }
  }
});

test('molinos: con la bola dentro se transparentan (y su luz baja) y luego vuelven', () => {
  for (const course of WITH_MILLS) {
    const wm = course.windmills[0], m = millOf(course, wm, 'low');
    const inside = { x: wm.x, z: wm.z - wm.face * wm.depth * 0.5 };
    for (let i = 0; i < 60; i++) m.update(0, inside, null);
    for (const o of meshes(m.group)) assert.ok(o.material.opacity < 0.11 && !o.material.depthWrite, course.name);
    if (m.light) assert.ok(m.light.intensity < 0.3);
    for (let i = 0; i < 60; i++) m.update(0, FAR_BALL, new THREE.Vector3(wm.x, 40, wm.z));
    for (const o of meshes(m.group)) assert.ok(o.material.opacity > 0.99 && o.material.depthWrite, course.name);
  }
});

// ---------- loopings ----------
test('loopings: 2 llamadas, presupuesto, superficie correcta, iguales cada vez y la misma luz que antes', () => {
  for (const course of WITH_LOOPS) {
    const theme = THEMES[course.theme], style = attractionStyle(theme);
    course.loops.forEach((l, i) => {
      for (const level of LEVELS) {
        const lp = loopOf(course, l, i, level), what = `${course.name} #${i} ${level}`;
        const c = cost(lp.group);
        assert.equal(c.calls, LOOP_CALLS, what);
        assert.ok(c.tris <= LOOP_BUDGET[level], `${what}: ${c.tris}`);
        checkSurface(lp.main, what);
        assert.deepEqual(posOf(lp.group), posOf(loopOf(course, l, i, level).group), `${what}: determinista`);
        assert.deepEqual(lightsOf(lp.group), lightsOf(old.oldLoop(l, style, i, loopOpts(theme)).group), `${what}: luz`);
      }
    });
  }
});

test('loopings: el carril está donde va la bola (suelo y bordillos en su sitio) en todo el recorrido', () => {
  const ray = new THREE.Raycaster();
  for (const course of WITH_LOOPS) {
    course.loops.forEach((l, i) => {
      for (const level of LEVELS) {
        const lp = loopOf(course, l, i, level), main = lp.main, what = `${course.name} #${i} ${level}`;
        main.material.side = THREE.DoubleSide;
        main.updateMatrixWorld(true);
        const S = loopTable(l).length;
        for (let k = 0; k <= 40; k++) {
          // en la vuelta, de 45° a 315°: abajo se cruzan las dos mitades del carril y los tramos rectos
          const s = LOOP_PAD + l.radius * Math.PI * 2 * (0.125 + (0.75 * k) / 40);
          const q = loopPoint(l, s, 0), n = new THREE.Vector3(q.dx * q.nAlong, q.nY, q.dz * q.nAlong);
          const c = new THREE.Vector3(q.x, q.y, q.z);
          // suelo: desde 20 cm por dentro de la vuelta hacia el carril
          ray.set(c.clone().addScaledVector(n, 0.2), n.clone().negate());
          const bed = ray.intersectObject(main, false)[0];
          assert.ok(bed && Math.abs(bed.distance - (0.2 - LOOP_BED_LIFT)) < 0.004, `${what} s=${s.toFixed(2)}: suelo a ${bed?.distance}`);
          // bordillos: por dentro, a media altura del bordillo, a LOOP_LANE_HALF - 4,5 cm del centro
          const t = new THREE.Vector3(...[0, 1, 2].map((j) => loopPoint(l, Math.min(S, s + 0.01), 0)[['x', 'y', 'z'][j]] - loopPoint(l, Math.max(0, s - 0.01), 0)[['x', 'y', 'z'][j]])).normalize();
          const side = new THREE.Vector3().crossVectors(t, n).normalize();
          for (const sgn of [1, -1]) {
            ray.set(c.clone().addScaledVector(n, 0.04), side.clone().multiplyScalar(sgn));
            const curb = ray.intersectObject(main, false)[0];
            assert.ok(curb && Math.abs(curb.distance - (LOOP_LANE_HALF - 0.045)) < 0.004, `${what} s=${s.toFixed(2)}: bordillo a ${curb?.distance}`);
            // y por fuera, el casco acaba donde la pared de choque (LOOP_LANE_HALF)
            ray.set(c.clone().addScaledVector(n, 0.03).addScaledVector(side, sgn * 0.6), side.clone().multiplyScalar(-sgn));
            const hull = ray.intersectObject(main, false)[0];
            assert.ok(hull && Math.abs(hull.distance - (0.6 - LOOP_LANE_HALF)) < 0.004, `${what} s=${s.toFixed(2)}: casco a ${hull?.distance}`);
          }
        }
      }
    });
  }
});

test('loopings: nada entra en el hueco por el que pasa la bola, en todo el carril (bocas y tramos rectos incluidos)', () => {
  const ray = new THREE.Raycaster();
  ray.far = 2 * BALL_R + 0.03;
  for (const course of WITH_LOOPS) {
    course.loops.forEach((l, i) => {
      for (const level of LEVELS) {
        const lp = loopOf(course, l, i, level), main = lp.main, what = `${course.name} #${i} ${level}`;
        main.material.side = THREE.DoubleSide;
        main.updateMatrixWorld(true);
        const S = loopTable(l).length;
        for (let k = 0; k <= 200; k++) {
          const s = (S * k) / 200, q = loopPoint(l, s, 0), n = new THREE.Vector3(q.dx * q.nAlong, q.nY, q.dz * q.nAlong);
          const a = loopPoint(l, Math.min(S, s + 0.01), 0), b = loopPoint(l, Math.max(0, s - 0.01), 0);
          const t = new THREE.Vector3(a.x - b.x, a.y - b.y, a.z - b.z).normalize(), side = new THREE.Vector3().crossVectors(t, n).normalize();
          // en las bocas la placa (1,6 cm) y el labio (2,4 cm) tapan el carril, como antes: se mira por encima
          const from = s < 0.3 || s > S - 0.3 ? 0.03 : LOOP_BED_LIFT + 0.004;
          for (const u of [-0.15, 0, 0.15]) {
            ray.set(new THREE.Vector3(q.x, q.y, q.z).addScaledVector(n, from).addScaledVector(side, u), n);
            const hit = ray.intersectObject(main, false)[0];
            assert.ok(!hit, `${what} s=${s.toFixed(2)} u=${u}: algo a ${hit?.distance.toFixed(3)} m sobre el carril`);
          }
        }
      }
    });
  }
});

test('loopings: cheurones animados como antes; el del hoyo 15 se transparenta cuando tapa la bola', () => {
  for (const course of WITH_LOOPS) {
    const theme = THEMES[course.theme];
    course.loops.forEach((l, i) => {
      const lp = loopOf(course, l, i, 'low');
      lp.update(2.5, FAR_BALL, null);
      assert.ok(Math.abs(lp.chevrons.material.map.offset.y + 2.5 * 1.6) < 1e-9);
      if (!theme.cyberCity) return;
      let blocked = true;
      const faded = makeLoop(l, attractionStyle(theme), { level: 'low', decor: loopStyleOf(theme), index: i, ...loopOpts(theme), blocks: () => blocked });
      const cam = new THREE.Vector3(0, 3, 6), ball = { x: 0, y: 0.13, z: 0 };
      for (let k = 0; k < 60; k++) faded.update(0, ball, cam);
      for (const o of meshes(faded.group)) assert.ok(o.material.opacity < 0.11 && !o.material.depthWrite);
      assert.ok(faded.light.intensity < 0.4);
      blocked = false;
      for (let k = 0; k < 60; k++) faded.update(0, ball, cam);
      for (const o of meshes(faded.group)) assert.ok(o.material.opacity > 0.75);
    });
  }
});

// ---------- coste por hoyo ----------
test('cada hoyo con molinos o loopings gasta muchas menos llamadas que antes; los loopings, también menos triángulos', () => {
  for (const course of [...new Set([...WITH_MILLS, ...WITH_LOOPS])]) {
    const theme = THEMES[course.theme], style = attractionStyle(theme);
    const sum = (parts) => parts.map(cost).reduce((a, c) => ({ tris: a.tris + c.tris, calls: a.calls + c.calls }), { tris: 0, calls: 0 });
    const beforeLoops = sum((course.loops ?? []).map((l, i) => old.oldLoop(l, style, i, loopOpts(theme)).group));
    const beforeMills = sum((course.windmills ?? []).map((wm) => old.oldWindmill(wm, style, 0).group));
    for (const level of LEVELS) {
      const loops = sum((course.loops ?? []).map((l, i) => loopOf(course, l, i, level).group));
      const mills = sum((course.windmills ?? []).map((wm) => millOf(course, wm, level).group));
      assert.ok(loops.calls + mills.calls <= (beforeLoops.calls + beforeMills.calls) / 4, `${course.name} ${level}: llamadas`);
      if (course.loops?.length) assert.ok(loops.tris < beforeLoops.tris, `${course.name} ${level}: ${loops.tris} >= ${beforeLoops.tris}`);
    }
  }
});

// ---------- laboratorio ----------
test('laboratorio: molino y looping salen en los temas que los tienen, con antes y después, sin tiradas de rng', () => {
  for (const id of ['attraction-mill', 'attraction-loop']) {
    const asset = getAsset(id), key = id === 'attraction-mill' ? 'windmills' : 'loops';
    for (const [themeId, sceneTheme] of Object.entries(THEMES)) {
      const has = LIVE.some((c) => c.theme === themeId && c[key]?.length);
      for (const level of LEVELS) {
        const preset = { level, ...qualityPreset(level), sceneTheme };
        for (const make of [asset.makeOld, asset.makeNew]) {
          const side = make(seededRng(1), preset);
          // el «después» del molino también sale en neon y neonPink (con el molino de Cyberpunk2078); el «antes» solo donde hay molino
          const want = make === asset.makeNew && id === 'attraction-mill' ? has || !!sceneTheme.neon : has;
          assert.equal(!!side, want, `${id} ${themeId} ${level}`);
          if (!side) continue;
          side.userData.wall.update(1.5, 0.016);
          assert.ok(cost(side.userData.lab.measure).tris > 0);
        }
      }
      if (!has) continue;
      // 30 semillas: el mismo resultado y ninguna tirada
      const preset = { level: 'medium', ...qualityPreset('medium'), sceneTheme };
      const ref = posOf(asset.makeNew(seededRng(SEEDS[0]), preset).userData.lab.measure);
      for (const seed of SEEDS) {
        let calls = 0;
        const base = seededRng(seed), rng = () => (calls++, base());
        assert.deepEqual(posOf(asset.makeNew(rng, preset).userData.lab.measure), ref, `${id} ${themeId} semilla ${seed}`);
        assert.equal(calls, 0, `${id}: tiradas de rng`);
      }
    }
  }
});

test('laboratorio: el looping oculta el disco de césped (noPad) para que no tape el carril', () => {
  const asset = getAsset('attraction-loop');
  let vistos = 0;
  for (const [themeId, sceneTheme] of Object.entries(THEMES)) {
    if (!LIVE.some((c) => c.theme === themeId && c.loops?.length)) continue;
    for (const level of LEVELS) {
      const preset = { level, ...qualityPreset(level), sceneTheme };
      for (const make of [asset.makeOld, asset.makeNew]) {
        const side = make(seededRng(1), preset);
        assert.ok(side, `attraction-loop ${themeId} ${level}`);
        assert.equal(side.userData.lab.noPad, true, `noPad attraction-loop ${themeId} ${level}`);
        vistos++;
      }
    }
  }
  assert.ok(vistos > 0);
});
