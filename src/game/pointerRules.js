// Reglas de entrada de puntero (tarea 6: en móvil los controles se quedaban muertos tras un aviso
// de Chrome). Sin DOM ni WebGL: GolfGame les pasa su estado (`host`, con `drag`), el Map de dedos (id → posición) y
// el canvas, y así se prueban en Node con un canvas falso.

import { pinchZoom } from './gestureRules.js';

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
 * Toque nuevo en el canvas con o sin gesto en curso.
 * - 'start': no hay drag, empieza uno.
 * - 'replace': el gesto es viejo (su dedo ya no tiene captura, o el mismo id vuelve a bajar): se descarta y empieza el nuevo.
 * - 'pinch': segundo dedo con el primero aún vivo: empieza el pellizco (tarea 7).
 * - 'ignore': tercer dedo con un pellizco vivo.
 * @returns {'start'|'replace'|'pinch'|'ignore'}
 */
export function touchDownAction({ drag, pinch, pointerId, dragHasCapture, pinchHasCapture }) {
  if (pinch) {
    if (pinch.a === pointerId || pinch.b === pointerId || !pinchHasCapture) return 'replace';
    return 'ignore';
  }
  if (!drag) return 'start';
  if (drag.id === pointerId || !dragHasCapture) return 'replace';
  return 'pinch';
}

/**
 * ¿Sigue vivo el dedo? Con captura, lo dice el canvas. Si la captura no funciona (sin hasPointerCapture o
 * setPointerCapture lanzó), vive mientras siga en `touches` (sin pointerup ni pointercancel) y no lleve
 * más de STALE_TOUCH_MS sin pointerdown ni pointermove (`lastSeen`): si no, es un fantasma.
 */
function alive(el, touches, id, now) {
  const t = touches.get(id);
  if (t?.uncaptured || typeof el?.hasPointerCapture !== 'function') {
    return !!t && !(now - t.lastSeen > STALE_TOUCH_MS);
  }
  return !!el.hasPointerCapture(id);
}

/** Dedo sin captura que lleva más de esto sin pointerdown ni pointermove: es un fantasma (se fue sin pointerup ni pointercancel). */
export const STALE_TOUCH_MS = 500;

const inPinch = (pinch, id) => !!pinch && (pinch.a === id || pinch.b === id);
const gap = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);

/** Suelta las capturas de los dedos, del drag y del pellizco, olvida los dedos y quita los gestos. No toca la carga ni la órbita. */
export function releaseTouches(host, touches, el) {
  const ids = new Set(touches.keys());
  if (host.drag) ids.add(host.drag.id);
  if (host.pinch) { ids.add(host.pinch.a); ids.add(host.pinch.b); }
  for (const id of ids) {
    try { if (el?.hasPointerCapture?.(id)) el.releasePointerCapture(id); } catch {}
  }
  touches.clear();
  host.drag = null;
  host.pinch = null;
}

/** Entrada a limpio: lo táctil (con el pellizco), la órbita del ratón y la carga (`cancelAim`). */
export function resetInput(host, touches, el, cancelAim) {
  releaseTouches(host, touches, el);
  host.orbiting = false;
  host.orbitYaw = 0;
  host.mouseTurns = 0;
  cancelAim();
}

/**
 * Toque nuevo en el canvas. Un gesto colgado se descarta con `reset` (reseteo completo) antes de
 * meter el dedo nuevo. Después se olvidan los dedos que no tienen captura (contactos que se fueron
 * sin pointerup); los vivos se quedan. Con otro dedo vivo empieza el pellizco: la carga del tiro se
 * cancela sin tirar (`cancelAim`) y el zoom parte de `zoom`. Los dedos sin captura que llevan más de
 * STALE_TOUCH_MS quietos (`now`, reloj inyectable) cuentan como idos.
 * @returns {'start'|'pinch'|'ignore'} 'start' = el que llama crea el drag de un dedo.
 */
export function beginTouch(host, touches, el, pointerId, pos, { reset, cancelAim, zoom = 1, now = performance.now() }) {
  const d = host.drag, p = host.pinch;
  const has = (id) => alive(el, touches, id, now);
  const action = touchDownAction({
    drag: d, pinch: p, pointerId,
    dragHasCapture: !!d && has(d.id),
    pinchHasCapture: !!p && has(p.a) && has(p.b),
  });
  if (action === 'ignore') return 'ignore';
  if (action === 'replace') reset();
  for (const id of [...touches.keys()]) {
    if (id === pointerId || !has(id)) touches.delete(id);
  }
  let uncaptured = typeof el?.hasPointerCapture !== 'function';
  try { el.setPointerCapture?.(pointerId); } catch { uncaptured = true; }
  touches.set(pointerId, { x: pos.x, y: pos.y, uncaptured, lastSeen: now });
  const other = [...touches.keys()].find((id) => id !== pointerId);
  if (other === undefined) return 'start';
  cancelAim();
  host.drag = null;
  host.pinch = { a: other, b: pointerId, startDist: gap(touches.get(other), pos), startZoom: zoom };
  return 'pinch';
}

/**
 * pointermove de un dedo: guarda su posición y su `lastSeen` (`now`) y, si es del pellizco, devuelve el zoom nuevo.
 * @returns {number|null} null = no es del pellizco.
 */
export function pinchMove(host, touches, pointerId, pos, overview, now = performance.now()) {
  if (!touches.has(pointerId)) return null;
  Object.assign(touches.get(pointerId), { x: pos.x, y: pos.y, lastSeen: now });
  const p = host.pinch;
  if (!inPinch(p, pointerId)) return null;
  const a = touches.get(p.a), b = touches.get(p.b);
  if (!a || !b) return null;
  return pinchZoom({ startZoom: p.startZoom, startDist: p.startDist, dist: gap(a, b), overview });
}

/**
 * pointerup de un dedo: lo olvida. Si era del pellizco, el pellizco acaba sin tiro (el dedo que
 * queda no hace nada hasta levantarse: así no hay salto de cámara). Si era el del drag, lo quita
 * (también en pausa o en la vista completa, para no dejarlo colgado). @returns el drag que debe tirar, o null.
 */
export function touchUp(host, touches, pointerId, blocked) {
  touches.delete(pointerId);
  if (inPinch(host.pinch, pointerId)) {
    host.pinch = null;
    return null;
  }
  const d = host.drag;
  if (!d || d.id !== pointerId) return null;
  host.drag = null;
  return d.shoot && !blocked ? d : null;
}

/** Dedo perdido (pointercancel, lostpointercapture): lo olvida y acaba su pellizco. @returns true si llevaba el drag o el pellizco. */
export function touchGone(host, touches, pointerId) {
  touches.delete(pointerId);
  if (inPinch(host.pinch, pointerId)) {
    host.pinch = null;
    return true;
  }
  return host.drag?.id === pointerId;
}

const PAGE_GESTURES = ['gesturestart', 'gesturechange'];

/**
 * iOS Safari: evita el zoom de página con dos dedos (ignora user-scalable=no del viewport). Escucha en
 * `el` (el canvas del juego), no en document. @returns la función que quita los dos gestos.
 */
export function blockPageGestures(el) {
  if (!el) return () => {};
  const stop = (e) => e.preventDefault();
  for (const type of PAGE_GESTURES) el.addEventListener(type, stop, { passive: false });
  return () => {
    for (const type of PAGE_GESTURES) el.removeEventListener(type, stop);
  };
}
