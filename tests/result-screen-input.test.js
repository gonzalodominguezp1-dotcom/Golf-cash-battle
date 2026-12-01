// Teclado, bloqueo inicial y acciones de la ResultScreen: ninguna tecla ni clic perdido puede lanzar una revancha de pago.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { installMiniDom } from './helpers/miniDom.js';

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
    ranking: [row('me', 1, 10, { me: true, payout: 21.6 }), row('b', 2, 11), row('c', 3, 12)],
    tiebreak: null, lastHole: null, money: { pot: 24, commission: 2.4, prize: 21.6 },
    gained: null, prestige: null, streak: 0, pendingRewards: 2,
    actions: { onAgain: () => { log.again++; }, onExit: () => { log.exit++; }, onClaim: async () => { log.claim++; return 0; } },
    ...over,
  };
  return { model, log };
}

const waitingModel = (pending, over = {}) => ({
  state: 'waiting', mode: 'live', tier: TIER, card: CARD, pars: CARD.map((x) => x.par),
  pending: pending.map((id) => row(id, '–', 0)), clock: null, provisional: null, round: 'done',
  actions: { onExit() {} }, ...over,
});

const flush = () => new Promise((r) => setImmediate(r));

/** Con el reloj simulado: deja correr `fn` y lo desmonta todo aunque falle (así un fallo no arrastra a los demás). */
async function clocked(fn) {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const views = [];
  const nodes = [];
  const gameKeys = [];
  const onGameKey = (e) => gameKeys.push(e.code); // como GolfGame: keydown en window, fase de burbuja
  dom.win.addEventListener('keydown', onGameKey);
  const add = (n) => { dom.body.append(n); nodes.push(n); return n; };
  try {
    await fn({
      mount: (model) => {
        const view = mountResultScreen(add(dom.doc.createElement('main')), model);
        views.push(view);
        return view;
      },
      layer: (html) => {
        const box = dom.doc.createElement('div');
        box.innerHTML = html;
        return add(box.firstElementChild);
      },
      tick: (ms) => mock.timers.tick(ms),
      gameKeys,
    });
  } finally {
    views.forEach((v) => v.close());
    nodes.forEach((n) => n.remove());
    dom.win.removeEventListener('keydown', onGameKey);
    dom.doc.activeElement = dom.body;
    mock.timers.reset();
  }
}

const PRESSES = {
  clic: (v) => v.el.querySelector('.rs-again').click(),
  'Enter con el foco en el botón': (v) => { v.el.querySelector('.rs-again').focus(); dom.doc.pressKey('Enter'); },
};

// ---------- bloqueo inicial ----------

for (const [name, press] of Object.entries(PRESSES)) {
  test(`bloqueo inicial (${name}): nada a 899 ms, responde a 901 ms`, () => clocked(async ({ mount, tick }) => {
    const { model, log } = finalModel();
    const view = mount(model);
    tick(899);
    press(view);
    assert.equal(log.again, 0);
    tick(2);
    press(view);
    assert.equal(log.again, 1);
  }));

  for (const before of [100, 600, 5000]) {
    test(`waiting → final tras ${before} ms (${name}): vuelve a bloquear 900 ms completos`, () => clocked(async ({ mount, tick }) => {
      const view = mount(waitingModel(['x']));
      tick(before);
      const { model, log } = finalModel();
      view.update(model);
      tick(899);
      assert.ok(view.el.classList.contains('is-arming'));
      press(view);
      assert.equal(log.again, 0);
      tick(2);
      press(view);
      assert.equal(log.again, 1);
    }));
  }
}

test('waiting → final: la animación de entrada dura completa (se cancela el temporizador anterior)', () => clocked(async ({ mount, tick }) => {
  const view = mount(waitingModel(['x']));
  tick(1000);
  view.update(finalModel().model);
  tick(1000); // aquí vencía el de la primera entrada (1700 ms)
  assert.ok(view.el.classList.contains('rs--enter'));
  tick(701);
  assert.ok(!view.el.classList.contains('rs--enter'));
}));

// ---------- capas de encima y acciones en marcha ----------

