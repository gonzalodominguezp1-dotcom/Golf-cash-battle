import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  UI_STEPS, GAME_STEPS, HUD_KEYS, LOOK_RAD, AIM_TURN_RAD, POWER_MIN, PROGRESS_VERSION,
  progressKey, startGuided, planUi, uiView, uiNext, uiPrev, chooseMap, leavePlay, gameView, gameEvent,
  skipTour, finishTour, serialize, restore, resumeRoute, blocksNav, canChooseMap,
  sampleEvents, holeElements, nearestElement, touchesElement, projectPoint, hudPlan,
  spotHole, placeBubble, unionRect, tourKey, playKey, gameSnapshot, tapHandlers, playGone, REATTACH_MS,
  CONTINUE_MS, CONTINUE_STEPS, canContinue, continueDue, isForeignRoute,
} from '../src/screens/guidedTourRules.js';

// ---------- fases y pasos ----------

test('arranque: con bienvenida empieza en la bienvenida; sin ella (Ajustes) también, para repetirlo entero', () => {
  assert.deepEqual(startGuided(), { phase: 'welcome', ui: null, game: null, acc: {} });
  assert.equal(startGuided().phase, 'welcome');
});

test('pasos de interfaz: orden fijo, terminan en «a jugar» y cada uno apunta a botones reales del hub', () => {
  assert.deepEqual(UI_STEPS.map((s) => s.id), [
    'play', 'tables', 'practice', 'maps', 'friends', 'ranking', 'skins', 'achievements', 'account', 'wallet', 'settings', 'news', 'go',
  ]);
  assert.deepEqual(UI_STEPS.find((s) => s.id === 'tables').targets, ['play']); // Mesas se abre con JUGAR
  assert.deepEqual(UI_STEPS.find((s) => s.id === 'news').targets, ['news', 'fullscreen']);
  assert.deepEqual(UI_STEPS.find((s) => s.id === 'go').targets, []);
});

const ALL = ['play', 'practice', 'maps', 'friends', 'ranking', 'skins', 'achievements', 'account', 'wallet', 'settings', 'news', 'fullscreen'];

test('plan: se omiten los pasos cuyo botón no está; los bloqueados se quedan con su motivo', () => {
  const full = planUi({ present: ALL });
  assert.equal(full.length, UI_STEPS.length);
  const noWallet = planUi({ present: ALL.filter((k) => k !== 'wallet') });
  assert.equal(noWallet.some((s) => s.id === 'wallet'), false);
  assert.equal(noWallet.length, UI_STEPS.length - 1);
  const locked = planUi({ present: ALL, locked: { friends: 'hub.lock.needsAccountShort' } });
  assert.equal(locked.find((s) => s.id === 'friends').locked, 'hub.lock.needsAccountShort');
  assert.equal(locked.find((s) => s.id === 'ranking').locked, null);
  // un paso con dos botones sigue si hay al menos uno
  const onlyNews = planUi({ present: ALL.filter((k) => k !== 'fullscreen') });
  assert.deepEqual(onlyNews.find((s) => s.id === 'news').targets, ['news']);
  // sin JUGAR se omiten Jugar y Mesas; «a jugar» nunca se omite
  const noPlay = planUi({ present: [] });
  assert.deepEqual(noPlay.map((s) => s.id), ['go']);
});

test('interfaz: bienvenida -> primer paso -> ... -> Mapas; atrás no se sale', () => {
  const plan = planUi({ present: ALL });
  let s = uiNext(startGuided(), plan); // «Empezar»
  assert.equal(s.phase, 'ui');
  assert.equal(uiView(s, plan).id, 'play');
  assert.equal(uiView(s, plan).first, true);
  assert.equal(uiView(s, plan).current, 1);
  assert.equal(uiView(s, plan).total, plan.length);
  s = uiPrev(s, plan);
  assert.equal(uiView(s, plan).id, 'play'); // no vuelve a la bienvenida
  for (let i = 1; i < plan.length; i++) s = uiNext(s, plan);
  assert.equal(uiView(s, plan).id, 'go');
  assert.equal(uiView(s, plan).last, true);
  s = uiPrev(s, plan);
  assert.equal(uiView(s, plan).id, 'news');
  s = uiNext(uiNext(s, plan), plan);
  assert.equal(s.phase, 'maps');
  assert.equal(s.game, null);
});

test('interfaz: un paso guardado que ya no está en el plan sigue por el siguiente que sí está', () => {
  const plan = planUi({ present: ALL.filter((k) => k !== 'wallet') });
  const s = { phase: 'ui', ui: 'wallet', game: null, acc: {} };
  assert.equal(uiView(s, plan).id, 'settings');
});

test('las funciones no mutan el estado', () => {
  const plan = planUi({ present: ALL });
  const s = startGuided();
  const n = uiNext(s, plan);
  assert.equal(s.phase, 'welcome');
  assert.notEqual(n, s);
});

