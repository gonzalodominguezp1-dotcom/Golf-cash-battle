// Sonidos por tema. Cada conjunto (set) tiene sus propios samples en public/audio/sfx/<set>/<efecto>.ogg;
// los temas parecidos comparten conjunto. Efectos del juego con sample por conjunto:
export const SET_SFX = ['putt', 'cup', 'wall', 'sand', 'lip', 'lava', 'boost', 'portal', 'fall', 'bumper', 'rivalCup'];
// Efectos compartidos por todos los temas (interfaz y monedas): public/audio/sfx/<efecto>.ogg
export const UI_SFX = ['coins', 'tap', 'tick', 'full'];

export const SOUND_SETS = ['grass', 'beach', 'ice', 'night', 'volcano', 'neon', 'stadium', 'casino'];

// tema (clave de THEMES en themes.js, o el id de un curso) -> conjunto de sonidos
const SET_OF = {
  meadow: 'grass', meadowDay: 'grass', goldenHour: 'grass', jungle: 'grass', autumn: 'grass', canyon: 'grass',
  beach: 'beach', sunset: 'beach',
  snow: 'ice', glacier: 'ice', heaven: 'ice',
  night: 'night', gardenNight: 'night', beachNight: 'night',
  volcano: 'volcano', caldera: 'volcano',
  neon: 'neon', neonPink: 'neon', cyber2078: 'neon',
  stadium: 'stadium',
  casino: 'casino',
};

/** Conjunto de sonidos de un curso (sin tema conocido: 'grass'). */
export const soundSetOf = (course) => SET_OF[course?.race ? 'goldenHour' : course?.theme] ?? 'grass';
