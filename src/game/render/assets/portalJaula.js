import * as THREE from 'three';
import { DecorBuilder, decorLevel, glowLambert } from './decorKit.js';
import { bar, chain, paint, ring, spike } from './kitHierro.js';
import { TIME_WRAP, makePortalFloor, portalBlend } from './portalArco.js';
import { mirrorBlocks } from './portalEspejo.js';

// Portal de jaula (theme.decor.portal.kind = 'cage'): una jaula montacargas de hierro colgada de su cadena, una en cada boca.
// Sitio y medidas, con archOf (portalArco.js). Solo dibujo: la física no lee nada de este fichero.
//
// - Se entra por delante: los barrotes solo cierran la mitad de atrás, y a ras de suelo no hay más que un aro bajo.
// - SUBE: dentro, una columna de luz fría con flechas que ascienden; el resplandor sale por la puerta y llama a entrar.
// - Se transparenta entera cuando queda entre la cámara y la bola.
// - 3 llamadas de dibujo por jaula y ninguna luz.

export const CAGE_CALLS = 3;
export const CAGE_BUDGET = { low: 1100, medium: 1700, high: 2500 };
/** Hasta dónde sube la cadena (m del mundo): justo bajo la bóveda. */
const CHAIN_TOP = 5.25;
const TAU = Math.PI * 2;

/** Hierros de la jaula, con la puerta hacia +z. R = radio, h = alto del cilindro, up = largo de la cadena. */
export function cageGeometry(R, h, up, style, level = 'medium') {
  const L = decorLevel(level), b = new DecorBuilder(), steps = { low: 14, medium: 20, high: 28 }[L], sides = { low: 4, medium: 5, high: 6 }[L];
  const iron = paint(style.iron), dark = paint(style.iron, 0.55), rust = paint(style.rust), frost = paint(style.frost, 1, 0.5), lit = paint(style.frost, 0.9, 0.2);
  const at = (a, y, r = R) => [Math.sin(a) * r, y, Math.cos(a) * r]; // a = 0: la puerta
  ring(b, [0, 0.02, 0], R, 0.022, steps, sides, rust);
  ring(b, [0, h, 0], R, 0.035, steps, sides, iron);
  ring(b, [0, h - 0.14, 0], R, 0.022, steps, sides, rust);
  // media cintura por detrás, sin cruzar la puerta
  const back = (y, r) => bar(b, Array.from({ length: steps / 2 + 1 }, (_, k) => at(TAU * (0.28 + (0.44 * k) / (steps / 2)), y)), r, sides, rust);
  back(h * 0.42, 0.024);
  // barrotes de atrás; los dos de la puerta, gruesos y con escarcha
  const n = { low: 7, medium: 9, high: 11 }[L];
  for (let k = 0; k < n; k++) {
    const a = TAU * (0.28 + (0.44 * k) / (n - 1)), jamb = k === 0 || k === n - 1;
    bar(b, [at(a, 0.02), at(a, h * 0.5), at(a, h)], jamb ? 0.034 : 0.019, sides, iron, { colors: jamb ? [lit, iron, lit] : [dark, iron, rust] });
  }
  // cortos por delante, colgando del aro de arriba: dintel de puntas
  for (let k = 0; k < n; k++) {
    const a = TAU * (-0.24 + (0.48 * k) / (n - 1));
    bar(b, [at(a, h), at(a, h - 0.2)], 0.019, sides, iron);
    spike(b, at(a, h - 0.19), at(a, h - 0.32), 0.034, rust, frost);
  }
  // cúpula de costillas, remate y gancho
  const ribs = { low: 6, medium: 8, high: 10 }[L], top = h + R * 0.85;
  for (let k = 0; k < ribs; k++) {
    const a = (k / ribs) * TAU;
    bar(b, [0, 0.35, 0.7, 1].map((v) => at(a, h + Math.sin((v * Math.PI) / 2) * R * 0.85, Math.max(0.03, Math.cos((v * Math.PI) / 2) * R))), 0.022, sides, iron);
  }
  b.revolve([[0, -0.08], [0.1, 0], [0.1, 0.06], [0.04, 0.12], [0, 0.14]], sides + 3, [0, top, 0], [dark, iron, rust, iron, iron]);
  bar(b, Array.from({ length: 10 }, (_, k) => [Math.cos((k / 10) * TAU) * 0.09, top + 0.2 + Math.sin((k / 10) * TAU) * 0.09, 0]), 0.022, sides, rust, { closed: true });
  if (up > 0.1) chain(b, [0, top + 0.27, 0], [0, top + 0.27 + up, 0], 0.055, iron, rust);
  return b.geometry();
}

