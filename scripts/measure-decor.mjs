// Mide el decorado (farolillos, guirnalda, antorchas, estrellas, motas, nubes y montañas) por tema y calidad: antes (hasta el
// 2026-12-01) frente al diseño nuevo.
// Uso: node scripts/measure-decor.mjs [semillas=30]. Semillas: 1 + i * 7919. No necesita navegador.
//
// - «antes» = las piezas de src/lab/assets/decorPatch.js (copia del environment.js de entonces), contadas como las
//   dejaba el juego: los farolillos y la guirnalda, juntos por material (bakeStatic).
// - «nuevo» = los módulos de src/game/render/assets/ con la ficha del tema (theme.decor).
// - Farolillos (night) y guirnalda (gardenNight): 20 postes a 3,2 m. sunset lleva de 0 a 4 farolillos por hoyo: aquí, 4.
//   Los postes de la guirnalda nueva van con ella; antes eran los de los farolillos (no se cuentan en «antes»).
// - Antorchas: 10 (las que tenía La Herradura). Ningún tema las usa: se miden con su estilo del laboratorio.
// - Cuenta lo que hay en la escena, sin descarte por cámara (con él, por hoyo:
//   scripts/measure-render.mjs). No mide el tiempo de GPU.
import * as THREE from 'three';

const ctx2d = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx2d()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d() }) };

const { THEMES } = await import('../src/game/themes.js');
const { seededRng } = await import('../src/lab/assetRegistry.js');
const { bakeStatic } = await import('../src/game/render/batch.js');
const old = await import('../src/lab/assets/decorPatch.js');
const { makeFestoon, makeLanterns } = await import('../src/game/render/assets/farolillos.js');
const { makeTorches, TORCH_STYLES } = await import('../src/game/render/assets/antorchas.js');
const { makeStars } = await import('../src/game/render/assets/estrellas.js');
const { makeMotes } = await import('../src/game/render/assets/motas.js');
const { makeDecorClouds } = await import('../src/game/render/assets/nubesDecor.js');
const { makeMountains } = await import('../src/game/render/assets/montanas.js');

const SEEDS = Array.from({ length: Number(process.argv[2]) || 30 }, (_, i) => 1 + i * 7919);
const KEYS = ['tris', 'points', 'sprites', 'calls', 'draws'];

const ring = Array.from({ length: 20 }, (_, i) => {
  const side = Math.floor(i / 5), k = (i % 5) * 3.2;
  const [x, z] = [[k, 0], [16, k], [16 - k, 16], [0, 16 - k]][side];
  return { x, y: 0, z, i };
});
const spotsOf = (theme) => (theme.lanterns === 'many' ? ring : ring.slice(0, 4));

/** Junta por material como el juego. Los materiales iguales creados por pieza cuentan como uno. */
function baked(group) {
  const mats = new Map();
  group.traverse((o) => {
    if (!o.isMesh) return;
    const key = `${o.material.type}:${o.material.color.getHex()}`;
    if (!mats.has(key)) mats.set(key, o.material);
    o.material = mats.get(key);
  });
  const scene = new THREE.Scene();
  bakeStatic(group, scene);
  return scene;
}

function count(root) {
  const c = { tris: 0, points: 0, sprites: 0, calls: 0 };
  root.traverse((o) => {
    if (o.isMesh) c.tris += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
    if (o.isPoints) c.points += o.geometry.attributes.position.count;
    if (o.isSprite) c.sprites++;
    if (o.isMesh || o.isPoints || o.isSprite || o.isLine) c.calls++;
  });
  return c;
}

const ELEMENTS = {
  farolillos: ['lanterns', (t) => baked(old.oldLanterns(spotsOf(t)).group), (rng, level, t, style) => makeLanterns({ rng, level, style, spots: spotsOf(t) }).group],
  guirnalda: ['festoon', () => baked(old.oldFestoon(ring)), (rng, level, t, style) => makeFestoon({ rng, level, style, spots: ring }).group],
  estrellas: ['stars', (t, rng) => old.oldStars(rng).points, (rng, level, t, style) => makeStars({ rng, level, style }).group],
  motas: ['motes', (t, rng) => old.oldMotes(rng, t.floaters).points, (rng, level, t, style) => makeMotes({ rng, level, style }).group],
  nubes: ['clouds', (t, rng) => old.oldClouds(rng, t).group, (rng, level, t, style) => makeDecorClouds({ rng, level, style, sunDir: t.sunDir }).group],
  montañas: ['mountains', (t, rng) => (t.mountains == null ? null : old.oldDistantMountains(t.mountains, rng)), (rng, level, t, style) => makeMountains({ rng, level, style }).group],
};

/** Mínimo–máximo de cada cuenta en todas las semillas. */
function range(build) {
  const rows = SEEDS.map((seed) => {
    const r = seededRng(seed);
    let draws = 0;
    const c = count(build(() => (draws++, r())));
    return { ...c, draws };
  });
  return KEYS.map((k) => {
    const v = rows.map((x) => x[k]), lo = Math.min(...v), hi = Math.max(...v);
    return lo === hi ? `${lo}` : `${lo}–${hi}`;
  });
}

const LEVELS = [['low', 'Bajo'], ['medium', 'Medio'], ['high', 'Alto']];
console.log(`Semillas: ${SEEDS.length} (1 + i * 7919)\n`);
console.log('| elemento | tema | versión | triángulos | puntos | sprites | llamadas | tiradas rng |\n|---|---|---|---|---|---|---|---|');
for (const [name, [part, before, after]] of Object.entries(ELEMENTS)) {
  for (const [id, theme] of Object.entries(THEMES)) {
    const style = theme.decor?.[part];
    if (!style) continue;
    if (before(theme, () => 0)) console.log(`| ${name} | ${id} | antes (las tres) | ${range((rng) => before(theme, rng)).join(' | ')} |`);
    for (const [level, label] of LEVELS) {
      console.log(`| ${name} | ${id} | nuevo ${label} | ${range((rng) => after(rng, level, theme, style)).join(' | ')} |`);
    }
  }
}
const torchSpots = ring.filter((s) => s.i % 2 === 1);
for (const [id, style] of Object.entries(TORCH_STYLES)) {
  console.log(`| antorchas | (${id}) | antes (las tres) | ${range(() => baked(old.oldTorches(torchSpots).group)).join(' | ')} |`);
  for (const [level, label] of LEVELS) {
    console.log(`| antorchas | (${id}) | nuevo ${label} | ${range((rng) => makeTorches({ rng, level, style, spots: torchSpots }).group).join(' | ')} |`);
  }
}
for (const id of ['canyon', 'sunset', 'autumn', 'beachNight']) {
  const style = THEMES[id].decor.mountains;
  for (const [level, label] of LEVELS) {
    console.log(`| montañas | ${id} (propuesta, no en el juego) | nuevo ${label} | ${range((rng) => makeMountains({ rng, level, style }).group).join(' | ')} |`);
  }
}
