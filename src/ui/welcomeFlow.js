// Cuándo sale el popup de bienvenida (sin DOM: main.js le pasa el estado y cómo abrirlo).
// 1. Solo si esta pestaña acaba de verificar el email (takeJustVerified, src/account/verifiedChannel.js)
//    y este navegador no lo tiene ya marcado para esa cuenta.
// 2. Espera a que el hub esté a la vista (sin splash, sin partida, sin otra ventana encima).
// 3. Reclama en el servidor (claim_welcome_tutorial): solo la primera vez devuelve true. Se marca al enseñarlo:
//    cerrar a medias cuenta como visto. Si el servidor falla, se enseña igual y queda marcado en local.
import { canShowNow, claimOutcome, shouldOffer } from '../screens/tutorialRules.js';

export const seenKey = (uid) => `gcb.tutorialSeen.${uid}`;
const POLL_MS = 400;
const MAX_WAIT_MS = 120000;

const defaultEvery = (fn) => {
  const id = setInterval(fn, POLL_MS);
  const cap = setTimeout(() => clearInterval(id), MAX_WAIT_MS);
  return () => { clearInterval(id); clearTimeout(cap); };
};

/** Devuelve una función para dejar de esperar. */
export function startWelcome({ uid, takeJustVerified, storage, claim, getState, open, every = defaultEvery }) {
  const key = seenKey(uid);
  let seenLocally = false;
  try { seenLocally = storage?.getItem(key) === '1'; } catch { }
  if (!shouldOffer({ justVerified: takeJustVerified(), seenLocally })) return () => {};

  let busy = false;
  let stop = () => {};
  const mark = () => { try { storage?.setItem(key, '1'); } catch { } };
  const tick = () => {
    if (busy) return;
    let state;
    try { state = getState(); } catch { return; }
    if (!canShowNow(state)) return;
    busy = true;
    stop();
    Promise.resolve()
      .then(() => claim())
      .then((value) => ({ ok: true, value }), () => ({ ok: false }))
      .then((res) => {
        mark();
        // el jugador pudo irse del hub mientras respondía el servidor: entonces ya no se enseña sola
        let still = false;
        try { still = canShowNow(getState()); } catch { }
        if (claimOutcome(res) === 'show' && still) open();
      });
  };
  stop = every(tick);
  return () => stop();
}
