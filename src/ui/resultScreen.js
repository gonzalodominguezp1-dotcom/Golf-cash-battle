// Pantalla de resultado única («podio de neón»): tres estados del mismo layout (hole, waiting, final) y el aviso de
// desempate. Capa propia a pantalla completa (.rs), no un .overlay. Los textos salen de resultRules y texts/results.js;
// main.js solo pasa datos. Contrato del modelo: 02-DOCS/wiki/ftd/pantallas-partida-rediseno.md §6.
import './resultScreen.css';
import { t } from '../screens/texts/index.js';
import '../screens/texts/results.js';
import { icon } from './icons.js';
import { onControl, swallow } from './keys.js';
import { avatarHtml, coin, esc, fmt, h } from '../screens/shared.js';
import { tierRootClass } from './matchmakingRules.js';
import { installDocHidden } from './matchmakingView.js';
import {
  againLabel, bestHoleLine, cardSummary, holeHero, legalLine, nearMiss, podiumOrder, prizeLine, scoreLabel, scoreTone, streakLine,
  verdict, waitingTitle,
} from './resultRules.js';

const ARM_MS = 900; // los botones no responden hasta que aparecen (toque accidental sobre «Revancha»)
const ARM_REDUCED_MS = 400;
const ENTER_MS = 1700;
const COUNT_MS = 900;
const CONFETTI = 48;
const SPARKS = 24;
const PARTS = 8;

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

// ---------- trozos de HTML ----------

function medalHtml(medal, content) {
  return `<div class="rs-medal rs-medal--${medal}" aria-hidden="true"><span>${content}</span></div>`;
}

function cardHtml(card, { current = null, tiebreak = null, lastHole = null } = {}) {
  const cells = (card ?? []).map((hole, i) => {
    const mark = current === i ? ' is-current' : '';
    if (!hole) {
      return `<li class="rs-hole rs-hole--pending${mark}"><span class="rs-hole-n">${esc(t('results.cardHole', { n: i + 1 }))}</span><b>–</b><small>${esc(t('results.cardPending'))}</small></li>`;
    }
    return `<li class="rs-hole tone-${scoreTone(hole.strokes, hole.par)}${mark}">
      <span class="rs-hole-n">${esc(t('results.cardHole', { n: i + 1 }))}</span>
      <b>${hole.strokes}</b>
      <small>${esc(scoreLabel(hole.strokes, hole.par))}</small>
      <i>${esc(t('results.cardPar', { n: hole.par }))}</i>
    </li>`;
  });
  if (tiebreak) {
    cells.push(`<li class="rs-hole rs-hole--tie"><span class="rs-hole-n">${esc(t('results.cardTiebreak', { d: tiebreak.mine.toFixed(2) }))}</span><b>${ordinal(tiebreak.position)}</b><small>${esc(t('results.tiebreakPos', { n: tiebreak.position }))}</small></li>`);
  }
  const sum = cardSummary(card);
  const total = sum.best
    ? `<div class="rs-total"><span>${esc(t('results.cardTotal'))} <b>${sum.total}</b></span><span>${esc(t('results.cardVsPar'))} <b>${esc(sum.vsPar)}</b></span><span>${esc(t('results.cardBirdies'))} <b>${sum.birdies}</b></span></div>`
    : '';
  const strip = lastHole
    ? `<p class="rs-strip">${esc(lastHole.dq ? t('results.holeStripDq', { n: lastHole.strokes }) : t('results.holeStrip', { label: scoreLabel(lastHole.strokes, lastHole.par) }))}</p>`
    : '';
  return `<h3 class="rs-h3">${esc(t('results.cardTitle'))}</h3><ul class="rs-holes">${cells.join('')}</ul>${total}${strip}`;
}

