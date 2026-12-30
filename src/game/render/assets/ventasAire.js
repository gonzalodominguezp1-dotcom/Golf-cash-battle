// La vida de La Plaza de Las Ventas: público, banderas, capotes colgados, polvo a contraluz y pájaros. Solo dibujo.
//
// - El modelo trae en su nodo raíz la propiedad `ventas` con los sitios (01-TOOLS/blender/ventas/CONTRATO.md). Una lista vacía
//   o que falta solo quita lo suyo. Sin la propiedad, el modelo no es este y no se hace nada (null).
// - Todo se anima en la GPU: por fotograma solo cambian unos uniformes.
// - El público es la geometría de hinchada.js con otra ropa y otro ánimo: quieto, con abanicos, y en pie solo con el «¡olé!».
//   Quien queda pegado a la cámara o entre ella y la bola no se dibuja.
import { makeHeights } from './fortaleza.js';
import * as THREE from 'three';
import { onBoost } from '../../physics.js';
import { createHinchada } from './hinchada.js';
import { makeCapoteColgado } from './ventasPiezas.js';

const TAU = Math.PI * 2;
/** Centro del ruedo (x, z) y su radio, como en trazado.py. */
export const RUEDO = { x: 0, z: 6, r: 11 };
/** Alero del tejado al ruedo, que da la sombra: radio desde el centro y altura (m), como en plaza.py. Solo decide dónde brilla el polvo y qué tendido es de sombra. */
export const ALERO = { r: 17.8, h: 8.73 };
/** Tamaño de las personas: algo más que la escala del edificio (0,361), para que se lean desde el ruedo. */
export const PERSONA = 0.4;
/** Sectores del graderío, de 18°: el 0, al norte (sobre la Puerta Grande), y siguen hacia el este. */
export const SECTORES = 20;
const sectorDe = (x, z) => ((Math.round(Math.atan2(x - RUEDO.x, RUEDO.z - z) / (TAU / SECTORES)) % SECTORES) + SECTORES) % SECTORES;
/** Tope de piezas por calidad. */
export const VENTAS_COUNT = {
  low: { publico: 320, polvo: 90, nubes: 4, pajaros: 5 },
  medium: { publico: 900, polvo: 220, nubes: 9, pajaros: 10 },
  high: { publico: 1800, polvo: 420, nubes: 14, pajaros: 16 },
};
/**
 * El modelo ya da más asientos a la sombra; si no caben todos, PESO decide quién se queda (más, los de sombra). ABANICO: qué
 * parte del público lleva uno.
 */
const PESO = { sombra: 1, sol: 0.75 }, ABANICO = { sombra: 0.07, sol: 0.24 };
const TELA = [1.15, 0.77]; // m: largo y alto de la bandera (el mástil es del modelo)
const VIENTO = 0.5; // rad: hacia dónde ondean todas

const SOL = [0.823, 0.53, 0.205]; // el del tema, por si no llega
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

const FIELDS = { publico: 4, banderas: 3, farolas: 3, capotes: 4 };
/** Lee `ventas` del nodo raíz del modelo. Devuelve todas las listas, sin las filas mal formadas, o null si no es un objeto. */
export function parseVentas(raw) {
  let v = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { return null; } }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  return Object.fromEntries(Object.entries(FIELDS).map(([k, n]) => [k, (Array.isArray(v[k]) ? v[k] : []).filter((p) => Array.isArray(p) && p.length === n && p.every(Number.isFinite))]));
}

/** ¿Le da el sol a ese punto, o se lo quita el tejado de enfrente? La misma cuenta que hace el polvo en su sombreador. */
export function alSol(x, y, z, sun = SOL) {
  const l = Math.hypot(sun[0], sun[2]) || 1, dx = sun[0] / l, dz = sun[2] / l, px = x - RUEDO.x, pz = z - RUEDO.z;
  const b = px * dx + pz * dz, k = b * b - px * px - pz * pz + ALERO.r ** 2;
  return k <= 0 || y + (-b + Math.sqrt(k)) * (sun[1] / l) > ALERO.h;
}