test('Mapas: elegir un hoyo normal empieza el juego; el desempate (sin hoyo) no vale', () => {
  const maps = { phase: 'maps', ui: null, game: null, acc: {} };
  assert.equal(canChooseMap('tiebreak'), false);
  assert.equal(canChooseMap(0), true);
  assert.equal(chooseMap(maps, 'tiebreak'), maps);
  const g = chooseMap(maps, 3);
  assert.equal(g.phase, 'game');
  assert.equal(g.game, 'look');
  assert.equal(gameView(g).current, 1);
  assert.equal(gameView(g).total, GAME_STEPS.length);
  // fuera de Mapas no hace nada
  const ui = { phase: 'ui', ui: 'play', game: null, acc: {} };
  assert.equal(chooseMap(ui, 0), ui);
});

test('Mapas bloquea la navegación (Lobby, atajos, atrás); en la Parte 2 y en la interfaz también', () => {
  assert.equal(blocksNav({ phase: 'maps' }), true);
  assert.equal(blocksNav({ phase: 'ui' }), true);
  assert.equal(blocksNav({ phase: 'welcome' }), true);
  assert.equal(blocksNav({ phase: 'game' }), false); // el HUD (Mapas, pausa) sigue funcionando
  assert.equal(blocksNav({ phase: 'done' }), false);
  assert.equal(blocksNav(null), false);
});

test('salir de la partida a medias vuelve a Mapas y recuerda el paso de juego', () => {
  let s = chooseMap({ phase: 'maps', ui: null, game: null, acc: {} }, 1);
  s = gameEvent(s, { type: 'look', d: LOOK_RAD }).state;
  assert.equal(s.game, 'zoom');
  s = leavePlay(s);
  assert.equal(s.phase, 'maps');
  assert.equal(s.game, 'zoom');
  s = chooseMap(s, 2);
  assert.equal(s.phase, 'game');
  assert.equal(s.game, 'zoom'); // continúa donde estaba
  assert.equal(leavePlay({ phase: 'ui', ui: 'play', game: null, acc: {} }).phase, 'ui');
});

// ---------- pasos de juego: cada uno con su evento y no con otro ----------

const at = (id, acc = {}) => ({ phase: 'game', ui: null, game: id, acc });
const ev = (s, e) => gameEvent(s, e);

const EVENTS = {
  look: { type: 'look', d: LOOK_RAD + 0.01 },
  zoomIn: { type: 'zoom', d: -0.1 },
  zoomOut: { type: 'zoom', d: 0.1 },
  ovOn: { type: 'overview', on: true },
  ovOff: { type: 'overview', on: false },
  aim: { type: 'aim', p: 0.3 },
  aimTurn: { type: 'aimTurn', d: AIM_TURN_RAD + 0.01 },
  aimFull: { type: 'aim', p: 0.8 },
  aimEnd: { type: 'aim', p: 0 },
  stroke: { type: 'stroke' },
  touch: { type: 'touch' },
  ack: { type: 'ack', hudCount: 1 },
};

test('pasos de juego: orden', () => {
  assert.deepEqual(GAME_STEPS, ['look', 'zoom', 'overview', 'hud', 'aim', 'power', 'shoot', 'element', 'sink']);
});

test('mira alrededor: se cumple al girar 90° acumulados, en varias veces; nada más lo cumple', () => {
  let s = at('look');
  for (const [k, e] of Object.entries(EVENTS)) if (k !== 'look') assert.equal(ev(s, e).state.game, 'look', k);
  s = ev(s, { type: 'look', d: LOOK_RAD * 0.45 }).state;
  assert.equal(s.game, 'look');
  s = ev(s, { type: 'look', d: -(LOOK_RAD * 0.45) }).state; // el sentido no importa: cuenta el giro
  assert.equal(s.game, 'look');
  const r = ev(s, { type: 'look', d: LOOK_RAD * 0.11 });
  assert.equal(r.state.game, 'zoom');
  assert.deepEqual(r.done, ['look']);
});

test('acerca y aleja: hacen falta los dos sentidos', () => {
  let s = at('zoom');
  for (const [k, e] of Object.entries(EVENTS)) if (!k.startsWith('zoom')) assert.equal(ev(s, e).state.game, 'zoom', k);
  s = ev(s, EVENTS.zoomIn).state;
  s = ev(s, EVENTS.zoomIn).state;
  assert.equal(s.game, 'zoom');
  const r = ev(s, EVENTS.zoomOut);
  assert.equal(r.state.game, 'overview');
  assert.deepEqual(r.done, ['zoom']);
  assert.equal(ev(ev(at('zoom'), EVENTS.zoomOut).state, EVENTS.zoomIn).state.game, 'overview');
  assert.equal(ev(at('zoom'), { type: 'zoom', d: 0 }).state.acc.in, undefined); // sin cambio no cuenta
});