function rankRow(r) {
  const extra = r.tiebreak != null ? ` · ${r.tiebreak.toFixed(2)} m` : '';
  const scores = r.scores ? r.scores.join(' · ') : '';
  return `<li class="rs-rank${r.me ? ' me' : ''}${r.isBot && typeof r.position !== 'number' ? ' is-bot' : ''}">
    <span class="rs-rank-pos">${typeof r.position === 'number' ? r.position : '–'}</span>
    ${face(r, 'xs')}
    <span class="rs-rank-name">${esc(nameOf(r))}${r.isBot && typeof r.position !== 'number' ? `<small>${esc(t('results.botTag'))}</small>` : ''}</span>
    <span class="rs-rank-scores">${esc(scores)}${esc(extra)}</span>
    <b>${r.total ?? '–'}</b>
    ${r.payout ? `<span class="rs-rank-pay">+${coin(r.payout)}</span>` : ''}
  </li>`;
}

function podiumHtml(ranking) {
  const { podium, meOutside } = podiumOrder(ranking);
  const cols = podium
    .map((r) => `<li class="rs-pod rs-pod--${r.position}${r.me ? ' me' : ''}" style="--c:${esc(r.color ?? '#fff')}">
      ${face(r, 'sm')}
      <span class="rs-pod-name">${esc(nameOf(r))}</span>
      <b class="rs-pod-total">${r.total ?? '–'}</b>
      ${r.payout ? `<span class="rs-pod-pay">+${coin(r.payout)}</span>` : ''}
      <span class="rs-pod-base"><span>${r.position}</span></span>
    </li>`)
    .join('');
  const mine = meOutside ? `<ol class="rs-me-row">${rankRow(meOutside)}</ol>` : '';
  const full = `<details class="rs-ranking"><summary>${esc(t('results.rankingOpen'))}</summary><ol>${ranking.map(rankRow).join('')}</ol></details>`;
  return `<h3 class="rs-h3">${esc(t('results.podiumTitle'))}</h3><ol class="rs-podium-cols">${cols}</ol>${mine}${full}`;
}

function provisionalHtml(rows) {
  return `<h3 class="rs-h3">${esc(t('results.provisionalTitle'))}</h3><ol class="rs-rankings">${rows.map(rankRow).join('')}</ol>`;
}

function progressHtml(m) {
  const parts = [];
  const g = m.gained;
  if (g) {
    const up = g.level.level > g.levelBefore;
    const ratio = Math.max(0, Math.min(1, g.level.into / (g.level.need || 1)));
    parts.push(`<div class="rs-xp">
      <div class="rs-xp-head"><b class="rs-count" data-count="${g.xp}" data-fmt="xp">${esc(t('results.xp', { n: g.xp }))}</b><span class="${up ? 'is-up' : ''}">${esc(up ? t('results.levelUp', { n: g.level.level }) : t('results.level', { n: g.level.level }))}</span></div>
      <span class="rs-bar"><i style="--r:${ratio}"></i></span>
    </div>`);
  } else {
    parts.push(`<p class="rs-xp-done">${esc(t('results.xpDone'))}</p>`);
  }
  if (m.prestige) parts.push(`<p class="rs-line rs-line--prestige" ${m.prestige.style ? `style="${esc(m.prestige.style)}"` : ''}>${icon('star')}<span>${esc(t('results.prestige', { name: m.prestige.name }))}</span></p>`);
  const streak = streakLine(m.streak);
  if (streak) parts.push(`<p class="rs-line rs-line--streak">${icon('fire')}<span>${esc(streak)}</span></p>`);
  if (m.pendingRewards > 0) {
    parts.push(`<div class="rs-rewards"><span>${icon('coins')}${esc(t(m.pendingRewards === 1 ? 'results.rewardsOne' : 'results.rewardsMany', { n: m.pendingRewards }))}</span><button type="button" class="rs-claim" data-act="claim">${esc(t('results.rewardsOpen'))}</button></div>`);
  }
  return `<h3 class="rs-h3">${esc(t('results.progressTitle'))}</h3>${parts.join('')}`;
}

