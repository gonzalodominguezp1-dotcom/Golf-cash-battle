// El escarabajo alado, emblema de La Tumba del Faraón: el mismo dibujo tallado en los bloques (bloqueEscarabajo.js), bordado
// en el banderín (banderinTumba.js) y en relieve de oro al embocar (escarabajoHoyo.js). Unidad: medio cuerpo; y hacia abajo.

/** Plumas de un ala: por fila, [cuántas, largo, medio ancho]; de la fila de fuera a la de dentro. El ala nace en SHOULDER. */
export const WING_ROWS = [[7, 2.1, 0.19], [6, 1.45, 0.16], [5, 0.9, 0.13]];
export const SHOULDER = [0.3, -0.12];
/** Giro (rad) de la pluma i de n: la primera mira arriba y afuera, la última un poco hacia abajo. */
export const featherAngle = (i, n) => -1.02 + (1.32 * i) / (n - 1);
/** Largo de cada pluma respecto al de su fila: las del centro, las más largas. */
export const featherLength = (i, n) => 0.8 + 0.2 * Math.sin((Math.PI * (i + 0.6)) / n);

const LEGS = [
  [[0.36, -0.3], [0.78, -0.52], [0.7, -0.98], [0.84, -1.12]],
  [[0.44, 0.12], [0.86, 0.08], [1.02, 0.4]],
  [[0.36, 0.5], [0.74, 0.62], [0.66, 1.05], [0.8, 1.2]],
];

/** Contorno de una pluma de largo l y medio ancho w, a lo largo de +x desde el origen. */
export function featherPath(ctx, l, w) {
  ctx.moveTo(l * 0.12, 0);
  ctx.quadraticCurveTo(l * 0.4, -w, l - w, -w);
  ctx.quadraticCurveTo(l + w * 0.15, -w, l, 0);
  ctx.quadraticCurveTo(l + w * 0.15, w, l - w, w);
  ctx.quadraticCurveTo(l * 0.4, w, l * 0.12, 0);
}

/** Dibuja alas y cuerpo. paint(tipo, relleno?): 'pluma0..2' | 'cuerpo' | 'peto' | 'cabeza' | 'sol' | 'raya' | 'pata' decide cómo se pinta el trazo abierto. */
export function drawScarab(ctx, paint, { wings = true, sun = true } = {}) {
  const path = (kind, fn) => { ctx.beginPath(); fn(); paint(kind); };
  for (const g of wings ? [-1, 1] : []) {
    WING_ROWS.forEach(([n, len, w], row) => {
      for (let i = 0; i < n; i++) {
        ctx.save();
        ctx.scale(g, 1);
        ctx.translate(...SHOULDER);
        ctx.rotate(featherAngle(i, n));
        path(`pluma${row}`, () => featherPath(ctx, len * featherLength(i, n), w));
        ctx.restore();
      }
    });
  }
  for (const g of [-1, 1]) for (const leg of LEGS) path('pata', () => leg.forEach(([x, y], i) => (i ? ctx.lineTo(g * x, y) : ctx.moveTo(g * x, y))));
  path('cuerpo', () => ctx.ellipse(0, 0.28, 0.5, 0.68, 0, 0, Math.PI * 2));
  path('peto', () => ctx.ellipse(0, -0.3, 0.45, 0.27, 0, 0, Math.PI * 2));
  path('cabeza', () => { ctx.moveTo(-0.3, -0.5); ctx.quadraticCurveTo(-0.26, -0.8, -0.1, -0.78); ctx.lineTo(0, -0.72); ctx.lineTo(0.1, -0.78); ctx.quadraticCurveTo(0.26, -0.8, 0.3, -0.5); ctx.closePath(); });
  path('raya', () => { ctx.moveTo(0, -0.03); ctx.lineTo(0, 0.94); });
  for (const g of [-1, 1]) path('raya', () => { ctx.moveTo(g * 0.1, 0.0); ctx.quadraticCurveTo(g * 0.34, 0.3, g * 0.16, 0.86); });
  if (sun) path('sol', () => ctx.arc(0, -1.12, 0.24, 0, Math.PI * 2));
}
