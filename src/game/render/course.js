import * as THREE from 'three';
import { BALL_R, CUP_R, GRAVITY, LOOP_LANE, LOOP_LANE_HALF, WALL_HALF, inPit, moverPos, tubeTable, wallSegmentsOf, insidePoly as inPoly } from '../physics.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { weldVertices } from './batch.js';
import { dirtMaps, feltMaps, grassMaps, iceTexture, rockFloorMaps, roughTone, slopeShadeTexture, softDotTexture, woodMaps } from './textures.js';
import { grassMixOf } from './assets/grass.js';
import { buildPortal } from './portal.js';
import { groundHeight, hasRelief, tierHeight } from './terrain.js';
import { lavaMaterial, waterMaterial } from './lava.js';
import { makeAsterisk } from './assets/asterisco.js';
import { makeDrip } from './assets/viaSuero.js';
import { attractionStyle, buildTube, buildTunnel, neonGridTexture } from './attractions.js';
import { loopStyleOf, makeLoop } from './assets/loopings.js';
import { BARREL_HALF } from './assets/tonel.js';
import { makeWindmill, millStyleOf } from './assets/molinos.js';
import { getQuality, quality } from './quality.js';
import { createPuddles } from './cyberpunkPuddles.js';
import { THEMES } from '../themes.js';
import { WALL_BODY_H_NEW } from './assets/wallsCommon.js';
import { makeStoneWall } from './assets/stoneWall.js';
import { makeFenceWall } from './assets/fenceWall.js';
import { makeVolcanicWall } from './assets/volcanicWall.js';
import { fixedNeonColor, makeAsciiNeonWall } from './assets/neonWalls.js';
import { makeIcePlates } from './assets/placaHielo.js';
import { makeIceWall } from './assets/iceWalls.js';
import { makeStadiumWall } from './assets/stadiumWalls.js';
import { makeCasinoWall } from './assets/casinoWalls.js';
import { makeSpaceWall } from './assets/spaceWalls.js';
import { arcadeGlowGeometry, arcadeRuns, arcadeWallStyleOf, createArcadeShared, makeArcadeWall, mergeArcadeGlow } from './assets/arcadeWalls.js';
import { makeRuneWall, mergeRuneWalls, runeRuns, runeWallMaterial, runeWallStyleOf } from './assets/runeWalls.js';
import { makeMossTufts } from './assets/matasMusgo.js';
import { archOf, buildArchPortal } from './assets/portalArco.js';
import { buildMirrorPortal } from './assets/portalEspejo.js';
import { makeCupSouls } from './assets/almasHoyo.js';
import { makeCupPulse } from './assets/pulsoHoyo.js';
import { makeCupSwirl } from './assets/espiralHoyo.js';
import { cornerFit, makeWallCorner } from './assets/wallCorners.js';
import { makeCupHalo } from './assets/haloHoyo.js';
import { makeCupRim } from './assets/bordeHoyo.js';
import { makeCupGlyphs } from './assets/arenaJeroglificos.js';
import { makeRamp, rampStyleOf } from './assets/rampas.js';
import { BOOST_LIFT, RACE_BOOST_LIFT, boostStyleOf, makeBoost } from './assets/aceleradores.js';
import { makePit, pitEdges, pitStyleOf } from './assets/huecos.js';
import { asMoss, bunkerStyleOf, makeBunker } from './assets/bunkeres.js';
import { bumperTop, makeBumper, makeMover, makeMoverTrack, makeSpinner, moverTop, SPINNER_TOP } from './assets/obstaculos.js';
import { treeLevel } from './assets/treeKit.js';
import { flagWaveOffset, flagWindSpec } from './hubSceneRules.js';
import { reducedMotion } from './skins/fxRules.js';
import { attachCourseModel, hideLayers } from './courseModel.js';
import { vestirCiudad } from './assets/ciudadArcade.js';
import { darVidaMansion } from './assets/vidaMansion.js';
import { darVidaBarco, makeStrikeTentacle } from './assets/kraken.js';
import { makeMuleta } from './assets/ventasPiezas.js';
import { darVidaVentas } from './assets/ventasAire.js';
import { balanceo, darVidaFortaleza, pendulos } from './assets/fortaleza.js';
import { darVidaOperacion } from './assets/vidaOperacion.js';
import { blockHides, darVidaTumba } from './assets/vidaTumba.js';
import { makePortcullis } from './assets/rastrillo.js';
import { clearOfQuicksand, makeQuicksand } from './assets/arenasMovedizas.js';
import { isCobra, makeCobraPortal } from './assets/portalCobra.js';
import { buildCagePortal } from './assets/portalJaula.js';
import { useLightPcf } from './lightPcf.js';
import { DECK_LAYER, deckAt, decksOf, indoorAt, tagLayer } from './courseModelRules.js';

/**
 * Familia del muro de pista de cada tema (Paso M). Copia de WALL_FAMILY del laboratorio
 * (src/lab/assets/examples.js, «wall-new»), con el visto bueno del usuario. Un tema que no esté aquí
 * sigue con el muro de hoy (madera redondeada y remate).
 */
export const WALL_FAMILY = Object.freeze({
  meadowDay: 'stone', meadow: 'stone', jungle: 'stone', sunset: 'stone', canyon: 'stone', night: 'stone', gardenNight: 'stone',
  beach: 'fence-beach', beachNight: 'fence-beach', autumn: 'fence-autumn',
  caldera: 'volcanic', volcano: 'volcanic',
  neon: 'arcade', // metal con tubo de neón encima (arcadeWalls.js)
  cyber2078: 'neon',
  snow: 'ice', glacier: 'ice',
  heaven: 'stone', skyIsles: 'stone', granCanon: 'stone',
  stadium: 'stadium',
  casino: 'casino',
  // La Estación Orbital: mamparos de casco con franja de aviso y tira LED (spaceWalls.js)
  space: 'space',
  galaxia: 'space', // solo si el modelo, que trae las barandillas, no carga
  runas: 'stone', // con su propia sillería (decor.walls.kind 'rune', runeWalls.js)
  ventas: 'fence-autumn', // madera, solo si no carga el modelo, que trae la barrera
  mansion: 'stone', // la misma sillería, más oscura y con una pletina de latón (decor.walls.inlay)
  barco: 'fence-autumn', // solo si el modelo, que trae los bordillos, no carga
  fortaleza: 'stone', // igual: con el modelo, los muros son suyos
  operacion: 'space', // solo si el modelo, que trae los bordes de acero, no carga
  tumba: 'stone', // igual: sillares de arenisca, solo si no carga el modelo
});

// constructor de cada familia: (largo, tema, índice del segmento, calidad) -> Group con userData.wall.
// Neón e hielo: semilla = índice del segmento (determinista, sin el rng del hoyo). Color del neón: fijo en cyber2078
// (azul; fixedNeonColor, el módulo ignora colorIndex).
const WALL_MAKERS = {
  // las ruinas rúnicas son piedra con otro despiece: `sweep` trae la tira y el relieve; `ends`, los ingletes de los sillares
  stone: (len, theme, i, level, { ends, sweep } = {}) => (runeWallStyleOf(theme) ? makeRuneWall(len, theme, { level, ...sweep }) : makeStoneWall(len, theme, { index: i, ends })),
  'fence-beach': (len, theme) => makeFenceWall(len, theme, { variant: 'beach' }),
  'fence-autumn': (len, theme) => makeFenceWall(len, theme, { variant: 'autumn' }),
  volcanic: (len, theme) => makeVolcanicWall(len, theme),
  neon: (len, theme, i, level) => makeAsciiNeonWall(len, theme, { level, colorIndex: i, seed: i }),
  // muros de recreativa: `sweep` trae la cadena, el relieve y lo que comparten todos (color y golpes)
  arcade: (len, theme, i, level, { sweep } = {}) => makeArcadeWall(len, theme, { level, ...sweep }),
  ice: (len, theme, i, level) => makeIceWall(len, theme, { level, seed: i }),
  // vallas LED de estadio: semilla = índice del segmento (solo desplaza el texto)
  stadium: (len, theme, i, level) => makeStadiumWall(len, theme, { level, seed: i }),
  // barandillas de mesa de casino: semilla = índice del segmento (solo mueve las vetas y el acolchado)
  casino: (len, theme, i, level) => makeCasinoWall(len, theme, { level, seed: i }),
  // mamparos de casco de estación espacial: semilla = índice del segmento (solo desplaza las juntas)
  space: (len, theme, i, level) => makeSpaceWall(len, theme, { level, seed: i }),
};

/** Familia del muro nuevo del tema (por identidad en THEMES, como el laboratorio) o null. */
export function wallFamilyOf(theme) {
  const key = Object.keys(THEMES).find((k) => THEMES[k] === theme);
  return (key && WALL_FAMILY[key]) || null;
}

const WALL_H = 0.32;
const PLATFORM_DEPTH = 2.4;
// pistas a ras de suelo (course.grounded): paredes y postes se hunden un poco en la tierra
const GROUND_SINK = 0.05;
// antegreen: [desplazamiento hacia fuera, altura, opacidad] de cada anillo
const COLLAR_RINGS = [[0, -0.012, 1], [0.7, -0.016, 1], [1.0, -0.021, 0.6], [1.25, -0.026, 0.2], [1.45, -0.03, 0]];
// Banderín de todos los hoyos: misma tela y logo que el del hub (public/hub), a escala del palo de 1.7 m.
const FLAG_W = 0.62;
const FLAG_H = 0.38;
let flagTextures = null; // una sola carga para todas las pistas; las texturas son compartidas (no se liberan con la escena)
let flagLoaded = null; // las mismas, ya cargadas: la pista las pone al construirse (fotos de Mapas, que no esperan)

/** Texturas del banderín (cara y trasera), o null si no cargan. Sin `document` (node) tampoco rompe. */
export function loadFlagTextures() {
  if (!flagTextures) {
    flagTextures = new Promise((ok) => {
      const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
      const loader = new THREE.TextureLoader();
      // una sola cara que falle deja la tela roja lisa: no se mezclan caras de distinto banderín
      const load = (file) => new Promise((done, fail) => {
        const t = loader.load(`${base}hub/${file}`, () => done(t), undefined, fail);
        t.colorSpace = THREE.SRGBColorSpace;
        t.userData.gcbShared = true;
      });
      Promise.all([load('banderin.webp'), load('banderin-back.webp')])
        .then(([front, back]) => ok((flagLoaded = { front, back })))
        .catch(() => ok(null));
    });
  }
  return flagTextures;
}

