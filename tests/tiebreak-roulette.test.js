import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { installMiniDom } from './helpers/miniDom.js';
import { TIEBREAK_POOL } from '../src/game/courses.js';

// La ruleta entera (tics, golpe, telón) con reloj falso: qué suena, cuándo, y que se recoge al cerrarse.
register('./helpers/cssStubLoader.mjs', import.meta.url);
let reduced = false;
const { body, win } = installMiniDom({ matchMedia: () => ({ matches: reduced }) });
Object.assign(win, { innerWidth: 1600, innerHeight: 900 });
const { showTiebreakRoulette } = await import('../src/ui/tiebreakRoulette.js');
const { photoFrom } = await import('../src/ui/tiebreakCurtain.js');
const audio = await import('../src/game/audio.js');
const { COURSES } = await import('../src/game/courses.js');

const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

/** Reloj falso a 60 fotogramas por segundo y registro de los sonidos de la ruleta. */
function stage(t) {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let now = 0;
  let frames = new Map();
  let id = 0;
  mock.method(performance, 'now', () => now);
  globalThis.requestAnimationFrame = (fn) => { frames.set(++id, fn); return id; };
  globalThis.cancelAnimationFrame = (n) => frames.delete(n);
  const log = [];
  for (const k of Object.keys(audio.sfx.roulette)) mock.method(audio.sfx.roulette, k, () => log.push([k, now]));
  t.after(() => { mock.timers.reset(); mock.restoreAll(); body.innerHTML = ''; reduced = false; });
  return {
    log,
    names: () => log.map(([k]) => k),
    pending: () => frames.size,
    async run(ms) {
      for (const to = now + ms; now < to;) {
        now += 16;
        const due = frames;
        frames = new Map();
        for (const fn of due.values()) fn(now);
        mock.timers.tick(16);
        await flush();
      }
    },
  };
}

function spin() {
  const { el, done } = showTiebreakRoulette({ courses: TIEBREAK_POOL, winner: TIEBREAK_POOL[4] });
  const out = { el, result: undefined };
  done.then((r) => { out.result = r; });
  body.append(el);
  return out;
}

test('suena con cada pasada, golpea al parar y entrega el telón ya puesto', async (t) => {
  const s = stage(t);
  const r = spin();
  await s.run(4700);
  const ticks = s.log.filter(([k]) => k === 'tick').map(([, at]) => at);
  assert.equal(s.names()[0], 'suspense');
  assert.ok(ticks.length > 20, `${ticks.length} tics`);
  assert.ok(ticks.at(-1) - ticks.at(-2) > 8 * (ticks[2] - ticks[1]), 'se espacian al frenar');
  assert.ok(!r.el.classList.contains('is-done'));
  await s.run(200);
  assert.equal(s.names().at(-1), 'impact');
  assert.ok(r.el.querySelector('.is-winner').textContent.includes(COURSES[4].name));
  assert.equal(r.result, undefined);
  await s.run(1850);
  assert.equal(s.names().at(-1), 'dive');
  assert.ok(r.result.el.isConnected, 'el telón tapa la pantalla al terminar');
  assert.ok(r.el.isConnected, 'el aviso lo quita quien llama');
  assert.equal(s.pending(), 0, 'sin fotogramas pendientes');
});

test('el telón aguanta hasta que la partida está lista y luego se quita solo', async (t) => {
  const s = stage(t);
  const r = spin();
  await s.run(6700);
  r.el.remove();
  let ready;
  r.result.open(new Promise((ok) => (ready = ok)));
  await s.run(3000);
  assert.ok(!r.result.el.classList.contains('is-open'));
  ready();
  await s.run(64);
  assert.ok(r.result.el.classList.contains('is-open'));
  assert.equal(s.names().at(-1), 'arrive');
  await s.run(1000);
  assert.ok(!r.result.el.isConnected);
});

test('el telón nunca se queda puesto: tope de espera, fallo de carga o salida de la partida', async (t) => {
  const s = stage(t);
  for (const [ready, alive, arrives] of [
    [new Promise(() => {}), () => true, 1],
    [Promise.reject(new Error('sin motor')), () => true, 1],
    [new Promise(() => {}), () => false, 0],
  ]) {
    const r = spin();
    await s.run(6700);
    r.el.remove();
    s.log.length = 0;
    r.result.open(ready, alive);
    await s.run(9500);
    assert.ok(!r.result.el.isConnected);
    assert.equal(s.names().filter((k) => k === 'arrive').length, arrives);
  }
});

