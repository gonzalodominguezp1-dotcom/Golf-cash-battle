// El servidor manda «photo:<md5>» en vez de la foto entera en las respuestas que se piden en
// bucle. Aquí se cambia cada etiqueta por su foto, que se descarga una sola vez por sesión.
const REF = /^photo:[0-9a-f]{32}$/;
const BATCH = 50; // lo que avatar_images acepta por llamada
export const PHOTO_TIMEOUT_MS = 8000; // una descarga colgada no puede bloquear las respuestas

/** Sitios de una respuesta donde hay una etiqueta de foto en «avatar». */
function findRefs(value, out = []) {
  if (value && typeof value === 'object') {
    for (const [key, v] of Object.entries(value)) {
      if (key === 'avatar' && typeof v === 'string' && REF.test(v)) out.push({ at: value, ref: v });
      else findRefs(v, out);
    }
  }
  return out;
}

export function createPhotoCache(fetchPhotos, timeoutMs = PHOTO_TIMEOUT_MS) {
  const cache = new Map(); // etiqueta → promesa de la foto (o null)

  function request(refs) {
    let timer;
    const limit = new Promise((resolve) => {
      timer = setTimeout(() => resolve({}), timeoutMs);
    });
    const batch = Promise.race([Promise.resolve().then(() => fetchPhotos(refs)), limit])
      .catch(() => ({}))
      .finally(() => clearTimeout(timer));
    for (const ref of refs) {
      cache.set(ref, batch.then((photos) => {
        const photo = photos?.[ref] ?? null;
        if (!photo) cache.delete(ref); // se reintenta en la siguiente respuesta
        return photo;
      }));
    }
  }

  return async function fill(data) {
    const spots = findRefs(data);
    if (!spots.length) return data;
    const missing = [...new Set(spots.map((s) => s.ref))].filter((ref) => !cache.has(ref));
    for (let i = 0; i < missing.length; i += BATCH) request(missing.slice(i, i + BATCH));
    await Promise.all(spots.map(async ({ at, ref }) => {
      const pending = cache.get(ref);
      at.avatar = pending ? await pending : null;
    }));
    return data;
  };
}

/** Envuelve el cliente de Supabase: toda respuesta de rpc o de función sale ya con sus fotos. */
export function withPhotos(db) {
  const rpc = db.rpc.bind(db);
  const fill = createPhotoCache(async (refs) => {
    const { data, error } = await rpc('avatar_images', { p_refs: refs });
    if (error) throw error;
    return data;
  });
  const filled = async (request) => {
    const res = await request;
    if (res.data) await fill(res.data);
    return res;
  };
  db.rpc = (...args) => filled(rpc(...args));
  // `functions` es un getter que crea un cliente nuevo en cada acceso: hay que fijar el envuelto
  const functions = db.functions;
  const invoke = functions.invoke.bind(functions);
  functions.invoke = (...args) => filled(invoke(...args));
  Object.defineProperty(db, 'functions', { value: functions, configurable: true });
  return db;
}
