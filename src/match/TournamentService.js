import { InsufficientFundsError } from '../wallet/WalletService.js';
import { rpcError } from '../backend/supabase.js';
import { HOLE_TIME_LIMIT } from '../config.js';
import { toPlayer } from './playerRules.js';
import { SIM_VERSION } from '../game/simVersion.js';

/**
 * Partidas en vivo contra jugadores reales (los huecos los rellenan bots que
 * no cobran). Todos juegan los mismos hoyos a la vez; el cliente solo manda
 * sus tiros (cuándo, hacia dónde y con qué fuerza) y el servidor los repite
 * con la física para contar los golpes.
 */
// por qué una cuenta no puede entrar en mesas de pago (ver _paid_block)
export const PAID_BLOCKS = ['account_required', 'kyc_required', 'underage', 'account_review'];

/** Si la función desplegada repite el hoyo con otra física que el juego, se avisa (ver scripts/sync-functions.mjs). */
function checkSimVersion(v) {
  if (v && v !== SIM_VERSION) console.warn(`[gcb] submit-hole es de otra versión de la física (${v} ≠ ${SIM_VERSION}): hay que redesplegarla.`);
}

export class TournamentService {
  constructor(db, wallet) {
    this.db = db;
    this.wallet = wallet;
  }

  async #rpc(fn, args) {
    const { data, error } = await this.db.rpc(fn, args);
    if (error) {
      const e = rpcError(error);
      if (e.code === 'insufficient_funds') throw new InsufficientFundsError();
      if (PAID_BLOCKS.includes(e.code)) e.blocked = true;
      throw e;
    }
    return data;
  }

  /**
   * Entra en el torneo abierto de esa mesa. Si tenías uno a medias, lo devuelve para seguir.
   * Con rematchOf (id del torneo que acabas de jugar) entras en el grupo de revancha de ese
   * torneo; si no lo jugaste o es de otra mesa el servidor responde 'rematch_invalid'.
   */
  async join(tier, tiers, rematchOf = null) {
    let data;
    try {
      data = await this.#rpc('join_tournament', { p_tier: tier.id, p_rematch: rematchOf });
    } catch (e) {
      if (e.code !== 'active_match') throw e;
      const open = (await this.mine(tiers)).find((m) => m.status === 'open' && !m.me.finished);
      if (!open) throw e;
      return { ...open, resumed: true };
    }
    await this.wallet.getBalance();
    return toMatch(data, tier);
  }

  /** Mapa del desempate de esta partida (lo sortea el servidor). Falla con not_ready mientras alguien sigue jugando. */
  async revealTiebreak(matchId) {
    return this.#rpc('tiebreak_course', { p_t: matchId });
  }

  /** La Ruleta: apunta tu franja (o null para solo mirar) y devuelve { zone, left, number, zones }; number, al revelarse. */
  async roulette(matchId, hole, zone = null) {
    return this.#rpc('roulette_table', { p_t: matchId, p_hole: hole, p_zone: zone });
  }

  async start(match) {
    return update(match, await this.#rpc('start_round', { p_t: match.id }));
  }

  /**
   * Manda los tiros de un hoyo (hole = número de hoyos es el desempate). aim
   * es el gesto de cada tiro ({ d, t }), que mira el antibots. end es el paso
   * en el que se acabó el tiempo si no embocaste (descalificado en el hoyo).
   */
  async submitHole(match, hole, shots, aim = [], end = null) {
    const { data, error } = await this.db.functions.invoke('submit-hole', { body: { tournament: match.id, hole, shots, aim, end } });
    if (error) {
      const body = await error.context?.json?.().catch(() => null);
      checkSimVersion(body?.sim_version);
      const e = new Error(body?.error ?? 'network');
      e.code = e.message;
      e.reason = body?.reason;
      throw e;
    }
    checkSimVersion(data.sim_version);
    update(match, data.tournament);
    if (match.status !== 'open') await this.wallet.getBalance();
    return { strokes: data.strokes, distance: data.distance, timedOut: !!data.timed_out };
  }

  /** Estado de la partida; además es el latido que dice al servidor que sigues conectado. */
  async status(match) {
    const was = match.status;
    update(match, await this.#rpc('tournament_status', { p_t: match.id }));
    if (was === 'open' && match.status !== 'open') await this.wallet.getBalance();
    return match;
  }

  /** Antes de empezar devuelve la entrada; después cuenta como abandono. */
  async leave(match) {
    update(match, await this.#rpc('leave_tournament', { p_t: match.id }));
    await this.wallet.getBalance();
    return match;
  }

  /** Has terminado tu ronda (sin desempate): el servidor puede cerrar cuando acaben los demás. */
  async finish(match) {
    return this.leave(match);
  }

  /** Un torneo en el que estás (p. ej. el que acaba de buscar tu grupo). */
  async get(id, tiers) {
    const t = await this.#rpc('tournament_status', { p_t: id });
    return toMatch(t, tiers.find((x) => x.id === t.tier_id));
  }

  async mine(tiers) {
    const list = await this.#rpc('my_tournaments');
    return list.map((t) => toMatch(t, tiers.find((x) => x.id === t.tier_id)));
  }
}

function update(match, data) {
  return Object.assign(match, toMatch(data, match.tier));
}

export function toMatch(t, tier) {
  const players = (t.players ?? []).map(toPlayer);
  return {
    id: t.id,
    online: true,
    tier,
    status: t.status,
    courses: t.courses,
    holes: t.courses.length,
    // paso en el que embocó el más rápido en cada hoyo: arranca tu contador
    firstTicks: t.first_ticks ?? [],
    timeLimit: Number(t.time_limit ?? HOLE_TIME_LIMIT),
    seats: t.seats,
    closesAt: new Date(t.closes_at),
    // en vivo: cuándo arranca la partida para todos, y cuánto va adelantado el reloj del servidor
    startsAt: t.starts_at ? new Date(t.starts_at) : null,
    clockOffset: t.server_now ? new Date(t.server_now) - Date.now() : 0,
    pot: Number(t.pot),
    commission: Number(t.commission),
    prize: Number(t.prize),
    rematchOf: t.rematch_of ?? null,
    players,
    me: players.find((p) => p.id === 'me'),
  };
}

