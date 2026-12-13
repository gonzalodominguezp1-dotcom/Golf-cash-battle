// Sondeo del grupo con ciclo de vida: estado del grupo, acciones y torneos nuevos del grupo.
import { newPartyMatch, partyMessage } from './partyRules.js';

export const PARTY_POLL_MS = 3000;
const PARTY_SEEN = 'gcb.party.seen';
const NO_ME_WAIT_MS = 45000; // plazo para que aparezca mi plaza en un torneo abierto antes de darlo por ajeno

export function createPartyWatch({ parties, tournaments, tiers, timers = globalThis, storage, isOpen = () => false, now = Date.now }) {
  const subs = new Set();
  const matchSubs = new Set();
  const watch = { state: null };
  let running = false;
  let busy = false;
  let handle = null;
  let gen = 0;
  const noMe = new Map(); // id de torneo -> instante en que se vio por primera vez sin mi plaza
  let opening = null; // torneo que se está abriendo ahora (evita abrirlo dos veces mientras no está marcado como visto)

  // el almacenamiento se resuelve al usarlo: con el acceso bloqueado, `localStorage` lanza
  const store = () => storage ?? globalThis.localStorage;
  const seen = () => { try { return store().getItem(PARTY_SEEN); } catch { return null; } };
  const markSeen = (id) => { try { store().setItem(PARTY_SEEN, id); } catch { } };
  const restoreSeen = (prev) => { try { store().setItem(PARTY_SEEN, prev ?? ''); } catch { } };
  const emit = (msg = '') => { for (const fn of [...subs]) fn(watch.state, { msg }); };

  // si el grupo acaba de entrar en un torneo, se avisa a quien escuche (sala o seguir jugando)
  async function openIfNew(state) {
    const id = newPartyMatch(state?.party, seen());
    // sin nadie que lo abra no se marca como visto: se abrirá cuando alguien se suscriba
    if (!id || matchSubs.size === 0) return false;
    if (opening === id) return false;
    opening = id;
    try {
      return await open(id);
    } finally {
      opening = null;
    }
  }

  async function open(id) {
    const myGen = gen;
    const prev = seen();
    let match;
    try { match = await tournaments.get(id, tiers); } catch { return false; } // sin marcar: se reintenta en el siguiente sondeo
    if (myGen !== gen) return false;
    // aún sin mi plaza (lectura temprana): se reintenta unas veces antes de darlo por ajeno (un torneo viejo del grupo)
    if (match.status === 'open' && !match.me) {
      if (!noMe.has(id)) noMe.set(id, now());
      if (now() - noMe.get(id) < NO_ME_WAIT_MS) return false;
    }
    markSeen(id); // visto desde aquí (evita abrirlo dos veces a la vez); se desmarca si abrirlo falla
    if (match.status !== 'open' || !match.me || match.me.finished) return false;
    try {
      for (const fn of [...matchSubs]) await fn(match);
    } catch {
      // si la partida llegó a abrirse (falló algo después), reabrirla haría salir del torneo ya pagado: se queda visto
      if (isOpen(id)) return true;
      restoreSeen(prev);
      return false;
    }
    return true;
  }

  watch.apply = async (job, okMsg = '') => {
    if (busy) return;
    busy = true;
    try {
      const state = await job();
      if (await openIfNew(state)) return;
      watch.state = state;
      emit(okMsg);
    } catch (e) {
      emit(partyMessage(e.code));
    } finally {
      busy = false;
    }
  };

  watch.pickTier = (tier) =>
    watch.apply(async () => {
      if (!watch.state.party.leader) {
        // un miembro solo puede confirmar la mesa que ya eligió el líder
        if (watch.state.party.tier_id !== tier.id) throw Object.assign(new Error(), { code: 'not_leader' });
        return parties.ready(true);
      }
      await parties.setTier(tier.id);
      return parties.ready(true);
    });

  async function poll(myGen) {
    if (!busy) {
      try {
        const state = await parties.mine();
        if (myGen !== gen) return;
        if (!(await openIfNew(state)) && JSON.stringify(state) !== JSON.stringify(watch.state)) {
          watch.state = state;
          emit('');
        }
      } catch { }
    }
    if (myGen === gen && running) handle = timers.setTimeout(() => poll(myGen), PARTY_POLL_MS);
  }

  // Cuenta de usuarios: start() suma y arranca con el primero; stop() resta y para al llegar a 0.
  // Así una pantalla nueva puede montarse (start) antes de que se destruya la vieja (stop) sin dejar el sondeo parado.
  // stop({ force: true }) lo para del todo (empezar partida, salir).
  // start() devuelve su `release`: resta una sola vez y solo si no hubo un stop forzado entre medias. Sin eso, la pantalla
  // vieja (que el host destruye DESPUÉS de montar la nueva) restaba el uso de la nueva tras el stop forzado de leavePlay.
  let users = 0;
  let epoch = 0;
  watch.users = () => users;
  watch.start = () => {
    if (!parties) return () => {};
    users++;
    const mine = epoch;
    let released = false;
    if (!running) {
      running = true;
      poll(++gen);
    }
    return () => {
      if (released || mine !== epoch) return;
      released = true;
      watch.stop();
    };
  };
  watch.stop = ({ force = false } = {}) => {
    if (force) epoch++;
    users = force ? 0 : Math.max(0, users - 1);
    if (users > 0 || !running) return;
    running = false;
    gen++;
    if (handle != null) timers.clearTimeout(handle);
    handle = null;
  };
  watch.subscribe = (fn) => { subs.add(fn); return () => subs.delete(fn); };
  watch.onNewMatch = (fn) => { matchSubs.add(fn); return () => matchSubs.delete(fn); };
  return watch;
}
