// Ciudad del Salón Arcade (01-TOOLS/blender/arcade): materiales sin luces del modelo y su vida (bolas de acero por los
// raíles y fichas sueltas del río y la cascada). Los datos vienen en la propiedad `ciudad` del nodo raíz del glb.
// El resto de la vida (coches, garra, corriente del río) va por los nodos `anim_` de courseModel.js.

import * as THREE from 'three';

/** Segundos de la animación: uno para todos los materiales (se comparten desde la caché del modelo). */
const reloj = { value: 0 };
const RADIO_BOLA = 0.62;
/** Velocidad del dibujo del río en repeticiones por segundo (la de `anim_water_fall*` en courseModel.js). */
const REP_RIO = 0.45;

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const lista = (v, n) => Array.isArray(v) && v.length === n && v.every(num);

/** Lee y valida la propiedad `ciudad` (texto JSON u objeto). null si no sirve. */
export function parseCiudad(raw) {
  let d = raw;
  if (typeof raw === 'string') {
    try { d = JSON.parse(raw); } catch { return null; }
  }
  if (!d || typeof d !== 'object' || !num(d.luz) || !num(d.gan)) return null;
  if (!d.bruma || !Object.values(d.bruma).every(num) || !d.aire || !Object.values(d.aire).every((c) => lista(c, 3))) return null;
  const vias = (Array.isArray(d.vias) ? d.vias : []).filter((v) => Array.isArray(v?.p) && v.p.length > 2 && v.p.every((p) => lista(p, 3)) && num(v.n) && num(v.v));
  const rio = d.rio && Array.isArray(d.rio.eje) && d.rio.eje.length > 1 && d.rio.eje.every((p) => lista(p, 3)) && num(d.rio.y) && num(d.rio.rep) ? d.rio : null;
  const c = d.cascada;
  const cascada = c && lista(c.boca, 3) && lista(c.fin, 3) && lista(c.lado, 3) && lista(c.ancho, 2) && num(c.exp) ? c : null;
  return { ...d, vias, rio, cascada };
}

const datosDe = (root) => {
  let d = null;
  root.traverse((o) => { if (!d && o.userData?.ciudad) d = parseCiudad(o.userData.ciudad); });
  return d;
};

// ---------- materiales ----------
const f = (v) => { const s = String(v); return /[.e]/.test(s) ? s : `${s}.0`; };
const v3 = (c) => `vec3(${c.map(f).join(', ')})`;

/** Bruma de la ciudad (la misma cuenta que ver_arcade.py): lo que depende de la distancia, por vértice; la altura, por píxel. */
const brumaVertice = ({ bruma: b, aire: a }, oro) => `
  vec4 arcP = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    arcP = instanceMatrix * arcP;
  #endif
  arcP = modelMatrix * arcP;
  vArcPos = arcP.xyz;
  float arcR = length(arcP.xz);
  float arcN = pow(max(0.5 - 0.5 * arcP.z / max(arcR, 0.01), 0.0), 1.6);
  vArcBruma.rgb = mix(${v3(a.bajo)}, mix(${v3(a.sur)}, ${v3(a.norte)}, arcN), smoothstep(${f(b.c0)}, ${f(b.c1)}, arcR));
  vArcBruma.a = 1.0 - smoothstep(${f(b.r0)}, ${f(b.r1)}, arcR) * ${f(b.tope)};
  vArcBajo = ${f(b.bajo0)} + ${f(b.bajo1)} * smoothstep(${f(b.b0)}, ${f(b.b1)}, arcR);${num(b.oro) ? `
  #ifdef ${oro ? 'USE_MAP' : 'USE_INSTANCING'} // el río y sus fichas brillan por encima de la bruma
    vArcBruma.a = 1.0 - (1.0 - vArcBruma.a) * ${f(b.oro)};
    vArcBajo *= ${f(b.oro)};
  #endif` : ''}`;
const brumaPixel = ({ bruma: b }) => `
  outgoingLight = mix(vArcBruma.rgb, outgoingLight, vArcBruma.a * (1.0 - vArcBajo * exp(-max(vArcPos.y - ${f(b.suelo)}, 0.0) / ${f(b.alto)})));`;
const PASO = 'varying vec3 vArcPos;\nvarying vec4 vArcBruma;\nvarying float vArcBajo;\n';

