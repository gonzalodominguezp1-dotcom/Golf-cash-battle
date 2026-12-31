// Piezas comunes de la síntesis en JavaScript puro (krakenSynth.js y pieceSynth.js): sala, sierra limpia y azar repetible.

/** Sala grande: seis peines con filtro y tres pasa-todo (Schroeder), sumados a la señal seca. */
export function reverb(dry, wet, rate) {
  const n = dry.length, k = rate / 44100;
  const combs = [1687, 1601, 2053, 2251, 1867, 2399].map((d) => ({ b: new Float32Array(Math.round(d * k * 1.35)), i: 0, lp: 0 }));
  const passes = [556, 441, 225].map((d) => ({ b: new Float32Array(Math.round(d * k)), i: 0 }));
  const pre = Math.round(rate * 5);
  for (let t = -pre; t < n; t++) {
    const x = wet[t < 0 ? t + n : t];
    let y = 0;
    for (const c of combs) {
      const o = c.b[c.i];
      c.lp = o * 0.62 + c.lp * 0.38;
      c.b[c.i] = x + c.lp * 0.86;
      if (++c.i === c.b.length) c.i = 0;
      y += o;
    }
    y /= 6;
    for (const p of passes) {
      const o = p.b[p.i], v = y + o * 0.5;
      p.b[p.i] = v;
      if (++p.i === p.b.length) p.i = 0;
      y = o - v * 0.5;
    }
    if (t >= 0) dry[t] += y;
  }
}

/** Escalón suavizado de la sierra (polyBLEP): evita el siseo del solapamiento. */
export const blep = (p, dt) => {
  if (p < dt) { const x = p / dt; return x + x - x * x - 1; }
  if (p > 1 - dt) { const x = (p - 1) / dt; return x * x + x + x + 1; }
  return 0;
};

/** Azar con semilla: la misma pista sale siempre igual. */
export function rng(seed) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
