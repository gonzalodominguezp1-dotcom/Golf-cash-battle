import { rpcError } from '../backend/supabase.js';
import { AuthService } from './AuthService.js';

/**
 * Cuenta del jugador en Supabase: perfil, nombre público, progreso y verificación
 * de identidad. Entrar y registrarse está en AuthService, que funciona sin sesión.
 */
export class AccountService {
  constructor(db) {
    this.db = db;
    this.profile = null;
    this.auth = new AuthService(db);
  }

  async #rpc(fn, args) {
    const { data, error } = await this.db.rpc(fn, args);
    if (error) throw rpcError(error);
    return data;
  }

  async load() {
    this.profile = await this.#rpc('my_profile');
    return this.profile;
  }

  async setUsername(name) {
    this.profile = await this.#rpc('set_username', { p_name: name });
    return this.profile;
  }

  saveProgress(state) {
    return this.#rpc('save_progress', { p_state: state });
  }

  /** Hitos de ranking que dan bolas y marco elegido. */
  myRanking() {
    return this.#rpc('my_ranking');
  }

  /** period: 'weekly' | 'monthly' | 'historic'. Devuelve { top: [...], me: { pos, wins } | null }. */
  ranking(period) {
    return this.#rpc('get_ranking', { p_period: period });
  }

  setFrame(id) {
    return this.#rpc('set_frame', { p_frame: id });
  }

  /** avatar en formato de servidor (ver toWire en progress/avatar.js), o null para quitarlo. */
  setAvatar(wire) {
    return this.#rpc('set_avatar', { p_avatar: wire });
  }

  /** Ajustes del jugador (sonido, calidad, controles; ver settings/settings.js). */
  setSettings(settings) {
    return this.#rpc('set_settings', { p_settings: settings });
  }

  /** { friends: [{ name, avatar, level, frame, online }], incoming: [{ name }], outgoing: [{ name }] } */
  friends() {
    return this.#rpc('my_friends');
  }

  /** Latido de presencia: marca al jugador como conectado durante 90 s. */
  touchPresence() {
    return this.#rpc('touch_presence');
  }

  /** Devuelve 'pending' o 'accepted'. */
  addFriend(username) {
    return this.#rpc('add_friend', { p_username: username });
  }

  respondFriend(username, accept) {
    return this.#rpc('respond_friend', { p_username: username, p_accept: accept });
  }

  removeFriend(username) {
    return this.#rpc('remove_friend', { p_username: username });
  }

  /** Perfil público de otro jugador: { name, avatar, level, frame }. Falla con code 'not_found' si no existe. */
  publicProfile(username) {
    return this.#rpc('public_profile', { p_username: username });
  }

  /** Reporta a un jugador. reason: harassment | cheating | inappropriate_name | other. Un reporte por jugador y día. */
  reportPlayer(username, reason, note = '') {
    return this.#rpc('report_player', { p_username: username, p_reason: reason, p_note: note });
  }

  changePassword(current, next) {
    return this.auth.changePassword(current, next);
  }

  signOut() {
    return this.auth.signOut();
  }

  /** Abre la verificación de identidad. { mode: 'stub' } o { mode, url } para ir al proveedor. */
  async startKyc() {
    return this.#fn({ action: 'start', returnUrl: here() });
  }

  /** Solo en modo pruebas, sin proveedor configurado. */
  async stubKyc(birthdate, document) {
    return this.#fn({ action: 'stub', birthdate, document });
  }

  async #fn(body) {
    const { data, error } = await this.db.functions.invoke('kyc', { body });
    if (error) {
      const res = await error.context?.json?.().catch(() => null);
      const e = new Error(res?.error ?? 'network');
      e.code = e.message;
      throw e;
    }
    return data;
  }
}

const here = () => location.href.split('#')[0];

