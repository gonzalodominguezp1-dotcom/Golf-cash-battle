// Sonido de El Barco del Kraken: golpe de los tentáculos y música en dos capas (src/game/audio/kraken*.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BARS, HARMONY, LOOP_SECONDS, LOOP_STEPS, SCALE, STEP_SECONDS, buildScore, loopFrames } from '../src/game/audio/krakenScore.js';
import { MUSIC_RATE } from '../src/game/audio/krakenSynth.js';
import { BARCO_SFX } from '../src/game/audio/krakenSfx.js';
import { THEMES } from '../src/game/themes.js';

const rms = (d, a = 0, b = d.length) => { a = Math.round(a); b = Math.round(b); let s = 0; for (let i = a; i < b; i++) s += d[i] * d[i]; return Math.sqrt(s / (b - a)); };
const peak = (d) => d.reduce((p, v) => Math.max(p, Math.abs(v)), 0);

test('partitura: 32 compases de 12/8, todo dentro del bucle y en la escala', () => {
  assert.equal(HARMONY.length, BARS);
  assert.equal(LOOP_SECONDS, 80);
  const score = buildScore();
  for (const [name, notes] of Object.entries(score)) {
    assert.ok(notes.length > 300, name);
    for (const n of notes) {
      assert.ok(n.step >= 0 && n.step < LOOP_STEPS && n.len > 0 && n.vel > 0 && n.vel <= 1.1);
      if (n.midi !== null) assert.ok(SCALE.has(n.midi % 12) && n.midi >= 28 && n.midi <= 90, `${name}: ${n.ins} ${n.midi} en ${n.step}`);
    }
  }
  // la melodía no se solapa consigo misma y llena cada compás
  for (let bar = 0; bar < BARS; bar++) {
    const ins = bar < 8 || (bar >= 16 && bar < 24) ? 'violin' : 'trompa', line = score.calma.filter((n) => n.ins === ins && Math.floor(n.step / 12) === bar);
    assert.equal(line.reduce((s, n) => s + n.len, 0), 12, `compás ${bar + 1}`);
  }
});

test('golpe del tentáculo: empieza de golpe, con graves, madera que se oye en un móvil y agua detrás', () => {
  const d = BARCO_SFX.tentaculo(), sr = 44100;
  assert.ok(d.length > sr && d.length < 2 * sr);
  assert.ok(d.every(Number.isFinite) && peak(d) <= 0.93 && peak(d) > 0.85);
  assert.ok(rms(d, 0, 0.1 * sr) > 4 * rms(d, 0.8 * sr, 0.9 * sr));
  assert.ok(rms(d, 0.7 * sr, 0.9 * sr) > 0.002, 'agua');
  assert.ok(Math.abs(d.at(-1)) < 0.001);
  let lp = 0;
  const c = 1 - Math.exp((-2 * Math.PI * 300) / sr), high = d.map((v) => { lp += c * (v - lp); return v - lp; });
  assert.ok(rms(high, 0, 0.3 * sr) > 0.05, 'por encima de 300 Hz');
});

// ---------- enganche en audio.js, con un WebAudio de mentira ----------
class Param { constructor(v = 0) { this.value = v; } setTargetAtTime(v) { this.value = v; return this; } setValueAtTime(v) { this.value = v; return this; } linearRampToValueAtTime() { return this; } exponentialRampToValueAtTime() { return this; } cancelScheduledValues() { return this; } }
const started = [];
class Node_ {
  constructor(kind) { this.kind = kind; this.to = []; for (const p of ['gain', 'frequency', 'Q', 'detune', 'delayTime', 'playbackRate', 'pan', 'threshold', 'knee', 'ratio', 'attack', 'release']) this[p] = new Param(p === 'gain' ? 1 : 0); }
  connect(to, out = 0) { this.to.push({ to, out }); return to; }
  disconnect() {}
  start() { started.push(this); }
  stop() { this.stopped = true; }
}
class Ctx {
  currentTime = 0; state = 'running'; sampleRate = 44100; destination = new Node_('destination');
  resume() { return Promise.resolve(); }
  createBuffer(c, n, r) { const data = Array.from({ length: c }, () => new Float32Array(n)); return { length: n, sampleRate: r, duration: n / r, numberOfChannels: c, getChannelData: (k) => data[k], copyToChannel: (s, k) => data[k].set(s) }; }
}
for (const k of ['Gain', 'BiquadFilter', 'Oscillator', 'BufferSource', 'Delay', 'Convolver', 'DynamicsCompressor', 'ChannelMerger', 'ChannelSplitter', 'StereoPanner']) Ctx.prototype[`create${k}`] = function create() { return new Node_(k); };
globalThis.window = globalThis;
globalThis.AudioContext = Ctx;
globalThis.fetch = () => Promise.resolve({ ok: false });
const audio = await import('../src/game/audio.js');
const until = async (ok) => { for (let i = 0; i < 1500 && !ok(); i++) await new Promise((r) => { setTimeout(r, 20); }); assert.ok(ok(), 'no llegó'); };

// la música que se mide es la que suena: la calcula audio.js una vez y de ahí salen las dos capas
audio.unlockAudio();
audio.setMusic('kraken');
const song = () => started.find((s) => s.loop && s.buffer.length === loopFrames(MUSIC_RATE));
await until(song);
const { buffer } = song();
const layers = { calma: buffer.getChannelData(0), tormenta: buffer.getChannelData(1) };
audio.stopMusic();
started.length = 0;

