// Paso M — muro de neón ASCII (src/game/render/assets/neonWalls.js). Solo visual: la mitad de ancho sale de
// WALL_HALF (física) y la altura del cuerpo es WALL_BODY_H_NEW.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WALL_BODY_H_NEW, WALL_HALF } from '../src/game/render/assets/wallsCommon.js';
import { fixedNeonColor, makeAsciiNeonWall, NEON_WALL_BUDGET, NEON_WALL_DEPTH, NEON_WALL_HIT, NEON_WALL_STRIP, neonGlitchAt } from '../src/game/render/assets/neonWalls.js';
import { asciiGlyphAtlas } from '../src/game/render/assets/asciiNeon.js';
import { THEMES } from '../src/game/themes.js';

const LEVELS = ['low', 'medium', 'high'];
const EPS = 1e-6;
const trisOf = (o) => {
  let n = 0;
  o.traverse((m) => {
    if (m.isMesh) n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
  });
  return n;
};
const meshesOf = (o) => {
  const out = [];
  o.traverse((m) => m.isMesh && out.push(m));
  return out;
};
const box = (m) => new THREE.Box3().setFromObject(m);
// el sombreador de three con el parche aplicado (comprueba que los anclajes existen)
const patched = (mat) => {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  mat.onBeforeCompile(sh);
  return sh;
};

test('presupuesto medido: triángulos y llamadas por segmento en Bajo/Medio/Alto', () => {
  for (const level of LEVELS) {
    const b = NEON_WALL_BUDGET[level];
    assert.ok(b && Number.isInteger(b.tris) && b.tris > 0, level);
    assert.equal(b.calls, 1, `${level}: una malla (sin remate aparte)`);
    for (const len of [0.5, 2, 6, 14, 30]) {
      const g = makeAsciiNeonWall(len, THEMES.neon, { level });
      assert.equal(trisOf(g), b.tris, `${level} len ${len}`);
      assert.equal(meshesOf(g).length, b.calls);
    }
  }
  // caja de esquinas vivas: 12 triángulos (el detalle por nivel va en el sombreador)
  assert.equal(NEON_WALL_BUDGET.medium.tris, 12);
});

test('colisiones: el cuerpo mide WALL_BODY_H_NEW de alto y 2·WALL_HALF de ancho, sin nada encima', () => {
  for (const level of LEVELS) {
    const g = makeAsciiNeonWall(6, THEMES.neonPink, { level });
    assert.equal(g.children.length, 1, 'sin remate');
    const b = box(g); // el grupo entero: nada sobresale del cuerpo
    assert.ok(Math.abs(b.min.y) < EPS && Math.abs(b.max.y - WALL_BODY_H_NEW) < EPS, `${level} alto`);
    assert.ok(Math.abs(b.max.z - WALL_HALF) < EPS && Math.abs(b.min.z + WALL_HALF) < EPS, `${level} ancho`);
    assert.ok(Math.abs(b.max.x - 3) < EPS && Math.abs(b.min.x + 3) < EPS, `${level} largo`);
    assert.equal(g.children[0].geometry.type, 'BoxGeometry', 'esquinas vivas');
  }
});

test('contrato: userData.wall = { len, mats, hit, update }; materiales transparentables', () => {
  const g = makeAsciiNeonWall(4, THEMES.cyber2078);
  const w = g.userData.wall;
  assert.equal(w.len, 4);
  assert.equal(typeof w.hit, 'function');
  assert.equal(typeof w.update, 'function');
  assert.equal(w.mats.length, 1);
  for (const m of w.mats) {
    assert.equal(m.transparent, true);
    assert.ok(m.isMeshStandardMaterial, 'opacity y niebla de three funcionan sin tocar nada');
  }
  assert.ok(w.baseEmissive > 0, 'la tira brilla (course.js la atenúa al transparentar)');
  assert.equal(w.mats[0].emissiveIntensity, w.baseEmissive);
  assert.ok(NEON_WALL_STRIP > 0 && NEON_WALL_STRIP < WALL_BODY_H_NEW / 4);
});

test('caracteres en el color neón del tema y atlas ASCII compartido', () => {
  for (const key of ['neon', 'neonPink', 'cyber2078']) {
    const theme = THEMES[key];
    const g = makeAsciiNeonWall(3, theme);
    const [bodyMat] = g.userData.wall.mats;
    const u = g.userData.wall.uniforms;
    assert.equal(u.uNwColA.value.getHex(), theme.neon[0], key);
    assert.equal(bodyMat.emissive.getHex(), theme.neon[0], `${key}: tira del neón del tema`);
    assert.equal(u.uNwAtlas.value, asciiGlyphAtlas(), 'mismo atlas que las nubes ASCII');
    assert.ok(bodyMat.color.getHSL({}).l < 0.15, 'panel oscuro');
  }
  // cyber2078 también fijo: el neón[0] del tema, sin importar colorIndex
  const g1 = makeAsciiNeonWall(3, THEMES.cyber2078, { colorIndex: 1 });
  assert.equal(g1.userData.wall.uniforms.uNwColA.value.getHex(), THEMES.cyber2078.neon[0]);
});

