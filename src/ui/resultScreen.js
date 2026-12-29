// Pantalla de resultado única (v2, 02-DOCS/wiki/ftd/pantallas-resultado-v2.md): tres estados con el mismo esqueleto
// (hole, waiting, final) y el aviso de desempate. Zonas, en este orden: veredicto, marcador de golf, nivel, detalles y
// acciones. Capa propia a pantalla completa (.rs), no un .overlay. Los textos salen de resultRules y texts/results.js;
// main.js solo pasa datos. Contrato del modelo: 02-DOCS/wiki/ftd/pantallas-partida-rediseno.md §6.
import './resultScreen.css';
import { t } from '../screens/texts/index.js';
import { readTiebreak } from '../game/courses.js';
import '../screens/texts/results.js';
import { icon } from './icons.js';
import { onControl, swallow } from './keys.js';
import { avatarHtml, coin, esc, fmt, h } from '../screens/shared.js';
import { tierRootClass } from './matchmakingRules.js';
import { gameName, shareMessage, shareResult } from './share.js';
import { installDocHidden } from './matchmakingView.js';
import {
  bestHoleLine, cardStats, cardSummary, holeHero, legalLine, nearMiss, prizeLine, scoreLabel,
  scoreboard, scrollFor, streakLine, verdict, waitingTitle, winnersFirst,
  tiebreakText,
} from './resultRules.js';

const ARM_MS = 900; // los botones no responden hasta que aparecen (toque accidental sobre «Volver a jugar»)
const ARM_REDUCED_MS = 400;
const ENTER_MS = 1700; // vida de .rs--enter: la coreografía acaba antes (ENTER.maxMs)

/**
 * Tiempos de la entrada del final (ms; spec «Animaciones»). El CSS repite los fijos (puesto, título, premio, barra y
 * salto de nivel); filas, destello de tu fila y marcas los pone el JS en `--rs-d`, `--rs-flash` y `--rs-m`.
 */
export const ENTER = Object.freeze({
  maxMs: 1400,
  prizeAt: 300, prizeMs: 800, // el premio cuenta de 300 a 1100 ms
  rowsAt: 300, rowStep: 60, rowsSpan: 400, rowMs: 240, flashMs: 400,
  markStep: 50, marksSpan: 200, markMs: 180,
  barAt: 800, barMs: 400, // la XP cuenta con la barra
});

/**
 * Retrasos de la entrada del marcador. Filas de abajo arriba, cada `rowStep` con un tope total de `rowsSpan`; tu fila
 * (`me`, índice o -1) llega la última y su borde se enciende al llegar. Las marcas, después, de izquierda a derecha.
 * @returns {{ rows: number[], flash: number|null, marks: number[] }}
 */
export function enterTimeline({ rows, me = -1, holes }) {
  const n = Math.max(0, rows);
  const step = n > 1 ? Math.min(ENTER.rowStep, ENTER.rowsSpan / (n - 1)) : 0;
  const order = [];
  for (let i = n - 1; i >= 0; i--) if (i !== me) order.push(i);
  if (me >= 0 && me < n) order.push(me);
  const delays = new Array(n);
  order.forEach((i, k) => { delays[i] = Math.round(ENTER.rowsAt + k * step); });
  const rowsEnd = (n ? Math.max(...delays) : ENTER.rowsAt) + ENTER.rowMs;
  const h = Math.max(0, holes);
  const mStep = h > 1 ? Math.min(ENTER.markStep, ENTER.marksSpan / (h - 1)) : 0;
  return {
    rows: delays,
    flash: me >= 0 && me < n ? delays[me] + ENTER.rowMs : null,
    marks: Array.from({ length: h }, (_, i) => Math.round(rowsEnd + i * mStep)),
  };
}

const reducedMotion = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)').matches : false);
const listNames = new Intl.ListFormat('es');
// capas que pueden quedar encima del resultado: mientras haya una, teclas y clics son suyos (las que se están cerrando no cuentan)
const COVERS = '.sr-root, .overlay, .tut-root, .pause:not(.is-closing), [role="alertdialog"]:not(.is-closing)';
const isCovered = () => !!document.querySelector(COVERS);
const ordinal = (n) => (typeof n === 'number' ? `${n}.º` : '–');

const face = (r, size = 'sm') => avatarHtml({ size, frame: r.frame ?? null, av: r.avatar ?? null, initial: r.name ?? '?' });
const nameOf = (r) => (r.me ? t('results.you') : r.name);

/** Número con los decimales de su valor final (10.8 → «10.80», 12 → «12»). */
const formatCount = (v, target) => (Number.isInteger(target) ? String(Math.round(v)) : v.toFixed(2));

// ---------- marcador de golf ----------

const strokesOf = (card) => (card ?? []).map((x) => x?.strokes ?? null);

