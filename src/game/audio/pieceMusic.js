// Música de un mapa lista para sonar: la partitura está en pieces/<id>.js y los instrumentos en pieceSynth.js.
const RATE = 22050; // el de pieceSynth.js, sin cargarlo en el hilo principal

/** En un Worker; si el navegador no puede, aquí mismo y a trozos de 6 ms. */
async function render(id) {
  if (typeof Worker === 'function') {
    let worker = null;
    try {
      worker = new Worker(new URL('./pieceWorker.js', import.meta.url), { type: 'module' });
      return await new Promise((ok, fail) => {
        worker.onmessage = (e) => (e.data ? ok(e.data) : fail(new Error('worker')));
        worker.onerror = (e) => fail(new Error(e?.message || 'worker'));
        worker.postMessage({ id, rate: RATE });
      });
    } catch { /* sigue abajo */ } finally {
      worker?.terminate();
    }
  }
  const [{ PIECES }, { renderPiece }] = await Promise.all([import('./pieces/index.js'), import('./pieceSynth.js')]);
  let since = performance.now();
  return renderPiece(PIECES[id], RATE, async () => {
    if (performance.now() - since < 6) return;
    await new Promise((r) => { setTimeout(r, 0); });
    since = performance.now();
  });
}

export async function renderPieceMusic(ctx, id) {
  const data = await render(id);
  const out = ctx.createBuffer(1, data.length, RATE);
  out.copyToChannel(data, 0);
  return out;
}
