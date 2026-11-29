import test from 'node:test';
import assert from 'node:assert/strict';
import { createGoHome, createPlaySession } from '../src/screens/playLifecycle.js';

test('goHome libera final, sala en vivo y partida antes de navegar, en orden', () => {
  const log = [];
  const goHome = createGoHome({
    leaveFinale: () => log.push('finale'),
    stopLive: () => log.push('live'),
    releasePlay: () => log.push('release'),
    go: (to) => log.push(`go:${to}`),
  });
  goHome();
  assert.deepEqual(log, ['finale', 'live', 'release', 'go:home']);
});

/** Sesión con una partida en vivo de 1 hoyo a medias; `over` cambia lo que hay a la vista. */
function session(over = {}) {
  const log = [];
  const live = { searching: false, finished: false, match: { status: 'open', me: { finished: false } } };
  const at = { stage: null, game: null, live, ...over };
  const play = createPlaySession({
    getStage: () => at.stage, getGame: () => at.game, getLive: () => at.live,
    leaveFinale: () => log.push('finale'), stopLive: () => log.push('live'), releasePlay: () => log.push('release'),
  });
  return { play, at, log, live };
}

test('salir de la partida suelta el final, la sala en vivo (abandona) y después el juego', () => {
  const { play, log } = session();
  play.leave();
  assert.deepEqual(log, ['finale', 'live', 'release']);
});

test('hay partida que cerrar con su pantalla, con el juego o con la partida en vivo, cada uno por su cuenta', () => {
  const nothing = { stage: null, game: null, live: null };
  assert.equal(session(nothing).play.active(), false);
  assert.equal(session({ ...nothing, stage: {} }).play.active(), true, 'un resultado sin juego detrás');
  assert.equal(session({ ...nothing, game: {} }).play.active(), true);
  assert.equal(session().play.active(), true, 'en vivo entre pantallas');
  const search = session();
  search.live.searching = true;
  assert.equal(search.play.active(), false, 'la búsqueda sigue en segundo plano');
});

test('la ronda de la partida en vivo de ahora: abierta, en la sala, cerrándose y sin partida', () => {
  const { play, at, live } = session();
  assert.equal(play.roundOpen(), true);
  live.searching = true;
  assert.equal(play.roundOpen(), false);
  live.searching = false;
  live.finished = true;
  assert.equal(play.roundOpen(), false);
  at.live = null;
  assert.equal(play.roundOpen(), false);
});