/** Filas que entran en el marcador. Tu fila toma los golpes de tu tarjeta si no llegan con la fila. */
function boardSource(m) {
  const mine = (r) => (r.me && !r.byHole && !r.scores ? { ...r, byHole: strokesOf(m.card) } : r);
  const rows = m.state === 'final' ? m.ranking : m.state === 'hole' ? m.standings : null;
  if (rows?.length) return rows.map(mine);
  const total = cardSummary(m.card).total;
  return [{ id: 'me', name: t('results.you'), me: true, position: null, total, byHole: strokesOf(m.card) }];
}

/** Celda de un hoyo: la forma rodea al número; el texto accesible va siempre (nunca solo color). */
function cellHtml(c, markAt = null) {
  const n = c.strokes ?? '–';
  const at = markAt != null ? ` style="--rs-m:${markAt}ms"` : '';
  const num = c.mark === 'none'
    ? `<span class="rs-sb-n">${n}</span>`
    : `<span class="rs-sb-n rs-mark rs-mark--${c.mark}"${at}>${n}</span>`;
  const label = c.label ? `<span class="rs-sr">${esc(c.label)}</span>` : '';
  return `<td class="rs-sb-cell" data-mark="${c.mark}">${num}${label}</td>`;
}

/** `time` (solo en el final): `{ row, flash, marks }` de enterTimeline para esta fila. */
function rowHtml(r, withPrize, time = null) {
  const medal = r.medal !== 'none' ? ` rs-sb-pos--${r.medal}` : '';
  const win = r.winner ? `<span class="rs-sb-win"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg>${esc(t('results.winner'))}</span>` : '';
  const notes = win || r.notes.length ? `<small class="rs-sb-notes">${win}${win && r.notes.length ? ' · ' : ''}${esc(r.notes.join(' · '))}</small>` : '';
  const prize = withPrize ? `<td class="rs-sb-prize">${r.payout ? `+${coin(r.payout)}` : ''}</td>` : '';
  const style = time ? ` style="--rs-d:${time.row}ms${time.flash != null ? `;--rs-flash:${time.flash}ms` : ''}"` : '';
  return `<tr class="rs-sb-row rs-rank${r.me ? ' is-me' : ''}${r.winner ? ' is-winner' : ''}${r.isBot && r.position == null ? ' is-bot' : ''}"${style}>`
    + `<td class="rs-sb-pos${medal}">${r.position ?? '–'}</td>`
    + `<th scope="row" class="rs-sb-name"><span class="rs-sb-who"><span class="rs-sb-nm">${esc(nameOf(r))}</span>`
    + `<span class="rs-sb-av" aria-hidden="true">${face(r, 'xs')}</span></span>${notes}</th>`
    + r.cells.map((c, i) => cellHtml(c, time ? time.marks[i] : null)).join('')
    + `<td class="rs-sb-total">${r.total ?? '–'}</td>${prize}</tr>`;
}

/** Marcador: `{ label, html }`. Sin datos de verdad (partida cancelada) no se inventa ninguna fila. */
function boardHtml(m) {
  if (m.state === 'final' && m.status === 'cancelled') {
    return { label: t('results.podiumTitle'), html: `<p class="rs-board-note">${esc(t('results.cancelledNote'))}</p>` };
  }
  const final = m.state === 'final';
  // los pares vienen del curso (m.pars), nunca de la tarjeta: un hoyo sin golpes propios también tiene par
  const src = boardSource(m);
  const sb = scoreboard({ rows: final ? winnersFirst(src) : src, pars: m.pars ?? [], final });
  const withPrize = final && (sb.hasPay || !!m.money);
  const current = m.state === 'hole' && m.hole.distance == null ? m.hole.index : null;
  const holes = sb.holes.map((x, i) => {
    const cls = ['rs-sb-hole', !final && !m.card?.[i] && 'rs-hole--pending', current === i && 'is-current'].filter(Boolean).join(' ');
    const par = x.par != null ? `<small class="rs-sb-par">${esc(t('results.boardPar', { n: x.par }))}</small>` : '';
    return `<th scope="col" class="${cls}"><span class="rs-sr">${esc(t('results.boardHole', { n: x.n }))}</span><span class="rs-sb-hn" aria-hidden="true">${x.n}</span>${par}</th>`;
  }).join('');
  const label = final ? t('results.podiumTitle') : m.state === 'hole' && m.standings?.length ? t('results.provisionalTitle') : t('results.cardTitle');
  const head = `<tr><th scope="col" class="rs-sb-hpos"><span class="rs-sr">${esc(t('results.boardPos'))}</span><span aria-hidden="true">#</span></th>`
    + `<th scope="col" class="rs-sb-hname">${esc(t('results.boardPlayer'))}</th>${holes}`
    + `<th scope="col" class="rs-sb-htotal">${esc(t('results.boardTotal'))}</th>`
    + `${withPrize ? `<th scope="col" class="rs-sb-hprize">${esc(t('results.boardPrize'))}</th>` : ''}</tr>`;
  // solo el final tiene coreografía de entrada
  const tl = final ? enterTimeline({ rows: sb.rows.length, me: sb.rows.findIndex((r) => r.me), holes: sb.holes.length }) : null;
  const body = sb.rows.map((r, i) => rowHtml(r, withPrize, tl && {
    row: tl.rows[i], flash: r.me ? tl.flash : null, marks: tl.marks,
  })).join('');
  return {
    label,
    html: `<table class="rs-sb"><caption class="rs-sr">${esc(label)}</caption><thead>${head}</thead><tbody>${body}</tbody></table>`,
  };
}

