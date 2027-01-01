import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeEnv } from './helpers/fakeEnv.js';
import { createScope } from '../src/screens/lifecycle.js';
import { createRoutes } from '../src/screens/routes.js';
import { COURSES } from '../src/game/courses.js';
import { mount } from '../src/screens/maps.js';
import { preselectedRaceTrack, RACE_TRACKS } from '../src/game/race/raceTracks.js';

// Raíz falsa: reconoce [data-x] sobre el HTML pintado y devuelve elementos estables.
function fakeRoot(env) {
  const els = new Map();
  return {
    innerHTML: '',
    querySelector(sel) {
      const m = sel.match(/^\[(data-[\w-]+)\]$/);
      if (!m || !this.innerHTML.includes(m[1])) return null;
      if (!els.has(m[1])) {
        const e = env.el(m[1]);
        const kids = new Map();
        e.querySelector = (q) => { if (!kids.has(q)) kids.set(q, env.el(q)); return kids.get(q); };
        els.set(m[1], e);
      }
      return els.get(m[1]);
    },
  };
}

function makeCtx(env, extra = {}) {
  const played = [];
  const back = { n: 0, reset: 0 };
  const ctx = {
    router: { back: () => { back.n++; }, reset: () => { back.reset++; } },
    scope: createScope({ win: env.win, doc: env.doc, timers: env.timers }),
    icon: () => '<i></i>',
    actions: { playFreePlay: (i) => played.push(i) },
    ...extra,
  };
  return { ctx, played, back };
}
const flush = () => new Promise((r) => setImmediate(r));
const host = (root) => root.querySelector('[data-maps-host]');
// Clic «real» sobre el botón de la tarjeta n: se toma su marcado del HTML pintado y se entrega
// al listener de la cuadrícula como target, con closest() que resuelve el propio botón.
function clickCardButton(root, n) {
  const html = host(root).innerHTML;
  const cards = html.split('<article class="map-card">').slice(1);
  const card = cards[n];
  const m = card.match(/<button[^>]*data-play="([^"]+)"[^>]*>/);
  const el = { dataset: { play: m[1] }, closest: (sel) => (sel === '[data-play]' ? el : null) };
  host(root).emit('click', { target: el });
}

function press(root, play) {
  assert.ok(host(root).innerHTML.includes(`data-play="${play}"`), `botón ${play}`);
  const el = { dataset: { play }, closest: (sel) => (sel === '[data-play]' ? el : null) };
  host(root).emit('click', { target: el });
}

test('mapas: mount devuelve al momento, pinta «Cargando» y luego todos los hoyos', async () => {
  const env = fakeEnv();
  const root = fakeRoot(env);
  const { ctx } = makeCtx(env);
  const screen = mount(root, ctx, {});
  assert.equal(typeof screen.destroy, 'function');
  assert.equal(host(root).dataset.state, 'loading');
  assert.match(host(root).innerHTML, /Cargando/);
  await flush();
  assert.equal(host(root).dataset.state, 'ready');
  const html = host(root).innerHTML;
  assert.equal((html.match(/<article class="map-card">/g) || []).length, COURSES.length);
  assert.doesNotMatch(html, /Desempate|tiebreak/);
  assert.match(root.innerHTML, /Selector de Mapas/);
});

test('mapas: cada tarjeta tiene imagen, nombre y botón «Practicar hoyo»; no hay badges, chips ni pie', async () => {
  const env = fakeEnv();
  const root = fakeRoot(env);
  const { ctx } = makeCtx(env);
  mount(root, ctx, {});
  await flush();
  const html = host(root).innerHTML;
  const cards = html.split('<article class="map-card">').slice(1);
  assert.equal(cards.length, COURSES.length);
  for (const c of cards) {
    assert.match(c, /<h2 class="map-name">/);
    assert.match(c, /<img class="map-img" src=/);
    assert.match(c, />Practicar hoyo<\/button>/);
    assert.match(c, /<button[^>]*class="primary map-play"/);
  }
  assert.doesNotMatch(html, /course-num-badge|course-theme-tag|course-par-badge|preview-badge|spec-chip|feat-tag|course-tip|course-feats|Volver al Men/);
  assert.doesNotMatch(html, /data-home|back-to-lobby|rarity-pill|hero-level|Hoyo \d/);
  assert.equal(/desaf|liga/i.test(html), false);
});

