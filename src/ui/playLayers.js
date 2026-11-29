// Capas que se ven sobre la partida: menú de pausa, confirmación de salida y resultado. Un solo dueño para que nunca
// haya dos procesando la misma tecla. main.js decide qué enseñar; aquí, qué se cierra al enseñarlo.
import { mountResultScreen } from './resultScreen.js';
import { openPauseMenu, openQuitConfirm } from './pauseMenu.js';

/** La pregunta de salida sigue valiendo mientras la espera se refresca con la ronda aún abierta. */
const keepsQuestion = (prev, next) => [prev, next].every((m) => m?.state === 'waiting' && m.round === 'open');

/**
 * @param {{ root: HTMLElement, getGame: () => object|null, paintHost: () => void }} o `paintHost` retira la pantalla
 *   del router cuando no hay juego detrás (volver a entrar en una partida ya jugada).
 *
 * El modelo del resultado admite `exitWarning`: con texto, «Salir» y «atrás» preguntan antes de llamar a `onExit`.
 */
export function createPlayLayers({ root, getGame, paintHost }) {
  let pause = null;
  let confirm = null;
  let result = null;
  let model = null;

  const liveGame = () => {
    const g = getGame();
    return g && !g.disposed ? g : null;
  };

  /** Cierra la pausa en silencio: sin onResume ni captura del puntero, y con el juego sin pausar. */
  function closePause() {
    if (pause?.isOpen) {
      pause.close({ silent: true });
      liveGame()?.setPaused?.(false);
    }
    pause = null;
  }

  function closeConfirm() {
    confirm?.close({ silent: true });
    confirm = null;
  }

  function closeResult() {
    const view = result;
    result = null;
    model = null;
    view?.close();
  }

  function askQuit({ text, tier = null, onQuit }) {
    if (confirm?.isOpen) return; // ya está preguntando
    closePause();
    liveGame()?.exitPointerLock?.();
    confirm = openQuitConfirm(root, { text, tier, onQuit });
  }

  /** Salida del resultado a la vista («Salir» y «atrás»). */
  function requestExit() {
    const { exitWarning, tier, onExit } = model;
    if (exitWarning) askQuit({ text: exitWarning, tier, onQuit: onExit });
    else onExit?.();
  }

  return {
    get pauseOpen() { return !!pause?.isOpen; },
    get confirmOpen() { return !!confirm?.isOpen; },
    get resultOpen() { return !!result?.isOpen; },
    get resultEl() { return result?.el ?? null; },
    closePause,
    /** Cierra la pausa como «Seguir jugando». */
    resumePause: () => pause?.close(),
    closeResult,
    askQuit,
    /** Con un resultado, una pregunta o un aviso (`.overlay`) a la vista no hay nada que pausar. */
    get canPause() { return !this.resultOpen && !this.confirmOpen && !document.querySelector('.overlay'); },

    openPause(view, options) {
      if (!this.canPause) return;
      pause = openPauseMenu(view, options);
    },

    /** Enseña un aviso (`.overlay`). La pausa se cierra: lo taparía y se quedaría con sus teclas. */
    showNotice(el) {
      closePause();
      root.append(el);
    },

    /** Si ya hay un resultado a la vista, lo actualiza en el sitio. */
    showResult(next) {
      const open = this.resultOpen; // uno desconectado se destruye aquí
      closePause();
      if (!(open && keepsQuestion(model, next))) closeConfirm();
      const hadGame = !!liveGame();
      const backdrop = open ? model.backdrop : hadGame ? 'game' : 'table';
      const data = {
        ...next,
        backdrop,
        actions: { ...next.actions, onExit: () => requestExit() },
        onClose: () => liveGame()?.setIdle?.(false),
      };
      if (!open) {
        closeResult();
        if (!hadGame) paintHost();
      }
      model = { ...next, backdrop, onExit: next.actions?.onExit };
      if (open) {
        result.update(data);
        return;
      }
      result = mountResultScreen(root, data);
      liveGame()?.setIdle?.(true); // el 3D de detrás deja de dibujar mientras se ve el resultado
    },

    /** «Atrás» sobre el resultado = su salida. Con una acción en marcha (revancha, recompensas) no hace nada. */
    back() {
      if (this.resultOpen && !result.busy) requestExit();
    },

    closeAll() {
      closePause();
      closeConfirm();
      closeResult();
    },
  };
}

/**
 * Fin de un hoyo: una sola vez, cierra la pausa (en vivo el reloj sigue con ella abierta) y bloquea el juego.
 * Es de un hoyo concreto: `getGame` da el juego de ese hoyo, no el de ahora, e `isCurrent(game)` dice si su pantalla
 * sigue a la vista con él. Con F3 el objeto del juego se repite entre hoyos; la pantalla, nunca.
 */
export function createHoleEnd({ layers, getGame, isCurrent, onEnd = () => {}, onDone }) {
  let ended = false;
  return (strokes) => {
    const game = getGame();
    if (ended || !game || game.disposed || !isCurrent(game)) return;
    ended = true;
    layers.closePause();
    game.locked = true;
    game.exitPointerLock?.();
    onEnd(game);
    onDone(game, strokes);
  };
}
