// Modelo glTF por hoyo (course.model = { url, hide }): la parte sin three.js (capas, nombres de nodos y caché).
// Solo visual: physics.js, replay.js y el servidor no leen `model`.

/**
 * Capas procedurales que un modelo puede sustituir (course.model.hide). Cada pieza del render lleva
 * userData.gcbLayer con una de ellas; lo que no la lleva no se oculta nunca: bola, copa (cilindro y aro),
 * banderín, tee, setas, aspas, bloques móviles, molinos, loopings, portales, aceleradores, huecos, cielo y luces.
 * - floor: césped de la plataforma y de las zonas elevadas, y aros de césped (antegreen, collar de la copa).
 * - banks: laterales de la maqueta y de las zonas elevadas, que son también las orillas de los canales de agua y
 *   del agujero de la copa (solo se separan del césped en los hoyos con modelo).
 * - walls: muros, sus esquinas y la franja de sombra al pie.
 * - sand: búnkeres. water: canales de agua del hoyo (lava con water: true; la lava de verdad no).
 * - ramps: rampas de salto. slopes: sombreado de cuestas.
 * - terrain: colinas de alrededor y lago o río del entorno. decor: árboles, rocas, hierba, flores, antorchas...
 * - backdrop: montañas lejanas.
 */
export const MODEL_LAYERS = Object.freeze(['floor', 'banks', 'walls', 'sand', 'water', 'pits', 'ramps', 'slopes', 'terrain', 'decor', 'backdrop']);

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

/**
 * Zonas del modelo (course.model.zones): huellas de sus estructuras (templo, ruinas...) en el plano del juego.
 * Cada una es un polígono { poly: [[x, z], ...] }, un círculo { x, z, r } o un rectángulo { x0, z0, x1, z1 }.
 * - flat: true (o y: número): el terreno del motor se allana dentro de la zona a su altura en el centro (o a y) y
 *   se funde con el de alrededor en `blend` m (3 por defecto), para que la estructura asiente sin flotar;
 * - el decorado procedural (árboles, rocas, arbustos, hierba, flores, antorchas) no sale dentro (ni a menos de
 *   su margen). Solo visual: la física no las usa. Devuelve la lista bien formada (lo demás se ignora).
 */
export function modelZonesOf(course) {
  const list = course?.model?.zones;
  if (!Array.isArray(list)) return [];
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  const poly = (p) => Array.isArray(p) && p.length >= 3 && p.every((v) => Array.isArray(v) && num(v[0]) && num(v[1]));
  // una sola forma por zona (polígono, círculo o rectángulo, en ese orden): el filtro, la distancia y el centro
  // miran la misma, así un poly mal formado junto a x/z/r no deja la zona muerta
  const out = [];
  for (const z of list) {
    if (!z) continue;
    if (poly(z.poly)) out.push(z);
    else if (num(z.x) && num(z.z) && num(z.r)) out.push({ ...z, poly: undefined });
    else if (num(z.x0) && num(z.z0) && num(z.x1) && num(z.z1)) out.push({ ...z, poly: undefined, r: undefined });
  }
  return out;
}

/** Centro de la zona (para allanar con flat: true). */
export function zoneCenter(zone) {
  if (zone.poly) {
    const n = zone.poly.length;
    return zone.poly.reduce(([sx, sz], [x, z]) => [sx + x / n, sz + z / n], [0, 0]);
  }
  if (zone.r != null) return [zone.x, zone.z];
  return [(zone.x0 + zone.x1) / 2, (zone.z0 + zone.z1) / 2];
}

/** Distancia (m) del punto a la zona: 0 dentro. */
export function zoneDistance(zone, x, z) {
  if (zone.poly) {
    const p = zone.poly;
    let inside = false, best = Infinity;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [ax, az] = p[j], [bx, bz] = p[i];
      if ((bz > z) !== (az > z) && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
      best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
    }
    return inside ? 0 : best;
  }
  if (zone.r != null) return Math.max(0, Math.hypot(x - zone.x, z - zone.z) - zone.r);
  const x0 = Math.min(zone.x0, zone.x1), x1 = Math.max(zone.x0, zone.x1);
  const z0 = Math.min(zone.z0, zone.z1), z1 = Math.max(zone.z0, zone.z1);
  return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
}

