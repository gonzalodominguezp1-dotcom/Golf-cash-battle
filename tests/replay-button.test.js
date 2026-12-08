import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installMiniDom } from './helpers/miniDom.js';
import { assertAnimationRules } from './helpers/cssRules.js';

register('./helpers/cssStubLoader.mjs', import.meta.url);
const dom = installMiniDom({ matchMedia: () => ({ matches: false }) });
const { replayButtonState, paintReplayButton } = await import('../src/ui/replayButton.js');

const view = (over = {}) => ({ phase: 'pending', seconds: 15, ms: 15000, total: 15, proposer: 'Ana', proposedByMe: true, iAccepted: true, accepted: ['Ana'], waiting: ['Leo', 'Eva'], error: '', ...over });

function mount() {
  const root = dom.doc.createElement('div');
  root.className = 'rs';
  root.innerHTML = '<footer class="rs-actions"><button type="button" class="rs-again primary" data-act="again"><svg></svg>Volver a jugar</button></footer>';
  dom.body.append(root);
  return { root, btn: root.querySelector('.rs-again') };
}

test('estado: N de M listos, segundos del servidor y proporción de la cuenta atrás', () => {
  const s = replayButtonState(view({ seconds: 9, ms: 9000, total: 15 }));
  assert.deepEqual([s.ready, s.total, s.secs], [1, 3, 9]);
  assert.equal(s.text, 'Buscando en 9...');
  assert.equal(s.status, '1 de 3 listos');
  assert.equal(s.ratio, 0.6);
});

test('el plazo sale del servidor: con 10 s o con 15 s el texto y la proporción siguen al total recibido', () => {
  assert.equal(replayButtonState(view({ seconds: 10, ms: 10000, total: 10 })).ratio, 1);
  assert.equal(replayButtonState(view({ seconds: 15, ms: 15000, total: 15 })).text, 'Buscando en 15...');
  assert.equal(replayButtonState(view({ ms: 99000, total: 10 })).ratio, 1); // nunca pasa de 1
});

test('quien aún no ha aceptado ve el mismo «Buscando en X...» y una pista accesible para unirse', () => {
  const s = replayButtonState(view({ iAccepted: false, proposedByMe: false, seconds: 7, ms: 7000 }));
  assert.equal(s.text, 'Buscando en 7...');
  assert.equal(s.hint, 'Pulsa para unirte.');
  assert.equal(replayButtonState(view()).hint, '');
  const { btn } = mount();
  paintReplayButton(btn, view({ iAccepted: false, seconds: 7, ms: 7000 }));
  assert.ok(btn.classList.contains('is-invite'));
  assert.equal(btn.querySelector('.rp-text').textContent, 'Buscando en 7...');
  assert.match(btn.querySelector('.rp-sr').textContent, /Buscando en 7... Pulsa para unirte. 1 de 3 listos/);
});

test('sin votación no hay estado', () => {
  assert.equal(replayButtonState(null), null);
});

test('pinta: botón redondeado con un icono por miembro, los aceptados encendidos y texto alternativo', () => {
  const { btn, root } = mount();
  paintReplayButton(btn, view());
  assert.ok(btn.classList.contains('is-voting'));
  const icons = btn.querySelectorAll('.rp-user');
  assert.equal(icons.length, 3);
  assert.equal(btn.querySelectorAll('.rp-user.is-on').length, 1);
  assert.match(btn.querySelector('.rp-sr').textContent, /1 de 3 listos/);
  assert.equal(btn.querySelector('.rp-text').textContent, 'Buscando en 15...');
  assert.equal(root.querySelector('.rp-live').textContent, '1 de 3 listos');
});

