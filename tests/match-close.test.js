// Cierre de partidas: el premio y la XP, una sola vez, y nada que pintar si el jugador ya se fue.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MatchService } from '../src/match/MatchService.js';
import { RECORDED_KEY, finishLocalMatch, recordLocalHole, recordOnce, settleOnce } from '../src/match/matchClose.js';
import { roundState } from '../src/match/liveRules.js';

/** Mesa local de pago de 2 jugadores con los totales dados; `paid` apunta cada premio abonado. */
function localMatch({ me = 9, bot = 12 } = {}) {
  const paid = [];
  const service = new MatchService({ payPrize: async (amount) => { paid.push(amount); } });
  const match = {
    id: 'm1', holes: 1, tier: { id: 'silver', name: 'Plata', entryFee: 5 }, service,
    myHoles: [{ strokes: me, par: 9 }, undefined],
    players: [{ id: 'me', isBot: false, total: me, scores: [me] }, { id: 'bot0', isBot: true, total: bot, scores: [bot] }],
  };
  return { match, paid };
}

/** Deja pendiente la respuesta de `finish` hasta llamar a `release`. */
function holdFinish(match) {
  const real = match.service.finish.bind(match.service);
  let release;
  const gate = new Promise((r) => { release = r; });
  match.service.finish = async (...args) => { const out = await real(...args); await gate; return out; };
  return release;
}

function screen(match, over = {}) {
  const log = [];
  return {
    log,
    run: (tiebreak) => finishLocalMatch({
      match, tiebreak, isCurrent: () => true,
      record: (summary) => { log.push(['record', summary]); return 'xp'; },
      show: (end) => { log.push(['show', end]); },
      fail: () => { log.push(['fail']); },
      ...over,
    }),
  };
}
const names = (log) => log.map((l) => l[0]);

test('final local: paga una vez, suma la XP una vez y pinta el resultado', async () => {
  const { match, paid } = localMatch();
  const s = screen(match);
  await s.run({});
  assert.equal(paid.length, 1);
  assert.deepEqual(names(s.log), ['record', 'show']);
  assert.deepEqual(s.log[0][1], { position: 1, won: true, entryFee: 5, holes: [{ strokes: 9, par: 9 }], tiebreakWon: false });
  assert.equal(s.log[1][1].gained, 'xp');
  assert.equal(s.log[1][1].won, true);
  assert.equal(s.log[1][1].result.me.payout, paid[0]);
});

test('pedir el final dos veces (también a la vez) no paga ni suma dos veces', async () => {
  const { match, paid } = localMatch();
  const s = screen(match);
  await Promise.all([s.run({}), s.run({})]);
  await s.run({});
  assert.equal(paid.length, 1);
  assert.deepEqual(names(s.log), ['record', 'show']);
});

test('ganar por el desempate cuenta como desempate ganado', async () => {
  const { match } = localMatch({ me: 9, bot: 9 });
  const s = screen(match);
  await s.run({ me: 0.4, bot0: 1.2 });
  assert.equal(s.log[0][1].tiebreakWon, true);
});

test('si sale mientras se cierra: el premio llega, pero ni suma XP ni pinta nada', async () => {
  const { match, paid } = localMatch();
  const release = holdFinish(match);
  let here = true;
  const s = screen(match, { isCurrent: () => here });
  const done = s.run({});
  here = false;
  release();
  await done;
  assert.equal(paid.length, 1);
  assert.deepEqual(s.log, []);
});

test('el premio no espera al cartel del desempate: se cierra al acabar el tiro y el final reutiliza ese cierre', async () => {
  const { match, paid } = localMatch({ me: 9, bot: 9 });
  await settleOnce(match, { me: 0.4, bot0: 1.2 });
  assert.equal(paid.length, 1, 'pagado aunque nadie llegue a pintar el final');
  const s = screen(match);
  await s.run({ me: 0.4, bot0: 1.2 });
  assert.equal(paid.length, 1);
  assert.deepEqual(names(s.log), ['record', 'show']);
});

test('si el cierre falla se avisa solo si sigue ahí, y se puede repetir', async () => {
  const { match, paid } = localMatch();
  const real = match.service.finish;
  match.service.finish = async () => { throw new Error('red'); };
  const gone = screen(match, { isCurrent: () => false });
  await gone.run({});
  assert.deepEqual(gone.log, []);
  const s = screen(match);
  await s.run({});
  assert.deepEqual(names(s.log), ['fail']);
  match.service.finish = real;
  await s.run({});
  assert.equal(paid.length, 1);
  assert.deepEqual(names(s.log), ['fail', 'record', 'show']);
});

// ---------- guardar el hoyo ----------

function holeRun(match, over = {}) {
  const log = [];
  const run = recordLocalHole({
    match, last: false, isCurrent: () => true, record: async () => ['fila'],
    onHole: (standings) => log.push(['hole', standings]), onLast: () => log.push(['last']), onError: () => log.push(['error']),
    ...over,
  });
  return { log, run };
}

