// Calcula la música de un mapa fuera del hilo del juego (pieceMusic.js).
import { PIECES } from './pieces/index.js';
import { renderPiece } from './pieceSynth.js';

self.onmessage = async ({ data: { id, rate } }) => {
  try {
    const data = await renderPiece(PIECES[id], rate);
    self.postMessage(data, [data.buffer]);
  } catch {
    self.postMessage(null); // un fallo aquí dentro no llega solo al hilo del juego: sin esto se quedaría esperando
  }
};
