import * as THREE from 'three';
import { BLADE_HALF, windmillBlocks } from '../../physics.js';
import { strikeClock } from './kraken.js';

// La entrada de La Gran Operación (theme.decor.mill.kind = 'asterisk'): un «molino» de courses.js con otro cuerpo.
// Un asterisco de piel oscura con ocho pliegues que se abre y se cierra, en la ventana de un paño quirúrgico. Dibujo
// animado: detrás solo hay negro y alrededor solo hay tela.
//
// - Está cerrado justo cuando windmillBlocks (physics.js) cierra el paso, ni un fotograma más ni menos.
// - AL ENTRAR: la bola cruza, todo queda en negro y se aclara poco a poco. Solo se quita de en medio mientras tapa la bola
//   (la cámara detrás del paño y la bola delante).
// - DESDE DENTRO tiene su otra cara: mucosa rosada con los mismos pliegues, que se abre y se cierra a la vez, en su aro de carne.
// - 5 llamadas de dibujo por fuera (piel, restos, paño, ribete y fondo) y 5 por dentro (y el velo, solo mientras se aclara).

export const ASTERISK = { y: 0.75, open: 1.03, shut: 0.015, outer: 1.5, folds: 8, rise: 0.55, fall: 0.5 };
export const VEIL = { dark: 0.12, hold: 0.22, clear: 1.3 };
export const ASTERISK_CALLS = 5;
const TAU = Math.PI * 2;
const GRID = { low: [64, 9], medium: [96, 13], high: [144, 18] };
const clamp = (v) => Math.min(1, Math.max(0, v));
const mix = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
// restos pegados a los pliegues: [ángulo, v (0 el borde de dentro, 1 el de fuera), tamaño]
const STAINS = [[0.45, 0.3, 0.075], [1.25, 0.5, 0.05], [1.95, 0.22, 0.085], [2.6, 0.62, 0.045], [2.95, 0.34, 0.07], [5.1, 0.3, 0.06], [5.85, 0.55, 0.05], [6.1, 0.2, 0.08], [0.85, 0.7, 0.035]];

/** Cuánto está abierto en el instante t: 0 (cerrado) si y solo si la física cierra el paso; 1, abierto del todo. */
export function asteriskOpen(wm, t) {
  if (windmillBlocks(wm, t)) return 0;
  const { shut, open } = strikeClock(wm, t);
  const next = open > 0 ? open + (BLADE_HALF * 2) / wm.speed - TAU / wm.blades / wm.speed : shut; // hasta el próximo cierre (negativo)
  const up = open > 0 ? smooth(0, ASTERISK.rise, open) : 1;
  return Math.max(1e-3, Math.min(up, smooth(0, ASTERISK.fall, -next)));
}

/** Punto de la piel: ángulo a, v de 0 (borde de dentro) a 1 (el del paño), con la abertura o. Se escribe en out. */
export function skinPoint(a, v, o, out) {
  const crease = Math.abs(Math.cos((a * ASTERISK.folds) / 2)) ** 7; // 1 en el fondo de cada pliegue
  const r0 = mix(ASTERISK.shut, ASTERISK.open, o) * (1 + 0.14 * Math.sin(Math.PI * o) * (crease * 2 - 1));
  const r = r0 + (ASTERISK.outer - r0) * v;
  const fade = 1 - smooth(0.55, 0.95, v), tight = 1 - 0.7 * o;
  const lip = 0.24 * Math.exp(-(((v - 0.28) / 0.24) ** 2)) * (1 - 0.35 * o);
  const wrinkle = 0.012 * Math.cos(a * 24) * fade * tight;
  const inward = 0.34 * (1 - smooth(0, 0.2, v)); // el borde se mete hacia dentro: tiene grueso
  return out.set(Math.cos(a) * r, Math.sin(a) * r, lip + wrinkle - crease * 0.17 * fade * tight - inward);
}