function conBruma(m, clave, datos, { vertice = '', pixel = (s) => s, varias = '', oro = false } = {}) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.arcT = reloj;
    sh.vertexShader = PASO + varias + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>${brumaVertice(datos, oro)}${vertice}`);
    sh.fragmentShader = `uniform float arcT;\n${PASO}${varias}${pixel(sh.fragmentShader)}`.replace('#include <opaque_fragment>', `${brumaPixel(datos)}\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `arcade-${clave}`;
  return m;
}

/** Atlas x mapa de luz horneado; el alfa del atlas dice qué brilla. Las pantallas barren y las luces laten despacio. */
function pintura(datos) {
  const p = lista(datos.pantallas, 4) ? datos.pantallas : null;
  const barrido = p ? `
      float arcPan = step(${f(p[0])}, vMapUv.x) * step(vMapUv.x, ${f(p[2])}) * step(${f(p[1])}, vMapUv.y) * step(vMapUv.y, ${f(p[3])});
      float arcY = fract((vMapUv.y - ${f(p[1])}) / ${f(p[3] - p[1])} - arcT * 0.16 + arcFase);
      arcLate += arcPan * (0.34 * smoothstep(0.0, 0.25, arcY) * (1.0 - smoothstep(0.25, 0.5, arcY)) - 0.06);` : '';
  return (s) => s.replace('#include <aomap_fragment>', `
    {
      vec3 arcLuz = texture2D(aoMap, vAoMapUv).rgb;
      float arcFase = dot(floor(vArcPos * 0.22), vec3(0.37, 0.61, 0.83));
      float arcLate = 1.0 + 0.10 * sin(arcT * 0.8 + arcFase * 6.2832);${barrido}
      reflectedLight.indirectDiffuse = mix(arcLuz * arcLuz * ${f(datos.luz)}, vec3(${f(datos.gan)} * arcLate), clamp((diffuseColor.a - 0.1) / 0.9, 0.0, 1.0));
    }`);
}

/** Cromo barato: el reflejo mira a un cielo inventado (suelo oscuro, horizonte rosa, noche azul y un foco). */
const CROMO = (s) => s.replace('#include <aomap_fragment>', `
    {
      vec3 arcV = normalize(vArcPos - cameraPosition);
      vec3 arcF = reflect(arcV, normalize(vArcNor));
      vec3 arcC = mix(vec3(0.05, 0.035, 0.085), vec3(0.27, 0.15, 0.27), smoothstep(-0.5, 0.0, arcF.y));
      arcC = mix(arcC, vec3(0.10, 0.105, 0.20), smoothstep(0.02, 0.45, arcF.y));
      float arcL = arcF.y * 0.75 + arcF.z * 0.45;
      #ifdef USE_INSTANCING
        arcC += vec3(0.95, 0.92, 1.1) * smoothstep(0.62, 0.86, arcL);
      #else
        arcC += vec3(0.42, 0.42, 0.50) * smoothstep(0.1, 0.9, arcL); // en un tubo fino, un brillo ancho: el estrecho parpadea
      #endif
      arcC += vec3(0.7, 0.2, 0.3) * smoothstep(0.8, 0.98, -arcF.z) * smoothstep(-0.1, 0.1, arcF.y);
      reflectedLight.indirectDiffuse = arcC;
    }`);
const NORMAL = `
  vec3 arcNor = normal;
  #ifdef USE_INSTANCING
    arcNor = mat3(instanceMatrix) * arcNor;
  #endif
  vArcNor = mat3(modelMatrix) * arcNor;`;

