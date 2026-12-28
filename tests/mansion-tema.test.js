// Tema de La Mansión Encantada: ficha, obstáculos, portal de espejo, rampa de puente, muros con pletina y ambiente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };

const { buildCourse } = await import('../src/game/render/course.js');
const { THEMES } = await import('../src/game/themes.js');
const { BALL_R, WALL_HALF } = await import('../src/game/physics.js');
const { bumperTop, makeBumper, makeMover, makeSpinner, moverTop, obstacleBudget } = await import('../src/game/render/assets/obstaculos.js');
const { MIRROR_BUDGET, MIRROR_CALLS, MIRROR_FRAME, buildMirrorPortal, mirrorBlocks, mirrorFrameGeometry } = await import('../src/game/render/assets/portalEspejo.js');
const { RAMP_CALLS, RAMP_FICHAS, RAMP_TRIS, makeRamp, rampStyleOf } = await import('../src/game/render/assets/rampas.js');
const { runeTextureData, runeWallGeometry } = await import('../src/game/render/assets/runeWalls.js');
const { makePit, pitStyleOf } = await import('../src/game/render/assets/huecos.js');

const T = THEMES.mansion, OB = T.decor.obstacles, LEVELS = ['low', 'medium', 'high'];
const HOLE = {
  name: 'prueba mansión', theme: 'mansion', par: 3, tee: [0, 6], cup: [0, -6],
  outline: [[-5, 8], [5, 8], [5, -8], [-5, -8]], walls: [], bumpers: [{ x: -2, z: 4, r: 0.38 }, { x: 2, z: 4, r: 0.38 }],
  sand: [{ x: 3, z: -4, w: 1.6, d: 1.6 }], spinners: [{ x: 0, z: 1, len: 2.6, speed: 1 }],
  movers: [{ x: 0, z: -2, w: 0.6, d: 0.6, axis: 'x', range: 0.6, speed: 1 }, { x: 0, z: -3.5, w: 0.5, d: 1.8, axis: 'z', range: 0.3, speed: 1 }],
  ramps: [{ x: -3, z: 2, w: 2, d: 1.6, dir: [0, -1], h: 0.32, lift: 0.42 }], pits: [{ poly: [[-4, 1], [-2, 1], [-2, -1.5], [-4, -1.5]] }],
  portals: [{ a: [3.5, 0], b: [-3, -6], r: 0.55, face: [1, 0] }],
};
const meshes = (root) => {
  const out = [];
  root.traverse((o) => o.isMesh && out.push(o));
  return out;
};
const named = (root, name) => {
  const out = [];
  root.traverse((o) => o.name === name && out.push(o));
  return out;
};
const tris = (m) => (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3;

test('ficha: noche de luna para fuera y dentro, con bruma, sin antorchas', () => {
  assert.equal(T.sound, 'mansion');
  assert.ok(T.sunIntensity < 2, 'resplandor de noche');
  assert.ok(!('indoor' in T) && !('torches' in T));
  assert.ok(T.fogFollow && T.fogNear >= 12 && T.mistSea.y < -1);
  for (const k of ['obstacles', 'cupRim', 'motes', 'walls', 'boost', 'pit', 'bunker', 'ramp', 'portal', 'stars']) assert.ok(T.decor[k], k);
  assert.equal(T.decor.motes.count, T.floaters.count);
});

test('hoyo: se monta entero en el tema, con sus piezas', () => {
  const scene = new THREE.Scene();
  const view = buildCourse(scene, HOLE, T);
  assert.equal(named(scene, 'mirror-portal').length, 2);
  assert.equal(named(scene, 'arch-portal').length, 0);
  assert.equal(named(scene, 'rune-walls').length, 1);
  assert.deepEqual(['obstacle-bumper', 'obstacle-spinner', 'obstacle-mover', 'ramp', 'bunker'].map((n) => named(scene, n).filter((o) => o.isMesh).length), [2, 1, 2, 1, 1]);
  for (let k = 0; k < 5; k++) view.update(k / 60, new THREE.Vector3(0, 3, 9), new THREE.Vector3(0, 0, 6), new THREE.Vector3(), false);
  view.dispose();
});

test('fantasma: llena la planta a la altura de la bola, cabe en el presupuesto y no pasa del tope', () => {
  for (const [w, d, axis] of [[0.6, 0.6, 'x'], [0.5, 0.7, 'z'], [1.8, 0.5, 'x'], [0.5, 2.4, 'z'], [0.9, 0.6, 'x']]) {
    const mesh = makeMover({ w, d, style: OB, axis }).children[0], what = `${w}x${d}`;
    assert.ok(tris(mesh) <= obstacleBudget(OB, 'mover').low, `${what}: ${tris(mesh)}`);
    mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox;
    assert.ok(max.y <= moverTop(OB) && max.y >= 0.9 && Math.abs(min.y) < 1e-6, what);
    assert.ok(max.x - w / 2 < 0.012 && max.z - d / 2 < 0.012 && max.x >= w / 2 - 1e-6 && max.z >= d / 2 - 1e-6, what);
    // rayos desde fuera, a la altura del centro de la bola: la sábana está donde choca
    mesh.updateMatrixWorld(true);
    for (const [ox, oz, dx, dz, half] of [[2, 0.01, -1, 0, w / 2], [-2, 0.01, 1, 0, w / 2], [0.01, 2, 0, -1, d / 2], [0.01, -2, 0, 1, d / 2]]) {
      const hit = new THREE.Raycaster(new THREE.Vector3(ox, BALL_R, oz), new THREE.Vector3(dx, 0, dz)).intersectObject(mesh)[0];
      assert.ok(hit && Math.abs(2 - hit.distance - half) < 0.04, `${what}: lado ${dx},${dz}`);
    }
  }
});

test('fantasma: la cara mira a los lados que no son los de su recorrido', () => {
  const dark = (axis) => {
    const g = makeMover({ w: 0.6, d: 0.6, style: OB, axis }).children[0].geometry.attributes, at = [];
    for (let i = 0; i < g.color.count; i++) if (g.color.getX(i) < 0.02 && g.position.getY(i) > 0.1) at.push([Math.abs(g.position.getX(i)), Math.abs(g.position.getZ(i))]);
    return at;
  };
  // (la sombra de debajo de la sábana también es oscura, pero no pasa de 9 cm de alto)
  assert.ok(dark('x').length > 0 && dark('x').every(([x, z]) => z > x));
  assert.ok(dark('z').length > 0 && dark('z').every(([x, z]) => x > z));
});

test('lápidas y cruces: el bordillo es redondo y del radio de choque; lo de arriba cabe en su alto', () => {
  for (const level of LEVELS) {
    for (const index of [0, 1, 2, 3]) {
      const r = 0.38, mesh = makeBumper({ r, level, style: OB, index }).children[0];
      assert.ok(tris(mesh) <= obstacleBudget(OB, 'bumper')[level]);
      mesh.geometry.computeBoundingBox();
      assert.ok(mesh.geometry.boundingBox.max.y <= bumperTop(OB, r) + 0.02 && mesh.geometry.boundingBox.max.y > 0.65);
      mesh.updateMatrixWorld(true);
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2 + 0.01, dir = new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a));
        const hit = new THREE.Raycaster(new THREE.Vector3(Math.cos(a) * 2, BALL_R, Math.sin(a) * 2), dir).intersectObject(mesh)[0];
        assert.ok(hit && Math.abs(2 - hit.distance - r) < 0.03, `${level} #${index}: ${a.toFixed(2)}`);
      }
    }
  }
  const shape = (index) => makeBumper({ r: 0.38, level: 'low', style: OB, index }).children[0].geometry.attributes.position.count;
  assert.notEqual(shape(0), shape(1), 'alternan');
});

