// La Ruleta en las partidas: quién sale de dónde y cuándo se sabe el número. Sin DOM ni servidor (se le pasan).
// Online, el número lo sortea el servidor y solo lo da cuando toda la mesa ha elegido (roulette_table,
// 20261229230000_ruleta_mesas.sql). En práctica y mesas locales gira este móvil, después de elegir.
import { ZONES, isPlenary, spinNumber, tableRouletteCourse, teeOfZone } from '../game/roulette/rouletteCourse.js';
import { seededRng } from './liveRules.js';

export const POLL_MS = 1000;
/** Fallos seguidos antes de dejar de insistir y ofrecer salida. */
export const MAX_FAILS = 15;
/** Errores que cierran la elección: la partida ha terminado o este hoyo ya no toca. */
const CLOSED = ['time_up', 'match_closed', 'wrong_hole', 'match_not_found', 'not_started', 'bad_request'];

/** Franja de un bot: al azar, pero la misma en todos los móviles de la partida (sale del id, el hoyo y el bot). */
export const botZone = (matchId, hole, botId) => Math.floor(seededRng(`roulette:${matchId}:${hole}:${botId}`)() * ZONES.length);

/** Los jugadores con su salida: `tee` y, si han hecho pleno, `plenary`. zoneOf(p) da su franja. */
export const withTees = (players, number, zoneOf) => players.map((p) => {
  const zone = zoneOf(p);
  return { ...p, zone, tee: teeOfZone(zone), plenary: isPlenary(zone, number) };
});

/** Lo que hace falta para jugar el hoyo: el campo de este jugador y todos con su salida. */
export function rouletteTable({ match, hole, players, zone, number, zones = {}, cine = null }) {
  const zoneOf = (p) => (p.id === 'me' ? zone : p.isBot ? botZone(match.id, hole, p.id) : zones?.[p.seat] ?? 1);
  return { course: tableRouletteCourse({ zone, number, cine }), players: withTees(players, number, zoneOf), zone, number };
}

/** Partida sin servidor: elegida la franja, gira. */
export async function pickLocal({ picked, spin = spinNumber }) {
  const zone = await picked;
  return zone == null ? null : { zone, number: spin() };
}

/**
 * Partida online: manda la franja al elegirla y pregunta hasta que se revela el número. `ask(zone|null)` es la llamada
 * al servidor. Devuelve { zone, number, zones }, null si se sale (`alive`), { closed } si la partida ya no espera
 * u { offline } tras MAX_FAILS fallos seguidos.
 */
export async function pickOnline({ ask, picked, alive, onState = () => {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let mine = null, fails = 0;
  const chosen = Promise.resolve(picked).then((z) => { mine = z; });
  for (;;) {
    if (!alive()) return null;
    let r = null;
    const asked = mine;
    try {
      r = await ask(asked);
      fails = 0;
    } catch (e) {
      if (CLOSED.includes(e?.code)) return { closed: e.code };
      if (++fails >= MAX_FAILS) return { offline: true, picked: mine };
      onState({ offline: true });
    }
    if (!alive()) return null;
    if (r && Number.isInteger(r.number) && Number.isInteger(r.zone)) return { zone: r.zone, number: r.number, zones: r.zones ?? {} };
    if (r) onState({ left: r.left, zone: r.zone });
    // recién elegida, se manda ya; si no, a la siguiente pregunta
    if (mine === asked) await (mine == null ? Promise.race([chosen, wait(POLL_MS)]) : wait(POLL_MS));
  }
}
