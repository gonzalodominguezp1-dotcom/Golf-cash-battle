import './style.css';
import './screens/screens.css';
import './screens/hub.css';
import './screens/tables.css';
import './screens/friends.css';
import './screens/sala.css';
import './screens/ranking.css';
import './screens/novedades.css';
import './screens/player.css';
import './screens/skins.css';
import './screens/skinInspect.css';
import './screens/account.css';
import './screens/maps.css';
import './screens/achievements.css';
import { HOLE_TIME_LIMIT, PLAYERS_PER_MATCH, TIERS, maxStrokesOf } from './config.js';
import { strokeMarkerState } from './game/strokeMarker.js';
import { LocalWallet } from './wallet/LocalWallet.js';
import { InsufficientFundsError } from './wallet/WalletService.js';
import { MatchService, PLAYER_COLORS, leaders } from './match/MatchService.js';
import { raceCourse, RACE_RIVALS } from './game/race/raceCourse.js';
import { SAMPLE_BATCH } from './game/race/raceGhost.js';
import { raceFace, rivalLooks } from './game/race/raceLooks.js';
import { RACE_TRACKS } from './game/race/raceTracks.js';
import { bestTime, formatRaceTime, saveBestTime } from './game/race/raceRules.js';
import { mountRaceHud, raceHudHtml, raceResultView } from './ui/raceUi.js';
import { ROULETTE_NAME, ZONES, colorOf, isPlenary, rouletteCourse, spinNumber, zoneOf } from './game/roulette/rouletteCourse.js';
import { rouletteSelectView, rouletteTableView } from './ui/rouletteUi.js';
import { pickLocal, pickOnline, rouletteTable } from './match/rouletteTable.js';
import './screens/texts/roulette.js';
import { createBackend } from './backend/index.js';
import { COURSE_SLOTS, COURSES, MATCH_COURSE_IDS, TIEBREAK_POOL, readTiebreak, tiebreakCourseId, tiebreakScore } from './game/courses.js';
import { Bot } from './game/bots.js';
import { segmentsOf } from './game/physics.js';
import { endHoleAudio, enterFinale, isMuted, leaveFinale, setAmbientVolume, setMusicVolume, setMuted, setMusic, setSfxVolume, setVolume, sfx, stopMusic, themeMusic, unlockAudio } from './game/audio.js';
import { themeOf } from './game/themes.js';
import { settings } from './settings/settings.js';
import { lastSection, mountSettingsPanel } from './ui/settingsPanel.js';
import { Progress } from './progress/Progress.js';
import { AvatarStore, fromWire, toWire } from './progress/avatar.js';
import { frameById } from './progress/prestige.js';
import { framesUnlocked, frameStyle } from './progress/prestige.js';
import { ballPreview } from './game/render/ballPaint.js';
import { showSkinReveal } from './ui/skinReveal.js';
import { installThumbObserver, thumbCached, upgradeImg, warmThumbs } from './ui/skinThumbs.js';
import { mountAuth } from './ui/authScreen.js';
import { LiveRoom } from './match/LiveRoom.js';
import { seatLook } from './match/playerRules.js';
import { finishLocalMatch, recordLocalHole, recordOnce, settleLocalMatch } from './match/matchClose.js';
import { botSkinsOf, buildRoster, humanLeaders, liveStandings, roundComplete, roundReady, seededRng, waitingExit, withBotSkins } from './match/liveRules.js';
import { createLiveClose } from './match/liveClose.js';
import { notify } from './ui/notifyPopup.js';
import { createNotifier } from './ui/notifier.js';
import { createPartyWatch } from './match/partyWatch.js';
import { closeOnPageHide, closePartyOnEntry } from './match/partyExit.js';
import { createHubWatch } from './match/hubWatch.js';
import { createReplayController } from './match/replayController.js';
import { inRoom, replayRoute } from './match/replayRules.js';
import { paintReplayButton } from './ui/replayButton.js';
import { startPresence } from './account/presence.js';
import { createScope } from './screens/lifecycle.js';
import { icon, iconUrl } from './ui/icons.js';
import { mountMatchmakingBanner } from './ui/matchmakingBanner.js';
import { installDocHidden } from './ui/matchmakingView.js';
import { activeSearch, createSearch } from './match/matchmakingController.js';
import { errorRef } from './backend/rpcError.js';
import { coin, createBall, esc, fmt, h } from './screens/shared.js';
import { createRouter } from './screens/router.js';
import { createRoutes } from './screens/routes.js';
import { defaultInfo } from './screens/matchmaking.js';
import { t } from './screens/texts/index.js';
import './screens/texts/matchmaking.js';
import { createHost } from './screens/host.js';
import { createContext } from './screens/context.js';
import { createNavigator } from './screens/navigate.js';
import { createGoHome, createPlaySession, guardPlayNavigation } from './screens/playLifecycle.js';
import { createThumbs } from './screens/skinThumbsHook.js';
import { getQuality } from './game/render/quality.js';
import { PERF, fitCourses, forcedCourses, perf } from './game/perfProbe.js';
import { PREFETCH_DECISION, shouldIdlePrefetch } from './game/prefetchRules.js';
import { isSkinLabRequested } from './game/skinLab.js';
import { createBoot, createHubPreloader, trackProgress, waitPainted } from './ui/splashBridge.js';
import { createGamePreloader, makeHiddenHolder } from './game/gamePreloader.js';
import { roomDelays } from './game/roomTiming.js';
import { HOLD_LIVE_MS, HOLD_PRACTICE_MS, MAP_LOAD_MS, NEXT_HOLE_PREBUILD, PERSISTENT_LIVE, PERSISTENT_RENDERER, ROOM_MIN_MS, WARM_IN_ROOM, WARM_LIVE, urlOff } from './game/loadingFlags.js';
import { keyOf, withCap } from './game/warmupRules.js';
import { startMapLoad } from './game/mapLoad.js';
import { showMapLoading } from './ui/mapLoading.js';
import { staticCoursePreview } from './game/render/coursePreviewStatic.js';
import { NEXT_WAIT_MS, canReuseGame, nextToPrepare } from './game/holeWindowRules.js';
import { mountNetStats } from './ui/netStats.js';
import { startVersionCheck } from './ui/versionCheck.js';
import { chestReadyAt, markChestOpened } from './chest.js';
import { IS_PORTAL, gameplayStart, gameplayStop, initPortal, loadingStart, loadingStop, midgameAd, rewardedAd } from './portal.js';
import { installI18n } from './i18n.js';
import { startTutorial, tutorialPending } from './tutorial.js';
import './screens/texts/pause.js';
import { holePlace, livePlace, quitWarning } from './ui/pauseRules.js';
import { createHoleEnd, createPlayLayers } from './ui/playLayers.js';
import { overlayKey } from './ui/keys.js';
import './screens/texts/results.js';
import './screens/texts/replay.js';
import './screens/texts/sala.js';
import { tiebreakNotice } from './ui/resultScreen.js';
import { showTiebreakRoulette } from './ui/tiebreakRoulette.js';
import { tiebreakText } from './ui/resultRules.js';
import { prestigeUnlocked, scoreLabel } from './ui/resultRules.js';
import { peekJustVerified, takeJustVerified } from './account/verifiedChannel.js';
import { createWelcome } from './ui/welcomeFlow.js';
import { deviceFromPointer, canShowNow } from './screens/tutorialRules.js';
import { progressKey } from './screens/guidedTourRules.js';
import { inject as injectAnalytics } from '@vercel/analytics';

// Visitas de la web (Vercel Web Analytics, sin cookies). Solo en la web propia: las builds de portal no lo llevan.
// Hay que activarlo una vez en Vercel (proyecto > Analytics > Enable); hasta entonces no cuenta nada.
if (!import.meta.env.VITE_PORTAL) injectAnalytics();

// portal: el tutorial de la primera partida va en el hoyo más corto de los que se sortean (par 3)
const TUTORIAL_COURSE = (() => {
  const i = COURSE_SLOTS.findIndex((c) => c?.name === 'El Estanque de las Luciérnagas');
  return MATCH_COURSE_IDS.includes(i) ? i : MATCH_COURSE_IDS[0];
})();

// build de portal: nombre Golfito Loco e interfaz en inglés si el navegador no está en español
installI18n();

// hitos del arranque hacia el splash (no-op si no hay #splash: ?skinlab=1)
// margen de 3 s: la portada no espera más que eso al motor de partida (la descarga sigue en segundo plano)
const boot = createBoot({ marginMs: 3000 });
boot.bundle();
let backend, wallet, matches;
// práctica forzada con #hoyoN: siempre local, no toca el servidor
const practice = new MatchService(new LocalWallet(), Math.random, MATCH_COURSE_IDS);
const progress = new Progress();
// miniaturas de skins guardadas (IndexedDB) a memoria cuanto antes: las <img> salen ya con su imagen
warmThumbs();
// three.js (partida, inspector 3D) se carga solo cuando hace falta: lobby y pantalla de skins no lo pagan
// la partida usa su propio renderer: se libera la escena del hub precargada (T026 la recreará si la necesita)
// ahorro de datos o red lenta: la portada no descarga el motor por adelantado
const lowData = () => {
  const c = navigator.connection;
  return !!c && (c.saveData === true || /^(slow-2g|2g|3g)$/.test(c.effectiveType || ''));
};
let golfGameP = null;
const importGolfGame = () => (golfGameP ??= (() => {
  perf.mark('import:start');
  return import('./game/GolfGame.js').then((m) => { perf.mark('import:end'); return m.GolfGame; });
})().catch((e) => { golfGameP = null; throw e; }));
const loadGolfGame = () => {
  perf.mark('hub:release');
  hubPreloader.release();
  return importGolfGame();
};
// F2: el hoyo 1 se prepara oculto durante la sala (src/game/gamePreloader.js). WARM_IN_ROOM = false o ?warm=0 lo apagan.
// Antes de crear su renderer libera la partida y la escena del hub: como mucho un contexto WebGL de partida.
const gamePreloader = createGamePreloader({
  importGame: importGolfGame,
  releaseHub: () => { perf.mark('hub:release'); hubPreloader.release(); },
  releaseCurrentGame: () => { if (game) releasePlay(); },
  makeHolder: () => makeHiddenHolder(document),
  enabled: () => WARM_IN_ROOM && !urlOff('warm'),
  probe: perf,
  // modelo glTF del hoyo (course.model): se descarga mientras se importa el juego
  preload: (course) => (course?.model ? import('./game/render/courseModel.js').then((m) => m.preloadCourseModel(course)) : null),
});
/** Lo que se prepara: el primer hoyo de la partida con la skin equipada y la calidad de ahora. */
const warmRequest = (courseIndex, ghosts) => ({
  course: COURSE_SLOTS[courseIndex],
  courseIndex,
  skin: progress.skin,
  instance: progress.instance(progress.skin.id),
  ghosts,
  quality: getQuality(),
});
const warmKey = (course) => keyOf(course, progress.skin, progress.instance(progress.skin.id), getQuality());
// ?perf=1: sonda de medición y su panel (con otro valor, nada de esto existe: ver src/game/perfProbe.js)
if (PERF) {
  perf.setQuality(getQuality);
  import('./ui/perfPanel.js').then((m) => m.mountPerfPanel(perf.probe));
}
const loadSkinInspector = () => import('./ui/skinInspector.js');

// "móvil" en pantallas táctiles, "equipo" en PC
const DEVICE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'móvil' : 'equipo';

// sonido según los ajustes guardados (settings.js), ahora y cada vez que cambien
// silencio efectivo: ajuste del jugador, silencio del portal (CrazyGames muteAudio) o anuncio en curso
let portalMuted = false;
let adMuted = false;
const syncMute = () => setMuted(adMuted || portalMuted || settings.peek().sound.muted);
function applySound(s) {
  setMuted(adMuted || portalMuted || s.sound.muted);
  setVolume(s.sound.master / 100);
  setAmbientVolume(s.sound.ambient / 100);
  setMusicVolume(s.sound.music / 100);
  setSfxVolume(s.sound.sfx / 100);
  document.querySelectorAll('.pill.mute').forEach((b) => (b.innerHTML = soundLabel()));
}
const toggleMute = () => settings.patch({ sound: { muted: !settings.peek().sound.muted } });

// el audio solo puede arrancar con un gesto: cualquier toque o tecla vale
for (const ev of ['pointerdown', 'touchend', 'keydown']) document.addEventListener(ev, unlockAudio, { capture: true, passive: true });

// sonido suave en todos los botones
document.addEventListener('click', (e) => {
  if (!e.target.closest('button')) return;
  unlockAudio();
  sfx.tap();
});
const app = document.getElementById('app');
// iconos que se pintan desde CSS (authScreen.css)
document.documentElement.style.setProperty('--gi-check', `url("${iconUrl('check')}")`);
document.documentElement.style.setProperty('--gi-dot', `url("${iconUrl('dot', { tone: 'gray' })}")`);

const soundLabel = () => `${icon(isMuted() ? 'mute' : 'sound')}${isMuted() ? 'Mudo' : 'Sonido'}`;
applySound(settings.get());
settings.subscribe(applySound);
// miniatura estática en caché o marcador 2D (ver screens/shared.js)
const { ball } = { ball: createBall(progress) };

let avatar = new AvatarStore(null);
// avatar y marco de un asiento de la sala (src/match/playerRules.js#seatLook): el tuyo, lo equipado ahora
// (`avatar` se rehace al iniciar sesión, por eso se lee en cada llamada); los demás, lo del servidor
const seatAvatar = (p) => seatLook(p, { avatar: avatar.get(), frame: progress.prestige?.frame ?? null });

// router de pila (src/screens): la raíz es el lobby hasta que llegue el hub (F3)
const ROOT_SCREEN = 'hub'; // el hub es la raíz; el lobby de hoy es la ruta «Mesas» (tables)
let router = null;
let screenHost = null;
let raceHashUsed = false;
const RACE_HASH = typeof location !== 'undefined' && /^#carrera$/i.test(location.hash);
let testHole = null; // #hoyoN / #hoyoN-empate capturado al arrancar (el router reescribe el hash)

// guarda de «atrás»: en partida abre la pausa; en una mesa en vivo pide confirmación (T011)
let gameGuard = null;
let playStage = null; // pantalla de partida a la vista (objeto nuevo en cada paintApp; null al liberarla)
let playScope = null; // listeners y timers de la partida en curso; se libera al salir o cambiar de hoyo
let notifier = null;
let partyWatch = null;

let game = null;

// pausa, confirmación de salida y resultado: una sola capa a la vez (src/ui/playLayers.js)
const layers = createPlayLayers({
  root: app,
  getGame: () => game,
  paintHost: () => paintApp(h('<main class="rs-host"></main>')),
});

/** Devuelve una función que dice si la pantalla de partida de ahora sigue a la vista: sin ella, nada tardío se pinta. */
function stillHere() {
  const stage = playStage;
  return () => stage !== null && playStage === stage;
}

const playSession = createPlaySession({
  getStage: () => playStage,
  getGame: () => game,
  getLive: () => currentLive,
  leaveFinale: () => leaveFinale(),
  stopLive: () => stopLive(),
  releasePlay: () => releasePlay(),
});
const liveQuitText = ({ match, hole, tying }) => quitWarning({ mode: 'live', entryFee: match.tier.entryFee, ...livePlace({ match, hole, tying }) });
const askLiveQuit = (onQuit) => layers.askQuit({ text: liveQuitText(currentLive), tier: currentLive.match.tier, onQuit });

