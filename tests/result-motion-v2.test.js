// Movimiento de la pantalla de resultado v2 (02-DOCS/wiki/ftd/pantallas-resultado-v2.md, «Animaciones»):
// coreografía de entrada del final, microinteracciones, movimiento reducido y pestaña oculta.
//
// miniDom no calcula animaciones: aquí se comprueba el contrato (reglas del CSS, retrasos que pone el JS, cuándo
// cuentan los contadores y que adelantar la entrada no pulsa nada). Que se vea bien no lo puede comprobar un test.
import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { installMiniDom } from './helpers/miniDom.js';
import { assertAnimationRules } from './helpers/cssRules.js';

register('./helpers/cssStubLoader.mjs', import.meta.url);
const dom = installMiniDom({ matchMedia: () => ({ matches: false }) });
const { mountResultScreen, enterTimeline, ENTER } = await import('../src/ui/resultScreen.js');

const TIER = { id: 'silver', name: 'Plata', entryFee: 5 };
const row = (id, position, scores, over = {}) => ({
  id, name: id.toUpperCase(), color: '#fff', isBot: false, me: false, position, scores,
  total: scores ? scores.reduce((a, b) => a + b, 0) : null, avatar: null, frame: null, ...over,
});
const CARD = [{ strokes: 2, par: 3 }, { strokes: 4, par: 4 }, { strokes: 4, par: 4 }];
const RANKING = () => [
  row('b', 1, [3, 2, 6]),
  row('me', 2, [2, 4, 4], { me: true, payout: 21.6 }),
  row('c', 3, [4, 4, 4]),
  row('d', 4, [1, 5, 7]),
];

function finalModel(over = {}) {
  const log = { again: 0, exit: 0, claim: 0 };
  const model = {
    state: 'final', mode: 'live', tier: TIER, card: CARD, pars: CARD.map((x) => x.par), status: 'settled',
    me: { position: 2, of: 4, payout: 21.6, total: 10 }, winnerTotal: 11,
    ranking: RANKING(), tiebreak: null, lastHole: null, money: { pot: 24, commission: 2.4, prize: 21.6 },
    gained: { xp: 250, levelBefore: 3, level: { level: 4, into: 30, need: 100 } },
    prestige: null, streak: 0, pendingRewards: 1,
    actions: { onAgain: () => { log.again++; }, onExit: () => { log.exit++; }, onClaim: async () => { log.claim++; return 0; } },
    ...over,
  };
  return { model, log };
}
const holeModel = () => ({
  state: 'hole', mode: 'practice', tier: { id: 'practice', name: 'Práctica', entryFee: 0 },
  card: [{ strokes: 2, par: 3 }, null, null], pars: [3, 3, 3], hole: { index: 0, holes: 3, par: 3, strokes: 2, dq: false, distance: null },
  standings: [row('me', 1, [2], { me: true }), row('b', 2, [3])], actions: { onNext() {}, nextNumber: null },
});

const views = [];
function mount(model) {
  const root = dom.doc.createElement('main');
  dom.body.append(root);
  const view = mountResultScreen(root, model);
  views.push(view);
  return view;
}
afterEach(() => { views.splice(0).forEach((v) => v.close()); dom.doc.activeElement = dom.body; });

const text = (n) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();
const ms = (v) => { const m = /(-?\d*\.?\d+)(ms|s)\b/.exec(v ?? ''); return m ? Number(m[1]) * (m[2] === 's' ? 1000 : 1) : null; };
const styleVar = (node, name) => ms(new RegExp(`${name}\\s*:\\s*([^;]+)`).exec(node?.getAttribute('style') ?? '')?.[1]);

/**
 * Con el reloj simulado y un requestAnimationFrame que avanza con él (16 ms). El reloj avanza a pasos de 4 ms:
 * mock.timers no dispara en el mismo tick los temporizadores que se programan dentro de otro.
 */
async function clocked(fn) {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const realRaf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (f) => setTimeout(f, 16);
  const tick = (n) => { for (let left = n; left > 0; left -= 4) mock.timers.tick(Math.min(4, left)); };
  try {
    await fn(tick);
  } finally {
    views.splice(0).forEach((v) => v.close());
    if (realRaf) globalThis.requestAnimationFrame = realRaf; else delete globalThis.requestAnimationFrame;
    mock.timers.reset();
  }
}