/** Construye la pista: plataforma de césped, hoyo real, paredes de madera, obstáculos y bandera. */
export function buildCourse(scene, course, theme) {
  const [hx, hz] = course.cup;
  // modo carrera (course.race): sin hoyo ni banderín (se acaba en la meta), y sin la diana del desempate
  const cupless = !!course.race;
  const relief = hasRelief(course);
  // sin cuestas solo suben las zonas elevadas (tiers), que son llanas
  const lift = relief ? (x, z) => groundHeight(course, x, z) : course.tiers ? (x, z) => tierHeight(course, x, z) : () => 0;
  const hc = lift(hx, hz);
  const style = attractionStyle(theme);
  // ficha del decorado (themeDecor.js); un tema suelto sin ficha usa la de la pradera
  const decor = theme.decor ?? THEMES.meadow.decor;
  const neon = theme.neon;
  const neonColor = (i) => neon[i % neon.length];
  // remates de muro: neon y cyber2078 de un solo color (el de su paleta); los demás, por segmento
  const wallNeonColor = (i) => fixedNeonColor(theme) ?? neonColor(i);

  // capa 'floor': plataforma, zonas elevadas, antegreen y césped con relieve
  let mark = scene.children.length;
  // plataforma con el agujero del hoyo recortado
  const shape = new THREE.Shape(course.outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  if (!cupless) {
    const hole = new THREE.Path();
    hole.absarc(hx, -hz, CUP_R, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  // la lava va en canales recortados en la plataforma
  for (const l of course.lava ?? []) shape.holes.push(new THREE.Path(l.poly.map(([x, z]) => new THREE.Vector2(x, -z))));
  // agujeros sin fondo: se dejan unos centímetros bajo las paredes para que el
  // recorte no toque el contorno (la malla no lo admitiría)
  // los huecos `hidden` son solo de la física y los `open` dan al vacío del decorado (cualquier forma): ninguno lleva pozo
  const shownPits = (course.pits ?? []).filter((p) => !p.hidden);
  // arenas movedizas (theme.decor.quicksand): su embudo rellena el recorte exacto del foso, sin pozo
  const quicksands = decor.quicksand ? shownPits.filter((p) => p.kind === 'quicksand') : [];
  const shutPits = shownPits.filter((p) => !p.open && !quicksands.includes(p));
  const pitRects = shutPits.map((p) => pitRect(course, p));
  for (const p of course.pits ?? []) if (p.open || quicksands.includes(p)) shape.holes.push(new THREE.Path(p.poly.map(([x, z]) => new THREE.Vector2(x, -z))));
  for (const r of pitRects) shape.holes.push(new THREE.Path([[r.x0, r.z0], [r.x0, r.z1], [r.x1, r.z1], [r.x1, r.z0]].map(([x, z]) => new THREE.Vector2(x, -z))));
  // a ras del terreno el green es una lámina (sin losa ni laterales de tierra)
  const grounded = !!course.grounded;
  const sink = grounded ? GROUND_SINK : 0;
  const geo = grounded ? new THREE.ShapeGeometry(shape, 32) : new THREE.ExtrudeGeometry(shape, { depth: PLATFORM_DEPTH, bevelEnabled: false, curveSegments: 32 });
  geo.rotateX(-Math.PI / 2);
  if (!grounded) geo.translate(0, -PLATFORM_DEPTH, 0);
  // paño de casino (GRASS_MIXES.casino.felt): fieltro en lugar de césped, sin franjas de corte
  // theme.felt: fieltro propio del tema, sobre tierra y no sobre la caoba de la mesa
  const felt = theme.felt ?? (!neon && !theme.rockFloor ? grassMixOf(theme)?.felt : null);
  const grassM = neon ? { map: neonGridTexture(theme.grass, theme.floorGrid?.line ?? '#' + new THREE.Color(neon[0]).getHexString(), theme.floorGrid) } : theme.rockFloor ? rockFloorMaps(theme.grass) : felt ? feltMaps(felt) : grassMaps(theme.grass);
  const grass = grassM.map;
  grass.repeat.set(felt ? 1 : 0.5, felt ? 1 : 0.5);
  const grassMat = neon
    ? new THREE.MeshStandardMaterial({ map: grass, emissiveMap: grass, emissive: 0xffffff, emissiveIntensity: 0.22, roughness: 0.6, metalness: 0.2 })
    : felt
      ? feltMaterial(grassM, felt, course.outline)
      : new THREE.MeshStandardMaterial({ map: grass, normalMap: grassM.normalMap, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.92 });
  // hoyo 15: charcos estáticos sobre el césped (solo visual, una malla; sin charcos en calidad baja)
  if (theme.cyberCity) createPuddles(scene, course, lift, quality().puddles);
  let platformMat = grassMat;
  if (!grounded) {
    // lateral de la maqueta: corte de terreno con capas de tierra y roca
    // casino: el canto de la mesa es caoba lacada (no un corte de terreno)
    if (felt && !theme.felt) {
      const woodM = woodMaps();
      woodM.map.repeat.set(1 / 1.5, 1);
      platformMat = [grassMat, new THREE.MeshStandardMaterial({ ...woodM, color: 0x6a3020, roughness: 0.4 })];
    } else {
      const dirtM = dirtMaps(!!neon, !!theme.rockFloor);
      dirtM.map.repeat.set(0.5, 1 / PLATFORM_DEPTH);
      platformMat = [grassMat, new THREE.MeshStandardMaterial({ ...dirtM, roughness: 1 })];
    }
  }
  // con modelo glTF el césped (capa 'floor') y los laterales (capa 'banks': borde de la maqueta y orillas de los
  // canales de agua) van en dos mallas, para que el modelo pueda sustituir solo el césped
  const split = !!course.model && Array.isArray(platformMat);
  const platform = new THREE.Mesh(geo, split ? [grassMat, hiddenMat()] : platformMat);
  platform.receiveShadow = true;
  scene.add(platform);
  if (split) {
    const banks = new THREE.Mesh(geo, [hiddenMat(), platformMat[1]]);
    banks.receiveShadow = true;
    banks.userData.gcbLayer = 'banks';
    scene.add(banks);
  }
  // zonas elevadas: su propia plataforma, un bloque de roca que baja hasta el suelo
  for (const t of course.tiers ?? []) {
    const depth = t.h + 9;
    const tg = new THREE.ExtrudeGeometry(new THREE.Shape(t.poly.map(([x, z]) => new THREE.Vector2(x, -z))), { depth, bevelEnabled: false });
    tg.rotateX(-Math.PI / 2);
    tg.translate(0, t.h - depth, 0);
    const sideM = dirtMaps(!!neon, !!theme.rockFloor);
    sideM.map.repeat.set(0.5, 1 / PLATFORM_DEPTH);
    const sideMat = new THREE.MeshStandardMaterial({ ...sideM, roughness: 1 });
    const tier = new THREE.Mesh(tg, [grassMat, split ? hiddenMat() : sideMat]);
    tier.receiveShadow = tier.castShadow = true;
    scene.add(tier);
    if (split) {
      const side = new THREE.Mesh(tg, [hiddenMat(), sideMat]);
      side.receiveShadow = side.castShadow = true;
      side.userData.gcbLayer = 'banks';
      scene.add(side);
    }
  }
  if (grounded && !neon) scene.add(collarMesh(course, theme));
  if (relief) {
    // el césped de verdad es una malla con relieve; la plataforma queda debajo
    // un embudo (montículo hundido, accel < 0) baja del suelo: la plataforma va por debajo de su fondo o lo tapa
    const dip = Math.min(0, ...(course.mounds ?? []).map((m) => m.accel / GRAVITY));
    geo.translate(0, -0.03 + dip, 0);
    scene.add(reliefSurface(course, grassMat));
  }
  tagLayer(scene, mark, 'floor');

  // interior del hoyo
  const cupInside = new THREE.Mesh(
    new THREE.CylinderGeometry(CUP_R, CUP_R, 0.4, 32, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xe8e8e8, side: THREE.BackSide, roughness: 0.6 }),
  );
  cupInside.position.set(hx, hc - 0.2, hz);
  const cupBottom = new THREE.Mesh(new THREE.CircleGeometry(CUP_R, 32), new THREE.MeshBasicMaterial({ color: 0x1b1b1b }));
  cupBottom.rotation.x = -Math.PI / 2;
  cupBottom.position.set(hx, hc - 0.38, hz);
  if (decor.cupRim.plain) for (const o of [cupInside, cupBottom]) o.material.color.setHex(0x0b0e11); // sin aro, el hueco oscuro es lo que lo enseña
  // aro y dibujo del tema alrededor del hoyo (assets/bordeHoyo.js). Hoyo 15: a 6 mm (no 3) para separarse de la lámina
  // del green en lejanía (ver cyberpunk2078). Se pinta antes que la sombra y el brillo de la bola
  const cupRim = cupless ? null : makeCupRim({ level: getQuality(), style: decor.cupRim });
  if (cupRim) {
    cupRim.group.position.set(hx, hc + (theme.cyberCity ? 0.006 : 0.003), hz);
    cupRim.group.traverse((o) => (o.renderOrder = -1));
    scene.add(cupInside, cupBottom);
    if (!decor.cupRim.plain) scene.add(cupRim.group); // `plain`: el suelo llega hasta el filo del hoyo, sin aro ni dibujo
  }
  // espiral de luz del tema (assets/espiralHoyo.js) almas que se traga el hoyo (assets/almasHoyo.js) o latido que sale de él (assets/pulsoHoyo.js): siguen, como el
  // dibujo del aro, el embudo que haya en el hoyo
  const cupFx = decor.cupSwirl ?? decor.cupSouls ?? decor.cupGlyphs ?? decor.cupPulse;
  const cupSwirl = cupFx && !cupless
    ? (decor.cupSwirl ? makeCupSwirl : decor.cupSouls ? makeCupSouls : decor.cupGlyphs ? makeCupGlyphs : makeCupPulse)({ level: getQuality(), style: cupFx, drape: (x, z) => lift(hx + x, hz + z) - hc, still: reducedMotion() })
    : null;
  if (cupSwirl) {
    cupSwirl.group.position.set(hx, hc, hz);
    scene.add(cupSwirl.group);
  }
  if (cupRim && decor.cupSwirl) {
    const p = cupRim.group.children[0].geometry.attributes.position;
    for (let k = 0; k < p.count; k++) p.setY(k, lift(hx + p.getX(k), hz + p.getZ(k)) - hc);
  }
  // volcán: el hoyo es un cráter con lava brillante dentro, luz y halo
  const lavaCup = theme.lava && !cupless ? lavaCrater(scene, hx, hz, cupInside, cupBottom, theme.decor?.cupHalo) : null;
  if (lavaCup) lavaCup.group.position.y = hc;
  else if (relief && !cupless) scene.add(Object.assign(cupCollar(hx, hz, hc, grassMat), { userData: { gcbLayer: 'floor' } }));

  // ríos y charcos de lava que corren por los canales
  // en un terreno a niveles (course.levels) el agua va a la altura de su terraza, con su orilla de tierra
  const lavaMats = (course.lava ?? []).map((l) => buildLava(scene, l, course.levels ? waterLevelOf(l, lift) : 0, course.levels ? platformMat : null));
  // un hueco puede quitar el remate de un lado (edges: { x0: false }): el que da a un borde de la pista que no es el del
  // recuadro (puentes sin barandilla)
  const pits = pitRects.map((r, i) => makePit(r, { level: getQuality(), style: pitStyleOf(theme) ?? pitStyleOf(THEMES.volcano), depth: PLATFORM_DEPTH - 0.2, edges: { ...pitEdges(course.outline, r), ...shutPits[i].edges } }));
  pits.forEach((p) => { p.group.userData.gcbLayer = 'pits'; scene.add(p.group); }); // un modelo con su propio hueco lo oculta (hide: 'pits')
  // los remolinos no llevan capa: el modelo deja su hueco y siempre los pone el motor
  const sandPits = new Map(); // pit de course.pits -> su remolino
  quicksands.forEach((p, i) => {
    const qs = makeQuicksand(p, { level: getQuality(), style: decor.quicksand, still: reducedMotion(), seed: i });
    qs.group.position.set(p.x, lift(p.x, p.z), p.z);
    scene.add(qs.group);
    pits.push(qs);
    sandPits.set(p, qs);
  });

  // arena: un montoncito con volumen que se deshace en granos sobre el césped,
  // sin borde dibujado. La zona de juego (física) es el rectángulo; el fundido
  // queda repartido a ambos lados de su borde
  // la arena va a 2 mm del green: en el hoyo 15 a 6 mm, para no parpadear con el césped a distancia
  const bunkers = course.sand.map((s, i) => { const bk = makeBunker(s, { level: getQuality(), style: decor.bunker ?? bunkerStyleOf(theme), seed: i }); if (theme.sandMoss) asMoss(bk.mesh.material); clearOfQuicksand(bk.mesh.material, quicksands); bk.mesh.position.set(s.x, lift(s.x, s.z) + (theme.cyberCity ? 0.006 : 0.002), s.z); bk.mesh.userData.gcbLayer = 'sand'; scene.add(bk.mesh); return bk; });
  const tufts = theme.sandMoss && course.sand.length ? makeMossTufts(course.sand, { level: getQuality(), lift, color: 0x55783a, tip: 0x86a856 }) : null;
  if (tufts) scene.add(tufts.group);

  // hielo: placas azules lisas que brillan con el sol; el agua que cae dentro
  // queda recortada para que se vea debajo
  if (course.ice?.length) {
    const iceMap = iceTexture();
    iceMap.repeat.set(0.35, 0.35);
    const own = decor.ice ? makeIcePlates(course.ice, decor.ice, iceMap, lift) : null; // hielo del tema, con su borde
    if (own) scene.add(...own);
    const iceMat = new THREE.MeshStandardMaterial({ map: iceMap, roughness: 0.08, metalness: 0.1, envMapIntensity: 1.4, transparent: true, opacity: 0.94 });
    for (const r of own ? [] : course.ice) {
      const x0 = r.x - r.w / 2, x1 = r.x + r.w / 2, z0 = r.z - r.d / 2, z1 = r.z + r.d / 2;
      const plate = new THREE.Shape([[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => new THREE.Vector2(x, -z)));
      for (const l of course.lava ?? []) {
        if (l.poly.every(([x, z]) => x > x0 && x < x1 && z > z0 && z < z1)) plate.holes.push(new THREE.Path(l.poly.map(([x, z]) => new THREE.Vector2(x, -z))));
      }
      const geo = new THREE.ShapeGeometry(plate, 16);
      // UV en metros, como el césped
      const pos = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i), pos.getY(i));
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, iceMat);
      m.position.y = lift(r.x, r.z) + 0.003;
      m.receiveShadow = true;
      m.renderOrder = 1;
      scene.add(m);
    }
  }

  // paredes de madera (en neón: oscuras con una línea de luz arriba)
  const night = !!theme.rim && theme.sunIntensity < 2;
  mark = scene.children.length; // capa 'walls': muros, franja de sombra y esquinas
  let segIndex = 0;
  const wood = woodMaps();
  const rockWall = theme.rockFloor ? rockFloorMaps(theme.grass) : null;
  const walls = [];
  const aoStrips = [];
  // a ras de suelo, normal hacia fuera de cada lado del contorno (para la sombra exterior)
  const outward = grounded ? outwardNormals(course.outline) : [];
  // Paso M: muro nuevo por familia del tema (la calidad, como el resto del decorado, sale de quality().lod)
  // muros (y sus esquinas) del tema del hoyo, o los de otro tema si el mapa lo pide: el Templo de la Selva usa las vallas de playa
  const wallTheme = course.wallTheme ? THEMES[course.wallTheme] : theme;
  const wallFamily = wallFamilyOf(wallTheme);
  const wallLevel = treeLevel(quality().lod);
  // puentes del modelo (course.model.decks): sus muros se dibujan solo si el modelo falla; con él, las barandillas son suyas
  const decks = decksOf(course);
  const indoor = indoorAt(course); // interior del modelo: igual, con él las paredes son suyas
  // con un modelo que flota sobre el vacío el muro sube entero con el suelo (si no, baja como contención hasta y = 0)
  const raise = decks.length > 0;
  // sillares con albardilla (theme.decor.walls 'ashlar'): en las curvas los tramos se cortan a inglete y no llevan pilar
  const wallSegs = wallSegmentsOf(course);
  const wallMid = ([[ax, az], [bx, bz]]) => [(ax + bx) / 2, (az + bz) / 2];
  // el inglete solo casa con un vecino que se vaya a ver igual que él: ni en un vacío ni con uno sobre puente y otro no
  const wallSpot = (seg) => (course.openEdges && inPit({ pits: shownPits }, ...wallMid(seg)) ? 'void' : deckAt(decks, ...wallMid(seg)) ? 'deck' : 'solid');
  const miters = wallTheme?.decor?.walls?.kind === 'ashlar' ? wallMiters(wallSegs, wallSegs.map(wallSpot)) : null;
  // ruinas rúnicas: el despiece sigue por la tira de muros y las curvas se juntan a inglete (runeWalls.js)
  const runeStyle = wallFamily === 'stone' ? runeWallStyleOf(wallTheme) : null;
  const runeSmooth = runeStyle && course.roundWalls ? smoothJoints(wallSegmentsOf(course)) : null;
  // muros de recreativa: una tira barrida por cada cadena de tramos; comparten reloj, golpes y material (arcadeWalls.js)
  const arcadeStyle = wallFamily === 'arcade' ? arcadeWallStyleOf(wallTheme) : null;
  const arcadeShared = arcadeStyle ? createArcadeShared(arcadeStyle, wallLevel) : null;
  // solo se juntan los vecinos que se ven igual y arrancan a la misma altura
  const arcade = arcadeStyle ? arcadeRuns(wallSegs, wallSegs.map((seg) => (wallSpot(seg) === 'void' ? null : `${wallSpot(seg)}|${relief ? 0 : lift(...wallMid(seg))}`))) : null;
  const runs = arcade?.runs ?? (runeStyle ? runeRuns(wallSegmentsOf(course), (k) => !!runeSmooth?.has(k)) : null);
  wallSegmentsOf(course).forEach(([[ax, az], [bx, bz]], i) => {
    // course.openEdges: el muro que cae dentro de un foso no se dibuja (tramo sin barandilla; la física no cambia)
    if (course.openEdges && inPit({ pits: shownPits }, (ax + bx) / 2, (az + bz) / 2)) return;
    const onDeck = deckAt(decks, (ax + bx) / 2, (az + bz) / 2) || indoor?.((ax + bx) / 2, (az + bz) / 2);
    const len = Math.hypot(bx - ax, bz - az) + WALL_HALF * 2;
    const segs = relief ? Math.max(1, Math.ceil(len / 0.2)) : 1;
    // sombra de contacto: una franja oscura y difuminada al pie de la pared
    const out = outward[i];
    const ao = new THREE.PlaneGeometry(len, WALL_HALF * 2 + 0.5, relief ? segs : 1, out ? 2 : 1);
    ao.rotateX(-Math.PI / 2);
    ao.rotateY(-Math.atan2(bz - az, bx - ax));
    // sin relieve la pared va entera a la altura de su zona (las de las zonas elevadas arriba)
    const base = relief ? 0 : lift((ax + bx) / 2, (az + bz) / 2);
    ao.translate((ax + bx) / 2, 0.006 + base, (az + bz) / 2);
    const p = ao.attributes.position;
    for (let k = 0; k < p.count; k++) {
      let y = p.getY(k) + (relief ? lift(p.getX(k), p.getZ(k)) : 0);
      // por fuera la franja baja hasta el antegreen para que la pared asiente también ahí
      if (out && (p.getX(k) - (ax + bx) / 2) * out[0] + (p.getZ(k) - (az + bz) / 2) * out[1] > 0.01) y += COLLAR_RINGS[0][1] - 0.003;
      p.setY(k, y);
    }
    if (!onDeck) aoStrips.push(ao);
    if (wallFamily) {
      walls.push(familyWall(scene, wallFamily, wallTheme, i, wallLevel, { a: [ax, az], b: [bx, bz], len, base, sink, relief, lift, raise, ends: miters?.[i], run: runs?.[i], shared: arcadeShared }));
      if (onDeck) walls.at(-1).group.userData.gcbLayer = DECK_LAYER;
      return;
    }
    // materiales propios para poder transparentar la pared que tapa la bola
    // glowWalls (pradera de día): cuerpo verde y remate que brilla esmeralda a la
    // izquierda y cian a la derecha, con los colores de theme.rim
    const glowColor = theme.glowWalls && !neon && theme.rim ? theme.rim[(ax + bx) / 2 <= 0 ? 0 : 1] : null;
    const wallMat = neon
      ? new THREE.MeshStandardMaterial({ color: 0x0d0c1c, roughness: 0.4, metalness: 0.5, transparent: true })
      : glowColor !== null
      ? new THREE.MeshStandardMaterial({ normalMap: wood.normalMap, color: 0x23724f, roughness: 0.6, transparent: true })
      : theme.iceWalls
      ? new THREE.MeshStandardMaterial({ normalMap: wood.normalMap, color: 0x8fcbe8, roughness: 0.15, metalness: 0.1, transparent: true })
      : theme.rockFloor
        ? new THREE.MeshStandardMaterial({ ...rockWall, color: 0x8a7470, roughness: 0.95, transparent: true })
        : theme.stoneWalls
          ? new THREE.MeshStandardMaterial({ normalMap: wood.normalMap, color: 0xd99a4e, roughness: 0.9, transparent: true })
          : new THREE.MeshStandardMaterial({ ...wood, roughness: 0.75, transparent: true });
    const capMat = neon
      ? new THREE.MeshStandardMaterial({ color: wallNeonColor(i), emissive: wallNeonColor(i), emissiveIntensity: 0.35, roughness: 0.3, transparent: true })
      : glowColor !== null
      ? new THREE.MeshStandardMaterial({ color: new THREE.Color(glowColor).multiplyScalar(0.12), emissive: glowColor, emissiveIntensity: 0.85, roughness: 0.3, transparent: true })
      : theme.stoneWalls
        ? new THREE.MeshStandardMaterial({ color: 0xf0bb6e, roughness: 0.85, transparent: true })
        : theme.iceWalls
          ? new THREE.MeshStandardMaterial({ color: 0xfafdff, roughness: 0.9, transparent: true }) // remate de nieve
          : new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.75, envMapIntensity: 0.4, transparent: true });
    // de noche el remate de las paredes es una tira de luz del color del contraluz
    const baseEmissive = capMat.emissiveIntensity || 0;
    walls.push({ a: [ax, az], b: [bx, bz], mats: [wallMat, capMat], opacity: 1, baseEmissive, h: WALL_H });
    // sin relieve las paredes llevan los cantos redondeados (con relieve hace
    // falta una caja troceada a lo largo para seguir el césped)
    // a ras de suelo la base queda enterrada: el bordillo asienta sin dejar rendija
    const bodyGeo = relief ? new THREE.BoxGeometry(len, WALL_H + sink, WALL_HALF * 2, segs) : new RoundedBoxGeometry(len, WALL_H + sink, WALL_HALF * 2, 2, 0.03);
    scaleUV(bodyGeo, len / 1.5, 1);
    bodyGeo.translate(0, (WALL_H - sink) / 2, 0);
    // hoyo 15: cada remate de color sube 1,5 mm más que el anterior (el orden de la lista), así en las
    // esquinas y empalmes no compiten dos caras a la misma altura (parpadeo y solape). Su base no se mueve.
    const capTop = theme.cyberCity && !relief ? 0.0015 * i : 0;
    const capGeo = relief ? new THREE.BoxGeometry(len + 0.02, 0.05, WALL_HALF * 2 + 0.04, segs) : new RoundedBoxGeometry(len + 0.02, 0.06 + capTop, WALL_HALF * 2 + 0.04, 2, 0.025);
    capGeo.translate(0, relief ? WALL_H + 0.02 : WALL_H - 0.01 + (0.06 + capTop) / 2, 0);
    // se colocan en el mundo y siguen el relieve a lo largo de la pared: la base
    // se queda abajo (muro de contención) y la parte de arriba sube con el césped
    const rot = -Math.atan2(bz - az, bx - ax);
    const cx = (ax + bx) / 2, cz = (az + bz) / 2;
    const ux = Math.cos(-rot), uz = Math.sin(-rot);
    for (const [g, all] of [[bodyGeo, false], [capGeo, true]]) {
      g.rotateY(rot);
      g.translate(cx, 0, cz);
      if (!relief) {
        if (base) g.translate(0, base, 0);
        continue;
      }
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) {
        if (!all && p.getY(k) < 0.01) continue;
        // altura en la línea central de la pared, igual en sus dos caras
        const along = (p.getX(k) - cx) * ux + (p.getZ(k) - cz) * uz;
        p.setY(k, p.getY(k) + lift(cx + ux * along, cz + uz * along));
      }
      g.computeVertexNormals();
    }
    const body = new THREE.Mesh(bodyGeo, wallMat);
    const cap = new THREE.Mesh(capGeo, capMat);
    body.castShadow = body.receiveShadow = cap.castShadow = true;
    scene.add(body, cap);
  });
  if (aoStrips.length && !neon) {
    const aoMesh = new THREE.Mesh(mergeGeometries(aoStrips), new THREE.MeshBasicMaterial({ map: aoStripTexture(), color: 0x000000, transparent: true, opacity: night ? 0.5 : 0.32, depthWrite: false }));
    aoMesh.renderOrder = 1;
    scene.add(aoMesh);
  }

  // esquinas por familia (sin pivote, sin corona): cada extremo de muro lleva la esquina de su familia, de la anchura
  // del muro y 0,5 m de alto. Las vallas de playa y otoño no llevan esquina. Solo visual: la física sigue con los
  // segmentos y su radio de choque de siempre.
  const corners = new Map();
  for (const [a, b] of wallSegmentsOf(course)) {
    const dir = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (const p of [a, b]) corners.set(p.join(','), [...(corners.get(p.join(',')) ?? []), dir]);
  }
  // muros redondos (course.roundWalls): sin esquina en los empalmes de una curva (dos tramos que giran poco)
  // (en los de recreativa, donde la tira sigue: curvas e ingletes, sin que el hoyo tenga que pedirlo)
  const smooth = arcade?.joined ?? (course.roundWalls || miters ? smoothJoints(wallSegmentsOf(course)) : null);
  let cornerIndex = 0;
  const sweptCorners = []; // postes que se unen en una malla (ruinas y recreativa)
  for (const [k, dirs] of corners) {
    if (smooth?.has(k)) continue;
    const [x, z] = k.split(',').map(Number);
    if (course.openEdges && inPit({ pits: shownPits }, x, z)) continue;
    const h = lift(x, z);
    const corner = makeWallCorner(wallTheme, { level: wallLevel, colorIndex: cornerIndex, seed: cornerIndex });
    cornerIndex++;
    // la base queda al mismo nivel que la pared (con su mismo hundimiento) y la esquina sube 0,5 m
    corner.position.set(x, h - sink, z);
    // islas de contorno irregular: el pilar se gira y se ensancha lo justo para que no asomen las puntas de los muros
    if (raise || arcadeStyle) {
      const fit = cornerFit(dirs);
      corner.rotation.y = -fit.angle;
      corner.scale.set(fit.scale * 1.04, 1, fit.scale * 1.04);
    }
    scene.add(corner);
    if (indoor?.(x, z)) corner.userData.gcbLayer = DECK_LAYER;
    else if (runs) sweptCorners.push(corner);
  }
  // ruinas rúnicas y recreativa: tramos y esquinas en dos mallas (los de los puentes aparte: el modelo los sustituye)
  let runeMesh = null;
  if (runs) {
    runeMesh = mergeRuneWalls(walls.filter((w) => w.group && w.group.userData.gcbLayer !== DECK_LAYER), sweptCorners, arcadeShared?.material ?? runeWallMaterial(runeStyle, wallLevel), arcadeStyle ? 'arcade-walls' : 'rune-walls');
    for (const c of sweptCorners) {
      c.removeFromParent();
      c.traverse((o) => o.isMesh && o.geometry.dispose());
    }
    // resplandor de los tubos y su luz en el suelo: solo donde hay suelo a la misma altura (ni al vacío ni bajo un escalón)
    if (arcadeStyle && wallLevel !== 'low') {
      const outline = course.outline;
      const items = walls.filter((w) => w.group && w.group.userData.gcbLayer !== DECK_LAYER).map((entry) => {
        const { cx, cz, ux, uz, len, group } = entry, base = group.position.y;
        const world = (x, z) => [cx + ux * x - uz * z, cz + uz * x + ux * z];
        const lit = (z) => {
          const p = world(0, z), h = lift(...p);
          return insidePoly(...p, outline) && !inPit({ pits: shownPits }, ...p) && Math.abs(h - lift(cx, cz)) < 0.15;
        };
        group.updateWorldMatrix(true, false);
        const geometry = arcadeGlowGeometry(len, {
          run: runs[entry.index], lift: relief ? (x) => lift(...world(x, 0)) : null,
          ground: (x, z) => lift(...world(x, z)) - base, sides: [lit(0.4), lit(-0.4)],
        });
        return { matrix: group.matrixWorld, geometry, entry };
      });
      if (items.length) runeMesh.group.add(mergeArcadeGlow(items, arcadeShared.glowMaterial));
    }
    scene.add(runeMesh.group);
  }
  tagLayer(scene, mark, 'walls');

  // setas rebotadoras (assets/obstaculos.js, según el tema)
  const obstacleLevel = getQuality();
  const bumpers = course.bumpers.map((b, i) => {
    const g = makeBumper({ r: b.r, level: obstacleLevel, style: decor.obstacles, index: i });
    // sombra de contacto suave bajo la seta
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(b.r * 3.6, b.r * 3.6), getContactMat());
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.007;
    contact.userData.noShadow = true;
    g.add(contact);
    const y = lift(b.x, b.z);
    g.position.set(b.x, y, b.z);
    scene.add(g);
    Object.assign(g.userData, { opacity: 1, x: b.x, z: b.z, r: b.r, h: y + bumperTop(decor.obstacles, b.r) });
    return g;
  });

  // aspas giratorias: GolfGame gira el grupo
  const spinners = course.spinners.map((sp, i) => {
    const g = makeSpinner({ len: sp.len, level: obstacleLevel, style: decor.obstacles, index: i, half: sp.half });
    const y = lift(sp.x, sp.z);
    g.position.set(sp.x, y, sp.z);
    scene.add(g);
    Object.assign(g.userData, { opacity: 1, x: sp.x, z: sp.z, r: sp.len / 2 + 0.1, h: y + SPINNER_TOP });
    return g;
  });

  // aceleradores con flechas animadas; en el hoyo 15 son amarillas y un pulso recorre cada una
  // hacia la dirección del impulso (solo en cyber2078: los demás hoyos no cambian)
  const boosts = (course.boosts ?? []).map((b) => { const m = makeBoost(b, { level: getQuality(), style: boostStyleOf(theme, THEMES), cyber: !!theme.cyberCity, bias: !!course.race || decor.boost?.layer }); m.group.position.set(b.x, lift(b.x, b.z) + BOOST_LIFT + (course.race ? RACE_BOOST_LIFT : 0), b.z); scene.add(m.group); return m; });

  // pendientes: sombreado de cuesta pegado al relieve (el relieve ya muestra la inclinación, sin flechas)
  (course.slopes ?? []).forEach((sl) => {
    const rot = -Math.atan2(sl.dir[0], -sl.dir[1]);
    const along = sl.dir[0] !== 0 ? sl.w : sl.d, across = sl.dir[0] !== 0 ? sl.d : sl.w;
    const n = relief ? Math.ceil(along / 0.2) : 1;
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(across, along, 1, n), new THREE.MeshBasicMaterial({ map: slopeShadeTexture(), transparent: true, depthWrite: false }));
    shade.rotation.set(-Math.PI / 2, 0, rot);
    shade.position.set(sl.x, 0.0025, sl.z);
    if (relief) drape(shade, lift);
    shade.userData.gcbLayer = 'slopes';
    scene.add(shade);
  });

  // rampas de salto: cuña de hierro con flechas que suben hacia el labio
  const ramps = (course.ramps ?? []).map((r) => { const rp = makeRamp(r, { level: getQuality(), style: rampStyleOf(theme) }); rp.group.position.set(r.x, lift(r.x, r.z), r.z); rp.group.userData.gcbLayer = 'ramps'; scene.add(rp.group); return rp; });

  // atracciones: molinos y loopings de assets/ (mismo sitio, misma firma update(t, ball, cam)); cada uno añade su malla
  const attach = (a) => (scene.add(a.group), a);
  let strikeHook = null; // golpe de un tentáculo contra la cubierta, o del rastrillo contra el suelo (onStrike)
  const strikers = { tentacle: makeStrikeTentacle, portcullis: makePortcullis, muleta: makeMuleta, asterisk: makeAsterisk }; // El Barco del Kraken, La Fortaleza de los Espectros, Las Ventas y La Gran Operación
  const attractions = [
    // solo el hoyo 15 (tema cyber2078) y el tonel transparentan el looping cuando tapa la bola
    ...(course.loops ?? []).map((l, i) =>
      attach(makeLoop(l, style, { level: getQuality(), decor: loopStyleOf(theme), index: i, ...(theme.cyberCity
        ? {
            // la placa de la boca sale 0,15 m por fuera de la entrada: no pisa el acelerador (z 0,8)
            outReach: 0.15,
            // placa lisa: la rejilla de metal se veía como una pieza oscura aparte junto a la base del looping
            plainPlate: true,
            blocks: (cam, ball) => loopBlocksBall(cam, ball, { x: l.x, z: l.z, dir: l.dir, radius: l.radius, halfWidth: LOOP_LANE + LOOP_LANE_HALF }),
          }
        : theme.decor?.loop?.kind === 'barrel'
        ? { ghost: 0.22, blocks: (cam, ball) => loopBlocksBall(cam, ball, { x: l.x, z: l.z, dir: l.dir, radius: l.radius, halfWidth: BARREL_HALF }) }
        : {}) }))),
    // course.liftTracks: el looping del motor sube a la altura de su terraza
    ...(course.windmills ?? []).map((wm) => attach(strikers[millStyleOf(theme)?.kind]
      ? strikers[millStyleOf(theme).kind](wm, { level: getQuality(), lift: lift(wm.x, wm.z), style: millStyleOf(theme), still: reducedMotion(), onHit: (hit) => strikeHook?.(hit) })
      : makeWindmill(wm, style, { level: getQuality(), decor: millStyleOf(theme), lift: lift(wm.x, wm.z) }))),
    ...(course.tunnels ?? []).map((tn, i) => buildTunnel(scene, tn, style, lift(tn.x, tn.z), i)),
  ];
  if (course.liftTracks) (course.loops ?? []).forEach((l, i) => (attractions[i].group.position.y += lift(l.x, l.z)));
  const tubes = (course.portals ?? []).map((p, i) => (p.drop ? buildChute(scene, p, lift(...p.a)) : p.tube && isCobra(theme) ? attach(makeCobraPortal(p, { liftA: lift(...p.a), liftB: lift(...p.b), style: decor.portal, still: reducedMotion() })) : p.tube && decor.portal?.kind === 'drip' ? makeDrip(scene, p, { liftA: lift(...p.a), liftB: lift(...p.b), level: getQuality(), style: decor.portal, still: reducedMotion() }) : p.tube ? buildTube(scene, p, style, i, lift(...p.a)) : null));

  // portales: entrada morada y salida naranja, con espiral de plasma y luz que tiembla (o los colores del tema:
  // decor.portal, p. ej. el gol del estadio en azul y oro)
  const portalTime = { value: 0 };
  const portalIn = decor.portal?.in ?? 0xb46cff, portalOut = decor.portal?.out ?? 0xffb020;
  // con kind 'arch', vórtice en pie dentro del arco del modelo (assets/portalArco.js)
  // con kind 'mirror', un espejo de pie con su marco, todo del motor (assets/portalEspejo.js)
  // con kind 'cage', una jaula montacargas colgada de su cadena (assets/portalJaula.js)
  const standing = { arch: buildArchPortal, mirror: buildMirrorPortal, cage: buildCagePortal }[decor.portal?.kind];
  const archPortal = (p, end, seed) => {
    const { at, w, h, face } = archOf(p, end, decor.portal.kind);
    return standing(scene, { at, w, h, face, y: lift(...at), style: decor.portal[end], seed, level: getQuality(), still: reducedMotion(), ghost: end === 'b' });
  };
  const portals = (course.portals ?? [])
    .filter((p) => !p.tube)
    .flatMap((p, i) => standing ? [archPortal(p, 'a', i * 2), archPortal(p, 'b', i * 2 + 1)] : [
      buildPortal(scene, p.a, p.r, portalIn, lift(...p.a), portalTime, i * 2),
      buildPortal(scene, p.b, p.r * 0.8, portalOut, lift(...p.b), portalTime, i * 2 + 1),
    ]);

  // bloques que se mueven
  const hojas = decor.obstacles.kind === 'prison' ? pendulos(course) : []; // se balancean con su vara
  const swing = (g, m, y, t) => {
    if (!hojas.includes(m)) return;
    const { angle, up } = balanceo(m, t);
    g.rotation.x = angle;
    g.position.y = y + up;
  };
  const movers = (course.movers ?? []).map((m, i) => {
    const g = makeMover({ w: m.w, d: m.d, style: decor.obstacles, index: i, level: obstacleLevel, axis: m.axis });
    const y = lift(m.x, m.z);
    // vagoneta (familia mine): su vía, quieta, a lo largo del recorrido
    const track = makeMoverTrack(m, decor.obstacles, obstacleLevel);
    if (track) {
      track.position.set(m.x, y, m.z);
      scene.add(track);
    }
    const at = moverPos(m, 0); // después las mueve update; la miniatura es quieta y se queda con estas
    g.position.set(at.x, y, at.z);
    swing(g, m, y, 0);
    scene.add(g);
    Object.assign(g.userData, { floor: y, opacity: 1, w: m.w, d: m.d, h: y + moverTop(decor.obstacles) });
    return g;
  });

  // bandera: el banderín del hub (logo bordado, ambas caras) con el mismo viento que el hub.
  // El pivote va en el eje del mástil; la tela cuelga a su derecha (x > 0), como en el hub.
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.7, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.3, roughness: 0.3 }));
  pole.position.set(hx, hc + 0.85, hz);
  pole.castShadow = true;
  const windSpec = flagWindSpec(getQuality(), reducedMotion());
  const clothGeo = new THREE.PlaneGeometry(FLAG_W, FLAG_H, windSpec?.segW ?? 1, windSpec?.segH ?? 1);
  const clothBase = Float32Array.from(clothGeo.attributes.position.array);
  const frontMat = new THREE.MeshStandardMaterial({ color: 0xe01212, roughness: 0.8, transparent: true, alphaTest: 0.3, side: THREE.FrontSide });
  const backMat = new THREE.MeshStandardMaterial({ color: 0xe01212, roughness: 0.8, transparent: true, alphaTest: 0.3, side: THREE.BackSide });
  const clothFront = new THREE.Mesh(clothGeo, frontMat);
  const clothBack = new THREE.Mesh(clothGeo, backMat);
  clothFront.position.x = clothBack.position.x = FLAG_W / 2;
  clothFront.castShadow = clothBack.castShadow = true;
  clothBack.visible = false; // hasta que carga el logo, la tela lisa enseña solo la cara
  const cloth = new THREE.Group(); // pivote en el mástil: la tela gira alrededor del palo
  cloth.position.set(hx, hc + 1.51, hz);
  cloth.add(clothFront, clothBack);
  scene.add(pole, cloth);
  if (course.race) pole.visible = cloth.visible = false;
  // logo del hub: textura cargada en segundo plano; mientras tanto, tela roja lisa (sin error visible)
  const putLogo = (tex) => {
    if (!tex) return; // sin textura, la tela roja lisa
    const tint = new THREE.Color(theme.flagTint ?? 0xffffff);
    Object.assign(frontMat, { map: tex.front, color: tint });
    Object.assign(backMat, { map: tex.back, color: tint });
    clothBack.visible = true;
    for (const m of [frontMat, backMat]) m.needsUpdate = true;
  };
  if (flagLoaded) putLogo(flagLoaded);
  else loadFlagTextures().then(putLogo);

  // salida: la misma alfombrilla circular en todos los temas (mismo tamaño, forma y color)
  const tee = new THREE.Mesh(new THREE.CircleGeometry(0.35, 24), new THREE.MeshStandardMaterial({ color: 0x2f7d32, roughness: 1 }));
  tee.rotation.x = -Math.PI / 2;
  tee.position.set(course.tee[0], lift(...course.tee) + (theme.cyberCity ? 0.006 : 0.003), course.tee[1]);
  tee.receiveShadow = true;
  tee.visible = !course.race; // modo carrera: se sale de la parrilla pintada en el asfalto
  scene.add(tee);

  // muros nuevos con golpe y animación (neón, hielo); el resto no tiene nada por fotograma
  const animatedWalls = walls.filter((w) => w.wall?.update);
  let wallT = null;

  // modelo glTF del hoyo (course.model): encima de la pista, y oculta las capas que sustituye (hide). Si aún no
  // está cargado, la pista sale como siempre y attachModel() lo pone después (GolfGame espera con tope antes).
  // attachModel({ show: false }) lo monta sin enseñarlo (para compilar sus sombreadores) y showModel() lo enseña.
  let model = null, shown = false, ciudad = null;
  // muros que se transparentan cuando tapan la bola (update): en la carrera, solo los del modelo (los de siempre
  // están ocultos bajo él y no hace falta mirarlos 232 veces por fotograma)
  let fadeWalls = walls;
  const showModel = () => {
    if (!model || shown) return model;
    shown = true;
    scene.add(model.root);
    hideLayers(scene, model.layers);
    if (decks.length || indoor) hideLayers(scene, new Set([DECK_LAYER]));
    // sus muros se transparentan como los de siempre cuando tapan la bola
    walls.push(...model.walls);
    if (course.race) {
      // carrera: three recalculaba en cada fotograma la matriz de los ~2000 nodos de la escena (la raíz, con
      // matrixAutoUpdate, obliga a todos), y casi todos son lo que tapa el modelo (muros, esquinas, césped, terreno,
      // agua), que no vuelve a verse en el hoyo. La escena no se mueve nunca: su raíz deja de obligar y lo oculto
      // deja de recalcularse; lo que se mueve (bolas, cámara, sol, partículas...) se sigue actualizando solo
      scene.matrixAutoUpdate = false;
      scene.updateMatrix();
      for (const o of scene.children) {
        if (!o.visible && model.layers.has(o.userData?.gcbLayer)) o.traverse((n) => (n.matrixAutoUpdate = false));
      }
      if (model.layers.has('walls')) fadeWalls = model.walls;
    }
    return model;
  };
  const attachModel = ({ show = true } = {}) => {
    if (!model && course.model) {
      try {
        model = attachCourseModel(scene, course, { segments: wallSegmentsOf(course), add: false });
        // Salón Arcade: materiales sin luces de la ciudad, sus bolas de acero y sus fichas (null en los demás modelos)
        if (model) ciudad = vestirCiudad(model.root, { level: wallLevel, animate: quality().lod > 0 && !reducedMotion() })
          // La Mansión Encantada: cuervos, murciélagos, el ojo de la fachada... (null en los demás modelos)
          ?? darVidaMansion(model.root, scene, { level: wallLevel, still: reducedMotion() })
          // El Barco del Kraken: el mar, el kraken y sus tentáculos de fuera (null en los demás modelos)
          ?? darVidaBarco(model.root, course, theme, { level: wallLevel, still: reducedMotion() })
          // La Fortaleza de los Espectros: mar, tormenta, niebla, llamas y espectros (null en los demás modelos)
          ?? darVidaFortaleza(model.root, course, theme, { level: wallLevel, still: reducedMotion() })
          // La Plaza de Las Ventas: público, banderas, polvo y vencejos (null en los demás modelos)
          ?? darVidaVentas(model.root, { course, theme, level: wallLevel, still: reducedMotion() })
          // La Gran Operación: la bilis que hierve, el pulso, la respiración, el monitor y el suero (null en los demás modelos)
          ?? darVidaOperacion(model.root, course, { level: wallLevel, still: reducedMotion() })
          // La Tumba del Faraón: pirámide y muros que se apartan de la cámara (null en los demás modelos)
          ?? darVidaTumba(model.root, course);
        // carrera: el suelo del glb (casi toda la pantalla) con el PCF de 5 lecturas en vez de 17 (lightPcf.js)
        if (course.race) model?.root.traverse((o) => o.isMesh && [].concat(o.material).forEach(useLightPcf));
      } catch (err) {
        console.warn(`modelo del hoyo «${course.name}»: no se ha podido montar.`, err?.message ?? err);
        model = null;
      }
    }
    if (!model) return null;
    return show ? showModel() : model;
  };
  attachModel();

  return {
    attachModel,
    showModel,
    /** fn({ x, z, side }): cada vez que un tentáculo golpea la cubierta (El Barco del Kraken) o el rastrillo toca el suelo (La Fortaleza). */
    onStrike(fn) { strikeHook = fn; },
    /** Cuánta tensión pide la música según dónde está la bola (0..1); null si el hoyo no la usa. */
    tension: (ball) => ciudad?.tension?.(ball) ?? null,
    get model() { return shown ? model : null; },
    spinners,
    bumpers,
    flag: { pole, cloth },
    /** Un remolino de arena se traga una bola: gira más deprisa un momento (La Tumba del Faraón). */
    swallow(pit) { sandPits.get(pit)?.gulp(); },
    /**
     * Enseña el hoyo «naciendo» (entrada de La Ruleta): k 0 = sin aro ni bandera, 1 = como siempre; entre medias el aro
     * crece (con sobreimpulso, k puede pasar de 1) y la bandera aparece a partir de k 0,45. Solo visual.
     */
    cupShow(k) {
      if (cupRim) {
        cupRim.group.visible = k > 0.001;
        cupRim.group.scale.setScalar(Math.max(0.001, k));
      }
      if (cupSwirl) cupSwirl.group.visible = k > 0.5;
      if (!course.race) {
        const f = Math.min(1, Math.max(0, (k - 0.45) / 0.55));
        pole.visible = cloth.visible = f > 0;
        cloth.scale.setScalar(Math.max(0.001, f));
      }
    },
    /**
     * Golpe de la bola contra un muro en (x, z), fuerza 0..1,5: lo recibe el muro nuevo más cercano que tenga
     * golpe (neón: onda de glitch; hielo: grietas y esquirlas). Solo visual. Devuelve su userData.wall o null.
     */
    hitWall(x, z, strength = 1) {
      let best = null, bestD = WALL_HALF + BALL_R + 0.1;
      for (const w of walls) {
        if (!w.wall?.hit) continue;
        const { cx, cz, ux, uz, len } = w;
        const along = Math.max(-len / 2, Math.min(len / 2, (x - cx) * ux + (z - cz) * uz));
        const d = Math.hypot(x - (cx + ux * along), z - (cz + uz * along));
        if (d < bestD) (bestD = d), (best = { w, along });
      }
      if (!best) return null;
      best.w.wall.hit(best.along, strength);
      return best.w.wall;
    },
    /** Quita los muros nuevos de la escena y libera sus geometrías y materiales propios (las texturas compartidas se quedan). */
    dispose() {
      for (let k = walls.length - 1; k >= 0; k--) {
        const w = walls[k];
        if (!w.group) continue;
        w.group.removeFromParent();
        w.group.traverse((o) => {
          if (!o.isMesh) return;
          o.geometry.dispose();
          if (o.isInstancedMesh) o.dispose();
        });
        for (const m of w.own) m.dispose();
        walls.splice(k, 1);
      }
      animatedWalls.length = 0;
      runeMesh?.dispose();
      arcadeShared?.dispose();
      runeMesh = null;
      // modelo glTF: fuera de la escena y sus materiales propios liberados
      ciudad?.dispose();
      ciudad = null;
      model?.dispose();
      model = null;
    },
    update(t, cameraPos, ballPos, lookPos, isOverview) {
      const cam = { x: cameraPos.x, y: cameraPos.y, z: cameraPos.z };
      const ball = ballPos ? {
        x: ballPos.x,
        y: (lift ? lift(ballPos.x, ballPos.z) : 0) + BALL_R,
        z: ballPos.z,
      } : null;

      attractions.forEach((a) => a.update(t, ball, cam));
      tubes.forEach((tb) => tb?.update(t, ballPos));
      cupRim?.update(t);
      cupSwirl?.update(t, ball);
      lavaCup?.update(t);
      boosts.forEach((m) => m.update(t, ball));
      ramps.forEach((rp) => rp.update(t));
      pits.forEach((p) => p.update(t));
      bunkers.forEach((bk) => bk.update(t, ball));
      lavaMats.forEach((m) => m.update(t));
      if (shown) { model?.update(t); model?.setCameraHeight?.(cam.y); ciudad?.update(t, ball, cam, !!isOverview); }
      portalTime.value = t;
      portals.forEach((p) => p.update(t, ball, cam));
      (course.movers ?? []).forEach((m, i) => {
        const p = moverPos(m, t);
        movers[i].position.x = p.x;
        movers[i].position.z = p.z;
        swing(movers[i], m, movers[i].userData.floor, t);
        movers[i].userData.update?.(t, m); // el trote y la cola de los toros
      });
      // ondeo del hub (sin viento con calidad baja o reduced-motion: la tela queda quieta); la carrera no tiene bandera
      if (windSpec && !course.race) {
        const p = clothGeo.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const bx = clothBase[i * 3], by = clothBase[i * 3 + 1], bz = clothBase[i * 3 + 2];
          const o = flagWaveOffset((bx + FLAG_W / 2) / FLAG_W, (by + FLAG_H / 2) / FLAG_H, t, windSpec);
          p.setXYZ(i, bx + o.x, by + o.y, bz + o.z);
        }
        p.needsUpdate = true;
        clothGeo.computeVertexNormals();
        cloth.rotation.y = Math.sin(t * 0.7) * 0.3;
      }
      // la bandera se levanta cuando la bola se acerca, como en el golf real
      const nearFlag = Math.hypot(ballPos.x - hx, ballPos.z - hz) < 1.2;
      const targetY = nearFlag ? 1.25 : 0;
      pole.position.y += (hc + 0.85 + targetY - pole.position.y) * 0.1;
      cloth.position.y = pole.position.y + 0.66; // tela con su borde superior en la punta del palo

      // muros de neón e hielo: tiempo del sombreador, grietas y esquirlas (sin crear objetos)
      const wallDt = wallT === null ? 0 : t - wallT;
      wallT = t;
      for (const w of animatedWalls) w.wall.update(t, wallDt);

      // las paredes se vuelven 90% invisibles (10% opacidad) ÚNICA Y EXCLUSIVAMENTE si tapan la pelota
      for (const w of fadeWalls) {
        const blocks = ball && !(isOverview && w.solid) ? wallBlocksBall(cam, ball, w.a, w.b, lift, w.h) || (w.thick > 0 && camInWall(cam, w, lift)) : false;
        // de una sola cara y con la cámara detrás: fuera entero (solo enseñaría el revés de sus rejas y arcos)
        const goal = ciudad?.wallGoal?.(w) ?? (ball && !isOverview && w.front && behindWall(cam, w) ? 0 : blocks ? 0.1 : 1);
        w.opacity += (goal - w.opacity) * 0.2;
        // muro grueso del modelo: entero, se pinta antes que luces y brumas; si no, al girar la cámara cambiaría cuál tapa a cuál
        if (w.thick > 0) w.mesh.renderOrder = w.opacity > 0.95 ? -1 : 0;
        w.solo?.(w.opacity < 0.995); // muros unidos en una malla: este se dibuja aparte mientras se transparenta
        for (const m of w.mats) {
          m.opacity = w.opacity;
          m.depthWrite = w.opacity > 0.95;
          m.visible = true;
          if (m.emissiveIntensity !== undefined && w.baseEmissive != null) {
            m.emissiveIntensity = w.baseEmissive * (0.15 + 0.85 * (w.opacity - 0.1) / 0.9);
          }
        }
      }

      // setas rebotadoras: se transparentan al 90% ÚNICA Y EXCLUSIVAMENTE si tapan la pelota
      bumpers.forEach((b) => {
        b.scale.setScalar(1 + (b.userData.squash ?? 0));
        b.userData.squash = (b.userData.squash ?? 0) * 0.85;
        if (b.userData.mats) {
          const blocks = ball ? bumperBlocksBall(cam, ball, b) : false;
          b.userData.opacity += ((blocks ? 0.1 : 1) - b.userData.opacity) * 0.2;
          for (const m of b.userData.mats) {
            m.opacity = b.userData.opacity;
            m.depthWrite = b.userData.opacity > 0.95;
            m.visible = true;
          }
        }
      });

      // aspas giratorias: se transparentan al 90% ÚNICA Y EXCLUSIVAMENTE si tapan la pelota
      spinners.forEach((sp) => {
        if (sp.userData.mats) {
          const blocks = ball ? spinnerBlocksBall(cam, ball, sp) : false;
          sp.userData.opacity += ((blocks ? 0.1 : 1) - sp.userData.opacity) * 0.2;
          for (const m of sp.userData.mats) {
            m.opacity = sp.userData.opacity;
            m.depthWrite = sp.userData.opacity > 0.95;
            m.visible = true;
          }
        }
      });

      // bloques móviles: se transparentan al 90% ÚNICA Y EXCLUSIVAMENTE si tapan la pelota
      movers.forEach((m) => {
        if (m.userData.mats) {
          const blocks = !ball ? false : decor.obstacles.kind === 'scarab'
            ? blockHides(cam, ball, { x: m.position.x, z: m.position.z, w: m.userData.w, d: m.userData.d, y: m.userData.floor, h: m.userData.h })
            : moverBlocksBall(cam, ball, m);
          m.userData.opacity += ((blocks ? 0.1 : 1) - m.userData.opacity) * 0.2;
          for (const mat of m.userData.mats) {
            mat.opacity = m.userData.opacity;
            mat.depthWrite = m.userData.opacity > 0.95;
            mat.visible = true;
          }
        }
      });
    },
  };
}

