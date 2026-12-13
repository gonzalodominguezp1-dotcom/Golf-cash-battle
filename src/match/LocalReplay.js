// «Volver a jugar» en modo local (VITE_BACKEND=local) y banco de pruebas: simula el servidor de la votación
// con las mismas reglas que las funciones SQL (plazo fijado al abrir, caducada por reloj, voto tardío no cuenta).
// En local no hay salas reales, así que los demás miembros son simulados y aceptan tras un retardo (o nunca).

import { REPLAY_SECONDS } from './replayRules.js';

/**
 * @param {{ me?: string, others?: {name:string, acceptAfterMs?:number|null, declines?:boolean}[],
 *           now?: () => number, seconds?: number, tournamentId?: string, canLaunch?: boolean }} o
 * `acceptAfterMs`: cuándo acepta cada simulado tras abrirse la votación (null/undefined: nunca).
 * Misma API que PartyService: replayStart(), replayVote(accept), replayStatus().
 */
export class LocalReplay {
  constructor({ me = 'Tú', others = [], now = Date.now, seconds = REPLAY_SECONDS, tournamentId = 'local-torneo', canLaunch = true, tierId = 'local-mesa' } = {}) {
    this.tierId = tierId; // mesa del grupo (cambiable con tierId = ...: simula que el líder la cambia)
    this.meName = me;
    this.others = others;
    this.now = now;
    this.seconds = seconds;
    this.tournamentId = tournamentId;
    this.canLaunch = canLaunch;
    this.seq = 0;
    this.r = null; // { status, createdAt, expiresAt, votes:Set, proposer }
  }

  // Mismo borde que el SQL: vale si ahora < expires_at; caducada si ahora >= expires_at. Los simulados votan a su hora.
  #voters(at) {
    const v = new Set(this.r.votes);
    for (const o of this.others) {
      const ta = this.r.createdAt + (o.acceptAfterMs ?? Infinity);
      if (!o.declines && ta < this.r.expiresAt && ta <= at) v.add(o.name);
    }
    return v;
  }

  #settle() {
    const r = this.r;
    if (!r || r.status !== 'pending') return;
    const at = this.now();
    if (this.others.some((o) => o.declines && at >= r.createdAt + (o.acceptAfterMs ?? 0) && at < r.expiresAt)) {
      r.status = 'rejected';
      return;
    }
    const names = [this.meName, ...this.others.map((o) => o.name)];
    const votes = this.#voters(at);
    // todos votaron antes del plazo: se lanzó en el momento del último voto (como el servidor); si no, caduca al llegar a expires_at
    if (names.every((n) => votes.has(n))) r.status = this.canLaunch ? 'launched' : 'failed';
    else if (at >= r.expiresAt) r.status = 'expired';
  }

  #json() {
    if (!this.r) return { status: 'none' };
    this.#settle();
    const r = this.r;
    const at = this.now();
    const votes = this.#voters(at);
    const status = r.status === 'launched' ? 'accepted' : r.status;
    return {
      id: `local-${this.seq}`,
      status,
      tier_id: this.tierId,
      tournament_id: r.status === 'launched' ? this.tournamentId : null,
      proposed_by: r.proposer,
      proposed_by_me: r.proposer === this.meName,
      duration: this.seconds,
      age: (at - r.createdAt) / 1000,
      remaining: r.status === 'pending' ? Math.max(0, (r.expiresAt - at) / 1000) : 0,
      i_accepted: votes.has(this.meName),
      last_error: r.status === 'failed' ? 'funds:' + (this.others[0]?.name ?? 'Alguien') : null,
      members: [this.meName, ...this.others.map((o) => o.name)].map((name) => ({ name, me: name === this.meName, accepted: votes.has(name) })),
    };
  }

  async mine() {
    return { party: { id: 'local', members: [this.meName, ...this.others.map((o) => o.name)].map((name) => ({ name, me: name === this.meName })) }, invites: [] };
  }

  #checkTier(tier) {
    if (tier != null && tier !== this.tierId) throw Object.assign(new Error('tier_changed'), { code: 'tier_changed' });
  }

  async replayStart(tier) {
    this.#settle();
    this.#checkTier(tier);
    if (!this.r || this.r.status !== 'pending') {
      const at = this.now();
      this.seq += 1;
      this.r = { status: 'pending', createdAt: at, expiresAt: at + this.seconds * 1000, votes: new Set(), proposer: this.meName };
    }
    this.r.votes.add(this.meName);
    this.#settle();
    return this.#json();
  }

  /** Un miembro simulado abre la votación (su aceptación cuenta sola; la mía falta). */
  proposeBy(name) {
    this.#settle();
    if (this.r?.status === 'pending') return;
    const at = this.now();
    this.seq += 1;
    this.r = { status: 'pending', createdAt: at, expiresAt: at + this.seconds * 1000, votes: new Set(), proposer: name };
  }

  async replayVote(accept = true, tier = null) {
    this.#settle();
    if (this.r?.status === 'pending') {
      if (accept) { this.#checkTier(tier); this.r.votes.add(this.meName); }
      else this.r.status = 'rejected';
      this.#settle();
    }
    return this.#json();
  }

  async replayStatus() {
    return this.#json();
  }
}
