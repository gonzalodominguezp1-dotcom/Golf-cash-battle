import * as THREE from 'three';
import { decorLevel } from './decorKit.js';

// Arena que escribe (theme.decor.cupGlyphs, La Tumba del Faraón): granos de oro posados en el césped dibujan un corro de
// jeroglíficos alrededor del hoyo. Cada pocos segundos una ráfaga da la vuelta al corro, levanta la arena y la deja caer
// formando la frase siguiente. La bola aparta los granos a su paso. Solo dibujo: una llamada, sin luces ni brillo aditivo.

/** Medidas (m): aros de dentro y de fuera, eje de los signos y su alto. El hoyo y su filo quedan libres. */
export const GLYPH_RING = { inner: 0.5, outer: 1.22, mid: 0.86, size: 0.5 };
/** Segundos: cada frase, lo que tarda la ráfaga en dar la vuelta, lo que se retrasa cada grano y lo que vuela. */
export const GLYPH_TIME = { phrase: 9, sweep: 3.2, loose: 0.5, flight: 1.1 };
export const GLYPH_COUNT = { low: 2400, medium: 5600, high: 10000 };
export const GLYPH_SLOTS = 8;

const line = (...p) => p;
const arc = (cx, cy, rx, ry, a0 = 0, a1 = 360, n = 20) => Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
const wave = (y) => Array.from({ length: 9 }, (_, i) => [-0.4 + i * 0.1, y + (i % 2 ? 0.06 : -0.06)]);

/** Signos como trazos, en un cuadrado de lado 1 centrado en el origen, con y hacia arriba. */
export const GLYPHS = {
  ankh: [arc(0, 0.27, 0.15, 0.21), line([0, 0.06], [0, -0.48]), line([-0.27, 0], [0.27, 0])],
  ojo: [arc(0, 0.02, 0.42, 0.2, 180, 0), arc(0, 0.02, 0.42, 0.14, 180, 360), arc(0, 0.05, 0.1, 0.1), arc(0, 0.16, 0.44, 0.24, 165, 20), line([-0.08, -0.12], [-0.12, -0.44]), line([0.06, -0.12], [0.3, -0.36]), arc(0.3, -0.27, 0.09, 0.09, 270, 540)],
  sol: [arc(0, 0, 0.36, 0.36, 0, 360, 28), arc(0, 0, 0.08, 0.08)],
  agua: [wave(0.26), wave(0), wave(-0.26)],
  piramide: [line([-0.44, -0.36], [0, 0.42], [0.44, -0.36], [-0.44, -0.36]), line([-0.29, -0.1], [0.29, -0.1]), line([-0.15, 0.16], [0.15, 0.16])],
  serpiente: [line([-0.46, -0.2], [-0.3, -0.06], [-0.14, -0.2], [0.02, -0.06], [0.16, -0.2], [0.24, 0.1], [0.2, 0.3]), arc(0.3, 0.32, 0.11, 0.08), line([0.4, 0.3], [0.48, 0.24])],
  pluma: [line([-0.06, -0.48], [-0.06, 0.3]), arc(0.04, 0.3, 0.1, 0.16, 180, 0), line([0.14, 0.3], [0.18, -0.1], [-0.06, -0.24]), line([-0.06, 0.1], [0.14, 0.2]), line([-0.06, -0.08], [0.16, 0.04])],
  loto: [line([0, -0.48], [0, -0.12]), line([0, -0.12], [-0.13, 0.12], [0, 0.44], [0.13, 0.12], [0, -0.12]), ...[-1, 1].flatMap((g) => [line([0, -0.12], [g * 0.3, 0.06], [g * 0.3, 0.38], [g * 0.1, 0.16]), line([0, -0.12], [g * 0.34, -0.06], [g * 0.47, 0.18], [g * 0.3, 0.1])])],
  pilar: [line([-0.1, -0.48], [-0.08, 0.1]), line([0.1, -0.48], [0.08, 0.1]), ...[0.12, 0.22, 0.32, 0.42].map((y) => line([-0.25, y], [0.25, y])), line([-0.2, -0.48], [0.2, -0.48])],
  estrella: [line(...[0, 2, 4, 1, 3, 0].map((k) => [0.45 * Math.sin((k * Math.PI * 2) / 5), 0.45 * Math.cos((k * Math.PI * 2) / 5)]))],
  barca: [arc(0, 0.06, 0.46, 0.34, 190, 350), line([-0.3, -0.16], [0.3, -0.16]), line([0, -0.16], [0, 0.4]), line([0, 0.38], [0.26, 0.06], [0, 0.06])],
  cesto: [arc(0, 0.16, 0.42, 0.42, 180, 360), line([-0.42, 0.16], [0.42, 0.16]), line([-0.2, 0.14], [0, -0.22], [0.2, 0.14])],
};
/** Lo que se lee en cada vuelta del corro, signo a signo. Ningún sitio repite signo entre una frase y la siguiente. */
export const PHRASES = [
  ['sol', 'ankh', 'agua', 'ojo', 'piramide', 'pluma', 'serpiente', 'loto'],
  ['barca', 'estrella', 'pilar', 'sol', 'cesto', 'ojo', 'ankh', 'agua'],
  ['ojo', 'loto', 'serpiente', 'estrella', 'pluma', 'piramide', 'barca', 'pilar'],
];