for (const html of ['<div class="sr-root"></div>', '<div class="overlay"></div>', '<div class="tut-root"></div>', '<div role="alertdialog"></div>']) {
  test(`con ${html} encima, el resultado no actúa ni frena teclas`, () => clocked(async ({ mount, layer, tick }) => {
    const { model, log } = finalModel();
    const view = mount(model);
    tick(2000);
    const top = layer(html);
    for (const code of ['Enter', 'Escape', 'Space']) {
      for (const repeat of [false, true]) {
        const ev = dom.doc.dispatchKey('keydown', { code, repeat, target: dom.body });
        assert.equal(ev.stopped, undefined, `${code} llega a la capa de encima`);
        assert.equal(ev.defaultPrevented, false);
      }
    }
    // el foco se quedó en Revancha, debajo de la capa: el clic que genera el navegador tampoco cuenta
    view.el.querySelector('.rs-again').focus();
    dom.doc.pressKey('Enter');
    view.el.querySelector('.rs-again').click();
    assert.equal(log.again, 0);
  }));

  for (const [name, press] of Object.entries(PRESSES)) {
    test(`al desaparecer ${html} (${name}): nada a 899 ms, responde a 901 ms`, () => clocked(async ({ mount, layer, tick }) => {
      const { model, log } = finalModel();
      const view = mount(model);
      tick(2000);
      const top = layer(html);
      await flush();
      tick(5000);
      top.remove();
      await flush();
      tick(899);
      press(view);
      assert.equal(log.again, 0);
      tick(2);
      press(view);
      assert.equal(log.again, 1);
    }));
  }
}

test('cerrar una capa por su clase (is-closing) cuenta como que desaparece; quitar después el nodo ya no rearma', () => clocked(async ({ mount, layer, tick }) => {
  const { model, log } = finalModel();
  const view = mount(model);
  tick(2000);
  const top = layer('<div class="pause" role="alertdialog"></div>');
  await flush();
  top.classList.add('is-closing');
  await flush();
  tick(160);
  top.remove();
  await flush();
  tick(739);
  view.el.querySelector('.rs-again').click();
  assert.equal(log.again, 0);
  tick(2);
  view.el.querySelector('.rs-again').click();
  assert.equal(log.again, 1);
}));

/** Como showSkinReveal: al cerrarlo devuelve el foco y resuelve (o falla), y `.sr-root` sigue a la vista 220 ms. */
async function claimWithReveal({ mount, layer, tick }, settle) {
  const { model, log } = finalModel();
  let claim;
  model.actions.onClaim = () => new Promise((resolve, reject) => { claim = { resolve, reject }; });
  const view = mount(model);
  tick(2000);
  const opener = view.el.querySelector('.rs-claim');
  opener.focus();
  opener.click();
  const reveal = layer('<div class="sr-root"><button type="button">Continuar</button></div>');
  reveal.querySelector('button').focus();
  await flush();
  tick(4000);
  opener.focus();
  settle(claim);
  await flush();
  tick(220);
  reveal.remove();
  await flush();
  return { view, log };
}

const CLAIMS = {
  'sin más recompensas': (c) => c.resolve(0),
  'con recompensas por abrir': (c) => c.resolve(1),
  fallida: (c) => c.reject(new Error('sin red')),
};
for (const [how, settle] of Object.entries(CLAIMS)) {
  for (const [name, press] of Object.entries(PRESSES)) {
    test(`reclamación ${how} (${name}): 900 ms desde que se retira el reveal y el foco no va a la revancha`, async (tc) => {
      const errors = tc.mock.method(console, 'error', () => {});
      await clocked(async (x) => {
        const { view, log } = await claimWithReveal(x, settle);
        assert.ok(dom.doc.activeElement !== dom.body && view.el.contains(dom.doc.activeElement), 'el foco vuelve al resultado');
        assert.notEqual(dom.doc.activeElement, view.el.querySelector('.rs-again'));
        x.tick(1); // 221 ms después de cerrar el reveal
        press(view);
        x.tick(898);
        press(view);
        assert.equal(log.again, 0, '899 ms desde la retirada');
        x.tick(2);
        press(view);
        assert.equal(log.again, 1, '901 ms desde la retirada');
      });
      assert.equal(errors.mock.callCount(), how === 'fallida' ? 1 : 0);
    });
  }
}