function nuevo(viejo, datos) {
  const basico = (o) => new THREE.MeshBasicMaterial({ fog: false, ...o });
  const gan = new THREE.Color().setScalar(datos.gan);
  switch (viejo.name) {
    case 'arcade_ciudad':
      if (!viejo.map || !viejo.aoMap) return null;
      return conBruma(basico({ map: viejo.map, aoMap: viejo.aoMap }), 'ciudad', datos, { pixel: pintura(datos) });
    case 'arcade_cromo':
      return conBruma(basico({}), 'cromo', datos, { vertice: NORMAL, varias: 'varying vec3 vArcNor;\n', pixel: CROMO });
    case 'arcade_rio':
      return conBruma(basico({ map: viejo.map, color: gan }), 'rio', datos, { oro: true });
    case 'arcade_cascada':
      return conBruma(basico({ map: viejo.map, color: gan, transparent: true, depthWrite: false, side: THREE.DoubleSide }), 'rio', datos, { oro: true });
    case 'arcade_sol':
      return basico({ map: viejo.map, color: gan, transparent: true, depthWrite: false });
    case 'arcade_cielo':
      return basico({ map: viejo.map, dithering: true });
    case 'arcade_vidrio':
      return basico({ color: viejo.color, opacity: viejo.opacity, transparent: true, depthWrite: false });
    case 'arcade_flecha':
    case 'arcade_claro':
      // calcos a milímetros del suelo, con las luces del motor
      return Object.assign(viejo.clone(), { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
    default:
      return null;
  }
}

/** Material del glb -> el suyo de aquí: como el modelo, se queda en la caché y lo comparten todos los montajes. */
const hechos = new WeakMap();

/**
 * Cambia los materiales de la ciudad por los suyos (sin luces, con su mapa de luz y su bruma) en un modelo montado.
 * Los demás modelos no traen `ciudad` y se quedan como están. Devuelve cuántas mallas cambió.
 */
export function prepararCiudad(root) {
  const datos = datosDe(root);
  if (!datos) return 0;
  let n = 0;
  const cambia = (m) => {
    if (!hechos.has(m)) {
      const propio = nuevo(m, datos);
      if (propio) {
        propio.name = m.name;
        propio.userData.gcbShared = true;
        hechos.set(propio, null); // si se monta dos veces, no se vuelve a cambiar
      }
      hechos.set(m, propio);
    }
    const propio = hechos.get(m);
    if (propio) n++;
    return propio ?? m;
  };
  root.traverse((o) => {
    if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(cambia) : cambia(o.material);
  });
  return n;
}

// ---------- vida ----------
/** Recorrido por longitud: puntos y distancia acumulada en arrays planos. */
function camino(puntos, cerrado) {
  const n = puntos.length + (cerrado ? 1 : 0);
  const p = new Float32Array(n * 3), s = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const q = puntos[i % puntos.length];
    p.set(q, i * 3);
    if (i) s[i] = s[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2], p[i * 3 + 2] - p[i * 3 - 1]);
  }
  return { p, s, n, largo: s[n - 1] };
}

/** Escribe en `out` el punto a distancia d (0..largo) del camino. Devuelve el índice del tramo. */
function punto(c, d, out) {
  let a = 0, b = c.n - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (c.s[m] <= d) a = m; else b = m;
  }
  const k = (d - c.s[a]) / Math.max(1e-6, c.s[b] - c.s[a]);
  for (let i = 0; i < 3; i++) out[i] = c.p[a * 3 + i] + (c.p[b * 3 + i] - c.p[a * 3 + i]) * k;
  return a;
}

/** Ficha: disco con la cara del atlas. Las UV van en el espacio de `map` (que trae su propia escala). */
function geometriaFicha(datos, map) {
  const g = new THREE.CylinderGeometry(0.4, 0.4, 0.09, 14, 1);
  const uv = g.attributes.uv;
  const [x0, y0, x1, y1] = datos.ficha, [cx, cy] = datos.canto;
  const nCanto = 15 * 2; // CylinderGeometry: primero el costado, luego las tapas
  for (let i = 0; i < uv.count; i++) {
    const u = i < nCanto ? cx : x0 + (x1 - x0) * uv.getX(i);
    const v = i < nCanto ? cy : y0 + (y1 - y0) * uv.getY(i);
    uv.setXY(i, (u - map.offset.x) / map.repeat.x, (v - map.offset.y) / map.repeat.y);
  }
  g.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(uv.count * 2).fill(1), 2));
  return g;
}

const azar = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

/**
 * Bolas de acero y fichas sueltas del modelo. level: 'high' | 'medium' | 'low' (la mitad de bolas y un tercio de fichas).
 * animate false: todo quieto en su primer sitio. Devuelve { group, bolas, fichas, update(t), dispose() } o null si el
 * modelo no trae ciudad.
 */
