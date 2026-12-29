import * as THREE from 'three';
import { FIRE_GLSL } from './supernovaFx.js';

// Supernova Solar, hoyo: un sol de plasma con arcos solares que brota del hoyo, flota encima, se encoge y estalla.

const LIFE = 1.75;
const R = 0.255; // radio del sol
const HEIGHT = 0.60; // altura a la que flota su centro
const BOOM = 1.18; // segundo del estallido: el único fogonazo

const SHARED = `
uniform vec4 uSun; // altura del centro, radio, estallido 0..1, fogonazo 0..1
uniform float uSpin;
float n3(vec3 p) { float z = floor(p.z), f = p.z - z; f = f * f * (3.0 - 2.0 * f); return mix(vn(p.xy + z * 17.31), vn(p.xy + (z + 1.0) * 17.31), f); }
vec3 spinY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s); }
`;

const solid = {
  geometry: () => new THREE.SphereGeometry(1, 44, 30),
  vert: `
${SHARED}
varying vec3 vP;
varying vec3 vN;
varying vec3 vW;
void main() {
  vP = position;
  vec3 q = spinY(position, uSpin);
  vec4 w = modelMatrix * vec4(q * uSun.y + vec3(0.0, uSun.x, 0.0), 1.0);
  vW = w.xyz; vN = mat3(modelMatrix) * q;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
  frag: `
${SHARED}
${FIRE_GLSL}
varying vec3 vP;
varying vec3 vN;
varying vec3 vW;
void main() {
  float t = uT * (1.0 - uStill), rim = 1.0 - clamp(dot(normalize(vN), normalize(cameraPosition - vW)), 0.0, 1.0);
  // plasma: nubes que se arrastran unas a otras y granos finos encima
  vec3 q = vP * 2.3 + vec3(0.0, 0.0, t * 0.35);
  vec3 w = vec3(n3(q + 3.1), n3(q.zxy + 7.7), n3(q.yzx + 1.3)) - 0.5;
  float big = n3(vP * 3.0 + w * 2.6), mid = n3(vP * 7.5 + w * 4.0 + t * 0.4), fine = n3(vP * 19.0 + w * 5.0 - t * 0.7);
  float f = big * 0.50 + mid * 0.33 + fine * 0.17;
  float vein = pow(1.0 - abs(mid * 2.0 - 1.0), 4.0) * smoothstep(0.42, 0.68, big);
  float spot = smoothstep(0.66, 0.80, big * 0.62 + fine * 0.38); // erupciones casi blancas
  if (uSun.z > 0.0 && f * 1.25 - 0.12 < uSun.z * 1.9 - 0.25) discard; // al estallar se abre en agujeros
  float heat = 0.13 + clamp((f - 0.34) * 1.35, 0.0, 0.62) + vein * 0.24 + spot * 0.55 + pow(rim, 3.2) * 0.80;
  float torn = uSun.z > 0.0 ? 1.0 - smoothstep(0.0, 0.22, f * 1.25 + 0.13 - uSun.z * 1.9) : 0.0;
  vec3 c = fireCol(clamp(heat * 0.92 + 0.04 + uSun.w * 0.8 + torn * 0.7, 0.0, 1.0));
  c = mix(c, c * vec3(0.84, 0.60, 0.50), smoothstep(0.46, 0.26, f) * (1.0 - rim) * (1.0 - uSun.w)); // valles oscuros: volumen
  gl_FragColor = compose(c, 1.0, vec3(0.0));
}`,
};

const LOOPS = 9, STEPS = 18, SHARDS = 30;

/** Una sola malla: corona (0), arcos solares (1) y pavesas del estallido (2). aCard: lado, avance, semilla, tipo. */
function lightGeometry() {
  const pos = [], card = [], idx = [];
  const quad = (o) => idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { pos.push(x, y, 0); card.push(x, y, 0, 0); }
  quad(0);
  for (let i = 0; i < LOOPS; i++) {
    // repartidos por toda la esfera, con más hacia el ecuador
    const a = i * 2.39996, y = ((i + 0.5) / LOOPS) * 1.5 - 0.75, r = Math.sqrt(1 - y * y);
    for (let j = 0; j <= STEPS; j++) for (const s of [-1, 1]) {
      const o = pos.length / 3;
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      card.push(s, j / STEPS, i, 1);
      if (j < STEPS && s < 0) quad(o);
    }
  }
  for (let i = 0; i < SHARDS; i++) {
    const a = i * 2.39996, y = ((i + 0.5) / SHARDS) * 1.8 - 0.8, r = Math.sqrt(Math.max(0, 1 - y * y)), o = pos.length / 3;
    for (const [x, q] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { pos.push(Math.cos(a) * r, y, Math.sin(a) * r); card.push(x, q, (i * 0.618) % 1, 2); }
    quad(o);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aCard', new THREE.BufferAttribute(new Float32Array(card), 4));
  g.setIndex(idx);
  return g;
}

const fx = {
  geometry: lightGeometry,
  vert: `
attribute vec4 aCard;
${SHARED}
varying vec4 vF;
varying float vA;
varying float vH; // altura sobre el césped: la luz se apaga antes de cortarse con él
void strip(vec3 p, vec3 dir, float side) {
  vec3 w = (modelMatrix * vec4(p, 1.0)).xyz, V = cameraPosition - w, sd = cross(normalize(mat3(modelMatrix) * dir), normalize(V));
  sd /= max(length(sd), 0.15);
  gl_Position = projectionMatrix * viewMatrix * vec4(w + sd * side, 1.0);
}
void main() {
  vF = aCard; vA = 1.0; vH = 1.0;
  float t = uT * (1.0 - uStill), S = uSun.y, z = uSun.z;
  vec3 C = vec3(0.0, uSun.x, 0.0);
  if (aCard.w < 0.5) {
    vec4 mv = modelViewMatrix * vec4(C, 1.0);
    mv.xy += aCard.xy * ${(R * 3.1).toFixed(3)};
    vH = uSun.x + (aCard.x * viewMatrix[1][0] + aCard.y * viewMatrix[1][1]) * ${(R * 3.1).toFixed(3)};
    gl_Position = projectionMatrix * mv;
    return;
  }
  if (aCard.w < 1.5) {
    // arco: dos pies en la superficie y una vuelta alta entre ellos
    float h = h21(vec2(aCard.z, 4.0)), u = aCard.y, an = u * 3.1416;
    vec3 up = spinY(position, uSpin), side = normalize(cross(up, vec3(0.31 * (h - 0.5), 1.0, 0.45 * (0.5 - h)))), lean = cross(up, side);
    float beat = 0.88 + 0.12 * sin(t * 3.0 + aCard.z * 2.1), high = (0.42 + 0.30 * h) * beat * smoothstep(0.55, 1.0, S / ${R.toFixed(3)}) + z * 1.3;
    float foot = 0.34 + 0.12 * h + z * 0.5;
    vec3 a = up * (0.90 + high * sin(an)) + side * (-cos(an) * foot * (0.72 + 0.42 * sin(an))) + lean * 0.16 * sin(an) * (h - 0.5);
    vec3 d = up * high * cos(an) + side * sin(an) * foot;
    vA = 1.0 - smoothstep(0.15, 0.75, z);
    strip(C + a * S, d, aCard.x * S * (0.16 + 0.05 * h));
    return;
  }
  // pavesas: salen con el estallido, frenan y caen un poco
  float go = z * (0.55 + 0.75 * aCard.z), dist = S * 0.6 + 0.62 * (1.0 - sq(1.0 - min(go, 1.0)));
  vec3 p = C + position * (dist + (aCard.y - 0.5) * 0.17 * (1.0 - 0.5 * z)) - vec3(0.0, 0.22 * z * z, 0.0);
  vA = step(0.001, z) * (1.0 - smoothstep(0.55, 1.0, z)) * (1.0 - uStill);
  strip(p, position, aCard.x * 0.022 * vA);
}`,
  frag: `
${SHARED}
${FIRE_GLSL}
varying vec4 vF;
varying float vA;
varying float vH;
void main() {
  float t = uT * (1.0 - uStill), z = uSun.z;
  if (vF.w > 1.5) {
    float d = pow(max(0.0, sin(3.1416 * vF.y)), 1.4) * 0.95 - abs(vF.x) * 0.9; // aguja de fuego
    float a = smoothstep(0.0, 0.25, d) * vA;
    gl_FragColor = compose(fireCol(0.35 + 0.6 * d), a, sc(1.0, 0.6, 0.2) * a * 0.15);
    return;
  }
  if (vF.w > 0.5) {
    // haz de tres hilos trenzados, brillante en los pies
    float x = vF.x, u = vF.y, foot = 1.0 - sin(u * 3.1416), wob = (vn(vec2(u * 6.0 - t * 1.6, vF.z)) - 0.5) * 0.5;
    float a = 0.0, hot = 0.0;
    for (int i = 0; i < 3; i++) {
      float f = float(i), c = 0.62 * sin(u * 3.1416) * sin(u * 4.2 + f * 2.1 + vF.z) + wob * 0.6, w = 0.13 + 0.10 * foot + 0.06 * step(f, 0.5);
      float l = fall(w * 0.45, w, abs(x - c));
      a = max(a, l * (0.96 - 0.20 * f)); hot = max(hot, l * (0.86 - 0.17 * f));
    }
    float haze = fall(0.15, 0.95, abs(x)) * 0.30;
    a *= vA; haze *= vA;
    gl_FragColor = compose(mix(sc(0.92, 0.26, 0.03), fireCol(hot * 0.80 + foot * 0.25), a), max(a, haze), sc(1.0, 0.55, 0.12) * (haze * 0.35 + a * 0.18));
    return;
  }
  // corona en el plano de la cámara; r en radios de sol
  vec2 p = vF.xy * ${(R * 3.1).toFixed(3)};
  float S = max(uSun.y, 0.001), r = length(p) / S, an = atan(p.y, p.x), rr = length(p);
  vec2 dir = p / max(rr, 1e-4);
  float n = vn(dir * 5.0 + vec2(r * 1.3 - t * 1.3, 3.0)) * 0.55 + vn(dir * 13.0 + vec2(7.0, r * 2.5 - t * 2.2)) * 0.45;
  float edge = sq(1.0 - z) * (1.0 - z);
  // lenguas cortas en el limbo y resplandor ancho
  // protuberancias: llamitas curvas de largo desigual, no una sierra
  float cc = (an + (r - 1.0) * 0.8 * sin(an * 3.0)) / 6.2832 * 38.0, hh = h21(vec2(mod(floor(cc), 38.0), 2.0));
  float tooth = pow(max(0.0, 1.0 - abs(fract(cc) - 0.5) * 2.0), 1.6) * (0.03 + 0.34 * hh * hh * (0.75 + 0.25 * sin(t * 6.0 + hh * 40.0)));
  float lick = smoothstep(0.0, 0.045, 1.035 + 0.10 * n * n + tooth - r) * edge;
  float halo = exp(-max(r - 1.0, 0.0) * 2.9) * (0.62 + 0.5 * n) * edge * smoothstep(0.0, 0.3, S / ${R.toFixed(3)}) * fall(2.0, 2.9, r);
  vec3 base = mix(sc(0.95, 0.36, 0.03), fireCol(clamp(1.35 - (r - 1.0) * 3.2, 0.0, 0.9)), lick);
  float a = max(lick * 0.95, halo * 0.55);
  vec3 glow = sc(1.0, 0.50, 0.08) * halo * 0.42;
  if (z > 0.0) {
    // estallido: onda de fuego con púas y rayos que se abren
    float q = 1.0 - sq(1.0 - z), W = q * ${(R * 2.55).toFixed(3)}, c = (an / 6.2832 + 0.5) * 17.0, h = h21(vec2(mod(floor(c), 17.0), 5.0));
    float sp = pow(max(0.0, 1.0 - abs(fract(c) - 0.5 + 0.22 * (h - 0.5)) * 2.6), 3.0) * (0.06 + 0.30 * h * h) * (1.0 - 0.4 * z);
    float band = (0.024 + 0.040 * n) * (1.0 - 0.8 * z), wb = (n - 0.5) * 0.10 * W, d = rr > W + wb ? band + sp - (rr - W - wb) : band + sp * 0.12 - (W + wb - rr);
    float on = smoothstep(0.0, 0.012, d) * fall(0.70, 1.0, z), fade = fall(0.0, 0.9, z);
    float ray = 0.25 + 0.75 * pow(vn(dir * 9.0 + 4.0), 2.0) * 1.6;
    float veil = smoothstep(0.0, W + 0.001, rr) * fall(W, W + 0.02, rr) * sq(fade) * ray * 0.75;
    base = mix(base, sc(1.0, 0.46, 0.06), veil); a = max(a, veil);
    base = mix(base, fireCol(clamp(0.42 + d * 13.0 - z * 0.62, 0.0, 1.0)), on); a = max(a, on * 0.96);
    glow += sc(1.0, 0.50, 0.10) * exp(-abs(rr - W) * 16.0) * fade * 0.4;
  }
  float flash = uSun.w * exp(-rr * rr * 16.0);
  base = mix(base, sc(1.0, 0.96, 0.82), clamp(flash * 1.4, 0.0, 1.0)); a = max(a, clamp(flash * 1.4, 0.0, 1.0));
  float lim = fall(0.88, 1.0, max(abs(vF.x), abs(vF.y))) * smoothstep(0.0, 0.20, vH);
  gl_FragColor = compose(base, clamp(a, 0.0, 1.0) * lim, (glow + sc(1.0, 0.85, 0.55) * flash * 0.6) * lim);
}`,
};

const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

export const SUN_PROP = {
  life: LIFE,
  solid,
  fx,
  /** Uniforme que lleva los fogonazos (0..1): los tests cuentan sus flancos. */
  flash: (u) => u.uSun.value.w,
  uniforms: () => ({ uSun: { value: new THREE.Vector4() }, uSpin: { value: 0 } }),
  pose(u, t, life, still) {
    const s = u.uSun.value;
    if (still) {
      s.set(HEIGHT, R, 0, 0);
      u.uSpin.value = 0.6;
      return;
    }
    const up = 1 - (1 - Math.min(1, t / 0.46)) ** 3, born = smooth(0.02, 0.40, t), b = t - BOOM;
    const over = 0.10 * Math.sin(Math.min(1, t / 0.6) * Math.PI) * born; // se pasa un poco de grande y vuelve
    const squeeze = smooth(BOOM - 0.22, BOOM - 0.02, t) * (b < 0 ? 1 : Math.exp(-b * 30)); // coge aire antes de estallar
    const z = b < 0 ? 0 : Math.min(1, b / (life - BOOM - 0.03));
    const pulse = 0.018 * Math.sin(t * 9);
    s.set(-0.16 + (HEIGHT + 0.16) * up + 0.018 * Math.sin(t * 3.4) * born, Math.max(0.001, R * (born * (1 + pulse) + over - 0.24 * squeeze + 0.42 * (1 - (1 - z) ** 4))), z, b < 0 ? 0 : Math.exp(-b * 9) * smooth(0, 0.03, b));
    u.uSpin.value = 0.6 + t * 0.9;
  },
};
