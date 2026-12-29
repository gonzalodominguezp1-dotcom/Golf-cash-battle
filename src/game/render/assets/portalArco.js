import * as THREE from 'three';
import { decorLevel } from './decorKit.js';

// Portal de arco (theme.decor.portal.kind = 'arch'): un vórtice EN PIE, para ir dentro de un arco de piedra. El arco y sus
// runas son del modelo del hoyo; aquí solo va la magia. Solo dibujo: la física no lee nada de este fichero.
//
// - EL VÓRTICE: una lámina con una elipse. Dentro, el ruido se lee en un plano retorcido en espiral logarítmica (los
//   brazos salen solos, sin costura en el ángulo), sobre un núcleo oscuro y opaco; en el borde, un aro de plasma que
//   ondea, y por fuera, jirones y chispas. Mezcla premultiplicada: el núcleo tapa lo de detrás y la luz suma.
// - Hondura: el dibujo se desplaza con la vista, más cuanto más adentro (Medio y Alto).
// - EL SUELO: un calco de luz al pie, hacia donde mira el portal. Se ve aunque la calidad quite la luz.
// - Los colores no pasan de 1: nada se quema ni con resplandor ni sin él.
// - La salida se transparenta vista de cerca por detrás: ahí queda la cámara al salir la bola.
// - 2 llamadas de dibujo y una luz por portal. En Bajo, una octava de ruido y sin chispas ni hondura. Con movimiento
//   reducido gira ocho veces más despacio y sin latido.

export const ARCH_CALLS = 2;
/** Alto (m) del hueco del arco si el portal no lo dice. */
export const ARCH_H = 2;
/** Hasta dónde llega la lámina, en radios de la elipse: el resto es para los jirones y las chispas. */
const REACH = 1.36;
export const TIME_WRAP = 3600;

/** Ruido de los portales en pie (necesita OCTAVES). */
export const NOISE = /* glsl */ `
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5, k = 0.0;
    for (int i = 0; i < OCTAVES; i++) { v += vnoise(p) * a; k += a; p = p * 2.07 + 7.3; a *= 0.5; }
    return v / k;
  }
  mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
`;

