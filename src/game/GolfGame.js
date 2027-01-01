import * as THREE from 'three';
import { BALL_R, CUP_R, DT, MAX_SHOT_SPEED, inPit, inSand, isMoving, onBoost, onIce, quantizeShot, segmentsOf, shotVelocity, spinnerSegment, step, tubeTable } from './physics.js';
import { Bot } from './bots.js';
import { RaceBot } from './race/raceBots.js';
import { COAST, driveStep } from './race/raceDrive.js';
import { RaceGhost, SAMPLE_TICKS } from './race/raceGhost.js';
import { createKeys, isDriveKey } from './race/raceKeys.js';
import { createLapTracker, estimateRaceTime, raceOrder } from './race/raceRules.js';
import { grabWheel, turnWheel, wheelSteer } from './race/raceWheel.js';
import { RemoteBall } from './remoteBall.js';
import { THEMES, themeOf } from './themes.js';
import { buildEnvironment, courseBounds } from './render/environment.js';
import { buildCourse, loadFlagTextures } from './render/course.js';
import { preloadCourseModel, waitCourseModel } from './render/courseModel.js';
import { modelFarOf, modelSpecOf } from './render/courseModelRules.js';
import { createMinimap } from './render/minimap.js';
import { createCyberFx } from './render/cyberpunkFx.js';
import { ballPose, groundHeight, surfaceHeight } from './render/terrain.js';
import { fitWall } from './render/skins/wallFit.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SoftAoPass } from './render/aoPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { guardBloom } from './render/finite.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { getQuality, quality } from './render/quality.js';
import { inputFactors, settings } from '../settings/settings.js';
import { ResolutionGovernor } from './render/resolutionGovernor.js';
import { AimDots, Particles, Shockwaves } from './render/effects.js';
import { labelTexture, softDotTexture } from './render/textures.js';
import { textureReady } from './render/textureLoad.js';
import { attachSkinDecor, createSkinMaterial } from './render/ballSkins.js';
import { SkinFX } from './render/skins/skinFx.js';
import { SKINS } from '../progress/skins.js';
import { ghostHandleFor, prepareGhostHandles } from './rivalSkins.js';
import { HOLE_TIME_LIMIT, maxStrokesOf } from '../config.js';
import { PERF, perf } from './perfProbe.js';
import { INTRO_SKIP } from './loadingFlags.js';
import { introSkipAction } from './introSkip.js';
import { t } from '../screens/texts/index.js';
import '../screens/texts/common.js';
import { beginTouch, blockPageGestures, hasFinePointer, pinchMove, releaseTouches, resetInput, shouldRequestPointerLock, touchGone, touchUp } from './pointerRules.js';
import { createHoleTimer } from './holeTimer.js';
import { aimPower, approachZoom, cameraNear, clampZoom, dragPower, touchAimPhase, touchReleaseShoots, wheelZoom } from './gestureRules.js';
import { chunk, collectTextures, keyOf, runSteps, withCap, yieldToMain } from './warmupRules.js';
import { collectSceneResources, disposeSceneResources } from './render/sceneDisposal.js';
import { reducedMotion } from './render/skins/fxRules.js';
import { recoverEnvironment } from './render/contextRecovery.js';
import { cineTimes, createRouletteCine } from './render/rouletteCine.js';
import { setWindField } from './render/assets/wind.js';
import { createVentasSound } from './audio/ventasObstaculos.js';
import { createFortalezaSound } from './audio/fortalezaObstaculos.js';
import { createTumbaSound } from './audio/tumbaObstaculos.js';
import { isCobra } from './render/assets/portalCobra.js';
import { swallowPose } from './render/assets/arenasMovedizas.js';
import { createMonitor } from './audio/operacionMonitor.js';
import { crowdCheer, setAmbient, setAmbientPlace, setCharge, setMusicTension, setRolling, setSfxSet, sfx, stopAmbient, stopRolling, unlockAudio } from './audio.js';

// Interruptor de rollback: false devuelve la carga anterior (compileAsync sin esperar y bucle directo).
export const WARM_GPU = true;
const WARM_CAP_MS = 6000;
const INTRO_SECONDS = 2.2;
const INTRO_SHOW = 0.5; // parte de la entrada que se lleva la presentación propia del modelo (course.model.intro), si la trae
const CINE_TICKS = Math.round(cineTimes(false).total / DT); // en vivo, los bots esperan a que caiga la bola de La Ruleta
const FOLLOW_DIST = 3.2;
const FOLLOW_HEIGHT = 1.45;
const LOOK_AHEAD = 2.2;
// modo carrera: cámara pegada a la bola, que gira con ella (rate: por segundo, más alto = más pegada)
const RACE_CAM = { dist: 2, height: 0.95, ahead: 2.4, turnRate: 6.5, followRate: 24 };
const SLOWMO = 0.35; // cámara lenta cuando la bola va a entrar
const BALL_TOUCH_PX = 56; // radio mínimo en pantalla para coger la bola con el dedo

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const forwardOf = (yaw) => new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw));
const lerpAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
// zona de ráfagas del viento compartido para un hoyo (la misma cuenta que buildEnvironment)
const windFieldOf = (b) => ({ x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, radius: Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 40 });
// lo que el tema cambia en el material de la bola (estudio claro u oscuro y su tinte; ver skinMaterial.js)
const ballLook = (theme) => {
  const dark = !!theme && !!(theme.dark || theme.neon || theme.lava || (theme.sunIntensity !== undefined && theme.sunIntensity < 2));
  return `${dark}|${String(theme?.rim ?? '')}`;
};
// trabajo que no debe sumarse a la tarea del intercambio de escenas
const whenIdle = (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 500 }) : setTimeout(fn, 0));

/**
 * Hoyo en 3D con cámara en tercera persona detrás de la bola.
 * Controles táctiles: deslizar en cualquier parte mueve la cámara (y con ella
 * hacia dónde apuntas) y pellizcar con dos dedos hace zoom; solo arrastrando
 * desde la bola se carga el tiro: a los lados afina la dirección, hacia abajo
 * la potencia; suelta para golpear (toque corto o volver a la bola no tira).
 *
 * Contador: cuando el primero emboca (tú, un rival o, en torneos, el mejor
 * tiempo del hoyo que manda el servidor) quedan HOLE_TIME_LIMIT segundos.
 */
export class GolfGame {
  #onContextMenu = null;
  #onPointerDown = null;
  #skipClick = false;
  #onPointerMove = null;
  #onPointerUp = null;
  #onPointerCancel = null;
  #onWheel = null;
  #onKeyDown = null;
  #onKeyUp = null;
  #onPointerLockChange = null;
  #onPointerLockError = null;
  #onClickCanvas = null;
  #onBlur = null;
  #onVisibility = null;
  #onPageHide = null;
  #onLostCapture = null;
  #onAnyPointerDown = null;
  #lastPointerType = '';
  /** Dedos que tocan el canvas: id → { x, y }. Dos dedos vivos = pellizco (tarea 7). */
  #touches = new Map();
  /** Zoom al que va la cámara con suavizado (rueda y pellizco); null = quieto. */
  #zoomTarget = null;
  /** Última potencia que llegó al tono de carga (ver #chargeTone). */
  #toneLast = -1;
  /** Quita los gestos de iOS del canvas (blockPageGestures); null = no puestos. */
  #unblockGestures = null;
  #loadToken = 0;
  ready = Promise.resolve();
  // vectores reutilizados por los efectos de skin (sin asignar en cada golpe o choque)
  #fxPos = new THREE.Vector3();
  #fxDir = new THREE.Vector3();
  #fxCup = new THREE.Vector3();
  #fxNormal = new THREE.Vector3();
  #axis = new THREE.Vector3();
  #pos = new THREE.Vector3();
  #aimColor = new THREE.Color();
  #cupV = new THREE.Vector3();

  #inputBound = false;
  /** Final del hoyo, un rato después de embocar. Lo cancelan load(), restart() y dispose(). */
  #sunkTimer = createHoleTimer();
  /** F3: escena del hoyo siguiente preparada con prepareNext() ({ scene, env, courseView, cyberFx, course, theme, bounds, statics, key, ... }). */
  #next = null;
  /** Hijos de la escena activa que son del hoyo (entorno y pista); el resto (bola y efectos) pasa a la escena siguiente. */
  #statics = null;
  /** Ya arrancó un hoyo (load): el siguiente load reutiliza el renderer. */
  #played = false;
  /** Clave del hoyo preparado con prepare() (keyOf): load() con la misma clave toma el camino rápido. */
  preparedKey = null;
  /** Contenedor oculto de la preparación (lo pone el preloader); attach() lo quita. */
  holder = null;

