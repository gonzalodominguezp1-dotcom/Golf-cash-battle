// Utilidad de tests/entorno/*.js (no es una prueba): el decorado de cada hoyo, montado una vez para todas las que solo lo miran.
import * as THREE from 'three';

const { buildEnvironment } = await import('../../src/game/render/environment.js');
const { THEMES } = await import('../../src/game/themes.js');
const { getQuality } = await import('../../src/game/render/quality.js');

/** El decorado entero de un hoyo (semilla 7, la calidad por defecto). */
export function build(course) {
  const scene = new THREE.Scene();
  let s = 7;
  const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  rng.state = () => s;
  const env = buildEnvironment(scene, course, THEMES[course.theme], rng);
  const meshes = [];
  scene.traverse((o) => o.isMesh && meshes.push(o));
  return { scene, rng, env, meshes };
}

const seen = new Map();
/** El mismo, compartido: solo para mirarlo. */
export function still(course) {
  if (!seen.has(course)) seen.set(course, build(course));
  return seen.get(course);
}

/** El decorado sin plantas ni rocas, para las pruebas del agua, los peces y la hierba (ver tests/entorno-sin-plantas.test.js). */
export function sueloDe(course, theme = THEMES[course.theme], seed = 7) {
  const scene = new THREE.Scene();
  let s = seed;
  const rng = () => (rng.calls++, (s = (s * 16807) % 2147483647) / 2147483647);
  rng.calls = 0;
  rng.state = () => s;
  return { scene, rng, env: buildEnvironment(scene, course, theme, rng, { plants: false, rocks: false }) };
}

const grounds = new Map();
/** El mismo, compartido por hoyo y calidad: solo para mirarlo. */
export function sueloQuieto(course) {
  const key = `${course.name}|${getQuality()}`;
  if (!grounds.has(key)) grounds.set(key, sueloDe(course));
  return grounds.get(key);
}
