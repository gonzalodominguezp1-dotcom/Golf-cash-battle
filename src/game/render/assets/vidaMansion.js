// La vida de La Mansión Encantada: cuervos que picotean y echan a volar, murciélagos, espectros entre las tumbas, manos que
// asoman de las fosas, bruma que pasa, un ojo que sigue a la bola, siluetas tras las ventanas, libros y velas que flotan,
// arañas, el péndulo del reloj y los árboles al viento.
//
// - Solo dibujo: no toca la física ni el azar del juego. Todo es función del tiempo.
// - Nada estorba: lo de dentro va por encima de 2,2 m del suelo y lo de fuera, fuera de la pista (o volando alto).
// - Los sitios los da el modelo (propiedad `vida` de su nodo raíz: 01-TOOLS/blender/mansion). Sin ella, no hay nada.
// - still (movimiento reducido): todo en su pose, quieto.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const COUNT = { low: { bats: 9, wisps: 10 }, medium: { bats: 14, wisps: 18 }, high: { bats: 18, wisps: 24 } };
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Azar fijo por índice, 0..1. */
const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

/** Pieza de un color, colocada. */
function part(geo, color, { at = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)));
  g.deleteAttribute('uv');
  const c = new THREE.Color(color), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const join = (parts) => { const g = mergeGeometries(parts); parts.forEach((p) => p.dispose()); return g; };
/** Láminas sueltas (triángulos por las dos caras las pone el material). */
function sheet(points, color) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((points.length) * 2).fill(0), 2));
  g.computeVertexNormals();
  return part(g, color);
}

