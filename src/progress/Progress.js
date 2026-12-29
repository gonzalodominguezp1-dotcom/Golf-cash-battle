import { CHALLENGES, COLLECTION_SKINS, DROP_SKINS, SKINS, skinById } from './skins.js';
import { MAX_INVENTORY, bumpCounter, createInstance, ensureInstances, sanitizeInventory } from './inventory.js';
import { skinForCode } from './codes.js';
import { MAX_STROKES_PER_HOLE } from '../config.js';
import { frameFor, framesUnlocked } from './prestige.js';

const KEY = 'gcb.progress.v1';
const EMPTY = { xp: 0, matches: 0, wins: 0, streak: 0, bestStreak: 0, birdies: 0, aces: 0, tiebreakWins: 0, bigWins: 0, equipped: 'classic', framePick: null, rankStats: {} };
const fresh = () => ({ ...EMPTY, inventory: {}, drops: [] });

/** Probabilidad de exclusiva al acabar una partida (solo portal) y en el cofre del anuncio. */
export const DROP_CHANCE = { win: 0.04, loss: 0.01, chest: 0.15 };
export const CHEST_XP = 100;

/**
 * XP para pasar del nivel n al n+1: crece 20 por nivel (200 en el 1, ~680 en el 25, ~3.200 en el 150).
 * El servidor repite la cuenta en public._level_of_xp (migración 20261103120000_xp_curve.sql): si cambia aquí, cambia allí.
 */
export const XP_BASE = 200;
export const XP_STEP = 20;
export const xpForLevel = (n) => XP_BASE + XP_STEP * (n - 1);

/** XP acumulada necesaria para llegar al nivel n. */
export const xpToReach = (n) => (n - 1) * XP_BASE + (XP_STEP * (n - 1) * (n - 2)) / 2;

export function levelOf(xp) {
  let level = 1;
  while (xp >= xpForLevel(level)) xp -= xpForLevel(level++);
  return { level, into: xp, need: xpForLevel(level) };
}

/**
 * Nivel, estadísticas y skins del jugador. Solo cosmético: no toca el saldo
 * ni la partida. Vive en el navegador y, con cuenta, se copia al servidor para
 * no perderlo al cambiar de móvil.
 */
export class Progress {
  constructor(storage = defaultStorage(), { rng = Math.random } = {}) {
    this.storage = storage;
    this.rng = rng;
    this.state = fresh();
    try {
      Object.assign(this.state, JSON.parse(storage?.getItem(KEY) ?? '{}'));
    } catch {}
    this.state.inventory = sanitizeInventory(this.state.inventory);
    if (!Array.isArray(this.state.drops)) this.state.drops = [];
    // estado antiguo sin inventario: se crean las instancias de lo ya desbloqueado
    if (!this.state.deviceId) this.state.deviceId = newDeviceId();
    // recompensas ya abiertas: lo que ya estaba desbloqueado antes de existir este registro cuenta como reclamado
    const migrated = !Array.isArray(this.state.claimed);
    if (migrated) this.state.claimed = SKINS.filter((s) => this.isUnlocked(s)).map((s) => s.id);
    if (this.#sync() || migrated) this.#persistLocal();
  }

  /** Skins desbloqueadas cuya recompensa aún no se ha abierto. */
  get claimable() {
    return SKINS.filter((s) => this.isUnlocked(s) && !this.state.claimed.includes(s.id));
  }

  claim(id) {
    if (!this.state.claimed.includes(id)) {
      this.state.claimed.push(id);
      this.#persistLocal();
    }
  }

  /** Clave de la que sale el seed: la cuenta, o el dispositivo si aún no hay. */
  get #ownerKey() {
    return this.state.owner || this.state.deviceId;
  }

  /** Crea las instancias que falten. Devuelve true si cambió algo. */
  #sync() {
    return ensureInstances(this.state.inventory, this.#ownerKey, SKINS.filter((s) => this.isUnlocked(s)));
  }

  /** Instancia (seed, contador...) de una skin desbloqueada, o null. */
  instance(id) {
    return this.state.inventory[id] ?? null;
  }

