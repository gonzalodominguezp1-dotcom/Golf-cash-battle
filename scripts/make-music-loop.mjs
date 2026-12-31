// Convierte una canción con principio y final en el bucle de un mapa: node scripts/make-music-loop.mjs <carpeta> [id...]
// La cola del final no se corta: suena debajo del principio, que vuelve a entrar a compás. Iguala el volumen, comprime y
// escribe public/audio/music/<id>.mp3. La duración del bucle que imprime va en RECORDED (src/game/audio.js).
// El mp3 lleva PAD segundos de más a cada lado, repitiendo el propio bucle: así da igual el silencio que meta el códec.
import { spawnSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// from: primer golpe (s) · to: dónde vuelve a entrar ese golpe · end: hasta dónde se oye la cola
const SONGS = {
  canon: { file: 'Where_the_Canyon_Breathes.mp3', from: 0.51, to: 78.4 },
  runas: { file: 'Lullaby_for_the_Stone.mp3', from: 0.04, to: 84.02, end: 86.8 }, // en 86,9 hay un golpe suelto
  estanque: { file: 'Summer_Night_at_the_Koi_Pond.mp3', from: 1.7, to: 80.7 },
  santuario: { file: 'Cathedral_of_First_Light.mp3', from: 0.49, to: 80.64 },
  selva: { file: 'Lagoon_of_the_Ancients.mp3', from: 0.03, to: 69.09 },
  roble: { file: 'Gold_in_the_Orchard.mp3', from: 0.24, to: 76.98 },
  volcan: { file: 'Across_the_Molten_Ridge.mp3', from: 0.06, to: 77.37 },
};
const RATE = 44100, PAD = 0.25, LEAD = 0.03; // LEAD: el ataque empieza un poco antes del golpe
const LUFS = -18; // como las pistas compuestas por código
const BITRATE = '112k';

const ffmpeg = (args, input) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-y', ...args], { input, maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(String(r.stderr ?? r.error).slice(-600));
  return r;
};
const RAW = ['-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', '-'];
const bytes = (d) => Buffer.from(d.buffer, d.byteOffset, d.byteLength);

const [dir, ...only] = process.argv.slice(2);
if (!dir) { console.error('Falta la carpeta de las canciones'); process.exit(1); }
const out = new URL('../public/audio/music/', import.meta.url);
mkdirSync(out, { recursive: true });
for (const id of only.length ? only : Object.keys(SONGS)) {
  const { file, from, to, end } = SONGS[id];
  const pcm = ffmpeg(['-loglevel', 'error', '-i', join(dir, file), '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-']).stdout;
  const d = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength - (pcm.byteLength % 8)));
  const total = d.length / 2, a = Math.max(0, Math.round((from - LEAD) * RATE)), n = Math.round((to - from) * RATE);
  const stop = Math.min(total, end ? Math.round(end * RATE) : total), fade = Math.round(0.4 * RATE), ramp = Math.round(0.02 * RATE);
  const loop = new Float32Array(n * 2);
  for (let i = 0; i < n * 2; i++) loop[i] = d[a * 2 + i];
  // entrada suave de 20 ms solo en lo nuevo, y la cola encima, que llega entera desde el final del bucle
  for (let i = 0; i < ramp * 2; i++) loop[i] *= (i >> 1) / ramp;
  for (let f = a + n; f < stop; f++) {
    const g = Math.min(1, (stop - f) / fade), at = f - a - n;
    loop[at * 2] += d[f * 2] * g;
    loop[at * 2 + 1] += d[f * 2 + 1] * g;
  }
  const lufs = Number(String(ffmpeg([...RAW, '-af', 'ebur128', '-f', 'null', '-'], bytes(loop)).stderr).match(/I:\s+(-?[\d.]+) LUFS(?![\s\S]*I:)/)[1]);
  const gain = 10 ** ((LUFS - lufs) / 20), pad = Math.round(PAD * RATE);
  const full = new Float32Array((n + pad * 2) * 2);
  for (let f = 0; f < n + pad * 2; f++) {
    const s = (f - pad + n) % n;
    full[f * 2] = loop[s * 2] * gain;
    full[f * 2 + 1] = loop[s * 2 + 1] * gain;
  }
  const path = new URL(`${id}.mp3`, out);
  ffmpeg(['-loglevel', 'error', ...RAW, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', BITRATE, path.pathname.replace(/^\/([A-Z]:)/i, '$1')], bytes(full));
  console.log(`${id}: bucle ${(n / RATE).toFixed(3)} s · ${lufs} → ${LUFS} LUFS · pico ${full.reduce((p, v) => Math.max(p, Math.abs(v)), 0).toFixed(2)} · ${(statSync(path).size / 1024).toFixed(0)} KB`);
}