test('color fijo: neon todo azul y neonPink todo rosa (de su paleta), sin depender del segmento; cyber2078 igual, azul', () => {
  // el azul y el rosa puros de la paleta de cada tema (themes.js, neon[0])
  assert.equal(fixedNeonColor(THEMES.neon), 0x00f0ff);
  assert.equal(fixedNeonColor(THEMES.neonPink), 0xff007f);
  assert.ok(THEMES.neon.neon.includes(fixedNeonColor(THEMES.neon)));
  assert.ok(THEMES.neonPink.neon.includes(fixedNeonColor(THEMES.neonPink)));
  assert.equal(fixedNeonColor(THEMES.cyber2078), 0x00f0ff);
  for (const k of Object.keys(THEMES)) if (!['neon', 'neonPink', 'cyber2078'].includes(k)) assert.equal(fixedNeonColor(THEMES[k]), null, k);
  assert.equal(fixedNeonColor(null), null);
  for (const key of ['neon', 'neonPink']) {
    const hex = fixedNeonColor(THEMES[key]);
    for (const colorIndex of [0, 1, 2, 3, 7]) {
      const w = makeAsciiNeonWall(3, THEMES[key], { colorIndex, seed: colorIndex }).userData.wall;
      assert.equal(w.uniforms.uNwColA.value.getHex(), hex, `${key} #${colorIndex}: caracteres`);
      assert.equal(w.uniforms.uNwColB.value.getHex(), hex, `${key} #${colorIndex}: glitch del golpe`);
      assert.equal(w.mats[0].emissive.getHex(), hex, `${key} #${colorIndex}: tira`);
    }
  }
  // cyber2078: color fijo del tema (neón[0]) en caracteres, glitch y tira, con cualquier colorIndex
  const w2 = makeAsciiNeonWall(3, THEMES.cyber2078, { colorIndex: 2 }).userData.wall;
  assert.equal(w2.uniforms.uNwColA.value.getHex(), THEMES.cyber2078.neon[0]);
  assert.equal(w2.uniforms.uNwColB.value.getHex(), THEMES.cyber2078.neon[0]);
  assert.equal(w2.mats[0].emissive.getHex(), THEMES.cyber2078.neon[0]);
});

