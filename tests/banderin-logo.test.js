// El banderín con el logo del juego va en todos los hoyos: ningún tema puede saltárselo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { THEMES } from '../src/game/themes.js';

test('ningún tema cambia el banderín del logo por otra tela', () => {
  for (const [id, theme] of Object.entries(THEMES)) {
    for (const key of ['flagPlain', 'flagCheck']) assert.ok(!(key in theme), `${id}: sin ${key}`);
  }
});