// ---------- nivel y detalles ----------

/**
 * Franja de nivel (solo en el final): nivel, barra, XP ganada y el botón compacto de recompensas.
 * `fading` (las que había antes): ya no quedan recompensas y «Abrir» se desvanece en su sitio, sin botón, para no
 * mover de golpe el resto de la franja.
 */
function levelHtml(m, fading = 0) {
  const g = m.gained;
  let main;
  if (g) {
    const up = g.level.level > g.levelBefore;
    const ratio = Math.max(0, Math.min(1, g.level.into / (g.level.need || 1)));
    main = `<span class="rs-level-n${up ? ' is-up' : ''}">${esc(up ? t('results.levelUp', { n: g.level.level }) : t('results.level', { n: g.level.level }))}</span>`
      + `<span class="rs-bar" aria-hidden="true"><i style="--r:${ratio}"></i></span>`
      + `<b class="rs-xp rs-count" data-count="${g.xp}" data-fmt="xp" data-at="${ENTER.barAt}" data-ms="${ENTER.barMs}">${esc(t('results.xp', { n: g.xp }))}</b>`;
  } else {
    main = `<p class="rs-xp-done">${esc(t('results.xpDone'))}</p>`;
  }
  return main + rewardsHtml(m.pendingRewards, fading);
}

function rewardsHtml(n, fading = 0) {
  const many = (k) => t(k === 1 ? 'results.rewardsOne' : 'results.rewardsMany', { n: k });
  if (n > 0) {
    return `<span class="rs-rewards"><span class="rs-rewards-text">${esc(many(n))}</span>`
      + `<button type="button" class="rs-claim" data-act="claim">${icon('coins')}${esc(t('results.rewardsOpen', { n }))}</button></span>`;
  }
  if (!(fading > 0)) return '';
  // los textos van en atributos (los pinta el CSS): ni se leen, ni se pulsan, ni se enfocan
  return `<span class="rs-rewards rs-rewards--gone" aria-hidden="true">`
    + `<span class="rs-rewards-text" data-ghost="${esc(many(fading))}"></span>`
    + `<span class="rs-claim-ghost" data-ghost="${esc(t('results.rewardsOpen', { n: fading }))}">${icon('coins')}</span></span>`;
}

/** Detalles: resumen de tu tarjeta en una línea; desempate, racha, prestigio y último hoyo en la segunda. */
function detailsHtml(m) {
  const stats = cardStats(m.card);
  const first = stats.length
    ? `<p class="rs-total">${stats.map((s) => `<span>${esc(s.label)} <b>${esc(s.value)}</b></span>`).join('')}</p>`
    : '';
  const more = [];
  if (m.state === 'final') {
    if (m.tiebreak) {
      more.push(`<span class="rs-line rs-line--tie">${esc(t('results.cardTiebreak', { r: tiebreakText(readTiebreak(m.tiebreak.mine)) }))} · ${esc(t('results.tiebreakPos', { n: m.tiebreak.position }))}</span>`);
    }
    const streak = streakLine(m.streak);
    if (streak) more.push(`<span class="rs-line rs-line--streak">${icon('fire')}${esc(streak)}</span>`);
    if (m.prestige) {
      more.push(`<span class="rs-line rs-line--prestige"${m.prestige.style ? ` style="${esc(m.prestige.style)}"` : ''}>${icon('star')}${esc(t('results.prestige', { name: m.prestige.name }))}</span>`);
    }
    const last = m.lastHole;
    if (last) {
      more.push(`<span class="rs-line rs-strip">${esc(last.dq ? t('results.holeStripDq', { n: last.strokes }) : t('results.holeStrip', { label: scoreLabel(last.strokes, last.par) }))}</span>`);
    }
  }
  return first + (more.length ? `<p class="rs-more">${more.join('')}</p>` : '');
}

function pendingHtml(pending) {
  return pending
    .map((p) => `<li data-id="${esc(p.id)}">${face(p, 'xs')}<span>${esc(p.name)}</span><span class="rs-playing"><i class="rs-dot"></i>${esc(t('results.playing'))}</span></li>`)
    .join('');
}

function waitSecs(clock) {
  if (!clock) return null;
  return Math.max(0, clock.secs - Math.floor((Date.now() - clock.at) / 1000));
}

