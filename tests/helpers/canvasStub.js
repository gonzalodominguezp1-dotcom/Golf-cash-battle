// document mínimo para crear en node las piezas de three que pintan un canvas o cargan una imagen (no dibuja nada).
const ctx2d = () => new Proxy({}, {
  get: (o, k) => (k in o ? o[k] : k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}),
  set: (o, k, v) => { o[k] = v; return true; },
});

export function installCanvasStub() {
  const el = () => ({ width: 0, height: 0, style: {}, getContext: ctx2d, addEventListener() {}, removeEventListener() {} });
  globalThis.document ??= { createElement: el, createElementNS: el };
}
