import * as THREE from 'three';
import { loadTexture } from '../textureLoad.js';
import { fxMaterial } from '../finite.js';
import { BALL_R, CUP_R } from '../../physics.js';
import { AdditiveParticles, GroundDecals, RibbonTrail, Shockwaves, Trail } from '../effects.js';
import { RockTrail } from './rockTrail.js';
import { SKIN_SPRITES, releaseSkinSpriteAtlas, skinSpriteAtlas, softDotTexture } from '../textures.js';
import { ENVELOPE_LOOKS, EnvelopeShell } from './envelopeShell.js';
import { GROUND_LOOKS, GroundTrail, TRAIL_MAX_WIDTH } from './groundTrail.js';
import { HOLE_PROPS, HolePrimer, HoleProp } from './holeProp.js';
import { ImpactStamp, STAMP } from './impactStamp.js';
import { PieceTrail } from './pieceTrail.js';
import { LiquidSheet } from './liquidSheet.js';
import { DRAGON_RIBBON } from './dragonRibbon.js';
import { GALAXY_RIBBON, NEBULA_STAMP } from './galaxyFx.js';
import { ORO_RIBBON } from './aroOro.js';
import { DAMASCO_RIBBON } from './damasco.js';
import { DIAMANTE_RIBBON } from './diamante.js';
import { STAMP_LOOKS } from './stampLooks.js';
import { SlabTrail } from './slabTrail.js';
import { KINTSUGI_SLABS } from './kintsugi.js';
import { VOID_SLABS } from './antimateria.js';
import { ICE_SLABS } from './crionova.js';
import { FX_GLSL, HORIZON_RIBBON, SPIRIT_RIBBON, TIDE_RIBBON } from './mythicGlsl.js';
import { RingStack } from './ringStack.js';
import { Solids } from './solids.js';
import { STORM_RIBBON, STORM_STAMP } from './stormFx.js';
import { NOVA_RIBBON, NOVA_STAMP } from './supernovaFx.js';
import { GhostBalls, Jellies, Souls, WaterJets } from './spectres.js';
import { WALL_VIEW_D, WALL_VIEW_H } from './wallFit.js';
import { BOOST_SECONDS, FlashGate, REDUCED_SPEED, STILL_TIME, calmList, continuousOpen, echoRing, envelopeOn, fxSpeed, hitList, mythicOn, particleLimit, reducedCount, reducedMotion, ribbonFade, ribbonNoise, ribbonWave, sinkBurstAllowed, sinkDecalAllowed, trailRate } from './fxRules.js';

// Runtime de efectos de skin.
// Solo dibuja: nunca toca la física y usa su propio RNG de render.
// `update` no asigna: todo son typed arrays y objetos reutilizados.

const TAU = Math.PI * 2;

/**
 * Presupuesto por calidad (sección f). `ground`: segmentos del rastro en el suelo; `stamps`: marcas de choque;
 * `envelope`: capa envolvente (0 no, 1 simple, 2 completa).
 */
const LEVELS = [
  { name: 'low', particles: 40, segments: 0, aura: false, shell: false, decals: 0, light: false, ground: 24, stamps: 0, envelope: 0 },
  { name: 'medium', particles: 120, segments: 32, aura: true, shell: false, decals: 6, light: false, ground: 48, stamps: 3, envelope: 1 },
  { name: 'high', particles: 300, segments: 48, aura: true, shell: true, decals: 12, light: true, ground: 96, stamps: 6, envelope: 2 },
];
const LEVEL_IDS = { low: 0, medium: 1, high: 2 };

// ---------------------------------------------------------------- emisores
// Un emisor declarativo es un objeto plano:
// cell (sprite), n, speed, spread (0 = recto, 1 = esfera), size, life (s), col,
// y opcionales: grav, drag, grow, spin, up, dir ('fwd'|'back'|'normal'|'up'|'in'), att.
const P = (cell, n, speed, spread, size, life, col, extra) => ({ cell, n, speed, spread, size, life, col, grav: 0, drag: 1.5, grow: 0, spin: 0, up: 0, dir: 'back', att: 0, ...extra });

function cellFor(skin) {
  if (skin.pattern === 'gem') return 'shard';
  if (skin.pattern === 'flame') return 'ember';
  return 'spark';
}

const HIT = {
  puff: () => [P('soft', 4, 1.2, 1, 0.3, 0.5, 'accent', { drag: 3, grow: 1.5, up: 0.6 })],
  tinted: (c) => [P(c, 6, 3.5, 0.6, 0.1, 0.4, 'accent', { grav: 5 })],
  burst: (c) => [P(c, 12, 4, 0.7, 0.11, 0.6, 'accent', { grav: 6 }), P('soft', 3, 1, 1, 0.35, 0.35, 'glow', { drag: 3, grow: 1.5 })],
};
const WALL = {
  tinted: (c) => [P(c, 5, 3, 0.5, 0.09, 0.35, 'accent', { dir: 'normal', grav: 4 })],
  burst: (c) => [P(c, 10, 3.5, 0.6, 0.1, 0.45, 'accent', { dir: 'normal', grav: 5 }), P('soft', 2, 0.8, 1, 0.3, 0.3, 'glow', { dir: 'normal', drag: 3, grow: 1.5 })],
};

