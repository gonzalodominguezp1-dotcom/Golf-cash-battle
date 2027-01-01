// Sonido de La Fortaleza de los Espectros: música en dos capas, efectos, ambiente por zonas y oído de los obstáculos
// (src/game/audio/fortaleza*.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BARS, HARMONY, LOOP_SECONDS, LOOP_STEPS, MELODY, SCALE, STEP_SECONDS, STEPS_PER_BAR, buildScore, loopFrames } from '../src/game/audio/fortalezaScore.js';
import { MUSIC_RATE } from '../src/game/audio/fortalezaSynth.js';
import { FORTALEZA_SFX } from '../src/game/audio/fortalezaSfx.js';
import { AMBIENTE, AMBIENT_RATE } from '../src/game/audio/fortalezaSonidos.js';
import { cercaDeLaCima, lugar } from '../src/game/audio/fortalezaZonas.js';
import { createFortalezaSound, tipoDeBloque } from '../src/game/audio/fortalezaObstaculos.js';
import { COURSES } from '../src/game/courses.js';
import { THEMES } from '../src/game/themes.js';

const course = COURSES.find((c) => c.theme === 'fortaleza');
const rms = (d, a = 0, b = d.length) => { a = Math.round(a); b = Math.round(b); let s = 0; for (let i = a; i < b; i++) s += d[i] * d[i]; return Math.sqrt(s / (b - a)); };
const peak = (d) => d.reduce((p, v) => Math.max(p, Math.abs(v)), 0);
/** Parte de la señal por encima de `hz`. */
const above = (d, sr, hz) => { let lp = 0; const c = 1 - Math.exp((-2 * Math.PI * hz) / sr); return d.map((v) => { lp += c * (v - lp); return v - lp; }); };

// ---------- música ----------
test('partitura: 20 compases lentos, dentro del bucle, en do menor y con silencios en el canto', () => {
  assert.equal(HARMONY.length, BARS);
  assert.equal(MELODY.length, BARS);
  assert.equal(LOOP_SECONDS, 80);
  assert.ok(Number.isInteger(LOOP_SECONDS * MUSIC_RATE));
  const score = buildScore();
  for (const [name, notes] of Object.entries(score)) {
    assert.ok(notes.length > 100, name);
    for (const n of notes) {
      assert.ok(n.step >= 0 && n.step + n.len <= LOOP_STEPS && n.len > 0 && n.vel > 0 && n.vel <= 1.1);
      if (n.midi !== null) assert.ok(SCALE.has(n.midi % 12) && n.midi >= 36 && n.midi <= 76, `${name}: ${n.ins} ${n.midi} en ${n.step}`);
    }
  }
  let sung = 0;
  MELODY.forEach((bar, i) => {
    bar.forEach(([s, l], k) => { sung += l; assert.ok(s + l <= (bar[k + 1]?.[0] ?? STEPS_PER_BAR), `compás ${i + 1}: el canto se pisa`); });
  });
  assert.ok(sung / LOOP_STEPS > 0.5 && sung / LOOP_STEPS < 0.9, `canto ${sung / LOOP_STEPS}`);
});

// ---------- efectos y ambiente ----------
test('efectos y ambiente: audio válido, sin saturar, sin continua ni clic, y siempre igual', () => {
  for (const [set, sr] of [[FORTALEZA_SFX, 44100], [AMBIENTE, AMBIENT_RATE]]) {
    for (const [name, make] of Object.entries(set)) {
      const d = make();
      assert.ok(d.every(Number.isFinite), name);
      assert.ok(peak(d) > 0.4 && peak(d) <= 0.93, `${name}: pico ${peak(d)}`);
      assert.ok(Math.abs(d.reduce((s, v) => s + v, 0) / d.length) < 0.01, `${name}: continua`);
      assert.ok(Math.abs(d[0]) < 0.01 && Math.abs(d.at(-1)) < 1e-3, `${name}: clic en los extremos`);
      assert.ok(rms(above(d, sr, 300)) > 0.02, `${name}: no se oiría en un móvil`);
      assert.deepEqual(make().slice(0, 500), d.slice(0, 500), `${name}: semilla fija`);
    }
  }
});

test('rastrillo: golpea al empezar y se apaga; mar: el agua llega después de la caída', () => {
  const r = FORTALEZA_SFX.rastrillo(), sr = 44100;
  assert.ok(rms(r, 0, 0.1 * sr) > 5 * rms(r, 0.9 * sr, sr));
  const m = FORTALEZA_SFX.mar();
  assert.ok(rms(m, 0.62 * sr, 0.8 * sr) > 2 * rms(m, 0, 0.5 * sr));
});

