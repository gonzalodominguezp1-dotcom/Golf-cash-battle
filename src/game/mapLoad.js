// Carga de un mapa elegido en «Mapas» detrás de su pantalla de carga (src/ui/mapLoading.js). Sin three ni DOM: todo se
// inyecta. El trabajo lo hace gamePreloader (el calentado de la sala); aquí solo se ordena, se cuenta y se entra.
// El avance sale solo de pasos terminados y de bytes descargados: nunca del tiempo.

import { withCap } from './warmupRules.js';

// parte de la barra de cada paso, en el orden en que ocurren
const PARTS = [['engine', 0.15], ['model', 0.25], ['static', 0.1], ['ball', 0.1], ['effects', 0.1], ['textures', 0.15], ['shaders', 0.15]];
// paso del motor -> [aviso que se ve, parte de la barra que empieza]
const STEPS = {
  model: ['field', 'model'], visuals: ['field', 'static'], static: ['field', 'static'], ball: ['ball', 'ball'],
  effects: ['effects', 'effects'], textures: ['textures', 'textures'], shaders: ['shaders', 'shaders'],
};
const WATCH_MS = 150;
const GRACE_MS = 6000; // preparar acaba solo al llegar el límite; esto es la red por si no lo hace
const ENTER_CAP_MS = 6000;

/** Avance 0..1 al empezar la parte `part`, con `frac` de ella hecha y `model` (0..1) del campo ya descargado. */
export function progressOf(part, frac = 0, model = 0) {
  let sum = 0;
  let before = true;
  for (const [id, weight] of PARTS) {
    if (id === part) {
      sum += weight * (id === 'model' ? Math.max(frac, model) : frac);
      before = false;
    } else if (before) sum += weight;
    else if (id === 'model') sum += weight * model; // el campo baja a la vez que el motor
  }
  return Math.min(1, sum);
}

/**
 * deps: show({ onBack, onRetry }) -> vista; painted() -> promesa del siguiente fotograma; preload(onBytes): empieza a bajar
 * el campo; importGame() -> Promise; warm({ deadline, onStep }) -> handle de gamePreloader; take(handle) -> juego o null;
 * enter(juego|null) -> { ready, alive() }: monta la partida; alive(): seguimos en Mapas; leave(): salir de la partida
 * recién montada; onClose(): siempre al terminar, una vez; limitMs; now(); timers.
 * Devuelve { back() }: lo mismo que «Volver».
 */
export function startMapLoad({ show, painted, preload, importGame, warm, take, enter, alive, leave, onClose = () => {}, limitMs, now = () => performance.now(), timers = globalThis }) {
  let run = 0, closed = false, entered = null, handle = null;
  let part = 'engine', frac = 0, model = 0;
  const view = show({ onBack: () => back(), onRetry: () => { view.restart(); attempt(); } });

  const paint = () => view.setProgress(progressOf(part, frac, model));
  const at = (next, f = 0) => { part = next; frac = f; paint(); };
  const watch = timers.setInterval(() => { if (!(entered ?? { alive }).alive()) close(true); }, WATCH_MS);

  function close(instant = false) {
    if (closed) return;
    closed = true;
    run++;
    timers.clearInterval(watch);
    if (!entered) handle?.cancel(); // suelta lo que se estuviera preparando
    onClose();
    view.close({ instant });
  }

  function back() {
    if (closed) return;
    const playing = !!entered;
    close(true);
    if (playing) leave();
  }

  /** Aviso de cada paso: se espera a que se pinte, porque el paso que viene puede bloquear el hilo. */
  function onStep(name, detail) {
    const step = STEPS[name];
    if (!step || closed) return undefined;
    view.setStep(step[0], detail);
    at(step[1], detail?.total ? detail.done / detail.total : 0);
    return detail ? undefined : painted();
  }

  async function attempt() {
    const my = ++run;
    const stale = () => closed || my !== run;
    const deadline = now() + limitMs;
    model = 0;
    view.setStep('engine');
    at('engine');
    await painted();
    if (stale()) return;
    // campo y motor bajan a la vez
    Promise.resolve().then(() => preload((p) => { if (!stale()) { model = p; paint(); } })).catch(() => {});
    const engine = await withCap(importGame(), limitMs, timers).catch(() => ({ ok: false }));
    if (stale()) return;
    if (!engine.ok) { view.fail('engine'); return; } // sin motor no hay a dónde entrar: Reintentar o Volver
    at('model');
    handle = warm({ deadline, onStep });
    await withCap(handle.ready, Math.max(0, deadline - now()) + GRACE_MS, timers).catch(() => {});
    if (stale()) return;
    if (!alive()) { close(true); return; }
    view.setStep('enter');
    view.setProgress(1);
    await painted();
    if (stale()) return;
    if (!alive()) { close(true); return; }
    // sin juego preparado (falló o no llegó) se entra por el camino de siempre
    entered = enter(take(handle));
    await withCap(entered.ready, ENTER_CAP_MS, timers).catch(() => {});
    // el primer dibujo del campo (y la foto del minimapa) queda detrás de la pantalla
    await painted();
    await painted();
    close();
  }

  attempt();
  return { back };
}
