import * as THREE from 'three';
import { GRASS_SPECIES_INFO, GRASS_ATLAS, grassColorAt, grassMaterial, grassTuftGeometry } from './grass.js';
import { FLOWER_SPECIES, flowerGeometry, flowerMaterial } from './flower.js';
import { applyWind } from './wind.js';

// Plantas del motor en los sitios que dice el modelo del hoyo. El glb trae en su nodo raíz la propiedad `flora` (un JSON):
//   { trees: [[x, y, z, escala, paleta]], shrubs: [[x, y, z, escala]], grass: [[x, y, z, escala]], flowers: [[...]] }
// en coordenadas del juego. Los árboles y arbustos repiten los tipos que trae el modelo (nodos `proto_*`, en gris: el tono
// va por instancia); la hierba y las flores son las de los demás hoyos. Todo instanciado y con el viento del motor.

/** Tonos de las copas por paleta: verde, turquesa y rosa. */
export const TREE_TINTS = [[0x62b52e, 0x74c238, 0x54a62a], [0x2fc0a8, 0x3fccb4, 0x27ad9c], [0xf58cc0, 0xf7a3cc, 0xee78b2]];
const BUSH_TINTS = [0x5cad2e, 0x6fbe38, 0x86c944, 0x4c9a2a];
/** Parte de las matas y flores que se planta en cada calidad. */
export const FLORA_SHARE = { low: 0.3, medium: 0.65, high: 1 };
const GRASS_KINDS = ['fine', 'broad', 'clover', 'seed'];
/** Colores de las flores por especie. */
const BLOOMS = { daisy: [0xffffff, 0xfff4d6, 0xffe27a], tulip: [0xc86bff, 0xff6fb5, 0xa84fe0], bell: [0x9a5cff, 0xc08aff, 0xe07ad9] };
const GRASS_TINT = [0x3f8a22, 0x9ad650];

const hash = (x, z, k) => {
  const s = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Lee `flora` del nodo raíz del modelo; null si no trae o está mal formada. */
export function parseFlora(raw) {
  try {
    const f = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!f || typeof f !== 'object') return null;
    const list = (a) => (Array.isArray(a) ? a.filter((p) => Array.isArray(p) && p.length >= 4 && p.every(Number.isFinite)) : []);
    return { trees: list(f.trees), shrubs: list(f.shrubs), grass: list(f.grass), flowers: list(f.flowers) };
  } catch {
    return null;
  }
}

function instanced(group, geo, mat, items, write) {
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  items.forEach((p, i) => {
    const [x, y, z, k] = p;
    q.setFromAxisAngle(up, hash(x, z, 1) * Math.PI * 2);
    const tall = 0.85 + 0.4 * hash(x, z, 2);
    mesh.setMatrixAt(i, m.compose(v.set(x, y, z), q, s.set(k, k * tall, k)));
    write(mesh, p, i);
  });
  mesh.computeBoundingSphere();
  group.add(mesh);
  return mesh;
}

/** Los tipos de planta del modelo (nodos `proto_<tree|bush>_<nombre>_<leaf|wood>`): los saca del árbol de nodos. */
export function takePrototypes(root) {
  const out = [];
  root.traverse((o) => {
    const m = /proto_(tree|bush)_([a-z0-9]+)_(leaf|wood)$/.exec(o.name ?? '');
    if (m && o.isMesh) out.push({ kind: m[1], name: m[2], part: m[3], geometry: o.geometry, node: o });
  });
  for (const p of out) p.node.removeFromParent();
  return out;
}

/**
 * Lo que queda entre la cámara y la bola (a 3,3 m) se deshace en un punteado: un árbol nunca tapa el tiro.
 * Punteado y no transparencia: sin ordenar ni coste extra.
 */
const NEAR_FADE = `#include <clipping_planes_fragment>
{
  float gcbNear = smoothstep(2.6, 4.2, length(vViewPosition));
  if (gcbNear < 1.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= gcbNear) discard;
}`;
const nearFade = (sh) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', NEAR_FADE);
};

/** Hojas a dos caras con la normal de la copa en las dos: ninguna queda negra a contraluz. */
export function evenLeaves(mat) {
  mat.side = THREE.DoubleSide;
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
    nearFade(sh);
  };
  mat.customProgramCacheKey = () => 'flora-leaf';
  return mat;
}
function leafMaterial(wind) {
  const mat = evenLeaves(new THREE.MeshLambertMaterial({ vertexColors: true }));
  mat.userData.gcbShared = true;
  return applyWind(mat, { source: 'y', ...wind });
}
const once = (make) => {
  let m = null;
  return () => (m ??= make());
};
// compartidos por todos los hoyos con flora; el tronco y la copa se doblan igual
const treeMats = once(() => ({
  leaf: leafMaterial({ layer: 'leaf' }),
  wood: Object.assign(applyWind(Object.assign(new THREE.MeshLambertMaterial({ vertexColors: true }), { onBeforeCompile: nearFade, customProgramCacheKey: () => 'flora-wood' }), { layer: 'trunk', source: 'y' }), { name: 'flora-wood' }),
}));
const bushMats = once(() => ({ leaf: leafMaterial({ layer: 'leaf', bend: 0.05, height: 1 }) }));