const hash = (i, k) => { const v = Math.sin((i + 1) * (12.9898 + k * 41.3)) * 43758.5453; return v - Math.floor(v); };

/** Punto a la fracción f (0..1) del largo total de unos trazos. */
export function pointOn(strokes, f) {
  const segs = strokes.flatMap((s) => s.slice(1).map((b, i) => [s[i], b, Math.hypot(b[0] - s[i][0], b[1] - s[i][1])]));
  let d = Math.min(0.999999, Math.max(0, f)) * segs.reduce((a, s) => a + s[2], 0);
  for (const [a, b, l] of segs) { if (d <= l) { const k = l ? d / l : 0; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; } d -= l; }
  return segs.at(-1)[1];
}

/** Signo del sitio `slot` al suelo: la cabeza mira al hoyo, así se lee derecho desde donde se apunta. [x, z] desde el hoyo. */
export function toGround([x, y], slot) {
  const a = (slot / GLYPH_SLOTS) * Math.PI * 2, r = GLYPH_RING.mid - y * GLYPH_RING.size, c = Math.cos(a), s = Math.sin(a);
  return [c * r + s * x * GLYPH_RING.size, s * r - c * x * GLYPH_RING.size];
}

/** En qué frase va a la hora t: n (la que se borra), y los segundos de la vuelta. Quieta, siempre la primera. */
export const phraseAt = (t, still = false) => (still ? { n: 0, s: 0 } : { n: Math.floor(t / GLYPH_TIME.phrase) % PHRASES.length, s: t % GLYPH_TIME.phrase });

/**
 * Corro con el centro del hoyo en el origen. style: { gold, pale, dark, blue, green }. drape(x, z): altura del suelo respecto
 * al hoyo. still: movimiento reducido. Devuelve { group, update(t, ball), dispose() }; ball en coordenadas del mundo.
 */