/**
 * Muro nuevo de un segmento (Paso M) con el módulo de su familia, colocado como el muro de hoy: centrado en el
 * segmento, eje local +x de a hacia b, base a la altura de su zona. Física intacta: es solo visual.
 * - Materiales: los que el módulo comparte entre tramos (caché por paleta) se clonan por tramo (las texturas siguen
 *   compartidas) para que la transparencia de un muro no aclare los demás; se marcan transparentes como los de hoy.
 *   Los que ya son de un solo tramo (neón; grietas del hielo) se usan tal cual.
 * - mats (transparencia): los materiales reales de sus mallas salvo las grietas del hielo (van por alphaTest).
 * - A ras de suelo (sink) el cuerpo baja hasta -sink sin perder altura (escala en y), como el bordillo de hoy.
 * - Con relieve el cuerpo se trocea cada 0,2 m a lo largo y la parte de arriba sube con el césped; la base (por
 *   debajo de 5 cm) se queda abajo: muro de contención, como hoy.
 */
function familyWall(scene, family, theme, i, level, { a, b, len, base, sink, relief, lift, raise = false, ends = undefined, run = null, shared = null }) {
  const [ax, az] = a, [bx, bz] = b;
  const dx = (bx - ax) / (len - WALL_HALF * 2 || 1), dz = (bz - az) / (len - WALL_HALF * 2 || 1);
  const along = relief ? (x) => lift((ax + bx) / 2 + dx * x, (az + bz) / 2 + dz * x) : null;
  const group = WALL_MAKERS[family](len, theme, i, level, { ends, sweep: run && { run, sink, raise, lift: along, ...(shared && { shared }) } });
  const wall = group.userData.wall;
  const rot = -Math.atan2(bz - az, bx - ax);
  const cx = (ax + bx) / 2, cz = (az + bz) / 2;
  const ux = Math.cos(-rot), uz = Math.sin(-rot);
  const H = WALL_BODY_H_NEW;
  const k = (H + sink) / H;
  const crackMat = wall.crack?.material;
  // neón y estadio: su material ya es de un solo tramo (uniformes propios del golpe), no se clona
  const perWall = new Set([...(family === 'neon' || family === 'stadium' || family === 'casino' || family === 'space' ? wall.mats : []), crackMat].filter(Boolean));
  const clones = new Map();
  const own = new Set(perWall);
  const mine = (m) => {
    if (perWall.has(m)) return m;
    if (!clones.has(m)) {
      const c = m.clone();
      c.transparent = true;
      // clone() no copia el sombreador propio (musgo y alfa del muro rúnico; tubo del de recreativa)
      if (wall.placed) Object.assign(c, { onBeforeCompile: m.onBeforeCompile, customProgramCacheKey: m.customProgramCacheKey });
      clones.set(m, c);
      own.add(c);
    }
    return clones.get(m);
  };
  group.traverse((o) => {
    if (!o.isMesh) return;
    o.material = mine(o.material);
    if (o === wall.crack || o === wall.shards) return;
    if (wall.placed) return void (o.castShadow = o.receiveShadow = true); // ya sigue el suelo
    // cuerpo del muro
    if (sink) {
      o.geometry.scale(1, k, 1);
      o.geometry.translate(0, -sink, 0);
    }
    if (relief) {
      const src = o.geometry;
      let g = sliceAlongX(src, 0.2);
      if (src.index) {
        const m = weldVertices(g);
        g.dispose();
        g = m;
      }
      src.dispose();
      const p = g.attributes.position;
      const floor = -sink + 0.05 * k;
      for (let v = 0; v < p.count; v++) {
        if (!raise && p.getY(v) < floor) continue;
        const x = p.getX(v);
        p.setY(v, p.getY(v) + lift(cx + ux * x, cz + uz * x));
      }
      g.computeVertexNormals();
      g.computeBoundingBox();
      g.computeBoundingSphere();
      o.geometry = g;
    }
    o.castShadow = o.receiveShadow = true;
  });
  group.rotation.y = rot;
  group.position.set(cx, base, cz);
  const mats = [];
  group.traverse((o) => o.isMesh && o.material !== crackMat && !mats.includes(o.material) && mats.push(o.material));
  const entry = { a, b, mats, opacity: 1, baseEmissive: wall.baseEmissive ?? 0, h: H, wall, group, own, len, cx, cz, ux, uz, index: i };
  group.name = `course-wall-${family}`;
  group.userData.courseWall = { family, wall, entry, h: H };
  scene.add(group);
  return entry;
}