/**
 * Planta `flora` (parseFlora) con los tipos del modelo (takePrototypes) y la calidad `level` ('low' | 'medium' | 'high').
 * Devuelve { group, dispose() }.
 */
export function plantModelFlora(flora, protos, { level = 'medium', shadows = true } = {}) {
  const group = new THREE.Group();
  group.name = 'model-flora';

  const share = (list) => list.filter(([x, , z]) => hash(x, z, 5) < FLORA_SHARE[level]);

  // árboles y arbustos: cada uno repite uno de los tipos del modelo, con su tono
  const c = new THREE.Color();
  const tint = (hue) => (m, [x, , z, , pal], k) => {
    const list = hue ?? TREE_TINTS[(pal ?? 0) % TREE_TINTS.length];
    m.setColorAt(k, c.set(list[Math.floor(hash(x, z, 7) * list.length)]).multiplyScalar(0.92 + 0.2 * hash(x, z, 8)));
  };
  for (const [kind, all, mats, hue] of [['tree', flora.trees, treeMats(), null], ['bush', level === 'low' ? share(flora.shrubs) : flora.shrubs, bushMats(), BUSH_TINTS]]) {
    const kinds = [...new Set(protos.filter((p) => p.kind === kind).map((p) => p.name))];
    kinds.forEach((name, i) => {
      const items = all.filter(([x, , z]) => Math.floor(hash(x, z, 4) * kinds.length) === i);
      if (!items.length) return;
      for (const p of protos.filter((q) => q.kind === kind && q.name === name)) {
        const mesh = instanced(group, p.geometry.clone(), mats[p.part], items, p.part === 'leaf' ? tint(hue) : () => {});
        mesh.castShadow = shadows && kind === 'tree';
        mesh.receiveShadow = shadows && kind === 'bush';
        mesh.name = `flora-${kind}-${name}-${p.part}`;
      }
    });
  }

  // hierba: una malla instanciada por especie, con su color según el sitio
  const tufts = share(flora.grass);
  GRASS_KINDS.forEach((kind, i) => {
    const items = tufts.filter(([x, , z]) => Math.floor(hash(x, z, 6) ** 1.5 * GRASS_KINDS.length) === i);
    if (!items.length) return;
    const geo = grassTuftGeometry(level, kind).clone();
    const vars = new Float32Array(items.length), info = GRASS_SPECIES_INFO[kind];
    const mesh = instanced(group, geo, grassMaterial(level), items, (m, [x, , z], k) => {
      grassColorAt(x, z, GRASS_TINT, c).multiplyScalar(info.lum * (0.92 + 0.2 * hash(x, z, 7)));
      m.setColorAt(k, c);
      vars[k] = Math.floor(hash(x, z, 8) * info.variants.length) * (GRASS_ATLAS.tileH / GRASS_ATLAS.height);
    });
    geo.setAttribute('grassVar', new THREE.InstancedBufferAttribute(vars, 1));
    mesh.name = `flora-${kind}`;
  });

  // flores: blancas, moradas y rosas
  const blooms = share(flora.flowers);
  FLOWER_SPECIES.forEach((kind, i) => {
    const items = blooms.filter(([x, , z]) => Math.floor(hash(x * 0.4, z * 0.4, 6) * FLOWER_SPECIES.length) === i);
    if (!items.length) return;
    const geo = flowerGeometry(level, kind).clone();
    const colors = new Float32Array(items.length * 3), pal = BLOOMS[kind];
    const mesh = instanced(group, geo, flowerMaterial(), items, (m, [x, , z], k) => {
      c.set(pal[Math.floor(hash(x, z, 7) * pal.length)]).toArray(colors, k * 3);
    });
    geo.setAttribute('flowerColor', new THREE.InstancedBufferAttribute(colors, 3));
    mesh.name = `flora-${kind}`;
  });
  return {
    group,
    dispose() {
      group.removeFromParent();
      group.traverse((o) => {
        if (!o.isMesh) return;
        o.geometry.dispose(); // los materiales son compartidos
        if (o.isInstancedMesh) o.dispose();
      });
    },
  };
}
