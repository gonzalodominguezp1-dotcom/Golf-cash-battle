// Calcula la música y el ambiente de La Fortaleza de los Espectros fuera del hilo del juego (fortalezaTaller.js).
import { AMBIENTE } from './fortalezaSonidos.js';
import { renderFortalezaLayers } from './fortalezaSynth.js';

self.onmessage = async ({ data }) => {
  const out = data === 'ambiente' ? Object.fromEntries(Object.entries(AMBIENTE).map(([k, make]) => [k, make()])) : await renderFortalezaLayers(data);
  self.postMessage(out, Object.values(out).map((d) => d.buffer));
};
