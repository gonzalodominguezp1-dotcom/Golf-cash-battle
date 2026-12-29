/** ?skinlab=1: laboratorio de bolas en vez del juego. */
export function isSkinLabRequested() {
  try {
    return typeof location !== 'undefined' && new URLSearchParams(location.search).get('skinlab') === '1';
  } catch {
    return false;
  }
}