/** Firmas por skin (conceptos estrella). Solo lo que se aparta del tier. */
const SIG = {
  galaxy: {
    // golpe: estrellas azul-ámbar + un destello; pared: chispas de polvo estelar
    hit: [P('spark', 10, 4, 0.8, 0.1, 0.6, '#9FD8FF', { grav: 2 }), P('spark', 5, 3, 0.8, 0.09, 0.5, '#FFC27A', { grav: 2 }), P('soft', 2, 1, 1, 0.4, 0.35, 'accent', { drag: 3, grow: 1.5 })],
    wall: [P('spark', 7, 3, 0.5, 0.09, 0.4, '#9FD8FF', { dir: 'normal', grav: 4 })],
    trail: P('spark', 1, 0.4, 1, 0.07, 0.7, '#FFE9C8', { grav: 0.5 }),
    // el hoyo lo cuenta la galaxia (holeGalaxy.js); aquí, polvo que sube
    sinkFountain: [P('spark', 9, 1.8, 0.7, 0.08, 1, '#9FD8FF', { dir: 'up', up: 1.3, grav: 0.8 }), P('spark', 5, 1.4, 0.8, 0.07, 1.1, '#FFC27A', { dir: 'up', up: 1.1, grav: 0.4 })],
    calm: true, quietSink: true, flash: true,
    ribbonLook: GALAXY_RIBBON, ribbonLife: 0.8,
    stamps: {
      look: NEBULA_STAMP,
      wall: { kind: STAMP.own, w: 1.62, h: 1.32, life: 1.6 },
      floor: { kind: STAMP.own, w: 1.4, h: 1.15, life: 1.5 },
    },
    // rastro de asteroides y meteoritos reales (RockTrail: una InstancedMesh). `hotSpecs` = destello aditivo de un meteorito
    // recién nacido; `streakSpecs` = meteoro rápido hacia atrás.
    rocks: {
      rate: 7,
      wall: 8, // los que saltan del muro en un choque
      hot: 0.28,
      hotSpecs: [P('ember', 6, 2.2, 0.8, 0.07, 0.5, '#FF7A1A', { grav: 0.6 })], // chispazo al nacer (sin halo redondo)
      tailSpecs: [P('ember', 1, 1.4, 0.12, 0.09, 0.45, '#FF5A14', { dir: 'back', grav: -0.3, drag: 1.2 }), P('soft', 1, 0.9, 0.1, 0.16, 0.3, '#FF8A2A', { dir: 'back', drag: 2, grow: -0.5 })], // cola de fuego alineada con el avance
      streakSpecs: [P('streak', 1, 7, 0, 0.8, 0.3, '#FFE9C8', { dir: 'back', drag: 0.8 }), P('spark', 6, 10, 0.02, 0.07, 0.35, '#FFD9A0', { dir: 'back', drag: 0.9 })],
    },
    c2: '#35D6FF',
  },
  // Kintsugi: losas negras con neón en el suelo, grietas en el muro y losas levantadas en el hoyo (kintsugi.js)
  kintsugi_neon: {
    hit: [P('shard', 9, 4, 0.6, 0.1, 0.7, '#E8B64A', { grav: 6 }), P('spark', 4, 2, 1, 0.14, 0.2, '#FFE6FF')],
    wall: [P('spark', 8, 3, 0.5, 0.1, 0.4, '#E205FF', { dir: 'normal', grav: 4 }), P('spark', 5, 2.6, 0.6, 0.09, 0.45, '#00E5FF', { dir: 'normal', grav: 4 })],
    sinkFountain: [P('spark', 8, 1.8, 0.5, 0.08, 0.9, '#E205FF', { dir: 'up', up: 1.5, grav: 2 }), P('spark', 6, 1.6, 0.5, 0.08, 0.9, '#00E5FF', { dir: 'up', up: 1.4, grav: 2 })],
    sinkBurst: P('spark', 8, 1.6, 0.8, 0.07, 0.7, '#FF9BFF', { dir: 'up', up: 1.2, grav: 2 }),
    ground: { slabs: KINTSUGI_SLABS, lifetime: 3.2 },
    calm: true, quietSink: true, flash: true,
    stamps: {
      wall: { kind: STAMP.neonCracks, w: 1.6, h: 1.24, life: 1.5 },
      floor: { kind: STAMP.neonCracks, w: 1.4, h: 1.1, life: 1.5 },
    },
    ring: 0xe205ff, c2: '#FFE6FF',
  },
  damascus_imperial: {
    hit: [P('spark', 16, 5, 0.6, 0.09, 0.8, '#FFB347', { grav: 8 })],
    // hoja veteada, tajos en X y roseta de acero (damasco.js)
    wall: [P('spark', 14, 4, 0.55, 0.09, 0.55, '#FF9A3C', { dir: 'normal', grav: 7, up: 1 }), P('ember', 10, 3.2, 0.7, 0.05, 0.7, '#FFB347', { dir: 'normal', grav: 6, up: 1.4 })],
    calm: true, quietSink: true, flash: true,
    ribbonLook: DAMASCO_RIBBON, ribbonLife: 0.85,
    stamps: {
      wall: { kind: STAMP.slashes, w: 1.1, h: 0.86, life: 1.25 },
      floor: { kind: STAMP.slashes, w: 1.1, h: 0.86, life: 1.25 },
    },
    sinkFountain: P('ember', 10, 2, 0.5, 0.05, 0.8, '#FFB347', { dir: 'up', up: 1.8, grav: 5 }),
    sinkBurst: P('ember', 8, 1.8, 0.8, 0.045, 0.7, '#FF9A3C', { dir: 'up', up: 1.4, grav: 5 }),
    trail: P('spark', 1, 0.5, 1, 0.06, 0.6, '#FF9A3C', { grav: 5 }),
    sinkDecal: { r: 0.55, col: '#FF6A1A', life: 1.2, add: true, op: 0.4 },
    c2: '#FF9A3C',
  },
  supernova_solar: {
    hit: [P('ember', 14, 4.5, 0.25, 0.14, 0.7, '#FFB703', { grav: 1, up: 1.5 }), P('soft', 3, 1, 1, 0.45, 0.4, '#ED450C', { drag: 3, grow: 1.5 })],
    wall: [P('ember', 12, 3.6, 0.6, 0.09, 0.6, '#FFB703', { dir: 'normal', grav: 4, up: 1.2 }), P('ember', 7, 2.2, 0.8, 0.06, 0.8, '#ED450C', { dir: 'normal', grav: 1, up: 0.8 })],
    trail: P('ember', 1, 0.6, 1, 0.08, 0.8, '#FF7A1A', { grav: -0.5 }),
    sinkFountain: P('ember', 14, 2, 0.6, 0.07, 1, '#FF9A2A', { dir: 'up', up: 1.4, grav: 0.4 }),
    sinkBurst: P('ember', 8, 1, 0.8, 0.05, 1.2, '#FFC24A', { dir: 'up', up: 1.1, grav: -0.2 }),
    sinkDecal: { r: 0.8, col: '#ED450C', life: 1.7, add: true, op: 0.6 },
    calm: true, quietSink: true, flash: true, // la embocada la cuenta el sol (holeSun.js)
    ribbonLook: NOVA_RIBBON, ribbonLife: 0.7,
    stamps: {
      look: NOVA_STAMP,
      wall: { kind: STAMP.own, w: 1.0, h: 1.0, life: 1.3 },
      floor: { kind: STAMP.own, w: 1.15, h: 1.15, life: 1.2 },
    },
    c2: '#ED450C',
  },
  crimson_dragon: {
    hit: [P('ember', 10, 4, 0.2, 0.16, 0.5, '#FF7A1A', { dir: 'fwd', grav: -0.5, drag: 2.5 }), P('soft', 3, 3, 0.3, 0.4, 0.4, '#E11D48', { dir: 'fwd', grow: 1.5, drag: 3 })],
    // brasas: las gordas caen y rebotan, las finas flotan
    wall: [P('ember', 13, 3.4, 0.6, 0.1, 0.75, '#FF6A14', { dir: 'normal', grav: 6, up: 1.4 }), P('ember', 8, 2.2, 0.8, 0.06, 0.95, '#FFC24A', { dir: 'normal', grav: 1.5, up: 1 })],
    trail: P('ember', 1, 0.4, 1, 0.08, 0.9, '#FF7A1A', { grav: -0.6 }),
    sinkFountain: [P('ember', 16, 2.4, 0.55, 0.08, 1.1, '#FF7A1A', { dir: 'up', up: 1.6, grav: 1.2 }), P('ember', 10, 1.6, 0.7, 0.05, 1.4, '#FFC24A', { dir: 'up', up: 1.3, grav: -0.3 })],
    sinkBurst: P('ember', 12, 1.8, 0.8, 0.06, 1.1, '#FF9A2A', { dir: 'up', up: 1.2, grav: 0.4 }), // con el rugido
    sinkDecal: { r: 0.7, col: '#FF7A1A', life: 1.6, add: true, op: 0.55 },
    calm: true, quietSink: true, // la embocada la cuenta la cabeza (holeDragon.js)
    ribbonLook: DRAGON_RIBBON, ribbonLife: 0.75,
    stamps: {
      wall: { kind: STAMP.claws, w: 0.95, h: 0.86, life: 1.55 },
      floor: { kind: STAMP.claws, w: 1.0, h: 1.0, life: 1.4 },
    },
    c2: '#FF7A1A', ring: 0xff7a1a,
  },
  // Criónova: placa de hielo con púas, corona en el muro y flor de cristales en el hoyo (crionova.js)
  ice: {
    hit: [P('shard', 10, 4, 0.7, 0.1, 0.6, '#7FD6FF', { grav: 6 })],
    wall: [P('flake', 9, 2.8, 0.7, 0.09, 0.7, '#E8FBFF', { dir: 'normal', grav: 2.5, up: 0.8, spin: 4 }), P('shard', 6, 3, 0.6, 0.07, 0.45, '#7FD6FF', { dir: 'normal', grav: 5, up: 0.6 })],
    sinkFountain: P('flake', 14, 1.6, 0.6, 0.09, 1.1, '#E8FBFF', { dir: 'up', up: 1.3, grav: 0.9, spin: 4 }),
    sinkBurst: P('flake', 10, 1.4, 0.9, 0.08, 1, '#FFFFFF', { dir: 'up', up: 0.9, grav: 0.8, spin: 4 }),
    ground: { slabs: ICE_SLABS, lifetime: 3.2 },
    calm: true, quietSink: true, flash: true,
    stamps: {
      wall: { kind: STAMP.iceCrown, w: 1.52, h: 1.32, life: 1.6 },
      floor: { kind: STAMP.iceCrown, w: 1.4, h: 1.22, life: 1.6 },
    },
    c2: '#7FD6FF',
  },
  holo: {
    hit: [P('streak', 6, 4, 0.9, 0.3, 0.35, 'rainbow', { dir: 'fwd', drag: 3, spin: 0 })],
    trail: P('spark', 1, 0.3, 1, 0.07, 0.6, 'rainbow', { grav: 0.5 }),
    c2: 'rainbow',
  },
  // Bolas míticas con piezas propias: `envelope` (capa envolvente), `ribbonLook` (estela con su fragmento), `ground`
  // (rastro en el suelo), `stamps` (marcas: `wall` se dobla sobre el muro, `floor`, `sink`, `beam` de pie), `solids`
  // (trozos con física), `sheet` (corona y ola de líquido), `ghosts`, `souls`, `jellies`, `rings`, `jets` (chorrillos en reposo), `rest`
  // (reposo), `sinkPull` (lo que se traga el hoyo), `moments` (reacciona a todos los momentos), `calm` (con «reducir
  // movimiento», sin anillos ni destellos) y `quietSink` (la embocada la cuentan las piezas: sin anillos ni destellos).
  // De las legendarias: `stamps.look` (dibujo propio de la marca) y `flash` (fogonazos con tope por segundo).
  // Horizonte ABSORBE: todo va hacia dentro; solo suelta algo hacia fuera en el anillo del golpe y al cerrarse el hoyo.
  event_horizon: {
    hit: [P('soft', 14, 5, 0, 0.16, 0.13, 'secondary', { dir: 'in', drag: 0 })], // implosión de 0,12 s
    hitEcho: { at: 0.12, size: 1.3, speed: 3 }, // y después sale el anillo violeta
    ringAfter: true,
    wall: [P('spark', 12, 2.4, 0, 0.09, 0.34, '#FFB25C', { dir: 'in', drag: 0.3 }), P('ember', 8, 2.2, 0, 0.08, 0.4, '#C08BFF', { dir: 'in', drag: 0.3, rad: 1.3 })],
    lip: [P('streak', 7, 3.5, 0, 0.22, 0.2, '#7A5CFF', { dir: 'in', drag: 0.4 })],
    trail: P('spark', 1, 0.9, 0.4, 0.09, 0.7, '#E9DCFF', { dir: 'in', att: 6 }), // estrellas sueltas
    roll: P('spark', 1, 1.2, 1, 0.07, 0.5, '#FFB25C', { dir: 'in', att: 8 }),
    rest: { rate: 5, spec: P('ember', 1, 0.5, 0, 0.07, 0.9, '#FFB25C', { dir: 'in', att: 7, drag: 0.4 }) }, // motas que caen
    sinkFountain: P('spark', 16, 1.6, 0, 0.1, 0.6, '#FFD9A8', { dir: 'in', flat: true, att: 9, rad: 1.6, drag: 0.4 }),
    sinkBurst: P('ember', 12, 1.8, 0, 0.09, 0.6, '#B98BFF', { dir: 'in', flat: true, att: 10, rad: 1.8, drag: 0.4 }),
    // hasta que se cierra, el hoyo sigue tragando motas
    sinkPull: { rate: 48, until: 1.2, a: P('spark', 1, 1.5, 0, 0.09, 0.5, '#FFB25C', { dir: 'in', flat: true, att: 12, rad: 1.7, drag: 0.3 }), b: P('ember', 1, 1.5, 0, 0.08, 0.5, '#A97BFF', { dir: 'in', flat: true, att: 12, rad: 1.9, drag: 0.3 }) },
    sinkEnd: 1.55,
    attractRoll: true, attractSink: true, c2: '#FF4D8D', ring: 0x7a5cff,
    envelope: true, moments: true, calm: true, quietSink: true, ribbonLook: HORIZON_RIBBON, ribbonLife: 0.65,
    stamps: {
      wall: { kind: STAMP.vortex, w: 1.1, h: 0.92, life: 1.35 },
      floor: { kind: STAMP.vortex, w: 1.3, h: 1.3, life: 0.9 },
      sink: { kind: STAMP.vortex, w: 2.3, h: 2.3, life: 1.7 },
    },
  },
  // Midas TRANSFORMA: solo rastro en el suelo, choque y hoyo. El oro es líquido con peso y las monedas, sólidas.
  midas_touch: {
    wall: [P('spark', 5, 1.6, 0.7, 0.1, 0.4, '#FFF1B8', { dir: 'normal', up: 0.8, grav: 2 })],
    sinkFountain: P('spark', 12, 2.2, 0.35, 0.1, 0.9, '#FFE9A0', { dir: 'up', up: 2.2, grav: 3 }),
    sinkBurst: P('spark', 8, 1.6, 0.5, 0.09, 0.8, '#FFF1B8', { dir: 'up', up: 1.8, grav: 2.5 }),
    ground: { look: 'midas_touch', map: 'skins/fx/midas_trail.webp', tile: TRAIL_MAX_WIDTH * 3.27, lifetime: 3.4 },
    calm: true, quietSink: true, sheet: 'gold',
    solids: [
      { kind: 'coin', max: [0, 14, 22], wall: 6, sink: 13, size: 0.058, life: 1.6 },
      { kind: 'drop', max: [0, 0, 26], wall: 9, sink: 14, size: 0.021, life: 1.1 },
    ],
    stamps: {
      wall: { kind: STAMP.gold, w: 0.86, h: 0.86, life: 1.7 },
      floor: { kind: STAMP.gold, w: 1.1, h: 1.1, life: 1.6 },
      sink: { kind: STAMP.gold, w: 1.55, h: 1.55, life: 1.75, hole: true },
      beam: { kind: STAMP.beam, w: 1.2, h: 1.15, life: 1.4 },
    },
    c2: '#B8860B',
  },
  // Platino ORDENA: medallones en el suelo, escudo de hexágonos y aros que encajan.
  prestigio_platino: {
    wall: [P('spark', 7, 2.4, 0.7, 0.1, 0.35, '#E9FFFB', { dir: 'normal' })],
    sinkFountain: P('spark', 12, 1.6, 0.25, 0.09, 1, '#E9FFFB', { dir: 'up', up: 1.6, drag: 0.8 }),
    sinkBurst: P('spark', 8, 1.2, 0.4, 0.1, 0.8, '#FFD9F4', { dir: 'up', up: 1.4, drag: 0.8 }),
    ground: { look: 'prestigio_platino', map: 'skins/fx/platino_trail.webp', tile: TRAIL_MAX_WIDTH * 2.29, lifetime: 2.8 },
    calm: true, quietSink: true, rings: true,
    solids: [{ kind: 'crystal', max: [0, 12, 22], wall: 13, sink: 0, size: 0.042, life: 1.0 }],
    stamps: {
      wall: { kind: STAMP.hex, w: 1.1, h: 1.0, life: 1.1 },
      floor: { kind: STAMP.hex, w: 1.3, h: 1.3, life: 1.1 },
      beam: { kind: STAMP.prism, w: 1.15, h: 1.6, life: 1.7 },
    },
    c2: '#FFFFFF',
  },
  // Skins de la colección nueva (docs: ideas_skins/_plan/spec-skins.md). Sprites del atlas actual (sin E4).
  // Campos extra (solo estas skins): `rot` del sprite ('fan' estrella, 'rand', 'vert' rayo vertical),
  // `flat` (ráfaga en el plano del suelo), `lift` (sube el punto de emisión), `flash` (se quita con la bandera), `drop` (altura de la
  // estela, en radios bajo el centro), `wave` (onda lateral de la cinta), `hitEcho`/`sinkEcho`
  // (segundo anillo retrasado) y `rmDropSink`. sinkFountain admite una lista de emisores.
  antimatter_void: {
    // bloque inerte y pesado: esquirlas de metal y polvo que caen a plomo, sin energía ni imanes
    hit: [P('shard', 6, 2.8, 0.7, 0.11, 0.5, '#8A82A8', { grav: 9, rot: 'rand', spin: 6 }), P('soft', 3, 1, 1, 0.3, 0.45, '#4A4458', { drag: 3, grow: 1.2 })],
    wall: [P('shard', 5, 2.5, 0.5, 0.09, 0.45, '#8A82A8', { dir: 'normal', grav: 8, rot: 'rand' }), P('soft', 2, 0.8, 0.8, 0.3, 0.4, '#4A4458', { dir: 'normal', drag: 3, grow: 1.2 })],
    trail: P('shard', 1, 0.4, 0.8, 0.05, 0.5, '#6F6888', { grav: 5, rot: 'rand' }),
    sinkFountain: P('shard', 10, 2, 0.4, 0.09, 0.7, '#8A82A8', { dir: 'up', up: 3, grav: 9, rot: 'rand' }),
    sinkBurst: P('soft', 4, 1.5, 1, 0.35, 0.6, '#4A4458', { drag: 2.5, grow: 1.4 }),
    // calzada hundida, cráter y borde que se rompe (antimateria.js)
    ground: { slabs: VOID_SLABS, lifetime: 3.2 },
    calm: true, quietSink: true, flash: true,
    stamps: {
      wall: { kind: STAMP.crater, w: 1.36, h: 1.2, life: 1.6 },
      floor: { kind: STAMP.crater, w: 1.36, h: 1.2, life: 1.6 },
    },
    c2: '#4A4458',
  },
  tormenta_voltaica: {
    // estrella blanca de rayos + chispas cian (golpe de la hoja)
    hit: [P('streak', 4, 0, 0, 1, 0.18, 'secondary', { rot: 'fan', grow: 0.5, flash: true }), P('spark', 8, 5, 0.9, 0.09, 0.3, 'glow'), P('soft', 1, 0, 0, 0.9, 0.15, 'secondary')],
    wall: [P('spark', 7, 3.2, 0.7, 0.09, 0.4, 'secondary', { dir: 'normal', grav: 3 }), P('spark', 4, 1.8, 0.9, 0.12, 0.35, 'accent', { dir: 'normal', drag: 3 })],
    trail: P('spark', 1, 1.4, 1, 0.07, 0.25, 'glow', { drag: 5 }), // chispas que «crepitan»
    // la embocada la cuentan la nube y sus dos rayos (holeStorm.js): solo unas chispas del fondo
    sinkFountain: P('spark', 6, 1.6, 0.5, 0.08, 0.6, 'accent', { dir: 'up', up: 1.4, grav: 2 }),
    sinkBurst: P('spark', 7, 1.8, 0.6, 0.09, 0.5, 'secondary', { dir: 'up', up: 1.8, grav: 4 }),
    calm: true, quietSink: true, flash: true,
    ribbonLook: STORM_RIBBON, ribbonLife: 0.6,
    stamps: {
      look: STORM_STAMP,
      wall: { kind: STAMP.own, w: 1.62, h: 1.35, life: 1.05 },
      floor: { kind: STAMP.own, w: 1.62, h: 1.35, life: 1.0 },
    },
    rmDropHit: ['soft'],
    c2: '#38BDF8', ring: 0x38bdf8,
  },
  // Ánima DEJA ECOS: silenciosa y lenta; dobles que se quedan, atraviesan el muro o suben.
  anima_errante: {
    hit: [P('soft', 5, 1.4, 1, 0.24, 0.8, 'accent', { flat: true, drag: 3.5, grow: 1.2, up: 0.15 }), P('spark', 3, 1.2, 1, 0.06, 0.7, 'glow', { flat: true, up: 0.5 })],
    wall: [P('spark', 6, 1.6, 0.7, 0.07, 0.6, 'secondary', { dir: 'normal', drag: 2 }), P('spark', 3, 0.7, 0.8, 0.06, 0.9, 'accent', { dir: 'normal', drag: 1.5, up: 0.5 })],
    trail: P('spark', 1, 0.15, 1, 0.06, 0.9, '#BFEFFF', { drag: 2, grav: -0.1 }),
    rest: { rate: 2.2, spec: P('soft', 1, 0.5, 0, 0.12, 1.1, '#9FE9FF', { dir: 'in', att: 3, drag: 0.6 }) }, // volutas en órbita
    sinkFountain: [P('spark', 6, 0.8, 0.5, 0.07, 1.1, '#9FF3FF', { dir: 'up', up: 1, grav: -0.4, drag: 1 }), P('spark', 4, 0.6, 0.7, 0.06, 1.2, 'glow', { dir: 'up', up: 0.8, grav: -0.3, drag: 1 })],
    sinkBurst: P('spark', 6, 1, 0.6, 0.07, 0.8, 'secondary', { dir: 'up', up: 1.2, drag: 1 }),
    ribbonLook: SPIRIT_RIBBON, ribbonLife: 1.3,
    envelope: true, moments: true, calm: true, quietSink: true, ringAfter: true, ghosts: true, souls: true,
    stamps: {
      wall: { kind: STAMP.mist, w: 0.72, h: 0.72, life: 0.9 },
      floor: { kind: STAMP.mist, w: 1.2, h: 1.2, life: 1.3 },
      sink: { kind: STAMP.mist, w: 1.1, h: 1.1, life: 1.78, hole: true },
      beam: { kind: STAMP.aura, w: 1.0, h: 0.95, life: 1.7 },
    },
    rmNoSinkBurst: true,
    c2: '#0DE0F8',
  },
  // Marea INUNDA: corriente de agua, ola que trepa por el muro y una medusa que sube del hoyo.
  abyssal_tide: {
    hit: [P('soft', 6, 1.8, 0.9, 0.1, 0.8, 'glow', { up: 1.2, drag: 2, grav: -0.4 })],
    hitEcho: { at: 0.15, size: 1, speed: 2.4 }, // ondas concéntricas
    wall: [P('ember', 12, 3, 0.7, 0.06, 0.6, 'accent', { dir: 'normal', grav: 7, up: 1.6 })], // gotas
    trail: P('soft', 1, 0.4, 1, 0.09, 0.9, 'glow', { grav: -0.7, drag: 2 }), // burbujas
    // en reposo: burbujas y chorrillos (WaterJets)
    // géiser: columna de agua + trazos verticales
    sinkFountain: [P('soft', 8, 3.4, 0.2, 0.07, 0.8, 'accent', { dir: 'up', up: 2.4, grav: 7 }), P('streak', 4, 4, 0.06, 0.3, 0.35, 'glow', { dir: 'up', rot: 'vert', drag: 1 })],
    sinkBurst: P('spark', 5, 2, 0.7, 0.07, 0.5, 'glow', { dir: 'up', up: 1.6, grav: 5 }),
    ribbonLook: TIDE_RIBBON, ribbonLife: 1,
    envelope: true, moments: true, calm: true, quietSink: true, sheet: 'water', jellies: true, jets: true,
    stamps: {
      wall: { kind: STAMP.water, w: 1.05, h: 0.9, life: 1.1 },
      floor: { kind: STAMP.water, w: 1.3, h: 1.3, life: 1.1 },
      sink: { kind: STAMP.water, w: 1.9, h: 1.9, life: 1.75, hole: true },
    },
    rmNoSinkDecal: true,
    c2: '#4B6BFF',
  },
  // ---------------- trofeos del ranking mensual e histórico
  rank_mensual: {
    // ventisca de la cumbre: copos al rodar y al golpear
    hit: [P('flake', 8, 3.5, 0.8, 0.1, 0.6, '#ffffff', { grav: 2, spin: 4 }), P('spark', 4, 2.5, 0.8, 0.09, 0.4, '#ffe08a')],
    // picos nevados en el suelo, avalancha en el muro y cumbres en el hoyo (cima.js)
    wall: [P('flake', 12, 3, 0.8, 0.06, 0.8, '#ffffff', { dir: 'normal', grav: 2.5, up: 1, spin: 4 }), P('spark', 6, 3, 0.8, 0.08, 0.4, '#c88bff', { dir: 'normal', grav: 2, up: 0.6 })],
    sinkFountain: P('flake', 12, 1.6, 0.6, 0.055, 1.1, '#ffffff', { dir: 'up', up: 1.4, grav: 1, spin: 3 }),
    sinkBurst: P('spark', 8, 1.4, 0.6, 0.07, 0.8, '#c88bff', { dir: 'up', up: 1.4, grav: 1 }),
    ground: { pieces: 'rank_mensual', gap: 0.105, lifetime: 3 },
    calm: true, quietSink: true, flash: true,
    stamps: {
      wall: { kind: STAMP.avalanche, w: 1.15, h: 0.95, life: 1.35 },
      floor: { kind: STAMP.avalanche, w: 1.15, h: 1.15, life: 1.35 },
    },
    c2: '#ffd9f4',
  },
  rank_mensual_oro: {
    // brillo real: alfombra roja en el suelo, escudo en el muro y corona en el hoyo (holeCrown.js)
    hit: [P('coin', 7, 3.8, 0.7, 0.12, 0.8, '#ffc83d', { grav: 8, spin: 8 }), P('spark', 5, 2.5, 1, 0.1, 0.4, '#fff1d6')],
    trail: P('spark', 1, 0.4, 1, 0.08, 0.8, '#ffc83d', { grav: 1.5 }),
    wall: [P('spark', 10, 2.8, 0.7, 0.11, 0.6, '#ffd76a', { dir: 'normal', up: 0.8, grav: 2.5 }), P('spark', 5, 1.4, 0.9, 0.15, 0.7, '#fff1d6', { dir: 'normal', up: 0.4, drag: 2.5 })],
    sinkFountain: P('spark', 14, 2, 0.45, 0.09, 1, '#ffd76a', { dir: 'up', up: 1.8, grav: 2.5 }),
    sinkBurst: P('spark', 14, 2.2, 0.9, 0.09, 0.7, '#ffe9a8', { up: 0.9, grav: 2 }), // al encajar
    ground: { look: 'rank_mensual_oro', tile: 1, lifetime: 3, roll: true },
    calm: true, quietSink: true,
    stamps: {
      wall: { kind: STAMP.shield, w: 0.45, h: 0.44, life: 1.6, stand: 0.92 },
      floor: { kind: STAMP.shield, w: 0.62, h: 0.66, life: 1.4 },
    },
    c2: '#ef4444',
  },
  // Esmeralda Real: racimos de cristales en el suelo, en el muro y alrededor del hoyo (esmeralda.js)
  emerald: {
    wall: [P('shard', 9, 3.2, 0.7, 0.08, 0.55, '#3dffa8', { dir: 'normal', up: 0.9, grav: 5, spin: 6 }), P('spark', 6, 2.4, 0.8, 0.08, 0.45, '#c8ffe2', { dir: 'normal', up: 0.6, grav: 2 })],
    sinkFountain: P('spark', 10, 1.6, 0.5, 0.08, 1, '#5dffa0', { dir: 'up', up: 1.5, grav: 0.6 }),
    sinkBurst: P('spark', 8, 1.4, 0.7, 0.07, 0.8, '#a8ffcf', { dir: 'up', up: 1.2, grav: 0.8 }),
    ground: { pieces: 'emerald', gap: 0.125, lifetime: 3 },
    calm: true, quietSink: true, flash: true,
    stamps: {
      wall: { kind: STAMP.geode, w: 1.0, h: 0.80, life: 1.45 },
      floor: { kind: STAMP.geode, w: 1.0, h: 1.0, life: 1.45 },
    },
  },
  // Diamante: haz de facetas, estrella con esquirlas y anillo de rombos sobre un arcoíris (diamante.js)
  diamond: {
    wall: [P('spark', 12, 3.2, 0.7, 0.1, 0.5, '#FFFFFF', { dir: 'normal', up: 0.8, grav: 2.5 }), P('spark', 6, 2.6, 0.8, 0.08, 0.5, '#BFE6FF', { dir: 'normal', up: 0.6, grav: 2 })],
    trail: P('spark', 1, 0.35, 1, 0.08, 0.6, '#EAF8FF', { grav: 0.6 }),
    sinkFountain: P('spark', 12, 1.6, 0.4, 0.09, 1, '#F2FBFF', { dir: 'up', up: 1.8, grav: 1.6 }),
    sinkBurst: P('spark', 10, 1.6, 0.8, 0.08, 0.8, '#CFEFFF', { dir: 'up', up: 1.2, grav: 1.2 }),
    calm: true, quietSink: true, flash: true,
    ribbonLook: DIAMANTE_RIBBON, ribbonLife: 0.85,
    stamps: {
      wall: { kind: STAMP.cutStar, w: 1.1, h: 0.86, life: 1.3 },
      floor: { kind: STAMP.cutStar, w: 1.1, h: 1.1, life: 1.3 },
    },
    c2: '#6FD3F2',
  },
  // Aro de Oro: trenza de oro, astrolabio en el muro y sol entre aros en el hoyo (aroOro.js)
  prestigio_oro: {
    wall: [P('spark', 9, 3.2, 0.7, 0.1, 0.5, '#FFD76A', { dir: 'normal', up: 0.8, grav: 2.5 }), P('spark', 7, 3.4, 0.7, 0.09, 0.5, '#FF3B4E', { dir: 'normal', up: 0.8, grav: 2.5 })],
    trail: P('spark', 1, 0.35, 1, 0.08, 0.7, '#FFD76A', { grav: 0.6 }),
    sinkFountain: P('spark', 12, 1.8, 0.4, 0.09, 1, '#FFE08A', { dir: 'up', up: 1.8, grav: 1.6 }),
    sinkBurst: P('spark', 10, 1.6, 0.8, 0.08, 0.8, '#FFD76A', { dir: 'up', up: 1.2, grav: 1.2 }),
    calm: true, quietSink: true, flash: true,
    ribbonLook: ORO_RIBBON, ribbonLife: 0.85,
    stamps: {
      wall: { kind: STAMP.astrolabe, w: 0.80, h: 0.80, life: 1.3 },
      floor: { kind: STAMP.astrolabe, w: 0.85, h: 0.85, life: 1.3 },
    },
    c2: '#FFF1B8', ring: 0xffd76a,
  },
  rank_historico: {
    // flashes de fotógrafos y confeti dorado y coral
    hit: [P('spark', 5, 1.5, 1, 0.2, 0.18, '#ffffff', { drag: 4 }), P('shard', 6, 4, 0.7, 0.09, 0.7, '#ffd23f', { grav: 6, spin: 6, rot: 'rand' })],
    trail: P('spark', 1, 0.3, 1, 0.09, 0.6, '#ffd23f', { grav: 0.5 }),
    sinkFountain: [P('shard', 20, 3.5, 0.45, 0.1, 1.1, '#ffd23f', { dir: 'up', up: 4, grav: 6, spin: 8, rot: 'rand' }), P('shard', 12, 3, 0.55, 0.1, 1.1, '#ff5a6e', { dir: 'up', up: 4, grav: 6, spin: 8, rot: 'rand' })],
    c2: '#ff5a6e',
  },
};