/** Textos de la espera que cambian en el sitio. '' = no se enseña. */
function waitTexts(m) {
  const secs = waitSecs(m.clock);
  return {
    clock: secs > 0 ? t('results.waitClock', { s: secs }) : '',
    prov: m.provisional ? t('results.provisional', { n: m.provisional.position }) : '',
    note: [m.tiebreakers?.length && t('results.waitTiebreak', { names: listNames.format(m.tiebreakers) }), t('results.waitNote'), m.round === 'open' && t('results.waitNoteOpen'), m.round === 'done' && t('results.waitNoteDone')].filter(Boolean).join(' '),
  };
}

function btn(act, cls, html) {
  return `<button type="button" class="${cls}" data-act="${act}">${html}</button>`;
}

/** Botón de compartir (hoyo en uno y final): hoja nativa en móvil, copia el enlace en escritorio. */
const shareBtn = () => btn('share', 'rs-share secondary', `${icon('upload')}<span class="rs-share-label">${esc(t('results.share'))}</span>`);

/** Comparte el resultado y, si no hubo hoja nativa, lo dice en el propio botón unos segundos. */
async function onShare(m, button) {
  const r = await shareResult(shareMessage(m, gameName()));
  const label = button?.querySelector?.('.rs-share-label');
  if (!label || (r !== 'copied' && r !== 'failed')) return;
  label.textContent = t(r === 'copied' ? 'results.shareCopied' : 'results.shareFailed');
  setTimeout(() => { label.textContent = t('results.share'); }, 2500);
}

// ---------- derivados del modelo ----------

function finalInfo(m) {
  const near = m.status === 'settled'
    ? nearMiss({ myTotal: m.me.total, winnerTotal: m.winnerTotal, tiebreak: m.tiebreak })
    : null;
  const best = !near && m.status !== 'cancelled' && m.me.position > 1
    ? bestHoleLine({ myTotal: m.me.total, winnerTotal: m.winnerTotal, card: m.card })
    : null;
  const v = verdict({ status: m.status, position: m.me.position, total: m.me.of, payout: m.me.payout, nearMiss: near });
  const prize = prizeLine({ status: m.status, payout: m.me.payout, pot: m.money?.pot ?? 0 });
  return { near, best, v, prize };
}

function actionsHtml(m) {
  // con la ronda abierta salir tiene coste: no es el botón principal (ni lo pulsa Enter)
  if (m.state === 'waiting') return btn('exit', `rs-exit ${m.round === 'open' ? 'ghost' : 'primary'}`, `${icon('back')}${esc(t('results.exit'))}`);
  if (m.state === 'hole') {
    const a = m.actions ?? {};
    const out = [];
    if (m.mode === 'free') {
      if (a.nextNumber != null) out.push(btn('next', 'rs-next-hole primary', `${esc(t('results.nextHoleN', { n: a.nextNumber }))}${icon('next')}`));
      out.push(btn('retry', `rs-retry ${a.nextNumber != null ? 'secondary' : 'primary'}`, `${icon('restart')}${esc(t('results.retryHole'))}`));
      out.push(btn('map', 'rs-map secondary', `${icon('map')}${esc(t('results.otherMap'))}`));
      out.push(btn('exit', 'rs-exit ghost', `${icon('back')}${esc(t('results.exit'))}`));
    } else {
      out.push(btn('next', 'rs-next-hole primary', `${esc(t('results.nextHole'))}${icon('next')}`));
    }
    if (shareMessage(m)) out.push(shareBtn());
    return out.join('');
  }
  // final: Volver a jugar (icono y texto, sin precio), Compartir (si hay algo que presumir) y Lobby
  return [
    btn('again', 'rs-again primary', `${icon('restart')}${esc(t('results.again'))}`),
    shareMessage(m) ? shareBtn() : '',
    btn('exit', 'rs-exit ghost', `${icon('back')}${esc(t('results.lobby'))}`),
  ].join('');
}

