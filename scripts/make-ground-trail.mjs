// Convierte un rastro ilustrado (vertical, fondo transparente, bola arriba) en una textura que se repite a lo largo:
// quita la bola (se empieza por debajo), endereza la curva siguiendo su centro y funde los dos extremos.
//   node scripts/make-ground-trail.mjs <imagen> <salida.webp> <y0> <y1> [ancho=290] [W=128] [H=512]
import sharp from 'sharp';

const [src, out, y0s, y1s, wid = '290', Ws = '128', Hs = '512'] = process.argv.slice(2);
if (!y1s) throw new Error('uso: make-ground-trail.mjs <imagen> <salida.webp> <y0> <y1> [ancho] [W] [H]');
const y0 = +y0s, y1 = +y1s, width = +wid, W = +Ws, H = +Hs;
const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const at = (x, y, c) => data[(Math.min(info.height - 1, Math.max(0, y)) * info.width + Math.min(info.width - 1, Math.max(0, x))) * 4 + c];

// centro de cada fila (píxeles casi opacos; el halo no cuenta), suavizado para conservar el borde irregular
const raw = [];
for (let y = y0; y < y1; y++) {
  let s = 0, n = 0;
  for (let x = 0; x < info.width; x++) if (at(x, y, 3) > 200) { s += x; n++; }
  raw.push(n ? s / n : raw.at(-1) ?? info.width / 2);
}
const center = raw.map((_, i) => {
  let s = 0, n = 0;
  for (let k = Math.max(0, i - 30); k <= Math.min(raw.length - 1, i + 30); k++) { s += raw[k]; n++; }
  return s / n;
});

const blend = Math.round((y1 - y0) * 0.16); // solape de los extremos para que la repetición no tenga corte
const rows = y1 - y0 - blend;
const sample = (row, u) => {
  const x = Math.round(center[row] + (u - 0.5) * width), y = y0 + row;
  const a = at(x, y, 3) / 255;
  const k = a < 0.55 ? 0 : Math.min(1, (a - 0.55) / 0.35); // fuera el halo difuso
  return [at(x, y, 0) * k, at(x, y, 1) * k, at(x, y, 2) * k, k];
};
const SS = 3; // sobremuestreo
const px = Buffer.alloc(W * H * 4);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const acc = [0, 0, 0, 0];
  for (let sj = 0; sj < SS; sj++) for (let si = 0; si < SS; si++) {
    const u = (i + (si + 0.5) / SS) / W, r = Math.min(rows - 1, Math.floor(((j + (sj + 0.5) / SS) / H) * rows));
    let c = sample(r, u);
    if (r < blend) { // el principio aparece mientras se apaga lo que sigue al final
      const m = r / blend, d = sample(rows + r, u);
      c = c.map((v, q) => v * m + d[q] * (1 - m));
    }
    for (let q = 0; q < 4; q++) acc[q] += c[q];
  }
  const o = (j * W + i) * 4, a = acc[3];
  for (let q = 0; q < 3; q++) px[o + q] = a > 0 ? Math.min(255, acc[q] / a) : 0;
  px[o + 3] = (a / (SS * SS)) * 255;
}
await sharp(px, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 82, alphaQuality: 90 }).toFile(out);
console.log(out, `${W}x${H}`, `largo/ancho ${(rows / width).toFixed(2)}`);
