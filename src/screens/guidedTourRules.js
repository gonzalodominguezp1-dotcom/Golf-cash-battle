// Reglas puras del tutorial guiado (sin DOM): fases, pasos, cuándo se cumple cada paso, guardar y retomar,
// elementos del hoyo y geometría del foco. La vista está en src/ui/guidedTour.js; la spec en
// 02-DOCS/wiki/sdd/specs/tutorial-guiado.md.
//
// Fases: 'welcome' (popup) -> 'ui' (focos en el hub) -> 'maps' (elegir mapa) -> 'game' (partida de práctica) -> 'done'.
// Todo es inmutable: cada función devuelve un estado nuevo (o el mismo si no cambia nada).

import { tutorialKey } from './tutorialRules.js';

export const PROGRESS_VERSION = 1;
export const progressKey = (uid) => `gcb.tutorialProgress.${uid}`;

/** Parte 1: pasos del hub en orden. `targets` son claves `data-hub` del hub; 'go' no apunta a nada (navega a Mapas). */
export const UI_STEPS = Object.freeze([
  { id: 'play', targets: ['play'] },
  { id: 'tables', targets: ['play'] }, // JUGAR abre Mesas: no hay otro botón de Mesas en el hub
  { id: 'practice', targets: ['practice'] },
  { id: 'maps', targets: ['maps'] },
  { id: 'friends', targets: ['friends'] },
  { id: 'ranking', targets: ['ranking'] },
  { id: 'skins', targets: ['skins'] },
  { id: 'achievements', targets: ['achievements'] },
  { id: 'account', targets: ['account'] },
  { id: 'wallet', targets: ['wallet'] },
  { id: 'settings', targets: ['settings'] },
  { id: 'news', targets: ['news', 'fullscreen'] },
  { id: 'go', targets: [] },
].map((s) => Object.freeze({ ...s, targets: Object.freeze(s.targets) })));

/** Parte 2: pasos de juego en orden. El final (celebración) no es un paso: es la fase 'done' con effect 'finish'. */
export const GAME_STEPS = Object.freeze(['look', 'zoom', 'overview', 'hud', 'aim', 'power', 'shoot', 'element', 'sink']);
/** Botones del HUD que se enseñan en el paso 'hud', en este orden (solo los visibles). */
export const HUD_KEYS = Object.freeze(['overview', 'settings', 'restart', 'maps', 'sound', 'fullscreen', 'strokes']);

export const LOOK_RAD = Math.PI / 2; // girar la cámara 90° acumulados
export const AIM_TURN_RAD = 0.12; // cambio de dirección mínimo al apuntar (~7°)
export const POWER_MIN = 0.5; // carga mínima del paso de intensidad
const ZOOM_EPS = 0.002;

const STEP_IDS = new Set(UI_STEPS.map((s) => s.id));
const GAME_IDS = new Set(GAME_STEPS);
const PHASES = new Set(['welcome', 'ui', 'maps', 'game']);
const freeze = (s) => Object.freeze({ ...s, acc: Object.freeze({ ...(s.acc ?? {}) }) });

export const startGuided = () => freeze({ phase: 'welcome', ui: null, game: null, acc: {} });

// ---------- Parte 1 ----------

/**
 * Pasos que se enseñan en este hub. `present`: claves `data-hub` que existen; `locked`: { clave: textoDelMotivo }.
 * Sin ningún botón, el paso se omite. Un botón bloqueado se enseña igual y la vista añade el motivo.
 */
export function planUi({ present = [], locked = {} } = {}) {
  const have = new Set(present);
  const out = [];
  for (const s of UI_STEPS) {
    const targets = s.targets.filter((k) => have.has(k));
    if (s.targets.length && !targets.length) continue;
    const lock = targets.map((k) => locked?.[k]).find(Boolean) ?? null;
    out.push(Object.freeze({ id: s.id, targets, locked: lock }));
  }
  return out;
}

const order = (id) => UI_STEPS.findIndex((s) => s.id === id);
function uiIndex(state, plan) {
  const i = plan.findIndex((s) => s.id === state.ui);
  if (i >= 0) return i;
  // el paso guardado ya no está (p. ej. sin Monedero): sigue por el siguiente que sí está
  const o = order(state.ui);
  const j = plan.findIndex((s) => order(s.id) > o);
  return j >= 0 ? j : plan.length - 1;
}

