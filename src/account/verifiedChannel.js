// Aviso entre pestañas de "email confirmado". La pestaña que canjea el enlace lo anuncia;
// las demás (la del registro, en «Confirma tu email») recargan su estado y entran solas.
// BroadcastChannel es el medio principal; `storage` es el respaldo (navegadores sin BroadcastChannel).

export const CHANNEL_NAME = 'gcb-auth';
export const VERIFIED_KEY = 'gcb.verifiedAt';
/**
 * Lo lee el tutorial para saber que la cuenta acaba de confirmarse en esta pestaña. Guarda el uid que canjeó el
 * enlace: tras cerrar sesión y entrar con otra cuenta en la misma pestaña, la marca no vale para la nueva.
 */
export const JUST_VERIFIED_KEY = 'gcb.justVerified';
const LEGACY_MARK = '1'; // marca de antes, sin cuenta: no vale

/** Anuncia la verificación a las demás pestañas del mismo origen. `uid`: la cuenta verificada (sin él no hay marca). */
export function announceVerified(uid) {
  const stamp = String(Date.now());
  try {
    if (uid) sessionStorage.setItem(JUST_VERIFIED_KEY, String(uid));
  } catch { }
  try {
    localStorage.setItem(VERIFIED_KEY, stamp);
  } catch { }
  try {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.postMessage({ type: 'verified', at: stamp });
    ch.close();
  } catch { }
}

/** Llama a `onVerified` cuando otra pestaña confirma. Devuelve la función para dejar de escuchar. */
export function onVerified(onVerifiedCb) {
  const cleanups = [];
  if (typeof BroadcastChannel !== 'undefined') {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.onmessage = (e) => {
      if (e.data?.type === 'verified') onVerifiedCb();
    };
    cleanups.push(() => ch.close());
  }
  const onStorage = (e) => {
    if (e.key === VERIFIED_KEY && e.newValue) onVerifiedCb();
  };
  window.addEventListener('storage', onStorage);
  cleanups.push(() => window.removeEventListener('storage', onStorage));
  return () => cleanups.forEach((fn) => fn());
}

/**
 * true si esta pestaña acaba de confirmar el email de la cuenta `uid`, sin borrarlo (el tutorial lo borra con
 * takeJustVerified al enseñarlo). Una marca vieja sin uid ('1') o de otra cuenta no vale.
 */
export function peekJustVerified(uid) {
  try {
    const v = sessionStorage.getItem(JUST_VERIFIED_KEY);
    return !!uid && v !== LEGACY_MARK && v === String(uid);
  } catch {
    return false;
  }
}

/** true si había marca de verificación en esta pestaña (de la cuenta que sea), y la borra. */
export function takeJustVerified() {
  try {
    const v = sessionStorage.getItem(JUST_VERIFIED_KEY) !== null;
    if (v) sessionStorage.removeItem(JUST_VERIFIED_KEY);
    return v;
  } catch {
    return false;
  }
}
