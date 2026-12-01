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
import { makeDecorClouds } from '../../game/render/assets/nubesDecor.js';
import { OLD_LANTERN_COLORS, oldClouds, oldFestoon, oldLanterns, oldMotes, oldStars, oldTorches } from './decorPatch.js';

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
