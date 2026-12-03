// Herramientas de tester: botón flotante «Reportar error» (con la etiqueta BETA), y la ventana del reporte, que
// también se abre desde Ajustes. Junta la descripción del tester con lo que el juego sabe (versión, dispositivo,
// pantalla, estado del hoyo, últimas líneas de consola, errores) y lo manda con `submit_bug_report`.
// Sin servidor (modo local) ofrece copiar el informe. Reglas puras en ./bugReportRules.js.
import './bugReport.css';
import { BRANCH, BUILD, CHANNEL, recentErrors, recentLog } from './errorLog.js';
import { KINDS, SHOTS_MAX, SHOT_MAX_CHARS, SHOT_MAX_SIDE, isTester, reportPayload, reportProblem, testerParam } from './bugReportRules.js';
import { swallow } from './keys.js';

const FLAG_KEY = 'gcb-tester';
const DRAFT_KEY = 'gcb-bug-draft';
const KIND_LABEL = { bug: 'Fallo', visual: 'Gráficos', control: 'Controles', rendimiento: 'Va lento', idea: 'Idea', otro: 'Otro' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* sin almacén */ } },
};

/** ¿Este dispositivo está en modo tester? ?tester=1 lo activa y ?tester=0 lo quita (se recuerda en el dispositivo). */
export function testerMode(search = location.search) {
  const p = testerParam(search);
  if (p === true) store.set(FLAG_KEY, '1');
  if (p === false) store.set(FLAG_KEY, null);
  return isTester({ channel: CHANNEL, flag: store.get(FLAG_KEY) === '1' });
}

let webglInfo = null;
function gpu() {
  if (webglInfo) return webglInfo;
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    webglInfo = ext ? `${gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)} · ${gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)}` : (gl ? gl.getParameter(gl.RENDERER) : 'sin WebGL');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { webglInfo = 'desconocida'; }
  return webglInfo;
}

/** Datos del dispositivo (nada personal: ni IP ni identificadores). */
export function deviceInfo() {
  const n = navigator, s = screen, c = n.connection;
  return {
    ua: n.userAgent,
    lang: n.language,
    screen: `${s.width}x${s.height}`,
    viewport: `${innerWidth}x${innerHeight}`,
    dpr: devicePixelRatio,
    orientation: s.orientation?.type ?? (innerWidth > innerHeight ? 'landscape' : 'portrait'),
    touch: matchMedia('(pointer: coarse)').matches,
    cores: n.hardwareConcurrency ?? null,
    memory: n.deviceMemory ?? null,
    net: c ? `${c.effectiveType ?? '?'}${c.saveData ? ' ahorro' : ''}` : null,
    gpu: gpu(),
    standalone: matchMedia('(display-mode: standalone)').matches,
  };
}

/** Reduce una imagen (data URL, File o canvas) a JPEG con el lado mayor `max`. */
function shrink(source, max = SHOT_MAX_SIDE) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(img.naturalWidth * k));
      cv.height = Math.max(1, Math.round(img.naturalHeight * k));
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      let q = 0.75, url = cv.toDataURL('image/jpeg', q);
      while (url.length > SHOT_MAX_CHARS && q > 0.3) url = cv.toDataURL('image/jpeg', (q -= 0.15));
      if (typeof source !== 'string') URL.revokeObjectURL(img.src);
      resolve(url.length <= SHOT_MAX_CHARS ? url : null);
    };
    img.onerror = () => resolve(null);
    img.src = typeof source === 'string' ? source : URL.createObjectURL(source);
  });
}

/**
 * Monta las herramientas. Opciones:
 *   tester: enseña el botón flotante · getGame(): partida a la vista o null · getScreen(): id de la pantalla
 *   getExtra(): más estado (partida en vivo, hoyo de la ronda…) · submit(payload, shots): promesa con el id
 *   onOpen/onClose: para pausar el juego si hace falta
 * Devuelve { open } (lo usa Ajustes).
 */
