// Reglas puras del popup de bienvenida y del tutorial por pasos (sin DOM). La vista está en src/ui/tutorial.js.

/** Pasos en orden. `controls` enseña el dispositivo que se usa, con opción de ver el otro. */
export const STEP_IDS = Object.freeze(['intro', 'controls', 'timer', 'tables', 'skins', 'friends', 'finish']);

/** `matchMedia('(pointer: coarse)').matches` -> dispositivo. */
export const deviceFromPointer = (coarse) => (coarse === true ? 'mobile' : 'desktop');
export const otherDevice = (d) => (d === 'mobile' ? 'desktop' : 'mobile');

const norm = (d) => (d === 'mobile' ? 'mobile' : 'desktop');

/** Estado del tour: paso actual, dispositivo propio y el que se está enseñando en el paso de controles. */
export function startTour(device) {
  const own = norm(device);
  return Object.freeze({ index: 0, own, shown: own });
}

const at = (s, index) => Object.freeze({ ...s, index: Math.max(0, Math.min(STEP_IDS.length - 1, index)) });
export const nextStep = (s) => at(s, s.index + 1);
export const prevStep = (s) => at(s, s.index - 1);
export const toggleDevice = (s) => Object.freeze({ ...s, shown: otherDevice(s.shown) });

/** Lo que pinta la vista: id, posición, barra de progreso y dispositivo de los controles. */
export function tourView(s) {
  const total = STEP_IDS.length;
  const current = s.index + 1;
  return {
    id: STEP_IDS[s.index],
    current,
    total,
    pct: Math.round((current / total) * 100),
    first: s.index === 0,
    last: s.index === total - 1,
    device: s.shown,
    native: s.shown === s.own,
  };
}

/**
 * Se ofrece solo en la primera entrada tras verificar el email en esta pestaña (takeJustVerified)
 * y si este navegador no lo tiene ya marcado. Cuentas antiguas y recargas no lo ven solas.
 */
export const shouldOffer = ({ justVerified = false, seenLocally = false } = {}) => justVerified === true && !seenLocally;

/**
 * Respuesta de `claim_welcome_tutorial` (true = primera vez, ya queda marcado en el servidor).
 * Si la llamada falla (RPC aún sin desplegar o red), la cuenta acaba de verificarse: se enseña y se marca en local.
 */
export function claimOutcome({ ok = false, value = null } = {}) {
  if (!ok) return 'show';
  return value === true ? 'show' : 'skip';
}

/** Solo con el hub a la vista: sin partida, sin splash y sin otra ventana (recompensa, aviso modal) encima. */
export const canShowNow = ({ routeId, inMatch = false, splashVisible = false, blocked = false } = {}) =>
  routeId === 'hub' && !inMatch && !splashVisible && !blocked;

/** Botón final: a Modo Libre para practicar; si no está accesible, a Mesas. Destinos de `go()` de main.js. */
export const finishTarget = ({ freeplayLocked = false } = {}) => (freeplayLocked ? 'lobby' : 'freeplay');
