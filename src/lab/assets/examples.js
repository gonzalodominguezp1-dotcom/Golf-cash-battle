// Entradas del laboratorio de assets. Solo lo que aún NO está en producción (origin/main).
// Los assets ya subidos a main (árbol redondo, pino, palmera, arbustos, césped, flores, rocas,
// agua, pez, especiales y neón) salieron de aquí el 2026-11-25; su historia está en git.
// Cada entrada tiene un «antes» (lo que hay hoy en el juego) y un «después» (el diseño nuevo).
import { registerAsset } from '../assetRegistry.js';
import './decorExamples.js'; // farolillos, guirnalda, estrellas, motas y nubes por tema
import './atraccionesEjemplos.js'; // molinos y loopings por tema
import './rampasEjemplos.js'; // detalles de pista: rampas por tema
import './aceleradoresEjemplos.js'; // detalles de pista: aceleradores por tema
import './huecosEjemplos.js'; // detalles de pista: huecos por tema
import './bunkeresEjemplos.js'; // detalles de pista: búnkeres por tema
import './ventasEjemplos.js'; // La Plaza de Las Ventas: toros, banderillas, muleta, capotes, barro y bolardo
import { makeStoneWall } from '../../game/render/assets/stoneWall.js';
import { makeFenceWall } from '../../game/render/assets/fenceWall.js';
import { makeVolcanicWall } from '../../game/render/assets/volcanicWall.js';
import { makeAsciiNeonWall } from '../../game/render/assets/neonWalls.js';
import { arcadeWallStyleOf, makeArcadeChain } from '../../game/render/assets/arcadeWalls.js';
import { arcPoints, circlePoints, wallsAlong } from '../../game/arcos.js';
import { makeStadiumWall } from '../../game/render/assets/stadiumWalls.js';
import { makeCasinoWall } from '../../game/render/assets/casinoWalls.js';
import { makeSpaceWall } from '../../game/render/assets/spaceWalls.js';
import { makeIceWall } from '../../game/render/assets/iceWalls.js';
import { makeWallCorner } from '../../game/render/assets/wallCorners.js';
import { oldAshPatch, newAshPatch } from './grassPatch.js';
import { makeAsciiClouds, makeAsciiPillars, makeAsciiFlyers } from '../../game/render/assets/asciiNeon.js';
import { makeEruption } from '../../game/render/assets/eruption.js';
import { makeVolcanicTree, makeVolcanicRock } from '../../game/render/assets/volcanic.js';
import { makeVolcanicLake, setVolcanicLakeTime } from '../../game/render/assets/volcanicLake.js';
import { oldLavaDisc, oldLavaPlane } from './lavaPatch.js';
import { calderaShapeOf, calderaLakeRadius, CALDERA_SHAPE } from '../../game/render/assets/caldera.js';
import { oldCaldera } from './calderaPatch.js';
import { COURSES } from '../../game/courses.js';
import { makeDeadTree } from '../../game/render/assets/specials.js';
import { makeRock } from '../../game/render/assets/rock.js';
import { woodMaps, rockFloorMaps } from '../../game/render/textures.js';
import { THEMES } from '../../game/themes.js';
import { WALL_HALF } from '../../game/physics.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as THREE from 'three';

// Muro: alto y longitud de la maqueta del laboratorio (un tramo de 6 m, como un segmento de pista).
const WALL_LAB_LEN = 6;
const WALL_LAB_H = 0.32; // = WALL_H de course.js

const themeIdOf = (theme) => Object.keys(THEMES).find((k) => THEMES[k] === theme) ?? null;

function withLab(group, extra = {}) {
  group.userData.lab = { keepShadows: false, dist: 9, target: [0, 0.2, 0], ...extra };
  return group;
}

/**
 * «Antes»: el muro que se ve hoy en el juego. Copia de los materiales de course.js (~186-220),
 * con la misma geometría de cuerpo y remate, para que la comparación sea con lo real de cada tema.
 */