/**
 * Paño de casino: fieltro con brillo de terciopelo (sheen) y el centro de la mesa algo más claro (felt.center, que se
 * apaga entre felt.centerR[0] y [1] m del centro del contorno). Solo dibujo.
 */
function feltMaterial(maps, felt, outline) {
  const xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const mat = new THREE.MeshPhysicalMaterial({
    map: maps.map, normalMap: maps.normalMap, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.95,
    sheen: 0.7, sheenRoughness: 0.75, sheenColor: new THREE.Color(felt.color).lerp(new THREE.Color(0xffffff), 0.35),
  });
  const u = { uFeltCenter: { value: new THREE.Vector4(cx, cz, felt.centerR[0], felt.centerR[1]) }, uFeltLift: { value: felt.center } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFeltXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFeltXZ = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFeltXZ;\nuniform vec4 uFeltCenter;\nuniform float uFeltLift;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 1.0 + uFeltLift * (1.0 - smoothstep(uFeltCenter.z, uFeltCenter.w, distance(vFeltXZ, uFeltCenter.xy)));');
  };
  mat.customProgramCacheKey = () => 'gcb-felt';
  return mat;
}

/**
 * Trocea una geometría con planos x = n·step (sin índice a la salida, todos los atributos interpolados). Los cortes
 * caen en los mismos x en los dos triángulos de una arista: sin grietas. Para que el muro siga el relieve.
 */