// ---------- zonas ----------
test('zonas: fuera al aire libre, a cubierto en galería, mazmorra, sala y torre, y sin saltos', () => {
  const en = (x, z) => ({ ...lugar(x, z, {}) });
  for (const [x, z] of [course.tee, [0, 18], [5, 13], course.cup, [2.95, -2]]) assert.ok(en(x, z).interior < 0.05, `exterior ${x},${z}`);
  for (const [x, z] of [[-9, -2], [-9, -11], [7.5, 3], [9.5, -8], [0, -16]]) assert.ok(en(x, z).interior > 0.85, `interior ${x},${z}`);
  assert.ok(en(...course.portals[0].a).interior > 0.6, 'hueco de la torre');
  assert.equal(en(8, -1).agua, 1);
  for (const [x, z] of [[-9, -2], course.cup, course.tee]) assert.equal(en(x, z).agua, 0);
  // por el camino de los rivales, cambia poco a poco y la música solo crece
  let antes = null, tension = 0;
  const w = [course.tee, ...course.waypoints, course.cup];
  for (let i = 1; i < w.length; i++) {
    const n = Math.ceil(Math.hypot(w[i][0] - w[i - 1][0], w[i][1] - w[i - 1][1]) / 0.1);
    for (let k = 0; k <= n; k++) {
      const x = w[i - 1][0] + ((w[i][0] - w[i - 1][0]) * k) / n, z = w[i - 1][1] + ((w[i][1] - w[i - 1][1]) * k) / n, l = en(x, z);
      if (antes !== null) assert.ok(Math.abs(l.interior - antes) < 0.12, `salto en ${x.toFixed(1)},${z.toFixed(1)}`);
      antes = l.interior;
      const c = cercaDeLaCima(x, z);
      assert.ok(c >= tension - 1e-9 && c - tension < 0.05, `tensión en ${x.toFixed(1)},${z.toFixed(1)}`);
      tension = c;
    }
  }
  assert.equal(tension, 1, 'entera en el hoyo');
  assert.equal(cercaDeLaCima(...course.tee), 0);
});

// ---------- obstáculos ----------
/** Bola quieta en (x, z) durante `sec` segundos a 60 fotogramas: lo que suena. */
const escucha = (x, z, sec, activo = true) => {
  const out = [];
  let t = 0;
  const s = createFortalezaSound(course, (name, vol, px, pz) => out.push({ name, vol, t, x: px, z: pz }));
  for (; t < sec; t += 1 / 60) s.update(t, { x, z }, activo);
  return out;
};

test('obstáculos: dos rejas, dos péndulos y un espectro; cada uno suena cerca, de lejos no, y sin cansar', () => {
  const tipos = course.movers.map(tipoDeBloque).sort();
  assert.deepEqual(tipos, ['pendulo', 'pendulo', 'reja', 'reja', 'susurro']);
  assert.deepEqual(escucha(...course.tee, 60), [], 'en la salida, nada');
  const cerca = { reja: [6, 12], pendulo: [2, 25], susurro: [6, 10], cadena: [3, 18] }; // [descanso mínimo, veces como mucho en 60 s]
  const lugares = { reja: [-9, 5], pendulo: [-6.5, -14.7], susurro: [0, 2.8], cadena: [6.4, 14.4] };
  for (const [name, [x, z]] of Object.entries(lugares)) {
    const suena = escucha(x, z, 60).filter((e) => e.name === name);
    assert.ok(suena.length >= 4 && suena.length <= cerca[name][1], `${name}: ${suena.length} veces`);
    suena.forEach((e, i) => {
      assert.ok(e.vol > 0 && e.vol <= 0.7 && Object.hasOwn(FORTALEZA_SFX, e.name));
      if (i) assert.ok(e.t - suena[i - 1].t >= cerca[name][0] - 0.02, `${name}: seguido`);
    });
    assert.deepEqual(escucha(x, z, 30, false), [], `${name}: en pausa calla`);
  }
  assert.ok(Math.max(...escucha(-9, 4.2, 30).map((e) => e.vol)) > 2 * Math.max(...escucha(-9, 7.5, 30).map((e) => e.vol)), 'por distancia');
});

test('obstáculos: el péndulo se oye justo cuando la hoja pasa por el centro', () => {
  const p = course.movers.find((m) => tipoDeBloque(m) === 'pendulo'), d = FORTALEZA_SFX.pendulo(), w = 441;
  let best = 0, at = 0;
  for (let i = 0; i + w < d.length; i += w) if (rms(d, i, i + w) > best) { best = rms(d, i, i + w); at = i / 44100; }
  for (const e of escucha(p.x - 1.2, p.z, 30).filter((v) => v.name === 'pendulo')) assert.ok(Math.abs(Math.sin((e.t + at) * p.speed + p.phase)) < 0.2, `a ${e.t.toFixed(2)} s`);
});

