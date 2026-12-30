// Sonido de La Gran Operación: pitidos del monitor, cuándo pita el muro, ambiente y música (src/game/audio/operacion*.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LINEA_S, OPERACION_SFX, PITIDO_HZ } from '../src/game/audio/operacionSfx.js';
import { AMBIENTE, AMBIENT_RATE, LATIDO_HZ } from '../src/game/audio/operacionAmbiente.js';
import { MONITOR, createMonitor } from '../src/game/audio/operacionMonitor.js';
import { BARS, FAGOT, HARMONY, LOOP_STEPS, MELODY, STEPS_PER_BAR, buildScore, loopFrames } from '../src/game/audio/operacionScore.js';
import { MUSIC_RATE, renderOperacionLoop } from '../src/game/audio/operacionMusic.js';
import { THEMES } from '../src/game/themes.js';

const SR = 44100;
const rms = (d, a = 0, b = d.length) => { a = Math.round(a); b = Math.round(b); let s = 0; for (let i = a; i < b; i++) s += d[i] * d[i]; return Math.sqrt(s / (b - a)); };
const peak = (d) => d.reduce((p, v) => Math.max(p, Math.abs(v)), 0);
/** Tono medio entre dos instantes, por los cruces por cero que suben. */
const pitch = (d, sr, from, to) => {
  let first = null, last = null, n = 0;
  for (let i = Math.round(from * sr) + 1; i < Math.round(to * sr); i++) {
    if (d[i - 1] < 0 && d[i] >= 0) { const at = i - d[i] / (d[i] - d[i - 1]); if (first === null) first = at; else n++; last = at; }
  }
  return (n * sr) / (last - first);
};

// ---------- efectos ----------
test('muro: «pi» de 990 Hz, 90-120 ms, sin clics', () => {
  const d = OPERACION_SFX.wall(), s = d.length / SR;
  assert.ok(s >= 0.09 && s <= 0.12, `${s} s`);
  assert.ok(Math.abs(pitch(d, SR, 0.01, 0.1) - PITIDO_HZ) < 3);
  assert.ok(Math.abs(PITIDO_HZ - 990) < 5);
  assert.ok(peak(d.slice(0, 44)) < 0.1 && peak(d.slice(-44)) < 0.02, 'entra y sale suave');
  assert.ok(rms(d, 0.01 * SR, 0.07 * SR) > 0.3, 'se oye');
});

test('caída: pitido largo al mismo tono, plano 2,2 s y fundido corto', () => {
  const d = OPERACION_SFX.fall(), nivel = [], w = 0.1;
  assert.ok(d.length / SR > LINEA_S && d.length / SR < 2.6);
  for (let t = 0.05; t + w < LINEA_S - 0.05; t += w) {
    assert.ok(Math.abs(pitch(d, SR, t, t + w) - PITIDO_HZ) < 2, `tono en ${t.toFixed(2)}`);
    nivel.push(rms(d, t * SR, (t + w) * SR));
  }
  assert.ok(Math.min(...nivel) > 0.97 * Math.max(...nivel), 'volumen constante');
  assert.ok(rms(d, d.length - 0.03 * SR) < 0.1 * nivel[0]);
  assert.ok(MONITOR.flat >= d.length / SR - 0.05, 'el muro calla mientras suena');
});

test('efectos y ambiente: válidos, sin saturar, sin continua ni clic, y siempre igual', () => {
  for (const [set, sr] of [[OPERACION_SFX, SR], [AMBIENTE, AMBIENT_RATE]]) {
    for (const [name, make] of Object.entries(set)) {
      const d = make();
      assert.ok(d.every(Number.isFinite), name);
      assert.ok(peak(d) > 0.4 && peak(d) <= 0.9, `${name}: pico ${peak(d)}`);
      assert.ok(Math.abs(d.reduce((s, v) => s + v, 0) / d.length) < 0.01, `${name}: continua`);
      assert.ok(Math.abs(d[0]) < 0.01 && Math.abs(d.at(-1)) < 1e-3, `${name}: clic en los extremos`);
      assert.deepEqual(make().slice(0, 500), d.slice(0, 500), `${name}: semilla fija`);
      assert.ok(d.length / sr < 8, name);
    }
  }
  assert.ok(Math.abs(pitch(AMBIENTE.latido(), AMBIENT_RATE, 0.01, 0.1) - LATIDO_HZ) < 5 && LATIDO_HZ < PITIDO_HZ / 2);
});

