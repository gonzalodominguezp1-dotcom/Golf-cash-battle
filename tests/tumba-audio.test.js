// Sonido de La Tumba del Faraón (AC16): cinco efectos distintos, bucle sin silencio y nada con el sonido apagado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GOLPE_S, TUMBA_SFX } from '../src/game/audio/tumbaSfx.js';
import { AMBIENTE, AMBIENT_RATE } from '../src/game/audio/tumbaAmbiente.js';
import { createTumbaSound } from '../src/game/audio/tumbaObstaculos.js';
import { MUSIC_RATE, pieceFrames, pieceSeconds, renderPiece } from '../src/game/audio/pieceSynth.js';
import tumba from '../src/game/audio/pieces/tumba.js';
import { moverPos } from '../src/game/physics.js';

const SR = 44100;
const CINCO = ['bloque', 'traga', 'fall', 'portal', 'cup'];
const rms = (d, a = 0, b = d.length) => { let s = 0; for (let i = a; i < b; i++) s += d[i] * d[i]; return Math.sqrt(s / (b - a)); };
const peak = (d) => d.reduce((p, v) => Math.max(p, Math.abs(v)), 0);
/** Huella: amplitud por tercios de octava (63 Hz a 12 kHz) en tramos de 93 ms de los primeros 3 s, con longitud 1. */
function huella(d) {
  const N = 4096, bandas = 23, out = [];
  for (let from = 0; from < 3 * SR; from += N) {
    const re = new Float64Array(N), im = new Float64Array(N), fila = new Float64Array(bandas);
    for (let i = 0, j = 0; i < N; i++) { // orden de bits invertidos
      re[j] = (d[from + i] ?? 0) * Math.sin((Math.PI * i) / N) ** 2;
      let m = N >> 1;
      while (m && j & m) { j ^= m; m >>= 1; }
      j |= m;
    }
    for (let len = 2; len <= N; len *= 2) for (let k = 0; k < len / 2; k++) {
      const c = Math.cos((-2 * Math.PI * k) / len), s = Math.sin((-2 * Math.PI * k) / len);
      for (let i = k; i < N; i += len) {
        const q = i + len / 2, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c;
        re[q] = re[i] - x; im[q] = im[i] - y; re[i] += x; im[i] += y;
      }
    }
    for (let i = 1; i < N / 2; i++) {
      const b = Math.round(3 * Math.log2((i * SR) / N / 63));
      if (b >= 0 && b < bandas) fila[b] += re[i] ** 2 + im[i] ** 2;
    }
    out.push(...fila.map(Math.sqrt));
  }
  const n = Math.hypot(...out);
  return out.map((v) => v / n);
}
const parecido = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);

test('los cinco efectos existen, son audio válido y ninguno se parece a otro', () => {
  assert.deepEqual(Object.keys(TUMBA_SFX).sort(), [...CINCO].sort());
  const h = {};
  for (const [set, sr] of [[TUMBA_SFX, SR], [AMBIENTE, AMBIENT_RATE]]) for (const [name, make] of Object.entries(set)) {
    const d = make();
    assert.ok(d.every(Number.isFinite), name);
    assert.ok(peak(d) > 0.3 && peak(d) <= 0.9, `${name}: pico ${peak(d)}`);
    assert.ok(rms(d) > 0.01, `${name}: volumen ${rms(d)}`);
    assert.ok(Math.abs(d[0]) < 0.01 && Math.abs(d.at(-1)) < 1e-3, `${name}: clic en los extremos`);
    assert.ok(d.length / sr <= 8, name);
    if (set === TUMBA_SFX) h[name] = huella(d);
  }
  for (const a of CINCO) for (const b of CINCO) if (a < b) assert.ok(parecido(h[a], h[b]) < 0.6, `${a} y ${b}: ${parecido(h[a], h[b]).toFixed(2)}`);
  // el examen sabe suspender: el mismo sonido algo más flojo y retrasado 20 ms sigue siendo el mismo
  const d = TUMBA_SFX.traga(), copia = new Float32Array(d.length);
  for (let i = 882; i < d.length; i++) copia[i] = d[i - 882] * 0.6;
  assert.ok(parecido(h.traga, huella(copia)) > 0.75, `copia: ${parecido(h.traga, huella(copia)).toFixed(2)}`);
});

