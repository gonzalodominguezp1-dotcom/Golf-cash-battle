import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { installMiniDom } from './helpers/miniDom.js';
import { assertAnimationRules } from './helpers/cssRules.js';

// resultScreen.js importa su .css: el hook lo sustituye antes de cargar el módulo
register('./helpers/cssStubLoader.mjs', import.meta.url);
const dom = installMiniDom({ matchMedia: () => ({ matches: false }) });
const { mountResultScreen, tiebreakNotice } = await import('../src/ui/resultScreen.js');

const TIER = { id: 'silver', name: 'Plata', entryFee: 5 };
const row = (id, position, total, over = {}) => ({ id, name: id.toUpperCase(), color: '#fff', isBot: false, me: false, position, total, avatar: null, frame: null, ...over });
const CARD = [{ strokes: 3, par: 3 }, { strokes: 2, par: 4 }, { strokes: 5, par: 4 }];

function finalModel(over = {}) {
  const log = { again: 0, exit: 0, claim: 0 };
  const model = {
    state: 'final', mode: 'live', tier: TIER, card: CARD, pars: CARD.map((x) => x.par), status: 'settled',
    me: { position: 1, of: 4, payout: 21.6, total: 10 }, winnerTotal: 10,
    ranking: [row('me', 1, 10, { me: true, payout: 21.6 }), row('b', 2, 11), row('c', 3, 12), row('d', 4, 13), row('bot', '–', 14, { isBot: true })],
    tiebreak: null, lastHole: null, money: { pot: 24, commission: 2.4, prize: 21.6 },
    gained: { xp: 250, levelBefore: 3, level: { level: 4, into: 30, need: 100 } },
    prestige: null, streak: 2, pendingRewards: 1,
    actions: { onAgain: () => { log.again++; }, onExit: () => { log.exit++; }, onClaim: async () => { log.claim++; return 0; } },
    hooks: { enter: () => { log.enter = (log.enter ?? 0) + 1; }, medal: () => { log.medal = (log.medal ?? 0) + 1; }, coins: () => { log.coins = (log.coins ?? 0) + 1; } },
    ...over,
  };
  return { model, log };
}

const waitingModel = (pending) => ({
  state: 'waiting', mode: 'live', tier: TIER, card: CARD, pars: CARD.map((x) => x.par),
  pending: pending.map((id) => row(id, '–', 0)), clock: { secs: 30, at: Date.now() }, provisional: { position: 1 }, round: 'done',
  actions: { onExit() {} },
});

const holeModel = (over = {}) => ({
  state: 'hole', mode: 'practice', tier: { id: 'practice', name: 'Práctica', entryFee: 0 },
  card: [{ strokes: 2, par: 3 }, null, null], pars: [3, 3, 3], hole: { index: 0, holes: 3, par: 3, strokes: 2, dq: false, distance: null },
  standings: [row('me', 1, 2, { me: true }), row('b', 2, 3)], actions: { onNext() {}, nextNumber: null }, ...over,
});

// cada pantalla montada se cierra al acabar su test aunque falle: una abierta seguiría escuchando teclas en el siguiente
const mounted = [];
afterEach(() => { mounted.splice(0).forEach((v) => v.close()); });

function mountIn(model) {
  const root = dom.doc.createElement('main');
  dom.body.append(root);
  const view = mountResultScreen(root, model);
  mounted.push(view);
  return { view, root };
}

test('final con victoria: premio con moneda, nivel, detalles con racha y legal; sin «siguiente objetivo»', () => {
  const { model } = finalModel();
  const { view } = mountIn(model);
  const el = view.el;
  assert.equal(el.querySelector('.rs-kicker').textContent, 'VICTORIA');
  assert.equal(el.querySelector('#rs-title').textContent, '¡Has ganado!');
  assert.ok(el.querySelector('.rs-money'));
  assert.ok(el.querySelector('.rs-level') && el.querySelector('.rs-details'), 'franjas de nivel y detalles');
  assert.match(el.querySelector('.rs-level').textContent, /¡Nivel 4!/);
  assert.match(el.querySelector('.rs-details').textContent, /Racha de 2 victorias/);
  assert.ok(el.querySelector('.rs-level .rs-claim'), 'recompensas pendientes en la franja de nivel');
  assert.equal(el.querySelector('.rs-next') === null, true);
  assert.doesNotMatch(el.textContent, /siguiente objetivo/i);
  assert.match(el.querySelector('.rs-legal').textContent, /Bote 24 · comisión 2\.40 · premio 21\.60 · los bots no cuentan/);
  assert.ok(el.classList.contains('tier--silver'));
  assert.ok(!el.classList.contains('overlay'));
  assert.equal(el.getAttribute('role'), 'dialog');
  assert.match(el.querySelector('[aria-live="polite"]').textContent, /¡Has ganado!.*21\.60/);
  view.close();
});