test('vista general: abrir y volver a la vista normal; cerrar sin haber abierto no cuenta', () => {
  let s = at('overview');
  for (const [k, e] of Object.entries(EVENTS)) if (!k.startsWith('ov')) assert.equal(ev(s, e).state.game, 'overview', k);
  assert.equal(ev(s, EVENTS.ovOff).state.game, 'overview');
  s = ev(s, EVENTS.ovOn).state;
  assert.equal(s.game, 'overview');
  const r = ev(s, EVENTS.ovOff);
  assert.equal(r.state.game, 'hud');
  assert.deepEqual(r.done, ['overview']);
});

test('botones de la partida: avanza con «Siguiente» botón a botón', () => {
  let s = at('hud');
  for (const [k, e] of Object.entries(EVENTS)) if (k !== 'ack') assert.equal(ev(s, e).state.game, 'hud', k);
  s = ev(s, { type: 'ack', hudCount: 3 }).state;
  assert.equal(s.game, 'hud');
  assert.equal(s.acc.hud, 1);
  assert.equal(gameView(s).hud, 1);
  s = ev(s, { type: 'ack', hudCount: 3 }).state;
  const r = ev(s, { type: 'ack', hudCount: 3 });
  assert.equal(r.state.game, 'aim');
  assert.deepEqual(r.done, ['hud']);
  // sin botones visibles: un solo «Siguiente»
  assert.equal(ev(at('hud'), { type: 'ack', hudCount: 0 }).state.game, 'aim');
});

test('apunta: hace falta cargar (onAim) y cambiar de dirección en el mismo paso', () => {
  let s = at('aim');
  for (const k of ['look', 'zoomIn', 'zoomOut', 'ovOn', 'ovOff', 'stroke', 'touch', 'ack', 'aimEnd']) assert.equal(ev(s, EVENTS[k]).state.game, 'aim', k);
  assert.equal(ev(s, EVENTS.aimTurn).state.game, 'aim'); // girar sin cargar no basta
  assert.equal(ev(s, EVENTS.aim).state.game, 'aim'); // cargar sin girar no basta
  s = ev(s, EVENTS.aim).state;
  const r = ev(s, EVENTS.aimTurn);
  assert.equal(r.state.game, 'power');
  assert.deepEqual(r.done, ['aim']);
  // en orden inverso también
  assert.equal(ev(ev(at('aim'), EVENTS.aimTurn).state, EVENTS.aim).state.game, 'power');
  // giros pequeños se suman
  let t = ev(at('aim'), EVENTS.aim).state;
  t = ev(t, { type: 'aimTurn', d: AIM_TURN_RAD / 2 }).state;
  assert.equal(t.game, 'aim');
  assert.equal(ev(t, { type: 'aimTurn', d: AIM_TURN_RAD / 2 + 0.001 }).state.game, 'power');
});

test('intensidad: cargar por encima del 50 % y soltar (o cancelar); por debajo no', () => {
  let s = at('power');
  for (const k of ['look', 'zoomIn', 'ovOn', 'stroke', 'touch', 'ack', 'aimTurn', 'aimEnd']) assert.equal(ev(s, EVENTS[k]).state.game, 'power', k);
  s = ev(s, { type: 'aim', p: POWER_MIN - 0.01 }).state;
  assert.equal(ev(s, EVENTS.aimEnd).state.game, 'power');
  s = ev(s, { type: 'aim', p: POWER_MIN }).state;
  assert.equal(s.game, 'power'); // aún cargando
  const r = ev(s, EVENTS.aimEnd);
  assert.equal(r.state.game, 'shoot');
  assert.deepEqual(r.done, ['power']);
});

test('intensidad + tira en un solo gesto: soltar (onAim 0) y el golpe que sigue cumplen los dos', () => {
  let s = ev(at('power'), EVENTS.aimFull).state;
  const a = ev(s, EVENTS.aimEnd);
  const b = ev(a.state, EVENTS.stroke);
  assert.deepEqual([...a.done, ...b.done], ['power', 'shoot']);
  assert.equal(b.state.game, 'element');
});

test('tira: solo con un golpe', () => {
  const s = at('shoot');
  for (const [k, e] of Object.entries(EVENTS)) if (k !== 'stroke') assert.equal(ev(s, e).state.game, 'shoot', k);
  const r = ev(s, EVENTS.stroke);
  assert.equal(r.state.game, 'element');
  assert.deepEqual(r.done, ['shoot']);
});

test('elementos: «Entendido» o tocarlo con la bola', () => {
  const s = at('element');
  for (const [k, e] of Object.entries(EVENTS)) if (k !== 'ack' && k !== 'touch') assert.equal(ev(s, e).state.game, 'element', k);
  assert.equal(ev(s, EVENTS.ack).state.game, 'sink');
  assert.equal(ev(s, EVENTS.touch).state.game, 'sink');
});

