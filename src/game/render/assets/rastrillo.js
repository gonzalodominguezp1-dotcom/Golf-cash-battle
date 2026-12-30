import * as THREE from 'three';
import { BLADE_HALF, windmillBlocks } from '../../physics.js';
import { DecorBuilder, decorLevel, glowLambert } from './decorKit.js';
import { bar, box, chain, paint, spike } from './kitHierro.js';
import { strikeClock } from './kraken.js';

// El rastrillo del portón (theme.decor.mill.kind = 'portcullis'): un «molino» de courses.js (windmills) con otro cuerpo.
// Está en el suelo justo cuando windmillBlocks (physics.js) cierra el paso, ni un fotograma más ni menos.
//
// - AVISO: medio segundo antes tiembla y baja un palmo; en el suelo, una franja de escarcha se enciende en el sitio exacto
//   donde va a caer. Cae acelerando y, al abrirse, sube deprisa: enseguida deja libre la altura de la bola.
// - La barra de abajo mide lo que choca (wm.half a cada lado) y está a la altura de la bola.
// - 2 llamadas de dibujo: la reja (con sus cadenas) y la franja del suelo, que también dibuja la escarcha que salta.

export const PORTCULLIS = { height: 2.7, lift: 2.35, warn: 0.75, fall: 0.32, dip: 0.16, rise: 1.05 };
export const PORTCULLIS_CALLS = 2;
export const PORTCULLIS_BUDGET = 1100;
const TAU = Math.PI * 2;
const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Altura del pie de la reja sobre el suelo en el instante t: 0 si y solo si la física cierra el paso. */
export function portcullisY(wm, t) {
  if (windmillBlocks(wm, t)) return 0;
  const { height: H, lift, fall, warn, dip, rise } = PORTCULLIS, { shut, open } = strikeClock(wm, t);
  // open > 0: ya se ha abierto; si no, el cierre está por venir (shut < 0). En un ciclo corto valen las dos: la más baja
  const up = open > 0 ? 1 - (1 - clamp(open / rise)) ** 2.4 : 1;
  const next = open > 0 ? open + (BLADE_HALF * 2) / wm.speed - TAU / wm.blades / wm.speed : shut;
  const drop = dip * smooth(-warn, -fall, next) + (1 - dip) * clamp(1 + next / fall) ** 2.2;
  return Math.max(1e-3, Math.min(up, 1 - drop) * Math.min(lift, H));
}

function grateGeometry(wm, style) {
  const b = new DecorBuilder(), W = wm.w / 2, half = wm.half ?? 0.12, H = PORTCULLIS.height;
  const iron = paint(style.iron), dark = paint(style.iron, 0.6), rust = paint(style.rust), old = paint(style.rust, 0.65), frost = paint(style.frost, 1, style.glow);
  // barra de choque: a la altura de la bola, con el canto helado
  box(b, [-W, W], [0.09, 0.3], [-half, half], dark, iron);
  for (const g of [-1, 1]) box(b, [-W, W], [0.13, 0.17], [g * half - 0.004, g * half + 0.004], frost);
  const n = Math.max(3, Math.round(wm.w / 0.32));
  for (let k = 0; k < n; k++) {
    const x = -W + (wm.w * (k + 0.5)) / n;
    box(b, [x - 0.035, x + 0.035], [0.29, H], [-0.04, 0.04], k % 2 ? iron : dark);
    spike(b, [x, 0.1, 0], [x, 0, 0], 0.085, rust, frost);
    spike(b, [x, H - 0.02, 0], [x, H + 0.14, 0], 0.05, iron);
  }
  for (const y of [0.78, 1.32, 1.86, 2.4]) {
    box(b, [-W, W], [y, y + 0.09], [-0.055, 0.055], old, rust);
    for (let k = 0; k < n; k++) {
      const x = -W + (wm.w * (k + 0.5)) / n;
      for (const g of [-1, 1]) spike(b, [x, y + 0.045, g * 0.05], [x, y + 0.045, g * 0.085], 0.032, iron);
    }
  }
  // las dos cadenas que tiran de ella: se pierden en la ranura del arco
  for (const g of [-1, 1]) {
    bar(b, [[g * W * 0.62, H - 0.1, 0], [g * W * 0.62, H + 0.16, 0]], 0.05, 5, iron);
    chain(b, [g * W * 0.62, H + 0.1, 0], [g * W * 0.62, H + 2.2, 0], 0.045, iron, rust);
  }
  return b.geometry();
}

