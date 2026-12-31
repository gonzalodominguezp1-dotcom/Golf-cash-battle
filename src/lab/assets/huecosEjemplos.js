// Entrada del laboratorio de los huecos (2026-12-02). Sin visto bueno todavía: no están en el juego.
// «Antes» = buildPits de course.js (copia en huecosPatch.js). «Después» = huecos.js con la ficha del tema.
// Sale solo en los temas con huecos en algún hoyo (volcano: El Abismo; glacier: El Glaciar), con el primer hueco real
// del hoyo llevado al centro. Para que se vea, la maqueta lleva un trozo de la plataforma con el recorte (igual en
// los dos lados y fuera de la medida), sin el disco de césped ni el suelo del laboratorio. Las luces son las del
// laboratorio, iguales en los dos lados.
import * as THREE from 'three';
import { registerAsset } from '../assetRegistry.js';
import { COURSES } from '../../game/courses.js';
import { THEMES } from '../../game/themes.js';
import { BALL_R } from '../../game/physics.js';
import { getQuality } from '../../game/render/quality.js';
import { makePit, pitEdges, pitStyleOf } from '../../game/render/assets/huecos.js';
import { oldPits, pitRect, PLATFORM_DEPTH } from './huecosPatch.js';

const ALL = COURSES;
const themeIdOf = (theme) => Object.keys(THEMES).find((k) => THEMES[k] === theme) ?? null;
/** Primer hoyo del tema con huecos, o null. */
export const pitCourseOf = (theme) => ALL.find((c) => c.theme === themeIdOf(theme) && c.pits?.some((p) => !p.open && p.kind !== 'quicksand')) ?? null;
/** Margen de plataforma alrededor del hueco en la maqueta (m). */
const MARGIN = 1.6;

/** Trozo de plataforma del hoyo alrededor del recorte, con el agujero (como course.js, sin relieve). */
function platformPiece(course, rect, theme) {
  const xs = course.outline.map((q) => q[0]), zs = course.outline.map((q) => q[1]);
  const x0 = Math.max(Math.min(...xs), rect.x0 - MARGIN), x1 = Math.min(Math.max(...xs), rect.x1 + MARGIN);
  const z0 = Math.max(Math.min(...zs), rect.z0 - MARGIN), z1 = Math.min(Math.max(...zs), rect.z1 + MARGIN);
  const v = (pts) => pts.map(([x, z]) => new THREE.Vector2(x, -z));
  const shape = new THREE.Shape(v([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]));
  shape.holes.push(new THREE.Path(v([[rect.x0, rect.z0], [rect.x0, rect.z1], [rect.x1, rect.z1], [rect.x1, rect.z0]])));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: PLATFORM_DEPTH, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -PLATFORM_DEPTH, 0);
  const grass = new THREE.MeshLambertMaterial({ color: new THREE.Color(theme.grass?.[0] ?? 0x3a7a3a) });
  const dirt = new THREE.MeshLambertMaterial({ color: theme.rockFloor ? 0x3a2e2c : 0x5a4636 });
  const m = new THREE.Mesh(geo, [grass, dirt]);
  m.receiveShadow = true;
  return m;
}

const labBall = (x, z) => {
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
  ball.position.set(x, BALL_R, z);
  return ball;
};

/** Maqueta centrada en el hueco: `content` es lo que se mide; la plataforma y la bola se ven pero no cuentan. */
function stage(course, rect, theme, content, update) {
  const cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2;
  const world = new THREE.Group();
  world.position.set(-cx, 0, -cz);
  world.add(content, platformPiece(course, rect, theme), labBall(cx + 0.4, rect.z1 + 0.45));
  const root = new THREE.Group();
  root.add(world);
  root.userData.wall = { update };
  root.userData.lab = { keepShadows: true, measure: content, noPad: true, noGround: true, dist: 7, target: [0, -0.4, 0] };
  return root;
}

const pitOf = (theme) => {
  const course = pitCourseOf(theme);
  return course ? { course, rect: pitRect(course, course.pits.find((p) => !p.open && p.kind !== 'quicksand')) } : null;
};

registerAsset({
  id: 'track-pit',
  label: 'Pista · huecos (El Glaciar)',
  makeOld: (rng, preset) => {
    const theme = preset.sceneTheme, at = pitOf(theme);
    if (!at) return null;
    const g = new THREE.Group();
    oldPits(g, at.course, [at.rect], theme);
    return stage(at.course, at.rect, theme, g, () => {});
  },
  makeNew: (rng, preset) => {
    const theme = preset.sceneTheme, at = pitOf(theme), style = pitStyleOf(theme);
    if (!at || !style) return null;
    const pit = makePit(at.rect, { level: preset.level ?? getQuality(), style, depth: PLATFORM_DEPTH - 0.2, edges: pitEdges(at.course.outline, at.rect) });
    return stage(at.course, at.rect, theme, pit.group, (t) => pit.update(t));
  },
});
