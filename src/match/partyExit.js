// La sala no sobrevive a la sesión de juego: se cierra al entrar (por si quedó colgada) y al cerrar la pestaña.
export const PARTY_CLOSE_WAIT_MS = 4000; // el arranque no espera más que esto

/** Al entrar en el juego: fuera de la sala anterior. Nunca lanza ni retiene el arranque más de `waitMs`. */
export async function closePartyOnEntry(parties, waitMs = PARTY_CLOSE_WAIT_MS) {
  let timer;
  const limit = new Promise((resolve) => { timer = setTimeout(resolve, waitMs); });
  // sin party_close en el servidor (migración sin aplicar) al menos se sale de la sala
  const close = Promise.resolve().then(() => parties.close()).catch(() => parties.leave()).catch(() => { });
  await Promise.race([close, limit]);
  clearTimeout(timer);
}

/** Token de sesión siempre al día, legible sin esperar. Se conserva al cerrar sesión: sirve para la recarga que viene detrás. */
export function keepAccessToken(auth, initial) {
  let token = initial;
  auth.onAuthStateChange((_event, session) => { if (session) token = session.access_token; });
  return () => token;
}

/** Al irse la página se llama a `close`. Si queda guardada para volver con «Atrás» (`persisted`), la pestaña no se ha cerrado. */
export function closeOnPageHide(win, close) {
  win.addEventListener('pagehide', (e) => { if (!e.persisted) close(); });
}

/**
 * Petición de cierre para `pagehide`: con `keepalive` el navegador la termina aunque la pestaña ya no exista
 * (la llamada normal de supabase-js se cancelaría). El token va guardado: getSession() es asíncrono y llega tarde.
 */
export function createExitCloser({ url, key, token, fetchImpl = (...a) => fetch(...a) }) {
  return () => {
    const jwt = token();
    if (!jwt) return;
    try {
      fetchImpl(`${url}/rest/v1/rpc/party_close`, {
        method: 'POST',
        keepalive: true,
        headers: { apikey: key, Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
        body: '{}',
      })?.catch?.(() => { });
    } catch { }
  };
}