test('música: dos capas del mismo largo, sin saturar, y la tormenta la hace crecer', () => {
  const { calma, tormenta } = layers, full = calma.map((v, i) => v + tormenta[i]);
  assert.equal(calma.length, loopFrames(MUSIC_RATE));
  assert.equal(tormenta.length, calma.length);
  assert.ok([calma, tormenta].every((d) => d.every(Number.isFinite)));
  assert.ok(peak(full) <= 0.901 && peak(calma) <= 0.901);
  assert.ok(Math.abs(rms(full) - 0.14) < 0.01);
  assert.ok(rms(calma) > 0.06, 'la calma se oye sola');
  assert.ok(rms(full) > rms(calma) * 1.35, 'la tormenta sube la intensidad');
  // ningún hueco: en ninguna ventana de medio segundo se queda muda
  for (let i = 0; i + 11025 <= calma.length; i += 11025) assert.ok(rms(calma, i, i + 11025) > 0.015, `muda en ${(i / MUSIC_RATE).toFixed(1)} s`);
});

test('música: el bucle no tiene costura (ni salto de muestra ni caída de volumen)', () => {
  for (const [name, d] of Object.entries(layers)) {
    const jumps = d.map((v, i) => Math.abs(v - d[(i + d.length - 1) % d.length]));
    const beats = Array.from({ length: LOOP_STEPS }, (_, k) => { let m = 0; const at = Math.round(k * STEP_SECONDS * MUSIC_RATE); for (let i = 0; i < 40; i++) m = Math.max(m, jumps[(at + i) % d.length]); return m; });
    assert.ok(beats[0] <= Math.max(...beats.slice(1)), `${name}: el salto de la costura no es mayor que el de otro tiempo`);
    const w = 4410, tail = rms(d, d.length - w), head = rms(d, 0, w);
    assert.ok(tail > 0.25 * head && head > 0.25 * tail, `${name}: ${tail.toFixed(3)} ${head.toFixed(3)}`);
  }
});

test('audio.js: la música del barco suena en bucle y la tensión mueve solo la segunda capa', async () => {
  assert.equal(audio.themeMusic(THEMES.barco), 'kraken');
  assert.equal(THEMES.barco.sfxSet, 'barco');
  audio.unlockAudio();
  audio.setMusicTension(0.3);
  audio.setMusic('kraken');
  const loop = () => started.find((s) => s.loop && s.buffer.length === loopFrames(MUSIC_RATE));
  await until(loop);
  const src = loop(), split = src.to[0].to;
  assert.equal(src.buffer.numberOfChannels, 2);
  assert.equal(split.kind, 'ChannelSplitter');
  assert.deepEqual(split.to.map((c) => c.out), [0, 1]);
  const [main, storm] = split.to.map((c) => c.to);
  assert.equal(storm.to[0].to, main, 'se suman antes de abrir el estéreo');
  assert.ok(Math.abs(storm.gain.value - 0.3) < 1e-9, 'arranca con la tensión de ese momento');
  audio.setMusicTension(1);
  assert.equal(storm.gain.value, 1);
  audio.setMusicTension(-4);
  assert.equal(storm.gain.value, 0);
  audio.stopMusic();
});

test('audio.js: la música compuesta de un mapa suena en bucle, en una sola capa', async () => {
  const { PIECES } = await import('../src/game/audio/pieces/index.js');
  const { pieceFrames } = await import('../src/game/audio/pieceSynth.js');
  audio.setMusic(audio.themeMusic(THEMES.mansion));
  const loop = () => started.find((s) => s.loop && s.buffer.length === pieceFrames(PIECES.mansion));
  await until(loop);
  assert.equal(loop().buffer.numberOfChannels, 1);
  assert.equal(loop().to[0].to.kind, 'Gain');
  assert.ok(loop().buffer.getChannelData(0).some((v) => Math.abs(v) > 0.5), 'no llega muda');
  audio.stopMusic();
});

test('audio.js: una pista grabada repite su bucle exacto, sin el margen del archivo', async () => {
  const asked = [], real = globalThis.fetch;
  globalThis.fetch = (url) => { asked.push(url); return Promise.resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }); };
  Ctx.prototype.decodeAudioData = async function decode() { return this.createBuffer(2, 1234, 44100); };
  try {
    audio.setMusic(audio.themeMusic(THEMES.granCanon));
    const loop = () => started.find((s) => s.loop && s.buffer.length === 1234);
    await until(loop);
    assert.deepEqual(asked, ['/audio/music/canon.mp3']);
    assert.equal(loop().loopStart, 0.25);
    assert.ok(Math.abs(loop().loopEnd - loop().loopStart - audio.RECORDED.canon) < 1e-9);
    audio.stopMusic();
  } finally { globalThis.fetch = real; delete Ctx.prototype.decodeAudioData; }
});

test('audio.js: el golpe suena más cuanto más cerca, nada de lejos y nada en el final de partida', async () => {
  audio.setSfxSet('barco');
  const hits = () => started.filter((s) => s.buffer?.length === BARCO_SFX.tentaculo().length);
  const before = hits().length;
  audio.sfx.tentacle(0);
  assert.equal(hits().length, before);
  audio.sfx.tentacle(0.2);
  audio.sfx.tentacle(1);
  const [far, near] = hits().slice(before).map((s) => s.to[0].to.gain.value);
  assert.ok(near > 4 * far);
  audio.enterFinale();
  audio.sfx.tentacle(1);
  assert.equal(hits().length, before + 2);
  audio.leaveFinale();
  audio.setSfxSet(null);
});

test('GolfGame enlaza el golpe y la tensión, y calla con el hoyo acabado', () => {
  const game = readFileSync(new URL('../src/game/GolfGame.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(game, /courseView\.onStrike\?\.\(/);
  assert.match(game, /setMusicTension\(tension\)/);
  assert.match(game, /#tentacleHit\(\{ x, z \}\) \{\n\s+if \(this\.sunk \|\| this\.timedOut \|\| this\.paused\) return;/);
});