export function uiView(state, plan) {
  const i = uiIndex(state, plan);
  const step = plan[i];
  return { ...step, index: i, current: i + 1, total: plan.length, first: i === 0, last: i === plan.length - 1 };
}

export function uiNext(state, plan) {
  // siempre el primero de la lista: la bienvenida puede estar sobre otra pantalla (Ajustes) con el hub tapado;
  // uiView salta luego al primero que sí está
  if (state.phase === 'welcome') return freeze({ ...state, phase: 'ui', ui: UI_STEPS[0].id, acc: {} });
  if (state.phase !== 'ui') return state;
  const i = uiIndex(state, plan);
  if (i >= plan.length - 1) return freeze({ ...state, phase: 'maps', ui: null, acc: {} });
  return freeze({ ...state, ui: plan[i + 1].id });
}

export function uiPrev(state, plan) {
  if (state.phase !== 'ui') return state;
  const i = uiIndex(state, plan);
  return i <= 0 ? state : freeze({ ...state, ui: plan[i - 1].id });
}

/** El desempate no tiene hoyo: no sirve para terminar el tutorial (no se puede embocar). */
export const canChooseMap = (map) => map !== 'tiebreak';

/** En Mapas, elegir un hoyo empieza (o retoma) la Parte 2. */
export function chooseMap(state, map) {
  if (state?.phase !== 'maps' || !canChooseMap(map)) return state;
  return freeze({ ...state, phase: 'game', game: state.game ?? GAME_STEPS[0], acc: {} });
}

/** Salir de la partida a medias: vuelve a Mapas recordando el paso de juego. */
export const leavePlay = (state) => (state?.phase === 'game' ? freeze({ ...state, phase: 'maps', acc: {} }) : state);

/** Mientras dura la Parte 1 y en Mapas, el Lobby, los atajos y «atrás» no navegan. En partida, el HUD sí. */
export const blocksNav = (state) => !!state && ['welcome', 'ui', 'maps'].includes(state.phase);

/**
 * ¿La ruta que llega es ajena al recorrido del tutorial? En 'ui' el tutorial solo provoca el hub; en 'maps', el hub
 * (camino al salir de la partida) y Mapas. Cualquier otra (p. ej. la sala del grupo) lo suspende. En otras fases: false
 * (la partida se rige por su propia ruta en la vista).
 */
export const isForeignRoute = (phase, id) =>
  (phase === 'ui' && id !== 'hub') || (phase === 'maps' && id !== 'hub' && id !== 'maps');

export const skipTour =(state) => freeze({ ...state, phase: 'done', acc: {} });
export const finishTour = skipTour;

// ---------- Parte 2 ----------

export function gameView(state) {
  const i = GAME_STEPS.indexOf(state.game);
  return { id: state.game, index: i, current: i + 1, total: GAME_STEPS.length, hud: state.acc?.hud ?? 0 };
}

/**
 * Red de seguridad: pasos que no se pueden cumplir solo con teclado (el juego no tiene teclas de cámara, zoom ni
 * apuntado). Si en CONTINUE_MS no se han cumplido, el panel ofrece «Continuar», que los da por hechos.
 * La vista general sí se hace con Espacio; Tira y Emboca nunca se saltan.
 */
export const CONTINUE_MS = 15000;
export const CONTINUE_STEPS = Object.freeze(['look', 'zoom', 'aim', 'power']);
export const canContinue = (step) => CONTINUE_STEPS.includes(step);
/** ¿Toca ofrecer «Continuar»? since = cuándo empezó el paso; now = reloj (inyectable). */
export const continueDue = ({ step, since = 0, now = 0 } = {}) =>
  canContinue(step) && since > 0 && now - since >= CONTINUE_MS;

const NOTICES = new Set(['water', 'out', 'lava', 'fall']);
const SHOOT_AT = GAME_STEPS.indexOf('shoot');

