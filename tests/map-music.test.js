// Música de los mapas (src/game/audio/pieces/*.js). MUSIC_PIECE=<id> comprueba solo esa.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { RECORDED } from '../src/game/audio.js';
import { MUSIC_RATE, pieceFrames, pieceSeconds, renderPiece } from '../src/game/audio/pieceSynth.js';
import { renderPieceMusic } from '../src/game/audio/pieceMusic.js';
import { PIECES } from '../src/game/audio/pieces/index.js';
import { THEMES, themeOf } from '../src/game/themes.js';
import { raceCourse } from '../src/game/race/raceCourse.js';
import { RACE_TRACKS } from '../src/game/race/raceTracks.js';
import { COURSES } from '../src/game/courses.js';

const dir = new URL('../src/game/audio/pieces/', import.meta.url);
const only = process.env.MUSIC_PIECE;
const ids = readdirSync(dir).filter((f) => f !== 'index.js').map((f) => f.replace('.js', '')).filter((id) => !only || id === only);
const rms = (d, a = 0, b = d.length) => { let s = 0; for (let i = a; i < b; i++) s += d[i] * d[i]; return Math.sqrt(s / (b - a)); };

if (only && !existsSync(new URL(`${only}.js`, dir))) throw new Error(`no existe la pieza ${only}`);

for (const id of ids) {
  test(`${id}: partitura válida y pista sin saturar, sin huecos y sin costura`, async () => {
    const { default: piece } = await import(new URL(`${id}.js`, dir).href);
    assert.equal(piece.id, id);
    assert.ok(pieceSeconds(piece) >= 55 && pieceSeconds(piece) <= 100, `${pieceSeconds(piece)} s`);
    const notes = piece.notes(), used = new Set();
    for (const n of notes) {
      const what = `${id}: ${JSON.stringify(n)}`;
      assert.ok(piece.instruments[n.ins], what);
      assert.ok(n.step >= 0 && n.step < piece.steps && n.len > 0 && n.vel > 0 && n.vel <= 1.2, what);
      if (n.midi != null) assert.ok(Number.isFinite(n.midi) && n.midi >= 24 && n.midi <= 103, what);
      used.add(n.ins);
    }
    assert.deepEqual([...used].sort(), Object.keys(piece.instruments).sort(), 'todos los instrumentos se usan');

    const d = await renderPiece(piece);
    assert.equal(d.length, pieceFrames(piece));
    assert.ok(d.every(Number.isFinite));
    assert.ok(d.reduce((p, v) => Math.max(p, Math.abs(v)), 0) <= 0.901);
    assert.ok(rms(d) > 0.09 && rms(d) < 0.15, `volumen ${rms(d).toFixed(3)}: un pico suelto no deja subir la pista`);
    for (let i = 0; i + MUSIC_RATE <= d.length; i += MUSIC_RATE) assert.ok(rms(d, i, i + MUSIC_RATE) > 0.01, `muda en ${i / MUSIC_RATE} s`);
    // costura: el salto entre la última muestra y la primera no es mayor que los que ya hay al empezar otros compases
    const jump = (i) => Math.abs(d[i % d.length] - d[(i + d.length - 1) % d.length]);
    let top = 0;
    for (let i = 1; i < d.length; i++) top = Math.max(top, jump(i));
    assert.ok(jump(0) < Math.max(0.05, top * 0.7), `costura ${jump(0).toFixed(3)}`);
  });
}

test('cada pista grabada tiene su mp3, con el bucle entero y margen a los dos lados', () => {
  for (const [id, seconds] of Object.entries(RECORDED)) {
    const bytes = statSync(new URL(`../public/audio/music/${id}.mp3`, import.meta.url)).size;
    const long = (bytes * 8) / 112000; // caudal fijo: 112 kbps
    assert.ok(long >= seconds + 0.45 && long < seconds + 0.8, `${id}: ${long.toFixed(2)} s para un bucle de ${seconds}`);
    assert.ok(bytes < 1.3 * 1024 * 1024, `${id}: pesa ${bytes}`);
    assert.equal(PIECES[id], undefined, `${id} no está a la vez por código`);
  }
});

test('cada mapa con música compuesta está enlazado de punta a punta', { skip: only ? 'solo una pieza' : false }, () => {
  assert.deepEqual(Object.keys(PIECES).sort(), [...ids].sort());
  const audio = readFileSync(new URL('../src/game/audio.js', import.meta.url), 'utf8');
  const listed = audio.match(/for \(const id of \[([^\]]+)\]/)[1].match(/\w+/g);
  for (const id of ids) {
    assert.equal(PIECES[id].id, id);
    assert.ok(listed.includes(id), `${id} en audio.js`);
    assert.ok(COURSES.some((c) => THEMES[c.theme].music === id), `${id} tiene mapa`);
  }
  // cada pista en un solo tema, y ningún otro tema con música salvo los que ya la tenían
  const themed = Object.values(THEMES).map((t) => t.music).filter(Boolean);
  assert.deepEqual(themed.sort(), [...ids, ...Object.keys(RECORDED), 'arcade', 'kraken', 'fortaleza', 'ventas', 'operacion'].sort());
  // el único mapa sin pista es El Gran Estadio, que tiene la grada
  assert.deepEqual([...new Set(COURSES.filter((c) => !THEMES[c.theme].music).map((c) => c.theme))], ['stadium']);
});

test('sin Worker, la pista se calcula en el hilo principal y llega entera al búfer', { skip: only ? 'solo una pieza' : false }, async () => {
  const made = [];
  const ctx = { createBuffer: (channels, length, rate) => { const b = { channels, length, rate, copyToChannel: (d, c) => { b.data = d; b.at = c; } }; made.push(b); return b; } };
  const buf = await renderPieceMusic(ctx, 'mansion');
  assert.equal(made.length, 1);
  assert.deepEqual([buf.channels, buf.length, buf.rate, buf.at], [1, pieceFrames(PIECES.mansion), MUSIC_RATE, 0]);
  assert.ok(rms(buf.data) > 0.09);
});

test('si el Worker falla, avisa y la pista se calcula en el hilo principal', { skip: only ? 'solo una pieza' : false }, async () => {
  let ended = 0;
  globalThis.Worker = class { postMessage() { queueMicrotask(() => this.onmessage({ data: null })); } terminate() { ended++; } };
  try {
    const buf = await renderPieceMusic({ createBuffer: (_c, length) => ({ length, copyToChannel(d) { this.data = d; } }) }, 'mansion');
    assert.equal(ended, 1);
    assert.ok(rms(buf.data) > 0.09);
  } finally { delete globalThis.Worker; }
});

test('la carrera no hereda la música de El Viejo Roble y la grada tiene su propio volumen', () => {
  assert.equal(themeOf(raceCourse(RACE_TRACKS[0])).music, undefined);
  const audio = readFileSync(new URL('../src/game/audio.js', import.meta.url), 'utf8');
  assert.match(audio, /loud\.gain\.value = CHANTS;/);
  assert.equal(THEMES.stadium.music, undefined);
});
