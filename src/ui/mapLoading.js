// Pantalla de carga de un mapa: su foto, qué se está cargando y una barra que solo avanza con datos reales.
// Cuelga de <body>: el cambio de pantalla vacía #app y se la llevaría. No es un `.overlay` ni gestiona teclas globales.
import './mapLoading.css';
import { esc, h } from '../screens/shared.js';
import { t } from '../screens/texts/index.js';
import '../screens/texts/common.js';
import '../screens/texts/mapLoading.js';
import { icon } from './icons.js';

export const FADE_MS = 240; // igual que la transición de .map-loading
const STEPS = new Set(['engine', 'field', 'ball', 'effects', 'textures', 'shaders', 'enter']);
const FAILS = new Set(['engine']); // uno desconocido se cuenta como este

/** La cierra siempre quien llama: «Volver» y «Reintentar» solo avisan. */
export function showMapLoading({ name, src, onBack, onRetry }) {
  const el = h(`
    <div class="map-loading" role="dialog" aria-modal="true" aria-label="${esc(t('mapLoading.dialog', { name: name ?? '' }))}" tabindex="-1">
      <div class="ml-body">
        <div class="ml-photo">${icon('flag')}${src ? `<img src="${esc(src)}" alt="" />` : ''}</div>
        <h2 class="ml-name">${esc(name)}</h2>
        <p class="ml-status"><i class="ml-ball" aria-hidden="true"></i><span class="ml-label" aria-live="polite"></span><span class="ml-count" aria-hidden="true"></span></p>
        <div class="ml-bar" role="progressbar" aria-label="${esc(t('mapLoading.bar'))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i class="ml-fill"></i></div>
        <div class="ml-actions">
          <button type="button" class="primary ml-retry" hidden>${esc(t('common.retry'))}</button>
          <button type="button" class="ghost ml-back">${esc(t('common.back'))}</button>
        </div>
      </div>
    </div>`);
  const q = (s) => el.querySelector(s);
  const [img, label, count, bar, fill, retry, back] = ['img', '.ml-label', '.ml-count', '.ml-bar', '.ml-fill', '.ml-retry', '.ml-back'].map(q);

  let state = 'loading'; // loading <-> failed -> closed
  let progress = 0;
  let timer = 0;

  // la cuenta de texturas va fuera de la zona aria-live: se ve, pero no se lee en cada cambio
  const say = (text, n = '') => {
    if (label.textContent !== text) label.textContent = text;
    count.textContent = n && ` ${n}`;
  };
  const paint = () => {
    fill.style.transform = `scaleX(${progress})`;
    bar.setAttribute('aria-valuenow', Math.round(progress * 100));
  };
  const show = (failed) => {
    state = failed ? 'failed' : 'loading';
    el.classList.toggle('is-failed', failed);
    bar.hidden = failed;
    retry.hidden = !failed;
  };

  const noPhoto = () => img.remove();
  const goBack = () => onBack?.();
  const goRetry = () => onRetry?.();
  // el foco no sale del diálogo con el tabulador
  const trap = (e) => {
    // Enter mantenido desde la tarjeta: que no pulse «Volver» nada más abrir
    if (e.repeat && e.key === 'Enter') { e.preventDefault(); return; }
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const list = retry.hidden ? [back] : [retry, back];
    const i = list.indexOf(document.activeElement);
    list[i < 0 ? 0 : (i + 1) % list.length].focus(); // con dos botones, adelante y atrás es lo mismo
  };
  const listeners = [[img, 'error', noPhoto], [back, 'click', goBack], [retry, 'click', goRetry], [el, 'keydown', trap]].filter(([n]) => n);
  for (const [n, type, fn] of listeners) n.addEventListener(type, fn);

  const before = document.activeElement;
  say(t('mapLoading.engine'));
  paint();
  document.body.append(el);
  back.focus({ preventScroll: true });

  const gone = () => { clearTimeout(timer); el.remove(); };

  return {
    el,
    setStep(id, detail) {
      if (state !== 'loading' || !STEPS.has(id)) return;
      const n = id === 'textures' && detail?.total > 0 ? t('mapLoading.texturesCount', { done: detail.done ?? 0, total: detail.total }) : '';
      say(t(`mapLoading.${id}`), n);
    },
    /** 0..1; nunca retrocede. */
    setProgress(p) {
      if (state !== 'loading' || !(p > progress)) return;
      progress = Math.min(1, p);
      paint();
    },
    /** Tras un fallo, los pasos que lleguen tarde se ignoran hasta restart(). */
    fail(kind) {
      if (state === 'closed') return;
      show(true);
      say(t(`mapLoading.fail_${FAILS.has(kind) ? kind : 'engine'}`));
    },
    restart() {
      if (state === 'closed') return;
      if (document.activeElement === retry) back.focus({ preventScroll: true }); // «Reintentar» se esconde
      progress = 0;
      show(false);
      say(t('mapLoading.engine'));
      paint();
    },
    close({ instant = false } = {}) {
      if (state !== 'closed') {
        state = 'closed';
        for (const [n, type, fn] of listeners) n.removeEventListener(type, fn);
        // si el foco ya está en otro sitio (el juego lo pidió), no se le quita
        const now = document.activeElement;
        if ((!now || now === document.body || el.contains(now)) && before?.isConnected) before.focus?.({ preventScroll: true });
        el.setAttribute('inert', '');
        el.classList.add('is-closing');
        if (!instant) timer = setTimeout(gone, FADE_MS); // por tiempo: sin transición no hay transitionend
      }
      if (instant) gone();
    },
  };
}