/**
 * Un evento del juego. Devuelve { state, done: [ids cumplidos], effect, notice }.
 *   effect: 'finish' (embocó: celebración) | 'retee' (embocó antes de tirar como se enseña: vuelve al tee) | null.
 *   notice: 'water' | 'out' | 'lava' | 'fall' (aviso breve; el paso sigue).
 * Eventos: look {d}, zoom {d}, overview {on}, aim {p}, aimTurn {d}, stroke, touch, ack {hudCount}, continue, sunk,
 *   y los avisos.
 */
export function gameEvent(state, ev) {
  const res = { state, done: [], effect: null, notice: null };
  if (state?.phase !== 'game' || !ev) return res;
  const step = state.game;
  const acc = state.acc ?? {};
  if (NOTICES.has(ev.type)) return { ...res, notice: ev.type };
  if (ev.type === 'sunk') {
    if (GAME_STEPS.indexOf(step) < SHOOT_AT) return { ...res, effect: 'retee' };
    return { state: finishTour(state), done: step === 'sink' ? ['sink'] : [], effect: 'finish', notice: null };
  }
  const keep = (next) => ({ ...res, state: freeze({ ...state, acc: next }) });
  const advance = () => {
    const i = GAME_STEPS.indexOf(step);
    return { ...res, state: freeze({ ...state, game: GAME_STEPS[i + 1], acc: {} }), done: [step] };
  };
  if (ev.type === 'continue') return canContinue(step) ? advance() : res;
  switch (step) {
    case 'look': {
      if (ev.type !== 'look') return res;
      const turn = (acc.turn ?? 0) + Math.abs(ev.d || 0);
      return turn >= LOOK_RAD ? advance() : keep({ ...acc, turn });
    }
    case 'zoom': {
      if (ev.type !== 'zoom' || !ev.d) return res;
      const next = { ...acc, [ev.d < 0 ? 'in' : 'out']: true };
      return next.in && next.out ? advance() : keep(next);
    }
    case 'overview': {
      if (ev.type !== 'overview') return res;
      if (ev.on) return keep({ ...acc, opened: true });
      return acc.opened ? advance() : res;
    }
    case 'hud': {
      if (ev.type !== 'ack') return res;
      const hud = (acc.hud ?? 0) + 1;
      return hud >= (ev.hudCount ?? 0) ? advance() : keep({ ...acc, hud });
    }
    case 'aim': {
      let next = acc;
      if (ev.type === 'aim' && ev.p > 0) next = { ...acc, aim: true };
      else if (ev.type === 'aimTurn') next = { ...acc, turn: (acc.turn ?? 0) + Math.abs(ev.d || 0) };
      else return res;
      return next.aim && next.turn >= AIM_TURN_RAD ? advance() : keep(next);
    }
    case 'power': {
      if (ev.type !== 'aim') return res;
      if (ev.p > 0) return ev.p > (acc.peak ?? 0) ? keep({ ...acc, peak: ev.p }) : res;
      return (acc.peak ?? 0) >= POWER_MIN ? advance() : keep({ ...acc, peak: 0 });
    }
    case 'shoot':
      return ev.type === 'stroke' ? advance() : res;
    case 'element':
      return ev.type === 'ack' || ev.type === 'touch' ? advance() : res;
    default:
      return res;
  }
}

// ---------- guardar y retomar ----------

/** Progreso para localStorage (por ids, con versión). Acabado = null: se borra. */
export function serialize(state) {
  if (!state || !PHASES.has(state.phase)) return null;
  return JSON.stringify({ v: PROGRESS_VERSION, phase: state.phase, ui: state.ui ?? null, game: state.game ?? null });
}

/** Lee el progreso guardado; lo inválido o de otra versión devuelve null. La partida a medias se retoma desde Mapas. */
export function restore(raw) {
  let o;
  try { o = JSON.parse(raw); } catch { return null; }
  if (!o || typeof o !== 'object' || Array.isArray(o) || o.v !== PROGRESS_VERSION || !PHASES.has(o.phase)) return null;
  const ui = o.ui ?? null;
  const game = o.game ?? null;
  if (ui !== null && !STEP_IDS.has(ui)) return null;
  if (game !== null && !GAME_IDS.has(game)) return null;
  if (o.phase === 'ui' && !ui) return null;
  if (o.phase === 'game' && !game) return null;
  return freeze({ phase: o.phase === 'game' ? 'maps' : o.phase, ui: o.phase === 'ui' ? ui : null, game, acc: {} });
}