test('una reclamación que falla sin llegar a taparse también rearma y «Abrir» sigue ahí', async (tc) => {
  tc.mock.method(console, 'error', () => {});
  await clocked(async ({ mount, tick }) => {
    const { model, log } = finalModel();
    model.actions.onClaim = async () => { throw new Error('sin red'); };
    const view = mount(model);
    tick(2000);
    view.el.querySelector('.rs-claim').click();
    await flush();
    assert.equal(dom.doc.activeElement, view.el);
    assert.equal(view.el.querySelector('.rs-claim').disabled, false);
    tick(899);
    view.el.querySelector('.rs-again').click();
    assert.equal(log.again, 0);
    tick(2);
    view.el.querySelector('.rs-again').click();
    assert.equal(log.again, 1);
  });
});

test('al cerrar el resultado deja de vigilar las capas', () => clocked(async ({ mount }) => {
  const before = dom.observerCount();
  const view = mount(finalModel().model);
  assert.equal(dom.observerCount(), before + 1);
  view.close();
  assert.equal(dom.observerCount(), before);
}));

test('mientras se reclaman recompensas no se ejecuta nada más y «Abrir» no se repite', () => clocked(async ({ mount, tick }) => {
  const { model, log } = finalModel();
  let finish;
  let claims = 0;
  model.actions.onClaim = () => { claims++; return new Promise((r) => { finish = r; }); };
  const view = mount(model);
  tick(2000);
  view.el.querySelector('.rs-claim').click();
  assert.equal(view.busy, true);
  view.el.querySelector('.rs-claim').click();
  assert.equal(claims, 1);
  assert.equal(view.el.querySelector('.rs-tables') === null, true);
  for (const sel of ['.rs-again', '.rs-exit']) {
    assert.equal(view.el.querySelector(sel).disabled, true, `${sel} desactivado`);
    view.el.querySelector(sel).click();
  }
  for (const code of ['Enter', 'Escape']) {
    assert.equal(dom.doc.dispatchKey('keydown', { code, target: dom.body }).stopped, undefined, code);
  }
  assert.deepEqual([log.again, log.exit], [0, 0]);
  finish(1);
  await flush();
  assert.equal(view.busy, false);
  assert.match(view.el.querySelector('.rs-progress').textContent, /Tienes 1 recompensa/);
  tick(901); // reclamar vuelve a bloquear los botones
  view.el.querySelector('.rs-again').click();
  assert.equal(log.again, 1);
}));

test('si reclamar no devuelve un número, «Abrir» vuelve a estar disponible', () => clocked(async ({ mount, tick }) => {
  const { model } = finalModel();
  model.actions.onClaim = async () => undefined;
  const view = mount(model);
  tick(2000);
  view.el.querySelector('.rs-claim').click();
  await flush();
  assert.equal(view.el.querySelector('.rs-claim').disabled, false);
}));

test('una acción en marcha bloquea las demás; si acaba sin cambiar de pantalla, los botones vuelven', () => clocked(async ({ mount, tick }) => {
  const { model, log } = finalModel();
  let finish;
  let again = 0;
  model.actions.onAgain = () => { again++; return new Promise((r) => { finish = r; }); };
  const view = mount(model);
  tick(2000);
  view.el.querySelector('.rs-again').click();
  for (const sel of ['.rs-again', '.rs-claim', '.rs-exit']) view.el.querySelector(sel).click();
  assert.deepEqual([again, log.claim, log.exit], [1, 0, 0]);
  finish();
  await flush();
  assert.equal(view.isOpen, true);
  assert.equal(view.el.querySelector('.rs-again').disabled, false);
}));

// ---------- teclas ----------

test('una tecla mantenida (repeat) nunca pulsa nada, ni con el foco en el botón', () => clocked(async ({ mount, tick, gameKeys }) => {
  const { model, log } = finalModel();
  const view = mount(model);
  tick(2000);
  view.el.querySelector('.rs-again').focus();
  const ev = dom.doc.pressKey('Enter', { repeat: true });
  assert.equal(ev.defaultPrevented, true, 'sin esto el navegador genera el clic');
  dom.doc.pressKey('Enter', { repeat: true, target: dom.body });
  assert.equal(dom.doc.pressKey('Space', { repeat: true }).defaultPrevented, true);
  assert.equal(log.again, 0);
  assert.deepEqual(gameKeys, []);
}));

