// Controlador de «Volver a jugar» en sala: sondea el estado al servidor, lleva la cuenta atrás con los segundos que
// devuelve el servidor y avisa de a dónde ir. No pinta nada (lo hace src/ui/replayButton.js) y no decide plazos.
import { FRESH_RESOLVED_MS, REPLAY_GRACE_MS, REPLAY_SECONDS, REPLAY_POLL_MS, nextStep, remainingMs, replayMessage, replayPhase, roomReason, secondsLeft, whoAccepted } from './replayRules.js';

const TICK_MS = 250;

/**
 * @param {{ parties: { replayStart, replayVote, replayStatus }, timers?: object, now?: () => number,
 *           onView: (view|null) => void, onLaunch: (tournamentId: string) => void, onRoom: (reason: string, status: object) => void }} o
 *
 * view = { phase: 'pending', seconds, ms, total, proposer, proposedByMe, iAccepted, accepted:[nombres], waiting:[nombres], error }
 *   (null = no hay votación a la vista). onLaunch/onRoom se llaman UNA sola vez por votación.
 */
export function createReplayController({ parties, timers = globalThis, now = Date.now, onView, onLaunch, onRoom }) {
  let status = null; // última respuesta del servidor
  let receivedAt = 0;
  let zeroAt = null; // cuándo llegó la cuenta local a 0 sin que el servidor dijera nada (se pone a null al llegar otra votación)
  let running = false;
  const seenPending = new Set(); // votaciones que este dispositivo vio abiertas
  let resolvedId = null; // última votación ya resuelta (launch/room): no se repite aunque el servidor siga devolviéndola
  let callSeq = 0;
  let appliedSeq = 0;
  let pollH = null;
  let tickH = null;
  let gen = 0;
  let lastError = '';
  let lastCode = '';

  const clear = () => {
    if (pollH != null) timers.clearTimeout(pollH);
    if (tickH != null) timers.clearTimeout(tickH);
    pollH = tickH = null;
  };

  function view() {
    if (!status || replayPhase(status) !== 'pending' || status.id === resolvedId) return null;
    const ms = remainingMs(status, receivedAt, now());
    const w = whoAccepted(status);
    return {
      phase: 'pending',
      ms,
      seconds: secondsLeft(ms),
      total: Number(status.duration) || REPLAY_SECONDS,
      tierId: status.tier_id ?? null,
      proposer: status.proposed_by,
      proposedByMe: !!status.proposed_by_me,
      iAccepted: !!status.i_accepted,
      accepted: w.accepted.map((m) => m.name),
      waiting: w.waiting.map((m) => m.name),
      error: lastError,
    };
  }

  function resolve(s) {
    if (!s?.id || s.id === resolvedId) return null;
    if (replayPhase(s) === 'pending') seenPending.add(s.id);
    // llegué tarde: una votación que ya caducó o se rechazó antes de que yo mirara no me echa de la pantalla de resultado
    if (replayPhase(s) === 'toRoom' && !seenPending.has(s.id) && Number(s.age) * 1000 > FRESH_RESOLVED_MS) {
      resolvedId = s.id;
      return null;
    }
    const step = nextStep(s, remainingMs(s, receivedAt, now()), zeroAt == null ? null : now() - zeroAt);
    if (step === 'launch') {
      resolvedId = s.id;
      onView(null);
      onLaunch(s.tournament_id);
    } else if (step === 'room') {
      resolvedId = s.id;
      onView(null);
      onRoom(replayPhase(s) === 'toRoom' ? roomReason(s) : 'expired', s);
    }
    return step;
  }

  function take(s) {
    if (!s) return;
    if (s.id !== status?.id) zeroAt = null; // otra votación: la cuenta empieza de cero
    status = s;
    receivedAt = now();
    lastError = '';
    lastCode = '';
  }

  // Las acciones del usuario nunca se descartan. Una respuesta más vieja que otra ya aplicada (un sondeo que salió antes
  // de votar y llegó después) se ignora para no mover el estado hacia atrás.
  async function call(fn) {
    const mySeq = ++callSeq;
    try {
      const s = await fn();
      if (s && mySeq > appliedSeq) {
        appliedSeq = mySeq;
        take(s);
      }
      return s;
    } catch (e) {
      lastCode = e?.code ?? '';
      lastError = replayMessage(e?.code);
      return null;
    }
  }

  function paint() {
    const v = view();
    onView(v);
    return v;
  }

  // una petición colgada no puede aguantar el margen sin red: pasado `ms` se da por perdida (null)
  const withTimeout = (p, ms) => new Promise((res) => {
    const h = timers.setTimeout(() => res(null), ms);
    p.then((v) => { timers.clearTimeout(h); res(v); }, (e) => { timers.clearTimeout(h); res(Promise.reject(e)); });
  });

  // el servidor dice que la mesa cambió: el voto no cuenta y todos a la sala con aviso
  function tierChanged() {
    if (lastCode !== 'tier_changed') return false;
    const id = status?.id ?? '';
    if (id) resolvedId = id;
    onView(null);
    onRoom('tier_changed', status ?? {});
    return true;
  }

  async function poll(myGen) {
    if (myGen !== gen) return;
    const s = await call(() => withTimeout(parties.replayStatus(), REPLAY_GRACE_MS));
    if (myGen !== gen) return;
    if (s) resolve(s);
    paint();
    if (myGen === gen && running) pollH = timers.setTimeout(() => poll(myGen), REPLAY_POLL_MS);
  }

  async function tick(myGen) {
    if (myGen !== gen || !running) return;
    if (status && replayPhase(status) === 'pending' && status.id !== resolvedId) {
      const ms = remainingMs(status, receivedAt, now());
      if (ms <= 0) {
        zeroAt ??= now();
        // la cuenta local llegó a 0: se pregunta ya al servidor (autoridad). Sin red, tras el margen se vuelve a la sala.
        const wait = Math.max(100, REPLAY_GRACE_MS - (now() - zeroAt)); // el margen se cumple aunque la petición se cuelgue
        const s = await call(() => withTimeout(parties.replayStatus(), wait));
        if (myGen !== gen) return;
        resolve(s ?? status);
      }
      paint();
    }
    if (myGen === gen && running) tickH = timers.setTimeout(() => tick(myGen), TICK_MS);
  }

  return {
    get status() { return status; },
    /** Código del último error del servidor ('' si la última llamada fue bien). */
    get lastCode() { return lastCode; },
    get lastError() { return lastError; },
    start() {
      if (running) return;
      running = true;
      poll(++gen);
      tickH = timers.setTimeout(() => tick(gen), TICK_MS);
    },
    stop() {
      running = false;
      gen++;
      clear();
      onView(null);
    },
    /** «Volver a jugar» en sala: abre la votación (o, si ya hay una, la acepta). `tierId` = la mesa que ve la persona. */
    async begin(tierId) {
      const g = gen;
      const s = await call(() => parties.replayStart(tierId));
      if (g !== gen) return null; // salió de la pantalla mientras tanto: la respuesta tardía no manda a ningún sitio
      if (s) { resolve(s); paint(); } else tierChanged();
      return s;
    },
    /** Acepto con la mesa que enseñaba el panel (la de la votación que veo). */
    async accept() {
      const g = gen;
      const tier = status?.tier_id ?? null;
      const s = await call(() => parties.replayVote(true, tier));
      if (g !== gen) return null;
      if (s) { resolve(s); paint(); } else tierChanged();
      return s;
    },
    async decline() {
      const g = gen;
      const s = await call(() => parties.replayVote(false, status?.tier_id ?? null));
      if (g !== gen) return null;
      if (s) { resolve(s); paint(); }
      return s;
    },
  };
}
