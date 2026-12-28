// Música de El Barco del Kraken lista para sonar: un búfer de dos canales que NO son izquierda y derecha, sino las dos capas
// (0: calma, 1: tormenta). Van en el mismo búfer para que no se puedan desacompasar; audio.js las separa y las mezcla.
import { MUSIC_RATE, renderKrakenLayers } from './krakenSynth.js';

/** En un Worker; si el navegador no puede, aquí mismo y a trozos de 6 ms. */
async function layers(rate) {
  if (typeof Worker === 'function') {
    let worker = null;
    try {
      worker = new Worker(new URL('./krakenWorker.js', import.meta.url), { type: 'module' });
      return await new Promise((ok, fail) => {
        worker.onmessage = (e) => ok(e.data);
        worker.onerror = (e) => fail(new Error(e?.message || 'worker'));
        worker.postMessage(rate);
      });
    } catch { /* sigue abajo */ } finally {
      worker?.terminate();
    }
  }
  let since = performance.now();
  return renderKrakenLayers(rate, async () => {
    if (performance.now() - since < 6) return;
    await new Promise((r) => { setTimeout(r, 0); });
    since = performance.now();
  });
}

export async function renderKrakenMusic(ctx) {
  const { calma, tormenta } = await layers(MUSIC_RATE);
  const out = ctx.createBuffer(2, calma.length, MUSIC_RATE);
  out.copyToChannel(calma, 0);
  out.copyToChannel(tormenta, 1);
  return out;
}