// ---------- formas ----------
function crowBody() {
  const n = 0x343a5c;
  return join([
    part(new THREE.IcosahedronGeometry(0.1, 1), n, { at: [0, 0.18, 0], scale: [0.85, 0.85, 1.7], rot: [-0.35, 0, 0] }),
    part(new THREE.IcosahedronGeometry(0.068, 1), n, { at: [0, 0.31, 0.15] }),
    part(new THREE.ConeGeometry(0.026, 0.12, 5), 0xd8a850, { at: [0, 0.3, 0.255], rot: [Math.PI / 2, 0, 0] }),
    part(new THREE.BoxGeometry(0.08, 0.02, 0.2), n, { at: [0, 0.12, -0.23], rot: [0.2, 0, 0] }),
    ...[-1, 1].flatMap((s) => [
      part(new THREE.BoxGeometry(0.012, 0.12, 0.012), 0xd8a850, { at: [s * 0.032, 0.05, 0.01] }),
      part(new THREE.BoxGeometry(0.014, 0.022, 0.022), 0xff7a50, { at: [s * 0.058, 0.33, 0.18] }),
    ]),
  ]);
}
/** Ala derecha (hacia +x) con la bisagra en el origen. */
const crowWing = () => sheet([[0, 0, 0.09], [0.3, 0, 0.05], [0, 0, -0.12], [0.3, 0, 0.05], [0.24, 0, -0.16], [0, 0, -0.12], [0.3, 0, 0.05], [0.5, 0, -0.1], [0.24, 0, -0.16]], 0x4a5078);
const batBody = () => join([
  part(new THREE.IcosahedronGeometry(0.075, 0), 0x3a2d50, { scale: [0.8, 0.8, 1.4] }),
  ...[-1, 1].map((s) => part(new THREE.ConeGeometry(0.025, 0.07, 3), 0x3a2d50, { at: [s * 0.03, 0.08, 0.06] })),
]);
const batWing = () => sheet([[0, 0, 0.07], [0.24, 0.02, 0.1], [0, 0, -0.08], [0.24, 0.02, 0.1], [0.2, 0, -0.12], [0, 0, -0.08], [0.24, 0.02, 0.1], [0.5, 0, -0.06], [0.33, 0, -0.03], [0.24, 0.02, 0.1], [0.33, 0, -0.03], [0.2, 0, -0.12]], 0x55406e);
/** Mano de esqueleto: antebrazo y dedos, desde el codo en el origen. */
function handShape() {
  const b = 0xc9d6b4;
  return join([
    part(new THREE.CylinderGeometry(0.035, 0.05, 0.62, 6), b, { at: [0, 0.31, 0] }),
    part(new THREE.BoxGeometry(0.16, 0.13, 0.05), b, { at: [0, 0.67, 0] }),
    ...[-0.06, -0.02, 0.02, 0.06].flatMap((x, i) => [
      part(new THREE.CylinderGeometry(0.013, 0.016, 0.12, 5), b, { at: [x * 1.15, 0.78, 0.01], rot: [0.2, 0, -x * 3] }),
      part(new THREE.CylinderGeometry(0.009, 0.013, 0.11, 5), b, { at: [x * 1.55, 0.87 + (i % 3 ? 0.015 : 0), 0.055], rot: [0.75, 0, -x * 3] }),
    ]),
    part(new THREE.CylinderGeometry(0.012, 0.016, 0.13, 5), b, { at: [0.11, 0.7, 0.02], rot: [0.3, 0, -1] }),
  ]);
}
const ghostShape = () => {
  const g = new THREE.LatheGeometry([[0.44, 0], [0.4, 0.35], [0.3, 0.8], [0.25, 1.15], [0.24, 1.4], [0.17, 1.58], [0, 1.66]].map(([r, y]) => new THREE.Vector2(r, y)), 14);
  return g;
};
const bookCover = (hue) => join([
  part(new THREE.BoxGeometry(0.2, 0.016, 0.3), hue, { at: [0.1, 0, 0] }),
  part(new THREE.BoxGeometry(0.17, 0.03, 0.26), 0xe8dcc0, { at: [0.09, 0.022, 0] }),
]);
const candleShape = () => join([
  part(new THREE.CylinderGeometry(0.035, 0.038, 0.24, 8), 0xf2e6cc),
  part(new THREE.ConeGeometry(0.026, 0.1, 6), 0xffb84a, { at: [0, 0.19, 0] }),
]);
function spiderShape() {
  const n = 0x4a3a5e;
  const legs = [];
  for (let i = 0; i < 8; i++) {
    const s = i < 4 ? 1 : -1, a = ((i % 4) - 1.5) * 0.5;
    legs.push(part(new THREE.CylinderGeometry(0.007, 0.01, 0.17, 4), n, { at: [s * 0.12, 0.045, a * 0.16], rot: [a * 0.6, 0, -s * 1.05] }));
    legs.push(part(new THREE.CylinderGeometry(0.004, 0.007, 0.17, 4), n, { at: [s * 0.215, 0, a * 0.27], rot: [a * 0.6, 0, s * 0.45] }));
  }
  return join([
    part(new THREE.IcosahedronGeometry(0.085, 1), n, { at: [0, 0, -0.07], scale: [1, 0.9, 1.2] }),
    part(new THREE.IcosahedronGeometry(0.05, 1), n, { at: [0, 0, 0.06] }),
    ...[-1, 1].map((s) => part(new THREE.BoxGeometry(0.016, 0.016, 0.01), 0xff5a4a, { at: [s * 0.02, 0.015, 0.108] })),
    part(new THREE.CylinderGeometry(0.004, 0.004, 3, 3), 0xcfd3e6, { at: [0, 1.55, 0] }), // el hilo: su parte alta queda sobre el techo
    ...legs,
  ]);
}

