import * as THREE from 'three';
import { DecorBuilder, decorLevel, glowLambert } from './decorKit.js';
import { NOISE, TIME_WRAP, makePortalFloor, portalBlend } from './portalArco.js';

// Portal de espejo (theme.decor.portal.kind = 'mirror'): un espejo de pie, con marco dorado y una superficie de plata y
// violeta que gira despacio. Todo sale de aquí, también el marco: no necesita el modelo del hoyo. Sitio y medidas, con
// archOf (portalArco.js). Solo dibujo: la física no lee nada de este fichero.
//
// - EL CRISTAL llega al suelo y mide el hueco del portal: por donde se ve, se entra. No refleja nada: el remolino y dos
//   vetas de luz que se corren con la vista hacen de espejo.
// - EL MARCO es una malla con brillo propio (el dorado y las velas se leen en Bajo, sin luces). Por detrás, tablas.
// - Se transparenta entero cuando queda entre la cámara y la bola, como los muros: la salida deja la cámara detrás.
// - 3 llamadas de dibujo y una luz por espejo. En Bajo, una octava de ruido y sin destellos.

export const MIRROR_CALLS = 3;
/** Tope de triángulos del marco. */
export const MIRROR_BUDGET = { low: 700, medium: 1000, high: 1500 };
/** Ancho del marco alrededor del cristal (m). */
export const MIRROR_FRAME = 0.15;
const TAU = Math.PI * 2;

