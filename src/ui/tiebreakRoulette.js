// Ruleta de mapas del desempate: pasan todos los mapas de derecha a izquierda, va frenando y se para en el que toca.
// El mapa ya viene decidido (tiebreakCourseId): aquí solo se enseña. Con cada mapa que cruza la marca suena un tic;
// al parar, golpe, y la foto del elegido llena la pantalla (tiebreakCurtain.js) hasta que la partida está lista.
import './tiebreakRoulette.css';
import { t } from '../screens/texts/index.js';
import '../screens/texts/results.js';
import { esc, h } from '../screens/shared.js';
import { sfx } from '../game/audio.js';
import { staticCoursePreview } from '../game/render/coursePreviewStatic.js';
import { raiseCurtain } from './tiebreakCurtain.js';
import { rouletteStrip, rouletteTicks } from './tiebreakRouletteRules.js';

const SPIN_MS = 4800;
const IMPACT_MS = 1000; // el golpe y el elegido en su marco
const DIVE_MS = 750; // de la tarjeta a pantalla completa
const SLOW_GAP_MS = 700; // hueco entre tics con el que suenan a tope

const card = (course) => {
  const src = staticCoursePreview(course);
  return `<li class="tb-card">${src ? `<img src="${esc(src)}" alt="" />` : '<span class="tb-noimg"></span>'}<b>${esc(course.name)}</b></li>`;
};

/**
 * Devuelve { el, done }: `el` es el aviso (lo cuelga quien llama) y `done` se cumple siempre al terminar, con el telón
 * que ya tapa la pantalla (quien llama lo abre o lo cierra) o con null si el aviso se quitó antes.
 */
export function showTiebreakRoulette({ courses, winner }) {
  const { cards, index } = rouletteStrip(courses, winner);
  const el = h(`
    <div class="overlay tb-roulette" role="alertdialog" aria-modal="true" aria-label="${esc(t('results.tieSpin'))}">
      <h2 class="tb-title" aria-live="assertive">${esc(t('results.tieSpin'))}</h2>
      <div class="tb-window" aria-hidden="true">
        <div class="tb-boom"><i class="tb-rays"></i><i class="tb-shock"></i><i class="tb-shock"></i></div>
        <ul class="tb-track">${cards.map(card).join('')}</ul>
      </div>
      <div class="tb-flash" aria-hidden="true"></div>
    </div>`);
  el.style.setProperty('--tb-index', String(index));
  el.style.setProperty('--tb-spin', `${SPIN_MS}ms`);
  const track = el.querySelector('.tb-track');
  const still = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const ticks = still ? [] : rouletteTicks(index, SPIN_MS);

  const done = new Promise((resolve) => {
    let timer = 0;
    let frame = 0;
    let curtain = null;
    let seen = false; // ya colgado: a partir de aquí, desconectado = cerrado
    let next = 0;
    const start = performance.now();

    const end = (result) => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      resolve(result);
    };
    /** Si el aviso ya no está, corta sonido y telón y termina. */
    const gone = () => {
      if (el.isConnected) return false;
      sfx.roulette.stop();
      curtain?.close();
      end(null);
      return true;
    };
    const after = (ms, fn) => { timer = setTimeout(() => { if (!gone()) fn(); }, ms); };

    // En cada fotograma: vigila que el aviso siga puesto y hace sonar los mapas que han pasado. El reloj es el de la
    // propia animación, para que sonido e imagen no se separen si arranca tarde.
    const loop = () => {
      if (!seen && el.isConnected) {
        seen = true;
        if (ticks.length) sfx.roulette.suspense(SPIN_MS / 1000, ticks.at(-1).at / 1000);
      }
      if (seen && gone()) return;
      const now = track.getAnimations?.()[0]?.currentTime ?? performance.now() - start;
      const from = next;
      while (next < ticks.length && ticks[next].at <= now) next++;
      // con la pestaña oculta se acumulan: solo suena el último
      if (next > from) sfx.roulette.tick(Math.min(1, (ticks[next - 1].at - (ticks[next - 2]?.at ?? 0)) / SLOW_GAP_MS));
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    after(still ? 0 : SPIN_MS, () => {
      const chosen = el.querySelectorAll('.tb-card')[index];
      next = ticks.length;
      el.classList.add('is-done');
      chosen.classList.add('is-winner');
      el.querySelector('.tb-title').textContent = t('results.tieSpinDone', { name: winner.name });
      sfx.roulette.impact();
      after(IMPACT_MS, () => {
        if (!still) sfx.roulette.dive(DIVE_MS / 1000);
        curtain = raiseCurtain({
          src: staticCoursePreview(winner),
          name: winner.name,
          from: chosen.firstElementChild.getBoundingClientRect(),
          diveMs: DIVE_MS,
        });
        after(DIVE_MS, () => end(curtain));
      });
    });
  });
  return { el, done };
}