function backGuard() {
  if (tutorialView?.blocksNav()) return true; // tutorial guiado en el hub o en Mapas: «atrás» no navega hasta elegir mapa
  if (layers.confirmOpen) return true; // ya está preguntando
  if (layers.resultOpen) { layers.back(); return true; } // «atrás» sobre un resultado = su salida
  if (gameGuard) return gameGuard();
  // en la sala de espera «atrás» es como «Volver al lobby»: la búsqueda sigue (aviso flotante)
  if (!playSession.roundOpen()) return false;
  // cancelar conserva la pila; aceptar = lo mismo que el botón de salir: abandona (stopLive -> leave) y vuelve a la raíz
  askLiveQuit(() => {
    playSession.leave();
    router.reset(ROOT_SCREEN);
  });
  return true;
}

// libera todo lo de la partida y de las pantallas heredadas (la usan paintApp() y goHome())
function releasePlay() {
  gameplayStop();
  layers.closeAll(); // antes de soltar el juego: su cierre vuelve a poner en marcha el dibujo
  playStage = null;
  game?.dispose();
  game = null;
  playScope?.dispose();
  playScope = null;
  gameGuard = null;
  partyWatch?.stop({ force: true });
}

// F3: entre hoyos de la misma partida la canvas se suelta de la pantalla pero el juego (y su contexto WebGL) sigue
function keepPlay() {
  layers.closeAll();
  playStage = null;
  game?.detach();
  playScope?.dispose();
  playScope = null;
  gameGuard = null;
  partyWatch?.stop({ force: true });
}

// F3: renderer persistente (PERSISTENT_RENDERER; `?persist=0` vuelve al camino de F2) y hoyo siguiente preparado
// (NEXT_HOLE_PREBUILD; `?next=0` lo apaga). El vivo queda fuera con PERSISTENT_LIVE = false.
const persistOn = () => PERSISTENT_RENDERER && !urlOff('persist');
// con la calidad cambiada a/desde Bajo el antialias ya no es el del contexto: juego nuevo, como antes
const reusableGame = ({ reuse = false, live = false, prepared = null } = {}) =>
  canReuseGame({ reuse, enabled: persistOn(), live, persistentLive: PERSISTENT_LIVE, prepared: !!prepared, game })
  && game.antialias === (getQuality() !== 'low');

/** Empieza a construir el hoyo siguiente (o el desempate) en el juego en curso mientras se ve el resultado. */
function prepareNextHole(course, ghosts) {
  if (course?.rouletteTable) return void preloadCasino(); // su hoyo aún no se sabe: solo se descarga la sala
  if (!persistOn() || !NEXT_HOLE_PREBUILD || urlOff('next') || !course) return;
  if (!game || game.disposed || !game.prepareNext) return;
  game.prepareNext(course, { ghosts }).catch(() => {});
}

/** Al pulsar «Siguiente hoyo»: espera al hoyo preparado con tope (NEXT_WAIT_MS); si no llega, load() hace el camino de siempre. */
async function waitNextHole() {
  const p = reusableGame({ reuse: true }) ? game.whenNextReady?.() : null;
  if (!p) return;
  if (PERF) perf.mark('next:wait:start');
  const r = await withCap(p, NEXT_WAIT_MS).catch(() => ({ ok: false }));
  if (PERF) perf.mark('next:wait:end', { ready: r.ok && r.value === true });
}

// pinta una pantalla de partida (juego, sala en vivo, resultados) a pantalla completa: sin cabecera ni barras del HUD anterior.
// keepGame (F3, hoyo siguiente de la misma partida): el juego no se libera, solo se suelta su canvas.
function paintApp(content, { keepGame = false } = {}) {
  if (keepGame && persistOn() && game && !game.disposed) keepPlay();
  else releasePlay();
  playStage = {};
  app.innerHTML = '';
  window.scrollTo(0, 0);
  app.append(content);
  bindHolo(app);
}

// Atajos globales de navegación por teclado en menús y modales
window.addEventListener('keydown', (e) => {
  if (overlayKey(e)) return;
  if (game || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

  const isNum = (n) => e.key === String(n) || e.code === `Digit${n}` || e.code === `Numpad${n}`;

  const triggerNav = (dest) => {
    e.preventDefault();
    unlockAudio();
    sfx.tap();
    go(dest);
  };

  if (isNum(1)) triggerNav('lobby');
  else if (isNum(2)) triggerNav('freeplay');
  else if (isNum(3)) triggerNav('skins');
  else if (isNum(4)) triggerNav('ranking');
  else if (isNum(5)) triggerNav('account');
  else if (isNum(6)) triggerNav('settings');
  else if (e.code === 'KeyM') toggleMute();
  else if (e.code === 'Escape') router?.back();
});

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
  else document.documentElement.requestFullscreen().catch(() => { });
}

// fachada sobre el router (src/screens/navigate.js): los `data-go` y los atajos 1-6 siguen igual
let go = () => {};
// fin de partida o salida: libera la partida (final, sala en vivo, renderer, guard) y vuelve al hub (la raíz)
// tras una partida el hub recrea su escena 3D (T026 la libera al empezar). El disparador es la LLEGADA al hub
// (hub.js llama a ctx.actions.reviveHubScene al montar y al destapar sin escena), así vale cualquier vía de vuelta.
// Si el juego sigue vivo se libera primero (su contexto WebGL), así nunca coexisten dos; sin esperarla: el hub
// se pinta con la imagen fija y la escena entra al llegar. Nada si hay sala en vivo sin acabar.
function reviveHubScene() {
  welcome?.start(); // popup de bienvenida pendiente (caducó la espera o no cargó la vista): se reintenta al llegar
  if (currentLive && !currentLive.finished && !currentLive.searching) return;
  if (game) releasePlay();
  setMusic('lobby');
  hubPreloader.reload().then((scene) => {
    if (scene && hubPreloader.current() === scene && startCtx) startCtx.setHubScene(scene);
  });
}
const goHomeBase = createGoHome({ leaveFinale: () => leaveFinale(), stopLive: () => stopLive(), releasePlay, go: (to) => go(to) });
// volver al hub descarta el hoyo preparado (el hub recrea su escena 3D como siempre; la búsqueda sigue)
const goHome = (...args) => {
  gamePreloader.release();
  if (PERF) { perf.mark('home'); perf.persist(); }
  return goHomeBase(...args);
};


// ---------- «Volver a jugar» en sala (votación de todos, plazo del servidor) ----------
// Contrato para la pantalla de sala (R5): goRoom() lleva a la sala; es la pantalla de sala (ruta 'room', src/screens/sala.js).
// Se llama cuando la votación caduca, alguien dice «ahora no» o no se puede entrar (saldo, torneo a medias).
const goRoomBase = createGoHome({ leaveFinale: () => leaveFinale(), stopLive: () => stopLive(), releasePlay, go: () => go('room') });
const goRoom = (...args) => {
  gamePreloader.release();
  return goRoomBase(...args);
};

let replay = null;
let replayErr = '';

/** La votación vive en el propio botón «Volver a jugar» del resultado (sin popup). */
const paintReplay = (v) => {
  paintReplayButton(document.querySelector('.rs .rs-again'), v);
  const err = v?.error || '';
  if (err && err !== replayErr) notify({ kind: 'info', icon: 'users', title: t('replay.title'), text: err });
  replayErr = err;
};

function stopReplay() {
  replay?.stop();
  replay = null;
  paintReplay(null);
}

function ensureReplay() {
  if (replay) return replay;
  replay = createReplayController({
    parties: backend.parties,
    onView: paintReplay,
    onLaunch: (id) => launchFromReplay(id),
    onRoom: (reason) => {
      stopReplay();
      notify({ kind: 'info', icon: 'users', title: t('replay.title'), text: t(`replay.reason_${reason}`) });
      goRoom();
    },
  });
  return replay;
}

/** Aceptaron todos: el servidor ya metió al grupo en un torneo; se abre por el mismo camino que «Listo» (sin abrirlo dos veces). */
async function launchFromReplay(id) {
  stopReplay();
  for (let i = 0; i < 4; i++) {
    await partyWatch?.apply(() => backend.parties.mine());
    if (currentLive?.match.id === id) return;
    await new Promise((r) => setTimeout(r, 800));
  }
  goRoom();
}

/** En el resultado final en vivo: si estoy en una sala, vigilo la votación (para ver «X quiere volver a jugar» sin pulsar nada). */
async function watchReplay() {
  if (replay || !backend.parties) return;
  const state = await backend.parties.mine().catch(() => null);
  if (replay || !inRoom(state) || !layers.resultOpen) return;
  ensureReplay().start();
}

/** Botón «Volver a jugar». Sin sala: busca partida ya, como siempre. En sala: abre la votación (plazo del servidor). */
async function replayAgain(tier, matchId) {
  const state = backend.parties ? await backend.parties.mine().catch(() => null) : null;
  if (replayRoute(state, tier.id) !== 'vote') return startMatch(tier, matchId);
  const r = ensureReplay();
  if (r.status?.i_accepted && r.status.status === 'pending') return; // ya has aceptado: el botón solo cuenta atrás
  r.start();
  const s = await r.begin(tier.id);
  if (s || r.lastCode === 'tier_changed') return; // tier_changed: el controlador ya llevó a la sala
  // la sala ya no existe o no hay mesa de grupo: se sigue como sin sala
  if (['no_party', 'party_alone', 'no_tier'].includes(r.lastCode)) { stopReplay(); return startMatch(tier, matchId); }
  alertMsg(esc(r.lastError || 'No se ha podido completar. Prueba otra vez.'));
}

// cartas holográficas: se inclinan y el brillo sigue al dedo
function bindHolo(root) {
  // en móvil/táctil no hay inclinación ni brillo que siga al dedo: cada pointermove forzaba layout + estilos
  if (typeof matchMedia === 'function' && matchMedia('(max-width: 899px), (pointer: coarse)').matches) return;
  root.querySelectorAll('.holo').forEach((card) => {
    const move = (e) => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      card.style.setProperty('--mx', `${x * 100}%`);
      card.style.setProperty('--my', `${y * 100}%`);
      card.style.setProperty('--rx', `${(0.5 - y) * 14}deg`);
      card.style.setProperty('--ry', `${(x - 0.5) * 18}deg`);
      card.classList.add('active');
    };
    const leave = () => {
      card.classList.remove('active');
      card.style.removeProperty('--rx');
      card.style.removeProperty('--ry');
    };
    card.addEventListener('pointermove', move);
    card.addEventListener('pointerleave', leave);
    card.addEventListener('pointercancel', leave);
  });
}

// ---------- cuenta ----------

const BLOCK_TEXT = {
  account_required: 'Para jugar con créditos necesitas una cuenta con email. Crea tu cuenta para conservar tu saldo, nivel y skins.',
  kyc_required: 'Antes de jugar con créditos tienes que verificar tu edad e identidad. Solo se hace una vez.',
  underage: 'Las mesas con entrada son solo para mayores de 18 años. Puedes seguir jugando en Práctica.',
  account_review: 'Tu cuenta está en revisión por el sistema antitrampas. Mientras tanto puedes jugar en Práctica.',
};

function showBlocked(code) {
  app.querySelector('.overlay')?.remove();
  const overlay = h(`
    <div class="overlay">
      <div class="card">
        <h2>${code === 'account_review' || code === 'underage' ? 'Mesa no disponible' : 'Un paso más'}</h2>
        <p class="sub">${BLOCK_TEXT[code] ?? BLOCK_TEXT.account_required}</p>
        ${code === 'account_required' || code === 'kyc_required' ? `<button class="primary go">${icon('user')}Ir a mi cuenta</button>` : ''}
        <button class="ghost back">Volver</button>
      </div>
    </div>`);
  overlay.querySelector('.go')?.addEventListener('click', () => go('account'));
  overlay.querySelector('.back').addEventListener('click', () => overlay.remove());
  layers.showNotice(overlay);
}

// ---------- matchmaking ----------

/**
 * Con una búsqueda ya en marcha no se empieza otra: se vuelve a su sala (la búsqueda es única, ver
 * src/match/matchmakingController.js). Devuelve true si había una.
 */
function resumeSearch() {
  const s = activeSearch();
  if (!s) return false;
  notify({ kind: 'info', icon: 'hourglass', title: t('matchmaking.already'), text: t('matchmaking.alreadyText') });
  showSearch();
  return true;
}

// lleva a la sala de emparejamiento desde donde esté el usuario (si estaba jugando en libre, esa partida se libera)
function showSearch() {
  if (game) releasePlay();
  go('matchmaking');
}

async function startMatch(tier, rematchOf = null) {
  importGolfGame().catch(() => {});
  if (resumeSearch()) return;
  leaveFinale();
  // #hoyo3 en la URL: la práctica empieza por ese hoyo (útil para probar);
  // #hoyo3-empate además fuerza el desempate al final
  const forced = tier.entryFee === 0 && testHole;
  // con servidor, las mesas de pago son torneos contra jugadores reales y la
  // práctica se juega en el móvil contra rivales simulados
  if (!forced && tier.entryFee > 0 && backend.tournaments) return startTournament(tier, rematchOf);
  perf.setContext({});
  perf.mark('click');
  const clickAt = performance.now();
  const service = forced || backend.tournaments ? practice : matches;
  let match;
  try {
    match = await service.join(tier);
  } catch (e) {
    if (e instanceof InsufficientFundsError) return go('wallet');
    return alertMsg('No se ha podido crear la partida. Prueba otra vez.');
  }
  if (resumeSearch()) return service.cancel(match).catch(() => { }); // doble toque mientras se unía
  match.service = service;
  match.myHoles = [];
  perf.mark('join:end');
  if (PERF && !forced) {
    // ?perfcourses=3,7,11: mapas forzados solo en práctica (nunca en mesas de pago ni en vivo)
    const fc = forcedCourses(location.search, tier, COURSE_SLOTS.length);
    const ids = fc?.filter((i) => COURSE_SLOTS[i]); // los retirados se ignoran
    if (ids?.length) match.courses = fitCourses(ids, match.courses.length);
  }
  if (forced) Object.assign(match, { courses: [COURSE_SLOTS[forced.hole - 1] ? forced.hole - 1 : MATCH_COURSE_IDS[0]], holes: 1, forceTie: forced.tie });
  // primera partida en el portal: tutorial en el primer hoyo, que es el más sencillo
  if (IS_PORTAL && !forced && !tier.entryFee && tutorialPending()) {
    match.tutorial = true;
    match.courses = [TUTORIAL_COURSE, ...match.courses.filter((c) => c !== TUTORIAL_COURSE)].slice(0, match.courses.length);
  }
  let warm = null;
  // la búsqueda vive fuera de la pantalla: la sala (src/screens/matchmaking.js) y el aviso flotante la pintan,
  // y sigue aunque se vuelva al lobby; aquí solo se van rellenando los asientos
  const search = createSearch({
    tier,
    mode: tier.entryFee ? 'local' : 'practice',
    seats: Math.max(PLAYERS_PER_MATCH, match.players.length),
    info: defaultInfo(tier),
    show: showSearch,
    onCancel: () => { warm?.cancel(); return match.service.cancel(match); },
  });
  go('matchmaking');
  perf.mark('room:shown');
  // F2: el hoyo 1 se prepara oculto mientras se llenan los asientos (con la sala ya tapando el hub)
  warm = gamePreloader.warm(warmRequest(match.courses[0], botSkinsOf(match, match.players)));
  const quit = () => { warm.cancel(); };
  // F5: la sala dura al menos ROOM_MIN_MS desde el clic (`?room=old` o ROOM_MIN_MS = 0: tiempos de antes)
  // portal: rivales de IA, la sala es solo un respiro antes de jugar (más corta)
  const roomMin = new URLSearchParams(location.search).get('room') === 'old' ? 0 : IS_PORTAL ? 1200 : ROOM_MIN_MS;
  const { seatWaits, launchWaitMs } = roomDelays({ players: match.players.length, rnd: Math.random, elapsedMs: performance.now() - clickAt, minMs: roomMin });
  for (let i = 0; i < match.players.length; i++) {
    await wait(seatWaits[i]);
    if (search.ended) return quit();
    const p = match.players[i];
    search.setSeat(i, { name: p.name, color: p.color, me: p.id === 'me', ...seatAvatar(p) }); // el tic suena al pintar el asiento
  }
  await wait(launchWaitMs);
  if (search.ended) return quit();
  perf.mark('room:launching');
  search.setPhase('launching');
  await search.present(); // desde otra pantalla: vuelve a la sala para la salida
  if (search.ended) return quit();
  // si el hoyo aún no está listo, «Preparando el campo…» con tope (HOLD_PRACTICE_MS)
  await gamePreloader.hold(warm, search, HOLD_PRACTICE_MS);
  if (search.ended) return quit();
  perf.mark('room:go');
  search.go(); // «¡YA!» y salida animada (la pinta la sala)
  await wait(650);
  if (search.ended) return quit();
  await search.leave();
  perf.mark('room:end');
  if (search.ended) return quit();
  search.finish();
  const first = COURSE_SLOTS[match.courses[0]];
  playHole(match, 0, { prepared: gamePreloader.take(warm, warmKey(first)) });
}