test('lámpara caída: ocupa todo el largo y el grueso de choque, con velas que brillan por sí mismas', () => {
  for (const level of LEVELS) {
    for (const len of [1.2, 2.6, 3.4]) {
      const mesh = makeSpinner({ len, level, style: OB }).children[0], g = mesh.geometry;
      assert.ok(tris(mesh) <= obstacleBudget(OB, 'spinner')[level], `${level} ${len}: ${tris(mesh)}`);
      g.computeBoundingBox();
      assert.ok(Math.abs(g.boundingBox.max.x - len / 2) < 1e-6 && Math.abs(g.boundingBox.min.x + len / 2) < 1e-6);
      mesh.updateMatrixWorld(true);
      for (const x of [-len / 2 + 0.02, -len / 3, len / 3, len / 2 - 0.02]) {
        const hit = new THREE.Raycaster(new THREE.Vector3(x, BALL_R, 1), new THREE.Vector3(0, 0, -1)).intersectObject(mesh)[0];
        assert.ok(hit && Math.abs(1 - hit.distance - WALL_HALF) < 0.012, `${level} ${len} x=${x}`);
      }
      assert.ok(Math.max(...g.attributes.aGlow.array) >= 1, 'llamas');
    }
  }
});

test('espejo: en pie, mirando a face, con marco propio, 3 llamadas y 1 luz', () => {
  for (const level of LEVELS) {
    for (const end of ['a', 'b']) {
      const style = T.decor.portal[end], p = buildMirrorPortal(new THREE.Scene(), { at: [1, -14], y: 2.4, w: 1.36, h: 2, face: [1, 0], style, level, ghost: end === 'b' });
      let lights = 0;
      p.group.traverse((o) => (lights += !!o.isLight));
      assert.deepEqual([meshes(p.group).length, lights], [MIRROR_CALLS, 1]);
      assert.deepEqual(p.group.position.toArray(), [1, 2.4, -14]);
      assert.ok(new THREE.Vector3(0, 0, 1).applyQuaternion(p.group.quaternion).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-9);
      const glass = named(p.group, 'mirror-glass')[0];
      assert.equal(glass.material.defines.RICH, level === 'low' ? undefined : 1);
      // el cristal llega al suelo y ocupa el hueco
      glass.geometry.computeBoundingBox();
      const { min, max } = glass.geometry.boundingBox;
      assert.ok(Math.abs(min.y) < 1e-6 && max.x >= 0.68 && max.x < 0.7 && max.y >= 2 && max.y < 2.02);
      p.setOpen(0);
      assert.equal(glass.visible, false);
      p.setOpen(1);
      assert.equal(glass.visible, true);
    }
  }
});

