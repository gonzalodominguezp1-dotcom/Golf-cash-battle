import { BALL_R, MAX_SHOT_SPEED, WALL_HALF } from '../game/physics.js';
import { HOLE_SECONDS } from '../game/render/skins/holeProp.js';
import { fitWall } from '../game/render/skins/wallFit.js';

// Guion de «Probar efectos» (inspector de skins): qué hace la bola en cada momento, qué avisos recibe SkinFX y qué tiene
// que verse. Sin DOM ni WebGL, para probarlo con node.
// Todo en unidades de juego y sin escalar: los efectos comparan su posición con la de la cámara y miden en metros.

/** Eje del muro de prueba, en el mismo formato que los muros del hoyo (`segmentsOf`). */
export const FX_WALL = [[0, -1.35], [0, 1.35]];
const SEGS = [FX_WALL];
export const FX_CUP = [0, 0];
/** Tramo de césped, a lo largo de x. */
export const FX_GRASS = { from: -12, to: 52, width: 5 };

const HIT_X = -(WALL_HALF + BALL_R); // centro de la bola al tocar el muro
const HIT_AT = 0.9, SINK_AT = 0.9, SHOT_AT = 1, SHOT_POWER = 0.85;

/** Metros recorridos en `t` con tramos [segundos, velocidad al empezar, velocidad al acabar]; después, quieta. */
function travel(legs, t) {
  let d = 0;
  for (const [s, a, b] of legs) {
    const u = Math.min(t, s);
    if (u <= 0) break;
    d += a * u + ((b - a) * u * u) / (2 * s);
    t -= s;
  }
  return d;
}

// lento, medio y rápido: por encima de 10,5 u/s sale el rasgo mítico; la alfombra enrollada solo se ve despacio y al parar
const RUN = [[0.3, 0, 0], [0.2, 0, 1.5], [1, 1.5, 1.5], [0.5, 1.5, 6], [0.7, 6, 6], [0.5, 6, 11], [1.4, 11, 11], [0.9, 11, 0]];
const RUN_END = RUN.reduce((s, l) => s + l[0], 0);
const IN = [[HIT_AT, 7, 7]], IN_LEN = travel(IN, HIT_AT), IN_DIR = [0.87, 0.49];
const OUT = [[0.7, 3, 0]], OUT_DIR = [-0.8, 0.6];
const PUTT = [[SINK_AT, 3, 1.6]], PUTT_LEN = travel(PUTT, SINK_AT);
const SHOT = [[1.6, SHOT_POWER * MAX_SHOT_SPEED, 0]];

/**
 * Momentos, en el orden de los botones.
 *   at(t, o)   deja en `o` el sitio de la bola: x, z, drop (metros que se ha hundido) y sunk
 *   loop       segundos hasta repetir; `loopGround`, en las bolas con rastro en el suelo (tarda más en irse)
 *   events     avisos a SkinFX en su segundo; `charge(t)`: potencia 0..1 al apuntar
 *   box        [min, max] de lo que tiene que caber en el encuadre; `follow`: se mueve con la bola
 *   wide, tall hacia dónde queda la cámara, en paneles anchos y en los altos
 */
