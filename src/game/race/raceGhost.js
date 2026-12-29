// Bola de un amigo en la carrera en sala. Llegan muestras de su posición ({ t, x, z }, t = pasos desde su salida) en
// grupos (LiveRoom.sendDrive) y aquí se reproducen con un pequeño retraso, para que se mueva seguida aunque la red vaya a
// tirones. Va siempre por el mismo momento de la carrera que tú, como mucho. Misma forma que un Bot.

/** Pasos entre dos muestras (12 por segundo). */
export const SAMPLE_TICKS = 10;
/**
 * Muestras por mensaje: 2 mensajes por segundo y jugador. Realtime cuenta cada envío y cada entrega (el plan gratuito da
 * 100 por segundo, de media en un minuto): con 8 jugadores son 128 durante los ~35 s de carrera.
 */
export const SAMPLE_BATCH = 6;
const DELAY = 80; // pasos que se guardan antes de moverse: un mensaje entero y algo de margen
const MAX_TICK = 120 * 60 * 10;
const MAX_COORD = 500;

/** Añade a `list` las muestras que llegan de la red: [[t, x, z], …] con t entero y creciente. Lo inválido se descarta. */
export function mergeSamples(list, incoming) {
  if (!Array.isArray(incoming) || incoming.length > SAMPLE_BATCH * 4) return false;
  let added = false;
  for (const s of incoming) {
    if (!Array.isArray(s)) return added;
    const [t, x, z] = s;
    if (!Number.isInteger(t) || t < 0 || t > MAX_TICK) return added;
    if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > MAX_COORD || Math.abs(z) > MAX_COORD) return added;
    if (list.length && t <= list[list.length - 1].t) continue;
    list.push({ t, x, z });
    added = true;
  }
  return added;
}

export class RaceGhost {
  constructor(player, course, segs, feed) {
    Object.assign(this, { player, course, segs, feed });
    this.remote = true;
    this.ball = { x: course.tee[0], z: course.tee[1], vx: 0, vz: 0, yaw: course.aimYaw };
    this.strokes = 0;
    this.done = false;
    this.clock = 0; // pasos de tu carrera
    this.at = 0; // por dónde va la reproducción
    this.i = 0;
    this.playing = false;
  }

  tick(_t, dt) {
    if (this.done) return null;
    this.clock++;
    const { ball, feed: { samples: s } } = this;
    if (!s?.length) return null;
    const last = s[s.length - 1].t;
    if (!this.playing) {
      if (last - this.at < DELAY && !this.feed.ended) return null;
      this.playing = true;
    }
    // si se ha quedado atrás (un corte de red), recupera un poco más rápido
    const behind = Math.min(this.clock, last) - this.at;
    this.at = Math.min(this.at + (behind > DELAY * 2 ? 1.25 : 1), last, this.clock);
    while (this.i < s.length - 2 && s[this.i + 1].t < this.at) this.i++;
    const a = s[this.i], b = s[this.i + 1] ?? a;
    const f = b.t > a.t ? Math.min(1, Math.max(0, (this.at - a.t) / (b.t - a.t))) : 1;
    const x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
    ball.vx = (x - ball.x) / dt;
    ball.vz = (z - ball.z) / dt;
    ball.x = x;
    ball.z = z;
    if (Math.hypot(ball.vx, ball.vz) > 0.5) ball.yaw = Math.atan2(ball.vx, -ball.vz);
    if (this.at >= last) { // sin más datos: espera parada a tener otra vez margen
      this.playing = false;
      if (!this.feed.ended) ball.vx = ball.vz = 0;
    }
    return { sunk: false, hit: 0, bumper: -1, portal: -1 };
  }
}
