import * as THREE from 'three';
import { drawScarab } from './emblemaEscarabajo.js';

// Bloque trampa de La Tumba del Faraón (theme.decor.obstacles.kind = 'scarab'): un sillar de arenisca cerrado por los seis
// lados, con la planta exacta de la física y el escarabajo alado tallado en cada cara. La talla es textura y relieve
// (bumpMap): la forma que se ve es la que choca. Una malla y un material por bloque; la textura es una para los tres.

export const BLOQUE_TOP = 0.92;
const CH = 0.035; // chaflán de las aristas de arriba
const SIZE = 1024;
// zonas de la textura [u0, v0, u1, v1] (v hacia arriba): cara larga con alas, cara corta y tapa con el escarabajo solo
const LONG = [0, 0.5, 1, 1], SHORT = [0, 0, 0.5, 0.5], LID = [0.5, 0, 1, 0.5];

let shared = null;
const rnd = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7 + 4.7) * 43758.5453; return v - Math.floor(v); };

/** Color y relieve de la talla (o null sin `document`, en node). */
function carvedMaps(style) {
  if (shared || typeof document === 'undefined') return shared;
  const make = () => Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
  const colorC = make(), bumpC = make(), c = colorC.getContext('2d'), h = bumpC.getContext('2d');
  if (!c || !h) return null;
  const hex = (v, k = 1) => new THREE.Color(v).multiplyScalar(k).getStyle();
  c.fillStyle = hex(style.body); c.fillRect(0, 0, SIZE, SIZE);
  h.fillStyle = '#b0b0b0'; h.fillRect(0, 0, SIZE, SIZE);
  // piedra: manchas, vetas de arena y picaduras
  for (let i = 0; i < 900; i++) {
    const x = rnd(i, 1) * SIZE, y = rnd(i, 2) * SIZE, r = 6 + 46 * rnd(i, 3) ** 2, light = rnd(i, 4) > 0.5;
    c.globalAlpha = 0.05; c.fillStyle = light ? hex(style.trim, 1.25) : hex(style.wood, 1.2);
    c.beginPath(); c.ellipse(x, y, r * 2.2, r * 0.8, 0.15, 0, 7); c.fill();
    h.globalAlpha = 0.05; h.fillStyle = light ? '#fff' : '#333';
    h.beginPath(); h.ellipse(x, y, r * 2.2, r * 0.8, 0.15, 0, 7); h.fill();
  }
  for (let i = 0; i < 1500; i++) {
    const x = rnd(i, 5) * SIZE, y = rnd(i, 6) * SIZE, r = 0.8 + 1.8 * rnd(i, 7);
    for (const [k, col] of [[c, hex(style.wood)], [h, '#404040']]) { k.globalAlpha = 0.35; k.fillStyle = col; k.fillRect(x, y, r * 1.6, r); }
  }
  c.globalAlpha = h.globalAlpha = 1;
  // recuadro y talla de cada cara: surco oscuro, con el canto de abajo iluminado. `sx` deshace el estirado de la cara
  const carve = ([u0, v0, u1, v1], ratio, wings) => {
    const x0 = u0 * SIZE, y0 = (1 - v1) * SIZE, w = (u1 - u0) * SIZE, d = (v1 - v0) * SIZE;
    const s = d * (wings ? 0.3 : 0.31), sx = w / d / ratio;
    const pass = (k, dx, dy, color, lw, sunken) => {
      k.save();
      k.strokeStyle = color; k.lineWidth = lw * s; k.lineCap = k.lineJoin = 'round';
      const m = d * 0.055;
      k.save(); k.translate(x0 + w / 2 + dx, y0 + d / 2 + dy); k.scale(sx, 1); k.strokeRect(-w / sx / 2 + m, -d / 2 + m, w / sx - 2 * m, d - 2 * m); k.restore();
      k.translate(x0 + w / 2 + dx, y0 + d * (wings ? 0.56 : 0.51) + dy);
      k.scale(sx * s, s);
      k.lineWidth = lw;
      drawScarab(k, (kind) => {
        if (sunken && kind !== 'raya' && kind !== 'pata') { k.fillStyle = sunken(kind); k.fill(); }
        k.stroke();
      }, { wings, sun: wings });
      k.restore();
    };
    pass(c, 2.5, 3.5, hex(style.trim, 1.35), 0.085);
    pass(c, 0, 0, hex(style.wood, 0.85), 0.075, (kind) => hex(kind === 'cuerpo' || kind === 'peto' ? style.trim : style.body, 0.94));
    h.filter = 'blur(2px)';
    pass(h, 0, 0, '#1c1c1c', 0.1, (kind) => (kind === 'cuerpo' || kind === 'peto' ? '#e8e8e8' : '#c4c4c4'));
    h.filter = 'none';
  };
  carve(LONG, 2.6 / BLOQUE_TOP, true);
  carve(SHORT, 0.8 / BLOQUE_TOP, false);
  carve(LID, 1, false);
  // cantos gastados: más claros en las aristas de cada cara
  for (const [u0, v0, u1, v1] of [LONG, SHORT, LID]) {
    c.strokeStyle = hex(style.trim, 1.3); c.globalAlpha = 0.6; c.lineWidth = 9;
    c.strokeRect(u0 * SIZE, (1 - v1) * SIZE, (u1 - u0) * SIZE, (v1 - v0) * SIZE);
  }
  const map = new THREE.CanvasTexture(colorC), bumpMap = new THREE.CanvasTexture(bumpC);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, bumpMap]) { t.anisotropy = 8; t.userData.gcbShared = true; }
  return (shared = { map, bumpMap });
}

