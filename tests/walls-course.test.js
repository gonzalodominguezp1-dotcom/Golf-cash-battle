import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// course.js crea texturas con canvas: en node no hay, y un doble mínimo basta (como grass-env).
const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };

const { buildCourse, wallBlocksBall, wallFamilyOf, WALL_FAMILY } = await import('../src/game/render/course.js');
const { COURSES, COURSE_SLOTS } = await import('../src/game/courses.js');
const { THEMES } = await import('../src/game/themes.js');
const { WALL_HALF, inPit, insidePoly, pathAt, wallSegmentsOf } = await import('../src/game/physics.js');
const { WALL_BODY_H_NEW, WALL_BODY_H_OLD } = await import('../src/game/render/assets/wallsCommon.js');
const { setQuality, quality } = await import('../src/game/render/quality.js');
const { treeLevel } = await import('../src/game/render/assets/treeKit.js');

const ALL = COURSES;

// Copia de WALL_FAMILY del laboratorio (src/lab/assets/examples.js), visto bueno del usuario.
const EXPECTED = {
  meadowDay: 'stone', meadow: 'stone', jungle: 'stone', sunset: 'stone', canyon: 'stone', night: 'stone', gardenNight: 'stone',
  beach: 'fence-beach', beachNight: 'fence-beach', autumn: 'fence-autumn',
  caldera: 'volcanic', volcano: 'volcanic',
  neon: 'neon', neonPink: 'neon', cyber2078: 'neon',
  snow: 'ice', glacier: 'ice',
  heaven: 'stone',
  // 2026-12-21: Islas en las Nubes, muros de piedra
  skyIsles: 'stone',
  // 2026-12-09: el estadio pasa de los muros de neón a sus vallas LED propias
  stadium: 'stadium',
  // 2026-12-09: el casino (La Ruleta) estrena su barandilla de caoba, latón y cuero
  casino: 'casino',
  // 2026-12-15: La Estación Orbital estrena sus mamparos de casco de estación espacial
  space: 'space',
  galaxia: 'space',
  // 2026-12-23: El Valle de los Molinos Perdidos, piedra (solo si su modelo, que trae los bordes, no carga)
  valle: 'stone',
};
// material del cuerpo que pone cada módulo (nombre o rasgo)
const BODY = {
  stone: (m) => m.name === 'stone-wall',
  'fence-beach': (m) => !!m.color && m.roughness === 0.85,
  'fence-autumn': (m) => !!m.color && m.roughness === 0.85,
  volcanic: (m) => !!m.emissiveMap,
  neon: (m) => m.name === 'neon-wall',
  ice: (m) => m.name === 'ice-wall',
  stadium: (m) => m.name === 'stadium-wall',
  casino: (m) => m.name === 'casino-wall',
  space: (m) => m.name === 'space-wall',
};

const view = (course) => {
  const scene = new THREE.Scene();
  const v = buildCourse(scene, course, THEMES[course.theme]);
  return { scene, v };
};
const wallGroups = (scene) => scene.children.filter((o) => o.userData.courseWall);
const meshesOf = (root) => {
  const out = [];
  root.traverse((o) => o.isMesh && out.push(o));
  return out;
};
const courseOf = (theme) => ALL.find((c) => c.theme === theme);
const frame = (v, t, cam, ball) => v.update(t, new THREE.Vector3(...cam), { x: ball[0], z: ball[1] }, null, false);

test('muros: la tabla tema -> familia es la del laboratorio y cubre los 22 temas (goldenHour, el del modo carrera, no lleva muro propio: las vallas van en el glb)', () => {
  assert.deepEqual(Object.keys(EXPECTED).sort(), Object.keys(THEMES).filter((k) => k !== 'goldenHour').sort());
  for (const [k, fam] of Object.entries(EXPECTED)) {
    assert.equal(wallFamilyOf(THEMES[k]), fam, k);
    assert.equal(WALL_FAMILY[k], fam, k);
  }
  assert.equal(wallFamilyOf({ grass: 0x00ff00 }), null, 'un tema desconocido sigue con el muro de hoy');
});