function currentWall(len, theme) {
  const H = WALL_LAB_H;
  const wood = woodMaps();
  const rockWall = theme.rockFloor ? rockFloorMaps(theme.grass) : null;
  const glowColor = theme.glowWalls && theme.rim ? theme.rim[0] : null;
  const neon = theme.neon ? theme.neon[0] : null;
  let bodyMat, capMat;
  if (neon !== null) {
    bodyMat = new THREE.MeshStandardMaterial({ color: 0x0d0c1c, roughness: 0.4, metalness: 0.5, transparent: true });
    capMat = new THREE.MeshStandardMaterial({ color: neon, emissive: neon, emissiveIntensity: 0.35, roughness: 0.3, transparent: true });
  } else if (glowColor !== null) {
    bodyMat = new THREE.MeshStandardMaterial({ normalMap: wood.normalMap, color: 0x23724f, roughness: 0.6, transparent: true });
    capMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(glowColor).multiplyScalar(0.12), emissive: glowColor, emissiveIntensity: 0.85, roughness: 0.3, transparent: true });
  } else if (theme.iceWalls) {
    bodyMat = new THREE.MeshStandardMaterial({ normalMap: wood.normalMap, color: 0x8fcbe8, roughness: 0.15, metalness: 0.1, transparent: true });
    capMat = new THREE.MeshStandardMaterial({ color: 0xfafdff, roughness: 0.9, transparent: true });
  } else if (theme.rockFloor) {
    bodyMat = new THREE.MeshStandardMaterial({ ...rockWall, color: 0x8a7470, roughness: 0.95, transparent: true });
    capMat = new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.75, envMapIntensity: 0.4, transparent: true });
  } else if (theme.stoneWalls) {
    bodyMat = new THREE.MeshStandardMaterial({ normalMap: wood.normalMap, color: 0xd99a4e, roughness: 0.9, transparent: true });
    capMat = new THREE.MeshStandardMaterial({ color: 0xf0bb6e, roughness: 0.85, transparent: true });
  } else {
    bodyMat = new THREE.MeshStandardMaterial({ ...wood, roughness: 0.75, transparent: true });
    capMat = new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.75, envMapIntensity: 0.4, transparent: true });
  }
  const body = new THREE.Mesh(new RoundedBoxGeometry(len, H, WALL_HALF * 2, 2, 0.03).translate(0, H / 2, 0), bodyMat);
  const cap = new THREE.Mesh(new RoundedBoxGeometry(len + 0.02, 0.06, WALL_HALF * 2 + 0.04, 2, 0.025).translate(0, H + 0.02, 0), capMat);
  const g = new THREE.Group();
  g.add(body, cap);
  return g;
}

// Diseño nuevo por tema (familias del Paso M). Los temas sin familia muestran «Sin diseño nuevo».
// cada familia recibe (tema, preset); preset.level da la calidad (Bajo/Medio/Alto)
const WALL_FAMILY = {
  meadowDay: (t) => makeStoneWall(WALL_LAB_LEN, t),
  meadow: (t) => makeStoneWall(WALL_LAB_LEN, t),
  jungle: (t) => makeStoneWall(WALL_LAB_LEN, t),
  sunset: (t) => makeStoneWall(WALL_LAB_LEN, t),
  canyon: (t) => makeStoneWall(WALL_LAB_LEN, t),
  night: (t) => makeStoneWall(WALL_LAB_LEN, t),
  gardenNight: (t) => makeStoneWall(WALL_LAB_LEN, t),
  runas: (t) => makeStoneWall(WALL_LAB_LEN, t),
  mansion: (t) => makeStoneWall(WALL_LAB_LEN, t),
  fortaleza: (t) => makeStoneWall(WALL_LAB_LEN, t),
  operacion: (t) => makeSpaceWall(WALL_LAB_LEN, t),
  tumba: (t) => makeStoneWall(WALL_LAB_LEN, t),
  beach: (t) => makeFenceWall(WALL_LAB_LEN, t, { variant: 'beach' }),
  beachNight: (t) => makeFenceWall(WALL_LAB_LEN, t, { variant: 'beach' }),
  autumn: (t) => makeFenceWall(WALL_LAB_LEN, t, { variant: 'autumn' }),
  barco: (t) => makeFenceWall(WALL_LAB_LEN, t, { variant: 'autumn' }),
  caldera: (t) => makeVolcanicWall(WALL_LAB_LEN, t),
  volcano: (t) => makeVolcanicWall(WALL_LAB_LEN, t),
  // recreativa: metal con tubo de neón encima (familia propia del tema)
  neon: (t, p) => makeArcadeChain([[[WALL_HALF - WALL_LAB_LEN / 2, 0], [WALL_LAB_LEN / 2 - WALL_HALF, 0]]], t, { level: p.level }),
  cyber2078: (t, p) => makeAsciiNeonWall(WALL_LAB_LEN, t, { level: p.level }),
  // vallas LED de estadio (familia propia del tema)
  stadium: (t, p) => makeStadiumWall(WALL_LAB_LEN, t, { level: p.level }),
  // La Estación Orbital: mamparos de casco con franja de aviso y tira LED (familia propia del tema)
  space: (t, p) => makeSpaceWall(WALL_LAB_LEN, t, { level: p.level }),
  // barandilla de mesa de casino (familia propia del tema)
  casino: (t, p) => makeCasinoWall(WALL_LAB_LEN, t, { level: p.level }),
  snow: (t, p) => makeIceWall(WALL_LAB_LEN, t, { level: p.level }),
  glacier: (t, p) => makeIceWall(WALL_LAB_LEN, t, { level: p.level }),
};