// ---------- cuándo pita ----------
test('monitor: pita con un roce suave, no con la bola apoyada', () => {
  const m = createMonitor();
  assert.equal(m.wall(0, 0), false);
  assert.equal(m.wall(0.3, 1), true);
  assert.equal(m.wall(0.1, 2), false);
  assert.equal(m.wall(0.4, 3), true);
});

test('monitor: rodar pegado al muro es un solo toque, y los golpes seguidos no zumban', () => {
  const m = createMonitor();
  let n = 0;
  for (let t = 0; t < 3; t += 1 / 120) n += m.wall(0.35, t);
  assert.equal(n, 1, 'roce continuo');
  const k = createMonitor(), at = [];
  for (let i = 0; i < 360; i++) if (k.wall(i % 4 ? 0 : 1.2, i / 120)) at.push(i / 120);
  assert.ok(at.length > 5);
  at.forEach((t, i) => i && assert.ok(t - at[i - 1] >= MONITOR.gap - 1e-9));
});

test('monitor: un golpe claramente más fuerte se adelanta, pero no pisa el pitido anterior', () => {
  const m = createMonitor();
  assert.equal(m.wall(1, 1), true);
  assert.equal(m.wall(4, 1.05), false);
  assert.equal(m.wall(1.2, 1.12), false);
  assert.equal(m.wall(4, 1.13), true);
  assert.ok(MONITOR.hardGap >= OPERACION_SFX.wall().length / SR);
});

test('monitor: calla durante el pitido largo; golpe nuevo, hoyo nuevo o reloj a cero lo reinician', () => {
  const m = createMonitor();
  m.fall(5);
  assert.equal(m.wall(3, 6), false);
  assert.equal(m.wall(3, 7.5), true);
  m.fall(8);
  m.reset();
  assert.equal(m.wall(3, 8.1), true);
  m.fall(9);
  assert.equal(m.wall(3, 0.5), true, 'el reloj ha vuelto a empezar');
});

// ---------- música ----------
test('partitura: dentro del bucle, en sus acordes y sin notas que se confundan con el pitido', () => {
  assert.equal(HARMONY.length, BARS);
  assert.equal(MELODY.length, BARS);
  assert.ok(Object.keys(FAGOT).every((k) => k < BARS));
  for (const n of buildScore()) {
    assert.ok(n.step >= 0 && n.step + n.len <= LOOP_STEPS && n.vel > 0 && n.vel <= 1, `${n.ins} ${n.step}`);
    if (n.midi !== null) assert.ok(n.midi >= 38 && n.midi < 83);
  }
  MELODY.forEach((bar, i) => bar.forEach(([s], k) => assert.ok(s < STEPS_PER_BAR && (!k || s > bar[k - 1][0]), `compás ${i + 1}`)));
});

test('música: bucle exacto, sin saturar, sin huecos y sin costura', async () => {
  const d = await renderOperacionLoop();
  assert.equal(d.length, loopFrames(MUSIC_RATE));
  assert.ok(d.every(Number.isFinite) && peak(d) <= 0.901);
  assert.ok(rms(d) > 0.08 && rms(d) < 0.13, `rms ${rms(d)}`);
  for (let i = 0; i + 22050 <= d.length; i += 22050) assert.ok(rms(d, i, i + 22050) > 0.015, `muda en ${i / 22050} s`);
  const jump = (i) => Math.abs(d[i % d.length] - d[(i + d.length - 1) % d.length]);
  let top = 0;
  for (let i = 100; i < d.length; i++) top = Math.max(top, jump(i));
  assert.ok(jump(0) < top / 2, 'salto en la costura');
});