const VERTEX = /* glsl */ `
  varying vec2 vP;
  varying vec3 vEye;
  void main() {
    vP = position.xy;
    // la cámara en el espacio del portal (el grupo solo gira y se traslada)
    vEye = transpose(mat3(modelMatrix)) * (cameraPosition - modelMatrix[3].xyz);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const FRAGMENT = /* glsl */ `
  uniform float uTime; uniform float uSeed; uniform vec2 uRadii; uniform float uOpen; uniform float uGhost;
  uniform vec3 uRim; uniform vec3 uArm; uniform vec3 uArmB; uniform vec3 uHot; uniform vec3 uDeep; uniform vec3 uSpark;
  varying vec2 vP;
  varying vec3 vEye;
  ${NOISE}
  void main() {
    vec2 p = vP / uRadii; // el borde de la elipse está en 1
    float d = length(p);
    float t = uTime + uSeed * 17.0;
    #ifdef RICH
      // hondura: lo de dentro se corre con la vista, como si el remolino se hundiera
      vec3 eye = vEye - vec3(vP, 0.0);
      vec2 lean = clamp(eye.xy / max(abs(eye.z), 0.6), -1.2, 1.2);
      p -= lean * 0.2 * pow(max(0.0, 1.0 - d), 1.4);
    #endif
    float r = max(length(p), 0.02);
    // plano retorcido: al girar con el logaritmo del radio, las manchas del ruido se estiran en brazos de espiral
    vec2 q = turn(2.7 * log(r) + t * 0.55) * p;
    vec2 q2 = turn(3.6 * log(r) + t * 0.85) * p;
    float broad = fbm(q * 2.3 / (0.45 + r) + uSeed);
    float fine = fbm(q2 * 5.2 / (0.4 + r) + 3.7 + uSeed);
    // dos brazos anchos que mandan sobre el ruido
    float a = atan(p.y, p.x + 1e-4);
    float lane = 0.5 + 0.5 * sin(2.0 * (a + 2.7 * log(r) + t * 0.55) + (broad - 0.5) * 3.4);
    float eyeHole = smoothstep(0.1, 0.62, r);
    float body = smoothstep(0.32, 0.95, lane * 0.62 + broad * 0.55) * eyeHole;
    // hebras claras: crestas finas del segundo ruido
    float ridge = 1.0 - abs(fine * 2.0 - 1.0);
    float thread = pow(clamp(ridge, 0.0, 1.0), 9.0) * smoothstep(0.2, 0.75, r) * (0.35 + 0.65 * lane);

    vec3 col = uDeep * (0.55 + 0.7 * smoothstep(0.1, 0.9, r));
    col += mix(uArmB, uArm, smoothstep(0.45, 0.7, lane)) * body * 0.72;
    col += mix(uArmB, uRim, 0.5) * (1.0 - lane) * smoothstep(0.35, 0.95, r) * 0.5 * broad;
    col = mix(col, uHot, clamp(thread * 0.72 + pow(body, 3.0) * 0.16, 0.0, 0.8));

    // borde: aro de plasma que ondea y se deshilacha hacia fuera
    float wob = (fbm(turn(t * 0.4) * p * 3.2 + 9.0) - 0.5);
    float e = d - 0.94 - wob * 0.1;
    float ring = exp(-e * e * 700.0);
    float glow = exp(-abs(e) * (e > 0.0 ? 11.0 : 6.5));
    float inside = 1.0 - smoothstep(0.93, 1.0, d - wob * 0.08);
    col = mix(col, uRim, clamp(glow * 0.62, 0.0, 1.0));
    vec3 edgeCol = mix(uRim, vec3(1.0), 0.45);
    col = mix(col, edgeCol, ring * 0.7);
    float cover = inside * 0.97;
    vec3 light = uRim * glow * (0.75 + 0.5 * wob) * (1.0 - inside) + edgeCol * ring * 0.3 * (1.0 - inside);

    #ifdef RICH
      // jirones que se escapan siguiendo el giro
      float wisp = smoothstep(0.55, 0.85, fbm(turn(1.9 * log(max(d, 0.05)) + t * 0.5) * (vP / uRadii) * 3.6 + 21.0));
      light += uRim * wisp * smoothstep(0.96, 1.03, d) * (1.0 - smoothstep(1.05, 1.32, d)) * 0.5;
      // chispas: una por casilla de ángulo, que sale del borde y se apaga
      for (int k = 0; k < 2; k++) {
        float n = 17.0 + float(k) * 9.0, dir = k == 0 ? 1.0 : 1.35;
        float at = (a / 6.2831853 + 0.5 + t * 0.022 * dir) * n;
        float cell = mod(floor(at), n), h = h21(vec2(cell, float(k) + uSeed)), life = fract(t * (0.16 + 0.2 * h) + h * 7.0);
        float rr = 0.93 + 0.36 * life * (0.5 + 0.5 * h);
        vec2 gap = vec2((fract(at) - 0.3 - 0.4 * h) / n * 6.2831853 * d, d - rr) * uRadii.y;
        light += uSpark * (1.0 - smoothstep(0.006, 0.021, length(gap))) * (1.0 - life) * smoothstep(0.0, 0.12, life);
      }
    #endif
    #ifndef RICH
      light *= 0.45; // en Bajo no hay curva de tono: el halo saturaría sobre el suelo
    #endif
    // la lámina acaba sin corte
    float edge = 1.0 - smoothstep(1.12, ${REACH.toFixed(2)}, d);
    light *= edge;
    // la salida, de cerca y por detrás (la cámara al salir la bola), casi no se ve
    float behind = uGhost * (1.0 - smoothstep(-0.15, 0.05, vEye.z)) * (1.0 - smoothstep(6.0, 10.0, length(vEye)));
    #ifdef RICH
      float show = uOpen * (1.0 - 0.93 * behind);
    #else
      float show = uOpen * (1.0 - 0.975 * behind); // en Bajo se mezcla sin curva de tono y el velo se nota más
    #endif
    col = min(col, vec3(1.0));
    light = min(light, vec3(1.0));
    if (cover + light.r + light.g + light.b < 0.006) discard;
    gl_FragColor = vec4((col * cover + light * (1.0 - cover)) * show, cover * show);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const FLOOR_VERTEX = /* glsl */ `
  varying vec2 vP;
  void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const FLOOR_FRAGMENT = /* glsl */ `
  uniform float uTime; uniform float uSeed; uniform float uHalf; uniform float uOpen; uniform vec3 uRim; uniform vec3 uArm;
  varying vec2 vP;
  ${NOISE}
  void main() {
    // charco de luz: nace en el umbral, tan ancho como el hueco, y se abre y se apaga hacia delante
    float z = vP.y, w = uHalf * (0.95 + 0.3 * max(z, 0.0));
    float side = 1.0 - smoothstep(0.35, 1.25, abs(vP.x) / w);
    float ahead = exp(-max(z, 0.0) * 1.35) * (1.0 - smoothstep(1.7, 2.4, z)) * smoothstep(-0.7, 0.0, z);
    float n = 0.42; // en Bajo no hay curva de tono: menos fuerza, para no saturar
    #ifdef RICH
      n = 0.5 + 0.75 * fbm(vec2(vP.x * 2.4 + sin(uTime * 0.5 + uSeed) * 0.4, z * 2.0 - uTime * 0.45));
    #endif
    float k = side * ahead * n * uOpen;
    if (k < 0.004) discard;
    gl_FragColor = vec4(mix(uRim, uArm, clamp(z * 0.6, 0.0, 1.0)) * k * 0.5, 0.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/**
 * Sitio y medidas del arco de un portal. `arch` es solo de dibujo ({ a, b, w, h, face }, todo opcional): a y b, el pie de
 * cada arco ([x, z]; sin ellos, los puntos a y b del portal); w y h, ancho y alto del hueco (m); face, hacia dónde mira el
 * de entrada ([dx, dz]; sin él, al sur). El de salida mira hacia `portal.face`. end: 'a' | 'b'.
 */
export function archOf(portal, end, kind = null) {
  const arch = portal.arch ?? {};
  return {
    at: arch[end] ?? portal[end],
    w: arch.w ?? portal.r * 2 + 0.26,
    h: arch.h ?? ARCH_H,
    // la jaula (kind 'cage') sale por donde se entra: sin arch.face, las dos bocas miran a portal.face
    face: (end === 'b' ? portal.face : arch.face ?? (kind === 'cage' ? portal.face : null)) ?? [0, 1],
  };
}

/** Charco de luz al pie de un portal de ancho w. `shared`: uTime, uSeed, uOpen, uRim y uArm; `base`: mezcla y defines. */
export function makePortalFloor(w, shared, base) {
  const geo = new THREE.PlaneGeometry(w * 2.4, 3.1, 1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.85);
  const floor = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      ...base, name: 'arch-floor', vertexShader: FLOOR_VERTEX, fragmentShader: FLOOR_FRAGMENT,
      uniforms: { ...shared, uHalf: { value: w / 2 } }, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    }),
  );
  floor.name = 'arch-floor';
  floor.position.y = 0.012;
  floor.renderOrder = 1;
  return floor;
}
/** Mezcla premultiplicada y calidad del ruido de los portales en pie. */
export const portalBlend = (L) => ({
  defines: { OCTAVES: { low: 1, medium: 2, high: 3 }[L], ...(L === 'low' ? {} : { RICH: 1 }) },
  transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
});

