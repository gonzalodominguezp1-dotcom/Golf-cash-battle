import { raceTrackId } from '../game/race/raceTracks.js';
import { skinLook } from '../game/rivalSkins.js';

/**
 * Carrera en sala: canal en tiempo real (Supabase Realtime, broadcast) del grupo.
 * - «hello»: cada jugador dice qué skin de bola lleva ahora (se repite al llegar alguien nuevo).
 * - «start»: cualquiera arranca la carrera con una semilla, el orden de la parrilla (nombres) y el circuito.
 * - «finish»: al acabar, cada uno manda su tiempo, y todos ven la misma clasificación.
 * Los tiros en directo van por LiveRoom (src/match/LiveRoom.js). Si el canal falla, tu carrera sigue igual.
 */
export class RaceRoom {
  constructor(db, partyId, myName, mySkin) {
    this.db = db;
    this.name = myName;
    this.mySkin = skinLook(mySkin);
    this.onStart = null;
    this.onFinish = null;
    this.skins = new Map(); // nombre -> { id, seed }
    this.finishes = new Map(); // nombre -> { time, strokes }
    this.channel = db.channel(`race:${partyId}`, { config: { broadcast: { self: false } } });
    this.channel
      .on('broadcast', { event: 'hello' }, ({ payload }) => {
        if (!payload || typeof payload.name !== 'string' || payload.name === this.name) return;
        const fresh = !this.skins.has(payload.name);
        this.skins.set(payload.name, skinLook(payload.skin));
        if (fresh) this.hello(); // el que llega nuevo aún no sabe la mía
      })
      .on('broadcast', { event: 'start' }, ({ payload }) => {
        if (!payload || !Number.isFinite(payload.seed) || !Array.isArray(payload.order)) return;
        if (payload.skin) this.skins.set(payload.name, skinLook(payload.skin));
        this.finishes.clear();
        // las versiones anteriores no mandan circuito: raceTrackId deja el Burgueño, el único que tienen
        this.onStart?.({ seed: payload.seed, order: payload.order.filter((n) => typeof n === 'string').slice(0, 8), track: raceTrackId(payload.track) });
      })
      .on('broadcast', { event: 'finish' }, ({ payload }) => {
        if (!payload || typeof payload.name !== 'string' || payload.name === this.name) return;
        const time = Number.isFinite(payload.time) ? payload.time : null;
        this.finishes.set(payload.name, { time, strokes: Number.isInteger(payload.strokes) ? payload.strokes : 0 });
        this.onFinish?.(payload.name);
      })
      .subscribe((status) => { if (status === 'SUBSCRIBED') this.hello(); });
  }

  #send(event, payload) {
    this.channel.send({ type: 'broadcast', event, payload }).catch?.(() => { });
  }

  hello() {
    this.#send('hello', { name: this.name, skin: this.mySkin });
  }

  /** Skin de un jugador (la última que dijo; classic si aún no llegó su «hello»). */
  skinOf(name) {
    return this.skins.get(name) ?? skinLook(null);
  }

  start(seed, order, track) {
    this.finishes.clear();
    this.#send('start', { seed, order, track: raceTrackId(track), name: this.name, skin: this.mySkin });
  }

  finish({ time, strokes }) {
    this.#send('finish', { name: this.name, time, strokes });
  }

  close() {
    this.onStart = null;
    this.onFinish = null;
    this.db.removeChannel(this.channel).catch?.(() => { });
  }
}