test('emboca: solo con el hoyo; termina el tutorial', () => {
  const s = at('sink');
  for (const [k, e] of Object.entries(EVENTS)) assert.equal(ev(s, e).state.game, 'sink', k);
  const r = ev(s, { type: 'sunk' });
  assert.equal(r.state.phase, 'done');
  assert.equal(r.effect, 'finish');
  assert.deepEqual(r.done, ['sink']);
});

test('embocar antes de tiempo: antes de tirar vuelve al tee; desde «tira» en adelante termina', () => {
  for (const id of ['look', 'zoom', 'overview', 'hud', 'aim', 'power']) {
    const r = ev(at(id), { type: 'sunk' });
    assert.equal(r.effect, 'retee', id);
    assert.equal(r.state.game, id, id);
  }
  for (const id of ['shoot', 'element']) {
    const r = ev(at(id), { type: 'sunk' });
    assert.equal(r.effect, 'finish', id);
    assert.equal(r.state.phase, 'done', id);
  }
});

test('agua, lava, fuera o agujero: el paso sigue y sale un aviso', () => {
  for (const type of ['water', 'out', 'lava', 'fall']) {
    const r = ev(at('aim', { aim: true }), { type });
    assert.equal(r.state.game, 'aim');
    assert.equal(r.state.acc.aim, true);
    assert.equal(r.notice, type);
    assert.deepEqual(r.done, []);
  }
});

test('eventos fuera de la fase de juego no hacen nada', () => {
  const s = { phase: 'maps', ui: null, game: 'look', acc: {} };
  const r = ev(s, EVENTS.look);
  assert.equal(r.state, s);
  assert.deepEqual(r.done, []);
  assert.equal(ev(s, { type: 'nada' }).state, s);
});

// ---------- saltar, terminar, guardar y retomar ----------

test('saltar y terminar dejan el tutorial acabado', () => {
  assert.equal(skipTour(at('aim')).phase, 'done');
  assert.equal(finishTour(at('sink')).phase, 'done');
  assert.equal(skipTour(startGuided()).phase, 'done');
});

test('guardar y retomar: por ids y con versión; lo inválido no se retoma', () => {
  assert.equal(progressKey('u1'), 'gcb.tutorialProgress.u1');
  const s = at('power', { peak: 0.7 });
  const raw = serialize(s);
  assert.deepEqual(JSON.parse(raw), { v: PROGRESS_VERSION, phase: 'game', ui: null, game: 'power' });
  const back = restore(raw);
  assert.deepEqual(back, { phase: 'maps', ui: null, game: 'power', acc: {} }); // la partida se vuelve a elegir
  assert.deepEqual(restore(serialize({ phase: 'ui', ui: 'skins', game: null, acc: {} })), { phase: 'ui', ui: 'skins', game: null, acc: {} });
  assert.deepEqual(restore(serialize(startGuided())), startGuided());
  assert.deepEqual(restore(serialize({ phase: 'maps', ui: null, game: null, acc: {} })), { phase: 'maps', ui: null, game: null, acc: {} });
  for (const bad of [null, '', 'x', '{}', '[]', '1', JSON.stringify({ v: 99, phase: 'ui', ui: 'play' }),
    JSON.stringify({ v: PROGRESS_VERSION, phase: 'ui', ui: 'nope' }), JSON.stringify({ v: PROGRESS_VERSION, phase: 'game', game: 'nope' }),
    JSON.stringify({ v: PROGRESS_VERSION, phase: 'done' }), JSON.stringify({ v: PROGRESS_VERSION, phase: 'rara' })]) {
    assert.equal(restore(bad), null, String(bad));
  }
  assert.equal(serialize(skipTour(s)), null); // acabado: se borra
});

test('retomar: bienvenida e interfaz en el hub; Mapas y juego en Mapas', () => {
  assert.equal(resumeRoute(startGuided()), 'hub');
  assert.equal(resumeRoute({ phase: 'ui', ui: 'play' }), 'hub');
  assert.equal(resumeRoute({ phase: 'maps' }), 'maps');
  assert.equal(resumeRoute({ phase: 'game', game: 'aim' }), 'maps');
  assert.equal(resumeRoute({ phase: 'done' }), null);
});

// ---------- muestras de la cámara -> eventos ----------

const snap = (o = {}) => ({ ready: true, overview: false, orbiting: false, orbitYaw: 0, overviewYaw: 0, yaw: 0, drag: null, charging: false, zoom: 1, ...o });

