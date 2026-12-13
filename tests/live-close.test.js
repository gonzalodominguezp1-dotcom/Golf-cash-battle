// Final de una partida en vivo (src/match/liveClose.js) con un servidor falso: decidir, cerrar, reintentar y enseñar.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { createLiveClose } from '../src/match/liveClose.js';
import { liveRound, liveRoundOpen, waitingExit } from '../src/match/liveRules.js';

const player = (id, scores, over = {}) => ({
  id, scores, total: scores.reduce((a, b) => a + b, 0), holesPlayed: scores.length, finished: false, online: true, tiebreak: undefined, ...over,
});

/**
 * Partida de 2 hoyos, por defecto ganada y con el rival ya terminado. `server.reply` es lo que cambia en la partida la
 * próxima respuesta (o el error que da); con `server.hold`, la respuesta espera a `server.release()`.
 */
function setup({ me = player('me', [3, 3]), rivals = [player('b', [3, 4])], live: extra = {} } = {}) {
  const log = [];
  const match = { id: 't1', status: 'open', holes: 2, players: [me, ...rivals], me };
  const live = { match, finished: false, decided: false, tying: false, ...extra };
  const server = { reply: null, hold: false, release: null, inFlight: 0, maxInFlight: 0 };
  const call = (name) => async () => {
    log.push(name);
    if (name === 'finish') server.maxInFlight = Math.max(server.maxInFlight, ++server.inFlight);
    const { reply } = server;
    if (server.hold) await new Promise((r) => { server.release = r; });
    if (name === 'finish') server.inFlight--;
    if (reply instanceof Error) throw reply;
    reply?.(match);
  };
  const close = createLiveClose({
    finish: call('finish'),
    status: call('status'),
    record: () => { log.push('record'); return 'xp'; },
    stopLive: () => { log.push('stopLive'); live.stopped = true; },
    clearNotices: () => log.push('clear'),
    showWaiting: (l, pendingOf) => log.push(`waiting:${pendingOf(l.match).map((p) => p.id).join()}`),
    playTiebreak: (l, tied) => { l.tying = true; log.push(`tiebreak:${tied.map((p) => p.id).join()}`); },
    showFinal: (l, gained) => log.push(`final:${gained}`),
    showGone: () => log.push('gone'),
  });
  return { log, match, me, live, server, close, count: (name) => log.filter((l) => l === name).length };
}
const flush = () => new Promise((r) => setImmediate(r));
const settled = (m) => { m.status = 'settled'; m.me.finished = true; };
const finished = (m) => { m.me.finished = true; };
const offline = new Error('network');
const notFound = Object.assign(new Error('match_not_found'), { code: 'match_not_found' });

// ---------- decidir tras la ronda ----------

test('con un rival conectado a medias se espera; al acabar, se cierra y sale el final', async () => {
  const x = setup({ rivals: [player('b', [3])] });
  x.live.onStatus = () => x.close.decide(x.live);
  await x.close.decide(x.live);
  assert.deepEqual(x.log, ['waiting:b']);
  assert.equal(x.live.finished, false, 'la ronda sigue abierta');
  Object.assign(x.match.players[1], player('b', [3, 4]));
  x.server.reply = settled;
  x.close.beat(x.live);
  await flush();
  assert.equal(x.count('finish'), 1);
  assert.equal(x.log.at(-1), 'final:xp');
});

test('empatado en cabeza se juega el desempate y no se cierra nada', async () => {
  const x = setup({ rivals: [player('b', [2, 4])] });
  await x.close.decide(x.live);
  assert.deepEqual(x.log, ['tiebreak:me,b']);
  assert.equal(liveRound(x.live), 'open');
  x.close.beat(x.live);
  await flush();
  assert.deepEqual(x.log, ['tiebreak:me,b']);
});

test('si el servidor ya te ha cerrado la ronda, un empate no abre un desempate que rechazaría', async () => {
  const x = setup({ me: player('me', [3, 3], { finished: true }), rivals: [player('b', [2, 4])] });
  await x.close.decide(x.live);
  assert.equal(x.log.some((l) => l.startsWith('tiebreak')), false);
});

test('al cerrar la ronda, salir deja de ser abandonar desde que se pide, no desde que responde', async () => {
  const x = setup();
  x.server.hold = true;
  x.close.decide(x.live);
  await flush();
  assert.deepEqual(x.log, ['finish']);
  assert.equal(x.live.finished, true, 'stopLive no llamará a leave');
  assert.equal(liveRound(x.live), 'closing');
  assert.equal(liveRoundOpen(x.live), false);
});

