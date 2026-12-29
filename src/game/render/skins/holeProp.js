import { fxMaterial } from '../finite.js';
import * as THREE from 'three';
import { FX_GLSL, LIQUID_GLSL, NOISE_GLSL } from './mythicGlsl.js';
import { DRAGON_PROP } from './holeDragon.js';
import { CROWN_PROP } from './holeCrown.js';
import { GALAXY_PROP } from './holeGalaxy.js';
import { STORM_PROP } from './holeStorm.js';
import { SUN_PROP } from './holeSun.js';
import { ORO_PROP } from './aroOro.js';
import { DAMASCO_PROP } from './damasco.js';
import { DIAMANTE_PROP } from './diamante.js';
import { KINTSUGI_PROP } from './kintsugi.js';
import { VOID_PROP } from './antimateria.js';
import { ICE_PROP } from './crionova.js';
import { EMERALD_PROP } from './esmeralda.js';
import { SUMMIT_PROP } from './cima.js';

// `HoleProp`: el objeto de cada bola en el hoyo. Se crea al embocar, se anima y se libera solo en 1,8 s o menos.
//
// Para añadir una bola: un módulo con su definición y una línea en HOLE_PROPS. La definición es:
//   life     segundos que dura (se recorta a HOLE_SECONDS)
//   face     radianes entre «mirar a la cámara» y «mirar a la derecha» (opcional: por defecto mira a la cámara)
//   solid    { geometry(), vert, frag }  volumen opaco (MeshKit: una geometría, una llamada)
//   fx       { geometry(), vert, frag }  llamas, luz, chispas: transparente con alfa premultiplicado (opcional)
//   uniforms()          uniformes propios, compartidos por los dos
//   pose(u, t, life, still)   mueve los uniformes en el segundo `t`; no crea objetos. `still`: reducir movimiento
// Vale con `solid`, con `fx` o con los dos: 1 o 2 llamadas de dibujo. Los shaders reciben uT (s), uK (0..1) y uStill, y
// tienen a mano el GLSL común (`compose`, `vn`, `goldLit`…).

/** Tope de duración: el juego pasa al resultado a los 2,2 s. */
export const HOLE_SECONDS = 1.8;

export const HOLE_PROPS = { crimson_dragon: DRAGON_PROP, rank_mensual_oro: CROWN_PROP, supernova_solar: SUN_PROP, tormenta_voltaica: STORM_PROP, galaxy: GALAXY_PROP };
Object.assign(HOLE_PROPS, { prestigio_oro: ORO_PROP, damascus_imperial: DAMASCO_PROP, diamond: DIAMANTE_PROP });
Object.assign(HOLE_PROPS, { kintsugi_neon: KINTSUGI_PROP, antimatter_void: VOID_PROP, ice: ICE_PROP });
Object.assign(HOLE_PROPS, { emerald: EMERALD_PROP, rank_mensual: SUMMIT_PROP });

const HEAD = `
uniform float uT;
uniform float uK;
uniform float uStill;
`;

function materialsOf(def) {
  const uniforms = { uT: { value: 0 }, uK: { value: 0 }, uStill: { value: 0 }, ...(def.uniforms?.() ?? {}) };
  const make = (part, o) => part && fxMaterial({ uniforms, vertexShader: HEAD + NOISE_GLSL + part.vert, fragmentShader: HEAD + FX_GLSL + LIQUID_GLSL + part.frag, side: THREE.DoubleSide, ...o });
  return { uniforms, solid: make(def.solid, {}), fx: make(def.fx, { transparent: true, depthWrite: false, premultipliedAlpha: true }) };
}

/** Misma malla sobre los mismos datos: al liberarla se van sus búferes de la GPU, no los datos del molde. */
function fromMold(mold) {
  const g = new THREE.BufferGeometry();
  for (const k of Object.keys(mold.attributes)) g.setAttribute(k, mold.attributes[k]);
  if (mold.index) g.setIndex(mold.index);
  return g;
}

/**
 * Deja listo lo caro antes de embocar, para que la embocada no dé un tirón: los moldes (cálculo de las mallas, sin subir
 * nada a la GPU) y los shaders, en una malla vacía e invisible que compila la preparación del hoyo (`compileAsync`).
 * No se dibuja nunca.
 */
export class HolePrimer {
  constructor(scene, def) {
    this.mats = materialsOf(def);
    this.molds = { solid: def.solid?.geometry(), fx: def.fx?.geometry() };
    this.geo = new THREE.BufferGeometry();
    this.obj = new THREE.Group();
    this.obj.visible = false;
    for (const m of [this.mats.solid, this.mats.fx]) if (m) this.obj.add(new THREE.Mesh(this.geo, m));
    scene.add(this.obj);
  }

  dispose() {
    this.obj.removeFromParent();
    this.geo.dispose();
    this.molds = null;
    this.mats.solid?.dispose();
    this.mats.fx?.dispose();
  }
}

export class HoleProp {
  /**
   * (x, y, z): centro del hoyo a ras de suelo; (dx, dz): hacia la cámara, unitario; `still`: reducir movimiento;
   * `molds`: los de `HolePrimer` (sin ellos, calcula las mallas aquí).
   */
  constructor(scene, def, { x, y, z, dx = 0, dz = 1, still = false, molds = null }) {
    this.def = def;
    this.life = Math.min(def.life, HOLE_SECONDS);
    this.t = 0;
    this.mats = materialsOf(def);
    this.obj = new THREE.Group();
    this.meshes = [];
    for (const k of ['solid', 'fx']) {
      const mat = this.mats[k];
      if (!mat) continue;
      const m = new THREE.Mesh(molds?.[k] ? fromMold(molds[k]) : def[k].geometry(), mat);
      m.frustumCulled = false; // los vértices los mueve el shader
      m.renderOrder = mat.transparent ? 3 : 0;
      this.meshes.push(m);
      this.obj.add(m);
    }
    this.obj.position.set(x, y, z);
    // +x del objeto: hacia la cámara, girado `face` hacia la derecha de la pantalla
    const a = def.face ?? 0, c = Math.cos(a), s = Math.sin(a);
    this.obj.rotation.y = Math.atan2(-(dz * c - dx * s), dx * c + dz * s);
    this.#pose(still);
    scene.add(this.obj);
  }

  /** Llamadas de dibujo que cuesta. */
  get calls() {
    return this.meshes.length;
  }

  #pose(still) {
    const u = this.mats.uniforms;
    u.uT.value = this.t;
    u.uK.value = this.t / this.life;
    u.uStill.value = still ? 1 : 0;
    this.def.pose?.(u, this.t, this.life, still);
  }

  /** Devuelve false cuando ha terminado: entonces hay que llamar a `dispose`. */
  update(dt, still) {
    this.t += dt;
    if (this.t >= this.life) return false;
    this.#pose(still);
    return true;
  }

  dispose() {
    this.obj.removeFromParent();
    for (const m of this.meshes) m.geometry.dispose();
    this.mats.solid?.dispose();
    this.mats.fx?.dispose();
  }
}
