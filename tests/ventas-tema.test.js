// La Plaza de Las Ventas: su tema, su sonido (src/game/audio/ventas*.js) y lo que se mueve en el aire (ventasAire.js).
// Las piezas del recorrido salen de 01-TOOLS/blender/ventas/trazado.json, la misma fuente que el hoyo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { THEMES } from '../src/game/themes.js';
import { THEME_DECOR } from '../src/game/themeDecor.js';
import { moverPos, windmillBlocks } from '../src/game/physics.js';
import { COMPASES, LOOP_FRAMES, LOOP_STEPS, MUSIC_RATE, STEP_FRAMES, STEPS_PER_BAR, BPM, buildScore } from '../src/game/audio/ventasScore.js';
import { renderVentas } from '../src/game/audio/ventasSynth.js';
import { VENTAS_SFX } from '../src/game/audio/ventasSfx.js';
import { AMBIENTE, AMBIENT_RATE } from '../src/game/audio/ventasSonidos.js';
import { createVentasSound } from '../src/game/audio/ventasObstaculos.js';
import { ALERO, RUEDO, SECTORES, VENTAS_COUNT, aforo, alSol, animoOle, bandadaVentas, colorBandera, darVidaVentas, esSombra, parseVentas } from '../src/game/render/assets/ventasAire.js';

const theme = THEMES.ventas, decor = THEME_DECOR.ventas, LEVELS = ['low', 'medium', 'high'];
const course = JSON.parse(readFileSync(new URL('../01-TOOLS/blender/ventas/trazado.json', import.meta.url), 'utf8'));
const rms = (d, a = 0, b = d.length) => { a = Math.round(a); b = Math.round(b); let s = 0; for (let i = a; i < b; i++) s += d[i] * d[i]; return Math.sqrt(s / (b - a)); };
const peak = (d) => d.reduce((p, v) => Math.max(p, Math.abs(v)), 0);
const above = (d, sr, hz) => { let lp = 0; const c = 1 - Math.exp((-2 * Math.PI * hz) / sr); return d.map((v) => { lp += c * (v - lp); return v - lp; }); };