test('tras enviar el desempate, salir no es abandonar y el final sale al acabar el cartel', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const x = setup({ me: player('me', [3, 3], { finished: true, tiebreak: 0.4 }), rivals: [player('b', [2, 4])] });
    x.close.tiebreakSent(x.live, () => x.log.push('banner'));
    assert.equal(x.live.finished, true);
    x.server.reply = settled;
    mock.timers.tick(1799);
    assert.deepEqual(x.log, ['banner']);
    mock.timers.tick(1);
    await flush();
    assert.deepEqual(x.log, ['banner', 'clear', 'status', 'record', 'stopLive', 'final:xp']);
    // si ya salió, ni cartel ni final
    const gone = setup({ live: { stopped: true } });
    gone.close.tiebreakSent(gone.live, () => gone.log.push('banner'));
    mock.timers.tick(5000);
    assert.deepEqual(gone.log, []);
  } finally {
    mock.timers.reset();
  }
});

// ---------- resultado ----------

test('final: primero se registra, luego stopLive y solo después se pinta', async () => {
  const x = setup();
  x.server.reply = settled;
  await x.close.showResults(x.live);
  assert.deepEqual(x.log, ['clear', 'finish', 'record', 'stopLive', 'final:xp']);
});

for (const reply of [settled, finished, offline]) {
  test(`si sale mientras responde el servidor (${reply.name || reply}), no registra ni pinta nada`, async () => {
    const x = setup();
    Object.assign(x.server, { reply, hold: true });
    const done = x.close.showResults(x.live);
    await flush();
    x.live.stopped = true;
    x.server.release();
    await done;
    assert.deepEqual(x.log, ['clear', 'finish']);
  });
}

test('si ya había salido (o no hay partida) no se llama ni a limpiar avisos', async () => {
  const x = setup({ live: { stopped: true } });
  await x.close.showResults(x.live);
  await x.close.showResults(null);
  await x.close.decide(x.live);
  assert.deepEqual(x.log, []);
});

test('con la partida abierta se espera sin stopLive; al cambiar quién falta se vuelve a mirar', async () => {
  const x = setup({ me: player('me', [3, 3], { finished: true }), rivals: [player('b', [3])] });
  await x.close.showResults(x.live);
  assert.deepEqual(x.log, ['clear', 'status', 'waiting:b']);
  x.close.beat(x.live);
  await flush();
  assert.equal(x.count('status'), 1, 'sin cambios no se repinta');
  x.match.status = 'settled';
  x.close.beat(x.live);
  await flush();
  assert.deepEqual(x.log.slice(-3), ['record', 'stopLive', 'final:xp']);
});

// ---------- qué cuesta salir de la espera ----------

test('salir de la espera: solo avisa con la ronda abierta; cerrándose o terminada, no', () => {
  const x = setup();
  const exit = () => waitingExit(x.live, (l) => `aviso de ${l.match.id}`);
  assert.deepEqual(exit(), { round: 'open', exitWarning: 'aviso de t1' });
  x.live.finished = true;
  assert.deepEqual(exit(), { round: 'closing', exitWarning: null });
  x.me.finished = true;
  assert.deepEqual(exit(), { round: 'done', exitWarning: null });
});

test('la guarda de salida pregunta solo con la ronda abierta: ni sin partida, ni en la sala, ni cerrándose', () => {
  const { live, me } = setup();
  assert.equal(liveRoundOpen(live), true);
  assert.equal(liveRoundOpen(null), false);
  assert.equal(liveRoundOpen({ ...live, searching: true }), false);
  assert.equal(liveRoundOpen({ ...live, finished: true }), false);
  me.finished = true;
  assert.equal(liveRoundOpen(live), false);
});

// ---------- cierre que falla ----------

test('si fallan los dos cierres, cada latido lo reintenta hasta que el servidor lo confirma', async () => {
  const x = setup({ rivals: [player('b', [3, 4], { finished: true }), player('c', [], { online: false })] });
  x.server.reply = offline;
  await x.close.decide(x.live);
  assert.equal(x.count('finish'), 2);
  assert.equal(liveRound(x.live), 'closing');
  x.close.beat(x.live);
  await flush();
  assert.equal(x.count('finish'), 3);
  x.server.reply = finished;
  x.close.beat(x.live);
  await flush();
  assert.equal(x.count('finish'), 4);
  x.close.beat(x.live);
  await flush();
  assert.equal(x.count('finish'), 4, 'con la ronda ya cerrada no se repite');
});