  constructor(container, handlers = {}) {
    this.container = container;
    this.setHandlers(handlers);
    // en Bajo, sin antialias: en un móvil modesto cada píxel cuenta
    // el antialias se elige al crear el contexto: con otro, la pantalla siguiente no reutiliza este juego (F3)
    this.antialias = getQuality() !== 'low';
    this.renderer = new THREE.WebGLRenderer({ antialias: this.antialias, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality().pixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = quality().softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    // la sombra solo se vuelve a dibujar cuando algo cambia (ver #updateShadows)
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    if (PERF) {
      perf.setRenderer(this.renderer);
      perf.mark('ctx:create');
      perf.count('contextos_creados');
      this.renderer.domElement.addEventListener('webglcontextlost', () => { perf.mark('ctx:lost'); perf.count('contextos_perdidos'); });
    }
    // contexto perdido (móvil sin memoria): three lo recupera solo, como antes; lo preparado del hoyo siguiente no vale
    // y el reflejo PMREM (una imagen dibujada en la GPU) se vuelve a generar en el hoyo siguiente
    this.renderer.domElement.addEventListener('webglcontextlost', () => { if (!this.disposed) this.cancelNext(); });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      if (this.disposed) return;
      // el reflejo PMREM vive en un render target: su contenido se perdió; se dibuja de nuevo y se reasigna a la escena
      this.envMap = recoverEnvironment({ scene: this.scene, envMap: this.envMap, make: () => this.#makeEnvMap() });
      if (this.theme?.skyEnv && this.scene) this.scene.environment = this.#makeSkyEnv(this.scene, this.theme) ?? this.scene.environment;
      this.renderer.shadowMap.needsUpdate = true;
    });
    // indicador del hoyo: se ve a través de las paredes y, si queda fuera de pantalla, apunta hacia él
    this.cupMarker = document.createElement('div');
    this.cupMarker.className = 'cup-marker';
    this.cupMarker.hidden = true;
    this.cupMarker.innerHTML = '<i class="cup-arrow"></i><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1v14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M4.9 1.6 13 4.6 4.9 7.6z" fill="#ff4d4d"/></svg>';
    container.appendChild(this.cupMarker);
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.05, 400);
    // resplandor (bloom): limitado estrictamente a un máximo del 15% (0.15)
    this.#makeComposer(quality().msaa);
    // resolución dinámica: baja los píxeles si el móvil no llega y los sube cuando sobra
    this.resGov = new ResolutionGovernor({ min: 1, max: 1, apply: (pr) => this.#setPixelRatio(pr) });
    this.clock = new THREE.Clock();
    this.acc = 0;
    this.t = 0;
    this.running = false;
    this.paused = false;
    this.overview = false;
    this.overviewYaw = 0;
    this.overviewPitch = 0.85;
    this.zoomLevel = 1.0;
    this.orbitYaw = 0;
    this.orbiting = false;
    this.isPointerLocked = false;
    this.charging = false;
    this.chargeAnchor = null;
    this.mouseTurns = 0;
    this.chargeStartTick = 0;
    this.aimStartTick = 0;
    this.lastMouseX = null;
    this.lastMouseTick = 0;
    // la entrada (Esc, Espacio, puntero) se enlaza al arrancar el hoyo (#ensureInput en load):
    // un juego preparado oculto durante la sala no debe robar teclas
    // ?perf=1: expone el juego para medir (pruebas de rendimiento)
    try {
      if (new URLSearchParams(location.search).get('perf') === '1') window.__golf = this;
    } catch {}
    this.resizeObserver = new ResizeObserver(() => this.#resize());
    this.resizeObserver.observe(container);
  }

  /**
   * firstSunkTick: en torneos, el paso en el que embocó el más rápido de los
   * que ya han jugado este hoyo (arranca el contador desde ese momento).
   * evolution: nivel 0..5 de la bola mítica en esta partida (skinEvolution). Solo imagen.
   */
  load(course, { bots = [], skin = SKINS[0], instance = null, firstSunkTick = null, timeLimit = HOLE_TIME_LIMIT, live = false, evolution = 0 } = {}) {
    if (PERF) { perf.mark('load:start'); this.perfFirst = true; this.perfPlayable = true; }
    this.#sunkTimer.cancel(); // el final del hoyo anterior no acaba este
    // renderer reutilizado (F3): el sonido del hoyo anterior se corta como al liberar el juego
    if (this.#played) {
      setCharge(0);
      stopAmbient();
      stopRolling();
    }
    setSfxSet(themeOf(course).sfxSet ?? null); // efectos propios del tema del hoyo
    // La Fortaleza de los Espectros: oído de sus obstáculos y de sus interiores (null en los demás hoyos)
    this.fortSound = themeOf(course).sfxSet === 'fortaleza' ? createFortalezaSound(course, (name, vol, x, z) => sfx.obstacle(name, vol, this.#panTo(x, z)))
      : themeOf(course).sfxSet === 'ventas' ? createVentasSound(course, (name, vol, x, z) => sfx.obstacle(name, vol, this.#panTo(x, z)))
      : themeOf(course).sfxSet === 'tumba' ? createTumbaSound(course, (name, vol, x, z) => sfx.obstacle(name, vol, this.#panTo(x, z))) : null;
    // La Gran Operación: cada toque de muro es un «pi» del monitor (null en los demás hoyos)
    this.monitor = themeOf(course).sfxSet === 'operacion' ? createMonitor() : null;
    sfx.cutFlatline();
    const fast = this.preparedKey != null && this.preparedKey === keyOf(course, skin, instance, getQuality());
    this.preparedKey = null; // una preparación vale para un solo arranque
    // F3: hoyo siguiente preparado con la misma clave (hoyo, skin, acabado y calidad) → intercambio de escenas
    const next = this.#takeNext(fast ? null : keyOf(course, skin, instance, getQuality()));
    this.botPlayers = bots;
    // en vivo: los rivales siguen jugando cuando terminas, los bots empiezan en un paso fijo
    // (todos los móviles ven lo mismo) y solo los jugadores reales arrancan el contador
    this.live = live;
    this.botStartTick = live ? Math.round(INTRO_SECONDS / DT) : null;
    if (fast) {
      // camino rápido: entorno, pista, bola, réplicas y shaders ya están (prepare); solo falta el estado de juego
      if (PERF) perf.mark('load:fast');
      this.#resetPlayState(course, firstSunkTick, timeLimit);
      this.#buildBots();
      this.#prevPose.ok = false;
      this.#shadowAt.x = NaN;
      this.skinFx?.setState(evolution);
      this.#resize();
      this.intro = 0;
      this.#ensureInput();
      this.#placeCamera(1, true);
      // modelo glTF que no llegó a tiempo a la preparación: se pone cuando baje (mismo hoyo)
      if (this.#modelMissing(course)) this.#lateModel(course);
      if (PERF) perf.mark('load:end');
      ++this.#loadToken; // nada de una carga anterior en vuelo toca este arranque
      this.renderer.domElement.style.visibility = '';
      this.ready = Promise.resolve();
      this.#played = true;
      if (!this.running) this.#startLoop();
      return;
    }
    if (next) {
      // intercambio (F3): la escena preparada pasa a activa con la bola y sus efectos; el bucle no se para
      if (PERF) perf.mark('swap:start', { next: course.name });
      this.#swapStage(next);
      this.#resetPlayState(course, firstSunkTick, timeLimit);
      this.#resetFx();
      this.#buildBots();
      this.#prevPose.ok = false;
      this.#shadowAt.x = NaN;
      this.skinFx?.setState(evolution);
      this.#resize();
      this.intro = 0;
      this.#ensureInput();
      this.#placeCamera(1, true);
      this.renderer.shadowMap.needsUpdate = true;
      // modelo glTF que no llegó a tiempo a prepareNext: se pone cuando baje (mismo hoyo)
      if (this.#modelMissing(course)) this.#lateModel(course);
      ++this.#loadToken;
      this.renderer.domElement.style.visibility = '';
      this.ready = Promise.resolve();
      this.#played = true;
      if (PERF) { perf.mark('swap:end'); perf.mark('load:end'); }
      if (!this.running) this.#startLoop();
      return;
    }
    this.#played = true;
    this.#applyCourseVisuals(course, skin, instance);
    this.#resetPlayState(course, firstSunkTick, timeLimit);
    this.#buildScene();
    this.#prevPose.ok = false;
    this.#shadowAt.x = NaN;
    this.skinFx?.setState(evolution);
    this.#resize();
    this.intro = 0;
    this.#ensureInput();
    this.#placeCamera(1, true);
    if (PERF) perf.mark('load:end');
    // modelo glTF del hoyo aún en camino (Modo Libre, sin preparación): la pista ya está montada con su geometría
    // de siempre; el modelo se pone encima en cuanto llega (con tope) y antes de enseñar la canvas
    const modelWait = this.#modelMissing(course) ? this.#lateModel(course) : null;
    if (!WARM_GPU) {
      if (!this.running) this.#startLoop();
      return;
    }
    // calienta la GPU con la canvas oculta y arranca el bucle (y con él la intro) al tener imagen
    const token = ++this.#loadToken;
    if (this.running) {
      this.running = false;
      this.renderer.setAnimationLoop(null);
    }
    const canvas = this.renderer.domElement;
    canvas.style.visibility = 'hidden';
    const sig = { cancelled: false };
    this.ready = (modelWait ?? Promise.resolve())
      .then(() => withCap(this.#warmGpu(token, sig), WARM_CAP_MS))
      .then((r) => { if (!r.ok) sig.cancelled = true; })
      .catch(() => { sig.cancelled = true; })
      .finally(() => {
        if (this.disposed || token !== this.#loadToken) return;
        canvas.style.visibility = '';
        if (!this.running) this.#startLoop();
      });
  }

  /** Asigna los avisos a la interfaz (on*). Un juego preparado se crea sin ellos y los recibe al mostrarse. */
  setHandlers({ onStroke, onSunk, onAim, onRest, onCup, onRival, onLip, onLava, onWater, onOut, onFall, onOpenSettings, onOverviewChange, onTimer, onTimeUp, onRace, onDrive, onDriveSample } = {}) {
    this.onDrive = onDrive; // modo carrera: el jugador empieza a pulsar
    this.onDriveSample = onDriveSample; // modo carrera: tu posición cada SAMPLE_TICKS, para los amigos ({ t, x, z, end })
    this.onRace = onRace; // modo carrera: semáforo, crono y posición (#updateRace)
    this.onLava = onLava;
    this.onFall = onFall;
    this.onTimer = onTimer;
    this.onTimeUp = onTimeUp;
    this.onStroke = onStroke;
    this.onSunk = onSunk;
    this.onAim = onAim;
    this.onRest = onRest;
    this.onCup = onCup;
    this.onRival = onRival;
    this.onLip = onLip;
    this.onWater = onWater;
    this.onOut = onOut;
    this.onOpenSettings = onOpenSettings;
    this.onOverviewChange = onOverviewChange;
  }

  /** Pasa la canvas (y la marca del hoyo) a otro contenedor. Mover la canvas en el DOM no pierde el contexto. */
  attach(container) {
    if (!container || container === this.container) return;
    const prev = this.container;
    container.appendChild(this.renderer.domElement);
    container.appendChild(this.cupMarker);
    this.resizeObserver.disconnect();
    this.resizeObserver.observe(container);
    this.container = container;
    if (this.#inputBound && !this.#unblockGestures) this.#unblockGestures = blockPageGestures(this.renderer.domElement);
    if (this.holder && prev === this.holder) {
      this.holder.remove();
      this.holder = null;
    }
    this.#resize();
  }

  /**
   * F3: suelta la canvas (y la marca del hoyo) de su contenedor sin liberar nada, antes de que la pantalla se vacíe
   * entre hoyos. attach() la pone en la pantalla nueva. Mover la canvas en el DOM no pierde el contexto.
   */
  detach() {
    this.resizeObserver.disconnect();
    this.exitPointerLock();
    this.renderer.domElement.remove();
    this.cupMarker?.remove();
    this.#unblockGestures?.();
    this.#unblockGestures = null;
  }

  /** Minimapa del hoyo en `el` (el `.minimap` del HUD); null lo quita. Con el juego reutilizado, uno por pantalla. */
  setMinimap(el) {
    this.minimap?.dispose();
    this.minimap = el ? createMinimap(el) : null;
  }

  /** Enlaza la entrada una sola vez por instancia, al arrancar el hoyo. */
  #ensureInput() {
    if (this.#inputBound) return;
    this.#inputBound = true;
    this.#bindInput();
  }

  /**
   * Prepara un hoyo sin arrancarlo (F2, durante la sala): curso, tema, calidad, escena, bola, réplicas
   * (skins elegidas aquí) y GPU caliente con un frame dibujado. Sin estado de juego: ni tick, ni bola de
   * física, ni golpes, ni bots, ni bucle, ni audio. load() con la misma clave arranca en el camino rápido.
   * Resuelve true si quedó listo, false si se canceló. Un error se propaga.
   * `deadline` (performance.now(), pantalla de carga de Mapas): espera de verdad al modelo, a las texturas que aún bajan y
   * a los shaders, con ese instante como único tope; lo que falte entonces entra tarde, como siempre. `onStep` puede
   * devolver una promesa (dejar pintar el aviso antes de un paso que bloquea).
   */
  async prepare(course, { skin = SKINS[0], instance = null, ghosts = [], signal = null, deadline = null, onProgress, onStep } = {}) {
    const token = ++this.#loadToken;
    // cancelado desde fuera, liberado o reemplazado por otra carga
    const stale = () => !!signal?.cancelled || this.disposed || token !== this.#loadToken;
    const live = { get cancelled() { return stale(); } };
    const quality = getQuality();
    this.preparedKey = null;
    this.renderer.domElement.style.visibility = 'hidden';
    // el preloader deja la marca warm:step:<nombre> con onStep
    const named = (name, fn) => async () => { await onStep?.(name); if (!stale()) await fn(); }; // pudo cancelarse mientras se pintaba el aviso
    // lo que queda hasta `deadline`, reservando `keep` ms para los pasos siguientes
    const left = (keep = 0) => Math.max(0, deadline - performance.now() - keep);
    const full = deadline == null ? null : { left, onStep };
    let probes = [];
    const steps = [
      // modelo glTF del hoyo (course.model): descargado antes de montar la pista, con tope (si no, la de siempre)
      named('model', () => (full ? Promise.all([waitCourseModel(course, left(5000)), withCap(loadFlagTextures(), left(5000))]) : waitCourseModel(course))),
      named('visuals', () => this.#applyCourseVisuals(course, skin, instance)),
      named('static', () => this.#buildStatic()),
      named('ball', () => this.#buildBall()),
      named('effects', () => {
        this.#buildBallFx();
        if (PERF) perf.mark('ball:end');
      }),
      named('ghosts', () => { probes = this.#prepareGhosts(ghosts); }),
      named('gpu', async () => {
        this.#resize();
        this.#placePreviewCamera();
        if (WARM_GPU) await withCap(this.#warmGpu(token, live, { prepared: true, full }), full ? left() + 1500 : WARM_CAP_MS);
      }),
    ];
    let r;
    try {
      r = await runSteps(steps, { signal: live, onProgress });
    } finally {
      // las réplicas de prueba solo servían para compilar sus materiales
      for (const o of probes) o.removeFromParent();
      for (const o of probes) if (o.isSprite) { o.material.map?.dispose(); o.material.dispose(); }
    }
    if (r.cancelled || stale()) return false;
    this.preparedKey = keyOf(course, skin, instance, quality);
    onStep?.('ready');
    return true;
  }

  /** true si el hoyo activo tiene modelo glTF y aún no está puesto (en camino, o llegado tras montar la escena). */
  #modelMissing(course) {
    return !!course?.model && !!this.courseView && !this.courseView.model;
  }

  /**
   * Pone el modelo glTF del hoyo en la escena activa: espera con tope (MODEL_WAIT_MS) y lo monta si sigue siendo el
   * mismo hoyo. Si se pasa del tope y la descarga sigue en marcha, lo monta cuando llegue (mismo hoyo). Si falla,
   * la pista procedural se queda (caída elegante). Resuelve al acabar el primer intento; nunca rechaza.
   */
  #lateModel(course) {
    const view = this.courseView;
    const first = waitCourseModel(course)
      .then(() => this.#mountModel(view, course))
      .catch((err) => { console.warn('modelo del hoyo:', err?.message ?? err); });
    // llegada tardía (después del tope): sin esperar, en cuanto baje
    first.then(() => {
      if (view.model || this.disposed) return;
      return preloadCourseModel(course).then(() => this.#mountModel(view, course));
    }).catch((err) => { console.warn('modelo del hoyo:', err?.message ?? err); });
    return first;
  }

  /** Monta el modelo en `view` si sigue siendo la escena activa de `course`: compila sus sombreadores y luego lo enseña. */
  async #mountModel(view, course) {
    const live = () => !this.disposed && this.courseView === view && this.course === course;
    if (!live() || view.model) return;
    const m = view.attachModel?.({ show: false });
    if (!m) return;
    // sombreadores compilados antes de enseñarlo: sin tirón en el móvil
    try {
      await withCap(this.renderer.compileAsync(m.root, this.camera, this.scene), 4000); // con tope: nunca deja la canvas oculta
    } catch {
      try { this.renderer.compile(m.root, this.camera, this.scene); } catch { /* se compila al dibujar */ }
    }
    if (!live() || view.model) return;
    view.showModel();
    this.#statics?.add(m.root); // es del hoyo: no pasa a la escena siguiente en un intercambio
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Curso, tema, resplandor, calidad y skin propia: lo visual del hoyo, sin estado de juego. */
  /**
   * Tono de la potencia al apuntar. Solo suena cuando la potencia cambia de verdad (arrastrar arriba/abajo):
   * mover la mano a los lados mueve la potencia unas milésimas y no debe sonar al girar la vista.
   */
  #chargeTone() {
    if (this.power > 0 && Math.abs(this.power - this.#toneLast) < 0.01) return;
    this.#toneLast = this.power;
    setCharge(this.power);
  }

  #applyCourseVisuals(course, skin, instance) {
    this.skin = skin;
    // instance: { seed, ... } de la skin equipada (progress.instance(id)); sin ella, el acabado base
    this.instance = instance;
    // puff, onda, borde y confeti genéricos: solo para las skins que no tienen sus propios efectos
    const fx = skin.fx ?? {};
    this.genericFx = { hit: fx.hit === 'generic', wall: fx.wall === 'generic', lip: !fx.lip, sink: fx.sink === 'generic' };
    this.course = course;
    this.theme = themeOf(course);
    this.introShow = modelSpecOf(course)?.intro ?? null;
    this.#applyBloom(this.theme);
    this.#applyQuality();
  }

  /** El bloom nunca supera el 15% (0.14 en mapas nocturnos/neón/lava, 0.08 en día). */
  #applyBloom(theme) {
    const glowy = theme.sunIntensity < 2 || theme.lava || theme.neon;
    this.bloom.strength = glowy ? 0.14 : 0.08;
    this.bloom.threshold = glowy ? 0.85 : 0.95;
  }

  /** Cámara de la vista general (el primer frame de la intro): no necesita la bola de física. */
  #placePreviewCamera() {
    const a = this.#overviewTarget();
    this.camPos = a.pos.clone();
    this.camLook = a.look.clone();
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  /**
   * Réplicas de la preparación: materiales de las skins reales de los rivales (ghosts: [{ id, seed }]) creados ya
   * en la caché, más mallas y una etiqueta de prueba para compilarlos.
   * Devuelve esas piezas de prueba (se quitan tras compilar).
   */
  #prepareGhosts(ghosts) {
    this.ghostGeo = new THREE.SphereGeometry(BALL_R, 20, 14);
    this.ghostHandles = new Map();
    const probes = this.#ghostProbes(this.ghostHandles, ghosts, this.theme, this.course.tee);
    for (const o of probes) this.scene.add(o);
    return probes;
  }

  /**
   * Piezas de prueba de los rivales (prepare y prepareNext): un material nuevo por skin + instancia en la caché
   * (con el tema de esa escena), una malla bajo el tee por cada uno y una etiqueta si hay rivales.
   */
  #ghostProbes(cache, ghosts, theme, [tx, tz]) {
    const probes = prepareGhostHandles(cache, ghosts, (s, i) => this.#ghostHandle(s, i, theme)).map((handle) => {
      const mesh = new THREE.Mesh(this.ghostGeo, handle.material);
      mesh.position.set(tx, -50, tz);
      return mesh;
    });
    if (cache.size) {
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture('', '#ffffff'), transparent: true, depthWrite: false }));
      label.renderOrder = 10;
      label.position.set(tx, -50, tz);
      probes.push(label);
    }
    return probes;
  }

  /** Material fantasma de un rival: su skin con su instancia (seed, siempre de rivalLook), en calidad low y semitransparente. */
  #ghostHandle(skin, instance, theme = this.theme) {
    const handle = createSkinMaterial(skin, { quality: 'low', instance, theme });
    handle.material.transparent = true;
    handle.material.opacity = 0.75;
    return handle;
  }

  // ---------- hoyo siguiente (F3) ----------

  /**
   * Construye la escena del hoyo siguiente sobre el mismo renderer mientras se ve el resultado del actual:
   * entorno, pista, efectos del hoyo, réplicas de los rivales (skins elegidas aquí) y GPU caliente
   * (compileAsync con su destino de dibujo e initTexture por trozos). No dibuja en pantalla. Sin estado de juego:
   * ni tick, ni bola de física, ni golpes, ni bots, ni bucle, ni audio. Solo un hoyo por delante: otra llamada
   * cancela la anterior. load() con la misma clave hace el intercambio. Resuelve true si quedó lista.
   */
  async prepareNext(course, { ghosts = [], signal = null } = {}) {
    if (this.disposed || !course || !this.skin) return false;
    this.cancelNext();
    const n = {
      course,
      theme: themeOf(course),
      key: keyOf(course, this.skin, this.instance, getQuality()),
      sig: { cancelled: false },
      running: true,
      ok: false,
      released: false,
    };
    let settle;
    n.ready = new Promise((r) => (settle = r));
    this.#next = n;
    const stale = () => n.sig.cancelled || !!signal?.cancelled || this.disposed || this.#next !== n;
    const live = { get cancelled() { return stale(); } };
    if (PERF) perf.mark('next:prepare:start', { next: course.name });
    let probes = [];
    const steps = [
      () => yieldToMain(), // nada en la tarea del final del hoyo
      () => waitCourseModel(course), // modelo glTF del hoyo siguiente (si lo tiene), con tope
      () => {
        this.#stageEnv(n);
        // buildEnvironment mueve el viento compartido al hoyo nuevo: vuelve al actual hasta el intercambio
        if (this.bounds) setWindField(windFieldOf(this.bounds));
      },
      () => this.#stageCourse(n),
      () => this.#stageFinish(n),
      () => { probes = this.#nextProbes(n, ghosts); },
      () => this.#warmNext(n, probes, live),
    ];
    let r = { cancelled: true };
    try {
      r = await runSteps(steps, { signal: live });
    } catch (e) {
      if (PERF) perf.mark('next:prepare:error', { message: String(e?.message ?? e) });
    } finally {
      for (const o of probes) o.removeFromParent();
      for (const o of probes) if (o.isSprite) { o.material.map?.dispose(); o.material.dispose(); }
      n.running = false;
    }
    const ok = !r.cancelled && !stale();
    if (ok) n.ok = true;
    else {
      if (this.#next === n) this.#next = null;
      this.#releaseStage(n);
    }
    if (PERF) perf.mark('next:prepare:end', { ok, next: course.name });
    settle(ok);
    return ok;
  }

  /** Promesa del hoyo siguiente en preparación (true si quedó listo) o null si no hay ninguno. */
  whenNextReady() {
    return this.#next?.ready ?? null;
  }

  /** Cancela y libera el hoyo siguiente preparado (o en preparación). */
  cancelNext() {
    const n = this.#next;
    if (!n) return;
    this.#next = null;
    n.sig.cancelled = true;
    if (PERF) perf.mark('next:cancel', { next: n.course?.name });
    if (!n.running) this.#releaseStage(n);
  }

  /** El hoyo siguiente si está listo y su clave coincide; si no, se libera y se sigue por el camino normal. */
  #takeNext(key) {
    const n = this.#next;
    if (!n) return null;
    this.#next = null;
    if (key != null && n.ok && n.key === key && !this.disposed) {
      if (PERF) perf.mark('next:hit', { next: n.course.name });
      return n;
    }
    if (PERF) perf.mark('next:miss', { next: n.course?.name, reason: !n.ok ? 'pending' : 'key' });
    n.sig.cancelled = true;
    if (!n.running) this.#releaseStage(n);
    return null;
  }

  /** Bola, halo, sombra, partículas, SkinFX, puntos de apuntado y ondas: lo de la escena activa que no es del hoyo ni de los rivales. */
  #dynamicObjects() {
    const scene = this.scene;
    if (!scene) return [];
    const st = this.#statics;
    const rivals = new Set();
    for (const b of this.bots ?? []) {
      if (b.mesh) rivals.add(b.mesh);
      if (b.label) rivals.add(b.label);
    }
    return scene.children.filter((o) => !st?.has(o) && !rivals.has(o));
  }

  /** Lo que no es del hoyo ni debe salir en la foto del minimapa: bola, efectos, rivales y bandera. */
  #notCourse() {
    const { pole, cloth } = this.courseView.flag;
    return [...this.#dynamicObjects(), ...(this.bots ?? []).flatMap((b) => [b.mesh, b.label]), pole, cloth];
  }

  /**
   * La escena preparada pasa a activa: se le mueven la bola y sus efectos (scene.add los quita de la anterior),
   * se quitan los rivales del hoyo anterior y la escena vieja se libera en un rato libre (sin sumar a esta tarea).
   */
  #swapStage(n) {
    const old = { scene: this.scene, env: this.env, view: this.courseView };
    this.#disposeBots();
    for (const o of this.#dynamicObjects()) n.scene.add(o);
    if (this.skinFx) this.skinFx.scene = n.scene; // lo que SkinFX cree más tarde (estela, aura…) va a la escena nueva
    if (n.skinHandle && this.ballMesh) {
      // el tema cambia los reflejos de la bola: material nuevo (ya compilado en prepareNext), misma malla y efectos
      const prev = this.skinHandle;
      this.skinHandle = n.skinHandle;
      n.skinHandle = null;
      this.ballMesh.material = this.skinHandle.material;
      attachSkinDecor(this.ballMesh, this.skinHandle, BALL_R);
      prev?.dispose();
    }
    this.course = n.course;
    this.theme = n.theme;
    this.scene = n.scene;
    this.env = n.env;
    this.courseView = n.courseView;
    this.cyberFx = n.cyberFx;
    this.bounds = n.bounds;
    this.#statics = n.statics;
    this.ghostHandles = n.ghostHandles;
    n.ghostHandles = null;
    n.released = true; // ya es la escena activa: la libera el siguiente intercambio o dispose()
    setWindField(windFieldOf(this.bounds));
    this.#applyBloom(this.theme);
    this.#applyQuality();
    this.renderer.shadowMap.needsUpdate = true;
    this.#retireScene(old.scene, old.env, old.view);
  }

  /** Libera una escena preparada que no se va a usar (cancelada, otra clave o sin terminar a tiempo). */
  #releaseStage(n) {
    if (!n || n.released) return;
    n.released = true;
    n.sig.cancelled = true;
    for (const h of n.ghostHandles?.values() ?? []) h.dispose();
    n.ghostHandles = null;
    n.skinHandle?.dispose();
    n.skinHandle = null;
    if (n.scene) this.#retireScene(n.scene, n.env, n.courseView);
  }

  /**
   * Libera una escena que ya no se dibuja, en un rato libre: su entorno (césped, flores, peces, agua) y sus
   * geometrías, texturas, mapas de sombra e InstancedMesh. Se conservan los materiales, el reflejo PMREM y todo
   * lo que usen la escena activa y la preparada (texturas y geometrías compartidas entre hoyos).
   */
  #retireScene(scene, env, view = null) {
    if (!scene) return;
    whenIdle(() => {
      if (this.disposed) return; // el contexto ya se soltó entero
      if (PERF) perf.mark('dispose:old:start');
      env?.dispose?.();
      view?.dispose?.(); // muros de la pista (Paso M): geometrías y materiales propios de cada tramo
      const keep = new Set();
      if (this.envMap) keep.add(this.envMap);
      for (const s of [this.scene, this.#next?.scene]) {
        if (!s || s === scene) continue;
        const res = collectSceneResources(s);
        for (const g of res.geometries) keep.add(g);
        for (const t of res.textures) keep.add(t);
      }
      const counts = disposeSceneResources(scene, { keep });
      if (PERF) perf.mark('dispose:old:end', { ...counts, gl: perf.gl(this.renderer, 'dispose:old') });
    });
  }

  /** Réplicas de prueba del hoyo siguiente (sus skins y materiales) y, si el tema cambia los reflejos, el material nuevo de la bola. */
  #nextProbes(n, ghosts) {
    const [tx, tz] = n.course.tee;
    n.ghostHandles = new Map();
    this.ghostGeo ??= new THREE.SphereGeometry(BALL_R, 20, 14);
    const probes = this.#ghostProbes(n.ghostHandles, ghosts, n.theme, n.course.tee);
    if (this.ballMesh && ballLook(n.theme) !== ballLook(this.theme)) {
      n.skinHandle = createSkinMaterial(this.skin, { quality: getQuality(), instance: this.instance ?? {}, theme: n.theme });
      const mesh = new THREE.Mesh(this.ballMesh.geometry, n.skinHandle.material);
      mesh.position.set(tx, -50, tz);
      probes.push(mesh);
    }
    return probes;
  }

  /**
   * GPU caliente para la escena siguiente sin dibujar: la bola y sus efectos se pasan un instante a esa escena
   * (en la misma tarea, sin ningún frame en medio) para que los programas salgan con sus luces y su entorno,
   * se lanza compileAsync con el destino de dibujo que tendrá, y vuelven. Después, texturas por trozos.
   */
  async #warmNext(n, probes, live) {
    const r = this.renderer;
    const back = this.scene;
    const moved = this.#dynamicObjects();
    const prev = r.getRenderTarget();
    let p, textures;
    try {
      for (const o of moved) n.scene.add(o);
      for (const o of probes) n.scene.add(o);
      r.setRenderTarget(this.#wantsPost(n.theme) ? this.composer.renderTarget1 : null);
      p = r.compileAsync(n.scene, this.camera);
      textures = [...collectTextures(n.scene)];
    } finally {
      r.setRenderTarget(prev);
      for (const o of moved) back.add(o);
      for (const o of probes) o.removeFromParent();
    }
    await withCap(p, 4000);
    if (live.cancelled) return;
    for (const part of chunk(textures, 4)) {
      part.forEach((t) => r.initTexture(t));
      await yieldToMain();
      if (live.cancelled) return;
    }
  }

  /** Estado de juego del hoyo: bola de física, golpes, contador, cámara. Solo en load(). */
  #resetPlayState(course, firstSunkTick, timeLimit) {
    this.#endCine();
    this.introFrom = null;
    this.segs = segmentsOf(course);
    this.ball = { x: course.tee[0], z: course.tee[1], vx: 0, vz: 0 };
    this.strokes = 0;
    this.sunk = false;
    this.timedOut = false;
    // con el renderer reutilizado (F3) viene del hoyo anterior: la pantalla lo bloquea al acabar
    this.locked = false;
    this.lipped = false;
    this.inDrop = false;
    this.endTick = null; // paso en el que se acabó el tiempo (se manda al servidor)
    this.sunkTick = null; // paso en el que embocaste
    this.firstSunkTick = firstSunkTick;
    this.limitTicks = timeLimit != null && Number.isFinite(timeLimit) && timeLimit > 0 ? Math.round(timeLimit / DT) : null;
    this.timerShown = undefined;
    this.camTurns = 0; // giros de cámara desde el último tiro, para el antibots
    this.sunkAt = 0;
    this.swallow = null; // arena movediza que se está tragando la bola (#startSwallow)
    this.t = 0;
    this.tick = 0;
    this.shots = []; // { tick, yaw, power }: lo que se manda al servidor
    this.aim = []; // gesto de cada tiro { d: pasos con el dedo puesto, t: giros al apuntar } para el antibots
    this.power = 0;
    this.drag = null;
    this.charging = false;
    this.chargeAnchor = null;
    this.wheel = null; // modo carrera: volante (raceWheel.js) mientras se pulsa
    this.driveKeys = createKeys(); // modo carrera: WASD y flechas
    this.camRate = 4;
    this.orbiting = false;
    this.orbitYaw = 0;
    this.overview = false;
    this.paused = false;
    this.overviewYaw = 0;
    this.overviewPitch = 0.85;
    this.mouseTurns = 0;
    this.chargeStartTick = 0;
    this.aimStartTick = 0;
    this.lastMouseX = null;
    this.wasInSand = false;
    this.wasOnBoost = false;
    this.ambientOn = false;
    this.trauma = 0; // temblor de cámara
    this.fovKick = 0;
    this.squash = 0;
    this.timeScale = 1;
    this.fullPower = false;
    this.yaw = Math.atan2(course.cup[0] - course.tee[0], -(course.cup[1] - course.tee[1]));
    if (course.aimYaw !== undefined) this.yaw = course.aimYaw;
    this.camYaw = this.yaw;
    if (course.race) this.ball.yaw = this.yaw; // en la carrera la bola lleva su rumbo (raceDrive.js)
    // modo carrera (course.race): vuelta de tu bola, salida tras el semáforo y llegada (src/game/race/raceRules.js)
    this.race = course.race
      ? { goTick: null, finishTick: null, shown: '', lap: createLapTracker(course.race.center, { x: course.tee[0], z: course.tee[1], laps: course.race.laps }) }
      : null;
  }

  /** Modo carrera: ¿ya se ha dado la salida? */
  #raceGo() {
    return !this.race || (this.race.goTick != null && this.tick >= this.race.goTick);
  }

  /** Modo carrera: un paso conduciendo. Solo avanza después del semáforo (se puede tener ya pulsado). */
  #driveBall() {
    const keys = this.driveKeys, turn = keys.steer(DT);
    if (this.overview || !this.#raceGo()) return driveStep(this.course, this.segs, this.ball, COAST, DT);
    const input = { throttle: !!this.wheel || keys.gas, brake: keys.brake, steer: wheelSteer(this.wheel) + turn };
    return driveStep(this.course, this.segs, this.ball, input, DT);
  }

  /** Modo carrera: manda tu posición a los amigos. Al acabar, un punto más allá de la meta para que allí también la cruce. */
  #sampleDrive(done) {
    if (!this.onDriveSample || this.race.goTick == null) return;
    const t = this.tick - this.race.goTick, { x, z, vx, vz } = this.ball;
    if (t < 0 || (!done && t % SAMPLE_TICKS)) return;
    this.onDriveSample({ t, x, z, end: false });
    if (done) this.onDriveSample({ t: t + SAMPLE_TICKS, x: x + vx * SAMPLE_TICKS * DT, z: z + vz * SAMPLE_TICKS * DT, end: true });
  }

  /** Segundos de carrera de un paso (desde la salida). */
  raceSeconds(tick = this.tick) {
    return this.race?.goTick == null ? 0 : Math.max(0, (tick - this.race.goTick) * DT);
  }

  /** Clasificación en vivo: tú y los bots, por llegada y luego por lo recorrido. */
  raceStandings() {
    if (!this.race) return [];
    const me = { id: 'me', me: true, finishTick: this.race.finishTick, progress: this.race.lap.progress, strokes: this.strokes, dnf: this.timedOut };
    const bots = (this.bots ?? []).map((b) => ({ id: b.player.id, player: b.player, finishTick: b.finishTick ?? null, progress: b.lap?.progress ?? 0, strokes: b.strokes, dnf: !!b.dnf }));
    return raceOrder([me, ...bots]);
  }

  /**
   * Final de la carrera: los bots que aún corren acaban «a su ritmo»: su tiempo se estima con lo que llevan de vuelta
   * y el tiempo que ha pasado (ritmo medio constante), sin simular el resto. Antes se simulaba la física de todos hasta
   * la meta o el tiempo límite, hasta ~30 s de cálculo en el hilo principal (en un móvil, la pantalla se quedaba
   * congelada y no llegaba a los resultados). Los que irían más allá del tiempo límite no acaban (null).
   * Devuelve la clasificación con el tiempo (s) de cada uno.
   */
  raceResults() {
    if (!this.race) return [];
    const r = this.race;
    const go = r.goTick ?? this.tick;
    const limit = this.course.race.timeLimit ?? 480;
    const elapsed = Math.max((this.tick - go) * DT, 1);
    const laps = this.course.race.laps ?? 1;
    for (const b of (this.bots ?? [])) {
      if (b.finishTick != null || b.dnf) continue;
      const total = estimateRaceTime({ progress: b.lap?.progress ?? 0, elapsed, laps, limit });
      if (total != null) Object.assign(b, { finishTick: go + Math.round(total / DT), done: true });
      else Object.assign(b, { dnf: true, done: true });
    }
    return this.raceStandings().map((x) => ({ ...x, time: x.finishTick != null && !x.dnf ? (x.finishTick - go) * DT : null }));
  }

  /** Avisa a la interfaz del semáforo, el crono y tu posición (unas 10 veces por segundo como mucho). */
  #updateRace() {
    const r = this.race;
    if (!r || !this.onRace) return;
    if (r.goTick == null && this.intro >= 1 && !this.locked) {
      r.goTick = this.tick + Math.round((this.course.race.countdown ?? 3) / DT);
    }
    if (r.goTick == null) return;
    const before = (r.goTick - this.tick) * DT;
    const countdown = before > 0 ? Math.ceil(before) : 0;
    const elapsed = r.finishTick != null ? (r.finishTick - r.goTick) * DT : this.raceSeconds();
    const order = this.raceStandings();
    const position = order.findIndex((x) => x.me) + 1;
    const key = `${countdown}|${Math.floor(elapsed * 10)}|${position}`;
    if (key === r.shown) return;
    if (countdown && !r.shown.startsWith(`${countdown}|`)) sfx.tick();
    if (!countdown && /^[1-9]/.test(r.shown)) sfx.boost(); // ¡ya!
    r.shown = key;
    this.onRace({ countdown, elapsed, position, total: order.length, lap: r.lap.progress, finished: r.finishTick != null, order });
  }

  #startLoop() {
    this.running = true;
    this.clock.start();
    this.renderer.setAnimationLoop(() => this.#frame());
  }

  #compileTarget() {
    return this.usePost ? this.composer.renderTarget1 : null;
  }

  /**
   * Compila con el mismo render target que usará el juego, sube texturas por trozos y hace el primer render oculto.
   * `full` ({ left, onStep }, ver prepare): antes espera las texturas que aún bajan, y el render incluye los efectos que
   * nacen ocultos (marcas, piezas, rocas…), para que sus búferes también estén ya en la gráfica.
   */
  async #warmGpu(token, sig, { prepared = false, full = null } = {}) {
    const stale = () => sig.cancelled || this.disposed || token !== this.#loadToken;
    // preparando en la sala: el frame oculto no es el primero del hoyo (ese lo marca #frame al mostrarse)
    const marks = PERF && !prepared;
    const renderer = this.renderer;
    const upload = async (wait) => {
      const list = [...collectTextures(this.scene)];
      let done = 0;
      for (const part of chunk(list, 4)) {
        if (wait) await withCap(Promise.all(part.map(textureReady)), full.left(3000));
        if (stale()) return;
        part.forEach((t) => renderer.initTexture(t));
        full?.onStep?.('textures', { done: (done += part.length), total: list.length });
        await yieldToMain();
        if (stale()) return;
      }
    };
    if (full) {
      await full.onStep?.('textures');
      await upload(true);
      if (stale()) return;
      await full.onStep?.('shaders');
      if (stale()) return;
    }
    if (PERF) perf.mark('compile:start');
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.#compileTarget());
    let p;
    try {
      p = renderer.compileAsync(this.scene, this.camera);
    } finally {
      renderer.setRenderTarget(prev);
    }
    await withCap(p, full ? full.left() : 4000);
    if (PERF) perf.mark('compile:end');
    if (stale()) return;
    if (!full) await upload(false);
    if (stale()) return;
    if (marks) {
      this.perfFirst = false;
      perf.mark('frame1:start', { gl: perf.gl(renderer, 'frame1:start') });
    } else if (PERF) perf.mark('warm:frame:start');
    const shown = full ? this.#showHiddenFx() : [];
    try {
      if (this.usePost) {
        this.renderPass.scene = this.scene;
        if (this.aoPass) this.aoPass.scene = this.scene;
        this.composer.render(0);
      } else renderer.render(this.scene, this.camera);
    } finally {
      for (const o of shown) o.visible = false;
    }
    // leer un píxel obliga a la gráfica a terminar de verdad ese dibujo antes de dar el campo por listo
    if (full) {
      const gl = renderer.getContext();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    }
    if (marks) {
      perf.mark('frame1:end', { gl: perf.gl(renderer, 'frame1:end') });
      this.perfHole = perf.hole();
      perf.startFrames(`hole${this.perfHole}`);
    } else if (PERF) perf.mark('warm:frame:end', { gl: perf.gl(renderer, 'warm:frame:end') });
  }

  /** Enseña lo oculto de la bola y sus efectos para el render de calentado; devuelve lo que hay que volver a ocultar. */
  #showHiddenFx() {
    const shown = [];
    for (const root of this.#dynamicObjects()) root.traverse((o) => {
      if (o.visible) return;
      o.visible = true;
      shown.push(o);
    });
    return shown;
  }

  /**
   * Resplandor: imagen intermedia (con o sin antialias) + bloom + salida. Solo
   * se usa cuando el resplandor se ve; si no, se dibuja directo a la pantalla.
   */
  #makeComposer(samples) {
    const old = this.composer;
    if (old) {
      old.renderTarget1.dispose();
      old.renderTarget2.dispose();
      this.bloom?.dispose();
      this.aoPass?.dispose();
      this.aoPass = null;
    }
    this.composerSamples = samples;
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples }));
    this.renderPass = new RenderPass(null, this.camera);
    const strength = this.bloom?.strength ?? 0.14, threshold = this.bloom?.threshold ?? 0.88;
    this.bloom = guardBloom(new UnrealBloomPass(new THREE.Vector2(1, 1), strength, 0.4, threshold));
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  /** Oclusión ambiental (theme.ao, solo en Alto): el pase se crea la primera vez que hace falta. */
  #applyAo() {
    const on = !!this.theme?.ao && getQuality() === 'high' && !this.course?.race;
    if (on && !this.aoPass) {
      this.aoPass = new SoftAoPass(this.camera);
      this.composer.insertPass(this.aoPass, 1); // tras la escena y antes del resplandor
      this.#resize();
    }
    if (this.aoPass) this.aoPass.enabled = on;
  }