function sliceAlongX(geo, step) {
  const src = geo.index ? geo.toNonIndexed() : geo;
  const names = Object.keys(src.attributes);
  const attrs = names.map((n) => src.attributes[n]);
  // cada vértice es una lista con todos sus atributos seguidos; px, dónde cae la x de su posición
  const starts = [];
  let size = 0, px = 0;
  attrs.forEach((at, ai) => {
    if (names[ai] === 'position') px = size;
    starts.push(size);
    size += at.itemSize;
  });
  const out = [];
  const vert = (i) => {
    const v = new Array(size);
    for (let ai = 0; ai < attrs.length; ai++) {
      const { array, itemSize } = attrs[ai];
      for (let k = 0; k < itemSize; k++) v[starts[ai] + k] = array[i * itemSize + k];
    }
    return v;
  };
  const lerpV = (p, q, t) => {
    const v = new Array(size);
    for (let k = 0; k < size; k++) v[k] = p[k] + (q[k] - p[k]) * t;
    return v;
  };
  const emit = (v) => {
    for (let k = 0; k < size; k++) out.push(v[k]);
  };
  // recorta un polígono al semiespacio s·(x - x0) >= 0
  const clip = (poly, x0, s) => {
    const res = [];
    for (let j = 0; j < poly.length; j++) {
      const p = poly[j], q = poly[(j + 1) % poly.length];
      const dp = s * (p[px] - x0), dq = s * (q[px] - x0);
      if (dp >= 0) res.push(p);
      if ((dp >= 0) !== (dq >= 0)) res.push(lerpV(p, q, dp / (dp - dq)));
    }
    return res;
  };
  const n = src.attributes.position.count;
  for (let i = 0; i + 2 < n; i += 3) {
    const tri = [vert(i), vert(i + 1), vert(i + 2)];
    const lo = Math.min(tri[0][px], tri[1][px], tri[2][px]), hi = Math.max(tri[0][px], tri[1][px], tri[2][px]);
    const cuts = [];
    for (let c = Math.floor(lo / step) + 1; c * step < hi - 1e-6; c++) if (c * step > lo + 1e-6) cuts.push(c * step);
    if (!cuts.length) {
      tri.forEach(emit);
      continue;
    }
    const bounds = [lo, ...cuts, hi];
    for (let s = 0; s + 1 < bounds.length; s++) {
      let poly = tri;
      if (s > 0) poly = clip(poly, bounds[s], 1);
      if (s + 2 < bounds.length) poly = clip(poly, bounds[s + 1], -1);
      for (let j = 1; j + 1 < poly.length; j++) {
        emit(poly[0]);
        emit(poly[j]);
        emit(poly[j + 1]);
      }
    }
  }
  const g = new THREE.BufferGeometry(), total = out.length / size;
  names.forEach((nm, ai) => {
    const { itemSize } = attrs[ai], arr = new Float32Array(total * itemSize);
    for (let v = 0; v < total; v++) for (let k = 0; k < itemSize; k++) arr[v * itemSize + k] = out[v * size + starts[ai] + k];
    g.setAttribute(nm, new THREE.BufferAttribute(arr, itemSize));
  });
  if (src !== geo) src.dispose();
  return g;
}