registerAsset({
  id: 'wall-new',
  label: 'Muro · diseño nuevo por tema (Paso M)',
  makeOld: (rng, preset) => withLab(currentWall(WALL_LAB_LEN, preset.sceneTheme)),
  makeNew: (rng, preset) => {
    const make = WALL_FAMILY[themeIdOf(preset.sceneTheme)];
    if (!make) return null;
    const wall = make(preset.sceneTheme, preset);
    return withLab(wall, { keepShadows: !!wall.userData.posts }); // el resplandor de los de recreativa no da sombra
  },
});

// Esquinas sin pivote: hoy cada extremo de muro lleva un poste redondo y una bola (course.js, antes del
// cambio del 2026-11-28). Su forma y su radio no coinciden con el muro. «Después»: la esquina propia de la
// familia del muro (wallCorners.js): cuadrado 2·WALL_HALF y alto WALL_H + 0.05. Solo visual; la física no cambia.
// El extremo del segmento (donde va la esquina) queda WALL_HALF dentro del final del muro: en el juego cada muro
// mide el segmento + 2·WALL_HALF (course.js), así que la esquina tapa justo el último tramo de 2·WALL_HALF.
const CORNER_X = WALL_LAB_LEN / 2 - WALL_HALF;

// colores de la esquina por tema, como en course.js
function cornerMatOf(theme) {
  if (theme.neon) return new THREE.MeshStandardMaterial({ color: 0x1a1830, roughness: 0.3, metalness: 0.6, transparent: true });
  if (theme.stoneWalls) return new THREE.MeshStandardMaterial({ color: 0xc88a48, roughness: 0.9, transparent: true });
  if (theme.iceWalls) return new THREE.MeshStandardMaterial({ color: 0xb4dcf0, roughness: 0.15, metalness: 0.1, transparent: true });
  return new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.4, transparent: true });
}

function ballMatOf(theme) {
  if (theme.neon) return new THREE.MeshStandardMaterial({ color: theme.neon[0], emissive: theme.neon[0], emissiveIntensity: 0.35, transparent: true });
  if (theme.stoneWalls) return new THREE.MeshStandardMaterial({ color: 0xe6b46a, roughness: 0.85, transparent: true });
  if (theme.iceWalls) return new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, transparent: true });
  return new THREE.MeshStandardMaterial({ color: 0xff5a4e, emissive: 0xff3a2e, emissiveIntensity: 0.15, transparent: true });
}

// «Antes»: poste cilíndrico y bola sobre cada extremo, con las medidas de course.js de antes
function pivotCorners(group, theme) {
  const postMat = cornerMatOf(theme), ballMat = ballMatOf(theme);
  for (const x of [-CORNER_X, CORNER_X]) {
    const ph = WALL_LAB_H + 0.12;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(WALL_HALF * 1.25, WALL_HALF * 1.3, ph, 20), postMat);
    post.position.set(x, ph / 2, 0);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(WALL_HALF * 1.1, 20, 14), ballMat);
    ball.position.set(x, WALL_LAB_H + 0.17, 0);
    group.add(post, ball);
  }
  return group;
}

// «Después»: la esquina de la familia del muro en cada extremo (planta cuadrada)
function familyCorners(group, theme, preset) {
  [-CORNER_X, CORNER_X].forEach((x, k) => {
    const corner = makeWallCorner(theme, { level: preset.level, colorIndex: k, seed: k });
    corner.position.set(x, 0, 0);
    group.add(corner);
  });
  return group;
}

const familyBody = (preset) => {
  const make = WALL_FAMILY[themeIdOf(preset.sceneTheme)];
  return make ? make(preset.sceneTheme, preset) : currentWall(WALL_LAB_LEN, preset.sceneTheme);
};