// ---------- juego ----------

/**
 * Pantalla de juego. mode 'hole' es un hoyo normal; 'tiebreak' es el hoyo
 * sin agujero del desempate (un tiro, gana el más cercano).
 */
function playScreen(match, { course, title, subtitle, players, onDone, firstSunkTick = null, timeLimit = HOLE_TIME_LIMIT, freePlay = false, onRestartHole = null, onSelectMap = null, rivals = null, live = false, onGame = null, onShots = null, onDriveSample = null, prepared = null, reuse = false, courseNumber = null, place = () => ({}), race = false, tutorial = null, tiebreak = false }) {
  gameplayStart();
  // F3: hoyo siguiente de la misma partida (o Modo Libre siguiente/repetir): mismo juego, mismo renderer
  const keep = reusableGame({ reuse, live, prepared });
  // sin hoyo preparado (otro hoyo, Modo Libre, desempate…) no queda ninguno a medias: un solo contexto de partida
  if (!prepared) gamePreloader.release();
  // en partida el HUD solo lleva FPS · latencia, Ajustes y Pantalla completa:
  // ni golpes de cada rival en directo ni avisos menores (sí el «¡Birdie!» al embocar)
  const lean = !freePlay;
  const view = h(`
    <main class="play-screen ${tiebreak ? 'is-tiebreak' : ''} ${freePlay ? 'is-freeplay' : ''} ${race ? 'is-race' : ''}">
      <div class="stage"></div>
      <div class="vignette"></div>
      <div class="hud ${freePlay ? 'hud-freeplay' : 'hud-lean'}">
        ${lean && IS_PORTAL ? `
        <div class="pill hl">${tiebreak ? subtitle : (title ?? subtitle)}</div>
        ${tiebreak ? '' : `<div class="pill">Par ${course.par}</div>
        <div class="pill strokes">Golpes <b>0</b></div>`}` : lean ? '<div class="pill net-stats" title="Fotogramas por segundo · latencia con el servidor">— FPS · — ms</div>' : `
        <div class="pill hl freeplay-pill">Modo Libre</div>
        <div class="pill">${course.name}</div>
        <div class="pill">Par ${course.par}</div>
        <div class="pill dist">— m</div>`}
        ${freePlay ? `
        <button class="pill restart-btn hud-freeplay-btn" aria-label="Reiniciar hoyo" title="Reiniciar hoyo al tee (R)">${icon('restart')}Reiniciar <kbd class="kbd-hint">R</kbd></button>
        <button class="pill map-select-btn hud-freeplay-btn" aria-label="Elegir otro mapa" title="Elegir otro mapa">${icon('map')}Mapas</button>
        ` : ''}
        ${lean ? '' : `<button class="pill mute mobile-only" aria-label="Sonido">${soundLabel()}</button>`}
        <button class="pill fullscreen ${lean ? '' : 'mobile-only'}" aria-label="Pantalla completa" title="Pantalla completa (F11)">${icon('fullscreen')}Pantalla</button>
        <button class="pill settings-btn-hud mobile-only" aria-label="Ajustes" title="Ajustes (Esc)">${icon('gear')}Ajustes</button>
        <button class="pill desktop-esc-hint" aria-label="Ajustes">${icon('gear')}Ajustes <kbd class="kbd-hint">Esc</kbd></button>
      </div>
      ${race ? raceHudHtml() : ''}
      <div class="toasts"></div>
      <div class="intro-banner">
        <small>${subtitle}</small>
        <strong>${course.name}</strong>
        <span>${race ? `Modo Carrera · ${course.race.laps} vuelta · ${course.race.length.toFixed(0)} m · gana el mejor tiempo` : freePlay ? `Modo Libre · Par ${course.par} · Sin tiempo ni rivales` : tiebreak ? `Desempate · Par ${course.par}` : `Par ${course.par}`}</span>
        ${course.tip ? `<em>${course.tip}</em>` : ''}
      </div>
      <div class="overview-banner"><span class="ov-mouse">Vista General del Mapa · Mueve el ratón para orbitar · Pulsa <kbd>Espacio</kbd> para volver</span><span class="ov-touch">Vista del mapa · Desliza para girarla · Pellizca para el zoom</span></div>
      <div class="cup-banner"></div>
      <div class="hole-timer" hidden><small>Tiempo para embocar</small><b>${timeLimit ?? ''}</b></div>
      <div class="hint">
        <span class="hint-touch">${race ? esc(t('race.hintTouch')) : 'Desliza: cámara · Pellizca: zoom · Arrastra la bola hacia atrás: tiro'}</span>
        <span class="hint-mouse">${race ? esc(t('race.hintMouse')) : 'Ratón para apuntar · Clic Izquierdo para calcular y disparar'} · Rueda: zoom · <kbd>Espacio</kbd> Ver mapa · <kbd>Esc</kbd> Ajustes</span>
      </div>
      <div class="desktop-controls-bar">
        ${race ? `<span><kbd>Clic</kbd> ${esc(t('race.barHold'))}</span>
        <span><kbd>Ratón</kbd> ${esc(t('race.barSteer'))}</span>
        <span><kbd>WASD</kbd> ${esc(t('race.barKeys'))}</span>` : `<span><kbd>Ratón</kbd> Apuntar y Disparar</span>
        <span><kbd>Clic Der</kbd> Cámara</span>`}
        <span><kbd>Rueda</kbd> Zoom</span>
        <span><kbd>Espacio</kbd> Vista mapa completo</span>
        <span><kbd>Esc</kbd> Ajustes</span>
        ${freePlay ? '<span><kbd>R</kbd> Reiniciar hoyo</span>' : ''}
      </div>
      <div class="power"><div class="fill"></div></div>
      <button class="map-btn" aria-label="Ver el hoyo completo">${icon('eye')}Ver mapa <kbd class="kbd-hint">Espacio</kbd></button>
      ${course.minimap ? '<button class="minimap off" type="button" title="Ampliar o reducir el minimapa (N)"><canvas></canvas></button>' : ''}
      <div class="stroke-marker" data-stroke-marker aria-live="polite" hidden>
        <b class="sm-num">0</b>
        <span class="sm-word">golpes</span>
      </div>
    </main>`);
  const gameClass = loadGolfGame();
  paintApp(view, { keepGame: keep });
  setMusic(themeMusic(themeOf(course))); // la del tema del hoyo o, si no tiene, la de partida
  const here = stillHere();
  gameClass.then((GolfGame) => {
    if (!here() || !view.isConnected) { prepared?.dispose(); return; } // se salió de la pantalla mientras cargaba el motor
    playScope?.dispose();
    playScope = createScope();
    // marcador de tus golpes (abajo a la derecha): solo lo mueve el onStroke local, nunca los rivales
    const strokeMarker = view.querySelector('[data-stroke-marker]');
    const strokeNumEl = strokeMarker?.querySelector('.sm-num');
    let shownStrokes = 0;
    const paintStrokes = (n) => {
      if (!strokeMarker) return;
      const s = strokeMarkerState({ strokes: n, par: course.par, max: maxStrokesOf(course) });
      strokeMarker.hidden = s.hidden;
      strokeMarker.style.setProperty('--sm-color', s.color);
      strokeMarker.classList.toggle('last', s.last);
      strokeMarker.querySelector('.sm-word').textContent = s.word;
      strokeMarker.setAttribute('aria-label', s.text);
      strokeNumEl.textContent = s.number;
      // animación corta solo al subir de golpes (no al reiniciar a 0)
      if (s.number !== shownStrokes && s.number > 0) {
        strokeMarker.classList.remove('pop');
        void strokeMarker.offsetWidth;
        strokeMarker.classList.add('pop');
      }
      shownStrokes = s.number;
    };
    paintStrokes(0);
    const distEl = view.querySelector('.dist');
    const power = view.querySelector('.power');
    const hint = view.querySelector('.hint');
    const cupBanner = view.querySelector('.cup-banner');
    const mapBtn = view.querySelector('.map-btn');
    const stageEl = view.querySelector('.stage');
    const timerEl = view.querySelector('.hole-timer');
    const showDistance = () => distEl && (distEl.textContent = `${game.distanceToCup().toFixed(1)} m`);
    const netEl = view.querySelector('.net-stats');
    if (netEl) mountNetStats(netEl, { ping: backend?.ping });
    // avisos menores (lava, agua, rivales…): solo en Modo Libre
    const notify = (text, color) => !lean && toast(text, color);
    const banner = (text) => {
      cupBanner.textContent = text;
      cupBanner.classList.add('show');
    };
    let holeGame = null; // el juego de este hoyo: `game` puede ser ya el de otra pantalla
    const finish = createHoleEnd({
      layers,
      getGame: () => holeGame,
      isCurrent: (g) => here() && game === g,
      onEnd: (g) => {
        endHoleAudio(); // ningún resultado se ve con la música o el ambiente del hoyo, acabe como acabe
        perf.stopFrames(`hole${perf.hole()}`);
        perf.mark('hole:done', { gl: perf.gl(g.renderer, 'hole:done') });
      },
      onDone: (g, strokes) => onDone(g, strokes, banner),
    });
    // Modo Libre: reiniciar el hoyo y cambiar de mapa los usan el HUD, la tecla R y el menú de pausa
    const restartHole = () => {
      if (onRestartHole) onRestartHole();
      else if (game) {
        game.restart();
        paintStrokes(0);
        showDistance();
        toast('Hoyo reiniciado al tee', '#00f076');
      }
    };
    const selectMap = () => {
      game.locked = true;
      game.exitPointerLock?.();
      game.dispose();
      if (onSelectMap) onSelectMap();
      else go('freeplay');
    };
    stageEl?.addEventListener('click', () => {
      if (!game?.overview && !layers.pauseOpen) {
        game?.requestPointerLock?.();
      }
    });

    gameGuard = () => {
      openSettingsMenu(); // con un aviso a la vista no hace nada
      return true;
    };
    // menú de pausa (src/ui/pauseMenu.js): Esc, el botón del HUD y «atrás» lo abren; la misma entrada lo cierra
    function openSettingsMenu() {
      if (layers.pauseOpen) return layers.resumePause();
      if (!layers.canPause) return;
      game.setPaused?.(true);
      game.exitPointerLock?.();
      const mode = freePlay ? 'free' : live ? 'live' : 'practice';
      const at = place(); // hoyo a la vista y si ya está enviado: lo mismo que usa «atrás»
      const secsLeft = () => (game.deadlineTick != null ? Math.max(0, Math.ceil((game.deadlineTick - game.tick) / 120)) : null);
      layers.openPause(view, {
        mode,
        tier: match?.tier ?? null,
        title: { ...at, tiebreak, courseNumber },
        chips: { par: course.par, strokes: shownStrokes, courseName: course.name },
        quit: { ...at, entryFee: match?.tier?.entryFee ?? 0 },
        clock: freePlay ? null : secsLeft,
        canFullscreen: !!document.fullscreenEnabled,
        isOverview: !!game.overview,
        mountSettings: (host) => mountSettingsPanel(host, { layout: 'modal', section: lastSection(), onQuality: () => game.refreshQuality?.() }),
        actions: {
          onResume: () => {
            game.setPaused?.(false);
            game.requestPointerLock?.();
          },
          onOverview: () => game.setOverview(!game.overview),
          onRestart: freePlay ? restartHole : null,
          onMap: freePlay ? () => { game.setPaused?.(false); selectMap(); } : null,
          onQuit: () => {
            game.setPaused?.(false);
            game.dispose();
            goHome();
          },
        },
      });
    }

    const handlers = {
      onOpenSettings: openSettingsMenu,
      onOverviewChange: (isOverview) => {
        view.querySelector('.overview-banner')?.classList.toggle('show', isOverview);
        if (mapBtn) {
          mapBtn.innerHTML = `${icon('eye')}${isOverview ? 'Volver a la bola' : 'Ver mapa'} <kbd class="kbd-hint">Espacio</kbd>`;
          mapBtn.classList.toggle('on', isOverview);
        }
      },
      onAim: (p) => {
        power.querySelector('.fill').style.height = `${p * 100}%`;
        power.classList.toggle('active', p > 0);
        power.classList.toggle('full', p >= 1);
      },
      onRival: (p, st) => {
        if (st.dq) {
          setChip(p.id, 'DQ', true);
          return;
        }
        setChip(p.id, st.strokes, st.sunk);
        if (st.sunk) notify(`${esc(p.name)} ha embocado en ${st.strokes}`, p.color);
      },
      onStroke: (n) => {
        if (n > 0) onShots?.(game.shots);
        setChip('me', n, false);
        paintStrokes(n);
        hint.classList.add('gone');
        view.querySelector('.desktop-controls-bar')?.classList.add('fade-out');
      },
      onCup: (n) => {
        endHoleAudio(); // ya mientras la cámara da la vuelta al hoyo, antes del resultado
        if (race) {
          banner(`¡META! ${formatRaceTime(game.raceSeconds(game.race?.finishTick ?? game.tick))}`);
          return;
        }
        setChip('me', n, true);
        banner(scoreLabel(n, course.par));
        if (distEl) distEl.textContent = '0 m';
      },
      onSunk: finish,
      onTimer: (left) => {
        if (left == null) return (timerEl.hidden = true);
        if (timerEl.hidden) notify(`¡${left} s para embocar o quedas descalificado!`, '#ff5a5a');
        timerEl.hidden = false;
        timerEl.querySelector('b').textContent = left;
        timerEl.classList.toggle('urgent', left <= 5);
        timerEl.classList.remove('tick');
        void timerEl.offsetWidth;
        timerEl.classList.add('tick');
      },
      onTimeUp: () => {
        if (freePlay) return;
        endHoleAudio();
        timerEl.hidden = true;
        setChip('me', 'DQ', true);
        banner(IS_PORTAL ? '¡Se acabó el tiempo!' : '¡Tiempo! Descalificado');
        cupBanner.classList.add('dq');
        playScope.timeout(() => finish(maxStrokesOf(course)), 1600); // si sale antes, no acaba el hoyo de otra partida
      },
      onRace: (st) => raceHud?.update(st),
      // modo carrera: al empezar a pulsar se va la ayuda; tus posiciones, para los amigos de la sala
      onDrive: () => {
        hint.classList.add('gone');
        view.querySelector('.desktop-controls-bar')?.classList.add('fade-out');
      },
      onDriveSample,
      onLip: () => notify('¡Uy! Demasiado fuerte para entrar', '#ffffff'),
      onLava: () => notify(`${icon('fire')} ¡A la lava! Vuelves al sitio del golpe`, '#ff8a3a'),
      onWater: () => notify(`${icon('drop')} ¡Al agua! Vuelves al sitio del golpe`, '#7fdcff'),
      onOut: () => notify(`${icon('palm')} ¡Fuera del campo! Vuelves al sitio del golpe`, '#b8f07a'),
      onFall: () => notify(`${icon('pit')} ¡Al agujero! Vuelves al sitio del golpe`, '#ffc400'),
      onRest: (n) => {
        showDistance();
        if (!freePlay && n >= maxStrokesOf(course)) finish(n);
      },
    };
    // tutorial guiado (Parte 2): escucha los avisos del juego; puede retener el final del hoyo (src/ui/guidedTour.js)
    // modo carrera: semáforo, crono y posición (src/ui/raceUi.js)
    const raceHud = race ? mountRaceHud(view, { record: bestTime(safeStore('localStorage'), course.race.id) }) : null;
    const gameHandlers = tutorial ? tutorial.wrap(handlers) : handlers;
    // hoyo preparado en la sala: se le dan los avisos y su canvas pasa a la pantalla (load toma el camino rápido).
    // F3: con el juego de la partida en curso, igual: sus avisos y su canvas a esta pantalla; load intercambia la escena
    const kept = keep && game && !game.disposed ? game : null;
    holeGame = game = prepared ?? kept ?? new GolfGame(stageEl, gameHandlers);
    if (prepared || kept) {
      game.setHandlers(gameHandlers);
      game.attach(stageEl);
    }
    game.load(course, { bots: freePlay ? [] : withBotSkins(match.id, rivals ?? players.filter((p) => p.isBot)), skin: progress.skin, instance: progress.instance(progress.skin.id), firstSunkTick, timeLimit: freePlay ? null : timeLimit, live }); // evolución apagada (nivel 0) hasta decidir la regla: skinEvolution.js
    const miniEl = view.querySelector('.minimap');
    game.setMinimap(miniEl);
    // con el ratón capturado para apuntar no se puede pulsar: tecla N
    if (miniEl) playScope.on(window, 'keydown', (e) => { if (e.code === 'KeyN' && !e.repeat && !layers.pauseOpen) miniEl.click(); });
    paintStrokes(0); // hoyo nuevo (también el preparado en la sala): el marcador empieza en 0
    onGame?.(game, { toast, view });
    tutorial?.started({ view, course, getGame: () => holeGame, restart: restartHole });
    showDistance();
    if (freePlay) {
      view.querySelector('.restart-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        restartHole();
      });
      view.querySelector('.map-select-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        selectMap();
      });
      const onKeyR = (e) => {
        if (e.code === 'KeyR' && !game?.paused && !layers.pauseOpen) {
          e.preventDefault();
          restartHole();
        }
      };
      playScope.on(window, 'keydown', onKeyR);
    }
    if (isMuted()) notify('Sonido silenciado · actívalo en Ajustes', '#ffffff');
    view.querySelector('.mute')?.addEventListener('click', toggleMute);
    const fsBtn = view.querySelector('.fullscreen');
    if (fsBtn) {
      fsBtn.addEventListener('click', () => {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => { });
        } else {
          document.exitFullscreen().catch(() => { });
        }
      });
      playScope.on(document, 'fullscreenchange', () => {
        fsBtn.innerHTML = `${icon('fullscreen')}${document.fullscreenElement ? 'Ventana' : 'Pantalla'}`;
      });
    }
    view.querySelector('.settings-btn-hud')?.addEventListener('click', openSettingsMenu);
    view.querySelector('.desktop-esc-hint')?.addEventListener('click', openSettingsMenu);
    function setChip(id, text, done) {
      const chip = view.querySelector(`.chip[data-id="${id}"]`);
      if (!chip) return;
      chip.querySelector('b').textContent = text;
      chip.classList.toggle('sunk', done);
      chip.classList.remove('bump');
      void chip.offsetWidth;
      chip.classList.add('bump');
    }
    function toast(text, color) {
      const el = h(`<div class="toast" style="--c:${color}">${text}</div>`);
      view.querySelector('.toasts').append(el);
      playScope.timeout(() => el.remove(), 2600);
    }
    mapBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      game.setOverview(!game.overview);
    });
  });
}