/** Dónde se retoma: la bienvenida y la interfaz en el hub; Mapas y la partida, en Mapas. */
export function resumeRoute(state) {
  if (!state) return null;
  if (state.phase === 'welcome' || state.phase === 'ui') return 'hub';
  if (state.phase === 'maps' || state.phase === 'game') return 'maps';
  return null;
}

// ---------- cámara del juego -> eventos ----------

const wrap = (a) => {
  let x = a % (2 * Math.PI);
  if (x > Math.PI) x -= 2 * Math.PI;
  if (x <= -Math.PI) x += 2 * Math.PI;
  return x;
};

/**
 * Compara dos muestras del juego (cada fotograma) y devuelve eventos.
 * Muestra: { ready (intro acabada y bola parada), overview, orbiting, orbitYaw, yaw, drag: 'cam'|'shoot'|null, charging, zoom }.
 * - look: clic derecho (orbitYaw) o un dedo fuera de la bola (yaw), solo con la bola parada y fuera de la vista general.
 * - aimTurn: cambio de yaw mientras se carga el tiro.
 * - zoom: cambio de zoomLevel (con signo) sin cambiar de vista.
 */
export function sampleEvents(prev, cur) {
  if (!prev || !cur) return [];
  const out = [];
  // la vista general (Espacio) se gira arrastrando: también es mirar alrededor. El juego no tiene teclas de cámara.
  if (cur.ready && prev.ready && cur.overview && prev.overview) {
    const d = (cur.overviewYaw || 0) - (prev.overviewYaw || 0);
    if (d) out.push({ type: 'look', d });
  }
  if (cur.ready && prev.ready && !cur.overview && !prev.overview) {
    if (cur.orbiting && prev.orbiting) {
      const d = cur.orbitYaw - prev.orbitYaw;
      if (d) out.push({ type: 'look', d });
    } else if (cur.drag === 'cam' && prev.drag === 'cam') {
      const d = wrap(cur.yaw - prev.yaw);
      if (d) out.push({ type: 'look', d });
    } else if ((cur.charging && prev.charging) || (cur.drag === 'shoot' && prev.drag === 'shoot')) {
      const d = wrap(cur.yaw - prev.yaw);
      if (d) out.push({ type: 'aimTurn', d });
    }
  }
  if (cur.overview === prev.overview && Number.isFinite(cur.zoom) && Number.isFinite(prev.zoom)) {
    const d = cur.zoom - prev.zoom;
    if (Math.abs(d) > ZOOM_EPS) out.push({ type: 'zoom', d });
  }
  return out;
}

// ---------- elementos del hoyo ----------

const box = (kind) => (o) => ({ kind, x: o.x, z: o.z, r: Math.max(o.w ?? 1, o.d ?? 1) / 2 + 0.25 });
const centroid = (poly) => {
  const n = poly.length || 1;
  return poly.reduce((a, [x, z]) => ({ x: a.x + x / n, z: a.z + z / n }), { x: 0, z: 0 });
};
const inPoly = (poly, x, z) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};

/** Elementos que el tutorial sabe explicar: rampa, acelerador, molino, looping, portal, agua, arena y lava. */
export function holeElements(course) {
  if (!course) return [];
  const list = [];
  for (const o of course.ramps ?? []) list.push(box('ramp')(o));
  for (const o of course.boosts ?? []) list.push(box('boost')(o));
  for (const o of course.windmills ?? []) list.push({ kind: 'windmill', x: o.x, z: o.z, r: (o.w ?? 1) / 2 + 0.6 });
  for (const o of course.loops ?? []) list.push({ kind: 'loop', x: o.x, z: o.z, r: (o.len ?? 4) / 2 });
  for (const o of course.portals ?? []) if (o.a) list.push({ kind: 'portal', x: o.a[0], z: o.a[1], r: (o.r ?? 0.4) + 0.3 });
  for (const o of course.lava ?? []) {
    if (!o.poly?.length) continue;
    const c = centroid(o.poly);
    list.push({ kind: o.water ? 'water' : 'lava', x: c.x, z: c.z, poly: o.poly });
  }
  for (const o of course.sand ?? []) list.push(box('sand')(o));
  return list;
}