export function makeCupGlyphs({ level, style, drape = () => 0, still = false }) {
  const q = decorLevel(level), n = GLYPH_COUNT[q], rings = Math.round(n * 0.3), pos = [[], [], []], seed = [], ring = [], col = [];
  const tones = [style.gold, style.gold, style.pale, style.dark].map((c) => new THREE.Color(c)), gems = [style.blue, style.green].map((c) => new THREE.Color(c));
  for (let i = 0; i < n; i++) {
    const inRing = i < rings, a = hash(i, 0) * Math.PI * 2, outer = hash(i, 1) > 0.3;
    const slot = i % GLYPH_SLOTS, f = hash(i, 2), ja = hash(i, 3) * Math.PI * 2, jr = hash(i, 4) ** 0.7 * 0.019, jx = Math.cos(ja) * jr, jz = Math.sin(ja) * jr; // montoncito: más denso en el eje
    for (let k = 0; k < 3; k++) {
      let p;
      if (inRing) { const r = outer ? GLYPH_RING.outer : GLYPH_RING.inner; p = [Math.cos(a) * r, Math.sin(a) * r]; } else p = toGround(pointOn(GLYPHS[PHRASES[k][slot]], f), slot);
      pos[k].push(p[0] + jx, drape(p[0], p[1]) + 0.006 + 0.01 * (1 - jr / 0.019), p[1] + jz);
    }
    const at = inRing ? a / (Math.PI * 2) : ((slot + 0.5) / GLYPH_SLOTS) % 1; // cuándo le llega la ráfaga
    seed.push(at, hash(i, 5), hash(i, 6));
    ring.push(inRing ? (outer ? 1 : -1) : 0);
    (!inRing && hash(i, 7) < 0.1 ? gems[slot % 2] : tones[Math.floor(hash(i, 8) * 4)]).toArray(col, i * 3);
  }
  const geo = new THREE.BufferGeometry(), put = (name, v, size) => geo.setAttribute(name, new THREE.Float32BufferAttribute(v, size));
  put('position', pos[0], 3); put('aB', pos[1], 3); put('aC', pos[2], 3); put('aSeed', seed, 3); put('aRing', ring, 1); put('color', col, 3);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), GLYPH_RING.outer + 0.5);
  const u = { uN: { value: 0 }, uS: { value: 0 }, uTurn: { value: 0 }, uBall: { value: new THREE.Vector2(99, 99) } }, T = GLYPH_TIME;
  const mat = new THREE.PointsMaterial({ size: { low: 0.026, medium: 0.019, high: 0.015 }[q], vertexColors: true });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aB, aC, aSeed; attribute float aRing;
        uniform float uN, uS, uTurn; uniform vec2 uBall;
        vec3 phrase(float k) { return k < 0.5 ? position : k < 1.5 ? aB : aC; }`)
      .replace('#include <begin_vertex>', `
        float fly = clamp((uS - aSeed.x * ${T.sweep.toFixed(2)} - aSeed.y * ${T.loose.toFixed(2)}) / ${T.flight.toFixed(2)}, 0.0, 1.0);
        float go = fly * fly * (3.0 - 2.0 * fly), up = sin(fly * 3.14159);
        vec3 transformed = mix(phrase(uN), phrase(mod(uN + 1.0, 3.0)), go);
        if (aRing != 0.0) { // los aros: la arena corre despacio, cada uno hacia un lado
          float g = uTurn * aRing, c = cos(g), s = sin(g);
          transformed.xz = vec2(c * position.x - s * position.z, s * position.x + c * position.z);
          up *= 0.35;
        }
        vec2 out2 = normalize(transformed.xz + 1e-5), along = vec2(-out2.y, out2.x);
        transformed.xz += along * up * (0.1 + 0.16 * aSeed.z) + out2 * up * (aSeed.y - 0.4) * 0.16; // la ráfaga se los lleva
        transformed.y += up * (0.05 + 0.13 * aSeed.z);
        vec2 away = transformed.xz - uBall; float d = length(away);
        transformed.xz += away / max(d, 0.001) * 0.16 * (1.0 - smoothstep(0.0, 0.3, d)); // la bola aparta la arena`)
      // los puntos no llevan polygonOffset: este empujón los deja encima del césped del modelo también de lejos
      .replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z -= 0.0004 * gl_Position.w;')
      .replace('#include <logdepthbuf_vertex>', 'gl_PointSize = max(gl_PointSize, 1.3);\n#include <logdepthbuf_vertex>');
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec2 grain = gl_PointCoord - 0.5; if (dot(grain, grain) > 0.25) discard;
      diffuseColor.rgb *= 1.12 - 0.5 * gl_PointCoord.y; // cada grano, más claro por arriba`);
  };
  mat.customProgramCacheKey = () => 'gcb-cup-glyphs';
  const pts = new THREE.Points(geo, mat), group = new THREE.Group();
  pts.name = group.name = 'cup-glyphs';
  pts.raycast = () => {};
  group.add(pts);
  const update = (t, ball) => {
    const p = phraseAt(t, still);
    u.uN.value = p.n;
    u.uS.value = p.s;
    if (!still) u.uTurn.value = (t * 0.05) % (Math.PI * 2);
    if (ball) u.uBall.value.set(ball.x - group.position.x, ball.z - group.position.z);
  };
  update(0);
  return { group, update, dispose: () => { geo.dispose(); mat.dispose(); } };
}
