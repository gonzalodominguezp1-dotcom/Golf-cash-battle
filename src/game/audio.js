// Sonidos generados en el navegador (sin archivos): síntesis modal de
// madera, plástico y campanas, con una reverb suave. Cada sonido se
// calcula una vez a un AudioBuffer y luego se reproduce con variaciones.
import { ARCADE_SFX, SFX_RATE, createBumperRun } from './audio/arcadeSfx.js';
import { BARCO_SFX } from './audio/krakenSfx.js';
import { createFortalezaAmbient } from './audio/fortalezaAmbiente.js';
import { FORTALEZA_SFX } from './audio/fortalezaSfx.js';
import { createVentasAmbient } from './audio/ventasAmbiente.js';
import { VENTAS_SFX } from './audio/ventasSfx.js';
import { createOperacionAmbient } from './audio/operacionAmbiente.js';
import { OPERACION_SFX } from './audio/operacionSfx.js';
import { createTumbaAmbient } from './audio/tumbaAmbiente.js';
import { TUMBA_SFX } from './audio/tumbaSfx.js';

let ctx = null;
let master = null;
let sfxBus = null; // efectos (golpes, rebotes, skins, rodar, hinchada)
let musicBus = null; // música de fondo
let reverb = null;
let muted = false;
let volume = 1; // volumen general 0..1 (ajustes)
let ambientVolume = 0.6; // volumen del sonido ambiente 0..1 (ajustes)
let sfxVolume = 1; // volumen de los efectos 0..1 (ajustes)
let musicVolume = 0.7; // volumen de la música 0..1 (ajustes)
const MUSIC = 0.5; // ganancia de la música con su volumen al 100 %
const MASTER = 0.9;
const AMBIENT = 0.2; // ganancia del ambiente con su volumen al 100 %
const CHANTS = 3; // los cánticos grabados de la grada, sobre el ambiente: quedaban 11 dB por debajo de la música
// Grada (ambiente de estadio). Ajustar a oído: sintetizado a ciegas, sin escuchar.
//  level: volumen del murmullo · color: 0..1, más alto = más agudo · formants: [frecuencia Hz, Q, ganancia]
//  swell: amplitud de las oleadas (0..1) · swellRate: Hz de las oleadas · wobble*: desplazamiento de la "vocal"
//  shoutEvery: [mín, máx] ms entre gritos · shoutPitch: Hz del grito · shoutLen: s · shoutGain: volumen del grito
const CROWD = {
  level: 2.4,
  color: 0.35,
  formants: [[600, 3, 1], [1100, 4, 0.6], [2450, 5, 0.3]],
  swell: 0.3,
  swellRate: 0.09,
  wobbleHz: 120,
  wobbleRate: 0.05,
  shoutEvery: [7000, 14000],
  shoutPitch: 900,
  shoutLen: 1.4,
  shoutGain: 0.5,
};
const masterGain = () => (muted ? 0 : MASTER * volume);
const buffers = {};
let roll = null;
let ambient = null;
// Sin aire (tema `space`): efectos amortiguados como dentro de un casco
const SPACE_LP = 1800; // Hz del paso bajo en el espacio
const SPACE_SFX_GAIN = 0.8; // un poco más bajo que en el resto de temas
const REVERB_WET = 0.22;
let muffle = null;
let muffleGain = null;
let reverbWet = null;
let muffled = false;
function applyMuffle(now = false) {
  if (!ctx || !muffle) return;
  const t = ctx.currentTime;
  const set = (p, v) => (now ? (p.cancelScheduledValues(t), (p.value = v)) : p.setTargetAtTime(v, t, 0.05));
  set(muffle.frequency, muffled ? SPACE_LP : 22000);
  set(muffleGain.gain, muffled ? SPACE_SFX_GAIN : 1);
  if (reverbWet) set(reverbWet.gain, muffled ? 0 : REVERB_WET); // sin aire no hay reverb de exterior
}
let finale = false; // fin de partida: solo suena la melodía final

const SR = 44100;

function render(seconds, fn) {
  const n = Math.ceil(seconds * SR);
  const data = new Float32Array(n);
  fn(data, n);
  // fundido final para que no haya clics
  const fade = Math.min(n, 256);
  for (let i = 0; i < fade; i++) data[n - 1 - i] *= i / fade;
  return data;
}

// suma de parciales senoidales con caída exponencial (cuerpos que resuenan)
function modal(data, partials, gain = 1, offset = 0) {
  for (const [freq, decay, amp] of partials) {
    const w = (2 * Math.PI * freq) / SR;
    const k = Math.exp(-1 / (decay * SR));
    let env = amp * gain;
    for (let i = offset; i < data.length; i++) {
      // ataque de 2 ms para que no restalle
      const att = Math.min(1, (i - offset) / (0.002 * SR));
      data[i] += Math.sin(w * (i - offset)) * env * att;
      env *= k;
      if (env < 1e-5) break;
    }
  }
}

function noise(data, { from = 0, dur, gain, cutoff = 0.2, attack = 0.001, shape = 'exp' }) {
  let lp = 0;
  const n = Math.floor(dur * SR);
  for (let i = 0; i < n && from + i < data.length; i++) {
    const t = i / n;
    const env = (shape === 'exp' ? Math.exp(-t * 6) : Math.sin(Math.PI * t)) * Math.min(1, i / (attack * SR));
    lp += cutoff * (Math.random() * 2 - 1 - lp);
    data[from + i] += lp * env * gain;
  }
}

const note = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

// campana suave: parciales de vibráfono
const bell = (f, decay = 0.9, amp = 0.25) => [
  [f, decay, amp],
  [f * 4, decay * 0.35, amp * 0.25],
  [f * 10.2, decay * 0.12, amp * 0.06],
];

const DEFS = {
  // golpe de putter: "toc" de madera con cuerpo
  putt: () =>
    render(0.35, (d) => {
      modal(d, [
        [1120, 0.045, 0.5],
        [1870, 0.03, 0.25],
        [2960, 0.015, 0.12],
        [560, 0.06, 0.18],
      ]);
      noise(d, { dur: 0.012, gain: 0.35, cutoff: 0.5 });
    }),
  // bola contra la pared de madera: golpe sordo y cálido
  wall: () =>
    render(0.25, (d) => {
      modal(d, [
        [340, 0.05, 0.5],
        [720, 0.03, 0.25],
        [1290, 0.015, 0.1],
      ]);
      noise(d, { dur: 0.02, gain: 0.3, cutoff: 0.15 });
    }),
  // seta de goma: "boing" redondo
  bumper: () =>
    render(0.45, (d) => {
      const n = d.length;
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        const f = 220 + 260 * (1 - Math.exp(-t * 18)) + Math.sin(t * 40) * 12 * Math.exp(-t * 6);
        ph += (2 * Math.PI * f) / SR;
        d[i] += Math.sin(ph) * 0.45 * Math.exp(-t * 7) * Math.min(1, t / 0.004);
      }
    }),
  // la bola cae en el hoyo: "clonc" de plástico, traqueteo y campanitas
  cup: () =>
    render(2.2, (d) => {
      modal(d, [
        [610, 0.09, 0.45],
        [1340, 0.05, 0.22],
        [2150, 0.03, 0.1],
      ]);
      [0.07, 0.12, 0.15].forEach((t, i) =>
        modal(d, [[900 + i * 140, 0.02, 0.18 / (i + 1)], [2100, 0.01, 0.06]], 1, Math.floor(t * SR)),
      );
      [72, 76, 79, 84].forEach((m, i) => modal(d, bell(note(m), 1.1, 0.16), 1, Math.floor((0.28 + i * 0.09) * SR)));
    }),
  // entrada en arena
  sand: () => render(0.4, (d) => noise(d, { dur: 0.38, gain: 0.35, cutoff: 0.08, attack: 0.03, shape: 'sin' })),
  // la bola cae en la lava: chisporroteo y un "fsss" que se apaga
  // cae a un agujero: silbido que baja y se pierde a lo lejos
  fall: () =>
    render(0.9, (d) => {
      let ph = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / SR;
        ph += (2 * Math.PI * (900 * Math.exp(-t * 2.2) + 120)) / SR;
        d[i] += Math.sin(ph) * 0.14 * Math.exp(-t * 3) * Math.min(1, t / 0.02);
      }
    }),
  lava: () =>
    render(0.9, (d) => {
      noise(d, { dur: 0.85, gain: 0.5, cutoff: 0.5, attack: 0.01 });
      noise(d, { dur: 0.6, gain: 0.3, cutoff: 0.05, attack: 0.02, shape: 'sin' });
      for (let i = 0; i < 14; i++) modal(d, [[1800 + Math.random() * 2400, 0.004, 0.12]], 1, Math.floor(Math.random() * 0.6 * SR));
    }),
  // acelerador: barrido ascendente suave
  boost: () =>
    render(0.6, (d) => {
      let ph = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / SR;
        ph += (2 * Math.PI * (300 + 900 * t)) / SR;
        d[i] += (Math.sin(ph) + 0.3 * Math.sin(ph * 2)) * 0.18 * Math.sin(Math.PI * Math.min(1, t / 0.55));
      }
      noise(d, { dur: 0.55, gain: 0.12, cutoff: 0.3, attack: 0.1, shape: 'sin' });
    }),
  // portal: barrido descendente con brillo
  portal: () =>
    render(0.7, (d) => {
      let ph = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / SR;
        ph += (2 * Math.PI * (1400 * Math.exp(-t * 4) + 180)) / SR;
        d[i] += (Math.sin(ph) + 0.4 * Math.sin(ph * 1.5)) * 0.16 * Math.exp(-t * 4) * Math.min(1, t / 0.01);
      }
      [88, 95].forEach((m, i) => modal(d, bell(note(m), 0.3, 0.08), 1, Math.floor((0.05 + i * 0.08) * SR)));
    }),
  // la bola pasa por encima del hoyo sin caer: traqueteo contra el borde
  lip: () =>
    render(0.4, (d) => {
      [0, 0.04, 0.07].forEach((t, i) => modal(d, [[1300 - i * 150, 0.025, 0.3 / (i + 1)], [2600, 0.01, 0.08]], 1, Math.floor(t * SR)));
    }),
  // carga a tope: campanita aguda
  full: () => render(0.3, (d) => modal(d, bell(note(91), 0.25, 0.12))),
  // clic muy suave al apuntar
  tick: () => render(0.05, (d) => modal(d, [[2600, 0.006, 0.12]])),
  // botones de la interfaz
  tap: () => render(0.15, (d) => modal(d, [[880, 0.035, 0.3], [1760, 0.015, 0.08]])),
  // monedas / premio
  coins: () =>
    render(1.6, (d) => {
      [84, 88, 91, 96, 91, 96].forEach((m, i) => modal(d, bell(note(m), 0.6, 0.12), 1, Math.floor(i * 0.07 * SR)));
    }),
  // otro jugador emboca: campanita lejana
  rivalCup: () => render(0.8, (d) => modal(d, bell(note(79), 0.5, 0.1))),
};