/** Contenido de cada zona para el modelo dado. */
function slots(m) {
  if (m.state === 'final') {
    const { near, best, v, prize } = finalInfo(m);
    const line = best ?? (near !== v.title ? near : null);
    const prizeBody = prize.kind === 'win'
      ? `<span class="rs-money"><span class="rs-plus">+</span>${icon('coin', { cls: 'coin' })}<b class="rs-count" data-count="${m.me.payout}" data-at="${ENTER.prizeAt}" data-ms="${ENTER.prizeMs}">${fmt(m.me.payout)}</b></span>`
      : prize.kind === 'pot'
        ? `<span class="rs-pot">${esc(prize.label)} ${coin(prize.amount)}</span>`
        : `<span class="rs-note-line">${esc(prize.label)}</span>`;
    const lineBody = line && prize.kind !== 'win' ? `<span class="rs-near">${esc(line)}</span>` : '';
    // el número de puesto de la cabecera no lleva color de medalla (solo las filas del marcador)
    const place = v.tone === 'refund'
      ? `<span class="rs-place-icon" aria-hidden="true">${icon('coins')}</span>`
      : `<b class="rs-place-n">${ordinal(m.me.position)}</b><span class="rs-place-of">${esc(t('results.placeOf2', { total: m.me.of }))}</span>`;
    return {
      head: {
        place,
        kicker: v.kicker,
        title: v.title,
        sub: '',
        prize: prizeBody + lineBody,
        live: prize.kind === 'win' ? t('results.livePrize', { n: fmt(m.me.payout) }) : [prize.label, line].filter(Boolean).join('. '),
        extra: '',
      },
      board: boardHtml(m),
      level: levelHtml(m),
      details: detailsHtml(m),
      legal: legalLine({ mode: m.mode, ...(m.money ?? {}), cancelled: m.status === 'cancelled' }),
      tone: v.tone,
    };
  }
  if (m.state === 'waiting') {
    return {
      head: {
        place: `<span class="rs-place-icon" aria-hidden="true">${icon('hourglass')}</span>`,
        kicker: t('results.kickerLive'),
        title: waitingTitle(m.pending.length),
        sub: '',
        prize: '',
        extra: '<ul class="rs-pending"></ul><p class="rs-clock"></p><p class="rs-prov"></p>', // lo rellena paintWaiting()
        live: listNames.format(m.pending.map((p) => p.name)),
      },
      board: boardHtml(m),
      level: '', // sin franja de nivel hasta el final
      details: detailsHtml(m),
      legal: '',
      tone: 'wait',
    };
  }
  const hole = holeHero({ strokes: m.hole.strokes, par: m.hole.par, dq: m.hole.dq, distance: m.hole.distance });
  const kicker = m.mode === 'free' ? t('results.kickerFree') : t('results.kickerHole', { n: m.hole.index + 1, total: m.hole.holes });
  return {
    head: { place: '', kicker, title: hole.title, sub: hole.sub, prize: '', extra: '', live: '' },
    board: boardHtml(m),
    level: '',
    details: detailsHtml(m),
    legal: '',
    tone: hole.tone,
  };
}

const SKELETON = `
  <p class="rs-live" aria-live="polite"></p>
  <div class="rs-layout">
    <header class="rs-verdict">
      <div class="rs-place"></div>
      <div class="rs-verdict-body">
        <p class="rs-kicker"></p>
        <h1 id="rs-title" class="rs-title"></h1>
        <p class="rs-sub"></p>
        <div class="rs-prize"></div>
        <div class="rs-extra"></div>
      </div>
    </header>
    <div class="rs-main">
      <section class="rs-board" role="region" tabindex="0"></section>
      <section class="rs-level rs-progress"></section>
      <section class="rs-details rs-card"><div class="rs-details-body"></div><p class="rs-note" hidden></p></section>
    </div>
    <footer class="rs-actions"></footer>
    <p class="rs-legal"></p>
  </div>`;

/**
 * Monta la pantalla. `model.hooks` (opcional) recibe los efectos de sonido: `{ enter, medal, coins }`.
 * Si el nodo sale del documento (el router repinta), la pantalla se destruye sola: ni teclas ni `update` la reviven.
 * @returns {{ el: HTMLElement, isOpen: boolean, busy: boolean, update(model): void, close(): void }}
 */