// ---------- tema ----------
test('tema: tiene lo que lee el motor, con el sol bajo desde el este y la ciudad a la vista', () => {
  for (const k of ['skyTop', 'skyHorizon', 'fogColor', 'fogNear', 'fogFar', 'sunColor', 'sunIntensity', 'hemiSky', 'hemiGround', 'ambient', 'exposure', 'groundLow', 'groundMid', 'groundHigh', 'terrainOffset', 'waterLevel']) assert.ok(Number.isFinite(theme[k]), k);
  assert.deepEqual([theme.sound, theme.music, theme.sfxSet], ['ventas', 'ventas', 'ventas']);
  const [x, y, z] = theme.sunDir, alto = (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI;
  assert.ok(x > 0 && z < 0 && -z < 0.6 * x, 'desde +x y hacia -z: da de lado en la fachada, que mira al norte del juego');
  assert.ok(alto >= 31.5 && alto <= 38, `sol a ${alto.toFixed(1)}°`);
  const niebla = (150 - theme.fogNear) / (theme.fogFar - theme.fogNear);
  assert.ok(niebla > 0.1 && niebla < 0.5, `a 150 m, ${(niebla * 100).toFixed(0)} % de calima`);
  assert.ok(theme.waterLevel < -20 && theme.flowers === false && !theme.stars && !theme.clouds && !theme.floaters);
  const luz = (hex) => new THREE.Color(hex).getHSL({}).l;
  assert.ok(luz(theme.skyHorizon) > luz(theme.skyTop) + 0.2, 'el cielo clarea hacia el horizonte');
});

test('decorado: los estilos de sus piezas, sin muros de otro tema', () => {
  assert.equal(theme.decor, decor);
  assert.deepEqual([decor.obstacles.kind, decor.mill.kind, decor.boost.kind, decor.bunker.kind], ['toro', 'muleta', 'capote', 'barro']);
  assert.equal(decor.walls, undefined);
  assert.ok(decor.obstacles.colors.length >= 2 && decor.obstacles.warn.length === 2);
  for (const k of ['ring', 'ringGlow', 'a', 'b', 'c', 'tip', 'glow', 'pulse']) assert.ok(Number.isFinite(decor.cupRim[k]), k);
  const nan = (o, path) => { for (const [k, v] of Object.entries(o)) { if (v && typeof v === 'object') nan(v, `${path}.${k}`); else assert.ok(v === undefined || typeof v !== 'number' || Number.isFinite(v), `${path}.${k}`); } };
  nan(theme, 'ventas');
});

// ---------- música ----------
test('partitura: 64 compases de 2/4 a paso de pasodoble, sin notas fuera ni canto pisado', () => {
  assert.equal(COMPASES.length, 64);
  assert.ok(BPM >= 112 && BPM <= 118);
  assert.ok(Number.isInteger(STEP_FRAMES) && LOOP_FRAMES === LOOP_STEPS * STEP_FRAMES);
  COMPASES.forEach(({ canto }, i) => canto.forEach(([s, l], k) => assert.ok(l > 0 && s + l <= (canto[k + 1]?.[0] ?? STEPS_PER_BAR), `compás ${i + 1}`)));
  const score = buildScore(), usados = new Set(score.map((n) => n.ins));
  for (const ins of ['trompeta', 'clarinete', 'bombo', 'platillo', 'caja', 'tuba']) assert.ok(usados.has(ins), ins);
  for (const n of score) {
    assert.ok(n.step >= 0 && n.step + n.len <= LOOP_STEPS && n.len > 0 && n.vel > 0 && n.vel <= 1.1);
    if (n.midi !== null) assert.ok(Number.isInteger(n.midi) && n.midi >= 33 && n.midi <= 93, `${n.ins} ${n.midi}`);
  }
  // cada parte acaba en mi (el giro andaluz), menos el trío, que cierra en la mayor
  for (const c of COMPASES.filter((v) => v.fin)) assert.equal(c.acorde, c.parte === 'trio' ? 'A' : 'E', c.parte);
});

const musica = await renderVentas();
test('música: finita, sin saturar, al volumen de los demás temas, sin huecos y sin costura', () => {
  assert.equal(musica.length, LOOP_FRAMES);
  assert.ok(musica.every(Number.isFinite));
  assert.ok(peak(musica) <= 0.901, `pico ${peak(musica)}`);
  assert.ok(Math.abs(rms(musica) - 0.14) < 0.01, `rms ${rms(musica)}`);
  assert.ok(rms(above(musica, MUSIC_RATE, 300)) > 0.05, 'se oye en el altavoz de un móvil');
  for (let i = 0; i + 11025 <= musica.length; i += 11025) assert.ok(rms(musica, i, i + 11025) > 0.02, `muda en ${(i / MUSIC_RATE).toFixed(1)} s`);
  const salto = Math.abs(musica[0] - musica.at(-1)), otros = Array.from({ length: 63 }, (_, k) => { const i = (k + 1) * STEPS_PER_BAR * STEP_FRAMES; return Math.abs(musica[i] - musica[i - 1]); });
  assert.ok(salto <= Math.max(0.02, ...otros), `costura ${salto}`);
});

// ---------- efectos y ambiente ----------
test('efectos y ambiente: audio válido, sin saturar, sin continua ni clic, y siempre igual', () => {
  for (const [set, sr] of [[VENTAS_SFX, 44100], [AMBIENTE, AMBIENT_RATE]]) for (const [name, make] of Object.entries(set)) {
    const d = make();
    assert.ok(d.every(Number.isFinite), name);
    assert.ok(peak(d) > 0.4 && peak(d) <= 0.93, `${name}: pico ${peak(d)}`);
    assert.ok(Math.abs(d.reduce((s, v) => s + v, 0) / d.length) < 0.01, `${name}: continua`);
    assert.ok(Math.abs(d[0]) < 0.01 && Math.abs(d.at(-1)) < 1e-3, `${name}: clic en los extremos`);
    assert.ok(rms(above(d, sr, 300)) > 0.02, `${name}: no se oiría en un móvil`);
    assert.deepEqual(make().slice(0, 500), d.slice(0, 500), `${name}: semilla fija`);
  }
});

test('ovación: primero la bola en el hoyo y luego la plaza, que crece y se apaga; olé: la «é» manda sobre la «o»', () => {
  const sr = 44100, c = VENTAS_SFX.cup(), o = VENTAS_SFX.capote();
  assert.ok(rms(c, 1.2 * sr, 2 * sr) > 1.5 * rms(c, 0.3 * sr, 0.5 * sr) && rms(c, 1.2 * sr, 2 * sr) > 3 * rms(c, 4.2 * sr, 4.6 * sr));
  assert.ok(rms(o, 0.75 * sr, 1.1 * sr) > rms(o, 0.3 * sr, 0.5 * sr));
});

// ---------- oído del hoyo ----------
const escucha = (x, z, sec, activo = true, from = 0) => {
  let t = from;
  const out = [], s = createVentasSound(course, (name, vol, px, pz) => out.push({ name, vol, t, x: px, z: pz }));
  for (; t < from + sec; t += 1 / 60) { s.update(t, { x, z }, activo); }
  return out;
};

test('oído: el clarín suena una vez, al empezar; los toros, cerca y sin cansar; en pausa, nada', () => {
  const salida = escucha(...course.tee, 60);
  assert.deepEqual(salida.map((e) => e.name), ['clarin']);
  const [m] = course.movers, junto = escucha(m.x, m.z + 1.2, 60).filter((e) => e.name !== 'clarin');
  assert.ok(junto.some((e) => e.name === 'pezunas') && junto.some((e) => e.name === 'resoplido'), [...new Set(junto.map((e) => e.name))].join());
  assert.ok(junto.length >= 5 && junto.length <= 40, `${junto.length} en un minuto`);
  assert.ok(junto.every((e) => e.vol > 0 && e.vol <= 0.85 && Object.hasOwn(VENTAS_SFX, e.name)));
  assert.deepEqual(escucha(m.x, m.z + 1.2, 30, false), []);
});

test('oído: la muleta da el latigazo justo cuando cierra el paso, y solo cerca', () => {
  const [w] = course.windmills, golpes = escucha(w.x, w.gateZ + 1, 40).filter((e) => e.name === 'muleta');
  let cierres = 0;
  for (let t = 0, antes = windmillBlocks(w, 0); t < 40; t += 1 / 60) { const c = windmillBlocks(w, t); if (c && !antes) cierres++; antes = c; }
  assert.ok(cierres > 4 && Math.abs(golpes.length - cierres) <= 1, `${golpes.length} de ${cierres}`);
  for (const g of golpes) assert.ok(windmillBlocks(w, g.t) && !windmillBlocks(w, g.t - 1 / 60));
  assert.ok(!escucha(...course.cup, 40).some((e) => e.name === 'muleta'));
});

test('oído: contra qué ha dado la bola, el sitio para el ambiente y el hoyo que vuelve a empezar', () => {
  const s = createVentasSound(course, () => {}), t = 1.3, [m] = course.movers, p = moverPos(m, t), [sp] = course.spinners, [w] = course.windmills;
  assert.equal(s.choque(t, { x: p.x, z: p.z + m.d / 2 + 0.13 }), 'toro');
  assert.equal(s.choque(t, { x: sp.x, z: sp.z + 0.2 }), 'banderilla');
  assert.equal(s.choque(0, { x: w.x, z: w.gateZ + 0.25 }), 'muleta');
  assert.equal(s.choque(t, { x: course.cup[0], z: course.cup[1] }), 'wall');
  assert.equal(s.lugar({ x: 0, z: RUEDO.z }).interior, 0);
  assert.equal(s.lugar({ x: course.cup[0], z: course.cup[1] }).interior, 1);
  assert.equal(s.rastrillo(), 0);
  assert.equal(s.tension(), null);
  let n = 0;
  const r = createVentasSound(course, (name) => { if (name === 'clarin') n++; });
  for (const at of [1, 2, 3, 0.5, 1]) r.update(at, { x: 0, z: 19 }, true);
  assert.equal(n, 2);
  let pedidos = 0;
  const mudo = createVentasSound(course, () => ++pedidos > 3); // sin audio hasta el cuarto intento
  for (let k = 1; k < 10; k++) mudo.update(k, { x: 0, z: 19 }, true);
  assert.equal(pedidos, 4);
  assert.doesNotThrow(() => createVentasSound({}, () => {}).update(1, { x: 0, z: 0 }, true));
});

// ---------- enganche en audio.js, con un WebAudio de mentira ----------
class Param { constructor(v = 0) { this.value = v; } setTargetAtTime(v) { assert.ok(Number.isFinite(v)); this.value = v; return this; } setValueAtTime(v) { this.value = v; return this; } linearRampToValueAtTime() { return this; } exponentialRampToValueAtTime() { return this; } cancelScheduledValues() { return this; } }
const started = [], filters = [];
class Node_ {
  constructor(kind) { this.kind = kind; this.to = []; for (const p of ['gain', 'frequency', 'Q', 'detune', 'delayTime', 'playbackRate', 'pan', 'threshold', 'knee', 'ratio', 'attack', 'release']) this[p] = new Param(p === 'gain' ? 1 : 0); if (kind === 'BiquadFilter') filters.push(this); }
  connect(to) { this.to.push(to); return to; }
  disconnect() { this.cut = true; }
  start() { started.push(this); }
  stop() { this.stopped = true; }
}
class Ctx {
  currentTime = 0; state = 'running'; sampleRate = 44100; destination = new Node_('destination');
  constructor() { Ctx.last = this; }
  resume() { return Promise.resolve(); }
  createBuffer(c, n, r) { const data = Array.from({ length: c }, () => new Float32Array(n)); return { length: n, sampleRate: r, duration: n / r, numberOfChannels: c, getChannelData: (k) => data[k], copyToChannel: (s, k) => data[k].set(s) }; }
}
for (const k of ['Gain', 'BiquadFilter', 'Oscillator', 'BufferSource', 'Delay', 'Convolver', 'DynamicsCompressor', 'ChannelMerger', 'ChannelSplitter', 'StereoPanner']) Ctx.prototype[`create${k}`] = function create() { return new Node_(k); };
globalThis.window = globalThis;
globalThis.AudioContext = Ctx;
globalThis.fetch = () => Promise.resolve({ ok: false });
const audio = await import('../src/game/audio.js');
const realTimeout = globalThis.setTimeout;
const wait = (ms) => new Promise((r) => { realTimeout(r, ms); });
const until = async (ok) => { for (let i = 0; i < 6000 && !ok(); i++) await wait(20); assert.ok(ok(), 'no llegó'); };

test('audio.js: la música de ventas suena en bucle, en una sola capa, y se para', async () => {
  audio.unlockAudio();
  assert.equal(audio.themeMusic(theme), 'ventas');
  audio.setMusic('ventas');
  const loop = () => started.find((s) => s.loop && s.buffer?.length === LOOP_FRAMES);
  await until(loop);
  assert.notEqual(loop().to[0].kind, 'ChannelSplitter');
  audio.stopMusic();
  await wait(800);
  assert.ok(loop().stopped);
});

test('audio.js: el conjunto pone sus efectos, y el capote suena a olé solo aquí', () => {
  const de = (fn) => { const n = started.length; fn(); return started.slice(n).map((s) => s.buffer.length); };
  audio.setSfxSet('ventas');
  for (const k of ['wall', 'bumper', 'sand', 'cup', 'capote', 'muleta', 'resoplido', 'pezunas', 'toro', 'banderilla', 'clarin']) assert.equal(audio.sfxSource(k), 'ventas', k);
  for (const k of ['putt', 'boost', 'fall', 'lip']) assert.equal(audio.sfxSource(k), 'global', k);
  const largo = VENTAS_SFX.capote().length;
  assert.deepEqual(de(audio.sfx.cape), [largo]);
  assert.notEqual(de(audio.sfx.boost)[0], largo, 'la rampa y la cuenta atrás no dan olés');
  assert.equal(de(() => audio.sfx.clash('toro', 5)).length, 1);
  for (let i = 0; i < 6; i++) assert.equal(audio.sfx.obstacle('clarin', 0.6), true);
  assert.ok(started.slice(-6).every((n) => n.playbackRate.value === 1), 'el clarín, siempre afinado');
  Ctx.last.state = 'suspended';
  assert.equal(audio.sfx.obstacle('clarin', 0.6), false);
  Ctx.last.state = 'running';
  audio.setSfxSet(null);
  assert.deepEqual(de(audio.sfx.cape), de(audio.sfx.boost));
});

test('audio.js: el ambiente son sonidos sueltos, se apaga fuera de la plaza y queda limpio al salir', async () => {
  const timers = [], first = filters.length;
  globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); if (!ms) realTimeout(fn, 0); return timers.length; };
  try {
    audio.setAmbient('ventas');
    const turnos = () => timers.filter((t) => t.ms >= 500);
    await until(() => turnos().length >= 5);
    const cinco = turnos().slice(0, 5), suenan = () => { const n = started.length; cinco.forEach((t) => t.fn()); return started.slice(n); };
    await until(() => suenan().length === 5);
    audio.setAmbientPlace({ interior: 0, agua: 0 });
    const tapa = filters[first], dentro = tapa.frequency.value;
    audio.setAmbientPlace({ interior: 1, agua: 0 });
    assert.ok(dentro > 6000 && tapa.frequency.value < 900);
    assert.ok(suenan().every((s) => !s.loop && s.stopped), 'todos con final');
    Ctx.last.state = 'suspended';
    assert.equal(suenan().length, 0, 'con el contexto parado no se amontonan');
    Ctx.last.state = 'running';
    audio.stopAmbient();
    assert.ok(tapa.cut);
    audio.setAmbientPlace({ interior: 0, agua: 0 });
  } finally { globalThis.setTimeout = realTimeout; Ctx.last.state = 'running'; }
});