function goalHtml(goal) {
  if (!goal) return '';
  return `<h3 class="rs-h3">${esc(t('results.nextTitle'))}</h3>
    <div class="rs-goal"><span class="rs-goal-thumb" data-skin-id="${esc(goal.skinId)}">${goal.thumbHtml ?? ''}</span>
      <div class="rs-goal-text"><b>${esc(goal.name)}</b><span>${esc(goal.text)}</span><span class="rs-bar"><i style="--r:${Math.max(0, Math.min(1, goal.ratio))}"></i></span></div>
    </div>`;
}

function pendingHtml(pending) {
  return pending
    .map((p) => `<li data-id="${esc(p.id)}">${face(p, 'sm')}<span>${esc(p.name)}</span><span class="rs-playing"><i class="rs-dot"></i>${esc(t('results.playing'))}</span></li>`)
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
    note: [t('results.waitNote'), m.round === 'open' && t('results.waitNoteOpen'), m.round === 'done' && t('results.waitNoteDone')].filter(Boolean).join(' '),
  };
}

function btn(act, cls, html) {
  return `<button type="button" class="${cls}" data-act="${act}">${html}</button>`;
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
    return out.join('');
  }
  const again = againLabel(m.tier);
  return [
    btn('again', 'rs-again primary', `${icon('restart')}<span>${esc(again.label)}</span>${again.price != null ? `<span class="rs-price">· ${coin(m.tier.entryFee)}</span>` : ''}`),
    btn('tables', 'rs-tables secondary', `${icon('flag')}${esc(t('results.tables'))}`),
    btn('exit', 'rs-exit ghost', `${icon('back')}${esc(t('results.exit'))}`),
  ].join('');
}

/** Ids de la caja de cada sección → su HTML para el modelo dado. */
function slots(m) {
  if (m.state === 'final') {
    const { near, best, v, prize } = finalInfo(m);
    const line = best ?? (near !== v.title ? near : null);
    const prizeBody = prize.kind === 'win'
      ? `<span class="rs-money"><span class="rs-plus">+</span>${icon('coin', { cls: 'coin' })}<b class="rs-count" data-count="${m.me.payout}">${fmt(m.me.payout)}</b></span>`
      : prize.kind === 'pot'
        ? `<span class="rs-pot">${esc(prize.label)} ${coin(prize.amount)}</span>`
        : `<span class="rs-note-line">${esc(prize.label)}</span>`;
    const lineBody = line && prize.kind !== 'win' ? `<span class="rs-near">${esc(line)}</span>` : '';
    const medalContent = v.tone === 'refund' ? icon('coins') : String(m.me.position);
    const head = {
      medal: medalHtml(v.medal, medalContent),
      kicker: v.kicker,
      title: v.title,
      sub: '',
      prize: prizeBody + lineBody,
      live: prize.kind === 'win' ? t('results.livePrize', { n: fmt(m.me.payout) }) : [prize.label, line].filter(Boolean).join('. '),
      extra: '',
    };
    return {
      head,
      podium: m.ranking?.length && m.status !== 'cancelled' ? podiumHtml(m.ranking) : '',
      card: cardHtml(m.card, { tiebreak: m.tiebreak, lastHole: m.lastHole }),
      progress: progressHtml(m),
      goal: goalHtml(m.goal),
      legal: legalLine({ mode: m.mode, ...(m.money ?? {}), cancelled: m.status === 'cancelled' }),
      tone: v.tone,
      won: v.tone === 'win' || (v.tone === 'practice' && v.medal === 'gold'),
    };
  }
  if (m.state === 'waiting') {
    return {
      head: {
        medal: medalHtml('wait', icon('hourglass')),
        kicker: t('results.kickerLive'),
        title: waitingTitle(m.pending.length),
        sub: '',
        prize: '',
        extra: '<ul class="rs-pending"></ul><p class="rs-clock"></p><p class="rs-prov"></p>', // lo rellena paintWaiting()
        live: listNames.format(m.pending.map((p) => p.name)),
      },
      podium: '',
      card: cardHtml(m.card),
      progress: '<p class="rs-note"></p>',
      goal: '',
      legal: '',
      tone: 'wait',
      won: false,
    };
  }
  const hole = holeHero({ strokes: m.hole.strokes, par: m.hole.par, dq: m.hole.dq, distance: m.hole.distance });
  const kicker = m.mode === 'free' ? t('results.kickerFree') : t('results.kickerHole', { n: m.hole.index + 1, total: m.hole.holes });
  return {
    head: { medal: '', kicker, title: hole.title, sub: hole.sub, prize: '', extra: '', live: '' },
    podium: m.standings?.length ? provisionalHtml(m.standings) : '',
    card: cardHtml(m.card, { current: m.hole.distance != null ? null : m.hole.index }),
    progress: '',
    goal: '',
    legal: '',
    tone: hole.tone,
    won: false,
  };
}

