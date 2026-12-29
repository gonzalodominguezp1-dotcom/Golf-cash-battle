import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { progressOf, startMapLoad } from '../src/game/mapLoad.js';
import { createGamePreloader } from '../src/game/gamePreloader.js';
import { MAP_LOAD_MS } from '../src/game/loadingFlags.js';
import { COURSES } from '../src/game/courses.js';
import { RACE_TRACKS } from '../src/game/race/raceTracks.js';
import { staticCoursePreview } from '../src/game/render/coursePreviewStatic.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const flush = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

// Reloj y temporizadores a mano: nada avanza si el test no lo mueve.
function clock() {
  let t = 0, id = 0;
  const jobs = new Map();
  const add = (fn, ms, every) => { jobs.set(++id, { fn, at: t + ms, every }); return id; };
  return {
    now: () => t,
    pending: () => jobs.size,
    timers: { setTimeout: (f, ms) => add(f, ms, 0), clearTimeout: (i) => jobs.delete(i), setInterval: (f, ms) => add(f, ms, ms), clearInterval: (i) => jobs.delete(i) },
    async go(ms) {
      const end = t + ms;
      for (;;) {
        const next = [...jobs].filter(([, j]) => j.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        const [i, j] = next;
        t = j.at;
        if (j.every) j.at += j.every; else jobs.delete(i);
        j.fn();
        await flush(5);
      }
      t = end;
      await flush();
    },
  };
}

function rig(over = {}) {
  const c = clock(), log = [], bar = [], state = { alive: true, here: true, closed: 0, left: 0, entered: undefined };
  let on, warmOpts, settle;
  const handle = { ready: new Promise((r) => { settle = r; }), cancelled: false, cancel() { this.cancelled = true; } };
  const view = {
    setStep: (id, d) => log.push(d ? `${id} ${d.done}/${d.total}` : id),
    setProgress: (p) => bar.push(p),
    fail: (k) => log.push(`fail:${k}`),
    restart: () => log.push('restart'),
    close: ({ instant } = {}) => log.push(instant ? 'close:instant' : 'close'),
  };
  const load = startMapLoad({
    show: (h) => { on = h; return view; },
    painted: () => Promise.resolve(),
    preload: () => null,
    importGame: () => Promise.resolve(),
    warm: (o) => { warmOpts = o; return handle; },
    take: () => 'juego',
    enter: (g) => { state.entered = g; return { ready: Promise.resolve(), alive: () => state.here }; },
    alive: () => state.alive,
    leave: () => { state.left++; },
    onClose: () => { state.closed++; },
    limitMs: 15000, now: c.now, timers: c.timers,
    ...over,
  });
  return { c, log, bar, state, load, handle, on: () => on, warmOpts: () => warmOpts, settle: (v) => settle(v) };
}

test('el avance suma pasos terminados, nunca baja y llega a 1 solo al final', () => {
  const seq = [progressOf('engine'), progressOf('engine', 0, 0.5), progressOf('model', 0, 0.5), progressOf('static', 0, 1), progressOf('ball', 0, 1), progressOf('effects', 0, 1), progressOf('textures', 0.5, 1), progressOf('shaders', 0, 1)];
  assert.equal(seq[0], 0);
  for (let i = 1; i < seq.length; i++) assert.ok(seq[i] > seq[i - 1], `paso ${i}`);
  assert.ok(seq.at(-1) < 1);
  assert.ok(Math.abs(progressOf('shaders', 1, 1) - 1) < 1e-9);
});

test('carga normal: cuenta cada paso, entra con el juego preparado y cierra una vez', async () => {
  const r = rig();
  await flush();
  assert.equal(r.warmOpts().deadline, 15000);
  for (const s of ['model', 'visuals', 'static', 'ball', 'effects', 'ghosts', 'gpu', 'textures']) r.warmOpts().onStep(s);
  r.warmOpts().onStep('textures', { done: 4, total: 8 });
  r.warmOpts().onStep('shaders');
  const quiet = r.bar.length;
  await r.c.go(3000);
  assert.equal(r.bar.length, quiet, 'el tiempo no mueve la barra');
  assert.equal(r.state.entered, undefined, 'no se entra antes de estar listo');
  r.settle(true);
  await flush();
  assert.equal(r.state.entered, 'juego');
  assert.deepEqual(r.log, ['engine', 'field', 'field', 'field', 'ball', 'effects', 'textures', 'textures 4/8', 'shaders', 'enter', 'close']);
  assert.equal(r.bar.at(-1), 1);
  assert.deepEqual([...r.bar].sort((a, b) => a - b), r.bar);
  assert.equal(r.state.closed, 1);
  assert.equal(r.handle.cancelled, false);
  assert.equal(r.c.pending(), 0, 'sin temporizadores colgados');
});

test('la preparación falla: se entra igualmente por el camino de siempre', async () => {
  const r = rig({ take: () => null });
  r.settle(false);
  await flush();
  assert.equal(r.state.entered, null);
  assert.equal(r.log.at(-1), 'close');
});

test('la preparación no termina nunca: se entra igualmente', async () => {
  const r = rig();
  await flush();
  await r.c.go(22000);
  assert.equal(r.state.entered, 'juego');
  assert.equal(r.log.at(-1), 'close');
});

test('sin motor: aviso con Reintentar, y reintentar vuelve a cargar', async () => {
  let fails = 1;
  const r = rig({ importGame: () => (fails-- > 0 ? Promise.reject(new Error('red')) : Promise.resolve()) });
  await flush();
  assert.deepEqual(r.log, ['engine', 'fail:engine']);
  r.on().onRetry();
  r.settle(true);
  await flush();
  assert.equal(r.state.entered, 'juego');
});

test('el motor no llega: a los 15 s avisa en vez de quedarse colgada', async () => {
  const r = rig({ importGame: () => new Promise(() => {}) });
  await flush();
  await r.c.go(15000);
  assert.equal(r.log.at(-1), 'fail:engine');
  assert.equal(r.state.closed, 0);
});

test('Volver a mitad de carga cancela, suelta lo preparado y no entra después', async () => {
  const r = rig();
  await flush();
  r.on().onBack();
  r.on().onBack();
  assert.equal(r.handle.cancelled, true);
  r.settle(true);
  await flush();
  assert.equal(r.state.entered, undefined);
  assert.equal(r.state.left, 0);
  assert.equal(r.state.closed, 1);
  assert.equal(r.log.at(-1), 'close:instant');
});

test('salir de Mapas por otra vía (atrás, partida encontrada) quita la pantalla y no entra', async () => {
  const r = rig();
  await flush();
  r.state.alive = false;
  await r.c.go(200);
  assert.equal(r.log.at(-1), 'close:instant');
  r.settle(true);
  await flush();
  assert.equal(r.state.entered, undefined);
});

test('Volver con la partida ya montada debajo también sale de ella', async () => {
  const r = rig({ enter: () => ({ ready: new Promise(() => {}), alive: () => true }) });
  r.settle(true);
  await flush();
  r.load.back();
  assert.equal(r.state.left, 1);
  assert.equal(r.handle.cancelled, false, 'el juego ya es de la partida');
});

test('gamePreloader pasa el límite y los pasos a prepare(), y calla al cancelarse', async () => {
  let opts;
  const steps = [];
  class Game { prepare(_c, o) { opts = o; return new Promise(() => {}); } dispose() {} }
  const p = createGamePreloader({ importGame: async () => Game, makeHolder: () => ({ remove() {} }) });
  const h = p.warm({ course: { name: 'x' }, deadline: 99, onStep: (n, d) => { steps.push([n, d]); return 'pintado'; } });
  await flush();
  assert.equal(opts.deadline, 99);
  assert.equal(opts.onStep('ball'), 'pintado');
  h.cancel();
  opts.onStep('effects');
  assert.deepEqual(steps, [['ball', undefined]]);
});

test('todas las tarjetas de Mapas pasan por la pantalla de carga: hoyos, circuitos y ruleta', () => {
  assert.equal(MAP_LOAD_MS, 15000);
  const main = read('../src/main.js');
  assert.match(main, /playFreePlay: \(i\) => openMap\(i\),/);
  assert.match(main, /playRace: \(id\) => playRace\(id, \{ load: true \}\),/);
  assert.match(main, /onPick: \(zone\) => playRouletteHole\(zone, spinNumber\(\), \{ spin: true, load: true \}\)/);
  // el selector de franja solo admite una elección: al volver sin entrar se pinta de nuevo
  assert.match(main, /if \(!entered && playStage === stage\) onCancel\?\.\(\);/);
  assert.match(main, /play, onCancel: playRoulette \}/);
  assert.equal(main.split('openMap(').length - 1, 2, 'reiniciar y repetir no pasan por aquí');
  assert.equal(main.split('loadMap({').length - 1, 4, 'su definición y los tres tipos de tarjeta');
  assert.equal(main.split('load: true').length - 1, 2);
});

