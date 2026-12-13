// Entradas del laboratorio del decorado por tema: farolillos, guirnalda, estrellas, motas y nubes (2026-12-01).
// «Antes» = lo que había hasta el 2026-12-01 (decorPatch.js). «Después» = los módulos nuevos con la ficha del tema (theme.decor).
// Cada entrada solo sale en los temas que llevan ese elemento. Visto bueno del usuario e integrados en el juego
// (environment.js) el 2026-12-01.
// Excepción: las antorchas salen en todos los temas, para ver dónde encajan. En el juego: beachNight y jungle.
import * as THREE from 'three';
import { registerAsset } from '../assetRegistry.js';
import { LANTERN_AT, makeFestoon, makeLanterns } from '../../game/render/assets/farolillos.js';
import { makeTorches, TORCH_LIGHT_Y, TORCH_STYLES } from '../../game/render/assets/antorchas.js';
import { makeStars } from '../../game/render/assets/estrellas.js';
import { makeMotes } from '../../game/render/assets/motas.js';
import { makeBackVolcano } from '../../game/render/assets/volcanFondo.js';
import { makeMountains } from '../../game/render/assets/montanas.js';
import { makeCupHalo } from '../../game/render/assets/haloHoyo.js';
import { makeBumper, makeMover, makeSpinner } from '../../game/render/assets/obstaculos.js';
import { makeCupRim } from '../../game/render/assets/bordeHoyo.js';
import { softDotTexture } from '../../game/render/textures.js';
import { BALL_R, CUP_R } from '../../game/physics.js';
import { makeDecorClouds } from '../../game/render/assets/nubesDecor.js';
import { cupCrater, oldBackVolcano, oldBumper, oldCupHalo, oldCupRim, oldDistantMountains, oldMover, oldSpinner, OLD_LANTERN_COLORS, oldClouds, oldFestoon, oldLanterns, oldMotes, oldStars, oldTorches } from './decorPatch.js';

const decorOf = (preset) => preset.sceneTheme?.decor ?? {};

/** Maqueta: `content` es lo que se mide; `extra` (luces, postes de apoyo) se ve pero no cuenta. */
function stage(content, { update, extra = [], scale = 1, ...lab }) {
  const root = new THREE.Group();
  content.scale.multiplyScalar(scale);
  root.add(content, ...extra);
  root.userData.wall = { update };
  root.userData.lab = { keepShadows: true, target: [0, 1, 0], dist: 7, measure: content, ...lab };
  return root;
}

const wrap = (object) => new THREE.Group().add(object);

// --- farolillos: cinco en fila, uno de cada color ---
const ROW = [-2.4, -1.2, 0, 1.2, 2.4].map((x, i) => ({ x: x - LANTERN_AT[0], y: 0, z: 0, i }));
// las PointLight del juego (fase F2): iguales en los dos lados, con el tope de luces de la calidad
const gameLights = (spots, preset) =>
  spots.slice(0, preset.maxLights ?? 0).map(({ x, y, z, i }) => {
    const light = new THREE.PointLight(OLD_LANTERN_COLORS[i % OLD_LANTERN_COLORS.length], 3.2, 6.5, 1.4);
    light.position.set(x + LANTERN_AT[0], y + LANTERN_AT[1], z + LANTERN_AT[2]);
    return light;
  });

registerAsset({
  id: 'decor-lanterns',
  label: 'Decorado · farolillos (por tema)',
  makeOld: (rng, preset) => {
    if (!decorOf(preset).lanterns) return null;
    const l = oldLanterns(ROW);
    return stage(l.group, { update: l.update, extra: gameLights(ROW, preset) });
  },
  makeNew: (rng, preset) => {
    const style = decorOf(preset).lanterns;
    if (!style) return null;
    const l = makeLanterns({ rng, spots: ROW, level: preset.level, style });
    return stage(l.group, { update: l.update, extra: gameLights(ROW, preset) });
  },
});