// retrasos de entrada (s) de la cabecera según el estado: la coreografía del estado final dura 1,6 s
const DELAYS = {
  final: { '.rs-medal-slot': 0.2, '.rs-kicker': 0.45, '.rs-title': 0.5, '.rs-sub': 0.5, '.rs-prize': 0.7, '.rs-extra': 0.6 },
  hole: { '.rs-medal-slot': 0, '.rs-kicker': 0.05, '.rs-title': 0.1, '.rs-sub': 0.15, '.rs-prize': 0.15, '.rs-extra': 0.15 },
  waiting: { '.rs-medal-slot': 0.05, '.rs-kicker': 0.1, '.rs-title': 0.15, '.rs-sub': 0.15, '.rs-prize': 0.15, '.rs-extra': 0.2 },
};

const SKELETON = `
  <div class="rs-bg" aria-hidden="true"></div>
  <div class="rs-scroll">
    <p class="rs-live" aria-live="polite"></p>
    <header class="rs-hero">
      <div class="rs-medal-slot rs-a"></div>
      <p class="rs-kicker rs-a"></p>
      <h1 id="rs-title" class="rs-title rs-a"></h1>
      <p class="rs-sub rs-a"></p>
      <div class="rs-prize rs-a"></div>
      <div class="rs-extra rs-a"></div>
    </header>
    <section class="rs-podium"></section>
    <section class="rs-card"></section>
    <section class="rs-progress"></section>
    <section class="rs-next"></section>
  </div>
  <footer class="rs-actions"></footer>
  <p class="rs-legal"></p>`;

