// Ruleta de mapas del desempate: pasan todos los mapas de derecha a izquierda, va frenando y se para en el que toca.
// El mapa ya viene decidido (tiebreakCourseId): aquí solo se enseña.
import './tiebreakRoulette.css';
import { t } from '../screens/texts/index.js';
import '../screens/texts/results.js';
import { esc, h } from '../screens/shared.js';
import { staticCoursePreview } from '../game/render/coursePreviewStatic.js';
import { rouletteStrip } from './tiebreakRouletteRules.js';

const SPIN_MS = 4800;
const HOLD_MS = 1500; // lo que se ve el elegido antes de jugar

const card = (course) => {
  const src = staticCoursePreview(course);
  return `<li class="tb-card">${src ? `<img src="${esc(src)}" alt="" />` : '<span class="tb-noimg"></span>'}<b>${esc(course.name)}</b></li>`;
};

/** Devuelve { el, done }: `el` es el aviso (lo cuelga quien llama) y `done` se cumple al terminar, se vea o no. */
export function showTiebreakRoulette({ courses, winner }) {
  const { cards, index } = rouletteStrip(courses, winner);
  const el = h(`
    <div class="overlay tb-roulette" role="alertdialog" aria-modal="true" aria-label="${esc(t('results.tieSpin'))}">
      <h2 class="tb-title" aria-live="assertive">${esc(t('results.tieSpin'))}</h2>
      <div class="tb-window" aria-hidden="true"><ul class="tb-track">${cards.map(card).join('')}</ul></div>
    </div>`);
  el.style.setProperty('--tb-index', String(index));
  el.style.setProperty('--tb-spin', `${SPIN_MS}ms`);
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const spin = still ? 0 : SPIN_MS;
  const done = new Promise((resolve) => {
    setTimeout(() => {
      el.classList.add('is-done');
      el.querySelectorAll?.('.tb-card')[index]?.classList.add('is-winner');
      const title = el.querySelector('.tb-title');
      if (title) title.textContent = t('results.tieSpinDone', { name: winner.name });
      setTimeout(resolve, HOLD_MS);
    }, spin);
  });
  return { el, done };
}