test('Espacio nunca llega al juego y sigue pulsando el botón con foco', () => clocked(async ({ mount, tick, gameKeys }) => {
  const { model, log } = finalModel();
  let finish;
  model.actions.onExit = () => { log.exit++; return new Promise((r) => { finish = r; }); };
  const view = mount(model);
  tick(2000);
  assert.equal(dom.doc.pressKey('Space', { target: dom.body }).defaultPrevented, true);
  assert.deepEqual([log.again, log.exit], [0, 0], 'Espacio fuera de un botón no pulsa nada');
  // evento lanzado sobre el propio window: los dos listeners están en el mismo nodo
  assert.equal(dom.doc.dispatchKey('keydown', { code: 'Space', target: dom.win }).stoppedNow, true);
  view.el.querySelector('.rs-exit').focus(); // Lobby
  assert.equal(dom.doc.pressKey('Space').defaultPrevented, false);
  assert.deepEqual([log.again, log.exit], [0, 1]);
  dom.doc.pressKey('Space', { target: dom.body }); // con la acción en marcha tampoco llega
  assert.deepEqual(gameKeys, []);
  finish();
}));

test('con el foco en el marcador, ni Enter ni Espacio pulsan Revancha ni Lobby (y no llegan al juego)', () => clocked(async ({ mount, tick, gameKeys }) => {
  const { model, log } = finalModel();
  const view = mount(model);
  tick(2000);
  const board = view.el.querySelector('.rs-board');
  assert.equal(board.getAttribute('tabindex'), '0', 'el marcador es enfocable');
  board.focus();
  for (const code of ['Enter', 'Space']) {
    dom.doc.pressKey(code);
    dom.doc.pressKey(code, { target: board.querySelector('tbody th[scope="row"]') }); // dentro de la tabla
  }
  assert.deepEqual([log.again, log.exit], [0, 0]);
  assert.deepEqual(gameKeys, []);
  // Enter fuera de un control no pulsa nada, ni siquiera ya armado (Q1: la revancha cuesta monedas)
  tick(1000);
  dom.doc.pressKey('Enter', { target: dom.body });
  assert.equal(log.again, 0);
}));

for (const [name, touch] of Object.entries({
  isOpen: (v) => v.isOpen,
  update: (v) => v.update(finalModel().model),
  Enter: () => dom.doc.pressKey('Enter', { target: dom.body }),
})) {
  test(`con el nodo fuera del documento (${name}) no actúa, se destruye y suelta sus escuchas`, async () => {
    const before = dom.win.listenerCount('keydown');
    await clocked(async ({ mount, tick }) => {
      const during = dom.win.listenerCount('keydown');
      let closed = 0;
      const { model, log } = finalModel({ onClose: () => { closed++; } });
      const view = mount(model);
      tick(2000);
      view.el.parentNode.remove(); // el router repinta #app
      touch(view);
      assert.equal(dom.win.listenerCount('keydown'), during);
      assert.equal(log.again, 0);
      assert.equal(closed, 1);
      assert.equal(view.isOpen, false);
    });
    assert.equal(dom.win.listenerCount('keydown'), before);
  });
}

// ---------- espera ----------

test('espera con la ronda abierta: avisa del desempate, no promete el premio y ni el foco ni Enter van a «Salir»', () => clocked(async ({ mount, tick }) => {
  let exits = 0;
  const view = mount(waitingModel(['x'], { round: 'open', actions: { onExit: () => { exits++; } } }));
  tick(2000);
  const exit = view.el.querySelector('.rs-exit');
  assert.match(view.el.textContent, /empate.*desempate.*renuncias/);
  assert.doesNotMatch(view.el.textContent, /el premio te llega/);
  assert.notEqual(dom.doc.activeElement, exit);
  assert.ok(view.el.contains(dom.doc.activeElement));
  dom.doc.pressKey('Enter');
  dom.doc.pressKey('Enter', { target: dom.body });
  assert.equal(exits, 0);
  exit.click();
  assert.equal(exits, 1);
  await flush();
  // el servidor te da por terminado: cambian el texto y el botón en el sitio
  const title = view.el.querySelector('#rs-title');
  view.update(waitingModel(['x'], { round: 'closing' }));
  assert.doesNotMatch(view.el.textContent, /el premio te llega|renuncias/);
  view.update(waitingModel(['x'], { round: 'done' }));
  assert.equal(view.el.querySelector('#rs-title'), title, 'sin recrear nodos');
  assert.match(view.el.textContent, /Si sales antes del final, el premio te llega igual, pero no sumas la XP, la victoria ni la racha/);
  assert.ok(view.el.querySelector('.rs-exit').classList.contains('primary'));
}));

