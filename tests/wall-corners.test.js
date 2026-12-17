import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// course.js crea texturas con canvas: en node no hay, y un doble mínimo basta (como walls-course).
const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };

const physics = await import('../src/game/physics.js');
const { WALL_HALF } = physics;
const { THEMES } = await import('../src/game/themes.js');
const { WALL_FAMILY } = await import('../src/game/render/course.js');
const corners = await import('../src/game/render/assets/wallCorners.js');
const { makeWallCorner, cornerFamilyOf, CORNER_FAMILIES, NO_CORNER_FAMILIES, CORNER_H, CORNER_SIZE } = corners;

const EPS = 1e-6;
const FAMILIES = ['wood', 'stone', 'volcanic', 'neon', 'ice', 'stadium', 'casino', 'space', 'rainbow'];
const LEVELS = ['low', 'medium', 'high'];

const meshesOf = (root) => {
  const out = [];
  root.traverse((o) => o.isMesh && out.push(o));
  return out;
};
const boxOf = (g) => {
  g.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(g);
};
// todos los vértices en el espacio del grupo
function eachVertex(g, fn) {
  g.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  for (const m of meshesOf(g)) {
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) fn(v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
  }
}
// solo las familias con esquina (las vallas no la llevan)
const cornersOfAll = function* () {
  for (const family of FAMILIES) for (const level of LEVELS) yield { family, level, g: makeWallCorner(null, { family, level }) };
  for (const k of Object.keys(THEMES)) {
    const g = makeWallCorner(THEMES[k]);
    if (!g.userData.corner.none) yield { family: k, level: 'medium', g };
  }
};

test('constantes: la esquina mide 2·WALL_HALF de lado y 0,5 m de alto', () => {
  assert.equal(CORNER_SIZE, WALL_HALF * 2);
  assert.equal(CORNER_H, 0.5);
  assert.deepEqual([...CORNER_FAMILIES].sort(), [...FAMILIES, 'generic'].sort());
  assert.deepEqual([...NO_CORNER_FAMILIES].sort(), ['fence-autumn', 'fence-beach']);
});

test('sin hiper top: no hay variantes, la esquina es siempre la normal de la familia', () => {
  assert.equal('CORNER_VARIANTS' in corners, false, 'CORNER_VARIANTS ya no existe');
  const pos = (g) => meshesOf(g).map((m) => [m.name, Array.from(m.geometry.attributes.position.array)]);
  for (const family of [...FAMILIES, 'generic']) {
    const g = makeWallCorner(null, { family, level: 'high', seed: 2 });
    assert.equal(g.name, 'wall-corner', family);
    assert.equal('variant' in g.userData.corner, false, `${family}: sin variant en userData`);
    assert.ok(meshesOf(g).every((m) => !m.name.includes('top')), `${family}: ninguna pieza de la top`);
    // un variant antiguo se ignora: sale la misma esquina normal
    assert.deepEqual(pos(makeWallCorner(null, { family, level: 'high', seed: 2, variant: 'top' })), pos(g), `${family}: variant se ignora`);
  }
});

test('neón: la línea de la esquina es azul fija en neon y cyber2078, rosa fija en neonPink', () => {
  const glow = (g) => meshesOf(g).filter((m) => m.name !== 'wall-corner-neon-body');
  for (const [key, hex] of [['neon', 0x00f0ff], ['neonPink', 0xff007f], ['cyber2078', 0x00f0ff]]) {
    for (const colorIndex of [0, 1, 2, 5]) {
      const ms = glow(makeWallCorner(THEMES[key], { colorIndex }));
      assert.equal(ms.length, 2, key);
      for (const m of ms) assert.equal(m.material.emissive.getHex(), hex, `${key} #${colorIndex}: ${m.name}`);
    }
  }

});

test('vallas de playa y otoño: sin esquina (grupo vacío)', () => {
  for (const family of NO_CORNER_FAMILIES) {
    const g = makeWallCorner(null, { family });
    assert.equal(meshesOf(g).length, 0, family);
    assert.equal(g.userData.corner.none, true, family);
  }
  for (const k of ['beach', 'beachNight', 'autumn']) {
    assert.equal(makeWallCorner(THEMES[k]).userData.corner.none, true, k);
  }
});

test('cada esquina ocupa exactamente el cuadrado 2·WALL_HALF del extremo y mide 0,5 m de alto', () => {
  for (const { family, level, g } of cornersOfAll()) {
    const tag = `${family}/${level}`;
    const b = boxOf(g);
    // ni un vértice fuera del cuadrado (no sobresale de la huella del muro)
    eachVertex(g, (v) => {
      assert.ok(Math.abs(v.x) <= WALL_HALF + EPS && Math.abs(v.z) <= WALL_HALF + EPS, `${tag}: vértice fuera (${v.x}, ${v.z})`);
    });
    // y lo llena: llega a los cuatro lados
    for (const k of ['x', 'z']) {
      assert.ok(Math.abs(b.min[k] + WALL_HALF) < EPS && Math.abs(b.max[k] - WALL_HALF) < EPS, `${tag}: ${k} de ${b.min[k]} a ${b.max[k]}`);
    }
    assert.ok(Math.abs(b.min.y) < EPS, `${tag}: base en 0 (${b.min.y})`);
    assert.ok(Math.abs(b.max.y - CORNER_H) < EPS, `${tag}: alto ${b.max.y}`);
    assert.ok(Math.abs(g.userData.corner.h - CORNER_H) < 1e-12, tag);
  }
});