/** Solo lectura, para tests de presupuesto. */
export const SKIN_SIG = SIG;

const ACTORS = ['sheet', 'ghosts', 'souls', 'jellies', 'rings', 'jets'];

/** Textura de un rastro de suelo (scripts/make-ground-trail.mjs, make-medallion-trail.mjs): se repite a lo largo. */
function trailTexture(path) {
  const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
  const tex = loadTexture(`${base}${path}`);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

// ---------------------------------------------------------------- clase
export class SkinFX {
  /**
   * @param {THREE.Scene} scene
   * @param {object} skin  entrada de SKINS (con `fx`, `palette`)
   * @param {{quality?: 'low'|'medium'|'high'|number, groundAt?: (x: number, z: number) => number, wallGap?: number, wallAt?: Function}} opts
   * `groundAt`: altura del suelo en (x, z). `wallGap`: distancia de la posición que llega a `onWall` a la pared.
   * `wallAt(x, z, nx, nz, out)`: muro golpeado (wallFit.fitWall); false si no es un muro fijo.
   */
  constructor(scene, skin, { quality = 'medium', groundAt = () => 0, wallGap = BALL_R, wallAt = null } = {}) {
    this.groundAt = groundAt;
    this.wallGap = wallGap;
    this.wallAt = wallAt;
    this.fit = { x: 0, z: 0, nx: 0, nz: 1, left: 9, right: 9, y0: 0, top: 0 };
    this.scene = scene;
    this.skin = skin;
    this.fx = skin.fx ?? {};
    this.sig = SIG[skin.id] ?? {};
    this.level = -1;
    this.t = 0;
    this.impact = 0; // 0..1, decae en 0.3 s (para uImpact del shader)
    this.speedN = 0; // 0..1 (para uSpeed)
    this.state = 0; // estado de skins míticas (racha 0..5, oros...)
    this.seed = 0x9e3779b9 ^ (skin.id.length * 2654435761);
    this.disposed = false;

    this.atlas = skinSpriteAtlas();
    this.particles = new AdditiveParticles(scene, this.atlas, LEVELS[2].particles);
    this.decals = new GroundDecals(scene, LEVELS[2].decals);
    this.shock = new Shockwaves(scene, 4);

    this.tmpC = new THREE.Color();
    this.cols = new Map();
    this.hexOf = new Map();
    this.accTrail = this.accRoll = this.accDecal = this.accRing = 0;
    this.sinkT = -1;
    this.sinkFlags = 0;
    this.sinkPos = new THREE.Vector3();
    this.echoT = 0; // anillo de eco pendiente (hitEcho/sinkEcho)
    this.echo = null;
    this.echoX = this.echoZ = 0;
    this.lastPos = new THREE.Vector3();
    this.rocks = null; // RockTrail (galaxy): se crea con el nivel; con movimiento reducido, solo si hace falta
    this.rocksLevel = -1;

    this.ribbon = null;
    this.ribbonSegments = 0;
    this.pointTrail = null;
    this.aura = null;
    this.shell = null;
    this.envelope = null;
    this.ground = null;
    this.groundMap = null;
    this.stamps = null;
    this.solids = [];
    this.copies = 1; // opacidad 0..1 de las copias fantasma
    this.sheet = this.ghosts = this.souls = this.jellies = this.rings = this.jets = null;
    this.holeDef = HOLE_PROPS[skin.id] ?? null; // objeto que sale del hoyo
    this.hole = null; // solo vive mientras dura la embocada
    this.holePrimer = null;
    this.sunk = false;
    this.accPull = 0;
    this.flashes = new FlashGate();
    this.lit = true; // la luz del hoyo cuenta como fogonazo
    this.rndFn = () => this.#rnd();
    this.charge = 0; // 0..1 al apuntar
    this.boostT = 0;
    this.discT = 0; // giro acumulado del disco
    this.accRest = 0;
    this.dir = new THREE.Vector3(1, 0, 0); // último sentido del avance
    this.camAt = new THREE.Vector3(0, 1, 1);
    this.disc = null;
    this.light = null;

    this.#buildSpecs();
    if (skin.id === 'event_horizon') this.#buildDisc();
    this.setLevel(quality);
  }

  // ------------------------------------------------------------ specs
  #buildSpecs() {
    const fx = this.fx, sig = this.sig, c = cellFor(this.skin);
    const pick = (table, kind) => (kind && table[kind] ? table[kind](c) : []);
    const sigOr = (key, kindSpecs) => sig[key] ?? kindSpecs;
    this.hitSpecs = sigOr('hit', pick(HIT, fx.hit === 'signature' ? 'burst' : fx.hit));
    this.hitSpecsCalm = calmList(this.hitSpecs, sig.rmDropHit);
    this.wallSpecs = sigOr('wall', pick(WALL, fx.wall === 'signature' ? 'burst' : fx.wall));
    this.wallSpecsCalm = calmList(this.wallSpecs, null);
    this.bumperSpecs = this.wallSpecs;
    this.lipSpecs = fx.lip && sig.lip ? sig.lip : fx.lip ? [P('soft', 1, 0, 0, 0.8, 0.25, 'glow'), P('spark', 6, 2.5, 0.8, 0.09, 0.3, 'white', { grav: 3 })] : [];
    const style = fx.trail?.style ?? 'default';
    this.trailSpec = style === 'ribbon_particles' || style === 'shaped' ? (sig.trail ?? P(c, 1, 0.4, 1, 0.07, 0.7, 'accent', { grav: 0.8, drag: 1.2 })) : null;
    this.rollSpec = null;
    if (fx.roll === 'glints') this.rollSpec = P('spark', 1, 0.1, 1, 0.09, 0.3, 'white', { dir: 'up' });
    else if (fx.roll === 'sparks' || fx.roll === 'signature') this.rollSpec = sig.roll ?? P(c, 1, 1.5, 0.9, 0.07, 0.35, 'accent', { up: 1.5, grav: 6 });
    this.rollRate = fx.roll === 'glints' ? 5 : 14;
    this.sinkKind = fx.sink ?? 'generic';
    const sf = this.sinkKind === 'generic' || this.sinkKind === 'tinted' ? null : (sig.sinkFountain ?? P(c, this.sinkKind === 'burst' ? 22 : 40, 3, 0.35, 0.1, 0.9, 'accent', { dir: 'up', up: 4, grav: 7 }));
    this.sinkFountain = sf ? (Array.isArray(sf) ? sf : [sf]) : null;
    this.sinkFountainCalm = sf ? calmList(this.sinkFountain, sig.rmDropSink) : null;
    this.flashSpec = P('soft', 1, 0, 0, 1.6, 0.35, 'white');
    this.flashBigSpec = P('soft', 1, 0, 0, 2.6, 0.3, 'white');
    this.sinkBurst2 = sig.sinkBurst ?? P(c, 12, 3, 0.6, 0.1, 0.7, 'accent', { dir: 'up', up: 3, grav: 6 });
    // resolver colores de antemano: `update` no debe crear Color ni arrays
    const all = [this.flashSpec, this.flashBigSpec, this.sinkBurst2, ...this.hitSpecs, ...this.wallSpecs, ...this.lipSpecs, this.trailSpec, this.rollSpec, sig.rest?.spec, sig.sinkPull?.a, sig.sinkPull?.b, ...(this.sinkFountain ?? [])];
    for (const s of all) if (s) this.#color(s.col);
    for (const k of ['rollDecal', 'sinkDecal']) if (sig[k]) this.#color(sig[k].col);
    this.#color('accent');
    this.#color('glow');
    this.ringHex = sig.ring ?? new THREE.Color(this.skin.palette.accent).getHex();
  }

  /** Color lineal [r,g,b] de la paleta, de un '#hex' o 'white'; memoizado. */
  #color(name) {
    let c = this.cols.get(name);
    if (c) return c;
    const p = this.skin.palette;
    const src = name === 'white' ? '#ffffff' : p[name] ?? (name === 'rainbow' ? '#ffffff' : name);
    this.tmpC.set(src);
    c = [this.tmpC.r, this.tmpC.g, this.tmpC.b];
    this.cols.set(name, c);
    return c;
  }

  // ------------------------------------------------------------ objetos por nivel
  setLevel(level) {
    const lv = typeof level === 'string' ? LEVEL_IDS[level] ?? 1 : Math.max(0, Math.min(2, level | 0));
    if (lv === this.level) return;
    this.level = lv;
    if (this.rocks) this.#disposeRocks(); // se recrea con el tamaño del nuevo nivel
    const L = (this.L = LEVELS[lv]);
    this.particles.setLimit(particleLimit(L.particles, L.name, this.fx.maxParticles));
    this.decals.setLimit(L.decals);

    // estela: puntos en Baja y para la estela por defecto; cinta en Media/Alta
    const style = this.fx.trail?.style ?? 'default';
    const wantRibbon = L.segments > 0 && style !== 'default' && style !== 'none';
    if (wantRibbon && this.ribbonSegments !== L.segments) {
      this.ribbon?.dispose();
      const tr = this.fx.trail;
      this.ribbon = new RibbonTrail(this.scene, {
        segments: L.segments,
        color: tr.color ?? '#ffffff',
        color2: this.sig.c2 === 'rainbow' ? null : this.sig.c2 ?? null,
        width: tr.width ?? 0.7,
        taper: tr.taper ?? 0.5,
        noise: ribbonNoise(style, reducedMotion()),
        wave: this.sig.wave ?? null,
        look: this.sig.ribbonLook ?? null,
        lifetime: this.sig.ribbonLife ?? 0.8,
        step: this.sig.ribbonLook ? 0.095 : 0.12, // unos 4,5 m: la punta se ve
      });
      this.ribbon.waveAmp = ribbonWave(this.sig.wave, reducedMotion());
      this.ribbonSegments = L.segments;
      this.ribbonStyle = style;
    } else if (!wantRibbon && this.ribbon) {
      this.ribbon.dispose();
      this.ribbon = null;
      this.ribbonSegments = 0;
    }
    if (!wantRibbon && style !== 'none' && !this.pointTrail) this.pointTrail = new Trail(this.scene, 28, this.fx.trail?.color ?? '#ffffff');
    else if (wantRibbon && this.pointTrail) {
      this.pointTrail.dispose();
      this.pointTrail = null;
    }

    this.#setPieces(L);

    // aura (Legendaria+); la capa envolvente la sustituye
    const wantAura = L.aura && !!this.fx.aura && !this.sig.envelope;
    if (wantAura && !this.aura) {
      const tex = softDotTexture();
      this.aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: this.skin.palette.glow === '#000000' ? this.skin.palette.accent : this.skin.palette.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.35 }));
      this.aura.renderOrder = 2;
      this.scene.add(this.aura);
    } else if (!wantAura && this.aura) this.#disposeAura();
    const wantShell = wantAura && L.shell;
    if (wantShell && !this.shell) {
      const col = this.#color('accent');
      this.shell = new THREE.Mesh(
        new THREE.SphereGeometry(BALL_R * 1.3, 20, 14),
        fxMaterial({
          uniforms: { uColor: { value: new THREE.Color(col[0], col[1], col[2]) }, uK: { value: 0.5 } },
          vertexShader: 'varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
          fragmentShader: 'uniform vec3 uColor; uniform float uK; varying vec3 vN; void main(){ float f = pow(1.0 - abs(vN.z), 3.0); gl_FragColor = vec4(uColor * f * uK * 2.0, f * uK); }',
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        }),
      );
      this.shell.frustumCulled = false;
      this.scene.add(this.shell);
    } else if (!wantShell && this.shell) this.#disposeShell();
    if (this.sunk && this.holeDef) this.#showAura(false);

    // luz puntual de embocada: solo Alta
    if (L.light && !this.light) {
      const col = this.#color('accent');
      this.light = new THREE.PointLight(new THREE.Color(col[0], col[1], col[2]), 0, 5, 2);
      this.scene.add(this.light);
    } else if (!L.light && this.light) {
      this.light.removeFromParent();
      this.light.dispose?.();
      this.light = null;
    }
    if (this.disc) this.disc.visible = lv >= 1;
  }

  /** Rastro en el suelo, capa envolvente y marcas: solo si la bola los usa y con el tamaño de la calidad. */
  #setPieces(L) {
    const { ground, envelope, stamps } = this.sig;
    if (ground) {
      this.ground?.dispose();
      if (ground.map) this.groundMap ??= trailTexture(ground.map);
      this.ground = ground.pieces ? new PieceTrail(this.scene, {
        look: ground.pieces, slots: [18, 38, 60][this.level], gap: ground.gap, segments: L.ground, groundAt: this.groundAt,
        lifetime: ground.lifetime, length: L.ground < 48 ? 3 : 8, sparkle: L.envelope > 0,
      }) : new (ground.slabs ? SlabTrail : GroundTrail)(this.scene, {
        slabs: ground.slabs, segments: L.ground, look: GROUND_LOOKS[ground.look], map: this.groundMap, groundAt: this.groundAt,
        tile: ground.tile, lifetime: ground.lifetime, length: L.ground < 48 ? 5 : 9, sparkle: L.envelope > 0, roll: ground.roll,
      });
    }
    if (envelope) {
      this.envelope?.dispose();
      this.envelope = L.envelope ? new EnvelopeShell(this.scene, { look: ENVELOPE_LOOKS[this.skin.id], full: L.envelope > 1 }) : null;
    }
    if (stamps) {
      this.stamps?.dispose();
      this.stamps = L.stamps ? new ImpactStamp(this.scene, L.stamps, stamps.look ?? STAMP_LOOKS[this.skin.id]) : null;
    }
    this.#disposeActors();
    this.#endHole();
    this.holePrimer?.dispose();
    this.holePrimer = this.holeDef && L.stamps ? new HolePrimer(this.scene, this.holeDef) : null;
    if (!L.stamps) return; // Baja: ni volumen ni seres
    const g = this.sig, lv = this.level, sc = this.scene;
    for (const d of g.solids ?? []) if (d.max[lv]) this.solids.push(Object.assign(new Solids(sc, { kind: d.kind, max: d.max[lv], groundAt: this.groundAt }), { def: d }));
    if (g.sheet) this.sheet = new LiquidSheet(sc, { water: g.sheet === 'water' });
    if (g.ghosts) this.ghosts = new GhostBalls(sc);
    if (g.souls) this.souls = new Souls(sc);
    if (g.jellies) this.jellies = new Jellies(sc);
    if (g.rings) this.rings = new RingStack(sc);
    if (g.jets) this.jets = new WaterJets(sc);
    if (g.rocks && !reducedMotion()) this.#ensureRocks(); // ya en la carga: su malla y su shader no tiran el primer golpe
  }

  #disposeActors() {
    for (const x of this.solids) x.dispose();
    this.solids.length = 0;
    for (const k of ACTORS) {
      this[k]?.dispose();
      this[k] = null;
    }
  }

  /** Saca el objeto del hoyo (Media y Alta) mirando a la cámara. */
  #startHole(x, y, z, still) {
    this.#endHole();
    if (!this.holeDef || !this.L.stamps) return;
    const dx = this.camAt.x - x, dz = this.camAt.z - z, l = Math.sqrt(dx * dx + dz * dz) || 1;
    this.hole = new HoleProp(this.scene, this.holeDef, { x, y, z, dx: dx / l, dz: dz / l, still, molds: this.holePrimer?.molds });
    this.#showAura(false); // la bola ya está dentro: el halo deja su sitio al objeto
  }

  #endHole() {
    this.hole?.dispose();
    this.hole = null;
  }

  #showAura(on) {
    if (this.aura) this.aura.visible = on;
    if (this.shell) this.shell.visible = on;
  }

  #clearActors() {
    for (const x of this.solids) x.clear();
    for (const k of ACTORS) this[k]?.clear();
  }

  /** Lanza los trozos sólidos de un choque (`wall`) o de la embocada (`sink`) desde (x, y, z) hacia (nx, ny, nz). */
  #burstSolids(key, x, y, z, nx, ny, nz, power) {
    const rm = reducedMotion(), R = this.rndFn;
    for (const s of this.solids) {
      const d = s.def, n = Math.round((d[key] ?? 0) * (0.5 + 0.5 * power) * (rm ? 0.5 : 1));
      for (let i = 0; i < n; i++) {
        const a = R() * TAU, c = Math.cos(a), sn = Math.sin(a), sz = d.size * (0.8 + 0.45 * R()), life = d.life * (0.78 + 0.22 * R());
        if (ny > 0.9) {
          // del hoyo: hacia arriba y un poco hacia fuera
          const o = 0.16 + 0.10 * R(), v = 0.25 + 0.75 * R();
          s.spawn(x + c * o, y + 0.05, z + sn * o, c * v, 2 + 1.7 * R(), sn * v, sz, life, R);
        } else {
          // del muro: abanico pegado a la cara que se separa hacia la bola
          const out = 0.5 + 1.3 * R(), side = (R() - 0.5) * 2.8 * (0.5 + 0.5 * power);
          s.spawn(x + nx * 0.05 + nz * c * 0.13, y + sn * 0.09, z + nz * 0.05 - nx * c * 0.13, nx * out + nz * side, 0.7 + 2.1 * R(), nz * out - nx * side, sz, life, R);
        }
      }
    }
  }

  /** Muro del choque en `this.fit` (cara, extremos, suelo y canto); false si no hay muro fijo donde pegar nada. */
  #fitWall(pos, n) {
    const f = this.fit, g = this.wallGap;
    if (n.y > 0.9) return false;
    if (this.wallAt) {
      if (!this.wallAt(pos.x, pos.z, n.x, n.z, f)) return false;
    } else {
      f.x = pos.x - n.x * g; f.z = pos.z - n.z * g;
      f.nx = n.x; f.nz = n.z; f.left = f.right = 9;
    }
    f.y0 = this.groundAt(f.x + f.nx * 0.03, f.z + f.nz * 0.03);
    f.top = Math.max(f.y0 + 0.05, this.groundAt(f.x - f.nx * WALL_VIEW_D / 2, f.z - f.nz * WALL_VIEW_D / 2) + WALL_VIEW_H);
    return true;
  }

  /** Marca pegada al muro de `this.fit`, a la altura de la bola. */
  #wallStamp(def, y, power) {
    if (!def || !this.stamps) return;
    const f = this.fit, face = f.top - f.y0;
    // `stand`: entera en la cara del muro y a su medida; el número dice hasta dónde baja el dibujo (1 = todo el semialto)
    const k = def.stand ? Math.min(1.3, Math.max(0.6, face / WALL_VIEW_H)) : 0.7 + 0.3 * power;
    const cy = def.stand ? f.y0 + (def.h * k * def.stand) / 2 : Math.min(f.top - 0.08, Math.max(f.y0 + 0.1, y));
    this.stamps.emitWall(def.kind, f.x, cy, f.z, f.nx, f.nz, def.w * k, def.h * k, def.life, this.#rnd() * 40, cy - f.y0, f.top - cy, WALL_VIEW_D, f.left, f.right, this.#quiet());
  }

  /** 1 si la marca sale sin fogonazo porque acaba de haber otro. */
  #quiet() {
    return this.sig.flash && !this.flashes.ok(this.t) ? 1 : 0;
  }

  /** Marca en el suelo (o de pie, si la normal es horizontal). En el suelo, `y` sale del terreno. */
  #stamp(def, x, y, z, nx = 0, ny = 1, nz = 0) {
    if (!def || !this.stamps) return;
    if (ny > 0.9) y = this.groundAt(x, z);
    this.stamps.emit(def.kind, x, y, z, nx, ny, nz, def.w, def.h, def.life, this.#rnd() * 40, def.hole ? (CUP_R * 2) / def.w : this.#quiet());
  }

  #disposeRocks() {
    this.rocks?.dispose();
    this.rocks = null;
  }

  #ensureRocks() {
    const cfg = this.sig.rocks;
    this.rocks = new RockTrail(this.scene, {
      level: this.level,
      rate: cfg.rate,
      hot: cfg.hot,
      seed: this.seed,
      onHot: (x, y, z) => this.#emitAll(cfg.hotSpecs, x, y, z, 0, 0, 0, 1),
      onTail: (x, y, z, dx, dz) => this.#emitAll(cfg.tailSpecs, x, y, z, dx, 0, dz, 1),
      onStreak: (x, y, z, dx, dz) => this.#emitAll(cfg.streakSpecs, x, y, z, dx, 0, dz, 1),
    });
  }

  #disposeAura() {
    this.aura.removeFromParent();
    this.aura.material.map?.dispose();
    this.aura.material.dispose();
    this.aura = null;
  }

  #disposeShell() {
    this.shell.removeFromParent();
    this.shell.geometry.dispose();
    this.shell.material.dispose();
    this.shell = null;
  }

  #buildDisc() {
    const p = this.skin.palette;
    const c = (h) => new THREE.Color(h);
    const mat = fxMaterial({
      uniforms: { uTime: { value: 0 }, uGrow: { value: 0 }, uCharge: { value: 0 }, c0: { value: c(p.glow) }, c1: { value: c(p.accent) }, c2: { value: c(p.secondary) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uTime, uGrow, uCharge; uniform vec3 c0, c1, c2; varying vec2 vUv;
        ${FX_GLSL}
        void main(){
          vec2 q = vUv - 0.5; float r = length(q) * 2.0; float a = atan(q.y, q.x);
          // tres brazos en espiral que caen hacia dentro, como el disco pintado en la bola
          float arms = 0.5 + 0.5 * sin(a * 3.0 + log(max(r, 0.05)) * 13.0 + uTime * 3.2);
          float n = arms * arms * (0.6 + 0.8 * vn(vec2(cos(a) * 3.0 + r * 9.0, sin(a) * 3.0 + uTime)));
          float band = smoothstep(0.3, 0.45, r) * (1.0 - smoothstep(0.75, 1.0, r));
          vec3 col = mix(c0, c1, smoothstep(0.35, 0.6, r)); col = mix(col, c2, smoothstep(0.6, 1.0, r));
          float k = band * (0.45 + 0.8 * n);
          // anillo de fotones: solo a potencia máxima (con el disco encogido queda pegado a la bola)
          float ph = exp(-sq((r - 0.53) / 0.032)) * smoothstep(0.85, 1.0, uCharge);
          gl_FragColor = compose(sc(0.13, 0.05, 0.26), max(k * 0.55, ph * 0.6), col * k * (0.7 + 0.35 * uGrow) + vec3(1.0, 0.97, 0.92) * ph * 1.5);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true,
    });
    this.disc = new THREE.Mesh(new THREE.RingGeometry(BALL_R * 1.2, BALL_R * 3.4, 48, 1), mat);
    this.disc.rotation.x = -Math.PI / 2 + 0.26; // inclinado 15°
    this.disc.frustumCulled = false;
    this.scene.add(this.disc);
  }

  // ------------------------------------------------------------ RNG de render
  #rnd() {
    let s = this.seed;
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    this.seed = s;
    return (s >>> 0) / 4294967296;
  }

  // ------------------------------------------------------------ emisión
  /** Emite un emisor declarativo en (x,y,z) con dirección unitaria (dx,dy,dz). */
  #emit(spec, x, y, z, dx, dy, dz, power = 1) {
    const rm = reducedMotion();
    let n = Math.max(1, Math.round(spec.n * (0.5 + 0.5 * power)));
    if (rm) n = reducedCount(n);
    const speedK = rm ? REDUCED_SPEED : 1;
    const rainbow = spec.col === 'rainbow';
    const col = rainbow ? null : this.#color(spec.col);
    const cell = SKIN_SPRITES[spec.cell] ?? 0;
    const dir = spec.dir;
    const sx = dir === 'back' ? -dx : dir === 'up' ? 0 : dx;
    const sy = dir === 'back' ? -dy : dir === 'up' ? 1 : dy;
    const sz = dir === 'back' ? -dz : dir === 'up' ? 0 : dz;
    const spread = spec.spread;
    if (spec.lift) y += spec.lift; // sprites grandes: que no se corten con el suelo
    const flatK = spec.flat ? 0.15 : 1; // ráfaga casi horizontal (anillo de niebla)
    const rotMode = spec.rot;
    for (let i = 0; i < n; i++) {
      const u = this.#rnd() * 2 - 1, a = this.#rnd() * TAU, s = Math.sqrt(1 - u * u);
      const rx = s * Math.cos(a), ry = u * flatK, rz = s * Math.sin(a);
      // giro inicial del sprite en pantalla: estrella repartida, al azar o vertical (rayo/chorro)
      const rot0 = rotMode === 'fan' ? (i / n) * Math.PI + (this.#rnd() - 0.5) * 0.3
        : rotMode === 'rand' ? this.#rnd() * TAU
          : rotMode === 'vert' ? Math.PI / 2 + (this.#rnd() - 0.5) * 0.5 : 0;
      const sp = spec.speed * speedK * (0.6 + 0.4 * this.#rnd());
      let r, g, b;
      if (rainbow) {
        this.tmpC.setHSL(i / n, 1, 0.6);
        r = this.tmpC.r; g = this.tmpC.g; b = this.tmpC.b;
      } else {
        r = col[0]; g = col[1]; b = col[2];
      }
      const size = spec.size * (0.7 + 0.6 * this.#rnd());
      const life = spec.life * (0.7 + 0.6 * this.#rnd());
      const spin = spec.spin * (this.#rnd() * 2 - 1);
      if (dir === 'in') {
        // nace en un anillo alrededor del punto y cae hacia él
        const rad = (0.5 + 0.5 * this.#rnd()) * (spec.rad ?? 1);
        this.particles.emit(cell, x + rx * rad, y + ry * rad * 0.6, z + rz * rad, -rx * sp, -ry * sp * 0.6, -rz * sp, size, life, r, g, b, spec.grav, spec.drag, spec.grow, spin, spec.att, rot0);
      } else {
        const vx = (sx * (1 - spread) + rx * spread) * sp;
        const vy = (sy * (1 - spread) + ry * spread) * sp + spec.up;
        const vz = (sz * (1 - spread) + rz * spread) * sp;
        this.particles.emit(cell, x, y, z, vx, vy, vz, size, life, r, g, b, spec.grav, spec.drag, spec.grow, spin, spec.att, rot0);
      }
    }
  }

  #emitAll(list, x, y, z, dx, dy, dz, power) {
    for (let i = 0; i < list.length; i++) this.#emit(list[i], x, y, z, dx, dy, dz, power);
  }

  #ring(x, z, size = 0.8, speed = 2.5) {
    if (this.sig.calm && reducedMotion()) return;
    this.shock.emit(x, z, this.ringHex, size, speed, this.groundAt(x, z));
  }

  /** Programa un segundo anillo (eco) `e.at` segundos después; sustituye al pendiente. */
  #queueEcho(e, x, z) {
    if (!e) return;
    this.echo = e;
    this.echoT = e.at;
    this.echoX = x;
    this.echoZ = z;
  }

  /** Mancha a la altura del terreno. */
  #decal(x, z, d, scale = 1) {
    const c = this.#color(d.col);
    this.decals.emit(x, this.groundAt(x, z), z, d.r * scale, c[0], c[1], c[2], d.life, d.add, d.op);
  }

  // ------------------------------------------------------------ eventos
  /** `power` 0..1; `dir` unitario en el sentido del tiro. */
  onHit(power, pos, dir) {
    this.impact = 1;
    const p = Math.max(0, Math.min(1, power));
    const rm = reducedMotion();
    if (this.fx.hit && this.fx.hit !== 'generic' && !this.sig.ringAfter) this.#ring(pos.x, pos.z, 0.5 + p * 0.8, 3);
    this.#queueEcho(echoRing(this.sig.hitEcho, rm), pos.x, pos.z);
    this.#emitAll(hitList(this.hitSpecs, this.hitSpecsCalm, rm), pos.x, pos.y, pos.z, dir.x, dir.y, dir.z, p);
    this.dir.set(dir.x, 0, dir.z);
    this.ground?.cut();
    if (this.ghosts && !rm) this.ghosts.release(pos.x, pos.y, pos.z, dir.x * 0.12, 0.10, dir.z * 0.12, 1.2, 0.2); // el doble se queda en el punto de tiro
  }

  /** `normal` unitaria de la pared contra la que choca. */
  onWall(strength, pos, normal) {
    this.impact = Math.max(this.impact, Math.min(1, strength));
    const wr = this.sig.wallRing;
    const rm = reducedMotion();
    if (wr && strength > 0.3 && !rm) this.#ring(pos.x, pos.z, wr.size, wr.speed);
    this.#emitAll(hitList(this.wallSpecs, this.wallSpecsCalm, rm), pos.x, pos.y, pos.z, normal.x, normal.y, normal.z, Math.min(1, strength));
    this.ground?.cut(); // el rastro dobla la esquina en dos tramos
    const st = this.sig.stamps;
    if (!st) return;
    const p = Math.min(1, strength), f = this.fit;
    if (!this.#fitWall(pos, normal)) {
      this.#stamp(st.floor, pos.x, pos.y, pos.z);
      return;
    }
    this.#wallStamp(st.wall, pos.y, p);
    if (this.souls) this.ribbon?.sever(); // la seda se deshace y deja sitio al fantasma
    else if (this.sig.ribbonLook) this.ribbon?.hurry((this.sig.ribbonLife ?? 0.8) * 0.45);
    for (const s of this.solids) s.setWall(f.x, f.z, f.nx, f.nz, f.top);
    this.#burstSolids('wall', f.x, pos.y, f.z, f.nx, 0, f.nz, p);
    if (rm) return;
    if (this.sig.rocks && this.level > 0) {
      if (!this.rocks) this.#ensureRocks();
      this.rocks.burst(f.x, pos.y, f.z, f.nx, f.nz, Math.round(this.sig.rocks.wall * (0.4 + 0.6 * p)));
    }
    if (this.sig.sheet === 'water') this.sheet?.wave(f.x, f.y0, f.z, f.nx, f.nz, f.top - f.y0, f.left, f.right, this.#rnd() * 40);
    if (this.souls) {
      if (this.L.envelope < 2) this.ghosts?.clear(); // en Media, a la vez no caben en el presupuesto
      this.souls.burst(f.x + f.nx * 0.06, this.groundAt(pos.x, pos.z), f.z + f.nz * 0.06, f.nx, f.nz); // un alma pequeña, como las del hoyo
    }
  }

  onBumper(pos) {
    this.impact = 1;
    if (this.fx.wall && this.fx.wall !== 'generic') this.#ring(pos.x, pos.z, 0.7, 3.2);
    this.#emitAll(this.bumperSpecs, pos.x, pos.y, pos.z, 0, 1, 0, 1);
    this.ground?.cut();
    this.#stamp(this.sig.stamps?.floor, pos.x, pos.y, pos.z);
  }

  /** Bola en el labio del hoyo sin entrar. */
  onLip(pos) {
    if (!this.lipSpecs.length || (this.sig.calm && reducedMotion())) return;
    this.#emitAll(this.lipSpecs, pos.x, pos.y + 0.1, pos.z, 0, 1, 0, 1);
    this.#ring(pos.x, pos.z, 0.5, 4);
  }

  // ------------------------------------------------------------ momentos de la partida (solo bolas con `moments`)
  /** Potencia 0..1 mientras se apunta; 0 al soltar o cancelar. Se llama en cada fotograma. */
  onCharge(power, yaw = null) {
    this.charge = this.sig.moments ? Math.max(0, Math.min(1, power)) : 0;
    if (this.charge > 0 && yaw !== null) this.dir.set(Math.sin(yaw), 0, -Math.cos(yaw));
  }

  /** Despega por el labio de una rampa. */
  onLaunch() {
    this.ground?.cut();
  }

  /** Vuelve a tocar el suelo; `strength` 0..1. */
  onLand(pos, strength) {
    this.ground?.cut();
    if (!this.sig.moments || strength < 0.15) return;
    this.impact = Math.max(this.impact, strength);
    this.#ring(pos.x, pos.z, 0.4 + strength * 0.7, 3);
    this.#stamp(this.sig.stamps?.floor, pos.x, pos.y, pos.z);
  }

  /** Pisa un acelerador: la capa envolvente sube un tramo. */
  onBoost() {
    if (this.sig.moments) this.boostT = BOOST_SECONDS;
  }

  /** Suelo que pisa: 'grass' | 'sand' | 'ice'. Lo usarán los rastros de suelo que cambien con él. */
  onSurface(kind) {
    this.surface = kind;
  }

  /** Cae al agua, lava, agujero o fuera en `pos`: despedida corta; nada queda colgado al volver la bola a su sitio. */
  onHazard(kind, pos) {
    this.ground?.clear();
    if (!this.sig.moments) return;
    this.ribbon?.clear();
    this.envelope?.clear();
    this.ghosts?.clear();
    this.#emitAll(hitList(this.hitSpecs, this.hitSpecsCalm, reducedMotion()), pos.x, pos.y, pos.z, 0, 1, 0, 1);
    this.#ring(pos.x, pos.z, 0.9, 2.5);
  }

  /** Cruza un portal o entra en un tubo: la estela se corta en `from` y renace en `to`. */
  onPortal(from, to) {
    this.ground?.cut();
    if (!this.sig.moments) return;
    this.ribbon?.clear();
    const list = hitList(this.wallSpecs, this.wallSpecsCalm, reducedMotion());
    this.#emitAll(list, from.x, from.y, from.z, 0, 1, 0, 1);
    this.#emitAll(list, to.x, to.y, to.z, 0, 1, 0, 1);
  }

  /** La bola se para: la capa vuelve a reposo. */
  onRest() {
    this.boostT = 0;
  }

  /** Embocada: secuencia cinemática de ~1.2 s en `update`. */
  onSink(cup) {
    const k = this.sinkKind;
    this.sinkPos.copy(cup);
    this.sinkT = 0;
    this.sinkFlags = 0;
    this.sunk = true;
    this.accPull = 0;
    if (k === 'generic') return;
    const rm = reducedMotion(), quiet = this.sig.quietSink === true;
    if (!quiet) this.#ring(cup.x, cup.z, 1.1, 2);
    this.#queueEcho(echoRing(this.sig.sinkEcho, rm), cup.x, cup.z);
    if (this.sinkFountain) this.#emitAll(hitList(this.sinkFountain, this.sinkFountainCalm, rm), cup.x, cup.y + 0.1, cup.z, 0, 1, 0, 1);
    if (k === 'cinematic' || k === 'transform') {
      if (!rm && !quiet) this.#emit(this.flashSpec, cup.x, cup.y + 0.3, cup.z, 0, 1, 0, 1);
      if (this.sig.sinkDecal && sinkDecalAllowed(this.sig, rm)) this.#decal(cup.x, cup.z, this.sig.sinkDecal);
    }
    this.#startHole(cup.x, this.groundAt(cup.x, cup.z), cup.z, rm);
    const st = this.sig.stamps;
    if (st) {
      const gy = this.groundAt(cup.x, cup.z);
      this.envelope?.clear();
      this.ghosts?.clear();
      this.#stamp(st.sink, cup.x, cup.y, cup.z);
      this.rings?.start(cup.x, gy, cup.z);
      if (!rm) {
        if (st.beam) {
          // de pie sobre el hoyo, mirando a la cámara
          const dx = this.camAt.x - cup.x, dz = this.camAt.z - cup.z, l = Math.sqrt(dx * dx + dz * dz) || 1;
          this.#stamp(st.beam, cup.x, gy + st.beam.h / 2 - 0.02, cup.z, dx / l, 0, dz / l);
        }
        this.sheet?.crown(cup.x, gy, cup.z, this.#rnd() * 40);
        this.souls?.rise(cup.x, gy, cup.z);
        this.jellies?.rise(cup.x, gy, cup.z);
      }
      for (const x of this.solids) x.wall = null;
      this.#burstSolids('sink', cup.x, gy, cup.z, 0, 1, 0, 1);
    }
    if (this.sig.attractSink && !rm) {
      this.particles.attract.copy(cup);
      this.particles.attractOn = true;
    }
    if (this.light && !rm) {
      this.lit = !this.#quiet();
      this.light.position.set(cup.x, cup.y + 0.6, cup.z);
    }
  }

  setState(n) {
    this.state = n;
  }

  // ------------------------------------------------------------ frame
  /** `ctx` = { pos: Vector3, speed: number, moving: boolean, camera }; el llamador lo reutiliza. */
  update(t, dt, ctx) {
    const { pos, speed, moving, camera } = ctx;
    const rm = reducedMotion();
    this.t = t;
    this.impact = Math.max(0, this.impact - dt / 0.3);
    const sN = (this.speedN = Math.min(1, speed / 12));
    const gy = this.groundAt(pos.x, pos.z);
    this.particles.floorY = this.sinkT >= 0 ? this.groundAt(this.sinkPos.x, this.sinkPos.z) : gy;
    this.camAt.copy(camera.position);
    this.boostT = Math.max(0, this.boostT - dt);
    const vFx = fxSpeed(speed, this.boostT);
    if (moving) {
      const mx = pos.x - this.lastPos.x, my = pos.y - this.lastPos.y, mz = pos.z - this.lastPos.z;
      const ml = Math.sqrt(mx * mx + my * my + mz * mz);
      if (ml > 1e-4 && ml < 1.5) this.dir.set(mx / ml, my / ml, mz / ml);
    }
    if (this.ground) this.ground.update(t, dt, pos, moving && this.sinkT < 0, pos.y - gy < BALL_R + 0.08, ctx.cup ?? null, rm);
    if (this.envelope) this.envelope.update(t, dt, pos, this.dir, moving && this.sinkT < 0 ? envelopeOn(vFx) : 0, mythicOn(vFx), this.impact, rm);
    if (this.stamps) this.stamps.update(t, dt, rm);
    for (const x of this.solids) x.update(dt, ctx.cup ?? null);
    this.sheet?.update(dt);
    if (this.hole && !this.hole.update(dt, rm)) this.#endHole();
    this.rings?.update(dt, rm);
    this.souls?.update(t, dt);
    const myth = moving && !rm && !this.sunk ? mythicOn(vFx) : 0;
    if (this.ghosts) {
      // en el choque solo se ve un fantasma: las copias se desvanecen mientras dura
      const only = this.souls?.bursting;
      this.copies = only && this.L.envelope < 2 ? 0 : Math.min(1, Math.max(0, this.copies + (only ? -7 : 3) * dt));
      this.ghosts.update(t, dt, this.ribbon, moving && !rm && !this.sunk ? envelopeOn(vFx) * this.copies : 0); // copias desde el tramo Rápido
      if (this.charge > 0.05 && !moving && !rm) {
        // al cargar asoma un doble detrás de la bola
        const d = BALL_R * (0.6 + 2 * this.charge);
        this.ghosts.place(0, pos.x - this.dir.x * d, pos.y, pos.z - this.dir.z * d, 1, this.charge * 0.7);
        this.ghosts.obj.visible = true;
      }
    }
    if (this.jellies) this.jellies.update(t, dt, this.ribbon, this.L.envelope > 1 ? myth : 0, this.state >= 3 ? 3 : 2);
    // en reposo la bola rezuma: hilos de agua finos en sitios al azar, más al cargar el tiro
    if (this.jets) this.jets.update(dt, pos, gy, moving || rm || this.sunk ? 0 : 1 + this.charge * 1.5, this.rndFn);

    if (this.ribbon) {
      this.ribbon.mat.uniforms.uNoise.value = ribbonNoise(this.ribbonStyle, rm); // sigue la bandera si cambia en caliente
      this.ribbon.waveAmp = ribbonWave(this.sig.wave, rm);
      this.ribbon.update(t, dt, pos, moving, camera.position);
      if (this.sig.ribbonLook) {
        this.ribbon.mat.uniforms.uFade.value = ribbonFade(vFx) * (this.sinkT >= 0 ? Math.max(0, 1 - this.sinkT / 0.3) : 1); // el hoyo se la traga
        if (rm) this.ribbon.mat.uniforms.uTime.value = 0;
      }
    }
    if (this.pointTrail) this.pointTrail.update(pos, moving);

    // aura: escala con la velocidad; las míticas «laten»
    if (this.aura) {
      const pulse = this.fx.aura === 'pulse' && !rm ? 0.15 * Math.sin(t * 3) : 0;
      this.aura.position.copy(pos);
      this.aura.scale.setScalar(BALL_R * (4 + sN * 2 + pulse * 4));
      this.aura.material.opacity = 0.3 + sN * 0.25 + this.impact * 0.3 + pulse;
    }
    if (this.shell) {
      this.shell.position.copy(pos);
      this.shell.material.uniforms.uK.value = 0.45 + sN * 0.4 + this.impact * 0.4;
    }
    if (this.disc) {
      this.disc.position.copy(pos);
      const fast = 1 + this.charge * 3 + this.state * 0.2;
      this.discT += dt * fast;
      if (!rm) this.disc.rotation.z += dt * 1.2 * fast;
      this.disc.material.uniforms.uTime.value = rm ? STILL_TIME : this.discT;
      this.disc.material.uniforms.uCharge.value = this.charge;
      this.disc.material.uniforms.uGrow.value = Math.min(1, this.state / 5);
      this.disc.scale.setScalar((1 + this.state * 0.08) * (1 - this.charge * 0.3) * (this.sunk && ctx.cup ? Math.max(1e-3, this.sinkT < 0 ? 0 : 1 - this.sinkT / 0.3) : 1)); // el hoyo se lo traga
    }
    this.particles.attract.copy(this.sinkT >= 0 && this.sinkT < (this.sig.sinkEnd ?? 0.8) && this.sig.attractSink ? this.sinkPos : pos);
    this.particles.attractOn = !rm && (this.sig.attractRoll === true || (this.sinkT >= 0 && this.sinkT < (this.sig.sinkEnd ?? 0.8)));

    // emisores continuos
    if (moving && speed > 0.5 && !rm) {
      // E1: en skins con maxParticles, los continuos dejan libre la mitad del pool para los eventos
      const open = continuousOpen(this.particles.n, this.particles.limit, this.fx.maxParticles);
      if (this.trailSpec && open) {
        this.accTrail += dt * trailRate(this.fx.trailRate, speed);
        while (this.accTrail >= 1) {
          this.accTrail -= 1;
          this.#emit(this.trailSpec, pos.x, pos.y - BALL_R * (this.trailSpec.drop ?? 0.4), pos.z, 0, 0, 0, 0.6);
        }
      }
      if (this.rollSpec && open && speed > (this.fx.roll === 'glints' ? 1 : 3)) {
        this.accRoll += dt * this.rollRate * (0.5 + sN);
        while (this.accRoll >= 1) {
          this.accRoll -= 1;
          const rx = (this.#rnd() - 0.5) * BALL_R, rz = (this.#rnd() - 0.5) * BALL_R;
          const up = this.fx.roll === 'glints';
          this.#emit(this.rollSpec, pos.x + rx, pos.y + (up ? BALL_R * 0.9 : -BALL_R * 0.8), pos.z + rz, 0, 1, 0, 1);
        }
      }
      const rr = this.sig.rollRing;
      if (rr && speed > 1.5) {
        this.accRing += dt;
        if (this.accRing >= rr.every) {
          this.accRing = 0;
          // E3: como mucho 2 anillos vivos (el pool de 4 es compartido con los eventos)
          if (this.shock.activeCount() < 2) this.#ring(pos.x, pos.z, rr.size, rr.speed);
        }
      }
      const rd = this.sig.rollDecal;
      if (rd && speed > 1.5) {
        this.accDecal += dt;
        if (this.accDecal >= rd.every) {
          this.accDecal = 0;
          this.#decal(pos.x, pos.z, rd, rd.grows ? 1 + this.state * 0.4 : 1);
        }
      }
    }

    // reposo: motas sueltas
    const rs = this.sig.rest;
    if (rs && !moving && !rm && this.sinkT < 0) {
      this.accRest += dt * rs.rate * (1 + this.charge * 2);
      while (this.accRest >= 1) {
        this.accRest -= 1;
        this.#emit(rs.spec, pos.x, pos.y, pos.z, 0, 0, 0, 1);
      }
    }

    // anillo de eco pendiente (golpe/embocada); con la bandera nunca se programa
    if (this.echo) {
      this.echoT -= dt;
      if (this.echoT <= 0) {
        if (!rm) this.#ring(this.echoX, this.echoZ, this.echo.size, this.echo.speed);
        this.echo = null;
      }
    }

    // secuencia de embocada
    if (this.sinkT >= 0) {
      this.sinkT += dt;
      const st = this.sinkT, k = this.sinkKind, sp = this.sinkPos;
      if ((k === 'cinematic' || k === 'transform') && !(this.sinkFlags & 1) && st > 0.35) {
        this.sinkFlags |= 1;
        if (!rm && !this.sig.quietSink) this.#ring(sp.x, sp.z, 1.6, 1.8);
        if (sinkBurstAllowed(this.sig, rm)) this.#emit(this.sinkBurst2, sp.x, sp.y + 0.1, sp.z, 0, 1, 0, 1);
      }
      if (k === 'transform' && !(this.sinkFlags & 2) && st > 0.8) {
        this.sinkFlags |= 2;
        if (!rm && !this.sig.quietSink) this.#emit(this.flashBigSpec, sp.x, sp.y + 0.3, sp.z, 0, 1, 0, 1);
      }
      if (this.light) this.light.intensity = !rm && this.lit && st < 0.4 ? 6 * (1 - st / 0.4) : 0;
      const pull = this.sig.sinkPull;
      if (pull && !rm && st < pull.until) {
        this.accPull += dt * pull.rate * (0.4 + st);
        while (this.accPull >= 1) {
          this.accPull -= 1;
          this.#emit(this.#rnd() < 0.55 ? pull.a : pull.b, sp.x, sp.y + 0.06, sp.z, 0, 0, 0, 1);
        }
      }
      if (st > (this.sig.sinkEnd ?? 1.2)) {
        this.sinkT = -1;
        if (this.light) this.light.intensity = 0;
      }
    }

    // rastro de rocas (galaxy): solo nace con la bola en movimiento y sin la bandera; las vivas terminan su vida siempre
    if (this.sig.rocks) {
      const jump = Math.abs(pos.x - this.lastPos.x) + Math.abs(pos.z - this.lastPos.z) > 3; // respawn: sin velocidad
      const vx = jump ? 0 : (pos.x - this.lastPos.x) / Math.max(dt, 1e-4), vz = jump ? 0 : (pos.z - this.lastPos.z) / Math.max(dt, 1e-4);
      const emitting = moving && speed > 0.6 && !rm && this.level > 0; // en Baja, solo la estela simple
      if (!this.rocks && emitting) this.#ensureRocks();
      if (this.rocks) this.rocks.update(dt, pos, vx, vz, moving, speed, emitting);
    }
    this.lastPos.copy(pos);

    this.particles.update(dt);
    this.decals.update(dt);
    this.shock.update(dt);
  }

  // ------------------------------------------------------------ utilidades
  /** Límite de partículas del nivel actual y activas ahora. */
  stats() {
    let dc = 0;
    if (this.ribbon?.obj.visible) dc++;
    if (this.pointTrail) dc++;
    if (this.particles.mesh.visible) dc++;
    if (this.aura?.visible) dc++;
    if (this.shell?.visible) dc++;
    if (this.disc?.visible) dc++;
    if (this.ground?.obj.visible) dc++;
    if (this.envelope?.obj.visible) dc++;
    if (this.stamps?.obj.visible) dc++;
    for (const x of this.solids) if (x.obj.visible) dc++;
    for (const k of ACTORS) if (this[k]?.obj.visible) dc++;
    if (this.rocks?.mesh.visible) dc++;
    if (this.hole) dc += this.hole.calls;
    return { level: this.level, particles: this.particles.n, particleLimit: this.particles.limit, persistentDrawCalls: dc, decalLimit: this.decals.limit };
  }

  /** Vacía partículas, decals y estela (cambio de hoyo, respawn). */
  reset() {
    this.particles.clear();
    this.decals.clear();
    this.ribbon?.clear();
    this.ground?.clear();
    this.envelope?.clear();
    this.stamps?.clear();
    this.#clearActors();
    this.#endHole();
    this.#showAura(true);
    this.sunk = false;
    this.charge = this.boostT = this.accRest = 0;
    this.rocks?.clear();
    this.lastPos.set(1e9, 0, 1e9); // evita un salto de velocidad al reaparecer
    this.sinkT = -1;
    this.echo = null;
    this.impact = 0;
    this.particles.attractOn = false;
    if (this.light) this.light.intensity = 0;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.ribbon?.dispose();
    this.pointTrail?.dispose();
    this.ground?.dispose();
    this.groundMap?.dispose();
    this.envelope?.dispose();
    this.stamps?.dispose();
    this.#disposeActors();
    this.#endHole();
    this.holePrimer?.dispose();
    this.#disposeRocks();
    if (this.aura) this.#disposeAura();
    if (this.shell) this.#disposeShell();
    if (this.disc) {
      this.disc.removeFromParent();
      this.disc.geometry.dispose();
      this.disc.material.dispose();
    }
    if (this.light) {
      this.light.removeFromParent();
      this.light.dispose?.();
    }
    this.particles.dispose();
    this.decals.dispose();
    this.shock.dispose();
    releaseSkinSpriteAtlas();
  }
}