test('al aceptar otro se enciende otro icono en el sitio (sin rehacer el botón) y se anuncia solo el cambio de recuento', () => {
  const { btn, root } = mount();
  paintReplayButton(btn, view());
  const first = btn.querySelector('.rp-user');
  const live = root.querySelector('.rp-live');
  paintReplayButton(btn, view({ seconds: 14, ms: 14000 }));
  assert.equal(btn.querySelector('.rp-text').textContent, 'Buscando en 14...');
  assert.equal(btn.querySelector('.rp-user'), first);
  assert.equal(live.textContent, '1 de 3 listos');
  paintReplayButton(btn, view({ seconds: 13, ms: 13000, accepted: ['Ana', 'Leo'], waiting: ['Eva'] }));
  assert.equal(btn.querySelector('.rp-user'), first);
  assert.equal(btn.querySelectorAll('.rp-user.is-on').length, 2);
  assert.equal(root.querySelector('.rp-live').textContent, '2 de 3 listos');
});

test('sin votación el botón vuelve a su forma y contenido de siempre', () => {
  const { btn, root } = mount();
  paintReplayButton(btn, view());
  paintReplayButton(btn, null);
  assert.ok(!btn.classList.contains('is-voting'));
  assert.equal(btn.textContent.trim(), 'Volver a jugar');
  assert.equal(root.querySelector('.rp-live')?.textContent ?? '', '');
});

test('si el botón se rehizo (la pantalla repintó), el siguiente pintado lo vuelve a poner en estado de votación', () => {
  const { btn, root } = mount();
  paintReplayButton(btn, view());
  root.querySelector('.rs-actions').innerHTML = '<button type="button" class="rs-again primary" data-act="again">Volver a jugar</button>';
  const fresh = root.querySelector('.rs-again');
  paintReplayButton(fresh, view({ seconds: 12, ms: 12000 }));
  assert.equal(fresh.querySelectorAll('.rp-user').length, 3);
  assert.equal(fresh.querySelector('.rp-text').textContent, 'Buscando en 12...');
});

test('pintar sin botón no falla', () => {
  assert.doesNotThrow(() => paintReplayButton(null, view()));
  assert.doesNotThrow(() => paintReplayButton(null, null));
});

test('CSS: pastilla como los botones del hub, una sola línea, animación solo con transform/opacity y sin ella con movimiento reducido', () => {
  const css = readFileSync(new URL('../src/ui/replayButton.css', import.meta.url), 'utf8');
  assert.match(css, /\.rs-again\.is-voting[^{]*\{[^}]*border-radius: 20px/);
  assert.match(css, /\.rs-again\.is-voting[^{]*\{[^}]*white-space: nowrap/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assertAnimationRules(`${css}\n.doc-hidden .x { animation-play-state: paused; }`);
});

test('CSS del resultado: «Volver a jugar» no se parte en dos líneas en móvil', () => {
  const css = readFileSync(new URL('../src/ui/resultScreen.css', import.meta.url), 'utf8');
  assert.match(css, /\.rs-actions button \{[^}]*white-space: nowrap/);
  assert.match(css, /@media \(max-width: 560px\) \{[^@]*?\.rs--final \.rs-again \{[^}]*\}/);
  assert.match(css, /@media \(max-width: 340px\) \{[^@]*?\.rs--final \.rs-again \{[^}]*\}/);
});

test('CSS: la pastilla no parpadea a 0,6 al bloquearse, el texto nunca se recorta y a 320 px los iconos se encogen (sala de 4)', () => {
  const css = readFileSync(new URL('../src/ui/replayButton.css', import.meta.url), 'utf8');
  assert.match(css, /\.rs-actions \.rs-again\.is-voting:disabled \{[^}]*opacity: 1[^}]*cursor: progress/);
  assert.match(css, /\.rp-text \{[^}]*flex: none[^}]*white-space: nowrap/);
  assert.doesNotMatch(css.match(/\.rp-text \{[^}]*\}/)[0], /overflow: hidden/);
  assert.match(css, /@media \(max-width: 340px\)[\s\S]*\.rp-user \{ width: 16px; height: 16px/);
});
