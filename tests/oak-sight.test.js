import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

// El decorado crea texturas con canvas: en node no hay, y un doble mínimo basta.
const ctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx(), addEventListener() {} }) };

const { OAK_SIGHT, OAK_SIGHT_GLSL, oakSightFade, oakSightFocus } = await import('../src/game/render/assets/oakSight.js');
const { oakMaterials, oakSightUniforms, setOakSight } = await import('../src/game/render/assets/oakDetail.js');
const { roundTreeMaterials } = await import('../src/game/render/assets/roundTree.js');
const { buildEnvironment, courseBounds } = await import('../src/game/render/environment.js');
const { COURSES } = await import('../src/game/courses.js');
const { THEMES } = await import('../src/game/themes.js');

// La copa del roble de El Viejo Roble no puede tapar el rincón del hoyo, la bandera ni la bola:
// donde la copa queda entre la cámara y ellos se recorta con un tramado (el tronco no se toca).
const roble = COURSES.find((c) => c.name === 'El Viejo Roble');
const focus = oakSightFocus(roble, courseBounds(roble));
const V = (x, y, z) => ({ x, y, z });
const along = (a, b, k) => V(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
// cámara de la vista general (y del arranque de la intro) en 1024x768, medida en el juego
const OVERVIEW = V(0, 14.3, 12.1);
const CUP = V(roble.cup[0], 0.2, roble.cup[1]);
// cámara de la salida girada hacia el roble (yaw 1,5): baja, la copa le queda por encima
const TEE_AIM = V(roble.tee[0] - 3.5 * Math.sin(1.5), 1.6, roble.tee[1] + 3.5 * Math.cos(1.5));

test('foco: el rincón del hoyo, sin salirse del campo, de suelo a punta de bandera', () => {
  const [minX, minZ, maxX, maxZ] = focus.box;
  // el rincón del hoyo: muros en x 1,2 y z -3,4 / 2,4, valla en x 4
  assert.ok(minX <= 1.2 && maxX === 4, `x ${minX}..${maxX}`);
  assert.ok(minZ <= -3.4 && maxZ + OAK_SIGHT.margin >= 2.4, `z ${minZ}..${maxZ}`);
  assert.ok(minX <= roble.cup[0] && roble.cup[0] <= maxX && minZ <= roble.cup[1] && roble.cup[1] <= maxZ);
  assert.ok(focus.y0 < 0 && focus.y1 >= 1.7, 'cubre el embudo y el palo de la bandera (1,7 m)');
  // el tronco queda fuera: el recorte nunca llega a él
  const [t] = roble.trees;
  assert.ok(t.x - t.r > maxX + OAK_SIGHT.margin || t.z - t.r > maxZ + OAK_SIGHT.margin);
});

test('foco: solo los hoyos con árboles (course.trees) y hoyo', () => {
  for (const c of COURSES) assert.equal(!!oakSightFocus(c, courseBounds(c)), !!c.trees?.length, c.name);
  assert.equal(oakSightFocus(null), null);
});

test('vista general: la copa que tapa el hoyo se recorta del todo; la de encima del tronco, no', () => {
  for (const k of [0.6, 0.7, 0.8]) assert.equal(oakSightFade(along(OVERVIEW, CUP, k), OVERVIEW, focus), 1, `k ${k}`);
  // la bandera: de la cámara a la punta del palo
  assert.equal(oakSightFade(along(OVERVIEW, V(CUP.x, 1.7, CUP.z), 0.75), OVERVIEW, focus), 1);
  // encima del tronco y lejos del rincón: copa entera
  assert.equal(oakSightFade(V(4.8, 4.5, 4.2), OVERVIEW, focus), 0);
  assert.equal(oakSightFade(V(7.5, 4.5, 6.5), OVERVIEW, focus), 0);
});

test('sobre el resto del rincón la copa queda como un velo: se ve a través y el roble sigue ahí', () => {
  // el suelo del rincón lejos del hoyo (junto al muro de arriba): la bandera no queda en esa línea
  for (const g of [V(3.7, 0, 2.0), V(1.6, 0, 1.9)]) {
    const f = oakSightFade(along(OVERVIEW, g, 0.7), OVERVIEW, focus);
    assert.ok(Math.abs(f - OAK_SIGHT.veil) < 1e-9, `${JSON.stringify(g)}: ${f}`);
  }
  assert.ok(OAK_SIGHT.veil >= 0.6 && OAK_SIGHT.veil < 1, 'se ve el rincón y quedan hojas');
});

test('el borde del recorte es suave (sin cortes de golpe)', () => {
  // de dentro afuera del rincón, el recorte baja poco a poco y nunca sube
  let prev = 1, mid = 0;
  for (let x = 3.5; x <= 8; x += 0.05) {
    const f = oakSightFade(along(OVERVIEW, V(x, 0, CUP.z), 0.7), OVERVIEW, focus);
    assert.ok(f <= prev + 1e-9, `x ${x.toFixed(2)}`);
    if (f > 0.05 && f < 0.95) mid++;
    prev = f;
  }
  assert.equal(prev, 0);
  assert.ok(mid >= 3, 'hay una franja intermedia');
});

test('cámara baja de la salida: la copa le queda por encima y no se recorta', () => {
  for (const p of [V(3, 3, 3), V(4, 2.8, 1.5), V(5.5, 4, 4.2), V(2.5, 3.5, 0)]) assert.equal(oakSightFade(p, TEE_AIM, focus), 0, JSON.stringify(p));
});

test('lo que queda detrás del rincón (más lejos que él) no se recorta', () => {
  // un punto entre el hoyo y el suelo de detrás, visto desde la vista general: el rayo ya pasó el rincón
  assert.equal(oakSightFade(V(CUP.x, -0.5, CUP.z - 6), OVERVIEW, focus), 0);
});

test('bola: se recorta la copa entre la cámara y la bola, solo delante de ella', () => {
  const ball = V(3, 0.05, 4.2); // en la rampa, bajo la copa
  const cam = V(0, 6, 12);
  const noBox = { ...focus, on: false };
  assert.equal(oakSightFade(along(cam, ball, 0.6), cam, noBox, { ...ball, r: OAK_SIGHT.ball }), 1);
  // a un lado de la línea: nada
  assert.equal(oakSightFade(V(6, 3.6, 7), cam, noBox, { ...ball, r: OAK_SIGHT.ball }), 0);
  // detrás de la bola: nada
  assert.equal(oakSightFade(along(cam, ball, 1.3), cam, noBox, { ...ball, r: OAK_SIGHT.ball }), 0);
  // sin bola (r 0): nada
  assert.equal(oakSightFade(along(cam, ball, 0.6), cam, noBox, { ...ball, r: 0 }), 0);
  // sin foco ni bola: nada
  assert.equal(oakSightFade(along(OVERVIEW, CUP, 0.7), OVERVIEW, null), 0);
});

test('sombreador: copa y tarjetas del roble recortan con tramado; tronco y demás árboles, no', () => {
  const mats = oakMaterials();
  const lib = THREE.ShaderLib.lambert;
  const compile = (m) => {
    const sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    m.onBeforeCompile(sh);
    return sh;
  };
  const u = oakSightUniforms();
  for (const key of ['canopy', 'cards']) {
    const sh = compile(mats[key]);
    assert.ok(sh.fragmentShader.includes(OAK_SIGHT_GLSL), key);
    assert.match(sh.fragmentShader, /#include <clipping_planes_fragment>\s*if \(oakSight\(vOakP\) > oakDither\(gl_FragCoord\.xy\) \+ [\d.]+\) discard;/, key);
    // el recorte va antes que el dibujo de hojas (no se pagan las manchas de lo que se tira)
    assert.ok(sh.fragmentShader.indexOf('discard;') < sh.fragmentShader.indexOf('oakNoise(q'), key);
    for (const name of ['uOakBox', 'uOakSpan', 'uOakCup', 'uOakBall']) assert.equal(sh.uniforms[name], u[name], `${key}: ${name} compartido`);
    assert.equal((sh.fragmentShader.match(/\{/g) ?? []).length, (sh.fragmentShader.match(/\}/g) ?? []).length, key);
    assert.match(mats[key].customProgramCacheKey(), /oak:leaves:sight/);
  }
  assert.doesNotMatch(compile(mats.trunk).fragmentShader, /oakSight|discard/, 'el tronco siempre entero');
  for (const [key, m] of Object.entries(roundTreeMaterials())) assert.doesNotMatch(compile(m).fragmentShader, /oakSight/, `árbol redondo ${key}`);
});

test('el sombreador usa las mismas medidas que la cuenta de JS', () => {
  assert.ok(OAK_SIGHT_GLSL.includes(`${OAK_SIGHT.veil.toFixed(3)} * (1.0 - smoothstep(0.0, ${OAK_SIGHT.margin.toFixed(3)}, s))`));
  assert.ok(OAK_SIGHT_GLSL.includes(`smoothstep(${OAK_SIGHT.core.toFixed(3)}, ${(OAK_SIGHT.core + OAK_SIGHT.coreMargin).toFixed(3)}, core)`));
  assert.match(OAK_SIGHT_GLSL, /cameraPosition/);
});

test('setOakSight: escribe foco y bola en los uniforms compartidos; sin foco, apagado', () => {
  const u = oakSightUniforms();
  setOakSight(focus, V(1, 2, 3));
  assert.deepEqual(u.uOakBox.value.toArray(), focus.box);
  assert.deepEqual(u.uOakSpan.value.toArray(), [focus.y0, focus.y1, 1]);
  assert.deepEqual(u.uOakCup.value.toArray(), roble.cup);
  assert.deepEqual(u.uOakBall.value.toArray(), [1, 2, 3, OAK_SIGHT.ball]);
  setOakSight(focus, null);
  assert.equal(u.uOakBall.value.w, 0, 'sin bola');
  setOakSight(null, V(1, 2, 3));
  assert.equal(u.uOakSpan.value.z, 0);
  assert.equal(u.uOakBall.value.w, 0);
});

test('entorno: El Viejo Roble pone el foco en cada frame con la bola que le pasa el juego', () => {
  const u = oakSightUniforms();
  setOakSight(null);
  const env = buildEnvironment(new THREE.Scene(), roble, THEMES[roble.theme], () => 0.5);
  env.update(1, 0.016, V(-2.6, 0.05, 4.2));
  assert.deepEqual(u.uOakBox.value.toArray(), focus.box);
  assert.equal(u.uOakSpan.value.z, 1);
  assert.deepEqual(u.uOakBall.value.toArray(), [-2.6, 0.05, 4.2, OAK_SIGHT.ball]);
  // sin bola (pruebas, vista previa): solo el rincón
  env.update(1.1, 0.016);
  assert.equal(u.uOakBall.value.w, 0);
  env.dispose?.();
  setOakSight(null);
});

test('entorno: un hoyo sin árboles no toca el foco del roble', () => {
  const u = oakSightUniforms();
  setOakSight(focus, V(0, 0, 0));
  const other = COURSES.find((c) => !c.trees && !THEMES[c.theme].neon);
  const env = buildEnvironment(new THREE.Scene(), other, THEMES[other.theme], () => 0.5);
  env.update(1, 0.016, V(9, 9, 9));
  assert.equal(u.uOakBall.value.x, 0);
  env.dispose?.();
  setOakSight(null);
});

test('GolfGame pasa la bola dibujada al entorno en cada frame', () => {
  const src = readFileSync(new URL('../src/game/GolfGame.js', import.meta.url), 'utf8');
  assert.match(src, /this\.env\.update\(this\.t, dt, this\.ballRoot\.position\)/);
});