  /**
   * Une el progreso con el guardado en la cuenta. Gana el que lleva más XP;
   * si el móvil era de otra cuenta, manda el del servidor. save(state) guarda
   * en el servidor cada cambio a partir de ahora.
   */
  attach(owner, remote, save, saveFrame) {
    const r = remote ?? {};
    const rankStats = this.state.owner === owner ? this.state.rankStats : {};
    const framePick = this.state.owner === owner ? this.state.framePick : null;
    const other = this.state.owner && this.state.owner !== owner;
    const deviceId = this.state.deviceId;
    const mine = this.state.inventory;
    const claimed = this.state.claimed ?? [];
    const claimedXp = this.state.xp;
    if (other || (r.xp ?? 0) > this.state.xp) {
      this.state = { ...fresh(), ...r };
      this.state.inventory = sanitizeInventory(r.inventory);
      if (!other) {
        // lo que ya tenía este móvil y el servidor no conoce se conserva
        for (const [id, e] of Object.entries(mine)) this.state.inventory[id] ??= e;
      }
    } else {
      // gana el local, pero las instancias del servidor mandan (seed inmutable)
      const theirs = sanitizeInventory(r.inventory);
      for (const [id, e] of Object.entries(theirs)) {
        const m = this.state.inventory[id];
        if (!m) this.state.inventory[id] = e;
        else {
          m.seed = e.seed;
          for (const k of ['aces', 'sinks', 'birdies']) m.counter[k] = Math.max(m.counter[k], e.counter[k]);
        }
      }
    }
    this.state.deviceId = deviceId;
    this.state.rankStats = rankStats ?? {};
    this.state.framePick = framePick ?? null;
    this.frameSaver = saveFrame;
    // el servidor no guarda las recompensas abiertas: lo ya desbloqueado al entrar en la cuenta no se vuelve a ofrecer
    this.state.claimed = [...new Set([...claimed, ...(other || (r.xp ?? 0) > claimedXp ? SKINS.filter((sk) => this.isUnlocked(sk)).map((sk) => sk.id) : [])])];
    this.state.owner = owner;
    this.remote = save;
    this.#sync();
    this.#save();
  }

  get level() {
    return levelOf(this.state.xp);
  }

  get skin() {
    return skinById(this.isUnlocked(skinById(this.state.equipped)) ? this.state.equipped : 'classic');
  }

  equip(id) {
    // un id desconocido no se guarda (skinById devolvería la de serie y parecería desbloqueada)
    if (!SKINS.some((s) => s.id === id) || !this.isUnlocked(skinById(id))) return false;
    this.state.equipped = id;
    this.#save();
    return true;
  }

  challenge(id) {
    const c = CHALLENGES.find((x) => x.id === id);
    // en el portal algunos retos no existen (ranking, mesas de Oro): un marco que los pida no se consigue, sin romper nada
    if (!c) return { id, goal: 1, value: 0, done: false };
    const value = Math.min(c.goal, this.#stat(c.stat));
    return { ...c, value, done: value >= c.goal };
  }

  /** Valor de una estadística: el nivel se calcula, los hitos de ranking los concede el servidor. */
  #stat(stat) {
    if (stat === 'level') return this.level.level;
    if (stat === 'collection') return COLLECTION_SKINS.filter((s) => this.isUnlocked(s)).length;
    return this.state[stat] ?? this.state.rankStats?.[stat] ?? 0;
  }

  /** Marcos de prestigio alcanzados y el que se luce ahora (null si aún no hay ninguno). */
  get prestige() {
    const level = this.level.level;
    const done = (id) => this.challenge(id).done;
    return { unlocked: framesUnlocked(level, done), frame: frameFor(level, this.state.framePick, done) };
  }

  /** Elige el marco que se luce. save(id) lo guarda en la cuenta; id desconocido o sin alcanzar no vale. */
  equipFrame(id) {
    if (!this.prestige.unlocked.some((f) => f.id === id)) return false;
    const before = this.state.framePick;
    this.state.framePick = id;
    this.#persistLocal();
    // si el servidor no lo guarda, se vuelve al marco anterior: si no, el siguiente my_ranking lo pisaría sin avisar
    this.frameSaver?.(id)?.catch?.((err) => {
      if (this.state.framePick !== id) return;
      this.state.framePick = before;
      this.#persistLocal();
      this.onFrameSaveError?.(err);
    });
    return true;
  }

  /**
   * Datos que solo conoce el servidor: hitos de ranking (weeklyTop10...) y el marco elegido.
   * Pueden desbloquear skins nuevas, que se ofrecen como recompensa pendiente.
   */
  setServerStats({ frame, ...stats }) {
    this.state.rankStats = { ...this.state.rankStats, ...stats };
    if (typeof frame === 'string' || frame === null) this.state.framePick = frame;
    this.#sync();
    this.#persistLocal();
  }

