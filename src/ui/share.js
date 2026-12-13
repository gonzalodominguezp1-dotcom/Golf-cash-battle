// Compartir un resultado (hoyo en uno o final de partida) para traer jugadores desde redes y mensajería.
// Móvil: hoja nativa de compartir (Web Share API). Escritorio o sin ella: copia texto + enlace al portapapeles.
// Las reglas del texto son puras (shareMessage) para poder probarlas sin navegador.
import { t } from '../screens/texts/index.js';
import '../screens/texts/results.js';
import { t as tr } from '../i18n.js'; // portal: el texto compartido sale en el idioma de la interfaz

/** Enlace que se comparte: la portada del juego (sin hash ni parámetros de prueba). */
export function shareUrl(loc = globalThis.location) {
  if (!loc?.origin || loc.origin === 'null') return '';
  return `${loc.origin}${loc.pathname || '/'}`;
}

/**
 * Texto a compartir para el modelo de la pantalla de resultado, o null si ese resultado no se comparte.
 * Se comparte el hoyo en uno (estado «hole», 1 golpe) y cualquier final que no esté cancelado.
 */
export function shareMessage(m, game = 'Golf Cash Battle') {
  if (!m) return null;
  if (m.state === 'hole' && m.hole?.strokes === 1 && !m.hole?.dq) return tr(t('results.shareAce', { game }));
  if (m.state === 'final' && m.status !== 'cancelled' && m.me?.position) {
    const key = m.me.position === 1 ? 'results.shareWin' : 'results.sharePlace';
    return tr(t(key, { game, n: m.me.position, total: m.me.of ?? m.me.position, strokes: m.me.total ?? '?' }));
  }
  return null;
}

/** Nombre del juego tal y como lo ve el jugador (el título de la página: cambia en la versión de portales). */
export const gameName = () => (globalThis.document?.title || 'Golf Cash Battle').split(/\s[|–-]\s/)[0].trim();

/**
 * Comparte el texto con el enlace. Devuelve 'shared' | 'copied' | 'cancelled' | 'failed'.
 * nav/clip se pueden inyectar en pruebas.
 */
export async function shareResult(text, { url = shareUrl(), nav = globalThis.navigator } = {}) {
  if (!text) return 'failed';
  const data = { title: gameName(), text, url };
  if (typeof nav?.share === 'function' && (typeof nav.canShare !== 'function' || nav.canShare(data))) {
    try {
      await nav.share(data);
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled'; // el jugador cerró la hoja: no es un error
    }
  }
  try {
    await nav?.clipboard?.writeText(url ? `${text} ${url}` : text);
    return nav?.clipboard ? 'copied' : 'failed';
  } catch {
    return 'failed';
  }
}
