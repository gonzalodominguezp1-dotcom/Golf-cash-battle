// Rectifica el rastro de medallones de Platino (lámina 2b, en perspectiva e inclinado) y saca una repetición de dos
// medallones. El eje va por los centros de los medallones; el ancho crece con la perspectiva.
//   node scripts/make-medallion-trail.mjs <imagen> <salida.webp>
import sharp from 'sharp';

const [src, out] = process.argv.slice(2);
if (!out) throw new Error('uso: make-medallion-trail.mjs <imagen> <salida.webp>');
const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const K = info.width / 1500; // coordenadas tomadas sobre la lámina a 1500 px de ancho
// centros de los medallones 3 a 6 y ancho del rastro en cada uno
const C = [[1321, 1066, 150], [1346, 1258, 160], [1373, 1469, 172], [1404, 1707, 186]].map((c) => c.map((v) => v * K));
const W = 128, H = 256, SS = 3, HALO = 1.12;
const px = (x, y) => {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, r = [0, 0, 0, 0];
  for (const [dx, dy, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
    const i = (Math.min(info.height - 1, y0 + dy) * info.width + Math.min(info.width - 1, x0 + dx)) * 4, a = data[i + 3] / 255;
    for (let k = 0; k < 3; k++) r[k] += data[i + k] * a * w;
    r[3] += a * w;
  }
  return r;
};
// t en medallones: 0 = tercero, 3 = sexto. La repetición va de 0,5 a 2,5 (de raíl a raíl)
const at = (t, u) => {
  const i = Math.max(0, Math.min(2, Math.floor(t))), f = t - i, a = C[i], b = C[i + 1];
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), w = (a[2] + (b[2] - a[2]) * f) * HALO;
  // la perspectiva junta un poco lo de arriba: el centro del tramo se corrige con el crecimiento
  const g = f + 0.06 * f * (f - 1), s = (u - 0.5) * w;
  return px(a[0] + dx * g + (dy / l) * s, a[1] + dy * g - (dx / l) * s);
};
const buf = Buffer.alloc(W * H * 4);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const acc = [0, 0, 0, 0];
  for (let sj = 0; sj < SS; sj++) for (let si = 0; si < SS; si++) {
    const u = (i + (si + 0.5) / SS) / W, v = (j + (sj + 0.5) / SS) / H, t = 0.5 + v * 2;
    const c = at(t, u);
    for (let k = 0; k < 4; k++) acc[k] += c[k];
  }
  const o = (j * W + i) * 4, a = acc[3];
  for (let k = 0; k < 3; k++) buf[o + k] = a > 0 ? Math.min(255, acc[k] / a) : 0;
  buf[o + 3] = (a / (SS * SS)) * 255;
}
await sharp(buf, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 86, alphaQuality: 92 }).toFile(out);
console.log(out, `${W}x${H}`);
