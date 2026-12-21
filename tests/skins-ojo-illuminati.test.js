import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SKINS, skinById } from '../src/progress/skins.js';
import { skinForCode } from '../src/progress/codes.js';
import { ART_PATTERNS, paintSkinArt } from '../src/game/render/skinArt.js';

const NEW = {
  ojo_loco: { name: 'Ojo Loco', unlock: { level: 10 } },
  ojo_loco_fumao: { name: 'Ojo Loco Fumao', unlock: { level: 20 } },
  ojo_loco_drogao: { name: 'Ojo Loco Drogao', unlock: { level: 30 } },
  oro_diamante: { name: 'Oro y Diamante', unlock: { wins: 25 } },
  illuminati: { name: 'Bola Illuminati', unlock: { level: 33 } },
  culo_chileno: { name: 'El Culo del Chileno', unlock: { code: true } },
};

test('las skins nuevas están en el catálogo con su nombre y desbloqueo', () => {
  for (const [id, want] of Object.entries(NEW)) {
    const s = skinById(id);
    assert.equal(s.id, id);
    assert.equal(s.name, want.name);
    assert.deepEqual(s.unlock, want.unlock);
    assert.ok(ART_PATTERNS.includes(s.pattern), `${id}: patrón pintado`);
  }
  assert.equal(SKINS.filter((s) => s.collection === 'ojo_loco').length, 3);
});

test('el código CHILENO da El Culo del Chileno', () => {
  for (const raw of ['CHILENO', 'chileno', ' Chi leno ']) assert.equal(skinForCode(raw), 'culo_chileno');
});

test('drogao tiene la pupila dilatada y fumao la esclerótica roja', () => {
  assert.ok(skinById('ojo_loco_drogao').eye.pupil > skinById('ojo_loco').eye.pupil * 2);
  assert.ok(skinById('ojo_loco_fumao').eye.red > skinById('ojo_loco').eye.red * 3);
});

test('cada patrón pinta la textura entera sin NaN y es determinista', () => {
  for (const id of Object.keys(NEW)) {
    const skin = skinById(id);
    const paint = () => {
      const img = { data: new Uint8ClampedArray(64 * 32 * 4).fill(7) };
      paintSkinArt({ createImageData: () => img, putImageData() {} }, 64, 32, skin);
      return img.data;
    };
    const a = paint();
    for (let i = 3; i < a.length; i += 4) assert.equal(a[i], 255, `${id}: alfa`);
    assert.ok(new Set(a).size > 20, `${id}: textura con detalle`);
    assert.deepEqual(paint(), a, `${id}: determinista`);
  }
});

test('solo Fumao y Drogao llevan párpados, y son distintos; Ojo Loco base no', () => {
  assert.equal(skinById('ojo_loco').eye.lid, undefined);
  const f = skinById('ojo_loco_fumao').eye.lid, d = skinById('ojo_loco_drogao').eye.lid;
  assert.ok(f && d);
  assert.ok(f.hu < 0.5 && d.hu > 0.7, 'fumao entornado, drogao abierto de par en par');
  assert.ok(f.puff > d.puff * 3 && f.flush > d.flush * 3, 'fumao con bolsas y rubor');
});

test('los párpados cambian la textura de Fumao y Drogao pero no la de Ojo Loco', () => {
  const paint = (skin) => {
    const img = { data: new Uint8ClampedArray(96 * 48 * 4) };
    paintSkinArt({ createImageData: () => img, putImageData() {} }, 96, 48, skin);
    return img.data;
  };
  for (const id of ['ojo_loco_fumao', 'ojo_loco_drogao']) {
    const { eye, ...rest } = skinById(id);
    const { lid, ...bare } = eye;
    assert.notDeepEqual(paint(skinById(id)), paint({ ...rest, eye: bare }), `${id}: con y sin párpado`);
  }
  const base = skinById('ojo_loco');
  assert.deepEqual(paint(base), paint({ ...base, eye: { ...base.eye, lid: undefined } }));
});