  /**
   * Canjea un código. Devuelve { status: 'ok' | 'already' | 'invalid' | 'full', skin? }.
   * 'ok' deja la skin pendiente de abrir (claimable) y la guarda en la cuenta.
   */
  redeemCode(raw) {
    const id = skinForCode(raw);
    const skin = id && SKINS.find((s) => s.id === id);
    if (!skin) return { status: 'invalid' };
    if (this.state.inventory[skin.id]) return { status: 'already', skin };
    if (Object.keys(this.state.inventory).length >= MAX_INVENTORY) return { status: 'full', skin };
    this.state.inventory[skin.id] = createInstance(this.#ownerKey, skin);
    this.#save();
    return { status: 'ok', skin };
  }

  /** Progreso hacia desbloquear la skin, de 0 a 1, con el texto del requisito. */
  requirement(skin) {
    const u = skin.unlock;
    if (!u) return { text: 'De serie', ratio: 1 };
    if (u.drop) return { text: 'Premio raro al azar', ratio: this.state.drops?.includes(skin.id) ? 1 : 0 };
    // por código: desbloqueada si ya tiene instancia (el inventario sí viaja a la cuenta)
    if (u.code) return { text: 'Código secreto', ratio: this.state.inventory[skin.id] ? 1 : 0 };
    if (u.level) return { text: `Nivel ${u.level}`, ratio: Math.min(1, this.level.level / u.level) };
    if (u.wins) return { text: `${u.wins} victoria${u.wins > 1 ? 's' : ''}`, ratio: Math.min(1, this.state.wins / u.wins) };
    const c = this.challenge(u.challenge);
    return { text: c.name, ratio: c.value / c.goal };
  }

  isUnlocked(skin) {
    return this.requirement(skin).ratio >= 1;
  }

  /**
   * Suma una partida terminada. holes: [{ strokes, par }].
   * Devuelve la XP ganada, los niveles y las skins nuevas.
   */
  recordMatch({ position, won, entryFee, holes, tiebreakWon = false }) {
    const before = SKINS.filter((s) => this.isUnlocked(s)).map((s) => s.id);
    const levelBefore = this.level.level;
    const s = this.state;
    const birdies = holes.filter((h) => h.strokes < h.par).length;
    const aces = holes.filter((h) => h.strokes === 1).length;
    // la práctica da la mitad, salvo el bonus de victoria: ganar siempre sube 1 nivel o más
    let xp = 40 + Math.max(0, 9 - position) * 10 + birdies * 15 + aces * 50;
    if (!entryFee) xp = Math.round(xp / 2);
    if (won) xp += 150;
    s.xp += xp;
    s.matches++;
    // contadores de la skin equipada (solo si tiene marcador activo)
    bumpCounter(s.inventory[this.skin.id], { aces, sinks: holes.filter(isSunk).length, birdies });
    s.birdies += birdies;
    s.aces += aces;
    if (won) {
      s.wins++;
      s.streak++;
      s.bestStreak = Math.max(s.bestStreak, s.streak);
      if (entryFee >= 10) s.bigWins++;
    } else s.streak = 0;
    if (tiebreakWon) s.tiebreakWins++;
    const drop = this.#rollDrop(won ? DROP_CHANCE.win : DROP_CHANCE.loss);
    this.#sync();
    this.#save();
    return {
      xp,
      drop,
      levelBefore,
      level: this.level,
      newSkins: SKINS.filter((sk) => !before.includes(sk.id) && this.isUnlocked(sk)),
    };
  }

  /** Exclusiva al azar entre las que aún no tiene (null si no toca o ya las tiene todas). */
  #rollDrop(chance) {
    const drops = (this.state.drops ??= []);
    const left = DROP_SKINS.filter((sk) => !drops.includes(sk.id));
    if (!left.length || this.rng() >= chance) return null;
    const skin = left[Math.min(left.length - 1, Math.floor(this.rng() * left.length))];
    drops.push(skin.id);
    return skin;
  }

  /** Cofre del anuncio recompensado: una exclusiva con DROP_CHANCE.chest, si no, XP extra. */
  openChest() {
    const levelBefore = this.level.level;
    const skin = this.#rollDrop(DROP_CHANCE.chest);
    const xp = skin ? 0 : CHEST_XP;
    this.state.xp += xp;
    this.#sync();
    this.#save();
    return { skin, xp, levelBefore, level: this.level };
  }

  #persistLocal() {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.state));
    } catch {}
  }

  #save() {
    this.#persistLocal();
    // sin conexión no pasa nada: se vuelve a subir con el siguiente cambio
    this.remote?.(this.state)?.catch?.(() => {});
  }
}

/**
 * Embocada real: hoyo terminado metiendo la bola, con menos de MAX_STROKES_PER_HOLE golpes (0 es el pleno de La Ruleta).
 * Quien no emboca (límite de golpes o tiempo) se anota el máximo, así que strokes >= máximo
 * no cuenta (un hoyo embocado justo en el golpe 8 es indistinguible y se descarta).
 */
export const isSunk = (h) => h.strokes >= 0 && h.strokes < MAX_STROKES_PER_HOLE;

function newDeviceId() {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID().slice(0, 24);
  return Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
}

function defaultStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}