/** Los segmentos que se dibujan: con course.openEdges, el muro que cae dentro de un foso a la vista no lleva barandilla. */
// con relieve de verdad (course.path) tampoco se dibuja el tramo que bordea el agua honda (la orilla es del modelo)
const besideWater = (c, [[ax, az], [bx, bz]]) => {
  const L = Math.hypot(bx - ax, bz - az) || 1;
  const mx = (ax + bx) / 2, mz = (az + bz) / 2, nx = (-(bz - az) / L) * 0.06, nz = ((bx - ax) / L) * 0.06;
  return (c.lava ?? []).some((l) => l.water && (insidePoly(l.poly, mx + nx, mz + nz) || insidePoly(l.poly, mx - nx, mz - nz)));
};
const drawnSegments = (c) => wallSegmentsOf(c).filter((s) => {
  const [[ax, az], [bx, bz]] = s;
  if (c.openEdges && inPit({ pits: c.pits.filter((p) => !p.hidden) }, (ax + bx) / 2, (az + bz) / 2)) return false;
  return !(c.openEdges && c.path && besideWater(c, s));
});

test('muros: cada hoyo construye un muro de su familia por segmento, con el material del módulo', () => {
  for (const c of ALL) {
    const { scene } = view(c);
    const fam = EXPECTED[c.wallTheme ?? c.theme]; // el mapa puede pedir los muros de otro tema (Templo: beach)
    const groups = wallGroups(scene);
    assert.equal(groups.length, drawnSegments(c).length, `${c.name}: un muro por segmento`);
    for (const g of groups) {
      assert.equal(g.userData.courseWall.family, fam, c.name);
      const body = meshesOf(g)[0];
      assert.ok(BODY[fam](body.material), `${c.name}: material de ${fam}`);
      assert.ok(body.castShadow && body.receiveShadow, `${c.name}: sombras como hoy`);
    }
    // el muro de hoy (madera redondeada y remate) ya no está
    const old = meshesOf(scene).filter((m) => m.geometry?.type === 'RoundedBoxGeometry');
    assert.equal(old.length, 0, `${c.name}: sin RoundedBox de muro`);
  }
});

test('muros: cada muro va de un extremo al otro de su segmento (WALL_HALF de más) y a la altura nueva', () => {
  for (const c of ALL) {
    const { scene } = view(c);
    const segs = drawnSegments(c);
    assert.equal(wallGroups(scene).length, segs.length, c.name);
    wallGroups(scene).forEach((g, i) => {
      const [[ax, az], [bx, bz]] = segs[i];
      const len = Math.hypot(bx - ax, bz - az) + WALL_HALF * 2;
      assert.ok(Math.abs(g.userData.courseWall.wall.len - len) < 1e-9, `${c.name} #${i}: largo`);
      assert.ok(Math.abs(g.position.x - (ax + bx) / 2) < 1e-9 && Math.abs(g.position.z - (az + bz) / 2) < 1e-9, `${c.name} #${i}: centro`);
      // eje local +x hacia b
      const dir = new THREE.Vector3(1, 0, 0).applyQuaternion(g.quaternion);
      assert.ok(Math.abs(dir.x * (bz - az) - dir.z * (bx - ax)) < 1e-6 && dir.x * (bx - ax) + dir.z * (bz - az) > 0, `${c.name} #${i}: dirección`);
      assert.equal(g.userData.courseWall.h, WALL_BODY_H_NEW);
    });
  }
});

test('física: WALL_HALF y wallSegmentsOf no cambian (valores de antes)', () => {
  assert.equal(WALL_HALF, 0.15);
  // los hoyos en juego de los 17 primeros huecos (los hoyos nuevos van al final y no cuentan)
  const before = COURSE_SLOTS.slice(0, 17).filter(Boolean);
  assert.equal(before.length, 11);
  const s = JSON.stringify(before.map(wallSegmentsOf));
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  assert.equal(s.length, 3737);
  assert.equal(h.toString(16), 'bfb72a9b');
  assert.equal(before.reduce((a, c) => a + wallSegmentsOf(c).length, 0), 145);
});

