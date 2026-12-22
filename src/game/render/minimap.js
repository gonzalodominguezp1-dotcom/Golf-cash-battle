import * as THREE from 'three';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { decksOf } from './courseModelRules.js';

// Minimapa (course.minimap). Solo visual: lee la partida, no toca la física.
//
// - EL FONDO: una foto cenital de la escena de verdad (cámara ortográfica, norte = -z arriba), hecha una sola vez al
//   empezar y otra si el modelo del hoyo llega tarde. Se lee de la GPU a un canvas 2D: después no cuesta nada.
// - LO QUE SE MUEVE: bolas y dirección de tiro, en ese canvas 2D, como mucho 25 veces por segundo y solo si algo cambia.

const BAKE_PX = 512;
const FRAME_MS = 40;
/** Aire alrededor del contorno (m): la roca y las orillas de las islas sobresalen de la zona de juego. */
const PAD = 1.8;

const TEE = '#38a8ff', CUP = '#ff3b3b', ROUTE = '#ffffff', DECK = '#ffe08a', BROKEN = '#ff9d4d', ME = '#00f076';

// ---------- cuentas (sin DOM ni WebGL) ----------

/** Encuadre cuadrado del mapa: { cx, cz, half } en m. bounds: courseBounds(course); los puentes también entran. */
export function mapFrame(course, bounds, pad = PAD) {
  let { minX, maxX, minZ, maxZ } = bounds;
  for (const d of decksOf(course)) {
    for (const [x, z] of [d.a, d.b]) {
      minX = Math.min(minX, x - d.w / 2);
      maxX = Math.max(maxX, x + d.w / 2);
      minZ = Math.min(minZ, z - d.w / 2);
      maxZ = Math.max(maxZ, z + d.w / 2);
    }
  }
  return { cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, half: Math.max(maxX - minX, maxZ - minZ) / 2 + pad };
}

/** Punto del mundo (x, z) → píxel [px, py] de un mapa de `size` px de lado (norte, -z, arriba). */
export function worldToMap(frame, x, z, size) {
  const k = size / (2 * frame.half);
  return [(x - frame.cx + frame.half) * k, (z - frame.cz + frame.half) * k];
}

/** Ruta recomendada: salida, puntos de paso y hoyo. */
export function routeOf(course) {
  return [course.tee, ...(course.waypoints ?? []), ...(course.noCup ? [] : [course.cup])];
}

/** Flechas a lo largo de la ruta cada `gap` m (la primera, a medio hueco): [{ x, z, yaw }], con yaw 0 = norte. */
export function routeArrows(points, gap) {
  const out = [];
  let next = gap / 2, done = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i], len = Math.hypot(bx - ax, bz - az);
    for (; next <= done + len && len > 0; next += gap) {
      const t = (next - done) / len;
      out.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, yaw: Math.atan2(bx - ax, az - bz) });
    }
    done += len;
  }
  return out;
}

/** Capas de alrededor: el mar de nubes y, si el modelo no llega, las colinas y el decorado de siempre (taparían el vacío). */
const AROUND = new Set(['cloudsea', 'terrain', 'decor', 'backdrop']);

/** true si el nodo no debe salir en la foto: alrededores, cielo, copas de los árboles, islas lejanas, partículas y letreros. */
export function hiddenInMap(o) {
  if (o.isPoints || o.isSprite || AROUND.has(o.userData?.gcbLayer)) return true;
  if (/^flora-tree-|_lejos$|far_trees/i.test(o.name ?? '')) return true;
  // la bóveda del cielo: una malla con sombreador propio que se ve por dentro
  return !!o.isMesh && !!o.material?.isShaderMaterial && o.material.side === THREE.BackSide;
}

/** Píxeles de la GPU (abajo primero, color multiplicado por el alfa) → los de un ImageData. */
export function toImagePixels(src, size, out = new Uint8ClampedArray(src.length)) {
  for (let y = 0; y < size; y++) {
    let i = (size - 1 - y) * size * 4, o = y * size * 4;
    for (let x = 0; x < size; x++, i += 4, o += 4) {
      const a = src[i + 3], k = a ? 255 / a : 0;
      out[o] = src[i] * k;
      out[o + 1] = src[i + 1] * k;
      out[o + 2] = src[i + 2] * k;
      out[o + 3] = a;
    }
  }
  return out;
}

