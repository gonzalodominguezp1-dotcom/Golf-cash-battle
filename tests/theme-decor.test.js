import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COURSES } from '../src/game/courses.js';
import { MATCH_COURSE_COUNT, COURSE_SLOTS } from '../src/game/courses.js';
import { THEMES } from '../src/game/themes.js';
import { THEME_DECOR } from '../src/game/themeDecor.js';
import { GRASS_MIXES, grassMixOf } from '../src/game/render/assets/grass.js';
import { flowerPaletteName } from '../src/game/render/assets/flower.js';
import { fishPaletteName } from '../src/game/render/assets/fish.js';
import { attractionStyle } from '../src/game/render/attractions.js';
import { ROULETTE_THEME } from '../src/game/roulette/rouletteCourse.js';

// Lo que elegía cada tema el 2026-12-01, antes de separar los temas: [césped, flores, peces, atracciones]
const BEFORE = {
  meadow: ['meadow', 'night', 'temperate', 'day'],
  meadowDay: ['lush', 'day', 'temperate', 'day'],
  jungle: ['jungle', 'jungle', 'jungle', 'day'],
  beach: ['beach', null, 'tropical', 'day'],
  sunset: ['meadow', 'sunset', 'temperate', 'night'],
  snow: ['snow', null, 'cold', 'day'],
  glacier: ['snow', null, null, 'day'],
  canyon: ['desert', null, 'temperate', 'day'],
  autumn: ['autumn', null, 'temperate', 'day'],
  night: ['meadow', null, 'temperate', 'night'],
  volcano: [null, null, null, 'day'],
  caldera: [null, null, null, 'lava'],
  neon: [null, null, null, 'neon'],
  gardenNight: ['meadow', 'night', 'koi', 'night'],
  beachNight: ['beach', null, 'tropical', 'night'],
  cyber2078: [null, null, null, 'neon'],
  heaven: ['lush', null, 'temperate', 'day'],
  // 2026-12-09: el estadio pasa a su propio césped (GRASS_MIXES.stadium), sin el de la pradera
  stadium: ['stadium', null, 'temperate', 'night'],
  // 2026-12-09: el casino (La Ruleta) nace con su propio paño (GRASS_MIXES.casino)
  casino: ['casino', null, 'temperate', 'night'],
  // 2026-12-15: La Estación Orbital (hoyo 22). El reparto de hierba queda el de la pradera, pero su flora no planta
  // hierba (flora.grass 0): fuera de la pista todo es del modelo
  space: ['meadow', null, 'temperate', 'night'],
  galaxia: ['meadow', null, 'temperate', 'night'],
  // 2026-12-24: El Umbral Rúnico (hoyo 26): flora de selva, sin flores del motor
  runas: ['jungle', null, 'temperate', 'night'],
  // 2026-12-27: La Mansión Encantada: césped de pradera, sin flores del motor
  mansion: ['meadow', null, 'temperate', 'night'],
  // 2026-12-28: El Barco del Kraken: alrededor solo hay mar
  barco: ['meadow', null, 'temperate', 'day'],
  // 2026-12-29: La Fortaleza de los Espectros: alrededor solo hay mar
  fortaleza: ['meadow', null, 'temperate', 'night'],
  // 2026-12-30: La Plaza de Las Ventas
  ventas: ['meadow', null, 'temperate', 'day'],
  operacion: ['meadow', null, 'temperate', 'day'],
  // 2026-12-31: La Tumba del Faraón: césped de pradera, sin flores del motor
  tumba: ['meadow', null, 'temperate', 'day'],
  // 2026-12-21: Islas en las Nubes (hoyo 23): césped frondoso, sin flores del motor
  skyIsles: ['lush', null, 'temperate', 'day'],
  // 2026-12-24: El Gran Cañón: césped frondoso; alrededor, roca del modelo, sin hierba ni flores del motor
  granCanon: ['lush', null, 'temperate', 'day'],
};

const pick = (theme) => {
  const mix = grassMixOf(theme);
  return [
    mix ? Object.keys(GRASS_MIXES).find((k) => GRASS_MIXES[k] === mix) : null,
    flowerPaletteName(theme),
    fishPaletteName(theme),
    attractionStyle(theme).kind,
  ];
};

