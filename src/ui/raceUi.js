// Modo carrera: HUD (semáforo, crono, posición y vuelta) y pantalla de clasificación. Solo DOM: los datos salen de
// GolfGame (onRace, raceResults) y las reglas de src/game/race/raceRules.js. La clasificación imita la pantalla de
// resultado de partida (resultScreen): veredicto, marcador, acciones con icono y entrada animada.
import { formatRaceTime } from '../game/race/raceRules.js';
import { avatarHtml, esc, h } from '../screens/shared.js';
import { t } from '../screens/texts/index.js';
import '../screens/texts/race.js';
import { icon } from './icons.js';
import './race.css';

const ARM_MS = 900; // los botones no responden hasta que aparecen (toque accidental sobre «Otra carrera»)
const ARM_REDUCED_MS = 400;
const reducedMotion = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)').matches : false);

/** Piezas del HUD de carrera (van dentro de la pantalla de juego). */
export function raceHudHtml() {
  return `
    <div class="race-hud" aria-live="off">
      <div class="pill race-pos"><small>${esc(t('race.hudPos'))}</small><b>—</b></div>
      <div class="pill race-clock"><small>${esc(t('race.hudTime'))}</small><b>0:00.00</b></div>
      <div class="pill race-lap"><small>${esc(t('race.hudLap'))}</small><i><span></span></i></div>
    </div>
    <div class="race-lights" hidden>
      <div class="race-bulbs"><i></i><i></i><i></i></div>
      <b class="race-count"></b>
    </div>`;
}

/** Conecta el HUD a una pantalla. update(estado de GolfGame.onRace). */
export function mountRaceHud(view, { record = null } = {}) {
  const pos = view.querySelector('.race-pos b');
  const clock = view.querySelector('.race-clock b');
  const lapBar = view.querySelector('.race-lap span');
  const lights = view.querySelector('.race-lights');
  const bulbs = [...view.querySelectorAll('.race-bulbs i')];
  const count = view.querySelector('.race-count');
  let goShownAt = 0;
  if (record != null) view.querySelector('.race-clock small').textContent = t('race.hudRecord', { time: formatRaceTime(record) });
  return {
    update({ countdown, elapsed, position, total, lap, finished }) {
      pos.innerHTML = `${position}<em>/${total}</em>`;
      pos.parentElement.classList.toggle('lead', position === 1);
      clock.textContent = formatRaceTime(elapsed);
      clock.parentElement.classList.toggle('done', !!finished);
      lapBar.style.width = `${Math.round(Math.min(1, lap) * 100)}%`;
      if (countdown > 0) {
        lights.hidden = false;
        lights.classList.remove('go');
        // 3: una roja, 2: dos rojas, 1: tres rojas
        bulbs.forEach((b, i) => b.classList.toggle('on', i < 4 - countdown));
        count.textContent = String(countdown);
      } else if (!lights.hidden && !lights.classList.contains('go')) {
        lights.classList.add('go');
        count.textContent = t('race.go');
        goShownAt = performance.now();
        setTimeout(() => { if (performance.now() - goShownAt >= 1100) lights.hidden = true; }, 1200);
      }
    },
  };
}

const btn = (cls, ico, text) => `<button type="button" class="${cls}">${icon(ico)}${esc(text)}</button>`;

/**
 * Pantalla de clasificación. results: GolfGame.raceResults() con los nombres ya puestos ({ name, color, me, time,
 * strokes }). record: tu mejor tiempo (s) antes de esta carrera; newRecord: si esta lo mejora.
 */