// ---------- público ----------
/** Tendido de sombra: el del lado por el que entra el sol, que lo tiene a la espalda. */
export const esSombra = (x, z, sun = SOL) => (x - RUEDO.x) * sun[0] + (z - RUEDO.z) * sun[2] > 0;
/** Elige quién viene: el mismo sorteo siempre, más lleno a la sombra, hasta el tope de la calidad. */
export function aforo(asientos, level = 'high', sun = SOL) {
  const lista = asientos.map(([x, y, z, giro], i) => {
    const sombra = esSombra(x, z, sun);
    return { x, y, z, giro, sombra, i, orden: -Math.log(Math.max(1e-6, hash(i + 1))) / (sombra ? PESO.sombra : PESO.sol) };
  });
  return lista.sort((a, b) => a.orden - b.orden).slice(0, (VENTAS_COUNT[level] ?? VENTAS_COUNT.high).publico);
}
// ropa de calle de una tarde de calor: mucho blanco y claro, algún color apagado
const CAMISAS = [0xf0ede4, 0xe6e2d6, 0xc9d6e2, 0xd8c7a8, 0x9fb3c6, 0x35455e, 0x7d2f35, 0x6d7553, 0xd9b3ab, 0x2b2b2e, 0xb98f4c, 0x5b7a86].map((c) => new THREE.Color(c));
const PANTALONES = [0x3a4a63, 0xb9a583, 0x6b6a68, 0x25262b, 0x8c7a62, 0xd6cdbb].map((c) => new THREE.Color(c));
const PAPELES = [0xb5202a, 0xf0ede4, 0x1f1d1f, 0xd8a83a, 0x2f6a58, 0xc65a7a].map((c) => new THREE.Color(c)); // abanicos

// esconde a quien está junto a la cámara, entre ella y la bola, o en un sector del graderío que se ha desvanecido
const OCULTA_PARS = `
uniform vec3 uBola; uniform float uSector[${SECTORES}];
float ventasVe(vec3 p) {
  vec3 ab = uBola - cameraPosition;
  float k = clamp(dot(p - cameraPosition, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
  int s = int(mod(floor(atan(p.x - ${RUEDO.x.toFixed(1)}, ${RUEDO.z.toFixed(1)} - p.z) / ${(TAU / SECTORES).toFixed(6)} + 0.5), ${SECTORES}.0));
  return smoothstep(0.35, 0.8, uSector[s]) * smoothstep(0.45, 0.7, distance(p, cameraPosition + ab * k)) * smoothstep(1.0, 1.5, distance(p, cameraPosition));
}`;
const OCULTA = '\ntransformed *= ventasVe((modelMatrix * instanceMatrix * vec4(0.0, 0.5, 0.0, 1.0)).xyz);';

/** Envuelve onBeforeCompile para añadir uniformes y trozos: [marca, texto que la sustituye]. */
function retoca(mat, key, uniforms, trozos) {
  const antes = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    antes?.call(mat, sh, r);
    Object.assign(sh.uniforms, uniforms);
    for (const [marca, texto] of trozos) sh.vertexShader = sh.vertexShader.replace(marca, () => texto);
  };
  mat.customProgramCacheKey = () => key;
}