/** true si (x, z) cae dentro de alguna zona o a menos de `margin` m de ella. */
export function inZones(zones, x, z, margin = 0) {
  for (const zn of zones) if (zoneDistance(zn, x, z) <= margin) return true;
  return false;
}

const smooth = (e0, e1, v) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/** Altura del terreno con las zonas que llevan `y` allanadas (dentro: y; alrededor, fundido en `blend` m). */
export function flattenZones(heightAt, zones) {
  // con flat: true la altura es la del terreno sin allanar en el centro de la zona
  const pads = zones
    .filter((zn) => typeof zn.y === 'number' || zn.flat === true)
    .map((zn) => (typeof zn.y === 'number' ? zn : { ...zn, y: heightAt(...zoneCenter(zn)) }));
  if (!pads.length) return heightAt;
  return (x, z) => {
    let h = heightAt(x, z);
    for (const zn of pads) {
      const w = 1 - smooth(0, Math.max(zn.blend ?? 3, 1e-6), zoneDistance(zn, x, z)); // blend 0: borde seco, sin NaN
      if (w > 0) h += (zn.y - h) * w;
    }
    return h;
  };
}

/**
 * Puentes del modelo (course.model.bridges): solo visuales, la física sigue plana. Cada uno es un rectángulo
 * { x0, x1, z0, z1 } con altura máxima h y eje axis ('z' o 'x': la dirección en la que se cruza). El tablero
 * sigue y = h·sin(π·t), con t de 0 a 1 a lo largo del eje; fuera de todos los puentes, 0.
 */
export function bridgesOf(course) {
  const list = course?.model?.bridges;
  if (!Array.isArray(list)) return null;
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  const ok = list.filter((b) => b && num(b.x0) && num(b.x1) && num(b.z0) && num(b.z1) && num(b.h) && b.x0 !== b.x1 && b.z0 !== b.z1);
  return ok.length ? ok : null;
}

/** Altura del tablero de un puente en t (0..1 a lo largo del eje): h·sin(π·t). */
export function bridgeProfile(h, t) {
  return t <= 0 || t >= 1 ? 0 : h * Math.sin(Math.PI * t);
}

/** Altura visual de los puentes en (x, z) (la mayor si se solapan); 0 fuera o sin puentes. */
export function bridgeHeight(bridges, x, z) {
  if (!bridges) return 0;
  let h = 0;
  for (const b of bridges) {
    const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), z0 = Math.min(b.z0, b.z1), z1 = Math.max(b.z0, b.z1);
    if (x < x0 || x > x1 || z < z0 || z > z1) continue;
    const t = b.axis === 'x' ? (x - x0) / (x1 - x0) : (z - z0) / (z1 - z0);
    h = Math.max(h, bridgeProfile(b.h, t));
  }
  return h;
}

/** Capa de los muros de los puentes del modelo: no es de MODEL_LAYERS, se oculta sola cuando el modelo se enseña. */
export const DECK_LAYER = 'deckrails';

/**
 * Puentes entre islas del modelo (course.model.decks): { id, a: [x, z], b: [x, z], w, rail }, el eje del tablero de punta
 * a punta y su ancho. La física no los lee (el tablero es suelo del hoyo y las barandillas, muros del contorno): dicen al
 * render qué muros sustituye el modelo por su barandilla, y al minimapa dónde hay un puente.
 */
export function decksOf(course) {
  const pt = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  const list = course?.model?.decks;
  return (Array.isArray(list) ? list : []).filter((d) => d && pt(d.a) && pt(d.b) && d.w > 0 && (d.a[0] !== d.b[0] || d.a[1] !== d.b[1]));
}