test('wallBlocksBall: usa la altura nueva del muro (0,37 + 0,04 de margen)', () => {
  assert.equal(WALL_BODY_H_NEW, 0.37);
  // muro en x = 0 de z -1 a 1; cámara a x = -2 y bola a x = 2 (t = 0,5 en el muro)
  const a = [0, -1], b = [0, 1];
  const ball = { x: 2, y: 0, z: 0 };
  // el rayo cruza el muro a y = 0,38: por encima del muro de hoy (0,32 + 0,04) y por debajo del nuevo
  const cam = { x: -2, y: 0.76, z: 0 };
  assert.equal(wallBlocksBall(cam, ball, a, b, null), true);
  // a 0,42 pasa por encima también del nuevo
  assert.equal(wallBlocksBall({ ...cam, y: 0.84 }, ball, a, b, null), false);
  // con relieve suma la altura del suelo en el punto de corte
  assert.equal(wallBlocksBall({ ...cam, y: 0.84 }, ball, a, b, () => 0.1), true);
  // la altura vieja sigue disponible para un muro de hoy
  assert.equal(wallBlocksBall(cam, ball, a, b, null, WALL_BODY_H_OLD), false);
});

test('transparencia: cada muro tiene materiales propios (los reales de sus mallas) y solo se aclara el que tapa la bola', () => {
  for (const theme of ['meadowDay', 'beach', 'caldera', 'cyber2078', 'glacier']) {
    const c = courseOf(theme);
    const { scene, v } = view(c);
    const groups = wallGroups(scene);
    const seen = new Set();
    for (const g of groups) {
      const w = g.userData.courseWall.entry;
      const real = new Set(meshesOf(g).map((m) => m.material).filter((m) => m.alphaTest === 0));
      assert.deepEqual(new Set(w.mats), real, `${c.name}: mats = materiales de sus mallas`);
      for (const m of w.mats) {
        assert.ok(!seen.has(m), `${c.name}: material compartido entre muros`);
        seen.add(m);
        assert.equal(m.transparent, true, `${c.name}: transparente para poder aclararlo`);
      }
    }
    // cámara fuera del primer muro, bola dentro, mirando de cerca a ras: tapa el primero
    const [[ax, az], [bx, bz]] = wallSegmentsOf(c)[0];
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const nx = -(bz - az), nz = bx - ax, nl = Math.hypot(nx, nz);
    const cam = [mx + (nx / nl) * 1.5, 0.3, mz + (nz / nl) * 1.5];
    const ball = [mx - (nx / nl) * 1.5, mz - (nz / nl) * 1.5];
    const first = groups[0].userData.courseWall.entry;
    for (let k = 0; k < 40; k++) frame(v, k / 60, cam, ball);
    assert.ok(first.opacity < 0.2, `${c.name}: el muro que tapa se aclara (${first.opacity})`);
    assert.ok(first.mats.every((m) => m.opacity < 0.2 && m.depthWrite === false), c.name);
    const others = groups.slice(1).map((g) => g.userData.courseWall.entry).filter((w) => w.opacity > 0.95);
    assert.ok(others.length >= 1, `${c.name}: los demás siguen opacos`);
  }
});

test('neón: el golpe y la animación están conectados (hitWall y update)', () => {
  const c = courseOf('cyber2078');
  const { scene, v } = view(c);
  const groups = wallGroups(scene);
  const [[ax, az], [bx, bz]] = wallSegmentsOf(c)[0];
  // golpe a un cuarto del segmento, pegado a la cara
  const px = ax + (bx - ax) * 0.25, pz = az + (bz - az) * 0.25;
  frame(v, 2, [0, 6, 6], [0, 0]);
  const hit = v.hitWall(px, pz, 1);
  assert.equal(hit, groups[0].userData.courseWall.wall, 'golpea el muro más cercano');
  const u = groups[0].userData.courseWall.wall.uniforms;
  assert.equal(u.uNwTime.value, 2, 'update(t) avanza el tiempo del sombreador');
  const slot = u.uNwHits.value.find((h) => h.z > 0);
  assert.ok(slot, 'el golpe ocupa un hueco');
  const segLen = Math.hypot(bx - ax, bz - az);
  assert.ok(Math.abs(slot.x - -segLen * 0.25) < 1e-6, `x local del golpe (${slot.x})`);
  assert.equal(slot.y, 2, 'el golpe empieza ahora');
  // los demás muros, sin golpe
  for (const g of groups.slice(1)) assert.ok(g.userData.courseWall.wall.uniforms.uNwHits.value.every((h) => h.z === 0));
  // lejos de cualquier muro no golpea nada
  assert.equal(v.hitWall(1000, 1000, 1), null);
});