/** Abanico abierto: varillas que alternan claro y oscuro, con el clavillo en el origen. */
function abanicoGeo() {
  const pos = [], col = [], N = 8, R = 0.21;
  for (let i = 0; i < N; i++) {
    const p = (k) => { const a = (k / N - 0.5) * 2.5; return [Math.sin(a) * R, Math.cos(a) * R, i % 2 ? 0.012 : -0.012]; }, c = i % 2 ? 1 : 0.72;
    pos.push(0, 0, 0, ...p(i + 1), ...p(i));
    for (let k = 0; k < 9; k++) col.push(c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function makePublico(asientos, level, sun, u) {
  const gente = aforo(asientos, level, sun);
  if (!gente.length) return null;
  const group = new THREE.Group();
  group.name = 'ventas_publico';
  group.scale.setScalar(PERSONA); // hinchada.js trabaja a tamaño real
  // por cuartos de plaza: lo que queda a la espalda de la cámara no se dibuja
  const cuartos = [[], [], [], []];
  for (const p of gente) cuartos[(p.x > RUEDO.x ? 1 : 0) + (p.z > RUEDO.z ? 2 : 0)].push(p);
  const partes = [];
  for (const cuarto of cuartos) for (let from = 0; from < cuarto.length; from += 900) {
    const tramo = cuarto.slice(from, from + 900).map((p) => ({
      x: p.x / PERSONA, y: p.y / PERSONA, z: p.z / PERSONA, yaw: p.giro + (hash(p.i + 5) - 0.5) * 0.5, sex: hash(p.i + 11) < 0.5 ? 1 : 0,
      variant: 0, skin: Math.floor(hash(p.i + 17) ** 1.7 * 6), seed: Math.floor(hash(p.i + 23) * 4096), phase: hash(p.i + 29) * TAU,
    }));
    const h = createHinchada(tramo, { level: 'high', animate: false });
    for (const mesh of h.group.children) {
      const { aShirt, aPants, aAccent, aMisc } = mesh.geometry.attributes, c = new THREE.Color();
      for (let i = 0; i < mesh.count; i++) {
        const s = i * 7.3 + from + partes.length * 131 + (mesh.name.endsWith('woman') ? 0.5 : 0);
        const camisa = CAMISAS[Math.floor(hash(s) ** 1.35 * CAMISAS.length)], k = 0.88 + hash(s + 2) * 0.2;
        c.copy(camisa).multiplyScalar(k).toArray(aShirt.array, i * 3);
        c.toArray(aAccent.array, i * 3); // sin bufanda: el cuello, de la misma tela
        c.copy(PANTALONES[Math.floor(hash(s + 4) * PANTALONES.length)]).toArray(aPants.array, i * 3);
        aMisc.array[i * 4 + 1] = hash(s + 6) < 0.35 ? 1 : 0;
        aMisc.array[i * 4 + 2] = 0;
      }
      mesh.receiveShadow = true; // el tendido de sombra está a la sombra
      retoca(mesh.material, 'ventas-publico', { uTime: u.uTime, uAnim: u.uAnim, uGlow: { value: 0.04 }, uBola: u.uBola, uSector: u.uSector }, [
        ['#include <common>', `#include <common>${OCULTA_PARS}`],
        ['#include <project_vertex>', `transformed.x += sin(uTime * 0.6 + aMisc.x * 3.0) * 0.025 * position.y;${OCULTA}\n#include <project_vertex>`],
      ]);
    }
    group.add(h.group);
    partes.push(h);
  }
  // abanicos: delante del pecho, aleteando
  const con = gente.filter((p) => hash(p.i + 37) < (p.sombra ? ABANICO.sombra : ABANICO.sol));
  let fans = null;
  if (con.length) {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    retoca(mat, 'ventas-abanico', { uTime: u.uTime, uBola: u.uBola, uSector: u.uSector }, [
      ['#include <common>', `#include <common>\nattribute float aFase;\nuniform float uTime;${OCULTA_PARS}`],
      ['#include <begin_vertex>', `vec3 transformed = vec3(position);
float giro = 0.35 + 0.55 * sin(uTime * 11.0 + aFase) * smoothstep(-0.5, 0.2, sin(uTime * 0.5 + aFase * 2.0));
transformed.yz = vec2(transformed.y * cos(giro) - transformed.z * sin(giro), transformed.y * sin(giro) + transformed.z * cos(giro));${OCULTA}`],
    ]);
    fans = new THREE.InstancedMesh(abanicoGeo(), mat, con.length);
    fans.name = 'ventas_abanicos';
    fans.receiveShadow = true;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), O = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0);
    con.forEach((p, i) => {
      Q.setFromAxisAngle(Y, p.giro);
      fans.setMatrixAt(i, M.compose(P.set(p.x, p.y, p.z).divideScalar(PERSONA).add(O.set(0.13, 0.27, 0.27).applyQuaternion(Q)), Q, S));
      fans.setColorAt(i, PAPELES[Math.floor(hash(p.i + 43) * PAPELES.length)]);
    });
    fans.geometry.setAttribute('aFase', new THREE.InstancedBufferAttribute(Float32Array.from(con, (p) => hash(p.i + 47) * TAU), 1));
    fans.computeBoundingSphere();
    group.add(fans);
  }
  return {
    group, count: gente.length, abanicos: con.length,
    dispose() { for (const h of partes) h.dispose(); if (fans) { fans.geometry.dispose(); fans.material.dispose(); fans.dispose(); } group.removeFromParent(); },
  };
}

// ---------- banderas ----------
const ROJO = [170, 21, 27], GUALDA = [241, 191, 0], CARMESI = [200, 16, 46], BLANCO = [248, 246, 240];
/** ¿Está (x, y) dentro de una estrella de cinco puntas de radio r, con una punta hacia arriba? */
function enEstrella(x, y, r) {
  const d = Math.hypot(x, y);
  if (d > r) return false;
  const paso = TAU / 5, a = Math.abs((((Math.atan2(x, y) % paso) + paso * 1.5) % paso) - paso / 2);
  // recta de la punta (r, 0) al entrante (0,382 r a 36°)
  const ix = 0.382 * r * Math.cos(paso / 2), iy = 0.382 * r * Math.sin(paso / 2), px = d * Math.cos(a), py = d * Math.sin(a);
  return (ix - r) * py - iy * (px - r) >= 0;
}
/** Color (0..255) de una bandera en (u, v), con u desde el mástil y v desde abajo. tipo 0: España; 1: Comunidad de Madrid. */
export function colorBandera(tipo, u, v) {
  const x = u * 1.5; // en altos de bandera: 3 de largo por 2 de alto
  if (tipo === 1) {
    for (let k = 0; k < 7; k++) {
      const arriba = k < 4, cx = 0.75 + (arriba ? k - 1.5 : k - 5) * 0.27, cy = arriba ? 0.635 : 0.365;
      if (enEstrella(x - cx, v - cy, 0.105)) return BLANCO;
    }
    return CARMESI;
  }
  if (v < 0.25 || v > 0.75) return ROJO;
  // escudo simplificado, a un tercio del mástil: cuarteles, corona y columnas
  const ex = x - 0.5, ey = v - 0.49;
  if (Math.abs(ex) < 0.085 && ey > -0.13 && ey < 0.08 && Math.hypot(ex, Math.min(0, ey + 0.045)) < 0.0855) {
    if (Math.hypot(ex, ey + 0.02) < 0.022) return [40, 70, 140];
    return (ex < 0) === (ey > -0.02) ? ROJO : ex < 0 ? [222, 170, 30] : ey > -0.02 ? [226, 218, 214] : [150, 24, 30];
  }
  if (ey >= 0.085 && ey < 0.165 && Math.abs(ex) < 0.075 - (ey - 0.085) * 0.35) return ey < 0.105 ? [176, 120, 20] : [150, 24, 30];
  if (Math.abs(Math.abs(ex) - 0.125) < 0.013 && ey > -0.12 && ey < 0.06) return [205, 205, 200];
  if (Math.abs(Math.abs(ex) - 0.125) < 0.024 && ey >= 0.06 && ey < 0.085) return [176, 120, 20];
  return GUALDA;
}
/** Las dos banderas en una textura: España a la izquierda y Madrid a la derecha, con los bordes suavizados. */
function banderasTex() {
  const W = 256, H = 128, d = new Uint8Array(W * H * 4), S = 3;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sum = [0, 0, 0], tipo = x >= W / 2 ? 1 : 0;
    for (let a = 0; a < S; a++) for (let b = 0; b < S; b++) {
      const c = colorBandera(tipo, ((x % (W / 2)) + (a + 0.5) / S) / (W / 2), (y + (b + 0.5) / S) / H);
      for (let k = 0; k < 3; k++) sum[k] += c[k];
    }
    d.set([...sum.map((s) => Math.round(s / (S * S))), 255], (y * W + x) * 4);
  }
  const t = new THREE.DataTexture(d, W, H);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
/** Banderas al viento. El punto de cada una es la punta de su mástil, que es del modelo. Se alternan: España, Madrid, España… */
function makeBanderas(sitios, level, u) {
  if (!sitios.length) return null;
  const n = sitios.length, map = banderasTex();
  const tela = new THREE.PlaneGeometry(1, 1, { low: 8, medium: 14, high: 22 }[level] ?? 22, level === 'low' ? 1 : 4).translate(0.5, -0.5, 0);
  const mat = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide });
  retoca(mat, 'ventas-bandera', { uTime: u.uTime }, [
    ['#include <common>', `#include <common>
attribute vec2 aBandera; // fase, tipo
uniform float uTime;
float ventasOnda(vec2 p) {
  float w = uTime * 6.2 + aBandera.x, racha = 0.75 + 0.25 * sin(uTime * 0.7 + aBandera.x);
  return p.x * racha * (0.1 * sin(p.x * 7.5 - w + p.y * 1.6) + 0.045 * sin(p.x * 13.0 - w * 1.63 + p.y * 3.0));
}`],
    ['#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2((clamp(uv.x, 0.006, 0.994) + aBandera.y) * 0.5, uv.y);'],
    ['#include <beginnormal_vertex>', `float e = 0.02;
vec3 objectNormal = normalize(vec3(-(ventasOnda(position.xy + vec2(e, 0.0)) - ventasOnda(position.xy)) / (e * ${TELA[0]}), -(ventasOnda(position.xy + vec2(0.0, e)) - ventasOnda(position.xy)) / (e * ${TELA[1]}), 1.0));`],
    ['#include <begin_vertex>', `vec3 transformed = vec3(position.x * ${TELA[0]} * 0.95, position.y * ${TELA[1]} - 0.09 * position.x * position.x * (1.0 - 0.5 * sin(uTime * 0.7 + aBandera.x)), ventasOnda(position.xy));`],
  ]);
  const telas = new THREE.InstancedMesh(tela, mat, n), M = new THREE.Matrix4(), datos = new Float32Array(n * 2);
  sitios.forEach(([x, y, z], i) => {
    telas.setMatrixAt(i, M.makeRotationY(VIENTO + (hash(i + 3) - 0.5) * 0.25).setPosition(x, y - 0.03, z));
    datos.set([hash(i + 9) * TAU, i % 2], i * 2);
  });
  tela.setAttribute('aBandera', new THREE.InstancedBufferAttribute(datos, 2));
  telas.name = 'ventas_banderas';
  telas.computeBoundingSphere();
  telas.boundingSphere.radius += 1; // el ondeo se calcula en la GPU
  return { group: telas, count: n, dispose() { map.dispose(); tela.dispose(); mat.dispose(); telas.dispose(); telas.removeFromParent(); } };
}

