// Cuándo sale el popup de bienvenida (sin DOM: main.js le pasa el estado y cómo abrirlo).
// 1. Solo si esta pestaña acaba de verificar el email (`gcb.justVerified` en sessionStorage, src/account/verifiedChannel.js)
//    y este navegador no lo tiene ya marcado para esa cuenta. La marca de la pestaña se lee sin borrarla.
// 2. Espera a que el hub esté a la vista (sin splash, sin partida, sin otra ventana encima), como mucho MAX_WAIT_MS.
//    Si caduca, la marca sigue y start() lo reintenta la próxima vez que se monte el hub en esta sesión.
// 3. Carga la vista. Si falla, no se reclama ni se marca nada (se reintenta igual que en 2).
// 4. Reclama en el servidor (claim_welcome_tutorial, plazo CLAIM_TIMEOUT_MS): solo la primera vez devuelve true.
//    Se marca al enseñarlo: cerrar a medias cuenta como visto. Si el servidor falla o no responde a tiempo,
//    se enseña igual y queda marcado en local. Solo entonces se borra la marca de la pestaña.
import { canShowNow, claimOutcome, shouldOffer } from '../screens/tutorialRules.js';

export const seenKey = (uid) => `gcb.tutorialSeen.${uid}`;
export const POLL_MS = 400;
export const MAX_WAIT_MS = 120000;
export const CLAIM_TIMEOUT_MS = 8000;

const defaultEvery = (fn) => {
  const id = setInterval(fn, POLL_MS);
  return () => clearInterval(id);
};

const withTimeout = (promise, ms) => new Promise((resolve, reject) => {
  const id = setTimeout(() => reject(new Error('claim_timeout')), ms);
  promise.then(
    (v) => { clearTimeout(id); resolve(v); },
    (e) => { clearTimeout(id); reject(e); },
  );
});

/**
 * `start()` arranca la espera; no hace nada si ya espera, si ya se resolvió en esta sesión o si no toca.
 * `load()` -> Promise<vista>; `open(vista)` la enseña.
 */
export function createWelcome({
  uid, justVerified, consumeJustVerified, storage, claim, load, getState, open,
  every = defaultEvery, now = Date.now, claimTimeoutMs = CLAIM_TIMEOUT_MS, maxWaitMs = MAX_WAIT_MS,
}) {
  const key = seenKey(uid);
  let waiting = false;
  let done = false;

  const seenLocally = () => {
    try { return storage?.getItem(key) === '1'; } catch { return false; }
  };
  const mark = () => {
    try { storage?.setItem(key, '1'); } catch { /* sin localStorage: queda la marca del servidor */ }
  };
  const readState = () => {
    try { return getState(); } catch { return null; }
  };

  function start() {
    if (waiting || done) return;
    if (!shouldOffer({ justVerified: justVerified(), seenLocally: seenLocally() })) return;
    waiting = true;
    const since = now();
    let busy = false;
    let stop = () => {};
    const end = () => { stop(); waiting = false; };

    const tick = () => {
      if (busy) return;
      if (now() - since > maxWaitMs) return end();
      const state = readState();
      if (!state || !canShowNow(state)) return;
      busy = true;
      stop();
      Promise.resolve()
        .then(() => load())
        .then(
          (view) => Promise.resolve()
            .then(() => withTimeout(Promise.resolve().then(() => claim()), claimTimeoutMs))
            .then((value) => ({ ok: true, value }), () => ({ ok: false }))
            .then((res) => {
              done = true;
              mark();
              consumeJustVerified();
              // el jugador pudo irse del hub mientras respondía el servidor: entonces ya no se enseña sola
              const still = readState();
              if (claimOutcome(res) === 'show' && still && canShowNow(still)) open(view);
            }),
          () => { /* sin la vista no se reclama: se reintenta al volver al hub */ },
        )
        .finally(() => { busy = false; waiting = false; });
    };
    stop = every(tick);
  }

  return { start };
}