/** Descarga el modelo del casino mientras se elige franja. */
const preloadCasino = () => import('./game/render/courseModel.js').then((m) => m.preloadCourseModel(COURSE_SLOTS.find((c) => c?.rouletteTable))).catch(() => {});

/**
 * La Ruleta en una partida: se elige franja, cae el número y devuelve { course, players } para jugarlo. null si se ha
 * salido mientras se elegía, o si la partida ya se ha cerrado (entonces enseña el resultado).
 */
async function chooseRoulette({ match, hole, players, live = null }) {
  preloadCasino();
  importGolfGame().catch(() => {});
  setMusic(themeMusic(themeOf(COURSE_SLOTS.find((c) => c?.rouletteTable))));
  const ui = rouletteTableView({ hole, holes: match.holes, tiebreak: hole >= match.holes });
  layers.showNotice(ui.el);
  const alive = () => ui.el.isConnected && !live?.stopped;
  const play = live
    ? await pickOnline({ ask: (zone) => backend.tournaments.roulette(match.id, hole, zone), picked: ui.picked, alive, onState: ui.state })
    : await pickLocal({ picked: ui.picked });
  const here = alive();
  ui.el.remove();
  if (!play || !here) return null;
  if (play.closed) {
    liveClose.showResults(live);
    return null;
  }
  if (play.offline) {
    // el servidor guarda la franja y el número: al reintentar se sigue donde se quedó
    return new Promise((resolve) => retryMsg('No se ha podido elegir franja.', () => resolve(chooseRoulette({ match, hole, players, live })), { onCancel: () => { resolve(null); goHome(); } }));
  }
  return rouletteTable({ match, hole, players, ...play, cine: { text: rouletteCineText(play.zone, play.number), fixed: true } });
}

function playHole(match, index, { prepared = null, reuse = false, table = null } = {}) {
  const slot = COURSE_SLOTS[match.courses[index]];
  if (slot.rouletteTable && !table) {
    prepared?.dispose(); // la sala preparó el campo sin saber el número
    chooseRoulette({ match, hole: index, players: match.players }).then((chosen) => chosen && playHole(match, index, { reuse, table: chosen }));
    return;
  }
  const course = table?.course ?? slot;
  perf.setContext({ hole: index, course: course.name, courseIndex: match.courses[index] });
  let tutorial = null;
  const guided = match.tutorial && index === 0 ? {
    onGame: (g, { view }) => { tutorial = startTutorial(view, g); },
    onShots: () => tutorial?.stroke(1),
  } : {};
  playScreen(match, {
    ...guided,
    course,
    prepared,
    reuse,
    title: `Hoyo ${index + 1}/${match.holes}`,
    subtitle: `Hoyo ${index + 1}`,
    // portal: más margen tras el primero en embocar (45 s) y en el hoyo del tutorial (90 s), para que un jugador nuevo no quede fuera
    timeLimit: IS_PORTAL ? (match.tutorial && index === 0 ? 90 : 45) : HOLE_TIME_LIMIT,
    players: table?.players ?? match.players,
    place: () => holePlace({ index, holes: match.holes, sent: !!match.myHoles[index] }),
    onDone: (g, strokes) => {
      const bots = g.finishBots();
      const dq = g.timedOut;
      // F3: el hoyo siguiente se construye mientras se ve el resultado de este (nunca durante el hoyo)
      const nxt = nextToPrepare({ mode: match.service === practice ? 'practice' : 'local', index, holes: match.holes });
      if (nxt?.kind === 'hole') prepareNextHole(COURSE_SLOTS[match.courses[nxt.index]], botSkinsOf(match, match.players));
      match.myHoles[index] = { strokes, par: course.par };
      match.lastHole = { strokes, par: course.par, dq }; // el final lo enseña como franja «Último hoyo»
      const last = index + 1 >= match.holes;
      recordLocalHole({
        match,
        last,
        record: () => match.service.recordHole(match, index, course.par, strokes, bots, maxStrokesOf(course)),
        isCurrent: stillHere(),
        onHole: (standings) => showResultScreen(practiceHoleModel(match, index, course, strokes, standings, dq)),
        onLast: () => afterLastHole(match),
        onError: () => alertMsg('Se ha perdido la conexión con el servidor. Tu partida sigue guardada.'),
        recordMatch,
      });
    },
  });
}

// ---------- resultado único (src/ui/resultScreen.js) ----------
// Un solo punto pinta cualquier resultado (hoyo, espera en vivo y final). Los modelos de abajo solo pasan datos:
// los textos y las reglas viven en resultRules.js y texts/results.js.

/** Quien llama tras una espera comprueba antes que sigue en su partida. */
function showResultScreen(model) {
  layers.showResult(model);
  if (model.state === 'final' && model.mode === 'live') watchReplay(); // en sala, vigila «X quiere volver a jugar»
}

/** Fila de clasificación del modelo: datos de la partida + avatar y marco del asiento. */
const toRow = (p) => ({
  id: p.id, name: p.name, color: p.color, isBot: !!p.isBot, me: p.id === 'me', position: p.position, total: p.total,
  payout: p.payout, tiebreak: p.tiebreak, scores: p.scores, ...seatAvatar(p),
});

/** Tarjeta de golpes: una casilla por hoyo de la partida; null los que faltan por jugar. */
const holeCard = (match) => Array.from({ length: match.holes }, (_, i) => match.myHoles?.[i] ?? null);
/** Par de cada hoyo de la partida, sacado del curso (no de la tarjeta: un hoyo sin golpes propios también tiene par). */
const holePars = (match) => Array.from({ length: match.holes }, (_, i) => COURSE_SLOTS[match.courses[i]]?.par ?? null);

/** Lo que el estado final enseña de tu progreso (XP, marco, racha, recompensas). */
function finalExtras(gained) {
  const frame = prestigeUnlocked(gained, framesUnlocked);
  return {
    gained,
    prestige: frame ? { name: frame.name, style: frameStyle(frame.frame) } : null,
    streak: progress.state.streak,
    pendingRewards: progress.claimable.length,
  };
}

/** «Abrir»: reclama las recompensas pendientes y devuelve cuántas quedan. */
const claimAndCount = async () => {
  await claimRewards();
  return progress.claimable.length;
};

/** Sonidos del final: el ambiente del podio, el jingle con la medalla y las monedas con premio. */
const finalHooks = (won, position) => ({
  enter: () => { stopMusic(); enterFinale(); },
  medal: () => sfx.endJingle(won, position),
  coins: () => sfx.coins(),
});

/** Resultado de un hoyo de práctica o de mesa local (estado «hole»). «Siguiente hoyo» espera al hoyo preparado (F3). */
function practiceHoleModel(match, index, course, strokes, standings, dq) {
  return {
    state: 'hole',
    mode: match.service === practice ? 'practice' : 'local',
    tier: match.tier,
    card: holeCard(match),
    pars: holePars(match),
    hole: { index, holes: match.holes, par: course.par, strokes, dq, distance: null },
    standings: standings.map((p) => toRow(p)),
    exitWarning: quitWarning({ mode: 'practice', entryFee: match.tier.entryFee }), // «atrás» pregunta antes
    actions: {
      nextNumber: null,
      onNext: async () => {
        perf.mark('hole:next:click');
        await waitNextHole(); // hoyo siguiente preparado (F3): como mucho NEXT_WAIT_MS
        if (!layers.resultOpen) return; // se salió mientras tanto
        playHole(match, index + 1, { reuse: true });
      },
      onExit: () => goHome(), // solo para «atrás»: el hoyo no lleva botón de salir
    },
  };
}

// ---------- desempate ----------

function afterLastHole(match) {
  app.querySelector('.overlay')?.remove();
  if (match.forceTie) {
    const best = Math.min(...match.players.map((p) => p.total));
    const me = match.players.find((p) => !p.isBot);
    const bot = match.players.find((p) => p.isBot && p.total !== best) ?? match.players.find((p) => p.isBot);
    for (const p of [me, bot]) Object.assign(p, { total: best, scores: p.scores.map(() => best) });
  }
  const tied = leaders(match.players);
  if (tied.length < 2) return showResults(match);
  const meTied = tied.some((p) => !p.isBot);
  const courseId = tiebreakCourseId(match.id);
  const overlay = tiebreakNotice({
    tier: match.tier,
    tied: tied.map((p) => toRow(p)),
    total: tied[0].total,
    meTied,
    onPlay: async () => {
      overlay.remove(); // si no, el aviso taparía la ruleta y el resultado
      const curtain = await spinTiebreak(courseId);
      if (!curtain) return;
      const here = stillHere();
      // sin jugarlo tú no hay mapa al que entrar: el telón se abre sobre el resultado
      if (!meTied) return curtain.open(simulateTiebreak(match, tied, courseId));
      if (COURSE_SLOTS[courseId].rouletteTable) {
        curtain.close();
        const table = await chooseRoulette({ match, hole: match.holes, players: tied });
        if (table) playTiebreak(match, table.players, courseId, null, table.course);
        return;
      }
      await waitNextHole();
      if (!here()) return curtain.close(); // se salió mientras se preparaba el hoyo
      const started = new Promise((onGame) => playTiebreak(match, tied, courseId, onGame));
      curtain.open(started.then((g) => g.ready), stillHere());
    },
  });
  // F3: el desempate se construye mientras se ve este aviso (solo si lo juegas tú)
  const nxt = nextToPrepare({ mode: match.service === practice ? 'practice' : 'local', index: match.holes - 1, holes: match.holes, tied: meTied });
  if (nxt?.kind === 'tiebreak') prepareNextHole(COURSE_SLOTS[courseId], botSkinsOf(match, tied));
  layers.showNotice(overlay);
}

/**
 * Ruleta de mapas hasta el que toca. Devuelve el telón: el mapa elegido a pantalla completa, por encima de todo, que
 * tapa el cambio de pantalla. Quien llama lo abre (`open`) o lo quita (`close`). null si se ha salido mientras giraba.
 */
async function spinTiebreak(courseId) {
  // gira sobre el mismo pool que el sorteo (MATCH_COURSE_IDS): nunca muestra un mapa que no puede tocar
  const roulette = showTiebreakRoulette({ courses: TIEBREAK_POOL, winner: COURSE_SLOTS[courseId] });
  const here = stillHere();
  layers.showNotice(roulette.el);
  const curtain = await roulette.done;
  const still = here() && roulette.el.isConnected;
  roulette.el.remove();
  if (still) return curtain;
  curtain?.close();
  return null;
}

function playTiebreak(match, tied, courseId, onGame, course = COURSE_SLOTS[courseId]) {
  perf.setContext({ tiebreak: true, course: course.name, courseIndex: courseId });
  playScreen(match, {
    course,
    reuse: true,
    tiebreak: true,
    title: 'Desempate',
    subtitle: course.name,
    players: tied,
    onGame,
    place: () => holePlace({ index: match.holes, holes: match.holes, tiebreak: true }),
    onDone: (g, strokes, banner) => {
      g.finishBots();
      const scores = { me: tiebreakScore({ strokes, sunk: g.sunk, sunkTick: g.sunkTick, distance: g.distanceToCup() }) };
      for (const [id, r] of Object.entries(g.botResults())) scores[id] = tiebreakScore(r);
      // la partida ya está decidida: se cierra, paga y suma la XP ahora. Lo que se cancela al salir es enseñar el final
      settleLocalMatch(match, scores, recordMatch).catch(() => {}); // si falla, showResults lo intenta y deja reintentar
      const winner = Object.entries(scores).sort((a, b) => a[1] - b[1])[0][0];
      banner(winner === 'me' ? '¡Desempate ganado!' : 'Casi…');
      playScope.timeout(() => showResults(match, scores), 1400);
    },
  });
}