// ---------- CSS ----------
const CSS = readFileSync(new URL('../src/ui/resultScreen.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
function cssRules(css) {
  const out = [];
  const parse = (src, at) => {
    let i = 0;
    while (i < src.length) {
      const open = src.indexOf('{', i);
      if (open < 0) break;
      const head = src.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < src.length && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
      const inner = src.slice(open + 1, j - 1);
      if (head.startsWith('@media') || head.startsWith('@supports')) parse(inner, at ? `${at} ${head}` : head);
      else if (!head.startsWith('@')) out.push({ at, sel: head, body: inner });
      i = j;
    }
  };
  parse(css, null);
  return out;
}
const RULES = cssRules(CSS);
const KEYFRAMES = Object.fromEntries([...CSS.matchAll(/@keyframes ([\w-]+) \{([\s\S]*?\})\s*\}/g)].map((m) => [m[1], m[2]]));
const prop = (body, name) => new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`).exec(body)?.[1]?.trim() ?? null;
/** Selectores sueltos de una regla (separa por comas de primer nivel). */
const sels = (r) => r.sel.split(',').map((s) => s.trim());
const ENTRY = RULES.filter((r) => /\.rs--enter/.test(r.sel));
const NO_PREF = (at) => /prefers-reduced-motion:\s*no-preference/.test(at ?? '');
const HOVER_MEDIA = (at) => /\(hover:\s*hover\)/.test(at ?? '');
/** Animación de una regla: `{ name, dur, delay }` (delay null si es una variable). */
function anim(body) {
  const a = prop(body, 'animation');
  if (!a || a === 'none') return null;
  const times = [...a.matchAll(/(?:^|\s)(-?\d*\.?\d+(?:ms|s))\b/g)].map((m) => ms(m[1]));
  const name = a.split(/\s+/).find((w) => KEYFRAMES[w]);
  return { raw: a, name, dur: times[0] ?? null, delay: /var\(--rs-/.test(a) ? null : times[1] ?? 0 };
}
function entryAnim(selRe) {
  const r = ENTRY.find((x) => sels(x).some((s) => selRe.test(s)) && anim(x.body));
  assert.ok(r, `regla de entrada para ${selRe}`);
  return { rule: r, ...anim(r.body) };
}

test('solo se anima transform y opacity: keyframes y transiciones', () => {
  assertAnimationRules(CSS);
  for (const r of RULES) {
    for (const key of ['transition', 'transition-property']) {
      const v = prop(r.body, key);
      if (!v || v === 'none') continue;
      for (const part of v.split(',')) {
        const p = part.trim().split(/\s+/)[0];
        if (key === 'transition' && /^\d/.test(p)) assert.fail(`transición sin propiedad (all): ${r.sel}`);
        assert.ok(['transform', 'opacity'].includes(p), `${r.sel} transiciona ${p}`);
      }
    }
  }
  assert.doesNotMatch(CSS, /will-change\s*:\s*(?!transform|opacity)/);
});

// ---------- coreografía (JS) ----------

test('enterTimeline: filas de abajo arriba cada 60 ms, la tuya la última, tope 400 ms; marcas después de izquierda a derecha', () => {
  assert.equal(ENTER.maxMs, 1400);
  // 4 filas, tú en la segunda: entran 4.ª, 3.ª, 1.ª y tú
  const t4 = enterTimeline({ rows: 4, me: 1, holes: 3 });
  const order = t4.rows.map((d, i) => [d, i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
  assert.deepEqual(order, [3, 2, 0, 1]);
  assert.equal(t4.rows[3], ENTER.rowsAt);
  assert.deepEqual([t4.rows[2] - t4.rows[3], t4.rows[0] - t4.rows[2], t4.rows[1] - t4.rows[0]], [60, 60, 60]);
  assert.equal(ENTER.rowsAt, 300, 'las filas empiezan cuando acaba el golpe del puesto');
  // 8 filas o más: el escalón baja para no pasar de 400 ms en total
  for (const n of [8, 12, 30]) {
    const t = enterTimeline({ rows: n, me: 0, holes: 9 });
    const span = Math.max(...t.rows) - Math.min(...t.rows);
    assert.ok(span <= 400, `${n} filas: ${span} ms`);
    assert.equal(Math.max(...t.rows), t.rows[0], 'tu fila llega la última');
  }
  // sin fila propia, simplemente de abajo arriba
  const none = enterTimeline({ rows: 3, me: -1, holes: 3 });
  assert.ok(none.rows[2] < none.rows[1] && none.rows[1] < none.rows[0]);
  assert.equal(none.flash, null);
  // el borde de tu fila se enciende cuando tu fila ya ha entrado
  assert.equal(t4.flash, t4.rows[1] + ENTER.rowMs);
  // marcas: después de que entren todas las filas, de izquierda a derecha
  const rowsEnd = Math.max(...t4.rows) + ENTER.rowMs;
  assert.ok(t4.marks[0] >= rowsEnd, 'las marcas llegan después de las filas');
  for (let i = 1; i < t4.marks.length; i++) assert.ok(t4.marks[i] > t4.marks[i - 1], 'de izquierda a derecha');
  // todo cabe en 1,4 s, también en el peor caso (muchas filas y 18 hoyos)
  for (const [rows, me, holes] of [[2, 1, 1], [4, 1, 3], [8, 7, 9], [30, 29, 18]]) {
    const t = enterTimeline({ rows, me, holes });
    assert.ok(Math.max(...t.rows) + ENTER.rowMs <= ENTER.maxMs);
    if (t.flash != null) assert.ok(t.flash + ENTER.flashMs <= ENTER.maxMs, `destello ${rows} filas`);
    assert.ok(Math.max(...t.marks) + ENTER.markMs <= ENTER.maxMs, `marcas ${holes} hoyos`);
  }
});

test('final: cada fila lleva su retraso y cada marca el suyo; hoyo y espera no llevan coreografía', () => {
  const el = mount(finalModel().model).el;
  const rows = el.querySelectorAll('.rs-board tbody tr');
  const t = enterTimeline({ rows: 4, me: 1, holes: 3 });
  assert.deepEqual(rows.map((r) => styleVar(r, '--rs-d')), t.rows);
  assert.equal(styleVar(rows[1], '--rs-flash'), t.flash, 'la fila propia lleva el destello');
  for (const r of [rows[0], rows[2], rows[3]]) assert.equal(styleVar(r, '--rs-flash'), null);
  const marks = el.querySelectorAll('.rs-board .rs-mark');
  assert.ok(marks.length > 0);
  for (const mk of marks) {
    const col = mk.parentNode.parentNode.querySelectorAll('td.rs-sb-cell').indexOf(mk.parentNode);
    assert.equal(styleVar(mk, '--rs-m'), t.marks[col], `marca del hoyo ${col + 1}`);
  }
  const hole = mount(holeModel()).el;
  assert.equal(hole.querySelectorAll('.rs-board [style*="--rs-"]').length, 0);
});

test('el premio cuenta de 300 a 1100 ms; la XP con la barra; nunca más de 1,4 s', () => clocked(async (tick) => {
  const el = mount(finalModel().model).el;
  const money = el.querySelector('.rs-money .rs-count');
  const xp = el.querySelector('.rs-xp.rs-count');
  assert.equal(Number(money.dataset.at), 300);
  assert.equal(Number(money.dataset.at) + Number(money.dataset.ms), 1100);
  assert.ok(Number(xp.dataset.at) + Number(xp.dataset.ms) <= ENTER.maxMs);
  assert.equal(Number(text(money)), 0);
  tick(290);
  assert.equal(Number(text(money)), 0, 'aún no cuenta antes de 300 ms');
  tick(400);
  const mid = Number(text(money));
  assert.ok(mid > 0 && mid < 21.6, `a mitad de cuenta: ${mid}`);
  tick(450);
  assert.equal(text(money), '21.60', 'a 1,14 s ya tiene su valor');
  tick(300);
  assert.match(text(xp), /\+250 XP/);
}));

test('CSS de la entrada: puesto con golpe de escala 0-300 ms, título dentro, barra y salto de nivel antes de 1,4 s', () => {
  for (const r of ENTRY) {
    assert.ok(NO_PREF(r.at), `la entrada solo con movimiento permitido: ${r.sel}`);
    for (const s of sels(r)) assert.match(s, /\.rs--final\.rs--enter:not\(\.rs--skip\)/, `entrada del final, adelantable: ${s}`);
  }
  const place = entryAnim(/\.rs-place-n/);
  assert.equal(place.delay, 0);
  assert.ok(place.dur <= 300);
  assert.match(KEYFRAMES[place.name], /scale\(/, 'golpe de escala');
  const title = entryAnim(/\.rs-title/);
  assert.ok(title.delay + title.dur <= 300, 'el título aparece con el puesto');
  const prize = entryAnim(/\.rs-prize/);
  assert.equal(prize.delay, 300);
  const bar = entryAnim(/\.rs-bar i/);
  assert.match(KEYFRAMES[bar.name], /scaleX\(0\)/, 'la barra se llena desde cero');
  const jump = entryAnim(/\.rs-level-n\.is-up/);
  assert.ok(jump.delay >= bar.delay + bar.dur, 'el nivel salta cuando la barra se ha llenado');
  assert.doesNotMatch(jump.raw, /infinite|\s[2-9]\s/, 'un único salto');
  for (const a of [place, title, prize, bar, jump]) assert.ok(a.delay + a.dur <= ENTER.maxMs, `${a.raw} acaba antes de 1,4 s`);
  // filas, destello y marcas toman su retraso del JS; su duración es la del contrato
  const rowA = entryAnim(/\.rs-sb-row\s*>\s*\*/);
  assert.match(rowA.raw, /var\(--rs-d/);
  assert.equal(rowA.dur, ENTER.rowMs);
  const flash = entryAnim(/\.is-me\s*>\s*\*::after/);
  assert.match(flash.raw, /var\(--rs-flash/);
  assert.equal(flash.dur, ENTER.flashMs);
  assert.doesNotMatch(flash.raw, /infinite/, 'el borde se enciende una vez');
  const mark = entryAnim(/\.rs-mark::before/);
  assert.match(mark.raw, /var\(--rs-m/);
  assert.equal(mark.dur, ENTER.markMs);
  for (const a of [rowA, flash, mark]) assert.match(a.raw, /\bbackwards\b/, 'al acabar manda el estilo base (el hover sigue funcionando)');
});

test('los botones y el texto legal se ven desde el principio: la entrada no los anima ni los oculta', () => {
  for (const r of ENTRY) assert.doesNotMatch(r.sel, /\.rs-actions|\.rs-again|\.rs-exit|\.rs-legal/, r.sel);
  for (const r of RULES.filter((x) => /\.rs-actions|\.rs-again|\.rs-exit|\.rs-legal/.test(x.sel) && !/::(before|after)/.test(x.sel))) {
    assert.doesNotMatch(r.body, /(?:^|;)\s*opacity\s*:\s*0(?:\.[0-4]\d*)?\s*(;|$)/, `opacidad baja en ${r.sel}`);
    assert.doesNotMatch(r.body, /visibility\s*:\s*hidden/, r.sel);
  }
  // bloqueados (primeros 900 ms o acción en marcha) siguen legibles
  for (const r of RULES.filter((x) => /is-arming|:disabled/.test(x.sel))) {
    const o = prop(r.body, 'opacity');
    if (o != null) assert.ok(Number(o) >= 0.5, `${r.sel}: opacidad ${o}`);
  }
});

// ---------- adelantar la entrada ----------

test('un clic adelanta la entrada sin activar ningún botón y deja los contadores en su valor', () => clocked(async (tick) => {
  const { model, log } = finalModel();
  const view = mount(model);
  tick(100);
  view.el.querySelector('.rs-again').click();
  assert.ok(view.el.classList.contains('rs--skip'));
  assert.equal(text(view.el.querySelector('.rs-money .rs-count')), '21.60', 'el premio ya tiene su valor');
  assert.match(text(view.el.querySelector('.rs-xp')), /\+250 XP/);
  assert.deepEqual([log.again, log.exit, log.claim], [0, 0, 0]);
  tick(400);
  assert.equal(text(view.el.querySelector('.rs-money .rs-count')), '21.60', 'no vuelve a contar');
}));

for (const code of ['Enter', 'Space', 'Escape']) {
  test(`la tecla ${code} adelanta la entrada sin activar ningún botón`, () => clocked(async (tick) => {
    const { model, log } = finalModel();
    const view = mount(model);
    tick(200);
    view.el.querySelector('.rs-again').focus();
    dom.doc.pressKey(code);
    assert.ok(view.el.classList.contains('rs--skip'));
    assert.equal(text(view.el.querySelector('.rs-money .rs-count')), '21.60');
    assert.deepEqual([log.again, log.exit, log.claim], [0, 0, 0]);
  }));
}

// ---------- microinteracciones ----------

const BTN = /\.rs-actions|\.rs-again|\.rs-exit|\.rs-claim/;
const INTERACT = /:hover|:active|:focus-visible|\.is-kfocus/;

test('botones: suben 2 px solo con hover: hover; al pulsar 0,97 en 90 ms y vuelven en 180 ms', () => {
  const lift = RULES.filter((r) => HOVER_MEDIA(r.at) && /:hover/.test(r.sel) && /translateY\(-2px\)/.test(r.body));
  for (const cls of ['.rs-actions', '.rs-claim']) assert.ok(lift.some((r) => r.sel.includes(cls)), `${cls} sube 2 px`);
  const press = RULES.filter((r) => /:active/.test(r.sel) && /scale\(0?\.97\)/.test(r.body));
  for (const cls of ['.rs-actions', '.rs-claim']) {
    const r = press.find((x) => x.sel.includes(cls));
    assert.ok(r, `${cls} escala 0,97 al pulsar`);
    assert.equal(ms(prop(r.body, 'transition-duration')), 90);
  }
  for (const sel of ['.rs-actions button', '.rs-claim']) {
    const base = RULES.find((r) => r.at == null && sels(r).includes(sel) && prop(r.body, 'transition'));
    assert.ok(base, `${sel} con transición base`);
    assert.match(prop(base.body, 'transition'), /transform (0?\.18s|180ms)/, `${sel} vuelve en 180 ms`);
  }
});

test('Revancha: un brillo la cruza una vez al pasar o enfocar y su icono da media vuelta; sin latido permanente', () => {
  const shine = RULES.filter((r) => /\.rs-again[^,]*::(after|before)/.test(r.sel) && INTERACT.test(r.sel) && anim(r.body));
  assert.ok(shine.some((r) => /:hover/.test(r.sel) && HOVER_MEDIA(r.at)), 'brillo al pasar');
  assert.ok(shine.some((r) => /\.is-kfocus/.test(r.sel)), 'brillo al enfocar (foco de usuario, no el del script)');
  assert.ok(!shine.some((r) => /:focus-visible/.test(r.sel)), 'el foco-visible solo no enciende el brillo');
  for (const r of shine) {
    const a = anim(r.body);
    assert.doesNotMatch(a.raw, /infinite/, 'una vez');
    assert.match(KEYFRAMES[a.name], /translateX/, 'cruza el botón');
  }
  const turn = RULES.filter((r) => /\.rs-again[^,]*svg/.test(r.sel) && INTERACT.test(r.sel) && /rotate\(-?180deg\)/.test(r.body));
  assert.ok(turn.some((r) => /:hover/.test(r.sel)) && turn.some((r) => /\.is-kfocus/.test(r.sel)), 'media vuelta al pasar y al enfocar');
  for (const r of RULES.filter((x) => /\.rs-again|\.rs-actions/.test(x.sel))) assert.doesNotMatch(r.body, /infinite/, `latido en ${r.sel}`);
});

test('Lobby: su icono se desplaza 3 px; «Abrir»: su icono da un salto corto al pasar o pulsar', () => {
  const lobby = RULES.filter((r) => /\.rs-exit[^,]*svg/.test(r.sel) && INTERACT.test(r.sel) && /translateX\(-?3px\)/.test(r.body));
  assert.ok(lobby.some((r) => /:hover/.test(r.sel)), 'Lobby al pasar');
  const hop = RULES.filter((r) => /\.rs-claim[^,]*svg/.test(r.sel) && INTERACT.test(r.sel) && anim(r.body));
  assert.ok(hop.some((r) => /:hover/.test(r.sel)) && hop.some((r) => /:active/.test(r.sel)), 'salto al pasar y al pulsar');
  for (const r of hop) {
    const a = anim(r.body);
    assert.doesNotMatch(a.raw, /infinite/);
    assert.match(KEYFRAMES[a.name], /translateY/);
    assert.ok(a.dur <= 400, 'salto corto');
  }
});

test('«Abrir»: sin recompensas se desvanece en su sitio, sin botón que se pueda pulsar ni enfocar', () => clocked(async (tick) => {
  const { model, log } = finalModel();
  const view = mount(model);
  tick(2000);
  view.el.querySelector('.rs-claim').click();
  await new Promise((r) => setImmediate(r));
  assert.equal(log.claim, 1);
  const gone = view.el.querySelector('.rs-level .rs-rewards--gone');
  assert.ok(gone, 'el hueco de «Abrir» sigue ahí mientras se desvanece');
  assert.equal(gone.getAttribute('aria-hidden'), 'true');
  assert.equal(gone.querySelectorAll('button, [data-act], [tabindex]').length, 0);
  assert.equal(view.el.querySelector('.rs-claim'), null);
  assert.doesNotMatch(text(view.el.querySelector('.rs-level')), /Tienes|Abrir/);
  const base = RULES.filter((r) => r.at == null && /\.rs-rewards--gone/.test(r.sel)).map((r) => r.body).join(';');
  assert.match(base, /opacity\s*:\s*0\s*(;|$)/, 'queda invisible (también con movimiento reducido)');
  assert.match(base, /pointer-events\s*:\s*none/);
  const fade = RULES.find((r) => NO_PREF(r.at) && /\.rs-rewards--gone/.test(r.sel) && anim(r.body));
  assert.ok(fade, 'se desvanece con animación');
  assert.match(KEYFRAMES[anim(fade.body).name], /opacity/);
  // con recompensas aún por abrir, «Abrir» sigue siendo un botón
  const more = finalModel({ pendingRewards: 2 });
  more.model.actions.onClaim = async () => 1;
  const v2 = mount(more.model);
  tick(2000);
  v2.el.querySelector('.rs-claim').click();
  await new Promise((r) => setImmediate(r));
  assert.ok(v2.el.querySelector('.rs-claim'));
  assert.equal(v2.el.querySelector('.rs-rewards--gone'), null);
}));

test('filas: al pasar o tocar se ilumina una capa (opacidad) y el avatar crece un 6 %; sin cursor de mano', () => {
  const layer = RULES.filter((r) => /\.rs-sb-row:(hover|active)\s*>\s*\*::before/.test(r.sel));
  assert.ok(layer.some((r) => /:hover/.test(r.sel)) && layer.some((r) => /:active/.test(r.sel)), 'al pasar y al tocar');
  for (const r of layer) {
    assert.match(r.body, /opacity\s*:\s*1/);
    assert.doesNotMatch(r.body, /background/, 'solo cambia la opacidad de la capa');
  }
  const capa = RULES.find((r) => r.at == null && /\.rs-sb-row\s*>\s*\*::before/.test(r.sel) && !INTERACT.test(r.sel));
  assert.ok(capa, 'la capa existe');
  assert.match(capa.body, /opacity\s*:\s*0\s*(;|$)/);
  assert.match(capa.body, /pointer-events\s*:\s*none/);
  const av = RULES.filter((r) => /\.rs-sb-row:(hover|active)[^,]*\.rs-sb-av/.test(r.sel) && /scale\(1\.06\)/.test(r.body));
  assert.ok(av.some((r) => /:hover/.test(r.sel)) && av.some((r) => /:active/.test(r.sel)), 'el avatar crece un 6 %');
  for (const r of RULES.filter((x) => /\.rs-sb-|\.rs-board/.test(x.sel))) assert.doesNotMatch(r.body, /cursor\s*:\s*pointer/, r.sel);
});

test('marcas: al pasar por la celda la marca crece un 12 % (forma y número juntos)', () => {
  assert.ok(RULES.some((r) => HOVER_MEDIA(r.at) && /\.rs-sb-cell:hover\s+\.rs-mark\b(?!::)/.test(r.sel) && /scale\(1\.12\)/.test(r.body)));
});

test('barra de nivel y detalles: al pasar o tocar, la cifra se realza un instante', () => {
  for (const [zone, num] of [[/\.rs-level/, /\.rs-xp|\.rs-level-n/], [/\.rs-total|\.rs-details/, /\bb\b/]]) {
    const pop = RULES.filter((r) => sels(r).some((s) => zone.test(s) && num.test(s) && INTERACT.test(s)) && anim(r.body));
    assert.ok(pop.some((r) => /:hover/.test(r.sel)) && pop.some((r) => /:active/.test(r.sel)), `${zone} al pasar y al tocar`);
    for (const r of pop) {
      const a = anim(r.body);
      assert.doesNotMatch(a.raw, /infinite/, 'un instante');
      assert.ok(a.dur <= 400);
    }
  }
});

test('foco de teclado visible siempre y sin depender del movimiento', () => {
  const focus = RULES.filter((r) => /\.rs button:focus-visible/.test(r.sel) && /outline\s*:\s*\d/.test(r.body));
  assert.ok(focus.some((r) => r.at == null && !/is-arming|:not\(/.test(r.sel)), 'contorno de foco sin condiciones');
  assert.ok(RULES.some((r) => r.at == null && /\.rs-board:focus-visible/.test(r.sel) && /outline\s*:\s*\d/.test(r.body)));
  for (const r of RULES.filter((x) => /prefers-reduced-motion:\s*reduce/.test(x.at ?? ''))) assert.doesNotMatch(r.body, /outline\s*:\s*(none|0)/);
});

test('bloqueados (900 ms o acción en marcha): ninguna microanimación de botón, pero legibles', () => {
  for (const r of RULES.filter((x) => BTN.test(x.sel) && INTERACT.test(x.sel) && /transform|animation/.test(x.body))) {
    for (const s of sels(r).filter((x) => BTN.test(x) && INTERACT.test(x))) {
      assert.match(s, /\.rs:not\(\.is-arming\)/, `sin bloqueo inicial: ${s}`);
      assert.match(s, /:not\(:disabled\)/, `sin acción en marcha: ${s}`);
    }
  }
});

// ---------- movimiento reducido y pestaña oculta ----------

test('movimiento reducido: entrada y microanimaciones solo con no-preference; en reduce, todo quieto', () => {
  for (const r of RULES) {
    const a = anim(r.body);
    if (a && !['rs-fade', 'rs-dot', 'rs-drain'].includes(a.name)) assert.ok(NO_PREF(r.at), `animación sin no-preference: ${r.sel}`);
    if (INTERACT.test(r.sel) && /transform/.test(r.body)) assert.ok(NO_PREF(r.at), `movimiento al interactuar sin no-preference: ${r.sel}`);
  }
  const reduce = RULES.filter((r) => /prefers-reduced-motion:\s*reduce/.test(r.at ?? ''));
  const body = reduce.map((r) => r.body).join(';');
  assert.match(body, /animation\s*:\s*none/);
  assert.ok(reduce.some((r) => /\.rs \*/.test(r.sel) && /animation\s*:\s*none/.test(r.body) && /transition\s*:\s*none/.test(r.body)), 'nada se mueve dentro de .rs');
});

test('pestaña oculta: se pausa cualquier animación que quede, también en pseudo-elementos', () => {
  const r = RULES.find((x) => /\.doc-hidden \.rs \*/.test(x.sel) && /animation-play-state\s*:\s*paused/.test(x.body));
  assert.ok(r);
  assert.match(r.sel, /::before/);
  assert.match(r.sel, /::after/);
  for (const x of RULES.filter((y) => /infinite/.test(y.body))) assert.match(x.sel, /rs-dot/, `infinita: ${x.sel}`);
});