export function mountResultScreen(root, model) {
  installDocHidden();
  let m = model;
  const closeCb = model.onClose;
  let open = true;
  let armed = false;
  let lastState = null;
  const timers = new Set();
  const later = (fn, ms) => {
    const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
    id?.unref?.();
    timers.add(id);
    return id;
  };
  const cancel = (id) => { clearTimeout(id); timers.delete(id); };
  let armTimer = null;
  let enterTimer = null;

  const el = h(`<div class="rs" role="dialog" aria-modal="true" aria-labelledby="rs-title" tabindex="-1">${SKELETON}</div>`);
  const $ = (sel) => el.querySelector(sel);

  // ---------- cuenta de números ----------
  function setCount(node, value, target) {
    node.textContent = node.dataset.fmt === 'xp' ? t('results.xp', { n: Math.round(value) }) : formatCount(value, target);
  }
  /** Cada contador cuenta en su tramo de la entrada (`data-at`, `data-ms`); adelantar la entrada lo deja en su valor. */
  function startCounts() {
    const nodes = el.querySelectorAll('.rs-count');
    const instant = reducedMotion() || el.classList.contains('rs--skip');
    for (const node of nodes) {
      const target = Number(node.dataset.count);
      if (instant || !(target > 0) || typeof requestAnimationFrame !== 'function') { setCount(node, target, target); continue; }
      const at = Number(node.dataset.at) || 0;
      const dur = Number(node.dataset.ms) || ENTER.prizeMs;
      let t0 = null;
      const step = () => {
        if (!open || !node.isConnected) return;
        if (t0 == null) t0 = Date.now();
        const k = el.classList.contains('rs--skip') ? 1 : Math.min(1, (Date.now() - t0) / dur);
        setCount(node, target * (1 - (1 - k) ** 3), target);
        if (k < 1) requestAnimationFrame(step);
      };
      setCount(node, 0, target);
      if (at > 0) later(() => requestAnimationFrame(step), at);
      else requestAnimationFrame(step);
    }
  }

  /** Un clic o una tecla durante la entrada la adelanta: animaciones y contadores a su valor final. */
  function skipEnter() {
    if (el.classList.contains('rs--skip')) return;
    el.classList.add('rs--skip');
    for (const node of el.querySelectorAll('.rs-count')) {
      const target = Number(node.dataset.count);
      setCount(node, target, target);
    }
  }

  // ---------- pintado ----------
  function arm() {
    armed = false;
    cancel(armTimer); // el de un estado anterior desbloquearía este antes de tiempo
    armTimer = later(() => { armed = true; el.classList.remove('is-arming'); }, reducedMotion() ? ARM_REDUCED_MS : ARM_MS);
    el.classList.add('is-arming');
  }

  function paintAll() {
    const s = slots(m);
    const tone = s.tone;
    el.className = `rs rs--${m.state} rs--tone-${tone} ${tierRootClass(m.tier)} rs--enter${el.classList.contains('rs--skip') ? ' rs--skip' : ''}`;
    const place = $('.rs-place');
    place.innerHTML = s.head.place;
    place.hidden = !s.head.place;
    paintHead(s);
    paintBoard(s);
    const level = $('.rs-level');
    level.innerHTML = s.level;
    level.hidden = !s.level; // la franja de nivel solo existe en el final
    paintDetails(s);
    const note = $('.rs-note');
    if (m.state !== 'waiting') { note.textContent = ''; note.hidden = true; }
    paintActions();
    const legal = $('.rs-legal');
    legal.textContent = s.legal;
    legal.hidden = !s.legal;
    if (m.state === 'waiting') paintWaiting();
    startCounts();
    scrollToMe();
  }

  // lo último que se escribió en el marcador y en los detalles: en la espera se repinta cada segundo y solo se
  // reescribe si cambia el HTML (así no se pierde el desplazamiento ni el foco de la tabla)
  let paintedBoard = null;
  let paintedDetails = null;

  function paintBoard(s) {
    const board = $('.rs-board');
    board.setAttribute('aria-label', s.board.label);
    if (s.board.html === paintedBoard) return;
    paintedBoard = s.board.html;
    board.innerHTML = s.board.html;
  }

  function paintDetails(s) {
    if (s.details !== paintedDetails) {
      paintedDetails = s.details;
      $('.rs-details-body').innerHTML = s.details;
    }
    $('.rs-details').hidden = !s.details && m.state !== 'waiting'; // en la espera lleva el aviso de salir
  }

  /** Si tu fila no se ve, la caja del marcador (y solo ella) se desplaza hasta enseñarla. */
  function scrollToMe() {
    const board = $('.rs-board');
    const row = board.querySelector('tr.is-me');
    if (!row) return;
    const geo = { top: row.offsetTop, height: row.offsetHeight, view: board.clientHeight };
    if (!Object.values(geo).every(Number.isFinite) || !(geo.view > 0)) return;
    board.scrollTop = scrollFor(geo);
  }

  function paintActions() {
    $('.rs-actions').innerHTML = actionsHtml(m);
    lock();
  }

  function paintHead(s) {
    $('.rs-kicker').textContent = s.head.kicker;
    $('.rs-title').textContent = s.head.title;
    const sub = $('.rs-sub');
    sub.textContent = s.head.sub;
    sub.hidden = !s.head.sub;
    $('.rs-prize').innerHTML = s.head.prize;
    $('.rs-extra').innerHTML = s.head.extra;
    announce(s);
  }

  /** Única región anunciada: solo se toca si cambia el texto (ni el reloj ni el contador del premio pasan por aquí). */
  function announce(s) {
    const text = [s.head.kicker, s.head.title, s.head.sub, s.head.live].filter(Boolean).join('. ');
    const live = $('.rs-live');
    if (live.textContent !== text) live.textContent = text;
  }

  /** Lo que cambia durante la espera (también la primera vez): quién falta, reloj, posición provisional y aviso. */
  function paintWaiting() {
    const list = $('.rs-pending');
    const ids = m.pending.map((p) => p.id).join(',');
    if (list.dataset.ids !== ids) {
      list.innerHTML = pendingHtml(m.pending);
      list.dataset.ids = ids;
    }
    for (const [key, text] of Object.entries(waitTexts(m))) {
      const node = $(`.rs-${key}`);
      node.hidden = !text;
      if (node.textContent !== text) node.textContent = text;
    }
  }

  function updateWaiting(prev) {
    // sin recrear la raíz ni los nodos; los botones solo cambian si cambia lo que cuesta salir
    const s = slots(m);
    $('.rs-title').textContent = s.head.title;
    paintBoard(s);
    paintDetails(s);
    paintWaiting();
    announce(s);
    if (prev.round !== m.round) {
      paintActions();
      arm(); // «Salir» ha cambiado: un Enter que iba a otra cosa no puede pulsarlo
      if (!isCovered()) el.focus?.();
    }
  }

  /** Botón que pulsa Enter fuera de los controles. En la espera ninguno: salir siempre se elige a propósito. */
  const mainButton = () => (m.state === 'waiting' ? null : $('.rs-actions .primary'));

  // el foco que pone el script no cuenta como del usuario (no enciende el brillo de Revancha)
  let scriptedFocus = false;
  function focusMain() {
    scriptedFocus = true;
    try { (mainButton() ?? el).focus?.(); } finally { scriptedFocus = false; }
  }

  /** Brillo de Revancha solo con foco de usuario real (clase is-kfocus); el hover va por su propia regla CSS. */
  function onFocusIn(e) {
    if (scriptedFocus || !e.target?.classList?.contains('rs-again')) return;
    e.target.classList.add('is-kfocus');
  }
  function onFocusOut(e) {
    e.target?.classList?.remove?.('is-kfocus');
  }

  /** Vuelve a bloquear los botones. El foco perdido vuelve a la pantalla, nunca al botón principal (la revancha). */
  function rearm() {
    arm();
    const active = document.activeElement;
    if (!el.contains(active) || active === mainButton()) el.focus?.();
  }

  // el bloqueo cuenta desde que desaparece la capa que tapaba el resultado, no desde que se pide cerrarla
  let covered = isCovered();
  const coverWatch = new MutationObserver(() => {
    if (!alive() || covered === isCovered()) return;
    covered = !covered;
    if (!covered) rearm();
  });

  function enterFinal() {
    m.hooks?.enter?.(m);
    later(() => m.hooks?.medal?.(m), 200);
    if ((m.me?.payout ?? 0) > 0) later(() => m.hooks?.coins?.(m), 700);
  }

  function render(prev = null) {
    const stateChanged = lastState !== m.state;
    if (!stateChanged && m.state === 'waiting') {
      updateWaiting(prev);
      return;
    }
    const hadFocus = el.contains(document.activeElement);
    el.classList.remove('rs--skip');
    paintAll();
    arm();
    cancel(enterTimer);
    enterTimer = later(() => el.classList.remove('rs--enter'), ENTER_MS);
    if (m.state === 'final' && stateChanged) enterFinal();
    lastState = m.state;
    if (stateChanged || hadFocus) focusMain();
  }

  // ---------- eventos ----------
  let busy = null; // acción en marcha ('claim', 'again'…): mientras dura, ninguna otra se ejecuta
  function lock() {
    el.querySelectorAll('[data-act]').forEach((b) => { b.disabled = !!busy; });
  }
  // Q2: el clic llega al soltar (Espacio o puntero). Cuenta el estado con el que empezó la pulsación, no el de al soltar.
  // null = no hay pulsación pendiente (clic programado o de teclado): manda el estado actual.
  let pressOk = null;
  function onPointerDown() { pressOk = armed; }

  async function onClick(e) {
    if (!alive() || isCovered()) { e.preventDefault?.(); return; } // p. ej. el clic de una tecla con el foco aún en un botón tapado
    const target = e.target?.closest?.('[data-act]');
    const startedArmed = pressOk ?? armed;
    pressOk = null;
    // durante la entrada, un toque solo adelanta las animaciones y nunca dispara un botón; lo mismo si empezó bloqueado
    if (!armed || !startedArmed) {
      skipEnter();
      if (target) { e.preventDefault?.(); e.stopPropagation?.(); }
      return;
    }
    if (!target || busy) return;
    const act = target.dataset.act;
    const a = m.actions ?? {};
    const fn = { again: a.onAgain, exit: a.onExit, next: a.onNext, retry: a.onRetry, map: a.onMap, claim: a.onClaim, share: () => onShare(m, target) }[act];
    busy = act;
    lock();
    try {
      const left = await fn?.();
      if (open && act === 'claim' && typeof left === 'number') {
        const had = m.pendingRewards;
        m = { ...m, pendingRewards: left };
        // solo cambia el bloque de recompensas: la barra y la XP no vuelven a animarse
        const old = $('.rs-level .rs-rewards');
        const html = rewardsHtml(left, left > 0 ? 0 : had);
        if (old && html) old.replaceWith(h(html));
        else if (old) old.remove();
        else $('.rs-level').innerHTML = levelHtml(m);
      }
    } catch (err) {
      console.error('[gcb] resultado:', err); // la pantalla sigue ahí y se puede repetir
    } finally {
      busy = null;
      if (open) {
        lock();
        if (act === 'claim' && !isCovered()) rearm(); // aún tapado: lo hace coverWatch al destaparse
      }
    }
  }

  function onKey(e) {
    if (!alive() || isCovered()) return; // la tecla es de la capa de encima
    const { code } = e;
    if (code !== 'Escape' && code !== 'Space' && code !== 'Enter') return;
    // Q2: si Espacio empieza con el bloqueo puesto, su clic (al soltar) no cuenta aunque ya esté desbloqueado
    if (code === 'Space') { if (!e.repeat) pressOk = armed; } else pressOk = null;
    // Espacio no llega nunca al juego (alternaría la vista del mapa), tampoco con una acción en marcha
    if (code === 'Space') swallow(e);
    if (busy) return;
    if (!armed) skipEnter();
    // Espacio sobre el marcador solo desplaza la tabla: no pulsa nada, así que el navegador lo gestiona
    if (code === 'Space' && onBoard(e)) return;
    if (e.repeat) { // tecla mantenida desde otra pantalla: con el foco en un botón, el navegador generaría el clic
      e.preventDefault();
      swallow(e);
    } else if (code === 'Space') {
      if (!onControl(e)) e.preventDefault(); // en un control, el navegador lo pulsa
    } else if (code === 'Escape') {
      e.preventDefault();
      swallow(e); // no abre la pausa del juego de detrás
    } else if (!onControl(e)) {
      // Q1: Enter fuera de un control no pulsa nada (la revancha cuesta monedas). Con el foco en un botón, lo pulsa el navegador.
      e.preventDefault();
      swallow(e);
    }
  }

  /** La tecla sale del marcador o de algo dentro de él. */
  function onBoard(e) {
    const board = $('.rs-board');
    return !!board && (e.target === board || board.contains(e.target));
  }

  function close() {
    if (!open) return;
    open = false;
    coverWatch.disconnect();
    window.removeEventListener('keydown', onKey, true);
    el.removeEventListener('click', onClick);
    el.removeEventListener('pointerdown', onPointerDown);
    el.removeEventListener('focusin', onFocusIn);
    el.removeEventListener('focusout', onFocusOut);
    for (const id of timers) clearTimeout(id);
    timers.clear();
    el.remove();
    closeCb?.();
  }

  /** Sigue abierta y en el documento. Si el nodo se quedó fuera, se destruye aquí mismo. */
  function alive() {
    if (open && !el.isConnected) close();
    return open;
  }

  el.addEventListener('click', onClick);
  el.addEventListener('pointerdown', onPointerDown);
  el.addEventListener('focusin', onFocusIn);
  el.addEventListener('focusout', onFocusOut);
  window.addEventListener('keydown', onKey, true);
  root.append(el);
  coverWatch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  render();

  return {
    el,
    get isOpen() { return alive(); },
    get busy() { return !!busy; },
    update(next) {
      if (!alive()) return;
      const prev = m;
      m = next;
      render(prev);
    },
    close,
  };
}