test('cámara: girar con clic derecho (orbitYaw) o con un dedo fuera de la bola (yaw) cuenta como mirar', () => {
  assert.deepEqual(sampleEvents(snap({ orbiting: true, orbitYaw: 0.1 }), snap({ orbiting: true, orbitYaw: 0.4 })), [{ type: 'look', d: 0.30000000000000004 }]);
  assert.deepEqual(sampleEvents(snap({ drag: 'cam', yaw: 1 }), snap({ drag: 'cam', yaw: 0.8 })).map((e) => e.type), ['look']);
  // soltar el clic derecho pone orbitYaw a 0 de golpe: no cuenta
  assert.deepEqual(sampleEvents(snap({ orbiting: true, orbitYaw: 1 }), snap({ orbiting: false, orbitYaw: 0 })), []);
  // apuntar con el ratón sin pulsar mueve yaw: no es mirar
  assert.deepEqual(sampleEvents(snap({ yaw: 0 }), snap({ yaw: 0.5 })), []);
  // con la bola en marcha o en la intro la cámara se mueve sola: no cuenta
  assert.deepEqual(sampleEvents(snap({ drag: 'cam', yaw: 0, ready: false }), snap({ drag: 'cam', yaw: 1, ready: false })), []);
  // vuelta completa: el ángulo se normaliza
  const e = sampleEvents(snap({ drag: 'cam', yaw: Math.PI - 0.05 }), snap({ drag: 'cam', yaw: -Math.PI + 0.05 }));
  assert.ok(Math.abs(e[0].d) < 0.2);
});

test('cámara: zoom con signo; cambiar de vista no cuenta como zoom', () => {
  assert.deepEqual(sampleEvents(snap({ zoom: 1 }), snap({ zoom: 0.9 })).map((e) => [e.type, Math.sign(e.d)]), [['zoom', -1]]);
  assert.deepEqual(sampleEvents(snap({ zoom: 1 }), snap({ zoom: 1.2 })).map((e) => [e.type, Math.sign(e.d)]), [['zoom', 1]]);
  assert.deepEqual(sampleEvents(snap({ zoom: 1 }), snap({ zoom: 1.0005 })), []);
  assert.deepEqual(sampleEvents(snap({ zoom: 1 }), snap({ zoom: 1.4, overview: true })), []);
});

test('cámara: girar la dirección mientras se carga cuenta como apuntar', () => {
  assert.deepEqual(sampleEvents(snap({ charging: true, yaw: 0 }), snap({ charging: true, yaw: 0.2 })).map((e) => e.type), ['aimTurn']);
  assert.deepEqual(sampleEvents(snap({ drag: 'shoot', yaw: 0 }), snap({ drag: 'shoot', yaw: -0.2 })).map((e) => e.type), ['aimTurn']);
  assert.deepEqual(sampleEvents(null, snap()), []);
});

// ---------- elementos del hoyo ----------

const course = {
  tee: [0, 9], cup: [0, -9],
  sand: [{ x: 2, z: 6, w: 2, d: 2 }],
  ramps: [{ x: -3, z: 4, w: 1.7, d: 1.6 }],
  boosts: [{ x: 1, z: 1, w: 1, d: 1.6 }],
  windmills: [{ x: 0, z: 0.8, w: 1 }],
  loops: [{ x: 2, z: -6, len: 4.4, w: 1.6 }],
  portals: [{ a: [1.8, 2.4], b: [2.2, -2.4], r: 0.42 }],
  lava: [{ poly: [[-1, -1], [1, -1], [1, 1], [-1, 1]] }, { poly: [[4, 4], [6, 4], [6, 6], [4, 6]], water: true }],
  spinners: [{ x: 0, z: 0, len: 2 }],
};

test('elementos: rampas, acelerador, molino, looping, portal, agua, arena y lava; el resto no', () => {
  const list = holeElements(course);
  assert.deepEqual([...new Set(list.map((e) => e.kind))].sort(), ['boost', 'lava', 'loop', 'portal', 'ramp', 'sand', 'water', 'windmill']);
  const water = list.find((e) => e.kind === 'water');
  assert.deepEqual([water.x, water.z], [5, 5]); // centro del polígono
  assert.deepEqual(holeElements({ tee: [0, 0], cup: [0, 1], sand: [] }), []);
  assert.deepEqual(holeElements(null), []);
});

test('elementos: el más cercano a la bola; tocarlo con la bola', () => {
  const list = holeElements(course);
  assert.equal(nearestElement(list, { x: 2, z: 6.5 }).kind, 'sand');
  assert.equal(nearestElement(list, { x: 5, z: 5.2 }).kind, 'water');
  assert.equal(nearestElement([], { x: 0, z: 0 }), null);
  const sand = list.find((e) => e.kind === 'sand');
  assert.equal(touchesElement(sand, { x: 2.5, z: 6.5 }), true);
  assert.equal(touchesElement(sand, { x: 5, z: 9 }), false);
  assert.equal(touchesElement(null, { x: 0, z: 0 }), false);
});

