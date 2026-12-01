// Teclado de las capas de la partida (pausa, confirmación y resultado) y de los avisos (`.overlay`).

/** La tecla no llega a nadie más, tampoco a otro listener del mismo nodo (GolfGame también escucha en window). */
export function swallow(e) {
  e.stopPropagation();
  e.stopImmediatePropagation?.();
}

/**
 * Con un aviso (`.overlay`) a la vista, Enter pulsa su botón principal y Esc el de cerrar, y nadie más recibe la
 * tecla: si el botón lo quita, el Esc abriría la pausa del juego de detrás. Esc nunca pulsa «Reintentar» (`.retry`):
 * si el aviso no tiene otra salida, no hace nada. Devuelve true si hay aviso.
 */
export function overlayKey(e) {
  const overlay = document.querySelector('.overlay');
  if (!overlay) return false;
  // dentro del panel de ajustes, Enter y las flechas son del control que tiene el foco
  if (e.target?.closest?.('.sp')) return true;
  const btn = e.code === 'Enter' ? overlay.querySelector('.primary, .next, .confirm, button:not(.close):not(.cancel)')
    : e.code === 'Escape' ? overlay.querySelector('.close, .cancel, .home') ?? overlay.querySelector('button:not(.retry)')
      : null;
  if (btn || e.code === 'Escape') {
    e.preventDefault();
    swallow(e);
    btn?.click();
  }
  return true;
}

/** El foco está en un control que el navegador pulsa solo con Enter o Espacio. */
export const onControl = (e) => !!e.target?.closest?.('button, summary, a, input, select');
