// Efectos de máquina recreativa (conjunto 'arcade'): síntesis propia, sin archivos.
// Funciones puras que devuelven un Float32Array a 44,1 kHz: se pueden medir en Node sin navegador.
// Lo que no esté aquí (arena, lava, monedas…) suena con el efecto global de audio.js.

export const SFX_RATE = 44100;
const TAU = Math.PI * 2;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

/** Azar con semilla: el mismo efecto sale siempre igual. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Lienzo con sus instrumentos. `energy` (dB) iguala el volumen percibido con el sample global del mismo efecto:
 * es su media en dB + 10·log10(duración), para que un sonido largo no suene más fuerte que uno corto.
 */
function render(seconds, energy, draw) {
  const n = Math.ceil(seconds * SFX_RATE);
  const d = new Float32Array(n);
  const each = (at, dur, fn) => {
    const from = Math.round(at * SFX_RATE);
    const len = Math.min(Math.round(dur * SFX_RATE), n - from);
    for (let i = 0; i < len; i++) d[from + i] += fn(i / SFX_RATE, i / len);
  };
  const env = (t, decay, attack = 0.002) => Math.min(1, t / attack) * Math.exp(-t / decay);
  draw({
    /** Campana o golpe FM: portadora `f` (con caída opcional a `to`) y moduladora a `ratio`. */
    fm(at, f, { dur = 0.4, decay = 0.12, ratio = 2, index = 2, indexDecay = decay / 2, amp = 1, to = f, glide = 0.03 } = {}) {
      let c = 0;
      let m = 0;
      each(at, dur, (t, k) => {
        const now = to + (f - to) * Math.exp(-t / glide);
        c += (TAU * now) / SFX_RATE;
        m += (TAU * now * ratio) / SFX_RATE;
        return Math.sin(c + index * Math.exp(-t / indexDecay) * Math.sin(m)) * env(t, decay) * amp * Math.min(1, (1 - k) * 12);
      });
    },
    /** Onda cuadrada de chip: suma de armónicos impares (sin aliasing) con el brillo recortado por `cut`. */
    chip(at, freq, { dur = 0.1, amp = 0.3, cut = 3200, attack = 0.003, release = 0.02 } = {}) {
      const of = typeof freq === 'function' ? freq : () => freq;
      let ph = 0;
      each(at, dur, (t, k) => {
        const f = of(t, k);
        ph += (TAU * f) / SFX_RATE;
        let v = 0;
        for (let h = 1; h <= 11 && h * f < cut * 3; h += 2) v += Math.sin(ph * h) / h / (1 + (h * f / cut) ** 2);
        return v * amp * Math.min(1, t / attack, (dur - t) / release);
      });
    },
    /** Ruido corto filtrado; `cut` es el paso bajo (0..1) y `body` cuánto grave se le quita. */
    hiss(at, dur, { amp = 0.3, cut = 0.4, body = 0, attack = 0.001, rise = false, seed = 7 } = {}) {
      const r = rng(seed);
      let lp = 0;
      let low = 0;
      each(at, dur, (t, k) => {
        lp += cut * (r() * 2 - 1 - lp);
        low += 0.12 * (lp - low);
        const e = rise ? Math.sin(Math.PI * k ** 1.6) : Math.min(1, t / attack) * Math.exp(-k * 6);
        return (lp - low * body) * e * amp;
      });
    },
  });
  // volumen: a la energía pedida, sin pasar del pico de los samples (-1 dB)
  let sum = 0;
  let peak = 0;
  for (const v of d) { sum += v * v; peak = Math.max(peak, Math.abs(v)); }
  const gain = Math.min(10 ** (energy / 20) / Math.sqrt(sum / SFX_RATE), 0.89 / peak);
  const fade = Math.min(n, 256); // fundido final para que no haya clics
  for (let i = 0; i < n; i++) d[i] *= gain * Math.min(1, (n - 1 - i) / fade);
  return d;
}

/** Ficha metálica que cae en la bandeja. */
const token = (s, at, f, amp) => {
  s.fm(at, f, { dur: 0.16, decay: 0.035, ratio: 1.52, index: 1.4, amp });
  s.fm(at + 0.028, f * 1.13, { dur: 0.1, decay: 0.02, ratio: 1.52, index: 1, amp: amp * 0.45 });
};