test('mapas: el botón practicar de cada tarjeta arranca su mapa', async () => {
  const env = fakeEnv();
  const root = fakeRoot(env);
  const { ctx, played } = makeCtx(env);
  mount(root, ctx, {});
  await flush();
  clickCardButton(root, 3);
  clickCardButton(root, COURSES.length - 1);
  assert.deepEqual(played, [3, COURSES.length - 1]);
});

test('mapas: el lobby flotante existe y lleva al hub (router.reset), no atrás', async () => {
  const env = fakeEnv();
  const root = fakeRoot(env);
  const { ctx, back } = makeCtx(env);
  mount(root, ctx, {});
  await flush();
  assert.match(root.innerHTML, /class="scr-lobby" data-lobby/);
  const lobby = root.querySelector('[data-lobby]');
  assert.ok(lobby, 'hay botón lobby');
  lobby.emit('click');
  assert.equal(back.reset, 1);
  assert.equal(back.n, 0);
});

test('mapas: al entrar cierra final y sala en vivo (leavePlay)', () => {
  const env = fakeEnv();
  let n = 0;
  const { ctx } = makeCtx(env, { leavePlay: () => { n++; } });
  mount(fakeRoot(env), ctx, {});
  assert.equal(n, 1);
});

test('mapas: sin vista previa estática, la descarga tiene tope de 8 s y Reintentar la repite', async () => {
  const env = fakeEnv();
  const root = fakeRoot(env);
  const odd = { ...COURSES[0], name: 'Sin WebP inventado' };
  const { ctx } = makeCtx(env, { courses: [odd], loadPreviews: () => new Promise(() => {}) });
  mount(root, ctx, {});
  env.timers.advance(7999);
  await flush();
  assert.equal(host(root).dataset.state, 'loading');
  env.timers.advance(1);
  await flush();
  assert.equal(host(root).dataset.state, 'error');
  assert.match(host(root).innerHTML, /No se pudieron cargar los mapas/);
  ctx.loadPreviews = () => Promise.resolve({ getCoursePreview: () => 'data:img' });
  host(root).querySelector('[data-retry]').emit('click');
  assert.equal(host(root).dataset.state, 'loading');
  await flush();
  assert.equal(host(root).dataset.state, 'ready');
  assert.match(host(root).innerHTML, /data:img/);
  // el repintado soltó el estado de error: solo queda el clic de la cuadrícula y el de la cabecera
  assert.equal(ctx.scope.live().listeners, 2);
});

test('mapas: un mapa sin WebP y con la descarga rota da error, no pantalla vacía', async () => {
  const env = fakeEnv();
  const root = fakeRoot(env);
  const odd = { ...COURSES[0], name: 'Sin WebP inventado' };
  const { ctx } = makeCtx(env, { courses: [odd], loadPreviews: () => Promise.reject(new Error('net')) });
  mount(root, ctx, {});
  await flush();
  assert.equal(host(root).dataset.state, 'error');
});

test('mapas: 20 ciclos de montar y destruir no dejan nada vivo (medido antes de liberar el scope padre)', async () => {
  const env = fakeEnv();
  const { ctx } = makeCtx(env);
  for (let i = 0; i < 20; i++) {
    const screen = mount(fakeRoot(env), ctx, {});
    await flush();
    const alive = ctx.scope.live();
    assert.ok(alive.listeners > 0, 'la pantalla montada tiene algo vivo');
    screen.destroy();
    assert.deepEqual(ctx.scope.live(), { listeners: 0, timers: 0, subs: 0 });
  }
  assert.equal(env.liveListeners(), 0);
  assert.equal(env.liveTimers(), 0);
  ctx.scope.dispose();
});