// ---------- enganche en audio.js, con un WebAudio de mentira ----------
class Param { constructor(v = 0) { this.value = v; } setTargetAtTime(v) { this.value = v; return this; } setValueAtTime(v) { this.value = v; return this; } linearRampToValueAtTime() { return this; } exponentialRampToValueAtTime() { return this; } cancelScheduledValues() { return this; } }
const started = [];
class Node_ {
  constructor(kind) { this.kind = kind; this.to = []; for (const p of ['gain', 'frequency', 'Q', 'detune', 'delayTime', 'playbackRate', 'pan', 'threshold', 'knee', 'ratio', 'attack', 'release']) this[p] = new Param(p === 'gain' || p === 'playbackRate' ? 1 : 0); }
  connect(to) { this.to.push(to); return to; }
  disconnect() { this.cut = true; }
  start() { started.push(this); }
  stop() { this.stopped = true; }
}
class Ctx {
  currentTime = 0; state = 'running'; destination = new Node_('destination');
  constructor() { Ctx.last = this; }
  resume() { return Promise.resolve(); }
  createBuffer(c, n, r) { const data = Array.from({ length: c }, () => new Float32Array(n)); return { length: n, duration: n / r, getChannelData: (k) => data[k], copyToChannel: (s, k) => data[k].set(s) }; }
}
for (const k of ['Gain', 'BiquadFilter', 'Oscillator', 'BufferSource', 'Delay', 'Convolver', 'DynamicsCompressor', 'ChannelMerger', 'ChannelSplitter', 'StereoPanner']) Ctx.prototype[`create${k}`] = function create() { return new Node_(k); };
globalThis.window = globalThis;
globalThis.AudioContext = Ctx;
globalThis.fetch = () => Promise.resolve({ ok: false });
const audio = await import('../src/game/audio.js');
const realTimeout = globalThis.setTimeout;
const until = async (ok) => { for (let i = 0; i < 1000 && !ok(); i++) await new Promise((r) => { realTimeout(r, 20); }); assert.ok(ok(), 'no llegó'); };
const played = (fn) => { const n = started.length; fn(); return started.slice(n); };
const vol = (s) => s.to[0].gain.value;

test('audio.js: el pitido va siempre a su tono y se oye hasta en un roce; la caída se corta con el golpe', () => {
  audio.unlockAudio();
  audio.setSfxSet('operacion');
  for (const k of ['wall', 'fall', 'bumper', 'cup', 'esfinter', 'aterriza']) assert.equal(audio.sfxSource(k), 'operacion', k);
  for (const k of ['putt', 'rivalCup', 'sand']) assert.equal(audio.sfxSource(k), 'global', k);
  const pis = Array.from({ length: 20 }, (_, i) => played(() => audio.sfx.wall(0.25 + i / 2))).flat();
  assert.equal(pis.length, 20);
  assert.ok(pis.every((s) => s.playbackRate.value === 1 && vol(s) >= 0.45 && vol(s) <= 0.9));
  assert.ok(vol(pis[19]) > vol(pis[0]));
  const [linea] = played(() => audio.sfx.fall());
  assert.equal(linea.playbackRate.value, 1);
  assert.ok(!linea.stopped && vol(linea) > 0.5);
  audio.sfx.cutFlatline();
  assert.ok(linea.stopped && vol(linea) === 0);
  assert.equal(played(() => audio.sfx.clash('aterriza', 3)).length, 1);
  assert.equal(played(() => audio.sfx.obstacle('esfinter', 0.3)).length, 1);
});

