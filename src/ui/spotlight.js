// Foco (spotlight) del tutorial guiado: oscurece la pantalla y deja un hueco animado alrededor de un elemento real,
// con un bocadillo que se coloca para no salirse de la pantalla (reglas en guidedTourRules.js: spotHole, placeBubble).
// Es DOM y CSS: no toca el render 3D. El hueco se mueve con transform; su tamaño cambia con una transición corta
// de width/height en un solo elemento fijo (ver decisions.md 2026-12-04).
//   const spot = createSpotlight(host, { win });
//   spot.show({ target: () => rect | null, bubble: el, pad, shape: 'rect' | 'round' });
//   spot.update(); spot.hide(); spot.destroy();
import { spotHole, placeBubble } from '../screens/guidedTourRules.js';

const FOLLOW_MS = 700; // tras cada cambio se sigue el elemento unos fotogramas (el hub puede estar animando)

export function createSpotlight(host, { win = globalThis.window, dim = true } = {}) {
  const layer = document.createElement('div');
  layer.className = `gt-spot${dim ? '' : ' gt-spot-clear'}`;
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = '<div class="gt-hole"></div><div class="gt-ring"></div>';
  host.append(layer);
  const hole = layer.querySelector('.gt-hole');
  const ring = layer.querySelector('.gt-ring');
  // el primer hueco crece desde el centro de la pantalla
  for (const el of [hole, ring]) el.style.transform = `translate3d(${(win.innerWidth || 0) / 2}px, ${(win.innerHeight || 0) / 2}px, 0)`;
  let cur = null; // { target, bubble, pad, shape }
  let raf = 0;
  let until = 0;
  let last = '';

  const viewport = () => ({ width: win.innerWidth || 0, height: win.innerHeight || 0 });

  function place() {
    if (!cur) return;
    const vp = viewport();
    let rect = null;
    try { rect = cur.target?.() ?? null; } catch { rect = null; }
    const hr = spotHole(rect, vp, cur.pad ?? 8);
    const bw = cur.bubble?.offsetWidth ?? 0;
    const bh = cur.bubble?.offsetHeight ?? 0;
    const pos = cur.bubble ? placeBubble({ hole: hr, bubble: { w: bw, h: bh }, viewport: vp }) : null;
    const key = JSON.stringify([hr, pos, bw, bh]);
    if (key === last) return;
    last = key;
    layer.classList.toggle('gt-spot-none', !hr);
    const round = cur.shape === 'round';
    if (hr) {
      const size = round ? Math.max(hr.w, hr.h) : 0;
      const w = round ? size : hr.w;
      const h = round ? size : hr.h;
      const x = round ? hr.x + hr.w / 2 - size / 2 : hr.x;
      const y = round ? hr.y + hr.h / 2 - size / 2 : hr.y;
      for (const el of [hole, ring]) {
        el.style.width = `${w}px`;
        el.style.height = `${h}px`;
        el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        el.style.borderRadius = round ? '50%' : '';
      }
    } else {
      // sin elemento: el hueco se cierra en el centro y la pantalla queda oscura entera
      hole.style.width = hole.style.height = '0px';
      hole.style.transform = `translate3d(${vp.width / 2}px, ${vp.height / 2}px, 0)`;
    }
    if (pos && cur.bubble) {
      // un bocadillo nuevo aparece ya en su sitio (sin deslizarse desde la esquina); después sí se desliza
      const fresh = cur.bubble.dataset.placed !== '1';
      if (fresh) cur.bubble.style.transition = 'none';
      cur.bubble.style.transform = `translate3d(${Math.round(pos.x)}px, ${Math.round(pos.y)}px, 0)`;
      if (fresh) {
        cur.bubble.dataset.placed = '1';
        void cur.bubble.offsetWidth;
        cur.bubble.style.transition = '';
      }
      cur.bubble.dataset.side = pos.side;
      cur.bubble.style.setProperty('--arrow', pos.arrow == null ? '50%' : `${Math.round(pos.arrow)}px`);
    }
  }

  function loop() {
    raf = 0;
    place();
    if (performance.now() < until) raf = win.requestAnimationFrame(loop);
  }
  /** Recoloca durante un rato (tras un cambio de paso, un giro o un scroll). */
  function follow(ms = FOLLOW_MS) {
    until = Math.max(until, performance.now() + ms);
    if (!raf) raf = win.requestAnimationFrame(loop);
  }

  const onChange = () => follow();
  win.addEventListener('resize', onChange);
  win.addEventListener('orientationchange', onChange);
  win.addEventListener('scroll', onChange, true);
  const slow = win.setInterval(() => place(), 500); // botones que aparecen o se mueven sin evento

  return {
    el: layer,
    show(opts) {
      cur = opts;
      last = '';
      layer.hidden = false;
      place();
      follow();
    },
    update: () => follow(),
    hide() {
      cur = null;
      layer.hidden = true;
    },
    destroy() {
      cur = null;
      win.removeEventListener('resize', onChange);
      win.removeEventListener('orientationchange', onChange);
      win.removeEventListener('scroll', onChange, true);
      win.clearInterval(slow);
      if (raf) win.cancelAnimationFrame(raf);
      layer.remove();
    },
  };
}