test('obstáculos: el espectro del fondo de la galería susurra al final del pasillo y no antes', () => {
  assert.ok(escucha(-9, -14, 30).some((e) => e.name === 'susurro'));
  assert.ok(!escucha(-9, -8, 30).some((e) => e.name === 'susurro'));
});

test('obstáculos: si el hoyo vuelve a empezar, vuelven a sonar', () => {
  let n = 0;
  const s = createFortalezaSound(course, () => n++), ball = { x: -6.5, z: -14.7 };
  for (let t = 0; t < 100; t += 1 / 60) s.update(t, ball, true);
  n = 0;
  for (let t = 0; t < 12; t += 1 / 60) s.update(t, ball, true);
  assert.ok(n >= 3);
});

test('rastrillo: por distancia, y afloja si la bola espera al lado', () => {
  const s = createFortalezaSound(course, () => {}), g = course.windmills[0], a = (dz, t) => s.rastrillo(t, g.x, g.gateZ, { x: 0, z: g.gateZ + dz });
  const near = a(1, 0);
  assert.ok(near > 0.85 && near <= 0.95);
  assert.equal(a(14, 1), 0);
  assert.ok(a(1, 4) < near && a(1, 8) < near);
  for (let t = 12; t < 60; t += 4) assert.ok(a(1, t) >= 0.45);
  assert.equal(a(1, 100), near, 'tras un rato, entero otra vez');
  assert.ok(a(8, 200) < near / 2);
});

test('choques y caídas: hierro, espectro o piedra; mar abierto o agua de la mazmorra', () => {
  const s = createFortalezaSound(course, () => {}), t = 1.3;
  s.update(t, { x: 0, z: 30 }, false);
  const reja = course.movers.find((m) => tipoDeBloque(m) === 'reja'), off = Math.sin(t * reja.speed + reja.phase) * reja.range;
  assert.equal(s.choque(t, { x: reja.x + off, z: reja.z + 0.3 }), 'hierro');
  const e = course.movers.find((m) => tipoDeBloque(m) === 'susurro');
  assert.equal(s.choque(t, { x: e.x + Math.sin(t * e.speed + e.phase) * e.range, z: e.z + 0.5 }), 'nada');
  const g = course.windmills[0], delante = { x: g.x, z: g.gateZ + 0.3 };
  assert.equal(s.choque(0, delante), 'hierro', 'rastrillo abajo');
  assert.equal(s.choque(2, delante), 'wall', 'rastrillo levantado: es la jamba');
  assert.equal(s.choque(t, { x: course.spinners[0].x, z: course.spinners[0].z + 0.2 }), 'hierro');
  assert.equal(s.choque(t, { x: 1.4, z: 29 }), 'wall');
  const centro = (p) => [0, 1].map((k) => p.reduce((q, v) => q + v[k], 0) / p.length);
  assert.deepEqual(course.lava.map((l) => s.agua(...centro(l.poly))), ['mar', 'chapuzon', 'chapuzon', 'mar', 'mar']);
});

// ---------- enganche en audio.js, con un WebAudio de mentira ----------
class Param { constructor(v = 0) { this.value = v; this.sets = 0; } setTargetAtTime(v) { assert.ok(Number.isFinite(v)); this.sets++; this.value = v; return this; } setValueAtTime(v) { this.value = v; return this; } linearRampToValueAtTime() { return this; } exponentialRampToValueAtTime() { return this; } cancelScheduledValues() { return this; } }
let made = 0;
const started = [], filters = [];
class Node_ {
  constructor(kind) { made++; this.kind = kind; this.to = []; for (const p of ['gain', 'frequency', 'Q', 'detune', 'delayTime', 'playbackRate', 'pan', 'threshold', 'knee', 'ratio', 'attack', 'release']) this[p] = new Param(p === 'gain' ? 1 : 0); if (kind === 'BiquadFilter') filters.push(this); }
  connect(to, out = 0) { this.to.push({ to, out }); return to; }
  disconnect() { this.cut = true; }
  start() { started.push(this); }
  stop() { this.stopped = true; }
}
class Ctx {
  currentTime = 0; state = 'running'; sampleRate = 44100; destination = new Node_('destination');
  constructor() { Ctx.last = this; }
  resume() { return Promise.resolve(); }
  createBuffer(c, n, r) { const data = Array.from({ length: c }, () => new Float32Array(n)); return { length: n, sampleRate: r, duration: n / r, numberOfChannels: c, getChannelData: (k) => data[k], copyToChannel: (s, k) => data[k].set(s) }; }
}
for (const k of ['Gain', 'BiquadFilter', 'Oscillator', 'BufferSource', 'Delay', 'Convolver', 'DynamicsCompressor', 'ChannelMerger', 'ChannelSplitter', 'StereoPanner']) Ctx.prototype[`create${k}`] = function create() { return new Node_(k); };
globalThis.window = globalThis;
globalThis.AudioContext = Ctx;
globalThis.fetch = () => Promise.resolve({ ok: false });
const audio = await import('../src/game/audio.js');
const realTimeout = globalThis.setTimeout;
const wait = (ms) => new Promise((r) => { realTimeout(r, ms); });
const until = async (ok) => { for (let i = 0; i < 1500 && !ok(); i++) await wait(20); assert.ok(ok(), 'no llegó'); };