registerAsset({
  id: 'wall-corner',
  label: 'Esquina · por familia de muro (sin pivote)',
  // antes: el muro de hoy con sus pivotes; después: el muro nuevo de la familia con su esquina propia (esquinas vivas)
  makeOld: (rng, preset) => withLab(pivotCorners(currentWall(WALL_LAB_LEN, preset.sceneTheme), preset.sceneTheme)),
  makeNew: (rng, preset) => withLab(familyCorners(familyBody(preset), preset.sceneTheme, preset), { keepShadows: !!arcadeWallStyleOf(preset.sceneTheme) }),
});

// Muros de recreativa en curva (assets/arcadeWalls.js): solo el tema neon. Los tramos son los que tendría el hoyo, hechos
// con arcos.js; los postes salen donde los pondría course.js.
const ARCADE_SHAPES = {
  circle: ['círculo cerrado (r 2 m)', () => wallsAlong(circlePoints(0, 0, 2), true)],
  bend: ['recta, curva de 90°, inglete de 45° y esquina viva', () => wallsAlong([[-3, 2.5], [-3, 0], ...arcPoints(-1.5, 0, 1.5, Math.PI, Math.PI * 1.5), [1, -1.5], [2.2, -0.3], [2.2, 2.5], [0.2, 2.5]])],
};
for (const [id, [label, segs]] of Object.entries(ARCADE_SHAPES)) {
  registerAsset({
    id: `wall-arcade-${id}`,
    label: `Muro de recreativa · ${label}`,
    makeOld: (rng, preset) => withLab(currentWall(WALL_LAB_LEN, preset.sceneTheme)),
    makeNew: (rng, preset) => {
      if (!arcadeWallStyleOf(preset.sceneTheme)) return null;
      const chain = makeArcadeChain(segs(), preset.sceneTheme, { level: preset.level });
      for (const [x, z] of chain.userData.posts) {
        const post = makeWallCorner(preset.sceneTheme, { level: preset.level });
        post.position.set(x, 0, z);
        chain.add(post);
      }
      return withLab(chain, { dist: 8, keepShadows: true });
    },
  });
}

// Matas de ceniza (Paso V1): solo la lava (`volcano`) y la caldera tienen diseño nuevo.
const ASH_THEMES = new Set(['volcano', 'caldera']);

registerAsset({
  id: 'ash-tuft',
  label: 'Mata · ceniza (lava y caldera, V1)',
  makeOld: (rng, preset) => oldAshPatch(rng, preset),
  makeNew: (rng, preset) => (ASH_THEMES.has(themeIdOf(preset.sceneTheme)) ? newAshPatch(rng, preset) : null),
});

// Erupción (Paso V1, eruption.js): columna de ceniza y brasas sobre el cráter. Solo volcán y caldera (como en el juego).
// Se anima con el reloj del laboratorio (userData.wall.update). El nivel de calidad llega como texto: se pasa a número.
const ERUPTION_THEMES = new Set(['volcano', 'caldera']);
const LEVEL_NUM = { low: 0, medium: 1, high: 2 };
registerAsset({
  id: 'eruption',
  label: 'Volcán · erupción (columna de ceniza y brasas, V1)',
  makeOld: () => null,
  makeNew: (rng, preset) => {
    if (!ERUPTION_THEMES.has(themeIdOf(preset.sceneTheme))) return null;
    const level = typeof preset.level === 'string' ? LEVEL_NUM[preset.level] ?? 1 : preset.level;
    const e = makeEruption({ rng, center: [0, 0], radius: 14, base: 2, level, wind: [1, 0.3] });
    const g = new THREE.Group();
    g.add(e.group);
    g.userData.wall = { update: (t) => e.update(t) };
    return withLab(g, { dist: 30, target: [0, 8, 0], keepShadows: true });
  },
});

// Elementos ASCII del cielo neón (assets/asciiNeon.js, 2026-11-30): solo temas neón. En el juego están a 100-146 m;
// aquí se ven a escala 1:4 (el grupo se escala) para caber en la maqueta. Sin «antes»: no existían.
const ASCII_LAB_SCALE = 0.25;
const asciiLab = (make) => (rng, preset) => {
  if (!preset.sceneTheme?.neon) return null;
  const g = new THREE.Group();
  g.add(make({ level: preset.level, theme: preset.sceneTheme }));
  g.scale.setScalar(ASCII_LAB_SCALE);
  return withLab(g, { dist: 14, target: [0, 10, 0], keepShadows: true });
};