// si no estás en el empate, los rivales empatados juegan sin pantalla
function simulateTiebreak(match, tied, courseId) {
  let course = COURSE_SLOTS[courseId], players = tied;
  if (course.rouletteTable) ({ course, players } = rouletteTable({ match, hole: match.holes, players: tied, zone: 1, number: spinNumber() }));
  const segs = segmentsOf(course);
  const scores = {};
  for (const p of players) {
    const bot = new Bot(p, course, segs, Math.random);
    bot.finishInstantly(0);
    scores[p.id] = tiebreakScore(bot.result());
  }
  return showResults(match, scores);
}

// ---------- resultados ----------

/** Desempate: tu resultado (tiebreakScore), el mejor y tu puesto (null si no lo jugaste). */
function tiebreakInfo(scores) {
  if (scores?.me == null) return null;
  const sorted = Object.values(scores).sort((a, b) => a - b);
  return { mine: scores.me, best: sorted[0], position: sorted.indexOf(scores.me) + 1 };
}

/** Suma la XP, la victoria y la racha. Solo se pasa a los cierres de matchClose.js, que la llaman una vez por partida. */
const recordMatch = (summary) => progress.recordMatch(summary);

function showResults(match, tiebreak = {}) {
  return finishLocalMatch({
    match,
    tiebreak,
    isCurrent: stillHere(),
    record: recordMatch,
    show: (end) => showResultScreen(localFinalModel(match, tiebreak, end)),
    fail: (retry) => retryMsg('No se ha podido cerrar la partida.', retry, { cancelLabel: 'Volver al lobby', onCancel: () => goHome() }),
  });
}

/** Estado «final» de práctica y mesa local. */
function localFinalModel(match, tiebreak, { result, won, gained }) {
  const paid = match.tier.entryFee > 0;
  return {
    state: 'final',
    mode: match.service === practice ? 'practice' : 'local',
    status: paid ? 'settled' : 'practice',
    tier: match.tier,
    card: holeCard(match),
    pars: holePars(match),
    me: { position: result.me.position, of: PLAYERS_PER_MATCH, payout: result.me.payout, total: result.me.total },
    ranking: result.ranking.map((p) => toRow(p)),
    winnerTotal: result.ranking[0].total,
    tiebreak: tiebreakInfo(tiebreak),
    lastHole: match.lastHole ?? null,
    money: paid ? { pot: result.pot, commission: result.commission, prize: result.prize } : null,
    ...finalExtras(gained),
    hooks: finalHooks(won, result.me.position),
    actions: {
      // portal: anuncio entre partidas (el SDK decide si toca) al repetir o salir
      onAgain: () => { gameplayStop(); return midgameAd().then(() => startMatch(match.tier)); }, // el resultado sigue a la vista hasta que empieza: si falla, se puede repetir
      onExit: () => { gameplayStop(); return midgameAd().then(() => goHome()); },
      onClaim: claimAndCount,
    },
  };
}

// ---------- cofre (solo portal) ----------
async function openChest() {
  if (chestReadyAt() > Date.now()) return { state: 'wait' };
  const r = await rewardedAd();
  if (r === 'adblock') return { state: 'adblock' };
  markChestOpened();
  const res = progress.openChest();
  if (res.skin) { claimRewards(); return { state: 'skin', skin: res.skin }; }
  return { state: 'xp', xp: res.xp };
}

// Recompensas pendientes: se abren con «Abrir» en el resultado; las que queden, al llegar al hub o a Mesas.
let rewardsOpen = false;

async function claimRewards() {
  const list = progress.claimable;
  if (!list.length || rewardsOpen) return;
  rewardsOpen = true;
  try {
    await showSkinReveal(list, { progress });
    list.forEach((sk) => progress.claim(sk.id));
  } finally {
    rewardsOpen = false;
  }
}

// ---------- partidas en vivo contra jugadores reales ----------
//
// Al entrar en una mesa de pago se espera unos segundos en la sala a que entre
// más gente y la partida arranca a la vez para todos. Los huecos libres los
// ocupan bots (los mismos en todos los móviles) que nunca cuentan para el
// premio. Las bolas de los demás se ven en directo: llegan sus tiros por el
// canal en tiempo real y se repiten con la misma física. Los golpes que
// cuentan los sigue calculando el servidor.

const LIVE_BEAT_MS = 4000; // latido: estado de la partida (y "sigo conectado")
const LIVE_NEXT_MS = 1500; // pausa entre hoyos (sin marcador)
const LIVE_GRACE_TICKS = 120 * 6; // margen tras acabarse el contador del hoyo
const LIVE_HOLE_CAP_MS = 150000; // como mucho se espera esto a los demás en un hoyo

let currentLive = null;

/**
 * Para la partida en vivo (latido, canal, temporizadores) y, si no ha acabado, la abandona en el servidor.
 * Mientras se espera en la sala (live.searching) NO hace nada salvo con force: «Volver al lobby», goHome() y las
 * entradas a Mesas/Ajustes/Mapas no deben matar la búsqueda en segundo plano; cancelarla sí (force).
 * Devuelve la promesa del abandono (o undefined).
 */
function stopLive({ force = false } = {}) {
  stopReplay(); // la votación de «Volver a jugar» solo vive mientras se ve el resultado
  const live = currentLive;
  if (!live) return;
  if (live.searching && !force) return;
  app.querySelector('.overlay')?.remove();
  currentLive = null;
  live.stopped = true;
  live.warm?.cancel();
  live.warm = null;
  clearTimeout(live.beat);
  clearInterval(live.timer);
  clearInterval(live.waitTick);
  live.waitTick = null;
  live.room?.close();
  live.search?.abort(); // sin efecto si ya se canceló o empezó
  // salir a mitad de partida cuenta como abandono (lo que falte, con el máximo)
  if (!live.finished) {
    live.finished = true; // una sola llamada a leave, venga de donde venga
    return backend.tournaments.leave(live.match).catch(() => { });
  }
}

const liveNow = (match) => Date.now() + (match.clockOffset ?? 0);

async function startTournament(tier, rematchOf = null) {
  importGolfGame().catch(() => {});
  stopLive();
  perf.setContext({});
  perf.mark('click');
  let match;
  try {
    // revancha: el servidor junta en la misma sala a quienes la piden; si ya no vale, mesa normal
    match = await backend.tournaments.join(tier, TIERS, rematchOf).catch((e) => {
      if (e.code === 'rematch_invalid') return backend.tournaments.join(tier, TIERS);
      throw e;
    });
  } catch (e) {
    if (e instanceof InsufficientFundsError) return go('wallet');
    if (e.blocked) {
      backend.account?.load().catch(() => { });
      return showBlocked(e.code);
    }
    console.error('join_tournament', e);
    return alertMsg(`No se ha podido entrar en la partida. Prueba otra vez.${esc(errorRef(e))}`);
  }
  perf.mark('join:end');
  enterLive(match);
}

/** Entra en una partida: a la sala si aún no ha empezado, o al hoyo por el que vas. */
function enterLive(match) {
  importGolfGame().catch(() => {});
  // la misma mesa en la que ya esperas (doble toque, o el aviso del grupo de una partida que ya tienes): a su sala
  if (currentLive?.searching && currentLive.match.id === match.id) return showSearch();
  // otra búsqueda en marcha (p. ej. el grupo entra en un torneo mientras buscabas solo): se cancela
  // (recupera esa entrada) antes de entrar en esta
  const prev = activeSearch();
  if (prev && currentLive?.search !== prev) prev.cancel();
  stopLive({ force: true });
  const live = { match, botScores: [], finished: false, hole: -1, tying: false };
  currentLive = live;
  const beat = async () => {
    if (live.stopped) return;
    try {
      await backend.tournaments.status(match);
    } catch { }
    if (live.stopped) return;
    liveClose.beat(live);
    live.beat = setTimeout(beat, live.fast ? 1500 : LIVE_BEAT_MS);
  };
  live.beat = setTimeout(beat, 1500);
  if (match.me.finished) return liveClose.showResults(live);
  if (match.me.started || !match.startsAt || liveNow(match) >= match.startsAt) return beginLive(live);
  showLiveRoom(live);
}

/**
 * Sala de espera en vivo. La búsqueda (src/match/matchmakingController.js) sigue aunque se salga de la sala:
 * el latido (enterLive) le pasa jugadores y hora de arranque, y al llegar a 0 lanza la partida desde donde esté.
 */
function showLiveRoom(live) {
  const { match } = live;
  const { tier } = match;
  live.fast = true;
  live.searching = true;
  const legal = `${match.rematchOf ? `<p>${esc(t('matchmaking.rematchLegal'))}</p>` : ''}<p>${esc(t('matchmaking.liveLegal'))}</p>`;
  const search = createSearch({
    tier,
    mode: 'live',
    seats: match.seats,
    now: () => liveNow(match),
    info: {
      kicker: `${esc(tier.name)} · ${esc(t('matchmaking.liveKicker'))}`,
      title: esc(t(match.rematchOf ? 'matchmaking.rematchTitle' : 'matchmaking.liveTitle')),
      potNote: esc(t('matchmaking.livePotNote')),
      infoHtml: legal,
    },
    show: showSearch,
    // cancelar (sala o aviso): sale de la mesa y recupera la entrada; stopLive llama a leave una sola vez
    onCancel: () => stopLive({ force: true }),
    onLaunch: () => launchLive(live),
  });
  live.search = search;
  const sync = () => {
    for (let i = 0; i < match.seats; i++) {
      const p = match.players.find((q) => q.seat === i);
      search.setSeat(i, p ? { name: p.id === 'me' ? 'Tú' : p.name, color: p.color, me: p.id === 'me', ...seatAvatar(p) } : null);
    }
    if (match.startsAt) search.setStartsAt(match.startsAt);
  };
  live.onStatus = () => {
    if (search.phase === 'search') sync();
  };
  sync();
  go('matchmaking');
  perf.mark('room:shown');
}

/** Cuenta atrás a 0: bots en los huecos, arranque en el servidor, salida animada y primer hoyo. */
async function launchLive(live) {
  const { match } = live;
  const { search } = live;
  if (live.stopped || search.ended) return;
  // la sala vuelve delante para el arranque (y su retryMsg): el tutorial no se queda encima con #app inert
  tutorialView?.closeTutorial();
  perf.mark('room:launching');
  search.setPhase('launching');
  const shown = search.present(); // desde otra pantalla: vuelve a la sala para ver el arranque
  search.setStatus(t('matchmaking.fillingBots'));
  try {
    await backend.tournaments.status(match);
  } catch { }
  await shown;
  if (live.stopped) return;
  live.roster = buildRoster(match);
  // F2 en vivo: apagado (WARM_LIVE = false) hasta tener un entorno de pruebas; con false no se prepara nada
  if (WARM_LIVE) live.warm = gamePreloader.warm(warmRequest(match.courses[0], live.roster.filter((r) => r.id !== 'me').map((r) => r.skin)));
  for (const r of live.roster) {
    if (r.isBot) continue;
    search.setSeat(r.seat, { name: r.name, color: r.color, me: r.id === 'me', ...seatAvatar(r) });
  }
  for (const r of live.roster) {
    if (!r.isBot) continue;
    await wait(140);
    if (live.stopped) return;
    search.setSeat(r.seat, { name: r.name, color: r.color, isBot: true });
  }
  try {
    await backend.tournaments.start(match);
  } catch {
    if (live.stopped) return;
    search.setPhase('error');
    search.setStatus('No se ha podido empezar la partida.');
    return retryMsg('No se ha podido empezar la partida.', () => {
      search.setPhase('launching');
      return launchLive(live);
    }, {
      cancelLabel: 'Cancelar y salir',
      onCancel: () => {
        search.cancel();
        goHome();
      },
    });
  }
  if (live.stopped) return;
  if (live.warm) {
    await gamePreloader.hold(live.warm, search, HOLD_LIVE_MS);
    if (live.stopped) return;
  }
  perf.mark('room:go');
  search.go();
  await wait(380);
  if (live.stopped) return;
  await search.leave();
  perf.mark('room:end');
  if (!live.stopped) beginLive(live);
}

async function beginLive(live) {
  const { match } = live;
  live.fast = false;
  live.onStatus = null;
  live.searching = false; // ya en partida: salir cuenta como abandono (stopLive vuelve a actuar)
  tutorialView?.closeTutorial(); // también al volver a una partida ya empezada (sin pasar por launchLive)
  live.search?.finish();
  // volviendo a una partida que ya arrancó sin haber pulsado nada
  if (!match.me.started) await backend.tournaments.start(match).catch(() => { });
  if (live.stopped) return;
  live.roster ??= buildRoster(match);
  const others = live.roster.filter((r) => !r.isBot && r.id !== 'me').map((r) => r.seat);
  live.room ??= new LiveRoom(backend.db, match.id, match.me.seat, others);
  live.room.onDone = (_seat, hole, final) => {
    if (hole === live.hole && final.sunk) live.game?.noteRemoteSunk(final.sunkTick);
    live.check?.();
  };
  const i = match.me.holesPlayed;
  if (i < match.holes) playLiveHole(live, i);
  else liveAfterRound(live);
}

function playLiveHole(live, index, table = null) {
  const { match } = live;
  tutorialView?.closeTutorial(); // la partida empieza: el tutorial no se queda encima (ya cuenta como visto)
  app.querySelector('.overlay')?.remove();
  const slot = COURSE_SLOTS[match.courses[index]];
  if (slot.rouletteTable && !table) {
    live.hole = index;
    live.game = null;
    live.check = null;
    chooseRoulette({ match, hole: index, players: live.roster, live }).then((chosen) => chosen && !live.stopped && playLiveHole(live, index, chosen));
    return;
  }
  const course = table?.course ?? slot;
  const roster = table?.players ?? live.roster;
  perf.setContext({ hole: index, course: course.name, courseIndex: match.courses[index] });
  live.hole = index;
  live.game = null;
  live.check = null;
  const me = roster.find((r) => r.id === 'me');
  const rivals = roster
    .filter((r) => r.id !== 'me')
    .map((r) => (r.isBot ? { ...r, rng: seededRng(`${match.id}:${index}:${r.seat}`) } : { ...r, remote: live.room.feed(r.seat, index) }));
  // hoyo 1 preparado en la sala (solo con WARM_LIVE; si no, live.warm no existe)
  const prepared = index === 0 && live.warm && !table ? gamePreloader.take(live.warm, warmKey(course)) : null;
  live.warm = null;
  playScreen(match, {
    course,
    prepared,
    title: `Hoyo ${index + 1}/${match.holes}`,
    subtitle: `${match.tier.name} · en vivo`,
    players: [me, ...rivals],
    rivals,
    live: true,
    place: () => livePlace(live),
    timeLimit: match.timeLimit,
    onGame: (g, ui) => {
      live.game = g;
      live.ui = ui;
      // si alguien ya embocó antes de que cargara este hoyo, su contador ya corre
      for (const r of rivals) if (r.remote?.final?.sunk) g.noteRemoteSunk(r.remote.final.sunkTick);
    },
    onShots: (shots) => live.room.sendShots(index, shots),
    onDone: (g, strokes) => {
      live.room.sendDone(index, { shots: g.shots, strokes, sunk: g.sunk, sunkTick: g.sunkTick, dq: g.timedOut });
      submitOnline(match, index, g, (r) => waitLiveHole(live, index, course, r));
    },
  });
}

async function submitOnline(match, hole, g, then) {
  const { shots, aim, endTick } = g;
  try {
    then(await backend.tournaments.submitHole(match, hole, shots, aim, endTick));
  } catch (e) {
    if (currentLive?.match !== match) return;
    if (e.code === 'invalid_shots' || e.code === 'bad_request') return alertMsg('El servidor no ha podido validar los golpes de este hoyo.');
    if (['time_up', 'match_closed', 'wrong_hole', 'match_not_found'].includes(e.code)) return liveClose.showResults(currentLive);
    retryMsg(`Se ha perdido la conexión con el servidor. Tus golpes siguen guardados en este ${DEVICE}.`, () => submitOnline(match, hole, { shots, aim, endTick }, then));
  }
}

