// Salida de una partida hacia el hub: primero se libera todo lo de la partida (sonido del final, sala en vivo,
// renderer, guard de «atrás», sondeos) y solo después se navega. El orden importa: stopLive antes del repintado.
// La escena 3D del hub la recrea el propio hub al llegar (ctx.actions.reviveHubScene), tras este releasePlay.
export function createGoHome({ leaveFinale, stopLive, releasePlay, go }) {
  return function goHome() {
    leaveFinale();
    stopLive();
    releasePlay();
    go('home');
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
