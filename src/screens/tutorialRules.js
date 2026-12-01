// Reglas puras del popup de bienvenida y del tutorial por pasos (sin DOM). La vista está en src/ui/tutorial.js.

/** Pasos en orden. `controls` enseña el dispositivo que se usa, con opción de ver el otro. */
export const STEP_IDS = Object.freeze(['intro', 'controls', 'timer', 'tables', 'skins', 'friends', 'finish']);

/** `matchMedia('(pointer: coarse)').matches` -> dispositivo. */
export const deviceFromPointer = (coarse) => (coarse === true ? 'mobile' : 'desktop');
export const otherDevice = (d) => (d === 'mobile' ? 'desktop' : 'mobile');

const norm = (d) => (d === 'mobile' ? 'mobile' : 'desktop');

/** Estado del tour: paso actual y dispositivo que se enseña en el paso de controles (empieza en el propio). */
export const startTour = (device) => Object.freeze({ index: 0, shown: norm(device) });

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
  };
}

/**
 * Se ofrece solo en la primera entrada tras verificar el email en esta pestaña (peekJustVerified)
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

/**
 * Solo con el hub a la vista: sin partida, sin búsqueda de rivales en marcha (la sala vuelve sola al arrancar),
 * sin splash y sin otra ventana (recompensa, aviso modal) encima.
 */
export const canShowNow = ({ routeId, inMatch = false, searching = false, splashVisible = false, blocked = false } = {}) =>
  routeId === 'hub' && !inMatch && !searching && !splashVisible && !blocked;

/**
 * Primera pintura del diálogo. Si lanza, `close('skip')` deshace lo ya montado (#app inert, raíz, oyentes)
 * para que el juego no quede bloqueado debajo, y el error sigue hacia quien abrió.
 */
export function firstPaint(paint, close) {
  try {
    paint();
  } catch (err) {
    close('skip');
    throw err;
  }
}

/**
 * Qué hace el diálogo con una tecla. `focus` es el índice del elemento enfocado entre los `count` enfocables
 * del diálogo, o -1 si el foco está fuera (p. ej. tras un clic en el fondo, que lo deja en body).
 * Acciones: 'skip' (Esc), 'focus' con `index` (Tab atrapado), 'next'/'prev' (flechas en el tour),
 * 'refocus' (otra tecla con el foco fuera: vuelve a la tarjeta) y 'none'.
 * La vista para todas las teclas antes de que lleguen a los atajos globales; esto solo decide qué hacer con ellas.
 */
export function tutorialKey({ key, shiftKey = false, phase, focus = -1, count = 0, first = false, last = false } = {}) {
  if (key === 'Escape') return { action: 'skip' };
  if (key === 'Tab') {
    if (!count) return { action: 'none' };
    let index;
    if (focus < 0) index = shiftKey ? count - 1 : 0;
    else if (shiftKey) index = focus === 0 ? count - 1 : focus - 1;
    else index = focus === count - 1 ? 0 : focus + 1;
    return { action: 'focus', index };
  }
  if (phase === 'tour' && key === 'ArrowRight') return { action: last ? 'none' : 'next' };
  if (phase === 'tour' && key === 'ArrowLeft') return { action: first ? 'none' : 'prev' };
  return { action: focus < 0 ? 'refocus' : 'none' };
}
