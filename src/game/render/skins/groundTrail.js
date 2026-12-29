import * as THREE from 'three';
import { fxMaterial } from '../finite.js';
import { BALL_R, CUP_R } from '../../physics.js';
import { FX_GLSL, LIQUID_GLSL } from './mythicGlsl.js';

// Rastro pegado al suelo (Midas, Platino y Rey del Mes): una cinta plana, una llamada de dibujo. Cada borde lleva la altura real del
// terreno. Los puntos se quedan quietos donde pasó la bola y envejecen; el shader hace el resto con la edad.
// `update` no crea objetos: arrays fijos que se desplazan.

/** Ancho total: el máximo permitido es 2,2 diámetros. */
export const TRAIL_MAX_WIDTH = BALL_R * 2 * 2.2;
const LIFT = 0.012; // sobre el césped
const JUMP2 = 1.5 * 1.5; // más lejos en un fotograma: portal o vuelta al sitio

const VERT = `
attribute vec3 aInfo; // u (a lo ancho), v (metros), edad 0..1
varying vec3 vInfo;
varying vec3 vP;
void main() {
  vInfo = aInfo;
  vP = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const HEAD = `
uniform sampler2D uMap;
uniform float uTime;
uniform float uStill;
uniform float uTile;
uniform float uHead;
uniform vec2 uBall;
uniform vec3 uCup;
#ifdef ROLL
uniform float uTail; // metros en los que acaba la alfombra
uniform vec3 uRoll;  // lado (x, z) y radio del rollo
#endif
varying vec3 vInfo;
varying vec3 vP;
${FX_GLSL}
${LIQUID_GLSL}`;

/** Aspecto por bola: cuerpo de main(). `cup` y `contact` (sombra bajo la bola) ya vienen calculados. */
export const GROUND_LOOKS = {
  midas_touch: `
  float k = vInfo.z;
  vec2 uv = vec2(vInfo.x, vInfo.y / uTile);
  vec4 t = texture2D(uMap, uv);
  // al final se rompe en hilos de polvo
  float grain = vn(vec2(vInfo.x * 15.0, vInfo.y * 5.0)) * 0.65 + vn(vec2(vInfo.x * 40.0, vInfo.y * 34.0)) * 0.35;
  float keep = 1.0 - smoothstep(grain - 0.12, grain + 0.12, smoothstep(0.5, 1.0, k) * 1.25 - 0.12);
  float lum = dot(t.rgb, vec3(0.3, 0.6, 0.1));
  float shine = smoothstep(0.16, 0.55, lum);
  vec3 bronze = sc(0.86, 0.53, 0.22) * (0.45 + shine * 1.0);
  vec3 col = mix(t.rgb * mix(0.62, 1.35, shine), bronze, smoothstep(0.35, 0.85, k));
  float body = smoothstep(0.25, 0.7, t.a);
  float rim = body * (1.0 - smoothstep(0.7, 1.0, t.a));
  float hot = exp(-k * 9.0);
  // base tostada más ancha que el oro: lo separa del césped claro
  float bed = fall(0.26, 0.5, abs(vInfo.x - 0.5)) * 0.42 * (1.0 - smoothstep(0.55, 0.95, k));
  // punta redondeada bajo la bola
  float cap = smoothstep(0.0, 0.03, uHead - vInfo.y - 0.14 * sq((vInfo.x - 0.5) * 3.2));
  cup *= cap;
  float a = max(body * keep, bed) * cup;
  vec3 base = mix(sc(0.24, 0.13, 0.04), col, body * keep) * contact;
  #ifdef SPARKLE
    // oro con volumen: se abomba de lado a lado y refleja el cielo como el de los choques
    vec3 w = vec3(0.3, 0.6, 0.1), px = dFdx(vP), py = dFdy(vP);
    vec2 du = vec2(dFdx(vInfo.x), dFdy(vInfo.x)), dv = vec2(dFdx(vInfo.y), dFdy(vInfo.y));
    float det = sign(du.x * dv.y - du.y * dv.x);
    vec3 T = (px * dv.y - py * dv.x) * det, L = (py * du.x - px * du.y) * det;
    T /= max(length(T), 1e-6); L /= max(length(L), 1e-6);
    vec3 up = cross(T, L); up *= sign(up.y + 1e-5);
    float hx = dot(texture2D(uMap, uv + vec2(0.03, 0.0)).rgb, w) - lum, hy = dot(texture2D(uMap, uv + vec2(0.0, 0.008)).rgb, w) - lum;
    float side = (vInfo.x - 0.5) * 3.4, bulge = side * side * side * 1.5 + side * 0.35;
    vec3 nrm = normalize(up + T * (bulge - hx * 1.6) - L * hy * 1.6);
    vec3 liquid = goldLit(nrm, normalize(cameraPosition - vP), 0.62 + 0.5 * shine);
    col = mix(col, liquid * mix(vec3(1.0), sc(0.86, 0.66, 0.50), smoothstep(0.35, 0.85, k)), 0.62);
  #endif
  // reflejo de metal líquido que recorre el oro
  float sheen = pow(0.5 + 0.5 * sin(vInfo.y * 7.0 + vInfo.x * 5.0 + lum * 9.0 - uTime * 1.6 * (1.0 - uStill)), 6.0);
  vec3 glow = (sc(1.0, 0.90, 0.58) * body * (shine * 0.12 + sheen * shine * 0.45) * (1.0 - 0.6 * k) + sc(1.0, 0.78, 0.30) * rim * (0.35 + hot) + sc(1.0, 0.62, 0.15) * body * hot * 0.35) * keep * cup * contact;
  #ifdef SPARKLE
    vec2 g = vec2(vInfo.x * 9.0, vInfo.y * 17.0), id = floor(g), f = fract(g) - 0.5;
    float tw = pow(max(0.0, sin(uTime * 2.6 + h21(id) * 40.0)), 14.0) * step(0.84, h21(id + 3.1)) * (1.0 - uStill);
    glow += sc(1.0, 0.95, 0.75) * tw * body * keep * cup * (1.0 - k) * fall(0.0, 0.5, abs(f.x) + abs(f.y));
  #endif
  gl_FragColor = compose(base, a, glow);`,
};

GROUND_LOOKS.prestigio_platino = `
  float k = vInfo.z;
  vec4 t = texture2D(uMap, vec2(vInfo.x, vInfo.y / uTile));
  float lum = dot(t.rgb, vec3(0.3, 0.6, 0.1));
  float fresh = exp(-k * 7.0);
  // cada medallón se apaga entero, en orden: del más viejo al más nuevo
  float a = t.a * fall(0.62, 1.0, k);
  // pulso de luz que recorre los raíles
  float run = pow(0.5 + 0.5 * sin(vInfo.y * 4.2 + uTime * 4.0 * (1.0 - uStill)), 10.0);
  float u = abs(vInfo.x - 0.5) * 2.0;
  float bed = fall(0.55, 0.94, u) * 0.40 * fall(0.55, 0.95, k);
  vec3 col = mix(t.rgb * t.rgb * 1.15, t.rgb, 0.35); // más contraste: se lee sobre el césped
  float cover = max(a * 0.96, bed) * cup;
  vec3 glow = (sc(0.45, 0.95, 0.92) * (0.10 + fresh * 0.7 + run * 0.38) * t.a * lum + vec3(1.0) * fresh * fresh * t.a * 0.22) * cup * contact * fall(0.6, 1.0, k);
  gl_FragColor = compose(mix(sc(0.07, 0.20, 0.27), col * contact, clamp(t.a * 1.25, 0.0, 1.0)), cover, glow);`;

// Rey del Mes: alfombra roja con ribete de oro. La punta más vieja se enrolla sola (`roll`) y va detrás de la bola.
GROUND_LOOKS.rank_mensual_oro = `
  float m = (vInfo.x - 0.5) * ${TRAIL_MAX_WIDTH.toFixed(4)}, kind = floor(vInfo.z * 0.5 + 0.01); // 0 alfombra, 1 rollo, 2 tapa
  float v = vInfo.y, hw = 0.205, occ = 1.0;
  vec3 N = vec3(0.0, 1.0, 0.0), V = normalize(cameraPosition - vP);
  if (kind < 0.5) {
    if (v < uTail) discard;
    hw *= 1.0 + 0.022 * sin(v * 5.3) + 0.012 * sin(v * 13.0 + m * 9.0);
  } else {
    if (!gl_FrontFacing) discard; // el rollo es macizo: solo la cara de fuera
    hw = 0.232;
    float a = (v - uTail) / max(uRoll.z, 0.001); // ángulo alrededor del rollo
    N = vec3(-uRoll.y * sin(a), -cos(a), uRoll.x * sin(a));
    occ = 0.62 + 0.38 * smoothstep(-0.9, 0.5, N.y);
  }
  float s = abs(m) / hw, side = sign(m);
  if (kind > 1.5) {
    // canto del rollo: vueltas de tela y ribete de oro
    float q = vInfo.y; // 0 centro, 1 borde
    float turn = 0.5 + 0.5 * sin(q * 26.0 + atan(vP.y, vP.x));
    vec3 c = mix(sc(0.36, 0.02, 0.05), sc(0.93, 0.66, 0.20), smoothstep(0.55, 0.85, turn) * 0.8 + smoothstep(0.86, 0.94, q));
    gl_FragColor = compose(c * 0.9, cup, vec3(0.0));
    return;
  }
  // pelo de la tela y pliegues anchos
  float weave = 0.5 + 0.5 * sin(v * 420.0) * sin(m * 420.0);
  float fold = vn(vec2(v * 2.6, m * 5.0)) * 0.6 + vn(vec2(v * 6.0 + 7.0, m * 9.0)) * 0.4;
  float fine = 1.0 / (1.0 + 9.0 * fwidth(v * 60.0)); // de lejos el tejido se funde en vez de parpadear
  vec3 red = mix(sc(0.50, 0.015, 0.05), sc(0.86, 0.06, 0.11), 0.25 + 0.75 * fold);
  red *= 0.92 + 0.16 * weave * fine;
  red += sc(1.0, 0.25, 0.28) * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0) * 0.22; // terciopelo: luz de canto
  // ribete: dos galones de oro y, entre ellos, roleos
  float g = smoothstep(0.945, 0.960, s) + smoothstep(0.700, 0.712, s) * fall(0.738, 0.750, s);
  float cell = v / 0.115, id = floor(cell), fl = mod(id, 2.0) * 2.0 - 1.0;
  vec2 c = vec2((fract(cell) - 0.5) * 0.115, (s - 0.845) * hw);
  float r1 = length(c - vec2(0.012 * fl * side, 0.004 * fl)), w = 0.0034 + fwidth(v) * 0.35;
  float curl = fall(w, w * 1.8, abs(r1 - 0.0145)) * step(-0.020, c.x * fl * side);
  curl = max(curl, fall(0.0050, 0.0080, r1));
  float stem = fall(w, w * 1.8, abs(c.y - 0.0115 * sin(v / 0.115 * 3.1416)));
  float leaf = fall(0.004, 0.007, length((c - vec2(-0.034 * fl * side, -0.009 * fl)) * vec2(0.42, 1.0)));
  float band = smoothstep(0.75, 0.77, s) * fall(0.93, 0.945, s);
  g = clamp(g + max(max(curl, stem), leaf) * band, 0.0, 1.0);
  vec3 Ng = normalize(N + vec3(sin(v * 70.0 + m * 40.0), 0.0, cos(v * 55.0 - m * 90.0)) * 0.38 * (0.35 + 0.65 * fine)); // hilo de oro bordado
  vec3 col = mix(red, goldLit(Ng, V, 1.0) * sc(0.96, 0.86, 0.66), g);
  col *= occ * (0.90 + 0.10 * smoothstep(0.0, 0.10, abs(s - 0.94)));
  // hilo de luz que recorre el oro
  float run = pow(0.5 + 0.5 * sin(v * 5.0 - uTime * 3.0), 12.0) * (1.0 - uStill);
  float cap = kind > 0.5 ? 1.0 : smoothstep(0.0, 0.03, uHead - v - 0.10 * sq(s)); // punta redondeada bajo la bola
  float body = fall(0.985, 1.0, s) * cap;
  // sombra que la despega del césped claro
  float bed = (kind > 0.5 ? 0.0 : fall(0.96, 1.30, s) * 0.42) * cap;
  if (kind < 0.5) contact *= mix(0.55, 1.0, smoothstep(0.0, 0.09, v - uTail)); // sombra del rollo
  float a = max(body, bed) * cup;
  gl_FragColor = compose(mix(sc(0.09, 0.10, 0.04), col * contact, body), a, sc(1.0, 0.86, 0.45) * g * body * (0.05 + 0.30 * run) * cup * contact);`;

const ROLL_SEG = 16, ROLL_VERTS = (ROLL_SEG + 1) * 4 + 2, ROLL_INDEX = ROLL_SEG * 12;
/** Radio del rollo: menos de media bola de alto. */
export const ROLL_R = BALL_R * 0.44;
const ROLL_HALF = 0.232;

export class GroundTrail {
  /**
   * @param {THREE.Object3D} scene
   * @param {{ segments: number, look: string, map?: THREE.Texture, groundAt: (x: number, z: number) => number,
   *   width?: number, length?: number, lifetime?: number, tile?: number, sparkle?: boolean, roll?: boolean }} o
   * `length`: metros que cubre la cinta entera; `tile`: metros de una repetición de la textura; `roll`: la punta vieja
   * acaba en un rollo que la va recogiendo (misma llamada de dibujo).
   */
  constructor(scene, { segments, look, map = null, groundAt, width = TRAIL_MAX_WIDTH, length = 8, lifetime = 3.2, tile = 1.8, sparkle = false, roll = false }) {
    const n = (this.n = segments);
    this.groundAt = groundAt;
    this.half = Math.min(width, TRAIL_MAX_WIDTH) / 2;
    this.lifetime = lifetime;
    this.step2 = (length / n) ** 2;
    this.roll = roll;
    this.maxLen = (length / n) * (n - 2);
    this.tail = 0; // metros en los que está el rollo
    const extra = roll ? ROLL_VERTS : 0;
    this.count = 0;
    this.dist = 0;
    this.broken = true; // el siguiente punto empieza un tramo nuevo
    this.C = new Float32Array(n * 3); // centro
    this.E = new Float32Array(n * 6); // bordes izquierdo y derecho
    this.D = new Float32Array(n); // metros recorridos
    this.A = new Float32Array(n); // edad (s)
    this.G = new Uint8Array(n); // 1: no une con el punto siguiente (más viejo)
    this.sx = 1; // último lado válido
    this.sz = 0;
    const geo = (this.geo = new THREE.BufferGeometry());
    this.vp = new THREE.BufferAttribute(new Float32Array(n * 6 + extra * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.vi = new THREE.BufferAttribute(new Float32Array(n * 6 + extra * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.idx = new THREE.BufferAttribute(new Uint16Array((n - 1) * 6 + (roll ? ROLL_INDEX : 0)), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.vp);
    geo.setAttribute('aInfo', this.vi);
    geo.setIndex(this.idx);
    this.mat = fxMaterial({
      defines: { ...(sparkle ? { SPARKLE: 1 } : {}), ...(roll ? { ROLL: 1 } : {}) },
      uniforms: {
        uMap: { value: map }, uTime: { value: 0 }, uStill: { value: 0 }, uTile: { value: tile }, uHead: { value: 0 },
        uBall: { value: new THREE.Vector2() }, uCup: { value: new THREE.Vector3(0, 0, -1) },
        ...(roll ? { uTail: { value: 0 }, uRoll: { value: new THREE.Vector3(1, 0, ROLL_R) } } : {}),
      },
      vertexShader: VERT,
      fragmentShader: `${HEAD}