/**
 * Tubo de lava que cae: boca de cueva en la roca de la ladera y, dentro del
 * volcán, un tobogán de basalto abierto por arriba por el que baja la bola
 * (el tramo que cruza la roca queda tapado por la montaña).
 */
function buildChute(scene, portal, y) {
  const [ax, az] = portal.a;
  const pts = tubeTable(portal).pts.map((p) => new THREE.Vector3(p.x, p.y, p.z));
  const curve = new THREE.CatmullRomCurve3(pts);
  // media caña: semicírculo de radio R por debajo del recorrido de la bola
  const N = 90, M = 10, R = 0.3;
  const pos = [], idx = [];
  const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(), down = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const c = curve.getPointAt(u), tan = curve.getTangentAt(u);
    side.crossVectors(tan, up).normalize();
    down.crossVectors(side, tan).normalize().negate();
    for (let k = 0; k <= M; k++) {
      const th = (k / M) * Math.PI;
      // el centro de la caña queda un poco por debajo del centro de la bola
      const p = c.clone().addScaledVector(side, Math.cos(th) * R).addScaledVector(down, Math.sin(th) * R + (R - BALL_R) * 0.6);
      pos.push(p.x, p.y, p.z);
    }
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < M; k++) {
    const a = i * (M + 1) + k, b = a + M + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const chute = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x3a2a26, roughness: 0.85, emissive: 0xff4a10, emissiveIntensity: 0.18, side: THREE.DoubleSide, flatShading: true }));
  chute.castShadow = chute.receiveShadow = true;
  // bordes de magma a lo largo del tobogán
  const rimPts = (s) => pts.map((p, i) => {
    const t = curve.getTangentAt(Math.min(1, i / (pts.length - 1)));
    return p.clone().addScaledVector(side.crossVectors(t, up).normalize(), s * R).add(new THREE.Vector3(0, -0.02, 0));
  });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xff6a1a, emissive: 0xff5a14, emissiveIntensity: 1.4 });
  const rims = [-1, 1].map((s) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts(s)), 90, 0.035, 6), rimMat));
  // boca de la cueva: agujero negro, arco de roca y resplandor que sale de dentro
  const g = new THREE.Group();
  const hole = new THREE.Mesh(new THREE.CircleGeometry(portal.r, 32), new THREE.MeshBasicMaterial({ color: 0x050303 }));
  hole.rotation.x = -Math.PI / 2;
  hole.position.y = 0.005;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(portal.r, 0.06, 10, 36), rimMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  const archGeo = new THREE.TorusGeometry(1.05, 0.32, 8, 20, Math.PI);
  const arch = new THREE.Mesh(archGeo, new THREE.MeshStandardMaterial({ color: 0x2a2022, roughness: 1, flatShading: true }));
  arch.position.set(0, 0, -0.6);
  arch.castShadow = true;
  const glow = new THREE.PointLight(0xff6a1a, 3, 4, 1.5);
  glow.position.set(0, 0.6, -0.8);
  g.add(hole, ring, arch, glow);
  // la cueva mira hacia donde llega la bola (de la boca hacia fuera del tubo)
  const [dx, dz] = [portal.b[0] - ax, portal.b[1] - az];
  g.rotation.y = Math.atan2(-dx, -dz);
  g.position.set(ax, y, az);
  scene.add(chute, ...rims, g);
  return {
    update(t) {
      const k = 1 + Math.sin(t * 3.3) * 0.15;
      glow.intensity = 3 * k;
      ring.scale.setScalar(1 + Math.sin(t * 4) * 0.04);
    },
  };
}


