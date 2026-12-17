import { rpcError } from '../backend/supabase.js';

/**
 * Grupos de amigos: se invitan, el líder elige la mesa y cada uno pulsa
 * «Listo» (acepta pagar esa entrada). Cuando están todos, el servidor los
 * mete juntos en el mismo torneo y apunta su id en party.tournament_id.
 *
 * Todas las llamadas devuelven { party: {...} | null, invites: [{ party, from }] }.
 */
export class PartyService {
  constructor(db) {
    this.db = db;
  }

  async #rpc(fn, args) {
    const { data, error } = await this.db.rpc(fn, args);
    if (error) throw rpcError(error);
    return data;
  }

  mine() {
    return this.#rpc('my_party');
  }

  /** Sala nueva contigo solo (sales de la que tuvieras con más gente). Si ya estás solo en una, la misma. */
  create() {
    return this.#rpc('party_create');
  }

  invite(username) {
    return this.#rpc('party_invite', { p_username: username });
  }

  respond(partyId, accept) {
    return this.#rpc('party_respond', { p_party: partyId, p_accept: accept });
  }

  leave() {
    return this.#rpc('party_leave');
  }

  /** Se acabó la sesión de juego: si soy el líder la sala se deshace; si no, salgo. */
  close() {
    return this.#rpc('party_close');
  }

  setTier(tierId) {
    return this.#rpc('party_set_tier', { p_tier: tierId });
  }

  ready(on) {
    return this.#rpc('party_ready', { p_ready: on });
  }

  /** Salas abiertas de amigos conectados con plazas: [{ party, friend, avatar, frame, tier_id, size, free, members[] }]. */
  findRooms() {
    return this.#rpc('party_find_rooms');
  }

  /** El líder expulsa a un miembro (por su id de usuario, que my_party solo da al líder). Veto de 10 min. */
  kick(userId) {
    return this.#rpc('party_kick', { p_user: userId });
  }

  /** Entra en la sala de un amigo conectado. Devuelve { party, invites } como el resto. */
  joinFriend(partyId) {
    return this.#rpc('party_join_friend', { p_party: partyId });
  }

  /** «Volver a jugar» en sala: abre la votación (plazo del servidor) (o, si ya hay una abierta, la acepta). `tierId` = la mesa que ves: si ya no es la de la votación, error 'tier_changed'. */
  replayStart(tierId) {
    return this.#rpc('party_replay_start', { p_tier: tierId });
  }

  /** Acepto (true, con la mesa que veo) o «ahora no» (false) en la votación abierta. Sin votación abierta no abre otra. */
  replayVote(accept = true, tierId = null) {
    return this.#rpc('party_replay_vote', { p_accept: accept, p_tier: tierId });
  }

  /** Estado de la última votación del grupo: { status: none|pending|accepted|expired|rejected|failed, remaining, members… }. */
  replayStatus() {
    return this.#rpc('party_replay_status');
  }
}