registerAsset({
  id: 'ascii-clouds',
  label: 'Cielo neón · nubes ASCII (profundidad 3D)',
  makeOld: () => null,
  makeNew: asciiLab(makeAsciiClouds),
});

registerAsset({
  id: 'ascii-pillars',
  label: 'Cielo neón · pilares de energía ASCII (profundidad 3D)',
  makeOld: () => null,
  makeNew: asciiLab(makeAsciiPillars),
});

registerAsset({
  id: 'ascii-flyers',
  label: 'Cielo neón · naves ASCII (profundidad 3D)',
  makeOld: () => null,
  makeNew: asciiLab(makeAsciiFlyers),
});

// Árboles y rocas volcánicas (Paso V2, assets/volcanic.js): solo lava (`volcano`) y caldera.
// «Antes» = lo que hay hoy en el juego para esos temas: el árbol seco (makeDeadTree, specials.js) y el montón de
// piedras (makeRock tipo `pile`, rock.js). Copia de las llamadas que hace environment.js, sin tocarlo.
const VOLCANIC_THEMES = new Set(['volcano', 'caldera']);
const volcanicLevel = (preset) => (typeof preset.level === 'string' ? preset.level : 'medium');

registerAsset({
  id: 'volcanic-tree',
  label: 'Lava y caldera · árbol calcinado (V2)',
  makeOld: (rng, preset) => (VOLCANIC_THEMES.has(themeIdOf(preset.sceneTheme)) ? makeDeadTree(rng, volcanicLevel(preset)) : null),
  makeNew: (rng, preset) => (VOLCANIC_THEMES.has(themeIdOf(preset.sceneTheme)) ? withLab(makeVolcanicTree(rng, volcanicLevel(preset)), { dist: 9, target: [0, 1.2, 0] }) : null),
});

registerAsset({
  id: 'volcanic-rock',
  label: 'Lava y caldera · roca volcánica (basalto y escoria, V2)',
  makeOld: (rng, preset) => (VOLCANIC_THEMES.has(themeIdOf(preset.sceneTheme)) ? makeRock(rng, volcanicLevel(preset), { type: 'pile' }) : null),
  makeNew: (rng, preset) => (VOLCANIC_THEMES.has(themeIdOf(preset.sceneTheme)) ? withLab(makeVolcanicRock(rng, volcanicLevel(preset)), { dist: 5, target: [0, 0.2, 0] }) : null),
});

// Lago de lava (Paso V3, volcanicLake.js). «Antes»: el plano de lava (volcano) y el disco del cráter (caldera) de hoy.
// «Después»: malla con orilla incandescente. La maqueta usa semilados de 3 m (el juego los saca de su terreno).
const LAKE_LAB_R = 3;
const LAVA_LAKE_THEMES = { volcano: 'plane', caldera: 'disc' };
// el lago va 2 cm sobre el suelo de la maqueta (a y=0 lucha con el suelo)
const lift = (g) => ((g.position.y = 0.02), g);
// el reloj del laboratorio mueve la lava y el humo del lago nuevo
const lakeWall = (g) => ((g.userData.wall = { update: (t) => setVolcanicLakeTime(t) }), g);
registerAsset({
  id: 'volcanic-lake',
  label: 'Lava y caldera · lago de lava (plano de lava y disco del cráter, V3)',
  makeOld: (rng, preset) => {
    const id = themeIdOf(preset.sceneTheme);
    if (id === 'volcano') return lift(withLab(oldLavaPlane(2 * LAKE_LAB_R), { dist: 7, target: [0, 0, 0], noPad: true }));
    if (id === 'caldera') return lift(withLab(oldLavaDisc(1.12 * LAKE_LAB_R), { dist: 8, target: [0, 0, 0], noPad: true }));
    return null;
  },
  makeNew: (rng, preset) => {
    const shape = LAVA_LAKE_THEMES[themeIdOf(preset.sceneTheme)];
    if (!shape) return null;
    return lakeWall(lift(withLab(makeVolcanicLake(rng, volcanicLevel(preset), { shape, rx: LAKE_LAB_R, rz: LAKE_LAB_R }), { dist: 7, target: [0, 0, 0], noPad: true })));
  },
});

