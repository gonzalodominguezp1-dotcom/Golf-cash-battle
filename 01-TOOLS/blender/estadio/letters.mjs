// Rasteriza los textos de las gradas del estadio a mapas de bits de celdas (columna = una butaca, fila = una fila de grada).
// Uso: node 01-TOOLS/blender/estadio/letters.mjs  ->  letters.json (build_estadio.py lo lee; no hace falta node para construir)
import sharp from 'sharp'
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const K = 10 // subpíxeles por celda
// texto: celdas a lo largo y filas de grada
const TEXTS = {
  'GOLF CASH BATTLE': { cols: 88, rows: 12 },
  GCB: { cols: 40, rows: 12 },
}

async function raster(text, cols, rows) {
  const w = cols * K
  const h = rows * K
  const pad = K // margen de una celda a los lados; en vertical el texto ocupa todas las filas
  // se dibuja con tamaño natural, se recorta y se estira (letra condensada) a todo el ancho y alto
  const fs = 200
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${fs * 14}" height="${fs * 2}">
    <rect width="100%" height="100%" fill="black"/>
    <text x="20" y="${fs * 1.4}" fill="white" stroke="white" stroke-width="6" font-family="Arial Black, Arial, Helvetica, sans-serif"
      font-weight="900" font-size="${fs}">${text}</text></svg>`
  // caja del texto, medida a mano sobre el canal rojo
  const full = await sharp(Buffer.from(svg)).extractChannel(0).raw().toBuffer({ resolveWithObject: true })
  const W = full.info.width
  const H = full.info.height
  let x0 = W, x1 = 0, y0 = H, y1 = 0
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (full.data[y * W + x] > 128) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
  const trimmed = await sharp(Buffer.from(svg))
    .extractChannel(0)
    .extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 })
    .png()
    .toBuffer()
  const { data } = await sharp(trimmed)
    .resize(w - 2 * pad, h, { fit: 'fill' })
    .extend({ top: 0, bottom: 0, left: pad, right: pad, background: '#000000' })
    .toColourspace('b-w')
    .raw()
    .toBuffer({ resolveWithObject: true })
  const bits = []
  for (let r = 0; r < rows; r++) {
    let line = ''
    for (let c = 0; c < cols; c++) {
      let s = 0
      for (let y = 0; y < K; y++) for (let x = 0; x < K; x++) s += data[(r * K + y) * w + c * K + x]
      line += s / (K * K) > 110 ? '1' : '0'
    }
    bits.push(line)
  }
  return { cols, rows, bits }
}

const out = {}
for (const [t, { cols, rows }] of Object.entries(TEXTS)) out[t] = await raster(t, cols, rows)
writeFileSync(join(HERE, 'letters.json'), JSON.stringify(out, null, 0).replace(/\],"/g, '],\n"'))
for (const [t, o] of Object.entries(out)) console.log(t + '\n' + o.bits.map((l) => l.replace(/0/g, '.').replace(/1/g, '#')).join('\n'))
