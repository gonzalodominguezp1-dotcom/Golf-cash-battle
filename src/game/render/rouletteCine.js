// Secuencia de entrada de La Ruleta, dentro del propio juego: la cámara sobrevuela la rueda, una bola da vueltas por la
// pista, cae en el bolsillo del número que ha salido y ese bolsillo se transforma en el hoyo (aro de oro y bandera).
// Mientras dura no se puede jugar (GolfGame no deja interactuar mientras `cine` existe). Al acabar, GolfGame lleva la
// cámara a la salida con el movimiento de siempre y enseña la bola del jugador.
//
// Lo del giro (ángulos, caída y rebotes) sale de roulette/rouletteSpin.js, ya probado: la bola termina exactamente en el
// centro del bolsillo del ganador. Aquí solo se dibuja (three.js) y se mueve la cámara. Todo por tiempo, sin azar visual
// en la cámara; `rand` solo varía las vueltas y el arranque (como en el giro de la pantalla).
import * as THREE from 'three';
import { CUP_R } from '../physics.js';
import { POCKET_R, SPIN_SECONDS, TRACK_R, spinPlan, spinState } from '../roulette/rouletteSpin.js';
import { R_CUP, polar } from '../roulette/rouletteCourse.js';

const BALL_R = 0.21;
const TRACK_WORLD_R = 12.3; // radio de la pista de la bola (m): justo fuera del anillo de bolsillos
const FELT = 0x2d8a4b; // el paño que tapa el hoyo hasta que se transforma

/** Radio de la rueda con su borde (m): lo que la vista general debe abarcar en horizontal. */
const WHEEL_VIEW_R = 14.2;

/**
 * Distancia (m) a la que la cámara ve la rueda entera. En vertical (móvil, aspecto < 1) el campo de visión horizontal
 * es estrecho y la rueda no cabe a la distancia de siempre: se aleja lo justo. `fov` = vertical, en grados.
 */
