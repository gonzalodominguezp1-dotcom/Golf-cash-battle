// Modo carrera en escritorio: W avanza, S frena, A y D giran (también las flechas). Sin DOM: GolfGame le pasa las teclas.

const KEYS = { KeyW: 'gas', ArrowUp: 'gas', KeyS: 'brake', ArrowDown: 'brake', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
const TURN_IN = 4.5; // por segundo: el giro entra en ~0,2 s, un toque corto corrige poco
const TURN_OUT = 9; // y al soltar se endereza antes
const FULL = 0.85; // tope con teclas: algo menos que el volante entero

export const isDriveKey = (code) => Object.hasOwn(KEYS, code);

export function createKeys() {
  const down = new Set();
  const on = (action) => [...down].some((code) => KEYS[code] === action);
  let steer = 0;
  return {
    press(code) { if (isDriveKey(code)) down.add(code); },
    release(code) { down.delete(code); },
    clear() { down.clear(); steer = 0; },
    get gas() { return on('gas'); },
    get brake() { return on('brake'); },
    /** Giro de este paso (-1..1), suavizado. */
    steer(dt) {
      const goal = ((on('right') ? 1 : 0) - (on('left') ? 1 : 0)) * FULL;
      const step = (goal === 0 || goal * steer < 0 ? TURN_OUT : TURN_IN) * dt;
      steer += Math.min(step, Math.max(-step, goal - steer));
      return steer;
    },
  };
}
