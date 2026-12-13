// Transición de la «Mesa elegida» al cambiar de mesa. El color anterior se retira en diagonal, de arriba-izquierda
// a abajo-derecha (el sentido de las vetas del foil), y deja ver el color de la mesa nueva que ya está debajo.
// Por frame solo se escribe clip-path sobre una capa; no se lee el layout dentro del bucle (60 fps).

export const WIPE_MS = 560;

// easing suave en los dos extremos (empieza y acaba sin tirón)
export function easeInOutCubic(x) {
  const c = Math.min(1, Math.max(0, x));
  return c < 0.5 ? 4 * c * c * c : 1 - ((-2 * c + 2) ** 3) / 2;
}

// vértices del rectángulo w×h recortado por x + y >= c: la zona que todavía muestra el color anterior
export function wipeRegion(w, h, c) {
  const pts = [[0, 0], [w, 0], [w, h], [0, h]];
  const out = [];
  for (let i = 0; i < 4; i++) {
    const a = pts[i], b = pts[(i + 1) % 4];
    const fa = a[0] + a[1] - c, fb = b[0] + b[1] - c;
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) {
      const k = fa / (fa - fb);
      out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
    }
  }
  return out;
}

// clip-path para el progreso p (0..1, ya con easing): en 0 cubre todo, en 1 no cubre nada
export function wipeClipPath(w, h, p) {
  const pts = wipeRegion(w, h, (w + h) * Math.min(1, Math.max(0, p)));
  if (pts.length < 3) return 'polygon(0px 0px, 0px 0px, 0px 0px)';
  return `polygon(${pts.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(', ')})`;
}

// anima la capa del color anterior sobre el banner (que ya tiene el color nuevo). Devuelve un cancelador.
export function wipeChosen(banner, fromId, { reduced = false } = {}) {
  if (!banner || !fromId || reduced || typeof requestAnimationFrame !== 'function') return () => {};
  const doc = banner.ownerDocument;
  const w = banner.clientWidth, h = banner.clientHeight;
  const layer = doc.createElement('span');
  layer.className = `sala-wipe tier--${fromId}`; // la clase de mesa da --foil del color anterior
  layer.setAttribute('aria-hidden', 'true');
  banner.append(layer);
  let raf = 0, t0 = null;
  const done = () => { cancelAnimationFrame(raf); layer.remove(); };
  const step = (now) => {
    if (!banner.isConnected) return done();
    t0 ??= now;
    const p = Math.min(1, (now - t0) / WIPE_MS);
    layer.style.clipPath = wipeClipPath(w, h, easeInOutCubic(p));
    if (p < 1) raf = requestAnimationFrame(step);
    else layer.remove();
  };
  raf = requestAnimationFrame(step);
  return done;
}