test('la pantalla de carga enseña una foto que existe para cada mapa', () => {
  const has = (path) => existsSync(new URL(`../public/${path.replace(/^\//, '')}`, import.meta.url));
  for (const c of COURSES) assert.ok(has(staticCoursePreview(c) ?? 'falta'), c.name);
  for (const r of RACE_TRACKS) assert.ok(has(r.preview), r.name);
  assert.ok(has('courses/ruleta-casino.webp'));
});

test('los efectos de la bola van al máximo: sin control por FPS ni por calidad', () => {
  const game = read('../src/game/GolfGame.js');
  assert.match(game, /new SkinFX\(scene, this\.skin, \{ quality: 'high'/);
  assert.doesNotMatch(game, /PerfGovernor|this\.perf\b|skinFx\??\.setLevel/);
  assert.match(game, /new ResolutionGovernor\(/, 'la resolución automática sigue');
  assert.doesNotMatch(read('../src/game/render/quality.js'), /skinFx:/);
});

test('la carga completa espera texturas antes de subirlas y compila antes de dar el campo por listo', () => {
  const game = read('../src/game/GolfGame.js');
  const start = game.indexOf('  async #warmGpu(');
  const warm = game.slice(start, game.indexOf('\n  }\n', start));
  const order = ['textureReady', 'renderer.initTexture', 'upload(true)', "'shaders'", 'compileAsync', '#showHiddenFx', 'readPixels'].map((s) => warm.indexOf(s));
  assert.ok(order.every((i) => i > 0));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.match(warm, /finally \{\s*for \(const o of shown\) o\.visible = false;/);
});

test('un paso no se ejecuta si se canceló mientras se pintaba su aviso', () => {
  assert.match(read('../src/game/GolfGame.js'), /await onStep\?\.\(name\); if \(!stale\(\)\) await fn\(\);/);
});