/**
 * Vórtice en pie. opts: at [x, z], y (suelo), w y h (hueco del arco, m), face [dx, dz], style (decor.portal.a o .b),
 * seed, level, still (movimiento reducido) y ghost (se transparenta por detrás). Misma forma que buildPortal.
 */
export function buildArchPortal(scene, { at, y = 0, w, h, face = [0, 1], style, seed = 0, level = 'medium', still = false, ghost = false }) {
  const L = decorLevel(level);
  const color = (hex) => ({ value: new THREE.Color(hex) });
  // un pelo más grande que el hueco: el borde de plasma lame la piedra y no queda rendija
  const rx = (w / 2) * 1.03, ry = (h / 2) * 1.02;
  const shared = { uTime: { value: 0 }, uSeed: { value: seed }, uOpen: { value: 1 }, uRim: color(style.rim), uArm: color(style.arm) };
  const base = portalBlend(L);
  const vortex = new THREE.Mesh(
    new THREE.PlaneGeometry(rx * 2 * REACH, ry * 2 * REACH),
    new THREE.ShaderMaterial({
      ...base, name: 'arch-vortex', side: THREE.DoubleSide, forceSinglePass: true, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      uniforms: {
        ...shared, uRadii: { value: new THREE.Vector2(rx, ry) }, uGhost: { value: ghost ? 1 : 0 },
        uArmB: color(style.armB), uHot: color(style.hot), uDeep: color(style.deep), uSpark: color(style.spark),
      },
    }),
  );
  vortex.name = 'arch-vortex';
  vortex.position.y = h / 2;
  vortex.renderOrder = 2;
  const floor = makePortalFloor(w, shared, base);
  const light = new THREE.PointLight(style.rim, 3.2, 5.5, 1.5);
  light.position.set(0, h * 0.42, 0.55);
  const group = new THREE.Group();
  group.name = 'arch-portal';
  group.add(vortex, floor, light);
  for (const o of [vortex, floor]) o.raycast = () => {}; // solo es dibujo
  group.rotation.y = Math.atan2(face[0], face[1]); // su +z local mira hacia face
  group.position.set(at[0], y, at[1]);
  scene.add(group);
  let open = 1;
  return {
    group,
    update(t) {
      shared.uTime.value = (still ? t * 0.12 : t) % TIME_WRAP;
      light.intensity = 3.2 * open * (still ? 1 : 1 + 0.1 * Math.sin(t * 2.3 + seed * 5) + 0.05 * Math.sin(t * 6.1 + seed));
    },
    /** Apertura de 0 (cerrado) a 1 (estable). */
    setOpen(k) {
      if (!Number.isFinite(k)) return;
      open = Math.min(1, Math.max(0, k));
      group.visible = open > 0.001;
      vortex.scale.setScalar(Math.max(0.001, open));
      shared.uOpen.value = open;
    },
  };
}
