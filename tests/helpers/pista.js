// Utilidad de tests/pista-juego.test.js y tests/entorno/muros.js (no es una prueba): la pista de cada hoyo y calidad, montada
// una vez para las pruebas que solo la miran.
import * as THREE from 'three';

const { buildCourse } = await import('../../src/game/render/course.js');
const { THEMES } = await import('../../src/game/themes.js');
const { getQuality } = await import('../../src/game/render/quality.js');

const built = new Map();
/** { scene, v } del hoyo en la calidad puesta. */
export const still = (course) => {
  const key = `${course.name}|${getQuality()}`;
  if (!built.has(key)) {
    const scene = new THREE.Scene();
    built.set(key, { scene, v: buildCourse(scene, course, THEMES[course.theme]) });
  }
  return built.get(key);
};