// ---------- foto cenital ----------

/** Dibuja la escena desde arriba en un render target de 8 bits (sRGB). Deja escena y renderer como estaban. */
function shoot(game, frame, extra) {
  const { renderer, scene } = game;
  const top = (game.bounds.maxY ?? 0) + 40;
  const { half } = frame;
  const camera = new THREE.OrthographicCamera(-half, half, half, -half, 1, top + 25);
  camera.position.set(frame.cx, top, frame.cz);
  camera.up.set(0, 0, -1);
  camera.lookAt(frame.cx, 0, frame.cz);

  // mismas condiciones de color que el dibujo del juego: así se reutilizan sus sombreadores y no hay tirón. Con
  // resplandor se dibuja lineal y OutputPass convierte; sin él, three convierte ya en cada material (isXRRenderTarget)
  const post = !!game.usePost;
  const target = new THREE.WebGLRenderTarget(BAKE_PX, BAKE_PX, {
    type: post ? THREE.HalfFloatType : THREE.UnsignedByteType, colorSpace: post ? THREE.NoColorSpace : THREE.SRGBColorSpace, samples: 4,
  });
  if (!post) {
    target.isXRRenderTarget = true;
    target.texture.internalFormat = 'RGBA8'; // el color ya va en sRGB; con antialias, los dos búferes con el mismo formato
  }

  const sm = renderer.shadowMap, { fog } = scene, sun = game.env?.sun;
  const was = {
    target: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(),
    autoClear: renderer.autoClear, auto: sm.autoUpdate, needs: sm.needsUpdate, background: scene.background,
    fog: fog && { near: fog.near, far: fog.far, density: fog.density }, shadow: sun?.shadow?.intensity,
  };
  const hidden = [];
  const hide = (o) => { if (o?.visible) { o.visible = false; hidden.push(o); } };
  let final = target, out = null;
  try {
    extra.forEach(hide);
    scene.traverse((o) => { if (hiddenInMap(o)) hide(o); });
    // niebla lejísimos en vez de quitarla: sin ella three tendría que compilar otros sombreadores
    if (fog?.isFogExp2) fog.density = 0;
    else if (fog) { fog.near = 1e6; fog.far = 2e6; }
    if (was.shadow != null) sun.shadow.intensity = 0; // el mapa de sombras solo cubre la zona de la bola
    scene.background = null;
    sm.autoUpdate = false;
    sm.needsUpdate = false;
    renderer.autoClear = true;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    if (post) {
      final = new THREE.WebGLRenderTarget(BAKE_PX, BAKE_PX, { depthBuffer: false });
      out = new OutputPass();
      out.render(renderer, final, target);
    }
  } finally {
    for (const o of hidden) o.visible = true;
    if (fog?.isFogExp2) fog.density = was.fog.density;
    else if (fog) { fog.near = was.fog.near; fog.far = was.fog.far; }
    if (was.shadow != null) sun.shadow.intensity = was.shadow;
    scene.background = was.background;
    sm.autoUpdate = was.auto;
    sm.needsUpdate = was.needs;
    renderer.autoClear = was.autoClear;
    renderer.setClearColor(was.color, was.alpha);
    renderer.setRenderTarget(was.target); // three repone con él su viewport
    out?.dispose();
    if (final !== target) target.dispose();
  }
  return final;
}

// ---------- marcas ----------

const canvasOf = (size) => Object.assign(document.createElement('canvas'), { width: size, height: size });

function stroke(ctx, pts, color, width, dash = []) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.setLineDash([]);
}

function dot(ctx, x, y, r, fill, edge, width) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = width;
  ctx.strokeStyle = edge;
  ctx.stroke();
}

