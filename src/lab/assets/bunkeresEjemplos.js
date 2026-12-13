// Entrada del laboratorio de los búnkeres (2026-12-02). Sin visto bueno todavía: no están en el juego.
// «Antes» = lo que hace hoy course.js (copia en bunkeresPatch.js). «Después» = bunkeres.js con la ficha del tema
// (bunkerStyleOf). Sale solo en los temas con arena en algún hoyo, con el primer búnker de ese hoyo llevado al centro de
// la maqueta y su índice como semilla (como en el juego). Mismas luces en los dos lados (las de la escena).
import * as THREE from 'three';
import { registerAsset } from '../assetRegistry.js';
import { COURSES, TIEBREAK_COURSE } from '../../game/courses.js';
import { THEMES } from '../../game/themes.js';
import { BALL_R } from '../../game/physics.js';
import { bunkerStyleOf, makeBunker } from '../../game/render/assets/bunkeres.js';
import { oldBunker } from './bunkeresPatch.js';

const ALL = [...COURSES, TIEBREAK_COURSE];
const themeIdOf = (theme) => Object.keys(THEMES).find((k) => THEMES[k] === theme) ?? null;
/** Primer hoyo del tema con arena. */
const sandCourseOf = (theme) => ALL.find((c) => c.theme === themeIdOf(theme) && c.sand?.length) ?? null;
// la arena va a 2 mm del green (6 mm en el hoyo 15); en la maqueta, sobre el disco de césped (y = 0,005)
const PAD_Y = 0.005;
const lift = (theme) => PAD_Y + (theme.cyberCity ? 0.006 : 0.002);

const labBall = (x, z) => {
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
  ball.position.set(x, PAD_Y + BALL_R, z);
  return ball;
};

/**
 * Maqueta: el búnker es lo que se mide; la bola de referencia (en el borde del rectángulo físico) se ve pero no cuenta.
 * `update` (el del búnker nuevo: glitch de neón) lo llama el laboratorio en cada fotograma.
 */
function stage(mesh, s, theme, update = null) {
  mesh.position.y = lift(theme);
  const root = new THREE.Group();
  root.add(mesh, labBall(s.w / 2 + BALL_R, 0));
  root.userData.lab = { keepShadows: true, measure: mesh, dist: Math.max(s.w, s.d) * 1.6 + 1.5, target: [0, 0, 0] };
  if (update) root.userData.wall = { update: (t) => update(t) };
  return root;
}

registerAsset({
  id: 'track-bunker',
  label: 'Pista · búnker (los 15 temas con arena)',
  makeOld: (rng, preset) => {
    const theme = preset.sceneTheme, course = sandCourseOf(theme);
    if (!course) return null;
    const s = course.sand[0];
    return stage(oldBunker(s, 0, theme), s, theme);
  },
  makeNew: (rng, preset) => {
    const theme = preset.sceneTheme, course = sandCourseOf(theme);
    if (!course) return null;
    const s = course.sand[0];
    const b = makeBunker(s, { level: preset.level, style: bunkerStyleOf(theme), seed: 0 });
    return stage(b.mesh, s, theme, b.update);
  },
});
