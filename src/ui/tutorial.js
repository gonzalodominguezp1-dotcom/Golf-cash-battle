// Entrada del tutorial guiado (se descarga al abrirlo: el arranque no la paga). Una sola instancia a la vez.
//   openTutorial({ welcome, name, device, uid, storage, vibrate, env }) -> Promise<'skip'|'finish'|'suspend'>
//     Empieza desde la bienvenida: con `welcome` (cuenta recién verificada) o desde «Ver tutorial» de Ajustes.
//   resumeTutorial(opts) retoma el progreso guardado (gcb.tutorialProgress.<uid>); sin progreso no hace nada.
//   closeTutorial() lo suspende conservando el progreso (p. ej. al empezar una partida en vivo).
//   playHooks(courseIndex), blocksNav(), onRoute(id): enganches para main.js.
// El detalle está en guidedTour.js; las reglas, en src/screens/guidedTourRules.js.
import { createGuidedTour } from './guidedTour.js';
import { progressKey, restore } from '../screens/guidedTourRules.js';

let tour = null;

function start(opts, initial) {
  if (tour) return tour.promise;
  const me = createGuidedTour({ ...opts, initial });
  tour = me;
  me.promise.finally(() => { if (tour === me) tour = null; });
  return me.promise;
}

export const openTutorial = (opts = {}) => start(opts, null);

export function resumeTutorial(opts = {}) {
  if (tour) return tour.promise;
  let raw = null;
  try { raw = opts.storage?.getItem(progressKey(opts.uid ?? 'local')) ?? null; } catch { raw = null; }
  const state = restore(raw);
  if (!state) {
    try { if (raw != null) opts.storage?.removeItem(progressKey(opts.uid ?? 'local')); } catch { /* idem */ }
    return Promise.resolve('none');
  }
  return start({ ...opts, welcome: false }, state);
}

export const closeTutorial = () => tour?.close('suspend');
export const tutorialActive = () => !!tour;
export const blocksNav = () => !!tour?.blocksNav();
export const playHooks = (courseIndex) => tour?.playHooks(courseIndex) ?? null;
export const onRoute = (id) => tour?.onRoute(id);