const VERTEX = /* glsl */ `
  varying vec2 vP; varying vec3 vEye;
  void main() {
    vP = position.xy;
    vEye = transpose(mat3(modelMatrix)) * (cameraPosition - modelMatrix[3].xyz);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const FRAGMENT = /* glsl */ `
  uniform float uTime; uniform float uSeed; uniform vec2 uSize; uniform float uOpen; uniform float uFlow;
  uniform vec3 uRim; uniform vec3 uArm; uniform vec3 uArmB; uniform vec3 uHot; uniform vec3 uDeep;
  varying vec2 vP; varying vec3 vEye;
  ${NOISE}
  void main() {
    // el centro del remolino, algo por encima de la mitad
    vec2 p = (vP - vec2(0.0, uSize.y * 0.52)) / (uSize.y * 0.5);
    float t = uTime + uSeed * 13.0;
    vec3 eye = normalize(vEye - vec3(vP, 0.0));
    #ifdef RICH
      p += eye.xy * 0.1 * max(0.0, 1.0 - length(p)); // hondura
    #endif
    float r = max(length(p), 0.03);
    vec2 q = turn(2.1 * log(r) + t * 0.28 * uFlow) * p;
    float broad = fbm(q * 2.1 / (0.5 + r) + uSeed);
    float a = atan(p.y, p.x + 1e-4);
    float lane = 0.5 + 0.5 * sin(3.0 * a + 6.3 * log(r) + t * 0.85 * uFlow + (broad - 0.5) * 4.0);
    float silver = smoothstep(0.35, 0.95, lane * 0.6 + broad * 0.6);
    vec3 col = mix(uDeep, uArmB, 0.1 + 0.6 * broad * lane);
    col = mix(col, uArm, silver * silver * 0.72);
    // hebras de mercurio
    float ridge = 1.0 - abs(fbm(q * 4.6 / (0.45 + r) + 5.1) * 2.0 - 1.0);
    col = mix(col, uHot, pow(clamp(ridge, 0.0, 1.0), 8.0) * 0.5 * smoothstep(0.08, 0.5, r));
    // corazón encendido
    col = mix(col, uHot, exp(-r * r * 16.0) * 0.55);
    // vetas de luz en diagonal, como en un cristal: se corren con la vista
    float g = vP.x + vP.y * 0.45 - eye.x * 0.9 - uSize.y * 0.2;
    float sheen = smoothstep(0.13, 0.0, abs(g)) + 0.6 * smoothstep(0.045, 0.0, abs(g - 0.24));
    col = mix(col, vec3(1.0), sheen * 0.2);
    // borde: sombra del marco y, pegado a él, un filo de luz
    float spring = uSize.y - uSize.x;
    float d = vP.y > spring ? uSize.x - length(vP - vec2(0.0, spring)) : uSize.x - abs(vP.x);
    col *= 0.5 + 0.5 * smoothstep(0.0, 0.16, d);
    col += uRim * exp(-d * 26.0) * 0.75;
    #ifdef RICH
      // destellos sueltos
      vec2 cell = floor(vP * 7.0), f = fract(vP * 7.0) - 0.5;
      float h = h21(cell + uSeed), on = pow(max(0.0, sin(t * (0.6 + h) + h * 40.0)), 24.0);
      col += uHot * on * smoothstep(0.16, 0.0, length(f - (h - 0.5) * 0.5)) * 0.8;
    #endif
    gl_FragColor = vec4(min(col, vec3(1.0)) * uOpen, uOpen);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// ---------- marco ----------

const paint = (hex, glow = 0, k = 1) => ({ color: new THREE.Color(hex).multiplyScalar(k), glow });
/** Triángulo que mira hacia `out`. */
function tri(b, p, q, r, out, c0, c1 = c0, c2 = c0) {
  const u = [0, 1, 2].map((k) => q[k] - p[k]), w = [0, 1, 2].map((k) => r[k] - p[k]);
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
  if (l < 1e-9) return;
  const up = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0, f = n.map((v) => (up ? v : -v) / l);
  for (const [v, c] of up ? [[p, c0], [q, c1], [r, c2]] : [[p, c0], [r, c2], [q, c1]]) b.vertex(v, f, c.color, c.glow);
}
const quad = (b, p, q, r, s, out, c, d = c) => {
  tri(b, p, q, r, out, c, c, d);
  tri(b, p, r, s, out, c, d, d);
};
/** Botón o piedra redonda pegada en `c`, hacia +z. */
function boss(b, c, radius, rise, sides, low, high) {
  const at = (j) => [c[0] + Math.cos((j / sides) * TAU) * radius, c[1] + Math.sin((j / sides) * TAU) * radius, c[2]];
  for (let j = 0; j < sides; j++) {
    const p = at(j), q = at(j + 1);
    tri(b, p, q, [c[0], c[1], c[2] + rise], [0, 0, 1], low, low, high);
  }
}

/** Borde del cristal, de un pie al otro: [x, y, normal x, normal y]. hw = medio ancho; arriba, medio punto. */
function rimOf(hw, h, arc) {
  const spring = h - hw, out = [[hw, 0, 1, 0], [hw, spring * 0.5, 1, 0]];
  for (let k = 0; k <= arc; k++) {
    const a = (k / arc) * Math.PI;
    out.push([Math.cos(a) * hw, spring + Math.sin(a) * hw, Math.cos(a), Math.sin(a)]);
  }
  out.push([-hw, spring * 0.5, -1, 0], [-hw, 0, -1, 0]);
  return out;
}
// sección del marco: [hacia fuera, hacia delante, tono]. Bisel, caña alta, canal oscuro y filo
const PROFILE = [[0, 0.004, 0.6], [0.02, 0.05, 1.1], [0.06, 0.085, 1.25], [0.092, 0.05, 0.55], [0.118, 0.07, 1.15], [MIRROR_FRAME, 0.02, 0.8], [MIRROR_FRAME, -0.05, 0.5]];

/** Marco entero en una malla: moldura, piedras, remate, pies, tablas de atrás y dos velas en sus brazos. */
export function mirrorFrameGeometry(w, h, style, level = 'medium') {
  const L = decorLevel(level), b = new DecorBuilder(), hw = w / 2, arc = { low: 10, medium: 16, high: 24 }[L], F = MIRROR_FRAME;
  const rim = rimOf(hw, h, arc), gold = (k, glow = 0.16) => paint(style.gold, glow, k), dark = paint(style.goldDark, 0.05);
  const tone = (k) => (k < 0.6 ? { ...dark } : gold(k));
  const at = ([x, y, nx, ny], [o, z]) => [x + nx * o, y + ny * o, z];
  for (let i = 0; i + 1 < rim.length; i++) {
    const p = rim[i], q = rim[i + 1], mid = [(p[2] + q[2]) / 2, (p[3] + q[3]) / 2];
    for (let k = 0; k + 1 < PROFILE.length; k++) {
      const [A, B] = [PROFILE[k], PROFILE[k + 1]], dz = B[0] - A[0], du = A[1] - B[1];
      quad(b, at(p, A), at(q, A), at(q, B), at(p, B), [mid[0] * du, mid[1] * du, dz], tone(A[2]), tone(B[2]));
    }
    // trasera de tablas: del filo al centro, a dos tonos
    const z = -0.05, wood = paint(style.wood, 0.12, i % 2 ? 1 : 0.75);
    tri(b, at(p, [F, z]), at(q, [F, z]), [0, h * 0.5, z], [0, 0, -1], wood);
  }
  tri(b, [hw + F, 0, -0.05], [-hw - F, 0, -0.05], [0, h * 0.5, -0.05], [0, 0, -1], paint(style.wood, 0.12, 0.75));
  // hojas y perlas a lo largo de la caña
  const beads = { low: 11, medium: 17, high: 25 }[L], sides = { low: 5, medium: 6, high: 8 }[L], spring = h - hw, total = 2 * spring + Math.PI * hw;
  const along = (s) => {
    if (s < spring) return [hw, s, 1, 0];
    if (s > total - spring) return [-hw, total - s, -1, 0];
    const a = (s - spring) / hw;
    return [Math.cos(a) * hw, spring + Math.sin(a) * hw, Math.cos(a), Math.sin(a)];
  };
  for (let k = 0; k < beads; k++) {
    const c = at(along(0.24 + ((total - 0.48) * k) / (beads - 1)), [0.092, 0.05]);
    const jewel = k % 4 === 2;
    boss(b, c, jewel ? 0.03 : 0.02, jewel ? 0.045 : 0.035, sides, jewel ? paint(style.gem, 0.6) : gold(0.8), jewel ? paint(0xffffff, 0.6) : gold(1.35, 0.3));
  }
  // remate: abanico de siete plumas con una piedra grande
  const crown = [0, h + F * 0.55];
  for (let k = 0; k < 7; k++) {
    const a = Math.PI / 2 + (k - 3) * 0.4, len = [0.17, 0.2, 0.235, 0.29][3 - Math.abs(k - 3)], dir = [Math.cos(a), Math.sin(a)], side = [-dir[1], dir[0]];
    const P = (s, u, z) => [crown[0] + dir[0] * s + side[0] * u, crown[1] + dir[1] * s + side[1] * u, z];
    const belly = len * 0.62, wide = 0.042;
    for (const g of [-1, 1]) {
      // cada pluma, a dos aguas por delante y plana por detrás
      tri(b, P(0, 0, 0.05), P(belly, g * wide, 0.012), P(belly, 0, 0.055), [0, 0, 1], gold(0.7), gold(0.85), gold(1.2));
      tri(b, P(belly, 0, 0.055), P(belly, g * wide, 0.012), P(len, 0, 0.012), [0, 0, 1], gold(1.2), gold(0.85), gold(1.3));
      tri(b, P(0, 0, 0.012), P(belly, g * wide, 0.012), P(len, 0, 0.012), [0, 0, -1], dark);
    }
  }
  boss(b, [crown[0], crown[1] + 0.02, 0.062], 0.062, 0.05, sides + 3, gold(0.9), gold(1.2));
  boss(b, [crown[0], crown[1] + 0.02, 0.085], 0.042, 0.05, sides + 3, paint(style.gem, 0.9), paint(0xffffff, 0.8));
  // pies: dos tacos con voluta, por fuera del hueco
  const slab = (x0, x1, y0, y1, z0, z1, c, top) => {
    quad(b, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], c);
    quad(b, [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], c);
    quad(b, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], c);
    quad(b, [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], c);
    quad(b, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], top);
  };
  for (const g of [-1, 1]) {
    const [x0, x1] = [g * (hw + 0.004), g * (hw + F + 0.03)].sort((p, q) => p - q);
    slab(x0, x1, 0, 0.07, -0.13, 0.15, dark, gold(0.9));
    slab(x0 + 0.012, x1 - 0.012, 0.07, 0.15, -0.09, 0.11, gold(0.8), gold(1.2));
    boss(b, [(x0 + x1) / 2, 0.11, 0.11], 0.034, 0.03, sides + 1, gold(0.8), gold(1.35, 0.3));
    // vela en un brazo que sale del marco, a media altura
    const cx = g * (hw + F + 0.09), cy = spring * 0.78, cs = sides + 1;
    b.rod([[g * (hw + F - 0.02), cy - 0.1, 0.01], [g * (hw + F + 0.05), cy - 0.12, 0.02], [cx, cy - 0.07, 0.03], [cx, cy, 0.03]], 0.014, gold(0.9));
    b.revolve([[0.018, 0], [0.058, 0.022], [0.03, 0.026], [0.028, 0.15], [0, 0.15]], cs, [cx, cy, 0.03], [dark, gold(1.2, 0.3), gold(0.8), paint(style.wax, 0.5), paint(style.flame, 0.8)]);
    b.revolve([[0, 0], [0.024, 0.034], [0, 0.105]], cs, [cx, cy + 0.152, 0.03], [paint(style.flame, 1.1), paint(0xffe6a0, 1.2), paint(style.flame, 1)]);
  }
  return b.geometry();
}