test('audio.js: los demás hoyos suenan como antes', () => {
  for (const set of [null, 'arcade', 'barco', 'fortaleza']) {
    audio.setSfxSet(set);
    const golpes = Array.from({ length: 20 }, () => played(() => audio.sfx.wall(3))).flat();
    assert.ok(golpes.every((s) => Math.abs(vol(s) - (0.15 + 3 / 9)) < 1e-9), `${set}`);
    assert.ok(new Set(golpes.map((s) => s.playbackRate.value)).size > 5, `${set}: tono variado`);
    const [caida] = played(() => audio.sfx.fall());
    audio.sfx.cutFlatline();
    assert.ok(!caida.stopped && vol(caida) === 0.8, `${set}: la caída no se corta`);
  }
  audio.setSfxSet(null);
});

test('audio.js: la música suena en bucle y el ambiente son sonidos sueltos que paran al salir', async () => {
  audio.setMusic('operacion');
  await until(() => started.some((s) => s.loop && s.buffer.length === loopFrames(MUSIC_RATE)));
  audio.stopMusic();
  const timers = [];
  globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  try {
    audio.setAmbient('operacion');
    await until(() => timers.length >= 3);
    const turnos = timers.slice(0, 3), suenan = () => played(() => turnos.forEach((t) => t.fn()));
    const s = suenan();
    assert.equal(s.length, 3);
    assert.ok(s.every((x) => !x.loop));
    // el latido del monitor, muy por debajo del «pi» más flojo (0,2 × 0,6: ganancia del ambiente en audio.js)
    const db = 20 * Math.log10((peak(AMBIENTE.latido()) * vol(s[0]) * 0.2 * 0.6) / (peak(OPERACION_SFX.wall()) * 0.45));
    assert.ok(db < -15 && db > -26, `latido a ${db.toFixed(1)} dB del pitido`);
    Ctx.last.state = 'suspended';
    assert.equal(suenan().length, 0);
    Ctx.last.state = 'running';
    audio.stopAmbient();
    assert.ok(s[0].to[0].to[0].cut);
  } finally { globalThis.setTimeout = realTimeout; Ctx.last.state = 'running'; }
});

// ---------- enganche en GolfGame.js ----------
test('GolfGame: el monitor solo existe en este tema y los demás conservan su umbral', () => {
  const game = readFileSync(new URL('../src/game/GolfGame.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const load = game.slice(game.indexOf('\n  load(course'), game.indexOf('if (fast) {'));
  assert.match(load, /this\.monitor = themeOf\(course\)\.sfxSet === 'operacion' \? createMonitor\(\) : null;/);
  assert.match(game, /if \(r\.lava\) this\.monitor\?\.fall\(this\.t\);\n\s+else if \(this\.monitor\?\.wall\(r\.bumper >= 0 \? 0 : r\.hit, this\.t\)\) sfx\.wall\(r\.hit\);/);
  assert.match(game, /if \(this\.monitor\) sfx\.clash\('aterriza'/);
  assert.match(game, /else if \(r\.hit > 2\) \{\n.*\n\s+else if \(!this\.monitor\) sfx\.wall\(r\.hit\);/);
  const shot = game.slice(game.indexOf('  #executeShot('), game.indexOf('this.onStroke?.(this.strokes)'));
  assert.match(shot, /this\.monitor\.reset\(\);\n\s+sfx\.cutFlatline\(\);/);
  assert.match(game.slice(game.indexOf('  #tentacleHit('), game.indexOf('  #addShake(')), /if \(this\.monitor\) \{[^}]*sfx\.obstacle\('esfinter'/);
});

test('tema: sonido, efectos y música propios', { skip: !THEMES.operacion && 'el tema aún no está' }, () => {
  assert.deepEqual([THEMES.operacion.sound, THEMES.operacion.sfxSet, audio.themeMusic(THEMES.operacion)], ['operacion', 'operacion', 'operacion']);
});