test('un telón que nadie abre también se quita', async (t) => {
  const s = stage(t);
  const r = spin();
  await s.run(6700);
  assert.ok(r.result.el.isConnected);
  await s.run(9000);
  assert.ok(!r.result.el.isConnected);
});

test('si el aviso se cierra a medias, calla, quita el telón y termina con null', async (t) => {
  const s = stage(t);
  for (const at of [1000, 5200, 6200]) { // girando, en el golpe y en la zambullida
    const r = spin();
    await s.run(at);
    r.el.remove();
    s.log.length = 0;
    await s.run(3000);
    assert.equal(r.result, null, `a los ${at} ms`);
    assert.deepEqual(s.names(), ['stop']);
    assert.equal(body.querySelector('.tb-curtain'), null);
    assert.equal(s.pending(), 0);
  }
});

test('con movimiento reducido no hay giro ni tics, pero sí el golpe final', async (t) => {
  const s = stage(t);
  reduced = true;
  const r = spin();
  await s.run(1900);
  assert.deepEqual(s.names(), ['impact']);
  assert.ok(r.result.el.isConnected);
});

test('la foto arranca justo encima de la de la tarjeta y acaba llenando la pantalla', () => {
  for (const [vw, vh] of [[1600, 900], [390, 844], [2560, 1080]]) {
    const rect = { left: 100, top: 300, width: 240, height: 180 };
    const p = photoFrom(rect, vw, vh);
    assert.ok(p.width >= vw - 1e-6 && p.height >= vh - 1e-6, 'cubre la pantalla');
    // tamaño visible tras escalar y recortar = la tarjeta
    assert.ok(Math.abs(p.width * p.scale * (1 - (2 * p.cropX) / 100) - rect.width) < 1e-6);
    assert.ok(Math.abs(p.height * p.scale * (1 - (2 * p.cropY) / 100) - rect.height) < 1e-6);
    assert.ok(Math.abs(vw / 2 + p.x - 220) < 1e-6 && Math.abs(vh / 2 + p.y - 390) < 1e-6, 'mismo centro');
  }
});

test('los sonidos: voces con sonido activado, ninguna en silencio ni en el final de partida', () => {
  let started = 0;
  const param = () => new Proxy({ value: 0 }, {
    get: (o, k) => (k === 'value' ? o.value : (v, at) => {
      assert.ok(Number.isFinite(v) && (at === undefined || Number.isFinite(at)), `${String(k)}(${v}, ${at})`);
      if (k === 'exponentialRampToValueAtTime') assert.ok(v > 0);
    }),
  });
  const node = () => ({
    gain: param(), frequency: param(), Q: param(), detune: param(), playbackRate: param(), threshold: param(), knee: param(),
    ratio: param(), attack: param(), release: param(), connect: (to) => to, disconnect() {}, stop() {}, start() { started++; },
  });
  class FakeContext {
    constructor() { Object.assign(this, { currentTime: 1, state: 'running', destination: {} }); }
    createBuffer(c, n) { const d = new Float32Array(n); return { getChannelData: () => d, copyToChannel() {} }; }
    resume() { return Promise.resolve(); }
  }
  for (const k of ['Gain', 'Oscillator', 'BufferSource', 'BiquadFilter', 'DynamicsCompressor', 'Convolver']) FakeContext.prototype[`create${k}`] = node;
  win.AudioContext = FakeContext;
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => Promise.reject(new Error('sin red'));
  try {
    audio.unlockAudio();
    assert.equal(audio.audioStatus().ctx, 'running');
    const calls = [['suspense', 4.8, 3.56], ['tick', 0], ['tick', 1], ['impact'], ['dive', 0.75], ['arrive']];
    const count = () => calls.map(([k, ...a]) => { const n = started; audio.sfx.roulette[k](...a); return started - n; });
    assert.ok(count().every((n) => n > 0));
    audio.setMuted(true);
    assert.ok(count().every((n) => n === 0), 'en silencio');
    audio.setMuted(false);
    audio.enterFinale();
    assert.ok(count().every((n) => n === 0), 'en el final');
    audio.leaveFinale();
    audio.sfx.roulette.stop();
    audio.sfx.roulette.stop(); // dos veces no falla
  } finally {
    globalThis.fetch = realFetch;
    audio.setMuted(false);
  }
});