test('al guardar un hoyo: resultado del hoyo, o final si era el último', async () => {
  const a = holeRun(localMatch().match);
  await a.run;
  assert.deepEqual(a.log, [['hole', ['fila']]]);
  const b = holeRun(localMatch().match, { last: true });
  await b.run;
  assert.deepEqual(b.log, [['last']]);
});

test('si salió mientras se guardaba el hoyo no se pinta nada; si era el último y sin empate, el premio llega', async () => {
  const mid = localMatch();
  const a = holeRun(mid.match, { isCurrent: () => false });
  await a.run;
  assert.deepEqual([a.log, mid.paid], [[], []]);
  const end = localMatch();
  const b = holeRun(end.match, { last: true, isCurrent: () => false });
  await b.run;
  assert.deepEqual(b.log, []);
  assert.equal(end.paid.length, 1);
  // con empate falta jugar el desempate: salir es abandonarlo, no hay nada que cerrar
  const tie = localMatch({ me: 9, bot: 9 });
  await holeRun(tie.match, { last: true, isCurrent: () => false }).run;
  assert.deepEqual(tie.paid, []);
});

test('si falla al guardar el hoyo se avisa solo si sigue ahí', async () => {
  const record = async () => { throw new Error('red'); };
  const a = holeRun(localMatch().match, { record });
  await a.run;
  assert.deepEqual(a.log, [['error']]);
  const b = holeRun(localMatch().match, { record, isCurrent: () => false });
  await b.run;
  assert.deepEqual(b.log, []);
});

// ---------- XP de las partidas en vivo ----------

const memory = (init = {}) => {
  const data = { ...init };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
};
const liveMatch = (over = {}) => {
  const me = { id: 'me', total: 7, position: 1, payout: 9, scores: [3, 4] };
  return { id: 't1', status: 'settled', tier: { entryFee: 5 }, me, players: [me, { id: 'b', total: 8 }], ...over };
};
const once = (match, storage, over = {}) => {
  const calls = [];
  const gained = recordOnce({ match, rows: [{ id: 'me', position: 2 }], storage, parOf: (i) => i + 3, record: (s) => { calls.push(s); return 'xp'; }, ...over });
  return { gained, calls };
};

test('recordOnce: la misma partida solo suma XP una vez, aunque se recargue la página', () => {
  const storage = memory();
  const first = once(liveMatch(), storage);
  assert.equal(first.gained, 'xp');
  assert.deepEqual(first.calls, [{ position: 1, won: true, entryFee: 5, holes: [{ strokes: 3, par: 3 }, { strokes: 4, par: 4 }], tiebreakWon: false }]);
  const again = once(liveMatch(), memory(storage.data));
  assert.equal(again.gained, null);
  assert.deepEqual(again.calls, []);
  assert.equal(once(liveMatch({ id: 't2' }), storage).calls.length, 1, 'otra partida sí suma');
});

test('recordOnce: conserva la clave, el formato (la más nueva primero) y el máximo de 50', () => {
  assert.equal(RECORDED_KEY, 'gcb.tournaments.recorded');
  const old = Array.from({ length: 50 }, (_, i) => `v${i}`);
  const storage = memory({ 'gcb.tournaments.recorded': JSON.stringify(old) });
  once(liveMatch(), storage);
  assert.deepEqual(JSON.parse(storage.data['gcb.tournaments.recorded']), ['t1', ...old.slice(0, 49)]);
});

test('recordOnce: con el almacén vacío, roto o bloqueado se registra igual', () => {
  const blocked = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); } };
  for (const storage of [null, blocked, memory({ [RECORDED_KEY]: '{' }), memory({ [RECORDED_KEY]: 'null' })]) {
    assert.equal(once(liveMatch(), storage).calls.length, 1);
  }
});

test('recordOnce: solo bots cuenta como práctica y un empate ganado, como desempate', () => {
  const cancelled = once(liveMatch({ status: 'cancelled' }), memory()).calls[0];
  assert.deepEqual([cancelled.position, cancelled.won, cancelled.entryFee, cancelled.tiebreakWon], [2, false, 0, false]);
  const match = liveMatch();
  match.players[1].total = 7;
  assert.equal(once(match, memory()).calls[0].tiebreakWon, true);
});

// ---------- estado de la ronda en vivo ----------

test('roundState: abierta hasta que el servidor te da por terminado', () => {
  const at = (me, status = 'open', closing = false) => roundState({ status, me }, { closing });
  assert.equal(at({ holesPlayed: 1 }), 'open');
  assert.equal(at({ holesPlayed: 3, scores: [1, 1, 1] }), 'open', 'ronda completa sin finished: aún puede haber desempate');
  assert.equal(at({ holesPlayed: 3 }, 'open', true), 'closing', 'ya se ha pedido cerrar, falta que el servidor lo confirme');
  assert.equal(at({ finished: true }), 'done');
  assert.equal(at({ holesPlayed: 3 }, 'settled'), 'done');
  assert.equal(at({ holesPlayed: 3 }, 'cancelled'), 'done');
});
