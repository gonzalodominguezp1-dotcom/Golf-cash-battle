import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeMotes, MOTE_KINDS, MOTES_BOX, MOTES_CALLS, MOTES_RNG_DRAWS, MOTES_SHARE, MOTES_WRAP, motesCount } from '../src/game/render/assets/motas.js';
import { THEMES } from '../src/game/themes.js';
import { seededRng } from '../src/lab/assetRegistry.js';

const LEVELS = ['low', 'medium', 'high'];
const SEEDS = Array.from({ length: 30 }, (_, i) => 1 + i * 7919);
const MOTE_THEMES = Object.keys(THEMES).filter((id) => THEMES[id].floaters);
const make = (id, level, seed = 1) => makeMotes({ rng: seededRng(seed), level, style: THEMES[id].decor.motes });
const pts = (m) => m.group.children[0];

test('motas: cada tema con motas tiene su tipo; las de otoño son hojas que caen, el confeti del estadio cae y el resto sube', () => {
  const kinds = Object.fromEntries(MOTE_THEMES.map((id) => [id, THEMES[id].decor.motes.kind]));
  assert.deepEqual(kinds, {
    autumn: 'leaf', night: 'firefly', volcano: 'ember', caldera: 'ember', neon: 'neon',
    cyber2078: 'neon', gardenNight: 'firefly', beachNight: 'firefly', heaven: 'firefly', stadium: 'stadium', runas: 'firefly', mansion: 'firefly', barco: 'firefly', fortaleza: 'firefly', tumba: 'firefly',
  });
  for (const id of MOTE_THEMES) {
    assert.ok(MOTE_KINDS.includes(kinds[id]));
    assert.equal(THEMES[id].decor.motes.rise, THEMES[id].floaters.speed, `${id}: velocidad de hoy`);
  }
});

test('motas: presupuesto por calidad (Bajo y Medio por debajo de hoy, Alto igual) y 1 llamada', () => {
  assert.deepEqual(MOTES_SHARE, { low: 0.85, medium: 0.93, high: 1 });
  for (const id of MOTE_THEMES) {
    const today = THEMES[id].floaters.count, style = THEMES[id].decor.motes;
    assert.ok(motesCount(style, 'low') < motesCount(style, 'medium') && motesCount(style, 'medium') < today, id);
    assert.equal(motesCount(style, 'high'), today, id);
    for (const level of LEVELS) {
      for (const seed of SEEDS) {
        const m = make(id, level, seed);
        assert.equal(m.group.children.length, MOTES_CALLS);
        assert.ok(pts(m).isPoints);
        assert.equal(pts(m).geometry.attributes.position.count, motesCount(style, level), `${id} ${level} s${seed}`);
        assert.equal(m.count, motesCount(style, level));
      }
    }
  }
});

test('motas: una tirada del rng en todas las calidades (por nombre y por número)', () => {
  for (const id of MOTE_THEMES) {
    for (const level of [...LEVELS, 0, 1, 2]) {
      const r = seededRng(8);
      let draws = 0;
      makeMotes({ rng: () => (draws++, r()), level, style: THEMES[id].decor.motes });
      assert.equal(draws, MOTES_RNG_DRAWS);
    }
  }
});

test('motas: cada calidad dibuja las primeras de Alto; deterministas', () => {
  for (const id of MOTE_THEMES) {
    const full = pts(make(id, 'high', 5)).geometry.attributes;
    for (const level of LEVELS) {
      const a = pts(make(id, level, 5)).geometry.attributes;
      for (const k of Object.keys(full)) assert.deepEqual(a[k].array, full[k].array.slice(0, a[k].array.length), `${id} ${level} ${k}`);
    }
    assert.notDeepEqual(pts(make(id, 'high', 6)).geometry.attributes.position.array, full.position.array);
  }
});

test('motas: sin NaN, dentro de la caja de hoy y con vueltas enteras (no saltan al volver a 0)', () => {
  for (const id of MOTE_THEMES) {
    for (const seed of SEEDS) {
      const { position, aMove, aMix } = pts(make(id, 'high', seed)).geometry.attributes;
      for (const at of [position, aMove, aMix]) assert.ok(at.array.every(Number.isFinite), id);
      for (let i = 0; i < position.count; i++) {
        assert.ok(Math.abs(position.getX(i)) <= MOTES_BOX.size / 2 && Math.abs(position.getZ(i)) <= MOTES_BOX.size / 2);
        assert.ok(position.getY(i) >= 0 && position.getY(i) <= MOTES_BOX.height);
        for (const v of [aMove.getY(i), aMove.getZ(i), aMove.getW(i)]) assert.ok(Number.isInteger(v) && v !== 0);
        assert.equal(Math.sign(aMove.getY(i)), Math.sign(THEMES[id].floaters.speed), `${id}: sentido`);
      }
    }
  }
});

test('motas: el tiempo no toca los búferes, solo uTime (acotado)', () => {
  for (const id of MOTE_THEMES) {
    const m = make(id, 'medium');
    const p = pts(m).geometry.attributes.position, before = p.array.slice(), version = p.version;
    m.update(MOTES_WRAP * 900 + 3.5);
    assert.deepEqual(p.array, before);
    assert.equal(p.version, version);
    assert.ok(Math.abs(pts(m).material.uniforms.uTime.value - 3.5) < 1e-6);
    m.dispose();
  }
});