// ---------- lo que se mueve en el aire ----------
const asientos = Array.from({ length: 2600 }, (_, i) => { const a = i * 2.399963, r = 13.5 + (i % 17) * 0.26; return [Math.sin(a) * r, 0.7 + (i % 17) * 0.21, RUEDO.z - Math.cos(a) * r, Math.atan2(-Math.sin(a), Math.cos(a))]; });
const SITIOS = { publico: asientos, banderas: [[0, 15.7, -18], [-3, 14.1, -17.6], [3, 14.1, -17.6]], farolas: [[4, 1.95, -24]], capotes: [[-10.9, 0.5, 6, Math.PI / 2], [10.9, 0.5, 8, -Math.PI / 2]] };
const modelo = (data) => { const root = new THREE.Group(); if (data !== undefined) root.userData.ventas = JSON.stringify(data); return root; };
const vida = (level, data = SITIOS, mas = {}) => darVidaVentas(modelo(data), { level, course, theme, ...mas });
const coste = (v) => { let tris = 0, draws = 0; v.group.traverse((o) => { if (!o.geometry) return; draws++; if (!o.isPoints) tris += ((o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : o.geometry.instanceCount ?? 1); }); return { tris, draws }; };

test('sitios del modelo: se leen de texto, sin filas mal formadas; en otro modelo no hace nada', () => {
  assert.equal(parseVentas(JSON.stringify(SITIOS)).publico.length, asientos.length);
  assert.deepEqual(parseVentas({ banderas: [[1, 2], [1, 2, 3], 'x', [1, null, 3]], publico: 7 }).banderas, [[1, 2, 3]]);
  assert.equal(parseVentas('no'), null);
  assert.equal(parseVentas('[]'), null);
  assert.equal(darVidaVentas(modelo(), { level: 'high' }), null);
});

test('con datos completos: todo puesto, sin NaN, y low más ligero que medium y que high', () => {
  const costes = LEVELS.map((level) => {
    const v = vida(level);
    v.update(2, { x: 0, y: 0.13, z: 6 }, { x: 0, y: 3, z: 12 });
    assert.equal(v.count.publico, VENTAS_COUNT[level].publico);
    assert.deepEqual([v.count.banderas, v.count.capotes, v.count.pajaros], [3, 2, VENTAS_COUNT[level].pajaros]);
    assert.ok(v.count.abanicos > 0);
    v.group.traverse((o) => {
      for (const [k, a] of Object.entries(o.geometry?.attributes ?? {})) assert.ok(a.array.every(Number.isFinite), `${o.name}.${k}`);
      if (o.isInstancedMesh) assert.ok(o.instanceMatrix.array.every(Number.isFinite), o.name);
    });
    const c = coste(v);
    v.dispose();
    return { ...c, polvo: v.count.polvo };
  });
  const [low, medium, high] = costes;
  for (const k of ['tris', 'polvo']) assert.ok(low[k] < medium[k] && medium[k] < high[k], `${k}: ${costes.map((c) => c[k]).join(' ')}`);
  assert.ok(high.tris < 420000 && low.tris < 80000, `${low.tris} ${high.tris}`);
  assert.ok(high.draws <= 16, `${high.draws} llamadas`);
});

test('sin datos o a medias aguanta, y al soltarlo no deja nada', () => {
  for (const level of LEVELS) for (const data of [{}, { publico: [] }, { banderas: SITIOS.banderas }, { capotes: SITIOS.capotes }, { publico: asientos.slice(0, 1) }]) {
    const root = modelo(data), v = darVidaVentas(root, { level });
    v.update(1);
    v.update(2, { x: 0, y: 0, z: 0 });
    v.sector(0, -10, 0.2);
    assert.ok(v.group.getObjectByName('ventas_polvo') && v.group.getObjectByName('ventas_pajaros'));
    const sueltos = new Set(), todos = new Set();
    v.group.traverse((o) => { for (const r of [o.geometry, o.material]) if (r) { todos.add(r); r.addEventListener('dispose', () => sueltos.add(r)); } });
    v.dispose();
    assert.equal(sueltos.size, todos.size, 'geometrías y materiales');
    assert.equal(root.children.length, 0);
  }
});

test('público: el mismo cada vez, más lleno a la sombra cuando no caben todos, y sin camisetas de fútbol', () => {
  const mitad = asientos.filter(([x, , z]) => esSombra(x, z)).length / asientos.length;
  const van = aforo(asientos, 'low');
  assert.deepEqual(van, aforo(asientos, 'low'));
  assert.equal(new Set(van.map((p) => p.i)).size, van.length);
  assert.ok(van.filter((p) => p.sombra).length / van.length > mitad + 0.03);
  const v = vida('high'), rayas = [];
  v.group.traverse((o) => { const a = o.geometry?.attributes.aMisc; if (a) for (let i = 0; i < o.count; i++) rayas.push(a.getZ(i)); });
  assert.ok(rayas.length === v.count.publico && rayas.every((r) => r === 0));
  v.dispose();
});

test('sombra del tejado: tapa el lado del este y deja al sol el del oeste', () => {
  assert.equal(alSol(10, 0, RUEDO.z, theme.sunDir), false);
  assert.equal(alSol(-10, 0, RUEDO.z, theme.sunDir), true);
  assert.equal(alSol(10, ALERO.h + 1, RUEDO.z, theme.sunDir), true, 'por encima del alero, sol');
});

test('olé: el público se levanta al pisar un capote y se sienta; con movimiento reducido, quieto', () => {
  assert.equal(animoOle(-1), 0);
  assert.equal(animoOle(0.6), 1);
  assert.equal(animoOle(5), 0);
  const [b] = course.boosts, mira = (still) => {
    const v = vida('low', SITIOS, { still });
    let sh = null;
    v.group.traverse((o) => { if (!sh && /^hinchada_/.test(o.name)) { sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; o.material.onBeforeCompile(sh); } });
    v.update(1, { x: 0, y: 0, z: 10 });
    const quieto = sh.uniforms.uAnim.value;
    v.update(2, { x: b.x, y: 0, z: b.z });
    v.update(2.6, { x: 0, y: 0, z: -7 });
    const pie = sh.uniforms.uAnim.value;
    v.update(8, { x: 0, y: 0, z: -7 });
    v.dispose();
    return { quieto, pie, fin: sh.uniforms.uAnim.value, sh };
  };
  const r = mira(false);
  assert.deepEqual([r.quieto, r.pie, r.fin], [0, 1, 0]);
  assert.equal(mira(true).pie, 0);
  // los retoques del sombreador han entrado
  for (const s of ['ventasVe(', `uSector[${SECTORES}]`, 'uBola', 'aMisc.x * 3.0']) assert.ok(r.sh.vertexShader.includes(s), s);
});

test('banderas: rojigualda con escudo y la de Madrid con siete estrellas blancas', () => {
  assert.deepEqual(colorBandera(0, 0.8, 0.1), colorBandera(0, 0.8, 0.9));
  assert.notDeepEqual(colorBandera(0, 0.8, 0.5), colorBandera(0, 0.8, 0.1));
  assert.notDeepEqual(colorBandera(0, 1 / 3, 0.5), colorBandera(0, 0.8, 0.5), 'escudo');
  // manchas blancas de la de Madrid
  const N = 240, M = 160, blanco = Array.from({ length: N * M }, (_, i) => colorBandera(1, ((i % N) + 0.5) / N, (Math.floor(i / N) + 0.5) / M)[1] > 200);
  let manchas = 0;
  for (let i = 0; i < blanco.length; i++) if (blanco[i]) { manchas++; const pila = [i]; while (pila.length) { const k = pila.pop(); if (!blanco[k]) continue; blanco[k] = false; pila.push(k - 1, k + 1, k - N, k + N, k - N - 1, k - N + 1, k + N - 1, k + N + 1); } }
  assert.equal(manchas, 7);
});

test('pájaros: vuelan por encima del graderío', () => {
  const aves = bandadaVentas(16);
  assert.ok(aves.some((a) => a.paloma) && aves.some((a) => !a.paloma));
  for (const a of aves) assert.ok(a.y - 0.9 > ALERO.h && a.r > 0);
});