/**
 * Ya has terminado el hoyo: sigues viendo cómo juegan los demás hasta que
 * acaben todos los jugadores reales, se acabe el contador o pase demasiado
 * tiempo (quien se desconecta no bloquea a nadie).
 */
function waitLiveHole(live, index, course, result) {
  if (live.stopped || live.hole !== index) return;
  const { match } = live;
  const g = live.game;
  const since = Date.now();
  const panel = h('<div class="live-wait"><b>Esperando a los demás…</b><small></small></div>');
  live.ui?.view?.append(panel);
  const pending = () =>
    live.roster.filter((r) => {
      if (r.isBot || r.id === 'me') return false;
      const p = match.players.find((q) => q.id === r.id);
      if (!p || p.finished || !p.online || p.holesPlayed > index) return false;
      return !live.room.feed(r.seat, index).final;
    });
  let closed = false;
  const check = () => {
    if (closed || live.stopped || live.hole !== index) return;
    const left = pending();
    const secs = g?.deadlineTick != null ? Math.max(0, Math.ceil((g.deadlineTick - g.tick) / 120)) : null;
    const timeUp = g?.deadlineTick != null && g.tick > g.deadlineTick + LIVE_GRACE_TICKS;
    if (left.length && !timeUp && Date.now() - since < LIVE_HOLE_CAP_MS) {
      panel.querySelector('b').textContent = `Esperando a ${left.map((r) => r.name).join(', ')}`;
      panel.querySelector('small').textContent = secs != null ? (secs > 0 ? `${secs} s para que acabe el hoyo` : 'Se acabó el tiempo') : 'Mira cómo juegan en directo';
      return;
    }
    closed = true;
    clearInterval(iv);
    panel.remove();
    finishLiveHole(live, index, course, result);
  };
  live.check = check;
  live.onStatus = check;
  const iv = setInterval(check, 500);
  check();
}

async function finishLiveHole(live, index, course, result) {
  const { match } = live;
  live.check = null;
  live.onStatus = null;
  live.botScores[index] = live.game ? live.game.finishBots() : {};
  try {
    await backend.tournaments.status(match);
  } catch { }
  if (live.stopped || live.hole !== index) return;
  if (match.status !== 'open') return liveClose.showResults(live);
  // sin marcador entre hoyos: la clasificación sale solo al final de la partida.
  // Una pausa corta para ver el «¡Birdie!» del hoyo y se pasa al siguiente.
  const last = index + 1 >= match.holes;
  clearTimeout(live.timer);
  live.timer = setTimeout(() => {
    if (live.stopped || live.hole !== index) return;
    if (last) liveAfterRound(live);
    else {
      perf.mark('hole:next:click', { auto: true }); // en vivo el paso al siguiente hoyo es automático
      playLiveHole(live, index + 1);
    }
  }, LIVE_NEXT_MS);
}

/**
 * Tras el último hoyo: no decides hasta que todos los jugadores reales hayan cerrado
 * su ronda (o se hayan desconectado). Así el que acaba primero también ve si empata.
 */
function liveAfterRound(live) {
  tutorialView?.closeTutorial(); // la espera y los resultados no quedan debajo del tutorial con #app inert
  app.querySelector('.overlay')?.remove();
  live.waitClock = null;
  live.decided = false;
  live.fast = true;
  live.onStatus = () => liveClose.decide(live);
  liveClose.decide(live);
}

const liveClose = createLiveClose({
  finish: (match) => backend.tournaments.finish(match),
  status: (match) => backend.tournaments.status(match),
  // una sola vez por partida (null si ya estaba: se pinta igual, sin XP ni suma doble)
  record: (live) => recordOnce({
    match: live.match,
    rows: liveRanking(live).all,
    parOf: (i) => COURSE_SLOTS[live.match.courses[i]]?.par ?? null,
    record: recordMatch,
  }),
  stopLive: () => stopLive(),
  clearNotices: () => app.querySelector('.overlay')?.remove(),
  showWaiting,
  playTiebreak: liveTiebreak,
  showFinal: (live, gained) => showResultScreen(liveFinalModel(live, gained)),
  showGone: () => alertMsg('No se ha podido cerrar la partida.'),
});

// ---------- espera y resultado en vivo (ResultScreen) ----------

/** Tu tarjeta en vivo: lo jugado hasta ahora y null en lo que falta. */
const liveCard = (match) => Array.from({ length: match.holes }, (_, i) => (match.me.scores?.[i] != null ? { strokes: match.me.scores[i], par: COURSE_SLOTS[match.courses[i]]?.par ?? null } : null));

/** Estado «waiting»: ya has terminado y faltan jugadores reales. */
function waitingModel(live, pendingOf) {
  const { match } = live;
  const g = live.game && !live.game.disposed ? live.game : null;
  // foto del reloj al entrar: el juego de detrás se para y su tick ya no avanza, así que se descuenta con la hora real
  live.waitClock ??= { secs: g?.deadlineTick != null ? Math.max(0, Math.ceil((g.deadlineTick - g.tick) / 120)) : null, at: Date.now() };
  // posición provisional solo entre quienes ya cerraron su ronda: los demás tienen el total a medias
  const done = match.players.filter((p) => roundComplete(p, match.holes));
  const provisional = done.length > 1 && roundComplete(match.me, match.holes)
    ? { position: 1 + done.filter((p) => p.id !== 'me' && p.total < match.me.total).length }
    : null;
  // no estás en el empate: se avisa de quién juega el desempate y de que puedes irte
  const tied = roundReady(match.players, match.holes) ? humanLeaders(match.players, match.holes) : [];
  const tiebreakers = tied.length >= 2 && !tied.some((p) => p.id === 'me') ? tied.map((p) => p.name) : null;
  return {
    state: 'waiting',
    mode: 'live',
    tiebreakers,
    tier: match.tier,
    card: liveCard(match),
    pars: holePars(match),
    pending: pendingOf(match).map((p) => toRow(p)),
    clock: live.waitClock.secs != null ? live.waitClock : null,
    provisional,
    ...waitingExit(live, liveQuitText),
    actions: { onExit: () => goHome() },
  };
}

/** Pinta la espera y la mantiene viva: cambios del servidor (onStatus) y reloj cada segundo, siempre en el sitio. */
function showWaiting(live, pendingOf) {
  live.fast = true;
  live.waitPending = pendingOf;
  showResultScreen(waitingModel(live, pendingOf));
  live.waitTick ??= setInterval(() => {
    if (live.stopped || !layers.resultOpen || !live.waitPending) return;
    showResultScreen(waitingModel(live, live.waitPending));
  }, 1000);
}

/** Estado «final» de una partida en vivo (también al volver a entrar en una ya acabada, con o sin XP nueva). */
function liveFinalModel(live, gained) {
  const { match } = live;
  const { me, tier } = match;
  const cancelled = match.status === 'cancelled';
  const { all, rows } = liveRanking(live);
  const mine = all.find((r) => r.id === 'me');
  const won = cancelled ? mine?.position === 1 : me.position === 1; // 2.º y 3.º también cobran, pero ganar es ser 1.º
  const position = cancelled ? mine?.position ?? 1 : me.position;
  const byTiebreak = match.players.filter((p) => p.tiebreak != null).sort((a, b) => a.tiebreak - b.tiebreak);
  return {
    state: 'final',
    mode: 'live',
    status: cancelled ? 'cancelled' : 'settled',
    tier,
    card: liveCard(match),
    pars: holePars(match),
    me: { position, of: cancelled ? all.length : match.players.length, payout: cancelled ? 0 : me.payout ?? 0, total: cancelled ? mine?.total ?? me.total : me.total },
    ranking: rows.map((r) => toRow(r)),
    winnerTotal: Math.min(...rows.filter((r) => !r.isBot).map((r) => r.total)),
    tiebreak: !cancelled && me.tiebreak != null && byTiebreak.length > 1
      ? { mine: me.tiebreak, best: byTiebreak[0].tiebreak, position: byTiebreak.findIndex((p) => p.id === 'me') + 1 }
      : null,
    lastHole: null,
    money: cancelled ? null : { pot: match.pot, commission: match.commission, prize: match.prize },
    ...finalExtras(gained),
    hooks: finalHooks(won, position),
    actions: {
      onAgain: () => replayAgain(tier, match.id),
      onExit: () => goHome(),
      onClaim: claimAndCount,
    },
  };
}

