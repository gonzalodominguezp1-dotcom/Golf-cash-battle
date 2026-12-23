// Modelo glTF por hoyo (course.model = { url, hide }): carga, caché por url y montaje en la escena.
// Solo visual: la física, las réplicas y el servidor siguen con la geometría de courses.js.
// Sin Draco ni meshopt: la CSP de producción no deja WebAssembly (sí KHR_mesh_quantization).

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { NOFOG_ENV_INTENSITY, bobOffset, createModelCache, crowdHop, flyDistance, modelSpecOf, motionParam, nearestSegment, nodeFlags, noFogInChain, orbitAngle, resolveHide, withTimeout } from './courseModelRules.js';
import { createHinchada, parseCrowd } from './assets/hinchada.js';
import { quality } from './quality.js';
import { reducedMotion } from './skins/fxRules.js';
import { evenLeaves, parseFlora, plantModelFlora, takePrototypes } from './assets/floraModelo.js';
import { makeModelFires, parseFires } from './assets/fuegoModelo.js';

/** Vueltas del aro de luz (rad/s): gira sobre su propio eje, así solo se mueven sus cuentas y sus rayos. */
const SPIN_SPEED = 0.9;
const AXIS_Y = new THREE.Vector3(0, 1, 0);

/** Alto de los muros del modelo (WALL_TOP del contrato con el artista): para saber si tapan la bola. */
const MODEL_WALL_H = 0.36;
/** Un nodo de muro a más de esto de cualquier segmento de la física no se transparenta (no es un muro del hoyo). */
const WALL_MATCH_MAX = 0.8;
/** Tope de espera del modelo antes de dibujar el hoyo (luego, geometría procedural). */
export const MODEL_WAIT_MS = 8000;

