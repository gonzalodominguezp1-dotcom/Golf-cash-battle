// Cuándo sale el popup de bienvenida (sin DOM: main.js le pasa el estado y cómo abrirlo).
// 1. Solo si esta pestaña acaba de verificar el email de esta cuenta (`gcb.justVerified` en sessionStorage guarda el
//    uid, src/account/verifiedChannel.js) y este navegador no lo tiene ya marcado para ella. Se lee sin borrarla.
//    O si quedó pendiente en esta pestaña para esta cuenta (PENDING_KEY, ver 5).
// 2. Espera a que el hub esté a la vista (sin splash, sin partida ni búsqueda, sin otra ventana encima), como mucho
//    MAX_WAIT_MS. Si caduca, la marca sigue y start() lo reintenta la próxima vez que se monte el hub en esta sesión.
// 3. Carga la vista (plazo LOAD_TIMEOUT_MS). Si falla o vence, no se reclama ni se marca nada (se reintenta igual).
// 4. Reclama en el servidor (claim_welcome_tutorial, plazo CLAIM_TIMEOUT_MS): solo la primera vez devuelve true.
//    Si el servidor falla o no responde a tiempo, se enseña igual (respaldo local). Si dice que ya lo vio, se marca
//    y se borra la marca de la pestaña.
// 5. Si toca enseñarlo pero el jugador ya no está en el hub, o abrir la vista lanza, queda pendiente en esta pestaña
//    (sessionStorage, con el uid): el próximo montaje del hub lo abre sin volver a reclamar. Si la ruta sigue siendo
//    el hub (lo tapa una ventana), vuelve a sondear en vez de esperar al próximo montaje. Si este navegador ya lo
//    tiene marcado (pestaña duplicada), la pendiente se descarta sin abrir.
// 6. Al abrirse: marca local, se borra la marca de la pestaña y la pendiente. Cerrar a medias cuenta como visto.
import { canShowNow, claimOutcome, shouldOffer } from '../screens/tutorialRules.js';

export const seenKey = (uid) => `gcb.tutorialSeen.${uid}`;
export const POLL_MS = 400;
export const MAX_WAIT_MS = 120000;
export const CLAIM_TIMEOUT_MS = 8000;
export const LOAD_TIMEOUT_MS = 8000;
/** sessionStorage: uid con el popup pendiente de enseñar en esta pestaña (el servidor ya lo dio por visto). */
export const PENDING_KEY = 'gcb.tutorialPending';

const defaultEvery = (fn) => {
  const id = setInterval(fn, POLL_MS);
  return () => clearInterval(id);
};

const withTimeout = (promise, ms, label) => new Promise((resolve, reject) => {
  const id = setTimeout(() => reject(new Error(label)), ms);
  promise.then(
    (v) => { clearTimeout(id); resolve(v); },
    (e) => { clearTimeout(id); reject(e); },
  );
});

/**
 * `start()` arranca la espera; no hace nada si ya espera, si ya se resolvió en esta sesión o si no toca.
 * `load()` -> Promise<vista>; `open(vista)` la enseña (si lanza, queda pendiente y se avisa a `onError`).
 * `storage`: localStorage (visto en este navegador); `session`: sessionStorage (pendiente en esta pestaña).
 */
export function createWelcome({
  uid, justVerified, consumeJustVerified, storage, session, claim, load, getState, open,
  every = defaultEvery, now = Date.now, claimTimeoutMs = CLAIM_TIMEOUT_MS, loadTimeoutMs = LOAD_TIMEOUT_MS,
  maxWaitMs = MAX_WAIT_MS, onError = (err) => console.error('[gcb] tutorial:', err),
}) {
  const key = seenKey(uid);
  let waiting = false;
  let done = false;
  let retryHub = false;

  const seenLocally = () => {
    try { return storage?.getItem(key) === '1'; } catch { return false; }
  };
  const mark = () => {
    try { storage?.setItem(key, '1'); } catch { /* sin localStorage: queda la marca del servidor */ }
  };
  const pending = () => {
    try { return !!uid && session?.getItem(PENDING_KEY) === String(uid); } catch { return false; }
  };
  const setPending = (on) => {
    try {
      if (on) session?.setItem(PENDING_KEY, String(uid));
      else if (session?.getItem(PENDING_KEY) === String(uid)) session.removeItem(PENDING_KEY); // la de otra cuenta no se toca
    } catch { /* sin sessionStorage: no queda pendiente */ }
  };
  const readState = () => {
    try { return getState(); } catch { return null; }
  };
  const onHub = () => {
    const st = readState();
    return !!st && canShowNow(st);
  };

  // enseña la vista si el jugador sigue en el hub; si no está o abrir lanza, queda pendiente para el próximo hub
  const show = (view) => {
    if (!onHub()) {
      setPending(true);
      // bloqueado por un overlay pero aún en el hub: no esperar al próximo montaje, vuelve a sondear (tras el finally)
      retryHub = readState()?.routeId === 'hub';
      return;
    }
    try {
      Promise.resolve(open(view)).catch(onError);
    } catch (err) {
      onError(err);
      return setPending(true);
    }
    done = true;
    mark();
    setPending(false);
    consumeJustVerified();
  };

  const claimAndShow = (view) => withTimeout(Promise.resolve().then(claim), claimTimeoutMs, 'claim_timeout')
    .then((value) => ({ ok: true, value }), () => ({ ok: false }))
    .then((res) => {
      if (claimOutcome(res) === 'show') return show(view);
      // ya lo vio (otro dispositivo): queda marcado y no se ofrece más
      done = true;
      mark();
      consumeJustVerified();
    });

  function start() {
    if (waiting || done) return;
    if (!pending() && !shouldOffer({ justVerified: justVerified(), seenLocally: seenLocally() })) return;
    waiting = true;
    retryHub = false;
    const since = now();
    let busy = false;
    let stop = () => {};
    const end = () => { stop(); waiting = false; };

    const tick = () => {
      if (busy) return;
      if (now() - since > maxWaitMs) return end();
      if (!onHub()) return;
      busy = true;
      stop();
      withTimeout(Promise.resolve().then(load), loadTimeoutMs, 'load_timeout')
        .then(
          // pendiente de esta pestaña: el servidor ya lo dio por visto, no se vuelve a reclamar
          (view) => {
            if (!pending()) return claimAndShow(view);
            // duplicar la pestaña copia la marca pendiente: si este navegador ya lo vio, no se enseña otra vez
            if (seenLocally()) {
              done = true;
              setPending(false);
              consumeJustVerified();
              return;
            }
            return show(view);
          },
          () => { /* sin la vista no se reclama: se reintenta al volver al hub */ },
        )
        .catch(onError)
        .finally(() => {
          busy = false;
          waiting = false;
          if (retryHub && !done) { retryHub = false; start(); } // waiting ya es false: no se duplican intervalos
        });
    };
    stop = every(tick);
  }

  return { start };
}
