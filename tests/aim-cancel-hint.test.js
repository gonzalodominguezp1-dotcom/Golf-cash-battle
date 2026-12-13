import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { t } from '../src/screens/texts/index.js';
import '../src/screens/texts/common.js';

// Tarea 7: «suelta para cancelar» en el tiro táctil. El texto vive en texts/, el CSS lo pinta junto a la barra.
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const css = read('../src/style.css');
const game = read('../src/game/GolfGame.js');

test('el aviso de cancelar es un texto del diccionario', () => {
  assert.equal(t('common.aimCancel'), 'Suelta para cancelar');
});

test('GolfGame pasa el texto al contenedor como variable CSS al entrar en la fase de cancelar', () => {
  assert.match(game, /import \{ t \} from '\.\.\/screens\/texts\/index\.js';/);
  assert.match(game, /style\.setProperty\('--aim-cancel-label', JSON\.stringify\(t\('common\.aimCancel'\)\)\)/);
  assert.doesNotMatch(game, /Suelta para cancelar/, 'nada escrito a mano');
});

test('CSS de aim-cancel: barra atenuada, texto junto a ella, solo transform/opacity y prefers-reduced-motion', () => {
  assert.match(css, /\.aim-cancel \.power \{[^}]*opacity: 1;/, 'la barra se ve (atenuada) aunque la fuerza sea 0');
  const after = css.match(/\.aim-cancel \.power::after \{[^}]*\}/)?.[0];
  assert.ok(after, 'hay texto junto a la barra');
  assert.match(after, /content: var\(--aim-cancel-label, ''\);/);
  const frames = css.match(/@keyframes aimCancelIn \{[\s\S]*?\n\}/)?.[0];
  assert.ok(frames, 'animación de entrada');
  const props = [...frames.matchAll(/([a-z-]+):/g)].map((m) => m[1]);
  assert.ok(props.length > 0 && props.every((p) => p === 'transform' || p === 'opacity'), `solo transform/opacity: ${props}`);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.aim-cancel \.power::after \{ animation: none; \}/);
});

test('banner táctil de la vista del mapa menciona el pellizco', () => {
  const main = read('../src/main.js');
  const banner = main.match(/<span class="ov-touch">([^<]*)<\/span>/)?.[1] ?? '';
  assert.match(banner, /[Pp]ellizca/);
});