function bgHtml(m, won, tone) {
  const parts = Array.from({ length: PARTS }, (_, i) => `<i style="--x:${((i * 61) % 100)}%;--d:${(6 + ((i * 7) % 8)).toFixed(1)}s;--dl:${(-(i * 0.91) % 9).toFixed(2)}s;--s:${2 + (i % 3)}px"></i>`).join('');
  const base = m.backdrop === 'table'
    ? `<div class="rs-foil"></div><div class="rs-glow"></div><div class="rs-parts">${parts}</div>`
    : '<div class="rs-veil"></div>';
  let extra = '';
  if (won) {
    const pieces = Array.from({ length: CONFETTI }, (_, i) => `<i style="--x:${((i * 37) % 100)}%;--r:${(i * 47) % 360}deg;--dl:${((i % 12) * 0.05).toFixed(2)}s;--c:${['#ffd03b', '#ffffff', 'var(--rs-a)', '#ff3d6e'][i % 4]}"></i>`).join('');
    extra += `<div class="rs-rays"></div><div class="rs-confetti">${pieces}</div>`;
  }
  if (tone === 'ace' || tone === 'great') {
    const sparks = Array.from({ length: SPARKS }, (_, i) => `<i style="--a:${Math.round((360 / SPARKS) * i)}deg;--k:${(i % 3) + 1}"></i>`).join('');
    extra += `<div class="rs-flash"></div><div class="rs-sparks">${sparks}</div>`;
  }
  return base + extra;
}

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
  function startCounts() {
    const nodes = el.querySelectorAll('.rs-count');
    const instant = reducedMotion() || el.classList.contains('rs--skip');
    for (const node of nodes) {
      const target = Number(node.dataset.count);
      if (instant || !(target > 0) || typeof requestAnimationFrame !== 'function') { setCount(node, target, target); continue; }
      const t0 = Date.now();
      const step = () => {
        if (!open) return;
        const k = Math.min(1, (Date.now() - t0) / COUNT_MS);
        setCount(node, target * (1 - (1 - k) ** 3), target);
        if (k < 1) requestAnimationFrame(step);
      };
      setCount(node, 0, target);
      requestAnimationFrame(step);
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
    el.className = `rs rs--${m.state} rs--tone-${tone} ${s.won ? 'rs--won ' : ''}${tierRootClass(m.tier)} rs--enter${el.classList.contains('rs--skip') ? ' rs--skip' : ''}`;
    $('.rs-bg').innerHTML = bgHtml(m, s.won, tone);
    $('.rs-medal-slot').innerHTML = s.head.medal;
    const d = DELAYS[m.state];
    for (const [sel, v] of Object.entries(d)) $(sel).style.setProperty?.('--d', `${v}s`);
    paintHead(s);
    const base = m.state === 'final' ? 0.8 : 0.1;
    const fill = (sel, html, d) => {
      const box = $(sel);
      box.innerHTML = html;
      box.hidden = !html;
      box.style.setProperty?.('--d', `${d}s`);
      box.classList.toggle('rs-a', !!html);
    };
    fill('.rs-podium', s.podium, base);
    fill('.rs-card', s.card, base + 0.2);
    fill('.rs-progress', s.progress, base + 0.26);
    fill('.rs-next', s.goal, base + 0.32);
    paintActions();
    const actions = $('.rs-actions');
    actions.style.setProperty?.('--d', m.state === 'final' ? '0.9s' : '0.2s');
    const legal = $('.rs-legal');
    legal.textContent = s.legal;
    legal.hidden = !s.legal;
    if (m.state === 'waiting') paintWaiting();
    startCounts();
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
    $('.rs-card').innerHTML = s.card;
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

  function focusMain() {
    (mainButton() ?? el).focus?.();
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
  async function onClick(e) {
    if (!alive() || isCovered()) { e.preventDefault?.(); return; } // p. ej. el clic de una tecla con el foco aún en un botón tapado
    const target = e.target?.closest?.('[data-act]');
    // durante la entrada, un toque solo adelanta las animaciones y nunca dispara un botón
    if (!armed) {
      el.classList.add('rs--skip');
      if (target) { e.preventDefault?.(); e.stopPropagation?.(); }
      return;
    }
    if (!target || busy) return;
    const act = target.dataset.act;
    const a = m.actions ?? {};
    const fn = { again: a.onAgain, tables: a.onTables, exit: a.onExit, next: a.onNext, retry: a.onRetry, map: a.onMap, claim: a.onClaim }[act];
    busy = act;
    lock();
    try {
      const left = await fn?.();
      if (open && act === 'claim' && typeof left === 'number') {
        m = { ...m, pendingRewards: left };
        $('.rs-progress').innerHTML = progressHtml(m);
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
    // Espacio no llega nunca al juego (alternaría la vista del mapa), tampoco con una acción en marcha
    if (code === 'Space') swallow(e);
    if (busy) return;
    if (!armed) el.classList.add('rs--skip');
    if (e.repeat) { // tecla mantenida desde otra pantalla: con el foco en un botón, el navegador generaría el clic
      e.preventDefault();
      swallow(e);
    } else if (code === 'Space') {
      if (!onControl(e)) e.preventDefault(); // en un control, el navegador lo pulsa
    } else if (code === 'Escape') {
      e.preventDefault();
      swallow(e); // no abre la pausa del juego de detrás
    } else if (!onControl(e)) {
      e.preventDefault();
      swallow(e);
      if (armed) mainButton()?.click();
    }
  }

  function close() {
    if (!open) return;
    open = false;
    coverWatch.disconnect();
    window.removeEventListener('keydown', onKey, true);
    el.removeEventListener('click', onClick);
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