export function mountTesterTools({ tester = false, getGame = () => null, getScreen = () => '', getExtra = () => ({}), submit = null, onOpen, onClose } = {}) {
  let fab = null;
  if (tester && !document.getElementById('bug-fab')) {
    fab = document.createElement('button');
    fab.type = 'button';
    fab.id = 'bug-fab';
    fab.className = 'bug-fab';
    fab.setAttribute('aria-label', 'Reportar un error');
    fab.innerHTML = `<span class="bug-fab-icon" aria-hidden="true">🐞</span><span class="bug-fab-tag">${CHANNEL === 'prod' ? 'TEST' : 'BETA'}</span>`;
    // sin pointerdown hacia el juego: tocar el botón no debe empezar un tiro
    fab.addEventListener('pointerdown', (e) => e.stopPropagation());
    fab.addEventListener('click', () => open());
    document.body.append(fab);
  }

  let root = null;

  function safe(fn, fallback = null) {
    try { return fn() ?? fallback; } catch { return fallback; }
  }

  function open() {
    if (root) return;
    const game = safe(getGame);
    const auto = game ? safe(() => game.snapshot(SHOT_MAX_SIDE)) : null;
    const state = {
      kind: 'bug',
      shots: auto ? [{ url: auto, auto: true, on: true }] : [],
      sending: false,
      game: game ? safe(() => game.debugState()) : null,
      extra: safe(getExtra, {}),
      screen: String(safe(getScreen, '') ?? ''),
    };
    let draft = {};
    try { draft = JSON.parse(store.get(DRAFT_KEY) || '{}'); } catch { /* nada */ }

    root = document.createElement('div');
    root.className = 'bug-root';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Reportar un error');
    root.innerHTML = `
      <form class="bug-card" novalidate>
        <header class="bug-head">
          <h2>Reportar un error</h2>
          <button type="button" class="bug-x" data-close aria-label="Cerrar">✕</button>
        </header>
        <div class="bug-kinds" role="radiogroup" aria-label="Tipo">
          ${KINDS.map((k) => `<button type="button" role="radio" class="bug-kind" data-kind="${k}">${KIND_LABEL[k]}</button>`).join('')}
        </div>
        <label class="bug-label">¿Qué ha pasado?
          <textarea name="text" rows="3" maxlength="2000" placeholder="Ej.: la bola atravesó la pared del molino" required>${esc(draft.text)}</textarea>
        </label>
        <label class="bug-label">¿Cómo se repite? <small>(opcional)</small>
          <textarea name="steps" rows="2" maxlength="2000" placeholder="Ej.: hoyo 4, tiro fuerte hacia la derecha">${esc(draft.steps)}</textarea>
        </label>
        <div class="bug-shots" data-shots></div>
        <label class="bug-add">
          <input type="file" accept="image/*" data-file hidden />
          <span>＋ Añadir captura de la galería</span>
        </label>
        <p class="bug-note">Se envía también: versión ${esc(BUILD)}, tu dispositivo, la pantalla${state.game ? ' y el estado del hoyo' : ''}, y los últimos errores del juego.</p>
        <p class="bug-msg" data-msg role="status"></p>
        <div class="bug-actions">
          <button type="button" class="bug-btn ghost" data-close>Cancelar</button>
          <button type="submit" class="bug-btn primary" data-send>${submit ? 'Enviar' : 'Copiar informe'}</button>
        </div>
      </form>`;
    document.body.append(root);
    const form = root.querySelector('form');
    const msg = root.querySelector('[data-msg]');
    const say = (t, bad = false) => { msg.textContent = t; msg.classList.toggle('bad', bad); };

    const paintKinds = () => root.querySelectorAll('[data-kind]').forEach((b) => {
      const on = b.dataset.kind === state.kind;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    const paintShots = () => {
      root.querySelector('[data-shots]').innerHTML = state.shots.map((s, i) => `
        <figure class="bug-shot${s.on ? '' : ' off'}">
          <img src="${s.url}" alt="Captura ${i + 1}" />
          <button type="button" data-shot="${i}">${s.on ? (s.auto ? 'Quitar captura del hoyo' : 'Quitar') : 'Incluir captura'}</button>
        </figure>`).join('');
      root.querySelector('.bug-add').hidden = state.shots.filter((s) => s.on).length >= SHOTS_MAX;
    };
    paintKinds();
    paintShots();

    const saveDraft = () => store.set(DRAFT_KEY, JSON.stringify({ text: form.text.value, steps: form.steps.value }));
    form.addEventListener('input', saveDraft);
    root.addEventListener('click', (e) => {
      const k = e.target.closest('[data-kind]');
      if (k) { state.kind = k.dataset.kind; paintKinds(); }
      const s = e.target.closest('[data-shot]');
      if (s) {
        const shot = state.shots[Number(s.dataset.shot)];
        if (shot.auto) shot.on = !shot.on; else state.shots.splice(Number(s.dataset.shot), 1);
        paintShots();
      }
      if (e.target.closest('[data-close]') || e.target === root) close();
    });
    root.querySelector('[data-file]').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      say('Preparando la captura…');
      const url = await shrink(file);
      if (!root) return;
      if (!url) return say('No se pudo leer esa imagen.', true);
      state.shots.push({ url, auto: false, on: true });
      say('');
      paintShots();
    });
    // las teclas escritas aquí no llegan al juego ni a los atajos del menú; Esc cierra
    const onKey = (e) => {
      if (!root?.contains(e.target) && e.target !== document.body) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      swallow(e);
    };
    window.addEventListener('keydown', onKey, true);
    root.onKey = onKey;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (state.sending) return;
      const problem = reportProblem({ text: form.text.value });
      if (problem) { say(problem, true); form.text.focus(); return; }
      const payload = reportPayload({
        kind: state.kind,
        text: form.text.value,
        steps: form.steps.value,
        build: BUILD,
        channel: CHANNEL,
        branch: BRANCH,
        screen: state.screen,
        device: deviceInfo(),
        game: state.game || Object.keys(state.extra || {}).length ? { ...(state.game || {}), ...(state.extra || {}) } : null,
        log: recentLog(),
        errors: recentErrors(),
      });
      const shots = state.shots.filter((s) => s.on).map((s) => s.url).slice(0, SHOTS_MAX);
      const btn = root.querySelector('[data-send]');
      if (!submit) {
        const text = JSON.stringify(payload, null, 1);
        try { await navigator.clipboard.writeText(text); say('Informe copiado. Pégalo en el chat del equipo.'); } catch { say('No se pudo copiar el informe.', true); }
        return;
      }
      state.sending = true;
      btn.disabled = true;
      say('Enviando…');
      try {
        const id = await submit(payload, shots);
        store.set(DRAFT_KEY, null);
        form.innerHTML = `<div class="bug-done"><b>¡Gracias!</b><p>Reporte${id ? ` nº ${esc(id)}` : ''} enviado. Lo revisamos y te avisamos cuando esté arreglado.</p><button type="button" class="bug-btn primary" data-close>Seguir jugando</button></div>`;
      } catch (err) {
        state.sending = false;
        btn.disabled = false;
        const m = String(err?.message ?? '');
        say(/too_many_reports/.test(m) ? 'Has enviado muchos reportes hoy. Gracias, vuelve mañana.'
          : /not_signed_in/.test(m) ? 'Entra en tu cuenta para enviar el reporte.'
            : 'No se pudo enviar (¿sin conexión?). Tu texto se guarda: inténtalo otra vez.', true);
      }
    });
    onOpen?.();
    requestAnimationFrame(() => form.text?.focus({ preventScroll: true }));
  }

  function close() {
    if (!root) return;
    window.removeEventListener('keydown', root.onKey, true);
    root.remove();
    root = null;
    onClose?.();
  }

  return { open, close, get isOpen() { return !!root; }, fab };
}