/** Rectángulo de un agujero, recortado unos centímetros dentro del contorno. */
function pitRect(course, p) {
  const xs = course.outline.map((q) => q[0]), zs = course.outline.map((q) => q[1]);
  const px = p.poly.map((q) => q[0]), pz = p.poly.map((q) => q[1]);
  return {
    x0: Math.max(Math.min(...px), Math.min(...xs) + 0.06),
    x1: Math.min(Math.max(...px), Math.max(...xs) - 0.06),
    z0: Math.max(Math.min(...pz), Math.min(...zs) + 0.06),
    z1: Math.min(Math.max(...pz), Math.max(...zs) - 0.06),
  };
}

/** Río o charco de lava en su canal, con una luz que parpadea (o un río de agua, sin luz). */
/** Empalmes de muro donde se juntan solo dos tramos que giran menos de 40°: en una curva redonda no llevan esquina. */
function smoothJoints(segs) {
  const at = new Map();
  for (const [a, b] of segs) {
    for (const [p, q] of [[a, b], [b, a]]) {
      const k = p.join(',');
      if (!at.has(k)) at.set(k, []);
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      at.get(k).push([(q[0] - p[0]) / len, (q[1] - p[1]) / len]);
    }
  }
  const out = new Set();
  for (const [k, dirs] of at) {
    // los dos tramos salen del empalme en sentidos casi opuestos (giro < 40°: coseno entre ellos < -cos 40°)
    if (dirs.length === 2 && dirs[0][0] * dirs[1][0] + dirs[0][1] * dirs[1][1] < -0.766) out.add(k);
  }
  return out;
}

/**
 * Ingletes de cada tramo de muro en las curvas (los mismos empalmes que smoothJoints): por tramo, [inicio, fin] con la
 * tangente de medio giro (positiva si la curva gira hacia el +z local del muro) o null si ese extremo no es de curva.
 * spots (opcional): dónde cae cada tramo; dos vecinos de sitios distintos no llevan inglete.
 */
export function wallMiters(segs, spots = []) {
  const smooth = smoothJoints(segs), at = new Map();
  const dirs = segs.map(([a, b]) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  });
  segs.forEach(([a, b], i) => {
    for (const [p, out] of [[a, 1], [b, -1]]) at.set(p.join(','), [...(at.get(p.join(',')) ?? []), { i, out }]);
  });
  return segs.map((seg, i) => seg.map((p, end) => {
    const k = p.join(',');
    if (!smooth.has(k)) return null;
    const other = at.get(k).find((o) => o.i !== i);
    if (spots[other.i] !== spots[i]) return null;
    // sentido de marcha del vecino, siguiendo el de este tramo
    const flip = other.out * (end ? 1 : -1), [ox, oz] = dirs[other.i].map((v) => v * flip), [dx, dz] = dirs[i];
    const [fx, fz, tx, tz] = end ? [dx, dz, ox, oz] : [ox, oz, dx, dz];
    return (fx * tz - fz * tx) / (1 + fx * tx + fz * tz); // tan(giro / 2)
  }));
}

/** Altura del terreno bajo un charco o río (la más baja de sus puntos): solo en terrenos a niveles. */
function waterLevelOf(l, lift) {
  return Math.min(...l.poly.map(([x, z]) => lift(x, z)));
}

/** Orilla de un canal de agua levantado (terreno a niveles): una tira de tierra alrededor, de y a y - depth. */
function waterBank(poly, y, depth, mat) {
  const pos = [];
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length];
    pos.push(ax, y, az, bx, y, bz, bx, y - depth, bz, ax, y, az, bx, y - depth, bz, ax, y - depth, az);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const m = (Array.isArray(mat) ? mat[1] : mat).clone();
  m.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geo, m);
  mesh.receiveShadow = true;
  return mesh;
}

function buildLava(scene, l, y0 = 0, bankMat = null) {
  const shape = new THREE.Shape(l.poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  if (bankMat) scene.add(Object.assign(waterBank(l.poly, y0 + 0.01, 0.2, bankMat), { userData: { gcbLayer: 'banks' } }));
  if (l.water) {
    const water = waterMaterial({ flow: l.flow });
    const mesh = new THREE.Mesh(geo, water);
    mesh.position.y = y0 - 0.12;
    mesh.userData.gcbLayer = 'water';
    scene.add(mesh);
    return { update: (t) => (water.uniforms.uTime.value = t) };
  }
  const mat = lavaMaterial({ flow: l.flow, heat: 0.06 });
  const lava = new THREE.Mesh(geo, mat);
  lava.position.y = y0 - 0.09;
  scene.add(lava);
  // la lava ilumina los bordes del canal y lo que tiene cerca
  const xs = l.poly.map((p) => p[0]), zs = l.poly.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
  const light = new THREE.PointLight(0xff5a14, 1.5 + size * 0.4, 2.5 + size * 0.6, 1.6);
  light.position.set(cx, 0.5, cz);
  scene.add(light);
  const base = light.intensity, phase = cx * 1.7 + cz;
  return {
    update(t) {
      mat.uniforms.uTime.value = t;
      light.intensity = base * (1 + Math.sin(t * 3.1 + phase) * 0.12 + Math.sin(t * 7.3 + phase * 2) * 0.05);
    },
  };
}

function lavaCrater(scene, hx, hz, cupInside, cupBottom, haloStyle) {
  cupInside.material = new THREE.MeshStandardMaterial({ color: 0x2a1410, emissive: 0xff4a10, emissiveIntensity: 0.7, side: THREE.BackSide, roughness: 0.8 });
  cupBottom.material = new THREE.MeshBasicMaterial({ color: 0xffa030 });
  const g = new THREE.Group();
  // haz de luz (assets/haloHoyo.js)
  const halo = haloStyle ? makeCupHalo({ level: getQuality(), style: haloStyle }) : null;
  const light = new THREE.PointLight(0xff5a14, 4, 4, 1.5);
  light.position.y = 0.25;
  g.add(light);
  if (halo) g.add(halo.group);
  g.position.set(hx, 0, hz);
  scene.add(g);
  return {
    group: g,
    update(t) {
      const k = 0.5 + Math.sin(t * 2.4) * 0.5;
      halo?.update(t);
      light.intensity = 3 + k * 2.5;
    },
  };
}

/** ¿Está la cámara detrás de un muro de una sola cara? `front`: hacia dónde mira, [nx, nz]. La cara va a 15 cm del eje. */
export const behindWall = (cam, { a, front }) => (cam.x - a[0]) * front[0] + (cam.z - a[1]) * front[1] < 0.15;

/** ¿Está la cámara metida en un muro grueso del modelo (`thick`: medio grueso)? Desde dentro se vería su interior. */
export function camInWall(cam, { a: [ax, az], b: [bx, bz], h, thick }, lift) {
  const sx = bx - ax, sz = bz - az, u = Math.max(0, Math.min(1, ((cam.x - ax) * sx + (cam.z - az) * sz) / (sx * sx + sz * sz || 1)));
  const x = ax + u * sx, z = az + u * sz;
  return Math.hypot(cam.x - x, cam.z - z) < thick && cam.y < (lift ? lift(x, z) : 0) + h + 0.1;
}

// Comprueba si un muro corta la línea de visión 3D entre la cámara y la pelota. `wallH`: altura del cuerpo del
// muro (la del muro nuevo, WALL_BODY_H_NEW; los muros de hoy pasan WALL_H)
export function wallBlocksBall(cam, ball, [ax, az], [bx, bz], lift, wallH = WALL_BODY_H_NEW) {
  const cross = (ux, uz, vx, vz) => ux * vz - uz * vx;
  const rx = ball.x - cam.x, rz = ball.z - cam.z;
  const sx = bx - ax, sz = bz - az;
  const den = cross(rx, rz, sx, sz);
  if (Math.abs(den) < 1e-9) return false;
  const t = cross(ax - cam.x, az - cam.z, sx, sz) / den;
  const u = cross(ax - cam.x, az - cam.z, rx, rz) / den;
  const pad = 0.15 / Math.hypot(sx, sz);

  // t debe estar estrictamente entre la cámara (0) y la pelota (1).
  // Si t >= 0.98 el muro está DETRÁS de la pelota (como el muro de fondo), por lo que NO obstruye la visión de la pelota.
  // Si t <= 0.02 el muro está detrás de la cámara.
  if (t <= 0.02 || t >= 0.98 || u < -pad || u > 1 + pad) return false;

  // Altura del rayo en el punto de corte entre cámara y pelota
  const rayY = cam.y + t * (ball.y - cam.y);
  const clampedU = Math.max(0, Math.min(1, u));
  const wx = ax + clampedU * (bx - ax), wz = az + clampedU * (bz - az);
  const groundH = lift ? lift(wx, wz) : 0;
  const wallTop = groundH + wallH + 0.04;

  // Solo obstruye si el rayo cámara->pelota pasa por debajo de la coronación del muro
  return rayY < wallTop;
}

// Comprueba si una seta rebotadora bloquea la visión de la pelota
function bumperBlocksBall(cam, ball, b) {
  const dx = ball.x - cam.x, dz = ball.z - cam.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return false;
  const t = ((b.userData.x - cam.x) * dx + (b.userData.z - cam.z) * dz) / lenSq;

  // La seta debe estar estrictamente entre la cámara y la pelota
  if (t <= 0.02 || t >= 0.98) return false;

  const rx = cam.x + t * dx, rz = cam.z + t * dz;
  if (Math.hypot(b.userData.x - rx, b.userData.z - rz) < b.userData.r * 1.05) {
    const rayY = cam.y + t * (ball.y - cam.y);
    return rayY < b.userData.h;
  }
  return false;
}

// Comprueba si un aspa giratoria bloquea la visión de la pelota
function spinnerBlocksBall(cam, ball, sp) {
  const dx = ball.x - cam.x, dz = ball.z - cam.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return false;
  const t = ((sp.userData.x - cam.x) * dx + (sp.userData.z - cam.z) * dz) / lenSq;

  // El obstáculo debe estar estrictamente entre la cámara y la pelota
  if (t <= 0.02 || t >= 0.98) return false;

  const rx = cam.x + t * dx, rz = cam.z + t * dz;
  if (Math.hypot(sp.userData.x - rx, sp.userData.z - rz) < sp.userData.r) {
    const rayY = cam.y + t * (ball.y - cam.y);
    return rayY < sp.userData.h;
  }
  return false;
}

// Comprueba si un bloque móvil bloquea la visión de la pelota
function moverBlocksBall(cam, ball, m) {
  const dx = ball.x - cam.x, dz = ball.z - cam.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return false;
  const t = ((m.position.x - cam.x) * dx + (m.position.z - cam.z) * dz) / lenSq;

  // El bloque debe estar estrictamente entre la cámara y la pelota
  if (t <= 0.02 || t >= 0.98) return false;

  const rx = cam.x + t * dx, rz = cam.z + t * dz;
  const rad = Math.hypot(m.userData.w, m.userData.d) / 2 + 0.1;
  if (Math.hypot(m.position.x - rx, m.position.z - rz) < rad) {
    const rayY = cam.y + t * (ball.y - cam.y);
    return rayY < m.userData.h;
  }
  return false;
}

// Semigrosor radial del anillo visible de un looping (casco, bordillos y raíles) alrededor del radio R
const LOOP_BAND = 0.12;

/**
 * Comprueba si el anillo vertical de un looping corta la línea de visión entre la
 * cámara y la bola. Función pura (solo geometría). geo: { x, z } centro del anillo en
 * planta, dir [dx, dz] eje del looping, radius R y halfWidth semianchura lateral del
 * volumen (pista con bordillos). El anillo está centrado a altura R sobre el suelo.
 * Usa el mismo criterio de t que el resto: solo cuenta el tramo 0.02 < t < 0.98.
 */
export function loopBlocksBall(cam, ball, geo) {
  const [dx, dz] = geo.dir;
  const R = geo.radius, hw = geo.halfWidth;
  // coordenadas de cámara y bola: a lo largo del eje, lateral y altura respecto al centro del anillo
  const along = (p) => (p.x - geo.x) * dx + (p.z - geo.z) * dz;
  const lat = (p) => -(p.x - geo.x) * dz + (p.z - geo.z) * dx;
  const a0 = along(cam), l0 = lat(cam), v0 = cam.y - R;
  const ea = along(ball) - a0, el = lat(ball) - l0, ev = ball.y - R - v0;

  // t donde el segmento queda dentro de la franja lateral |l| <= hw
  let lo = 0.02, hi = 0.98;
  if (Math.abs(el) < 1e-9) {
    if (Math.abs(l0) > hw) return false;
  } else {
    const ta = (-hw - l0) / el, tb = (hw - l0) / el;
    lo = Math.max(lo, Math.min(ta, tb));
    hi = Math.min(hi, Math.max(ta, tb));
  }
  if (lo > hi) return false;

  // distancia al centro del anillo al cuadrado, r2(t), es convexa en t: su imagen sobre [lo, hi] es [min, max]
  const r2 = (t) => {
    const a = a0 + t * ea, v = v0 + t * ev;
    return a * a + v * v;
  };
  const A = ea * ea + ev * ev;
  let minR2 = Math.min(r2(lo), r2(hi));
  if (A > 1e-12) {
    const tv = Math.min(hi, Math.max(lo, -(a0 * ea + v0 * ev) / A));
    minR2 = Math.min(minR2, r2(tv));
  }
  const maxR2 = Math.max(r2(lo), r2(hi));

  // el segmento toca la banda del anillo si su rango de distancias se solapa con [R - banda, R + banda]
  const rMin = R - LOOP_BAND, rMax = R + LOOP_BAND;
  return minR2 <= rMax * rMax && maxR2 >= rMin * rMin;
}

const insidePoly = (x, z, poly) => inPoly(poly, x, z);

/**
 * insidePoly para muchos puntos seguidos con la misma z (las filas de una rejilla): dónde cruza el polígono esa fila se
 * calcula una vez, con las mismas cuentas, y cada punto solo mira cuántos cruces le quedan a la derecha.
 */
function rowInside(poly) {
  let row = NaN, cross = [];
  return (x, z) => {
    if (z !== row) {
      row = z;
      cross = [];
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, zi] = poly[i], [xj, zj] = poly[j];
        if (zi > z !== zj > z) cross.push(((xj - xi) * (z - zi)) / (zj - zi) + xi);
      }
    }
    let ok = false;
    for (let i = 0; i < cross.length; i++) if (x < cross[i]) ok = !ok;
    return ok;
  };
}

