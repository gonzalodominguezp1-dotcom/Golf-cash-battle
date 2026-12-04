// Registro de errores del cliente: guarda las últimas líneas de consola (avisos y errores) y los errores sin
// capturar, y manda estos a Supabase (`log_client_error`) en cuanto hay conexión. Lo instala main.js lo primero,
// para que también salgan los fallos del arranque. Nunca lanza: un fallo aquí no puede romper el juego.
import { AUTO_MAX_PER_SESSION, errorPayload, isNoise, logLine, pushRing } from './bugReportRules.js';

/** Id de build y canal de esta página (vite.config.js); en las pruebas no existen. */
export const BUILD = typeof __APP_BUILD__ === 'string' ? __APP_BUILD__ : 'dev';
export const CHANNEL = typeof __APP_CHANNEL__ === 'string' ? __APP_CHANNEL__ : 'dev';
export const BRANCH = typeof __APP_BRANCH__ === 'string' ? __APP_BRANCH__ : '';

const ring = [];
const errors = [];
const pending = [];
const seen = new Set();
let sent = 0;
let sender = null;
let contextOf = () => ({});
let installed = false;

/** Últimas líneas de consola (copias). */
export const recentLog = () => ring.slice();
/** Errores sin capturar de esta pestaña (copias). */
export const recentErrors = () => errors.slice();

/** Lo que se sabe de la partida o pantalla en el momento del error (lo pone main.js). */
export function setErrorContext(fn) {
  if (typeof fn === 'function') contextOf = fn;
}

function safeContext() {
  try { return contextOf() ?? {}; } catch { return {}; }
}

/**
 * Conecta el envío al servidor. `send(payload)` devuelve una promesa; los errores que llegaron antes
 * de tener backend se mandan ahora. Sin backend (modo local) no se llama nunca.
 */
export function setErrorSender(send) {
  sender = typeof send === 'function' ? send : null;
  while (sender && pending.length) ship(pending.shift());
}

function ship(payload) {
  if (!sender) {
    if (pending.length < AUTO_MAX_PER_SESSION) pending.push(payload);
    return;
  }
  try {
    Promise.resolve(sender(payload)).catch(() => {});
  } catch { /* nada */ }
}

/** Anota un error (sin capturar o capturado a mano) y lo manda una vez por huella y pestaña. */
export function reportError(err, { kind = 'error', source = '' } = {}) {
  try {
    const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err?.message ?? err ?? '');
    const stack = err instanceof Error ? err.stack : (err?.stack ?? '');
    if (isNoise(message, source || stack)) return;
    const payload = errorPayload({ message, stack, source, kind, build: BUILD, channel: CHANNEL, context: safeContext() });
    pushRing(errors, { t: Date.now(), fingerprint: payload.fingerprint, kind, message: payload.message, stack: payload.stack.slice(0, 800) }, 20);
    if (seen.has(payload.fingerprint) || sent >= AUTO_MAX_PER_SESSION) return;
    seen.add(payload.fingerprint);
    sent++;
    ship(payload);
  } catch { /* el registro nunca rompe el juego */ }
}

/** Instala los ganchos globales una sola vez. */
export function installErrorLog(win = globalThis) {
  if (installed || !win?.addEventListener) return;
  installed = true;
  const con = win.console;
  for (const level of ['error', 'warn']) {
    const orig = con?.[level];
    if (typeof orig !== 'function') continue;
    con[level] = function (...args) {
      try { pushRing(ring, logLine(level, args)); } catch { /* nada */ }
      return orig.apply(this, args);
    };
  }
  win.addEventListener('error', (ev) => {
    // fallo al cargar un recurso (<img>, <script>): llega sin `error` y con el elemento como destino
    if (!ev.error && ev.target && ev.target !== win && ev.target.tagName) {
      const src = ev.target.src || ev.target.href || ev.target.tagName;
      pushRing(ring, logLine('error', [`No se pudo cargar ${ev.target.tagName.toLowerCase()}: ${src}`]));
      return;
    }
    pushRing(ring, logLine('error', [ev.message || ev.error]));
    reportError(ev.error ?? { message: ev.message, stack: `at ${ev.filename}:${ev.lineno}:${ev.colno}` }, { source: ev.filename || '' });
  }, true);
  win.addEventListener('unhandledrejection', (ev) => {
    const r = ev.reason;
    pushRing(ring, logLine('error', ['Promesa rechazada:', r]));
    let text;
    try { text = typeof r === 'string' ? r : (r?.message ?? JSON.stringify(r ?? null)); } catch { text = String(r); }
    reportError(r instanceof Error ? r : { message: `Promesa rechazada: ${text}`, stack: r?.stack ?? '' }, { kind: 'rejection' });
  });
}
