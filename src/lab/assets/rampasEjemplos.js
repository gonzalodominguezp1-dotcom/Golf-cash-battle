// Entrada del laboratorio de las rampas (2026-12-02). Sin visto bueno todavía: no están en el juego.
// «Antes» = buildRamp de course.js (copia en rampasPatch.js). «Después» = rampas.js con la ficha del tema (rampStyleOf).
// Sale solo en los temas que tienen rampas en algún hoyo (caldera, volcano, jungle y glacier), con la primera rampa del
// primer hoyo del tema, llevada al centro de la maqueta. Sin luces propias en ninguno de los dos lados.
import * as THREE from 'three';
import { registerAsset } from '../assetRegistry.js';
import { COURSES, TIEBREAK_COURSE } from '../../game/courses.js';
import { THEMES } from '../../game/themes.js';
import { BALL_R } from '../../game/physics.js';
import { makeRamp, rampSize, rampStyleOf } from '../../game/render/assets/rampas.js';
import { oldRamp } from './rampasPatch.js';

const ALL = [...COURSES, TIEBREAK_COURSE];
const themeIdOf = (theme) => Object.keys(THEMES).find((k) => THEMES[k] === theme) ?? null;
/** Primera rampa del primer hoyo del tema, centrada (o null si el tema no tiene rampas). */
export function labRampOf(theme) {
  const course = ALL.find((c) => c.theme === themeIdOf(theme) && c.ramps?.length);
  return course ? { ...course.ramps[0], x: 0, z: 0 } : null;
}

/** Bola de referencia delante del pie de la rampa (no cuenta en la medida). */
function footBall(r) {
  const { L } = rampSize(r);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
  ball.position.set(-r.dir[0] * (L / 2 + 0.3), BALL_R, -r.dir[1] * (L / 2 + 0.3));
  return ball;
}

function stage(content, update, r) {
  const root = new THREE.Group();
  root.add(content, footBall(r));
  root.userData.wall = { update };
  root.userData.lab = { keepShadows: true, measure: content, dist: 4.5, target: [0, 0.15, 0] };
  return root;
}

registerAsset({
  id: 'track-ramp',
  label: 'Pista · rampa (Dentro del Volcán, El Abismo, El Templo de la Selva y El Glaciar)',
  makeOld: (rng, preset) => {
    const r = labRampOf(preset.sceneTheme);
    if (!r) return null;
    const { group, tex } = oldRamp(r, 0);
    return stage(group, (t) => (tex.offset.y = -t * 0.9), r);
  },
  makeNew: (rng, preset) => {
    const r = labRampOf(preset.sceneTheme);
    if (!r) return null;
    const ramp = makeRamp(r, { level: preset.level, style: rampStyleOf(preset.sceneTheme) });
    return stage(ramp.group, (t) => ramp.update(t), r);
  },
});