function polarGrid(n, m) {
  const g = new THREE.BufferGeometry(), idx = [];
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    const k = (i + 1) % n, a = j * n + i, b = j * n + k, c = a + n, d = b + n;
    idx.push(a, c, d, a, d, b);
  }
  g.setIndex(idx);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * (m + 1) * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * (m + 1) * 3), 3));
  return g;
}

function paintSkin(geo, n, m, style) {
  const skin = new THREE.Color(style.skin), dark = new THREE.Color(style.dark), deep = new THREE.Color(style.deep), stain = new THREE.Color(style.stain), c = new THREE.Color();
  for (let j = 0; j <= m; j++) for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, v = j / m, crease = Math.abs(Math.cos((a * ASTERISK.folds) / 2)) ** 5;
    c.copy(deep).lerp(dark, smooth(0.02, 0.22, v)).lerp(skin, smooth(0.3, 0.95, v)).lerp(deep, crease * 0.6 * (1 - smooth(0.6, 0.95, v)));
    // manchas: alargadas hacia fuera, alrededor de cada resto
    let s = 0;
    for (const [sa, sv, size] of STAINS) {
      const d = Math.abs(((a - sa + Math.PI * 3) % TAU) - Math.PI);
      s = Math.max(s, Math.exp(-((d / (size * 2.6)) ** 2) - ((v - sv - 0.05) / (size * 2.8)) ** 2));
    }
    c.lerp(stain, s * 0.8);
    geo.attributes.color.setXYZ(j * n + i, c.r, c.g, c.b);
  }
}

/** ¿Tapa el paño (o el asterisco) la bola? Solo si la cámara y la bola están a los dos lados y la línea entre ellas lo atraviesa. */
export function asteriskHides(gateZ, y, ball, cam) {
  if (!ball || !cam || cam.z < gateZ === ball.z < gateZ) return false;
  const k = (cam.z - gateZ) / (cam.z - ball.z), h = cam.y + ((ball.y ?? y - ASTERISK.y) - cam.y) * k;
  return h < y + CLOTH.top + 0.3;
}

// el paño: del círculo de la ventana a un rectángulo de esquinas caídas, con pliegues que crecen hacia fuera
const CLOTH = { side: 10, top: 3.2, bottom: -1.7 };
export function clothPoint(a, v, out) {
  const x = Math.cos(a), y = Math.sin(a), R = ASTERISK.outer - 0.06;
  const k = Math.min(CLOTH.side / Math.max(1e-6, Math.abs(x)), (y > 0 ? CLOTH.top : -CLOTH.bottom) / Math.max(1e-6, Math.abs(y)));
  const w = v ** 1.5, px = mix(x * R, x * k, w);
  let py = mix(y * R, y * k, w);
  if (py > 0) py *= 1 - 0.98 * (px / CLOTH.side) ** 2; // a los lados cae hasta la sábana: no queda un canto en el aire
  const soft = smooth(0.05, 0.4, v);
  // pliegues que caen: anchos, y cada vez más abiertos hacia los lados (la malla no da para más finos)
  return out.set(px, py, 0.05 + soft * (0.15 * Math.sin(px * 2.2 + py * 0.35) + 0.05 * Math.sin(px * 3.7 - py * 0.6 + 1)) - 0.12 * soft);
}