const base = () => (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
/** '/models/x.glb' cuelga de la base de la app (como /hub/ del banderín); una url absoluta se queda igual. */
const resolveUrl = (url) => (/^(https?:|data:|blob:)/.test(url) ? url : base().replace(/\/$/, '') + '/' + url.replace(/^\//, ''));

let loader = null;
const cache = createModelCache(
  async (url) => {
    loader ??= new GLTFLoader();
    return prepareGltf(await loader.loadAsync(resolveUrl(url)));
  },
  { onError: (url, err) => console.warn(`modelo del hoyo: no se ha podido cargar ${url}; se dibuja la pista de siempre.`, err?.message ?? err) },
);

// hinchada instanciada (spec.crowd): JSON aparte del glb, con su propia caché; si falla, el estadio va sin público
const crowdCache = createModelCache(
  async (url) => {
    const res = await fetch(resolveUrl(url));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const parsed = parseCrowd(await res.json());
    if (!parsed?.count) throw new Error('hinchada vacía o mal formada');
    return parsed;
  },
  { onError: (url, err) => console.warn(`hinchada del hoyo: no se ha podido cargar ${url}; el estadio va sin público.`, err?.message ?? err) },
);
/** Mete en la caché una hinchada ya parseada (parseCrowd) para `url` (pruebas y capturas). */
export function primeCrowd(url, parsed) {
  crowdCache.set(url, parsed ?? null);
}

const tagged = (name) => /^(vis_|anim_|nocast_)/i.test(name ?? '');

/** Orden de las capas planas del suelo (`nocast_floor_*`) a igual altura: de abajo arriba (la última gana). */
const FLOOR_ORDER = ['field', 'asphalt', 'road', 'rubber', 'roadpaint', 'kerbs', 'pitlines', 'lines', 'finish'];

/**
 * Las capas planas del suelo (césped, asfalto, goma, pintura, pianos, meta) están a milímetros unas de otras y
 * parpadean (z-fighting). Cada capa recibe un material propio (los materiales se comparten por tipo: el asfalto es
 * el mismo para pista, carretera y goma) con un polygonOffset que crece con su altura (y, a igual altura, con su
 * orden de pintado): la de más arriba siempre gana. Va una sola vez, al cargar el glb (no por clon).
 */
function layerFlatFloors(root) {
  const box = new THREE.Box3();
  const flats = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const name = (tagged(o.name) ? o.name : tagged(o.parent?.name) ? o.parent.name : o.name ?? '').toLowerCase();
    const m = /^nocast_floor_([a-z0-9]+)/.exec(name);
    if (!m) return;
    box.setFromObject(o);
    const order = FLOOR_ORDER.indexOf(m[1]);
    flats.push({ o, y: Math.round(((box.min.y + box.max.y) / 2) * 2000) / 2000, order: order < 0 ? FLOOR_ORDER.length : order });
  });
  flats.sort((a, b) => a.y - b.y || a.order - b.order);
  let rank = -1, last = null;
  for (const f of flats) {
    if (!last || f.y !== last.y || f.order !== last.order) rank++;
    last = f;
    if (rank === 0) continue; // la capa de más abajo no necesita desplazamiento
    const own = [].concat(f.o.material).map((mat) => Object.assign(mat.clone(), {
      polygonOffset: true, polygonOffsetFactor: -rank, polygonOffsetUnits: -rank * 4,
    }));
    for (const mat of own) mat.userData.gcbShared = true;
    f.o.material = Array.isArray(f.o.material) ? own : own[0];
  }
  return flats.length;
}

/**
 * `nofog_`: los materiales del nodo y de sus descendientes pasan a fog = false y, si son Standard/Physical, a un
 * envMapIntensity bajo (NOFOG_ENV_INTENSITY: el entorno no aclara el lado de noche de los planetas lejanos). Un
 * material compartido con mallas que sí llevan niebla (o con otra intensidad de entorno) se clona (una copia por material original, compartida por las mallas sin niebla).
 * Va una sola vez, al cargar el glb.
 */
function applyNoFog(root) {
  const copies = new Map();
  const noFog = (m) => {
    let c = copies.get(m);
    if (!c) {
      const envOk = !('envMapIntensity' in m) || m.envMapIntensity === NOFOG_ENV_INTENSITY;
      if (!m.fog && envOk) return m;
      c = m.clone();
      c.fog = false;
      if ('envMapIntensity' in c) c.envMapIntensity = NOFOG_ENV_INTENSITY;
      c.userData.gcbShared = true;
      copies.set(m, c);
    }
    return c;
  };
  root.traverse((o) => {
    if (!o.isMesh) return;
    const names = [];
    for (let p = o; p; p = p.parent) names.push(p.name);
    if (!noFogInChain(names)) return;
    o.material = Array.isArray(o.material) ? o.material.map(noFog) : noFog(o.material);
  });
}

/**
 * Deja el glTF listo para clonar: sin luces ni cámaras, geometrías y texturas marcadas como compartidas (no las
 * libera la escena del hoyo al retirarse: sceneDisposal.js) y las banderas de cada malla según su nombre.
 */
function prepareGltf(gltf) {
  const root = gltf.scene;
  const drop = [];
  root.traverse((o) => {
    if (o.isLight || o.isCamera) drop.push(o);
    if (!o.isMesh) return;
    // el nombre útil puede estar en la malla o en su nodo padre (primitivas de una misma malla)
    o.userData.gcbFlags = nodeFlags(tagged(o.name) ? o.name : tagged(o.parent?.name) ? o.parent.name : o.name);
    o.geometry.userData.gcbShared = true;
    for (const m of [].concat(o.material)) {
      if (/_leaf$/.test(m.name)) evenLeaves(m); // hojarasca de una sola cara: se ve igual por delante y por detrás
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap']) {
        const t = m[k];
        if (!t) continue;
        t.userData.gcbShared = true;
        // GLTFLoader ya marca sRGB el color y el emisivo; los demás mapas son datos (lineales)
        if (k === 'map' || k === 'emissiveMap') t.colorSpace = THREE.SRGBColorSpace;
      }
    }
  });
  drop.forEach((o) => o.removeFromParent());
  layerFlatFloors(root);
  applyNoFog(root);
  return { scene: root, animations: gltf.animations ?? [] };
}