/** El puente cuyo tablero (con `margin` m a cada lado) contiene (x, z), o null. */
export function deckAt(decks, x, z, margin = 0.35) {
  for (const d of decks) {
    const dx = d.b[0] - d.a[0], dz = d.b[1] - d.a[1], len = Math.hypot(dx, dz);
    const along = ((x - d.a[0]) * dx + (z - d.a[1]) * dz) / len, side = Math.abs((x - d.a[0]) * dz - (z - d.a[1]) * dx) / len;
    if (along >= 0 && along <= len && side <= d.w / 2 + margin) return d;
  }
  return null;
}

/**
 * Interior del modelo (course.model.indoor): [x0, z0, x1, z1], o una lista de rectángulos así. Dentro, las paredes del modelo ya cierran la pista: los
 * muros bajos del motor solo se dibujan si el modelo falla (van en DECK_LAYER). La física no cambia.
 */
export function indoorAt(course) {
  const raw = course?.model?.indoor;
  if (!Array.isArray(raw)) return null;
  const rects = (Array.isArray(raw[0]) ? raw : [raw]).filter((r) => Array.isArray(r) && r.length === 4 && r.every(Number.isFinite));
  if (!rects.length) return null;
  return (x, z) => rects.some((r) => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3]);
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

/**
 * El modelo del hoyo bien formado ({ url, hide }) o null. Si trae `crowd` (url de un JSON con la hinchada instanciada:
 * assets/hinchada.js) sale también en la especificación; sin él, no hay clave.
 */
export function modelSpecOf(course) {
  const m = course?.model;
  if (!m || typeof m.url !== 'string' || !m.url) return null;
  const spec = { url: m.url, hide: Array.isArray(m.hide) ? m.hide : [] };
  if (typeof m.crowd === 'string' && m.crowd) spec.crowd = m.crowd;
  // altura del techo (m): con la cámara por encima, los nodos `nocast_ceil_*` se ocultan (la vista aérea de una sala cerrada)
  if (Number.isFinite(m.ceilingY)) spec.ceilingY = m.ceilingY;
  // presentación: antes de la vista del hoyo, la cámara se acerca a un punto (la fachada de una plaza) de `from` a `to`, mirando a `look`
  const p3 = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  if (m.intro && p3(m.intro.from) && p3(m.intro.to) && p3(m.intro.look)) spec.intro = m.intro;
  // plano lejano de la cámara (m): un hoyo con cielo o astros lejanos (tema espacial) pide ver más lejos
  if (Number.isFinite(m.far) && m.far > 0) spec.far = m.far;
  return spec;
}

/**
 * Decorado del fondo del modelo que la vista previa de Mapas no dibuja (solo el campo, como los demás mapas).
 * Por hoyo, subcadenas del nombre de nodo; se aplican también a sus descendientes. En el juego no se usa.
 * Los nodos de campo del glb (`floor_*`, `vis_laton`, `vis_metal`, `nocast_floor_*`, `nocast_luz`...) no coinciden con ninguna.
 * Un hoyo sin entrada se captura sin su modelo, solo con la pista del motor: es lo normal. Aquí van solo los que la necesitan.
 */
