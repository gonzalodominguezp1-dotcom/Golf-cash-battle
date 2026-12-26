// Rivales del modo carrera: conducen como tú (raceDrive.js) siguiendo la línea central. Misma forma que un Bot (bots.js)
// para que GolfGame los pinte igual.
import { driveStep, trackDirection } from './raceDrive.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class RaceBot {
  constructor(player, course, segs, rng = Math.random) {
    Object.assign(this, { player, course, segs, rng });
    this.ball = { x: course.tee[0], z: course.tee[1], vx: 0, vz: 0, yaw: course.aimYaw };
    this.strokes = 0;
    this.done = false;
    const skill = player.skill ?? 0.7;
    this.pace = 0.68 + 0.28 * skill + (rng() - 0.5) * 0.04;
    this.react = 0.15 + rng() * 0.25 + (1 - skill) * 0.4; // lo que tarda en salir (s)
    this.wander = 0.25 + (1 - skill) * 0.7; // cuánto se aparta del centro (m)
    this.phase = rng() * Math.PI * 2;
  }

  tick(t, dt) {
    if (this.done) return null;
    if (this.react > 0) {
      this.react -= dt;
      return null;
    }
    const { ball, course: { race: { center: C, length } } } = this;
    trackDirection(this.course, ball); // deja en ball.lane por dónde va
    const n = C.length, gap = length / n, speed = Math.hypot(ball.vx, ball.vz);
    const k = ball.lane + Math.max(2, Math.round((1.1 + speed * 0.13) / gap));
    const [cx, cz] = C[k % n], [ax, az] = C[(k + 1) % n], [bx, bz] = C[(k - 1) % n];
    const l = Math.hypot(ax - bx, az - bz) || 1;
    const side = Math.sin(this.phase + ball.lane * gap * 0.16) * this.wander;
    const x = cx - ((az - bz) / l) * side, z = cz + ((ax - bx) / l) * side;
    const steer = wrap(Math.atan2(x - ball.x, -(z - ball.z)) - ball.yaw) * 2.6;
    return driveStep(this.course, this.segs, ball, { throttle: true, steer, pace: this.pace }, dt);
  }
}