test('proyección: un punto delante de la cámara cae dentro; detrás devuelve null', () => {
  // cámara identidad: proyección ortográfica simple (z en [-1, 1] -> delante)
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const rect = { left: 0, top: 0, width: 400, height: 800 };
  assert.deepEqual(projectPoint(I, I, 0, 0, 0, rect), { x: 200, y: 400 });
  assert.deepEqual(projectPoint(I, I, 1, 1, 0, rect), { x: 400, y: 0 });
  assert.equal(projectPoint(I, I, 0, 0, 2, rect), null); // fuera del volumen de la cámara
  assert.equal(projectPoint(I, I, 3, 0, 0, rect), null); // fuera de la pantalla
  assert.equal(projectPoint(null, I, 0, 0, 0, rect), null);
});

// ---------- botones del HUD ----------

test('HUD: en orden fijo y solo los visibles', () => {
  assert.ok(HUD_KEYS.includes('settings') && HUD_KEYS.includes('overview') && HUD_KEYS.includes('strokes'));
  assert.deepEqual(hudPlan(['restart', 'overview', 'settings']), ['overview', 'settings', 'restart']);
  assert.deepEqual(hudPlan(['nope']), []);
  assert.deepEqual(hudPlan([]), []);
});

// ---------- geometría del foco y del bocadillo ----------

const PHONE = { width: 375, height: 812 };
const PHONE_LAND = { width: 812, height: 375 };

test('foco: hueco con margen, recortado a la pantalla', () => {
  assert.deepEqual(spotHole({ left: 100, top: 100, width: 50, height: 40 }, PHONE, 8), { x: 92, y: 92, w: 66, h: 56 });
  assert.deepEqual(spotHole({ left: -20, top: 790, width: 60, height: 60 }, PHONE, 8), { x: 0, y: 782, w: 48, h: 30 });
  assert.equal(spotHole(null, PHONE, 8), null);
  assert.equal(spotHole({ left: 500, top: 10, width: 10, height: 10 }, PHONE, 0), null); // fuera de la pantalla
  assert.deepEqual(unionRect([{ left: 10, top: 10, width: 10, height: 10 }, { left: 30, top: 5, width: 10, height: 10 }]), { left: 10, top: 5, width: 30, height: 15 });
  assert.equal(unionRect([]), null);
});

test('bocadillo: debajo si cabe, si no encima, nunca fuera de la pantalla, con la flecha hacia el botón', () => {
  const bubble = { w: 320, h: 180 };
  const top = placeBubble({ hole: { x: 10, y: 10, w: 70, h: 70 }, bubble, viewport: PHONE });
  assert.equal(top.side, 'below');
  assert.ok(top.x >= 16 && top.x + bubble.w <= PHONE.width - 16 + 0.001);
  assert.ok(top.y >= 80);
  assert.ok(top.arrow >= 20 && top.arrow <= bubble.w - 20); // flecha dentro del bocadillo
  const bottom = placeBubble({ hole: { x: 120, y: 700, w: 130, h: 90 }, bubble, viewport: PHONE });
  assert.equal(bottom.side, 'above');
  assert.ok(bottom.y + bubble.h <= 700);
  // horizontal con poca altura: ni arriba ni abajo cabe -> al lado
  const side = placeBubble({ hole: { x: 20, y: 120, w: 80, h: 140 }, bubble: { w: 300, h: 260 }, viewport: PHONE_LAND });
  assert.equal(side.side, 'right');
  assert.ok(side.y >= 16 && side.y + 260 <= PHONE_LAND.height - 16 + 0.001);
  // sin hueco: en el centro
  const center = placeBubble({ hole: null, bubble, viewport: PHONE });
  assert.equal(center.side, 'center');
  assert.equal(center.x, (375 - 320) / 2);
  // bocadillo más ancho que la pantalla: se pega a los márgenes
  const wide = placeBubble({ hole: { x: 10, y: 10, w: 40, h: 40 }, bubble: { w: 600, h: 100 }, viewport: PHONE });
  assert.equal(wide.x, 16);
});

// ---------- teclado ----------

