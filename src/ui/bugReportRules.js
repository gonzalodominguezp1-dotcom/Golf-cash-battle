// Reglas puras del sistema de testers (sin DOM): canal de la build, modo tester, huella de un error,
// recorte de textos y montaje del informe que se manda a Supabase. Se prueban en tests/bug-report-rules.test.js.

/** Canales de build: prod = dominio de producción; beta = vistas previas de Vercel (ramas y PR); dev = local. */
export const CHANNELS = ['prod', 'beta', 'dev'];

/** Tipos de reporte que puede elegir el tester. */
export const KINDS = ['bug', 'visual', 'control', 'rendimiento', 'idea', 'otro'];

/** Tope de líneas del registro reciente que acompaña cada reporte. */
export const LOG_MAX = 80;
/** Errores automáticos que una pestaña manda como mucho (los repetidos solo suman en el servidor). */
export const AUTO_MAX_PER_SESSION = 12;
/** Tamaño máximo de cada captura (data URL en JPEG) y número de capturas por reporte. */
export const SHOT_MAX_CHARS = 700_000;
export const SHOTS_MAX = 2;
/** Lado mayor de las capturas tras reducirlas. */
export const SHOT_MAX_SIDE = 1280;

/** Recorta un texto a `max` caracteres (con «…»). Cualquier valor se pasa a texto. */
export function clip(value, max) {
  const s = String(value ?? '');
  return s.length > max ? `${s.slice(0, Math.max(0, max - 1))}…` : s;
}

/** Canal según el entorno de Vercel con el que se hizo la build. */
export function channelOf(vercelEnv) {
  if (vercelEnv === 'production') return 'prod';
  if (vercelEnv === 'preview') return 'beta';
  return 'dev';
}

/**
 * ¿Se enseñan las herramientas de tester (botón flotante y etiqueta BETA)?
 * Siempre fuera de producción. En producción solo si el dispositivo se marcó con ?tester=1.
 */
export function isTester({ channel, flag }) {
  return channel !== 'prod' || flag === true;
}

/** Lee ?tester=1 / ?tester=0 de la URL: true, false o null si no viene. */
export function testerParam(search) {
  const v = new URLSearchParams(search || '').get('tester');
  if (v === '1') return true;
  if (v === '0') return false;
  return null;
}

/** Quita de un texto lo que parezca un dato personal o un secreto antes de guardarlo. */
export function scrub(text) {
  return String(text ?? '')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>')
    .replace(/eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/g, '<jwt>')
    .replace(/\b(sb_(?:secret|publishable)_[\w-]+)/g, '<clave>')
    .replace(/([?&](?:code|token|access_token|refresh_token)=)[^&#\s]+/gi, '$1<oculto>');
}

/**
 * Huella estable de un error: mismo mensaje y mismo sitio del código dan la misma huella
 * aunque cambien números, ids o la línea exacta. Sirve para agrupar repeticiones.
 */
export function fingerprint(message, stack) {
  const norm = (s) => String(s ?? '')
    .replace(/https?:\/\/[^\s)]+\/(assets\/)?/g, '')
    .replace(/-[A-Za-z0-9_]{8}\.js/g, '.js') // hash de Vite en el nombre del fichero
    .replace(/:\d+:\d+/g, '')
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi, '<id>')
    .replace(/\d+(\.\d+)?/g, '0')
    .trim();
  const firstFrame = String(stack ?? '').split('\n').map((l) => l.trim()).find((l) => l.startsWith('at ') || l.includes('@')) ?? '';
  const base = `${norm(message)}|${norm(firstFrame)}`;
  let h = 2166136261; // FNV-1a de 32 bits
  for (let i = 0; i < base.length; i++) {
    h ^= base.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Errores del navegador que no son nuestros (extensiones, scripts ajenos, ruido conocido). */
export function isNoise(message, source = '') {
  const m = String(message ?? '');
  if (!m || m === 'Script error.' || m === 'Script error') return true;
  if (/^ResizeObserver loop/.test(m)) return true;
  if (/(chrome|moz|safari(-web)?)-extension:\/\//.test(`${m} ${source}`)) return true;
  if (/AbortError|The user aborted a request|signal is aborted/i.test(m)) return true;
  return false;
}

/** Una línea del registro reciente, ya recortada. */
export function logLine(level, args, now = Date.now()) {
  const text = args.map((a) => {
    if (a instanceof Error) return `${a.name}: ${a.message}`;
    if (typeof a === 'string') return a;
    try { return JSON.stringify(a); } catch { return String(a); }
  }).join(' ');
  return { t: now, level, text: clip(scrub(text), 400) };
}

/** Añade una línea al anillo sin pasar de `max` (las más antiguas salen primero). */
export function pushRing(ring, item, max = LOG_MAX) {
  ring.push(item);
  if (ring.length > max) ring.splice(0, ring.length - max);
  return ring;
}

/** Error automático listo para `log_client_error`. */
export function errorPayload({ message, stack, source, kind = 'error', build, channel, context }) {
  const msg = clip(scrub(message), 500);
  const stk = clip(scrub(stack), 4000);
  return {
    fingerprint: fingerprint(msg, stk),
    kind,
    message: msg,
    stack: stk,
    source: clip(scrub(source), 300),
    build: clip(build, 40),
    channel: CHANNELS.includes(channel) ? channel : 'dev',
    context: context ?? {},
  };
}

/** Reporte del tester listo para `submit_bug_report` (las capturas van aparte). */
export function reportPayload({ kind, text, steps, build, channel, branch, device, game, screen, log, errors }) {
  return {
    kind: KINDS.includes(kind) ? kind : 'otro',
    text: clip(scrub(text).trim(), 2000),
    steps: clip(scrub(steps ?? '').trim(), 2000),
    build: clip(build, 40),
    channel: CHANNELS.includes(channel) ? channel : 'dev',
    branch: clip(branch ?? '', 80),
    screen: clip(screen ?? '', 80),
    device: device ?? {},
    game: game ?? null,
    log: (log ?? []).slice(-LOG_MAX),
    errors: (errors ?? []).slice(-20),
  };
}

/** Comprueba lo mínimo antes de mandar: una descripción de al menos 5 letras. */
export function reportProblem({ text }) {
  if (String(text ?? '').trim().length < 5) return 'Cuéntanos qué ha pasado (mínimo 5 letras).';
  return null;
}