export function createCiudadArcade(root, { level = 'high', animate = true } = {}) {
  const datos = datosDe(root);
  if (!datos) return null;
  const mats = {};
  root.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) mats[m.name] ??= m; });
  const group = new THREE.Group();
  group.name = 'nocast_ciudad_vida';
  const out = new Float32Array(3);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1);
  const instancias = (g, m, n, name) => {
    const malla = new THREE.InstancedMesh(g, m, n);
    malla.name = name;
    malla.frustumCulled = false;
    malla.castShadow = malla.receiveShadow = false;
    malla.instanceMatrix.setUsage(animate ? THREE.DynamicDrawUsage : THREE.StaticDrawUsage);
    group.add(malla);
    return malla;
  };

  const vias = datos.vias.map((v) => ({ c: camino(v.p, true), v: v.v, n: level === 'low' ? Math.ceil(v.n / 2) : v.n }));
  const nBolas = vias.reduce((s, v) => s + v.n, 0);
  const bolas = nBolas && mats.arcade_cromo
    ? instancias(new THREE.SphereGeometry(RADIO_BOLA, level === 'low' ? 14 : 24, level === 'low' ? 10 : 16), mats.arcade_cromo, nBolas, 'nocast_ciudad_bolas') : null;

  const conFichas = lista(datos.ficha, 4) && lista(datos.canto, 2) && mats.arcade_ciudad?.map;
  const parte = level === 'low' ? 0.34 : level === 'medium' ? 0.7 : 1;
  const rio = conFichas && datos.rio ? camino(datos.rio.eje.map(([x, z]) => [x, datos.rio.y, z]), false) : null;
  const nRio = rio ? Math.round(170 * parte) : 0, nCae = conFichas && datos.cascada ? Math.round(80 * parte) : 0;
  const fichas = nRio + nCae ? instancias(geometriaFicha(datos, mats.arcade_ciudad.map), mats.arcade_ciudad, nRio + nCae, 'nocast_ciudad_fichas') : null;
  const semilla = new Float32Array((nRio + nCae) * 4);
  for (let i = 0; i < semilla.length; i++) semilla[i] = azar(i >> 2, i & 3);
  const vRio = datos.rio ? datos.rio.rep * REP_RIO : 0;

  function coloca(t) {
    reloj.value = t;
    if (bolas) {
      let i = 0;
      for (let j = 0; j < vias.length; j++) {
        const { c, v, n } = vias[j];
        for (let k = 0; k < n; k++) {
          punto(c, (t * v + (c.largo * k) / n) % c.largo, out);
          M.makeTranslation(out[0], out[1], out[2]);
          bolas.setMatrixAt(i++, M);
        }
      }
      bolas.instanceMatrix.needsUpdate = true;
    }
    if (!fichas) return;
    for (let i = 0; i < nRio + nCae; i++) {
      const a = semilla[i * 4], b = semilla[i * 4 + 1], c = semilla[i * 4 + 2], d = semilla[i * 4 + 3];
      if (i < nRio) {
        // flota con la corriente, cabeceando
        const s = (a * rio.largo + t * vRio) % rio.largo;
        const k = punto(rio, s, out);
        const dx = rio.p[k * 3 + 3] - rio.p[k * 3], dz = rio.p[k * 3 + 5] - rio.p[k * 3 + 2], l = Math.hypot(dx, dz) || 1;
        const lado = (b * 2 - 1) * datos.rio.eje[k][2] * 0.85;
        P.set(out[0] - (dz / l) * lado, out[1] + 0.05 * Math.sin(t * 1.3 + d * 40), out[2] + (dx / l) * lado);
        E.set(0.45 * Math.sin(t * 0.7 + c * 40), c * 6.28, 0.4 * Math.sin(t * 0.9 + d * 40));
      } else {
        // cae por la parábola de la lámina, dando vueltas
        const q = datos.cascada, u = (a + t * 0.42) % 1, w = (q.ancho[0] + (q.ancho[1] - q.ancho[0]) * u) * (b * 2 - 1);
        P.set(
          q.boca[0] + (q.fin[0] - q.boca[0]) * u + q.lado[0] * w,
          q.boca[1] + (q.fin[1] - q.boca[1]) * u ** q.exp + q.lado[1] * w + 0.12 + c * 0.35,
          q.boca[2] + (q.fin[2] - q.boca[2]) * u + q.lado[2] * w,
        );
        E.set(t * (2 + c * 3) + d * 6.28, d * 6.28, t * (1 + b * 2));
      }
      M.compose(P, Q.setFromEuler(E), S);
      fichas.setMatrixAt(i, M);
    }
    fichas.instanceMatrix.needsUpdate = true;
  }
  coloca(0);

  return {
    group,
    bolas,
    fichas,
    update(t) { if (animate) coloca(t); },
    dispose() {
      for (const m of [bolas, fichas]) {
        m?.geometry.dispose();
        m?.dispose(); // los materiales son del modelo (caché)
      }
      group.removeFromParent();
    },
  };
}

/** Viste un modelo recién montado: materiales y vida, colgada de su raíz. null si no es el del Salón Arcade. */
export function vestirCiudad(root, opts) {
  prepararCiudad(root);
  const ciudad = createCiudadArcade(root, opts);
  if (ciudad) root.add(ciudad.group);
  return ciudad;
}