// --- guirnalda: entre cuatro postes lisos, sin farolillos (usuario, 2026-12-01) ---
// Los postes nuevos son de la guirnalda; en el «antes» los ponían los farolillos: aquí, unos lisos, que también cuentan.
const SQUARE = [[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]].map(([x, z], i) => ({ x, y: 0, z, i }));
const plainPosts = () => {
  const mat = new THREE.MeshLambertMaterial({ color: 0x2a2a33 });
  return SQUARE.map(({ x, y, z }) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 1.5, 8), mat);
    post.position.set(x, y + 0.75, z);
    return post;
  });
};
const still = () => {}; // la guirnalda no se anima

registerAsset({
  id: 'decor-festoon',
  label: 'Decorado · guirnalda (solo gardenNight)',
  makeOld: (rng, preset) => {
    if (!decorOf(preset).festoon) return null;
    return stage(oldFestoon(SQUARE).add(...plainPosts()), { update: still });
  },
  makeNew: (rng, preset) => {
    const style = decorOf(preset).festoon;
    if (!style) return null;
    return stage(makeFestoon({ rng, spots: SQUARE, level: preset.level, style }).group, { update: still });
  },
});

// --- antorchas: tres en fila, en cualquier tema. Las luces son las que llevaba la de antes, iguales en los dos lados ---
const TORCH_ROW = [-1.3, 0, 1.3].map((x) => ({ x, y: 0, z: 0 }));
const torchLights = (preset) =>
  TORCH_ROW.slice(0, preset.maxLights ?? 0).map(({ x, y, z }) => {
    const light = new THREE.PointLight(0xff8a30, 3, 6, 1.4);
    light.position.set(x, y + TORCH_LIGHT_Y, z);
    return light;
  });
const torchView = { dist: 5, target: [0, 1, 0] };

registerAsset({
  id: 'decor-torches',
  label: 'Decorado · antorchas (en La Herradura y El Templo de la Selva)',
  makeOld: (rng, preset) => {
    const t = oldTorches(TORCH_ROW);
    return stage(t.group, { update: t.update, extra: torchLights(preset), ...torchView });
  },
  makeNew: (rng, preset) => {
    const t = makeTorches({ rng, spots: TORCH_ROW, level: preset.level, style: decorOf(preset).torches ?? TORCH_STYLES.tiki });
    return stage(t.group, { update: t.update, extra: torchLights(preset), ...torchView });
  },
});

// --- estrellas: la bóveda de 170 m a escala 0,06, vista desde fuera (la cámara del laboratorio mira hacia abajo) ---
const SKY_SCALE = 0.06;
const skyView = { dist: 26, target: [0, 4, 0] };

registerAsset({
  id: 'decor-stars',
  label: 'Decorado · estrellas (bóveda a escala, vista desde fuera)',
  makeOld: (rng, preset) => {
    if (!decorOf(preset).stars) return null;
    const s = oldStars(rng, SKY_SCALE);
    return stage(wrap(s.points), { update: s.update, ...skyView });
  },
  makeNew: (rng, preset) => {
    const style = decorOf(preset).stars;
    if (!style) return null;
    const s = makeStars({ rng, level: preset.level, style });
    return stage(s.group, { update: s.update, scale: SKY_SCALE, ...skyView });
  },
});

// --- motas: la caja entera de 40 x 14 x 40 m, a tamaño real (con la rueda se entra dentro) ---
const motesView = { dist: 18, target: [0, 4, 0] };

registerAsset({
  id: 'decor-motes',
  label: 'Decorado · motas (luciérnagas, neón, brasas y hojas)',
  makeOld: (rng, preset) => {
    if (!decorOf(preset).motes) return null;
    const m = oldMotes(rng, preset.sceneTheme.floaters);
    return stage(wrap(m.points), { update: m.update, ...motesView });
  },
  makeNew: (rng, preset) => {
    const style = decorOf(preset).motes;
    if (!style) return null;
    const m = makeMotes({ rng, level: preset.level, style });
    return stage(m.group, { update: m.update, ...motesView });
  },
});

// --- nubes: las 12 a escala 0,1. Al estar más cerca que en el juego, la niebla las tapa menos ---
const cloudsView = { dist: 24, target: [0, 2, 0] };