test('sin redondeo: no hay opción de radio y cada familia tiene esquinas vivas', () => {
  const pos = (g) => meshesOf(g).map((m) => Array.from(m.geometry.attributes.position.array));
  // salvo rainbow (La Galaxia Arcoíris): sus muros son redondos a propósito (lo pidió el usuario, 2026-12-17) y su
  // poste es un cilindro con una estrella redonda encima
  for (const family of FAMILIES.filter((f) => f !== 'rainbow')) {
    // el radio ya no existe: pasarlo no cambia nada y no aparece en userData
    const g = makeWallCorner(null, { family });
    assert.equal('radius' in g.userData.corner, false, family);
    assert.deepEqual(pos(makeWallCorner(null, { family, radius: WALL_HALF })), pos(g), `${family}: radius se ignora`);
    // hay vértices en las esquinas del cuadrado (planta cuadrada, no redondeada)
    let far = 0;
    eachVertex(g, (v) => (far = Math.max(far, Math.hypot(v.x, v.z))));
    assert.ok(far > WALL_HALF * 1.4, `${family}: esquina viva (${far})`);
  }
});

test('familias: cada tema usa la familia de su muro (la misma tabla que course.js) y los temas sin familia el bloque genérico', () => {
  for (const k of Object.keys(THEMES).filter((id) => id !== 'goldenHour')) { // goldenHour (modo carrera) no lleva muro propio
    assert.equal(cornerFamilyOf(THEMES[k]), WALL_FAMILY[k], k);
    assert.equal(makeWallCorner(THEMES[k]).userData.corner.family, WALL_FAMILY[k], k);
  }
  for (const theme of [{ grass: 0x00ff00 }, null, undefined]) {
    assert.equal(cornerFamilyOf(theme), null);
    const g = makeWallCorner(theme);
    assert.equal(g.userData.corner.family, 'generic');
    const [m] = meshesOf(g);
    assert.equal(meshesOf(g).length, 1);
    assert.equal(m.name, 'wall-corner-generic');
    // RoundedBoxGeometry hereda de BoxGeometry y su `type` dice 'BoxGeometry': se mira la clase
    assert.ok(m.geometry instanceof RoundedBoxGeometry, 'el bloque de hoy (course.js)');
  }
  // una familia desconocida también cae en el genérico
  assert.equal(makeWallCorner(THEMES.meadowDay, { family: 'nope' }).userData.corner.family, 'generic');
  // cada familia lleva su propio aspecto (no el genérico)
  for (const family of FAMILIES) {
    const ms = meshesOf(makeWallCorner(null, { family }));
    assert.ok(ms.every((m) => m.name.startsWith(`wall-corner-${family.split('-')[0]}`)), family);
  }
});

test('materiales: los de la familia del muro (mismas texturas), con polygonOffset para tapar la junta', async () => {
  const { makeStoneWall } = await import('../src/game/render/assets/stoneWall.js');
  const { makeVolcanicWall } = await import('../src/game/render/assets/volcanicWall.js');
  const { makeIceWall } = await import('../src/game/render/assets/iceWalls.js');
  const wallMap = (g) => meshesOf(g)[0].material.map;
  const cornerMat = (theme) => meshesOf(makeWallCorner(theme))[0].material;
  assert.equal(cornerMat(THEMES.meadowDay).map, wallMap(makeStoneWall(1, THEMES.meadowDay)));
  assert.equal(cornerMat(THEMES.volcano).emissiveMap, meshesOf(makeVolcanicWall(1, THEMES.volcano))[0].material.emissiveMap);
  assert.equal(cornerMat(THEMES.glacier).map, wallMap(makeIceWall(1, THEMES.glacier)));
  for (const k of Object.keys(THEMES)) {
    for (const m of meshesOf(makeWallCorner(THEMES[k]))) {
      assert.equal(m.material.polygonOffset, true, k);
      assert.ok(m.material.polygonOffsetFactor < 0, k);
      // un material con vertexColors necesita su atributo de color (si no, la malla sale negra)
      if (m.material.vertexColors) assert.ok(m.geometry.attributes.color, `${k}: color de vértice`);
      assert.ok(m.castShadow && m.receiveShadow, `${k}: sombras`);
    }
  }
});

test('determinismo: la misma esquina da los mismos vértices', () => {
  for (const family of FAMILIES) {
    const pos = (g) => meshesOf(g).map((m) => Array.from(m.geometry.attributes.position.array));
    const opts = { family, level: 'high', seed: 3 };
    assert.deepEqual(pos(makeWallCorner(null, opts)), pos(makeWallCorner(null, opts)), family);
  }
});

test('física: hacer esquinas no cambia ningún export de physics.js', () => {
  const snap = () =>
    Object.keys(physics)
      .sort()
      .map((k) => {
        const v = physics[k];
        return [k, typeof v === 'function' ? v.toString() : JSON.stringify(v)];
      });
  const before = snap();
  for (const _ of cornersOfAll());
  assert.deepEqual(snap(), before);
  assert.equal(WALL_HALF, 0.15);
});