// la música que se mide es la que suena: la calcula audio.js una vez y de ahí salen las dos capas
audio.unlockAudio();
audio.setMusic('fortaleza');
const song = () => started.find((s) => s.loop && s.buffer.length === loopFrames(MUSIC_RATE));
await until(song);
const { buffer } = song();
const layers = { vigilia: buffer.getChannelData(0), cima: buffer.getChannelData(1) };
audio.stopMusic();
started.length = 0;

test('música: dos capas del mismo largo, sin saturar, al volumen del Barco, y la cima la hace crecer', () => {
  const { vigilia, cima } = layers, full = vigilia.map((v, i) => v + cima[i]);
  assert.equal(vigilia.length, loopFrames(MUSIC_RATE));
  assert.equal(cima.length, vigilia.length);
  assert.ok([vigilia, cima].every((d) => d.every(Number.isFinite)));
  assert.ok(peak(full) <= 0.901 && peak(vigilia) <= 0.901);
  assert.ok(Math.abs(rms(full) - 0.14) < 0.01);
  assert.ok(rms(vigilia) > 0.06, 'la vigilia se oye sola');
  assert.ok(rms(full) > rms(vigilia) * 1.35, 'la cima sube la intensidad');
  assert.ok(rms(above(vigilia, MUSIC_RATE, 300)) > 0.03, 'se oye en el altavoz de un móvil');
  for (let i = 0; i + 11025 <= vigilia.length; i += 11025) assert.ok(rms(vigilia, i, i + 11025) > 0.015, `muda en ${(i / MUSIC_RATE).toFixed(1)} s`);
});

test('música: el bucle no tiene costura', () => {
  for (const [name, d] of Object.entries(layers)) {
    const jumps = d.map((v, i) => Math.abs(v - d[(i + d.length - 1) % d.length]));
    const beats = Array.from({ length: LOOP_STEPS }, (_, k) => { let m = 0; const at = Math.round(k * STEP_SECONDS * MUSIC_RATE); for (let i = 0; i < 40; i++) m = Math.max(m, jumps[(at + i) % d.length]); return m; });
    assert.ok(beats[0] <= Math.max(...beats.slice(1)), `${name}: salto en la costura`);
    const w = 4410, tail = rms(d, d.length - w), head = rms(d, 0, w);
    assert.ok(tail > 0.25 * head && head > 0.25 * tail, `${name}: ${tail.toFixed(3)} ${head.toFixed(3)}`);
  }
});

test('audio.js: la música suena en bucle con sus dos capas', async () => {
  audio.unlockAudio();
  audio.setMusicTension(0);
  audio.setMusic('fortaleza');
  const loop = () => started.find((s) => s.loop && s.buffer.length === loopFrames(MUSIC_RATE));
  await until(loop);
  const split = loop().to[0].to, [, storm] = split.to.map((c) => c.to);
  assert.equal(split.kind, 'ChannelSplitter');
  assert.equal(storm.gain.value, 0);
  audio.setMusicTension(1);
  assert.equal(storm.gain.value, 1);
  audio.stopMusic();
});

