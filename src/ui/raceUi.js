// Modo carrera: HUD (semáforo, crono, posición y vuelta) y pantalla de clasificación. Solo DOM: los datos salen de
// GolfGame (onRace, raceResults) y las reglas de src/game/race/raceRules.js.
import { formatRaceTime } from '../game/race/raceRules.js';
import { esc, h } from '../screens/shared.js';
import './race.css';

/** Piezas del HUD de carrera (van dentro de la pantalla de juego). */
export function raceHudHtml() {
  return `
    <div class="race-hud" aria-live="off">
      <div class="race-pos"><small>Posición</small><b>—</b></div>
      <div class="race-clock"><small>Tiempo</small><b>0:00.00</b></div>
      <div class="race-lap"><small>Vuelta</small><i><span></span></i></div>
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
  if (record != null) view.querySelector('.race-clock small').textContent = `Récord ${formatRaceTime(record)}`;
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
        count.textContent = '¡YA!';
        goShownAt = performance.now();
        setTimeout(() => { if (performance.now() - goShownAt >= 1100) lights.hidden = true; }, 1200);
      }
    },
  };
}

/**
 * Pantalla de clasificación. results: GolfGame.raceResults() con los nombres ya puestos ({ name, color, me, time,
 * strokes }). record: tu mejor tiempo (s) antes de esta carrera; newRecord: si esta lo mejora.
 */
export function raceResultView({ trackName, results, record, newRecord, onRetry, onMaps, onExit }) {
  const mine = results.find((r) => r.me);
  const place = results.indexOf(mine) + 1;
  const winner = results[0];
  const medal = ['🥇', '🥈', '🥉'];
  const title = mine?.time == null ? 'Fuera de tiempo' : place === 1 ? '¡Victoria!' : `${place}.º puesto`;
  const gap = (r) => (r.time == null ? 'DNF' : r === winner || winner.time == null ? formatRaceTime(r.time) : `+${(r.time - winner.time).toFixed(2)} s`);
  const rows = results.map((r, i) => `
      <li class="${r.me ? 'me' : ''}" style="--c:${esc(r.color ?? '#fff')}">
        <span class="rr-pos">${medal[i] ?? i + 1}</span>
        <span class="rr-dot"></span>
        <span class="rr-name">${esc(r.name)}</span>
        <span class="rr-strokes">${r.strokes} golpes</span>
        <span class="rr-time">${i === 0 ? formatRaceTime(r.time) : gap(r)}</span>
      </li>`).join('');
  const view = h(`
    <main class="race-result ${place === 1 && mine?.time != null ? 'win' : ''}">
      <div class="rr-flag" aria-hidden="true"></div>
      <section class="rr-card">
        <small>Modo Carrera · ${esc(trackName)}</small>
        <h1>${title}</h1>
        <p class="rr-mytime">${mine?.time != null ? `Tu tiempo <b>${formatRaceTime(mine.time)}</b> · ${mine.strokes} golpes` : 'No has cruzado la meta a tiempo'}</p>
        ${newRecord ? '<p class="rr-record">¡Nuevo récord personal!</p>' : record != null ? `<p class="rr-best">Tu récord: ${formatRaceTime(record)}</p>` : ''}
        <ol class="rr-list">${rows}</ol>
        <div class="rr-actions">
          <button type="button" class="primary rr-retry">Otra carrera</button>
          <button type="button" class="rr-maps">Mapas</button>
          <button type="button" class="rr-exit">Salir</button>
        </div>
      </section>
    </main>`);
  view.querySelector('.rr-retry').addEventListener('click', onRetry);
  view.querySelector('.rr-maps').addEventListener('click', onMaps);
  view.querySelector('.rr-exit').addEventListener('click', onExit);
  return view;
}