export const FX_MOMENTS = [
  {
    id: 'golpe', name: 'Golpe', loop: SHOT_AT + 2.4,
    at(t, o) { o.x = travel(SHOT, t - SHOT_AT); o.z = 0; },
    charge: (t) => (t < SHOT_AT ? Math.max(0, (t - 0.25) / (SHOT_AT - 0.25)) * SHOT_POWER : 0),
    events: [{ t: SHOT_AT, kind: 'hit', power: SHOT_POWER }],
    box: [[-0.8, 0, -0.55], [1.3, 0.6, 0.55]], wide: [0.35, 0.6, 1], tall: [-0.95, 0.75, 0.45],
  },
  {
    id: 'avance', name: 'Avance', loop: RUN_END + 0.9, loopGround: RUN_END + 2.8, follow: true,
    at(t, o) { o.x = travel(RUN, t); o.z = 0; },
    events: [],
    box: [[-2.3, 0, -0.35], [0.3, 0.45, 0.35]], wide: [0.45, 0.6, 1], tall: [0.95, 0.75, 0.4],
  },
  {
    id: 'choque', name: 'Choque', loop: HIT_AT + 2.6, wall: true,
    at(t, o) {
      const d = t < HIT_AT ? travel(IN, t) - IN_LEN : travel(OUT, t - HIT_AT), dir = t < HIT_AT ? IN_DIR : OUT_DIR;
      o.x = HIT_X + dir[0] * d;
      o.z = dir[1] * d;
    },
    events: [{ t: HIT_AT, kind: 'wall', power: 0.85 }],
    box: [[-1.1, 0, -0.85], [0.15, 0.85, 0.85]], wide: [-1, 0.65, 0.6], tall: [-0.75, 0.65, 0.95],
  },
  {
    id: 'hoyo', name: 'Hoyo', loop: SINK_AT + HOLE_SECONDS + 0.7, cup: true,
    at(t, o) {
      const after = t - SINK_AT;
      o.x = FX_CUP[0] - PUTT_LEN + travel(PUTT, t);
      o.z = FX_CUP[1];
      o.sunk = after >= 0;
      o.drop = 0.3 * Math.min(1, Math.max(0, after * 4)); // como en la partida: cae 0,3 m en un cuarto de segundo
    },
    events: [{ t: SINK_AT, kind: 'sink' }],
    // caja común y generosa: marcas de 2,3 m en el suelo y objetos de hasta 1,5 m de alto
    box: [[-1.15, 0, -0.6], [1.15, 1.5, 0.6]], wide: [0.25, 0.42, 1], tall: [0.25, 0.5, 1],
  },
];
export const fxMoment = (id) => FX_MOMENTS.find((m) => m.id === id) ?? null;
/** Botones: cada momento a pantalla completa, o los cuatro a la vez. */
export const FX_VIEWS = [...FX_MOMENTS.map(({ id, name }) => ({ id, name })), { id: 'todos', name: 'Todos' }];
export const fxViewMoments = (view) => (view === 'todos' ? FX_MOMENTS : [fxMoment(view) ?? fxMoment('avance')]);

/** Nombre del momento con lo que hace esa bola al avanzar: rastro en el suelo o estela, nunca los dos. */
export function fxCaption(moment, fx) {
  if (moment.id !== 'avance') return moment.name;
  return fx.ground ? `${moment.name} · rastro` : fx.ribbon || fx.pointTrail ? `${moment.name} · estela` : moment.name;
}

/** Celdas en píxeles CSS con el origen abajo (como `setViewport`): una entera o una rejilla de 2×2. */
export function fxCells(count, width, height, top, bottom, gap) {
  const cols = count > 1 ? 2 : 1, rows = Math.ceil(count / cols);
  const cw = width / cols, ch = Math.max(1, height - top - bottom) / rows;
  return Array.from({ length: count }, (_, i) => ({
    x: Math.round((i % cols) * cw + gap),
    y: Math.round(bottom + (rows - 1 - Math.floor(i / cols)) * ch + gap),
    w: Math.max(1, Math.round(cw - 2 * gap)),
    h: Math.max(1, Math.round(ch - 2 * gap)),
  }));
}

