// Reglas de gestos (tarea 7): zoom con pellizco, rueda = zoom y menos tiros sin querer en móvil.
// Sin DOM ni WebGL, para probarlas en Node. GolfGame las usa en su bloque de entrada.

/** Límites de `zoomLevel` (multiplica la distancia de la cámara: menor = más cerca). */
export const PLAY_ZOOM = Object.freeze({ min: 0.65, max: 1.55 });
export const OVERVIEW_ZOOM = Object.freeze({ min: 0.55, max: 1.9 });

/** Tiro táctil: hasta separarse esto de donde se tocó la bola, soltar no tira (toque corto). */
export const TOUCH_DEADZONE_PX = 14;
/** Tiro táctil: hay que alejarse más de esto antes de poder cancelar volviendo a la zona muerta. */
export const TOUCH_CANCEL_PX = 28;
/** Tiro táctil: potencia mínima para tirar (el ratón sigue con la suya). */
export const TOUCH_MIN_POWER = 0.06;

/** Rueda: cambio de zoom por píxel de deltaY (una muesca de 100 px ≈ 8 %). */
export const WHEEL_ZOOM_PER_PX = 0.0008;
/** Ctrl + rueda (pellizco de trackpad: el navegador lo manda así): deltas pequeños, factor propio. */
export const WHEEL_PINCH_ZOOM_PER_PX = 0.01;
/** Rueda: tope por evento, para que un pico (deltaMode página, ratones raros) no salte al límite. */
export const WHEEL_MAX_PX = 160;
/** Ctrl + rueda: tope propio por evento (con un ratón normal, una muesca de 100 px daría ×2.7; así, ×1.35). */
export const WHEEL_PINCH_MAX_PX = 30;
const WHEEL_LINE_PX = 16;
const WHEEL_PAGE_PX = 800;
/** Suavizado del zoom (por segundo): más alto = llega antes al objetivo. */
export const ZOOM_SMOOTH_RATE = 14;
const ZOOM_SNAP = 1e-3;

const limitsOf = (overview) => (overview ? OVERVIEW_ZOOM : PLAY_ZOOM);

/** Zoom dentro de los límites de la vista (juego o mapa). Lo que no es número vuelve a 1. */
export function clampZoom(z, overview) {
  const { min, max } = limitsOf(overview);
  if (!Number.isFinite(z)) return 1;
  return Math.min(max, Math.max(min, z));
}

/**
 * Zoom del pellizco: el zoom de salida por la proporción entre la distancia inicial de los dedos y
 * la actual. Separar (dist crece) acerca la cámara. Dedos juntos (distancia 0) no cambian nada.
 */
export function pinchZoom({ startZoom, startDist, dist, overview }) {
  if (!(startDist > 0) || !(dist > 0)) return clampZoom(startZoom, overview);
  return clampZoom(startZoom * (startDist / dist), overview);
}

/** deltaY de la rueda en píxeles (deltaMode 1 = líneas, 2 = páginas), recortado a WHEEL_MAX_PX (con ctrlKey, a WHEEL_PINCH_MAX_PX). */
function wheelPx({ deltaY, deltaMode, ctrlKey }) {
  const unit = deltaMode === 1 ? WHEEL_LINE_PX : deltaMode === 2 ? WHEEL_PAGE_PX : 1;
  const px = (Number(deltaY) || 0) * unit;
  const max = ctrlKey ? WHEEL_PINCH_MAX_PX : WHEEL_MAX_PX;
  return Math.min(max, Math.max(-max, px));
}

/**
 * Zoom tras un evento de rueda: proporcional a deltaY (rueda abajo aleja). Multiplicativo: igual de suave cerca y lejos.
 * Con ctrlKey es el pellizco del trackpad y usa WHEEL_PINCH_ZOOM_PER_PX.
 */
export function wheelZoom(zoom, e, overview) {
  const perPx = e.ctrlKey ? WHEEL_PINCH_ZOOM_PER_PX : WHEEL_ZOOM_PER_PX;
  return clampZoom(clampZoom(zoom, overview) * Math.exp(wheelPx(e) * perPx), overview);
}

/** Un fotograma de suavizado hacia el objetivo; acaba exacto en él. */
export function approachZoom(current, target, dt) {
  if (!(dt > 0)) return current;
  const next = current + (target - current) * (1 - Math.exp(-ZOOM_SMOOTH_RATE * dt));
  return Math.abs(target - next) < ZOOM_SNAP ? target : next;
}

/**
 * Fase de un tiro táctil según la distancia del dedo a donde tocó la bola (`dist`) y la mayor que
 * ha llegado a tener (`maxDist`).
 * - 'idle': no ha salido de la zona muerta; soltar no tira.
 * - 'aim': apuntando; soltar tira si llega a la potencia mínima.
 * - 'cancel': pasó de TOUCH_CANCEL_PX y ha vuelto a la zona muerta (casi encima del inicio); soltar cancela.
 * @returns {'idle'|'aim'|'cancel'}
 */
export function touchAimPhase({ dist, maxDist }) {
  if (!(maxDist > TOUCH_DEADZONE_PX)) return 'idle';
  if (maxDist > TOUCH_CANCEL_PX && dist <= TOUCH_DEADZONE_PX) return 'cancel';
  return 'aim';
}

/**
 * Fuerza por arrastre vertical (ratón y dedo): `base` más `dy` por la sensibilidad (`factor`) sobre el
 * 32 % del alto `h`, entre 0 y 1.
 */
export function dragPower({ base = 0, dy, factor = 1, h }) {
  if (!(h > 0)) return 0;
  return Math.min(1, Math.max(0, base + (dy * factor) / (h * 0.32)));
}

/** Fuerza táctil según la fase: solo cuenta apuntando; en la zona muerta y al cancelar es 0 (sin arco ni barra). */
export function aimPower({ phase, raw }) {
  return phase === 'aim' ? raw : 0;
}

/** ¿Tira al soltar el dedo? Solo apuntando y con la potencia mínima táctil. */
export function touchReleaseShoots({ phase, power }) {
  return phase === 'aim' && power >= TOUCH_MIN_POWER;
}

/**
 * Plano cercano de la cámara según lo lejos que mira. Con near fijo en 0,05 y la vista general a más de 100 m (el
 * estadio), el búfer de profundidad no distingue caras a pocos centímetros (líneas del campo, aceras, butacas) y
 * parpadean al mover la cámara. Se sube near con la distancia (un 2 %), sin bajar de 0,05 (vista de la bola) ni pasar
 * de 2 m.
 */
export function cameraNear(dist) {
  return Math.min(2, Math.max(0.05, dist * 0.02));
}