export function raceResultView({ trackName, results, record, newRecord, onRetry, onMaps, onExit }) {
  const mine = results.find((r) => r.me);
  const place = results.indexOf(mine) + 1;
  const winner = results[0];
  const finished = mine?.time != null;
  const win = place === 1 && finished;
  const title = !finished ? t('race.titleDnf') : win ? t('race.titleWin') : t('race.titlePlace', { n: place });
  const gap = (r) => (r.time == null ? t('race.dnf') : r === winner || winner.time == null ? formatRaceTime(r.time) : `+${(r.time - winner.time).toFixed(2)} s`);
  const medalCls = ['gold', 'silver', 'bronze'];
  const rows = results.map((r, i) => `
      <li class="rr-row${r.me ? ' is-me' : ''}${i === 0 ? ' is-winner' : ''}" style="--c:${esc(r.color ?? '#fff')};--rr-d:${300 + Math.round(((results.length - 1 - i) * 400) / Math.max(1, results.length - 1))}ms">
        <span class="rr-pos${medalCls[i] ? ` rr-pos--${medalCls[i]}` : ''}">${i + 1}</span>
        <span class="rr-who"><span class="rr-av" aria-hidden="true">${avatarHtml({ size: 'xs', frame: r.frame ?? null, av: r.av ?? null, initial: r.name ?? '?' })}</span><span class="rr-dot" aria-hidden="true"></span><span class="rr-nm">${esc(r.me ? t('race.you') : r.name)}</span></span>
        <span class="rr-strokes">${esc(t('race.strokes', { n: r.strokes }))}</span>
        <span class="rr-time">${esc(i === 0 ? (r.time == null ? t('race.dnf') : formatRaceTime(r.time)) : gap(r))}</span>
      </li>`).join('');
  const placeHtml = finished
    ? `<b class="rr-place-n">${place}.º</b><span class="rr-place-of">${esc(t('race.placeOf', { total: results.length }))}</span>`
    : `<span class="rr-place-icon" aria-hidden="true">${icon('flag')}</span>`;
  const chips = [
    newRecord ? `<span class="rr-chip rr-chip--new">${icon('trophy')}${esc(t('race.newRecord'))}</span>` : '',
    !newRecord && record != null ? `<span class="rr-chip">${icon('flag')}${esc(t('race.best', { time: formatRaceTime(record) }))}</span>` : '',
    finished ? `<span class="rr-chip">${esc(t('race.strokes', { n: mine.strokes }))}</span>` : '',
  ].join('');
  const view = h(`
    <main class="race-result ${win ? 'win' : ''} is-arming is-enter" role="dialog" aria-modal="true" aria-labelledby="rr-title">
      <div class="rr-flag" aria-hidden="true"></div>
      <div class="rr-layout">
        <header class="rr-verdict">
          <div class="rr-place">${placeHtml}</div>
          <div class="rr-verdict-body">
            <p class="rr-kicker">${esc(t('race.kicker', { track: trackName }))}</p>
            <h1 id="rr-title" class="rr-title">${esc(title)}</h1>
            <p class="rr-mytime">${finished ? `${esc(t('race.myTime'))} <b>${formatRaceTime(mine.time)}</b>` : esc(t('race.dnfNote'))}</p>
            <div class="rr-chips">${chips}</div>
          </div>
        </header>
        <section class="rr-board" aria-label="${esc(t('race.boardTitle'))}">
          <div class="rr-head"><span>#</span><span>${esc(t('race.boardPlayer'))}</span><span class="rr-hstrokes"></span><span>${esc(t('race.boardTime'))}</span></div>
          <ol class="rr-list">${rows}</ol>
        </section>
        <footer class="rr-actions">
          ${btn('primary rr-retry', 'restart', t('race.retry'))}
          ${btn('secondary rr-maps', 'map', t('race.maps'))}
          ${btn('ghost rr-exit', 'back', t('race.exit'))}
        </footer>
      </div>
    </main>`);
  const armMs = reducedMotion() ? ARM_REDUCED_MS : ARM_MS;
  setTimeout(() => view.classList.remove('is-arming'), armMs);
  setTimeout(() => view.classList.remove('is-enter'), 1700);
  const on = (sel, fn) => view.querySelector(sel).addEventListener('click', (e) => {
    if (view.classList.contains('is-arming')) { e.preventDefault(); return; }
    fn(e);
  });
  on('.rr-retry', onRetry);
  on('.rr-maps', onMaps);
  on('.rr-exit', onExit);
  return view;
}