const dist = (e, p) => Math.hypot(e.x - p.x, e.z - p.z);

export function nearestElement(list, ball) {
  let best = null;
  for (const e of list ?? []) if (!best || dist(e, ball) < dist(best, ball)) best = e;
  return best;
}

/** ¿La bola está sobre el elemento? Polígonos (agua, lava): dentro; el resto: dentro de su radio. */
export function touchesElement(el, ball) {
  if (!el || !ball) return false;
  if (el.poly) return inPoly(el.poly, ball.x, ball.z);
  return dist(el, ball) <= el.r;
}

/**
 * Punto del mundo -> píxel de la pantalla con las matrices de la cámara (column-major, como `Matrix4.elements`).
 * null si queda detrás de la cámara o fuera del lienzo.
 */
export function projectPoint(view, proj, x, y, z, rect) {
  if (!view || !proj || !rect) return null;
  const mul = (m, v) => [0, 1, 2, 3].map((i) => m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2] + m[12 + i] * v[3]);
  const c = mul(proj, mul(view, [x, y, z, 1]));
  if (!(c[3] > 0)) return null;
  const nx = c[0] / c[3], ny = c[1] / c[3], nz = c[2] / c[3];
  if (nz < -1 || nz > 1 || Math.abs(nx) > 1 || Math.abs(ny) > 1) return null;
  return { x: rect.left + ((nx + 1) / 2) * rect.width, y: rect.top + ((1 - ny) / 2) * rect.height };
}

export const hudPlan = (visible = []) => HUD_KEYS.filter((k) => visible.includes(k));

// ---------- geometría del foco ----------

export function unionRect(rects) {
  const list = (rects ?? []).filter((r) => r && r.width > 0 && r.height > 0);
  if (!list.length) return null;
  const l = Math.min(...list.map((r) => r.left));
  const t = Math.min(...list.map((r) => r.top));
  const r = Math.max(...list.map((q) => q.left + q.width));
  const b = Math.max(...list.map((q) => q.top + q.height));
  return { left: l, top: t, width: r - l, height: b - t };
}

