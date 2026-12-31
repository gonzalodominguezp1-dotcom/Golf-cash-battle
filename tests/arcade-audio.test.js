import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ARCADE_SFX, BUMPER_SCALE, SFX_RATE, createBumperRun } from '../src/game/audio/arcadeSfx.js';
import { BARS, BPM, DRUMS, LOOP_SECONDS, LOOP_STEPS, SCALE, STEPS_PER_BAR, buildScore, loopFrames } from '../src/game/audio/arcadeScore.js';
import { MUSIC_RATE, foldTail, renderArcadeMusic } from '../src/game/audio/arcadeMusic.js';
import { THEMES } from '../src/game/themes.js';

// ---------- WebAudio de mentira, estricto: lanza con lo que lanzaría un navegador ----------
let renders = 0; // bucles de música terminados de calcular
const started = []; // fuentes con búfer en marcha: { buffer, loop, stopped }
const endless = new Set(); // fuentes y osciladores arrancados sin parada programada
class Param {
  constructor(v = 0) { this.value = v; this.events = []; }
  #at(kind, v, t) {
    assert.ok(Number.isFinite(v) && Number.isFinite(t) && t >= 0, `${kind}(${v}, ${t})`);
    this.events.push({ kind, v, t });
    return this;
  }
  setValueAtTime(v, t) { return this.#at('set', v, t); }
  linearRampToValueAtTime(v, t) { return this.#at('linear', v, t); }
  exponentialRampToValueAtTime(v, t) { assert.ok(v > 0, 'rampa exponencial a cero'); return this.#at('exp', v, t); }
  setTargetAtTime(v, t) { return this.#at('target', v, t); }
  cancelScheduledValues() { return this; }
}
class FakeNode {
  constructor(ctx, kind) {
    this.kind = kind;
    for (const p of ['gain', 'frequency', 'Q', 'detune', 'delayTime', 'playbackRate', 'pan', 'threshold', 'knee', 'ratio', 'attack', 'release']) this[p] = new Param();
    ctx.nodes?.push(this);
  }
  connect(to) { assert.ok(to instanceof FakeNode || to instanceof Param, 'connect sin destino'); return to; }
  disconnect() {}
  start(t = 0) { assert.ok(t >= 0); this.startAt = t; endless.add(this); if (this.buffer) started.push(this); }
  stop() { assert.notEqual(this.startAt, undefined, 'stop antes de start'); endless.delete(this); this.stopped = true; }
}
class FakeBuffer {
  constructor(channels, length, rate) {
    assert.ok(Number.isInteger(length) && length > 0, `longitud ${length}`);
    Object.assign(this, { length, sampleRate: rate, duration: length / rate, data: Array.from({ length: channels }, () => new Float32Array(length)) });
  }
  getChannelData(c) { return this.data[c]; }
  copyToChannel(src, c) { this.data[c].set(src); }
}
class FakeContext {
  currentTime = 0;
  state = 'running';
  sampleRate = SFX_RATE;
  constructor() { this.destination = new FakeNode(this, 'destination'); }
  resume() { return Promise.resolve(); }
  createBuffer(c, n, r) {
    if (n === loopFrames(MUSIC_RATE)) renders++; // lo último que hace renderArcadeMusic
    return new FakeBuffer(c, n, r);
  }
}
for (const k of ['Gain', 'BiquadFilter', 'Oscillator', 'BufferSource', 'Delay', 'Convolver', 'DynamicsCompressor', 'ChannelMerger', 'StereoPanner']) {
  FakeContext.prototype[`create${k}`] = function create() { return new FakeNode(this, k); };
}
let offlines = [];
class FakeOffline extends FakeContext {
  nodes = [];
  constructor(channels, length, rate) {
    super();
    Object.assign(this, { length, sampleRate: rate });
    this.out = new FakeBuffer(channels, length, rate);
    this.out.data[0].fill(0.5);
    offlines.push(this);
  }
  startRendering() { return Promise.resolve(this.out); }
}
globalThis.navigator ??= {}; // en Node 20 no es global
globalThis.window = { AudioContext: FakeContext };
globalThis.OfflineAudioContext = FakeOffline;
globalThis.fetch = () => Promise.resolve({ ok: false }); // sin samples ni mp3
const audio = await import('../src/game/audio.js');
const settle = (ms = 80) => new Promise((r) => { setTimeout(r, ms); });
const until = async (ok) => { for (let i = 0; i < 1500 && !ok(); i++) await settle(20); assert.ok(ok(), 'no llegó a tiempo'); };

// ---------- partitura ----------
const score = buildScore();

test('el bucle dura un número entero de muestras y encaja con los compases', () => {
  assert.ok(BPM >= 100 && BPM <= 110);
  assert.ok(BARS >= 32);
  for (const rate of [MUSIC_RATE, 44100]) {
    assert.ok(Number.isInteger(loopFrames(rate)), `${rate} Hz`);
    assert.ok(Math.abs(loopFrames(rate) / rate - LOOP_SECONDS) < 1e-9);
  }
  assert.ok(loopFrames(MUSIC_RATE) * 4 < 10e6, 'menos de 10 MB en memoria');
  assert.equal(score.drums.length, BARS);
  assert.equal(score.pad.length, BARS);
});

test('todas las notas están en la escala, en su registro y dentro del bucle', () => {
  const range = { bass: [28, 54], arp: [64, 86], lead: [64, 84] };
  for (const [track, [lo, hi]] of Object.entries(range)) {
    assert.ok(score[track].length > 0, track);
    for (const n of score[track]) {
      assert.ok(SCALE.includes(n.midi % 12), `${track} ${n.midi} fuera de la escala`);
      assert.ok(n.midi >= lo && n.midi <= hi, `${track} ${n.midi} fuera de registro`);
      assert.ok(n.step >= 0 && n.step + n.len <= LOOP_STEPS, `${track} paso ${n.step}`);
    }
  }
  for (const n of score.pad) for (const m of n.voices) assert.ok(SCALE.includes(m % 12) && m >= 52 && m <= 72);
});

test('cada pista es de una sola voz: ninguna nota pisa a la siguiente', () => {
  for (const track of ['bass', 'arp', 'lead', 'pad']) {
    score[track].forEach((n, i, all) => {
      assert.ok(n.len > 0);
      if (all[i + 1]) assert.ok(n.step + n.len <= all[i + 1].step, `${track} paso ${n.step}`);
    });
  }
});

test('la pieza varía: cuatro partes distintas como mínimo y melodía con descansos', () => {
  const part = (p) => JSON.stringify(['bass', 'arp', 'lead'].map((t) => score[t]
    .filter((n) => Math.floor(n.step / (8 * STEPS_PER_BAR)) === p).map((n) => [n.step % (8 * STEPS_PER_BAR), n.midi])));
  assert.equal(new Set([0, 1, 2, 3, 4, 5].map(part)).size, 6);
  const sung = score.lead.reduce((a, n) => a + n.len, 0) / LOOP_STEPS;
  assert.ok(sung > 0.3 && sung < 0.75, `melodía ${sung}`);
  for (const name of score.drums) assert.ok(DRUMS[name], name);
});

test('costura: lo que suena tras el final se suma al principio', () => {
  const d = Float32Array.from([1, 1, 1, 1, 0.5, 0.25]);
  foldTail(d, 4);
  assert.deepEqual([...d.slice(0, 4)], [1.5, 1.25, 1, 1]);
});

test('la música se programa sin errores, con pocos nodos, y el búfer mide justo el bucle', async () => {
  offlines = [];
  const buf = await renderArcadeMusic(new FakeContext());
  assert.equal(buf.length, loopFrames(MUSIC_RATE));
  const [off] = offlines;
  assert.ok(off.length > loopFrames(MUSIC_RATE), 'se calcula una cola para la costura');
  assert.ok(off.nodes.length < 150, `${off.nodes.length} nodos`);
  assert.ok(!off.nodes.some((n) => n.kind === 'DynamicsCompressor'), 'un compresor rompería la suma de la cola');
  for (const n of off.nodes) {
    for (const p of [n.gain, n.frequency]) {
      p.events.forEach((e, i) => assert.ok(!i || e.t >= p.events[i - 1].t - 1e-9, `${n.kind}: evento desordenado en ${e.t}`));
      assert.ok(p.events.every((e) => e.t <= LOOP_SECONDS + 1e-9), 'nada nuevo suena en la cola');
    }
  }
});

test('si el navegador no admite 22.050 Hz, se calcula a 44.100', async () => {
  globalThis.OfflineAudioContext = class extends FakeOffline {
    constructor(c, n, rate) { if (rate < 44100) throw new Error('NotSupportedError'); super(c, n, rate); }
  };
  try {
    const buf = await renderArcadeMusic(new FakeContext());
    assert.equal(buf.length, loopFrames(44100));
  } finally { globalThis.OfflineAudioContext = FakeOffline; }
});

// ---------- efectos ----------
// energía de los efectos actuales: media en dB (ffmpeg volumedetect) + 10·log10(duración); boost, de su síntesis
const TODAY = { putt: -28, wall: -25, bumper: -20, cup: -22, fall: -11, portal: -19, tick: -38.5, boost: -23 };

test('los efectos son audio válido, sin saturar y con un volumen parecido al de hoy', () => {
  for (const [name, make] of Object.entries(ARCADE_SFX)) {
    const d = make();
    let sum = 0;
    let peak = 0;
    let dc = 0;
    for (const v of d) { sum += v * v; dc += v; peak = Math.max(peak, Math.abs(v)); }
    const energy = 10 * Math.log10(sum / SFX_RATE);
    assert.ok(Number.isFinite(sum), name);
    assert.ok(peak > 0.05 && peak <= 0.9, `${name}: pico ${peak}`);
    assert.ok(Math.abs(dc / d.length) < 0.01, `${name}: continua ${dc / d.length}`);
    assert.ok(Math.abs(d[0]) < 0.05 && Math.abs(d.at(-1)) < 1e-3, `${name}: clic en los extremos`);
    if (name in TODAY) assert.ok(energy <= TODAY[name] + 2 && energy >= TODAY[name] - 7, `${name}: ${energy.toFixed(1)} dB`);
  }
});

test('la campana del rebote sube por la escala y vuelve abajo tras una pausa', () => {
  const run = createBumperRun();
  const semis = Array.from({ length: 12 }, (_, i) => Math.round(12 * Math.log2(run.hit(i * 0.5))));
  assert.deepEqual(semis.slice(0, 8), BUMPER_SCALE);
  assert.ok(semis.slice(8).every((s) => BUMPER_SCALE.slice(-2).includes(s)));
  for (const s of BUMPER_SCALE) assert.ok(SCALE.includes((69 + s) % 12), 'misma tonalidad que la música');
  assert.equal(run.hit(20), 1);
});

test('setSfxSet cambia solo los efectos del conjunto y vuelve a los globales', () => {
  assert.equal(audio.sfxSource('bumper'), 'global');
  audio.setSfxSet('arcade'); // aún sin contexto de audio: no falla
  for (const k of ['putt', 'wall', 'bumper', 'boost', 'cup', 'fall', 'portal', 'tick']) assert.equal(audio.sfxSource(k), 'arcade', k);
  for (const k of ['sand', 'lava', 'coins', 'tap', 'toString']) assert.equal(audio.sfxSource(k), 'global', k);
  audio.setSfxSet('no-existe');
  assert.equal(audio.sfxSource('cup'), 'global');
  audio.setSfxSet('arcade');
  audio.setSfxSet(null);
  assert.equal(audio.sfxSource('cup'), 'global');
});

test('con el conjunto puesto suena su búfer; sin él, el global de siempre', () => {
  audio.unlockAudio();
  const buffersOf = (fn) => { started.length = 0; fn(); return started.map((s) => s.buffer); };
  const [globalCup] = buffersOf(audio.sfx.cup);
  const [sand] = buffersOf(audio.sfx.sand);
  assert.equal(buffersOf(audio.sfx.bumper).length, 1);
  audio.setSfxSet('arcade');
  assert.notEqual(buffersOf(audio.sfx.cup)[0], globalCup);
  assert.equal(buffersOf(audio.sfx.sand)[0], sand, 'la arena cae al global');
  assert.equal(buffersOf(audio.sfx.bumper).length, 2, 'solenoide y campana');
  audio.setSfxSet(null);
  assert.equal(buffersOf(audio.sfx.cup)[0], globalCup);
});

test('el ambiente arcade se monta y se para sin errores', async () => {
  // los temporizadores se guardan y se lanzan a mano: las notas lejanas saltan a los 2 s
  const real = globalThis.setTimeout;
  const timers = [];
  audio.setAmbient('arcade');
  globalThis.setTimeout = (fn) => timers.push(fn);
  try {
    await new Promise((r) => { real(r, 50); });
    assert.equal(timers.length, 1);
    for (let i = 0; i < 40; i++) timers[i]();
    assert.equal(timers.length, 41, 'cada tanda programa la siguiente');
  } finally { globalThis.setTimeout = real; }
  audio.stopAmbient();
});

test('el ambiente de la mansión: búho, crujido y campana sueltos, cada uno programa el siguiente', async () => {
  const real = globalThis.setTimeout;
  const timers = [];
  audio.setAmbient('mansion');
  globalThis.setTimeout = (fn, ms) => timers.push({ fn, ms });
  try {
    await new Promise((r) => { real(r, 50); });
    assert.equal(timers.length, 3);
    for (let i = 0; i < 30; i++) timers[i].fn();
    assert.equal(timers.length, 33);
    assert.ok(timers.slice(3).every(({ ms }) => ms >= 11000), 'espaciados');
  } finally { globalThis.setTimeout = real; }
  audio.stopAmbient();
});

test('ningún ambiente deja un sonido continuo de fondo (ni ruido ni zumbido)', async () => {
  audio.unlockAudio();
  // la grada queda fuera: suena con sus cánticos grabados y solo se sintetiza si faltan
  const kinds = [...new Set(Object.values(THEMES).map((t) => t.sound))].filter((k) => k && k !== 'stadium');
  assert.ok(kinds.length >= 7, kinds.join());
  for (const kind of kinds) {
    endless.clear();
    audio.setAmbient(kind);
    await settle(60);
    assert.equal(endless.size, 0, `${kind}: ${[...endless].map((n) => n.kind).join()}`);
    audio.stopAmbient();
  }
});

// ---------- música y enganche ----------
const loops = () => started.filter((s) => s.loop && s.buffer.length === loopFrames(MUSIC_RATE));

test('pedir la pista varias veces mientras se calcula arranca una sola', async () => {
  started.length = 0;
  audio.setMusic('arcade');
  audio.unlockAudio(); // cada toque la vuelve a pedir
  audio.unlockAudio();
  await until(() => loops().length > 0);
  await settle();
  assert.equal(loops().length, 1);
  audio.stopMusic();
  await settle(700);
  assert.ok(loops()[0].stopped);
});

test('una carga tardía no pisa a la pista siguiente ni suena tras parar o en el final', async () => {
  for (const next of [() => audio.setMusic('game'), () => audio.stopMusic(), () => { audio.stopMusic(); audio.enterFinale(); }]) {
    audio.setMusic('lobby'); // suelta la pista guardada: la siguiente petición vuelve a calcular
    started.length = 0;
    const before = renders;
    audio.setMusic('arcade');
    next();
    await until(() => renders > before); // el cálculo acaba de verdad, y aun así no arranca
    await settle();
    assert.equal(loops().length, 0);
    audio.leaveFinale();
  }
  // ida y vuelta mientras carga: una sola
  audio.setMusic('lobby');
  started.length = 0;
  audio.setMusic('arcade');
  audio.setMusic('game');
  audio.setMusic('arcade');
  await until(() => loops().length > 0);
  await settle();
  assert.equal(loops().length, 1);
  audio.stopMusic();
});

test('fin del hoyo: se apagan música, ambiente, rodada y carga; un toque no los reenciende y el hoyo siguiente sí', async () => {
  audio.setMusic('lobby');
  started.length = 0;
  audio.setMusic('arcade');
  audio.setAmbient('arcade');
  await until(() => loops().length > 0);
  await settle();
  audio.endHoleAudio();
  audio.unlockAudio(); // toque sobre el resultado
  await settle(700);
  assert.equal(loops().length, 1);
  assert.ok(loops()[0].stopped);
  // sigue pudiendo sonar el resultado (no es el silencio del final de partida)
  const before = started.length;
  audio.sfx.cup();
  assert.ok(started.length > before);
  // repetir o pasar de hoyo: vuelve la misma pista
  audio.setMusic('arcade');
  await until(() => loops().length > 1);
  audio.stopMusic();
});

test('main.js apaga el sonido del hoyo al embocar, con el tiempo agotado y en cualquier otro final', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  for (const re of [/onEnd: \(g\) => \{\n\s+endHoleAudio\(\)/, /onCup: \(n\) => \{\n\s+endHoleAudio\(\)/, /onTimeUp: \(\) => \{\n\s+if \(freePlay\) return;\n\s+endHoleAudio\(\)/]) assert.match(main, re);
  // la carrera con amigos no suelta el juego sin cerrarlo: lo cierra paintApp
  const room = main.slice(main.indexOf('function playRaceRoom('), main.indexOf('function raceDone('));
  assert.doesNotMatch(room, /game = null/);
});

test('la música del hoyo es la de su tema o la de partida', () => {
  assert.equal(audio.themeMusic({ music: 'arcade' }), 'arcade');
  assert.equal(audio.themeMusic({}), 'game');
  assert.equal(audio.themeMusic(undefined), 'game');
});

test('ningún otro tema usa los sonidos de la recreativa', () => {
  for (const [id, t] of Object.entries(THEMES)) {
    if (id === 'neon') continue;
    if (!['barco', 'fortaleza', 'ventas', 'operacion', 'tumba'].includes(id)) assert.equal(t.sfxSet, undefined, id); // tienen los suyos (tests/barco-audio, fortaleza-audio, ventas-tema, operacion-audio y tumba-audio)
    assert.notEqual(t.music, 'arcade', id); // la música de cada mapa: tests/map-music.test.js
    assert.notEqual(t.sound, 'arcade', id);
  }
});

test('enganche: main.js pide la música del tema y GolfGame pone y quita el conjunto', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(read('../src/main.js'), /setMusic\(themeMusic\(themeOf\(course\)\)\)/);
  const game = read('../src/game/GolfGame.js');
  const load = game.slice(game.indexOf('\n  load(course'), game.indexOf('if (fast) {'));
  assert.match(load, /setSfxSet\(themeOf\(course\)\.sfxSet \?\? null\)/, 'antes de separar los tres caminos de carga');
  const dispose = game.slice(game.indexOf('\n  dispose() {'), game.indexOf('this.renderer.dispose()'));
  assert.match(dispose, /if \(this\.#played\) setSfxSet\(null\)/);
});
