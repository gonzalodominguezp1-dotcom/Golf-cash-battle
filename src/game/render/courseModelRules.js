// Modelo glTF por hoyo (course.model = { url, hide }): la parte sin three.js (capas, nombres de nodos y caché).
// Solo visual: physics.js, replay.js y el servidor no leen `model`.

/**
 * Capas procedurales que un modelo puede sustituir (course.model.hide). Cada pieza del render lleva
 * userData.gcbLayer con una de ellas; lo que no la lleva no se oculta nunca: bola, copa (cilindro y aro),
 * banderín, tee, setas, aspas, bloques móviles, molinos, loopings, portales, aceleradores, huecos, cielo y luces.
 * - floor: césped, laterales de la maqueta, zonas elevadas y aros de césped (antegreen, collar de la copa).
 * - walls: muros, sus esquinas y la franja de sombra al pie.
 * - sand: búnkeres. water: canales de agua del hoyo (lava con water: true; la lava de verdad no).
 * - ramps: rampas de salto. slopes: sombreado de cuestas.
 * - terrain: colinas de alrededor y lago o río del entorno. decor: árboles, rocas, hierba, flores, antorchas...
 * - backdrop: montañas lejanas.
 */
export const MODEL_LAYERS = Object.freeze(['floor', 'walls', 'sand', 'water', 'ramps', 'slopes', 'terrain', 'decor', 'backdrop']);

/** Atajos de `hide`. */
export const LAYER_ALIASES = Object.freeze({ environment: ['terrain', 'decor'] });

/**
 * Capa de las piezas añadidas a la escena desde `from` (índice en scene.children) que aún no tengan: así el modelo
 * glTF del hoyo (course.model.hide, courseModelRules.js) sabe qué ocultar. Solo primer nivel de la escena.
 */
export function tagLayer(scene, from, layer) {
  for (let i = from; i < scene.children.length; i++) {
    const o = scene.children[i];
    o.userData.gcbLayer ??= layer;
  }
  return scene.children.length;
}

/** `hide` (lista de capas o atajos) → { layers: Set de capas válidas, unknown: [nombres que no existen] }. */
export function resolveHide(hide) {
  const layers = new Set();
  const unknown = [];
  for (const raw of Array.isArray(hide) ? hide : []) {
    const name = String(raw).trim().toLowerCase();
    if (LAYER_ALIASES[name]) LAYER_ALIASES[name].forEach((l) => layers.add(l));
    else if (MODEL_LAYERS.includes(name)) layers.add(name);
    else unknown.push(raw);
  }
  return { layers, unknown };
}

/** El modelo del hoyo bien formado ({ url, hide }) o null. */
export function modelSpecOf(course) {
  const m = course?.model;
  if (!m || typeof m.url !== 'string' || !m.url) return null;
  return { url: m.url, hide: Array.isArray(m.hide) ? m.hide : [] };
}

/**
 * Banderas de un nodo por los prefijos de su nombre, que pueden ir encadenados (`nocast_anim_water_01`):
 * nocast_ (sin sombra propia), anim_ (lo anima el motor), vis_ (visual normal). Tras los prefijos, el tipo:
 * water (agua que se desplaza; sin sombra), leaves (balanceo), wall (`wall_NN`: muro que se transparenta si tapa la bola).
 */
export function nodeFlags(name = '') {
  let rest = String(name).toLowerCase();
  const flags = { cast: true, anim: false, kind: null };
  for (;;) {
    if (rest.startsWith('nocast_')) { flags.cast = false; rest = rest.slice(7); continue; }
    if (rest.startsWith('anim_')) { flags.anim = true; rest = rest.slice(5); continue; }
    if (rest.startsWith('vis_')) { rest = rest.slice(4); continue; }
    break;
  }
  if (rest.startsWith('water')) { flags.kind = 'water'; flags.cast = false; }
  else if (rest.startsWith('leaves') || rest.startsWith('leaf')) flags.kind = 'leaves';
  // muro: `wall_07` o `wall07` (uno por segmento); `wall_ao`, `wallcorner_*`... son otra cosa
  else if (/^wall_?\d/.test(rest) || rest === 'wall') flags.kind = 'wall';
  else if (rest.startsWith('floor') || rest.startsWith('sand')) flags.cast = false; // el suelo solo recibe
  return flags;
}

/** Índice del segmento [[ax, az], [bx, bz]] más cercano al punto (x, z), y su distancia. -1 sin segmentos. */
export function nearestSegment(segments, x, z) {
  let best = -1, bestD = Infinity;
  segments.forEach(([[ax, az], [bx, bz]], i) => {
    const dx = bx - ax, dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < bestD) (bestD = d), (best = i);
  });
  return { index: best, dist: bestD };
}

/**
 * Caché de modelos por url (una descarga por url). load(url) → Promise del modelo cargado.
 * - get(url): la promesa (empieza la descarga la primera vez). Nunca rechaza: da el modelo o null si falló.
 * - peek(url): el modelo si ya está, null si no (o si falló).
 * - status(url): 'none' | 'loading' | 'ready' | 'error'.
 * Un fallo queda guardado (no se reintenta en bucle) hasta forget(url). set(url, modelo) la rellena a mano.
 */
export function createModelCache(load, { onError = () => {} } = {}) {
  const entries = new Map();
  function get(url) {
    let e = entries.get(url);
    if (!e) {
      e = { status: 'loading', value: null, promise: null };
      entries.set(url, e);
      e.promise = Promise.resolve()
        .then(() => load(url))
        .then((value) => {
          if (entries.get(url) !== e) return value ?? null;
          e.status = value ? 'ready' : 'error';
          e.value = value ?? null;
          return e.value;
        })
        .catch((err) => {
          if (entries.get(url) === e) e.status = 'error';
          onError(url, err);
          return null;
        });
    }
    return e.promise;
  }
  return {
    get,
    peek: (url) => entries.get(url)?.value ?? null,
    status: (url) => entries.get(url)?.status ?? 'none',
    forget: (url) => entries.delete(url),
    /** Mete un modelo ya cargado (pruebas, capturas): queda 'ready' sin descargar. */
    set(url, value) {
      entries.set(url, { status: value ? 'ready' : 'error', value: value ?? null, promise: Promise.resolve(value ?? null) });
    },
  };
}

/** Espera la promesa como mucho `ms`; al pasarse da `fallback`. Sin temporizador colgado. */
export function withTimeout(promise, ms, fallback = null, timers = globalThis) {
  let id;
  const cap = new Promise((r) => { id = timers.setTimeout(() => r(fallback), ms); });
  return Promise.race([promise, cap]).finally(() => timers.clearTimeout(id));
}
