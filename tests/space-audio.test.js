import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Hoyo 22 (tema space): en el espacio no hay aire, así que ni viento ni ambiente de exterior.
const { THEMES } = await import('../src/game/themes.js');

test('el tema space no usa viento', () => {
  assert.ok(THEMES.space.sound, 'tiene ambiente propio');
  assert.notEqual(THEMES.space.sound, 'wind');
  assert.equal(THEMES.space.sound, 'space');
});

test('otros temas conservan su ambiente', () => {
  assert.equal(THEMES.stadium.sound, 'stadium');
  assert.equal(THEMES.casino.sound, 'casino');
});

test('audio.js amortigua los efectos solo en space y define su ambiente', () => {
  const src = readFileSync(new URL('../src/game/audio.js', import.meta.url), 'utf8');
  assert.match(src, /muffled = kind === 'space'/);
  assert.match(src, /kind === 'space'/);
});