const PREVIEW_SCENERY = Object.freeze({
  'La Galaxia Arcoíris': Object.freeze(['nofog_', 'roca', 'jardin', 'faro', 'manta', 'puerta', 'astrolabio', 'cristal']),
  // El Umbral Rúnico: fuera bosque, ruinas, agua y adornos; se queda el suelo
  'El Umbral Rúnico': Object.freeze(['arbol', 'copa', 'raices', 'fondo', 'terreno', 'piedra', 'water_arroyo', 'water_fall',
    'helechos', 'hiedra', 'setas', 'halo', 'musgo', 'nocast_runas', 'bocas', 'surcos']),
  // Cañón: se quedan el césped y los puentes de madera; fuera rocas, plantas, agua y adornos
  'El Gran Cañón': Object.freeze(['roca', 'agave', 'arbusto', 'mata', 'losas', 'tierra', 'tapas', 'saguaro', 'nopal', 'piedra',
    'cajas', 'cartel', 'farol', 'grupo', 'sillares', 'molino', 'aspas', 'torre', 'pilotes']),
  // El Estanque de las Luciérnagas: solo el campo; fuera todo lo que rodea la pista (jardín, plantas, guirnaldas)
  'El Estanque de las Luciérnagas': Object.freeze(['terreno', 'arboleda', 'proto_', 'model-flora', 'postes', 'bombillas', 'cable', 'halos', 'piedras_jardin', 'hierba_muro']),
  // Salón Arcade: fuera la ciudad entera; se queda la pista flotando
  'Salón Arcade': Object.freeze(['ciudad', 'railes', 'vidrio', 'garra', 'coche', 'water_fall', 'nofog_']),
  // El Barco del Kraken: fuera el mar, el kraken, las velas y los palos, que tapan la cubierta; se queda el barco
  'El Barco del Kraken': Object.freeze(['nocast_cabos', 'nocast_velas', 'nocast_arboladura', 'bandera', 'kraken', 'vida-barco']),
  // La Mansión Encantada: fuera techos y todo lo de alrededor; se queda el campo entero, con la casa abierta por arriba
  'La Mansión Encantada': Object.freeze(['nocast_ceil', 'terreno', 'riscos', 'arboles', 'hierba', 'setos', 'hierro', 'teja_ext', 'detalle',
    'lapidas', 'piedra_ext', 'tierra_ext', 'madera_ext', 'calabazas', 'vida-mansion']),
  // La Tumba del Faraón: la pista con sus columnas, los bloques y la cobra; fuera pirámide, salas, abismo, desierto y llamas
  'La Tumba del Faraón': Object.freeze(['fondo_', 'piramide', 'patio', 'torre', 'puerta', 'macizo', '_norte', '_este', '_nichos', '_guia', '_camara', '_tesoro',
    'vis_sala', 'explanada', 'corredor', 'zocalo', 'floor_losa', 'floor_sala', 'pozo', 'abismo', 'galeria_arcos', 'acueducto', 'vis_puente', 'pilares', 'model-fire']),
});

/**
 * Trozos de decorado que comparten malla con el campo (no se pueden ocultar por nombre): en la vista previa se quitan
 * los triángulos de ese nodo con x > minX y z > minZ (mundo) o, con `outside`, los que caen a más de esos metros de la
 * pista. En el Cañón, el puente roto suelto junto a la plaza; en La Mansión, la fuente y el mausoleo (el foso se queda).
 */
const PREVIEW_CUT = Object.freeze({
  'El Gran Cañón': Object.freeze({ node: 'vis_madera', minX: 9.5, minZ: 6 }),
  'La Mansión Encantada': Object.freeze({ node: 'nocast_luz_ext', outside: 0.5 }),
});
export const previewCutOf = (course) => PREVIEW_CUT[course?.name] ?? null;

/** Subcadenas de nodo que el modelo de este hoyo oculta solo en su vista previa (lista vacía si no hay). */
export function previewSceneryOf(course) {
  return PREVIEW_SCENERY[course?.name] ?? [];
}

/** Piezas del motor (no del modelo) que se salen de la pista y la vista previa no dibuja: nombres exactos de objeto. */
const PREVIEW_HIDDEN = Object.freeze({
  'La Gran Operación': Object.freeze(['asterisco-pano']), // el paño azul; se queda el asterisco, que es el obstáculo
  'La Tumba del Faraón': Object.freeze(['cup-scarab']), // el rayo de sol sale negro sobre fondo transparente
});
export const previewHiddenOf = (course) => PREVIEW_HIDDEN[course?.name] ?? [];