function impulse(seconds = 1.4) {
  const n = Math.floor(seconds * SR);
  const buf = ctx.createBuffer(2, n, SR);
  for (let c = 0; c < 2; c++) {
    const data = buf.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      lp += 0.25 * (Math.random() * 2 - 1 - lp);
      data[i] = lp * Math.pow(1 - i / n, 3);
    }
  }
  return buf;
}

// Efectos con sample (public/audio/sfx/<nombre>.ogg, CC0 de Kenney Impact Sounds). Si el archivo falla,
// se queda la síntesis de DEFS, que sirve de respaldo.
// Efectos con sample CC0 (Kenney): public/audio/sfx/<efecto>.ogg. Alternativas para comparar en el
// laboratorio: public/audio/sfx/candidates/<efecto>/{a,b,c}.ogg. Si un archivo falla, queda la síntesis de DEFS.
const SAMPLE_SFX = ['putt', 'cup', 'wall', 'sand', 'lip', 'lava', 'portal', 'fall', 'bumper', 'rivalCup', 'coins', 'tick', 'full'];
const samples = {}; // efecto -> AudioBuffer
const synthBuffers = {}; // síntesis de DEFS, respaldo y comparación
let useSamples = true; // ajustable desde el laboratorio de audio
function loadSamples() {
  for (const k of SAMPLE_SFX) {
    fetch(`/audio/sfx/${k}.ogg`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("sin sample"))))
      .then((a) => ctx.decodeAudioData(a))
      .then((b) => {
        if (!ctx) return;
        samples[k] = b;
        if (useSamples) buffers[k] = b;
      })
      .catch(() => {});
  }
}
/** Cambia entre samples y síntesis en caliente (para comparar en el laboratorio). */
export function setUseSamples(on) {
  useSamples = !!on;
  for (const k of SAMPLE_SFX) {
    const pick = useSamples && samples[k] ? samples[k] : synthBuffers[k];
    if (pick) buffers[k] = pick;
  }
}
/** Reproduce un archivo de audio por el bus de efectos (para comparar alternativas en el laboratorio). */
export function previewFile(path) {
  if (!ctx || !sfxBus) return;
  fetch(path)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("sin archivo"))))
    .then((a) => ctx.decodeAudioData(a))
    .then((b) => {
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.connect(sfxBus);
      s.start();
    })
    .catch(() => {});
}
// ---- efectos por tema: un conjunto sustituye los efectos globales que tenga; el resto suena como siempre ----
// Va en una capa aparte de `buffers`, para que los samples que llegan tarde no lo pisen.
const SFX_SETS = { arcade: ARCADE_SFX, barco: BARCO_SFX, fortaleza: FORTALEZA_SFX, ventas: VENTAS_SFX, operacion: OPERACION_SFX, tumba: TUMBA_SFX };
let sfxSet = null;
const setBuffers = {}; // conjunto -> { efecto -> AudioBuffer }
const bumperRun = createBumperRun();

/** Conjunto de efectos del hoyo ('arcade') o null para los globales. Un nombre desconocido equivale a null. */
export function setSfxSet(name) {
  sfxSet = Object.hasOwn(SFX_SETS, name ?? '') ? name : null;
  bumperRun.reset();
  warmSfxSet();
}
/** De dónde sale un efecto ahora mismo: el nombre del conjunto o 'global'. */
export function sfxSource(name) {
  return sfxSet && Object.hasOwn(SFX_SETS[sfxSet], name) ? sfxSet : 'global';
}
/** Búfer del conjunto activo, calculado la primera vez; null si el efecto es global. */
function setBuffer(name) {
  if (!ctx || sfxSource(name) === 'global') return null;
  const cache = (setBuffers[sfxSet] ??= {});
  if (!cache[name]) {
    const data = SFX_SETS[sfxSet][name]();
    cache[name] = ctx.createBuffer(1, data.length, SFX_RATE);
    cache[name].copyToChannel(data, 0);
  }
  return cache[name];
}
/** Prepara el conjunto de uno en uno, sin parar el juego; si un efecto hace falta antes, play() lo calcula. */
function warmSfxSet() {
  const set = sfxSet;
  if (!ctx || !set) return;
  const next = Object.keys(SFX_SETS[set]).find((k) => !setBuffers[set]?.[k]);
  if (next) setTimeout(() => { if (sfxSet === set && ctx) { setBuffer(next); warmSfxSet(); } }, 30);
}

/** Estado para el laboratorio: contexto y samples cargados. */
export function audioStatus() {
  return { ctx: ctx ? ctx.state : "sin contexto", loaded: Object.keys(samples).length, total: SAMPLE_SFX.length };
}

export function unlockAudio() {
  try {
    if (!ctx) {
      // en iPhone, sin esto el interruptor de silencio apaga todo el audio web
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC({ sampleRate: SR });
      // reanudar dentro del gesto antes de calcular los sonidos
      ctx.resume?.();
      const comp = ctx.createDynamicsCompressor();
      master = ctx.createGain();
      master.gain.value = masterGain();
      master.connect(comp).connect(ctx.destination);
      sfxBus = ctx.createGain();
      sfxBus.gain.value = sfxVolume;
      // casco: los efectos pasan por un paso bajo + ganancia que solo se cierran en el tema `space` (sin aire)
      muffle = ctx.createBiquadFilter();
      muffle.type = 'lowpass';
      muffle.Q.value = 0.5;
      muffleGain = ctx.createGain();
      sfxBus.connect(muffle).connect(muffleGain).connect(master);
      musicBus = ctx.createGain();
      musicBus.gain.value = MUSIC * musicVolume;
      musicBus.connect(master);
      reverb = ctx.createConvolver();
      reverb.buffer = impulse();
      const wet = ctx.createGain();
      wet.gain.value = REVERB_WET;
      reverb.connect(wet).connect(sfxBus);
      reverbWet = wet;
      applyMuffle(true);
      for (const [k, make] of Object.entries(DEFS)) {
        const data = make();
        const b = ctx.createBuffer(1, data.length, SR);
        b.copyToChannel(data, 0);
        buffers[k] = b;
        synthBuffers[k] = b;
      }
      loadSamples();
      warmSfxSet(); // el hoyo pudo pedir su conjunto antes de haber contexto
    }
    // suspended o interrupted (iPhone al volver de otra app)
    if (ctx.state !== 'running') ctx.resume?.().catch(() => {});
  } catch {
    ctx = null;
  }
  // música pedida antes de que hubiera contexto (necesita gesto del usuario): arranca ahora
  if (ctx && musicWant && !music) setMusic(musicWant);
}

export function setMuted(m) {
  muted = !!m;
  if (master) master.gain.value = masterGain();
}

/** Volumen general, de 0 a 1. */
export function setVolume(v) {
  volume = Math.min(1, Math.max(0, Number(v) || 0));
  if (master) master.gain.value = masterGain();
}

/** Volumen del sonido ambiente (pájaros, olas, grillos…), de 0 a 1. */
export function setAmbientVolume(v) {
  ambientVolume = Math.min(1, Math.max(0, Number(v) || 0));
  if (ctx && ambient?.g) ambient.g.gain.setTargetAtTime(AMBIENT * ambientVolume, ctx.currentTime, 0.1);
}

/** Volumen de los efectos (golpes, rebotes, skins, hinchada), de 0 a 1. */
export function setSfxVolume(v) {
  sfxVolume = Math.min(1, Math.max(0, Number(v) || 0));
  if (ctx && sfxBus) sfxBus.gain.setTargetAtTime(sfxVolume, ctx.currentTime, 0.03);
}

/** Volumen de la música, de 0 a 1. */
export function setMusicVolume(v) {
  musicVolume = Math.min(1, Math.max(0, Number(v) || 0));
  if (ctx && musicBus) musicBus.gain.setTargetAtTime(MUSIC * musicVolume, ctx.currentTime, 0.1);
}

// ---- música de fondo: archivos en /audio/music/<pista>.mp3 (bucle con fundido) o pistas compuestas por código ----
// Si el archivo no existe, no suena nada y no hay error: así se puede probar pista a pista.
const musicCache = {};
let music = null; // { name, src, g }
let musicWant = null; // pista pedida (por si llega la descarga tarde)
let musicSeq = 0; // sube en cada setMusic/stopMusic: solo la última petición puede arrancar una pista
// pistas compuestas por código (se calculan una vez, ver audio/arcadeMusic.js)
const COMPOSED = {
  arcade: () => import('./audio/arcadeMusic.js').then((m) => m.renderArcadeMusic(ctx)),
  kraken: () => import('./audio/krakenMusic.js').then((m) => m.renderKrakenMusic(ctx)),
  fortaleza: () => import('./audio/fortalezaMusic.js').then((m) => m.renderFortalezaMusic(ctx)),
  ventas: () => import('./audio/ventasMusic.js').then((m) => m.renderVentasMusic(ctx)),
  operacion: () => import('./audio/operacionMusic.js').then((m) => m.renderOperacionMusic(ctx)),
};
// música de los mapas por código: una partitura por archivo en audio/pieces/ y un motor común (audio/pieceSynth.js)
for (const id of ['glaciar', 'orbital', 'nubes', 'galaxia', 'mansion', 'tumba']) {
  COMPOSED[id] = () => import('./audio/pieceMusic.js').then((m) => m.renderPieceMusic(ctx, id));
}
// música de los mapas grabada: /audio/music/<id>.mp3 y los segundos exactos de su bucle (scripts/make-music-loop.mjs).
// El archivo repite RECORDED_PAD segundos del bucle a cada lado, para que no se oiga el silencio que añade el códec.
export const RECORDED = { canon: 77.89, runas: 83.98, estanque: 79, santuario: 80.15, selva: 69.06, roble: 76.74, volcan: 77.31 };
const RECORDED_PAD = 0.25;
// pistas de dos capas en un solo búfer: el canal 0 suena siempre y el 1 sube con setMusicTension
const LAYERED = new Set(['kraken', 'fortaleza']);
let tension = 0;

/** Tensión de la música del hoyo, 0..1: cuánto suena la segunda capa. En las pistas de una capa no hace nada. */
export function setMusicTension(k) {
  const v = Math.min(1, Math.max(0, k || 0));
  if (v !== 0 && v !== 1 && Math.abs(v - tension) < 0.02) return; // se llama en cada fotograma
  if (v === tension) return;
  tension = v;
  if (ctx && music?.storm) music.storm.gain.setTargetAtTime(v, ctx.currentTime, 0.8);
}