// ---------- capotes colgados ----------
/** Capotes de adorno doblados sobre la barrera: la pieza de ventasPiezas.js, repetida. Su punto es el centro del canto de arriba. */
function makeCapotes(sitios, level, style) {
  if (!sitios.length) return null;
  const pieza = makeCapoteColgado({ level, style }), una = pieza.getObjectByProperty('isMesh', true), M = new THREE.Matrix4();
  const mesh = new THREE.InstancedMesh(una.geometry, una.material, sitios.length);
  sitios.forEach(([x, y, z, giro], i) => mesh.setMatrixAt(i, M.makeRotationY(giro).setPosition(x, y, z)));
  mesh.name = 'ventas_capotes';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return { group: mesh, count: sitios.length, dispose() { pieza.userData.dispose(); mesh.dispose(); mesh.removeFromParent(); } };
}

// ---------- polvo ----------
/** Polvo del albero: motas y unas pocas nubecillas bajas. Brilla a contraluz y solo donde entra el sol. */
function makePolvo(level, theme, sun, u) {
  const q = VENTAS_COUNT[level] ?? VENTAS_COUNT.high, n = q.polvo + q.nubes, pos = new Float32Array(n * 3), dat = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const nube = i >= q.polvo, a = hash(i + 101) * TAU, r = RUEDO.r * 0.97 * Math.sqrt(hash(i + 211));
    pos.set([RUEDO.x + Math.cos(a) * r, nube ? 0.35 + hash(i + 307) * 0.5 : 0.15 + hash(i + 307) ** 1.6 * 5.5, RUEDO.z + Math.sin(a) * r], i * 3);
    dat.set([nube ? 1.9 + hash(i + 401) * 1.2 : 0.02 + hash(i + 401) * 0.03, hash(i + 503) * TAU, nube ? 0.05 : 0.65], i * 3);
  }
  const geo = new THREE.BufferGeometry(), l = Math.hypot(sun[0], sun[2]) || 1, alto = { value: 900 }, buf = new THREE.Vector2();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aDato', new THREE.BufferAttribute(dat, 3)); // tamaño (m), fase, fuerza
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(RUEDO.x, 3, RUEDO.z), RUEDO.r + 4);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: u.uTime, uAlto: alto, uSol: { value: new THREE.Vector3(...sun).normalize() }, uHacia: { value: new THREE.Vector3(sun[0] / l, sun[1] / l, sun[2] / l) },
      uColor: { value: new THREE.Color(theme?.sunColor ?? 0xffe2b4).lerp(new THREE.Color(0xe8b56a), 0.45) },
    },
    vertexShader: `
attribute vec3 aDato; uniform float uTime; uniform float uAlto; uniform vec3 uSol; uniform vec3 uHacia; varying float vLuz;
void main() {
  float t = uTime, f = aDato.y;
  vec3 p = position + vec3(0.5 * sin(t * 0.13 + f) + 0.12 * sin(t * 0.7 + f * 3.0), 0.22 * sin(t * 0.21 + f * 2.0), 0.5 * cos(t * 0.11 + f * 1.7));
  // el rayo hacia el sol, ¿pasa por encima del tejado?
  vec2 q = p.xz - vec2(${RUEDO.x.toFixed(1)}, ${RUEDO.z.toFixed(1)});
  float b = dot(q, uHacia.xz), k = max(0.0, b * b - dot(q, q) + ${(ALERO.r ** 2).toFixed(1)});
  float sol = smoothstep(${(ALERO.h - 0.5).toFixed(1)}, ${(ALERO.h + 0.5).toFixed(1)}, p.y + (sqrt(k) - b) * uHacia.y);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec3 mira = normalize((modelMatrix * vec4(p, 1.0)).xyz - cameraPosition);
  float contra = pow(0.5 + 0.5 * dot(mira, uSol), 4.0);
  float titila = aDato.x < 0.5 ? 0.6 + 0.4 * sin(t * 1.9 + f * 5.0) : 1.0;
  vLuz = aDato.z * sol * (0.12 + 0.88 * contra) * titila * smoothstep(0.4, 1.6, -mv.z);
  gl_Position = projectionMatrix * mv;
  float px = aDato.x * uAlto * 0.5 * projectionMatrix[1][1] / max(0.1, -mv.z);
  // más pequeña que un píxel y medio: no encoge más, se apaga (sin parpadeo)
  if (aDato.x < 0.5 && px < 1.5) { vLuz *= px / 1.5; px = 1.5; }
  gl_PointSize = min(px, uAlto * 0.3);
}`,
    fragmentShader: `
uniform vec3 uColor; varying float vLuz;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0, a = 1.0 - smoothstep(0.0, 1.0, d);
  a *= a * vLuz;
  if (a < 0.002) discard;
  gl_FragColor = vec4(uColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const mesh = new THREE.Points(geo, mat);
  mesh.name = 'ventas_polvo';
  mesh.renderOrder = 5;
  mesh.onBeforeRender = (r) => { alto.value = r.getDrawingBufferSize(buf).y || 900; };
  return { group: mesh, count: n, dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); } };
}

// ---------- pájaros ----------
/** Vencejos en corro por encima del tejado y alguna paloma más baja, por fuera del ruedo. */
export function bandadaVentas(n) {
  return Array.from({ length: n }, (_, i) => {
    const paloma = i % 3 === 2, s = hash(i + 7) < 0.5 ? -1 : 1;
    return paloma
      ? { paloma, r: 15 + hash(i + 13) * 7, y: 10.2 + hash(i + 19) * 2, v: s * (0.17 + hash(i + 31) * 0.06), fase: hash(i + 37) * TAU, talla: 0.17 }
      : { paloma, r: 8 + hash(i + 13) * 15, y: 12 + hash(i + 19) * 7, v: s * (0.32 + hash(i + 31) * 0.25), fase: hash(i + 37) * TAU, talla: 0.15 };
  });
}
function makePajaros(level, u) {
  const aves = bandadaVentas((VENTAS_COUNT[level] ?? VENTAS_COUNT.high).pajaros);
  // pico hacia +z; alas en ±x, echadas atrás; z y |x| se reajustan en el sombreador según el ave
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0.55, 0.1, 0, 0, -0.1, 0, 0, 0.1, 0, 0, 0, 0, -0.65, -0.1, 0, 0, // cuerpo
    0.05, 0, 0.2, 1, 0, -0.42, 0.05, 0, -0.16, -0.05, 0, 0.2, -0.05, 0, -0.16, -1, 0, -0.42, // alas
  ], 3));
  g.setAttribute('aOrbita', new THREE.InstancedBufferAttribute(Float32Array.from(aves.flatMap((a) => [a.r, a.y, a.v, a.fase])), 4));
  g.setAttribute('aAve', new THREE.InstancedBufferAttribute(Float32Array.from(aves.flatMap((a) => [a.paloma ? 1 : 0, a.talla])), 2));
  g.instanceCount = aves.length;
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: u.uTime },
    vertexShader: `