test('neón: en el hoyo todos los muros llevan el mismo color (azul en Cyberpunk2078)', () => {
  const c = courseOf('cyber2078'), hex = 0x00f0ff;
  const { scene } = view(c);
  const groups = wallGroups(scene);
  assert.ok(groups.length > 1);
  for (const g of groups) {
    const w = g.userData.courseWall.wall;
    assert.equal(w.uniforms.uNwColA.value.getHex(), hex, `${c.name}: caracteres`);
    assert.equal(w.uniforms.uNwColB.value.getHex(), hex, `${c.name}: glitch`);
    assert.equal(w.mats[0].emissive.getHex(), hex, `${c.name}: tira`);
  }
});

test('neón: la calidad sale de quality().lod (programa por nivel)', () => {
  const c = courseOf('cyber2078');
  try {
    for (const q of ['low', 'medium', 'high']) {
      setQuality(q);
      const level = treeLevel(quality().lod);
      assert.equal(level, q);
      const { scene } = view(c);
      const m = meshesOf(wallGroups(scene)[0])[0].material;
      assert.equal(m.customProgramCacheKey(), `gcb-neonwall2|${level}`);
    }
  } finally {
    setQuality(null);
  }
});

test('hielo: el golpe abre grietas y suelta esquirlas, y update las mueve', () => {
  const c = courseOf('glacier');
  const { scene, v } = view(c);
  const g = wallGroups(scene)[0];
  const w = g.userData.courseWall.wall;
  const [[ax, az], [bx, bz]] = wallSegmentsOf(c)[0];
  frame(v, 1, [0, 6, 6], [0, 0]);
  assert.equal(v.hitWall((ax + bx) / 2, (az + bz) / 2, 1), w);
  assert.equal(w.crack.visible, true, 'grietas visibles tras el golpe');
  frame(v, 1 + 1 / 60, [0, 6, 6], [0, 0]);
  assert.ok(w.activeShards() > 0, 'esquirlas en el aire');
  for (let k = 2; k < 400; k++) frame(v, 1 + k / 60, [0, 6, 6], [0, 0]);
  assert.equal(w.activeShards(), 0, 'las esquirlas acaban');
  assert.equal(w.crack.visible, false, 'las grietas se cierran');
});

test('muros sin golpe (piedra, valla, volcán): hitWall no lanza', () => {
  for (const theme of ['meadowDay', 'beach', 'caldera']) {
    const c = courseOf(theme);
    const { v } = view(c);
    const [[ax, az], [bx, bz]] = wallSegmentsOf(c)[0];
    assert.doesNotThrow(() => v.hitWall((ax + bx) / 2, (az + bz) / 2, 1));
  }
});

test('determinismo: el mismo hoyo da los mismos muros', () => {
  for (const c of ALL) {
    const a = wallGroups(view(c).scene), b = wallGroups(view(c).scene);
    assert.ok(a.length > 0 && a.length === b.length, c.name);
    a.forEach((g, i) => {
      const pa = meshesOf(g).map((m) => Array.from(m.geometry.attributes.position.array));
      const pb = meshesOf(b[i]).map((m) => Array.from(m.geometry.attributes.position.array));
      assert.deepEqual(pa, pb, `${c.name} #${i}`);
    });
  }
});

