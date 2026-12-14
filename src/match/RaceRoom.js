/**
 * Carrera en sala: canal en tiempo real (Supabase Realtime, broadcast) del grupo.
 * Cualquiera de la sala manda «start» con una semilla y todos arrancan la misma carrera;
 * al acabar, cada uno manda su tiempo («finish») y todos ven la misma clasificación.
 * Si el canal falla, tu carrera sigue igual (solo no verás a los demás).
 */
export class RaceRoom {
  constructor(db, partyId, myName) {
    this.db = db;
    this.name = myName;
    this.onStart = null;
    this.finishes = new Map(); // nombre -> { time, strokes }
    this.onFinish = null;
    this.channel = db.channel(`race:${partyId}`, { config: { broadcast: { self: false } } });
    this.channel
      .on('broadcast', { event: 'start' }, ({ payload }) => {
        if (payload && Number.isFinite(payload.seed)) this.onStart?.(payload);
      })
      .on('broadcast', { event: 'finish' }, ({ payload }) => {
        if (!payload || typeof payload.name !== 'string' || payload.name === this.name) return;
        const time = Number.isFinite(payload.time) ? payload.time : null;
        this.finishes.set(payload.name, { time, strokes: Number.isInteger(payload.strokes) ? payload.strokes : 0 });
        this.onFinish?.(payload.name);
      })
      .subscribe();
  }

  #send(event, payload) {
    this.channel.send({ type: 'broadcast', event, payload }).catch?.(() => { });
  }

  start(seed) {
    this.finishes.clear();
    this.#send('start', { seed });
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
