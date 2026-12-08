// Sondeo del grupo mientras el hub es la pantalla de arriba (el hub no tiene panel de grupo): si la sala completa un torneo, se abre.
// Cada cambio de ruta llama a onRoute(id): al llegar al hub se pide start() y al salir se libera lo pedido.
export function createHubWatch({ getPartyWatch, rootId, hasName }) {
  let release = null;
  return function onRoute(id) {
    release?.(); // un stop forzado (releasePlay) lo pudo anular: se vuelve a pedir cada vez
    release = id === rootId && hasName() ? getPartyWatch()?.start() ?? null : null;
  };
}
