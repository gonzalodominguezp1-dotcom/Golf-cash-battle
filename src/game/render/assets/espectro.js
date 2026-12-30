import * as THREE from 'three';
import { DecorBuilder } from './decorKit.js';
import { add, bar, chain, paint, ring, spike } from './kitHierro.js';

// Los espectros de La Fortaleza: los presos que no salieron. Capucha honda y vacía, túnica negra hecha jirones que se deshace
// en humo, y los hierros que los hacen suyos: collar de barrotes alrededor de la cabeza, grilletes rotos y las cadenas que
// arrastran. Miden 1 de alto, con el bajo en y 0, y miran a +z.
//
// Todos los de una malla van en UNA llamada: el vuelo, el ondeo de la túnica y los jirones salen del sombreador.

const TAU = Math.PI * 2;
export const WRAITH = { cloth: 0x1c232b, fold: 0x0c1015, iron: 0x59636d, rust: 0x7d513b, frost: 0xb9e4fb };
// [altura, radio]: bajo, cintura, hombros, cuello, capucha
const BODY = [[0, 0.27], [0.12, 0.25], [0.26, 0.2], [0.42, 0.165], [0.56, 0.17], [0.655, 0.19], [0.7, 0.135], [0.77, 0.125], [0.86, 0.122], [0.94, 0.085]];
const BODY_FAR = [[0, 0.27], [0.2, 0.22], [0.42, 0.165], [0.65, 0.19], [0.7, 0.13], [0.78, 0.125], [0.88, 0.115]];

/** Geometría de un espectro. near: el que se ve de cerca (más caras, manos y cadenas largas). */
export function wraithGeometry(near = false) {
  const b = new DecorBuilder(), rows = near ? BODY : BODY_FAR, n = near ? 24 : 12;
  const cloth = paint(WRAITH.cloth), black = paint(0x000000), iron = paint(WRAITH.iron), rust = paint(WRAITH.rust), frost = paint(WRAITH.frost, 1, 0.8);
  const at = (r, j) => {
    if (r >= rows.length) return [0, 1, -0.03];
    const [y, rad] = rows[r], a = ((j % n) / n) * TAU, front = Math.sin(a), wave = y < 0.6 ? 1 + (j % 2 ? -0.16 : 0.06) * (1 - y / 0.6) : 1;
    const deep = y > 0.74 && y < 0.92 && front > 0.62; // el hueco de la capucha
    const m = rad * wave * (deep ? 0.25 : 1), brow = y > 0.9 ? 0.02 : 0;
    return [Math.cos(a) * m * (y > 0.5 && y < 0.68 ? 1.2 : 1), y, Math.sin(a) * m + brow];
  };
  const dark = (r, j) => r < rows.length && rows[r][0] > 0.74 && rows[r][0] < 0.92 && Math.sin(((j % n) / n) * TAU) > 0.62;
  const nor = (r, j) => {
    if (r >= rows.length) return [0, 1, 0];
    const p = at(r + 1, j), q = at(Math.max(0, r - 1), j), u = at(r, j + n - 1), v = at(r, j + 1);
    const a = p.map((x, k) => x - q[k]), c = u.map((x, k) => x - v[k]), m = [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]], l = Math.hypot(...m) || 1;
    return m.map((x) => x / l);
  };
  const put = (r, j) => { const c = dark(r, j) ? black : j % 2 && r < rows.length - 3 ? paint(WRAITH.fold) : cloth; b.vertex(at(r, j), nor(r, j), c.color, c.glow); };
  for (let r = 0; r < rows.length; r++) {
    for (let j = 0; j < n; j++) {
      put(r, j); put(r + 1, j); put(r, j + 1);
      if (r + 1 < rows.length) { put(r, j + 1); put(r + 1, j); put(r + 1, j + 1); }
    }
  }
  // collar de barrotes
  const bars = near ? 9 : 6, R = 0.19, sides = near ? 4 : 3;
  ring(b, [0, 0.685, 0], R, 0.014, near ? 16 : 8, sides, iron);
  if (near) ring(b, [0, 0.8, 0], R * 1.03, 0.008, 16, 3, rust);
  for (let k = 0; k < bars; k++) {
    const a = ((k + 0.5) / bars) * TAU + Math.PI / 2, foot = [Math.cos(a) * R, 0.685, Math.sin(a) * R], tip = [Math.cos(a) * R * 1.05, 0.85, Math.sin(a) * R * 1.05];
    if (near) bar(b, [foot, tip], 0.009, 4, rust);
    spike(b, near ? add(tip, [0, -0.01, 0]) : foot, add(tip, [0, 0.06, 0]), near ? 0.016 : 0.02, rust, frost);
  }
  for (const g of [-1, 1]) {
    // brazo tendido, grillete abierto y mano de hielo
    const shoulder = [g * 0.15, 0.62, 0], elbow = [g * 0.26, 0.55, 0.08], wrist = [g * 0.24, 0.5, 0.24];
    bar(b, near ? [shoulder, elbow, wrist] : [shoulder, wrist], near ? [0.06, 0.055, 0.065] : [0.05, 0.06], near ? 7 : 4, cloth);
    bar(b, [add(wrist, [0, 0.004, -0.03]), add(wrist, [0, -0.004, 0.014])], 0.072, near ? 8 : 4, rust);
    for (let f = -1; f <= 1; f++) if (near || !f) spike(b, add(wrist, [f * 0.024, 0, 0.005]), add(wrist, [f * 0.045, -0.05, 0.12]), 0.014, frost);
    // la cadena rota cae y se arrastra por detrás
    const drag = [g * 0.29, 0.03, -0.05];
    chain(b, add(wrist, [g * 0.04, -0.05, 0]), drag, near ? 0.018 : 0.026, iron, rust);
    if (near) chain(b, drag, [g * 0.33, 0.012, -0.34], 0.018, iron, rust);
  }
  return b.geometry();
}

