// Salida de una partida hacia el hub: primero se libera todo lo de la partida (sonido del final, sala en vivo,
// renderer, guard de «atrás», sondeos) y solo después se navega. El orden importa: stopLive antes del repintado.
// La escena 3D del hub la recrea el propio hub al llegar (ctx.actions.reviveHubScene), tras este releasePlay.
import { liveRoundOpen } from '../match/liveRules.js';

export function createGoHome({ leaveFinale, stopLive, releasePlay, go }) {
  return function goHome() {
    leaveFinale();
    stopLive();
    releasePlay();
    go('home');
  };
}

/**
 * La partida a la vista, sea cual sea el modo. `getStage`: la pantalla de partida; `getGame`: el juego 3D;
 * `getLive`: la partida en vivo (también mientras se busca rival, que sigue en segundo plano y no cuenta).
 */
export function createPlaySession({ getStage, getGame, getLive, leaveFinale, stopLive, releasePlay }) {
  return {
    /** La ronda en vivo sigue abierta para ti: salir tiene coste. */
    roundOpen: () => liveRoundOpen(getLive()),
    /** Hay algo de una partida que cerrar antes de enseñar otra pantalla. */
    active() {
      const live = getLive();
      return !!(getStage() || getGame() || (live && !live.searching));
    },
    /** Cierra todo lo de la partida: música del final, sala en vivo (abandona si la ronda seguía abierta) y juego. */
    leave() {
      leaveFinale();
      stopLive();
      releasePlay();
    },
  };
}

/**
 * Navegar con una partida a la vista. Con la ronda en vivo abierta se pregunta antes (`ask(onQuit)`): si cancela, no
 * se mueve; si confirma, sale de la partida y después navega. En el resto de casos se cierra lo de la partida sin
 * preguntar, para que ningún resultado quede detrás de la pantalla nueva ni se pinte encima.
 * `refresh` aplica lo mismo al repintado de la pantalla en la que ya se está, del que el router no avisa.
 */
export function guardPlayNavigation({ router, roundOpen, active, ask, leave }) {
  const hold = (proceed) => {
    if (!roundOpen()) return false;
    ask(() => {
      leave();
      proceed();
    });
    return true;
  };
  router.setNavGuard(hold);
  router.subscribe(() => { if (active()) leave(); });
  return {
    refresh(paint) {
      const run = () => {
        if (active()) leave();
        return paint();
      };
      return hold(run) ? undefined : run();
    },
  };
}
