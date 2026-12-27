import * as THREE from 'three';
import { BALL_R } from '../../physics.js';
import { FX_GLSL } from './mythicGlsl.js';

// Capa envolvente (Horizonte, Ánima y Marea): un plano que mira a la cámara, centrado en la bola y estirado hacia atrás.
// El interior de la silueta queda vacío, así que nunca tapa la bola. Una llamada de dibujo.

const VERT = `
uniform vec3 uDir;
varying vec2 vP;
varying float vLen;
void main() {
  // sentido del avance visto en pantalla; si la bola se aleja de la cámara se acorta solo
  vec2 d = (viewMatrix * vec4(uDir, 0.0)).xy;
  float l = length(d);
  vLen = l;
  vec2 back = l > 0.02 ? -d / l : vec2(1.0, 0.0);
  vP = vec2(mix(-4.4, 8.0, uv.x), mix(-3.4, 3.4, uv.y)); // en radios de bola: x hacia atrás
  float R = ${BALL_R.toFixed(3)} * length(modelMatrix[0].xyz);
  vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mv.xy += (back * vP.x + vec2(-back.y, back.x) * vP.y) * R;
  gl_Position = projectionMatrix * mv;
  // un poco hacia la cámara para que el césped no corte el borde de abajo
  vec4 nearer = projectionMatrix * vec4(mv.xy, mv.z + R, 1.0);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}`;

const HEAD = `
uniform float uTime;
uniform float uOn;     // 0..1 encendida
uniform float uMythic; // 0..1 tramo mítico
uniform float uImpact;
varying vec2 vP;
varying float vLen;
${FX_GLSL}`;

/** Cuerpo de main() por bola; escribe gl_FragColor. */
export const ENVELOPE_LOOKS = {
  event_horizon: `
  float r = length(vP);
  float st = uOn * vLen;
  // gota: por detrás el espacio se comprime, así que el anillo se alarga
  float bx = max(vP.x, 0.0);
  vec2 q = vec2(vP.x > 0.0 ? vP.x / (1.0 + st * (0.9 + uMythic * 1.5)) : vP.x, vP.y * (1.0 + st * bx * 0.16));
  float rr = length(q);
  float ang = atan(q.y, q.x);
  #ifdef FULL
    float n = vn(vec2(ang * 2.2 + 9.0, rr * 3.0 - uTime * 4.0)) * 0.6 + vn(vec2(ang * 5.0, rr * 7.0 - uTime * 7.0)) * 0.4;
  #else
    float n = vn(vec2(ang * 2.5 + 9.0, rr * 3.5 - uTime * 4.0));
  #endif
  float x = (rr - 1.02) / (0.62 + 0.5 * st * smoothstep(0.0, 2.0, bx));
  float band = smoothstep(-0.06, 0.05, x) * (1.0 - smoothstep(0.35 + 0.6 * n, 1.05, x));
  float outside = smoothstep(0.98, 1.06, r); // la bola queda siempre limpia
  float hot = exp(-sq((x - 0.1) / 0.13));
  float on = uOn * outside;
  vec3 glow = (fireRamp(x) * band * (0.35 + 0.75 * n) + sc(1.0, 0.93, 0.82) * hot * 0.75) * on * (1.0 + uImpact * 0.4);
  float a = band * 0.6 * on;
  #ifdef FULL
    vec2 j = mat2(0.843, 0.537, -0.537, 0.843) * vP;
    float jet = exp(-abs(j.y) * (7.0 + abs(j.x) * 2.5)) * fall(1.1, 4.0, abs(j.x)) * uMythic * outside;
    glow += (sc(0.62, 0.42, 1.0) * jet + sc(1.0, 0.95, 1.0) * jet * jet) * 1.1;
    a = max(a, jet * 0.35);
  #endif
  if (a + glow.r + glow.b < 0.004) discard;
  gl_FragColor = compose(sc(0.16, 0.05, 0.32), a, glow);`,
};

export class EnvelopeShell {
  /** `full`: versión de Alta (más ruido y rasgo mítico). */
  constructor(scene, { look, full = false }) {
    this.on = 0;
    this.myth = 0;
    this.geo = new THREE.PlaneGeometry(1, 1);
    this.mat = new THREE.ShaderMaterial({
      defines: full ? { FULL: 1 } : {},
      uniforms: { uDir: { value: new THREE.Vector3(1, 0, 0) }, uTime: { value: 0 }, uOn: { value: 0 }, uMythic: { value: 0 }, uImpact: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: `${HEAD}\nvoid main() {${look}\n}`,
      transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide,
    });
    this.obj = new THREE.Mesh(this.geo, this.mat);
    this.obj.frustumCulled = false;
    this.obj.visible = false;
    this.obj.renderOrder = 3;
    scene.add(this.obj);
  }

  /** `on` y `mythic` 0..1 (fxRules.speedTier); se suavizan para que no parpadee al cruzar un tramo. */
  update(t, dt, pos, dir, on, mythic, impact, still) {
    const k = 1 - Math.exp(-dt * 10);
    this.on += (on - this.on) * k;
    this.myth += ((still ? 0 : mythic) - this.myth) * k;
    this.obj.visible = this.on > 0.01;
    if (!this.obj.visible) return;
    const u = this.mat.uniforms;
    this.obj.position.copy(pos);
    u.uDir.value.copy(dir);
    u.uTime.value = still ? 0 : t;
    u.uOn.value = this.on;
    u.uMythic.value = this.myth;
    u.uImpact.value = still ? 0 : impact;
  }

  clear() {
    this.on = this.myth = 0;
    this.obj.visible = false;
  }

  dispose() {
    this.obj.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}
