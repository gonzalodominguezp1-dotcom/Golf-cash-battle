// Dibuja el plano cenital del hoyo desde trazado.json.  Uso: node 01-TOOLS/blender/canon/plano.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
const c = JSON.parse(readFileSync(new URL('./trazado.json', import.meta.url), 'utf8'));
const K = 46, X0 = -21.5, Z0 = -20.2, W = 43, H = 40.4, PANEL = 560;
const X = (x) => ((x - X0) * K).toFixed(1), Y = (z) => ((z - Z0) * K).toFixed(1), P = (pts) => pts.map(([x, z]) => `${X(x)},${Y(z)}`).join(' ');
const o = [];
const rect = (r, a) => `<rect x="${X(r.x - r.w / 2)}" y="${Y(r.z - r.d / 2)}" width="${r.w * K}" height="${r.d * K}" ${a}/>`;
const text = (x, z, t, s = 22, a = '') => `<text x="${X(x)}" y="${Y(z)}" font-size="${s}" text-anchor="middle" ${a}>${t}</text>`;
const tag = (x, z, t, col = '#2b1a12') => { const w = t.length * 11.4 + 22; return `<rect x="${X(x) - w / 2}" y="${Y(z) - 22}" width="${w}" height="32" rx="7" fill="${col}" opacity=".9"/>${text(x, z, t, 20, 'fill="#fff" font-weight="600"')}`; };
// fondo del cañón y mesas (la forma de roca que hará Blender: orientativa)
o.push(`<rect width="${W * K}" height="${H * K}" fill="#6d3a2a"/>`);
for (const [x, z, rx, rz] of [[-19, -4, 4, 5], [18, 11, 6, 6], [-3, -18.5, 6, 2], [12, -15.5, 8, 4.2], [-19.5, 7, 3, 3]]) o.push(`<ellipse cx="${X(x)}" cy="${Y(z)}" rx="${rx * K}" ry="${rz * K}" fill="#8d4a33"/>`);
const mesa = (pts, f) => `<polygon points="${P(pts)}" fill="${f}" stroke="#5a2c1e" stroke-width="7" stroke-linejoin="round"/>`;
o.push(mesa([[-18, 10], [-17, 4.8], [-8, 4.5], [-1, 5], [1, 2.9], [-5.6, 3.5], [-6, 4.4], [-1.2, 5.4], [0.8, 4.6], [1, -1.8], [1.8, -3], [5, -3], [8.8, -1.8], [8.8, 9], [7, 14.4], [0, 16], [-8, 14.6], [-10.4, 17.6], [-17.6, 17.6]], '#c8714a'));
o.push(mesa([[-13.6, 3.8], [-5.4, 3.9], [0.4, 4], [0.4, -0.7], [-4.6, -0.6], [-5, -6], [-9, -7.4], [-13, -7.4], [-14, -2]], '#cf7a50'));
o.push(mesa([[-16.2, -10], [-15.8, -16], [-11, -18], [-6, -16.4], [-5.8, -11], [-9, -9.2], [-13.2, -9.1]], '#dd8c5e'));
o.push(mesa([[-3.6, -10.4], [-0.6, -9], [-1.4, -5], [6.6, -4.6], [7, -9.4], [1.5, -10.8], [0, -14.8], [-3.4, -14.6]], '#cf7a50'));
o.push(mesa([[12.2, 3.8], [16, 4], [19, 2], [19, -8], [16, -9.8], [11.4, -9.4], [11, -4.8], [13, -3.8], [13, -0.8], [12.2, -0.8]], '#cf7a50'));
// vacío que salta la bola y pista
for (const p of c.pits) o.push(`<polygon points="${P(p.poly)}" fill="#3a1d16" opacity=".5"/>`);
const west = Math.min(...c.outline.filter(([, z]) => z < -7 && z > -9.4).map(([x]) => x)); // el vacío se sale 3 cm del contorno
const holes = c.pits.map((p) => `M${p.poly.map(([x, z]) => `${X(Math.max(x, west))} ${Y(z)}`).join('L')}Z`).join('');
o.push(`<path fill-rule="evenodd" fill="#4c9a3a" d="M${c.outline.map(([x, z]) => `${X(x)} ${Y(z)}`).join('L')}Z${holes}"/>`);
for (const d of c.model.decks) { const l = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]) * K, x = Math.min(d.a[0], d.b[0]); o.push(`<rect x="${X(x)}" y="${Y(d.a[1] - d.w / 2)}" width="${l}" height="${d.w * K}" fill="url(#tablas)"/>`); }
for (const s of c.slopes) { o.push(rect(s, 'fill="#fff" opacity=".2"')); for (let i = -1; i <= 1; i++) { const x = s.x + i * s.w / 3.4, k = -s.dir[0] * .28; o.push(`<polyline points="${P([[x - k, s.z - .45], [x + k, s.z], [x - k, s.z + .45]])}" fill="none" stroke="#fff" stroke-width="5"/>`); } }
for (const b of c.boosts) o.push(rect(b, 'fill="#39c6e6" opacity=".85" rx="8"'), `<path d="M${X(b.x)} ${Y(b.z - .6)}l-16 24h32z" fill="#fff"/>`);
for (const s of c.sand) o.push(`<ellipse cx="${X(s.x)}" cy="${Y(s.z)}" rx="${s.w / 2 * K}" ry="${s.d / 2 * K}" fill="#efd49a" stroke="#c9a566" stroke-width="3"/>`);
for (const r of c.ramps) o.push(rect(r, 'fill="#8a5a2f" stroke="#4a2c14" stroke-width="4"'), `<path d="M${X(r.x)} ${Y(r.z - .6)}l-20 30h40z" fill="#ffd34d"/>`);
// muros (los que cruzan el vacío no se dibujan)
const near = (x, z) => (x > -13.3 && x < -8.7 && z > -9.25 && z < -7.15);
const seg = (a, b) => near((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) ? '' : `<line x1="${X(a[0])}" y1="${Y(a[1])}" x2="${X(b[0])}" y2="${Y(b[1])}" stroke="#d9d0c3" stroke-width="13" stroke-linecap="round"/>`;
c.outline.forEach((a, i) => o.push(seg(a, c.outline[(i + 1) % c.outline.length]))); c.walls.forEach(([a, b]) => o.push(seg(a, b)));
// tonel
const l = c.loops[0]; o.push(rect({ x: l.x, z: l.z, w: 2.3, d: 1.5 }, 'fill="#7a4a24" stroke="#2f3540" stroke-width="8" rx="10" opacity=".95"'));
const m = c.movers[0]; o.push(`<line x1="${X(m.x - m.range - .5)}" y1="${Y(m.z)}" x2="${X(m.x + m.range + .5)}" y2="${Y(m.z)}" stroke="#333" stroke-width="5" stroke-dasharray="10 6"/>`, rect(m, 'fill="#4b525e" stroke="#111" stroke-width="3" rx="5"'));
const sp = c.spinners[0]; o.push(`<circle cx="${X(sp.x)}" cy="${Y(sp.z)}" r="${sp.len / 2 * K + 8}" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="7 7"/><line x1="${X(sp.x - sp.len / 2)}" y1="${Y(sp.z + .3)}" x2="${X(sp.x + sp.len / 2)}" y2="${Y(sp.z - .3)}" stroke="#5a3416" stroke-width="14" stroke-linecap="round"/>`);
for (const b of c.bumpers) o.push(`<circle cx="${X(b.x)}" cy="${Y(b.z)}" r="${b.r * K}" fill="#8b8078" stroke="#4d4640" stroke-width="4"/>`);
// rutas
const route = (pts, col) => `<polyline points="${P(pts)}" fill="none" stroke="${col}" stroke-width="7" stroke-dasharray="16 12" stroke-linejoin="round" opacity=".95"/>`;
o.push(route([[-14, 14.4], [-13.2, 8.4], [-4.3, 8], [-2.6, 11.9], [2.4, 12.3], [3.96, 10.2], [3.96, 6.5], [3.24, 4.6], [3.24, 1.7]], '#fff'));
o.push(route([[4, 10.2], [6.6, 8.2], [6.6, 2.2]], '#fff'));
o.push(route([[3.24, 1.7], [-10.9, 1.7], [-11, -11], [-11.9, -14]], '#ff4d4d'), route([[3.24, 1.7], [3.24, -7], [0.4, -7.2], [-1.3, -12.4], [-7.6, -12.7], [-11.9, -14]], '#ffd34d'), route([[3.24, 1.7], [7.4, 1.5], [13.8, 1.4], [15.9, 0], [16, -5.4], [14, -6.8], [3.6, -7]], '#5ab8ff'));
// decorado
const deco = (x, z, e) => text(x, z, e, 50);
o.push(`<g stroke="#4a2c14" stroke-width="5" fill="#a87443"><rect x="${X(-8.1)}" y="${Y(-3.6)}" width="80" height="80"/><circle cx="${X(-7.23)}" cy="${Y(-2.73)}" r="58" fill="none" stroke-dasharray="14 9" stroke-width="16" stroke="#6b4a2e"/></g>`);
o.push(`<g stroke="#4a2c14" stroke-width="5" fill="#b98350"><rect x="${X(12.7)}" y="${Y(-3.4)}" width="78" height="78"/><path d="M${X(12.7)} ${Y(-3.4)}l78 78m0 -78l-78 78"/></g>`);
o.push(`<path d="M${X(-9.2)} ${Y(4.5)}q90 -45 180 0" stroke="#e09a6d" stroke-width="34" fill="none"/>`);
for (const [x, z] of [[-17, 6], [-10.6, 10.5], [-8.6, 12], [0, 9.6], [9.8, 11.5], [-13.2, -4], [-15.4, -9.9], [-7, -16.9], [18.3, 3.2], [10.6, -9.2], [-3, -6.2], [6.4, -3.8]]) o.push(`<circle cx="${X(x)}" cy="${Y(z)}" r="17" fill="#2f7d3b" stroke="#174a20" stroke-width="4"/>`);
for (const [x, z] of [[-10.7, 13], [8.7, 7.4], [18.2, 2.2], [-14.6, 0]]) o.push(`<circle cx="${X(x)}" cy="${Y(z)}" r="26" fill="#ffd97a" opacity=".45"/><circle cx="${X(x)}" cy="${Y(z)}" r="10" fill="#ffd97a" stroke="#4a2c14" stroke-width="4"/>`);
// salida y hoyo
o.push(`<circle cx="${X(c.tee[0])}" cy="${Y(c.tee[1])}" r="17" fill="#fff" stroke="#111" stroke-width="5"/>`, `<circle cx="${X(c.cup[0])}" cy="${Y(c.cup[1])}" r="15" fill="#111" stroke="#fff" stroke-width="4"/><path d="M${X(c.cup[0])} ${Y(c.cup[1])}v-86l48 20l-48 20" fill="#e8402a" stroke="#fff" stroke-width="5"/>`);
o.push(tag(-14, 16.9, 'SALIDA · 1,2 m', '#111'), tag(-11.6, -18.4, 'GREEN Y HOYO · 1,4 m', '#b32614'), tag(-8.2, 9.9, 'Viaducto cuesta abajo'), tag(0.3, 14.8, 'Curva del cañón'), tag(-0.2, 6.2, 'TONEL (looping)'), tag(10.8, 5.7, 'Vagoneta'), tag(-7.5, 3.7, 'Balancín'), tag(-6.2, -4.6, 'Molino de viento'), tag(-15.8, -3.4, 'Viento'), tag(-16.4, -8.1, 'SALTO GRANDE', '#b32614'), tag(7.6, -3.1, 'SALTO CORTO', '#8a6a00'), tag(10.6, 3.4, 'Puente de tablas'), tag(9.2, -4.9, 'Puente de tablas'), tag(14.6, -10.6, 'MESA DE LA TORRE · 0,8 m'), tag(3.4, -10.4, 'MESA DEL MEDIO · 0,8 m'), tag(-4.7, -10.3, 'Puente en cuesta'), tag(-14.8, 4.6, 'MESA DEL MOLINO · 0,7 m'), tag(5.4, 16.2, 'PLAZA DEL TONEL · 0 m'), tag(-2.4, 5, 'Arco'));
o.push(`<g stroke="#fff" stroke-width="5"><path d="M${X(12)} ${Y(18.6)}h${5 * K}m0 -10v20m-${5 * K} 0v-20"/></g>${text(14.5, 18.2, '5 m', 24, 'fill="#fff" font-weight="700"')}`);
// panel
const px = W * K + 34; let y = 74; const q = [];
const line = (t, s = 23, a = 'fill="#f6e7d6"', dy = 34) => { q.push(`<text x="${px}" y="${y}" font-size="${s}" ${a}>${t}</text>`); y += dy; };
const key = (sw, t) => { q.push(`<g transform="translate(${px},${y - 20})">${sw}</g><text x="${px + 62}" y="${y}" font-size="22" fill="#f6e7d6">${t}</text>`); y += 42; };
line('El Gran Cañón', 50, 'fill="#fff" font-weight="800"', 42); line('Plano desde arriba · escala real', 22, 'fill="#e9b48f"', 58);
line(`Par ${c.par}  ·  Máximo ${c.maxStrokes}`, 34, 'fill="#ffd34d" font-weight="700"', 44); line('Mínimo encontrado: 4 golpes'); line('Media simulada: 8,9 golpes'); line('Tamaño: 34 × 32 m', 23, undefined, 62);
line('Los tres caminos', 30, 'fill="#fff" font-weight="700"', 44); const dash = (k) => `<path d="M0 12h48" stroke="${k}" stroke-width="7" stroke-dasharray="14 8"/>`;
key(dash('#ff4d4d'), 'Molino: salto directo al green'); line('  media 11 · el viento da el impulso', 20, 'fill="#e9b48f"', 40);
key(dash('#ffd34d'), 'Tonel y salto corto'); line('  media 9 · floja, cae al vacío', 20, 'fill="#e9b48f"', 40);
key(dash('#5ab8ff'), 'Torre: por los puentes, sin saltos'); line('  media 13 · la más larga y segura', 20, 'fill="#e9b48f"', 56);
line('Leyenda', 30, 'fill="#fff" font-weight="700"', 44);
key('<rect width="48" height="24" fill="#d9d0c3"/>', 'Muro de piedra'); key('<rect width="48" height="24" fill="url(#tablas)"/>', 'Puente de madera con barandilla'); key('<rect width="48" height="24" fill="#39c6e6"/>', 'Viento: acelera la bola'); key('<rect width="48" height="24" fill="#8a5a2f"/><path d="M24 2l-12 18h24z" fill="#ffd34d"/>', 'Rampa de salto'); key('<rect width="48" height="24" fill="#4c9a3a"/><path d="M12 3l12 9l-12 9M26 3l12 9l-12 9" fill="none" stroke="#fff" stroke-width="4"/>', 'Cuesta (la flecha sube)'); key('<ellipse cx="24" cy="12" rx="24" ry="12" fill="#efd49a"/>', 'Arena: frena'); key('<circle cx="24" cy="12" r="13" fill="#8b8078"/>', 'Roca: rebota'); key('<rect width="48" height="24" fill="#3a1d16"/>', 'Vacío: repites el golpe'); key('<circle cx="24" cy="12" r="11" fill="#2f7d3b"/>', 'Cactus'); key('<circle cx="24" cy="12" r="10" fill="#ffd97a"/>', 'Farol encendido');
y += 14; line('La roca es orientativa: su forma', 20, 'fill="#e9b48f"', 27); line('final se modela en Blender.', 20, 'fill="#e9b48f"', 27);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * K + PANEL}" height="${H * K}" font-family="Segoe UI, Arial, sans-serif"><defs><pattern id="tablas" width="22" height="22" patternUnits="userSpaceOnUse"><rect width="22" height="22" fill="#b07a45"/><path d="M0 0v22" stroke="#5a3416" stroke-width="5"/></pattern></defs>${o.join('\n')}<rect x="${W * K}" width="${PANEL}" height="${H * K}" fill="#2b1a12"/>${q.join('\n')}</svg>`;
const out = new URL('../../../02-DOCS/attachments/gran-canon/', import.meta.url);
writeFileSync(new URL('plano.svg', out), svg);
await sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true }).toFile((await import('node:url')).fileURLToPath(new URL('plano.png', out)));