#include <fog_pars_vertex>
attribute vec4 aOrbita; attribute vec2 aAve; uniform float uTime; varying vec3 vCol;
void main() {
  float a = aOrbita.w + aOrbita.z * uTime, s = sign(aOrbita.z), f = aOrbita.w;
  float r = aOrbita.x * (1.0 + 0.16 * sin(a * 1.7 + f));
  vec3 c = vec3(${RUEDO.x.toFixed(1)} + cos(a) * r, aOrbita.y + 0.9 * sin(a * 2.3 + f), ${RUEDO.z.toFixed(1)} + sin(a) * r * 0.85);
  // el vencejo aletea a rachas y planea; la paloma no para
  float bate = mix(sin(uTime * 30.0 + f) * smoothstep(0.0, 0.5, sin(uTime * 0.9 + f * 3.0)), sin(uTime * 19.0 + f), aAve.x);
  vec3 p = position;
  p.z = mix(p.z, p.z + abs(p.x) * 0.22, aAve.x);
  p.x *= mix(1.0, 0.82, aAve.x);
  p.y += abs(p.x) * (0.12 + bate * mix(0.35, 0.7, aAve.x));
  // avanza por la tangente y se inclina hacia dentro
  vec3 z = normalize(vec3(-sin(a) * s, 0.0, cos(a) * s)), dentro = normalize(vec3(-cos(a), 0.0, -sin(a)));
  vec3 y = normalize(vec3(0.0, 1.0, 0.0) + dentro * 0.55), x = cross(y, z);
  vec4 mvPosition = modelViewMatrix * vec4(c + (x * p.x + y * p.y + z * p.z) * aAve.y, 1.0);
  vCol = mix(vec3(0.028, 0.024, 0.022), vec3(0.24, 0.26, 0.3), aAve.x);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
    fragmentShader: `
#include <fog_pars_fragment>
varying vec3 vCol;
void main() {
  gl_FragColor = vec4(vCol, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'ventas_pajaros';
  mesh.frustumCulled = false;
  return { group: mesh, count: aves.length, dispose() { g.dispose(); mat.dispose(); mesh.removeFromParent(); } };
}

/** Cuánto se levanta el público `dt` segundos después de un «¡olé!»: sube en un cuarto de segundo y se sienta poco a poco. */
export const animoOle = (dt) => (dt < 0 || dt > 2.6 ? 0 : Math.min(1, dt / 0.25) * Math.min(1, (2.6 - dt) / 1.2));

/**
 * Pone en marcha la plaza sobre su modelo. Devuelve null si el modelo no es el suyo.
 * course: para el «¡olé!» del público al pisar un capote (course.boosts); theme: sol y color de la luz. Los dos son opcionales.
 */
export function darVidaVentas(root, { level = 'high', still = false, course = null, theme = null } = {}) {
  let data = null;
  root.traverse((o) => { if (!data && o.userData?.ventas) data = parseVentas(o.userData.ventas); });
  if (!data) return null;
  const sun = theme?.sunDir ?? SOL, u = { uTime: { value: 0 }, uAnim: { value: 0 }, uBola: { value: new THREE.Vector3(RUEDO.x, 0, RUEDO.z) }, uSector: { value: new Array(SECTORES).fill(1) } };
  const group = new THREE.Group();
  group.name = 'vida-ventas'; // la miniatura lo puede ocultar por este nombre (courseModelRules.js)
  const publico = makePublico(data.publico, level, sun, u), banderas = makeBanderas(data.banderas, level, u), capotes = makeCapotes(data.capotes, level, theme?.decor?.boost);
  const polvo = makePolvo(level, theme, sun, u), pajaros = makePajaros(level, u);
  const partes = [publico, banderas, capotes, polvo, pajaros].filter(Boolean);
  group.add(...partes.map((p) => p.group));
  group.traverse((o) => { o.raycast = () => {}; }); // la cámara y el puntero no chocan con nada de esto
  root.add(group);
  // graderío, Puerta Grande y torres: se aclaran si tapan la bola, y el público de cada sector se va con él
  const mitad = new THREE.Vector3(), vistos = new Set();
  // casi todo son láminas de una cara: por las dos, para que nada se vea hueco desde dentro o por detrás. La sombra, como antes
  root.traverse((o) => {
    if (!o.isMesh || group.getObjectById(o.id)) return;
    for (const m of [o.material].flat()) if (!vistos.has(m) && m.side === THREE.FrontSide) { vistos.add(m); m.side = THREE.DoubleSide; m.shadowSide = THREE.BackSide; m.forceSinglePass = true; }
  });
  const alturas = course ? makeHeights(root, course, { reach: 16, exact: true, onFade: (s) => {
    if (!/vis_alto_grada/i.test(s.name)) return;
    s.box.getCenter(mitad);
    u.uSector.value[sectorDe(mitad.x, mitad.z)] = s.opacity;
  } }) : null;
  let pisa = false, ole = -1e9;
  return {
    group,
    count: { publico: publico?.count ?? 0, abanicos: publico?.abanicos ?? 0, banderas: banderas?.count ?? 0, capotes: capotes?.count ?? 0, polvo: polvo.count, pajaros: pajaros.count },
    /** En cada fotograma. Con movimiento reducido (still) todo queda quieto, pero el público sigue sin tapar la bola. */
    update(t, ball = null, cam = null, overview = false) {
      alturas?.update(ball, cam, overview);
      if (ball) u.uBola.value.set(ball.x, ball.y ?? 0, ball.z);
      if (still) return;
      const ahora = !!(ball && course?.boosts && onBoost(course, ball.x, ball.z));
      if (t < ole) ole = -1e9; // el hoyo ha vuelto a empezar
      if (ahora && !pisa) ole = t;
      pisa = ahora;
      u.uTime.value = t;
      u.uAnim.value = animoOle(t - ole);
    },
    /** El sector del graderío con centro en (x, z) se ha desvanecido hasta `opacidad` (0..1): su público se va con él. */
    sector(x, z, opacidad) { u.uSector.value[sectorDe(x, z)] = opacidad; },
    dispose() { for (const p of partes) p.dispose(); alturas?.dispose(); group.removeFromParent(); },
  };
}