/** true si el nodo, o cualquiera de sus ancestros hasta `stop`, coincide con alguna subcadena de `list`. */
export function isSceneryNode(node, list, stop = null) {
  for (let n = node; n && n !== stop; n = n.parent) {
    const name = n.name ?? '';
    if (name && list.some((s) => name.includes(s))) return true;
  }
  return false;
}

/**
 * Plano lejano de la cámara para el hoyo: `course.model.far` (m) si es mayor que el de siempre (`base`), si no `base`.
 * Los demás hoyos no cambian. Lo usan la cámara del juego (GolfGame) y la vista previa (coursePreview).
 */
export function modelFarOf(course, base) {
  const far = modelSpecOf(course)?.far;
  return far && far > base ? far : base;
}

/** envMapIntensity de los materiales `nofog_` (Standard/Physical): bajo para que el entorno no aclare la noche de los planetas. */
export const NOFOG_ENV_INTENSITY = 0.15;

/**
 * Banderas de un nodo por los prefijos de su nombre, que pueden ir encadenados (`nocast_anim_water_01`):
 * nocast_ (sin sombra propia), nofog_ (sus materiales no reciben niebla: planetas, sol, estrellas, naves lejanas; vale
 * también para sus descendientes, ver noFogInChain; además llevan envMapIntensity = NOFOG_ENV_INTENSITY), anim_ (lo anima el motor), lod1_ (detalle que no sale en
 * calidad Baja), vis_ (visual normal). Tras los
 * prefijos, el tipo:
 * water (agua que se desplaza; sin sombra), leaves (balanceo), wall (`wall_NN`: muro que se transparenta si tapa la bola),
 * spin (gira sobre su eje), crowd (público que salta) y los de movimiento de la estación espacial (ejes de Blender,
 * Z arriba; el exportador glTF los pasa a Y arriba, así que Z de Blender = Y local de three y +Y de Blender = -Z local):
 * - orbit (`anim_orbit*`): pivote que gira sobre su eje Z local de Blender por su origen, arrastrando a sus hijos.
 *   userData.orbit_speed (rad/s, 0,05 por defecto; negativa = al revés). Ver orbitAngle.
 * - fly (`anim_fly*`): avanza por su eje +Y local de Blender (el morro) a userData.fly_speed (m/s, 12) y al recorrer
 *   userData.fly_dist (m, 400) vuelve al punto de partida. userData.fly_offset (m, 0) adelanta su salida. Ver flyDistance.
 * - bob (`anim_bob*`): sube y baja userData.bob_amp (m, 0,3) con periodo userData.bob_period (s, 6); la fase
 *   sale de su posición, así dos naves seguidas no suben a la vez. Ver bobOffset.
 * Los userData salen de las propiedades personalizadas de Blender (export_extras=True). Con movimiento reducido
 * o calidad baja no se animan (como spin), y la vista previa estática los deja en su pose del glb.
 */
export function nodeFlags(name = '') {
  let rest = String(name).toLowerCase();
  const flags = { cast: true, anim: false, kind: null, fog: true };
  for (;;) {
    if (rest.startsWith('nocast_')) { flags.cast = false; rest = rest.slice(7); continue; }
    if (rest.startsWith('nofog_')) { flags.fog = false; rest = rest.slice(6); continue; }
    if (rest.startsWith('anim_')) { flags.anim = true; rest = rest.slice(5); continue; }
    if (rest.startsWith('lod1_')) { flags.lod = 1; rest = rest.slice(5); continue; }
    if (rest.startsWith('vis_')) { rest = rest.slice(4); continue; }
    break;
  }
  if (rest.startsWith('water')) { flags.kind = 'water'; flags.cast = false; }
  else if (rest.startsWith('leaves') || rest.startsWith('leaf')) flags.kind = 'leaves';
  // giro: el nodo `anim_spin*` gira sobre su eje local Z alrededor de su origen (el aro de luz)
  else if (rest.startsWith('spin')) flags.kind = 'spin';
  else if (rest.startsWith('crowd')) flags.kind = 'crowd';
  else if (rest.startsWith('orbit')) flags.kind = 'orbit';
  else if (rest.startsWith('fly')) flags.kind = 'fly';
  else if (rest.startsWith('bob')) flags.kind = 'bob';
  // muro: `wall_07` o `wall07` (uno por segmento); `wall_ao`, `wallcorner_*`... son otra cosa
  else if (/^wall_?\d/.test(rest) || rest === 'wall') flags.kind = 'wall';
  else if (rest.startsWith('floor') || rest.startsWith('sand')) flags.cast = false; // el suelo solo recibe
  return flags;
}

