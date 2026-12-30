// Ambiente de La Plaza de Las Ventas. Nada suena sin parar: el murmullo son oleadas de unos segundos que nacen, crecen y se
// apagan, y encima caen voces, palmas y pájaros sueltos (ver synthAmbient en audio.js).
//   plaza → ganancia y paso bajo que se cierran al salir por la Puerta Grande ┐
//   aire  → pájaros, igual dentro que fuera                                    ┴→ out (volumen de ambiente)
import { AMBIENTE, AMBIENT_RATE } from './ventasSonidos.js';
import { enTallerVentas } from './ventasTaller.js';

// [sonidos, grupo, primera vez (s), espera mínima, espera extra, volumen]
const TURNOS = [
  [['murmullo1', 'murmullo2', 'murmullo3'], 'plaza', 0.8, 5.5, 3, 1.5],
  [['voz'], 'plaza', 9, 13, 16, 0.4],
  [['palmas'], 'plaza', 15, 19, 20, 0.7],
  [['vencejos'], 'aire', 6, 11, 14, 0.35],
  [['aleteo'], 'aire', 12, 17, 22, 0.5],
];
const PLAZA_HZ = [9000, 650]; // paso bajo del público: dentro y fuera de la plaza

/** Todos los sonidos, ya calculados: en el Worker o, si no hay, aquí, uno por turno. */
async function calcula() {
  try {
    return await enTallerVentas('ambiente');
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
export function createVentasAmbient(ctx, out, timers) {
  prepara(ctx);
  const plaza = ctx.createGain(), tapa = ctx.createBiquadFilter(), aire = ctx.createGain(), grupos = { plaza, aire };
  tapa.type = 'lowpass';
  tapa.Q.value = 0.5;
  tapa.frequency.value = PLAZA_HZ[0];
  plaza.connect(tapa).connect(out);
  aire.connect(out);
  let lejos = NaN;

  const suena = (names, grupo, vol) => {
    if (ctx.state !== 'running') return; // con el contexto parado se amontonarían todos al volver
    const buffer = cache[names[Math.floor(Math.random() * names.length)]];
    if (!buffer) return; // aún se está calculando: ya sonará en el turno siguiente
    const s = ctx.createBufferSource(), g = ctx.createGain(), rate = 0.93 + Math.random() * 0.14;
    g.gain.value = vol * (0.75 + Math.random() * 0.4);
    s.buffer = buffer;
    s.playbackRate.value = rate;
    let node = s.connect(g);
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.random() * 1.4 - 0.7;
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
    /** `interior`: 0 en el ruedo, 1 en la explanada. Se llama en cada fotograma y solo actúa si cambia algo. */
    place({ interior: k }) {
      if (!Number.isFinite(k) || Math.abs(k - lejos) < 0.02) return;
      lejos = k;
      plaza.gain.setTargetAtTime(1 - 0.5 * k, ctx.currentTime, 0.5);
      tapa.frequency.setTargetAtTime(PLAZA_HZ[0] * (PLAZA_HZ[1] / PLAZA_HZ[0]) ** k, ctx.currentTime, 0.5);
    },
    stop() { for (const n of [plaza, tapa, aire]) n.disconnect(); },
  };
}