/** Lo que no se mueve: foto, puentes, ruta, salida (portal azul) y hoyo (bandera roja). u: tamaño de las marcas en px. */
function paintStatic(ctx, size, u, { frame, course, image }) {
  const at = ([x, z]) => worldToMap(frame, x, z, size);
  const px = size / (2 * frame.half);
  ctx.clearRect(0, 0, size, size);
  ctx.lineJoin = ctx.lineCap = 'round';
  if (image) ctx.drawImage(image, 0, 0, size, size);
  for (const d of decksOf(course)) {
    // los dos cantos del tablero; discontinuos si no lleva barandilla
    const dx = d.b[0] - d.a[0], dz = d.b[1] - d.a[1], k = d.w / 2 / Math.hypot(dx, dz);
    for (const s of [-k, k]) {
      const edge = [[d.a[0] - dz * s, d.a[1] + dx * s], [d.b[0] - dz * s, d.b[1] + dx * s]].map(at);
      stroke(ctx, edge, 'rgba(20, 14, 6, 0.6)', u * 0.5);
      stroke(ctx, edge, d.rail === false ? BROKEN : DECK, u * 0.28, d.rail === false ? [u * 0.5, u * 0.6] : []);
    }
  }
  const route = routeOf(course);
  const line = route.map(at);
  stroke(ctx, line, 'rgba(8, 14, 24, 0.45)', u * 0.42, [u * 0.9, u * 0.9]);
  stroke(ctx, line, ROUTE, u * 0.22, [u * 0.9, u * 0.9]);
  for (const a of routeArrows(route, (u * 6.5) / px)) {
    ctx.save();
    ctx.translate(...at([a.x, a.z]));
    ctx.rotate(a.yaw);
    ctx.beginPath();
    ctx.moveTo(0, -u * 0.8);
    ctx.lineTo(u * 0.62, u * 0.5);
    ctx.lineTo(-u * 0.62, u * 0.5);
    ctx.closePath();
    ctx.lineWidth = u * 0.3;
    ctx.strokeStyle = 'rgba(8, 14, 24, 0.7)';
    ctx.stroke();
    ctx.fillStyle = ROUTE;
    ctx.fill();
    ctx.restore();
  }
  const [tx, ty] = at(course.tee);
  dot(ctx, tx, ty, u * 1.9, 'rgba(56, 168, 255, 0.4)', '#ffffff', u * 0.55);
  dot(ctx, tx, ty, u * 1.9, 'rgba(0, 0, 0, 0)', TEE, u * 0.32);
  if (course.noCup) return;
  const [cx, cy] = at(course.cup), h = u * 3;
  dot(ctx, cx, cy, u * 0.4, '#10151d', '#ffffff', u * 0.2);
  stroke(ctx, [[cx, cy], [cx, cy - h]], '#10151d', u * 0.62);
  stroke(ctx, [[cx, cy], [cx, cy - h]], '#ffffff', u * 0.3);
  ctx.beginPath();
  ctx.moveTo(cx, cy - h);
  ctx.lineTo(cx + u * 2, cy - h + u * 0.75);
  ctx.lineTo(cx, cy - h + u * 1.5);
  ctx.closePath();
  ctx.lineWidth = u * 0.3;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.fillStyle = CUP;
  ctx.fill();
}

/**
 * Minimapa sobre `root` (el botón `.minimap` del HUD, con un canvas dentro). GolfGame llama a update() en cada
 * fotograma, con la escena ya dibujada. Tocarlo lo amplía o lo encoge.
 */
