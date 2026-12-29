// La Ruleta: selector de franja, giro de la rueda y resultado. Solo DOM + canvas 2D (sin three.js): el motor del juego
// se descarga mientras se elige. La lógica del giro y del trazado vive en src/game/roulette/.
import { R_CUP, R_FIELD, R_HUB, R_POCKET_IN, R_POCKET_OUT, WHEEL_ORDER, ZONES, cellCenter, colorOf, hitsZone, isPlenary, teeOfZone } from '../game/roulette/rouletteCourse.js';
import { POCKET_ANGLE, TAU, finalState, spinPlan, spinState } from '../game/roulette/rouletteSpin.js';
import { esc, h } from '../screens/shared.js';
import { t } from '../screens/texts/index.js';
import '../screens/texts/roulette.js';
import { icon } from './icons.js';
import './roulette.css';

const reducedMotion = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)').matches : false);
const WHEEL_PX = 720;
const AUTO_ENTER_MS = 2600;
const NUMBER_COLORS = { red: '#c4161c', black: '#15110f', green: '#0b7a3c' };
const ZONE_TEXT = (id) => t(`roulette.zone${id}`);

// ---------- esquema de la rueda (SVG) ----------
// Vista desde arriba, como el campo: el 0 arriba y los números en el orden de la rueda europea. El centro de cada
// bolsillo es donde irá el hoyo; los puntos de oro son las salidas de cada franja.
function wheelSvg() {
  const arc = TAU / WHEEL_ORDER.length;
  const P = (r, a) => `${(r * Math.sin(a)).toFixed(3)} ${(-r * Math.cos(a)).toFixed(3)}`;
  const pockets = WHEEL_ORDER.map((n, i) => {
    const a0 = i * arc + 0.006, a1 = (i + 1) * arc - 0.006;
    const [x, z] = cellCenter(n);
    const d = `M${P(R_POCKET_IN, a0)} L${P(R_POCKET_OUT, a0)} A${R_POCKET_OUT} ${R_POCKET_OUT} 0 0 1 ${P(R_POCKET_OUT, a1)} L${P(R_POCKET_IN, a1)} A${R_POCKET_IN} ${R_POCKET_IN} 0 0 0 ${P(R_POCKET_IN, a0)}Z`;
    return `<g class="rl-cell rl-cell--${colorOf(n)}" data-zone="${n === 0 ? 0 : Math.ceil(n / 12)}">
      <path d="${d}"/><text x="${x.toFixed(2)}" y="${(-z + 0.42).toFixed(2)}" text-anchor="middle">${n}</text></g>`;
  });
  const tees = ZONES.map((zn) => {
    const [x, tz] = teeOfZone(zn.id);
    return `<g class="rl-tee" data-zone="${zn.id}"><circle cx="${x.toFixed(2)}" cy="${(-tz).toFixed(2)}" r="1"/><circle class="rl-tee-pulse" cx="${x.toFixed(2)}" cy="${(-tz).toFixed(2)}" r="1"/></g>`;
  }).join('');
  const bowl = `<circle class="rl-bowl" r="${R_POCKET_IN - 0.05}"/><circle class="rl-hub" r="${R_HUB}"/>`;
  const rim = `<circle class="rl-rim" r="${R_FIELD}"/>`;
  const v = R_FIELD + 0.6;
  return `<svg class="rl-svg" viewBox="${-v} ${-v} ${2 * v} ${2 * v}" role="img" aria-label="${esc(t('roulette.tableLabel'))}">${rim}${bowl}${pockets.join('')}${tees}</svg>`;
}

/**
 * Selector de franja. onPick(zone) al elegir; onBack() al volver a Mapas. En una partida (`table`: { kicker, lead }) no
 * hay vuelta atrás y una línea dice cuánto queda. Devuelve el elemento.
 */