test('audio.js: el conjunto tiene sus claves, limita las voces y calla en el final y sin él', () => {
  audio.setSfxSet('fortaleza');
  for (const k of ['wall', 'bumper', 'portal', 'hierro', 'rastrillo', 'reja', 'pendulo', 'cadena', 'mar', 'chapuzon', 'susurro', 'nada']) assert.equal(audio.sfxSource(k), 'fortaleza', k);
  for (const k of ['putt', 'cup', 'fall', 'sand']) assert.equal(audio.sfxSource(k), 'global', k);
  const count = (fn) => { const n = started.length; fn(); return started.length - n; };
  assert.equal(count(() => audio.sfx.obstacle('reja', 0.01)), 0, 'demasiado lejos');
  assert.equal(count(() => { for (let i = 0; i < 9; i++) audio.sfx.obstacle('reja', 0.4); }), 3, 'tres voces como mucho');
  Ctx.last.currentTime += 5;
  assert.equal(count(() => audio.sfx.obstacle('rastrillo', 0.9)), 1);
  assert.equal(started.at(-1).to[0].to.gain.value, 0.9);
  audio.enterFinale();
  Ctx.last.currentTime += 5;
  assert.equal(count(() => { audio.sfx.obstacle('reja', 0.5); audio.sfx.clash('hierro', 5); audio.sfx.splash('mar'); }), 0);
  audio.leaveFinale();
  audio.setSfxSet(null);
  assert.equal(count(() => audio.sfx.obstacle('reja', 0.5)), 0);
  assert.equal(count(() => { audio.sfx.clash('hierro', 5); audio.sfx.splash('mar'); }), 2, 'sin el conjunto, los globales');
});

test('audio.js: el ambiente se abre y se cierra con la bola, sin fondos continuos, sin nodos por fotograma y limpio al salir', async () => {
  const timers = [], first = filters.length;
  globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); if (!ms) realTimeout(fn, 0); return timers.length; };
  try {
    audio.setAmbient('fortaleza');
    await until(() => timers.filter((t) => t.ms >= 1000).length >= 7);
    const turnos = timers.filter((t) => t.ms >= 1000).slice(0, 7);
    const tapa = filters[first], suenan = () => { const n = started.length; turnos.forEach((t) => t.fn()); return started.slice(n); };
    await until(() => suenan().length === 4); // los sonidos se calculan por turnos
    audio.setAmbientPlace({ interior: 0, agua: 0 });
    const libre = tapa.frequency.value, fuera = suenan();
    audio.setAmbientPlace({ interior: 1, agua: 1 });
    const tapado = tapa.frequency.value, dentro = suenan();
    assert.ok(libre > 8000 && tapado < 600, 'mar y viento amortiguados');
    assert.equal(fuera.length, 4, 'fuera: ola, ráfaga, cadenas y coro');
    assert.equal(dentro.length, 7, 'dentro: además gota, rendija y agua');
    assert.ok([...fuera, ...dentro].every((s) => !s.loop && s.stopped), 'todos sueltos y con final');
    const nodes = made, sets = tapa.frequency.sets;
    for (let i = 0; i < 1000; i++) { audio.setAmbientPlace({ interior: 1, agua: 1 }); audio.setMusicTension(0.5); }
    assert.equal(made, nodes);
    assert.equal(tapa.frequency.sets, sets);
    Ctx.last.state = 'suspended';
    assert.equal(suenan().length, 0, 'con el contexto parado no se amontonan');
    Ctx.last.state = 'running';
    audio.stopAmbient();
    assert.ok(tapa.cut);
    audio.setAmbientPlace({ interior: 0, agua: 0 }); // ya sin ambiente: no falla
  } finally { globalThis.setTimeout = realTimeout; Ctx.last.state = 'running'; }
});

test('GolfGame: engancha rastrillo, obstáculos, zonas y tensión, y crea el oído del hoyo antes de los caminos de carga', () => {
  const game = readFileSync(new URL('../src/game/GolfGame.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const load = game.slice(game.indexOf('\n  load(course'), game.indexOf('if (fast) {'));
  assert.match(load, /this\.fortSound = themeOf\(course\)\.sfxSet === 'fortaleza' \? createFortalezaSound\(/);
  const hit = game.slice(game.indexOf('  #tentacleHit('), game.indexOf('  #addShake('));
  assert.match(hit, /if \(this\.sunk \|\| this\.timedOut \|\| this\.paused\) return;\n\s+if \(this\.fortSound\)/);
  assert.match(game, /this\.fortSound\.update\(this\.t, this\.ball, !this\.sunk && !this\.timedOut && !this\.paused/);
  assert.match(game, /setAmbientPlace\(this\.fortSound\.lugar\(this\.ball\)\)/);
  assert.match(game, /\?\? this\.fortSound\?\.tension\(this\.ball\)/);
});

test('tema: sonido, efectos y música propios', { skip: !THEMES.fortaleza && 'el tema fortaleza aún no está en themes.js' }, () => {
  assert.equal(THEMES.fortaleza.sound, 'fortaleza');
  assert.equal(THEMES.fortaleza.sfxSet, 'fortaleza');
  assert.equal(audio.themeMusic(THEMES.fortaleza), 'fortaleza');
});
