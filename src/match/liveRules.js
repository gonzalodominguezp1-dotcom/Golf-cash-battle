// Reglas de las partidas en vivo que no dependen del servidor ni del render:
// quién ocupa cada asiento, los bots de relleno y el marcador.

import { PLAYER_COLORS } from './MatchService.js';
import { SKINS } from '../progress/skins.js';
import { skinLook } from '../game/rivalSkins.js';

const BOT_NAMES = ['Lucía', 'Marco', 'Sofía', 'Diego', 'Valen', 'Hugo', 'Nora', 'Iker', 'Alba', 'Leo', 'Carla', 'Mateo', 'Vera', 'Pablo'];

/** Número pseudoaleatorio repetible a partir de un texto (mismo texto, misma serie en todos los móviles). */
export function seededRng(text) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// skins que puede llevar un bot: ni las secretas por código ni los trofeos (ranking y prestigio), que en un
// rival humano solo se ven si los ha ganado
const BOT_SKINS = SKINS.filter((s) => !s.unlock?.code && s.collection !== 'ranking' && s.collection !== 'prestigio');

/**
 * Skin de un bot ({ id, seed }): al azar, pero sale del id de la partida y del bot, así que
 * es la misma en todos los móviles y en todos los hoyos. Serie propia: no mueve nombres ni nivel.
 */
export function botLook(matchId, botId) {
  const rng = seededRng(`skin:${matchId}:${botId}`);
  const id = BOT_SKINS[Math.floor(rng() * BOT_SKINS.length)].id;
  return { id, seed: Math.floor(rng() * 1000) };
}

/**
 * Rivales con skin: los bots sin ella reciben la suya (botLook); los demás, la que traen (ya limpia en
 * toPlayer/buildRoster) o classic.
 */
export function withBotSkins(matchId, players) {
  return players.map((p) => ({ ...p, skin: p.skin ?? (p.isBot ? botLook(matchId, p.id) : skinLook(null)) }));
}

/** Skins ({ id, seed }) de los bots a preparar (sala, hoyo siguiente): las mismas que les pondrá game.load (withBotSkins). */
export function botSkinsOf(match, players) {
  return withBotSkins(match.id, players.filter((p) => p.isBot)).map((p) => p.skin);
}

/**
 * Los 8 asientos de la partida: los jugadores reales en su asiento y bots en
 * los huecos. Los bots salen del id de la partida, así que todos los
 * jugadores ven los mismos (mismo nombre, color y nivel).
 */
export function buildRoster(match) {
  // cada jugador humano lleva su avatar y su marco (null si no tiene: se pinta su inicial)
  const rng = seededRng(`roster:${match.id}`);
  const names = [...BOT_NAMES];
  for (let i = names.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [names[i], names[j]] = [names[j], names[i]];
  }
  const humans = new Set(match.players.map((p) => p.name));
  const freeNames = names.filter((n) => !humans.has(n));
  const roster = [];
  for (let seat = 0; seat < match.seats; seat++) {
    const p = match.players.find((q) => q.seat === seat);
    if (p) {
      roster.push({ id: p.id, seat, name: p.id === 'me' ? 'Tú' : p.name, color: p.color, avatar: p.avatar ?? null, frame: p.frame ?? null, skin: skinLook(p.skin), human: true });
      continue;
    }
    const skill = 0.3 + rng() * 0.6;
    // los bots no tienen avatar ni marco: pintan su inicial con su color
    roster.push({ id: `bot${seat}`, seat, name: freeNames[seat % freeNames.length], color: PLAYER_COLORS[seat % PLAYER_COLORS.length], avatar: null, frame: null, skin: botLook(match.id, `bot${seat}`), skill, isBot: true });
  }
  return roster;
}

/** Ha cerrado su ronda: jugó todos los hoyos o ya se le dio por terminado en el servidor. */
export function roundComplete(p, holes) {
  return !!p.finished || (p.scores?.length ?? 0) >= holes;
}

