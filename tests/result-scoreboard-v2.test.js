// Pantalla de resultado v2 (02-DOCS/wiki/ftd/pantallas-resultado-v2.md): marcador de golf, dos botones al final,
// fondo plano, mismo esqueleto en los tres estados y CSS de móvil y de movimiento reducido.
//
// Contrato de DOM que fijan estos tests (lo demás queda libre):
//   zonas, en este orden:  .rs-verdict  .rs-board  .rs-level  .rs-details  .rs-actions
//   veredicto:             .rs-verdict #rs-title, .rs-place (número de puesto, «1.º» + «de 4»)
//   marcador:              .rs-board[role=region][tabindex=0][aria-label] > table
//                          thead th[scope=col] (hoyo y par, Total, Premio); tbody tr.rs-sb-row (.is-me la tuya)
//                          th[scope=row] con el nombre; .rs-sb-pos (puesto; .rs-sb-pos--gold|silver|bronze en el top 3)
//                          td.rs-sb-cell[data-mark=ring|ring2|none|box|box2] con el número y el texto accesible
//                          .rs-mark.rs-mark--<marca> dentro de la celda (no hay con par); td.rs-sb-total; td.rs-sb-prize
//   nivel:                 .rs-level (con .rs-claim si hay recompensas)
//   final:                 .rs-actions con solo .rs-again y .rs-exit
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { installMiniDom } from './helpers/miniDom.js';

register('./helpers/cssStubLoader.mjs', import.meta.url);
const dom = installMiniDom({ matchMedia: () => ({ matches: false }) });
const { mountResultScreen, enterTimeline, ENTER } = await import('../src/ui/resultScreen.js');
const { scrollFor } = await import('../src/ui/resultRules.js');

const TIER = { id: 'silver', name: 'Plata', entryFee: 5 };
const PRACTICE = { id: 'practice', name: 'Práctica', entryFee: 0 };
const row = (id, position, scores, over = {}) => ({
  id, name: id.toUpperCase(), color: '#fff', isBot: false, me: false, position, scores,
  total: scores ? scores.reduce((a, b) => a + b, 0) : null, avatar: null, frame: null, ...over,
});
// pares 3, 4, 4. Tus golpes: birdie, par, par
const CARD = [{ strokes: 2, par: 3 }, { strokes: 4, par: 4 }, { strokes: 4, par: 4 }];
const RANKING = () => [
  row('me', 1, [2, 4, 4], { me: true, payout: 21.6 }), // birdie, par, par
  row('b', 2, [3, 2, 6]), // par, eagle, doble bogey
  row('c', 3, [4, 4, 4]), // bogey, par, par
  row('d', 4, [1, 5, 7]), // hoyo en uno, bogey, +3
  row('bot', '–', [5, 4, 5], { isBot: true }), // doble bogey, par, bogey
];

function finalModel(over = {}) {
  const log = { again: 0, exit: 0, claim: 0 };
  const model = {
    state: 'final', mode: 'live', tier: TIER, card: CARD, pars: CARD.map((x) => x.par), status: 'settled',
    me: { position: 1, of: 4, payout: 21.6, total: 10 }, winnerTotal: 10,
    ranking: RANKING(), tiebreak: null, lastHole: null, money: { pot: 24, commission: 2.4, prize: 21.6 },
    gained: { xp: 250, levelBefore: 3, level: { level: 4, into: 30, need: 100 } },
    prestige: null, streak: 2, pendingRewards: 1,
    actions: { onAgain: () => { log.again++; }, onExit: () => { log.exit++; }, onClaim: async () => { log.claim++; return 0; } },
    ...over,
  };
  return { model, log };
}
const holeModel = (over = {}) => ({
  state: 'hole', mode: 'practice', tier: PRACTICE,
  card: [{ strokes: 2, par: 3 }, null, null], pars: [3, 3, 3], hole: { index: 0, holes: 3, par: 3, strokes: 2, dq: false, distance: null },
  standings: [row('me', 1, [2], { me: true }), row('b', 2, [3])], actions: { onNext() {}, nextNumber: null }, ...over,
});
const waitingModel = (over = {}) => ({
  state: 'waiting', mode: 'live', tier: TIER, card: CARD, pars: CARD.map((x) => x.par),
  pending: [row('x', '–', null)], clock: { secs: 30, at: Date.now() }, provisional: { position: 1 }, round: 'done',
  actions: { onExit() {} }, ...over,
});

