import * as THREE from 'three';

// Placa de hielo con borde natural (theme.decor.ice): lámina que se agarra a la piedra, con el filo irregular y escarcha
// que se deshace sobre el suelo. Solo dibujo: resbala exactamente el rectángulo de courses.js, y la lámina lo llena.
//
// - El suelo de los modelos lleva polygonOffset (layerFlatFloors, courseModel.js): una lámina a 3 mm sin el suyo
//   desaparece bajo la losa según el ángulo. Aquí va siempre por delante.
// - Una malla por placa, sin rng: las ondas del filo dependen solo de `seed`.

/** Lo que se sale la escarcha del rectángulo (m), como mucho. */
export const ICE_FRINGE = 0.3;
const TAU = Math.PI * 2;
const clamp = (v, m) => Math.max(-m, Math.min(m, v));

/** Contorno del rectángulo con las esquinas redondeadas: [x, z, nx, nz], en sentido fijo, un punto cada ~0,2 m. */
function rim(w, d, r) {
  const out = [], hw = w / 2 - r, hd = d / 2 - r;
  const corners = [[hw, hd, 0], [-hw, hd, 1], [-hw, -hd, 2], [hw, -hd, 3]];
  corners.forEach(([cx, cz, q], i) => {
    for (let k = 0; k <= 4; k++) {
      const a = (q + k / 4) * (TAU / 4);
      out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, Math.cos(a), Math.sin(a)]);
    }
    const [nx, nz] = corners[(i + 1) % 4], a = ((q + 1) * TAU) / 4, L = Math.hypot(nx - cx, nz - cz), n = Math.max(1, Math.round(L / 0.2));
    for (let k = 1; k < n; k++) out.push([cx + (nx - cx) * (k / n) + Math.cos(a) * r, cz + (nz - cz) * (k / n) + Math.sin(a) * r, Math.cos(a), Math.sin(a)]);
  });
  return out;
}

export function icePlateGeometry({ w, d }, style, seed = 0) {
  const edge = rim(w, d, 0.16), N = edge.length, deep = new THREE.Color(style.deep), pale = new THREE.Color(style.pale), frost = new THREE.Color(style.frost);
  const wave = (k, f) => 0.5 + 0.25 * Math.sin((k / N) * TAU * f + seed * 1.7) + 0.25 * Math.sin((k / N) * TAU * (f * 2 + 3) + seed * 2.9);
  // de dentro a fuera: [distancia al borde, color, opacidad]
  const rings = [
    () => [-0.5, deep, 0.7],
    () => [-0.18, pale, 0.74], // fijo: con ondas, en las esquinas se cruzaría con el de dentro
    () => [0, frost, 0.72],
    (k) => [0.06 + (ICE_FRINGE - 0.06) * wave(k, 13), frost, 0],
  ];
  const pos = [0, 0, 0], col = [deep.r, deep.g, deep.b, 0.7], index = [];
  for (const ring of rings) {
    edge.forEach(([x, z, nx, nz], k) => {
      const [out, c, a] = ring(k);
      // hacia dentro se recorta contra un rectángulo menor: siguiendo la normal, las esquinas se cruzarían
      if (out < 0) pos.push(clamp(x, w / 2 + out), 0, clamp(z, d / 2 + out));
      else pos.push(x + nx * out, 0, z + nz * out);
      col.push(c.r, c.g, c.b, a);
    });
  }
  for (let k = 0; k < N; k++) {
    const n = (k + 1) % N;
    index.push(0, 1 + n, 1 + k);
    for (let r = 0; r < rings.length - 1; r++) {
      const a = 1 + r * N + k, b = 1 + r * N + n, c = a + N, e = b + N;
      index.push(a, b, c, b, e, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(pos.filter((_, i) => i % 3 !== 1), 2)); // en metros
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setIndex(index);
  return geo;
}

/** Placas de un hoyo. lift(x, z): altura del suelo. Devuelve las mallas, ya colocadas. */
export function makeIcePlates(list, style, map, lift) {
  const mat = new THREE.MeshStandardMaterial({
    map, vertexColors: true, transparent: true, depthWrite: false, roughness: style.rough, metalness: 0, envMapIntensity: style.env,
    polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -48,
  });
  // el dibujo de siempre (vetas y grietas), sin su celeste
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2))), diffuseColor.rgb, 0.22) * 1.35;');
  };
  mat.customProgramCacheKey = () => 'ice-plate';
  return list.map((r, i) => {
    const m = new THREE.Mesh(icePlateGeometry(r, style, i), mat);
    m.name = 'ice-plate';
    m.position.set(r.x, lift(r.x, r.z) + 0.004, r.z);
    m.receiveShadow = true;
    return m;
  });
}