const VERTEX = /* glsl */ `
  attribute float aGlow; attribute vec4 aHome; attribute vec4 aFly; attribute vec4 aPose;
  uniform float uT;
  varying vec3 vCol, vN, vEye; varying float vGlow, vTail, vSeed, vFar;
  varying vec2 vRag;
  void main() {
    // aHome: centro y radio · aFly: velocidad, fase, óvalo, vaivén en altura · aPose: alto, inclinación, giro fijo, semilla
    float ang = aFly.y + uT * aFly.x, s = aPose.w * 6.2831;
    float bob = sin(uT * 0.9 + s) * aFly.w + sin(uT * 0.37 + s * 2.0) * aFly.w * 0.6;
    float R = aHome.w * (1.0 + 0.12 * sin(uT * 0.31 + s));
    vec3 at = aHome.xyz + vec3(cos(ang) * R, bob, sin(ang) * R * aFly.z);
    // miran hacia donde vuelan; los quietos (radio 0), hacia su giro
    vec2 go = aHome.w > 0.0 ? normalize(vec2(-sin(ang), cos(ang) * aFly.z) * sign(aFly.x + 1e-6)) : vec2(sin(aPose.z), cos(aPose.z));
    vec3 p = position;
    float tail = 1.0 - smoothstep(0.0, 0.62, p.y);
    // la túnica ondea, más cuanto más abajo
    p.x += sin(uT * 2.3 - p.y * 7.0 + s) * 0.07 * tail;
    p.z += sin(uT * 1.7 - p.y * 5.0 + s * 1.3) * 0.06 * tail - tail * tail * 0.28 * step(0.001, aHome.w);
    p.y -= tail * tail * 0.12 * (0.5 + 0.5 * sin(uT * 1.1 + s));
    float c = cos(aPose.y), q = sin(aPose.y);
    mat2 lean = mat2(c, q, -q, c); // hacia delante, alrededor de los hombros
    vec3 n = normal;
    p.yz = lean * (p.yz - vec2(0.6, 0.0)) + vec2(0.6, 0.0);
    n.yz = lean * n.yz;
    vec3 side = vec3(go.y, 0.0, -go.x), ahead = vec3(go.x, 0.0, go.y);
    vec4 w = modelMatrix * vec4(at + (side * p.x + vec3(0.0, p.y, 0.0) + ahead * p.z) * aPose.x, 1.0);
    vCol = color; vGlow = aGlow; vTail = tail; vSeed = aPose.w;
    vN = side * n.x + vec3(0.0, n.y, 0.0) + ahead * n.z;
    vEye = cameraPosition - w.xyz;
    vRag = vec2(atan(position.z, position.x) * 2.6, position.y * 5.0);
    vFar = length(vEye);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const FRAGMENT = /* glsl */ `
  uniform float uT, uNear, uShow; uniform vec3 uAura, uSky, uFog; uniform vec2 uFogAt;
  varying vec3 vCol, vN, vEye; varying float vGlow, vTail, vSeed, vFar; varying vec2 vRag;
  float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + 1.0), f.x), f.y); }
  void main() {
    // jirones: el bajo se deshace en humo
    float rag = noise(vRag * vec2(1.6, 0.9) + vec2(vSeed * 40.0, uT * 0.9));
    float a = 1.0 - smoothstep(0.35, 0.95, vTail * 1.25 - rag * 0.55);
    a *= smoothstep(uNear * 0.45, uNear, vFar); // nunca se pone delante de la cámara
    if (a < 0.06) discard;
    a *= uShow;
    vec3 N = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0), V = normalize(vEye);
    float rim = pow(1.0 - abs(dot(N, V)), 2.4), hollow = step(vCol.r + vCol.g + vCol.b, 0.0005);
    vec3 col = vCol * uSky * (0.75 + 0.55 * N.y) + vCol * vGlow;
    // aura fría: en el contorno y donde la tela se deshace; el hueco de la capucha no la lleva
    col += uAura * (rim * 0.5 + (1.0 - a) * 0.35 + vTail * 0.05) * (1.0 - hollow);
    col = mix(col, uFog, smoothstep(uFogAt.x, uFogAt.y, vFar) * 0.85);
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/**
 * Bandada de espectros en una llamada. list = [{ x, y, z, r, speed, phase, oval, bob, h, lean, turn, seed }].
 * near: malla de cerca. clear: a menos de estos metros de la cámara se desvanecen. show(k): opacidad de todos.
 */