test('temas: césped, flores, peces y atracciones son los de antes de separarlos', () => {
  // goldenHour es el tema del modo carrera (themeOf): no es de ningún hoyo ni estaba antes
  assert.deepEqual(Object.keys(THEMES).filter((k) => k !== 'goldenHour').sort(), Object.keys(BEFORE).sort());
  for (const id of Object.keys(BEFORE)) assert.deepEqual(pick(THEMES[id]), BEFORE[id], id);
});

test('temas: cambiar estrellas, farolillos, motas o nubes no cambia césped, flores, peces ni atracciones', () => {
  for (const id of Object.keys(BEFORE)) {
    for (const stars of [true, false]) {
      for (const lanterns of [true, 'many', false]) {
        const theme = { ...THEMES[id], stars, lanterns, festoon: false, floaters: undefined, clouds: 0xffffff };
        assert.deepEqual(pick(theme), BEFORE[id], `${id} stars=${stars} lanterns=${lanterns}`);
      }
    }
  }
});

test('temas: ninguno comparte objetos con otro (tampoco cyber2078 con neon)', () => {
  const seen = new Map();
  const walk = (value, id, path) => {
    if (!value || typeof value !== 'object') return;
    assert.ok(!seen.has(value), `${id}.${path} es el mismo objeto que ${seen.get(value)}`);
    seen.set(value, `${id}.${path}`);
    for (const [k, v] of Object.entries(value)) walk(v, id, `${path}.${k}`);
  };
  for (const [id, theme] of Object.entries(THEMES)) walk(theme, id, '');
});

// ningún tema repetido desde que se retiró El Molino del Prado
const SHARED = {};
// temas que siguen en THEMES sin hoyo en juego: hoyos retirados, desempate antiguo (autumn), modo carrera (goldenHour) y La Ruleta (casino)
const NO_HOLE = ['autumn', 'beach', 'beachNight', 'canyon', 'casino', 'cyber2078', 'goldenHour', 'meadow', 'night', 'snow', 'sunset', 'volcano'];

test('temas (Paso T): cada hoyo en juego tiene su tema (salvo la pareja acordada) y los temas sin hoyo son los conocidos', () => {
  const all = COURSES;
  assert.equal(all.length, 19);
  const byTheme = {};
  for (const c of all) {
    assert.ok(THEMES[c.theme], `${c.name}: tema ${c.theme}`);
    (byTheme[c.theme] ??= []).push(c.name);
  }
  const repeated = Object.fromEntries(Object.entries(byTheme).filter(([, names]) => names.length > 1));
  assert.deepEqual(repeated, SHARED);
  assert.equal(ROULETTE_THEME, 'casino');
  assert.deepEqual(Object.keys(THEMES).filter((k) => !byTheme[k]).sort(), NO_HOLE);
});

test('temas: cada ficha de decorado es de un tema que existe y cuelga de él', () => {
  for (const id of Object.keys(THEME_DECOR)) assert.ok(THEMES[id], id);
  for (const [id, theme] of Object.entries(THEMES)) assert.equal(theme.decor, THEME_DECOR[id] ?? null, id);
});

test('temas: la ficha tiene justo los elementos que el tema dibuja', () => {
  for (const [id, theme] of Object.entries(THEMES)) {
    const d = theme.decor ?? {};
    assert.equal(!!d.lanterns, !!theme.lanterns, `${id}: farolillos`);
    assert.equal(!!d.festoon, !!theme.festoon, `${id}: guirnalda`);
    assert.equal(!!d.torches, !!theme.torches, `${id}: antorchas`);
    assert.equal(!!d.stars, !!theme.stars, `${id}: estrellas`);
    assert.equal(!!d.motes, !!theme.floaters, `${id}: motas`);
    // el estadio no tiene nubes (theme.clouds): las gradas taparían su anillo
    assert.equal(!!d.clouds, !!theme.clouds && !theme.neon && !theme.lushEnv, `${id}: nubes`);
  }
});

test('temas: las estrellas de neón solo usan blanco y la paleta de su tema', () => {
  for (const id of ['neon', 'cyber2078']) {
    for (const c of THEMES[id].decor.stars.tints) assert.ok(c === 0xffffff || THEMES[id].neon.includes(c), `${id}: ${c.toString(16)}`);
    assert.equal(THEMES[id].decor.motes.color, THEMES[id].floaters.color, `${id}: color de las motas`);
  }
});