/**
 * Aviso de empate (rediseño de B): sigue siendo un .overlay corto. `autoSecs` pinta una barra que se vacía en ese
 * tiempo; la cuenta atrás en sí la lleva quien llama.
 */
export function tiebreakNotice({ tier, tied, total, meTied, autoSecs = null, onPlay }) {
  installDocHidden();
  const vs = tied.map((p) => `<span class="rs-tie-seat${p.me ? ' me' : ''}">${face(p, 'sm')}<small>${esc(nameOf(p))}</small></span>`).join(`<em>${esc(t('results.tieVs'))}</em>`);
  const names = listNames.format(tied.map(nameOf));
  const text = `${t(meTied ? 'results.tieNamesMe' : 'results.tieNames', { names })} ${t('results.tieRules')}`;
  const el = h(`
    <div class="overlay rs-tie ${tierRootClass(tier)}" role="alertdialog" aria-modal="true" aria-labelledby="rs-tie-title">
      <div class="card rs-tie-card">
        <div class="rs-tie-vs">${vs}</div>
        <h2 id="rs-tie-title" class="score-title">${esc(t('results.tieTitle', { total }))}</h2>
        <p class="sub">${esc(text)}</p>
        <button type="button" class="primary next rs-tie-play">${esc(t(meTied ? 'results.tiePlay' : 'results.tieWatch'))}${icon('next')}</button>
        ${autoSecs ? `<span class="rs-tie-bar" aria-hidden="true"><i style="animation-duration:${autoSecs}s"></i></span>` : ''}
      </div>
    </div>`);
  let went = false;
  el.querySelector('.rs-tie-play').addEventListener('click', () => {
    if (went) return;
    went = true;
    onPlay?.();
  });
  return el;
}