/** ¿Tapa el espejo la bola? Corta el plano del espejo entre la cámara y la bola, dentro del marco. */
export function mirrorBlocks(cam, ball, { at, y, w, h, face }) {
  if (!cam || !ball) return false;
  const l = Math.hypot(...face), fx = face[0] / l, fz = face[1] / l;
  const side = (p) => (p.x - at[0]) * fx + (p.z - at[1]) * fz, c = side(cam), d = side(ball);
  if (c * d >= 0) return false;
  const k = c / (c - d), x = cam.x + (ball.x - cam.x) * k - at[0], z = cam.z + (ball.z - cam.z) * k - at[1], top = cam.y + (ball.y - cam.y) * k - y;
  return Math.abs(x * fz - z * fx) < w / 2 + MIRROR_FRAME + 0.15 && top < h + 0.45;
}

/** Espejo de pie. Mismas opciones que buildArchPortal (`ghost` no hace falta) y misma forma: { group, update, setOpen }. */
export function buildMirrorPortal(scene, { at, y = 0, w, h, face = [0, 1], style, seed = 0, level = 'medium', still = false, ghost = false }) {
  const L = decorLevel(level), hw = w / 2;
  const color = (hex) => ({ value: new THREE.Color(hex) });
  const shared = { uTime: { value: 0 }, uSeed: { value: seed }, uOpen: { value: 1 }, uRim: color(style.rim), uArm: color(style.armB) };
  const base = portalBlend(L);
  const shape = new THREE.Shape(rimOf(hw + 0.012, h + 0.012, { low: 12, medium: 20, high: 28 }[L]).map(([x, v]) => new THREE.Vector2(x, v)));
  const glass = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.ShaderMaterial({
      ...base, name: 'mirror-glass', vertexShader: VERTEX, fragmentShader: FRAGMENT,
      // la salida gira al revés: la entrada traga y la salida suelta
      uniforms: { ...shared, uArm: color(style.arm), uArmB: color(style.armB), uHot: color(style.hot), uDeep: color(style.deep), uSize: { value: new THREE.Vector2(hw, h) }, uFlow: { value: ghost ? -1 : 1 } },
    }),
  );
  glass.name = 'mirror-glass';
  glass.renderOrder = 2;
  const mat = glowLambert();
  mat.transparent = true; // baja su opacidad cuando tapa la bola
  const frame = new THREE.Mesh(mirrorFrameGeometry(w, h, style, L), mat);
  frame.name = 'mirror-frame';
  frame.castShadow = true;
  const floor = makePortalFloor(w, shared, base);
  const light = new THREE.PointLight(style.rim, 3.2, 5.5, 1.5);
  light.position.set(0, h * 0.42, 0.55);
  const group = new THREE.Group();
  group.name = 'mirror-portal';
  group.add(frame, glass, floor, light);
  for (const o of [frame, glass, floor]) o.raycast = () => {}; // solo es dibujo
  group.rotation.y = Math.atan2(face[0], face[1]);
  group.position.set(at[0], y, at[1]);
  scene.add(group);
  let open = 1, solid = 1;
  const show = () => {
    glass.material.uniforms.uOpen.value = open * solid;
    mat.opacity = solid;
    mat.depthWrite = solid > 0.95;
  };
  glass.material.uniforms.uOpen = { value: 1 }; // aparte del suelo, que no se transparenta
  return {
    group,
    update(t, ball = null, cam = null) {
      shared.uTime.value = (still ? t * 0.12 : t) % TIME_WRAP;
      light.intensity = 3.2 * open * (still ? 1 : 1 + 0.08 * Math.sin(t * 1.7 + seed * 5));
      solid += ((mirrorBlocks(cam, ball, { at, y, w, h, face }) ? 0.1 : 1) - solid) * 0.2;
      show();
    },
    /** Apertura de 0 (apagado, solo el marco) a 1. */
    setOpen(k) {
      if (!Number.isFinite(k)) return;
      open = Math.min(1, Math.max(0, k));
      glass.visible = open > 0.001;
      shared.uOpen.value = open;
      show();
    },
  };
}