/**
 * Tu ronda en vivo según el servidor:
 * - 'open': no te da por terminado (`finished_at` vacío). También con todos los hoyos jugados: si hay empate en cabeza
 *   juegas un desempate, y salir (`leave_tournament`) te cierra la ronda y el desempate ya no se admite.
 * - 'closing': ya se ha pedido cerrarla y falta que lo confirme.
 * - 'done': te da por terminado o la partida está cerrada; salir no cambia nada.
 */
export function roundState({ status, me }, { closing = false } = {}) {
  if (status !== 'open' || me.finished) return 'done';
  return closing ? 'closing' : 'open';
}

/** Tu ronda en la partida en vivo `live` de main.js (`finished`: ya se ha pedido cerrarla). */
export const liveRound = (live) => roundState(live.match, { closing: live.finished });

/** Salir de esta partida tiene coste: hay que preguntar. En la sala de espera no (la búsqueda sigue). */
export const liveRoundOpen = (live) => !!live && !live.searching && liveRound(live) === 'open';

/** Salir desde la espera: con la ronda abierta, «Salir» y «atrás» preguntan con el texto de `warning(live)`. */
export function waitingExit(live, warning) {
  const round = liveRound(live);
  return { round, exitWarning: round === 'open' ? warning(live) : null };
}

/** Quién falta por cerrar su ronda (los desconectados no cuentan: el servidor les da el máximo). */
export const roundPending = (match) => match.players.filter((p) => p.id !== 'me' && p.online && !roundComplete(p, match.holes));
/** Quién sigue jugando mientras la partida está abierta. */
export const stillPlaying = (match) => match.players.filter((p) => p.id !== 'me' && !p.finished && p.online);

/**
 * Se puede decidir si hay desempate: cada jugador real ha cerrado su ronda o se
 * ha desconectado (el servidor le da el máximo en lo que le falte). Hasta
 * entonces, quien acabó primero no sabe quién empata con él.
 */
export function roundReady(players, holes) {
  return players.every((p) => roundComplete(p, holes) || !p.online);
}

/** Jugadores reales empatados en cabeza con la ronda cerrada (los bots no cuentan). */
export function humanLeaders(players, holes) {
  const done = players.filter((p) => roundComplete(p, holes));
  if (!done.length) return [];
  const best = Math.min(...done.map((p) => p.total));
  return done.filter((p) => p.total === best);
}

/** Los empatados en cabeza si te toca jugar el desempate; si no, null. Con la ronda cerrada el servidor no lo admite. */
export function myTiebreak({ players, holes, me }) {
  if (me.finished || me.tiebreak !== undefined) return null;
  const tied = humanLeaders(players, holes);
  return tied.length >= 2 && tied.some((p) => p.id === 'me') ? tied : null;
}

/**
 * Marcador entre hoyos: jugadores reales con lo que dice el servidor y bots
 * con lo que han hecho en este móvil. Los bots van marcados y sin posición
 * de premio.
 */
export function liveStandings(match, roster, botScores) {
  const rows = roster.flatMap((r) => {
    if (r.isBot) {
      // `byHole` conserva el hoyo de cada dato: al volver a entrar a mitad de partida faltan los primeros
      const byHole = Array.from(botScores, (h) => h?.[r.id] ?? null);
      const scores = byHole.filter((s) => s != null);
      return [{ id: r.id, name: `${r.name} · bot`, color: r.color, isBot: true, byHole, scores, total: scores.reduce((a, b) => a + b, 0) }];
    }
    // quien se fue antes de empezar ya no está en la partida
    const p = match.players.find((q) => q.id === r.id);
    if (!p) return [];
    return [{ ...p, name: r.name, isBot: false, scores: p.scores ?? [], total: p.total ?? 0 }];
  });
  rows.sort((a, b) => a.total - b.total || Number(a.isBot) - Number(b.isBot));
  let pos = 0, last = null;
  rows.forEach((r, i) => {
    if (r.total !== last) pos = i + 1;
    last = r.total;
    r.position = pos;
  });
  return rows;
}