test('la caída al foso no lleva golpe seco: entra despacio y se pierde; el bloque sí golpea', () => {
  const salto = (d) => { // mayor subida de volumen entre dos tramos de 10 ms, respecto al tramo más fuerte
    const w = 441, v = Array.from({ length: Math.floor(d.length / w) }, (_, i) => rms(d, i * w, (i + 1) * w));
    return Math.max(...v.slice(1).map((x, i) => x - v[i])) / Math.max(...v);
  };
  assert.ok(salto(TUMBA_SFX.fall()) < 0.4, `foso ${salto(TUMBA_SFX.fall()).toFixed(2)}`);
  assert.ok(salto(TUMBA_SFX.bloque()) > 0.5, `bloque ${salto(TUMBA_SFX.bloque()).toFixed(2)}`);
});

test('música: 70-90 s y la unión del bucle no tiene silencio', async () => {
  assert.ok(pieceSeconds(tumba) >= 70 && pieceSeconds(tumba) <= 90);
  const d = await renderPiece(tumba), n = d.length, w = Math.round(MUSIC_RATE * 0.25), todo = rms(d);
  const db = 20 * Math.log10(todo);
  assert.ok(db > -18 && db < -17, `${db.toFixed(1)} dB`);
  const giro = Float32Array.from({ length: 4 * MUSIC_RATE }, (_, i) => d[(n - 2 * MUSIC_RATE + i) % n]); // 2 s a cada lado
  for (let i = 0; i + w <= giro.length; i += w) assert.ok(rms(giro, i, i + w) > todo * 0.15, `hueco a ${(i / MUSIC_RATE - 2).toFixed(2)} s de la unión`);
});

// ---------- cuándo suena cada cosa ----------
const curso = { movers: [{ x: 6.6, z: 6.865, w: 0.8, d: 2.6, axis: 'z', range: 2.235, speed: 1.1, phase: 3.142 }, { x: 4.2, z: 1.735, w: 0.8, d: 2.6, axis: 'z', range: 2.235, speed: 1.1, phase: 5.383 }],
  pits: [{ kind: 'quicksand', x: 7.1, z: -2.9, r: 0.97 }, { kind: 'abyss', x: -6, z: 7, r: 2 }] };

test('bloques: el golpe cae cuando el bloque está fuera del todo, una vez por vuelta, y lejos o en pausa callan', () => {
  const lanza = (ball, activo = true) => { const v = []; const s = createTumbaSound(curso, (name, vol, x, z) => v.push({ name, vol, x, z, t: now })); let now = 0; for (; now < 20; now += 1 / 60) s.update(now, ball, activo); return v; };
  const v = lanza({ x: 5.4, z: 4.3 });
  assert.ok(v.length >= 6 && v.length <= 8, `${v.length}`);
  for (const e of v) {
    const m = curso.movers.find((k) => k.x === e.x), p = moverPos(m, e.t + GOLPE_S);
    assert.equal(e.name, 'bloque');
    assert.ok(Math.abs(p.z - 4.3) < Math.abs(m.z - 4.3) - m.range + 0.02, 'fuera del todo');
    assert.ok(e.vol > 0.2 && e.vol <= 0.7);
  }
  assert.equal(lanza({ x: -15, z: 4 }).length, 0);
  assert.equal(lanza({ x: 5.4, z: 4.3 }, false).length, 0);
});

test('la bola que se hunde suena a arena en el remolino y a vacío en el abismo', () => {
  const s = createTumbaSound(curso, () => {});
  assert.deepEqual([s.foso(7.2, -2.5), s.foso(-6, 7)], ['traga', 'fall']);
});