void main() {
  float cup = smoothstep(uCup.z, uCup.z + 0.03, distance(vP.xz, uCup.xy));
  float contact = 1.0 - 0.5 * fall(${(BALL_R * 0.4).toFixed(3)}, ${(BALL_R * 1.5).toFixed(3)}, distance(vP.xz, uBall));
  ${look}
}`,
      transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    this.obj = new THREE.Mesh(geo, this.mat);
    this.obj.frustumCulled = false;
    this.obj.visible = false;
    this.obj.renderOrder = 1;
    scene.add(this.obj);
  }

  /** Corta el rastro: lo que venga después no se une con lo de antes (pared, salto, portal). */
  cut() {
    this.broken = true;
  }

  #shift() {
    const n = this.n;
    this.C.copyWithin(3, 0, (n - 1) * 3);
    this.E.copyWithin(6, 0, (n - 1) * 6);
    this.D.copyWithin(1, 0, n - 1);
    this.A.copyWithin(1, 0, n - 1);
    this.G.copyWithin(1, 0, n - 1);
    this.count = Math.min(this.count + 1, n);
  }

  #setPoint(i, x, z, dist) {
    const o = i * 3;
    this.C[o] = x; this.C[o + 1] = this.groundAt(x, z); this.C[o + 2] = z;
    this.D[i] = dist;
    this.A[i] = 0;
    this.G[i] = 0;
  }

  /** Bordes del punto i, perpendiculares a la dirección (dx, dz), cada uno con la altura de su sitio. */
  #setEdges(i, dx, dz) {
    const l = Math.sqrt(dx * dx + dz * dz);
    if (l > 1e-4) { this.sx = -dz / l; this.sz = dx / l; }
    const C = this.C, E = this.E, o = i * 3, e = i * 6, cy = C[o + 1];
    for (let s = 0; s < 2; s++) {
      const k = (s ? -1 : 1) * this.half;
      const x = C[o] + this.sx * k, z = C[o + 2] + this.sz * k;
      const y = this.groundAt(x, z);
      E[e + s * 3] = x;
      E[e + s * 3 + 1] = (Math.abs(y - cy) > 0.14 ? cy : y) + LIFT; // un escalón al lado no dobla la cinta
      E[e + s * 3 + 2] = z;
    }
  }

  /**
   * Rollo en la punta más vieja: la busca entre los puntos (por edad y por largo) sin saltos y escribe su cilindro
   * detrás de la cinta. Devuelve cuántos índices lleva ya la malla.
   */
  #placeRoll(cnt, q) {
    const { A, D, E, G } = this, old = this.lifetime - 0.25, far = D[0] - this.maxLen;
    let i = cnt - 1;
    while (i > 0 && (A[i] > old || D[i] < far)) i--;
    let f = 0;
    if (i < cnt - 1 && !G[i]) {
      const da = A[i + 1] - A[i], dd = D[i] - D[i + 1];
      f = Math.max(0, Math.min(1, da > 1e-5 ? (old - A[i]) / da : 1, dd > 1e-5 ? (D[i] - far) / dd : 1));
    }
    const a = i * 6, b = f > 0 ? a + 6 : a;
    this.tail = D[i] - (f > 0 ? (D[i] - D[i + 1]) * f : 0);
    const u = this.mat.uniforms, r = ROLL_R * Math.min(1, Math.max(0, (D[0] - this.tail) / 0.45));
    u.uTail.value = this.tail;
    if (r < 0.004) return q;
    const lx = E[a] + (E[b] - E[a]) * f, ly = E[a + 1] + (E[b + 1] - E[a + 1]) * f, lz = E[a + 2] + (E[b + 2] - E[a + 2]) * f;
    const rx = E[a + 3] + (E[b + 3] - E[a + 3]) * f, ry = E[a + 4] + (E[b + 4] - E[a + 4]) * f, rz = E[a + 5] + (E[b + 5] - E[a + 5]) * f;
    let sx = lx - rx, sz = lz - rz;
    const l = Math.sqrt(sx * sx + sz * sz) || 1;
    sx /= l; sz /= l;
    u.uRoll.value.set(sx, sz, r);
    const vp = this.vp.array, vi = this.vi.array, ix = this.idx.array, W = this.half * 2, v0 = this.n * 2;
    let v = v0;
    for (let e = 0; e < 2; e++) {
      const k = e ? -ROLL_HALF : ROLL_HALF, m = 0.5 + k / W; // extremo: a la izquierda (+) o a la derecha
      const cx = (lx + rx) / 2 + sx * k, cz = (lz + rz) / 2 + sz * k, cy = (ly + ry) / 2 + ((ly - ry) * k) / W + r;
      const tube = v, cap = v + ROLL_SEG + 1;
      for (let j = 0; j <= ROLL_SEG; j++) {
        // j = 0 toca el suelo; avanza hacia atrás y arriba. (sz, -sx) es el sentido de la marcha
        const w = (j / ROLL_SEG) * Math.PI * 2, back = -Math.sin(w) * r, up = -Math.cos(w) * r;
        for (let c = 0; c < 2; c++) {
          const o = (c ? cap : tube) * 3 + j * 3;
          vp[o] = cx + sz * back; vp[o + 1] = cy + up; vp[o + 2] = cz - sx * back;
          vi[o] = 1 - m; vi[o + 1] = c ? 1 : this.tail + w * r; vi[o + 2] = c ? 4 : 2;
        }
      }
      const mid = cap + ROLL_SEG + 1, o = mid * 3;
      vp[o] = cx; vp[o + 1] = cy; vp[o + 2] = cz;
      vi[o] = 1 - m; vi[o + 1] = 0; vi[o + 2] = 4;
      for (let j = 0; j < ROLL_SEG; j++) {
        ix[q++] = mid; ix[q++] = cap + j + (e ? 0 : 1); ix[q++] = cap + j + (e ? 1 : 0);
      }
      v = mid + 1;
    }
    const L = v0, R = v0 + ROLL_VERTS / 2;
    for (let j = 0; j < ROLL_SEG; j++) {
      ix[q++] = L + j; ix[q++] = L + j + 1; ix[q++] = R + j; ix[q++] = L + j + 1; ix[q++] = R + j + 1; ix[q++] = R + j;
    }
    return q;
  }

  /** `grounded`: la bola toca el suelo. `cup`: [x, z] o null. */
  update(t, dt, pos, moving, grounded, cup, still) {
    const A = this.A, C = this.C, D = this.D;
    for (let i = 0; i < this.count; i++) A[i] += dt;
    while (this.count > 0 && A[this.count - 1] > this.lifetime) this.count--;
    if (this.count < 2) { this.count = 0; this.broken = true; }
    if (!grounded) this.broken = true;
    else if (moving) {
      const x = pos.x, z = pos.z;
      if (!this.broken && (x - C[0]) ** 2 + (z - C[2]) ** 2 > JUMP2) this.broken = true;
      if (this.broken) {
        // tramo nuevo: un punto fijo donde empieza y la cabeza, que sigue a la bola
        this.broken = false;
        this.#shift();
        this.#shift();
        this.#setPoint(1, x, z, this.dist);
        this.G[1] = 1;
        this.#setPoint(0, x, z, this.dist);
        this.#setEdges(1, 0, 0);
        this.#setEdges(0, 0, 0);
      } else {
        if ((x - C[3]) ** 2 + (z - C[5]) ** 2 > this.step2) {
          this.#shift();
          this.G[0] = 0;
        }
        const dx = x - C[3], dz = z - C[5];
        this.#setPoint(0, x, z, D[1] + Math.sqrt(dx * dx + dz * dz));
        this.dist = D[0] % 1000;
        this.#setEdges(0, dx, dz);
        // el último punto fijado se orienta entre el tramo de antes y el de ahora
        if (this.count > 2 && !this.G[1]) this.#setEdges(1, x - C[6], z - C[8]);
        else this.#setEdges(1, dx, dz);
      }
    }
    const cnt = this.count;
    this.obj.visible = cnt >= 2;
    if (cnt < 2) return;
    const u = this.mat.uniforms;
    u.uTime.value = still ? 0 : t;
    u.uStill.value = still ? 1 : 0;
    u.uHead.value = D[0];
    u.uBall.value.set(pos.x, pos.z);
    if (cup) u.uCup.value.set(cup[0], cup[1], CUP_R + 0.01);
    else u.uCup.value.z = -1;
    this.vp.array.set(this.E);
    const vi = this.vi.array, ix = this.idx.array;
    let q = 0;
    for (let i = 0; i < cnt; i++) {
      const o = i * 6, k = Math.min(1, A[i] / this.lifetime);
      vi[o] = 0; vi[o + 1] = D[i]; vi[o + 2] = k;
      vi[o + 3] = 1; vi[o + 4] = D[i]; vi[o + 5] = k;
      if (i < cnt - 1 && !this.G[i]) {
        const v = i * 2;
        ix[q++] = v; ix[q++] = v + 1; ix[q++] = v + 2; ix[q++] = v + 1; ix[q++] = v + 3; ix[q++] = v + 2;
      }
    }
    if (this.roll) q = this.#placeRoll(cnt, q);
    this.vp.needsUpdate = this.vi.needsUpdate = this.idx.needsUpdate = true;
    this.geo.setDrawRange(0, q);
  }

  clear() {
    this.count = 0;
    this.broken = true;
    this.obj.visible = false;
  }

  /** La textura es de quien la carga. */
  dispose() {
    this.obj.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}
