// Reglas de entrada de puntero (tarea 6: en móvil los controles se quedaban muertos tras un aviso
// de Chrome). Sin DOM ni WebGL: GolfGame les pasa su estado (`host`, con `drag`), el Set de dedos y
// el canvas, y así se prueban en Node con un canvas falso.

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

/** Suelta las capturas de los dedos y del drag, olvida los dedos y quita el drag. No toca la carga ni la órbita. */
export function releaseTouches(host, touches, el) {
  const ids = new Set(touches);
  if (host.drag) ids.add(host.drag.id);
  for (const id of ids) {
    try { if (el?.hasPointerCapture?.(id)) el.releasePointerCapture(id); } catch {}
  }
  touches.clear();
  host.drag = null;
}

/** Entrada a limpio: lo táctil, la órbita del ratón y la carga (`cancelAim`). */
export function resetInput(host, touches, el, cancelAim) {
  releaseTouches(host, touches, el);
  host.orbiting = false;
  host.orbitYaw = 0;
  host.mouseTurns = 0;
  cancelAim();
}

/**
 * Toque nuevo en el canvas. Un drag colgado se descarta con `reset` (reseteo completo) antes de
 * meter el dedo nuevo. Sin drag vivo, los dedos que queden son de contactos que se fueron sin
 * pointerup: se olvidan. @returns {boolean} false = segundo dedo con el primero vivo, se ignora.
 */
export function beginTouch(host, touches, el, pointerId, reset) {
  const d = host.drag;
  const action = touchDownAction({ drag: d, pointerId, dragHasCapture: !!d && !!el.hasPointerCapture?.(d.id) });
  if (action === 'ignore') {
    touches.add(pointerId);
    return false;
  }
  if (action === 'replace') reset();
  else touches.clear();
  touches.add(pointerId);
  try { el.setPointerCapture?.(pointerId); } catch {}
  return true;
}

/**
 * pointerup de un dedo: lo olvida y, si era el del drag, lo quita (también en pausa o en la vista
 * completa, para no dejarlo colgado). @returns el drag que debe tirar, o null.
 */
export function touchUp(host, touches, pointerId, blocked) {
  touches.delete(pointerId);
  const d = host.drag;
  if (!d || d.id !== pointerId) return null;
  host.drag = null;
  return d.shoot && !blocked ? d : null;
}
