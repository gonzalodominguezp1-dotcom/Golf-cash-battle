// Música de La Fortaleza de los Espectros lista para sonar: un búfer de dos canales que NO son izquierda y derecha, sino las
// dos capas (0: vigilia, 1: cima). audio.js las separa y las mezcla, igual que las de krakenMusic.js.
import { MUSIC_RATE, renderFortalezaLayers } from './fortalezaSynth.js';
import { enTaller } from './fortalezaTaller.js';

/** En un Worker; si el navegador no puede, aquí mismo y a trozos. */
async function layers(rate) {
  try {
    return await enTaller(rate);
  } catch {
    let since = performance.now();
    return renderFortalezaLayers(rate, async () => {
      if (performance.now() - since < 6) return;
      await new Promise((r) => { setTimeout(r, 0); });
      since = performance.now();
    });
  }
}

export async function renderFortalezaMusic(ctx) {
  const { vigilia, cima } = await layers(MUSIC_RATE);
  const out = ctx.createBuffer(2, vigilia.length, MUSIC_RATE);
  out.copyToChannel(vigilia, 0);
  out.copyToChannel(cima, 1);
  return out;
}