test('si el reintento cierra la partida, sale el final sin esperar al siguiente latido', async () => {
  const x = setup();
  x.server.reply = offline;
  await x.close.decide(x.live);
  x.server.reply = settled;
  x.close.beat(x.live);
  await flush();
  assert.deepEqual(x.log.slice(-3), ['record', 'stopLive', 'final:xp']);
  assert.equal(x.count('record'), 1);
});

test('nunca hay dos cierres a la vez, venga de donde venga cada uno', async () => {
  const x = setup();
  x.server.hold = true;
  x.server.reply = offline;
  x.close.decide(x.live);
  await flush();
  for (let i = 0; i < 3; i++) x.close.beat(x.live);
  x.close.showResults(x.live);
  await flush();
  assert.equal(x.count('finish'), 1);
  x.server.hold = false;
  x.server.release();
  await flush();
  x.server.hold = true;
  x.close.beat(x.live);
  x.close.beat(x.live);
  x.close.showResults(x.live);
  await flush();
  assert.equal(x.server.maxInFlight, 1);
});

for (const [why, change] of Object.entries({
  'el jugador ya salió': (x) => { x.live.stopped = true; },
  'la partida ya no está abierta': (x) => { x.match.status = 'settled'; x.live.onStatus = null; },
  'el servidor ya le da por terminado': (x) => { x.me.finished = true; },
})) {
  test(`no se reintenta si ${why}`, async () => {
    const x = setup();
    x.server.reply = offline;
    await x.close.decide(x.live);
    change(x);
    x.close.beat(x.live);
    await flush();
    assert.equal(x.count('finish'), 2);
  });
}

test('durante el hoyo o la espera con la ronda abierta, el latido no cierra nada', async () => {
  const x = setup({ rivals: [player('b', [3])] });
  x.close.beat(x.live);
  await x.close.decide(x.live);
  x.close.beat(x.live);
  await flush();
  assert.equal(x.count('finish'), 0);
});

test('match_not_found: suelta la partida, enseña el error una vez y no reintenta', async () => {
  for (const start of ['decide', 'showResults']) {
    const x = setup();
    x.server.reply = notFound;
    await x.close[start](x.live);
    x.close.beat(x.live);
    await flush();
    assert.equal(x.count('finish'), 1);
    assert.deepEqual(x.log.filter((l) => l !== 'clear'), ['finish', 'stopLive', 'gone']);
  }
  // también si llega en un reintento, y no si el jugador ya salió
  const late = setup();
  late.server.reply = offline;
  await late.close.decide(late.live);
  late.server.reply = notFound;
  late.close.beat(late.live);
  await flush();
  assert.deepEqual(late.log.slice(-2), ['stopLive', 'gone']);
  const gone = setup();
  Object.assign(gone.server, { reply: notFound, hold: true });
  gone.close.decide(gone.live);
  await flush();
  gone.live.stopped = true;
  gone.server.release();
  await flush();
  assert.equal(gone.count('gone'), 0);
});

// el primer intento decidió sin contar con un rival desconectado; si vuelve antes de que se cierre, aún puede empatar
test('el reintento no se salta un desempate: si el rival ha vuelto, se espera por él y se decide de nuevo', async () => {
  const x = setup({ rivals: [player('b', [2], { online: false })] });
  x.server.reply = offline;
  await x.close.decide(x.live);
  assert.equal(x.count('finish'), 2);
  x.match.players[1].online = true;
  x.close.beat(x.live);
  await flush();
  assert.equal(x.count('finish'), 2, 'no se cierra mientras pueda haber desempate');
  assert.equal(x.log.at(-1), 'waiting:b');
  assert.equal(liveRound(x.live), 'open', 'salir vuelve a preguntar');
  Object.assign(x.match.players[1], player('b', [2, 4]));
  x.close.beat(x.live);
  await flush();
  assert.equal(x.log.at(-1), 'tiebreak:me,b');
  assert.equal(x.count('finish'), 2);
});

test('con un hoyo rechazado o el desempate ya jugado no hay nada que decidir: el reintento cierra', async () => {
  for (const over of [{ me: player('me', [3]) }, { live: { tying: true } }]) {
    const x = setup({ rivals: [player('b', [2, 4])], ...over });
    x.server.reply = offline;
    await x.close.showResults(x.live);
    x.close.beat(x.live);
    await flush();
    assert.equal(x.count('finish'), 2);
    assert.equal(x.log.some((l) => l.startsWith('tiebreak')), false);
  }
});