/** Mete en la caché un glTF ya cargado o parseado ({ scene, animations }) para `url` (pruebas y capturas). */
export function primeCourseModel(url, gltf) {
  cache.set(url, gltf ? prepareGltf(gltf) : null);
}

/** Empieza (o reutiliza) la descarga del modelo del hoyo. Resuelve el modelo, o null si no hay o falló. */
export function preloadCourseModel(course) {
  const spec = modelSpecOf(course);
  if (!spec) return Promise.resolve(null);
  if (spec.crowd) crowdCache.get(spec.crowd);
  return cache.get(spec.url);
}

/** Espera el modelo del hoyo como mucho `ms` (null si no llega a tiempo, falla o el hoyo no tiene). */
export function waitCourseModel(course, ms = MODEL_WAIT_MS) {
  const spec = modelSpecOf(course);
  if (!spec) return Promise.resolve(null);
  const crowd = spec.crowd ? crowdCache.get(spec.crowd) : Promise.resolve(null); // el público llega con el modelo (o falla sin estorbar)
  if (cache.status(spec.url) !== 'loading' && cache.status(spec.url) !== 'none' && (!spec.crowd || crowdCache.status(spec.crowd) !== 'loading')) return Promise.resolve(cache.peek(spec.url));
  return withTimeout(Promise.all([cache.get(spec.url), crowd]).then(([m]) => m), ms, null).then((m) => m ?? cache.peek(spec.url)); // si solo se retrasa el público, el modelo ya cargado vale
}

/** Precarga de varios hoyos (vista previa de mapas): espera a todos con tope. */
export function preloadCourseModels(courses, ms = MODEL_WAIT_MS) {
  return Promise.all((courses ?? []).map((c) => waitCourseModel(c, ms)));
}

/** true si el hoyo tiene modelo y aún se está descargando. */
export function courseModelPending(course) {
  const spec = modelSpecOf(course);
  return !!spec && (cache.status(spec.url) === 'loading' || (!!spec.crowd && crowdCache.status(spec.crowd) === 'loading'));
}

const isAncestor = (a, o) => { for (let p = o.parent; p; p = p.parent) if (p === a) return true; return false; };

/** Oculta las piezas de la escena (primer nivel, userData.gcbLayer) de las capas dadas. Devuelve cuántas. */
export function hideLayers(scene, layers) {
  let n = 0;
  for (const o of scene.children) {
    if (o.userData?.gcbLayer && layers.has(o.userData.gcbLayer)) {
      o.visible = false;
      n++;
    }
  }
  return n;
}

/**
 * Monta el modelo del hoyo (si ya está cargado) en la escena (con add: false lo deja sin añadir: lo añade quien
 * llama, p. ej. tras compilar sus sombreadores). No oculta nada: eso lo decide quien llama con `layers`.
 * segments: segmentos de muro de la física (wallSegmentsOf) para emparejar los nodos `wall`.
 * Devuelve { root, layers, walls: [{ a, b, mats, h }], update(t), dispose() } o null si no hay modelo listo o si
 * montarlo falla (aviso en consola: la pista de siempre se queda).
 */
/** El césped del motor sobre la malla del modelo: UV = (x, -z) del mundo en metros (geometría propia, no la de la caché). */
/** El césped del motor se repite cada 2 m (repeat 0,5); 4 m es múltiplo seguro. */
const TURF_PERIOD = 4;