test('marco: superficie correcta, deja libre el hueco y cabe en el presupuesto', () => {
  for (const level of LEVELS) {
    const g = mirrorFrameGeometry(1.36, 2, T.decor.portal.a, level), { position: p, normal: n } = g.attributes;
    assert.ok(p.count / 3 <= MIRROR_BUDGET[level], `${level}: ${p.count / 3}`);
    const [a, b, c, m] = [0, 1, 2, 3].map(() => new THREE.Vector3());
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1).sub(a);
      c.fromBufferAttribute(p, i + 2).sub(a);
      assert.ok(b.cross(c).dot(m.fromBufferAttribute(n, i)) > 0, `${level}: cara ${i / 3}`);
    }
    for (let i = 0; i < p.count; i++) {
      assert.ok(p.getY(i) >= -1e-6 && p.getY(i) < 2 + MIRROR_FRAME + 0.3);
      if (p.getY(i) < 1.2 && p.getZ(i) > 0) assert.ok(Math.abs(p.getX(i)) >= 0.68 - 1e-6, 'nada delante del cristal');
    }
  }
});

test('espejo: solo se transparenta cuando queda entre la cámara y la bola, y vuelve', () => {
  const spot = { at: [0, 0], y: 0, w: 1.36, h: 2, face: [0, 1] };
  assert.equal(mirrorBlocks({ x: 0, y: 2.5, z: -5 }, { x: 0, y: 0.13, z: 1 }, spot), true, 'cámara detrás de la salida');
  assert.equal(mirrorBlocks({ x: 0, y: 2.5, z: 6 }, { x: 0, y: 0.13, z: 1 }, spot), false, 'de frente');
  assert.equal(mirrorBlocks({ x: 4, y: 2.5, z: -5 }, { x: 4, y: 0.13, z: 1 }, spot), false, 'por un lado');
  assert.equal(mirrorBlocks({ x: 0, y: 12, z: -2 }, { x: 0, y: 0.13, z: 1 }, spot), false, 'por encima');
  const p = buildMirrorPortal(new THREE.Scene(), { ...spot, style: T.decor.portal.b });
  const frame = named(p.group, 'mirror-frame')[0].material, ball = { x: 0, y: 0.13, z: 1 };
  for (let k = 0; k < 40; k++) p.update(k / 60, ball, { x: 0, y: 2.5, z: -5 });
  assert.ok(frame.opacity < 0.12 && !frame.depthWrite);
  for (let k = 0; k < 60; k++) p.update(k / 60, ball, { x: 0, y: 2.5, z: 6 });
  assert.ok(frame.opacity > 0.99 && frame.depthWrite);
  p.update(1); // sin bola ni cámara (miniatura)
});

