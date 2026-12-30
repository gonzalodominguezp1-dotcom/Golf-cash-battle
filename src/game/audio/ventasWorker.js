// Calcula la música y el ambiente de La Plaza de Las Ventas fuera del hilo del juego (ventasTaller.js).
import { AMBIENTE } from './ventasSonidos.js';
import { renderVentas } from './ventasSynth.js';

self.onmessage = async ({ data }) => {
  const out = data === 'ambiente' ? Object.fromEntries(Object.entries(AMBIENTE).map(([k, make]) => [k, make()])) : { musica: await renderVentas() };
  self.postMessage(out, Object.values(out).map((d) => d.buffer));
};