/** Separa las dos capas del búfer y las suma en mono: la primera entera y la segunda con su propia ganancia, que devuelve. */
function splitLayers(src, to) {
  const split = ctx.createChannelSplitter(2), storm = ctx.createGain();
  storm.gain.value = tension;
  src.connect(split);
  split.connect(to, 0);
  split.connect(storm, 1);
  storm.connect(to);
  return storm;
}

/** Pista que suena en un hoyo: la de su tema o, si no tiene, la de partida. */
export const themeMusic = (theme) => theme?.music ?? 'game';

/** Pone una pista en bucle ('lobby' | 'game' | 'arcade'). Sin nombre, la para con un fundido. */
export async function setMusic(name) {
  const seq = ++musicSeq;
  musicWant = name || null;
  // solo se guarda la pista que suena (5-10 MB por código, casi 30 las grabadas): en una partida de varios mapas se sumarían
  if (name) for (const k of Object.keys(musicCache)) if (k !== name && (COMPOSED[k] || RECORDED[k])) delete musicCache[k];
  if (music && music.name === name) return;
  stopMusicNow(1.2);
  if (!ctx || !name || finale) return;
  try {
    if (!musicCache[name]) {
      musicCache[name] = COMPOSED[name]?.() ?? fetch(`/audio/music/${name}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('sin pista'))))
        .then((a) => ctx.decodeAudioData(a));
    }
    const buf = await musicCache[name];
    if (seq !== musicSeq || !ctx || finale) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    if (RECORDED[name]) {
      src.loopStart = RECORDED_PAD;
      src.loopEnd = RECORDED_PAD + RECORDED[name];
    }
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(1, ctx.currentTime, 0.6);
    const storm = LAYERED.has(name) ? splitLayers(src, g) : null;
    if (!storm) src.connect(g);
    (COMPOSED[name] ? widen(g) : g).connect(musicBus);
    src.start(0, RECORDED[name] ? RECORDED_PAD : 0);
    music = { name, src, g, storm };
  } catch {
    delete musicCache[name];
    // si no se puede calcular, suena la de partida (y no se reintenta en cada toque)
    if (COMPOSED[name] && seq === musicSeq) setMusic('game');
  }
}

/** Anchura estéreo para una pista mono: suma una copia retrasada a un lado y la resta al otro (en mono se anula). */
function widen(input) {
  const out = ctx.createChannelMerger(2);
  input.connect(out, 0, 0);
  input.connect(out, 0, 1);
  const hp = ctx.createBiquadFilter(); // los graves se quedan en el centro
  hp.type = 'highpass';
  hp.frequency.value = 300;
  const late = ctx.createDelay(0.05);
  late.delayTime.value = 0.013;
  input.connect(hp).connect(late);
  [0.4, -0.4].forEach((amount, side) => {
    const g = ctx.createGain();
    g.gain.value = amount;
    late.connect(g).connect(out, 0, side);
  });
  return out;
}

function stopMusicNow(fade = 0.5) {
  if (!music) return;
  const { src, g } = music;
  music = null;
  g.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
  setTimeout(() => {
    try { src.stop(); } catch {}
    g.disconnect();
  }, fade * 1000 + 100);
}

export function stopMusic() {
  musicSeq++;
  musicWant = null;
  if (ctx) stopMusicNow();
}

export function isMuted() {
  return muted;
}

function play(name, { vol = 1, rate = 1, wet = true, pan = 0 } = {}) {
  if (!ctx || finale) return;
  const buffer = setBuffer(name) ?? buffers[name];
  if (!buffer) return;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = vol;
  let node = src.connect(g);
  if (pan && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    node = node.connect(p);
  }
  node.connect(sfxBus);
  if (wet) node.connect(reverb);
  src.start();
  return { src, g };
}

// Obstáculos de La Fortaleza: como mucho OBSTACLE_VOICES a la vez, para que varios juntos no tapen el golpe ni la música
const OBSTACLE_VOICES = 3;
const obstacleEnds = new Array(OBSTACLE_VOICES).fill(0); // cuándo acaba cada voz (reloj del contexto)
function playObstacle(name, vol, pan = 0) {
  // el toque de clarín va afinado, centrado y sin gastar voz; false si aún no puede sonar (quien lo pide lo reintenta)
  if (name === 'clarin') {
    if (!ctx || finale || ctx.state !== 'running' || sfxSource(name) === 'global') return false;
    play(name, { vol });
    return true;
  }
  if (!ctx || finale || ctx.state !== 'running' || !(vol > 0.02) || sfxSource(name) === 'global') return;
  const now = ctx.currentTime, slot = obstacleEnds.findIndex((end) => end <= now);
  if (slot < 0) return;
  obstacleEnds[slot] = now + setBuffer(name).duration * 0.7; // la cola no cuenta
  play(name, { vol, rate: vary(0.12), pan });
}

// La Gran Operación: los pitidos del monitor van siempre a su tono y sin eco
let flatline = null; // el pitido largo que suena
function playFlatline() {
  cutFlatline();
  flatline = play('fall', { vol: 0.8, wet: false }) ?? null;
}
/** Corta el pitido largo con un fundido corto (golpe u hoyo nuevo). Si no suena, no hace nada. */
function cutFlatline() {
  if (!flatline || !ctx) return;
  const { src, g } = flatline, t = ctx.currentTime;
  flatline = null;
  g.gain.setTargetAtTime(0, t, 0.02);
  src.stop(t + 0.15);
}

const vary = (a = 0.06) => 1 + (Math.random() - 0.5) * a;

// ---- sonido por skin (P7): síntesis en tiempo real, nada descargado ----
// Cada set es una capa encima del sonido base. Todo pasa por un bus con
// nivel máximo 0.6, un compresor (evita clipping al encadenar golpes) y un
// límite de llamadas simultáneas. Las voces devuelven su duración en segundos.

const SKIN_VOL = 0.6;
const SKIN_MAX_ACTIVE = 12;
let skinBus = null;
let skinNoise = null;
let skinActive = 0;

function skinOut() {
  if (!skinBus) {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 6;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.12;
    skinBus = ctx.createGain();
    skinBus.gain.value = SKIN_VOL;
    skinBus.connect(comp).connect(sfxBus);
    const send = ctx.createGain();
    send.gain.value = 0.3;
    skinBus.connect(send).connect(reverb);
  }
  return skinBus;
}

// ruido blanco generado una vez en memoria (no es una descarga)
function noiseSrc() {
  if (!skinNoise) {
    skinNoise = ctx.createBuffer(1, SR * 2, SR);
    const d = skinNoise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return skinNoise;
}

let stripBus = null; // salida de las voces mientras se crean las de la ruleta (rouletteVoices); null = skinOut()

// envolvente (ataque lineal, caída exponencial) y filtro opcional; devuelve la entrada
function strip(t, dur, vol, { filter, attack = 0.003 } = {}) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(stripBus ?? skinOut());
  if (!filter) return g;
  const f = ctx.createBiquadFilter();
  f.type = filter.type;
  f.frequency.setValueAtTime(filter.f, t);
  if (filter.to) f.frequency.exponentialRampToValueAtTime(filter.to, t + dur);
  f.Q.value = filter.q ?? 0.7;
  f.connect(g);
  return f;
}

function tone(t, dur, vol, f, { type = 'sine', attack, filter, to, toT, detune = 0 } = {}) {
  const input = strip(t, dur, vol, { filter, attack });
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + (toT ?? dur));
  o.detune.value = detune;
  o.connect(input);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function air(t, dur, vol, filter, attack) {
  const input = strip(t, dur, vol, { filter, attack });
  const s = ctx.createBufferSource();
  s.buffer = noiseSrc();
  s.loop = true;
  s.connect(input);
  s.start(t, Math.random() * 1.5);
  s.stop(t + dur + 0.05);
}

function crackle(t, n, span, vol, filter) {
  for (let i = 0; i < n; i++) {
    air(t + Math.random() * span, 0.008 + Math.random() * 0.012, vol * (0.4 + Math.random() * 0.6), filter, 0.001);
  }
}

// campanita de cristal: fundamental + parciales inarmónicos
function glass(t, f, dur, vol) {
  tone(t, dur, vol, f);
  tone(t, dur * 0.45, vol * 0.4, f * 2.4);
  tone(t, dur * 0.18, vol * 0.15, f * 5.1);
}

// clic metálico de moneda
function clink(t, f, vol) {
  tone(t, 0.09, vol, f);
  tone(t, 0.04, vol * 0.5, f * 2.1);
}

const sv = (p) => 0.4 + 0.6 * p; // volumen según potencia
const sk = (p) => 0.97 + 0.06 * p; // subida leve de tono con la potencia

const SKIN_SETS = {
  // Kintsugi Neón: zumbido de alta frecuencia y cristal + campana
  neon: {
    hit: (t, p) => {
      const v = sv(p);
      const k = sk(p);
      tone(t, 0.22, 0.28 * v, 2400 * k, { type: 'square', filter: { type: 'lowpass', f: 5200 } });
      tone(t, 0.22, 0.28 * v, 2412 * k, { type: 'square', filter: { type: 'lowpass', f: 5200 } });
      air(t, 0.05, 0.25 * v, { type: 'bandpass', f: 6000, q: 3 });
      return 0.25;
    },
    wall: (t, p) => {
      const v = sv(p);
      tone(t, 0.12, 0.5 * v, 3200 * sk(p));
      air(t, 0.03, 0.4 * v, { type: 'bandpass', f: 4000, q: 6 });
      return 0.15;
    },
    sink: (t, p) => {
      const v = sv(p);
      const f0 = 1568 * sk(p);
      tone(t, 1.1, 0.55 * v, f0);
      tone(t, 0.5, 0.25 * v, f0 * 2.756);
      tone(t, 0.25, 0.12 * v, f0 * 5.4);
      tone(t + 0.09, 0.9, 0.4 * v, 2352 * sk(p));
      air(t, 0.03, 0.3 * v, { type: 'bandpass', f: 7000, q: 2 });
      return 1.2;
    },
    roll: (t, p) => {
      crackle(t, 6, 0.3, 0.25 * sv(p), { type: 'highpass', f: 5000 });
      return 0.35;
    },
  },
  // Damasco Imperial: ting de acero templado, yunque y vapor
  steel: {
    hit: (t, p) => {
      const v = sv(p);
      const f = 2093 * sk(p);
      tone(t, 0.9, 0.6 * v, f);
      tone(t, 0.35, 0.3 * v, f * 2.76);
      tone(t, 0.15, 0.18 * v, f * 5.4);
      air(t, 0.008, 0.5 * v, { type: 'bandpass', f: 3500, q: 1 });
      return 0.9;
    },
    wall: (t, p) => {
      const v = sv(p);
      const f = 1174 * sk(p);
      tone(t, 0.2, 0.4 * v, f);
      tone(t, 0.1, 0.25 * v, f * 2.76);
      air(t, 0.06, 0.6 * v, { type: 'bandpass', f: 1400, q: 4 });
      return 0.2;
    },
    sink: (t, p) => {
      const v = sv(p);
      const k = sk(p);
      // martillo sobre yunque, campana corta y vapor que sube
      tone(t, 0.12, 0.8 * v, 180 * k, { to: 90, toT: 0.1 });
      air(t, 0.03, 0.6 * v, { type: 'lowpass', f: 900 });
      tone(t + 0.03, 1.2, 0.4 * v, 523 * k);
      tone(t + 0.03, 0.5, 0.15 * v, 523 * k * 2.76);
      air(t + 0.1, 0.9, 0.3 * v, { type: 'highpass', f: 2500 }, 0.25);
      return 1.2;
    },
    roll: (t, p) => {
      air(t, 0.5, 0.3 * sv(p), { type: 'bandpass', f: 6000, q: 2, to: 4000 }, 0.12);
      return 0.5;
    },
  },
  // Supernova Solar: whoomp grave y crepitar
  solar: {
    hit: (t, p) => {
      const v = sv(p);
      const k = sk(p);
      tone(t, 0.25, 0.9 * v, 110 * k, { to: 50, toT: 0.22 });
      air(t, 0.2, 0.4 * v, { type: 'lowpass', f: 900, to: 300, q: 0.8 }, 0.01);
      crackle(t + 0.03, 6, 0.2, 0.3 * v, { type: 'bandpass', f: 2500, q: 1.5 });
      return 0.3;
    },
    wall: (t, p) => {
      const v = sv(p);
      air(t, 0.25, 0.6 * v, { type: 'bandpass', f: 900, to: 2200, q: 1 }, 0.01);
      tone(t, 0.25, 0.3 * v, 300 * sk(p), { to: 180, toT: 0.25 });
      return 0.3;
    },
    sink: (t, p) => {
      const v = sv(p);
      const k = sk(p);
      tone(t, 0.9, 1.0 * v, 90 * k, { to: 35, toT: 0.8 });
      air(t, 0.9, 0.5 * v, { type: 'lowpass', f: 1200, to: 200 }, 0.01);
      crackle(t + 0.1, 10, 0.7, 0.3 * v, { type: 'bandpass', f: 3000, q: 1.2 });
      air(t + 0.02, 0.5, 0.25 * v, { type: 'highpass', f: 3000 });
      return 1.0;
    },
    roll: (t, p) => {
      crackle(t, 6, 0.4, 0.2 * sv(p), { type: 'lowpass', f: 2000 });
      return 0.45;
    },
  },
  // Dragón Carmesí: gruñido grave filtrado y rugido corto
  dragon: {
    hit: (t, p) => {
      const v = sv(p);
      const k = sk(p);
      tone(t, 0.42, 0.8 * v, 72 * k, {
        type: 'sawtooth',
        to: 58,
        toT: 0.4,
        attack: 0.02,
        filter: { type: 'lowpass', f: 320, to: 180, q: 4 },
      });
      air(t, 0.3, 0.25 * v, { type: 'lowpass', f: 400, q: 1 }, 0.03);
      return 0.45;
    },
    wall: (t, p) => {
      const v = sv(p);
      air(t, 0.04, 0.4 * v, { type: 'bandpass', f: 2600, q: 4 });
      tone(t, 0.08, 0.25 * v, 900 * sk(p), { to: 620, toT: 0.07 });
      return 0.12;
    },
    sink: (t, p) => {
      const v = sv(p);
      const k = sk(p);
      tone(t, 0.9, 0.9 * v, 110 * k, {
        type: 'sawtooth',
        to: 78,
        toT: 0.85,
        attack: 0.08,
        filter: { type: 'lowpass', f: 800, to: 260, q: 3 },
      });
      tone(t, 0.9, 0.3 * v, 55 * k);
      air(t, 0.9, 0.4 * v, { type: 'bandpass', f: 500, to: 250, q: 1.2 }, 0.06);
      return 1.0;
    },
    roll: (t, p) => {
      air(t, 0.5, 0.2 * sv(p), { type: 'lowpass', f: 180 }, 0.2);
      return 0.5;
    },
  },
  // Criónova: campanilla cristalina y crujido de hielo
  ice: {
    hit: (t, p) => {
      const v = sv(p);
      glass(t, 1760 * sk(p), 0.7, 0.5 * v);
      air(t, 0.02, 0.3 * v, { type: 'highpass', f: 6000 });
      return 0.7;
    },
    wall: (t, p) => {
      const v = sv(p);
      air(t, 0.018, 0.5 * v, { type: 'highpass', f: 5000 });
      tone(t, 0.06, 0.25 * v, 3000 * sk(p));
      return 0.1;
    },
    sink: (t, p) => {
      const v = sv(p);
      crackle(t, 8, 0.25, 0.35 * v, { type: 'bandpass', f: 3000, q: 3 });
      glass(t + 0.15, 1046 * sk(p), 1.4, 0.4 * v);
      return 1.5;
    },
    roll: (t, p) => {
      air(t, 0.35, 0.12 * sv(p), { type: 'highpass', f: 8000 }, 0.1);
      return 0.4;
    },
  },
  // Horizonte de Sucesos: implosión y sub-bajo descendente con whoosh invertido
  void: {
    hit: (t, p) => {
      const v = sv(p);
      tone(t, 0.3, 0.9 * v, 90 * sk(p), { to: 40, toT: 0.28 });
      air(t, 0.3, 0.45 * v, { type: 'bandpass', f: 2800, to: 200, q: 0.8 });
      return 0.3;
    },
    wall: (t, p) => {
      const v = sv(p);
      tone(t, 0.35, 0.55 * v, 220 * sk(p), { type: 'triangle', to: 110, toT: 0.3 });
      air(t, 0.25, 0.3 * v, { type: 'bandpass', f: 600, q: 0.7 });
      return 0.35;
    },
    sink: (t, p) => {
      const v = sv(p);
      tone(t, 1.3, 1.0 * v, 60 * sk(p), { to: 30, toT: 1.2, attack: 0.02 });
      // whoosh invertido: sube durante 0.75 s y corta de golpe
      air(t, 0.8, 0.5 * v, { type: 'bandpass', f: 200, to: 2500, q: 0.8 }, 0.75);
      return 1.3;
    },
    roll: (t, p) => {
      const v = sv(p);
      tone(t, 0.5, 0.15 * v, 55 * sk(p), { attack: 0.15 });
      air(t, 0.5, 0.06 * v, { type: 'lowpass', f: 300 }, 0.15);
      return 0.5;
    },
  },
  // Prisma Holo: prisma de rayos, ting brillante y arpegio corto
  holo: {
    hit: (t, p) => {
      const v = sv(p);
      const k = sk(p);
      for (let i = 0; i < 6; i++) tone(t + i * 0.018, 0.07, 0.35 * v, (2000 + i * 420) * k);
      air(t, 0.2, 0.15 * v, { type: 'highpass', f: 5000 });
      return 0.2;
    },
    wall: (t, p) => {
      const v = sv(p);
      const k = sk(p);
      tone(t, 0.25, 0.4 * v, 2349 * k);
      tone(t + 0.03, 0.25, 0.25 * v, 3136 * k);
      return 0.3;
    },
    sink: (t, p) => {
      const v = sv(p);
      const k = sk(p);
      [1047, 1319, 1568, 2093].forEach((f, i) =>
        tone(t + i * 0.07, 0.5, 0.35 * v, f * k, { type: 'triangle', filter: { type: 'lowpass', f: 6000 } }),
      );
      air(t + 0.28, 0.4, 0.12 * v, { type: 'highpass', f: 7000 });
      return 0.9;
    },
    roll: (t, p) => {
      const v = sv(p);
      for (let i = 0; i < 4; i++) tone(t + Math.random() * 0.4, 0.08, 0.12 * v, 3000 + Math.random() * 3000);
      return 0.45;
    },
  },
  // Toque de Midas: pepitas, clink de monedas y coro corto
  gold: {
    hit: (t, p) => {
      const v = sv(p);
      for (let i = 0; i < 5; i++) {
        clink(t + i * 0.025 + Math.random() * 0.01, 3200 + Math.random() * 1000, (0.4 + Math.random() * 0.3) * v);
      }
      return 0.25;
    },
    wall: (t, p) => {
      clink(t, 2600 * sk(p), 0.6 * sv(p));
      return 0.12;
    },
    sink: (t, p) => {
      const v = sv(p);
      const k = sk(p);
      for (let i = 0; i < 6; i++) clink(t + i * 0.06, 2900 + Math.random() * 900, 0.5 * v);
      [261.6, 329.6, 392].forEach((f) => {
        for (const detune of [-7, 7]) {
          tone(t + 0.2, 1.2, 0.25 * v, f * k, {
            type: 'sawtooth',
            detune,
            attack: 0.35,
            filter: { type: 'lowpass', f: 1400, to: 900, q: 0.5 },
          });
        }
      });
      return 1.5;
    },
    roll: (t, p) => {
      for (let i = 0; i < 4; i++) clink(t + i * 0.14, 2200 * sk(p), 0.25 * sv(p));
      return 0.5;
    },
  },
};

/** Sonido de skin: sfx.skin('neon', 'hit', { power: 0.8 }). Eventos: hit, wall, sink, roll. */
function playSkin(set, event, { power = 0.5 } = {}) {
  if (!ctx || isMuted() || finale) return;
  const voice = SKIN_SETS[set]?.[event];
  if (typeof voice !== 'function' || skinActive >= SKIN_MAX_ACTIVE) return;
  const p = Number.isFinite(power) ? Math.min(1, Math.max(0, power)) : 0.5;
  let dur;
  try {
    dur = voice(ctx.currentTime + 0.005, p);
  } catch {
    return;
  }
  skinActive++;
  setTimeout(() => {
    skinActive--;
  }, (dur + 0.3) * 1000);
}

// ---- apertura de recompensas: síntesis en tiempo real, pensada para impactar ----
// order: 0 común … 5 mítica. Todo pasa por el bus de skins (compresor + reverb).

const R_NOTES = [0, 4, 7, 12, 16, 19, 24]; // acorde mayor en capas

/** Zumbido que crece mientras mantienes pulsado (p de 0 a 1; null = apagar). */
let holdVoice = null;
function holdCharge(p) {
  if (!ctx || isMuted() || finale) return;
  if (p == null || p <= 0) {
    if (holdVoice) {
      const t = ctx.currentTime;
      holdVoice.g.gain.cancelScheduledValues(t);
      holdVoice.g.gain.setTargetAtTime(0, t, 0.06);
      const v = holdVoice;
      holdVoice = null;
      setTimeout(() => v.stop(), 400);
    }
    return;
  }
  if (!holdVoice) {
    const g = ctx.createGain();
    g.gain.value = 0;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 2.5;
    f.connect(g).connect(skinOut());
    const oscs = [-9, 0, 9].map((detune) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.detune.value = detune;
      o.connect(f);
      o.start();
      return o;
    });
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    const sg = ctx.createGain();
    sg.gain.value = 0.9;
    sub.connect(sg).connect(f);
    sub.start();
    const n = ctx.createBufferSource();
    n.buffer = noiseSrc();
    n.loop = true;
    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.Q.value = 1.2;
    const ng = ctx.createGain();
    ng.gain.value = 0;
    n.connect(nf).connect(ng).connect(skinOut());
    n.start();
    holdVoice = {
      g, f, oscs, sub, nf, ng,
      stop() {
        [...oscs, sub].forEach((o) => { try { o.stop(); } catch { } });
        try { n.stop(); } catch { }
      },
    };
  }
  const t = ctx.currentTime;
  const base = 70 * Math.pow(2, p * 2.2); // sube más de dos octavas
  holdVoice.oscs.forEach((o) => o.frequency.setTargetAtTime(base, t, 0.05));
  holdVoice.sub.frequency.setTargetAtTime(base / 2, t, 0.05);
  holdVoice.f.frequency.setTargetAtTime(250 + p * p * 5200, t, 0.05);
  holdVoice.g.gain.setTargetAtTime(0.1 + p * 0.5, t, 0.04);
  holdVoice.nf.frequency.setTargetAtTime(800 + p * 6000, t, 0.05);
  holdVoice.ng.gain.setTargetAtTime(p * p * 0.35, t, 0.05);
}

/** Tic de carga que sube de tono con el progreso. */
function rewardTick(p = 0) {
  if (!ctx || isMuted()) return;
  const t = ctx.currentTime;
  tone(t, 0.12, 0.25 + p * 0.25, 900 * Math.pow(2, p * 2), { type: 'triangle' });
  glass(t, 1800 * Math.pow(2, p * 1.5), 0.25, 0.08 + p * 0.1);
}

/** Riser de tensión (secs) previo al estallido. */
function rewardRiser(secs, order = 0) {
  if (!ctx || isMuted()) return 0;
  const t = ctx.currentTime + 0.01;
  const k = 1 + order * 0.15;
  tone(t, secs, 0.28 * k, 110, { type: 'sawtooth', to: 880, toT: secs, attack: secs * 0.9, filter: { type: 'lowpass', f: 300, to: 7000, q: 3 } });
  tone(t, secs, 0.22 * k, 112.5, { type: 'sawtooth', to: 887, toT: secs, attack: secs * 0.9, filter: { type: 'lowpass', f: 300, to: 7000, q: 3 } });
  air(t, secs, 0.5 * k, { type: 'bandpass', f: 500, to: 9000, q: 1.5 }, secs * 0.95);
  for (let i = 0; i < 8 + order * 2; i++) {
    const at = t + secs * (1 - Math.pow(1 - i / (8 + order * 2), 1.6)); // pulsos que se aceleran
    clink(at, 1800 + i * 160, 0.1 + i * 0.012);
  }
  return secs;
}

/** El estallido: impacto, coro de acorde, arpegio de cristal y chispas. */
function rewardReveal(order = 0) {
  if (!ctx || isMuted()) return 0;
  const t = ctx.currentTime + 0.005;
  const k = 0.7 + order * 0.1;
  // golpe: sub que cae + crujido de ruido
  tone(t, 1.8, 0.95 * k, 90, { type: 'sine', to: 28, toT: 1.2, attack: 0.002 });
  tone(t, 0.5, 0.5 * k, 160, { type: 'triangle', to: 50, toT: 0.3, attack: 0.001 });
  air(t, 1.0, 0.9 * k, { type: 'lowpass', f: 9000, to: 250, q: 0.7 }, 0.002);
  air(t, 0.35, 0.6 * k, { type: 'highpass', f: 3000, q: 0.5 }, 0.001);
  // coro de acorde con swell (más capas cuanto más rara)
  const root = 48 + (order >= 4 ? 0 : 3);
  const layers = Math.min(R_NOTES.length, 3 + order);
  for (let n = 0; n < layers; n++) {
    const f = note(root + R_NOTES[n]);
    for (const detune of [-11, 0, 11]) {
      tone(t + 0.05, 2.6 + order * 0.35, 0.16 * k, f, {
        type: 'sawtooth', detune, attack: 0.5,
        filter: { type: 'lowpass', f: 700, to: 3800, q: 0.8 },
      });
    }
    tone(t + 0.05, 3.2, 0.1 * k, f * 2, { type: 'sine', attack: 0.4 });
  }
  // arpegio de cristal subiendo
  const arp = [72, 76, 79, 84, 88, 91, 96, 100];
  const count = 5 + order;
  for (let i = 0; i < count; i++) glass(t + 0.12 + i * 0.075, note(arp[i % arp.length]), 1.4, 0.2 * k);
  // lluvia de chispas
  crackle(t + 0.15, 14 + order * 10, 1.2 + order * 0.2, 0.4 * k, { type: 'highpass', f: 5000, q: 0.6 });
  if (order >= 3) {
    // barrido ascendente final para legendarias y míticas
    tone(t + 0.3, 1.4, 0.3, 300, { type: 'sawtooth', to: 2400, toT: 1.2, attack: 0.5, filter: { type: 'lowpass', f: 1200, to: 6000, q: 1 } });
  }
  if (order >= 5) {
    for (const f of [note(36), note(43)]) tone(t, 3.4, 0.5, f, { type: 'sine', attack: 0.01 });
  }
  return 3.5;
}

/**
 * Melodía de final de partida (~5 s). Victoria: fanfarria con metales, redoble y acorde final;
 * resto de puestos: motivo más suave y esperanzador que invita a la revancha.
 */
function endJingle(won = false, position = 2) {
  if (!ctx || isMuted()) return 0;
  const t = ctx.currentTime + 0.05;
  const brass = (at, dur, midi, vol = 0.22) => {
    const f = note(midi);
    for (const detune of [-8, 0, 8]) tone(at, dur, vol, f, { type: 'sawtooth', detune, attack: 0.02, filter: { type: 'lowpass', f: 900, to: 3200, q: 0.9 } });
    tone(at, dur, vol * 0.6, f / 2, { type: 'triangle', attack: 0.02 });
  };
  const bass = (at, dur, midi) => tone(at, dur, 0.4, note(midi - 12), { type: 'sine', attack: 0.01 });
  if (won) {
    // redoble de caja que sube
    for (let i = 0; i < 12; i++) air(t + i * 0.05, 0.05, 0.1 + i * 0.03, { type: 'bandpass', f: 3500, q: 0.8 }, 0.002);
    // C4 C4 C4 · E4 G4 · C5 (ta-ta-ta-TAAA)
    const m = [[0.6, 0.14, 60], [0.78, 0.14, 60], [0.96, 0.14, 60], [1.14, 0.3, 64], [1.5, 0.3, 67], [1.9, 1.7, 72]];
    for (const [d, dur, midi] of m) { brass(t + d, dur, midi); bass(t + d, dur, midi); }
    // acorde final grande + golpe + chispas
    const end = t + 1.9;
    for (const n of [76, 79, 84]) brass(end, 2.6, n, 0.14);
    tone(end, 1.6, 0.9, 85, { type: 'sine', to: 32, toT: 1.2, attack: 0.002 });
    air(end, 0.7, 0.6, { type: 'lowpass', f: 8000, to: 300, q: 0.7 }, 0.002);
    [84, 88, 91, 96, 100, 103, 108].forEach((m2, i) => glass(end + 0.1 + i * 0.09, note(m2), 1.5, 0.16));
    crackle(end + 0.1, 30, 1.8, 0.4, { type: 'highpass', f: 5500, q: 0.6 });
    return 4.5;
  }
  // sin victoria: motivo cálido (La menor → Do mayor) con campanas
  const mel = position <= 3 ? [69, 72, 76, 74, 72, 79] : [64, 67, 71, 69, 67, 72];
  mel.forEach((midi, i) => {
    glass(t + 0.3 + i * 0.28, note(midi + 12), 1.4, 0.22);
    tone(t + 0.3 + i * 0.28, 0.9, 0.12, note(midi), { type: 'triangle', attack: 0.02, filter: { type: 'lowpass', f: 1800, q: 0.6 } });
  });
  for (const n of [57, 60, 64]) tone(t + 0.3, 2.2, 0.1, note(n), { type: 'sine', attack: 0.4 });
  for (const n of [60, 64, 67, 72]) tone(t + 2.1, 2.6, 0.11, note(n), { type: 'sine', attack: 0.3 });
  glass(t + 2.1, note(96), 2, 0.12);
  return 4.5;
}

// ---- ruleta del desempate: tics, tensión, golpe final y entrada al mapa ----
// Todas sus voces pasan por un bus propio para poder cortarlas de golpe si el aviso se cierra.

let rouletteBus = null;

/** Crea voces dentro del bus de la ruleta. No hace nada sin contexto, en silencio o en el final de partida. */
function rouletteVoices(fn) {
  if (!ctx || isMuted() || finale) return;
  if (!rouletteBus) {
    rouletteBus = ctx.createGain();
    rouletteBus.connect(skinOut());
  }
  stripBus = rouletteBus;
  try {
    fn(ctx.currentTime + 0.005);
  } finally {
    stripBus = null;
  }
}

const roulette = {
  /** Tensión de fondo: un grave que se abre poco a poco y, desde `lastTick`, latidos que se aceleran hasta el golpe. */
  suspense: (secs, lastTick) => rouletteVoices((t) => {
    duckAmbient(secs + 2);
    for (const detune of [-10, 10]) {
      tone(t, secs, 0.2, 73.4, { type: 'sawtooth', detune, attack: secs * 0.95, filter: { type: 'lowpass', f: 160, to: 1100, q: 3 } });
    }
    tone(t + secs * 0.4, secs * 0.6, 0.07, 587, { attack: secs * 0.57, to: 622 }); // semitono que sube: no resuelve
    let at = lastTick + 0.2;
    for (let gap = 0.38; at < secs - 0.1; at += gap, gap *= 0.8) {
      tone(t + at, 0.16, 0.6, 82, { to: 44, toT: 0.12 });
      tone(t + at, 0.05, 0.12, 330, { type: 'triangle', to: 160 }); // para el altavoz del móvil, que no da graves
    }
  }),
  /** Un mapa pasa por la marca. `slow` de 0 (a toda velocidad) a 1 (casi parada): más fuerte, más grave y con brillo. */
  tick: (slow = 0) => rouletteVoices((t) => {
    const f = 1500 - 650 * slow;
    tone(t, 0.035 + 0.06 * slow, 0.2 + 0.4 * slow, f * vary(0.04), { type: 'triangle', to: f * 0.6, attack: 0.001 });
    air(t, 0.012, 0.16 + 0.22 * slow, { type: 'bandpass', f: 3400, q: 2 }, 0.001);
    if (slow > 0.55) glass(t, note(74 + Math.round((slow - 0.55) * 13)), 0.3 + slow * 0.4, 0.13 * slow);
  }),
  /** La rueda se para en el elegido: bombo, plato, acorde de metales (re mayor) y cristal que sube. */
  impact: () => rouletteVoices((t) => {
    tone(t, 1.3, 0.95, 98, { to: 30, toT: 0.9, attack: 0.002 });
    tone(t, 0.3, 0.5, 220, { type: 'triangle', to: 70, toT: 0.2, attack: 0.001 });
    air(t, 1.1, 0.55, { type: 'highpass', f: 3800, q: 0.5 }, 0.002);
    for (const midi of [50, 57, 62, 66, 69]) {
      for (const detune of [-8, 8]) {
        tone(t + 0.02, 1.5, 0.13, note(midi), { type: 'sawtooth', detune, attack: 0.02, filter: { type: 'lowpass', f: 3400, to: 700, q: 0.9 } });
      }
    }
    [74, 78, 81, 86, 90].forEach((midi, i) => glass(t + 0.1 + i * 0.07, note(midi), 1, 0.15));
  }),
  /** Zambullida en el mapa: aire y tono que suben durante `secs` y cortan justo al llenar la pantalla. */
  dive: (secs) => rouletteVoices((t) => {
    air(t, secs + 0.12, 0.6, { type: 'bandpass', f: 300, to: 6500, q: 1 }, secs);
    tone(t, secs + 0.12, 0.18, 110, { type: 'sawtooth', to: 880, toT: secs, attack: secs, filter: { type: 'lowpass', f: 400, to: 5000, q: 2 } });
  }),
  /** Se abre el mapa: golpe hondo, acorde en alto y chispas. */
  arrive: () => rouletteVoices((t) => {
    tone(t, 0.9, 0.8, 74, { to: 33, toT: 0.6, attack: 0.003 });
    air(t, 0.8, 0.35, { type: 'lowpass', f: 5000, to: 300 }, 0.01);
    [74, 81, 86].forEach((midi, i) => glass(t + i * 0.05, note(midi), 1.5, 0.16));
    crackle(t + 0.05, 12, 0.7, 0.18, { type: 'highpass', f: 5500, q: 0.6 });
  }),
  /** Corta todo lo que suene de la ruleta. */
  stop: () => {
    if (!rouletteBus) return;
    const bus = rouletteBus;
    rouletteBus = null;
    bus.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
    setTimeout(() => bus.disconnect(), 300);
  },
};

export const sfx = {
  hit: (power) => play('putt', { vol: 0.35 + power * 0.65, rate: vary() * (0.94 + power * 0.12) }),
  wall: (strength) => (sfxSource('wall') === 'operacion'
    ? play('wall', { vol: Math.min(0.9, 0.45 + strength / 16), wet: false }) // «pi»: tono fijo y audible hasta en un roce
    : play('wall', { vol: Math.min(1, 0.15 + strength / 9), rate: vary(0.1) })),
  bumper: () => {
    if (sfxSource('bumperCoil') === 'global') return play('bumper', { vol: 0.7, rate: vary(0.08) });
    // recreativa: solenoide fijo y campana que sube por la escala en los golpes seguidos
    play('bumperCoil', { vol: 0.8, rate: vary(0.06), wet: false });
    play('bumper', { vol: 0.7, rate: bumperRun.hit(ctx?.currentTime ?? 0) });
  },
  cup: () => play('cup', { vol: 0.9 }),
  sand: () => play('sand', { vol: 0.8, rate: vary(0.1) }),
  boost: () => play('boost', { vol: 0.7 }),
  /** Acelerador de pista: en La Plaza de Las Ventas es un capote (paño y «¡olé!»); en los demás hoyos, el de siempre. */
  cape: () => (sfxSource('capote') === 'global' ? sfx.boost() : play('capote', { vol: 0.8, rate: vary(0.05) })),
  lava: () => play('lava', { vol: 0.8, rate: vary(0.08) }),
  fall: () => (sfxSource('fall') === 'operacion' ? playFlatline() : play('fall', { vol: 0.8 })),
  cutFlatline,
  tick: () => play('tick', { vol: 0.5, rate: vary(0.1), wet: false }),
  portal: () => play('portal', { vol: 0.8 }),
  lip: () => play('lip', { vol: 0.8, rate: vary(0.08) }),
  full: () => play('full', { vol: 0.6, wet: false }),
  tap: () => play('tap', { vol: 0.6, wet: false }),
  coins: () => play('coins', { vol: 0.8 }),
  rivalCup: (pan) => play('rivalCup', { vol: 0.5, pan }),
  /** Un tentáculo del kraken contra la cubierta. near: 0 (lejos, no suena) .. 1 (al lado de la bola). */
  tentacle: (near, pan = 0) => { if (near > 0.03) play('tentaculo', { vol: 0.95 * near, rate: vary(0.1) * (0.92 + 0.08 * near), pan }); },
  /** Efecto de un obstáculo (La Fortaleza: audio/fortalezaObstaculos.js; el asterisco de La Gran Operación), con su volumen ya calculado por distancia. */
  obstacle: playObstacle,
  /** Choque contra algo que no es muro ('hierro', 'nada', 'aterriza'); si el conjunto no lo tiene, suena el muro. */
  clash: (name, strength) => (sfxSource(name) === 'global' ? sfx.wall(strength) : play(name, { vol: Math.min(1, 0.15 + strength / 9), rate: vary(0.1) })),
  /** Caída al agua: 'mar' o 'chapuzon' si el conjunto los tiene; si no, la caída de siempre. */
  splash: (name) => (sfxSource(name) === 'global' ? sfx.fall() : play(name, { vol: 0.85, rate: vary(0.08) })),
  rivalHit: (dist, pan) => play('putt', { vol: Math.max(0.05, 0.25 - dist * 0.02), rate: vary(0.1), pan }),
  skin: playSkin,
  roulette,
  reward: {
    hold: holdCharge,
    riser: rewardRiser,
    reveal: rewardReveal,
    tick: rewardTick,
  },
  endJingle: (won, position) => {
    const d = endJingle(won, position);
    if (d) duckAmbient(d);
    return d;
  },
};

/** Rodar de la bola: ruido grave cuyo volumen sigue a la velocidad. */
export function setRolling(speed, onSand) {
  if (!ctx || finale) return;
  if (!roll) {
    const n = SR * 2;
    const b = ctx.createBuffer(1, n, SR);
    const d = b.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      lp += 0.04 * (Math.random() * 2 - 1 - lp);
      d[i] = lp * 3;
    }
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 500;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(sfxBus);
    src.start();
    roll = { g, f };
  }
  const target = Math.min(0.35, speed * 0.04);
  roll.g.gain.setTargetAtTime(target, ctx.currentTime, 0.05);
  roll.f.frequency.setTargetAtTime(onSand ? 1400 : 300 + speed * 60, ctx.currentTime, 0.05);
}

let charge = null;
/** Tono que sube mientras cargas el golpe (0 = apagado). */
export function setCharge(power) {
  if (!ctx || finale) return;
  if (!charge) {
    // tono suave: senos (fundamental y octava) por un filtro paso bajo, sin
    // los armónicos ásperos de la triangular; agudo justo para oírse en el
    // altavoz del móvil, que no reproduce graves
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1400;
    f.Q.value = 0.4;
    const g = ctx.createGain();
    g.gain.value = 0;
    const o = ctx.createOscillator();
    o.type = 'sine';
    const o5 = ctx.createOscillator();
    o5.type = 'sine';
    const g5 = ctx.createGain();
    g5.gain.value = 0.18;
    o.connect(f);
    o5.connect(g5).connect(f);
    f.connect(g).connect(sfxBus);
    o.start();
    o5.start();
    charge = { o, o5, f, g, last: 0 };
  }
  const t = ctx.currentTime;
  const moving = Math.abs(power - charge.last) > 0.004;
  charge.last = power;
  const pitch = 330 + power * 330;
  charge.o.frequency.setTargetAtTime(pitch, t, 0.06);
  charge.o5.frequency.setTargetAtTime(pitch * 2, t, 0.06);
  charge.f.frequency.setTargetAtTime(1200 + power * 800, t, 0.08);
  if (power <= 0.02) {
    charge.g.gain.cancelScheduledValues(t);
    charge.g.gain.setTargetAtTime(0, t, 0.05);
  } else if (moving) {
    // suena mientras cambias la potencia y baja a la mitad si te quedas quieto apuntando
    const level = 0.035 + power * 0.03;
    charge.g.gain.cancelScheduledValues(t);
    charge.g.gain.setTargetAtTime(level, t, 0.05);
    charge.g.gain.setTargetAtTime(level * 0.5, t + 0.4, 0.6);
  }
}

// ---- ambiente con archivo opcional: /audio/ambient/<tipo>.ogg (si no existe, se sintetiza) ----
const ambientFiles = {}; // tipo -> Promise<AudioBuffer|null>
let ambientSeq = 0; // se incrementa en cada setAmbient/stopAmbient: descarta cargas tardías

function loadAmbientFile(kind) {
  if (!ambientFiles[kind]) {
    ambientFiles[kind] = fetch(`/audio/ambient/${kind}.ogg`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('sin pista'))))
      .then((a) => ctx.decodeAudioData(a))
      .catch(() => null);
  }
  return ambientFiles[kind];
}

/** Baja el ambiente ~40 % durante `secs` segundos y lo recupera (hinchada, jingle final). */
function duckAmbient(secs) {
  if (!ctx || !ambient?.duck) return;
  const p = ambient.duck.gain;
  const t = ctx.currentTime;
  p.cancelScheduledValues(t);
  p.setTargetAtTime(0.6, t, 0.1);
  p.setTargetAtTime(1, t + Math.max(0.2, secs), 0.4);
}

/** Dónde está la bola para el ambiente del hoyo: { interior, agua }, 0..1. Se llama en cada fotograma; en los demás ambientes no hace nada. */
export function setAmbientPlace(place) {
  if (ctx) ambient?.place?.(place);
}

/** Sonido ambiente según el hoyo: pájaros, olas, viento, grillos, grada de estadio, sala de casino, bosque rúnico o sala recreativa. */
export function setAmbient(kind) {
  stopAmbient();
  const seq = ++ambientSeq;
  muffled = kind === 'space';
  applyMuffle();
  if (!ctx || !kind || finale) return;
  const g = ctx.createGain();
  g.gain.value = 0;
  g.gain.setTargetAtTime(AMBIENT * ambientVolume, ctx.currentTime, 1);
  const duck = ctx.createGain();
  g.connect(duck).connect(master);
  const amb = { g, duck, src: null, timers: [], lfos: [], file: null };
  ambient = amb;
  loadAmbientFile(kind).then((buf) => {
    if (seq !== ambientSeq || ambient !== amb || !ctx || finale) return; // otra llamada o stopAmbient mientras cargaba
    if (buf) {
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.connect(g);
      s.start();
      amb.file = s;
    } else {
      if (kind === 'stadium') playChants(amb, g, seq);
      else synthAmbient(kind, g, amb);
    }
  });
}

// Cánticos de la grada: public/audio/ambient/chants/01..12.ogg (grabaciones propias), uno detrás de otro.
// El orden es aleatorio una vez por sesión y se repite igual cuando se acaban los doce.
const CHANT_COUNT = 12;
let chantBufs = null; // Promise<AudioBuffer[]|null>
let chantOrder = null; // permutación aleatoria, fija en la sesión
function loadChants() {
  if (!chantBufs) {
    chantBufs = Promise.all(
      Array.from({ length: CHANT_COUNT }, (_, i) =>
        fetch(`/audio/ambient/chants/${String(i + 1).padStart(2, '0')}.ogg`)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('sin cántico'))))
          .then((a) => ctx.decodeAudioData(a)),
      ),
    ).catch(() => null);
  }
  return chantBufs;
}
function shuffledOrder(n) {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function playChants(amb, g, seq) {
  loadChants().then((bufs) => {
    if (seq !== ambientSeq || ambient !== amb || !ctx || finale) return;
    if (!bufs) return synthAmbient('stadium', g, amb); // sin archivos: síntesis de siempre
    if (!chantOrder) chantOrder = shuffledOrder(bufs.length);
    const loud = ctx.createGain();
    loud.gain.value = CHANTS;
    loud.connect(g);
    let pos = 0;
    const next = () => {
      if (ambient !== amb || !ctx) return; // parado o cambiado de sitio
      const s = ctx.createBufferSource();
      s.buffer = bufs[chantOrder[pos]];
      pos = (pos + 1) % chantOrder.length; // al acabar el último vuelve al primero, mismo orden
      s.connect(loud);
      s.onended = next;
      s.start();
      amb.file = s;
    };
    next();
  });
}

// Sin fondos continuos (ruido de viento, olas, agua o zumbidos): sonaban como un siseo sin fin en casi todos los mapas y el
// usuario los quitó. Solo sonidos sueltos; viento y espacio se quedan en silencio. La grada es la excepción: solo
// se sintetiza si faltan sus cánticos.
function synthAmbient(kind, g, amb) {
  const timers = amb.timers;
  const chirp = () => {
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), e = ctx.createGain();
    const base = 2800 + Math.random() * 1600;
    const notes = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < notes; i++) {
      o.frequency.setValueAtTime(base, t + i * 0.09);
      o.frequency.exponentialRampToValueAtTime(base * 1.35, t + i * 0.09 + 0.06);
      e.gain.setValueAtTime(0, t + i * 0.09);
      e.gain.linearRampToValueAtTime(0.25, t + i * 0.09 + 0.01);
      e.gain.linearRampToValueAtTime(0, t + i * 0.09 + 0.07);
    }
    o.connect(e).connect(g);
    o.start(t);
    o.stop(t + notes * 0.09 + 0.1);
  };
  let src = null;
  const lfos = amb.lfos;
  if (kind === 'stadium') {
    // grada: murmullo de multitud = ruido filtrado por tres formantes (como una vocal) en paralelo, con oleadas
    // lentas e irregulares en el volumen y gritos sueltos (ruido con barrido de filtro y ataque suave).
    // Parámetros en CROWD (arriba del archivo). Sintetizado A CIEGAS: no se ha escuchado.
    const lfo = (rate, depth, param) => {
      const o = ctx.createOscillator(), a = ctx.createGain();
      o.frequency.value = rate;
      a.gain.value = depth;
      o.connect(a).connect(param);
      o.start();
      lfos.push(o);
    };
    const n = SR * 8;
    const b = ctx.createBuffer(1, n, SR);
    const d = b.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      lp += CROWD.color * (Math.random() * 2 - 1 - lp);
      d[i] = lp * 2;
    }
    src = ctx.createBufferSource();
    src.buffer = b;
    src.loop = true;
    const bed = ctx.createGain();
    bed.gain.value = CROWD.level;
    bed.connect(g);
    CROWD.formants.forEach(([freq, q, amp], k) => {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq;
      f.Q.value = q;
      const fg = ctx.createGain();
      fg.gain.value = amp;
      src.connect(f).connect(fg).connect(bed);
      if (k === 0) lfo(CROWD.wobbleRate, CROWD.wobbleHz, f.frequency); // la "vocal" se desplaza un poco
    });
    src.start();
    lfo(CROWD.swellRate, CROWD.swell, bed.gain); // oleada lenta
    lfo(CROWD.swellRate * 0.37, CROWD.swell * 0.4, bed.gain); // y otra más irregular encima
    const shout = () => {
      if (!ctx) return;
      const t = ctx.currentTime;
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.loop = true;
      s.playbackRate.value = 0.8 + Math.random() * 0.5;
      const sf = ctx.createBiquadFilter();
      sf.type = 'bandpass';
      sf.Q.value = 3;
      const top = CROWD.shoutPitch * (0.9 + Math.random() * 0.25);
      sf.frequency.setValueAtTime(top * 0.6, t);
      sf.frequency.linearRampToValueAtTime(top, t + 0.25);
      sf.frequency.linearRampToValueAtTime(top * 0.75, t + CROWD.shoutLen);
      const e = ctx.createGain();
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(CROWD.shoutGain, t + 0.25);
      e.gain.setValueAtTime(CROWD.shoutGain, t + CROWD.shoutLen - 0.4);
      e.gain.linearRampToValueAtTime(0, t + CROWD.shoutLen);
      s.connect(sf).connect(e).connect(g);
      s.start(t, Math.random() * 6);
      s.stop(t + CROWD.shoutLen + 0.05);
      const [lo, hi] = CROWD.shoutEvery;
      timers.push(setTimeout(shout, lo + Math.random() * (hi - lo)));
    };
    timers.push(setTimeout(shout, 3000));
  } else if (kind === 'casino') {
    // sala de casino: de vez en cuando, lejos, el tintineo de una máquina (campanitas que suben) y el clac de unas fichas
    // en la mesa
    const n = SR * 8;
    const b = ctx.createBuffer(1, n, SR);
    const d = b.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      lp += 0.18 * (Math.random() * 2 - 1 - lp);
      d[i] = lp * 1.8;
    }
    // máquina lejana: 4-7 campanitas en escala mayor, amortiguadas (paso bajo) y con su eco corto
    const far = ctx.createBiquadFilter();
    far.type = 'lowpass';
    far.frequency.value = 2600;
    far.connect(g);
    const chime = () => {
      if (!ctx) return;
      const t = ctx.currentTime;
      const base = 880 * Math.pow(2, Math.floor(Math.random() * 3) / 12);
      const steps = [0, 4, 7, 12, 16, 19, 24];
      const notes = 4 + Math.floor(Math.random() * 4);
      for (let i = 0; i < notes; i++) {
        const o = ctx.createOscillator(), e = ctx.createGain();
        o.type = 'triangle';
        o.frequency.value = base * Math.pow(2, steps[i % steps.length] / 12);
        const at = t + i * 0.085;
        e.gain.setValueAtTime(0, at);
        e.gain.linearRampToValueAtTime(0.05, at + 0.005);
        e.gain.exponentialRampToValueAtTime(0.0008, at + 0.45);
        o.connect(e).connect(far);
        o.start(at);
        o.stop(at + 0.5);
      }
      timers.push(setTimeout(chime, 6000 + Math.random() * 9000));
    };
    timers.push(setTimeout(chime, 2500));
    // fichas: dos o tres clacs secos (ruido corto paso banda agudo) muy seguidos
    const clack = () => {
      if (!ctx) return;
      const t = ctx.currentTime;
      const hits = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < hits; i++) {
        const s = ctx.createBufferSource();
        s.buffer = b;
        const cf = ctx.createBiquadFilter();
        cf.type = 'bandpass';
        cf.frequency.value = 2800 + Math.random() * 1400;
        cf.Q.value = 4;
        const e = ctx.createGain();
        const at = t + i * (0.05 + Math.random() * 0.04);
        e.gain.setValueAtTime(0, at);
        e.gain.linearRampToValueAtTime(0.5, at + 0.002);
        e.gain.exponentialRampToValueAtTime(0.001, at + 0.04);
        s.connect(cf).connect(e).connect(g);
        s.start(at, Math.random() * 6);
        s.stop(at + 0.05);
      }
      timers.push(setTimeout(clack, 3000 + Math.random() * 6000));
    };
    timers.push(setTimeout(clack, 1500));
  } else if (kind === 'runas') {
    // bosque nocturno de ruinas: gotas sueltas y, muy tenue, la campanilla de las runas
    /** Nota suelta que se apaga; `to` desliza el tono (la gota). */
    const ping = (t, f, vol, dur, to) => {
      const o = ctx.createOscillator(), e = ctx.createGain();
      o.frequency.setValueAtTime(f, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.6);
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(vol, t + 0.006);
      e.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      o.connect(e).connect(g);
      o.start(t);
      o.stop(t + dur + 0.05);
    };
    const drip = () => {
      if (!ctx) return;
      const t = ctx.currentTime, f = 700 + Math.random() * 500;
      ping(t, f, 0.12, 0.14, f * 1.8);
      if (Math.random() < 0.4) ping(t + 0.22, f * 1.15, 0.06, 0.12, f * 2);
      timers.push(setTimeout(drip, 2500 + Math.random() * 5000));
    };
    timers.push(setTimeout(drip, 1500));
    const chime = () => {
      if (!ctx) return;
      const t = ctx.currentTime, f = [880, 987.8, 1318.5][Math.floor(Math.random() * 3)];
      ping(t, f, 0.03, 2.4);
      ping(t + 0.35, f * 1.5, 0.018, 2);
      timers.push(setTimeout(chime, 9000 + Math.random() * 11000));
    };
    timers.push(setTimeout(chime, 4000));
  } else if (kind === 'mansion') {
    // mansión de noche: un búho lejos, una madera que cruje y, muy de vez en cuando, una campana al fondo. Entre medias, silencio
    // lo lejano pasa por un paso bajo
    const far = ctx.createBiquadFilter();
    far.type = 'lowpass';
    far.frequency.value = 900;
    far.connect(g);
    /** Nota que entra en `rise` s y se apaga en `dur`; `to` desliza el tono. */
    const tone = (t, f, vol, rise, dur, out, { to = f, type = 'sine' } = {}) => {
      const o = ctx.createOscillator(), e = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(to, t + dur);
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(vol, t + rise);
      e.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      o.connect(e).connect(out);
      o.start(t);
      o.stop(t + dur + 0.05);
    };
    // «uh, uh-uuuh»: dos notas cortas y una larga que cae
    const owl = () => {
      if (!ctx) return;
      const t = ctx.currentTime, f = 330 + Math.random() * 50, vol = 0.07 + Math.random() * 0.04;
      tone(t, f, vol * 0.7, 0.05, 0.22, far);
      tone(t + 0.42, f, vol * 0.7, 0.04, 0.18, far);
      tone(t + 0.62, f * 1.04, vol, 0.09, 0.75, far, { to: f * 0.9 });
      timers.push(setTimeout(owl, 13000 + Math.random() * 15000));
    };
    timers.push(setTimeout(owl, 3000));
    // crujido: golpecitos secos que se van juntando, como una tabla que cede
    const creak = () => {
      if (!ctx) return;
      const wood = ctx.createBiquadFilter();
      wood.type = 'bandpass';
      wood.frequency.value = 480 + Math.random() * 320;
      wood.Q.value = 5;
      wood.connect(g);
      const n = 9 + Math.floor(Math.random() * 7);
      let t = ctx.currentTime;
      for (let i = 0; i < n; i++) {
        tone(t, 130 + 6 * i, 0.09 * Math.sin((Math.PI * (i + 1)) / (n + 1)), 0.003, 0.045, wood, { type: 'sawtooth' });
        t += 0.075 - 0.045 * (i / n) + Math.random() * 0.012;
      }
      timers.push(setTimeout(creak, 11000 + Math.random() * 16000));
    };
    timers.push(setTimeout(creak, 8000));
    // campana: parciales de bronce, cada uno con su apagado
    const bell = () => {
      if (!ctx) return;
      const t = ctx.currentTime;
      for (const [k, vol, dur] of [[0.5, 0.03, 5], [1, 0.045, 4], [1.19, 0.022, 3], [1.5, 0.014, 2.2], [2, 0.018, 1.8]]) tone(t, 196 * k, vol, 0.012, dur, far);
      timers.push(setTimeout(bell, 38000 + Math.random() * 30000));
    };
    timers.push(setTimeout(bell, 16000));
  } else if (kind === 'arcade') {
    // sala recreativa lejana: de vez en cuando, unas notas de una máquina al fondo
    // al fondo de la sala: todo pasa por un paso bajo
    const far = ctx.createBiquadFilter();
    far.type = 'lowpass';
    far.frequency.value = 1500;
    far.connect(g);
    const scale = [57, 60, 62, 64, 67, 69, 72, 74, 76]; // la menor pentatónica: no choca con la música
    const blips = () => {
      if (!ctx) return;
      const t = ctx.currentTime;
      const dir = Math.random() < 0.5 ? 1 : -1;
      const count = 2 + Math.floor(Math.random() * 4);
      let k = 2 + Math.floor(Math.random() * 5);
      const pace = 0.08 + Math.random() * 0.06;
      const vol = 0.03 + Math.random() * 0.04;
      for (let i = 0; i < count; i++, k += dir) {
        const at = t + i * pace;
        const o = ctx.createOscillator(), e = ctx.createGain();
        o.type = 'square';
        o.frequency.value = note(scale[Math.max(0, Math.min(scale.length - 1, k))]);
        e.gain.setValueAtTime(0, at);
        e.gain.linearRampToValueAtTime(vol, at + 0.006);
        e.gain.linearRampToValueAtTime(0, at + pace * 0.9);
        o.connect(e).connect(far);
        o.start(at);
        o.stop(at + pace);
      }
      timers.push(setTimeout(blips, 3500 + Math.random() * 7000));
    };
    timers.push(setTimeout(blips, 2000));
  } else if (kind === 'birds') {
    const loop = () => {
      chirp();
      timers.push(setTimeout(loop, 1800 + Math.random() * 4000));
    };
    timers.push(setTimeout(loop, 800));
  } else if (kind === 'barco') {
    // cubierta de barco: madera que cruje, alguna gaviota y, de vez en cuando, el kraken al fondo
    /** Nota que entra en `rise` s y se apaga en `dur`, deslizando de f a `to`. */
    const groan = (t, f, to, vol, rise, dur, type) => {
      const o = ctx.createOscillator(), e = ctx.createGain(), low = ctx.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.value = 700;
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(to, t + dur);
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(vol, t + rise);
      e.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      o.connect(low).connect(e).connect(g);
      o.start(t);
      o.stop(t + dur + 0.05);
    };
    const every = (first, min, extra, play) => {
      const loop = () => {
        if (!ctx) return;
        play(ctx.currentTime);
        timers.push(setTimeout(loop, min + Math.random() * extra));
      };
      timers.push(setTimeout(loop, first));
    };
    every(1800, 4000, 6000, (t) => groan(t, 90 + Math.random() * 40, 130 + Math.random() * 60, 0.05, 0.12, 0.7, 'sawtooth'));
    every(3500, 7000, 9000, () => chirp());
    every(9000, 18000, 16000, (t) => {
      groan(t, 62, 38, 0.16, 0.7, 3.2, 'sine');
      groan(t + 0.1, 93, 55, 0.06, 0.8, 2.8, 'triangle');
    });
  } else if (kind === 'fortaleza') {
    Object.assign(amb, createFortalezaAmbient(ctx, g, timers)); // place (setAmbientPlace) y stop
  } else if (kind === 'ventas') {
    Object.assign(amb, createVentasAmbient(ctx, g, timers)); // igual
  } else if (kind === 'operacion') {
    Object.assign(amb, createOperacionAmbient(ctx, g, timers)); // stop
  } else if (kind === 'tumba') {
    Object.assign(amb, createTumbaAmbient(ctx, g, timers)); // stop
  } else if (kind === 'waves') {
    // playa: gaviotas sueltas
    const loop = () => {
      chirp();
      timers.push(setTimeout(loop, 5000 + Math.random() * 6000));
    };
    timers.push(setTimeout(loop, 3000));
  }
  if (kind === 'crickets') {
    const loop = () => {
      if (!ctx) return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator(), e = ctx.createGain();
      o.frequency.value = 4300 + Math.random() * 300;
      for (let i = 0; i < 6; i++) {
        e.gain.setValueAtTime(0, t + i * 0.05);
        e.gain.linearRampToValueAtTime(0.06, t + i * 0.05 + 0.01);
        e.gain.linearRampToValueAtTime(0, t + i * 0.05 + 0.035);
      }
      o.connect(e).connect(g);
      o.start(t);
      o.stop(t + 0.35);
      timers.push(setTimeout(loop, 700 + Math.random() * 1500));
    };
    timers.push(setTimeout(loop, 500));
  }
  amb.src = src;
}

/** Rugido corto de la grada (~2 s): ruido que sube y baja con un barrido de filtro. Respeta silencio y volumen. */
let cheerFile; // Promise<AudioBuffer|null> de /audio/sfx/crowd-cheer.ogg

export function crowdCheer() {
  if (!ctx || !master || muted || finale) return;
  if (cheerFile === undefined) {
    cheerFile = fetch('/audio/sfx/crowd-cheer.ogg')
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('sin sfx'))))
      .then((a) => ctx.decodeAudioData(a))
      .catch(() => null);
  }
  cheerFile.then((buf) => {
    if (!ctx || !master || muted || finale) return;
    if (!buf) return synthCheer();
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.connect(sfxBus);
    s.start();
    duckAmbient(buf.duration);
  });
}

function synthCheer() {
  duckAmbient(2.4);
  const t = ctx.currentTime;
  const n = Math.floor(SR * 2.4);
  const b = ctx.createBuffer(1, n, SR);
  const d = b.getChannelData(0);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    lp += 0.3 * (Math.random() * 2 - 1 - lp);
    d[i] = lp * 1.8;
  }
  const s = ctx.createBufferSource();
  s.buffer = b;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 0.8;
  f.frequency.setValueAtTime(500, t);
  f.frequency.exponentialRampToValueAtTime(1500, t + 0.5);
  f.frequency.exponentialRampToValueAtTime(700, t + 2.2);
  const e = ctx.createGain();
  e.gain.setValueAtTime(0, t);
  e.gain.linearRampToValueAtTime(0.55, t + 0.35);
  e.gain.setTargetAtTime(0, t + 0.9, 0.45);
  s.connect(f).connect(e).connect(sfxBus);
  s.start(t);
  s.stop(t + 2.4);
}

export function stopAmbient() {
  ambientSeq++;
  if (!ambient) return;
  ambient.timers.forEach(clearTimeout);
  try {
    ambient.src?.stop();
  } catch {}
  try {
    ambient.file?.stop();
  } catch {}
  for (const o of ambient.lfos ?? []) {
    try {
      o.stop();
    } catch {}
  }
  ambient.stop?.();
  ambient.g.disconnect();
  ambient.duck?.disconnect();
  ambient = null;
}

export function stopRolling() {
  if (roll && ctx) roll.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
}

/**
 * Fin de un hoyo (embocar, tiempo o tope de golpes): se apaga lo que suena sin parar, también la música. Los efectos
 * sueltos siguen (hoyo, resultado). Lo vuelve a encender el hoyo siguiente: setMusic al abrir su pantalla y el ambiente
 * con el primer toque.
 */
export function endHoleAudio() {
  stopMusic();
  stopAmbient();
  stopRolling();
  setCharge(0);
}

/** Fin de partida: corta lo que sigue sonando y no deja entrar nada más salvo endJingle. */
export function enterFinale() {
  holdCharge(null);
  cutFlatline();
  stopAmbient();
  stopRolling();
  if (charge && ctx) {
    charge.g.gain.cancelScheduledValues(ctx.currentTime);
    charge.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
  }
  finale = true;
}

/** Vuelve al sonido normal (nueva partida o lobby). */
export function leaveFinale() {
  finale = false;
}