const COLUMN_VERTEX = 'varying vec2 vU; varying float vFace; void main() { vU = uv; vec3 n = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vFace = abs(dot(n, normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }';
const COLUMN_FRAGMENT = /* glsl */ `
  uniform float uTime, uOpen, uSeed; uniform vec3 uRim, uArm; varying vec2 vU; varying float vFace;
  void main() {
    float up = vU.y, body = (1.0 - up) * 0.3 + 0.05;
    // flechas que suben: tres columnas alrededor
    vec2 c = vec2(fract(vU.x * 5.0) - 0.5, fract(up * 3.0 - uTime * 0.55 + uSeed));
    float arrow = 1.0 - smoothstep(0.05, 0.1, abs(c.y - 0.62 + abs(c.x) * 0.95));
    arrow *= 1.0 - smoothstep(0.28, 0.34, abs(c.x));
    #ifdef RICH
      // hebras de bruma que ascienden
      body *= 0.7 + 0.5 * sin(vU.x * 50.0 + sin(up * 6.0 - uTime) * 2.0) * sin(up * 9.0 - uTime * 1.6);
    #endif
    float edge = smoothstep(0.0, 0.05, up) * (1.0 - smoothstep(0.55, 1.0, up)), soft = smoothstep(0.05, 0.6, vFace);
    vec3 col = (uRim * body + mix(uRim, uArm, 0.6) * arrow * 0.6) * edge * soft * uOpen;
    if (col.r + col.g + col.b < 0.006) discard;
    gl_FragColor = vec4(min(col * 0.6, vec3(1.0)), 0.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** Jaula montacargas. Mismas opciones que buildArchPortal (`ghost` no hace falta) y misma forma: { group, update, setOpen }. */
export function buildCagePortal(scene, { at, y = 0, w, h, face = [0, 1], style, seed = 0, level = 'medium', still = false }) {
  const L = decorLevel(level), R = w / 2, tall = h * 0.82, color = (hex) => ({ value: new THREE.Color(hex) });
  const shared = { uTime: { value: 0 }, uSeed: { value: seed }, uOpen: { value: 1 }, uRim: color(style.glow), uArm: color(style.frost) };
  const base = portalBlend(L), solid = { value: 1 };
  const mat = glowLambert();
  mat.transparent = true;
  const frame = new THREE.Mesh(cageGeometry(R, tall, CHAIN_TOP - y - tall - R * 0.85 - 0.27, style, L), mat);
  frame.name = 'cage-frame';
  frame.castShadow = true;
  const column = new THREE.Mesh(
    new THREE.CylinderGeometry(R * 0.82, R * 0.72, tall * 0.92, { low: 16, medium: 24, high: 32 }[L], 1, true).translate(0, tall * 0.46 + 0.03, 0),
    new THREE.ShaderMaterial({ ...base, name: 'cage-column', side: THREE.DoubleSide, vertexShader: COLUMN_VERTEX, fragmentShader: COLUMN_FRAGMENT, uniforms: { ...shared, uOpen: solid } }),
  );
  column.name = 'cage-column';
  column.renderOrder = 2;
  const floor = makePortalFloor(w, shared, base);
  const group = new THREE.Group();
  group.name = 'cage-portal';
  group.add(frame, column, floor);
  for (const o of [frame, column, floor]) o.raycast = () => {}; // solo es dibujo
  group.rotation.y = Math.atan2(face[0], face[1]);
  group.position.set(at[0], y, at[1]);
  scene.add(group);
  let open = 1, opacity = 1;
  const where = { at, y, w, h, face };
  const show = () => {
    solid.value = open * (0.35 + 0.65 * opacity);
    mat.opacity = opacity;
    mat.depthWrite = opacity > 0.95;
  };
  return {
    group,
    update(t, ball = null, cam = null) {
      shared.uTime.value = (still ? 0 : t) % TIME_WRAP;
      opacity += ((mirrorBlocks(cam, ball, where) ? 0.15 : 1) - opacity) * 0.2;
      show();
    },
    /** Apertura de 0 (apagada, solo los hierros) a 1. */
    setOpen(k) {
      if (!Number.isFinite(k)) return;
      open = Math.min(1, Math.max(0, k));
      column.visible = open > 0.001;
      shared.uOpen.value = open;
      show();
    },
  };
}