registerAsset({
  id: 'decor-clouds',
  label: 'Decorado · nubes (a escala, con menos niebla que en el juego)',
  makeOld: (rng, preset) => {
    if (!decorOf(preset).clouds) return null;
    const c = oldClouds(rng, preset.sceneTheme);
    return stage(c.group, { update: c.update, scale: 0.1, ...cloudsView });
  },
  makeNew: (rng, preset) => {
    const style = decorOf(preset).clouds;
    if (!style) return null;
    const c = makeDecorClouds({ rng, level: preset.level, style, sunDir: preset.sceneTheme.sunDir });
    return stage(c.group, { update: c.update, scale: 0.1, ...cloudsView });
  },
});

// ===== Segundo bloque (2026-12-01): volcán de fondo, nieve y halo del hoyo. Visto bueno: en el juego. =====

// --- volcán de fondo: a tamaño real, hundido 3 m como en el juego. La luz es la de hoy, igual en los dos lados ---
const volcanoLight = (preset) => {
  if (!preset.maxLights) return [];
  const light = new THREE.PointLight(0xff5a14, 30, 45, 1.4);
  light.position.y = 14;
  return [light];
};
const volcanoView = (preset) => ({ extra: volcanoLight(preset), dist: 46, target: [0, 5, 0], noPad: true });
const sunk = (group) => ((group.position.y = -3), group);

registerAsset({
  id: 'back-volcano',
  label: 'Volcán de fondo (El Abismo)',
  makeOld: (rng, preset) => {
    if (!decorOf(preset).backVolcano) return null;
    const v = oldBackVolcano();
    return stage(sunk(v.group), { update: v.update, ...volcanoView(preset) });
  },
  makeNew: (rng, preset) => {
    const style = decorOf(preset).backVolcano;
    if (!style) return null;
    const v = makeBackVolcano({ rng, level: preset.level, style });
    return stage(sunk(v.group), { update: v.update, ...volcanoView(preset) });
  },
});

// --- montañas lejanas: lo de hoy (El Templo y El Glaciar) y las propuestas (canyon, sunset, autumn, beachNight).
// La cámara ve el anillo entero desde lejos. Sin fondo hoy, el «antes» va vacío. ---
const mountainView = { dist: 150, target: [0, 12, 0], noPad: true };
const mountainStyle = (preset) => decorOf(preset).mountains ?? null;
registerAsset({
  id: 'distant-mountains',
  label: 'Montañas lejanas (El Templo, El Glaciar, canyon, sunset, autumn, beachNight)',
  makeOld: (rng, preset) => {
    if (!preset.sceneTheme?.mountains) return null;
    return stage(oldDistantMountains(preset.sceneTheme.mountains, rng), mountainView);
  },
  makeNew: (rng, preset) => {
    const style = mountainStyle(preset);
    if (!style) return null;
    return stage(makeMountains({ rng, level: preset.level, style }).group, mountainView);
  },
});

// --- nieve que cae: la caja entera, a tamaño real (con la rueda se entra dentro y se ven los cristales) ---
registerAsset({
  id: 'snowfall',
  label: 'Nieve que cae (Turbo y El Glaciar)',
  makeOld: (rng, preset) => {
    if (!decorOf(preset).snow) return null;
    const m = oldMotes(rng, { color: 0xffffff, count: 600, size: 0.07, speed: -0.6 });
    return stage(wrap(m.points), { update: m.update, ...motesView });
  },
  makeNew: (rng, preset) => {
    const style = decorOf(preset).snow;
    if (!style) return null;
    const m = makeMotes({ rng, level: preset.level, style });
    return stage(m.group, { update: m.update, ...motesView });
  },
});

// --- halo del hoyo: con el cráter de hoy y una bola al lado, para ver si la tapa. Solo se mide el halo ---
const haloView = (preset) => {
  const extra = [cupCrater()];
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
  ball.position.set(0.1, BALL_R + 0.012, -0.32); // detrás del haz, vista de frente
  extra.push(ball);
  if (preset.maxLights) {
    const light = new THREE.PointLight(0xff5a14, 4, 4, 1.5);
    light.position.y = 0.25;
    extra.push(light);
  }
  return { extra, dist: 2.6, target: [0, 0.4, 0] };
};