/** Mismas opciones que makeStrikeTentacle, más style (theme.decor.mill). onHit({ x, z, side }) al tocar el suelo. */
export function makePortcullis(wm, { level = 'high', lift = 0, still = false, style, onHit = null } = {}) {
  const group = new THREE.Group(), half = wm.half ?? 0.12;
  group.name = 'rastrillo';
  group.position.set(wm.x, lift, wm.gateZ);
  const mat = glowLambert();
  mat.transparent = true; // baja su opacidad cuando tapa la bola
  const grate = new THREE.Mesh(grateGeometry(wm, style), mat);
  grate.name = 'rastrillo-reja';
  grate.castShadow = grate.receiveShadow = true;
  const markMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    defines: decorLevel(level) === 'low' ? {} : { RICH: 1 },
    uniforms: { uWarn: { value: 0 }, uAge: { value: 9 }, uFrost: { value: new THREE.Color(style.frost) }, uSize: { value: new THREE.Vector2(wm.w / 2, 0.9) }, uHalf: { value: half } },
    vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uWarn, uAge, uHalf; uniform vec3 uFrost; uniform vec2 uSize; varying vec2 vP;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        float z = abs(vP.y), side = 1.0 - smoothstep(0.96, 1.0, abs(vP.x) / uSize.x);
        // sitio exacto del golpe: franja con los dos cantos marcados
        float band = (1.0 - smoothstep(uHalf, uHalf + 0.03, z)) * 0.35 + (1.0 - smoothstep(0.0, 0.035, abs(z - uHalf - 0.03)));
        float a = band * uWarn;
        #ifdef RICH
          // escarcha que salta: un frente que se abre y se apaga
          float n = h2(floor(vP * 26.0)), front = uAge * 2.2;
          a += (1.0 - smoothstep(0.0, 0.28, abs(z - front))) * step(0.45, n) * n * exp(-uAge * 3.4) * 0.9;
        #endif
        a *= side * (1.0 - smoothstep(uSize.y * 0.8, uSize.y, z));
        if (a < 0.01) discard;
        gl_FragColor = vec4(uFrost, min(a, 0.95));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(wm.w, 1.8).rotateX(-Math.PI / 2), markMat);
  mark.name = 'rastrillo-aviso';
  mark.position.y = 0.012;
  mark.renderOrder = 1;
  group.add(grate, mark);
  for (const o of [grate, mark]) o.raycast = () => {};

  /** ¿Queda la reja entre la cámara y la bola? Corta su plano, dentro del hueco y por encima de su pie. */
  const covers = (cam, ball) => {
    const c = cam.z - wm.gateZ, d = ball.z - wm.gateZ;
    if (c * d >= 0) return false;
    const k = c / (c - d), x = cam.x + (ball.x - cam.x) * k, y = cam.y + (ball.y - cam.y) * k - lift;
    return Math.abs(x - wm.x) < wm.w / 2 + 0.2 && y > grate.position.y - 0.15 && y < grate.position.y + PORTCULLIS.height + 0.2;
  };
  let beat = null, lastT = 0;
  function update(t, ball, cam) {
    const { shut, open } = strikeClock(wm, t), y = portcullisY(wm, t), closed = y === 0;
    const coming = open > 0 ? 0 : smooth(-PORTCULLIS.warn, -PORTCULLIS.fall, shut);
    grate.position.y = y;
    grate.position.x = still || closed || !coming ? 0 : Math.sin(t * 61) * 0.012 * coming;
    markMat.uniforms.uWarn.value = closed ? 0.85 : open > 0 ? 0.85 * (1 - clamp(open / 0.3)) : coming;
    markMat.uniforms.uAge.value = still || shut < 0 ? 9 : shut;
    const goal = cam && ball && covers(cam, ball) ? 0.25 : 1;
    mat.opacity += (goal - mat.opacity) * 0.2;
    mat.depthWrite = mat.opacity > 0.95;
    // un aviso por golpe; al reiniciar el hoyo o dar un salto en el tiempo no suena
    const now = Math.floor((wm.speed * t + (wm.phase ?? 0) + BLADE_HALF) / (TAU / wm.blades));
    if (beat !== null && now === beat + 1 && t > lastT && t - lastT < 0.3) onHit?.({ x: wm.x, z: wm.gateZ, side: 1 });
    beat = now;
    lastT = t;
  }
  update(0, null, null);
  return {
    group, grate, update,
    dispose() { grate.geometry.dispose(); mat.dispose(); mark.geometry.dispose(); markMat.dispose(); group.removeFromParent(); },
  };
}