// ---------- materiales del modelo ----------
const WORLD = '#include <common>\nvarying vec3 vVida;';
/** Balanceo por la altura sobre `y0`: árboles y setos (el modelo mide la pista en y = 0). */
function windy(material, time, y0, amp) {
  const m = material.clone();
  m.onBeforeCompile = (s) => {
    s.uniforms.uVida = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uVida;').replace('#include <project_vertex>', `#include <project_vertex>
      vec3 vw = (modelMatrix * vec4(transformed, 1.0)).xyz;
      float vk = max(0.0, vw.y - ${y0.toFixed(2)});
      vec2 vo = vec2(sin(uVida * 1.1 + vw.x * 0.35 + vw.z * 0.2), cos(uVida * 0.83 + vw.z * 0.4)) * ${amp.toFixed(3)} * vk * (1.0 + 0.5 * sin(uVida * 0.31 + vw.x * 0.1));
      vo += vec2(sin(uVida * 3.7 + vw.y * 2.0 + vw.x), cos(uVida * 3.1 + vw.y * 2.3)) * ${(amp * 0.22).toFixed(4)} * vk;
      mvPosition.xyz += (viewMatrix * vec4(vo.x, 0.0, vo.y, 0.0)).xyz;
      gl_Position = projectionMatrix * mvPosition;`);
  };
  m.customProgramCacheKey = () => `vida-viento:${y0}:${amp}`;
  return m;
}
/** Luz viva: tiembla como una vela y, tras las ventanas altas de la fachada, pasan siluetas. */
function alive(material, time) {
  const m = material.clone();
  m.onBeforeCompile = (s) => {
    s.uniforms.uVida = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', WORLD).replace('#include <project_vertex>', '#include <project_vertex>\nvVida = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vVida;
      uniform float uVida;
      float vidaFig(vec2 p, float x) {
        vec2 d = p - vec2(x, 3.78);
        float body = step(abs(d.x), 0.3 - 0.12 * smoothstep(-1.2, 0.0, d.y)) * step(d.y, 0.02);
        return max(body, step(length((d - vec2(0.0, 0.2)) * vec2(1.15, 1.0)), 0.2));
      }`).replace('#include <opaque_fragment>', `
      float fl = 0.9 + 0.07 * sin(uVida * 2.3 + vVida.x * 1.7 + vVida.z) * sin(uVida * 5.1 + vVida.y * 1.3 + vVida.x) + 0.05 * sin(uVida * 0.7 + vVida.x * 0.6);
      outgoingLight *= fl;
      if (vVida.z > -3.4 && vVida.z < 0.6 && vVida.y > 2.9 && vVida.y < 4.7) {
        float f = max(vidaFig(vVida.xy, mod(uVida * 0.55, 34.0) - 17.0), vidaFig(vVida.xy, 21.0 - mod(uVida * 0.38 + 9.0, 42.0)));
        outgoingLight *= 1.0 - 0.8 * f;
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'vida-luz';
  return m;
}

/** Lee `vida` del nodo raíz del modelo, o null. */
export function parseVida(raw) {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const rows = (l, n) => Array.isArray(l) && l.every((p) => Array.isArray(p) && p.length === n && p.every(Number.isFinite));
    return v && rows(v.cuervos, 4) && rows(v.fosas, 4) && rows([v.ojo, v.reloj, v.fuente], 3) ? v : null;
  } catch {
    return null;
  }
}

/**
 * Vuelo de un cuervo en el instante t: null si está posado; si no, { a (giro del círculo, 0..2π), k (0..1, cuánto se ha
 * alejado de su percha) }. Cada uno sale a su hora y vuelve siempre a su sitio.
 */
export function crowFlight(i, t) {
  const every = 19 + hash(i) * 16, fly = 8.5;
  const u = (t + hash(i + 40) * every) % every;
  return u < fly ? { a: (u / fly) * TAU, k: Math.sin((u / fly) * Math.PI) } : null;
}

/** Cuánto asoma la mano (0..1): sube despacio, araña el aire y se hunde. */
export function handRise(i, t) {
  const u = (t * 0.9 + i * 4.7) % 13;
  return smooth(0, 2.2, u) * (1 - smooth(6, 7, u));
}

export function darVidaMansion(root, scene, { level = 'high', still = false } = {}) {
  let vida = null;
  root.traverse((o) => { if (!vida && o.userData?.vida) vida = parseVida(o.userData.vida); });
  if (!vida) return null;
  const count = COUNT[level] ?? COUNT.high;
  const time = { value: 0 };
  const group = new THREE.Group(), high = new THREE.Group(); // high: lo que se oculta con el techo en la vista aérea
  group.name = 'vida-mansion';
  group.add(high);
  const own = [];
  const lit = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0x1c1a30 });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  own.push(lit, glow);
  const many = (geo, mat, n, parent = group, shadow = false) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.frustumCulled = false; // se mueven por todo el mapa
    m.castShadow = shadow && level !== 'low';
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    own.push(geo, m);
    parent.add(m);
    return m;
  };

  // --- viento y luces: materiales propios sobre las mallas del modelo ---
  const dressed = [];
  let roof = null;
  const clones = new Map();
  const wear = (o, key, make) => {
    if (!clones.has(key)) { const m = make(o.material); clones.set(key, m); own.push(m); }
    dressed.push([o, o.material]);
    o.material = clones.get(key);
  };
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.name === 'nocast_ceil_liso') roof = o;
    if (still) return;
    if (o.name.startsWith('vis_arboles')) wear(o, 'tree', (m) => windy(m, time, 1.6, 0.03));
    else if (o.name.startsWith('vis_setos') || o.name.startsWith('nocast_lod1_hierba')) wear(o, 'bush', (m) => windy(m, time, 0.05, 0.07));
    else if (o.material?.name === 'mansion_luz' && !/simas|wall_/.test(o.name)) wear(o, 'light', (m) => alive(m, time));
  });
  if (!still) {
    // las ramas del árbol de rebote (el tronco, hasta 3,2 m, quieto: es lo que choca)
    scene.traverse?.((o) => { if (o.isMesh && o.parent?.name === 'arbol-muerto' && o.material.vertexColors) wear(o, 'bounce', (m) => windy(m, time, 3.3, 0.035)); });
  }

  // --- piezas ---
  const crows = vida.cuervos;
  const crow = many(crowBody(), lit, crows.length, group, true);
  const wings = many(crowWing(), lit, crows.length * 2);
  const bat = many(batBody(), lit, count.bats);
  const batWings = many(batWing(), lit, count.bats * 2);
  const graves = vida.fosas.flatMap(([x, y, z, r]) => [-0.45, 0.4].map((d) => [x - Math.sin(r) * d, y, z + Math.cos(r) * d, r + d]));
  const hands = many(handShape(), lit, graves.length);

  // espectros: sábanas de luz tenue que vagan entre las tumbas, siempre fuera de los muros
  const ghostMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uVida: time },
    vertexShader: `uniform float uVida; varying vec3 vN; varying vec3 vE; varying vec3 vL;
      void main() { vL = position; vec3 p = position; float k = 1.0 - smoothstep(0.0, 1.2, p.y);
        p.xz += vec2(sin(uVida * 1.9 + p.y * 5.0), cos(uVida * 1.5 + p.y * 4.0)) * 0.09 * k; p.y += sin(atan(p.x, p.z) * 5.0 + uVida * 2.0) * 0.07 * k;
        vec4 e = modelViewMatrix * instanceMatrix * vec4(p, 1.0); vE = e.xyz; vN = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * e; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vE; varying vec3 vL;
      void main() { float rim = pow(1.0 - abs(dot(normalize(vN), normalize(-vE))), 1.6);
        vec2 q = vec2(abs(vL.x) - 0.09, vL.y - 1.36); float face = vL.z > 0.0 ? step(length(q * vec2(1.0, 0.7)), 0.045) + step(length(vec2(vL.x, (vL.y - 1.2) * 0.7)), 0.05) : 0.0;
        float a = (0.12 + 0.55 * rim) * smoothstep(0.0, 0.7, vL.y);
        gl_FragColor = vec4(mix(vec3(0.55, 1.0, 0.82), vec3(0.05, 0.08, 0.15), min(1.0, face)), min(0.6, a + face * 0.4));
        #include <colorspace_fragment>
      }`,
  });
  own.push(ghostMat);
  // [x, z, radio en x, radio en z, vueltas por segundo]
  const WALKS = [[-14.4, 8, 1.1, 6, 0.012], [14.6, 11, 1, 7, -0.011], [14.8, -9, 1, 8, 0.01], [-15, -10, 1, 8, -0.012], [2, 27.2, 8, 0.9, 0.009]];
  const ghosts = many(ghostShape(), ghostMat, WALKS.length);

  // bruma: jirones anchos y bajos que cruzan por fuera de la pista
  const wispMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uVida: time },
    vertexShader: `uniform float uVida; varying vec2 vU; varying float vA;
      void main() { vU = position.xy; vec4 c = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); float s = instanceMatrix[0][0];
        vA = 0.5 + 0.5 * sin(uVida * 0.23 + c.z); vec4 e = viewMatrix * c; e.xy += position.xy * vec2(s, s * 0.3); vA *= smoothstep(4.0, 9.0, -e.z); gl_Position = projectionMatrix * e; }`,
    fragmentShader: `uniform float uVida; varying vec2 vU; varying float vA;
      void main() { float d = length(vU); float n = 0.7 + 0.3 * sin(vU.x * 5.0 + uVida * 0.4) * sin(vU.y * 4.0 - uVida * 0.3 + vU.x * 2.0);
        gl_FragColor = vec4(0.62, 0.86, 0.8, 0.2 * vA * n * pow(max(0.0, 1.0 - d), 1.5));
        #include <colorspace_fragment>
      }`,
  });
  own.push(wispMat);
  const wisps = many(new THREE.PlaneGeometry(2, 2), wispMat, count.wisps);
  wisps.renderOrder = 3;

  // el ojo de la fachada: pupila que busca la bola y párpado
  const pupil = new THREE.Mesh(new THREE.CircleGeometry(1, 16), new THREE.MeshBasicMaterial({ color: 0x180810 }));
  const lid = new THREE.Mesh(new THREE.CircleGeometry(0.87, 24), new THREE.MeshLambertMaterial({ color: 0x4a3560 }));
  pupil.position.set(...vida.ojo);
  lid.position.set(vida.ojo[0], vida.ojo[1], vida.ojo[2] + 0.03);
  lid.visible = false;
  own.push(pupil.geometry, pupil.material, lid.geometry, lid.material);
  high.add(pupil, lid);

  // fuente: chorros finos de la taza al vaso, gotas sueltas y ondas donde caen
  const water = new THREE.MeshBasicMaterial({ color: 0xa8e4f0, transparent: true, opacity: 0.6, depthWrite: false });
  const ripple = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vU; varying float vK; void main() { vU = position.xz; vK = instanceMatrix[1][1]; vec4 p = vec4(position, 1.0); p.y = 0.0; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * p; }',
    fragmentShader: `varying vec2 vU; varying float vK; void main() { float d = length(vU); gl_FragColor = vec4(0.8, 0.97, 1.0, 0.75 * vK * smoothstep(0.62, 0.8, d) * (1.0 - smoothstep(0.86, 1.0, d)));
      #include <colorspace_fragment>
    }`,
  });
  own.push(water, ripple);
  const JETS = level === 'low' ? 6 : 9, DROPS = level === 'low' ? 18 : 36;
  const jets = many(new THREE.CylinderGeometry(0.016, 0.028, 1, 5, 1, true).translate(0, -0.5, 0), water, JETS);
  const drops = many(new THREE.SphereGeometry(0.026, 6, 5), water, DROPS);
  const ripples = many(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), ripple, JETS * 2);

  // dentro: libros y velas que flotan, arañas y el péndulo
  const BOOKS = [[-10.4, 3.05, -7.4, 0xc23b4a], [-7.2, 3.3, -5.4, 0x3f7fc2], [-8.9, 3.45, -9.6, 0x4fa862], [-10.9, 3.35, -11.3, 0xd09a3a], [-6.8, 3.15, -12.6, 0x8a5ac2]];
  const books = many(bookCover(0xffffff), lit, BOOKS.length * 2, high);
  BOOKS.forEach(([, , , c], i) => [0, 1].forEach((k) => books.setColorAt(i * 2 + k, new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.15))));
  const CANDLES = [[-3.2, -4.4], [2.6, -4.6], [-3.4, -8.4], [2.9, -7.6], [-1.9, -11.2], [1.2, -11.8], [0.8, -5.4], [-0.6, -9.4]];
  const candles = many(candleShape(), glow, CANDLES.length, high);
  const SPIDERS = [[6.7, -9.6], [11.1, -9.4], [7.4, -13.9]];
  const spiders = many(spiderShape(), lit, SPIDERS.length, high);
  const pendulum = new THREE.Mesh(join([part(new THREE.BoxGeometry(0.006, 0.5, 0.02), 0xe0ae4a, { at: [0, -0.25, 0] }), part(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 12), 0xffd070, { at: [0, -0.52, 0], rot: [0, 0, Math.PI / 2] })]), glow);
  pendulum.position.set(...vida.reloj);
  own.push(pendulum.geometry);
  group.add(pendulum);

  const o = new THREE.Object3D(), w = new THREE.Object3D(), mirror = new THREE.Matrix4().makeScale(-1, 1, 1);
  o.rotation.order = w.rotation.order = 'YXZ';
  w.matrixAutoUpdate = false;
  const mw = new THREE.Matrix4();
  /** Dos alas sobre el cuerpo `o`: abiertas `lift` rad; back: plegadas hacia atrás (0..1). */
  const flap = (mesh, i, lift, back, x, y, z) => {
    for (const s of [0, 1]) {
      w.position.set(x, y, z);
      w.rotation.set(0, back * 1.35, lift);
      w.scale.set(1, 1, 1);
      w.updateMatrix();
      mw.copy(o.matrix);
      if (s) mw.multiply(mirror);
      mesh.setMatrixAt(i * 2 + s, mw.multiply(w.matrix));
    }
  };
  const put = (mesh, i) => { o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); };
  const all = [crow, wings, bat, batWings, hands, ghosts, wisps, books, candles, spiders, jets, drops, ripples];

  let last = null;
  function update(t, ball) {
    if (still) { if (last !== null) return; t = 0; }
    last = t;
    time.value = t % 3600;
    o.scale.setScalar(1);
    crows.forEach(([x, y, z, ry], i) => {
      const f = still ? null : crowFlight(i, t);
      if (f) {
        // círculo que pasa por su percha, hacia fuera de la pista, y sube
        const r = 3.2 + hash(i + 9) * 2, side = x < 0 ? -1 : 1, cx = x + side * r;
        const a = f.a * side;
        o.position.set(cx - side * Math.cos(a) * r, y + smooth(0, 0.6, f.k) * (2.2 + hash(i + 3)), z + Math.sin(a) * r * side);
        o.rotation.set(-0.15, a, -0.3 * side * f.k);
        put(crow, i);
        flap(wings, i, Math.sin(t * 15 + i) * 0.75, 0, 0.05, 0.21, 0.02);
      } else {
        // posado: mira a los lados a golpes, picotea y, a veces, se sacude las alas
        const beat = Math.floor(t * 0.8 + hash(i) * 9), look = (hash(beat + i * 31) - 0.5) * 1.5;
        const next = (hash(beat + 1 + i * 31) - 0.5) * 1.5, u = (t * 0.8 + hash(i) * 9) % 1;
        const peck = hash(beat * 3 + i) > 0.62 ? Math.max(0, Math.sin(u * TAU * 2)) * 0.7 : 0;
        o.position.set(x, y + Math.abs(Math.sin(t * 2 + i)) * 0.008, z);
        o.rotation.set(still ? 0 : peck, ry + (still ? 0 : look + (next - look) * smooth(0.8, 1, u)), 0);
        put(crow, i);
        const shake = !still && hash(beat * 7 + i) > 0.86 ? 0.55 + Math.sin(t * 26) * 0.4 : -0.38;
        flap(wings, i, shake, shake > 0 ? 0.3 : 1, 0.07, 0.23, 0.04);
      }
    });
    for (let i = 0; i < count.bats; i++) {
      // dos bandadas: una alrededor del tejado y otra, sobre el cementerio
      const roofs = i % 3 !== 0, a = t * (0.42 + hash(i) * 0.16) * (i % 2 ? 1 : -1) + hash(i + 5) * TAU, s = i % 2 ? 1 : -1;
      const rx = (roofs ? 10 : 9) + hash(i + 2) * 4, rz = (roofs ? 5 : 6) + hash(i + 8) * 3;
      const x = Math.cos(a) * rx, z = (roofs ? -3 : 14) + Math.sin(a) * rz;
      o.position.set(x + Math.sin(t * 1.9 + i) * 0.5, (roofs ? 7.6 : 4.6) + hash(i + 6) * 3 + Math.sin(t * 2.3 + i * 2) * 0.45, z + Math.cos(t * 1.7 + i) * 0.4);
      o.rotation.set(0, Math.atan2(-Math.sin(a) * rx * s, Math.cos(a) * rz * s), -0.25 * s);
      o.scale.setScalar(1.15);
      put(bat, i);
      flap(batWings, i, Math.sin(t * 17 + i * 1.7) * 0.8 + 0.1, 0, 0.04, 0, 0);
    }
    o.scale.setScalar(1);
    graves.forEach(([x, y, z, r], i) => {
      const k = still ? 0.7 : handRise(i, t);
      o.position.set(x, y - 1.05 + k * 0.85, z);
      o.rotation.set(Math.sin(t * 2.6 + i) * 0.16 * k, r + Math.sin(t * 0.7 + i) * 0.5, Math.sin(t * 3.3 + i * 2) * 0.18 * k);
      put(hands, i);
    });
    WALKS.forEach(([x, z, rx, rz, v], i) => {
      const a = t * v * TAU + i * 1.3, dx = -Math.sin(a) * rx * v, dz = Math.cos(a) * rz * v;
      o.position.set(x + Math.cos(a) * rx, 0.25 + Math.sin(t * 1.1 + i) * 0.12, z + Math.sin(a) * rz);
      o.rotation.set(0.08, Math.atan2(dx, dz) + Math.sin(t * 0.4 + i) * 0.5, 0);
      put(ghosts, i);
    });
    for (let i = 0; i < count.wisps; i++) {
      const west = i % 2 ? 1 : -1, z = ((hash(i) * 60 + t * (0.16 + hash(i + 7) * 0.14)) % 60) - 28;
      o.position.set(west * (14.5 + hash(i + 4) * 5), 0.35 + hash(i + 12) * 0.5, z);
      o.rotation.set(0, 0, 0);
      o.scale.setScalar(2.6 + hash(i + 21) * 2);
      put(wisps, i);
    }
    o.scale.setScalar(1);
    BOOKS.forEach(([x, y, z], i) => {
      o.position.set(x + Math.sin(t * 0.5 + i * 2) * 0.35, y + Math.sin(t * 1.2 + i) * 0.12, z + Math.cos(t * 0.43 + i) * 0.35);
      o.rotation.set(-0.25, t * 0.25 * (i % 2 ? 1 : -1) + i, 0);
      o.updateMatrix();
      flap(books, i, 0.35 + Math.sin(t * 5 + i * 2) * 0.4, 0, 0, 0, 0);
    });
    CANDLES.forEach(([x, z], i) => {
      o.position.set(x, 3.2 + hash(i) * 0.5 + Math.sin(t * 0.9 + i * 1.8) * 0.1, z);
      o.rotation.set(Math.sin(t * 0.7 + i) * 0.05, i, Math.cos(t * 0.8 + i) * 0.05);
      put(candles, i);
    });
    SPIDERS.forEach(([x, z], i) => {
      o.position.set(x + Math.sin(t * 0.9 + i) * 0.05, 2.85 + Math.sin(t * 0.45 + i * 2.1) * 0.5, z);
      o.rotation.set(0, Math.sin(t * 0.5 + i) * 1.2, Math.sin(t * 0.9 + i) * 0.04);
      put(spiders, i);
    });
    // taza a 1,24 m y vaso a 0,24 m sobre el pie de la fuente
    const [fx, fy, fz] = vida.fuente, top = fy + 1.22, pool = fy + 0.25, fall = top - pool;
    for (let i = 0; i < JETS; i++) {
      const a = (i / JETS) * TAU + 0.35, r = 0.7 + hash(i) * 0.03, sway = Math.sin(t * 2.1 + i * 2) * 0.012;
      o.position.set(fx + Math.cos(a) * r, top, fz + Math.sin(a) * r);
      o.rotation.set(Math.sin(a) * -0.05 + sway, 0, Math.cos(a) * 0.05);
      o.scale.set(0.8 + Math.sin(t * 7 + i) * 0.25, fall, 0.8 + Math.cos(t * 6 + i) * 0.25); // el chorro tiembla
      put(jets, i);
      for (let k = 0; k < 2; k++) {
        const u = (t * 0.9 + hash(i + 50) + k * 0.5) % 1;
        o.position.set(fx + Math.cos(a) * (r + 0.05), pool + 0.004 + 0.001 * k, fz + Math.sin(a) * (r + 0.05));
        o.rotation.set(0, 0, 0);
        o.scale.set(0.05 + u * 0.24, 1 - u, 0.05 + u * 0.24); // y: cuánto se ve la onda (el plano no la nota)
        put(ripples, i * 2 + k);
      }
    }
    for (let i = 0; i < DROPS; i++) {
      // gotean del borde: cuelgan un momento, caen acelerando y salpican
      const a = hash(i + 70) * TAU, u = (t * (0.7 + hash(i) * 0.35) + hash(i + 90)) % 1, f = Math.max(0, (u - 0.35) / 0.65), splash = i % 3 === 0;
      const r = splash ? 0.75 + u * 0.22 : 0.68, y = splash ? pool + 0.32 * u * (1 - u) * 2.4 : top - fall * f * f;
      o.position.set(fx + Math.cos(a) * r, y, fz + Math.sin(a) * r);
      o.rotation.set(0, 0, 0);
      const s = splash ? 0.55 * (1 - u) + 0.1 : 0.4 + Math.min(0.6, u * 2);
      o.scale.set(s, s * (1 + f * 1.8), s);
      put(drops, i);
    }
    o.scale.setScalar(1);
    for (const m of all) m.instanceMatrix.needsUpdate = true;
    pendulum.rotation.x = Math.sin(t * Math.PI) * 0.16;
    // la pupila va hacia la bola; se dilata un poco cuando la tiene cerca
    const dx = ball ? ball.x - vida.ojo[0] : 0, dz = ball ? Math.max(4, ball.z - vida.ojo[2]) : 10;
    const px = vida.ojo[0] + Math.max(-1, Math.min(1, (dx / dz) * 1.1)) * 0.36, py = vida.ojo[1] - 0.02 - 0.16 / (1 + dz * 0.12);
    const ease = last === 0 || still ? 1 : 0.08;
    pupil.position.x += (px - pupil.position.x) * ease;
    pupil.position.y += (py - pupil.position.y) * ease;
    pupil.scale.set(0.13 + 0.05 * Math.max(0, 1 - dz / 14), 0.47, 1);
    const b = t % 6.7, shut = still ? 0 : b < 0.3 ? Math.sin((b / 0.3) * Math.PI) : 0;
    lid.visible = shut > 0.03;
    lid.scale.y = Math.max(0.01, shut);
    lid.position.y = vida.ojo[1] + 0.87 * (1 - shut);
    high.visible = roof?.visible ?? true;
  }
  root.add(group);
  update(0, null);
  last = still ? 0 : last;
  return {
    group,
    update,
    dispose() {
      for (const [m, was] of dressed) m.material = was; // los del modelo son de la caché
      own.forEach((x) => x.dispose?.());
      group.removeFromParent();
    },
  };
}
