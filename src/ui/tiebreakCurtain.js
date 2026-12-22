// Telón del desempate: la foto del mapa elegido sale de su tarjeta, llena la pantalla y se queda por encima de todo
// mientras la partida se monta debajo; al estar lista, se atraviesa y aparece el mapa de verdad.
// Cuelga de <body>: el cambio de pantalla vacía #app y se lo llevaría. No es un `.overlay`: no se queda con las teclas.
import './tiebreakRoulette.css';
import { esc, h } from '../screens/shared.js';
import { sfx } from '../game/audio.js';

const PHOTO = 16 / 9; // proporción de las fotos de /public/courses
export const OPEN_MS = 750;
const CAP_MS = 8000; // si el juego no llega a avisar se abre igual, y si nadie lo abre se quita
const WATCH_MS = 150;

/**
 * Colocación de la foto a pantalla completa (tipo cover) para que se vea justo encima de la de la tarjeta:
 * tamaño en px, desplazamiento desde el centro, escala y recorte lateral en %.
 */
export function photoFrom(rect, vw, vh) {
  const width = Math.max(vw, vh * PHOTO);
  const height = width / PHOTO;
  const scale = Math.max(rect.width / width, rect.height / height);
  return {
    width,
    height,
    scale,
    x: rect.left + rect.width / 2 - vw / 2,
    y: rect.top + rect.height / 2 - vh / 2,
    cropX: Math.max(0, (1 - rect.width / (width * scale)) * 50),
    cropY: Math.max(0, (1 - rect.height / (height * scale)) * 50),
  };
}

/** Lanza el telón desde `from` (la foto de la tarjeta). Tapa del todo a los `diveMs`. */
export function raiseCurtain({ src, name, from, diveMs }) {
  const el = h(`
    <div class="tb-curtain" aria-hidden="true">
      <div class="tb-photo">${src ? `<img src="${esc(src)}" alt="" />` : ''}</div>
      <div class="tb-streaks"></div>
      <strong class="tb-name">${esc(name)}</strong>
      <i class="tb-ring"></i>
    </div>`);
  const p = photoFrom(from, window.innerWidth, window.innerHeight);
  const vars = {
    '--w': `${p.width}px`, '--h': `${p.height}px`, '--x': `${p.x}px`, '--y': `${p.y}px`, '--s': p.scale,
    '--cx': `${p.cropX}%`, '--cy': `${p.cropY}%`, '--dive': `${diveMs}ms`, '--open': `${OPEN_MS}ms`,
  };
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, String(v));
  document.body.append(el);

  let state = 'closed'; // closed -> waiting -> open -> gone
  let cap = 0;
  let watch = 0;
  const clear = () => { clearTimeout(cap); clearInterval(watch); };
  const close = () => {
    clear();
    if (state !== 'gone') el.remove();
    state = 'gone';
  };
  const lift = () => {
    if (state !== 'waiting') return;
    clear();
    state = 'open';
    el.classList.add('is-open');
    sfx.roulette.arrive();
    setTimeout(close, OPEN_MS + 60);
  };

  cap = setTimeout(close, CAP_MS); // si quien llama falla antes de abrirlo, no se queda tapando la pantalla

  return {
    el,
    /** Se abre cuando `ready` se cumple (o falla, o tarda demasiado). Si `alive()` deja de valer, se quita sin más. */
    open(ready, alive = () => true) {
      if (state !== 'closed') return;
      state = 'waiting';
      clearTimeout(cap);
      cap = setTimeout(lift, CAP_MS);
      watch = setInterval(() => { if (!alive()) close(); }, WATCH_MS);
      // dos fotogramas: el primer dibujo del mapa ya está en pantalla
      const drawn = () => requestAnimationFrame(() => requestAnimationFrame(() => (alive() ? lift() : close())));
      Promise.resolve(ready).then(drawn, drawn);
    },
    /** Lo quita al momento (se salió de la partida). */
    close,
  };
}