/**
 * Césped con relieve: rejilla fina recortada por el contorno (las paredes
 * tapan el borde dentado) y con un agujero en el hoyo que tapa cupCollar.
 */
function reliefSurface(course, material) {
  const step = 0.12;
  const xs = course.outline.map((p) => p[0]), zs = course.outline.map((p) => p[1]);
  const x0 = Math.min(...xs), z0 = Math.min(...zs);
  const nx = Math.ceil((Math.max(...xs) - x0) / step) + 1, nz = Math.ceil((Math.max(...zs) - z0) / step) + 1;
  const [hx, hz] = course.cup;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * step, z = z0 + j * step;
      pos.push(x, groundHeight(course, x, z), z);
      uv.push(x, -z);
    }
  }
  const near = (k) => Math.abs(pos[k * 3] - hx) < 1 && Math.hypot(pos[k * 3] - hx, pos[k * 3 + 2] - hz) < CUP_R + 0.01;
  // terreno a niveles: el agua lleva su canal recortado en el césped (debajo va el agua, a la altura de su terraza)
  const cut = course.levels ? [...(course.lava ?? []), ...(course.pits ?? []).filter((p) => p.open)].map((l) => l.poly) : [];
  // las dos mitades de cada celda tienen el centro a distinta z: cada una lleva sus filas
  const rows = () => ({ field: rowInside(course.outline), cut: cut.map(rowInside) }), upper = rows(), lower = rows();
  const sunk = (course.pits ?? []).filter((p) => p.kind === 'quicksand'); // el dibujo de debajo ya lleva su recorte exacto
  const tri = (a, b, c, half) => {
    const cx = (pos[a * 3] + pos[b * 3] + pos[c * 3]) / 3, cz = (pos[a * 3 + 2] + pos[b * 3 + 2] + pos[c * 3 + 2]) / 3;
    if (!half.field(cx, cz)) return;
    if (half.cut.some((inside) => inside(cx, cz))) return;
    if (near(a) || near(b) || near(c)) return;
    if (sunk.some((p) => [a, b, c].some((k) => Math.hypot(pos[k * 3] - p.x, pos[k * 3 + 2] - p.z) < p.r))) return;
    idx.push(a, b, c);
  };
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      tri(a, c, b, upper);
      tri(b, c, d, lower);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // las laderas de los montículos llevan su color (roca en el volcán)
  const tinted = (course.mounds ?? []).some((m) => m.tint !== undefined);
  let mat = material;
  if (tinted) {
    const col = new Float32Array(pos.length);
    const c = new THREE.Color();
    for (let k = 0; k < pos.length / 3; k++) {
      c.setRGB(1, 1, 1);
      for (const m of course.mounds) {
        const d = Math.hypot(pos[k * 3] - m.x, pos[k * 3 + 2] - m.z);
        if (m.tint === undefined || d >= m.base) continue;
        const k2 = d <= m.top ? 0.85 : 0.85 * Math.min(1, (m.base - d) / 0.5);
        c.lerp(new THREE.Color(m.tint), k2);
      }
      c.toArray(col, k * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    mat = material.clone();
    mat.vertexColors = true;
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/** Corona de césped alrededor del hoyo que tapa el borde dentado de la rejilla. */
function cupCollar(hx, hz, y, material) {
  const geo = new THREE.RingGeometry(CUP_R, CUP_R + 0.26, 48, 1);
  geo.rotateX(-Math.PI / 2);
  geo.translate(hx, y + 0.002, hz);
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), -p.getZ(i));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3).fill(1), 3));
  const m = new THREE.Mesh(geo, material);
  m.receiveShadow = true;
  return m;
}

function signedArea(outline) {
  let a = 0;
  outline.forEach(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length];
    a += ax * bz - bx * az;
  });
  return a / 2;
}

/** Normal hacia fuera de cada lado del contorno (lado i: del punto i al i+1), gire como gire. */
function outwardNormals(outline) {
  const s = signedArea(outline) > 0 ? 1 : -1;
  return outline.map(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length];
    const l = Math.hypot(bx - ax, bz - az) || 1;
    return [(s * (bz - az)) / l, (-s * (bx - ax)) / l];
  });
}

/**
 * Contorno desplazado `off` hacia fuera: las esquinas exteriores son arcos (no
 * picos) y las interiores, ingletes. Da el mismo número de puntos para
 * cualquier `off`, así los anillos se cosen punto a punto.
 */
function offsetOutline(outline, normals, off) {
  const n = outline.length, pts = [];
  for (let i = 0; i < n; i++) {
    const [px, pz] = outline[i], [qx, qz] = outline[(i + 1) % n];
    const [ax, az] = normals[(i + n - 1) % n], [bx, bz] = normals[i];
    if (ax * (qx - px) + az * (qz - pz) < -1e-9) {
      // esquina exterior: el lado siguiente se mete hacia dentro
      const a0 = Math.atan2(az, ax), da = Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
      const k = Math.max(1, Math.ceil(Math.abs(da) / (Math.PI / 12)));
      for (let j = 0; j <= k; j++) {
        const a = a0 + (da * j) / k;
        pts.push([px + Math.cos(a) * off, pz + Math.sin(a) * off]);
      }
    } else {
      const mx = ax + bx, mz = az + bz, ml = Math.hypot(mx, mz) || 1;
      const m = off / Math.max(0.5, ml / 2);
      pts.push([px + (mx / ml) * m, pz + (mz / ml) * m]);
    }
  }
  return pts;
}

/**
 * Franja alrededor del contorno hecha de anillos [desplazamiento, altura,
 * opacidad]; la opacidad va en el color por vértice para fundirla con el suelo.
 */
export function collarGeometry(outline, rings) {
  const normals = outwardNormals(outline);
  const loops = rings.map(([off]) => offsetOutline(outline, normals, off));
  const m = loops[0].length;
  const pos = [], uv = [], col = [], idx = [];
  loops.forEach((loop, r) => {
    for (const [x, z] of loop) {
      pos.push(x, rings[r][1], z);
      uv.push(x, -z);
      col.push(1, 1, 1, rings[r][2]);
    }
  });
  // el orden de los vértices depende del sentido del contorno: la cara mira arriba
  const ccw = signedArea(outline) > 0;
  for (let r = 0; r + 1 < loops.length; r++) {
    for (let i = 0; i < m; i++) {
      const a = r * m + i, b = r * m + ((i + 1) % m), c = a + m, d = b + m;
      if (ccw) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Antegreen: césped segado más alto, más oscuro y apagado que el green, un pelo
 * por debajo de él, que se deshace en el terreno sin borde duro.
 */
function collarMesh(course, theme) {
  const tone = roughTone(theme);
  const hex = (c) => '#' + c.getHexString();
  // sin franjas de corte: los dos tonos casi iguales
  const maps = grassMaps([hex(tone.clone().offsetHSL(0, 0, 0.02)), hex(tone.clone().offsetHSL(0, 0, -0.01))]);
  // briznas más gruesas que en el green
  maps.map.repeat.set(0.35, 0.35);
  const mat = new THREE.MeshStandardMaterial({
    ...maps,
    normalScale: new THREE.Vector2(1, 1),
    roughness: 1,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    // el terreno queda solo un centímetro por debajo
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(collarGeometry(course.outline, COLLAR_RINGS), mat);
  mesh.receiveShadow = true;
  return mesh;
}

/** Pasa la malla a coordenadas del mundo y la pega al relieve. */
function drape(mesh, lift) {
  mesh.updateMatrix();
  mesh.geometry.applyMatrix4(mesh.matrix);
  mesh.position.set(0, 0, 0);
  mesh.rotation.set(0, 0, 0);
  const p = mesh.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + lift(p.getX(i), p.getZ(i)));
}

function scaleUV(geo, su, sv) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
}

let contactMat = null;
// grupo de una malla que no se dibuja (el césped o los laterales de la plataforma partida en dos): three se salta
// los materiales con visible = false
let hiddenMaterial = null;
const hiddenMat = () => (hiddenMaterial ??= new THREE.MeshBasicMaterial({ visible: false }));
const getContactMat = () => (contactMat ??= new THREE.MeshBasicMaterial({ map: softDotTexture(), color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));

/** Degradado transversal: oscuro en el centro (bajo la pared) y transparente a los lados. */
function aoStripTexture() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 64);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.5, 'rgba(255,255,255,1)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 4, 64);
  return new THREE.CanvasTexture(c);
}

export { BALL_R };