/** Bloque con la base en el origen, planta w x d. */
export function makeBloque({ w, d, style }) {
  const x = w / 2, z = d / 2, y = BLOQUE_TOP - CH, pos = [], nor = [], uv = [];
  const quad = (p, uvs) => {
    const a = new THREE.Vector3(...p[0]), n = new THREE.Vector3().subVectors(new THREE.Vector3(...p[1]), a).cross(new THREE.Vector3().subVectors(new THREE.Vector3(...p[2]), a)).normalize();
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...p[k]); nor.push(n.x, n.y, n.z); uv.push(...uvs[k]); }
  };
  const low = [[-x, 0, z], [x, 0, z], [x, 0, -z], [-x, 0, -z]], mid = low.map(([a, , c]) => [a, y, c]);
  const up = [[-x + CH, BLOQUE_TOP, z - CH], [x - CH, BLOQUE_TOP, z - CH], [x - CH, BLOQUE_TOP, -z + CH], [-x + CH, BLOQUE_TOP, -z + CH]];
  const long = Math.max(w, d);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, [u0, v0, u1, v1] = (i % 2 ? d : w) === long && w !== d ? LONG : SHORT, vm = v0 + (v1 - v0) * (y / BLOQUE_TOP);
    quad([low[i], low[j], mid[j], mid[i]], [[u0, v0], [u1, v0], [u1, vm], [u0, vm]]);
    quad([mid[i], mid[j], up[j], up[i]], [[u0, vm], [u1, vm], [u1, v1], [u0, v1]]);
  }
  // tapa: el escarabajo una vez en el centro (cuadrado) y piedra lisa a los lados
  const [u0, v0, u1, v1] = LID, side = Math.min(w, d) / 2 - CH, alongX = w >= d, end = long / 2 - CH;
  const at = (a, b) => (alongX ? [a, BLOQUE_TOP, b] : [b, BLOQUE_TOP, -a]);
  quad([at(-side, side), at(side, side), at(side, -side), at(-side, -side)], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  const e = 0.012; // franja de piedra lisa junto al borde de la textura, dentro del recuadro
  if (end - side > 1e-3) for (const [a, b] of [[-end, -side], [side, end]]) quad([at(a, side), at(b, side), at(b, -side), at(a, -side)], [[u0 + e, v0 + 0.004], [u1 - e, v0 + 0.004], [u1 - e, v0 + 0.02], [u0 + e, v0 + 0.02]]);
  quad([low[3], low[2], low[1], low[0]], [[u0, v0], [u0 + e, v0], [u0 + e, v0 + e], [u0, v0 + e]]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const maps = carvedMaps(style);
  const mat = new THREE.MeshStandardMaterial({ color: maps ? 0xffffff : style.body, ...(maps ?? {}), bumpScale: 3, roughness: 0.9, transparent: true });
  const mesh = new THREE.Mesh(geo, mat), group = new THREE.Group();
  mesh.name = 'obstacle-mover';
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  group.userData.mats = [mat];
  return group;
}