export function wideDistance(aspect, fov, base = 25.8) {
  const tanV = Math.tan((Math.max(20, fov || 55) * Math.PI) / 360);
  const tanH = tanV * Math.max(0.2, aspect || 1.6);
  return Math.max(base, WHEEL_VIEW_R / tanH);
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const easeInOut = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const easeOutBack = (x) => { const t = clamp01(x) - 1; return 1 + 2.4 * t * t * t + 1.4 * t * t; };

/** Duración de cada fase (s). Con movimiento reducido todo es más corto y la cámara no orbita. */
export function cineTimes(reduced) {
  const spin = reduced ? 1.4 : SPIN_SECONDS;
  const rest = reduced ? 0.4 : 0.8; // la bola quieta en su bolsillo
  const morph = reduced ? 0.6 : 1.0; // la bola se apaga y el bolsillo se vuelve hoyo
  const hold = reduced ? 0.4 : 1.0; // la cámara se queda en el hoyo recién nacido
  return { spin, rest, morph, hold, total: spin + rest + morph + hold };
}

/**
 * @param {object} o
 * @param {THREE.Scene} o.scene
 * @param {HTMLElement} o.container  la caja del juego (el rótulo se pone dentro)
 * @param {{cupShow:(k:number)=>void}} o.view  la pista dibujada (course.js): oculta/enseña el aro y la bandera del hoyo
 * @param {number[]} o.cup  [x, z] del hoyo
 * @param {number} o.number  número que ha salido
 * @param {{falls:string, spinning:string, line:string, color:string}} o.text  textos ya traducidos
 * @param {boolean} [o.reduced]
 * @param {() => number} [o.rand]
 */
export function createRouletteCine({ scene, container, view, cup, number, text, reduced = false, rand = Math.random }) {
  const T = cineTimes(reduced);
  const plan = spinPlan(number, { rand, seconds: T.spin });
  const [cx, cz] = cup;
  const pocketAngle = Math.atan2(cx, cz); // el hoyo está en el centro de su bolsillo

  // la bola de la ruleta
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(BALL_R, 24, 16),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18, metalness: 0.05, emissive: 0x302820 }),
  );
  ball.castShadow = true;
  // paño que tapa el hoyo del motor mientras no es hoyo
  const cover = new THREE.Mesh(
    new THREE.CircleGeometry(CUP_R + 0.08, 28),
    new THREE.MeshStandardMaterial({ color: FELT, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
  );
  cover.rotation.x = -Math.PI / 2;
  cover.position.set(cx, 0.014, cz);
  cover.renderOrder = 5;
  scene.add(ball, cover);
  view.cupShow(0);

  // rótulo dentro del juego (estilos en línea: este módulo no importa CSS)
  const cap = document.createElement('div');
  cap.setAttribute('role', 'status');
  cap.setAttribute('aria-live', 'polite');
  Object.assign(cap.style, {
    position: 'absolute', left: '50%', top: '14%', transform: 'translateX(-50%)', zIndex: '5', pointerEvents: 'none',
    textAlign: 'center', font: '700 18px/1.2 system-ui, sans-serif', letterSpacing: '.14em', textTransform: 'uppercase',
    color: '#f3d98b', textShadow: '0 2px 12px rgba(0,0,0,.8)', transition: 'opacity .35s',
  });
  const small = document.createElement('div');
  const big = document.createElement('div');
  Object.assign(big.style, { font: '800 64px/1.05 Georgia, serif', letterSpacing: '0', margin: '6px 0', opacity: '0', transition: 'opacity .4s, transform .4s', transform: 'scale(.6)' });
  const line = document.createElement('div');
  Object.assign(line.style, { font: '600 15px/1.35 system-ui, sans-serif', letterSpacing: '.02em', textTransform: 'none', color: '#fff6dc', opacity: '0', transition: 'opacity .4s', maxWidth: '34ch' });
  cap.append(small, big, line);
  container.appendChild(cap);
  small.textContent = text.spinning;
  big.textContent = String(number);
  big.style.color = text.color;
  line.textContent = text.line;

  let t = 0;
  let shown = false;
  let disposed = false;
  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const viewport = { aspect: 1.6, fov: 55 };

  const ballAt = (st) => {
    const k = clamp01((st.radius - POCKET_R) / (TRACK_R - POCKET_R)); // 1 en la pista, 0 en el bolsillo
    const r = R_CUP + k * (TRACK_WORLD_R - R_CUP);
    const [x, z] = polar(r, st.rel);
    ball.position.set(x, BALL_R + 0.02 + 0.16 * k, z);
    ball.rotation.x = st.rel * 6;
    ball.rotation.z = st.rel * 4;
  };

  function placeCamera() {
    const kSpin = clamp01(t / T.spin);
    // vuelo general: órbita lenta a 15 m por encima del paño (con el techo oculto) y, al final del giro, bajada al hoyo
    const orbit = reduced ? 0.5 : 0.35 + 0.11 * Math.min(t, T.spin);
    // en un móvil en vertical la vista general se aleja para que quepa la rueda entera, y la bajada al hoyo llega más tarde
    const dFit = wideDistance(viewport.aspect, viewport.fov);
    const narrow = clamp01((dFit - 25.8) / 20);
    const wide = { pos: new THREE.Vector3(Math.sin(orbit) * 21, 15, -Math.cos(orbit) * 21).multiplyScalar(dFit / 25.8), look: new THREE.Vector3(0, 0, 0) };
    const push = easeInOut((t - T.spin * (0.6 + 0.2 * narrow)) / (T.spin * (0.4 - 0.2 * narrow) + T.rest * 0.5));
    const dist = (5.6 + 2.4 * narrow) - 1.2 * easeInOut((t - T.spin) / (T.rest + T.morph + T.hold));
    const [px, pz] = polar(R_CUP + dist, pocketAngle - 0.32);
    const close = { pos: new THREE.Vector3(px, 3.2 + 1.6 * narrow, pz), look: new THREE.Vector3(cx, 0.15, cz) };
    cam.pos.copy(wide.pos).lerp(close.pos, push);
    cam.look.copy(wide.look).lerp(close.look, push);
    return kSpin;
  }

  const api = {
    get done() { return t >= T.total; },
    get time() { return t; },
    times: T,
    /** Cámara del instante actual (objetos reutilizados: no se guardan). */
    camera: () => cam,
    /** Aspecto (ancho/alto) y fov vertical de la cámara del juego: la vista general se adapta a la pantalla. */
    setView(aspect, fov) { viewport.aspect = aspect; viewport.fov = fov; },
    update(dt) {
      if (disposed) return;
      t = Math.min(T.total, t + dt);
      const st = spinState(plan, Math.min(t, T.spin));
      ballAt(st);
      const tRest = t - T.spin;
      if (tRest > 0) {
        // fase 2: la bola quieta en su bolsillo; fase 3: se apaga mientras el bolsillo se vuelve hoyo
        const m = clamp01((tRest - T.rest) / T.morph);
        ball.scale.setScalar(Math.max(0.001, 1 - easeInOut(m * 1.6)));
        cover.visible = m < 0.12;
        const k = m > 0 ? easeOutBack(m) : 0;
        view.cupShow(k);
        if (!shown) {
          shown = true;
          small.textContent = text.falls;
          big.style.opacity = '1';
          big.style.transform = 'scale(1)';
          line.style.opacity = '1';
        }
      }
      placeCamera();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      view.cupShow(1);
      scene.remove(ball, cover);
      ball.geometry.dispose();
      ball.material.dispose();
      cover.geometry.dispose();
      cover.material.dispose();
      cap.remove();
    },
  };
  placeCamera();
  ballAt(spinState(plan, 0));
  return api;
}