export function rouletteSelectView({ onPick, onBack = null, table = null }) {
  const zoneBtn = (z) => `
    <button type="button" class="rl-zone rl-zone--${z.id}" data-zone="${z.id}" aria-describedby="rl-where-${z.id}">
      <span class="rl-chip" aria-hidden="true"><i></i></span>
      <span class="rl-zone-body">
        <b class="rl-zone-label">${esc(ZONE_TEXT(z.id))}</b>
        <span class="rl-zone-odds">${esc(t('roulette.odds', { n: z.id === 0 ? 1 : 12 }))}</span>
        <span class="rl-zone-where" id="rl-where-${z.id}">${esc(t(`roulette.where${z.id}`))}</span>
      </span>
    </button>`;
  const view = h(`
    <main class="roulette roulette--pick" aria-labelledby="rl-title">
      <div class="rl-bg" aria-hidden="true"></div>
      <header class="rl-head">
        ${table ? '' : `<button type="button" class="rl-back" aria-label="${esc(t('roulette.back'))}">${icon('back')}<span>${esc(t('roulette.back'))}</span></button>`}
        <div class="rl-titlebox">
          <p class="rl-kicker">${esc(table?.kicker ?? t('roulette.kicker'))}</p>
          <h1 id="rl-title" class="rl-title">${esc(t('roulette.title'))}</h1>
        </div>
      </header>
      <div class="rl-layout">
        <section class="rl-pick" aria-label="${esc(t('roulette.pickLabel'))}">
          <p class="rl-lead">${esc(table?.lead ?? t('roulette.lead'))}</p>
          ${table ? '<p class="rl-status" role="status"></p>' : ''}
          <div class="rl-zones">${ZONES.map(zoneBtn).join('')}</div>
        </section>
        <aside class="rl-table" aria-hidden="false">
          ${wheelSvg()}
          <p class="rl-table-cap"><i class="rl-dot"></i>${esc(t('roulette.tee'))}</p>
        </aside>
      </div>
    </main>`);
  const mark = (id) => {
    view.dataset.focus = id == null ? '' : String(id);
    for (const el of view.querySelectorAll('.rl-cell, .rl-tee')) el.classList.toggle('on', id != null && el.dataset.zone === String(id));
  };
  let picked = false;
  for (const b of view.querySelectorAll('.rl-zone')) {
    const id = Number(b.dataset.zone);
    b.addEventListener('pointerenter', () => mark(id));
    b.addEventListener('focus', () => mark(id));
    b.addEventListener('pointerleave', () => mark(null));
    b.addEventListener('blur', () => mark(null));
    b.addEventListener('click', () => {
      if (picked) return;
      picked = true;
      b.classList.add('chosen');
      view.classList.add('is-picked');
      mark(id);
      onPick(id);
    });
  }
  view.querySelector('.rl-back')?.addEventListener('click', () => onBack?.());
  mark(null);
  return view;
}

/**
 * La elección dentro de una partida: tapa la pantalla (es un `.overlay`: con él no hay pausa). Devuelve
 * { el, picked, state }: `picked` se resuelve con la franja; state() pinta { left, zone, offline }.
 */
export function rouletteTableView({ hole, holes, tiebreak = false }) {
  let choose;
  const picked = new Promise((resolve) => { choose = resolve; });
  const el = h('<div class="overlay rl-over"></div>');
  const view = rouletteSelectView({
    onPick: (zone) => choose(zone),
    table: { kicker: tiebreak ? t('roulette.tableTiebreak') : t('roulette.tableKicker', { n: hole + 1, m: holes }), lead: t('roulette.tableLead') },
  });
  el.append(view);
  const line = view.querySelector('.rl-status');
  const state = ({ left = null, zone = null, offline = false }) => {
    const text = offline ? t('roulette.tableOffline')
      : left == null ? '' : left <= 0 ? t('roulette.tableSoon')
        : t(zone == null && !view.classList.contains('is-picked') ? 'roulette.tableLeft' : 'roulette.tableWait', { s: left });
    if (line.textContent !== text) line.textContent = text;
    // al volver a una partida: la franja ya estaba elegida
    if (zone != null && !view.classList.contains('is-picked')) {
      view.classList.add('is-picked');
      view.querySelector(`.rl-zone[data-zone="${zone}"]`)?.classList.add('chosen');
    }
  };
  return { el, picked, state };
}

// ---------- la rueda (canvas 2D) ----------
function polar(cx, cy, r, a) {
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
}