export function createMinimap(root) {
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const layer = canvasOf(1); // foto y marcas fijas, ya compuestas al tamaño de pantalla
  let view = null, model = null; // de qué escena es la foto
  let map = null; // { frame, course, image }
  let layerDirty = true, last = '', nextAt = 0, big = false, off = null, disposed = false;

  const label = () => {
    root.classList.toggle('big', big);
    root.setAttribute('aria-expanded', String(big));
    root.setAttribute('aria-label', big ? 'Minimapa ampliado: toca para reducirlo' : 'Minimapa: toca para ampliarlo');
  };
  const onClick = () => {
    big = !big;
    label();
    resize();
  };
  const onDown = (e) => e.preventDefault(); // sin foco: Espacio sigue siendo «ver mapa»
  const resize = () => {
    const size = Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2));
    if (!size || size === canvas.width) return;
    canvas.width = canvas.height = layer.width = layer.height = size;
    layerDirty = true;
    last = '';
    nextAt = 0;
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  root.addEventListener('click', onClick);
  root.addEventListener('mousedown', onDown);
  label();

  const bake = (game, extra) => {
    const { course, courseView, renderer } = game;
    if (view !== courseView) map = { frame: mapFrame(course, game.bounds), course, image: null }; // hoyo nuevo: fuera la foto vieja
    view = courseView;
    model = courseView.model;
    layerDirty = true;
    const mine = map, shot = model;
    let rt;
    try {
      rt = shoot(game, mine.frame, extra);
    } catch (err) {
      console.warn('minimapa: no se ha podido dibujar el fondo.', err?.message ?? err);
      return;
    }
    // lectura asíncrona: no para la GPU a mitad de la intro
    renderer.readRenderTargetPixelsAsync(rt, 0, 0, BAKE_PX, BAKE_PX, new Uint8Array(BAKE_PX * BAKE_PX * 4))
      .then((px) => {
        if (disposed || map !== mine || model !== shot) return; // ya hay otro hoyo u otra foto en camino
        const image = canvasOf(BAKE_PX);
        image.getContext('2d').putImageData(new ImageData(toImagePixels(px, BAKE_PX), BAKE_PX, BAKE_PX), 0, 0);
        mine.image = image;
        layerDirty = true;
      })
      .catch((err) => console.warn('minimapa: no se ha podido leer el fondo.', err?.message ?? err))
      .finally(() => rt.dispose());
  };

  const paint = (game) => {
    const size = canvas.width, rivals = [];
    const at = (x, z) => worldToMap(map.frame, x, z, size);
    const me = game.sunk ? null : at(game.ballRoot.position.x, game.ballRoot.position.z);
    for (const b of game.bots ?? []) if (b.mesh?.visible) rivals.push({ p: at(b.mesh.position.x, b.mesh.position.z), color: b.player.color, name: b.player.name });
    const key = `${me?.map((v) => v.toFixed(1))}|${game.yaw.toFixed(2)}|${rivals.map((r) => r.p.map((v) => v.toFixed(1)))}`;
    if (!layerDirty && key === last) return;
    last = key;
    // marcas legibles en pequeño y sin tapar el campo en grande
    const css = size / Math.min(window.devicePixelRatio || 1, 2), u = (size / css) * Math.min(7, 3 + css / 110);
    if (layerDirty) {
      paintStatic(layer.getContext('2d'), size, u, map);
      layerDirty = false;
    }
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(layer, 0, 0);
    for (const r of rivals) {
      dot(ctx, ...r.p, u * 0.85, r.color, '#10151d', u * 0.3);
      if (!big) continue;
      ctx.font = `700 ${u * 1.7}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = u * 0.5;
      ctx.strokeStyle = 'rgba(8, 14, 24, 0.85)';
      ctx.strokeText(r.name, r.p[0], r.p[1] - u * 1.5);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(r.name, r.p[0], r.p[1] - u * 1.5);
    }
    if (!me) return;
    // flecha de tiro: sale de la bola hacia donde apuntas (yaw 0 = norte)
    ctx.save();
    ctx.translate(...me);
    ctx.rotate(game.yaw);
    stroke(ctx, [[0, 0], [0, -u * 3.6]], '#10151d', u * 0.95);
    stroke(ctx, [[0, 0], [0, -u * 3.6]], ME, u * 0.5);
    ctx.beginPath();
    ctx.moveTo(0, -u * 5);
    ctx.lineTo(u * 1.05, -u * 3.2);
    ctx.lineTo(-u * 1.05, -u * 3.2);
    ctx.closePath();
    ctx.lineWidth = u * 0.4;
    ctx.strokeStyle = '#10151d';
    ctx.stroke();
    ctx.fillStyle = ME;
    ctx.fill();
    ctx.restore();
    dot(ctx, ...me, u * 1.05, '#ffffff', '#10151d', u * 0.75);
    dot(ctx, ...me, u * 1.05, '#ffffff', ME, u * 0.42);
  };

  return {
    /** hide: lo que hay en la escena que no es del hoyo (bolas, efectos, ayudas de apuntado); se pide solo al hacer la foto. */
    update(game, hide) {
      if (disposed) return;
      if ((game.courseView !== view || game.courseView.model !== model) && !game.renderer.getContext().isContextLost()) bake(game, hide());
      // en la intro y la vista general la pantalla ya es el mapa (y sus letreros van en este sitio)
      const hidden = game.intro < 1 || !!game.cine || !!game.overview;
      if (hidden !== off) {
        off = hidden;
        root.classList.toggle('off', off);
      }
      const now = performance.now();
      if (off || !map || !canvas.width || now < nextAt) return;
      nextAt = now + FRAME_MS;
      paint(game);
    },
    dispose() {
      disposed = true;
      observer.disconnect();
      root.removeEventListener('click', onClick);
      root.removeEventListener('mousedown', onDown);
      view = model = map = null;
    },
  };
}
