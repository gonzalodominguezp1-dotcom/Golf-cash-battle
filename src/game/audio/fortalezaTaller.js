// Encargos al Worker de La Fortaleza de los Espectros: calcula su música o su ambiente fuera del hilo del juego.

/** `encargo`: la frecuencia de la música (número) o 'ambiente'. Falla si el navegador no puede; quien llama tiene su plan B. */
export async function enTaller(encargo) {
  if (typeof Worker !== 'function') throw new Error('sin Worker');
  const worker = new Worker(new URL('./fortalezaWorker.js', import.meta.url), { type: 'module' });
  try {
    return await new Promise((ok, fail) => {
      worker.onmessage = (e) => ok(e.data);
      worker.onerror = (e) => fail(new Error(e?.message || 'worker'));
      worker.postMessage(encargo);
    });
  } finally {
    worker.terminate();
  }
}