registerAsset({
  id: 'cup-halo',
  label: 'Halo de luz del hoyo (lava y caldera)',
  makeOld: (rng, preset) => {
    if (!decorOf(preset).cupHalo) return null;
    const h = oldCupHalo();
    h.group.position.y = 0.01;
    return stage(h.group, { update: h.update, ...haloView(preset) });
  },
  makeNew: (rng, preset) => {
    const style = decorOf(preset).cupHalo;
    if (!style) return null;
    const h = makeCupHalo({ level: preset.level, style });
    h.group.position.y = 0.01;
    return stage(h.group, { update: h.update, ...haloView(preset) });
  },
});

// ===== Tercer bloque (2026-12-01): obstáculos y borde del hoyo. Con visto bueno y en el juego. =====

// --- obstáculos: tres setas (radios del juego), un aspa que gira, un bloque que se mueve y una bola de referencia ---
const LAB_BUMPERS = [[-1.5, 0.4], [-0.3, 0.35], [0.75, 0.3]];
const LAB_SPINNER = 2.2;
const LAB_MOVER = { w: 1.2, d: 0.6 };
const labBall = (x, z) => {
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
  ball.position.set(x, BALL_R + 0.006, z);
  return ball;
};
/** Sombra de contacto bajo cada seta: no cambia, va igual en los dos lados y no se mide. */
const contacts = () =>
  LAB_BUMPERS.map(([x, r]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 3.6, r * 3.6), new THREE.MeshBasicMaterial({ map: softDotTexture(), color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.012, 1.1);
    return m;
  });

function obstacleSet(bumper, spinner, mover) {
  const content = new THREE.Group();
  LAB_BUMPERS.forEach(([x, r], i) => {
    const g = bumper(r, i);
    g.position.set(x, 0.006, 1.1);
    content.add(g);
  });
  spinner.position.set(-0.9, 0.006, -0.9);
  mover.position.set(1.7, 0.006, -0.6);
  content.add(spinner, mover);
  return stage(content, {
    update: (t) => {
      spinner.rotation.y = -t * 1.3;
      mover.position.x = 1.7 + Math.sin(t * 1.2) * 0.5;
    },
    extra: [...contacts(), labBall(1.6, 1.2)],
    dist: 6,
    target: [0, 0.2, 0],
  });
}

registerAsset({
  id: 'obstacles',
  label: 'Obstáculos · setas, aspa y bloque (por tema)',
  makeOld: (rng, preset) => {
    const theme = preset.sceneTheme;
    if (!decorOf(preset).obstacles) return null;
    return obstacleSet((r, i) => oldBumper(r, theme, i), oldSpinner(LAB_SPINNER, theme), oldMover(LAB_MOVER.w, LAB_MOVER.d));
  },
  makeNew: (rng, preset) => {
    const style = decorOf(preset).obstacles, { level } = preset;
    if (!style) return null;
    return obstacleSet(
      (r, index) => makeBumper({ r, level, style, index }),
      makeSpinner({ len: LAB_SPINNER, level, style }),
      makeMover({ ...LAB_MOVER, style }),
    );
  },
});

// --- borde del hoyo: con el fondo del hoyo y una bola al lado, que no se miden ---
const rimView = () => {
  const floor = new THREE.Mesh(new THREE.CircleGeometry(CUP_R, 32), new THREE.MeshBasicMaterial({ color: 0x1b1b1b }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.0075;
  return { extra: [floor, labBall(0.55, 0.45)], dist: 2.4, target: [0, 0, 0] };
};

registerAsset({
  id: 'cup-rim',
  label: 'Borde del hoyo (por tema)',
  makeOld: (rng, preset) => {
    if (!decorOf(preset).cupRim) return null;
    const rim = oldCupRim(preset.sceneTheme);
    rim.position.y = 0.006;
    return stage(rim, { update: still, ...rimView() });
  },
  makeNew: (rng, preset) => {
    const style = decorOf(preset).cupRim;
    if (!style) return null;
    const rim = makeCupRim({ level: preset.level, style });
    rim.group.position.y = 0.009;
    return stage(rim.group, { update: rim.update, ...rimView() });
  },
});