/** Mismas opciones que makeStrikeTentacle, más style (theme.decor.mill). onHit({ x, z, side }) al cerrarse. */
export function makeAsterisk(wm, { level = 'high', lift = 0, still = false, style, onHit = null } = {}) {
  const [n, m] = GRID[level] ?? GRID.high, group = new THREE.Group(), front = new THREE.Group(), p = new THREE.Vector3(), q = new THREE.Vector3();
  group.name = 'asterisco';
  group.position.set(wm.x, lift + ASTERISK.y, wm.gateZ);
  front.name = 'asterisco-fuera';

  const skinGeo = polarGrid(n, m);
  paintSkin(skinGeo, n, m, style);
  const skinMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, side: THREE.DoubleSide });
  const skin = new THREE.Mesh(skinGeo, skinMat);
  skin.name = 'asterisco-piel';
  skin.receiveShadow = true;

  const lumpGeo = new THREE.IcosahedronGeometry(1, level === 'low' ? 0 : 1), lumpMat = new THREE.MeshStandardMaterial({ color: style.stain, roughness: 0.42 });
  const lumps = new THREE.InstancedMesh(lumpGeo, lumpMat, STAINS.length);
  lumps.name = 'asterisco-restos';
  lumps.frustumCulled = false;

  const cn = Math.max(48, n / 2) * 2, cm = { low: 14, medium: 28 }[level] ?? 44, clothGeo = polarGrid(cn, cm);
  const ca = new THREE.Color(style.cloth), cb = new THREE.Color(style.clothDark), cc = new THREE.Color();
  for (let j = 0; j <= cm; j++) for (let i = 0; i < cn; i++) {
    clothPoint((i / cn) * TAU, j / cm, p);
    clothGeo.attributes.position.setXYZ(j * cn + i, p.x, p.y, p.z);
    cc.copy(cb).lerp(ca, clamp(0.55 + p.z * 3));
    clothGeo.attributes.color.setXYZ(j * cn + i, cc.r, cc.g, cc.b);
  }
  clothGeo.computeVertexNormals();
  const clothMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide, transparent: true, emissive: style.cloth, emissiveIntensity: 0.3 }); // por dentro no le da la luz
  const cloth = new THREE.Mesh(clothGeo, clothMat);
  cloth.name = 'asterisco-pano';
  cloth.receiveShadow = true;
  const hem = new THREE.Mesh(new THREE.TorusGeometry(ASTERISK.outer - 0.02, 0.055, 8, level === 'low' ? 36 : 64), new THREE.MeshStandardMaterial({ color: style.hem, roughness: 0.85 }));
  hem.position.z = 0.07;

  // el fondo: un pozo negro sin luz ni niebla
  const backMat = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false, side: THREE.DoubleSide });
  const back = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.3, 0.85, 32, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.5), backMat);
  const cap = new THREE.CircleGeometry(1.42, 32).translate(0, 0, -0.9);
  const lid = new THREE.Mesh(cap, backMat);
  back.add(lid);
  back.name = 'asterisco-fondo';
  front.add(skin, lumps, cloth, hem, back);

  // la otra cara, la que se ve desde dentro del cuerpo: la misma piel (y su mismo movimiento) dada la vuelta y en mucosa rosada
  const inner = new THREE.Group();
  inner.name = 'asterisco-dentro';
  const innerSkin = new THREE.Mesh(skinGeo, new THREE.MeshStandardMaterial({ color: style.inner ?? 0xd9606a, roughness: 0.3, side: THREE.DoubleSide }));
  innerSkin.name = 'asterisco-mucosa';
  innerSkin.rotation.y = Math.PI;
  innerSkin.position.z = -0.12;
  innerSkin.receiveShadow = true;
  // el negro del paso, entre las dos caras
  const dark = new THREE.Mesh(new THREE.CircleGeometry(ASTERISK.outer - 0.08, 32).rotateY(Math.PI).translate(0, 0, 0.26), backMat);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(ASTERISK.outer + 0.06, 0.2, 12, level === 'low' ? 36 : 64), new THREE.MeshStandardMaterial({ color: style.collar ?? 0xb8434f, roughness: 0.35 }));
  collar.position.z = -0.16;
  // la pared del recto alrededor: carne que tapa el revés del paño
  const wall = new THREE.Mesh(new THREE.RingGeometry(ASTERISK.outer, 2.5, level === 'low' ? 36 : 64, 3).rotateY(Math.PI), new THREE.MeshStandardMaterial({ color: style.wall ?? 0xa83d49, roughness: 0.45 }));
  {
    const pos = wall.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i)), a = Math.atan2(pos.getY(i), pos.getX(i)), k = clamp((r - ASTERISK.outer) / (2.5 - ASTERISK.outer));
      pos.setZ(i, -0.18 - 0.16 * Math.sin(Math.PI * k) * (0.7 + 0.3 * Math.cos(a * 11)) - 0.14 * k * k);
    }
    wall.geometry.computeVertexNormals();
  }
  // un rulo de carne remata el borde: tapa el encuentro con la tela
  const roll = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.15, 10, level === 'low' ? 36 : 64).translate(0, 0, -0.3), collar.material);
  inner.add(innerSkin, dark, collar, wall, roll);

  // el velo: negro sobre toda la pantalla, se aclara al entrar
  const veilMat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, fog: false, uniforms: { uDark: { value: 0 } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }',
    fragmentShader: 'uniform float uDark; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, uDark); }',
  });
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), veilMat);
  veil.name = 'asterisco-velo';
  veil.frustumCulled = false;
  veil.renderOrder = 9999;
  veil.visible = false;
  group.add(front, inner, veil);
  group.traverse((o) => { o.raycast = () => {}; });

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  let shape = -1;
  function deform(o) {
    if (Math.abs(o - shape) < 1e-3 && !(o === 0 && shape !== 0)) return;
    shape = o;
    const pos = skinGeo.attributes.position;
    for (let j = 0; j <= m; j++) for (let i = 0; i < n; i++) {
      skinPoint((i / n) * TAU, j / m, o, p);
      pos.setXYZ(j * n + i, p.x, p.y, p.z);
    }
    pos.needsUpdate = true;
    skinGeo.computeVertexNormals();
    STAINS.forEach(([a, v, size], k) => {
      skinPoint(a, v, o, q);
      Q.setFromAxisAngle(Z, a + k);
      lumps.setMatrixAt(k, M.compose(q, Q, S.set(size * 1.25, size * 0.8, size * 0.6)));
    });
    lumps.instanceMatrix.needsUpdate = true;
  }

  let inside = null, since = 9, lastT = 0, beat = null;
  function update(t, ball, cam) {
    const dt = t - lastT, jump = dt < 0 || dt > 0.5; // reinicio del hoyo o salto en el tiempo
    deform(asteriskOpen(wm, t));
    const now = ball ? ball.z < wm.gateZ - 0.1 : false;
    if (now && inside === false && !jump) since = 0;
    else if (!now || jump) since = 9;
    else since += dt;
    inside = ball ? now : null;
    const { dark, hold, clear } = VEIL;
    const veiled = since >= dark + hold + clear ? 0 : since < dark ? since / dark : 1 - smooth(0, 1, (since - dark - hold) / clear);
    veilMat.uniforms.uDark.value = veiled * (still ? 0.75 : 1);
    veil.visible = veiled > 0.002;
    // cada cara se ve desde su lado. Con la bola dentro y la cámara aún fuera no hay paño, si la tapa (se quita con la pantalla ya en negro)
    const within = !!cam && cam.z < wm.gateZ, clear0 = !now || since < VEIL.dark || !asteriskHides(wm.gateZ, group.position.y, ball, cam);
    front.visible = clear0;
    for (const o of [skin, lumps, back]) o.visible = !within;
    // con la bola fuera y la cámara dentro, la cara de dentro taparía la bola
    inner.visible = within && !asteriskHides(wm.gateZ, group.position.y, ball, cam);
    // la cámara se ha metido por detrás del paño y la bola sigue fuera: se transparenta
    const goal = ball && cam && !now && cam.z < wm.gateZ ? 0.15 : 1;
    clothMat.opacity += (goal - clothMat.opacity) * 0.2;
    clothMat.depthWrite = clothMat.opacity > 0.95;
    const count = Math.floor((wm.speed * t + (wm.phase ?? 0) + BLADE_HALF) / (TAU / wm.blades));
    if (beat !== null && count === beat + 1 && !jump) onHit?.({ x: wm.x, z: wm.gateZ, side: 1 });
    beat = count;
    lastT = t;
  }
  update(0, null, null);
  return {
    group, front, inner, veil, update,
    dispose() {
      group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
      lumps.dispose();
      group.removeFromParent();
    },
  };
}
