import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WALL_HALF } from '../src/game/physics.js';
import { THEMES } from '../src/game/themes.js';
import { WALL_BODY_H_NEW } from '../src/game/render/assets/wallsCommon.js';
import { SPACE_BAND, SPACE_HIT, makeSpaceWall, spaceFlashAt, spaceWallGeometry, spaceWallStyleOf } from '../src/game/render/assets/spaceWalls.js';

// Mamparos de La Estación Orbital (familia 'space'): casco oscuro, franja de aviso amarilla y negra y tira LED cian
const space = THEMES.space;

test('space: ficha propia de mamparo (casco oscuro, aviso amarillo y negro, LED cian) y ningún otro tema la usa', () => {
  const s = spaceWallStyleOf(space);
  assert.equal(s, space.decor.walls);
  assert.equal(s.kind, 'space');
  const lum = (c) => new THREE.Color(c).getHSL({}).l;
  assert.ok(lum(s.hull) < 0.35 && lum(s.hullDark) < lum(s.hull), 'casco oscuro');
  const rgb = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
  const [ar, ag, ab] = rgb(s.stripeA);
  assert.ok(ar > 230 && ag > 150 && ab < 60, 'amarillo de aviso');
  assert.ok(lum(s.stripeB) < 0.1, 'negro de aviso');
  const [lr, lg, lb] = rgb(s.led);
  assert.ok(lg > 200 && lb > 200 && lr < 100, 'LED cian');
  for (const [id, t] of Object.entries(THEMES)) if (id !== 'space') assert.notEqual(t.decor?.walls?.kind, 'space', id);
});

test('space: la geometría es la planta del muro (2·WALL_HALF x WALL_BODY_H_NEW), cerrada por las tapas y sin NaN', () => {
  for (const len of [0.6, 3.3, 20.3]) {
    const g = spaceWallGeometry(len);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    assert.ok(Math.abs(min.x + len / 2) < 1e-6 && Math.abs(max.x - len / 2) < 1e-6, 'de punta a punta');
    assert.ok(Math.abs(min.z + WALL_HALF) < 1e-6 && Math.abs(max.z - WALL_HALF) < 1e-6, 'grosor de la física');
    assert.ok(Math.abs(min.y) < 1e-6 && Math.abs(max.y - WALL_BODY_H_NEW) < 1e-6, 'altura nueva');
    assert.ok(Array.from(g.attributes.position.array).every(Number.isFinite));
    // los triángulos no dependen del largo
    assert.equal(g.attributes.position.count, spaceWallGeometry(1).attributes.position.count);
    // normales hacia fuera: cada cara apunta lejos del eje del muro
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i += 3) {
      const c = [0, 1, 2].map((k) => (p.getComponent(i, k) + p.getComponent(i + 1, k) + p.getComponent(i + 2, k)) / 3);
      const out = n.getX(i) * c[0] + n.getY(i) * (c[1] - WALL_BODY_H_NEW / 2) + n.getZ(i) * c[2];
      assert.ok(out > 0, `cara ${i / 3} hacia dentro`);
      const a = new THREE.Vector3().fromBufferAttribute(p, i), b = new THREE.Vector3().fromBufferAttribute(p, i + 1), d = new THREE.Vector3().fromBufferAttribute(p, i + 2);
      const geoN = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize();
      assert.ok(geoN.dot(new THREE.Vector3().fromBufferAttribute(n, i)) > 0.99, `cara ${i / 3}: orden de los vértices`);
    }
  }
});

test('space: un material propio por muro, con su programa por calidad, la franja de aviso y la tira LED en el sombreador', () => {
  const a = makeSpaceWall(3, space, { level: 'low', seed: 1 }), b = makeSpaceWall(3, space, { level: 'high', seed: 2 });
  const [ma] = a.userData.wall.mats, [mb] = b.userData.wall.mats;
  assert.notEqual(ma, mb);
  assert.equal(ma.name, 'space-wall');
  assert.equal(ma.transparent, true);
  assert.notEqual(ma.customProgramCacheKey(), mb.customProgramCacheKey());
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n#include <emissivemap_fragment>' };
  mb.onBeforeCompile(sh);
  assert.ok(sh.vertexShader.includes('vSwWall = aSwWall'));
  assert.ok(sh.fragmentShader.includes('uSwStripeA') && sh.fragmentShader.includes('uSwLed') && sh.fragmentShader.includes(String(SPACE_BAND.band[0])));
  assert.equal(sh.uniforms.uSwLed.value.getHex(), space.decor.walls.led);
  // la franja de aviso cae bajo la tira LED del filo
  assert.ok(SPACE_BAND.band[1] < WALL_BODY_H_NEW - 0.03);
});

test('space: el golpe enciende un destello que corre por la tira y se apaga; update solo mueve el tiempo', () => {
  const g = makeSpaceWall(4, space, { seed: 3 });
  const w = g.userData.wall;
  w.update(2);
  w.hit(10, 9); // se limita al muro y a la fuerza máxima
  const h = w.uniforms.uSwHits.value[0];
  assert.equal(h.x, 2);
  assert.equal(h.y, 2);
  assert.equal(h.z, SPACE_HIT.maxStrength);
  const hits = [{ x: 0, t0: 0, s: 1 }];
  assert.ok(spaceFlashAt(hits, 0, 0) > 0.9);
  assert.ok(spaceFlashAt(hits, 2, 0.4) > spaceFlashAt(hits, 0, 0.4), 'el frente avanza');
  assert.equal(spaceFlashAt(hits, 0, SPACE_HIT.life + 0.01), 0);
  const before = w.uniforms.uSwHull.value.getHex();
  w.update(5, 0.016);
  assert.equal(w.uniforms.uSwTime.value, 5);
  assert.equal(w.uniforms.uSwHull.value.getHex(), before);
});

test('space: determinista (misma semilla, mismo muro)', () => {
  const a = makeSpaceWall(5, space, { seed: 7 }), b = makeSpaceWall(5, space, { seed: 7 });
  assert.equal(a.userData.wall.uniforms.uSwSeed.value, b.userData.wall.uniforms.uSwSeed.value);
  assert.deepEqual(Array.from(a.children[0].geometry.attributes.position.array), Array.from(b.children[0].geometry.attributes.position.array));
});
