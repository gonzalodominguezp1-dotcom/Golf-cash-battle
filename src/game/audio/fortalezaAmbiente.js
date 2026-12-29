// Ambiente de La Fortaleza de los Espectros. Nada suena sin parar: olas, ráfagas, cadenas, gotas y voces son sonidos
// sueltos que nacen, crecen y se apagan (un fondo de ruido continuo cansa: ver synthAmbient en audio.js).
//   fuera  → ganancia y paso bajo que se cierran a cubierto ┐
//   dentro → gotas y rendijas, con eco; se abre a cubierto   ├→ out (volumen de ambiente)
//   agua   → la de la mazmorra, al lado, con eco            ┘
import { AMBIENTE, AMBIENT_RATE } from './fortalezaSonidos.js';
import { enTaller } from './fortalezaTaller.js';

// [sonidos, grupo, primera vez (s), espera mínima, espera extra, volumen]
const TURNOS = [
  [['ola1', 'ola2', 'ola3'], 'fuera', 1, 5.5, 4, 1.3],
  [['rafaga'], 'fuera', 4, 11, 10, 0.85],
  [['cadenas'], 'lejos', 9, 17, 18, 0.35],
  [['coro'], 'lejos', 24, 48, 40, 0.5],
  [['gota'], 'dentro', 2, 1.9, 3.8, 0.55],
  [['rendija'], 'dentro', 6, 12, 11, 0.55],
  [['chapoteo'], 'agua', 1.5, 2.6, 2.4, 0.8],
];
const FUERA_HZ = [11000, 420]; // paso bajo del exterior: al aire libre y a cubierto

/** Todos los sonidos del ambiente, ya calculados: en el Worker o, si no hay, aquí, uno por turno. */
async function calcula() {
  try {
    return await enTaller('ambiente');
  } catch {
    const out = {};
    for (const [name, make] of Object.entries(AMBIENTE)) {
      out[name] = make();
      await new Promise((r) => { setTimeout(r, 0); });
    }
    return out;
  }
}
const cache = {}; // sonido -> AudioBuffer (unos 3 MB en total); solo se calcula la primera vez
let preparando = null;
const prepara = (ctx) => (preparando ??= calcula().then((all) => {
  for (const [name, d] of Object.entries(all)) {
    cache[name] = ctx.createBuffer(1, d.length, AMBIENT_RATE);
    cache[name].copyToChannel(d, 0);
  }
}).catch(() => { preparando = null; }));

/** Lo monta sobre `out`. `timers` es la lista que audio.js cancela al parar. Devuelve { place, stop }. */
export function createFortalezaAmbient(ctx, out, timers) {
  prepara(ctx);
  const gain = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const fuera = gain(1), tapa = ctx.createBiquadFilter(), dentro = gain(0), agua = gain(0), lejos = gain(1);
  tapa.type = 'lowpass';
  tapa.Q.value = 0.5;
  tapa.frequency.value = FUERA_HZ[0];
  fuera.connect(tapa).connect(out);
  // eco de bóveda: un retardo que se repite cada vez más apagado
  const eco = ctx.createDelay(0.5), vuelta = gain(0.42), sordo = ctx.createBiquadFilter(), ecoLejos = gain(0);
  eco.delayTime.value = 0.23;
  sordo.type = 'lowpass';
  sordo.frequency.value = 1700;
  eco.connect(sordo).connect(vuelta).connect(eco);
  sordo.connect(out);
  for (const g of [dentro, agua, lejos]) g.connect(out);
  dentro.connect(eco);
  agua.connect(eco);
  lejos.connect(ecoLejos).connect(eco);
  const grupos = { fuera, dentro, agua, lejos };
  let interior = NaN, charco = NaN; // hasta la primera posición, exterior

  const suena = (names, grupo, vol) => {
    if (ctx.state !== 'running') return; // con el contexto parado se amontonarían todos al volver
    if ((grupo === 'dentro' && !(interior > 0.25)) || (grupo === 'agua' && !(charco > 0.25))) return;
    const buffer = cache[names[Math.floor(Math.random() * names.length)]];
    if (!buffer) return; // aún se está calculando: ya sonará en el turno siguiente
    const s = ctx.createBufferSource(), g = gain(vol * (0.75 + Math.random() * 0.4));
    s.buffer = buffer;
    const rate = 0.9 + Math.random() * 0.2;
    s.playbackRate.value = rate;
    let node = s.connect(g);
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.random() * 1.2 - 0.6;
      node = node.connect(p);
    }
    node.connect(grupos[grupo]);
    s.start(ctx.currentTime);
    s.stop(ctx.currentTime + buffer.duration / rate + 0.05);
  };
  for (const [names, grupo, first, min, extra, vol] of TURNOS) {
    const loop = () => {
      suena(names, grupo, vol);
      timers.push(setTimeout(loop, (min + Math.random() * extra) * 1000));
    };
    timers.push(setTimeout(loop, first * 1000));
  }

  return {
    /** Cambia la mezcla según lo a cubierto que esté la bola; se llama en cada fotograma y solo actúa si cambia algo. */
    place({ interior: k, agua: w }) {
      if (Math.abs(k - interior) < 0.02 && Math.abs(w - charco) < 0.02) return;
      const t = ctx.currentTime, set = (p, v) => p.setTargetAtTime(v, t, 0.5);
      interior = k;
      charco = w;
      set(fuera.gain, 1 - 0.45 * k);
      set(tapa.frequency, FUERA_HZ[0] * (FUERA_HZ[1] / FUERA_HZ[0]) ** k);
      set(dentro.gain, k);
      set(agua.gain, w);
      set(ecoLejos.gain, 0.7 * k);
    },
    stop() {
      for (const n of [fuera, tapa, dentro, agua, lejos, ecoLejos, eco, sordo, vuelta]) n.disconnect();
    },
  };
}