test('final: el foco inicial va a Revancha, que lleva el precio visible; no hay cuenta atrás', () => {
  const { model } = finalModel();
  const { view } = mountIn(model);
  const again = view.el.querySelector('.rs-again');
  assert.equal(dom.doc.activeElement, again);
  assert.match(again.textContent, /Revancha/);
  assert.match(again.textContent, /5/);
  assert.equal(view.el.querySelector('.rs-tables') === null, true);
  assert.ok(view.el.querySelector('.rs-exit'));
  view.close();
});

test('final: revancha gratis en práctica y sin legal', () => {
  const { model } = finalModel({ mode: 'practice', status: 'practice', tier: { id: 'practice', name: 'Práctica', entryFee: 0 }, money: null, me: { position: 2, of: 4, payout: 0, total: 11 } });
  const { view } = mountIn(model);
  assert.match(view.el.querySelector('.rs-again').textContent, /Revancha gratis/);
  assert.equal(view.el.querySelector('.rs-legal').hidden, true);
  assert.equal(view.el.querySelector('.rs-kicker').textContent, 'PARTIDA DE PRÁCTICA');
  assert.match(view.el.querySelector('.rs-prize').textContent, /Sin dinero en juego/);
  view.close();
});

test('final: derrota en 2.º con frase de casi y bote apagado', () => {
  const { model } = finalModel({ me: { position: 2, of: 4, payout: 0, total: 11 }, winnerTotal: 10, ranking: [row('a', 1, 10), row('me', 2, 11, { me: true })] });
  const { view } = mountIn(model);
  assert.equal(view.el.querySelector('.rs-kicker').textContent, '2.º PUESTO');
  assert.equal(view.el.querySelector('#rs-title').textContent, 'A 1 golpe de la victoria');
  assert.ok(view.el.querySelector('.rs-pot'));
  assert.equal(view.el.querySelector('.rs-money'), null);
  assert.ok(view.el.classList.contains('rs--tone-close'));
  view.close();
});

test('final cancelada: entrada devuelta, sin filas de marcador y con la nota de la devolución', () => {
  const { model } = finalModel({ status: 'cancelled', me: { position: 1, of: 4, payout: 0, total: 9 }, money: null, gained: null });
  const { view } = mountIn(model);
  assert.equal(view.el.querySelector('.rs-kicker').textContent, 'ENTRADA DEVUELTA');
  assert.match(view.el.querySelector('.rs-prize').textContent, /devuelto la entrada/);
  assert.equal(view.el.querySelectorAll('.rs-sb-row').length, 0, 'ninguna fila inventada en el marcador');
  assert.match(view.el.querySelector('.rs-board .rs-board-note')?.textContent ?? '', /devuelto la entrada/, 'nota de la devolución');
  assert.equal(view.el.querySelector('.rs-legal').textContent, 'Los bots no cuentan para el premio.');
  view.close();
});

test('final sin gained: «XP ya sumada» y ninguna cifra de XP', () => {
  const { model } = finalModel({ gained: null });
  const { view } = mountIn(model);
  const text = view.el.querySelector('.rs-progress').textContent;
  assert.match(text, /La XP de esta partida ya se sumó/);
  assert.doesNotMatch(text, /\+\d+ XP/);
  view.close();
});

test('desempate: casilla extra con la distancia y la posición', () => {
  const { model } = finalModel({ tiebreak: { mine: 0.84, best: 0.84, position: 1 } });
  const { view } = mountIn(model);
  assert.match(view.el.querySelector('.rs-card').textContent, /Desempate · 0\.84 m/);
  assert.match(view.el.querySelector('.rs-card').textContent, /1\.º en el desempate/);
  view.close();
});

test('final de práctica con franja del último hoyo', () => {
  const { model } = finalModel({ mode: 'practice', status: 'practice', money: null, lastHole: { strokes: 3, par: 4, dq: false } });
  const { view } = mountIn(model);
  assert.match(view.el.querySelector('.rs-strip').textContent, /Último hoyo: ¡Birdie!/);
  view.close();
});

