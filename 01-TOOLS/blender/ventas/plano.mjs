// Dibuja el plano cenital desde trazado.json.  Uso: node 01-TOOLS/blender/ventas/plano.mjs
// Las cifras del panel salen de medidas.json (las copia a mano quien mide con difficulty-lab).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
const lee = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const c = lee('./trazado.json'), med = lee('./medidas.json');
const K = 34, X0 = -21, Z0 = -26.5, W = 42, H = 52, PANEL = 640;
const X = (x) => +((x - X0) * K).toFixed(1), Y = (z) => +((z - Z0) * K).toFixed(1), P = (pts) => pts.map(([x, z]) => `${X(x)},${Y(z)}`).join(' ');
const o = [], add = (...s) => o.push(...s);
const rect = (r, a) => `<rect x="${X(r.x - r.w / 2)}" y="${Y(r.z - r.d / 2)}" width="${r.w * K}" height="${r.d * K}" ${a}/>`;
const text = (x, z, t, s = 20, a = '') => `<text x="${X(x)}" y="${Y(z)}" font-size="${s}" text-anchor="middle" ${a}>${t}</text>`;
const tag = (x, z, t, col = '#2b1a12') => { const w = t.length * 9.6 + 20; return `<rect x="${X(x) - w / 2}" y="${Y(z) - 19}" width="${w}" height="27" rx="6" fill="${col}" opacity=".92"/>${text(x, z, t, 17, 'fill="#fff" font-weight="600"')}`; };
const line = (a, b, s) => `<line x1="${X(a[0])}" y1="${Y(a[1])}" x2="${X(b[0])}" y2="${Y(b[1])}" ${s}/>`;
const circ = (x, z, r, a) => `<circle cx="${X(x)}" cy="${Y(z)}" r="${r * K}" ${a}/>`;
// edificio (lo hará Blender): muro exterior, tejado, tendidos y callejón del este
add(`<rect width="${W * K}" height="${H * K}" fill="#b9b3a6"/>`);
add(circ(0, 6, 17, 'fill="#a9502f" stroke="#7a3520" stroke-width="8"'), circ(0, 6, 16.2, 'fill="#c98a5f"'), circ(0, 6, 14.9, 'fill="#cfc8ba"'));
for (let r = 13.6; r < 14.9; r += 0.4) add(circ(0, 6, r, 'fill="none" stroke="#a59d8d" stroke-width="2"'));
add(circ(0, 6, 13.2, 'fill="#dcb98a"'));
add(`<rect x="${X(-5.5)}" y="${Y(-11)}" width="${11 * K}" height="${3 * K}" fill="#b4532f" stroke="#7a3520" stroke-width="5"/>`);
for (const x of [-5.5, 3.9]) add(`<rect x="${X(x)}" y="${Y(-11.3)}" width="${1.6 * K}" height="${1.6 * K}" fill="#8f3f25" stroke="#5e2715" stroke-width="4"/>`);
// suelo de juego
const poly = (id) => `<polygon points="${P(c.outline)}" ${id}/>`;
add(`<clipPath id="s">${poly('')}</clipPath>`, poly('fill="#e3bd83"'));
add(`<g clip-path="url(#s)"><rect x="0" y="0" width="${W * K}" height="${Y(-11)}" fill="#8f9aa0"/><rect x="0" y="${Y(-11)}" width="${W * K}" height="${5 * K}" fill="#b7745a"/>${circ(0, 6, 11, 'fill="#e8c486"')}${circ(0, 6, 9.4, 'fill="none" stroke="#fff" stroke-width="4"')}${circ(0, 6, 7.4, 'fill="none" stroke="#fff" stroke-width="4"')}</g>`);
// piezas llanas
for (const s of c.sand) add(`<ellipse cx="${X(s.x)}" cy="${Y(s.z)}" rx="${s.w / 2 * K}" ry="${s.d / 2 * K}" fill="#5a3820" stroke="#3a2212" stroke-width="3"/>`);
for (const b of c.boosts) { const [dx, dz] = b.dir; add(rect(b, 'fill="#ff4fa3" stroke="#ffd34d" stroke-width="5" rx="10"'), `<path d="M0 -16l14 24h-28z" fill="#fff" transform="translate(${X(b.x)},${Y(b.z)}) rotate(${Math.atan2(dx, -dz) * 57.3})"/>`); }
for (const r of c.ramps) add(rect(r, 'fill="#8a5a2f" stroke="#4a2c14" stroke-width="3"'), `<path d="M0 -16l14 24h-28z" fill="#ffd34d" transform="translate(${X(r.x)},${Y(r.z)}) rotate(${Math.atan2(r.dir[0], -r.dir[1]) * 57.3})"/>`);
// muros: dentro, barrera roja; fuera, piedra
const muro = (a, b) => line(a, b, `stroke="${(a[1] + b[1]) / 2 < -6 ? '#f3efe6' : '#a3241c'}" stroke-width="${0.3 * K}" stroke-linecap="round"`);
c.outline.forEach((a, i) => add(muro(a, c.outline[(i + 1) % c.outline.length]))); c.walls.forEach(([a, b]) => add(muro(a, b)));
// muleta, toros, banderillas y bolardos
for (const w of c.windmills) add(line([w.x - w.w / 2, w.gateZ], [w.x + w.w / 2, w.gateZ], 'stroke="#e0182d" stroke-width="15"'));
c.movers.forEach((m, i) => {
  const ex = m.axis === 'x', k = m.range + (ex ? m.w : m.d) / 2, l = (ex ? m.w : m.d) / 2, B = i % 2;
  add(line(ex ? [m.x - k, m.z] : [m.x, m.z - k], ex ? [m.x + k, m.z] : [m.x, m.z + k], 'stroke="#111" stroke-width="4" stroke-dasharray="9 6"'));
  const cuernos = (s) => `<path d="M${s * (l - .45) * K} ${-.25 * K}q${s * .4 * K} ${-.1 * K} ${s * .43 * K} ${.1 * K}M${s * (l - .45) * K} ${.25 * K}q${s * .4 * K} ${.1 * K} ${s * .43 * K} ${-.1 * K}" fill="none" stroke="#fff3d6" stroke-width="5" stroke-linecap="round"/>`;
  const cola = `<path d="M${-(l - .5) * K} 0q${-.25 * K} ${.3 * K} ${-.45 * K} 0" fill="none" stroke="#111" stroke-width="5"/>`;
  add(`<g transform="translate(${X(m.x)},${Y(m.z)}) rotate(${ex ? 0 : 90})"><rect x="${-(l - .42) * K}" y="${-.36 * K}" width="${(2 * l - .84) * K}" height="${.72 * K}" rx="9" fill="#15120f" stroke="#000" stroke-width="2"/>${cuernos(1)}${B ? cola : cuernos(-1)}</g>`);
});
for (const s of c.spinners) { const l = s.len / 2; add(circ(s.x, s.z, l, 'fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="6 6"'), line([s.x - l, s.z + .3], [s.x + l, s.z - .3], 'stroke="#f7d117" stroke-width="9"'), line([s.x - l, s.z + .3], [s.x + l, s.z - .3], 'stroke="#c8102e" stroke-width="9" stroke-dasharray="9 9"'), circ(s.x, s.z, .13, 'fill="#444"')); }
for (const b of c.bumpers) add(circ(b.x, b.z, b.r, 'fill="#4b5157" stroke="#fff" stroke-width="3"'));
// rutas
const ruta = (pts, col) => add(`<polyline points="${P(pts)}" fill="none" stroke="#000" stroke-width="9" stroke-linejoin="round" opacity=".35"/><polyline points="${P(pts)}" fill="none" stroke="${col}" stroke-width="5" stroke-dasharray="13 9" stroke-linejoin="round"/>`);
for (const r of med.rutas) ruta(r.puntos, r.color);
add(circ(...c.tee, .4, 'fill="#fff" stroke="#111" stroke-width="4"'), circ(...c.cup, .36, 'fill="#111" stroke="#fff" stroke-width="4"'), `<path d="M${X(c.cup[0])} ${Y(c.cup[1])}v-64l38 15l-38 15" fill="#e8402a" stroke="#fff" stroke-width="4"/>`);
for (const [x, z, t, col] of med.etiquetas) add(tag(x, z, t, col ?? undefined));
add(`<g stroke="#222" stroke-width="5"><path d="M${X(14)} ${Y(24.3)}h${5 * K}m0 -9v18m-${5 * K} 0v-18"/></g>${text(16.5, 23.9, '5 m', 20, 'fill="#222" font-weight="700"')}`, `<path d="M${X(18.8)} ${Y(-22.6)}l13 36l-13 -8l-13 8z" fill="#222"/>${text(18.8, -23, 'N del juego', 17, 'fill="#222" font-weight="700"')}`);
// panel
const px = W * K + 30, q = []; let y = 66;
const fila = (t, s = 21, a = 'fill="#f6e7d6"', dy = 31) => { q.push(`<text x="${px}" y="${y}" font-size="${s}" ${a}>${t}</text>`); y += dy; };
const clave = (sw, t) => { q.push(`<g transform="translate(${px},${y - 18})">${sw}</g><text x="${px + 62}" y="${y}" font-size="20" fill="#f6e7d6">${t}</text>`); y += 38; };
const h2 = (t) => { y += 16; fila(t, 27, 'fill="#fff" font-weight="700"', 40); };
fila(c.name, 40, 'fill="#fff" font-weight="800"', 38); fila('Plano desde arriba · escala real', 20, 'fill="#e9b48f"', 50);
fila(`Par ${c.par}  ·  Máximo ${c.maxStrokes}`, 31, 'fill="#ffd34d" font-weight="700"', 42); for (const t of med.resumen) fila(t);
h2('Rutas'); for (const r of med.rutas) { clave(`<path d="M0 12h48" stroke="${r.color}" stroke-width="6" stroke-dasharray="13 8"/>`, r.nombre); fila(`\u2003\u2003\u2003\u2009${r.nota}`, 18, 'fill="#e9b48f"', 34); }
h2('Leyenda');
clave('<rect x="4" y="2" width="40" height="20" rx="6" fill="#000" stroke="#fff3d6"/>', 'Toro: se mueve por la línea negra'); clave('<path d="M0 12h48" stroke="#f7d117" stroke-width="9"/><path d="M0 12h48" stroke="#c8102e" stroke-width="9" stroke-dasharray="9 9"/>', 'Banderilla: gira en su círculo');
clave('<path d="M0 12h48" stroke="#e0182d" stroke-width="14"/>', 'Muleta: 3 s abierta, 1,2 s cerrada'); clave('<rect width="48" height="24" rx="6" fill="#ff4fa3" stroke="#ffd34d" stroke-width="4"/>', 'Capote rosa: lanza la bola'); clave('<ellipse cx="24" cy="12" rx="24" ry="12" fill="#5a3820"/>', 'Barro: frena');
clave('<path d="M0 12h48" stroke="#a3241c" stroke-width="11"/>', 'Barrera y burladero'); clave('<path d="M0 12h48" stroke="#f3efe6" stroke-width="11"/>', 'Muro o bordillo de piedra'); clave('<rect width="48" height="24" fill="#8a5a2f"/><path d="M24 3l-11 18h22z" fill="#ffd34d"/>', 'Rampa: salta el bordillo'); clave('<circle cx="24" cy="12" r="11" fill="#4b5157" stroke="#fff" stroke-width="3"/>', 'Bolardo: rebota');
y += 10; for (const t of ['El edificio (ladrillo y tendidos) es', 'orientativo: se modela en Blender.']) fila(t, 18, 'fill="#e9b48f"', 25);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * K + PANEL}" height="${H * K}" font-family="Segoe UI, Arial, sans-serif">${o.join('\n')}<rect x="${W * K}" width="${PANEL}" height="${H * K}" fill="#2b1a12"/>${q.join('\n')}</svg>`;
const out = new URL('../../../02-DOCS/attachments/ventas/plano.png', import.meta.url);
writeFileSync(fileURLToPath(out).replace(/png$/, 'svg'), svg);
await sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true }).toFile(fileURLToPath(out));
console.log('plano.png', W * K + PANEL, 'x', H * K);
