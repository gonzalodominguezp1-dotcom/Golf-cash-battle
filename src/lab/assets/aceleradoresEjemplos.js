// Entrada del laboratorio de los aceleradores (2026-12-02). Sin visto bueno todavía: no están en el juego.
// «Antes» = el bucle `boosts` de course.js (copia en aceleradoresPatch.js). «Después» = aceleradores.js con la ficha del
// tema (theme.decor.boost o BOOST_FICHAS). Sale solo en los temas con acelerador en algún hoyo (y neon, con la forma
// del de Doble Looping), con el acelerador real del hoyo en el centro de la maqueta. Ninguno lleva luz propia: las del
// laboratorio son las mismas en los dos lados.
import * as THREE from 'three';
import { registerAsset } from '../assetRegistry.js';
import { COURSES, TIEBREAK_COURSE } from '../../game/courses.js';
import { THEMES } from '../../game/themes.js';
import { BALL_R } from '../../game/physics.js';
import { BOOST_LIFT, boostStyleOf, makeBoost } from '../../game/render/assets/aceleradores.js';

/** Altura del disco de césped del laboratorio (assetsLab.js). */
const LAB_PAD_Y = 0.005;
import { oldBoost } from './aceleradoresPatch.js';

const ALL = [...COURSES, TIEBREAK_COURSE];
const themeIdOf = (theme) => Object.keys(THEMES).find((k) => THEMES[k] === theme) ?? null;
/** Acelerador del primer hoyo del tema; neon (sin acelerador) usa el de Doble Looping con su paleta. */
function boostOf(theme) {
  const id = themeIdOf(theme);
  const course = ALL.find((c) => c.theme === id && c.boosts?.length) ?? (id === 'neon' ? ALL.find((c) => c.theme === 'neonPink' && c.boosts?.length) : null);
  return course ? course.boosts[0] : null;
}
const centered = (b) => ({ ...b, x: 0, z: 0 });

const labBall = (b) => {
  // bola al pie del acelerador, en el lado contrario a la flecha
  const back = (b.dir[0] !== 0 ? b.w : b.d) / 2 + 0.25;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
  ball.position.set(-b.dir[0] * back, BALL_R, -b.dir[1] * back);
  return ball;
};

/** Maqueta: `content` es lo que se mide; la bola de referencia se ve pero no cuenta. */
function stage(content, update, b) {
  const root = new THREE.Group();
  root.add(content, labBall(b));
  root.userData.wall = { update };
  root.userData.lab = { keepShadows: true, measure: content, dist: 3.2, target: [0, 0, 0] };
  return root;
}

registerAsset({
  id: 'track-boost',
  label: 'Pista · aceleradores (Turbo, La Herradura, Doble Looping, El Molino del Prado y Cyberpunk2078)',
  makeOld: (rng, preset) => {
    const theme = preset.sceneTheme;
    const src = themeIdOf(theme) === 'neon' ? null : boostOf(theme);
    if (!src) return null;
    const b = centered(src);
    const m = oldBoost(b, !!theme.cyberCity);
    m.group.position.y = LAB_PAD_Y; // el de antes, también sobre el disco de césped (en el juego, sobre el green)
    return stage(m.group, (t) => m.update(t), b);
  },
  makeNew: (rng, preset) => {
    const theme = preset.sceneTheme;
    const src = boostOf(theme);
    if (!src) return null;
    const b = centered(src);
    const m = makeBoost(b, { level: preset.level, style: boostStyleOf(theme, THEMES), cyber: !!theme.cyberCity });
    // sobre el disco de césped del laboratorio (a 5 mm del suelo), como en el juego sobre el green
    m.group.position.y = LAB_PAD_Y + BOOST_LIFT;
    return stage(m.group, (t) => m.update(t), b);
  },
});