/** Mapa del desempate de la partida en vivo. Espera mientras alguien siga jugando; null si se sale o la partida ya no existe. */
async function revealTiebreak(live) {
  let failures = 0;
  for (;;) {
    if (live.stopped) return null;
    try {
      return await backend.tournaments.revealTiebreak(live.match.id);
    } catch (e) {
      if (e.code === 'match_not_found') return null;
      // not_ready: alguien aún juega, se espera. Otro error se reintenta unas veces y luego se avisa.
      if (e.code !== 'not_ready' && ++failures >= 10) {
        alertMsg('No se ha podido empezar el desempate. Vuelve a entrar en la partida.');
        return null;
      }
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }
}

function liveTiebreak(live, tied) {
  const { match } = live;
  layers.closeAll(); // la espera (y su pregunta de salida) deja paso al aviso y devuelve el dibujo al juego
  live.tying = true;
  clearInterval(live.waitTick);
  live.waitTick = null;
  live.waitPending = null;
  live.waitClock = null;
  const overlay = tiebreakNotice({
    tier: match.tier,
    tied: tied.map((p) => toRow(p)),
    total: tied[0].total,
    meTied: true,
    autoSecs: 5,
    onPlay: () => play(),
  });
  const play = async () => {
    clearTimeout(auto);
    if (live.stopped || !overlay.isConnected) return;
    overlay.remove();
    // el mapa lo sortea el servidor: se pide ahora, cuando ya no juega nadie (ver tiebreak_course)
    const courseId = await revealTiebreak(live);
    if (courseId == null || live.stopped) return;
    let course = COURSE_SLOTS[courseId];
    let curtain = await spinTiebreak(courseId);
    if (!curtain) return;
    if (live.stopped) return curtain.close();
    let started;
    const ready = new Promise((resolve) => (started = resolve));
    const hole = match.holes;
    live.hole = hole;
    let me = live.roster.find((r) => r.id === 'me');
    // los rivales salen de los empatados: si falta alguno en el roster, se monta con sus datos del servidor
    let rivals = tied
      .filter((p) => p.id !== 'me')
      .map((p) => ({
        ...(live.roster.find((r) => r.id === p.id) ?? { id: p.id, seat: p.seat, name: p.name, color: p.color, skin: p.skin, human: true }),
        remote: live.room.feed(p.seat, hole),
      }));
    if (course.rouletteTable) {
      curtain.close();
      curtain = null;
      const table = await chooseRoulette({ match, hole, players: [me, ...rivals], live });
      if (!table || live.stopped) return;
      course = table.course;
      [me, ...rivals] = table.players;
    }
    playScreen(match, {
      course,
      tiebreak: true,
      title: 'Desempate',
      subtitle: course.name,
      players: [me, ...rivals],
      rivals,
      live: true,
      place: () => livePlace(live),
      timeLimit: match.timeLimit,
      onGame: (g, ui) => {
        live.game = g;
        live.ui = ui;
        started(g.ready);
        for (const r of rivals) if (r.remote?.final?.sunk) g.noteRemoteSunk(r.remote.final.sunkTick);
      },
      onShots: (shots) => live.room.sendShots(hole, shots),
      onDone: (g, strokes, banner) => {
        live.room.sendDone(hole, { shots: g.shots, strokes, sunk: g.sunk, sunkTick: g.sunkTick, dq: g.timedOut });
        submitOnline(match, hole, g, (r) => liveClose.tiebreakSent(live, () => banner(tiebreakText({ strokes: r.strokes, sunk: r.distance === 0, distance: r.distance }))));
      },
    });
    curtain?.open(ready, stillHere());
  };
  const auto = setTimeout(play, 5000);
  layers.showNotice(overlay);
}

/** Clasificación final: jugadores reales por su puesto y, aparte, los bots (sin puesto ni premio). */
function liveRanking(live) {
  const { match } = live;
  const all = liveStandings(match, live.roster ?? buildRoster(match), live.botScores);
  const humans = all
    .filter((r) => !r.isBot)
    .sort((a, b) => (a.position ?? 99) - (b.position ?? 99) || a.total - b.total)
    .map((r) => ({ ...r, position: match.status === 'settled' ? match.players.find((p) => p.id === r.id)?.position : r.position }));
  const bots = all.filter((r) => r.isBot).map((r) => ({ ...r, position: '–' }));
  return { all, humans, rows: [...humans, ...bots] };
}

function retryMsg(text, retry, { onCancel, cancelLabel = 'Cancelar y salir' } = {}) {
  app.querySelector('.overlay')?.remove();
  const cancelBtnHtml = onCancel
    ? `<button type="button" class="ghost cancel">${icon('close')}${esc(cancelLabel)}</button>`
    : '';
  const overlay = h(`
    <div class="overlay">
      <div class="card">
        <h2>Sin conexión</h2>
        <p class="sub">${text}</p>
        <button type="button" class="primary retry">${icon('restart')}Reintentar</button>
        ${cancelBtnHtml}
      </div>
    </div>`);
  overlay.querySelector('button.primary').addEventListener('click', () => {
    overlay.remove();
    retry();
  });
  if (onCancel) {
    overlay.querySelector('button.cancel')?.addEventListener('click', () => {
      overlay.remove();
      onCancel();
    });
  }
  layers.showNotice(overlay);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function alertMsg(text) {
  app.querySelector('.overlay')?.remove();
  const overlay = h(`
    <div class="overlay">
      <div class="card">
        <h2>Ups</h2>
        <p class="sub">${text}</p>
        <button class="primary">${icon('back')}Volver al lobby</button>
      </div>
    </div>`);
  overlay.querySelector('button').addEventListener('click', () => goHome());
  layers.showNotice(overlay);
}

// ---------- juego libre en solitario ----------

/** Resuelve con el siguiente fotograma ya pintado (o a los 120 ms: con la pestaña oculta no hay fotogramas). */
const painted = () => new Promise((done) => {
  const id = setTimeout(done, 120);
  requestAnimationFrame(() => setTimeout(() => { clearTimeout(id); done(); }, 0));
});

/** Foto de public/ de las tarjetas que no son hoyos (circuitos y ruleta): la misma que pinta screens/maps.js. */
const cardPhoto = (path) => `${import.meta.env?.BASE_URL ?? '/'}${path}`;

let mapLoad = null; // carga en marcha (una a la vez)

/** Elegir un hoyo en «Mapas». */
function openMap(courseIndex) {
  const course = COURSES[courseIndex];
  loadMap({ course, src: staticCoursePreview(course), play: (o) => playFreePlay(courseIndex, o) });
}

/**
 * Entra a un campo elegido en «Mapas» (hoyo, circuito o ruleta) tras su pantalla de carga; con el tutorial guiado, directo.
 * play({ prepared, onGame }) monta la partida; ghosts: skins de los rivales, para tener sus materiales listos.
 * onCancel: «Volver» sin haber entrado, con la pantalla de debajo aún puesta.
 */
function loadMap({ course, src, ghosts = [], play, onCancel = null }) {
  if (mapLoad) return;
  if (tutorialView?.tutorialActive()) { play({}); return; }
  const stage = playStage, route = router?.top?.id;
  let entered = false;
  // la pantalla manda en el teclado: Esc es «Volver» y los atajos de los menús no actúan debajo
  const onKey = (e) => {
    if (e.key === 'Tab' || e.key === 'Enter') return; // los lleva la propia pantalla (mapLoading.js)
    e.stopImmediatePropagation();
    if (e.code !== 'Escape') return;
    e.preventDefault();
    mapLoad?.back();
  };
  window.addEventListener('keydown', onKey, true);
  mapLoad = startMapLoad({
    show: (on) => {
      const view = showMapLoading({ name: course.name, src: src ?? '', ...on });
      app.inert = true;
      return view;
    },
    painted,
    limitMs: MAP_LOAD_MS,
    preload: (onBytes) => (course.model ? import('./game/render/courseModel.js').then((m) => m.preloadCourseModel(course, onBytes)) : null),
    importGame: importGolfGame,
    warm: (opts) => gamePreloader.warm({ ...warmRequest(null, ghosts), course, ...opts }),
    take: (handle) => gamePreloader.take(handle, warmKey(course)),
    alive: () => !game && playStage === stage && router?.top?.id === route,
    enter: (prepared) => {
      entered = true;
      const ready = new Promise((ok) => play({ prepared, onGame: (g) => ok(g.ready) }));
      return { ready, alive: stillHere() };
    },
    leave: () => { releasePlay(); go('freeplay'); },
    onClose: () => {
      window.removeEventListener('keydown', onKey, true);
      app.inert = false;
      mapLoad = null;
      if (!entered && playStage === stage) onCancel?.();
    },
  });
}

// reuse (F3): siguiente o repetir desde el resultado reutilizan el juego (sin preparar nada: no hay sala).
// «Reiniciar» (botón, R y Ajustes) sigue igual que antes: juego nuevo.
export function playFreePlay(courseIndex, { reuse = false, prepared = null, onGame = null } = {}) {
  importGolfGame().catch(() => {});
  // tutorial guiado: elegir un hoyo en Mapas (o reiniciarlo) empieza o sigue la Parte 2. Sin tiempo ni penalización:
  // el Modo Libre ya va sin cuenta atrás (timeLimit: null) y sin límite de golpes.
  const tutorial = tutorialView?.playHooks(courseIndex) ?? null;
  if (!tutorial && tutorialView?.blocksNav()) return; // en Mapas del tutorial solo valen los hoyos con hoyo (no el desempate)
  const course = COURSES[courseIndex];
  const holeNum = courseIndex + 1;
  const totalHoles = COURSES.length;

  playScreen(null, {
    course,
    reuse,
    prepared,
    onGame,
    freePlay: true,
    title: `Hoyo ${holeNum}/${totalHoles}`,
    subtitle: `Modo Libre · Hoyo ${holeNum}`,
    players: [{ id: 'me', name: 'Tú', color: '#00f076', isBot: false }],
    timeLimit: null,
    tutorial,
    onRestartHole: () => playFreePlay(courseIndex),
    onSelectMap: () => go('freeplay'),
    courseNumber: holeNum,
    onDone: (g, strokes, _banner) => {
      freePlayResult(courseIndex, course, strokes, g.distanceToCup());
    },
  });
}

// Modo Libre: resultado del hoyo (estado «hole» de la ResultScreen). Siguiente y repetir reutilizan el juego (F3).
function freePlayResult(courseIndex, course, strokes, distance) {
  const nextIndex = courseIndex + 1 < COURSES.length ? courseIndex + 1 : null;
  showResultScreen({
    state: 'hole',
    mode: 'free',
    tier: null,
    card: [{ strokes, par: course.par }],
    pars: [course.par],
    hole: { index: 0, holes: 1, par: course.par, strokes, dq: false, distance: null },
    standings: null,
    actions: {
      nextNumber: nextIndex != null ? nextIndex + 1 : null,
      onNext: nextIndex != null ? () => playFreePlay(nextIndex, { reuse: true }) : null,
      onRetry: () => playFreePlay(courseIndex, { reuse: true }),
      onMap: () => go('freeplay'),
      onExit: () => goHome(),
    },
  });
  sfx.cup();
}

// ---------- La Ruleta (casino) ----------
// Local y sin servidor (como el Modo Carrera): eliges franja (0, 1-12, 13-24 o 25-36), gira la ruleta y el número que
// sale es el hoyo; tu franja decide dónde sales. Elegir el 0 y que salga el 0 gana sin dar un golpe.
export function playRoulette() {
  importGolfGame().catch(() => {});
  // el motor y el modelo del casino se descargan mientras se elige la franja
  import('./game/render/courseModel.js').then((m) => m.preloadCourseModel(rouletteCourse({ zone: 1, number: 1 }))).catch(() => {});
  paintApp(rouletteSelectView({
    // el giro se ve dentro del juego (render/rouletteCine.js): la bola cae, el bolsillo se vuelve hoyo y la cámara va a la salida
    onPick: (zone) => playRouletteHole(zone, spinNumber(), { spin: true, load: true }),
    onBack: () => go('freeplay'),
  }));
}

const ROULETTE_COLORS = { red: '#ff5560', black: '#e8e2d4', green: '#3ddc84' };

/** Rótulos de la secuencia de entrada (ya traducidos): lo que se lee mientras la bola gira y al caer. */
function rouletteCineText(zone, number) {
  const zoneLabel = ZONES[zone].label;
  const color = colorOf(number);
  const plenary = isPlenary(zone, number);
  const verdict = plenary ? t('roulette.plenarySub')
    : zoneOf(number) === zone ? t('roulette.hit', { zone: zoneLabel })
      : zone === 0 ? t('roulette.missZero', { n: number }) : t('roulette.miss', { zone: zoneLabel, n: number });
  const colorName = t(`roulette.color${{ red: 'Red', black: 'Black', green: 'Green' }[color]}`);
  return { spinning: t('roulette.spinning'), falls: plenary ? t('roulette.plenary') : colorName, line: verdict, color: ROULETTE_COLORS[color] };
}

// load: elegida la franja, el casino se carga detrás de su pantalla; el giro empieza al entrar
export function playRouletteHole(zone, number, { spin = false, load = false } = {}) {
  const course = rouletteCourse({ zone, number, cine: spin ? { text: rouletteCineText(zone, number) } : null });
  const label = ZONES[zone].label;
  const play = ({ prepared = null, onGame = null } = {}) => playScreen(null, {
    course,
    prepared,
    onGame,
    freePlay: true,
    title: ROULETTE_NAME,
    subtitle: `${ROULETTE_NAME} · Franja ${label}`,
    players: [{ id: 'me', name: 'Tú', color: '#00f076', isBot: false }],
    timeLimit: null,
    // reiniciar el hoyo no repite el giro: el número ya ha salido
    onRestartHole: () => playRouletteHole(zone, number),
    onSelectMap: () => go('freeplay'),
    courseNumber: null,
    onDone: (g, strokes) => rouletteResult(zone, number, course, strokes),
  });
  if (load) loadMap({ course, src: cardPhoto('courses/ruleta-casino.webp'), play, onCancel: playRoulette });
  else play();
}

// Resultado (estado «hole» de la ResultScreen): repetir = girar otra vez desde el selector de franja.
function rouletteResult(zone, number, course, strokes) {
  showResultScreen({
    state: 'hole',
    mode: 'free',
    tier: null,
    card: [{ strokes, par: course.par }],
    pars: [course.par],
    hole: { index: 0, holes: 1, par: course.par, strokes, dq: false, distance: null },
    standings: null,
    actions: {
      nextNumber: null,
      onNext: null,
      onRetry: () => playRoulette(),
      onMap: () => go('freeplay'),
      onExit: () => goHome(),
    },
  });
  sfx.cup();
}

// ---------- modo carrera ----------
// Una vuelta al circuito elegido (src/game/race/raceTracks.js) contra 7 bots que corren a la vez: gana el mejor tiempo.
// Solo local (sin servidor).
const RACE_NAMES = ['Lucía', 'Marco', 'Sofía', 'Diego', 'Valen', 'Hugo', 'Nora', 'Iker', 'Alba', 'Leo', 'Carla', 'Mateo', 'Vera', 'Pablo'];

// load: desde su tarjeta de «Mapas», con pantalla de carga
export function playRace(trackId, { load = false } = {}) {
  const rng = Math.random;
  const names = [...RACE_NAMES].sort(() => rng() - 0.5);
  const looks = rivalLooks(RACE_RIVALS, rng);
  const rivals = names.slice(0, RACE_RIVALS).map((name, i) => ({ id: `bot${i}`, name, skill: 0.55 + rng() * 0.4, isBot: true, color: PLAYER_COLORS[i + 1], ...looks[i] }));
  // tu casilla de la parrilla, al azar (como en una carrera de verdad)
  const course = raceCourse({ slot: Math.floor(rng() * (RACE_RIVALS + 1)), track: trackId });
  const players = [{ id: 'me', name: 'Tú', color: PLAYER_COLORS[0], isBot: false }, ...rivals];
  const match = { id: `race-${Date.now()}`, tier: null, players };
  const play = ({ prepared = null, onGame = null } = {}) => playScreen(match, {
    course,
    prepared,
    onGame,
    race: true,
    title: 'Modo Carrera',
    subtitle: 'Modo Carrera',
    players,
    rivals,
    timeLimit: null,
    onDone: (g) => raceDone(g, course, players),
  });
  if (load) loadMap({ course, src: cardPhoto(RACE_TRACKS.find((x) => x.id === course.race.id).preview), ghosts: botSkinsOf(match, players), play });
  else play();
}

// Carrera con el grupo: mismo circuito y salida para todos. Los rivales son los demás de la sala en directo (sus
// posiciones llegan por LiveRoom y raceGhost.js las reproduce, con la skin que llevan ahora); al acabar cada uno manda
// su tiempo y sale la clasificación con la foto y el marco de cada uno.
function playRaceRoom({ room, seed, order, track, members }) {
  const mine = members.find((m) => m.me);
  const mySeat = Math.max(0, order.indexOf(mine?.name));
  const live = new LiveRoom(backend.db, `race-${seed}-${order.join('_')}`, mySeat, order.map((_, i) => i).filter((i) => i !== mySeat));
  const look = (name) => members.find((m) => m.name === name) ?? {};
  const players = order.map((name, seat) => {
    const m = look(name);
    const base = { name: seat === mySeat ? 'Tú' : name, realName: name, seat, color: PLAYER_COLORS[seat % PLAYER_COLORS.length], isBot: false, avatar: fromWire(m.avatar), frame: frameById(m.frame) };
    return seat === mySeat ? { ...base, id: 'me', me: true } : { ...base, id: `p:${name}`, skin: room.skinOf(name), remote: live.feed(seat, 0) };
  });
  const me = players[mySeat];
  const rivals = players.filter((p) => !p.me);
  const course = raceCourse({ slot: mySeat, track });
  const match = { id: `race-room-${seed}`, tier: null, players };
  let closed = false, batch = [];
  const close = () => { if (!closed) { closed = true; room.close(); live.close(); } };
  playScreen(match, {
    course, race: true, title: 'Carrera con amigos', subtitle: 'Carrera con amigos',
    players, rivals, timeLimit: null,
    // van contadas desde la salida (cada uno sale en su momento): así se ven en el mismo punto de la carrera
    onDriveSample: ({ t: tick, x, z, end }) => {
      batch.push([tick, Math.round(x * 1000) / 1000, Math.round(z * 1000) / 1000]);
      if (batch.length < SAMPLE_BATCH && !end) return;
      live.sendDrive(0, batch, end);
      batch = [];
    },
    onDone: (g) => {
      const res = g.raceResults().find((r) => r.me);
      room.finish({ time: res?.time ?? null });
      g.locked = true;
      const entry = (p, f) => ({ me: !!p.me, name: p.name, color: p.color, ...raceFace(p, seatAvatar(me)), time: f?.time ?? null });
      const build = () => [entry(me, res), ...rivals.map((p) => entry(p, room.finishes.get(p.realName)))]
        .sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity));
      const show = () => {
        const results = build();
        close();
        paintApp(raceResultView({ trackName: course.name, results, record: null, newRecord: false, onRetry: () => go('room'), onMaps: () => go('freeplay'), onExit: () => goHome() }));
        if (results[0]?.me && res?.time != null) sfx.cup();
      };
      const allIn = () => rivals.every((p) => room.finishes.has(p.realName));
      if (allIn()) return show();
      // esperando al resto (tope 90 s tras acabar tú: quien no haya llegado cuenta como no terminado)
      paintApp(h('<main class="screen loading"><h1>Carrera con amigos</h1><p class="sub">Esperando a que acaben los demás…</p></main>'));
      const timer = setTimeout(show, 90000);
      room.onFinish = () => { if (allIn()) { clearTimeout(timer); show(); } };
    },
  });
}

function raceDone(g, course, players) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const results = g.raceResults().map((r) => ({ ...r, name: byId.get(r.id)?.name ?? r.id, color: byId.get(r.id)?.color, ...raceFace(byId.get(r.id), seatAvatar({ id: 'me' })) }));
  const store = safeStore('localStorage');
  const record = bestTime(store, course.race.id);
  const mine = results.find((r) => r.me);
  const newRecord = mine?.time != null && saveBestTime(store, course.race.id, mine.time);
  g.locked = true;
  paintApp(raceResultView({
    trackName: course.name,
    results,
    record,
    newRecord,
    onRetry: () => playRace(course.race.id), // el mismo circuito
    onMaps: () => go('freeplay'),
    onExit: () => goHome(),
  }));
  game = null;
  if (results[0]?.me && mine?.time != null) sfx.cup();
}