test('teclado Parte 1: Esc pide confirmar, Tab dentro del bocadillo, flechas atrás/siguiente', () => {
  assert.deepEqual(tourKey({ key: 'Escape', focus: 0, count: 3 }), { action: 'confirm' });
  assert.deepEqual(tourKey({ key: 'Tab', focus: 2, count: 3 }), { action: 'focus', index: 0 });
  assert.deepEqual(tourKey({ key: 'Tab', shiftKey: true, focus: 0, count: 3 }), { action: 'focus', index: 2 });
  assert.deepEqual(tourKey({ key: 'ArrowRight', focus: 0, count: 3 }), { action: 'next' });
  assert.deepEqual(tourKey({ key: 'ArrowLeft', focus: 0, count: 3, first: true }), { action: 'none' });
  assert.deepEqual(tourKey({ key: '1', focus: -1, count: 3 }), { action: 'refocus' });
  // en Mapas el foco no se atrapa (hay que poder elegir una tarjeta) pero los atajos y Esc no navegan
  assert.deepEqual(tourKey({ key: 'Tab', focus: -1, count: 3, free: true }), { action: 'pass' });
  assert.deepEqual(tourKey({ key: '2', focus: -1, count: 3, free: true }), { action: 'block' });
  assert.deepEqual(tourKey({ key: 'Escape', focus: -1, count: 3, free: true }), { action: 'confirm' });
  assert.deepEqual(tourKey({ key: 'Enter', focus: -1, count: 3, free: true }), { action: 'pass' });
  assert.deepEqual(tourKey({ key: 'Backspace', focus: -1, count: 3, free: true }), { action: 'block' });
});

test('teclado Parte 2: las teclas del juego pasan; Enter pulsa el botón del panel si lo hay', () => {
  assert.equal(playKey({ key: 'Enter', hasAction: true }), 'action');
  assert.equal(playKey({ key: 'Enter', hasAction: false }), 'pass');
  for (const key of [' ', 'Escape', 'r', 'ArrowLeft']) assert.equal(playKey({ key, hasAction: true }), 'pass', key);
});

// ---------- enganche con el juego ----------

test('muestra del juego: lee los campos públicos de GolfGame', () => {
  const g = { intro: 1, ball: { vx: 0, vz: 0 }, sunk: false, paused: false, overview: false, orbiting: true, orbitYaw: 0.3, yaw: 1, drag: null, charging: false, zoomLevel: 1.2 };
  assert.deepEqual(gameSnapshot(g), { ready: true, paused: false, overview: false, orbiting: true, orbitYaw: 0.3, overviewYaw: 0, yaw: 1, drag: null, charging: false, zoom: 1.2 });
  assert.equal(gameSnapshot({ ...g, overviewYaw: 0.7 }).overviewYaw, 0.7);
  assert.equal(gameSnapshot({ ...g, paused: true }).paused, true);
  assert.equal(gameSnapshot({ ...g, intro: 0.5 }).ready, false);
  assert.equal(gameSnapshot({ ...g, ball: { vx: 2, vz: 0 } }).ready, false);
  assert.equal(gameSnapshot({ ...g, paused: true }).ready, false);
  assert.equal(gameSnapshot({ ...g, drag: { shoot: true } }).drag, 'shoot');
  assert.equal(gameSnapshot({ ...g, drag: { shoot: false } }).drag, 'cam');
  assert.equal(gameSnapshot(null), null);
  assert.equal(gameSnapshot({ ...g, disposed: true }), null);
});

test('avisos del juego: se envuelven sin perder los originales; onSunk puede quedar en espera', () => {
  const calls = [];
  const handlers = { onAim: (p) => calls.push(['aim', p]), onSunk: (n) => calls.push(['sunk', n]), onRest: () => calls.push(['rest']) };
  const seen = [];
  let held = null;
  const wrapped = tapHandlers(handlers, (name, args, original) => {
    seen.push([name, ...args]);
    if (name === 'onSunk') { held = original; return 'hold'; }
    return null;
  });
  wrapped.onAim(0.4);
  wrapped.onSunk(3);
  wrapped.onRest();
  assert.deepEqual(calls, [['aim', 0.4], ['rest']]);
  assert.deepEqual(seen, [['onAim', 0.4], ['onSunk', 3], ['onRest']]);
  held();
  assert.deepEqual(calls.at(-1), ['sunk', 3]);
  // un aviso que no estaba sigue sin estar (el juego lo comprueba con ?.)
  assert.equal(tapHandlers({}, () => null).onAim, undefined);
  // si el oyente lanza, el aviso original llega igual
  const w2 = tapHandlers(handlers, () => { throw new Error('x'); });
  w2.onRest();
  assert.deepEqual(calls.at(-1), ['rest']);
});

test('bienvenida sobre otra pantalla (Ajustes): sin botones a la vista empieza igual por el primer paso', () => {
  const s = uiNext(startGuided(), planUi({ present: [] })); // el hub está tapado: solo «a jugar» en el plan
  assert.equal(s.phase, 'ui');
  assert.equal(s.ui, 'play');
  assert.equal(uiView(s, planUi({ present: ALL })).id, 'play'); // ya en el hub
});

// ---------- revisión: pausa, salir, mirar con la vista general ----------

