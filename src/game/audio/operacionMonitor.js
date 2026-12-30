// Monitor de constantes de La Gran Operación: decide cuándo un roce con el muro es un «pi». Puro: ni audio ni three.
export const MONITOR = {
  soft: 0.25, // m/s: por debajo es la bola apoyada o rodando pegada al muro, no un toque
  gap: 0.16, // s entre pitidos
  graze: 0.6, // m/s: un toque más flojo que esto solo cuenta si la bola venía despegada del muro
  hard: 2, // m/s: un golpe así, y el doble de fuerte que el último, no espera a `gap`...
  hardGap: 0.11, // ...pero sí a que acabe el pitido (dos iguales a la vez se anularían)
  flat: 2.4, // s que calla tras una caída: lo que dura el pitido largo
};

/** `t` es el tiempo del hoyo (s). Si va hacia atrás, el hoyo ha vuelto a empezar. */
export function createMonitor() {
  let beep, hit0, contact, quiet, last;
  const reset = () => { beep = contact = quiet = last = -Infinity; hit0 = 0; };
  reset();
  const at = (t) => { if (t < last) reset(); last = t; };
  return {
    /** ¿Pita este paso? hit: velocidad del choque (0 si no toca nada). */
    wall(hit, t) {
      at(t);
      if (!(hit > 0)) return false;
      const loose = t - contact >= MONITOR.gap, wait = t - beep;
      contact = t;
      if (t < quiet || hit < MONITOR.soft || (hit < MONITOR.graze && !loose)) return false;
      if (wait < MONITOR.gap && !(wait >= MONITOR.hardGap && hit >= MONITOR.hard && hit >= hit0 * 2)) return false;
      beep = t;
      hit0 = hit;
      return true;
    },
    /** Ha caído: suena el pitido largo y los del muro callan. */
    fall(t) { at(t); quiet = t + MONITOR.flat; },
    /** Golpe u hoyo nuevo: todo como al principio. */
    reset,
  };
}
