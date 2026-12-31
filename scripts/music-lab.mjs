// Escucha y mide la música de un mapa sin abrir el juego: node scripts/music-lab.mjs <id> [carpeta de salida]
// Escribe <id>.mp3 y <id>.png (espectrograma) con ffmpeg y dice lo que se puede medir sin oírla.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MUSIC_RATE, pieceSeconds, renderPiece } from '../src/game/audio/pieceSynth.js';

const [id, dir = join(tmpdir(), 'golfito-musica')] = process.argv.slice(2);
if (!id) { console.error('Falta el id de la pieza'); process.exit(1); }
const { default: piece } = await import(`../src/game/audio/pieces/${id}.js`);
const t0 = performance.now(), d = await renderPiece(piece), ms = Math.round(performance.now() - t0);
const db = (v) => (20 * Math.log10(Math.max(v, 1e-9))).toFixed(1);
const rms = (x, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / (b - a)); };
const band = (lo, hi) => {
  const a = 1 - Math.exp((-2 * Math.PI * lo) / MUSIC_RATE), b = 1 - Math.exp((-2 * Math.PI * hi) / MUSIC_RATE);
  let l = 0, h = 0;
  return d.map((v) => { h += b * (v - h); l += a * (h - l); return h - l; });
};
const notes = piece.notes(), use = {};
for (const n of notes) use[n.ins] = (use[n.ins] ?? 0) + 1;
console.log(`${piece.title}: ${pieceSeconds(piece).toFixed(1)} s, ${notes.length} notas, cálculo ${ms} ms (tope 3000)`);
console.log('notas por instrumento:', use);
console.log(`volumen ${db(rms(d))} dB (objetivo -17,1) · pico ${d.reduce((p, v) => Math.max(p, Math.abs(v)), 0).toFixed(2)} · válida ${d.every(Number.isFinite)}`);
console.log('bandas (dB):', Object.entries({ graves: [30, 150], medioBajos: [150, 500], medios: [500, 2000], agudos: [2000, 9000] }).map(([k, r]) => `${k} ${db(rms(band(...r)))}`).join(' · '));
const w = MUSIC_RATE * 4;
console.log('volumen cada 4 s (dB):', Array.from({ length: Math.ceil(d.length / w) }, (_, i) => db(rms(d, i * w, Math.min(d.length, (i + 1) * w)))).join(' '));
// cada instrumento por separado, para ver quién tapa a quién
const solo = {};
for (const ins of Object.keys(use)) {
  let sum = 0;
  for (const n of notes) if (n.ins === ins) {
    const v = piece.instruments[ins].voice({ f: n.midi == null ? 0 : 440 * 2 ** ((n.midi - 69) / 12), dur: n.len * piece.stepSeconds, vel: 1, rate: MUSIC_RATE, seed: 1 });
    let s = 0;
    for (const x of v) s += x * x;
    sum += (s / MUSIC_RATE) * (piece.instruments[ins].gain * n.vel) ** 2;
  }
  solo[ins] = db(Math.sqrt(sum / pieceSeconds(piece)));
}
console.log('peso aproximado de cada instrumento, antes de nivelar (dB):', solo);
mkdirSync(dir, { recursive: true });
const ff = (args, input) => { const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { input }); if (r.status) console.error('ffmpeg:', r.error?.message ?? String(r.stderr)); };
const raw = ['-f', 'f32le', '-ar', String(MUSIC_RATE), '-ac', '1', '-i', '-'], bytes = Buffer.from(d.buffer);
ff([...raw, '-b:a', '128k', join(dir, `${id}.mp3`)], bytes);
ff([...raw, '-lavfi', 'showspectrumpic=s=1200x500:legend=1:scale=log:fscale=log', join(dir, `${id}.png`)], bytes);
console.log('archivos:', join(dir, `${id}.mp3`), join(dir, `${id}.png`));
