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

const BALL_R = 0.42; // la bola, bien grande: se tiene que ver desde la vista general (y en un móvil)
const TRAIL = 14; // fantasmas de la estela
const TRAIL_STEP = 0.05; // s entre fantasma y fantasma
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
/** Mancha de luz radial (blanco → transparente) para el halo y la estela. */
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,236,170,.55)');
  grad.addColorStop(1, 'rgba(255,214,120,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const easeOutBack = (x) => { const t = clamp01(x) - 1; return 1 + 2.4 * t * t * t + 1.4 * t * t; };

/**
 * Duración de cada fase (s). Con movimiento reducido todo es más corto y la cámara no orbita. `fixed` (partidas): dura lo
 * mismo para todos, alargando el final, y así nadie empieza a tirar antes.
 */
export function cineTimes(reduced, fixed = false) {
  const spin = reduced ? 1.4 : SPIN_SECONDS;
  const rest = reduced ? 0.4 : 0.8; // la bola quieta en su bolsillo
  const morph = reduced ? 0.6 : 1.0; // la bola se apaga y el bolsillo se vuelve hoyo
  let hold = reduced ? 0.4 : 1.0; // la cámara se queda en el hoyo recién nacido
  if (reduced && fixed) hold = cineTimes(false).total - spin - rest - morph;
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
export function createRouletteCine({ scene, container, view, cup, number, text, reduced = false, fixed = false, rand = Math.random }) {
  const T = cineTimes(reduced, fixed);
  const plan = spinPlan(number, { rand, seconds: T.spin });
  const [cx, cz] = cup;
  const pocketAngle = Math.atan2(cx, cz); // el hoyo está en el centro de su bolsillo

  // la bola de la ruleta
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(BALL_R, 24, 16),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18, metalness: 0.05, emissive: 0xfff0d0, emissiveIntensity: 0.55 }),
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
  const glowTex = glowTexture();
  const additive = (opacity) => new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });
  // halo que sigue a la bola, estela de fantasmas, sombra en el paño y aviso del bolsillo (aro que late al caer + onda al aterrizar)
  const halo = new THREE.Sprite(additive(0.9));
  halo.scale.setScalar(BALL_R * 7);
  const trail = Array.from({ length: TRAIL }, () => new THREE.Sprite(additive(0)));
  const blob = new THREE.Mesh(new THREE.CircleGeometry(BALL_R * 1.3, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2;
  blob.renderOrder = 4;
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const mark = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.86, 40), ringMat);
  mark.rotation.x = -Math.PI / 2;
  mark.position.set(cx, 0.03, cz);
  mark.renderOrder = 6;
  const waveMat = ringMat.clone();
  const wave = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 48), waveMat);
  wave.rotation.x = -Math.PI / 2;
  wave.position.set(cx, 0.032, cz);
  wave.renderOrder = 6;
  wave.visible = false;
  const fx = new THREE.Group();
  fx.add(halo, ...trail, blob, mark, wave);
  scene.add(ball, cover, fx);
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

  const posAt = (st, out) => {
    const k = clamp01((st.radius - POCKET_R) / (TRACK_R - POCKET_R)); // 1 en la pista, 0 en el bolsillo
    const r = R_CUP + k * (TRACK_WORLD_R - R_CUP);
    const [x, z] = polar(r, st.rel);
    return out.set(x, BALL_R + 0.02 + 0.16 * k, z);
  };
  const ballAt = (st, tt) => {
    posAt(st, ball.position);
    ball.rotation.x = st.rel * 6;
    ball.rotation.z = st.rel * 4;
    halo.position.copy(ball.position);
    blob.position.set(ball.position.x, 0.025, ball.position.z);
    // estela: la bola unos instantes antes (se apaga al aterrizar); cuanto más rápido va, más larga se ve
    const live = tt < T.spin ? 1 : clamp01(1 - (tt - T.spin) / 0.3);
    trail.forEach((sp, i) => {
      const past = spinState(plan, Math.max(0, Math.min(tt, T.spin) - (i + 1) * TRAIL_STEP));
      posAt(past, sp.position);
      const f = 1 - (i + 1) / (TRAIL + 1);
      sp.scale.setScalar(BALL_R * (2.2 + 2.6 * f));
      sp.material.opacity = 0.5 * f * live * clamp01(tt / 0.4);
    });
    // aviso del bolsillo: desde que la bola empieza a bajar de la pista, un aro de oro que late sobre su sitio
    const drop = clamp01((st.progress - 0.6) / 0.25);
    ringMat.opacity = tt >= T.spin ? Math.max(0, 0.9 * (1 - (tt - T.spin) / 0.9)) : 0.85 * drop;
    mark.scale.setScalar(1 + 0.14 * Math.sin(tt * 9) + (1 - drop) * 0.6);
    mark.visible = ringMat.opacity > 0.01;
    // onda al aterrizar
    const w = (tt - T.spin) / 0.8;
    wave.visible = w > 0 && w < 1;
    if (wave.visible) {
      wave.scale.setScalar(0.8 + 3.6 * easeInOut(w));
      waveMat.opacity = 0.95 * (1 - w);
    }
    halo.material.opacity = 0.55 + 0.3 * Math.sin(tt * 10);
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
      ballAt(st, t);
      const tRest = t - T.spin;
      if (tRest > 0) {
        // fase 2: la bola quieta en su bolsillo; fase 3: se apaga mientras el bolsillo se vuelve hoyo
        const m = clamp01((tRest - T.rest) / T.morph);
        const bs = Math.max(0.001, 1 - easeInOut(m * 1.6));
        ball.scale.setScalar(bs);
        halo.scale.setScalar(BALL_R * 7 * bs);
        blob.visible = m < 0.6;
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
      scene.remove(ball, cover, fx);
      for (const sp of [halo, ...trail]) sp.material.dispose();
      blob.geometry.dispose();
      blob.material.dispose();
      mark.geometry.dispose();
      wave.geometry.dispose();
      ringMat.dispose();
      waveMat.dispose();
      glowTex.dispose();
      ball.geometry.dispose();
      ball.material.dispose();
      cover.geometry.dispose();
      cover.material.dispose();
      cap.remove();
    },
  };
  placeCamera();
  ballAt(spinState(plan, 0), 0);
  return api;
}