const unit = (v) => { const l = Math.hypot(...v); return v.map((n) => n / l); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Cámara que encaja la caja del momento en un panel: { target, dir, dist } (target relativo a la bola si `follow`). */
export function frameMoment(moment, aspect, fovDeg, margin = 0.92) {
  const [lo, hi] = moment.box, k = Math.min(1, Math.max(0, (aspect - 0.7) / 0.8));
  const dir = unit(moment.wide.map((v, i) => moment.tall[i] + (v - moment.tall[i]) * k));
  const right = unit([dir[2], 0, -dir[0]]);
  const up = [dir[1] * right[2], dir[2] * right[0] - dir[0] * right[2], -dir[1] * right[0]];
  const ty = Math.tan((fovDeg * Math.PI) / 360) * margin, tx = ty * aspect;
  let dist = 1;
  for (let i = 0; i < 8; i++) {
    const c = [0, 1, 2].map((a) => ((i >> a) & 1 ? 1 : -1) * (hi[a] - lo[a]) / 2);
    dist = Math.max(dist, dot(c, dir) + Math.max(Math.abs(dot(c, right)) / tx, Math.abs(dot(c, up)) / ty));
  }
  return { target: lo.map((v, i) => (v + hi[i]) / 2), dir, dist };
}

/**
 * Hace actuar a `fx` (SkinFX) en un momento. `V3` es la clase de vector (THREE.Vector3). `repeat: false` lo hace una vez
 * y se queda quieto (reducir movimiento) hasta `restart()`.
 */
export class FxRun {
  constructor(moment, fx, V3, { repeat = true } = {}) {
    this.moment = moment;
    this.fx = fx;
    this.repeat = repeat;
    this.loop = (fx.ground && moment.loopGround) || moment.loop;
    this.pos = new V3();
    this.at = new V3();
    this.dir = new V3();
    this.pose = { x: 0, z: 0, drop: 0, sunk: false };
    this.ctx = { pos: this.pos, speed: 0, moving: false, camera: null, cup: moment.cup ? FX_CUP : null };
    this.restart();
  }

  /** Opciones que necesita SkinFX en la escena de prueba: suelo a cero y el muro de verdad, con sus extremos. */
  static options(quality) {
    return { quality, groundAt: () => 0, wallAt: (x, z, nx, nz, out) => fitWall(SEGS, x, z, nx, nz, out) };
  }

  #place(t, out) {
    this.pose.drop = 0;
    this.pose.sunk = false;
    this.moment.at(t, this.pose);
    return out.set(this.pose.x, BALL_R - this.pose.drop, this.pose.z);
  }

  restart() {
    this.fx.reset();
    if (this.fx.pointTrail) this.fx.pointTrail.count = 0;
    this.t = 0;
    this.prev = -1;
    this.done = false;
    this.moved = 0; // metros del último paso
    this.dx = this.dz = 0;
    this.#place(0, this.pos);
  }

  #fire(ev) {
    const { fx, at, dir } = this;
    this.#place(ev.t, at);
    if (ev.kind === 'hit') fx.onHit(ev.power, at, dir.set(1, 0, 0));
    else if (ev.kind === 'wall') fx.onWall(ev.power, at, dir.set(-1, 0, 0));
    else if (ev.kind === 'sink') fx.onSink(at.set(FX_CUP[0], 0, FX_CUP[1]));
  }

  /** Avanza `dt`; `time` es el reloj del visor y `camera`, la de su panel, ya colocada. */
  step(time, dt, camera) {
    if (this.done) return;
    this.prev = this.t === 0 ? -1 : this.t;
    this.t += dt;
    if (this.t >= this.loop) {
      if (!this.repeat) { this.done = true; return; }
      this.restart();
    }
    const { x, z } = this.pos;
    this.#place(this.t, this.pos);
    this.dx = this.pos.x - x;
    this.dz = this.pos.z - z;
    this.moved = Math.hypot(this.dx, this.dz);
    this.fx.onCharge(this.moment.charge?.(this.t) ?? 0, Math.PI / 2);
    for (const ev of this.moment.events) if (this.prev < ev.t && this.t >= ev.t) this.#fire(ev);
    this.#place(this.t, this.pos);
    const c = this.ctx;
    c.speed = this.pose.sunk || dt <= 0 ? 0 : this.moved / dt;
    c.moving = c.speed > 0.5;
    c.camera = camera;
    this.fx.update(time, dt, c);
  }
}
