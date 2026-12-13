// Aviso aplazado de un hoyo (p. ej. el final, 2,2 s después de embocar). Uno como mucho, y se cancela al cambiar de
// hoyo o liberar el juego: si no, un final viejo acabaría el hoyo nuevo.
export function createHoleTimer() {
  let id = null;
  const cancel = () => {
    clearTimeout(id);
    id = null;
  };
  return {
    start(fn, ms) {
      cancel();
      id = setTimeout(() => { id = null; fn(); }, ms);
    },
    cancel,
  };
}