test('cámara: girar la vista general (overviewYaw) también cuenta como mirar; el juego no tiene teclas de cámara', () => {
  const ov = (o) => snap({ overview: true, ...o });
  assert.deepEqual(sampleEvents(ov({ overviewYaw: 0.2 }), ov({ overviewYaw: 0.5 })).map((e) => e.type), ['look']);
  // abrir o cerrar la vista general (overviewYaw vuelve a 0) no cuenta
  assert.deepEqual(sampleEvents(snap({ overviewYaw: 0 }), ov({ overviewYaw: 0.6 })), []);
  assert.deepEqual(sampleEvents(ov({ overviewYaw: 0.6 }), snap({ overviewYaw: 0 })), []);
  // con la bola en marcha no cuenta
  assert.deepEqual(sampleEvents(ov({ overviewYaw: 0, ready: false }), ov({ overviewYaw: 1, ready: false })), []);
  // basta con girar la vista general 90° para cumplir el paso
  let st = { phase: 'game', game: 'look', ui: null, acc: {} };
  st = gameEvent(st, { type: 'look', d: LOOK_RAD }).state;
  assert.equal(st.game, 'zoom');
});

test('teclado Parte 2: con el juego en pausa o el foco en el menú de pausa, Enter no pulsa el panel', () => {
  assert.equal(playKey({ key: 'Enter', hasAction: true, paused: true }), 'pass');
  assert.equal(playKey({ key: 'Enter', hasAction: true, inPause: true }), 'pass');
  assert.equal(playKey({ key: 'Enter', hasAction: true, paused: false, inPause: false }), 'action');
});

test('salir de la partida: se va a Mapas al momento; solo espera al reiniciar (pantalla nueva en camino)', () => {
  assert.equal(playGone({ connected: true }), 'stay');
  assert.equal(playGone({ connected: false }), 'leave');
  assert.equal(playGone({ connected: false, reattachSince: 1000, now: 1500 }), 'wait');
  assert.equal(playGone({ connected: false, reattachSince: 1000, now: 1001 + REATTACH_MS }), 'leave');
});

// ---------- red de seguridad «Continuar» (pasos que no se pueden hacer solo con teclado) ----------


test('«Continuar»: solo en mirar, zoom, apuntar y potencia; nunca en Tira, Emboca, HUD, elemento ni vista general (Espacio)', () => {
  assert.equal(CONTINUE_MS, 15000);
  assert.deepEqual([...CONTINUE_STEPS], ['look', 'zoom', 'aim', 'power']);
  for (const s of ['look', 'zoom', 'aim', 'power']) assert.equal(canContinue(s), true, s);
  for (const s of ['shoot', 'sink', 'hud', 'element', 'overview', null, 'x']) assert.equal(canContinue(s), false, String(s));
});

test('«Continuar» aparece a los 15 s del paso (reloj inyectado), no antes ni sin hora de entrada', () => {
  assert.equal(continueDue({ step: 'look', since: 1000, now: 1000 + CONTINUE_MS - 1 }), false);
  assert.equal(continueDue({ step: 'look', since: 1000, now: 1000 + CONTINUE_MS }), true);
  assert.equal(continueDue({ step: 'zoom', since: 5, now: 5 + CONTINUE_MS + 900 }), true);
  assert.equal(continueDue({ step: 'shoot', since: 1, now: 1 + CONTINUE_MS * 4 }), false);
  assert.equal(continueDue({ step: 'sink', since: 1, now: 1 + CONTINUE_MS * 4 }), false);
  assert.equal(continueDue({ step: 'look', since: 0, now: CONTINUE_MS * 4 }), false);
  assert.equal(continueDue({ step: 'look', since: 1000, now: 0 }), false);
});

test('evento continue: da el paso por hecho y pasa al siguiente; en Tira y Emboca no hace nada', () => {
  for (const s of CONTINUE_STEPS) {
    const r = gameEvent({ ...at(s), acc: { turn: 0.1 } }, { type: 'continue' });
    assert.equal(r.state.game, GAME_STEPS[GAME_STEPS.indexOf(s) + 1], s);
    assert.deepEqual(r.done, [s]);
    assert.deepEqual(r.state.acc, {});
  }
  for (const s of ['shoot', 'sink', 'hud', 'element', 'overview']) {
    const st = at(s);
    assert.equal(gameEvent(st, { type: 'continue' }).state, st, s);
  }
  const maps = { phase: 'maps', ui: null, game: 'look', acc: {} };
  assert.equal(gameEvent(maps, { type: 'continue' }).state, maps);
});

test('isForeignRoute: en ui solo vale el hub; en maps, hub y maps; otra ruta (sala) es ajena; fuera de ellas no aplica', () => {
  assert.equal(isForeignRoute('ui', 'hub'), false);
  assert.equal(isForeignRoute('ui', 'room'), true);
  assert.equal(isForeignRoute('maps', 'maps'), false);
  assert.equal(isForeignRoute('maps', 'hub'), false);
  assert.equal(isForeignRoute('maps', 'room'), true);
  for (const phase of ['welcome', 'game', 'done']) assert.equal(isForeignRoute(phase, 'room'), false);
});
