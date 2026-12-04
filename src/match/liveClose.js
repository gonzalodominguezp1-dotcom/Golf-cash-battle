// Final de una partida en vivo: decidir tras la ronda (esperar, desempatar o cerrar) y enseñar la espera o el
// resultado. Sin DOM ni servidor: main.js pasa lo que pinta y lo que llama. `live` es la partida de main.js.
import { liveRound, myTiebreak, roundComplete, roundPending, roundReady, stillPlaying } from './liveRules.js';

const TIEBREAK_BANNER_MS = 1800; // lo que se ve la distancia del desempate antes del final

/**
 * @param {object} d
 * @param {(match) => Promise} d.finish cierra tu ronda en el servidor
 * @param {(match) => Promise} d.status refresca la partida
 * @param {(live) => any} d.record suma la XP una sola vez y devuelve lo ganado
 * @param {() => void} d.stopLive suelta la partida; quita cualquier `.overlay`, así que va antes de pintar
 * @param {() => void} d.clearNotices quita el aviso (`.overlay`) que haya
 * @param {(live, pendingOf) => void} d.showWaiting
 * @param {(live, tied) => void} d.playTiebreak
 * @param {(live, gained) => void} d.showFinal
 * @param {() => void} d.showGone error de una partida que ya no existe para ti
 */
export function createLiveClose(d) {
  /**
   * Pide cerrar tu ronda (`leave_tournament`: repetirla no cambia nada si ya lo estaba). Nunca dos peticiones a la
   * vez: quien llega con una en marcha espera a esa. Si falla, la repite el siguiente latido.
   */
  function closeRound(live) {
    live.closeCall ??= d.finish(live.match)
      .catch((e) => {
        if (e?.code !== 'match_not_found' || live.stopped) return;
        d.stopLive(); // ya no estás en ella: repetir no sirve de nada
        d.showGone();
      })
      .finally(() => { live.closeCall = null; });
    return live.closeCall;
  }

  /** Se pidió cerrar la ronda, no hay petición en marcha y el servidor no la da por cerrada. */
  const closeFailed = (live) => !live.stopped && !live.closeCall && liveRound(live) === 'closing';

  /**
   * El cierre se decidió pero no llegó. Si desde entonces ha vuelto un rival que se daba por desconectado, aún puede
   * haber desempate y cerrar ahora te dejaría sin él. Con un hoyo rechazado o el desempate jugado no hay nada que decidir.
   */
  function mustDecideAgain({ match, tying }) {
    if (tying || !roundComplete(match.me, match.holes)) return false;
    return !roundReady(match.players, match.holes) || !!myTiebreak(match);
  }

  async function decide(live) {
    if (live.stopped || live.decided) return;
    const { match } = live;
    if (match.status !== 'open') {
      live.decided = true;
      return showResults(live);
    }
    if (!roundReady(match.players, match.holes)) return d.showWaiting(live, roundPending);
    live.decided = true;
    const tied = myTiebreak(match);
    if (tied) {
      live.onStatus = null;
      return d.playTiebreak(live, tied);
    }
    live.finished = true; // desde ya: salir mientras responde no es abandonar
    await closeRound(live);
    return showResults(live);
  }

  async function showResults(live) {
    if (!live || live.stopped) return; // ya se salió: nada que pintar ni pantalla de la que sacarle
    const { match } = live;
    live.finished = true;
    live.check = null;
    live.onStatus = null;
    clearInterval(live.timer);
    d.clearNotices();
    // si llegas aquí sin haber cerrado tu ronda en el servidor (p. ej. te rechazó un
    // hoyo), ciérrala: si no, tu latido la tendría abierta y nadie cobraría hasta que salieras
    if (liveRound(live) === 'closing') await closeRound(live);
    else {
      try {
        await d.status(match);
      } catch { }
    }
    if (live.stopped) return; // salió mientras respondía
    if (match.status !== 'open') {
      const gained = d.record(live);
      d.stopLive();
      d.showFinal(live, gained);
      return;
    }
    // partida abierta: se espera a los demás. Cuando cambia el estado o quién falta, se actualiza en el sitio
    const key = () => `${match.status}:${stillPlaying(match).length}`;
    const first = key();
    d.showWaiting(live, stillPlaying);
    live.onStatus = () => {
      if (key() !== first) showResults(live);
    };
  }

  return {
    decide,
    showResults,

    /** Latido: el estado de la partida se acaba de refrescar. Si el cierre de la ronda no llegó, se reintenta. */
    async beat(live) {
      if (closeFailed(live) && mustDecideAgain(live)) {
        live.finished = false;
        live.decided = false;
        live.onStatus = () => decide(live);
      }
      live.onStatus?.();
      if (!closeFailed(live)) return;
      await closeRound(live);
      if (!live.stopped) live.onStatus?.();
    },

    /** El desempate ya está en el servidor, que cierra la ronda: salir no es abandonar. */
    tiebreakSent(live, showBanner) {
      if (live.stopped) return;
      live.finished = true;
      showBanner();
      setTimeout(() => showResults(live), TIEBREAK_BANNER_MS); // si sale antes, live.stopped lo frena
    },
  };
}