/** Hueco del foco: el rectángulo del botón con margen, recortado a la pantalla. null si no se ve. */
export function spotHole(rect, viewport, pad = 8) {
  if (!rect) return null;
  const x0 = Math.max(0, rect.left - pad), y0 = Math.max(0, rect.top - pad);
  const x1 = Math.min(viewport.width, rect.left + rect.width + pad), y1 = Math.min(viewport.height, rect.top + rect.height + pad);
  if (x1 - x0 <= 0 || y1 - y0 <= 0) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Dónde va el bocadillo: debajo del hueco si cabe, si no encima, si no al lado (derecha o izquierda), si no en el centro.
 * Nunca se sale de la pantalla (margen `margin`). `arrow`: posición de la flecha a lo largo del borde que mira al hueco.
 */
export function placeBubble({ hole, bubble, viewport, gap = 14, margin = 16 }) {
  const { w, h } = bubble;
  const vw = viewport.width, vh = viewport.height;
  const fitX = (x) => (w > vw - 2 * margin ? margin : clamp(x, margin, vw - margin - w));
  const fitY = (y) => (h > vh - 2 * margin ? margin : clamp(y, margin, vh - margin - h));
  if (!hole) return { side: 'center', x: (vw - w) / 2, y: (vh - h) / 2, arrow: null };
  const cx = hole.x + hole.w / 2, cy = hole.y + hole.h / 2;
  const arrowOn = (len, pos) => clamp(pos, 20, Math.max(20, len - 20));
  if (hole.y + hole.h + gap + h <= vh - margin) {
    const x = fitX(cx - w / 2);
    return { side: 'below', x, y: hole.y + hole.h + gap, arrow: arrowOn(w, cx - x) };
  }
  if (hole.y - gap - h >= margin) {
    const x = fitX(cx - w / 2);
    return { side: 'above', x, y: hole.y - gap - h, arrow: arrowOn(w, cx - x) };
  }
  if (hole.x + hole.w + gap + w <= vw - margin) {
    const y = fitY(cy - h / 2);
    return { side: 'right', x: hole.x + hole.w + gap, y, arrow: arrowOn(h, cy - y) };
  }
  if (hole.x - gap - w >= margin) {
    const y = fitY(cy - h / 2);
    return { side: 'left', x: hole.x - gap - w, y, arrow: arrowOn(h, cy - y) };
  }
  return { side: 'center', x: fitX((vw - w) / 2), y: fitY((vh - h) / 2), arrow: null };
}

// ---------- teclado ----------

const PASS_FREE = new Set(['Tab', 'Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', 'Shift']);

/**
 * Parte 1 (y Mapas con `free`). Acciones: 'confirm' (Esc: ¿saltar?), 'focus', 'next', 'prev', 'refocus', 'none',
 * y en Mapas 'pass' (la tecla sigue: hay que poder llegar a una tarjeta) o 'block' (atajos de navegación).
 */
export function tourKey({ key, shiftKey = false, focus = -1, count = 0, first = false, last = false, free = false } = {}) {
  if (key === 'Escape') return { action: 'confirm' };
  if (free) return { action: PASS_FREE.has(key) ? 'pass' : (key?.length === 1 || key === 'Backspace' ? 'block' : 'pass') };
  const r = tutorialKey({ key, shiftKey, phase: 'tour', focus, count, first, last });
  return r;
}

/** Parte 2: Enter pulsa el botón del panel, salvo con el juego en pausa o con la tecla dentro del menú de pausa. */
export const playKey = ({ key, hasAction = false, paused = false, inPause = false } = {}) =>
  (key === 'Enter' && hasAction && !paused && !inPause ? 'action' : 'pass');

/** Plazo máximo para que llegue la pantalla nueva al reiniciar el hoyo (el motor se carga de forma asíncrona). */
export const REATTACH_MS = 3000;
/**
 * ¿Se fue la pantalla de partida? 'leave' = volver a Mapas ya; 'wait' = reinicio en camino; 'stay' = sigue.
 * La pantalla desconectada solo espera si hay un reinicio pedido, y como mucho REATTACH_MS.
 * (Los cambios de ruta los atiende la vista en onRoute: al inicio -> Mapas; a otra pantalla -> suspender.)
 */
export function playGone({ connected = true, reattachSince = 0, now = 0 } = {}) {
  if (reattachSince) return now - reattachSince > REATTACH_MS ? 'leave' : 'wait';
  return connected ? 'stay' : 'leave';
}

// ---------- enganche con el juego ----------

/** Muestra de los campos públicos de GolfGame para `sampleEvents` (sin tocar el juego). null si no hay juego. */
export function gameSnapshot(g) {
  if (!g || g.disposed) return null;
  const moving = Math.hypot(g.ball?.vx ?? 0, g.ball?.vz ?? 0) > 0.05;
  return {
    ready: (g.intro ?? 1) >= 1 && !moving && !g.sunk && !g.paused,
    paused: !!g.paused,
    overview: !!g.overview,
    orbiting: !!g.orbiting,
    orbitYaw: g.orbitYaw || 0,
    overviewYaw: g.overviewYaw || 0,
    yaw: g.yaw ?? 0,
    drag: g.drag ? (g.drag.shoot ? 'shoot' : 'cam') : null,
    charging: !!g.charging,
    zoom: g.zoomLevel ?? 1,
  };
}

/**
 * Envuelve los avisos de la partida (on*) para escucharlos. `listener(nombre, args, original)` se llama antes
 * del original; si devuelve 'hold', el original NO se llama (el tutorial lo llamará luego con `original()`).
 * Un fallo del oyente nunca se come el aviso del juego.
 */
export function tapHandlers(handlers, listener) {
  const out = {};
  for (const [name, fn] of Object.entries(handlers)) {
    if (typeof fn !== 'function') { out[name] = fn; continue; }
    out[name] = (...args) => {
      const original = () => fn(...args);
      let r = null;
      try { r = listener(name, args, original); } catch (err) { console.error('[gcb] tutorial:', err); }
      if (r !== 'hold') return original();
      return undefined;
    };
  }
  return out;
}