for (const round of ['open', 'closing', 'done']) {
  test(`espera (${round}): ni el foco ni Enter sobre body van a «Salir»; con el foco puesto en él, Enter sale`, () => clocked(async ({ mount, tick }) => {
    let exits = 0;
    const view = mount(waitingModel(['x'], { round, actions: { onExit: () => { exits++; } } }));
    assert.equal(dom.doc.activeElement === view.el, true, 'el foco está en la pantalla');
    tick(2000);
    dom.doc.pressKey('Enter');
    dom.doc.pressKey('Enter', { target: dom.body });
    assert.equal(exits, 0);
    view.el.querySelector('.rs-exit').focus();
    dom.doc.pressKey('Enter');
    assert.equal(exits, 1);
  }));
}

for (const [from, to] of [['open', 'closing'], ['closing', 'done'], ['open', 'done']]) {
  test(`espera ${from} → ${to}: vuelve a bloquear 900 ms y el foco va a la pantalla`, () => clocked(async ({ mount, tick }) => {
    let exits = 0;
    const model = (round) => waitingModel(['x'], { round, actions: { onExit: () => { exits++; } } });
    const view = mount(model(from));
    tick(2000);
    dom.doc.activeElement = dom.body; // el foco estaba en la pregunta, que se acaba de cerrar
    view.update(model(to));
    assert.equal(dom.doc.activeElement === view.el, true, 'el foco está en la pantalla');
    const press = () => { view.el.querySelector('.rs-exit').focus(); dom.doc.pressKey('Enter'); };
    tick(899);
    press();
    view.update(model(to)); // el refresco de cada segundo no vuelve a bloquear
    assert.equal(exits, 0);
    tick(2);
    press();
    assert.equal(exits, 1);
  }));
}

test('reloj de la espera: cuenta, desaparece al llegar a 0 y no está en una región anunciada', () => clocked(async ({ mount, tick }) => {
  const model = waitingModel(['x'], { clock: { secs: 2, at: Date.now() } });
  const view = mount(model);
  const clock = view.el.querySelector('.rs-clock');
  assert.match(clock.textContent, /Quedan 2 s/);
  for (let n = clock; n; n = n.parentNode) assert.equal(n.getAttribute?.('aria-live') ?? null, null);
  tick(2000);
  view.update({ ...model });
  assert.equal(clock.hidden, true);
  assert.equal(clock.textContent, '');
  const late = mount(waitingModel(['x'], { clock: { secs: 0, at: Date.now() } }));
  assert.doesNotMatch(late.el.textContent, /Quedan/);
}));

test('se anuncian el veredicto y el importe final, no el contador del premio', () => clocked(async ({ mount }) => {
  const view = mount(finalModel().model);
  assert.match(view.el.querySelector('[aria-live="polite"]').textContent, /¡Has ganado!.*21\.60/);
  for (let n = view.el.querySelector('.rs-money'); n; n = n.parentNode) assert.equal(n.getAttribute?.('aria-live') ?? null, null);
}));

// ---------- textos ----------

test('el nombre de un rival nunca se interpreta como HTML (marcador, espera y desempate)', () => clocked(async ({ mount }) => {
  const evil = '<img src=x onerror=alert(1)>';
  const view = mount(finalModel({ ranking: [row('me', 1, 10, { me: true }), row('b', 2, 11, { name: evil }), row('c', 3, 12)] }).model);
  const rival = view.el.querySelectorAll('.rs-board tbody tr')[1]?.querySelector('th[scope="row"]');
  assert.ok(rival, 'segunda fila del marcador con su th scope=row');
  assert.ok(rival.textContent.includes(evil), 'el nombre se ve como texto');
  assert.equal(view.el.querySelectorAll('img[onerror]').length, 0);
  const wait = mount({ ...waitingModel([]), pending: [row('x', '–', 0, { name: evil })] });
  assert.equal(wait.el.querySelectorAll('img[onerror]').length, 0);
  const tie = tiebreakNotice({ tier: TIER, tied: [row('me', 1, 7, { me: true }), row('b', 1, 7, { name: evil })], total: 7, meTied: true, onPlay() {} });
  assert.equal(tie.querySelectorAll('img[onerror]').length, 0);
}));

