// Ojo Loco: el ojo mágico de Alastor Moody. Esclerótica pálida con venas rojas y un iris azul eléctrico, brillante y
// con fibras radiales, que se mueve SOLO: mira a un punto, salta de golpe a otro (sacudidas bruscas de ~70 ms), se queda
// quieto un rato irregular, a veces hace ráfagas de tirones seguidos y, de vez en cuando, gira a mirar hacia atrás.
//   Uniformes propios: uYaw / uPitch (dirección de la mirada en espacio de objeto; +X = frente de las miniaturas),
//   uPupil (radio de la pupila relativo al iris; se contrae con cada sacudida y se relaja después).
//   Con «reducir movimiento» dt = 0: la mirada queda quieta en su posición inicial.
// Baja no ejecuta shader (material estándar + canvas `eyeball` de skinArt.js, con la mirada fija); se define por contrato.
export default {
  glsl: /* glsl */ `
const float OL_R = 0.64;   // radio angular del iris (rad)

void skinPattern(vec3 p, inout vec4 diffuse) {
  p = normalize(p);   // la malla interpola linealmente: sin esto la pupila sale poligonal
  float cp = cos(uPitch);
  vec3 g = vec3(cp * cos(uYaw), sin(uPitch), cp * sin(uYaw));
  vec3 e1 = normalize(abs(g.y) > 0.95 ? cross(g, vec3(1.0, 0.0, 0.0)) : cross(g, vec3(0.0, 1.0, 0.0)));
  vec3 e2 = cross(g, e1);
  float ang = acos(clamp(dot(p, g), -1.0, 1.0));
  float phi = atan(dot(p, e2), dot(p, e1));
  vec3 q = p + vec3(uSeed * 0.11, uSeed * 0.07, uSeed * 0.13);

  // ---- esclerótica: blanco roto, más amarillenta y rosada hacia atrás, con venas rojas ----
  vec3 col = uPalBase;
  col = mix(col, vec3(0.93, 0.82, 0.70), 0.45 * smoothstep(0.9, 2.6, ang));
  float far = smoothstep(OL_R + 0.05, OL_R + 0.9, ang);
  float n1 = sk_fbm3(q * 3.2, SK_FBM);
  float n2 = sk_noise3(q * 7.0 + 3.0);
  float vein = clamp((1.0 - smoothstep(0.0, 0.016, abs(n1 - 0.5))) * 0.8 + (1.0 - smoothstep(0.0, 0.02, abs(n2 - 0.5))) * 0.4, 0.0, 1.0) * far;
  col = mix(col, uPalSecondary * vec3(1.0, 0.55, 0.55), vein * 0.4);
  col *= 1.0 - 0.2 * (1.0 - smoothstep(OL_R, OL_R + 0.25, ang));   // sombra suave del limbo

  // ---- iris azul eléctrico ----
  float irisM = 1.0 - smoothstep(OL_R - 0.012, OL_R + 0.014, ang);
  if (irisM > 0.0) {
    float r = ang / OL_R;
    float pr = uPupil;
    vec2 d = vec2(cos(phi), sin(phi));
    float fib = sk_fbm3(vec3(d * 9.0, r * 2.6), SK_FBM);
    float fine = sk_noise3(vec3(d * 30.0, r * 5.0));
    vec3 deep = vec3(0.0, 0.03, 0.32);
    vec3 elec = vec3(0.0, 0.24, 1.0);
    vec3 cyan = vec3(0.12, 0.78, 1.0);
    vec3 ic = mix(deep, elec, clamp(0.3 + fib * 1.3 + (fine - 0.5) * 0.5, 0.0, 1.0));
    float inner = 1.0 - smoothstep(pr, pr + 0.5, r);                 // halo cian junto a la pupila
    ic = mix(ic, cyan, inner * (0.55 + 0.6 * fib));
    ic += cyan * pow(clamp(fib * 1.4 - 0.15, 0.0, 1.0), 3.0) * 0.35;  // fibras que centellean
    ic *= 1.0 - 0.85 * smoothstep(0.84, 1.0, r);                      // anillo límbico oscuro
    float pup = 1.0 - smoothstep(pr - 0.015, pr + 0.01, r);
    ic = mix(ic, vec3(0.0), pup);
    col = mix(col, ic, irisM);
    sk_emis += ic * (1.0 - pup) * irisM * 0.5;                        // el iris brilla por sí solo
    sk_dRough -= 0.05 * irisM;
  }
  diffuse.rgb = col;
}
`,
  uniforms: { uYaw: { value: 0.3 }, uPitch: { value: 0.1 }, uPupil: { value: 0.24 } },
  update(u, t, dt, ctx) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    let s = STATE.get(u);
    if (!s) STATE.set(u, (s = { clock: 0, next: 0.3, yaw: u.uYaw.value, pitch: u.uPitch.value, tYaw: u.uYaw.value, tPitch: u.uPitch.value, burst: 0, kick: 0 }));
    s.clock += dt;
    const frantic = 1 + Math.min(1, ctx?.speed ?? 0) * 1.5; // con la bola en marcha, más nervioso
    if (s.clock >= s.next) {
      const roll = Math.random();
      let hold;
      if (s.burst > 0) {
        s.burst--;
        hold = 0.06 + Math.random() * 0.08;
        jump(s, 1.4);
      } else if (roll < 0.1) {
        s.burst = 2 + Math.floor(Math.random() * 3); // ráfaga de tirones
        hold = 0.05;
      } else if (roll < 0.22) {
        s.tYaw = (Math.random() < 0.5 ? -1 : 1) * (2.3 + Math.random() * 0.8); // gira hacia atrás
        s.tPitch = (Math.random() * 2 - 1) * 0.9;
        hold = 0.3 + Math.random() * 0.5;
        s.kick = 1;
      } else if (roll < 0.45) {
        jump(s, 0.3); // tic pequeño
        hold = 0.1 + Math.random() * 0.25;
      } else {
        jump(s, 1.3);
        hold = 0.12 + Math.random() * Math.random() * 1.6; // casi siempre corto, a veces largo
      }
      s.next = s.clock + hold / frantic;
    }
    const k = 1 - Math.exp(-dt * 40); // aproximación muy rápida: el salto dura ~70 ms
    s.yaw = wrap(s.yaw + wrap(s.tYaw - s.yaw) * k);
    s.pitch += (s.tPitch - s.pitch) * k;
    s.kick *= Math.exp(-dt * 3.2);
    const c = s.clock;
    u.uYaw.value = s.yaw + 0.012 * Math.sin(c * 57) + 0.008 * Math.sin(c * 91 + 1);
    u.uPitch.value = Math.max(-1.35, Math.min(1.35, s.pitch + 0.01 * Math.sin(c * 67 + 2)));
    u.uPupil.value = 0.24 * (1 - 0.42 * s.kick) * (1 + 0.1 * Math.sin(c * 0.9));
  },
  quality: {
    low: { fbm: 2 },
    medium: { fbm: 3 },
    high: { fbm: 4 },
  },
};

const STATE = new WeakMap();

const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

// nuevo objetivo de mirada: casi siempre cerca del frente (+X), con saltos de hasta `amp` rad entre uno y otro
function jump(s, amp) {
  s.tYaw = Math.max(-0.8, Math.min(0.8, wrap(s.yaw) + (Math.random() * 2 - 1) * amp * 0.9));
  s.tPitch = Math.max(-0.6, Math.min(0.6, s.pitch + (Math.random() * 2 - 1) * amp * 0.7));
  s.kick = 1;
}
