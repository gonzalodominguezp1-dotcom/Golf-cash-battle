import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COURSES } from './helpers/catalog.js';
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
  neonPink: [null, null, null, 'neon'],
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
  // 2026-12-21: Islas en las Nubes (hoyo 23): césped frondoso, sin flores del motor
  skyIsles: ['lush', null, 'temperate', 'day'],
  // 2026-12-23: El Valle de los Molinos Perdidos (hoyo 26): césped frondoso; la flora es del modelo
  valle: ['lush', null, 'temperate', 'day'],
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

// decisión del usuario (2026-12-01): el neón verde era agresivo para la vista, y Tubos Neón sigue con neonPink
// decisión del usuario (2026-12-04): El Viejo Roble usa la pradera de día, como El Molino del Prado,
// y La Selva Esmeralda (hoyo 19, de prueba con modelo de Blender) repite la selva del Templo
const SHARED = { neonPink: ['Doble Looping', 'Tubos Neón'], meadowDay: ['El Molino del Prado', 'El Viejo Roble'], jungle: ['El Templo de la Selva', 'La Selva Esmeralda'] };

test('temas (Paso T): cada hoyo, con el desempate, tiene su tema (salvo la pareja acordada) y no sobra ninguno', () => {
  const all = COURSES;
  assert.equal(all.length, 25);
  const byTheme = {};
  for (const c of all) {
    assert.ok(THEMES[c.theme], `${c.name}: tema ${c.theme}`);
    (byTheme[c.theme] ??= []).push(c.name);
  }
  const repeated = Object.fromEntries(Object.entries(byTheme).filter(([, names]) => names.length > 1));
  assert.deepEqual(repeated, SHARED);
  // casino es el tema de La Ruleta (rouletteCourse), que no está en COURSES: tampoco sobra
  assert.equal(ROULETTE_THEME, 'casino');
  // autumn era el tema del desempate retirado: se queda en THEMES por si vuelve, sin hoyo que lo use
  assert.deepEqual(Object.keys(byTheme).sort(), Object.keys(THEMES).filter((k) => k !== 'goldenHour' && k !== 'casino' && k !== 'autumn').sort());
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
  for (const id of ['neon', 'neonPink', 'cyber2078']) {
    for (const c of THEMES[id].decor.stars.tints) assert.ok(c === 0xffffff || THEMES[id].neon.includes(c), `${id}: ${c.toString(16)}`);
    assert.equal(THEMES[id].decor.motes.color, THEMES[id].floaters.color, `${id}: color de las motas`);
  }
});