test('waiting → final con update() mantiene la misma raíz y cambia de estado', () => {
  const root = dom.doc.createElement('main');
  dom.body.append(root);
  const view = mountResultScreen(root, waitingModel(['x', 'y']));
  const el = view.el;
  assert.ok(el.classList.contains('rs--waiting'));
  assert.equal(el.querySelector('#rs-title').textContent, 'Esperando a 2 jugadores');
  assert.equal(el.querySelectorAll('.rs-pending li').length, 2);
  assert.match(el.querySelector('.rs-clock').textContent, /Quedan \d+ s para que acabe el hoyo/);
  assert.match(el.querySelector('.rs-prov').textContent, /De momento vas 1\.º \(provisional\)/);
  assert.match(el.textContent, /Si alguien se desconecta/);
  assert.equal(el.querySelectorAll('.rs-actions button').length, 1);
  // cambia quién falta: se repinta en el sitio
  const titleNode = el.querySelector('#rs-title');
  view.update(waitingModel(['x']));
  assert.equal(el.querySelector('#rs-title'), titleNode, 'sin recrear nodos');
  assert.equal(titleNode.textContent, 'Esperando a 1 jugador');
  assert.equal(el.querySelectorAll('.rs-pending li').length, 1);
  view.update(waitingModel([]));
  assert.equal(titleNode.textContent, 'Cerrando la partida…');
  // llega el resultado
  const { model } = finalModel();
  view.update(model);
  assert.equal(view.el, el);
  assert.ok(el.classList.contains('rs--final'));
  assert.ok(!el.classList.contains('rs--waiting'));
  assert.equal(el.parentNode, root);
  assert.equal(dom.doc.activeElement, el.querySelector('.rs-again'));
  view.close();
});

test('hole de práctica: título del hoyo, tarjeta con pendientes, clasificación y «Siguiente hoyo»', () => {
  const { view } = mountIn(holeModel());
  const el = view.el;
  assert.equal(el.querySelector('#rs-title').textContent, '¡Birdie!');
  assert.match(el.querySelector('.rs-sub').textContent, /2 golpes · par 3/);
  assert.equal(el.querySelectorAll('.rs-hole--pending').length, 2);
  assert.equal(el.querySelectorAll('.rs-rank').length, 2);
  assert.match(el.querySelector('.rs-actions').textContent, /Siguiente hoyo/);
  view.close();
});

test('hole de Modo Libre: acciones y desempate con la distancia a la diana', () => {
  const log = {};
  const m = holeModel({
    mode: 'free', tier: null, standings: null, card: [{ strokes: 1, par: 1 }], pars: [1],
    hole: { index: 0, holes: 1, par: 1, strokes: 1, dq: false, distance: 0.456 },
    actions: { onNext: () => { log.next = 1; }, onRetry: () => { log.retry = 1; }, onMap: () => { log.map = 1; }, onExit: () => { log.exit = 1; }, nextNumber: 4 },
  });
  const { view } = mountIn(m);
  assert.equal(view.el.querySelector('#rs-title').textContent, 'A 0.46 m de la diana');
  assert.ok(view.el.classList.contains('tier--practice'));
  for (const sel of ['.rs-next-hole', '.rs-retry', '.rs-map', '.rs-exit']) assert.ok(view.el.querySelector(sel), sel);
  assert.match(view.el.querySelector('.rs-next-hole').textContent, /Siguiente hoyo \(4\)/);
  view.close();
});

test('hoyo en uno: etiqueta y tono ace en la pantalla, sin chispas de fondo', () => {
  const m = holeModel({ hole: { index: 0, holes: 3, par: 3, strokes: 1, dq: false, distance: null }, card: [{ strokes: 1, par: 3 }, null, null] });
  const { view } = mountIn(m);
  assert.equal(view.el.querySelector('#rs-title').textContent, '¡Hoyo en uno!');
  assert.ok(view.el.classList.contains('rs--tone-ace'));
  assert.equal(view.el.querySelector('.rs-sparks') === null, true);
  view.close();
});

test('hoyo descalificado: fuera de tiempo', () => {
  const m = holeModel({ hole: { index: 1, holes: 3, par: 3, strokes: 8, dq: true, distance: null } });
  const { view } = mountIn(m);
  assert.equal(view.el.querySelector('#rs-title').textContent, 'Fuera de tiempo');
  assert.match(view.el.querySelector('.rs-sub').textContent, /Se apuntan 8 golpes/);
  view.close();
});