installThumbObserver(app, (id) => progress.instance(id));
const skinLab = isSkinLabRequested();
if (skinLab) {
  app.innerHTML = '';
  loadSkinInspector().then(({ mountSkinLab }) => mountSkinLab(app));
} else {
  app.innerHTML = '<main class="screen loading"><h1>Golf Cash Battle</h1><p class="sub">Conectando…</p></main>';
  // en portales: el SDK silencia el juego durante los anuncios sin tocar la preferencia del jugador
  const portalReady = IS_PORTAL ? initPortal({
    mute: () => { adMuted = true; syncMute(); },
    unmute: () => { adMuted = false; syncMute(); },
    setMuted: (m) => {
      portalMuted = m;
      syncMute();
      document.querySelectorAll('.pill.mute').forEach((b) => (b.innerHTML = soundLabel()));
    },
  }).then(loadingStart) : Promise.resolve();
  portalReady.then(createBackend).then(async (b) => {
    if (b.mode === 'auth') {
      // sin sesión: pantallas de entrada. Al entrar se recarga para arrancar limpio con la cuenta
      mountAuth(app, b.auth, { recovery: b.recovery, guest: b.guest, linkError: b.linkError, onDone: () => location.replace(location.origin + location.pathname + location.hash) });
      boot.noSession();
      return;
    }
    boot.session();
    backend = b;
    ({ wallet, matches } = b);
    if (b.account) {
      avatar = new AvatarStore(b.user.id);
      avatar.onChange = (v) => b.account.setAvatar(toWire(v));
      avatar.hydrate(b.account.profile?.avatar);
      // ajustes: se suben un rato después del último cambio (los deslizadores cambian muchas veces)
      let settingsTimer = 0, settingsQueued = null;
      const sendSettings = () => {
        clearTimeout(settingsTimer);
        if (!settingsQueued) return;
        const v = settingsQueued;
        settingsQueued = null;
        b.account.setSettings(v).catch(() => { });
      };
      settings.onChange = (s) => {
        settingsQueued = s;
        clearTimeout(settingsTimer);
        settingsTimer = setTimeout(sendSettings, 800);
      };
      addEventListener('pagehide', sendSettings);
      settings.hydrate(b.account.profile?.settings, b.user.id);
      progress.attach(b.user.id, b.account.profile?.progress, (s) => b.account.saveProgress(s), async (id) => {
        // los marcos de reto se validan con las estadísticas guardadas en el servidor: se sincronizan antes
        await b.account.saveProgress(progress.state).catch(() => {});
        return b.account.setFrame(id);
      });
      // hitos de ranking y marco elegido: pueden desbloquear bolas, que se ofrecen al acabar la próxima partida
      b.account.myRanking().then((r) => progress.setServerStats(r)).catch(() => {});
    }
    // cada entrada empieza sin sala (antes de sondear el grupo) y al cerrar la pestaña se deshace
    if (b.parties) {
      await closePartyOnEntry(b.parties);
      closeOnPageHide(window, () => b.closePartyOnExit?.());
    }
    startNotices(b);
    startPartyWatch(b);
    // aviso de versión nueva: una sola vez por carga (ver ui/versionCheck.js)
    if (!IS_PORTAL) startVersionCheck();
    // el saldo no frena el arranque: `progress` se marca al llegar o a los 3 s
    trackProgress(boot, () => wallet.getBalance());
    // el hub usa vídeo de fondo: no se carga three; el rechazo marca los hitos three/escena y sigue el splash
    // el hub usa vídeo de fondo: la portada precarga el motor de partida (three incluido) en vez de la escena 3D del hub
    const hubScene = boot.preloadScene({
      importScene: () => (lowData() ? Promise.reject(new Error('ahorro de datos')) : importGolfGame()),
      createScene: () => null,
      onScene() {},
      onDiscard() {},
    });
    startRouting(b);
    // bienvenida + tutorial: solo la primera entrada tras verificar el email, con el hub ya a la vista (src/ui/welcomeFlow.js)
    // si la espera caduca o la vista no carga, se reintenta al volver a montar el hub (reviveHubScene)
    if (b.account && b.db) welcome = createWelcome({
      uid: b.user.id, justVerified: () => peekJustVerified(b.user.id), consumeJustVerified: takeJustVerified,
      storage: safeStore('localStorage'), session: safeStore('sessionStorage'), getState: tutorialState, load: loadTutorial,
      claim: () => b.db.rpc('claim_welcome_tutorial').then(({ data, error }) => { if (error) throw error; return data; }),
      open: (view) => showTutorial(view, true),
    });
    welcome?.start();
    resumeTutorialSoon(); // tutorial guiado a medias (p. ej. tras recargar)
    hubScene.then((scene) => { if (scene && hubPreloader.current() === scene) startCtx.setHubScene(scene); });
    // `hub` espera al lobby pintado y a que la escena llegue o se omita (margen de 8 s)
    const maxMs = Number(document.getElementById('splash')?.dataset.maxMs) || 15000;
    Promise.all([hubScene, waitPainted(app, { maxMs })]).then(([, painted]) => {
      // un lobby que no se pinta es un fallo de arranque: «Reintentar» (splash.js no lo da solo con `session` marcada)
      if (painted) boot.hub(); else boot.fail('lobby sin pintar');
      loadingStop();
      // textura de hoyuelos de la bola (451 KB) en reposo, con el hub ya visible; no en calidad baja ni con ahorro de datos
      const warmDimples = () => { if (!lowData() && getQuality() !== 'low') fetch(`${import.meta.env.BASE_URL}skins/dimples-normal.png`, { priority: 'low' }).catch(() => {}); };
      if ('requestIdleCallback' in window) window.requestIdleCallback(warmDimples, { timeout: 4000 }); else setTimeout(warmDimples, 1500);
      // el motor del juego se baja en reposo para que no esté en el camino crítico tras la sala (no libera el hub)
      if (painted && shouldIdlePrefetch({
        saveData: navigator.connection?.saveData,
        effectiveType: navigator.connection?.effectiveType,
        decision: PREFETCH_DECISION,
      })) {
        const run = () => {
          perf.mark('prefetch:start');
          importGolfGame().catch(() => {}).finally(() => perf.mark('prefetch:end'));
        };
        if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 8000 });
        else setTimeout(run, 4000);
      }
    });
  }).catch((err) => {
    // solo backend/sesión (y el lobby sin pintar) pueden bloquear el splash con «Reintentar»
    boot.fail(String(err?.message ?? err));
    throw err;
  });
}

// three y la escena del hub se piden con import() dinámico durante el splash (nunca en la carga inicial) y se montan
// en un contenedor oculto; el hub la reclama de ctx.hubScene (T026), que debe llamar a resume(): llega pausada.
let startCtx = null;
const hubPreloader = createHubPreloader({
  boot,
  importScene: () => import('./game/render/hubScene.js').then((m) => ({ createHubScene: m.createHubScene })),
  quality: () => getQuality(),
  reducedMotion: () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  onReleased: (sc) => { if (startCtx && startCtx.hubScene === sc) startCtx.setHubScene(null); },
});

// ---------- tutorial ----------
// Estado para decidir si el popup de bienvenida puede salir ya: hub a la vista, sin splash, sin partida ni otra ventana.
function tutorialState() {
  const splash = document.getElementById('splash');
  return {
    routeId: router?.top?.id,
    inMatch: !!game || !!(currentLive && !currentLive.finished && !currentLive.searching),
    searching: !!currentLive?.searching, // buscando rivales: la sala vuelve sola al arrancar
    splashVisible: !!splash && !splash.hidden,
    blocked: !!document.querySelector('.sr-root, .overlay, .tut-root, [role="dialog"]') || !!screenHost?.isBusy(),
  };
}
let welcome = null; // espera del popup de bienvenida (src/ui/welcomeFlow.js)
// con el almacenamiento bloqueado, leer `localStorage`/`sessionStorage` lanza: entonces sin almacén
const safeStore = (name) => { try { return globalThis[name] ?? null; } catch { return null; } };
let tutorialView = null; // módulo src/ui/tutorial.js, una vez cargado
// la vista se descarga al abrirla: el arranque no la paga
const loadTutorial = () => import('./ui/tutorial.js').then((m) => (tutorialView = m));
const tutorialUid = () => backend?.user?.id ?? 'local';
// lo que el tutorial guiado necesita de main.js: ruta, navegar y la cuenta (progreso por uid)
function tutorialOpts(isWelcome) {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return {
    welcome: isWelcome,
    name: backend?.account?.profile?.username ?? '',
    device: deviceFromPointer(coarse),
    vibrate: coarse && settings.peek().controls.vibration,
    uid: tutorialUid(),
    storage: safeStore('localStorage'),
    env: {
      app,
      routeId: () => router?.top?.id,
      goHub: () => router?.reset(ROOT_SCREEN),
      goMaps: () => go('freeplay'),
      goHome: () => goHome(),
    },
  };
}
function showTutorial(view, isWelcome) {
  return view.openTutorial(tutorialOpts(isWelcome));
}
// «Ver tutorial» de Ajustes: lo repite entero (bienvenida, botones del hub, Mapas y un hoyo)
const openTutorialNow = () => loadTutorial().then((m) => showTutorial(m, false)).catch((err) => console.error('[gcb] tutorial:', err));

// Retomar el tutorial guiado a medias (recarga, salida, partida en vivo): al llegar al hub con progreso guardado,
// en cuanto el hub está libre (sin splash, partida, búsqueda ni otra ventana). Solo mira gcb.tutorialProgress.<uid>.
let resumeTimer = 0;
function hasTutorialProgress() {
  try { return !!safeStore('localStorage')?.getItem(progressKey(tutorialUid())); } catch { return false; }
}
function resumeTutorialSoon() {
  if (resumeTimer || tutorialView?.tutorialActive() || !hasTutorialProgress()) return;
  const since = Date.now();
  resumeTimer = setInterval(() => {
    const stop = () => { clearInterval(resumeTimer); resumeTimer = 0; };
    if (Date.now() - since > 20000 || tutorialView?.tutorialActive() || !hasTutorialProgress()) return stop();
    if (!canShowNow(tutorialState())) return;
    stop();
    loadTutorial().then((m) => m.resumeTutorial(tutorialOpts(false))).catch((err) => console.error('[gcb] tutorial:', err));
  }, 400);
}

// ---------- navegación ----------
// El router y el host llevan la pila de pantallas; las pantallas aún no migradas se pintan con sus show* de siempre.
function startRouting(b) {
  const routes = createRoutes({ root: ROOT_SCREEN });
  router = createRouter({ routes, root: ROOT_SCREEN, win: window, isBusy: () => screenHost?.isBusy() ?? false });
  const ctx = createContext({
    backend: b, wallet: IS_PORTAL ? null : wallet, progress, avatar, settings, router, sfx, notify, icon, ball,
    portal: IS_PORTAL,
    quality: () => getQuality(),
    // miniaturas de skins (canvas y observador) aisladas de la pantalla
    // visor 3D del inspector de skin: three.js solo se descarga al abrir la pantalla (import() dinámico)
    loadViewer: () => loadSkinInspector().then((m) => m.createSkinInspector),
    thumbs: createThumbs({ upgrade: upgradeImg, cached: thumbCached, preview: ballPreview, warm: warmThumbs }),
    actions: {
      startMatch: (tier) => startMatch(tier),
      startPractice: () => startMatch(TIERS.find((x) => x.entryFee === 0) ?? TIERS[0]),
      claimRewards: () => claimRewards(),
      toggleFullscreen: () => toggleFullscreen(),
      toggleMute: () => toggleMute(),
      // llegar al hub (también con la búsqueda activa) descarta el hoyo preparado antes de que el hub recree su escena 3D
      reviveHubScene: () => { gamePreloader.release(); reviveHubScene(); },
      playFreePlay: (i) => openMap(i),
      chest: () => openChest(),
      playRace: (id) => playRace(id, { load: true }),
      playRaceRoom: (o) => playRaceRoom(o),
      playRoulette: () => playRoulette(),
      openTutorial: () => openTutorialNow(), // «Ver tutorial» de Ajustes
    },
    // al entrar en Mesas, Ajustes o Mapas: cerrar el final y la sala en vivo, y liberar la partida
    leavePlay: () => playSession.leave(),
  });
  screenHost = createHost({ router, routes, root: app, ctx, notify, win: window, doc: document });
  // navegar con una partida a la vista: pregunta si la ronda en vivo sigue abierta; si no, cierra el resultado y el juego
  const playNav = guardPlayNavigation({ router, ...playSession, ask: askLiveQuit });
  const navigate = createNavigator({
    router,
    host: {
      isBusy: () => screenHost.isBusy(),
      whenIdle: (fn) => screenHost.whenIdle(fn),
      refresh: () => playNav.refresh(() => screenHost.refresh()),
    },
    rootId: ROOT_SCREEN,
  });
  go = (to) => {
    // portal: sin mesas de pago, monedero, cuenta, ranking ni amigos; todo eso vuelve al inicio
    if (IS_PORTAL && ['lobby', 'tables', 'wallet', 'account', 'ranking', 'friends', 'novedades', 'room'].includes(to)) to = 'home';
    return navigate(to === 'lobby' ? 'tables' : to); // «lobby» (Jugar, tecla 1) = Mesas
  };
  startCtx = ctx;
  screenHost.attach();
  // llegar al hub: reintento del popup de bienvenida y retomar el tutorial guiado; el tutorial sigue la ruta (Mapas)
  // el hub no tiene panel de grupo: aquí se sondea el grupo mientras es la pantalla de arriba, para abrir el torneo si la sala lo completa
  const hubWatch = createHubWatch({ getPartyWatch: () => partyWatch, rootId: ROOT_SCREEN, hasName: () => b.account?.profile?.username });
  router.subscribe(() => {
    const id = router.top?.id;
    if (!game) setMusic('lobby'); // pantallas del router; en partida suena la pista de juego
    hubWatch(id);
    tutorialView?.onRoute(id);
    if (id === ROOT_SCREEN) {
      welcome?.start();
      resumeTutorialSoon();
    }
  });
  testHole = router.start().testHole;
  ctx.testHole = testHole;
  // #carrera: directo al modo carrera (pruebas y enlaces), en cuanto el hub está montado
  if (RACE_HASH && !raceHashUsed) {
    raceHashUsed = true;
    screenHost.whenIdle(() => setTimeout(() => playRace(RACE_TRACKS[0].id), 400));
  }
  ctx.notifier = notifier;
  ctx.partyWatch = partyWatch;
  ctx.mySkin = () => ({ id: progress.skin.id, seed: progress.instance(progress.skin.id)?.seed ?? 0 });
  partyWatch?.subscribe((st) => notifier?.noteRoom?.(st)); // el hub sabe si hay sala sin sondear más
  router.setBackGuard(backGuard);
  // aviso flotante de la búsqueda en segundo plano: tocarlo vuelve a la sala; su X cancela (como en la sala)
  installDocHidden();
  mountMatchmakingBanner({ onOpen: () => showSearch(), sound: () => sfx.tick() });
}

// ---------- avisos emergentes ----------
// Cada pocos segundos se mira si llegó una petición de amistad o una invitación a grupo
// y se enseña un aviso de 5 s. (notify() sirve para cualquier otro aviso.)

// TODO(F3): notifier y partyWatch sondean ambos parties.mine() con el lobby abierto; compartir el resultado cuando el hub unifique el sondeo.
let stopPresence = null; // latido de conexión: lo usa Mesas para invitar solo a amigos conectados
function startNotices(b) {
  if (!b.account) return;
  notifier = createNotifier({
    account: b.account,
    parties: b.parties,
    isHidden: () => document.hidden,
    onNotice: (n) => {
      sfx.tick();
      if (n.kind === 'friend') {
        notify({ kind: 'friend', icon: 'user-plus', title: 'Petición de amistad', text: `${n.from} quiere ser tu amigo`, onClick: () => go('friends') });
      } else {
        notify({ kind: 'invite', icon: 'users', title: 'Invitación a grupo', text: `${n.from} te invita a su grupo`, onClick: () => go('room') });
      }
    },
  });
  notifier.start();
  stopPresence?.();
  stopPresence = startPresence(b.account);
}

function startPartyWatch(b) {
  if (!b.parties) return;
  partyWatch = createPartyWatch({ parties: b.parties, tournaments: b.tournaments, tiers: TIERS, isOpen: (id) => currentLive?.match.id === id });
  // el grupo entra en un torneo: a su sala (o a seguir jugando), como antes
  partyWatch.onNewMatch(async (match) => {
    await wallet.getBalance().catch(() => {}); // el saldo se refresca luego: no impide abrir un torneo ya cobrado
    sfx.tick();
    enterLive(match);
  });
}

// ---------- avisos emergentes ----------
// Cada pocos segundos se mira si llegó una petición de amistad o una invitación a grupo
// y se enseña un aviso de 5 s. (notify() sirve para cualquier otro aviso.)

function startNotifier(b) {
  if (!b.account) return;
  const seen = new Set();
  let first = true;
  const tick = async () => {
    try {
      if (!document.hidden && b.account.profile?.username) {
        const [friendsData, partyData] = await Promise.all([
          b.account.friends().catch(() => null),
          b.parties ? b.parties.mine().catch(() => null) : null,
        ]);
        if (friendsData || partyData) {
          for (const n of newNotices(seen, friendsData, partyData, { seed: first })) {
            sfx.tick();
            if (n.kind === 'friend') {
              notify({ kind: 'friend', icon: 'user-plus', title: 'Petición de amistad', text: `${n.from} quiere ser tu amigo`, onClick: () => go('account') });
            } else {
              notify({ kind: 'invite', icon: 'users', title: 'Invitación a grupo', text: `${n.from} te invita a su grupo`, onClick: () => go('room') });
            }
          }
          first = false;
        }
      }
    } catch { }
    setTimeout(tick, NOTIFY_POLL_MS);
  };
  tick();
}
