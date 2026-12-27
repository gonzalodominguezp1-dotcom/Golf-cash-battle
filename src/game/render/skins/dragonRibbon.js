import { BALL_R } from '../../physics.js';
import { RIBBON_HEAD } from './mythicGlsl.js';

// Dragón Carmesí, estela: el cuerpo del dragón sale de la bola y repta por el camino que ella ha hecho. Las escamas y las
// garras viajan con el cuerpo (metros por detrás de la bola); la onda queda anclada al aire, como una serpiente.

/** Ancho de la cinta para `fx.trail.width` (RibbonTrail lo multiplica por 0,12 para el semiancho). */
export const DRAGON_WIDTH = 2.35;
const HALF = DRAGON_WIDTH * 0.12;

export const DRAGON_RIBBON = `${RIBBON_HEAD}
uniform float uHead;
const float HALF_W = ${HALF.toFixed(4)};
const float BALL = ${BALL_R.toFixed(3)};
float wave(float b, float x) { return 0.068 * smoothstep(0.12, 0.75, b) * (1.0 - 0.35 * x) * sin((uHead - b) * 5.4 + uTime * 1.5); }
float cap(vec2 p, vec2 a, vec2 b, float ra, float rb) { vec2 d = b - a; float t = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0); return mix(ra, rb, t) - length(p - a - d * t); }
// brazo con cuatro dedos; q: x hacia atrás, y hacia fuera del cuerpo. >0 dentro; nail marca las uñas
float arm(vec2 q, float swing, out float nail) {
  vec2 sh = vec2(0.03, 0.030), el = vec2(0.075 + swing * 0.4, 0.105), ha = vec2(-0.005 + swing, 0.140);
  float s = max(cap(q, sh, el, 0.030, 0.021), cap(q, el, ha, 0.021, 0.016));
  s = max(s, 0.021 - length(q - ha));
  nail = -1.0;
  for (int i = 0; i < 4; i++) {
    float a = -1.35 + 0.72 * float(i);
    vec2 d = vec2(-cos(a), sin(a)), k = ha + d * 0.036, tip = ha + d * 0.066 + vec2(-0.010, 0.0);
    s = max(s, cap(q, ha, k, 0.012, 0.009));
    nail = max(nail, cap(q, k, tip, 0.0085, 0.001));
  }
  return s;
}
void main() {
  float x = vUv.x, m = (vUv.y * 2.0 - 1.0) * HALF_W, b = max(uHead - vDist, 0.0);
  float c = wave(b, x), slope = (wave(b + 0.02, x) - c) / 0.02, cs = 1.0 / sqrt(1.0 + slope * slope);
  float y = (m - c) * cs; // metros desde el lomo
  // el cuerpo nace estrecho tras la bola, engorda en los hombros y acaba en cola fina
  float r = 0.076 * smoothstep(-0.12, 0.45, b) * mix(1.0, 0.10, pow(smoothstep(0.22, 1.0, x), 0.9));
  r = max(r, 0.006);
  float w = y / r, aw = abs(w), sd = sign(y);
  float body = smoothstep(0.0, 0.08, 1.0 - aw);
  float nz = sqrt(max(0.0, 1.0 - w * w));

  // escamas en tejas que siguen el cuerpo
  vec2 uv = vec2(asin(clamp(w, -1.0, 1.0)) * 2.2, b * 26.0 * mix(1.0, 1.5, x));
  float row = floor(uv.y), rel = 0.0, line = 0.0, got = 0.0, tone = 0.5;
  for (int k = 0; k < 2; k++) {
    float rw = row - float(k), odd = mod(rw, 2.0) * 0.5;
    vec2 f = vec2(fract(uv.x + odd) - 0.5, uv.y - rw - 0.55);
    float d = length(vec2(f.x, f.y * 0.60));
    if (d < 0.56 && got < 0.5) { got = 1.0; rel = 1.0 - d / 0.56; line = smoothstep(0.40, 0.54, d); tone = h21(vec2(floor(uv.x + odd), rw)); }
  }
  float light = 0.42 + 0.62 * nz - 0.24 * w * sign(slope + 0.001) * 0.4;
  vec3 skin = mix(sc(0.36, 0.02, 0.05), sc(0.86, 0.12, 0.10), clamp(0.18 + 0.75 * rel + 0.25 * (tone - 0.5), 0.0, 1.0)) * light;
  skin = mix(skin, sc(0.20, 0.0, 0.02), line * 0.75);
  skin += sc(1.0, 0.62, 0.40) * pow(rel, 3.0) * nz * 0.20;

  // cresta de fuego: hojas curvas que nacen en el lomo, se solapan y se peinan hacia atrás, a un lado y a otro
  float crest = 0.0, ch = 0.0;
  float sp = b * 11.0 * mix(1.0, 1.3, x);
  for (int k = 1; k >= 0; k--) {
    float ci = floor(sp) - float(k), u = (sp - ci) / 1.75, way = mod(ci, 2.0) * 2.0 - 1.0;
    float hw = 0.40 * pow(max(0.0, 1.0 - u), 0.85) * smoothstep(0.0, 0.16, u), e = hw - abs(w - way * (0.10 + 0.62 * u * u));
    float in1 = smoothstep(0.0, 0.06, e) * step(0.0, u) * step(u, 1.0);
    if (in1 > 0.0) { crest = max(crest, in1); ch = mix(ch, clamp(u * 0.75 + (1.0 - e / 0.30) * 0.45 - 0.12, 0.0, 1.0), in1); }
  }
  crest *= smoothstep(0.14, 0.30, b);
  vec3 fire = mix(mix(sc(0.66, 0.05, 0.03), sc(1.0, 0.40, 0.06), smoothstep(0.05, 0.50, ch)), sc(1.0, 0.86, 0.36), smoothstep(0.55, 0.98, ch));

  // llamas del contorno: lenguas curvas que salen del cuerpo y se tumban hacia atrás
  float e = abs(y) - r * 0.90, fl = 0.0, hot = 0.0, t = uTime;
  float sp2 = 0.115, i0 = floor(b / sp2);
  for (int k = 0; k < 4; k++) {
    float id = i0 - float(k), h1 = h21(vec2(id, sd * 3.0 + 7.0)), h2 = h21(vec2(id, sd * 5.0 - 2.0));
    float len = (0.050 + 0.062 * h1) * (0.86 + 0.24 * sin(t * 8.0 + id * 2.4 + sd)) * mix(1.0, 0.45, x), u = e / len;
    if (u > 1.0) continue;
    float up = max(u, 0.0), mid = (id + 0.35 + 0.5 * h2) * sp2 + len * (0.9 * up + 1.5 * up * up) + 0.012 * sin(up * 6.0 + t * 9.0 + id);
    float lw = (0.044 + 0.020 * h2) * pow(1.0 - up, 0.75), f = lw - abs(b - mid);
    if (f > 0.0) { float edge = clamp(f / 0.024, 0.0, 1.0); fl = max(fl, f); hot = max(hot, 1.0 - 0.62 * edge * (1.0 - 0.45 * up)); }
  }
  fl = max(fl, (0.008 - e) * 0.8); // la raíz de las llamas rodea todo el cuerpo
  // junto a la bola las llamas la abrazan
  float lick = vn(vec2(m * 26.0, b * 7.0 - uTime * 4.5)) * 0.6 + vn(vec2(m * 60.0, b * 16.0 - uTime * 7.0)) * 0.4;
  float collar = BALL * 1.22 * sqrt(max(0.0, 1.0 - sq(b / 0.42))) * (0.55 + 0.65 * lick) - abs(m);
  collar *= fall(0.22, 0.44, b);
  fl = max(fl, collar * 0.55);
  // la cola termina en una llama
  float tail = smoothstep(0.74, 0.86, x);
  fl = max(fl, tail * (0.050 * sin(3.1416 * smoothstep(0.74, 1.0, x)) * (0.7 + 0.6 * lick) - abs(y)));
  float flame = smoothstep(0.0, 0.007, fl);
  hot = max(hot, max(clamp(collar * 9.0, 0.0, 1.0), tail * 0.75));
  vec3 fc = mix(mix(sc(0.80, 0.10, 0.03), sc(1.0, 0.42, 0.06), smoothstep(0.0, 0.45, hot)), sc(1.0, 0.84, 0.34), smoothstep(0.40, 1.0, hot));

  // dos garras pegadas al cuerpo, a la altura de los hombros
  float at = 0.47, near1 = fall(0.42, 0.58, x), nail;
  vec2 q = vec2(b - at, (m - wave(at, 0.1)) * sd) / 1.16;
  float a1 = arm(q, 0.028 * sin(uTime * 5.0 + sd * 1.57), nail);
  float limb = smoothstep(0.0, 0.005, a1) * near1, claw = smoothstep(0.0, 0.003, nail) * near1;
  float glowArm = smoothstep(-0.011, -0.002, max(a1, nail)) * near1;
  float sc1 = 0.5 + 0.5 * sin(q.x * 190.0) * sin(q.y * 190.0);
  vec3 ac = mix(sc(0.48, 0.03, 0.05), sc(0.90, 0.17, 0.10), clamp(a1 / 0.018, 0.0, 1.0)) * (0.78 + 0.35 * sc1);

  // capas de atrás adelante
  float shade = fall(1.0, 2.3, aw) * 0.34 * (1.0 - x);
  vec3 base = sc(0.16, 0.02, 0.01);
  float a = shade;
  base = mix(base, fc, flame); a = max(a, flame * 0.90);
  base = mix(base, sc(1.0, 0.52, 0.10), glowArm * (1.0 - limb)); a = max(a, glowArm * 0.92);
  base = mix(base, ac, limb); base = mix(base, sc(1.0, 0.86, 0.50), claw * (1.0 - limb));
  base = mix(base, skin, body); a = max(a, body);
  float rimB = body * smoothstep(0.72, 0.97, aw);
  base = mix(base, sc(1.0, 0.50, 0.10), rimB * 0.85); // canto encendido
  base = mix(base, fire, crest); a = max(a, crest);
  float life = vColor.a * uFade * fall(0.90, 1.0, x) * fall(0.94, 1.0, abs(vUv.y * 2.0 - 1.0));
  vec3 glow = fc * flame * (1.0 - body) * 0.16 + fire * crest * 0.18 + sc(1.0, 0.40, 0.06) * line * body * 0.10;
  gl_FragColor = compose(base, clamp(a, 0.0, 0.98) * life, glow * life);
}`;