test('los botones no responden durante la entrada y sí después; doble clic cuenta una vez', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const { model, log } = finalModel();
    const { view } = mountIn(model);
    const again = view.el.querySelector('.rs-again');
    again.click();
    assert.equal(log.again, 0, 'inerte durante la entrada');
    assert.ok(view.el.classList.contains('rs--skip'), 'el toque adelanta las animaciones');
    mock.timers.tick(1000);
    again.click();
    again.click();
    assert.equal(log.again, 1, 'doble clic: una sola vez');
    assert.equal(again.disabled, true);
    view.close();
  } finally { mock.timers.reset(); }
});

test('hooks de sonido: enter al montar el final, medalla a los 200 ms y monedas con premio', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const { model, log } = finalModel();
    const { view } = mountIn(model);
    assert.equal(log.enter, 1);
    assert.equal(log.medal, undefined);
    mock.timers.tick(250);
    assert.equal(log.medal, 1);
    mock.timers.tick(600);
    assert.equal(log.coins, 1);
    view.close();
  } finally { mock.timers.reset(); }
});

test('Esc y Espacio se paran (no llegan al juego); Enter fuera de un control no pulsa nada (Q1)', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const { model, log } = finalModel();
    const { view } = mountIn(model);
    mock.timers.tick(1000);
    assert.ok(view.el.querySelector('.rs-actions .rs-again') && view.el.querySelector('.rs-actions .rs-exit'));
    const esc = dom.doc.dispatchKey('keydown', { code: 'Escape', target: dom.body });
    assert.equal(esc.stopped, true);
    assert.equal(esc.defaultPrevented, true);
    const space = dom.doc.dispatchKey('keydown', { code: 'Space', target: dom.body });
    assert.equal(space.stopped, true);
    assert.deepEqual([log.again, log.exit], [0, 0], 'Esc no sale al lobby ni Espacio pide revancha');
    const enter = dom.doc.dispatchKey('keydown', { code: 'Enter', target: dom.body });
    assert.equal(enter.stopped, true);
    assert.deepEqual([log.again, log.exit], [0, 0], 'Enter sobre el cuerpo no paga Revancha ni sale');
    view.close();
  } finally { mock.timers.reset(); }
});

test('close() quita el listener de teclado, la raíz y avisa; es idempotente', () => {
  const before = dom.win.listenerCount('keydown');
  let closed = 0;
  const { model } = finalModel({ onClose: () => { closed++; } });
  const { view, root } = mountIn(model);
  assert.equal(dom.win.listenerCount('keydown'), before + 1);
  view.close();
  assert.equal(dom.win.listenerCount('keydown'), before);
  assert.equal(view.isOpen, false);
  assert.equal(root.children.length, 0);
  view.close();
  assert.equal(closed, 1);
  view.update(model); // tras cerrar no pinta nada
  assert.equal(root.children.length, 0);
});

test('«Abrir» recompensas llama a onClaim y repinta el bloque sin pendientes', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const { model, log } = finalModel();
    const { view } = mountIn(model);
    mock.timers.tick(1000);
    view.el.querySelector('.rs-claim').click();
    await new Promise((r) => setImmediate(r));
    assert.equal(log.claim, 1);
    assert.doesNotMatch(view.el.querySelector('.rs-progress').textContent, /Tienes/);
    view.close();
  } finally { mock.timers.reset(); }
});

test('aviso de desempate: VS, título, botón y barra de cuenta atrás; onPlay solo una vez', () => {
  let n = 0;
  const tied = [row('me', 1, 7, { me: true }), row('b', 1, 7)];
  const el = tiebreakNotice({ tier: TIER, tied, total: 7, meTied: true, autoSecs: 5, onPlay: () => { n++; } });
  assert.ok(el.classList.contains('overlay'));
  assert.match(el.textContent, /¡Empate a 7!/);
  assert.match(el.querySelector('.next').textContent, /Jugar desempate/);
  assert.ok(el.querySelector('.rs-tie-bar'));
  el.querySelector('.next').click();
  el.querySelector('.next').click();
  assert.equal(n, 1);
  const watch = tiebreakNotice({ tier: TIER, tied, total: 7, meTied: false, autoSecs: null, onPlay() {} });
  assert.match(watch.querySelector('.next').textContent, /Ver desempate/);
  assert.equal(watch.querySelector('.rs-tie-bar'), null);
});

test('CSS del resultado: solo transform/opacity, sin backdrop-filter, con reduced-motion y doc-hidden', () => {
  const css = readFileSync(new URL('../src/ui/resultScreen.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assertAnimationRules(css);
});