  #setPixelRatio(pr) {
    if (this.renderer.getPixelRatio() === pr) return;
    this.renderer.setPixelRatio(pr);
    this.#resize();
  }

  /** Aplica la calidad elegida en Ajustes (también a mitad de partida). */
  #applyQuality() {
    const q = quality();
    this.quality = q;
    if (q.msaa !== this.composerSamples) {
      this.#makeComposer(q.msaa);
      this.#resize();
    }
    this.bloom.enabled = q.bloom;
    this.#applyAo();
    this.usePost = this.#wantsPost(this.theme);
    this.renderer.shadowMap.enabled = q.shadows;
    const type = q.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (this.renderer.shadowMap.type !== type) this.renderer.shadowMap.type = type;
    this.renderer.shadowMap.needsUpdate = true;
    // carrera: circuito grande y con sombras, sin resplandor; la resolución máxima baja (1,5 en Alto, 1,25 en Medio)
    const racing = !!this.course?.race;
    // carrera en Bajo/Medio: sombra fija (ver #updateShadows); la bola no la proyecta (se quedaría pintada en la
    // parrilla). Su sombra de contacto (ballShadow) sigue, como la de los bots, que nunca proyectan
    this.staticShadows = racing && getQuality() !== 'high';
    if (this.ballMesh) this.ballMesh.castShadow = !this.staticShadows;
    const cap = racing ? Math.min(q.pixelRatio, getQuality() === 'high' ? 1.5 : 1.25) : q.pixelRatio;
    const max = Math.min(window.devicePixelRatio, cap);
    this.resGov.configure(Math.min(max, q.minPixelRatio), max);
    this.#setPixelRatio(max);
    this.renderer.toneMappingExposure = this.theme?.exposure ?? 1.05;
    // plano cercano más lejos (0,05 -> 0,3): la profundidad de 24 bits da ~6 veces más precisión a 40 m y las capas
    // casi coplanares del circuito (asfalto, goma, líneas) dejan de parpadear; el lejano baja a 300 (el cielo, a 180 m)
    const near = racing ? 0.3 : 0.05, far = modelFarOf(this.course, racing ? 300 : 400); // course.model.far: hoyos con astros lejanos
    if (this.camera.near !== near || this.camera.far !== far) {
      this.camera.near = near;
      this.camera.far = far;
      this.camera.updateProjectionMatrix();
    }
  }

  /** ¿Se dibuja con resplandor (composer)? De día apenas se nota: en Medio no se paga (solo en Alto). */
  #wantsPost(theme) {
    const glowy = !theme || theme.sunIntensity < 2 || theme.lava || theme.neon;
    if (theme?.noBloom) return false; // hora dorada (carrera): dibujo directo, sin imagen intermedia
    return !!quality().bloom && (!!glowy || getQuality() === 'high');
  }

  /** Cambia la calidad en caliente: resolución y resplandor al momento, el resto al volver a cargar el hoyo. */
  refreshQuality() {
    this.#applyQuality();
  }

  setOverview(on) {
    this.overview = !!on;
    if (this.overview) {
      this.#cancelAim({ keepDrag: true });
      this.overviewYaw = 0;
      this.overviewPitch = 0.85;
    }
    this.onOverviewChange?.(this.overview);
  }

  /**
   * Reposo del dibujo mientras se ve la pantalla de resultado (el juego sigue vivo para el hoyo siguiente, F3).
   * `true` para el bucle; `false` lo rearranca. Todos los load() ya rearrancan el bucle si está parado.
   */
  setIdle(on) {
    if (on) {
      if (this.running) {
        this.running = false;
        this.renderer.setAnimationLoop(null);
        stopRolling(); // sin bucle nadie la bajaría si la bola aún rodaba (tiempo agotado)
      }
    } else if (!this.running && !this.disposed) this.#startLoop();
  }

  setPaused(on) {
    this.paused = !!on;
    if (this.paused) this.#resetInput();
  }

  /**
   * Oculta el ratón (Desktop). Solo con ratón de verdad y puntero fino: en móvil el click que sigue a
   * un toque lo pedía y Chrome sacaba su aviso. Sin tipo explícito usa el del último pointerdown.
   */
  requestPointerLock(pointerType) {
    const el = this.renderer?.domElement;
    if (!el || typeof document === 'undefined') return;
    const ok = shouldRequestPointerLock({
      pointerType: pointerType || this.#lastPointerType || '',
      finePointer: hasFinePointer(typeof window === 'undefined' ? undefined : window),
      supported: typeof el.requestPointerLock === 'function',
    });
    if (!ok) return;
    if (document.pointerLockElement === el || this.isPointerLocked) return;
    if (!el.isConnected) return;
    const retry = () => {
      try { el.requestPointerLock?.()?.catch?.(() => {}); } catch {}
    };
    try {
      const p = el.requestPointerLock?.({ unadjustedMovement: true });
      if (p && typeof p.catch === 'function') p.catch(retry);
    } catch {
      retry();
    }
  }

  exitPointerLock() {
    if (typeof document !== 'undefined' && document.pointerLockElement) {
      try {
        document.exitPointerLock?.();
      } catch {}
    }
  }

  /** Paso en el que se acaba el tiempo del hoyo (null si nadie ha embocado aún o no hay límite). */
  get deadlineTick() {
    return this.firstSunkTick == null || this.limitTicks == null ? null : this.firstSunkTick + this.limitTicks;
  }

  /** Reinicia el hoyo actual devolviendo la bola al tee con marcador a cero. */
  restart() {
    if (!this.course) return;
    this.#sunkTimer.cancel();
    this.ball = { x: this.course.tee[0], z: this.course.tee[1], vx: 0, vz: 0 };
    this.strokes = 0;
    this.sunk = false;
    this.lipped = false;
    this.timedOut = false;
    this.locked = false;
    this.endTick = null;
    this.firstSunkTick = null;
    this.timerShown = undefined;
    this.shots = [];
    this.aim = [];
    this.power = 0;
    this.fullPower = false;
    this.#cancelAim();
    this.#resetFx();
    this.yaw = Math.atan2(this.course.cup[0] - this.course.tee[0], -(this.course.cup[1] - this.course.tee[1]));
    if (this.course.aimYaw !== undefined) this.yaw = this.course.aimYaw;
    this.camYaw = this.yaw;
    this.intro = 0;
    this.#placeCamera(1, true);
    this.onStroke?.(0);
    this.onAim?.(0);
  }

  #noteSunk(tick) {
    if (this.firstSunkTick == null || tick < this.firstSunkTick) this.firstSunkTick = tick;
  }

  /** En vivo: otro jugador ha embocado en ese paso de su hoyo (arranca o adelanta el contador). */
  noteRemoteSunk(tick) {
    if (this.course && Number.isInteger(tick) && tick > 0) this.#noteSunk(tick);
  }

  /** Cancela la carga y el apuntado. `keepDrag`: deja el dedo en curso (vista completa, clic derecho, Esc). */
  #cancelAim({ keepDrag = false } = {}) {
    if (!keepDrag) this.drag = null;
    this.container?.classList.remove('aim-cancel');
    this.charging = false;
    this.wheel = null;
    this.chargeAnchor = null;
    this.power = 0;
    this.fullPower = false;
    setCharge(0);
    this.onAim?.(0);
    this.aimDots?.hide();
  }

  /**
   * Deja la entrada a limpio: sin drag, sin carga, sin órbita y sin capturas. Se llama cuando el
   * navegador puede habernos robado el puntero sin mandar pointerup (aviso, cambio de app, pausa…).
   * No toca paused/locked/overview: esos solo los cambia el juego, nunca el navegador.
   */
  #resetInput() {
    this.driveKeys?.clear(); // solo aquí: abrir el mapa o tocar la pantalla no suelta una tecla pulsada
    resetInput(this, this.#touches, this.renderer?.domElement, () => this.#cancelAim());
  }

  /** Solo lo táctil (drag, dedos y sus capturas): al salir del pointer lock la carga y la órbita del ratón siguen. */
  #resetTouch() {
    releaseTouches(this, this.#touches, this.renderer?.domElement);
  }

  #timeUp() {
    this.timedOut = true;
    this.endTick = this.deadlineTick;
    this.ball.vx = 0;
    this.ball.vz = 0;
    this.#cancelAim();
    this.exitPointerLock();
    sfx.lip();
    this.#vibrate([60, 40, 60]);
    this.onTimeUp?.(this.strokes);
  }

  /** ¿Toca la pantalla en (x, y) sobre la bola? Con margen: la bola es pequeña. */
  #touchesBall(clientX, clientY) {
    const el = this.renderer.domElement;
    const rect = el.getBoundingClientRect();
    const p = this.ballRoot.position.clone().project(this.camera);
    if (p.z > 1) return false;
    const sx = rect.left + ((p.x + 1) / 2) * rect.width;
    const sy = rect.top + ((1 - p.y) / 2) * rect.height;
    const d = this.camera.position.distanceTo(this.ballRoot.position);
    const ballPx = (BALL_R / (d * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)))) * (rect.height / 2);
    return Math.hypot(clientX - sx, clientY - sy) <= Math.max(BALL_TOUCH_PX, ballPx * 3);
  }

  distanceToCup() {
    return Math.hypot(this.ball.x - this.course.cup[0], this.ball.z - this.course.cup[1]);
  }

  /**
   * Golpes de cada rival; los que no han terminado juegan lo que les queda al
   * instante, a su ritmo, hasta que se acabe el tiempo (los que no emboquen
   * quedan descalificados con el máximo).
   */
  finishBots() {
    const left = (this.bots ?? []).filter((b) => !b.done && !b.remote);
    for (let tick = this.tick; left.some((b) => !b.done) && tick < this.tick + 120 * 300; ) {
      tick++;
      if (this.#disqualifyLateBots(tick)) break;
      for (const b of left) if (b.tick(tick * DT, DT)?.sunk && !this.live) this.#noteSunk(tick);
    }
    const out = {};
    for (const b of this.bots ?? []) {
      if (b.remote) continue;
      if (!b.done) Object.assign(b, { done: true, strokes: maxStrokesOf(this.course) });
      out[b.player.id] = b.strokes;
    }
    return out;
  }

  /** Los rivales que no han embocado cuando se acaba el tiempo. Devuelve si se ha acabado. */
  #disqualifyLateBots(tick) {
    const dl = this.deadlineTick;
    if (dl == null || tick <= dl) return false;
    for (const b of this.bots ?? []) {
      // los jugadores reales dicen ellos mismos si se quedaron sin tiempo
      if (b.done || b.remote) continue;
      Object.assign(b, { done: true, dq: true, strokes: maxStrokesOf(this.course) });
      this.onRival?.(b.player, { strokes: b.strokes, sunk: false, done: true, dq: true });
    }
    return true;
  }

  /** Cómo ha quedado cada rival (para puntuar el desempate). Va después de finishBots(). */
  botResults() {
    const out = {};
    for (const b of this.bots ?? []) if (!b.remote) out[b.player.id] = b.result();
    return out;
  }

  rivals() {
    return (this.bots ?? []).map((b) => ({ id: b.player.id, strokes: b.strokes, done: b.done, sunk: b.sunk, dq: !!b.dq }));
  }

  dispose() {
    if (this.disposed) return; // idempotente: pausa→salir llama dos veces (game.dispose y goHome→releasePlay)
    this.disposed = true;
    this.#endCine();
    this.#sunkTimer.cancel();
    // hoyo siguiente en preparación: se corta (su GPU se va con el contexto, abajo)
    if (this.#next) this.#next.sig.cancelled = true;
    this.#next = null;
    if (PERF) { perf.stopFrames(`hole${this.perfHole ?? 0}`); perf.mark('dispose:start'); }
    setCharge(0);
    stopAmbient();
    if (this.#played) setSfxSet(null); // un juego preparado que no llegó a jugarse no toca los efectos del que suena
    stopRolling();
    this.running = false;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.#unbindInput?.();
    this.setMinimap(null);
    this.#disposeFx();
    this.env?.dispose?.(); // anillos del material de agua (compartido) y mallas del hoyo
    this.composer.dispose();
    this.renderer.dispose();
    // suelta ya el contexto WebGL (si no, vive hasta el GC y se acumula uno por partida; el hub crea el suyo justo después)
    try { this.renderer.forceContextLoss?.(); } catch { /* ya perdido */ }
    this.renderer.domElement.remove();
    this.cupMarker?.remove();
    this.holder?.remove(); // juego preparado que no llegó a mostrarse
    this.holder = null;
    if (PERF) perf.mark('dispose:end');
  }

  // ---------- escena ----------

  /** El camino de siempre: escena entera (entorno y pista, bola y efectos, réplicas de los rivales). */
  #buildScene() {
    this.#buildStatic();
    this.#buildBall();
    this.#buildBallFx();
    this.#buildBots();
    if (PERF) perf.mark('ball:end'); // «ball» envuelve a «bots», como espera derive() en perfProbe
    // compila los shaders de bola, réplicas y efectos durante la intro, para no tirar el primer golpe
    if (!WARM_GPU) {
      if (PERF) perf.mark('compile:start');
      const compiling = this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
      if (PERF) compiling.then(() => perf.mark('compile:end'));
    }
  }

  /** Entorno, pista, efectos del hoyo 15, reflejos (PMREM) y recorte de luces. Libera la escena anterior. */
  #buildStatic() {
    this.#disposeFx();
    this.env?.dispose?.(); // césped del hoyo anterior (malla propia; material y atlas son compartidos)
    // la escena del hoyo anterior (renderer reutilizado o preparación descartada): geometrías, texturas y sombras
    // en un rato libre, sin los materiales (three vuelve a subir lo que algo reutilice)
    this.#retireScene(this.scene, null, this.courseView);
    const st = { course: this.course, theme: this.theme };
    this.#stageEnv(st, PERF);
    this.#stageCourse(st, PERF);
    this.#stageFinish(st, PERF);
    this.scene = st.scene;
    this.env = st.env;
    this.courseView = st.courseView;
    this.cyberFx = st.cyberFx;
    this.bounds = st.bounds;
    this.#statics = st.statics;
  }

  /** Escena nueva y entorno del hoyo de `st` (st.course, st.theme). No toca la escena activa. */
  #stageEnv(st, marks = false) {
    const scene = new THREE.Scene();
    st.scene = scene;
    let seed = [...st.course.name].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 2147483647;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    if (marks) perf.mark('env:start');
    st.env = buildEnvironment(scene, st.course, st.theme, rng);
    if (marks) perf.mark('env:end');
  }

  /** Pista y efectos del hoyo 15 (solo visuales: leen la bola y los eventos, no escriben la simulación). */
  #stageCourse(st, marks = false) {
    if (marks) perf.mark('course:start');
    st.courseView = buildCourse(st.scene, st.course, st.theme);
    st.courseView.onStrike?.((hit) => st.courseView === this.courseView && this.#tentacleHit(hit));
    st.cyberFx = st.theme.cyberCity ? createCyberFx(st.scene, st.course) : null;
    if (marks) perf.mark('course:end');
  }

  #makeEnvMap() {
    return new THREE.PMREMGenerator(this.renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  }

  /** Reflejos del cielo del propio mapa (theme.skyEnv): azul por arriba, el sol en su sitio y el suelo por abajo. */
  #makeSkyEnv(scene, theme) {
    const sky = scene.getObjectByName('cielo');
    if (!sky) return null;
    const from = new THREE.Scene(), geo = new THREE.CircleGeometry(170, 32), mat = new THREE.MeshBasicMaterial({ color: theme.skyEnv.ground ?? theme.groundMid });
    const ground = new THREE.Mesh(geo, mat), copy = new THREE.Mesh(sky.geometry, sky.material);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -3;
    from.add(copy, ground);
    const pmrem = new THREE.PMREMGenerator(this.renderer), texture = pmrem.fromScene(from, 0.02, 0.1, 400).texture;
    geo.dispose();
    mat.dispose();
    return texture;
  }

  /** Reflejos (PMREM, uno por partida), recorte de luces, límites y lo que es del hoyo (statics). */
  #stageFinish(st, marks = false) {
    const scene = st.scene;
    const q = quality();
    // reflejos suaves de un estudio: los plásticos y metales dejan de verse apagados
    // (de noche y en neón no: los metales oscuros reflejarían un estudio blanco y brillarían de más)
    const glowy = st.theme.sunIntensity < 2 || st.theme.lava || st.theme.neon;
    if (q.env && !glowy) {
      if (marks) perf.mark('pmrem:start', { cached: !!this.envMap });
      this.envMap ??= this.#makeEnvMap();
      if (marks) perf.mark('pmrem:end');
      const own = st.theme.skyEnv ? this.#makeSkyEnv(scene, st.theme) : null;
      scene.environment = own ?? this.envMap;
      scene.environmentIntensity = own ? st.theme.skyEnv.intensity ?? 0.4 : 0.12;
    }
    // cada luz puntual encarece todos los materiales: solo las más fuertes
    const points = [];
    scene.traverse((o) => o.isPointLight && points.push(o));
    points.sort((a, b) => b.intensity * b.distance - a.intensity * a.distance);
    points.forEach((l, i) => (l.visible = i < q.maxLights));
    st.bounds = courseBounds(st.course);
    st.statics = new Set(scene.children);
  }

  /** Bola propia: skin, malla, sombra de contacto y halo. */
  #buildBall() {
    const scene = this.scene;
    const q = quality();
    if (PERF) perf.mark('ball:start');
    const skinOpts = { quality: getQuality(), instance: this.instance ?? {}, theme: this.theme };
    this.skinHandle = createSkinMaterial(this.skin, skinOpts);
    this.ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_R, q.ballSegments.w, q.ballSegments.h),
      this.skinHandle.material,
    );
    this.ballMesh.castShadow = !this.staticShadows;
    attachSkinDecor(this.ballMesh, this.skinHandle, BALL_R); // pelos y otros extras de la skin
    // la bola va dentro de un grupo para poder aplastarla sin que gire el aplastamiento
    this.ballRoot = new THREE.Group();
    this.ballRoot.add(this.ballMesh);
    scene.add(this.ballRoot);
    // sombra de contacto suave: asienta la bola en el césped
    this.ballShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(BALL_R * 3.2, BALL_R * 3.2),
      new THREE.MeshBasicMaterial({ map: softDotTexture(), color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }),
    );
    this.ballShadow.rotation.x = -Math.PI / 2;
    scene.add(this.ballShadow);
    // halo bajo la bola para verla siempre, también en sombra
    this.ballGlow = new THREE.Mesh(
      new THREE.RingGeometry(BALL_R * 1.4, BALL_R * 1.9, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -10 }),
    );
    this.ballGlow.rotation.x = -Math.PI / 2;
    scene.add(this.ballGlow);
  }

  /** Partículas, efectos de la skin, puntos de apuntado y ondas. */
  #buildBallFx() {
    const scene = this.scene;
    this.particles = new Particles(scene);
    // efectos de la skin: estela, impactos, aura y embocada (sustituyen al Trail genérico).
    // Siempre completos: ni la calidad elegida ni los FPS los recortan
    this.skinFx = new SkinFX(scene, this.skin, { quality: 'high', groundAt: (x, z) => (this.course ? surfaceHeight(this.course, x, z) : 0), wallAt: (x, z, nx, nz, out) => !!this.segs && fitWall(this.segs, x, z, nx, nz, out) });
    this.fxCtx = { pos: this.ballRoot.position, speed: 0, moving: false, camera: this.camera, cup: null };
    this.matCtx = { speed: 0, impact: 0, state: 0 };
    this.aimDots = new AimDots(scene);
    this.waves = new Shockwaves(scene);
  }

  /**
   * Rivales: réplicas fantasma con la skin de cada uno (p.skin = { id, seed }: la equipada de los humanos, la
   * determinista de los bots; desconocida -> classic) y su nombre encima. Solo el acabado: material 'low' por
   * skin + instancia (mapa horneado, sin shader ni update) y sin SkinFX. Si prepare()/prepareNext() ya crearon
   * esos materiales, se reutilizan desde la caché (sus shaders ya están compilados).
   */
  #buildBots() {
    const scene = this.scene;
    this.ghostGeo ??= new THREE.SphereGeometry(BALL_R, 20, 14);
    this.ghostHandles ??= new Map();
    if (PERF) perf.mark('bots:start');
    const racing = !!this.course.race;
    this.bots = this.botPlayers.map((p) => {
      const bot = racing ? new (p.remote ? RaceGhost : RaceBot)(p, this.course, this.segs, p.remote ?? p.rng ?? Math.random) : p.remote ? new RemoteBall(p, this.course, this.segs, p.remote) : new Bot(p, this.course, this.segs, p.rng ?? Math.random);
      const { handle } = ghostHandleFor(this.ghostHandles, p.skin, (s, i) => this.#ghostHandle(s, i));
      const mesh = new THREE.Mesh(this.ghostGeo, handle.material);
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(p.name, p.color), transparent: true, depthWrite: false }));
      label.scale.set(0.9, 0.225, 1);
      label.renderOrder = 10;
      scene.add(mesh, label);
      Object.assign(bot, { mesh, label, sinkT: 0 });
      return bot;
    });
    // modo carrera: cada bot a su casilla de la parrilla, con su contador de vueltas
    const race = this.course?.race;
    if (race) {
      this.bots.forEach((b, i) => {
        const [x, z] = race.grid[i % race.grid.length];
        Object.assign(b.ball, { x, z, vx: 0, vz: 0 });
        b.lap = createLapTracker(race.center, { x, z, laps: race.laps });
        b.finishTick = null;
        b.dnf = false;
      });
    }
    if (PERF) perf.mark('bots:end');
  }

  /** Efectos de la skin al volver al tee: se vacían; la estela se recoge sola. */
  #resetFx() {
    if (!this.skinFx) return;
    this.skinFx.reset();
    if (this.skinFx.pointTrail) this.skinFx.pointTrail.count = 0;
  }

  /** Rivales del hoyo: réplicas y nombres fuera de la escena, sus etiquetas y materiales liberados (la geometría común se queda). */
  #disposeBots() {
    for (const b of this.bots ?? []) {
      b.mesh?.removeFromParent();
      b.label?.removeFromParent();
      b.label?.material.map?.dispose();
      b.label?.material.dispose();
    }
    // this.bots se queda: finishBots() puede leer los golpes tras liberar el juego (vivo); #buildBots lo reemplaza
    for (const h of this.ghostHandles?.values() ?? []) h.dispose();
    this.ghostHandles = null;
  }

  /** Libera material, efectos y réplicas de la partida anterior (o de esta, al cerrar). */
  #disposeFx() {
    this.#disposeBots();
    this.ghostGeo?.dispose();
    this.ghostGeo = null;
    this.skinFx?.dispose();
    this.skinFx = null;
    this.skinHandle?.dispose();
    this.skinHandle = null;
    this.ballMesh?.geometry.dispose();
    for (const m of [this.ballShadow, this.ballGlow]) {
      if (!m) continue;
      m.removeFromParent();
      m.geometry.dispose();
      m.material.map?.dispose();
      m.material.dispose();
    }
    this.ballShadow = this.ballGlow = null;
    if (this.particles) {
      const { mesh, soft } = this.particles;
      for (const m of [mesh, soft]) {
        m.removeFromParent();
        m.material.map?.dispose();
        m.material.dispose();
        m.dispose();
      }
      mesh.geometry.dispose();
      this.particles = null;
    }
    this.waves?.dispose();
    this.waves = null;
    if (this.aimDots) {
      for (const o of [this.aimDots.mesh, this.aimDots.ring]) {
        o.removeFromParent();
        o.geometry.dispose();
        o.material.dispose();
      }
      this.aimDots.mesh.dispose?.();
      this.aimDots = null;
    }
  }

  /** Normal de una pared: el choque solo cambia la componente normal de la velocidad, así que el cambio apunta hacia la bola. */
  #bounceNormal(vx0, vz0, ball) {
    const dx = ball.vx - vx0, dz = ball.vz - vz0;
    const len = Math.hypot(dx, dz);
    return len < 1e-6 ? null : this.#fxNormal.set(dx / len, 0, dz / len);
  }

  #resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    const aspect = w / h;
    this.camera.aspect = aspect;
    if (aspect < 1) {
      this.baseFov = 62;
    } else if (aspect <= 1.85) {
      this.baseFov = 48;
    } else {
      this.baseFov = 42;
    }
    this.camera.fov = this.baseFov + (this.fovKick ?? 0);
    this.camera.updateProjectionMatrix();
  }

  // ---------- cámara ----------

  /** Entrada de La Ruleta (course.cine): la bola da vueltas, cae y su bolsillo se vuelve el hoyo. No se puede jugar. */
  #startCine() {
    this.cineFor = this.course;
    const spec = this.course.cine;
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.cine = createRouletteCine({
      scene: this.scene, container: this.container, view: this.courseView, cup: this.course.cup, number: spec.number,
      text: spec.text, reduced, fixed: !!spec.fixed,
    });
    this.intro = 0;
  }

  #stepCine(realDt) {
    const c = this.cine;
    c.setView((this.container.clientWidth || 1) / (this.container.clientHeight || 1), this.camera.fov);
    c.update(realDt);
    if (c.done) this.#endCine(true);
  }

  /** Cierra la secuencia (acabada o cortada por un hoyo nuevo / dispose). `finished`: la cámara sigue desde donde quedó. */
  #endCine(finished = false) {
    if (!this.cine) return;
    if (finished && this.camPos) this.introFrom = { pos: this.camPos.clone(), look: this.camLook.clone() };
    this.cine.dispose();
    this.cine = null;
    if (finished) this.ballPop = 0;
    // pleno (el 0 elegido y sale el 0): la salida ya es el hoyo, así que el hoyo se da por embocado a 0 golpes
    if (finished && this.course?.cine?.plenary && !this.sunk) {
      this.strokes = 0;
      this.sunk = true;
      this.sunkAt = this.t;
      this.#sunkTimer.start(() => this.onSunk?.(0), 2200);
    }
  }

  /**
   * Tubo de caída (la cueva del volcán): pasada la boca, la cámara espera
   * dentro, frente al tobogán, y mira cómo baja la bola (detrás de la bola
   * quedaría metida en la roca).
   */
  #dropTarget() {
    const tr = this.ball.track;
    const p = tr?.kind === 'tube' ? this.course.portals[tr.i] : null;
    if (!p?.drop || tr.s < tubeTable(p).length * 0.3) return null;
    const pose = ballPose(this.course, this.ball);
    const [bx, bz] = p.b, [ox, oz] = p.out;
    return {
      pos: new THREE.Vector3(bx + ox * 5.5 + oz * 2, 3.2, bz + oz * 5.5 - ox * 2),
      look: new THREE.Vector3(pose.x, pose.y - 0.3, pose.z),
    };
  }

  /** Portal de la cobra por el que va esta bola (La Tumba del Faraón), o null: mientras tanto no se dibuja. */
  #inCobra(ball) {
    return ball.track?.kind === 'tube' && isCobra(this.theme) ? this.course.portals[ball.track.i] : null;
  }

  /**
   * La bola de `who` (el juego o un rival) ha caído en (x, z): si es arena movediza, empieza a hundirse. Solo dibujo: en la
   * física ya ha vuelto al sitio del golpe. Devuelve true si la arena se la traga.
   */
  #startSwallow(who, [x, z]) {
    const pit = inPit(this.course, x, z);
    if (pit?.kind !== 'quicksand') return false;
    who.swallow = { pit, x, z, at: this.t, y: groundHeight(this.course, pit.x, pit.z) };
    this.courseView.swallow?.(pit);
    return true;
  }

  /** Dónde se dibuja la bola que se está tragando la arena, o null. Un tiro nuevo (o apuntar) corta la animación. */
  #swallowPose(who, ball, cut = false) {
    const s = who.swallow;
    if (!s) return null;
    const p = cut || isMoving(ball) ? null : swallowPose(s.pit, s.x, s.z, this.t - s.at, { depth: this.theme.decor.quicksand.depth, ballR: BALL_R, still: reducedMotion() });
    if (p) return Object.assign(p, { y: s.y + p.y });
    who.swallow = null;
    if (!cut && !isMoving(ball)) this.particles.puff(new THREE.Vector3(s.pit.x, s.y, s.pit.z), 0xe6c18a, 10, 0.9, 0.16); // el último «glup»
    return null;
  }

  /** Mientras la arena se traga la bola, la cámara se queda donde está y mira el remolino. */
  #swallowTarget() {
    const s = this.swallow;
    return s && this.camPos ? { pos: this.camPos.clone(), look: new THREE.Vector3(s.pit.x, s.y, s.pit.z) } : null;
  }

  /**
   * Paso por la cobra: el tubo no se ve y la bola tampoco, así que la cámara no la sigue por el aire. Se queda en la boca
   * y, a media travesía, corta a la calle del tesoro, ya colocada detrás de donde va a salir la bola.
   */
  #cobraTarget() {
    const p = this.#inCobra(this.ball);
    if (!p) return void (this.cobraCut = false);
    if (this.ball.track.s < tubeTable(p).length * 0.45) return this.camPos && this.camLook ? { pos: this.camPos.clone(), look: this.camLook.clone() } : null;
    if (!this.cobraCut) {
      this.cobraCut = true;
      this.#cutToFace(p.out);
    }
    return this.#followTarget({ x: p.b[0], z: p.b[1], ground: groundHeight(this.course, ...p.b) });
  }

  /** Colores del paso por un portal: los del tema solo en los de arco y los de recreativa (los demás, morado y naranja, como siempre). */
  #portalFx() {
    const s = this.theme?.decor?.portal;
    const standing = s?.kind === 'arch' || s?.kind === 'mirror' || s?.kind === 'cage'; // en pie, a la altura de su suelo
    return standing || s?.kind === 'arcade' ? { in: s.in, out: s.out, arch: standing } : { in: 0xb46cff, out: 0xffb020, arch: false };
  }

  /**
   * Portal con `face`: la bola sale mirando a otro lado. Un corte seco, ya detrás de la bola y a la altura de la salida;
   * girar o cruzar el hoyo poco a poco marea. En la vista general no se toca la cámara.
   */
  #cutToFace([dx, dz]) {
    this.yaw = this.camYaw = Math.atan2(dx, -dz);
    if (this.overview) return;
    this.portalCut = true;
  }

  /** Modo carrera: detrás de la bola, cerca y baja; la rueda del ratón sigue acercando o alejando. */
  #raceTarget() {
    const fwd = forwardOf(this.camYaw);
    const zoom = this.zoomLevel ?? 1;
    const pose = this.#renderPose();
    const at = new THREE.Vector3(pose.x, pose.ground, pose.z);
    const pos = at.clone().addScaledVector(fwd, -RACE_CAM.dist * zoom);
    pos.y += RACE_CAM.height * (0.5 + 0.5 * zoom);
    const look = at.addScaledVector(fwd, RACE_CAM.ahead);
    look.y += 0.15;
    return { pos, look };
  }

  #followTarget(at = null) {
    if (this.race) return this.#raceTarget();
    const fwd = forwardOf(this.camYaw);
    const isWidescreen = (this.container.clientWidth || 1) >= (this.container.clientHeight || 1);
    const zoom = this.zoomLevel ?? 1;
    const baseDist = (isWidescreen ? 3.5 : FOLLOW_DIST) * zoom;
    const baseHeight = (isWidescreen ? 1.6 : FOLLOW_HEIGHT) * (0.85 + 0.15 * zoom);
    const dist = baseDist + this.power * 0.7;
    // con relieve la cámara sube con el césped; en un looping o un tubo, casi tanto como la bola
    const pose = at ?? this.#renderPose();
    const rise = pose.onTrack ? pose.ground + (pose.y - BALL_R - pose.ground) * 0.75 : pose.ground;
    // fuera de un looping o un tubo la bola está en (ball.x, ball.z): se sigue su posición dibujada
    const bx = pose.onTrack ? this.ball.x : pose.x, bz = pose.onTrack ? this.ball.z : pose.z;
    const pos = new THREE.Vector3(bx, 0, bz).addScaledVector(fwd, -dist);
    pos.y = rise + baseHeight + this.power * 0.35;
    const look = new THREE.Vector3(bx, rise + 0.15, bz).addScaledVector(fwd, LOOK_AHEAD);
    return { pos, look };
  }

  /** Lo que encuadra la vista general: course.view (p. ej. el estadio entero, con su altura en maxY) o el hoyo. */
  #viewBounds() {
    const v = this.course?.view;
    return v ? { maxY: 0, ...v } : this.bounds;
  }

  #overviewTarget() {
    const b = this.#viewBounds();
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    const aspect = (this.container.clientWidth || 1) / (this.container.clientHeight || 1);
    const yaw = this.overviewYaw || 0;
    const pitch = THREE.MathUtils.clamp(this.overviewPitch ?? 0.85, 0.25, 1.35);
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const look = new THREE.Vector3(cx, 0, cz);
    const dist = this.#fitDistance(look, dir, aspect) * (this.zoomLevel ?? 1);
    return { pos: look.clone().addScaledVector(dir, dist), look };
  }

  /**
   * Distancia mínima para que el hoyo entero (sus 8 esquinas, con las paredes
   * y la bandera) quepa en pantalla desde esa dirección, con un margen. Así los
   * hoyos en L y los largos se ven completos en vertical y en horizontal.
   */
  #fitDistance(look, dir, aspect) {
    const vb = this.#viewBounds();
    const key = `${look.x},${look.z},${dir.x.toFixed(3)},${dir.y.toFixed(3)},${dir.z.toFixed(3)},${aspect.toFixed(3)},${this.baseFov},${vb.minX},${vb.maxX},${vb.minZ},${vb.maxZ},${vb.maxY}`;
    if (this.fitCache?.key === key) return this.fitCache.dist;
    const b = this.#viewBounds();
    const cam = new THREE.PerspectiveCamera(this.baseFov ?? 55, aspect, 0.1, 500);
    const corners = [];
    for (const x of [b.minX - 0.4, b.maxX + 0.4]) for (const z of [b.minZ - 0.4, b.maxZ + 0.4]) for (const y of [0, 1.8 + (b.maxY ?? 0)]) corners.push(new THREE.Vector3(x, y, z));
    const fits = (d) => {
      cam.position.copy(look).addScaledVector(dir, d);
      cam.lookAt(look);
      cam.updateMatrixWorld();
      const v = new THREE.Vector3();
      // arriba queda sitio para el marcador y abajo para los botones
      return corners.every((c) => (v.copy(c).project(cam), v.z < 1 && Math.abs(v.x) < 0.9 && v.y < 0.72 && v.y > -0.8));
    };
    let lo = 2, hi = 200;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    this.fitCache = { key, dist: hi };
    return hi;
  }

  #celebrateTarget() {
    const [hx, hz] = this.course.cup;
    const hc = groundHeight(this.course, hx, hz);
    const a = this.camYaw + Math.PI + (this.t - this.sunkAt) * 0.6;
    return { pos: new THREE.Vector3(hx + Math.sin(a) * 2.4, hc + 1.3, hz - Math.cos(a) * 2.4), look: new THREE.Vector3(hx, hc + 0.3, hz) };
  }

  #placeCamera(dt, snap = false) {
    this.#stepZoom(dt, snap);
    let target;
    if (this.cine) {
      // entrada de La Ruleta: la cámara la lleva la secuencia (rouletteCine.js)
      const c = this.cine.camera();
      target = { pos: c.pos.clone(), look: c.look.clone() };
      snap = true;
    } else if (this.intro < 1) {
      // venimos de la secuencia de La Ruleta: el movimiento sale desde donde quedó la cámara (sin corte)
      const a = this.introFrom ?? this.#overviewTarget(), f = this.#followTarget();
      // el modelo trae su propia presentación (course.model.intro): la primera mitad, y luego la de siempre
      const show = this.introFrom ? null : this.introShow, at = show ? Math.max(0, (this.intro - INTRO_SHOW) / (1 - INTRO_SHOW)) : this.intro;
      const k = ease(Math.max(0, (at - (this.introFrom ? 0.05 : 0.35)) / (this.introFrom ? 0.95 : 0.65)));
      if (show && this.intro < INTRO_SHOW) {
        target = { pos: new THREE.Vector3(...show.from).lerp(new THREE.Vector3(...show.to), ease(this.intro / INTRO_SHOW)), look: new THREE.Vector3(...show.look) };
      } else target = { pos: a.pos.clone().lerp(f.pos, k), look: a.look.clone().lerp(f.look, k) };
      snap = true;
    } else if (this.sunk) target = this.#celebrateTarget();
    else if (this.overview) target = this.#overviewTarget();
    else {
      const drop = this.#dropTarget();
      // al entrar en la cueva la cámara salta dentro del volcán de golpe (sin cruzar la roca)
      if (drop && !this.inDrop) snap = true;
      this.inDrop = !!drop;
      target = drop ?? this.#cobraTarget() ?? this.#swallowTarget() ?? this.#followTarget();
      if (this.portalCut) snap = true; // salida de un arco (#cutToFace)
    }
    this.portalCut = false;

    this.camPos ??= target.pos.clone();
    this.camLook ??= target.look.clone();
    if (snap) {
      this.camPos.copy(target.pos);
      this.camLook.copy(target.look);
    } else {
      // en la carrera va casi fija a la bola (a 16 m/s, con 7 se quedaría 2 m atrás); al volver del mapa entra poco a poco
      const close = this.race && !this.overview && !this.sunk;
      this.camRate = close ? Math.min(RACE_CAM.followRate, this.camRate + dt * 25) : 4;
      const k = damp(this.overview ? 4 : close ? this.camRate : 7, dt);
      this.camPos.lerp(target.pos, k);
      this.camLook.lerp(target.look, k);
    }
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    // plano cercano según la distancia: en la vista general (lejos) evita el parpadeo de caras casi juntas
    const reach = this.camPos.distanceTo(this.camLook);
    const fog = this.theme?.fogFollow && this.scene?.fog;
    if (fog) {
      // 6 m: distancia normal de la cámara de juego a lo que mira
      const extra = Math.max(0, reach - 6);
      fog.near = this.theme.fogNear + extra;
      fog.far = this.theme.fogFar + extra * 0.4; // detrás del hoyo la bruma sigue cerrándose
    }
    const near = cameraNear(reach);
    if (Math.abs(this.camera.near - near) > near * 0.05) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
    if (this.trauma > 0.01) {
      const s = this.trauma * this.trauma * 0.09;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.camera.rotation.z += (Math.random() - 0.5) * s * 0.6;
    }
  }

  /** Avisa a la interfaz de los segundos que quedan (null: sin contador). */
  #updateTimer() {
    const dl = this.deadlineTick;
    const left = dl == null || this.sunk || this.timedOut || this.locked ? null : Math.max(0, Math.ceil((dl - this.tick) * DT));
    if (left === this.timerShown) return;
    this.timerShown = left;
    if (left != null && left <= 5 && left > 0) sfx.tick();
    this.onTimer?.(left);
  }

  /** De qué lado suena algo que está en (x, z), visto desde la cámara: -0,8 (izquierda) .. 0,8. */
  #panTo(x, z) {
    const right = forwardOf(this.camYaw + Math.PI / 2);
    return THREE.MathUtils.clamp(((x - this.ball.x) * right.x + (z - this.ball.z) * right.z) / 9, -0.8, 0.8);
  }

  /** Un tentáculo golpea la cubierta (El Barco del Kraken) o cae el rastrillo (La Fortaleza): suena y tiembla según lo cerca que esté la bola. */
  #tentacleHit({ x, z }) {
    if (this.sunk || this.timedOut || this.paused) return;
    if (this.fortSound) {
      const vol = this.fortSound.rastrillo(this.t, x, z, this.ball);
      sfx.obstacle('rastrillo', vol, this.#panTo(x, z));
      if (vol > 0.6 && !reducedMotion()) this.#addShake(0.25 * vol);
      return;
    }
    const near = 1 - THREE.MathUtils.smoothstep(Math.hypot(x - this.ball.x, z - this.ball.z), 2.5, 21);
    if (this.monitor) { // el asterisco se cierra: flojito y sin temblor
      sfx.obstacle('esfinter', 0.45 * near ** 1.5, this.#panTo(x, z));
      return;
    }
    sfx.tentacle(near ** 1.5, this.#panTo(x, z));
    if (near > 0.6 && !reducedMotion()) this.#addShake(0.45 * near); // tiembla poco: se puede apuntar mientras golpea
  }

  #addShake(amount) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /**
   * Nombres de los rivales: si se pisan en pantalla, se ve el del más cercano
   * y los de detrás se desvanecen (al salir todos del tee se amontonaban).
   */
  #declutterLabels() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    const placed = [];
    const v = new THREE.Vector3();
    const list = (this.bots ?? []).filter((b) => b.label.visible).map((b) => ({ b, d: this.camera.position.distanceTo(b.label.position) }));
    list.sort((a, b) => a.d - b.d);
    for (const { b, d } of list) {
      v.copy(b.label.position).project(this.camera);
      const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
      // tamaño aproximado de la etiqueta en pantalla
      const lw = (0.9 / d) * (h / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)))) * 0.75, lh = lw * 0.28;
      const hidden = v.z > 1 || placed.some((p) => Math.abs(p.x - x) < (p.w + lw) / 2 && Math.abs(p.y - y) < (p.h + lh) / 2);
      if (!hidden) placed.push({ x, y, w: lw, h: lh });
      b.labelFade = THREE.MathUtils.lerp(b.labelFade ?? 1, hidden ? 0 : 1, 0.2);
      b.label.material.opacity *= b.labelFade;
    }
  }

  /** Marca del hoyo sobre la bandera; fuera de pantalla se pega al borde con una flecha hacia él. */
  #updateCupMarker() {
    const el = this.cupMarker;
    if (!el) return;
    const c = this.course;
    const show = !c.race && !this.sunk && !this.timedOut && !this.paused && this.intro >= 1 && !this.overview
      && !isMoving(this.ball) && this.distanceToCup() > 2.5;
    if (!show) {
      if (!el.hidden) el.hidden = true;
      return;
    }
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.camera.updateMatrixWorld();
    const v = this.#cupV.set(c.cup[0], this.courseView.flag.pole.position.y + 1.1, c.cup[1]).project(this.camera);
    // detrás de la cámara la proyección sale invertida
    let x = v.z > 1 ? -v.x : v.x, y = v.z > 1 ? -v.y : v.y;
    const M = 0.9;
    const off = v.z > 1 || Math.abs(x) > M || Math.abs(y) > M;
    if (off) {
      const k = M / Math.max(Math.abs(x), Math.abs(y), 1e-6);
      x *= k;
      y *= k;
    }
    // sin pisar el HUD de arriba ni los botones de abajo
    const px = THREE.MathUtils.clamp((x * 0.5 + 0.5) * w, 26, w - 26);
    const py = THREE.MathUtils.clamp((-y * 0.5 + 0.5) * h, 120, h - 130);
    el.hidden = false;
    el.classList.toggle('off', off);
    el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
    el.style.setProperty('--a', `${off ? Math.atan2(-y, x) : Math.PI / 2}rad`);
  }

  // ---------- input ----------

  #executeShot(power, dragTicks = 16, turns = 1) {
    if (power < 0.05 || isMoving(this.ball) || this.sunk || this.timedOut) return;
    if (!this.#raceGo()) return; // modo carrera: nadie tira antes del semáforo
    const shot = quantizeShot(this.yaw, power);
    const v = shotVelocity(shot.yaw, shot.power);
    this.ball.vx = v.vx;
    this.ball.vz = v.vz;
    this.shots.push({ tick: this.tick, ...shot });
    this.aim.push({ d: Math.max(8, dragTicks), t: Math.max(1, turns + this.camTurns) });
    this.camTurns = 0;
    this.strokes++;
    if (this.monitor) { // golpe nuevo: se corta el pitido largo y el muro vuelve a pitar
      this.monitor.reset();
      sfx.cutFlatline();
    }
    sfx.hit(power);
    sfx.skin(this.skin.sfx.set, 'hit', { power });
    if (this.genericFx.hit) {
      this.particles.puff(new THREE.Vector3(this.ball.x, 0.05, this.ball.z), 0x9be37f, 8 + Math.round(power * 10), 1 + power, 0.18);
      this.waves.emit(this.ball.x, this.ball.z, 0xffffff, 0.5 + power * 0.9, 3, surfaceHeight(this.course, this.ball.x, this.ball.z));
    }
    this.skinFx.onHit(power, this.#fxPos.copy(this.ballRoot.position), this.#fxDir.set(v.vx, 0, v.vz).normalize());
    this.squash = 0.2 + power * 0.25;
    this.fovKick = power * 7;
    this.#addShake(power * power * 0.45);
    this.#vibrate(15);
    this.onStroke?.(this.strokes);
  }

  /** Controles elegidos en Ajustes (invertir, sensibilidad, vibración). Se leen en cada gesto. */
  #controls() {
    // se llama en cada movimiento del ratón: solo se recalcula cuando cambian los ajustes
    const c = settings.peek().controls;
    if (c !== this.#ctlSrc) {
      this.#ctlSrc = c;
      this.#ctl = inputFactors(c);
    }
    return this.#ctl;
  }
  #ctlSrc = null;
  #ctl = null;

  /** Vibra solo si el jugador no la ha quitado en Ajustes. */
  #vibrate(pattern) {
    if (settings.peek().controls.vibration) navigator.vibrate?.(pattern);
  }

  #bindInput() {
    const el = this.renderer.domElement;
    el.style.touchAction = 'none';

    this.#onContextMenu = (e) => e.preventDefault();
    el.addEventListener('contextmenu', this.#onContextMenu);

    this.#onPointerLockChange = () => {
      const isLocked = typeof document !== 'undefined' && document.pointerLockElement === el;
      const wasLocked = this.isPointerLocked;
      this.isPointerLocked = isLocked;
      if (wasLocked && !isLocked) this.#resetTouch();
      if (this.container) {
        this.container.classList.toggle('pointer-locked', isLocked);
      }
    };
    this.#onPointerLockError = () => {
      this.isPointerLocked = false;
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('pointerlockchange', this.#onPointerLockChange);
      document.addEventListener('pointerlockerror', this.#onPointerLockError);
    }

    this.#onClickCanvas = (e) => {
      if (this.#skipClick) { this.#skipClick = false; return; } // el toque que saltó la intro no hace nada más
      if (!this.sunk && !this.locked && this.intro >= 1) {
        this.requestPointerLock(e?.pointerType);
      }
    };
    el.addEventListener('click', this.#onClickCanvas);

    this.#onPointerDown = (e) => {
      unlockAudio();
      // con el hoyo acabado, un toque no enciende el ambiente
      if (!this.ambientOn && !this.sunk && !this.timedOut && !this.locked) {
        this.ambientOn = true;
        setAmbient(this.theme.sound);
      }
      // fuera del vivo, un toque durante la intro la termina; se evalúa antes del golpe y lo consume
      if (!this.paused && this.course && !this.cine && introSkipAction({ live: this.live, intro: this.intro, skipEnabled: INTRO_SKIP }) === 'skip') {
        this.intro = 1;
        this.#placeCamera(1, true);
        this.#skipClick = e.pointerType === 'mouse';
        return;
      }
      if (this.paused || !this.course || this.sunk || this.timedOut || this.locked || this.intro < 1) return;
      if (this.overview) {
        // En la vista completa del mapa no se tira: con el dedo se gira la maqueta
        // dos dedos: pellizco (zoom de la maqueta)
        if (e.pointerType !== 'mouse' && this.#beginTouch(e) === 'start') {
          this.drag = { id: e.pointerId, shoot: false, x: e.clientX, y: e.clientY, yaw: this.yaw, lastTick: this.yaw, start: this.tick, turns: 0, dir: 0 };
        }
        return;
      }

      const isMouse = e.pointerType === 'mouse';
      if (this.race) {
        this.#grabWheel(e, isMouse);
        return;
      }
      if (isMouse) {
        // Bloquear puntero en pantalla para no salir de ventana ni pasar a otros monitores
        this.requestPointerLock(e.pointerType);
        if (e.button === 0) {
          if (isMoving(this.ball)) return;
          // NOTA: NO llamamos a setPointerCapture en ratón porque en Pointer Lock lanza InvalidStateError
          this.charging = true;
          this.chargeStartTick = this.tick;
          this.mouseTurns = 0;
          this.chargeAnchor = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            baseYaw: this.yaw,
            lastTick: this.yaw,
            dir: 0,
            startPower: this.power,
            dragY: 0,
            userAdjusted: false,
          };
          if (!this.aimStartTick) this.aimStartTick = this.tick;
        } else if (e.button === 2) {
          if (this.charging || this.power > 0) {
            this.#cancelAim({ keepDrag: true });
          } else {
            this.orbiting = true;
            this.orbitAnchorX = e.clientX;
          }
        }
      } else {
        // segundo dedo: pellizco (si se estaba cargando, la carga se cancela sin tirar)
        if (this.#beginTouch(e) !== 'start') return;
        // solo se carga el tiro si el dedo empieza en la bola; si no, es la cámara
        const shoot = !isMoving(this.ball) && this.#touchesBall(e.clientX, e.clientY);
        // phase/maxDist: zona muerta y cancelar volviendo a la bola (gestureRules)
        this.drag = { id: e.pointerId, shoot, x: e.clientX, y: e.clientY, yaw: this.yaw, lastTick: this.yaw, start: this.tick, turns: 0, dir: 0, maxDist: 0, phase: 'idle' };
        if (shoot) this.#vibrate(6);
      }
    };

    this.#onPointerMove = (e) => {
      if (this.paused) return;
      const f = this.#controls();
      const isMouse = e.pointerType === 'mouse';
      if (this.race && !this.overview) {
        // modo carrera: solo el volante (ni apuntar, ni girar la cámara, ni pellizco)
        const w = this.wheel;
        if (w?.id !== e.pointerId) return;
        if (isMouse && !(e.buttons & 1)) { // el botón se soltó fuera de la ventana: no llegó el pointerup
          this.wheel = null;
          return;
        }
        turnWheel(w, isMouse ? (e.movementX ?? 0) : e.clientX - w.x);
        w.x = e.clientX;
        return;
      }
      if (isMouse) {
        const isLocked = typeof document !== 'undefined' && document.pointerLockElement === el;
        if (this.overview) {
          const dx = e.movementX ?? (this.lastMouseX != null ? e.clientX - this.lastMouseX : 0);
          const dy = e.movementY ?? (this.lastMouseY != null ? e.clientY - this.lastMouseY : 0);
          this.lastMouseX = e.clientX;
          this.lastMouseY = e.clientY;
          this.overviewYaw = (this.overviewYaw || 0) + dx * 0.004 * f.camX;
          this.overviewPitch = THREE.MathUtils.clamp((this.overviewPitch ?? 0.85) - dy * 0.003 * f.camY, 0.25, 1.35);
          return;
        }
        if (this.orbiting) {
          const mx = e.movementX ?? 0;
          if (isLocked) {
            this.orbitYaw = (this.orbitYaw || 0) + (mx * 2.8 * f.camX) / (el.clientWidth || 1);
          } else {
            const dx = e.clientX - this.orbitAnchorX;
            this.orbitYaw = (dx * 2.8 * f.camX) / (el.clientWidth || 1);
          }
          return;
        }
        if (this.charging && this.chargeAnchor) {
          const ca = this.chargeAnchor;
          const h = el.clientHeight || 1, w = el.clientWidth || 1;
          const my = e.movementY ?? 0;
          ca.dragY = (ca.dragY || 0) + my;
          const dy = isLocked ? ca.dragY : (e.clientY - ca.y);
          this.lastMouseY = e.clientY;
          this.lastMouseX = e.clientX;

          // Si el jugador desplaza el ratón verticalmente (> 3px), pasamos a calibración manual de fuerza
          if (Math.abs(isLocked ? ca.dragY : dy) > 3) {
            ca.userAdjusted = true;
            const baseP = ca.startPower || 0;
            this.power = dragPower({ base: baseP, dy, factor: f.power, h });
          }

          // Ajuste simultáneo de dirección horizontal con el ratón
          const mx = isLocked ? (e.movementX ?? 0) : (e.clientX - (ca.px ?? ca.x));
          if (mx !== 0) {
            if (Math.sign(mx) !== ca.dir) {
              if (ca.dir) this.mouseTurns = (this.mouseTurns || 0) + 1;
              ca.dir = Math.sign(mx);
            }
            ca.baseYaw += (mx * 2.2 * (1 - 0.65 * this.power) * f.aim) / w;
            ca.px = e.clientX;
            this.yaw = ca.baseYaw;
          }
          // sin sonido al girar mientras apuntas con el ratón (la vista también gira)
          ca.lastTick = this.yaw;
          this.#chargeTone();
          if (this.power >= 1 && !this.fullPower) {
            sfx.full();
          }
          this.fullPower = this.power >= 1;
          this.onAim?.(this.power);
          return;
        }
        // Apuntado libre al mover el cursor sin pulsar botones
        if (!isMoving(this.ball) && !this.sunk && this.intro >= 1) {
          const dx = e.movementX ?? (this.lastMouseX != null ? e.clientX - this.lastMouseX : 0);
          this.lastMouseX = e.clientX;
          if (dx !== 0) {
            if (Math.sign(dx) !== this.mouseDir) {
              if (this.mouseDir) this.mouseTurns = (this.mouseTurns || 0) + 1;
              this.mouseDir = Math.sign(dx);
            }
            const sens = 0.0032 * f.aim;
            this.yaw += dx * sens;
            // sin sonido: girar la vista moviendo el ratón (apuntado libre) no suena
            this.lastMouseTick = this.yaw;
          }
        }
      } else {
        // pellizco: la distancia entre los dos dedos lleva el zoom (con los límites de cada vista)
        const z = pinchMove(this, this.#touches, e.pointerId, { x: e.clientX, y: e.clientY }, this.overview);
        if (z != null) {
          this.#zoomTarget = z;
          return;
        }
        const d = this.drag;
        if (!d || e.pointerId !== d.id) return;
        const h = el.clientHeight || 1, w = el.clientWidth || 1;
        if (this.overview) {
          // en la vista de mapa el dedo gira la maqueta (no toca el apuntado)
          this.overviewYaw = (this.overviewYaw || 0) - (e.clientX - (d.px ?? d.x)) * (5 / w) * f.camX;
          this.overviewPitch = THREE.MathUtils.clamp((this.overviewPitch ?? 0.85) + (e.clientY - (d.py ?? d.y)) * (2.5 / h) * f.camY, 0.25, 1.35);
          d.px = e.clientX;
          d.py = e.clientY;
          return;
        }
        if (!d.shoot) {
          // cámara: a los lados gira alrededor de la bola (el zoom es con el pellizco)
          const dx = e.clientX - (d.px ?? d.x);
          if (dx && Math.sign(dx) !== d.dir) {
            if (d.dir) this.camTurns++;
            d.dir = Math.sign(dx);
          }
          d.yaw -= (dx * 3.2 * f.camX) / w;
          d.px = e.clientX;
          this.yaw = d.yaw;
          return; // mover la cámara no hace sonido
        }
        const canShoot = !isMoving(this.ball);
        // zona muerta y «suelta aquí para cancelar»: fuera de la fase de apuntar la fuerza es 0
        // (el arco y la barra desaparecen) y al entrar en la de cancelar hay una vibración corta
        const dist = Math.hypot(e.clientX - d.x, e.clientY - d.y);
        d.maxDist = Math.max(d.maxDist || 0, dist);
        const phase = touchAimPhase({ dist, maxDist: d.maxDist });
        if (phase !== d.phase) {
          if (phase === 'cancel') {
            this.#vibrate(8);
            // el CSS de .aim-cancel lo pinta junto a la barra de fuerza
            this.container?.style.setProperty('--aim-cancel-label', JSON.stringify(t('common.aimCancel')));
          }
          d.phase = phase;
          this.container?.classList.toggle('aim-cancel', phase === 'cancel');
        }
        const raw = canShoot ? dragPower({ dy: e.clientY - d.y, factor: f.power, h }) : 0;
        this.power = aimPower({ phase, raw });
        const dx = e.clientX - (d.px ?? d.x);
        if (dx && Math.sign(dx) !== d.dir) {
          if (d.dir) d.turns++;
          d.dir = Math.sign(dx);
        }
        d.yaw += (dx * 2.4 * (1 - 0.65 * this.power) * f.aim) / w;
        d.px = e.clientX;
        this.yaw = d.yaw;
        // sin sonido al girar mientras apuntas con el dedo (móvil)
        d.lastTick = this.yaw;
        this.#chargeTone();
        if (this.power >= 1 && !this.fullPower) {
          sfx.full();
          this.#vibrate(12);
        }
        this.fullPower = this.power >= 1;
        this.onAim?.(this.power);
      }
    };

    this.#onPointerUp = (e) => {
      const isMouse = e.pointerType === 'mouse';
      if (this.wheel?.id === e.pointerId && (!isMouse || e.button === 0)) {
        this.wheel = null; // soltar: rueda y frena sola
        return;
      }
      if (this.paused || this.overview) {
        if (!isMouse) touchUp(this, this.#touches, e.pointerId, true); // sin tiro, pero sin dejarlo colgado
        return;
      }
      if (isMouse) {
        if (e.button === 0 && this.charging) {
          if (el.hasPointerCapture?.(e.pointerId)) {
            try { el.releasePointerCapture(e.pointerId); } catch {}
          }
          const power = this.power;
          const dragTicks = Math.max(12, this.tick - this.chargeStartTick);
          const turns = Math.max(1, this.mouseTurns || 1);
          this.charging = false;
          this.chargeAnchor = null;
          this.power = 0;
          this.fullPower = false;
          setCharge(0);
          this.onAim?.(0);
          this.aimDots.hide();
          if (power >= 0.04) {
            this.#executeShot(power, dragTicks, turns);
          }
          this.mouseTurns = 0;
        } else if (e.button === 2) {
          this.orbiting = false;
          this.orbitYaw = 0;
        }
      } else {
        const d = touchUp(this, this.#touches, e.pointerId, false);
        if (!d) return;
        const power = this.power;
        this.#cancelAim();
        // toque corto (zona muerta), vuelta a la bola o fuerza por debajo del mínimo táctil: no tira
        if (touchReleaseShoots({ phase: d.phase, power })) this.#executeShot(power, this.tick - d.start, d.turns);
      }
    };

    this.#onPointerCancel = (e) => {
      if (e.pointerType === 'mouse') {
        // Al entrar en pointer lock o cambiar captura, el navegador emite pointercancel en mouse.
        // No cancelamos el tiro en ratón por este evento de transición.
        return;
      }
      if (this.wheel?.id === e.pointerId) this.wheel = null;
      if (touchGone(this, this.#touches, e.pointerId)) this.#cancelAim();
    };

    // Rueda y trackpad: siempre zoom (en juego y en la vista del mapa), proporcional a deltaY y
    // suavizado en #placeCamera. La fuerza en ordenador es con el arrastre del ratón (tarea 7).
    this.#onWheel = (e) => {
      e.preventDefault();
      if (this.paused) return;
      this.#zoomTarget = wheelZoom(this.#zoomGoal(), e, this.overview);
    };

    this.#onKeyDown = (e) => {
      if (this.race && isDriveKey(e.code) && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName ?? '')) {
        if (e.ctrlKey || e.metaKey || e.altKey || this.paused || this.overview || this.sunk || this.timedOut || this.locked) return;
        e.preventDefault(); // las flechas moverían la página
        this.driveKeys.press(e.code);
        if (this.driveKeys.gas) this.onDrive?.();
        return;
      }
      if (e.code === 'Space') {
        if (!this.sunk && this.intro >= 1) {
          e.preventDefault();
          this.setOverview(!this.overview);
        }
      } else if (e.code === 'Escape') {
        e.preventDefault();
        if (this.overview) {
          this.setOverview(false);
          return;
        }
        if (this.charging || this.power > 0) this.#cancelAim({ keepDrag: true });
        this.exitPointerLock();
        this.onOpenSettings?.();
      }
    };

    this.#onKeyUp = (e) => this.driveKeys?.release(e.code);

    // Avisos del navegador (permiso, notificación, cambio de app): pueden comerse el pointerup.
    this.#onBlur = () => this.#resetInput();
    this.#onVisibility = () => { if (document.hidden) this.#resetInput(); };
    this.#onPageHide = () => this.#resetInput();
    // Captura perdida del dedo que lleva el drag sin haber llegado pointerup (el pointerup normal llega antes)
    this.#onLostCapture = (e) => {
      if (this.wheel?.id === e.pointerId && e.pointerType !== 'mouse') this.wheel = null;
      if (touchGone(this, this.#touches, e.pointerId)) this.#resetInput();
    };
    // Tipo del último puntero en toda la página: main.js pide pointer lock en clics sin pasar el evento
    this.#onAnyPointerDown = (e) => { this.#lastPointerType = e.pointerType || ''; };
    window.addEventListener('pointerdown', this.#onAnyPointerDown, true);

    el.addEventListener('pointerdown', this.#onPointerDown);
    window.addEventListener('pointermove', this.#onPointerMove);
    window.addEventListener('pointerup', this.#onPointerUp);
    window.addEventListener('pointercancel', this.#onPointerCancel);
    el.addEventListener('wheel', this.#onWheel, { passive: false });
    window.addEventListener('keydown', this.#onKeyDown);
    window.addEventListener('keyup', this.#onKeyUp);
    window.addEventListener('blur', this.#onBlur);
    window.addEventListener('pagehide', this.#onPageHide);
    el.addEventListener('lostpointercapture', this.#onLostCapture);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.#onVisibility);
    }
    // iOS Safari: sin zoom de página con dos dedos (en el canvas; detach los quita y attach los vuelve a poner)
    this.#unblockGestures = blockPageGestures(el);
  }

  /** Modo carrera: pulsar en cualquier sitio acelera y fija ahí el centro del volante. Un segundo dedo no cuenta. */
  #grabWheel(e, isMouse) {
    const el = this.renderer.domElement;
    if (isMouse) {
      this.requestPointerLock(e.pointerType);
      if (e.button !== 0) return;
    } else {
      // el dedo anterior manda mientras siga puesto; si se fue sin avisar (sin captura), lo sustituye el nuevo
      if (this.wheel && this.wheel.id !== e.pointerId && el.hasPointerCapture?.(this.wheel.id)) return;
      try { el.setPointerCapture?.(e.pointerId); } catch { /* sin captura: los eventos llegan por window */ }
    }
    this.wheel = grabWheel({ id: e.pointerId, x: e.clientX, width: el.clientWidth, aim: this.#controls().aim });
    this.onDrive?.();
  }

  /** Toque nuevo en el canvas: descarta un gesto colgado y captura el dedo. 'start' = drag de un dedo, 'pinch' = pellizco. */
  #beginTouch(e) {
    return beginTouch(this, this.#touches, this.renderer.domElement, e.pointerId, { x: e.clientX, y: e.clientY }, {
      reset: () => this.#resetInput(),
      cancelAim: () => this.#cancelAim(),
      zoom: this.#zoomGoal(),
    });
  }

  /** Zoom del que parten la rueda y el pellizco: el objetivo si se está moviendo, si no el actual. */
  #zoomGoal() {
    return this.#zoomTarget ?? this.zoomLevel ?? 1;
  }

  /** Un fotograma del suavizado del zoom (rueda y pellizco). */
  #stepZoom(dt, snap) {
    if (this.#zoomTarget == null) return;
    const goal = clampZoom(this.#zoomTarget, this.overview);
    this.zoomLevel = snap ? goal : approachZoom(this.zoomLevel ?? 1, goal, dt);
    if (this.zoomLevel === goal) this.#zoomTarget = null;
  }

  #unbindInput() {
    this.exitPointerLock();
    if (typeof document !== 'undefined') {
      if (this.#onPointerLockChange) document.removeEventListener('pointerlockchange', this.#onPointerLockChange);
      if (this.#onPointerLockError) document.removeEventListener('pointerlockerror', this.#onPointerLockError);
    }
    const el = this.renderer?.domElement;
    if (el) {
      if (this.#onClickCanvas) el.removeEventListener('click', this.#onClickCanvas);
      if (this.#onContextMenu) el.removeEventListener('contextmenu', this.#onContextMenu);
      if (this.#onPointerDown) el.removeEventListener('pointerdown', this.#onPointerDown);
      if (this.#onWheel) el.removeEventListener('wheel', this.#onWheel);
      if (this.#onLostCapture) el.removeEventListener('lostpointercapture', this.#onLostCapture);
    }
    if (this.#onPointerMove) window.removeEventListener('pointermove', this.#onPointerMove);
    if (this.#onPointerUp) window.removeEventListener('pointerup', this.#onPointerUp);
    if (this.#onPointerCancel) window.removeEventListener('pointercancel', this.#onPointerCancel);
    if (this.#onKeyDown) window.removeEventListener('keydown', this.#onKeyDown);
    if (this.#onKeyUp) window.removeEventListener('keyup', this.#onKeyUp);
    if (this.#onBlur) window.removeEventListener('blur', this.#onBlur);
    if (this.#onPageHide) window.removeEventListener('pagehide', this.#onPageHide);
    if (this.#onAnyPointerDown) window.removeEventListener('pointerdown', this.#onAnyPointerDown, true);
    if (this.#onVisibility && typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.#onVisibility);
    this.#unblockGestures?.();
    this.#unblockGestures = null;
    this.#touches.clear();
  }

  #predictPath() {
    const fwd = forwardOf(this.yaw);
    const sim = { x: this.ball.x, z: this.ball.z, vx: fwd.x * this.power * MAX_SHOT_SPEED, vz: fwd.z * this.power * MAX_SHOT_SPEED };
    const pts = [];
    const maxLen = 1.2 + this.power * 4.5;
    let travelled = 0, sinceBounce = -1, lastX = sim.x, lastZ = sim.z, acc = 0;
    const course = { ...this.course, spinners: [] }; // la previsión ignora las aspas
    for (let i = 0; i < 1200 && travelled < maxLen; i++) {
      const r = step(course, this.segs, sim, this.t, DT);
      const d = r.portal >= 0 ? 0 : Math.hypot(sim.x - lastX, sim.z - lastZ);
      travelled += d;
      acc += d;
      lastX = sim.x;
      lastZ = sim.z;
      if (acc >= 0.22) {
        acc = 0;
        const p = ballPose(this.course, sim);
        pts.push({ x: p.x, y: p.y - BALL_R, z: p.z });
      }
      if (r.hit > 0 && sinceBounce < 0) sinceBounce = 0;
      if (sinceBounce >= 0 && (sinceBounce += d) > 1) break;
      if (r.sunk || !isMoving(sim)) break;
    }
    return pts;
  }

  #tickBots() {
    this.#disqualifyLateBots(this.tick);
    for (const b of this.bots) {
      // dónde estaba antes del paso, para dibujarla entre pasos (ver #renderPose)
      const p = ballPose(this.course, b.ball);
      b.prevPose ??= { x: 0, y: 0, z: 0 };
      b.prevPose.x = p.x;
      b.prevPose.y = p.y;
      b.prevPose.z = p.z;
      // modo carrera: el que ya ha llegado sigue rodando hasta pararse
      if (this.race && b.finishTick != null && isMoving(b.ball)) driveStep(this.course, this.segs, b.ball, COAST, DT);
      const r = b.tick(this.t, DT);
      if (!r) continue;
      if (this.race && b.lap && b.finishTick == null && b.lap.update(b.ball.x, b.ball.z)) {
        // cruza la meta: se acaba su carrera
        Object.assign(b, { finishTick: this.tick, done: true });
        this.onRival?.(b.player, { strokes: b.strokes, sunk: true, done: true, dq: false, raceTime: this.raceSeconds() });
      }
      const dx = b.ball.x - this.ball.x, dz = b.ball.z - this.ball.z;
      const dist = Math.hypot(dx, dz);
      const right = forwardOf(this.camYaw + Math.PI / 2);
      const pan = THREE.MathUtils.clamp((dx * right.x + dz * right.z) / 4, -1, 1);
      if (r.shot) {
        sfx.rivalHit(dist, pan);
        if (this.genericFx.hit) this.particles.puff(new THREE.Vector3(b.ball.x, 0.05, b.ball.z), 0x9be37f, 8 + Math.round(r.shot * 10), 1 + r.shot, 0.18);
      }
      if (r.portal >= 0) this.particles.puff(new THREE.Vector3(b.ball.x, this.#portalFx().arch ? b.mesh.position.y : 0.1, b.ball.z), this.#portalFx().out, 8, 1.2, 0.16);
      const gulped = !!r.lava && this.#startSwallow(b, r.lava);
      if (r.lava) this.particles.puff(new THREE.Vector3(r.lava[0], 0, r.lava[1]), gulped ? 0xd9b074 : r.pit ? 0x2a2420 : r.water ? 0x9fe8ff : 0xffa030, 10, 1.6, 0.12);
      if (r.bumper < 0 && r.hit > 2 && !r.shot) {
        if (this.genericFx.wall) this.particles.puff(new THREE.Vector3(b.ball.x, b.mesh.position.y, b.ball.z), 0xf3e3c3, 5, 0.8, 0.14);
      }
      if (r.sunk) {
        b.sunk = true;
        if (!this.live) this.#noteSunk(this.tick);
        else if (b.remote) this.#noteSunk(r.sunkTick ?? this.tick);
        sfx.rivalCup(pan);
        this.particles.puff(new THREE.Vector3(b.ball.x, 0.1, b.ball.z), new THREE.Color(b.player.color).getHex(), 12, 1.2, 0.18);
      }
      if (r.shot || r.finished) this.onRival?.(b.player, { strokes: b.strokes, sunk: !!r.sunk, done: b.done, dq: !!b.dq });
    }
  }

  /** ¿Va a entrar en el próximo medio segundo un golpe largo? Para la cámara lenta. */
  #willSinkSoon() {
    if (!this.course || this.sunk || this.course.race || !isMoving(this.ball)) return false;
    const speed = Math.hypot(this.ball.vx, this.ball.vz);
    if (speed < 1.2 || this.distanceToCup() > 1.8) return false;
    const sim = { ...this.ball };
    for (let i = 1; i <= 60; i++) if (step(this.course, this.segs, sim, this.t + i * DT, DT).sunk) return true;
    return false;
  }

  // ---------- bucle ----------

  #frame() {
    const perfFirst = PERF && this.perfFirst;
    if (perfFirst) {
      this.perfFirst = false;
      perf.mark('frame1:start', { gl: perf.gl(this.renderer, 'frame1:start') });
    }
    const now = performance.now();
    this.resGov.tick(now);
    const realDt = Math.min(this.clock.getDelta(), 0.1);
    if (this.course?.cine && this.courseView && this.cineFor !== this.course && this.intro < 1) this.#startCine();
    if (this.cine) { if (!this.paused) this.#stepCine(realDt); }
    else if (this.intro < 1) this.intro = Math.min(1, this.intro + realDt / (this.introFrom ? INTRO_SECONDS * 1.5 : this.introShow ? INTRO_SECONDS / (1 - INTRO_SHOW) : INTRO_SECONDS));
    if (this.intro >= 1) this.introFrom = null;
    this.timeScale += ((this.#willSinkSoon() ? SLOWMO : 1) - this.timeScale) * damp(this.timeScale > 0.6 ? 14 : 5, realDt);
    // la cámara lenta solo estira el tiempo: la física sigue a paso fijo y el servidor ve los mismos pasos
    const dt = realDt * this.timeScale;
    this.acc += dt;
    while (this.acc >= DT) {
      // modo carrera: en pausa se para todo (crono y rivales)
      if (this.race && this.paused) {
        this.acc = 0;
        break;
      }
      this.acc -= DT;
      this.tick++;
      this.t = this.tick * DT;
      if (this.live ? this.tick >= this.botStartTick + (this.course?.cine ? CINE_TICKS : 0) : this.intro >= 1 && !this.locked && this.#raceGo()) this.#tickBots();
      if (this.race && !this.sunk && !this.timedOut && this.race.goTick != null && this.raceSeconds() > (this.course.race.timeLimit ?? 480)) this.#timeUp();
      // se acabó el tiempo: lo que entre en el paso del límite aún vale
      if (!this.sunk && !this.timedOut && this.deadlineTick != null && this.tick > this.deadlineTick) this.#timeUp();
      this.#keepPrevPose();
      // modo carrera: pasada la meta la bola sigue rodando hasta pararse (no cae en ningún hoyo)
      if (this.race && this.sunk && isMoving(this.ball)) driveStep(this.course, this.segs, this.ball, COAST, DT);
      if (this.sunk || this.paused || this.timedOut) continue;
      const wasMoving = isMoving(this.ball);
      const vx0 = this.ball.vx, vz0 = this.ball.vz;
      // se simula también con la bola parada: un aspa puede empujarla
      const r = this.race ? this.#driveBall() : step(this.course, this.segs, this.ball, this.t, DT);
      const pose = ballPose(this.course, this.ball);
      const pos = this.#pos.set(pose.x, pose.y, pose.z);
      if (r.portal >= 0) {
        this.cyberFx?.onPortal(r.portal);
        const p = this.course.portals[r.portal];
        this.skinFx.onPortal(this.#fxPos.set(p.a[0], surfaceHeight(this.course, p.a[0], p.a[1]) + BALL_R, p.a[1]), pos);
      }
      if (r.portal >= 0 && this.course.portals[r.portal].tube) {
        // entra en un tubo: la bola viaja por dentro y la cámara la sigue
        sfx.portal();
        this.particles.puff(pos, isCobra(this.theme) ? 0xffcf5a : 0x9be37f, 10, 1.2, 0.16);
      } else if (r.portal >= 0) {
        const p = this.course.portals[r.portal];
        sfx.portal();
        const fx = this.#portalFx();
        const ya = fx.arch ? groundHeight(this.course, p.a[0], p.a[1]) : 0;
        this.particles.puff(new THREE.Vector3(p.a[0], ya + 0.1, p.a[1]), fx.in, 14, 1.6, 0.2);
        this.particles.puff(pos, fx.out, 14, 1.6, 0.2);
        this.waves.emit(p.b[0], p.b[1], fx.out, 1.4, 2, fx.arch ? groundHeight(this.course, p.b[0], p.b[1]) : 0);
        if (p.face) this.#cutToFace(p.face);
        else {
          // la cámara salta con la bola en vez de cruzar el campo
          const jump = new THREE.Vector3(p.b[0] - p.a[0], 0, p.b[1] - p.a[1]);
          this.camPos?.add(jump);
          this.camLook?.add(jump);
        }
        this.#addShake(0.25);
        this.#vibrate(20);
      }
      if (r.launch) {
        // sale volando por el labio de la rampa
        this.skinFx.onLaunch(pos);
        sfx.boost();
        this.particles.puff(pos, 0xffb020, 10, 1.4, 0.16);
        this.squash = Math.max(this.squash, 0.2);
        this.#addShake(0.15);
        this.#vibrate(12);
      }
      if (r.landed && !r.lava) {
        this.skinFx.onLand(pos, Math.min(1, r.impact / 6));
        if (this.monitor) sfx.clash('aterriza', Math.min(9, r.impact * 1.6));
        else sfx.wall(Math.min(9, r.impact * 1.6));
        this.particles.puff(new THREE.Vector3(pose.x, pose.ground + 0.03, pose.z), 0x8a7470, 8, 1, 0.16);
        this.squash = Math.max(this.squash, Math.min(0.3, r.impact * 0.08));
        this.#addShake(Math.min(0.3, r.impact * 0.06));
      }
      // monitor: pita con cualquier toque, también flojo; las setas y las caídas tienen su sonido
      if (r.lava) this.monitor?.fall(this.t);
      else if (this.monitor?.wall(r.bumper >= 0 ? 0 : r.hit, this.t)) sfx.wall(r.hit);
      // r.lava: dónde ha caído (agujero, fuera, agua o lava); la bola ya está de vuelta en su sitio
      if (r.lava) this.skinFx.onHazard(r.pit ? 'pit' : r.outside ? 'outside' : r.water ? 'water' : 'lava', this.#fxPos.set(r.lava[0], surfaceHeight(this.course, r.lava[0], r.lava[1]) + BALL_R, r.lava[1]));
      if (r.pit) {
        // cae a un agujero: polvo en el borde y vuelve a su sitio
        const [lx, lz] = r.lava;
        const foso = this.fortSound?.foso?.(lx, lz); // La Tumba del Faraón: arena que traga o abismo
        if (foso) sfx.splash(foso);
        else sfx.fall();
        this.particles.puff(new THREE.Vector3(lx, 0, lz), foso === 'traga' ? 0xd9b074 : 0x6b5a4a, 14, 1.6, 0.2);
        // la arena movediza se la traga poco a poco; la onda del sitio del golpe sale cuando reaparece
        if (!this.#startSwallow(this, r.lava)) this.waves.emit(this.ball.x, this.ball.z, 0xffffff, 1.2, 2);
        this.#addShake(0.25);
        this.#vibrate([20, 30, 20]);
        this.onFall?.();
      } else if (r.outside) {
        // saltó por encima del muro de fuera: vuelve a su sitio
        const [lx, lz] = r.lava;
        if (this.fortSound) sfx.splash('mar'); // fuera de la fortaleza solo hay mar
        else sfx.fall();
        this.particles.puff(new THREE.Vector3(lx, 0, lz), 0x8fbf5a, 12, 1.6, 0.18);
        this.#addShake(0.2);
        this.#vibrate([20, 30, 20]);
        this.onOut?.();
      } else if (r.water) {
        // cae al río: salpica y vuelve a su sitio
        const [lx, lz] = r.lava;
        if (this.fortSound) sfx.splash(this.fortSound.agua(lx, lz));
        else sfx.fall();
        this.particles.puff(new THREE.Vector3(lx, 0, lz), 0x9fe8ff, 18, 2, 0.16);
        this.waves.emit(lx, lz, 0x7fdcff, 1.2, 2.2);
        this.#addShake(0.25);
        this.#vibrate([20, 30, 20]);
        this.onWater?.();
      } else if (r.lava) {
        // se quema en la lava: chispas y humo donde ha caído y vuelve a su sitio
        const [lx, lz] = r.lava;
        const at = new THREE.Vector3(lx, 0, lz);
        sfx.lava();
        this.particles.puff(at, 0xffa030, 18, 2.2, 0.14);
        this.particles.puff(at.clone().setY(0.2), 0x3a3036, 10, 1.2, 0.35);
        this.waves.emit(lx, lz, 0xff6a1a, 1.2, 2.2);
        this.#addShake(0.35);
        this.#vibrate([40, 30, 40]);
        this.onLava?.();
      }
      if (r.tree >= 0) {
        // la bola da en el tronco del roble: golpe seco y caen hojas de la copa
        const tr = this.course.trees[r.tree];
        if (!this.monitor) sfx.wall(Math.max(4, r.hit));
        this.particles.puff(pos, 0xc8a070, 8, 1.4, 0.12);
        this.particles.puff(new THREE.Vector3(tr.x, tr.h + 1.4, tr.z), this.theme.decor?.deadTree ? 0xb48cff : 0x6fbf45, 22, 2.2, 0.2);
        this.squash = Math.max(this.squash, 0.2);
        this.#addShake(0.2);
        this.#vibrate(15);
      } else if (r.bumper >= 0) {
        this.courseView.bumpers[r.bumper].userData.squash = 0.18;
        this.cyberFx?.onBumper(r.bumper);
        sfx.bumper();
        this.skinFx.onBumper(pos);
        if (this.genericFx.wall) {
          this.particles.puff(pos, 0xffffff, 6, 1.2, 0.15);
          const b = this.course.bumpers[r.bumper];
          this.waves.emit(b.x, b.z, 0xffffff, b.r * 3, 3.5, groundHeight(this.course, b.x, b.z));
        }
        this.squash = Math.max(this.squash, 0.15);
        this.#addShake(Math.min(0.3, r.hit * 0.04));
      } else if (r.hit > 2) {
        if (this.fortSound) sfx.clash(this.fortSound.choque(this.t, this.ball), r.hit);
        else if (!this.monitor) sfx.wall(r.hit);
        const wallPower = Math.min(1, r.hit / 8);
        sfx.skin(this.skin.sfx.set, 'wall', { power: wallPower });
        this.skinFx.onWall(wallPower, pos, this.#bounceNormal(vx0, vz0, this.ball) ?? this.#fxNormal.set(0, 1, 0));
        this.courseView.hitWall?.(pos.x, pos.z, wallPower); // muro de neón (glitch) o de hielo (grietas y esquirlas)
        if (this.genericFx.wall) this.particles.puff(pos, 0xf3e3c3, 5, 0.8, 0.14);
        this.squash = Math.max(this.squash, Math.min(0.25, r.hit * 0.03));
        if (r.hit > 4) {
          this.#vibrate(8);
          this.#addShake(Math.min(0.35, (r.hit - 4) * 0.06));
        }
      }
      // el hoyo tiene borde: suena el golpe contra el canto y, si al final se sale, "¡uy!"
      const toCup = Math.hypot(this.ball.x - this.course.cup[0], this.ball.z - this.course.cup[1]);
      if (r.lip) {
        sfx.lip();
        this.particles.puff(pos, 0xffffff, 4, 0.8, 0.1);
        this.#addShake(0.1);
        this.lipped = true;
      }
      if (this.lipped && !r.sunk && !this.ball.cup && toCup > CUP_R + 0.1) {
        this.lipped = false;
        this.skinFx.onLip(pos);
        if (this.genericFx.lip) this.particles.puff(pos, 0xffffff, 6, 1, 0.12);
        this.onLip?.();
      }
      const sand = inSand(this.course, this.ball.x, this.ball.z);
      if (sand && !this.wasInSand && wasMoving) {
        sfx.sand();
        this.particles.puff(pos, this.theme?.sandMoss ? 0xc9dba6 : 0xf0d58a, 14, 1.6, 0.2);
      }
      this.wasInSand = sand;
      this.skinFx.onSurface(sand ? 'sand' : onIce(this.course, this.ball.x, this.ball.z) ? 'ice' : 'grass');
      const boost = !!onBoost(this.course, this.ball.x, this.ball.z);
      if (boost && !this.wasOnBoost) {
        this.skinFx.onBoost(pos);
        sfx.cape(); // el turbo de siempre, o el capote en Las Ventas
        this.particles.puff(pos, 0x5fd0ff, 10, 1.4, 0.2);
        if (this.race) this.fovKick = 9; // el turbo abre un poco la vista
      }
      this.wasOnBoost = boost;
      // modo carrera: cruzar la meta con la vuelta hecha es «embocar»
      const raceDone = !!this.race && this.race.finishTick == null && this.race.lap.update(this.ball.x, this.ball.z);
      if (raceDone) this.race.finishTick = this.tick;
      if (this.race) this.#sampleDrive(raceDone);
      if (r.sunk || raceDone) {
        this.sunk = true;
        this.sunkAt = this.t;
        this.sunkTick = this.tick;
        this.#noteSunk(this.tick);
        this.exitPointerLock();
        sfx.cup();
        sfx.skin(this.skin.sfx.set, 'sink', { power: 1 });
        if (this.theme?.sound === 'stadium') crowdCheer(); // la grada del estadio ruge
        const cupPos = raceDone ? this.#fxCup.set(this.ball.x, BALL_R, this.ball.z) : this.#fxCup.set(this.course.cup[0], groundHeight(this.course, ...this.course.cup), this.course.cup[1]);
        this.skinFx.onSink(cupPos);
        this.onCup?.(this.strokes);
        if (this.genericFx.sink) this.particles.confetti(new THREE.Vector3().copy(cupPos));
        const cupY = surfaceHeight(this.course, cupPos.x, cupPos.z);
        this.waves.emit(cupPos.x, cupPos.z, 0xffe066, 2.4, 1.4, cupY);
        this.waves.emit(cupPos.x, cupPos.z, 0xffffff, 1.4, 2, cupY);
        this.#addShake(0.3);
        this.#vibrate([30, 40, 60]);
        this.#sunkTimer.start(() => this.onSunk?.(this.strokes), 2200);
      } else if (wasMoving && !isMoving(this.ball)) {
        this.skinFx.onRest(pos);
        this.onRest?.(this.strokes);
      }
    }

    this.#updateTimer();
    this.#updateRace();

    // control de carga de tiro con ratón
    if (!isMoving(this.ball) && !this.sunk && !this.timedOut && this.intro >= 1 && !this.locked && !this.overview) {
      if (this.charging) {
        if (!this.chargeAnchor?.userAdjusted) {
          const elapsedSec = (this.tick - this.chargeStartTick) * DT;
          const base = this.chargeAnchor?.startPower || 0;
          this.power = THREE.MathUtils.clamp(base + elapsedSec / 1.4, 0, 1);
          setCharge(this.power);
          if (this.power >= 1 && !this.fullPower) {
            sfx.full();
            this.fullPower = true;
          }
          this.onAim?.(this.power);
        }
      }
    }

    // la cámara gira suavemente hacia donde rueda la bola
    const speed = Math.hypot(this.ball.vx, this.ball.vz);
    // en un looping o un tubo la dirección da vueltas: la cámara espera a la salida
    if (this.race) this.yaw = this.ball.yaw; // la cámara gira con la bola
    else if (speed > 1.2 && !this.drag && !this.charging && !this.timedOut && !this.ball.track) {
      const velYaw = Math.atan2(this.ball.vx, -this.ball.vz);
      this.yaw = lerpAngle(this.yaw, velYaw, damp(1.2, dt));
    }
    const targetCamYaw = this.orbiting ? this.yaw + (this.orbitYaw || 0) : this.yaw;
    if (this.race) this.camYaw = lerpAngle(this.camYaw, this.yaw, damp(RACE_CAM.turnRate, dt));
    else this.camYaw = (this.drag || this.charging || this.orbiting)
      ? targetCamYaw
      : lerpAngle(this.camYaw, targetCamYaw, damp(10, dt));

    if (this.renderer?.domElement) {
      // solo se toca el estilo cuando cambia (cada escritura obliga al navegador a recalcular estilos)
      const cursor = this.race ? 'default' : this.orbiting ? 'grabbing' : this.charging || (!isMoving(this.ball) && !this.sunk && this.intro >= 1) ? 'crosshair' : 'default';
      if (cursor !== this.cursorShown) this.renderer.domElement.style.cursor = this.cursorShown = cursor;
    }

    // bola: rodar y caer en el hoyo
    const sinkT = this.sunk && !this.race ? Math.min(1, (this.t - this.sunkAt) * 4) : 0;
    const pose = this.#renderPose();
    this.ballRoot.position.set(pose.x, pose.y - sinkT * 0.3, pose.z);
    // por la cobra la bola no se ve: espera en la boca (también su estela) y salta a la salida, como en un portal
    const cobra = this.#inCobra(this.ball);
    if (cobra) this.ballRoot.position.set(cobra.a[0], groundHeight(this.course, ...cobra.a) + BALL_R, cobra.a[1]);
    // arena movediza: la bola gira hacia el centro y se hunde; luego reaparece en el sitio del golpe
    const wasGulped = !!this.swallow, gulp = this.#swallowPose(this, this.ball, this.drag || this.charging);
    if (gulp) {
      this.ballRoot.position.copy(gulp);
      if (!reducedMotion()) this.ballMesh.rotateOnWorldAxis(this.#axis.set(0.5, 1, 0).normalize(), -dt * 9);
    } else if (wasGulped) {
      this.ballPop = 0;
      this.waves.emit(this.ball.x, this.ball.z, 0xffffff, 1.2, 2);
    }
    if (speed > 0) {
      this.ballMesh.rotateOnWorldAxis(this.#axis.set(-this.ball.vz, 0, this.ball.vx).normalize(), (speed * dt) / BALL_R);
    }
    // aplastamiento elástico al golpear o chocar
    this.squash *= Math.exp(-realDt * 9);
    const wob = this.squash * Math.cos(this.t * 40);
    // la bola del jugador sale de la nada al acabar la secuencia de La Ruleta (rebote elástico)
    this.ballPop = Math.min(1, (this.ballPop ?? 1) + realDt / 0.5);
    const pop = this.ballPop >= 1 ? 1 : Math.max(0.001, 1 + 2.4 * (this.ballPop - 1) ** 3 + 1.4 * (this.ballPop - 1) ** 2);
    this.ballRoot.scale.set((1 + wob * 0.5) * pop, (1 - wob) * pop, (1 + wob * 0.5) * pop);
    this.ballRoot.visible = !this.cine && !cobra;
    this.ballShadow.position.set(pose.x, pose.ground + 0.004, pose.z);
    this.ballShadow.visible = !this.sunk && !pose.onTrack && !this.cine && !gulp;
    this.trauma = Math.max(0, this.trauma - realDt * 2.2);
    this.fovKick *= Math.exp(-realDt * 5);
    const fov = this.baseFov + this.fovKick - (1 - this.timeScale) * 8;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    setRolling(this.sunk ? 0 : speed, this.wasInSand);
    for (const b of this.bots) {
      if (b.sunk) b.sinkT = Math.min(1, b.sinkT + dt * 4);
      const bp = ballPose(this.course, b.ball), pp = b.prevPose;
      if (pp && Math.abs(bp.x - pp.x) + Math.abs(bp.z - pp.z) < 0.6) {
        const a = THREE.MathUtils.clamp(this.acc / DT, 0, 1);
        bp.x = pp.x + (bp.x - pp.x) * a;
        bp.y = pp.y + (bp.y - pp.y) * a;
        bp.z = pp.z + (bp.z - pp.z) * a;
      }
      b.mesh.position.set(bp.x, bp.y - b.sinkT * 0.3, bp.z);
      const down = this.#swallowPose(b, b.ball);
      if (down) b.mesh.position.copy(down);
      const v = Math.hypot(b.ball.vx, b.ball.vz);
      if (v > 0) b.mesh.rotateOnWorldAxis(this.#axis.set(-b.ball.vz, 0, b.ball.vx).normalize(), (v * dt) / BALL_R);
      b.label.position.set(bp.x, bp.y + 0.37, bp.z);
      const hidden = !!this.#inCobra(b.ball);
      b.label.visible = !b.done && !hidden;
      b.mesh.visible = b.sinkT < 1 && !hidden;
      // las etiquetas pegadas a la cámara estorban: se desvanecen de cerca
      const camD = this.camera.position.distanceTo(b.mesh.position);
      b.label.material.opacity = THREE.MathUtils.clamp((camD - 3.7) / 2, 0, 1);
    }
    this.#declutterLabels();
    this.ballGlow.position.set(pose.x, pose.ground + 0.006, pose.z);
    this.ballGlow.visible = !this.sunk && !pose.onTrack && !gulp;
    this.ballGlow.material.opacity = isMoving(this.ball) ? 0.15 : 0.35 + Math.sin(this.t * 4) * 0.15;

    this.course.spinners.forEach((sp, i) => {
      const [[ax, az], [bx, bz]] = spinnerSegment(sp, this.t);
      this.courseView.spinners[i].rotation.y = -Math.atan2(bz - az, bx - ax);
    });

    if ((this.drag || this.charging || this.spaceCharging || this.power > 0.02) && this.power > 0.02) {
      const color = this.#aimColor.setHSL(0.33 - this.power * 0.33, 0.95, 0.55);
      this.aimDots.show(this.#predictPath(), color, this.t);
      this.aimDots.showRing(this.ballRoot.position, this.t);
    } else this.aimDots.hide();

    // la sombra sigue a la bola, salvo si el entorno la deja fija sobre la pista
    const sun = this.env.sun, at = this.env.shadowAnchor ?? this.ball;
    sun.position.set(at.x, 0, at.z).addScaledVector(this.env.sunDir, this.env.sunDist ?? 30);
    sun.target.position.set(at.x, 0, at.z);

    // con la bola dibujada: la copa del roble se recorta donde la tapa (assets/oakSight.js)
    this.env.update(this.t, dt, this.ballRoot.position);
    this.#placeCamera(realDt);
    this.env.lod?.(this.camera.position);
    this.courseView.update(this.t, this.camera.position, this.ball, this.camLook, this.overview || this.intro < 1); // la entrada también enseña el hoyo desde arriba
    const tension = this.courseView.tension?.(this.ball) ?? this.fortSound?.tension(this.ball) ?? null;
    if (tension !== null) setMusicTension(tension);
    if (this.fortSound) {
      this.fortSound.update(this.t, this.ball, !this.sunk && !this.timedOut && !this.paused && this.intro >= 1);
      setAmbientPlace(this.fortSound.lugar(this.ball));
    }
    this.cyberFx?.update(this.t, this.ball);
    this.fxCtx.speed = cobra ? 0 : speed;
    this.fxCtx.moving = !cobra && speed > 0.5;
    this.fxCtx.cup = this.race ? null : this.course.cup;
    this.skinFx.onCharge(isMoving(this.ball) || this.sunk ? 0 : this.power, this.yaw);
    this.skinFx.update(this.t, dt, this.fxCtx);
    this.matCtx.speed = this.skinFx.speedN;
    this.matCtx.impact = this.skinFx.impact;
    this.matCtx.state = this.skinFx.state;
    this.skinHandle.update(this.t, dt, this.matCtx);
    this.particles.update(dt, this.camera);
    this.waves.update(realDt);
    this.#updateCupMarker();
    this.#updateShadows(pose);
    if (this.usePost) {
      this.renderPass.scene = this.scene;
      if (this.aoPass) this.aoPass.scene = this.scene;
      this.composer.render(realDt);
    } else this.renderer.render(this.scene, this.camera);
    this.minimap?.update(this, () => this.#notCourse());
    if (perfFirst) {
      perf.mark('frame1:end', { gl: perf.gl(this.renderer, 'frame1:end') });
      this.perfHole = perf.hole();
      perf.startFrames(`hole${this.perfHole}`);
    }
    if (PERF && this.perfPlayable && this.intro >= 1) {
      this.perfPlayable = false;
      perf.mark('playable');
    }
  }

  // ---------- suavidad ----------

  #prevPose = { x: 0, y: 0, z: 0, ground: 0, onTrack: false, ok: false };
  #lerpPose = { x: 0, y: 0, z: 0, ground: 0, onTrack: false };
  #shadowAt = { x: NaN, y: NaN, z: NaN, frame: 0 };

  /** Antes de cada paso de física: guarda dónde estaba la bola para dibujar entre dos pasos. */
  #keepPrevPose() {
    const p = ballPose(this.course, this.ball), o = this.#prevPose;
    o.x = p.x;
    o.y = p.y;
    o.z = p.z;
    o.ground = p.ground;
    o.ok = true;
  }

  /**
   * Posición dibujada de la bola: entre el paso anterior y el actual según el
   * tiempo que sobra (acc / DT). La física va a 120 pasos/s y la pantalla a 60,
   * 90 o 120 Hz: sin esto la bola avanza a saltos desiguales (tirones). Solo es
   * dibujo: la simulación y lo que se manda al servidor no cambian.
   */
  #renderPose() {
    const cur = ballPose(this.course, this.ball), prev = this.#prevPose, o = this.#lerpPose;
    const a = THREE.MathUtils.clamp(this.acc / DT, 0, 1);
    // tras un salto (portal, vuelta al tee) no se interpola
    const jump = !prev.ok || Math.abs(cur.x - prev.x) + Math.abs(cur.z - prev.z) + Math.abs(cur.y - prev.y) > 0.6;
    const k = jump || this.sunk ? 1 : a;
    o.x = prev.x + (cur.x - prev.x) * k;
    o.y = prev.y + (cur.y - prev.y) * k;
    o.z = prev.z + (cur.z - prev.z) * k;
    o.ground = prev.ground + (cur.ground - prev.ground) * k;
    if (jump) o.ground = cur.ground;
    o.onTrack = cur.onTrack;
    return o;
  }

  /**
   * El mapa de sombras es una pasada entera de la escena: solo se repite si la
   * bola se ha movido o hay piezas que se mueven (aspas, molinos, bloques).
   * En Alto, cada frame; en Medio, las piezas móviles cada dos frames.
   */
  #updateShadows(pose) {
    const sm = this.renderer.shadowMap;
    // carrera en Bajo/Medio: la sombra cubre el circuito entero y lo único que se movía en ella era la bola (una
    // mancha de 2-3 texels casi invisible en el asfalto) y el vaivén de los árboles. Se dibuja una vez (al cargar,
    // al montar el modelo, al cambiar la calidad) y no cada 3 fotogramas: sin esa pasada extra (~28 llamadas y
    // ~33k triángulos) y sin el fotograma más largo cada 3, que en Android se notaba como tirón
    if (!sm.enabled || this.staticShadows) return;
    const s = this.#shadowAt;
    s.frame++;
    const c = this.course;
    const movers = (c.spinners?.length || 0) + (c.movers?.length || 0) + (c.windmills?.length || 0) > 0;
    const moved = Math.abs(pose.x - s.x) + Math.abs(pose.y - s.y) + Math.abs(pose.z - s.z) > 0.002 || !(s.x === s.x);
    // carrera: la sombra del circuito entero cuesta mucho y la bola va rápida; se repite cada 2 (Alto) o 3 (Medio) fotogramas
    const every = c.race ? (getQuality() === 'high' ? 2 : 3) : 1;
    if ((moved && (every === 1 || s.frame % every === 0)) || (movers && (getQuality() === 'high' || s.frame % 2 === 0))) {
      sm.needsUpdate = true;
      s.x = pose.x;
      s.y = pose.y;
      s.z = pose.z;
    }
  }
}