test('mapas: destruir mientras carga cancela el tope y no pinta después', async () => {
  const env = fakeEnv();
  const root = fakeRoot(env);
  const odd = { ...COURSES[0], name: 'Sin WebP inventado' };
  let release;
  const { ctx } = makeCtx(env, { courses: [odd], loadPreviews: () => new Promise((r) => { release = r; }) });
  const screen = mount(root, ctx, {});
  screen.destroy();
  assert.deepEqual(ctx.scope.live(), { listeners: 0, timers: 0, subs: 0 });
  release({ getCoursePreview: () => 'x' });
  await flush();
  assert.equal(host(root).dataset.state, 'loading');
});

test('mapas: ruta cargable', () => {
  const routes = createRoutes({ root: 'hub', modules: { './maps.js': () => 'ok' } });
  assert.equal(routes.find((r) => r.id === 'maps').hash, '#/mapas');
});

test('mapas: «desafíos» ya no aparece y los textos viven en texts/maps.js', () => {
  const dir = new URL('../src/screens/', import.meta.url);
  const text = readFileSync(new URL('texts/maps.js', dir), 'utf8');
  assert.match(text, /Practicar hoyo/);
  for (const f of ['maps.js', 'maps.css', 'texts/maps.js']) assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), /desaf.{1,2}o/i);
  const main = readFileSync(new URL('../main.js', dir), 'utf8');
  assert.doesNotMatch(main, /function showFreePlayCourseSelect/);
  assert.doesNotMatch(main, /Elige cualquier hoyo/);
});

test('mapas: las tres primeras tarjetas son las de carrera (Montmeló, Nürburgring y el Burgueño), después La Ruleta y los hoyos', async () => {
  const env = fakeEnv();
  const root = fakeRoot(env);
  const { ctx } = makeCtx(env);
  mount(root, ctx, {});
  await flush();
  const cards = host(root).innerHTML.split('<article class="map-card').slice(1);
  assert.match(cards[0], /map-card--race[\s\S]*Circuito de Montmeló[\s\S]*courses\/carrera-montmelo\.webp[\s\S]*11 turbos/);
  assert.match(cards[1], /map-card--race[\s\S]*Nürburgring corto[\s\S]*courses\/carrera-nurburgring\.webp[\s\S]*9 turbos/);
  assert.match(cards[2], /map-card--race[\s\S]*Circuito Ángel Burgueño<\/h2>[\s\S]*courses\/carrera-karting\.webp[\s\S]*7 turbos/);
  assert.match(cards[3], /map-card--roulette/);
  assert.equal(cards.length, COURSES.length + RACE_TRACKS.length + 1);
  assert.match(cards[0], /class="map-new">NUEVO/);
  for (const c of cards.slice(1, 3)) assert.doesNotMatch(c, /map-new|NUEVO/);
  const alts = cards.slice(0, 3).map((c) => c.match(/alt="([^"]+)"/)[1]);
  assert.equal(new Set(alts).size, 3);
});

test('mapas: «Correr» pasa el id de su circuito', async () => {
  const env = fakeEnv();
  const root = fakeRoot(env);
  const ran = [];
  const { ctx } = makeCtx(env, { actions: { playRace: (id) => ran.push(id) } });
  mount(root, ctx, {});
  await flush();
  for (const t of RACE_TRACKS) press(root, `race:${t.id}`);
  assert.deepEqual(ran, ['montmelo', 'nurburgring-corto', 'angel-burgueno']);
});

test('mapas: «Jugar con amigos» crea la sala, entra y deja ese circuito marcado para la ventana', async () => {
  for (const track of RACE_TRACKS) {
    const env = fakeEnv();
    const root = fakeRoot(env);
    const pushed = [];
    let created = 0;
    const { ctx } = makeCtx(env, {
      router: { push: (id) => pushed.push(id), back() {}, reset() {} },
      backend: { parties: { create: async () => { created++; return { party: null }; } } },
      partyWatch: { apply: (job) => job() },
    });
    mount(root, ctx, {});
    await flush();
    press(root, `race-friends:${track.id}`);
    await flush();
    assert.equal(created, 1);
    assert.deepEqual(pushed, ['room']);
    assert.equal(preselectedRaceTrack(), track.id);
  }
});