test('rampa: tablas de puente roto, con la punta clara que brilla; misma cuña y definiciones numéricas', () => {
  const style = rampStyleOf(T);
  assert.equal(style, RAMP_FICHAS.mansion);
  assert.equal(style.kind, 'bridge');
  assert.deepEqual(Object.keys(style).sort(), Object.keys(RAMP_FICHAS.volcano).sort());
  assert.ok(style.arrowGlow > 0.3 && style.accentGlow > 0, 'se lee sin luces');
  const keys = new Set();
  for (const level of LEVELS) {
    const { mesh, group } = makeRamp(HOLE.ramps[0], { level, style }), mat = mesh.material;
    assert.deepEqual([tris(mesh), meshes(group).length], [RAMP_TRIS, RAMP_CALLS]);
    assert.equal(mat.defines.RAMP_TIMBER, 1);
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    mat.onBeforeCompile(sh);
    assert.match(sh.fragmentShader, /puente viejo/);
    keys.add(mat.customProgramCacheKey());
  }
  assert.equal(keys.size, 3);
});

test('muro: la pletina de latón ocupa el sitio de la greca y sin ella la textura no cambia', () => {
  const { inlay, ...plain } = T.decor.walls;
  const a = runeTextureData(plain).color, b = runeTextureData(T.decor.walls).color, W = 1024;
  const warm = (d, y) => {
    let s = 0;
    for (let x = 0; x < W; x += 8) s += d[(y * W + x) * 4] - d[(y * W + x) * 4 + 2];
    return s / (W / 8);
  };
  assert.ok(warm(b, 88) > 80 && warm(a, 88) < 20, `${warm(b, 88)} ${warm(a, 88)}`);
  for (const y of [20, 180]) assert.deepEqual(a.slice(y * W * 4, (y + 1) * W * 4), b.slice(y * W * 4, (y + 1) * W * 4));
});

test('muro de contención: la pletina mide lo mismo que en un muro normal; debajo, más hiladas', () => {
  const step = (courses) => runeWallGeometry(3, { raise: false, courses, lift: () => 0.6 });
  const band = (g) => {
    const { position: p, uv, normal: n } = g.attributes, ys = [];
    for (let i = 0; i < p.count; i++) if (n.getZ(i) > 0.9 && Math.abs(uv.getY(i) - 0.496) < 1e-6) ys.push(p.getY(i));
    for (let i = 0; i < p.count; i++) if (n.getZ(i) > 0.9 && Math.abs(uv.getY(i) - 0.004) < 1e-6) ys.push(p.getY(i));
    return ys;
  };
  assert.ok(band(step(true)).includes(Math.fround(0.6)), 'el dibujo empieza a la altura del suelo');
  assert.ok(!band(step(false)).includes(Math.fround(0.6)), 'sin courses se estira, como en las ruinas');
  const flat = (courses) => Array.from(runeWallGeometry(3, { courses }).attributes.uv.array);
  assert.deepEqual(flat(true), flat(false), 'en llano, igual');
});

test('foso: ficha propia, se monta en las tres calidades y su borde brilla', () => {
  const style = pitStyleOf(T);
  assert.equal(style, T.decor.pit);
  assert.ok(style.rim.edgeGlow > 0.3);
  for (const level of LEVELS) assert.equal(meshes(makePit({ x0: 0, x1: 2, z0: 0, z1: 2 }, { level, style, depth: 2.2, edges: { x0: true, x1: true, z0: true, z1: true } }).group).length, 1);
});

test('ambiente: audio.js sintetiza la mansión, sin nada continuo', () => {
  const audio = readFileSync(new URL('../src/game/audio.js', import.meta.url), 'utf8');
  const branch = audio.split("kind === 'mansion'")[1]?.split("kind === 'arcade'")[0] ?? '';
  for (const k of ['owl', 'creak', 'bell']) assert.match(branch, new RegExp(`setTimeout\\(${k}`));
  assert.doesNotMatch(branch, /loop = true|lfo\(|createBufferSource/);
});