// Caldera (Paso V4, caldera.js): pared de dentro, labio, ladera de fuera y halo, solo para el tema caldera.
// Maqueta con el contorno y la zona elevada reales de «Dentro del Volcán» (courses.js) y un suelo de ceniza a la altura
// del terreno de fuera (FOOT - 0,4); el suelo del laboratorio (y = 0) se quita: cortaría el volcán. Todo va centrado en
// el cráter. Los contadores miden solo la caldera y su lago (userData.lab.measure), no la maqueta.
// «Antes»: calderaPatch.js (volcanoShell + el disco del lago de hoy, sin la PointLight), con la erupción nueva. «Después»: lo mismo sin el disco, con el lago de V3 (2026-12-01).
// lago de V3 (forma disco) con el radio de la base de la pared. El reloj del laboratorio mueve lava, grietas, halo y lago.
const CALDERA_COURSE = COURSES.find((c) => c.theme === 'caldera');
const calderaMaqueta = (course, theme) => {
  const g = new THREE.Group();
  const lambert = (color) => new THREE.MeshLambertMaterial({ color });
  // suelo de la pista (y = 0) con el contorno del hoyo; ShapeGeometry en (x, -z) y girada: queda en el plano xz
  const floor = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(course.outline.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2), lambert(theme.grass?.[0] ?? theme.groundHigh));
  g.add(floor);
  // zonas elevadas (el sendero): losa de 0,4 m con la cara de arriba a t.h
  for (const t of course.tiers ?? []) {
    const shape = new THREE.Shape(t.poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, t.h - 0.4, 0), lambert(0x7a6a60));
    g.add(slab);
  }
  // terreno de fuera: llano de ceniza en FOOT - 0,4 (el mínimo del terreno del juego)
  const ground = new THREE.Mesh(new THREE.CircleGeometry(70, 48).rotateX(-Math.PI / 2), lambert(theme.groundLow));
  ground.position.y = CALDERA_SHAPE.foot - 0.4;
  g.add(ground);
  g.traverse((n) => n.isMesh && (n.receiveShadow = true));
  return g;
};
const calderaLab = (content, v, theme, update) => {
  const root = new THREE.Group();
  const world = new THREE.Group();
  world.position.set(-v.cx, 0, -v.cz); // el cráter en el centro de la maqueta
  world.add(calderaMaqueta(CALDERA_COURSE, theme), content);
  root.add(world);
  root.userData.wall = { update };
  return withLab(root, { dist: 55, target: [0, 3, 0], noPad: true, noGround: true, keepShadows: true, measure: content });
};
// Caldera (Paso V4). El usuario descartó el rediseño de la envoltura (2026-12-01): se queda el volcán de antes.
// La erupción nueva (eruption.js) va en los dos lados, como en el juego; el «después» cambia el disco de hoy por el
// lago de V3 (misma base que la pared). Solo el tema caldera; el hoyo es «Dentro del Volcán».
const calderaEruption = (rng, preset, v) => makeEruption({
  rng, center: [v.cx, v.cz], radius: CALDERA_SHAPE.rim, base: CALDERA_SHAPE.rim, level: LEVEL_NUM[volcanicLevel(preset)] ?? 1, wind: [1, 0.3],
});
registerAsset({
  id: 'caldera',
  label: 'Caldera · volcán de antes + erupción nueva (V4 integrada)',
  makeOld: (rng, preset) => {
    if (themeIdOf(preset.sceneTheme) !== 'caldera' || !CALDERA_COURSE) return null;
    const v = calderaShapeOf(CALDERA_COURSE);
    const old = oldCaldera(CALDERA_COURSE, v, preset.sceneTheme.waterLevel ?? CALDERA_SHAPE.lakeY);
    const e = calderaEruption(rng, preset, v);
    const content = new THREE.Group();
    content.add(old, e.group);
    return calderaLab(content, v, preset.sceneTheme, (t) => { old.userData.wall.update(t); e.update(t); });
  },
  makeNew: (rng, preset) => {
    if (themeIdOf(preset.sceneTheme) !== 'caldera' || !CALDERA_COURSE) return null;
    const v = calderaShapeOf(CALDERA_COURSE);
    const level = volcanicLevel(preset);
    const lakeY = preset.sceneTheme.waterLevel ?? CALDERA_SHAPE.lakeY;
    const old = oldCaldera(CALDERA_COURSE, v, lakeY, { withLake: false });
    const lake = makeVolcanicLake(rng, level, { shape: 'disc', ...calderaLakeRadius(v) });
    lake.position.set(v.cx, lakeY, v.cz);
    const e = calderaEruption(rng, preset, v);
    const content = new THREE.Group();
    content.add(old, lake, e.group);
    return calderaLab(content, v, preset.sceneTheme, (t) => { old.userData.wall.update(t); e.update(t); setVolcanicLakeTime(t); });
  },
});