test('profundidad ASCII: copias más oscuras desplazadas detrás de cada glifo, solo en el sombreador', () => {
  assert.deepEqual({ ...NEON_WALL_DEPTH.taps }, { low: 1, medium: 2, high: 3 });
  assert.equal(NEON_WALL_DEPTH.addedTris, 0);
  // el desplazamiento total queda dentro de la celda (no sale del cuadrado del tramo: es la misma cara)
  const [sx, sy] = NEON_WALL_DEPTH.offset;
  assert.ok(Math.hypot(sx, sy) < 0.5, 'desplazamiento acotado (menos de media celda)');
  assert.ok(sx > 0 && sy < 0, 'hacia abajo a la derecha');
  for (const level of LEVELS) {
    for (const key of ['neon', 'neonPink']) {
      const g = makeAsciiNeonWall(5, THEMES[key], { level });
      const src = patched(g.userData.wall.mats[0]).fragmentShader;
      assert.match(src, new RegExp(`for \\(int k = 1; k <= ${NEON_WALL_DEPTH.taps[level]}; k\\+\\+\\)`), `${key}/${level}: capas`);
      assert.match(src, /diffuseColor\.rgb \*= /, `${key}/${level}: sombra sobre el panel`);
      assert.match(src, /nwGlyph\(g0 - float\(k\)/, `${key}/${level}: copia desplazada`);
      // sin triángulos nuevos: la misma caja de siempre
      assert.equal(trisOf(g), NEON_WALL_BUDGET[level].tris);
      assert.equal(trisOf(g), 12);
      const b = box(g);
      assert.ok(Math.abs(b.max.y - WALL_BODY_H_NEW) < EPS && Math.abs(b.max.z - WALL_HALF) < EPS, `${key}/${level}: misma caja`);
    }
  }
  // determinista: el mismo nivel da el mismo sombreador
  const s = (lv) => patched(makeAsciiNeonWall(5, THEMES.neon, { level: lv }).userData.wall.mats[0]).fragmentShader;
  assert.equal(s('high'), s('high'));
});

test('el parche del sombreador encaja en el MeshStandardMaterial de three', () => {
  for (const level of LEVELS) {
    const g = makeAsciiNeonWall(5, THEMES.neon, { level });
    const [bodyMat] = g.userData.wall.mats;
    const sb = patched(bodyMat);
    assert.match(sb.vertexShader, /attribute vec4 aNwWall;/);
    assert.match(sb.vertexShader, /vNwWall = aNwWall;/);
    assert.match(sb.fragmentShader, /totalEmissiveRadiance \+= /, 'caracteres');
    assert.match(sb.fragmentShader, /totalEmissiveRadiance \*= strip/, 'tira emisiva');
    assert.match(sb.fragmentShader, /textureGrad\(uNwAtlas/);
    assert.equal(sb.uniforms.uNwTime, g.userData.wall.uniforms.uNwTime, 'uniforms por referencia');
    // Bajo no desplaza filas en el glitch
    assert.equal(/gl \* 4\.0/.test(sb.fragmentShader), level !== 'low');
    // llaves equilibradas (no compila en GPU aquí: al menos que no esté roto a simple vista)
    const src = sb.fragmentShader;
    assert.equal((src.match(/\{/g) || []).length, (src.match(/\}/g) || []).length);
    // un programa por nivel, compartido entre muros
    const other = makeAsciiNeonWall(9, THEMES.neonPink, { level }).userData.wall.mats[0];
    assert.equal(bodyMat.customProgramCacheKey(), other.customProgramCacheKey());
  }
});

test('determinista: mismos datos, misma geometría y semilla', () => {
  const a = makeAsciiNeonWall(6, THEMES.neon);
  const b = makeAsciiNeonWall(6, THEMES.neon);
  const attr = (g) => Array.from(g.children[0].geometry.attributes.aNwWall.array);
  assert.deepEqual(attr(a), attr(b));
  assert.equal(a.userData.wall.uniforms.uNwSeed.value, b.userData.wall.uniforms.uNwSeed.value);
  const c = makeAsciiNeonWall(6, THEMES.neon, { seed: 99 });
  assert.notEqual(a.userData.wall.uniforms.uNwSeed.value, c.userData.wall.uniforms.uNwSeed.value);
});

test('update(t, dt) mueve los caracteres y hit(x) lanza la onda de glitch que se apaga', () => {
  const g = makeAsciiNeonWall(8, THEMES.neon);
  const w = g.userData.wall;
  const u = w.uniforms;
  assert.doesNotThrow(() => w.update(1, 1 / 60));
  assert.equal(u.uNwTime.value, 1);
  const glitch = (x) => neonGlitchAt(u.uNwHits.value, u.uNwTime.value, x);
  assert.equal(glitch(0), 0, 'sin golpe no hay glitch');
  assert.doesNotThrow(() => w.hit(1.5, 1));
  w.update(1.02, 0.02);
  assert.ok(glitch(1.5) > 0.5, 'brilla en el punto de impacto');
  // la onda viaja: un poco después llega más lejos
  w.update(1 + 0.5, 0.1);
  const front = 1.5 + 0.5 * NEON_WALL_HIT.speed;
  assert.ok(glitch(front) > glitch(1.5 + 0.2), 'el frente de onda va por delante');
  // y se apaga
  w.update(1 + NEON_WALL_HIT.life + 0.01, 0.1);
  assert.equal(glitch(1.5), 0);
  assert.equal(glitch(front), 0);
  // los valores por defecto funcionan y el golpe se limita al muro
  w.update(5, 0.016);
  assert.doesNotThrow(() => w.hit());
  assert.doesNotThrow(() => w.hit(100, 3));
  w.update(5.01, 0.01);
  assert.ok(glitch(0) > 0);
  assert.ok(u.uNwHits.value.every((h) => Math.abs(h.x) <= 4 + EPS && h.z <= NEON_WALL_HIT.maxStrength));
});

test('hit y update no crean objetos nuevos: los uniforms son siempre los mismos', () => {
  const g = makeAsciiNeonWall(3, THEMES.neon);
  const w = g.userData.wall;
  const before = w.uniforms.uNwHits.value.slice();
  for (let i = 0; i < 10; i++) {
    w.hit(i * 0.1 - 0.5, 0.8);
    w.update(i * 0.1, 0.1);
  }
  assert.equal(w.uniforms.uNwHits.value.length, NEON_WALL_HIT.slots);
  w.uniforms.uNwHits.value.forEach((v, i) => assert.equal(v, before[i]));
});

test('cada muro tiene su golpe: el de un tramo no ilumina el de al lado', () => {
  const a = makeAsciiNeonWall(4, THEMES.neon);
  const b = makeAsciiNeonWall(4, THEMES.neon);
  a.userData.wall.update(2, 0.016);
  b.userData.wall.update(2, 0.016);
  a.userData.wall.hit(0, 1);
  a.userData.wall.update(2.01, 0.01);
  b.userData.wall.update(2.01, 0.01);
  const ub = b.userData.wall.uniforms;
  assert.equal(neonGlitchAt(ub.uNwHits.value, ub.uNwTime.value, 0), 0);
});
