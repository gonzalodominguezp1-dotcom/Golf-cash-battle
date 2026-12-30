// Entradas del laboratorio de los molinos y los loopings (2026-12-01). Sin visto bueno todavía: no están en el juego.
// «Antes» = lo que hace hoy attractions.js (copia en atraccionesPatch.js). «Después» = molinos.js y loopings.js con la
// ficha del tema (theme.decor.mill / theme.decor.loop). Cada entrada sale solo en los temas que tienen esa atracción en
// algún hoyo, con el molino o el looping real de ese hoyo, llevado al centro de la maqueta. La luz va en los dos lados.
import * as THREE from 'three';
import { registerAsset } from '../assetRegistry.js';
import { COURSES } from '../../game/courses.js';
import { THEMES } from '../../game/themes.js';
import { BALL_R } from '../../game/physics.js';
import { attractionStyle } from '../../game/render/attractions.js';
import { makeWindmill, millStyleOf } from '../../game/render/assets/molinos.js';
import { loopStyleOf, makeLoop } from '../../game/render/assets/loopings.js';
import { oldLoop, oldWindmill } from './atraccionesPatch.js';

const ALL = COURSES;
const themeIdOf = (theme) => Object.keys(THEMES).find((k) => THEMES[k] === theme) ?? null;
/** Primer hoyo del tema que tiene la atracción (key = 'windmills' | 'loops'). */
const courseOf = (theme, key) => ALL.find((c) => c.theme === themeIdOf(theme) && c[key]?.length && !['tentacle', 'portcullis', 'asterisk'].includes(theme.decor?.mill?.kind)) ?? null; // ni el tentáculo del barco (kraken.js) ni el rastrillo de la fortaleza (rastrillo.js) son molinos
const FAR_BALL = { x: 1e3, z: 1e3 };
/** Molino para la maqueta: el del hoyo del tema; en los temas neón sin molino (neon), el de Cyberpunk2078 (misma forma, paleta del tema). */
const millOf = (theme) => courseOf(theme, 'windmills') ?? (theme.neon ? ALL.find((c) => c.theme === 'cyber2078' && c.windmills?.length) ?? null : null);

const labBall = (x, z) => {
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
  ball.position.set(x, BALL_R, z);
  return ball;
};

/** Maqueta: `content` es lo que se mide; la bola de referencia se ve pero no cuenta. */
function stage(content, update, extra, lab) {
  const root = new THREE.Group();
  root.add(content, ...extra);
  root.userData.wall = { update };
  root.userData.lab = { keepShadows: true, measure: content, ...lab };
  return root;
}

// --- molino: el del hoyo, en el centro; bola delante de la puerta ---
const millView = { dist: 7, target: [0, 1.1, -0.5] };
const centeredMill = (wm) => ({ ...wm, x: 0, z: 0, gateZ: wm.gateZ - wm.z });

registerAsset({
  id: 'attraction-mill',
  label: 'Atracciones · molino (sin hoyos en juego)',
  makeOld: (rng, preset) => {
    const course = courseOf(preset.sceneTheme, 'windmills');
    if (!course) return null;
    const wm = centeredMill(course.windmills[0]);
    const m = oldWindmill(wm, attractionStyle(preset.sceneTheme), 0);
    return stage(m.group, (t) => m.update(t, FAR_BALL, null), [labBall(0.3, wm.face * 0.9)], millView);
  },
  makeNew: (rng, preset) => {
    const course = millOf(preset.sceneTheme);
    if (!course) return null;
    const wm = centeredMill(course.windmills[0]);
    const m = makeWindmill(wm, attractionStyle(preset.sceneTheme), { level: preset.level, decor: millStyleOf(preset.sceneTheme) });
    return stage(m.group, (t) => m.update(t, FAR_BALL, null), [labBall(0.3, wm.face * 0.9)], millView);
  },
});

// --- looping: el del hoyo (el primero), con su centro en el de la maqueta; opciones del hoyo 15 como en course.js ---
const centeredLoop = (l) => ({ ...l, x: 0, z: 0 });
const loopOpts = (theme) => (theme.cyberCity ? { outReach: 0.15, plainPlate: true } : {});
const loopView = (l) => ({ dist: 4 + l.radius * 3, target: [0, l.radius, 0], noPad: true });
// bola en la boca de entrada (carril de la derecha)
const mouthBall = (l) => labBall(-l.dir[1] * 0.36 - l.dir[0] * 1.3, l.dir[0] * 0.36 - l.dir[1] * 1.3);

registerAsset({
  id: 'attraction-loop',
  label: 'Atracciones · looping (El Santuario Celestial y El Gran Cañón)',
  makeOld: (rng, preset) => {
    const course = courseOf(preset.sceneTheme, 'loops');
    if (!course) return null;
    const l = centeredLoop(course.loops[0]);
    const lp = oldLoop(l, attractionStyle(preset.sceneTheme), 0, loopOpts(preset.sceneTheme));
    return stage(lp.group, (t) => lp.update(t, null, null), [mouthBall(l)], loopView(l));
  },
  makeNew: (rng, preset) => {
    const course = courseOf(preset.sceneTheme, 'loops');
    if (!course) return null;
    const l = centeredLoop(course.loops[0]), theme = preset.sceneTheme;
    const lp = makeLoop(l, attractionStyle(theme), { level: preset.level, decor: loopStyleOf(theme), index: 0, ...loopOpts(theme) });
    return stage(lp.group, (t) => lp.update(t, null, null), [mouthBall(l)], loopView(l));
  },
});