test('aviso de empate: «vais» si juegas tú, «van» si no', () => {
  const ana = row('b', 1, 7, { name: 'Ana' });
  const mine = tiebreakNotice({ tier: TIER, tied: [row('me', 1, 7, { me: true }), ana], total: 7, meTied: true, onPlay() {} });
  assert.match(mine.querySelector('.sub').textContent, /^Tú y Ana vais al desempate/);
  const theirs = tiebreakNotice({ tier: TIER, tied: [ana, row('c', 1, 7, { name: 'Leo' })], total: 7, meTied: false, onPlay() {} });
  assert.match(theirs.querySelector('.sub').textContent, /^Ana y Leo van al desempate/);
});

test('perder por 4 golpes o más enseña tu mejor hoyo; por 3 o ganando, no', () => clocked(async ({ mount }) => {
  const prize = (over) => mount(finalModel(over).model).el.querySelector('.rs-prize').textContent;
  const lost = (total) => ({ me: { position: 4, of: 4, payout: 0, total }, winnerTotal: 10, ranking: [row('a', 1, 10), row('me', 4, total, { me: true })] });
  assert.match(prize(lost(14)), /Tu mejor hoyo: ¡Eagle en el 2!/);
  assert.match(prize({ ...lost(14), status: 'practice', mode: 'practice', money: null }), /Tu mejor hoyo: ¡Eagle en el 2!/);
  assert.doesNotMatch(prize(lost(13)), /mejor hoyo/);
  assert.doesNotMatch(prize({}), /mejor hoyo/);
}));

test('la tarjeta resume los birdies', () => clocked(async ({ mount }) => {
  assert.match(mount(finalModel().model).el.querySelector('.rs-total').textContent, /Birdies 1/);
}));

test('el brillo de Revancha lo enciende el foco del usuario (focusin real), y se apaga al salir el foco', () => clocked(async ({ mount }) => {
  const again = mount(finalModel().model).el.querySelector('.rs-again');
  assert.equal(again.classList.contains('is-kfocus'), false, 'el foco que pone el script no enciende el brillo');
  again.dispatchEvent({ type: 'focusin' });
  assert.equal(again.classList.contains('is-kfocus'), true, 'foco de usuario: brilla');
  again.dispatchEvent({ type: 'focusout' });
  assert.equal(again.classList.contains('is-kfocus'), false, 'al salir el foco, se apaga');
}));

test('Q2: una pulsación que empieza bloqueada no cuenta aunque se suelte ya desbloqueada (Espacio y puntero)', () => clocked(async ({ mount, tick }) => {
  const { model, log } = finalModel();
  const view = mount(model);
  const again = view.el.querySelector('.rs-again');
  again.focus();
  // Espacio bajado con el bloqueo puesto; el clic del navegador llega al soltar, ya a 950 ms
  dom.doc.dispatchKey('keydown', { code: 'Space', target: again });
  tick(950);
  again.click();
  assert.equal(log.again, 0, 'Espacio bajado bloqueado: al soltar no paga');
  // la misma pulsación con el bloqueo ya quitado sí cuenta
  dom.doc.dispatchKey('keydown', { code: 'Space', target: again });
  again.click();
  assert.equal(log.again, 1, 'Espacio bajado desbloqueado: sí');
  // puntero: mismo criterio, en otra pantalla con su propio contador
  const other = finalModel();
  const v2 = mount(other.model);
  const again2 = v2.el.querySelector('.rs-again');
  again2.dispatchEvent({ type: 'pointerdown' });
  tick(950);
  again2.click();
  assert.equal(other.log.again, 0, 'el puntero bajado bloqueado no cuenta');
  again2.dispatchEvent({ type: 'pointerdown' });
  again2.click();
  assert.equal(other.log.again, 1, 'el puntero bajado desbloqueado sí');
}));