/** true si algún nombre de la cadena (el nodo y sus ancestros) lleva el prefijo `nofog_`: sin niebla por herencia. */
export function noFogInChain(names) {
  return (names ?? []).some((n) => !nodeFlags(n).fog);
}

/** Valores por defecto del movimiento de la estación espacial (ver nodeFlags). */
export const MOTION_DEFAULTS = Object.freeze({ orbit_speed: 0.05, fly_speed: 12, fly_dist: 400, fly_offset: 0, bob_amp: 0.3, bob_period: 6 });

/** Número finito de userData (o el de por defecto); con `positive`, solo si es > 0. */
export function motionParam(userData, key, positive = false) {
  const v = userData?.[key];
  return typeof v === 'number' && Number.isFinite(v) && (!positive || v > 0) ? v : MOTION_DEFAULTS[key];
}

/** Ángulo (rad) de un pivote `anim_orbit*` en el tiempo t. */
export function orbitAngle(t, speed = MOTION_DEFAULTS.orbit_speed) {
  return t * speed;
}

/** Metros recorridos por una nave `anim_fly*` en el tiempo t: de 0 a dist, y vuelve a 0 (salto en seco, fuera de la vista). */
export function flyDistance(t, speed = MOTION_DEFAULTS.fly_speed, dist = MOTION_DEFAULTS.fly_dist, offset = 0) {
  const d = t * speed + offset;
  return ((d % dist) + dist) % dist;
}

/** Desplazamiento vertical (m) de un `anim_bob*` en el tiempo t: amp·sin(2π·t/periodo + fase). */
export function bobOffset(t, amp = MOTION_DEFAULTS.bob_amp, period = MOTION_DEFAULTS.bob_period, phase = 0) {
  return amp * Math.sin((t * 2 * Math.PI) / period + phase);
}

/** Ritmo del público: amplitud del salto (m) y saltos por segundo. La hinchada del vertex shader usa estos mismos valores. */
export const CROWD_HOP = Object.freeze({ amp: 0.12, rate: 2.2, wave: 0.8 });

/**
 * Ánimo del público en el tiempo t, de 0 (quieto) a 1: lo que mueve el salto (crowdHop) y sube los brazos de la
 * hinchada instanciada (assets/hinchada.js, que repite esta misma fórmula en GLSL).
 * Saltan a ráfagas (seno al cuadrado, solo la parte positiva) y una onda lenta con la fase hace que las secciones
 * se turnen (ola mexicana). Determinista, sin azar.
 */
export function crowdCheer(t, phase, rate = CROWD_HOP.rate) {
  const hop = Math.sin(t * rate * 2 * Math.PI + phase);
  const burst = hop > 0 ? hop * hop : 0;
  const wave = 0.5 + 0.5 * Math.sin(t * CROWD_HOP.wave - phase); // la ola recorre la grada
  return burst * (0.25 + 0.75 * wave * wave);
}

/** Salto del público (`anim_crowd*` o la hinchada): desplazamiento vertical (m, de 0 a amp) en el tiempo t. */
export function crowdHop(t, phase, amp = CROWD_HOP.amp, rate = CROWD_HOP.rate) {
  return amp * crowdCheer(t, phase, rate);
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
