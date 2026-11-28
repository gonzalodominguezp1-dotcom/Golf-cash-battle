// Reglas de entrada de puntero (tarea 6: en móvil los controles se quedaban muertos tras un aviso
// de Chrome). Puras: GolfGame les pasa el estado y aplica lo que devuelven.

/** Tipo de puntero de un click: el del evento o, si no lo trae (MouseEvent, click sintético), el del último pointerdown. */
export function pointerTypeOf(eventType, lastType) {
  return eventType || lastType || '';
}

/** ¿Hay un puntero fino (ratón/trackpad)? `any-pointer` cubre el portátil táctil con ratón. Nunca lanza. */
export function hasFinePointer(win) {
  try {
    if (typeof win?.matchMedia !== 'function') return false;
    return !!(win.matchMedia('(pointer: fine)')?.matches || win.matchMedia('(any-pointer: fine)')?.matches);
  } catch {
    return false;
  }
}

/** Pointer lock solo para ratón de verdad en un dispositivo con puntero fino y con la API disponible. */
export function shouldRequestPointerLock({ pointerType, finePointer, supported = true }) {
  return supported !== false && pointerType === 'mouse' && !!finePointer;
}

/**
 * Toque nuevo en el canvas con o sin drag en curso.
 * - 'start': no hay drag, empieza uno.
 * - 'replace': el drag es viejo (su dedo ya no tiene captura, o el mismo id vuelve a bajar): se descarta y empieza el nuevo.
 * - 'ignore': segundo dedo con el primero aún vivo (queda para el pellizco de la tarea 7).
 * @returns {'start'|'replace'|'ignore'}
 */
export function touchDownAction({ drag, pointerId, dragHasCapture }) {
  if (!drag) return 'start';
  if (drag.id === pointerId || !dragHasCapture) return 'replace';
  return 'ignore';
}