const views = [];
function mount(model) {
  const root = dom.doc.createElement('main');
  dom.body.append(root);
  const view = mountResultScreen(root, model);
  views.push(view);
  return view;
}
afterEach(() => { views.splice(0).forEach((v) => v.close()); });

const text = (n) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();
/** Filas del marcador; falla limpio (sin TypeError) si aún no hay tabla con las filas esperadas. */
function boardRows(el, n) {
  assert.ok(el.querySelector('.rs-board table'), 'marcador con tabla');
  const rows = el.querySelectorAll('.rs-board tbody tr');
  if (n != null) assert.equal(rows.length, n, 'filas del marcador');
  return rows;
}

// ---------- CSS ----------
const CSS = readFileSync(new URL('../src/ui/resultScreen.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Reglas del CSS: `{ at, sel, body }`; `at` junta las @media que la envuelven (null fuera). Sin las @keyframes. */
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
/** Red de seguridad de la spec: con menos de 320 px de alto la página sí puede desplazarse. */
const safetyNet = (at) => { const m = /max-height:\s*(\d+)px/.exec(at ?? ''); return !!m && Number(m[1]) < 320; };
const mobile = (at) => at == null || (/max-width:\s*999px/.test(at) && !safetyNet(at));
const bodiesOf = (pred) => RULES.filter(pred).map((r) => r.body).join(';');

// ---------- final: dos botones ----------

test('final: Revancha, Compartir y Lobby; Revancha solo con icono y texto; no hay «Otra mesa»', () => {
  const { model } = finalModel();
  const el = mount(model).el;
  const buttons = el.querySelectorAll('.rs-actions button');
  assert.equal(buttons.length, 3);
  assert.equal(text(el.querySelector('.rs-actions .rs-share')), 'Compartir');
  const again = el.querySelector('.rs-actions .rs-again');
  const exit = el.querySelector('.rs-actions .rs-exit');
  assert.ok(again && exit);
  assert.equal(again.querySelector('.gi-coin, .coin') === null, true, 'Revancha sin icono de moneda');
  assert.ok(again.querySelector('.gi-restart'), 'icono de repetir');
  assert.equal(text(again), 'Volver a jugar');
  assert.equal(text(exit), 'Lobby');
  assert.equal(el.querySelector('.rs-tables, [data-act="tables"]') === null, true);
  assert.doesNotMatch(el.textContent, /Otra mesa/);
});

test('final: Revancha lleva el mismo texto con 1 moneda de entrada y en práctica', () => {
  const one = mount(finalModel({ tier: { id: 'bronze', name: 'Bronce', entryFee: 1 } }).model).el.querySelector('.rs-again');
  assert.equal(text(one), 'Volver a jugar');
  const free = mount(finalModel({ mode: 'practice', status: 'practice', tier: PRACTICE, money: null }).model).el;
  assert.equal(text(free.querySelector('.rs-again')), 'Volver a jugar');
  assert.equal(free.querySelector('.rs-again .gi-coin, .rs-again .coin') === null, true);
  assert.equal(free.querySelectorAll('.rs-actions button').length, 3); // + Compartir
});

// ---------- marcador de golf ----------

test('marcador: tabla con cabeceras reales, una fila por jugador en su orden y una columna por hoyo, total y premio', () => {
  const el = mount(finalModel().model).el;
  const board = el.querySelector('.rs-board');
  assert.ok(board, 'zona del marcador');
  const table = board.querySelector('table');
  assert.ok(table, 'es una tabla');
  const cols = table.querySelectorAll('thead th[scope="col"]');
  assert.ok(cols.length >= 5, 'hoyos, total y premio con th scope=col');
  const head = text(table.querySelector('thead'));
  assert.match(head, /Total/);
  assert.match(head, /Premio/);
  for (const [n, par] of [[1, 3], [2, 4], [3, 4]]) {
    assert.ok(cols.some((th) => text(th).includes(String(n)) && text(th).includes(String(par))), `cabecera del hoyo ${n} con su par`);
  }
  const rows = table.querySelectorAll('tbody tr');
  assert.equal(rows.length, 5, 'una fila por jugador, bots incluidos');
  ['Tú', 'B', 'C', 'D', 'BOT'].forEach((name, i) => {
    assert.ok(text(rows[i].querySelector('th[scope="row"]')).startsWith(name), `fila ${i + 1}: ${name}`);
  });
  for (const r of rows) assert.equal(r.querySelectorAll('td.rs-sb-cell').length, 3, 'una celda por hoyo');
  assert.equal(table.querySelectorAll('tbody tr.is-me').length, 1);
  assert.equal(rows[0].classList.contains('is-me'), true);
  assert.deepEqual(rows.map((r) => text(r.querySelector('.rs-sb-total'))), ['10', '11', '12', '13', '14']);
  assert.match(text(rows[0].querySelector('.rs-sb-prize')), /21\.60/);
  for (const r of rows.slice(1)) assert.equal(text(r.querySelector('.rs-sb-prize')), '', 'sin premio, celda vacía');
});

test('marcador: cada fila nombra a su jugador en un th scope=row y el nombre nunca es HTML', () => {
  const evil = '<img src=x onerror=alert(1)>';
  const ranking = RANKING();
  ranking[1].name = evil;
  const el = mount(finalModel({ ranking }).model).el;
  const names = boardRows(el, 5).map((r) => text(r.querySelector('th[scope="row"]')));
  assert.match(names[0], /Tú/);
  assert.ok(names[1].includes(evil));
  assert.equal(el.querySelectorAll('img[onerror]').length, 0);
});

test('marcador: el bot del vivo va sin puesto y avisa de que no cobra', () => {
  const el = mount(finalModel().model).el;
  const bot = boardRows(el, 5)[4];
  assert.equal(text(bot.querySelector('.rs-sb-pos')), '–');
  assert.match(text(bot), /sin premio/);
});

test('marcas de golpes: forma + número + texto accesible, nunca solo color', () => {
  const el = mount(finalModel().model).el;
  const rows = boardRows(el, 5);
  const expected = [
    [['2', 'ring', 'Birdie'], ['4', 'none', null], ['4', 'none', null]],
    [['3', 'none', null], ['2', 'ring2', 'Eagle'], ['6', 'box2', 'Doble bogey']],
    [['4', 'box', 'Bogey'], ['4', 'none', null], ['4', 'none', null]],
    [['1', 'ring2', 'Hoyo en uno'], ['5', 'box', 'Bogey'], ['7', 'box2', '+3 sobre el par']],
    [['5', 'box2', 'Doble bogey'], ['4', 'none', null], ['5', 'box', 'Bogey']],
  ];
  expected.forEach((cells, i) => {
    const tds = rows[i].querySelectorAll('td.rs-sb-cell');
    cells.forEach(([strokes, mark, label], h) => {
      const td = tds[h];
      const where = `fila ${i + 1}, hoyo ${h + 1}`;
      assert.equal(td.getAttribute('data-mark'), mark, where);
      assert.ok(text(td).includes(strokes), `${where}: se ve el número`);
      if (mark === 'none') {
        assert.equal(td.querySelector('.rs-mark') === null, true, `${where}: el par va sin marca`);
        assert.doesNotMatch(text(td), /Birdie|Eagle|Bogey/, where);
      } else {
        assert.ok(td.querySelector(`.rs-mark.rs-mark--${mark}`), `${where}: forma ${mark}`);
        assert.ok(text(td).includes(label), `${where}: texto «${label}»`);
      }
    });
  });
});

test('sin podio de columnas: el puesto va en la cabecera y en la fila; oro, plata y bronce solo en los tres primeros', () => {
  const el = mount(finalModel().model).el;
  for (const gone of ['.rs-podium-cols', '.rs-pod', '.rs-medal', '.rs-ranking']) assert.equal(el.querySelector(gone) === null, true, gone);
  const place = el.querySelector('.rs-verdict .rs-place');
  assert.ok(place, 'número de puesto en la cabecera');
  assert.match(text(place), /1\.º/);
  assert.match(text(el.querySelector('.rs-verdict')), /de 4/);
  const pos = boardRows(el, 5).map((r) => r.querySelector('.rs-sb-pos'));
  assert.deepEqual(pos.map(text), ['1', '2', '3', '4', '–']);
  const medal = (n) => ['gold', 'silver', 'bronze'].find((m) => n.classList.contains(`rs-sb-pos--${m}`)) ?? 'none';
  assert.deepEqual(pos.map(medal), ['gold', 'silver', 'bronze', 'none', 'none']);
  assert.equal(el.querySelectorAll('.rs-sb-pos--gold, .rs-sb-pos--silver, .rs-sb-pos--bronze').length, 3);
});

test('el marcador se puede enfocar con teclado y se anuncia como región', () => {
  const board = mount(finalModel().model).el.querySelector('.rs-board');
  assert.ok(board, 'zona del marcador');
  assert.equal(board.getAttribute('tabindex'), '0');
  assert.equal(board.getAttribute('role'), 'region');
  assert.ok((board.getAttribute('aria-label') ?? '').trim().length > 0);
});

test('final: nivel con barra, XP y «Abrir» compacto; detalles con racha y la tarjeta resumida', () => {
  const el = mount(finalModel().model).el;
  const level = el.querySelector('.rs-level');
  assert.ok(level, 'franja de nivel');
  assert.match(text(level), /¡Nivel 4!/);
  assert.match(text(level), /\+250 XP/);
  assert.ok(level.querySelector('.rs-bar'));
  assert.match(text(level.querySelector('.rs-claim')), /Abrir\s*1/);
  const details = text(el.querySelector('.rs-details'));
  for (const re of [/Total/, /Vs par/, /Birdies/, /Mejor hoyo/, /Racha de 2 victorias/]) assert.match(details, re);
});

// ---------- fondo plano ----------

const EFFECTS = ['.rs-bg', '.rs-rays', '.rs-glow', '.rs-foil', '.rs-parts', '.rs-veil', '.rs-confetti', '.rs-flash', '.rs-sparks'];

test('fondo: ningún elemento de efectos ni clase de fondo en los tres estados', () => {
  const ace = holeModel({ hole: { index: 0, holes: 3, par: 3, strokes: 1, dq: false, distance: null }, card: [{ strokes: 1, par: 3 }, null, null] });
  for (const model of [finalModel().model, ace, waitingModel()]) {
    const el = mount(model).el;
    for (const sel of EFFECTS) assert.equal(el.querySelector(sel) === null, true, `${model.state}: ${sel}`);
    assert.ok(!el.classList.contains('rs--won'), `${model.state}: sin clase de fondo de victoria`);
  }
});

test('fondo: el CSS no tiene efectos, ni degradado detrás, ni nada que gire sin parar', () => {
  for (const sel of EFFECTS) assert.ok(!RULES.some((r) => r.sel.includes(sel)), `regla para ${sel}`);
  assert.doesNotMatch(CSS, /@keyframes rs-(rays|spin|glow|foil|parts|confetti|flash|spark|pulse|beat|float)/);
  const base = [...bodiesOf((r) => r.at == null && r.sel.split(',').some((s) => s.trim() === '.rs')).matchAll(/(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/g)].map((m) => m[1]).join(';');
  assert.ok(base.length > 0, 'fondo explícito');
  assert.doesNotMatch(base, /gradient/, 'fondo liso');
  for (const r of RULES.filter((x) => /animation[^;]*\binfinite\b/.test(x.body))) {
    assert.match(r.sel, /rs-dot/, `animación infinita en ${r.sel}`);
  }
});

// ---------- mismo esqueleto en los tres estados ----------

const ZONES = ['rs-verdict', 'rs-board', 'rs-level', 'rs-details', 'rs-actions'];

test('hole, waiting y final: mismas zonas y en el mismo orden (veredicto, marcador, nivel, detalles, acciones)', () => {
  for (const model of [finalModel().model, holeModel(), waitingModel()]) {
    const el = mount(model).el;
    for (const z of ZONES) assert.equal(el.querySelectorAll(`.${z}`).length, 1, `${model.state}: .${z}`);
    const order = el.querySelectorAll(ZONES.map((z) => `.${z}`).join(', ')).map((n) => ZONES.find((z) => n.classList.contains(z)));
    assert.deepEqual(order, ZONES, `${model.state}: orden`);
    assert.ok(el.querySelector('.rs-verdict #rs-title'), `${model.state}: el título va en el veredicto`);
  }
});

test('hole: el veredicto da el resultado del hoyo, marcador provisional y sin franja de nivel', () => {
  const el = mount(holeModel()).el;
  assert.equal(text(el.querySelector('.rs-verdict #rs-title')), '¡Birdie!');
  assert.match(text(el.querySelector('.rs-verdict')), /2 golpes · par 3/);
  boardRows(el, 2);
  assert.equal(el.querySelector('.rs-level').hidden, true);
});

test('waiting: el marcador muestra tus golpes', () => {
  const el = mount(waitingModel()).el;
  const mine = el.querySelector('.rs-board tbody tr.is-me');
  assert.ok(mine, 'tu fila');
  assert.deepEqual(mine.querySelectorAll('td.rs-sb-cell').map((td) => text(td).match(/\d+/)?.[0]), ['2', '4', '4']);
  assert.match(text(el.querySelector('.rs-verdict')), /Esperando a 1 jugador/);
});

// ---------- cancelada / solo bots ----------

test('partida cancelada o solo con bots: sin marcador inventado, explica la devolución y deja las dos acciones', () => {
  const { model } = finalModel({ status: 'cancelled', me: { position: 1, of: 4, payout: 0, total: 10 }, money: null, gained: null });
  const el = mount(model).el;
  assert.equal(el.querySelectorAll('.rs-sb-row:not(.is-me)').length, 0, 'ninguna fila de otros jugadores');
  for (const name of ['B', 'C', 'D', 'BOT']) assert.doesNotMatch(text(el.querySelector('.rs-board')), new RegExp(`\\b${name}\\b`));
  assert.match(text(el.querySelector('.rs-verdict')), /devuelto la entrada/);
  assert.equal(el.querySelectorAll('.rs-actions button').length, 2);
  assert.ok(el.querySelector('.rs-actions .rs-again'));
  assert.ok(el.querySelector('.rs-actions .rs-exit'));
});

// ---------- móvil ----------

test('móvil: la única zona con scroll es la clasificación; la pantalla cabe en 100dvh sin scroll de página', () => {
  const scrolling = RULES.filter((r) => !safetyNet(r.at) && /overflow(-y)?\s*:\s*(auto|scroll)/.test(r.body));
  assert.ok(scrolling.length > 0, 'alguna zona desplaza');
  for (const r of scrolling) assert.match(r.sel, /\.rs-board/, `solo la clasificación desplaza (${r.sel} @ ${r.at ?? 'base'})`);
  const board = bodiesOf((r) => mobile(r.at) && /\.rs-board\b/.test(r.sel));
  assert.match(board, /overflow-y\s*:\s*auto/);
  assert.match(board, /min-height\s*:\s*0/);
  assert.match(board, /flex\s*:\s*1\b/);
  assert.match(board, /overscroll-behavior\s*:\s*contain/);
  assert.match(board, /touch-action\s*:\s*pan-y/);
  const root = bodiesOf((r) => mobile(r.at) && r.sel.split(',').some((s) => s.trim() === '.rs'));
  assert.match(root, /100dvh/);
  assert.match(root, /overflow\s*:\s*hidden/);
  for (const side of ['top', 'bottom']) assert.match(CSS, new RegExp(`env\\(safe-area-inset-${side}\\)`));
});

test('móvil: acciones de al menos 48 px y texto legal de al menos 11 px', () => {
  const sizes = (re, body) => [...body.matchAll(re)].map((m) => Number(m[1]));
  const buttons = bodiesOf((r) => mobile(r.at) && /\.rs-actions[^,{]*button|\.rs-again|\.rs-exit/.test(r.sel));
  for (const h of sizes(/min-height\s*:\s*(\d+)px/g, buttons)) assert.ok(h >= 48, `botón de ${h}px`);
  const legal = bodiesOf((r) => !safetyNet(r.at) && /\.rs-legal\b/.test(r.sel));
  const fonts = [...sizes(/font-size\s*:\s*(\d+)px/g, legal), ...sizes(/font\s*:[^;]*?(\d+)px/g, legal)];
  assert.ok(fonts.length > 0, 'el legal fija su tamaño');
  for (const f of fonts) assert.ok(f >= 11, `legal a ${f}px`);
});

// ---------- movimiento ----------

test('reduced motion: el bloque existe y deja filas, marcas, barra e interacciones en su valor final', () => {
  const reduced = RULES.filter((r) => /prefers-reduced-motion:\s*reduce/.test(r.at ?? ''));
  assert.ok(reduced.length > 0, 'bloque prefers-reduced-motion');
  const sels = reduced.map((r) => r.sel).join(',');
  for (const cls of ['.rs-sb-row', '.rs-mark', '.rs-bar']) assert.ok(sels.includes(cls), `${cls} en reduced-motion`);
  const body = reduced.map((r) => r.body).join(';');
  assert.match(body, /animation\s*:\s*none/);
  assert.match(body, /transition\s*:\s*none|transform\s*:\s*none/, 'sin desplazamientos ni escala al interactuar');
});

test('reduced motion: los contadores salen ya con su valor final', () => {
  const realMM = globalThis.matchMedia;
  const realRaf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => 0; // nunca avanza: sin movimiento reducido el contador se queda en 0
  try {
    const counts = (el) => el.querySelectorAll('.rs-count').map((n) => [n.dataset.count, text(n)]);
    globalThis.matchMedia = () => ({ matches: false });
    const moving = counts(mount(finalModel().model).el);
    assert.ok(moving.some(([target, shown]) => !shown.includes(Number(target) === 21.6 ? '21.60' : target)), 'control: sin reduced motion cuenta');
    globalThis.matchMedia = (q) => ({ matches: /reduce/.test(q) });
    const still = counts(mount(finalModel().model).el);
    assert.ok(still.length > 0);
    for (const [target, shown] of still) assert.ok(shown.includes(Number(target) === 21.6 ? '21.60' : target), `${shown} ≠ ${target}`);
  } finally {
    globalThis.matchMedia = realMM;
    if (realRaf) globalThis.requestAnimationFrame = realRaf; else delete globalThis.requestAnimationFrame;
  }
});

test('microinteracciones: el hover solo con hover: hover, pulsar escala a 0,97 y las filas no parecen botones', () => {
  const hover = RULES.filter((r) => /\(hover:\s*hover\)/.test(r.at ?? '') && /:hover/.test(r.sel));
  assert.ok(hover.some((r) => /\.rs-actions|\.rs-again|\.rs-exit/.test(r.sel) && /translateY\(-2px\)/.test(r.body)), 'botones suben 2 px');
  for (const r of RULES.filter((x) => !/\(hover:\s*hover\)/.test(x.at ?? '') && /:hover/.test(x.sel))) {
    assert.doesNotMatch(r.body, /transform/, `hover con movimiento fuera de (hover: hover): ${r.sel}`);
  }
  assert.ok(RULES.some((r) => /:active/.test(r.sel) && /scale\(0?\.97\)/.test(r.body)), 'al pulsar, escala 0,97');
  for (const r of RULES.filter((x) => /\.rs-sb-row/.test(x.sel))) assert.doesNotMatch(r.body, /cursor\s*:\s*pointer/, r.sel);
  assert.ok(RULES.some((r) => /\.rs-mark/.test(r.sel) && /scale\(1\.12\)/.test(r.body)), 'la marca crece un 12 %');
});

test('el par de cada columna sale del curso (m.pars): un hoyo sin golpes propios conserva su par', () => {
  // la tarjeta del jugador no tiene el hoyo 2 (desempate o final forzado): su par tiene que seguir en la cabecera
  const { model } = finalModel({ card: [{ strokes: 2, par: 3 }, null, null], pars: [3, 4, 4] });
  const el = mount(model).el;
  const pars = [...el.querySelectorAll('.rs-board thead .rs-sb-hole .rs-sb-par')].map(text);
  assert.equal(pars.length, 3, 'una cabecera de par por hoyo del curso');
  assert.match(pars[1], /4/, 'el hoyo 2 lleva par 4 aunque nadie tenga golpes ahí');
});

// ---------- refuerzo (F): contratos que antes ningún test fijaba ----------

test('final: exactamente un [data-act="again"] (Revancha) y uno de salida, cada uno con su acción', () => {
  const el = mount(finalModel().model).el;
  assert.equal(el.querySelectorAll('[data-act="again"]').length, 1);
  assert.equal(el.querySelectorAll('[data-act="exit"]').length, 1);
});

test('scrollFor: la tabla solo se mueve si tu fila no cabe, y entonces deja 1,5 filas de margen bajo ella', () => {
  assert.equal(scrollFor({ top: 0, height: 40, view: 100 }), 0, 'si cabe, no se mueve');
  assert.equal(scrollFor({ top: 60, height: 40, view: 100 }), 0, 'justo en el borde, no se mueve');
  assert.equal(scrollFor({ top: 80, height: 40, view: 100 }), 80 + 60 - 100, 'fuera: 1,5 filas de margen');
});

test('medidas por CSS: filas de 44 px, Abrir de 44 px, acciones al 50 % y zona de 1180 px como mucho', () => {
  const row = bodiesOf((r) => r.at == null && /^\.rs-sb-row\s*>\s*\*$/.test(r.sel));
  assert.match(row, /height\s*:\s*44px/, 'filas del marcador de 44 px');
  const claim = bodiesOf((r) => r.at == null && /(^|,\s*)\.rs-claim\b(?![:\s>])/.test(r.sel) && !/[:>]/.test(r.sel));
  assert.match(claim, /min-height\s*:\s*44px/, 'Abrir de 44 px');
  const actions = bodiesOf((r) => r.at == null && /^\.rs-actions$/.test(r.sel));
  assert.match(actions, /grid-template-columns\s*:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/, 'Revancha y Lobby, mitad y mitad');
  const ghost = bodiesOf((r) => r.at == null && /\.rs-actions \.ghost$/.test(r.sel));
  assert.match(ghost, /margin-top\s*:\s*0\s*(;|$)/, 'sin el margen global de .ghost: Lobby mide lo mismo que Revancha');
  const layout = bodiesOf((r) => r.at == null && /^\.rs-layout$/.test(r.sel));
  assert.match(layout, /max-width\s*:\s*1180px/, 'zona de 1180 px como mucho');
});

test('legal: ningún media query lo oculta (display/visibility) y siempre va visible', () => {
  const hidden = RULES.filter((r) => /\.rs-legal\b/.test(r.sel) && /(display|visibility)\s*:\s*(none|hidden)/.test(r.body));
  assert.equal(hidden.length, 0, 'el legal no se esconde nunca');
  const el = mount(finalModel().model).el;
  assert.equal(el.querySelector('.rs-legal').hidden, false, 'el legal está visible en el final');
});

test('marcador: el scroll propio de la tabla queda en CSS (overflow) y no en la página', () => {
  const board = bodiesOf((r) => r.at == null && /^\.rs-board$/.test(r.sel));
  assert.match(board, /overflow(-y)?\s*:\s*(auto|scroll)/, 'la tabla se desplaza por dentro');
});

test('coreografía de entrada: tu fila llega la última, su destello va tras ella y las marcas después de las filas', () => {
  const tl = enterTimeline({ rows: 4, me: 1, holes: 3 });
  const last = Math.max(...tl.rows);
  assert.equal(tl.rows[1], last, 'tu fila es la última en entrar');
  assert.equal(tl.flash, tl.rows[1] + ENTER.rowMs, 'el destello va cuando tu fila termina');
  assert.ok(tl.marks[0] >= last + ENTER.rowMs, 'las marcas empiezan cuando acaban las filas');
  for (let i = 1; i < tl.marks.length; i++) assert.ok(tl.marks[i] > tl.marks[i - 1], 'marcas de izquierda a derecha');
  assert.ok(tl.marks[tl.marks.length - 1] + ENTER.markMs <= ENTER.maxMs, 'todo acaba dentro de 1,4 s');
});
