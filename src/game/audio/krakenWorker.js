// Calcula la música de El Barco del Kraken fuera del hilo del juego (krakenMusic.js).
import { renderKrakenLayers } from './krakenSynth.js';

self.onmessage = async ({ data: rate }) => {
  const { calma, tormenta } = await renderKrakenLayers(rate);
  self.postMessage({ calma, tormenta }, [calma.buffer, tormenta.buffer]);
};