// ---------- audio.js con un WebAudio de mentira que recuerda las conexiones ----------
class Param { constructor(v) { this.value = v; } setTargetAtTime(v) { this.value = v; return this; } setValueAtTime(v) { this.value = v; return this; } linearRampToValueAtTime() { return this; } exponentialRampToValueAtTime() { return this; } cancelScheduledValues() { return this; } }
const started = [];
class Node_ {
  constructor(kind) { this.kind = kind; this.to = []; for (const p of ['gain', 'frequency', 'Q', 'detune', 'delayTime', 'playbackRate', 'pan', 'threshold', 'knee', 'ratio', 'attack', 'release']) this[p] = new Param(p === 'gain' || p === 'playbackRate' ? 1 : 0); }
  connect(to) { this.to.push(to); return to; }
  disconnect() { this.to = []; }
  start() { started.push(this); }
  stop() {}
}
class Ctx {
  currentTime = 0; state = 'running'; destination = new Node_('destination');
  resume() { return Promise.resolve(); }
  createBuffer(c, n, r) { const data = Array.from({ length: c }, () => new Float32Array(n)); return { length: n, duration: n / r, getChannelData: (k) => data[k], copyToChannel: (s, k) => data[k].set(s) }; }
}
for (const k of ['Gain', 'BiquadFilter', 'Oscillator', 'BufferSource', 'Delay', 'Convolver', 'DynamicsCompressor', 'ChannelMerger', 'ChannelSplitter', 'StereoPanner']) Ctx.prototype[`create${k}`] = function create() { return new Node_(k); };
globalThis.window = globalThis;
globalThis.AudioContext = Ctx;
globalThis.fetch = () => Promise.resolve({ ok: false });
const audio = await import('../src/game/audio.js');
const espera = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (ok) => { for (let i = 0; i < 1000 && !ok(); i++) await espera(20); assert.ok(ok(), 'no llegó'); };
const played = (fn) => { const n = started.length; fn(); return started.slice(n); };
/** Cuánto de una fuente llega al altavoz: ganancias multiplicadas, sumando todos los caminos. */
const llega = (n) => (n.kind === 'destination' ? 1 : (n.kind === 'Gain' ? Math.abs(n.gain.value) : 1) * n.to.reduce((s, t) => s + (t instanceof Node_ ? llega(t) : 0), 0));
const EFECTOS = [() => audio.sfx.obstacle('bloque', 0.7), () => audio.sfx.splash('traga'), () => audio.sfx.fall(), () => audio.sfx.portal(), () => audio.sfx.cup()];

test('audio.js: cada peligro lanza su búfer, y con el sonido apagado no llega nada al altavoz', async () => {
  audio.unlockAudio();
  audio.setSfxSet('tumba');
  for (const k of CINCO) assert.equal(audio.sfxSource(k), 'tumba', k);
  for (const k of ['putt', 'wall', 'sand']) assert.equal(audio.sfxSource(k), 'global', k);
  audio.setMusic('tumba');
  audio.setAmbient('tumba');
  await until(() => started.some((s) => s.loop && s.buffer.length === pieceFrames(tumba)));
  await until(() => started.some((s) => !s.loop && s.buffer?.length === 8 * AMBIENT_RATE)); // el aire, a los 0,5 s
  const musica = started.find((s) => s.loop && s.buffer.length === pieceFrames(tumba));
  const aire = started.find((s) => s.buffer?.length === 8 * AMBIENT_RATE);
  const suenan = EFECTOS.map((fn) => played(fn));
  assert.ok(suenan.every((s) => s.length === 1));
  const fuentes = suenan.flat();
  assert.equal(new Set(fuentes.map((s) => s.buffer)).size, 5, 'cinco búferes distintos');
  assert.ok([...fuentes, musica, aire].every((s) => llega(s) > 0), 'con sonido, llegan');
  // solo los efectos callan con su propio volumen
  audio.setSfxVolume(0);
  assert.ok(fuentes.every((s) => llega(s) === 0) && llega(musica) > 0);
  audio.setSfxVolume(1);
  // sonido apagado: ni lo que ya sonaba ni lo que se lance después
  audio.setMuted(true);
  const mudas = EFECTOS.flatMap((fn) => played(fn));
  assert.ok([...fuentes, ...mudas, musica, aire].every((s) => llega(s) === 0));
  audio.setMuted(false);
  assert.ok(llega(musica) > 0);
  audio.stopMusic();
  audio.stopAmbient();
  audio.setSfxSet(null);
});

test('la pista está dada de alta en audio.js', () => {
  assert.match(readFileSync(new URL('../src/game/audio.js', import.meta.url), 'utf8'), /for \(const id of \[[^\]]*'tumba'/);
});
