import { makeGrassField, addGrass } from './grass.js';

// Matas de ceniza de la lava y la caldera (Paso V1 de 02-DOCS/wiki/ftd/assets-entorno-1a1.md).
//
// Sustituto (cuando el usuario dé el visto bueno) de las matas sueltas de hoy en esos temas
// (makeTuft de environment.js: un grupo de conos por mata, una llamada de dibujo por cono).
// Es el césped nuevo (assets/grass.js) con otra paleta y otro reparto: mismas mallas, mismo
// material (uno por calidad), mismo viento (capa grass), mismo presupuesto por mata, mismas
// zonas libres (GRASS_CLEAR: ninguna hoja sobre la pista) y la misma única tirada del rng del
// hoyo. Solo es dibujo: la física no lo ve.
//
// Lo que la distingue del césped:
// - Paleta gris carbón (base) a gris ceniza algo cálido (punta), sin verde ni ocre: el reparto
//   lleva ochre 0 (ni la hierba seca ni las zonas secas del mundo tiran al ocre).
// - Solo especies de hoja fina y seca (fina, espigas y seca): nada ancho ni hojoso.
// - Más escasa: ASH_DENSITY del tope del césped (el suelo de ceniza se ve entre matas).
// - Mallas y grupo con nombre propio («ash-*»): no se cuentan como césped.

/**
 * [base, punta] de la ceniza (sRGB). Punta algo cálida: el rojo >= verde >= azul. Medido
 * (tests/ash.test.js): luminosidad media de las matas ~0,10 (gris ~0x595959), unas 3,5 veces
 * el suelo alto de la caldera y 11 el del volcán: se lee sin deslumbrar.
 */
export const ASH_TINT = [0x0c0a09, 0xe6e0d6];

/** Reparto: hierba fina, espigas y seca, sin tirón al ocre; las matas altas, de hierba seca. */
export const ASH_MIX = Object.freeze({
  name: 'ash',
  weights: Object.freeze({ fine: 0.45, dry: 0.35, seed: 0.2 }),
  tall: 'dry',
  muted: 0,
  ochre: 0,
});

/** Fracción del tope de matas del césped (GRASS_BUDGET.maxTufts) que siembra la ceniza. */
export const ASH_DENSITY = 0.25;

// Presupuesto medido en tests/ash.test.js (máximo sobre 5 semillas en el hoyo de prueba de
// 6 x 24 m con 15 m de alcance). Si el código cambia, la prueba falla y hay que volver a medir.
/** Matas por campo y calidad. */
export const ASH_TUFTS = { low: 375, medium: 750, high: 950 };
/** Triángulos máximos de un campo entero por calidad (9 / 12 / 18 por mata). */
export const ASH_FIELD_TRIS = { low: 3375, medium: 9000, high: 17100 };
/** Llamadas de dibujo por campo (una malla por especie presente). */
export const ASH_MAX_CALLS = 3;
/** Tiradas que el campo toma del rng del hoyo (siempre la misma). */
export const ASH_RNG_DRAWS = 1;

function rename(group, meshes) {
  group.name = 'ash';
  for (const m of meshes) m.name = `ash-${m.userData.species}`;
}

/**
 * Campo de matas de ceniza. Mismas opciones que makeGrassField (bounds, heightAt, ok, rng
 * del hoyo, reach, level, theme, only) salvo tint y mix, que pone la ceniza; density (0..1,
 * por defecto ASH_DENSITY) es la fracción del tope de matas del césped.
 * Devuelve { group, mesh, meshes, stats } como makeGrassField.
 */
export function makeAshField({ tint, mix, density = ASH_DENSITY, ...opts } = {}) {
  const f = makeGrassField({ ...opts, density, tint: ASH_TINT, mix: ASH_MIX });
  rename(f.group, f.meshes);
  return f;
}

/** Como addGrass (assets/grass.js) con la ceniza: { mesh, meshes, stats, update, dispose } o null. */
export function addAsh(scene, { tint, mix, density = ASH_DENSITY, ...opts } = {}) {
  const g = addGrass(scene, { ...opts, density, tint: ASH_TINT, mix: ASH_MIX });
  if (g) rename(g.mesh.parent, g.meshes);
  return g;
}