function turfOf(o, material) {
  o.updateMatrixWorld(true);
  // triángulos sueltos: cada uno lleva sus coordenadas de textura cerca de 0 (abajo)
  const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
  const p = g.attributes.position, v = new THREE.Vector3();
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
    uv[i * 2] = v.x;
    uv[i * 2 + 1] = -v.z;
  }
  // en un hoyo grande las coordenadas de mundo llegan a ±50 y en muchos móviles (Android: precisión media en el
  // sombreador) la textura tiembla y se pixela. Se resta a cada triángulo un múltiplo de la repetición de la textura
  // (TURF_PERIOD m): se ve igual y los valores quedan pequeños
  for (let t = 0; t + 2 < p.count; t += 3) {
    const su = Math.floor((uv[t * 2] + uv[t * 2 + 2] + uv[t * 2 + 4]) / 3 / TURF_PERIOD) * TURF_PERIOD;
    const sv = Math.floor((uv[t * 2 + 1] + uv[t * 2 + 3] + uv[t * 2 + 5]) / 3 / TURF_PERIOD) * TURF_PERIOD;
    for (let k = 0; k < 3; k++) {
      uv[(t + k) * 2] -= su;
      uv[(t + k) * 2 + 1] -= sv;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.deleteAttribute('color');
  o.geometry = g;
  o.material = material;
  return g;
}

export function attachCourseModel(scene, course, opts = {}) {
  try {
    return mountModel(scene, course, opts);
  } catch (err) {
    console.warn(`modelo del hoyo «${course?.name}»: no se ha podido montar; se dibuja la pista de siempre.`, err?.message ?? err);
    return null;
  }
}

function mountModel(scene, course, { segments = [], add = true, turf = null } = {}) {
  const spec = modelSpecOf(course);
  const loaded = spec ? cache.peek(spec.url) : null;
  if (!loaded) return null;
  const { layers, unknown } = resolveHide(spec.hide);
  if (unknown.length) console.warn(`modelo del hoyo «${course.name}»: capas desconocidas en hide:`, unknown);
  const q = quality();
  const animate = q.lod > 0 && !reducedMotion();
  const root = loaded.scene.clone(true); // comparte geometrías y materiales con la caché
  root.name = 'course-model';
  root.updateMatrixWorld(true);
  const walls = [];
  const leaves = [];
  const waters = [];
  const turfGeos = [];
  const crowds = [];
  const box = new THREE.Box3();
  const center = new THREE.Vector3();
  // `lod1_`: detalle que no sale en calidad Baja (hiedra, hojarasca)
  if (q.lod < 1) {
    const extra = [];
    root.traverse((o) => { if (nodeFlags(o.name).lod) extra.push(o); });
    extra.forEach((o) => o.removeFromParent());
  }
  root.traverse((o) => {
    if (!o.isMesh) return;
    // course.model.turf: el césped del modelo (`nocast_floor_track*`) lleva el del motor (textura y relieve de
    // siempre), con las coordenadas en metros del mundo, como el resto de los hoyos
    if (turf && /^nocast_floor_track/.test(o.name)) turfGeos.push(turfOf(o, turf));
    const f = o.userData.gcbFlags ?? nodeFlags(o.name);
    o.castShadow = f.cast && q.shadows;
    o.receiveShadow = q.shadows;
    if (f.kind === 'wall') {
      // muro: material propio para transparentarlo cuando tapa la bola, como los procedurales
      box.setFromObject(o).getCenter(center);
      const { index, dist } = nearestSegment(segments, center.x, center.z);
      if (index >= 0 && dist <= WALL_MATCH_MAX) {
        const own = [].concat(o.material).map((m) => Object.assign(m.clone(), { transparent: true }));
        o.material = Array.isArray(o.material) ? own : own[0];
        const [a, b] = segments[index];
        walls.push({ a, b, mats: own, opacity: 1, baseEmissive: null, h: MODEL_WALL_H, model: true });
      }
    } else if (f.anim && f.kind === 'water') {
      const map = [].concat(o.material).find((m) => m.map)?.map;
      if (map && !waters.some((w) => w.map === map)) {
        map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.needsUpdate = true;
        // cascada (`water_fall*`): solo a lo largo de V (la caída); el resto, en diagonal despacio
        waters.push({ map, fall: /water_?fall/i.test(o.name) });
      }
    }
  });
  // estructuras (`vis_struct_*`, origen en el centro de su base): asentadas en el terreno del motor si la escena
  // lo tiene (buildEnvironment); la vista previa del mapa no lo tiene y se quedan a la altura del glb
  const groundAt = scene.userData?.terrainHeightAt;
  if (typeof groundAt === 'function') {
    const structs = [];
    root.traverse((o) => { if (/^vis_struct_/i.test(o.name) && !structs.some((p) => isAncestor(p, o))) structs.push(o); });
    for (const o of structs) {
      const p = o.getWorldPosition(center);
      const dy = groundAt(p.x, p.z) - p.y;
      o.position.y += dy / (o.parent?.getWorldScale(new THREE.Vector3()).y || 1);
      o.updateMatrixWorld(true);
    }
  }
  // balanceo de hojas: el nodo `anim_leaves*` gira un poco alrededor de su origen (la base de la planta)
  if (animate) {
    root.traverse((o) => {
      const f = nodeFlags(o.name);
      if (!f.anim || f.kind !== 'leaves' || leaves.some((l) => isAncestor(l.o, o))) return;
      o.updateMatrixWorld();
      const p = o.getWorldPosition(center);
      leaves.push({ o, rx: o.rotation.x, rz: o.rotation.z, phase: p.x * 0.7 + p.z * 0.4, amp: 0.045 + ((Math.abs(p.x * 13.1 + p.z * 7.7) % 1) * 0.02) });
    });
    // público que salta: sube y baja en y; la fase sale del ángulo alrededor del origen (la ola recorre el estadio)
    root.traverse((o) => {
      const f = nodeFlags(o.name);
      if (!f.anim || f.kind !== 'crowd' || crowds.some((c) => isAncestor(c.o, o))) return;
      o.updateMatrixWorld();
      const p = o.getWorldPosition(center);
      crowds.push({ o, y: o.position.y, phase: Math.atan2(p.z, p.x) * 3 });
    });
  }
  // hinchada instanciada: dos llamadas de dibujo, animada en la GPU (estática en calidad baja); sin sombras
  let crowd = null;
  const parsed = spec.crowd ? crowdCache.peek(spec.crowd) : null;
  if (parsed) {
    crowd = createHinchada(parsed.people, { level: q.lod >= 2 ? 'high' : q.lod === 1 ? 'medium' : 'low', animate });
    root.add(crowd.group);
    crowd.group.updateMatrixWorld(true);
  }
  // plantas del motor en los sitios que trae el modelo (propiedad `flora` de su nodo raíz: assets/floraModelo.js)
  let flora = null;
  root.traverse((o) => { if (!flora && o.userData?.flora) flora = parseFlora(o.userData.flora); });
  if (flora) {
    flora = plantModelFlora(flora, takePrototypes(root), { level: q.lod >= 2 ? 'high' : q.lod === 1 ? 'medium' : 'low', shadows: q.shadows });
    root.add(flora.group);
    flora.group.updateMatrixWorld(true);
  }
  // llamas de las antorchas y braseros del modelo (propiedad `fires` de su nodo raíz: assets/fuegoModelo.js)
  let fires = null;
  root.traverse((o) => { if (!fires && o.userData?.fires) fires = makeModelFires(parseFires(o.userData.fires)); });
  if (fires) root.add(fires.mesh);
  // giro: `anim_spin*` gira sobre su eje local Z alrededor de su origen (el aro de luz gira sobre sí mismo)
  const spins = [];
  if (animate) {
    root.traverse((o) => {
      const f = nodeFlags(o.name);
      if (!f.anim || f.kind !== 'spin' || spins.some((s) => isAncestor(s.o, o))) return;
      spins.push({ o, rz: o.rotation.z });
    });
  }
  // estación espacial: `anim_orbit*` (gira sobre su eje Z de Blender = Y local de three), `anim_fly*` (avanza por +Y de
  // Blender = -Z local) y `anim_bob*` (sube y baja). Pueden anidarse (satélite que cabecea dentro de un pivote).
  // Todo en función de t (determinista), sin crear objetos por fotograma.
  const orbits = [], flies = [], bobs = [];
  if (animate) {
    root.traverse((o) => {
      const f = nodeFlags(o.name);
      if (!f.anim) return;
      const u = o.userData ?? {};
      if (f.kind === 'orbit') orbits.push({ o, q0: o.quaternion.clone(), qr: new THREE.Quaternion(), speed: motionParam(u, 'orbit_speed') });
      else if (f.kind === 'fly') {
        // la dirección (-Z local) en el espacio del padre, y la escala del padre para que los metros sean del mundo
        o.parent?.updateMatrixWorld(true);
        const k = o.parent ? o.parent.getWorldScale(center).length() / Math.sqrt(3) : 1;
        flies.push({ o, p0: o.position.clone(), dir: new THREE.Vector3(0, 0, -1).applyQuaternion(o.quaternion).divideScalar(k || 1),
          speed: motionParam(u, 'fly_speed'), dist: motionParam(u, 'fly_dist', true), offset: motionParam(u, 'fly_offset') });
      } else if (f.kind === 'bob') {
        const p = o.getWorldPosition(center);
        bobs.push({ o, y: o.position.y, amp: motionParam(u, 'bob_amp'), period: motionParam(u, 'bob_period', true), phase: p.x * 0.37 + p.z * 0.61 + p.y * 0.23 });
      }
    });
  }
  // techo (`nocast_ceil_*`): se oculta cuando la cámara queda por encima de spec.ceilingY (vista aérea de una sala cerrada)
  const ceiling = [];
  if (spec.ceilingY != null) root.traverse((o) => { if (/^nocast_ceil_/i.test(o.name) && !ceiling.some((c) => isAncestor(c, o))) ceiling.push(o); });
  let ceilingHidden = false;
  // lo que no se anima no recalcula su matriz local cada fotograma
  const moving = new Set([...leaves, ...crowds, ...spins, ...orbits, ...flies, ...bobs].map((l) => l.o));
  root.traverse((o) => { if (!moving.has(o)) o.matrixAutoUpdate = false; });
  if (add) scene.add(root);
  // materiales propios (clonados para los muros): los de la caché no se liberan nunca
  const own = walls.flatMap((w) => w.mats);
  return {
    root,
    layers,
    walls,
    /** Oculta el techo si la cámara (altura y, en m) está por encima de él. */
    setCameraHeight(y) {
      if (!ceiling.length) return;
      const hide = y > spec.ceilingY - 0.3;
      if (hide === ceilingHidden) return;
      ceilingHidden = hide;
      for (const o of ceiling) o.visible = !hide;
    },
    update(t) {
      crowd?.update(t);
      if (!animate) return;
      fires?.update(t);
      for (const l of leaves) {
        l.o.rotation.x = l.rx + Math.sin(t * 1.3 + l.phase) * l.amp * 0.6;
        l.o.rotation.z = l.rz + Math.sin(t * 0.9 + l.phase * 1.7) * l.amp;
      }
      for (const s of spins) s.o.rotation.z = s.rz + t * SPIN_SPEED;
      for (const r of orbits) r.o.quaternion.copy(r.q0).multiply(r.qr.setFromAxisAngle(AXIS_Y, orbitAngle(t, r.speed)));
      for (const f of flies) f.o.position.copy(f.p0).addScaledVector(f.dir, flyDistance(t, f.speed, f.dist, f.offset));
      for (const b of bobs) b.o.position.y = b.y + bobOffset(t, b.amp, b.period, b.phase);
      for (const c of crowds) c.o.position.y = c.y + crowdHop(t, c.phase);
      // agua: el mapa se desplaza despacio (sin crear objetos)
      for (const w of waters) {
        if (w.fall) w.map.offset.set(0, (t * 0.45) % 1);
        else w.map.offset.set((t * 0.02) % 1, (t * 0.035) % 1);
      }
    },
    /** Quita el modelo de la escena y libera sus materiales propios (geometrías y texturas son de la caché). */
    dispose() {
      crowd?.dispose();
      crowd = null;
      flora?.dispose();
      flora = null;
      fires?.dispose();
      fires = null;
      root.removeFromParent();
      for (const m of own) m.dispose();
      own.length = 0;
      for (const g of turfGeos) g.dispose();
      turfGeos.length = 0;
      leaves.length = 0;
      orbits.length = flies.length = bobs.length = 0;
      crowds.length = 0;
      waters.length = 0;
    },
  };
}
