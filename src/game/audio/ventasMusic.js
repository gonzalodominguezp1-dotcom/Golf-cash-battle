// Música de La Plaza de Las Ventas lista para sonar: una pista mono en bucle. Se calcula en un Worker; si el navegador no
// puede, aquí mismo y a trozos.
import { MUSIC_RATE } from './ventasScore.js';
import { renderVentas } from './ventasSynth.js';
import { enTallerVentas } from './ventasTaller.js';

async function pista() {
  try {
    return (await enTallerVentas('musica')).musica;
  } catch {
    let since = performance.now();
    return renderVentas(async () => {
      if (performance.now() - since < 6) return;
      await new Promise((r) => { setTimeout(r, 0); });
      since = performance.now();
    });
  }
}

export async function renderVentasMusic(ctx) {
  const d = await pista(), out = ctx.createBuffer(1, d.length, MUSIC_RATE);
  out.copyToChannel(d, 0);
  return out;
}
