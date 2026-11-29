// Teclado de las capas de la partida (pausa, confirmación y resultado).

/** La tecla no llega a nadie más, tampoco a otro listener del mismo nodo (GolfGame también escucha en window). */
export function swallow(e) {
  e.stopPropagation();
  e.stopImmediatePropagation?.();
}

/** El foco está en un control que el navegador pulsa solo con Enter o Espacio. */
export const onControl = (e) => !!e.target?.closest?.('button, summary, a, input, select');