export function makeWraiths(list, { near = false, clear = 3, theme = {}, name = 'espectros' } = {}) {
  if (!list.length) return null;
  const src = wraithGeometry(near), geo = new THREE.InstancedBufferGeometry();
  for (const [k, a] of Object.entries(src.attributes)) geo.setAttribute(k, a);
  const inst = (k, f) => geo.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(f)), 4));
  inst('aHome', (s) => [s.x, s.y, s.z, s.r ?? 0]);
  inst('aFly', (s) => [s.speed ?? 0, s.phase ?? 0, s.oval ?? 1, s.bob ?? 0.1]);
  inst('aPose', (s) => [s.h ?? 2, s.lean ?? 0, s.turn ?? 0, s.seed ?? 0]);
  geo.instanceCount = list.length;
  const mat = new THREE.ShaderMaterial({
    name, vertexColors: true, transparent: true, side: THREE.DoubleSide, vertexShader: VERTEX, fragmentShader: FRAGMENT,
    uniforms: {
      uT: { value: 0 }, uShow: { value: 1 }, uNear: { value: clear }, uAura: { value: new THREE.Color(0x8fc4e6) }, uSky: { value: new THREE.Color(theme.hemiSky ?? 0xa9bccf).multiplyScalar(1.5) },
      uFog: { value: new THREE.Color(theme.fogColor ?? 0x76838f) }, uFogAt: { value: new THREE.Vector2(theme.fogNear ?? 48, theme.fogFar ?? 340) },
    },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  mesh.frustumCulled = false; // las posiciones salen del sombreador
  mesh.renderOrder = 3;
  mesh.raycast = () => {};
  return { mesh, count: list.length, update: (t) => { mat.uniforms.uT.value = t % 3600; }, show: (k) => { mat.uniforms.uShow.value = k; }, dispose: () => { geo.dispose(); mat.dispose(); mesh.removeFromParent(); } };
}