test('relieve: los muros siguen el césped (la Herradura y el Molino del Prado)', async () => {
  const { groundHeight } = await import('../src/game/render/terrain.js');
  // (salvo los hoyos cuyo modelo trae sus propios muros: los del motor no se ven)
  for (const c of ALL.filter((c) => ((c.slopes ?? []).length || (c.mounds ?? []).length) && !c.model?.hide?.includes('walls'))) {
    const { scene } = view(c);
    assert.ok(wallGroups(scene).length > 0, c.name);
    for (const g of wallGroups(scene)) {
      g.updateMatrixWorld(true);
      for (const m of meshesOf(g)) {
        if (m.isInstancedMesh || !m.visible) continue;
        const p = m.geometry.attributes.position, v = new THREE.Vector3();
        let top = -Infinity, at = null;
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
          // relieve de verdad: en la orilla donde se juntan dos alturas (puente y cauce) cuenta el suelo más alto a medio metro (lo que mide un trozo de muro)
          const lift = c.path
            ? Math.max(...[[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].map(([dx, dz]) => pathAt(c.path, v.x + dx, v.z + dz).h))
            : groundHeight(c, v.x, v.z);
          if (v.y - lift > top) (top = v.y - lift), (at = v.clone());
        }
        // lo más alto del muro sobre el césped que tiene debajo no pasa de la altura nueva (+ coronación)
        // (con relieve de verdad el muro va en trozos de medio metro: en las curvas peraltadas se pasa unos centímetros)
        assert.ok(top <= WALL_BODY_H_NEW + (c.path ? 0.12 : 0.06) + 1e-6, `${c.name}: ${top.toFixed(3)} en ${at.x.toFixed(2)},${at.z.toFixed(2)}`);
      }
      // y en el centro del tramo la cima queda a ~0,37 del césped
      const box = new THREE.Box3();
      const [mx, mz] = [g.position.x, g.position.z];
      for (const m of meshesOf(g)) if (!m.isInstancedMesh && m.visible) box.expandByObject(m);
      // con relieve de verdad el tramo corto va a la altura más baja de sus puntos (no flota donde se juntan dos líneas)
      const dir = new THREE.Vector3(1, 0, 0).applyQuaternion(g.quaternion);
      const half = g.userData.courseWall.wall.len / 2 - WALL_HALF;
      const g0 = c.path
        ? Math.min(...[-half, 0, half].map((d) => pathAt(c.path, mx + dir.x * d, mz + dir.z * d).h))
        : groundHeight(c, mx, mz);
      assert.ok(box.max.y >= g0 + WALL_BODY_H_NEW - 0.06, `${c.name}: el muro sube con el césped`);
    }
  }
});

test('dispose: libera geometrías y materiales propios de cada muro y deja los compartidos', () => {
  for (const theme of ['meadowDay', 'beach', 'caldera', 'cyber2078', 'glacier']) {
    const c = courseOf(theme);
    const { scene, v } = view(c);
    const groups = wallGroups(scene);
    const before = groups.reduce((a, g) => a + meshesOf(g).length, 0);
    assert.ok(before >= groups.length);
    let geos = 0, mats = 0, texs = 0;
    const texSet = new Set();
    for (const g of groups) {
      for (const m of meshesOf(g)) {
        m.geometry.addEventListener('dispose', () => geos++);
        for (const k of ['map', 'normalMap', 'emissiveMap']) if (m.material[k]) texSet.add(m.material[k]);
      }
      for (const m of new Set(meshesOf(g).map((x) => x.material))) m.addEventListener('dispose', () => mats++);
    }
    for (const t of texSet) t.addEventListener('dispose', () => texs++);
    v.dispose();
    const after = scene.children.filter((o) => o.userData.courseWall).reduce((a, g) => a + meshesOf(g).length, 0);
    assert.equal(after, 0, `${c.name}: sin mallas de muro en la escena`);
    assert.equal(geos, before, `${c.name}: una geometría liberada por malla`);
    assert.ok(mats >= groups.length, `${c.name}: materiales propios liberados`);
    assert.equal(texs, 0, `${c.name}: las texturas compartidas se quedan`);
    assert.doesNotThrow(() => v.dispose(), 'idempotente');
    // tras liberar, el bucle de la cámara no lanza
    assert.doesNotThrow(() => frame(v, 1, [0, 6, 6], [0, 0]));
  }
});
