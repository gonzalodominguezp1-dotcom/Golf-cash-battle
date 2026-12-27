import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { guardBloom, guardMaterial, fxMaterial, safeGlsl } from '../src/game/render/finite.js';

const src = (f) => readFileSync(new URL(`../src/game/render/${f}`, import.meta.url), 'utf8');

test('el resplandor descarta píxeles NaN o infinitos (si no, pintan un rectángulo negro)', () => {
  const f = guardBloom(new UnrealBloomPass(new THREE.Vector2(8, 8), 0.1, 0.4, 0.9)).materialHighPassFilter.fragmentShader;
  assert.ok(f.indexOf('bool fxBad') >= 0 && f.indexOf('bool fxBad') < f.indexOf('void main'));
  assert.ok(f.indexOf('fxFinite( texel.rgb )') > f.indexOf('texture2D( tDiffuse') && f.indexOf('fxFinite( texel.rgb )') < f.indexOf('luminance( texel'));
  assert.match(readFileSync(new URL('../src/game/GolfGame.js', import.meta.url), 'utf8'), /guardBloom\(new UnrealBloomPass/);
});

test('el material de las bolas acota su salida', () => {
  const f = guardMaterial(THREE.ShaderLib.physical.fragmentShader);
  assert.ok(f.includes('bool fxBad') && f.includes('outgoingLight = fxFinite(outgoingLight);\n#include <opaque_fragment>'));
  assert.match(src('skins/skinMaterial.js'), /guardMaterial\(shader\.fragmentShader\)/);
});

test('todos los efectos de las bolas crean su material con fxMaterial, que protege el GLSL', () => {
  const dir = new URL('../src/game/render/skins/', import.meta.url);
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.js'))) assert.doesNotMatch(src(`skins/${f}`), /new THREE\.(Raw)?ShaderMaterial/, f);
  assert.doesNotMatch(src('effects.js'), /new THREE\.(Raw)?ShaderMaterial/);
  const m = fxMaterial({ vertexShader: 'void main() { v = normalize(p); }', fragmentShader: 'void main() { a = atan(y, x); }' });
  assert.match(m.vertexShader, /v = skNorm\(p\)/);
  assert.match(m.fragmentShader, /a = skAtan\(y, x\)/);
});

test('los dibujos de las bolas no llaman a smoothstep, pow ni normalize sin protección', () => {
  const f = safeGlsl('float a = smoothstep(1.0, 0.0, pow(x, 3.0)); vec3 n = normalize (v);').split('vec4 skNorm')[1];
  assert.match(f, /skStep\(1\.0, 0\.0, skPow\(x, 3\.0\)\); vec3 n = skNorm\(v\)/);
  assert.match(src('skins/skinMaterial.js'), /safeGlsl\(head\)/);
});