export const ARCADE_SFX = {
  // botón de recreativa: golpe con cuerpo y un pitido mínimo
  putt: () => render(0.28, -28, (s) => {
    s.fm(0, 420, { to: 170, glide: 0.018, dur: 0.24, decay: 0.05, ratio: 1.5, index: 1.6, indexDecay: 0.012, amp: 0.8 });
    s.chip(0.004, hz(76), { dur: 0.045, amp: 0.2, cut: 2400 });
    s.hiss(0, 0.014, { amp: 0.5, cut: 0.5 });
  }),
  // banda de metal con goma: toque FM grave y corto
  wall: () => render(0.3, -25.5, (s) => {
    s.fm(0, 300, { to: 210, dur: 0.26, decay: 0.055, ratio: 1.41, index: 2.2, indexDecay: 0.02, amp: 0.8 });
    s.fm(0, 940, { dur: 0.1, decay: 0.02, ratio: 1.41, index: 1, amp: 0.2 });
    s.hiss(0, 0.02, { amp: 0.4, cut: 0.25 });
  }),
  // campana del rebote en La4: audio.js la sube por la escala (BUMPER_SCALE) en los golpes seguidos
  bumper: () => render(0.7, -21.5, (s) => {
    s.fm(0, 440, { dur: 0.68, decay: 0.2, ratio: 2, index: 1.5, indexDecay: 0.06, amp: 0.6 });
    s.fm(0, 880, { dur: 0.4, decay: 0.1, ratio: 3, index: 0.8, indexDecay: 0.03, amp: 0.3 });
  }),
  // solenoide del rebote: va aparte para que no cambie de tono con la campana
  bumperCoil: () => render(0.16, -26, (s) => {
    s.fm(0, 230, { to: 85, glide: 0.02, dur: 0.15, decay: 0.035, ratio: 0.5, index: 1, amp: 0.9 });
    s.hiss(0, 0.012, { amp: 0.7, cut: 0.45 });
    s.hiss(0.03, 0.01, { amp: 0.25, cut: 0.6, seed: 11 }); // el retén que vuelve
  }),
  // acelerador: barrido que sube a saltos de semitono, con aire detrás
  boost: () => render(0.55, -23, (s) => {
    const sweep = (mult) => (t, k) => mult * hz(45 + Math.floor(k * 30));
    s.chip(0, sweep(1), { dur: 0.5, amp: 0.3, cut: 2200, attack: 0.02, release: 0.12 });
    s.chip(0, sweep(1.006), { dur: 0.5, amp: 0.22, cut: 2200, attack: 0.02, release: 0.12 });
    s.hiss(0, 0.52, { amp: 0.3, cut: 0.15, body: 0.6, rise: true });
  }),
  // premio: la bola cae, fanfarria en do mayor y lluvia de fichas
  cup: () => render(2.3, -21.5, (s) => {
    s.fm(0, 330, { to: 140, dur: 0.2, decay: 0.05, ratio: 1.41, index: 1.5, amp: 0.6 });
    [[0.12, 67, 0.09], [0.22, 72, 0.09], [0.32, 71, 0.07], [0.4, 74, 0.09], [0.5, 79, 0.09], [0.6, 76, 0.5]].forEach(([at, m, dur]) => {
      s.chip(at, hz(m), { dur, amp: 0.26, cut: 2600, release: Math.min(0.3, dur * 0.6) });
      s.fm(at, hz(m + 12), { dur: dur + 0.25, decay: 0.12, ratio: 2, index: 1, amp: 0.16 });
    });
    for (const m of [60, 67, 72]) s.chip(0.6, hz(m), { dur: 0.55, amp: 0.1, cut: 1600, release: 0.35 });
    const r = rng(41);
    for (let i = 0; i < 13; i++) token(s, 0.72 + 1.3 * (i / 13) ** 1.25 + r() * 0.03, 1500 + r() * 900, 0.26 * (1 - i / 18));
  }),
  // partida perdida: cuatro notas que bajan y una última que se desinfla
  fall: () => render(1.05, -17, (s) => {
    [[0, 69], [0.13, 65], [0.26, 62]].forEach(([at, m]) => s.chip(at, hz(m), { dur: 0.12, amp: 0.3, cut: 1900 }));
    s.chip(0.39, (t, k) => hz(57 - 19 * k * k) * (1 + 0.012 * Math.sin(TAU * 9 * t)), { dur: 0.62, amp: 0.32, cut: 1500, release: 0.35 });
    s.fm(0.39, 220, { to: 70, glide: 0.25, dur: 0.6, decay: 0.25, ratio: 1, index: 1, amp: 0.3 });
  }),
  // portal: tono que gira hacia arriba, vuelve y deja dos destellos
  portal: () => render(0.65, -20, (s) => {
    s.chip(0, (t, k) => 260 + 620 * Math.sin(Math.PI * k) + 70 * Math.sin(TAU * 22 * t), { dur: 0.42, amp: 0.3, cut: 2000, attack: 0.015, release: 0.15 });
    s.fm(0.02, 130, { to: 260, glide: 0.15, dur: 0.45, decay: 0.2, ratio: 1.5, index: 2, amp: 0.3 });
    s.fm(0.26, hz(81), { dur: 0.35, decay: 0.09, ratio: 2, index: 1, amp: 0.25 });
    s.fm(0.34, hz(88), { dur: 0.3, decay: 0.09, ratio: 2, index: 1, amp: 0.2 });
  }),
  // cuenta atrás y avisos: pitido de chip mínimo
  tick: () => render(0.04, -37, (s) => s.chip(0, 1320, { dur: 0.035, amp: 0.3, cut: 2600, attack: 0.001, release: 0.02 })),
};

/** Semitonos sobre La4: pentatónica menor, la misma tonalidad que la música del tema. */
export const BUMPER_SCALE = [0, 3, 5, 7, 10, 12, 15, 17];
const BUMPER_WINDOW = 1.5; // s sin rebotes para volver a la primera nota

/** Racha de rebotes: `hit(segundos)` devuelve la velocidad de la campana. En lo alto alterna las dos últimas notas. */
export function createBumperRun() {
  let step = -1;
  let last = -Infinity;
  return {
    hit(now) {
      step = now - last > BUMPER_WINDOW ? 0 : step + 1;
      last = now;
      const top = BUMPER_SCALE.length - 1;
      return 2 ** (BUMPER_SCALE[step <= top ? step : top - ((step - top) % 2)] / 12);
    },
    reset() { step = -1; last = -Infinity; },
  };
}