/** Capas de la rueda: la parte fija (marco y pista) y la que gira (bolsillos, números y torreta), cada una en su canvas. */
function makeWheelLayers(px) {
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = c.height = px;
    return c;
  };
  const stat = mk();
  const spin = mk();
  const R = px / 2, c = R;
  // ---- fija: marco de caoba, aro de latón, pista de la bola ----
  {
    const g = stat.getContext('2d');
    const wood = g.createRadialGradient(c, c, R * 0.84, c, c, R);
    wood.addColorStop(0, '#3a160c'); wood.addColorStop(0.55, '#5e2a16'); wood.addColorStop(1, '#241008');
    g.fillStyle = wood; g.beginPath(); g.arc(c, c, R * 0.995, 0, TAU); g.fill();
    const brass = g.createLinearGradient(0, 0, px, px);
    brass.addColorStop(0, '#fff0b8'); brass.addColorStop(0.5, '#b9892f'); brass.addColorStop(1, '#f3d98a');
    g.strokeStyle = brass; g.lineWidth = R * 0.035;
    for (const rr of [0.965, 0.82]) { g.beginPath(); g.arc(c, c, R * rr, 0, TAU); g.stroke(); }
    const track = g.createRadialGradient(c, c, R * 0.8, c, c, R * 0.95);
    track.addColorStop(0, '#120806'); track.addColorStop(0.5, '#2a120a'); track.addColorStop(1, '#3d1b0d');
    g.fillStyle = track; g.beginPath(); g.arc(c, c, R * 0.945, 0, TAU); g.arc(c, c, R * 0.83, 0, TAU, true); g.fill();
    // brillo de laca
    const gl = g.createLinearGradient(0, 0, 0, px);
    gl.addColorStop(0, 'rgba(255,255,255,0.18)'); gl.addColorStop(0.45, 'rgba(255,255,255,0)'); gl.addColorStop(1, 'rgba(0,0,0,0.25)');
    g.fillStyle = gl; g.beginPath(); g.arc(c, c, R * 0.995, 0, TAU); g.fill();
  }
  // ---- gira: bolsillos, números, cono y torreta ----
  {
    const g = spin.getContext('2d');
    const r0 = R * 0.5, r1 = R * 0.8;
    g.fillStyle = '#1b0c07'; g.beginPath(); g.arc(c, c, r1 + R * 0.015, 0, TAU); g.fill();
    WHEEL_ORDER.forEach((n, i) => {
      const a0 = i * POCKET_ANGLE, a1 = (i + 1) * POCKET_ANGLE;
      g.fillStyle = NUMBER_COLORS[colorOf(n)];
      g.beginPath();
      g.moveTo(...polar(c, c, r0, a0)); g.lineTo(...polar(c, c, r1, a0)); g.arc(c, c, r1, a0 - Math.PI / 2, a1 - Math.PI / 2); g.lineTo(...polar(c, c, r0, a1)); g.arc(c, c, r0, a1 - Math.PI / 2, a0 - Math.PI / 2, true); g.closePath();
      g.fill();
      // número de pie hacia fuera
      g.save();
      const am = (a0 + a1) / 2;
      const [tx, ty] = polar(c, c, R * 0.72, am);
      g.translate(tx, ty); g.rotate(am);
      g.fillStyle = '#fff6dc'; g.font = `700 ${R * 0.062}px "Outfit", system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(n), 0, 0);
      g.restore();
    });
    // separadores de latón
    g.strokeStyle = '#e9c568'; g.lineWidth = R * 0.006;
    for (let i = 0; i < WHEEL_ORDER.length; i++) { g.beginPath(); g.moveTo(...polar(c, c, r0, i * POCKET_ANGLE)); g.lineTo(...polar(c, c, r1, i * POCKET_ANGLE)); g.stroke(); }
    // anillos y cono central
    g.strokeStyle = '#f0d27a'; g.lineWidth = R * 0.012;
    for (const rr of [r0, r1]) { g.beginPath(); g.arc(c, c, rr, 0, TAU); g.stroke(); }
    const cone = g.createRadialGradient(c - R * 0.06, c - R * 0.08, R * 0.02, c, c, R * 0.5);
    cone.addColorStop(0, '#6a2f1a'); cone.addColorStop(0.6, '#3a160c'); cone.addColorStop(1, '#1b0a05');
    g.fillStyle = cone; g.beginPath(); g.arc(c, c, r0 - R * 0.012, 0, TAU); g.fill();
    // brazos de la torreta y remates
    g.strokeStyle = '#d9a83c'; g.lineWidth = R * 0.03; g.lineCap = 'round';
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + Math.PI / 4;
      g.beginPath(); g.moveTo(c, c); g.lineTo(...polar(c, c, R * 0.34, a)); g.stroke();
      const [bx, by] = polar(c, c, R * 0.34, a);
      const bg = g.createRadialGradient(bx - R * 0.01, by - R * 0.01, 0, bx, by, R * 0.045);
      bg.addColorStop(0, '#fff0b8'); bg.addColorStop(1, '#a8761c');
      g.fillStyle = bg; g.beginPath(); g.arc(bx, by, R * 0.04, 0, TAU); g.fill();
    }
    const hub = g.createRadialGradient(c - R * 0.02, c - R * 0.03, 0, c, c, R * 0.09);
    hub.addColorStop(0, '#fff6c8'); hub.addColorStop(1, '#a8761c');
    g.fillStyle = hub; g.beginPath(); g.arc(c, c, R * 0.075, 0, TAU); g.fill();
  }
  return { stat, spin, px };
}

function drawWheel(canvas, layers, st) {
  const g = canvas.getContext('2d');
  const { px } = layers, R = px / 2;
  g.clearRect(0, 0, px, px);
  g.drawImage(layers.stat, 0, 0);
  g.save();
  g.translate(R, R); g.rotate(st.wheel); g.translate(-R, -R);
  g.drawImage(layers.spin, 0, 0);
  g.restore();
  // la bola: sombra, cuerpo y brillo
  const [bx, by] = polar(R, R, R * st.radius, st.ball);
  const br = R * 0.034;
  g.fillStyle = 'rgba(0,0,0,0.38)'; g.beginPath(); g.ellipse(bx + br * 0.35, by + br * 0.5, br, br * 0.9, 0, 0, TAU); g.fill();
  const body = g.createRadialGradient(bx - br * 0.35, by - br * 0.4, br * 0.1, bx, by, br);
  body.addColorStop(0, '#ffffff'); body.addColorStop(0.7, '#e6e1d4'); body.addColorStop(1, '#a9a396');
  g.fillStyle = body; g.beginPath(); g.arc(bx, by, br, 0, TAU); g.fill();
}

const colorName = (n) => t(`roulette.color${{ red: 'Red', black: 'Black', green: 'Green' }[colorOf(n)]}`);

/**
 * Giro: la rueda gira y la bola cae en `number` (decidido antes de empezar). onEnter() cuando termina (solo o al saltar)
 * para entrar al mapa; con el pleno (elegir el 0 y que salga) el botón es «Cobrar». Devuelve el elemento y stop().
 */
export function rouletteSpinView({ zone, number, onEnter, rand = Math.random }) {
  const plenary = isPlenary(zone, number);
  const hit = hitsZone(zone, number);
  const color = colorOf(number);
  const zoneLabel = ZONE_TEXT(zone);
  const verdict = plenary ? t('roulette.plenarySub')
    : hit ? t('roulette.hit', { zone: zoneLabel })
      : zone === 0 ? t('roulette.missZero', { n: number }) : t('roulette.miss', { zone: zoneLabel, n: number });
  const view = h(`
    <main class="roulette roulette--spin ${plenary ? 'is-plenary' : ''}" aria-live="polite">
      <div class="rl-bg" aria-hidden="true"></div>
      <p class="rl-status">${esc(t('roulette.spinning'))}</p>
      <div class="rl-stage">
        <canvas class="rl-wheel" width="${WHEEL_PX}" height="${WHEEL_PX}" role="img" aria-label="${esc(t('roulette.wheelAlt'))}"></canvas>
        <div class="rl-pointer" aria-hidden="true"></div>
      </div>
      <div class="rl-result rl-result--${color}" hidden>
        <span class="rl-ball" aria-hidden="true"><b>${number}</b></span>
        <div class="rl-result-body">
          <strong class="rl-result-title">${esc(plenary ? t('roulette.plenary') : t('roulette.falls', { n: number }))}</strong>
          <span class="rl-result-sub">${esc(`${colorName(number)} · ${t('roulette.summary', { zone: zoneLabel, n: number })}`)}</span>
          <p class="rl-result-text">${esc(verdict)}</p>
        </div>
        <button type="button" class="primary rl-enter">${esc(plenary ? t('roulette.collect') : t('roulette.enter'))}</button>
      </div>
      <button type="button" class="rl-skip ghost">${esc(t('roulette.skip'))}</button>
    </main>`);
  const canvas = view.querySelector('.rl-wheel');
  const result = view.querySelector('.rl-result');
  const status = view.querySelector('.rl-status');
  const skip = view.querySelector('.rl-skip');
  const plan = spinPlan(number, { rand });
  const layers = makeWheelLayers(WHEEL_PX);
  let raf = 0, timer = 0, ended = false, entered = false, startAt = 0;
  const enter = () => {
    if (entered) return;
    entered = true;
    stop();
    onEnter();
  };
  const land = () => {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(raf);
    drawWheel(canvas, layers, finalState(plan));
    view.classList.add('is-landed');
    status.hidden = true;
    skip.hidden = true;
    result.hidden = false;
    // si la pantalla ya no está (se navegó a otra), no se entra a ningún hoyo
    timer = setTimeout(() => (view.isConnected ? enter() : stop()), plenary ? AUTO_ENTER_MS + 1400 : AUTO_ENTER_MS);
  };
  const frame = (now) => {
    if (ended) return;
    if (!view.isConnected && startAt) return stop(); // se salió del giro (otra pantalla)
    startAt ||= now;
    const st = spinState(plan, (now - startAt) / 1000);
    drawWheel(canvas, layers, st);
    if (st.done) land();
    else raf = requestAnimationFrame(frame);
  };
  function stop() {
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    ended = true;
  }
  view.querySelector('.rl-enter').addEventListener('click', enter);
  skip.addEventListener('click', () => land());
  if (reducedMotion()) land();
  else {
    drawWheel(canvas, layers, spinState(plan, 0));
    raf = requestAnimationFrame(frame);
  }
  view.stopRoulette = stop;
  return view;
}
