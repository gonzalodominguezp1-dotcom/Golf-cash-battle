// Reglas puras de «Volver a jugar» en sala (antes «Revancha»). El plazo lo manda el servidor
// (supabase/migrations/20261204130000_volver_a_jugar_sala.sql): aquí solo se interpreta lo que devuelve.

/** Segundos de plazo (el servidor devuelve el suyo en `duration`; este solo vale de respaldo). */
export const REPLAY_SECONDS = 10;
export const REPLAY_POLL_MS = 1500;
/** Margen tras llegar la cuenta a 0 sin respuesta del servidor (sin red) antes de volver a la sala por cuenta propia. */
export const REPLAY_GRACE_MS = 2500;

/**
 * Jugador SIN sala. 'direct' = flujo de siempre (un toque y busca partida; solo cambia el texto del botón).
 * Es el único valor implementado: el punto de enganche para cambiarlo es replayRoute().
 */
export const SOLO_REPLAY_MODE = 'direct';

/** Una votación ya resuelta que este dispositivo nunca vio abierta solo cuenta si es así de reciente (ms desde que se abrió). */
export const FRESH_RESOLVED_MS = 2 * REPLAY_POLL_MS;

/** Estoy en una sala de verdad: un grupo con al menos dos miembros. */
export const inRoom = (partyState) => (partyState?.party?.members?.length ?? 0) >= 2;

/**
 * 'vote' (hay que votar en sala) o 'direct' (busca partida ya, como hasta ahora).
 * Solo se vota si la mesa del grupo es la que acabo de jugar: el servidor cobra la entrada de la mesa del GRUPO.
 */
export const replayRoute = (partyState, tierId) => (inRoom(partyState) && partyState.party.tier_id === tierId ? 'vote' : SOLO_REPLAY_MODE);

/**
 * Fase de una votación según el servidor:
 * none | pending | accepted (todos aceptaron: hay torneo) | toRoom (caducada, rechazada o fallida: todos a la sala).
 */
export function replayPhase(status) {
  switch (status?.status) {
    case 'pending': return 'pending';
    case 'accepted': return 'accepted';
    case 'expired': case 'rejected': case 'failed': return 'toRoom';
    default: return 'none';
  }
}

/** Por qué se vuelve a la sala (texto: replay.reason_*). */
export const roomReason = (status) => (status?.status === 'rejected' ? 'rejected' : status?.status === 'failed' ? 'failed' : 'expired');

/**
 * Milisegundos que quedan. Se parte de `remaining` (segundos, según el reloj DEL SERVIDOR) y solo se resta lo que ha
 * pasado en este dispositivo desde que llegó: nunca se compara el reloj del móvil con el del servidor.
 */
export function remainingMs(status, receivedAt, now) {
  if (status?.status !== 'pending') return 0;
  const left = Number(status.remaining) * 1000 - (now - receivedAt);
  return Number.isFinite(left) ? Math.max(0, Math.round(left)) : 0;
}

/** Segundos enteros para enseñar (siempre hacia arriba: «1» hasta que llega a 0). */
export const secondsLeft = (ms) => Math.ceil(ms / 1000);

/** Quién ha aceptado y quién falta, para la lista (nombres; «tú» aparte). */
export function whoAccepted(status) {
  const members = status?.members ?? [];
  return {
    accepted: members.filter((m) => m.accepted),
    waiting: members.filter((m) => !m.accepted),
    total: members.length,
  };
}

/**
 * Qué hacer ahora con esta votación. `ms` = lo que queda en este dispositivo; `sinceZero` = ms desde que la cuenta llegó
 * a 0 sin que el servidor haya dicho nada (null mientras no llegó a 0).
 * 'launch' abre el torneo · 'room' vuelve a la sala · 'ask' pregunta ya al servidor (la cuenta local llegó a 0) · 'wait'.
 */
export function nextStep(status, ms, sinceZero = null) {
  const phase = replayPhase(status);
  if (phase === 'accepted') return status.tournament_id ? 'launch' : 'ask';
  if (phase === 'toRoom') return 'room';
  if (phase === 'pending' && ms <= 0) return sinceZero != null && sinceZero >= REPLAY_GRACE_MS ? 'room' : 'ask';
  return 'wait';
}

const MESSAGES = {
  no_party: 'Ya no estás en esa sala.',
  no_tier: 'La sala no tiene mesa elegida.',
  party_alone: 'En la sala hace falta al menos otra persona.',
};
export const replayMessage = (code) => MESSAGES[code] ?? 'No se ha podido completar. Prueba otra vez.';
