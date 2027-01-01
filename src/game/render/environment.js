import * as THREE from 'three';
import { roughTone, softDotTexture } from './textures.js';
import { bakeStatic } from './batch.js';
import { flattenZones, inZones, modelZonesOf, tagLayer } from './courseModelRules.js';
import { applyWind, setWindField, updateWind, windUniforms as windShared } from './assets/wind.js';
import { quality } from './quality.js';
import { makeRoundTree } from './assets/roundTree.js';
import { detailOak, setOakSight } from './assets/oakDetail.js';
import { oakSightFocus } from './assets/oakSight.js';
import { makeBounceTree } from './assets/arbolMuerto.js';
import { makePine } from './assets/pine.js';
import { makePalm } from './assets/palm.js';
import { makeShrub } from './assets/shrub.js';
import { makeSnowPine, makeCactus, makeDeadTree } from './assets/specials.js';
import { addGrass, grassGroundColor, grassMixOf } from './assets/grass.js';
import { addAsh } from './assets/ash.js';
import { addFlowers } from './assets/flower.js';
import { makeRock as makeStoneRock } from './assets/rock.js';
import { lavaMaterial } from './lava.js';
import { CUP_R } from '../physics.js';
import {
  getCyberGridTexture,
  makeHoloCrystal,
  makeCyberPylon,
  setupCyberpunkEnvironment,
  buildCyberCity,
} from './cyberpunkEnvironment.js';
import { floraOf, groundDetailTexture, makeRiver, TERRAIN_FOCUS, warpCoord } from './flora.js';
import { addWater, makeLilyPad, makeReeds, waterSupported, WATER_RIPPLES, WATER_TIME_WRAP } from './assets/water.js';
import { addFish, FISH_REACH } from './assets/fish.js';
import { addAsciiNeon } from './assets/asciiNeon.js';
import { makeEruption } from './assets/eruption.js';
import { makeVolcanicLake, setVolcanicLakeTime, VOLCANIC_SMOKE_MARGIN } from './assets/volcanicLake.js'; // lago de lava (V3)
import { makeVolcanicTree, makeVolcanicRock } from './assets/volcanic.js'; // árbol calcinado y roca volcánica (V2)
// decorado por tema (theme.decor, themeDecor.js)
import { lanternHang, makeFestoon, makeLanterns } from './assets/farolillos.js';
import { makeTorches } from './assets/antorchas.js';
import { BACK_VOLCANO_MOUTH, makeBackVolcano } from './assets/volcanFondo.js';
import { makeStars } from './assets/estrellas.js';
import { makeMotes } from './assets/motas.js';
import { makeDecorClouds } from './assets/nubesDecor.js';
import { makeCloudSea, SKY_EVEN } from './assets/marNubes.js';
import { makeMistSea } from './assets/marNiebla.js';
import { reducedMotion } from './skins/fxRules.js';
import { makeMountains } from './assets/montanas.js';
import { neonGlowAttribute, neonRelief, neonTerrainMaterial } from './assets/neonTerrain.js';
import { lushMountains, makeGrassClump, makeLushCloud, meadowGroundTexture } from './lushEnvironment.js';

// tiempo compartido por los sombreadores animados del agua (el viento va en assets/wind.js)
const windUniforms = { uTime: { value: 0 } };
const RIPPLE_WINDOW = WATER_RIPPLES.life; // s de vida de un anillo del agua
const WIND_WRAP = WATER_TIME_WRAP; // vuelta de la hora del viento (3600 s)
// altura del terreno junto a una pista a ras de suelo (el green está a 0)
const GROUND_Y = -0.04;
// antorchas: cuánto sobresale del agua (m) el suelo bajo su base
const TORCH_DRY = 0.3;
// altura de la lava de los canales de la pista (buildLava, course.js)
const LAVA_CHANNEL_Y = -0.09;

// Cielo, terreno, agua y decorado low-poly alrededor del hoyo.

function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
const cells = new Float64Array(1024 * 6).fill(NaN); // [x, z, sus 4 esquinas] de la última celda de cada hueco
function noise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  // las muestras seguidas caen casi siempre en celdas ya vistas: sus cuatro esquinas se guardan
  const slot = ((Math.imul(xi, 73) + Math.imul(zi, 151)) & 1023) * 6;
  if (cells[slot] !== xi || cells[slot + 1] !== zi) {
    cells[slot] = xi;
    cells[slot + 1] = zi;
    cells[slot + 2] = hash(xi, zi);
    cells[slot + 3] = hash(xi + 1, zi);
    cells[slot + 4] = hash(xi, zi + 1);
    cells[slot + 5] = hash(xi + 1, zi + 1);
  }
  const a = cells[slot + 2], b = cells[slot + 3], c = cells[slot + 4], d = cells[slot + 5];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, z) => noise(x, z) * 0.6 + noise(x * 2.1, z * 2.1) * 0.28 + noise(x * 4.3, z * 4.3) * 0.12;

/** Rectángulo que ocupa el hoyo (con sus zonas elevadas; maxY es la más alta). */
export function courseBounds(course) {
  const pts = [course.outline, ...(course.tiers ?? []).map((t) => t.poly)].flat();
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  const maxY = Math.max(0, ...(course.tiers ?? []).map((t) => t.h), ...(course.levels ?? []).map((l) => l.h));
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs), maxY };
}

/**
 * El volcán del hoyo de la caldera: elipse que rodea la cámara (el contorno)
 * con margen. q(x, z) es 1 en la pared de dentro y crece hacia fuera.
 */
const RIM = 9; // altura del borde del cráter sobre el suelo de la cámara
const FOOT = -7; // donde la ladera llega al suelo de fuera
function volcanoShape(course) {
  const xs = course.outline.map((p) => p[0]), zs = course.outline.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const rx = (Math.max(...xs) - Math.min(...xs)) / 2 + 3, rz = (Math.max(...zs) - Math.min(...zs)) / 2 + 3;
  const q = (x, z) => Math.hypot((x - cx) / rx, (z - cz) / rz);
  // ladera de fuera: del borde (q = 1.22, y = RIM) al pie (q = 2.8, y = FOOT)
  const slope = (qq) => RIM - ((qq - 1.22) / (2.8 - 1.22)) * (RIM - FOOT);
  return { cx, cz, rx, rz, q, slope };
}

function distToBounds(b, x, z) {
  const dx = Math.max(b.minX - x, 0, x - b.maxX), dz = Math.max(b.minZ - z, 0, z - b.maxZ);
  return dx === 0 ? dz : dz === 0 ? dx : Math.hypot(dx, dz);
}

/**
 * plants: false deja los árboles y arbustos en grupos vacíos (gastan las mismas tiradas): todo lo demás sale idéntico y se
 * monta mucho antes. rocks: false, lo mismo con las rocas. ground: false, con el suelo: terreno y lago de rejilla gruesa y sin
 * matas de hierba (las alturas de heightAt no cambian). Los usan las pruebas que no miran eso; el juego no los pasa nunca.
 */
export function buildEnvironment(scene, course, theme, rng, { plants = true, rocks = true, ground = true } = {}) {
  const plantTree = (kind, ...at) => {
    if (kind === 'rockpile' && !rocks) return theme.lava ? barePlant(...at) : bareRock(...at);
    return plants || kind === 'rockpile' ? natureTree(kind, ...at) : barePlant(...at);
  };
  const placeRock = rocks ? makeNatureRock : bareRock;
  const plantShrub = plants ? makeNatureShrub : barePlant;
  const bounds = courseBounds(course);
  // viento compartido: avanza una vez por fotograma; las ráfagas cruzan el hoyo y su decorado
  const animated = [(t, dt) => ((windUniforms.uTime.value = t), updateWind(dt))];
  setWindField({
    x: (bounds.minX + bounds.maxX) / 2,
    z: (bounds.minZ + bounds.maxZ) / 2,
    radius: Math.hypot(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) / 2 + 40,
  });
  // modo carrera: el circuito de Blender sustituye el terreno (course.model.hide), pero el decorado del tema (árboles con
  // viento, arbustos, rocas) y el césped los pone el motor alrededor, con la calidad del dispositivo; las zonas del
  // modelo (course.model.zones) quedan libres. La capa de fondo (montañas y nubes) y el cielo siguen
  // interior (theme.indoor, el casino): la sala es del modelo; fuera de la pista no se planta decorado ni hierba
  const q = course.race ? { ...quality(), terrainSeg: 0.25, grass: quality().grass * 0.4 } : theme.indoor ? { ...quality(), decor: 0, grass: 0 } : quality();
  // todo lo que no se mueve va aquí y al final se junta en pocas mallas
  const decor = new THREE.Group();
  const isNeon = !!theme.neon;
  // pista a ras de suelo: el terreno llega plano hasta las paredes (ver course.grounded)
  const grounded = !!course.grounded && !isNeon;
  // decorado suave (sin facetas): ver lushEnvironment.js
  const lush = !!theme.lushEnv && !isNeon;

  // --- cielo con degradado y sol ---
  const sunDir = new THREE.Vector3(...theme.sunDir).normalize();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(180, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(theme.skyTop) },
        horizon: { value: new THREE.Color(theme.skyHorizon) },
        sunColor: { value: new THREE.Color(theme.sunColor) },
        sunDir: { value: sunDir },
        away: { value: new THREE.Color(theme.skyAway ?? theme.skyHorizon) },
        glow: { value: theme.sunGlow ?? 1 },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunColor; uniform vec3 sunDir; uniform vec3 away; uniform float glow; varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          // el horizonte vira de cálido (lado del sol) a azul-violeta (el opuesto): away = horizon no cambia nada
          vec2 sh = normalize(sunDir.xz + 1e-5);
          float side = 0.5 - 0.5 * dot(normalize(d.xz + 1e-5), sh);
          vec3 hor = mix(horizon, away, smoothstep(0.15, 0.95, side));
          vec3 col = mix(hor, top, pow(h, 0.55));
          float s = max(dot(d, sunDir), 0.0);
          col += sunColor * (pow(s, 600.0) * 1.5 + pow(s, 12.0) * 0.25 * glow + pow(s, 3.0) * 0.12 * (glow - 1.0));
          gl_FragColor = vec4(col, 1.0);
          ${theme.skyEven ? SKY_EVEN : ''}
        }`,
    }),
  );
  sky.name = 'cielo';
  // theme.skyFirst (el espacio): el cielo se dibuja antes que lo opaco. Si no, pinta por encima de los objetos lejanos del
  // modelo (el Sol, la Tierra, el gigante y las naves a más de ~180 m) y los vela
  if (theme.skyFirst) sky.renderOrder = -1;
  scene.add(sky);
  // hoyo 15: niebla magenta a media distancia (theme.cyberFog); el estadio la lleva lejos (fogNear/fogFar: sus gradas
  // están a 30-60 m); el resto de temas, sin cambios
  // course.fog { near, far }: el circuito de karting (modo carrera) mide 65 m y la vista del mapa se aleja mucho
  scene.fog = new THREE.Fog(theme.cyberFog ?? theme.fogColor ?? theme.skyHorizon, course.fog?.near ?? theme.fogNear ?? 40, course.fog?.far ?? theme.fogFar ?? 120);

  // --- luces ---
  scene.add(new THREE.HemisphereLight(theme.hemiSky ?? theme.skyHorizon, theme.hemiGround ?? theme.groundMid, theme.ambient));
  const sun = new THREE.DirectionalLight(theme.sunColor, theme.sunIntensity);
  sun.castShadow = q.shadows;
  // carrera: el mapa de sombras cubre solo el circuito (~65x40 m) y no pasa de 2048: más nítido y mucho más barato
  const shadowRes = course.race ? Math.min(q.shadowRes, 2048) : q.shadowRes;
  sun.shadow.mapSize.set(shadowRes, shadowRes);
  // con el sol bajo las sombras rozan el suelo: más sesgo normal contra el acné
  sun.shadow.bias = course.race ? -0.0003 : -0.0005;
  sun.shadow.normalBias = course.race ? 0.05 : 0.02;
  // la sombra cubre el hoyo entero (y no más: cuanto más ajustada, más nítida)
  const span = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ);
  // a ras de suelo la sombra se queda fija sobre el centro de la pista (shadowAnchor):
  // con una pista larga, centrada en la bola dejaba sin sombras el otro extremo
  const half = grounded ? Math.max(8, span * 0.5 + 2.5) : Math.max(8, span * 0.6 + 2);
  const shadowAnchor = grounded || course.race ? { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 } : null;
  let sunDist = 30; // a qué distancia de su objetivo se coloca el sol (GolfGame)
  if (course.race) {
    // caja de la cámara de sombras ajustada al circuito: se proyectan las 8 esquinas de su caja (0..4 m de alto)
    // sobre los ejes de la luz. Con el sol bajo hay que dejar mucho margen hacia el sol (sombras largas de lo alto)
    sunDist = 100;
    const cx = (bounds.minX + bounds.maxX) / 2, cz = (bounds.minZ + bounds.maxZ) / 2;
    const f = sunDir.clone().negate();
    const right = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, f);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, d0 = Infinity, d1 = -Infinity;
    const p = new THREE.Vector3();
    for (const x of [bounds.minX, bounds.maxX]) for (const z of [bounds.minZ, bounds.maxZ]) for (const y of [0, 4]) {
      p.set(x - cx, y, z - cz);
      const u = p.dot(right), v = p.dot(up), d = sunDist - p.dot(sunDir);
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); d0 = Math.min(d0, d); d1 = Math.max(d1, d);
    }
    const m = 2;
    Object.assign(sun.shadow.camera, { left: u0 - m, right: u1 + m, bottom: v0 - m, top: v1 + m, near: Math.max(1, d0 - 40), far: d1 + 10 });
  } else Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 80 });
  scene.add(sun, sun.target);
  // luz de relleno del lado opuesto al sol (azul-violeta en la hora dorada): sin sombras
  if (theme.fill) {
    const fill = new THREE.DirectionalLight(theme.fill.color, theme.fill.intensity);
    fill.position.set(...theme.fill.dir);
    scene.add(fill);
  }
  // contraluces de color a ambos lados: dan los bordes rosa/cian que hacen vibrar la escena
  if (theme.rim) {
    const night = theme.sunIntensity < 2;
    theme.rim.forEach((color, i) => {
      const rim = new THREE.DirectionalLight(color, night ? 1.4 : theme.glowWalls ? 0.35 : 0.8);
      rim.position.set(i ? 12 : -12, 6, i ? 8 : -10);
      scene.add(rim);
    });
  }

  // capas que un modelo glTF del hoyo puede ocultar (course.model.hide): terreno con su agua, decorado y fondo
  let mark = scene.children.length;
  // --- terreno: colinas suaves con color por altura ---
  const flora = floraOf(theme);
  const size = 220, seg = ground ? Math.round((lush ? 180 : 130) * q.terrainSeg) : 12;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const volcano = theme.caldera ? volcanoShape(course) : null;
  // césped nuevo (assets/grass.js): el reparto del tema decide (neón, ciudad, lava y caldera: sin hierba)
  const newGrass = !isNeon && !volcano && !!grassMixOf(theme) && flora.grass > 0 && q.grass > 0;
  const grassTint = flora.tint ?? [new THREE.Color(theme.groundMid).getHex(), new THREE.Color(theme.groundHigh).offsetHSL(0, 0.06, 0.1).getHex()];
  const GRASS_REACH = 15;
  const gtmp = new THREE.Color();
  // malla más fina cerca del hoyo y más gruesa hacia el horizonte (mismos triángulos)
  const focus = !isNeon && !volcano;
  if (focus) {
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const x = warpCoord(pos.getX(i) / (size / 2), size / 2), z = warpCoord(pos.getZ(i) / (size / 2), size / 2);
      pos.setX(i, x);
      pos.setZ(i, z);
      uv.setXY(i, x / size + 0.5, 0.5 - z / size);
    }
  }
  // río que cruza el paisaje (solo en los temas donde pega): se excava en el terreno
  const river = makeRiver(bounds, theme, rng, { grounded, enabled: flora.river && !volcano && !theme.lava && !theme.indoor });
  const waterY = river?.grounded ? river.y : theme.waterLevel;
  // neón (N4, assets/neonTerrain.js): la misma forma de crestas, con los cerros bajo la línea de vista de la ciudad
  const relief = isNeon ? neonRelief(bounds, theme) : null;
  const baseHeight = (x, z) => {
    // modo carrera: el campo del modelo es plano a y = 0; árboles, hierba y rocas se plantan a esa altura
    if (course.race) return 0;
    // fuera del volcán: llanura de ceniza con lomas al pie de la montaña
    if (volcano) return FOOT - 0.4 + fbm(x * 0.05, z * 0.05) * 5 * THREE.MathUtils.smoothstep(volcano.q(x, z), 2.8, 4.5);
    const d = distToBounds(bounds, x, z);
    if (isNeon) {
      // Zona del campo y alrededores despejada y plana para garantizar cero fallos de posición (d < 8)
      const ramp = THREE.MathUtils.smoothstep(d, 8, 30);
      // Montañas de estética cyberpunk con crestas y cimas afiladas ("final picudo")
      const nx = x * 0.045, nz = z * 0.045;
      const n1 = noise(nx + 1.7, nz + 3.1);
      const ridge1 = 1.0 - Math.abs(n1 * 2 - 1);
      const n2 = noise(nx * 2.2 + 5.8, nz * 2.2 + 8.4);
      const ridge2 = 1.0 - Math.abs(n2 * 2 - 1);
      // Exponencial para culminar en picos angulares y agujas puntiagudas estilo cyberpunk
      const sharpPeak = Math.pow(ridge1, 2.6) * 16.0 + Math.pow(ridge2, 2.2) * 6.0;
      // N4: lo que sobresale se baja para no tapar el pie de la ciudad; la sierra vuelve detrás de ella. Con d < 8
      // (pista y 5 m alrededor) ramp = 0 y la altura es la de antes, exacta
      return relief.height(x, z, (sharpPeak - 4.5) * ramp, ramp);
    }
    if (grounded) {
      // meseta plana junto a la pista (la rejilla es de 2 m: con margen para no
      // asomar entre las paredes) y luego lomas suaves hasta las mismas colinas de
      // fondo que el resto de hoyos, sin bajar hacia el agua
      let far = theme.terrainOffset * 0.7 - 1.25 + fbm(x * 0.06, z * 0.06) * 9;
      // colinas en terrazas: tramos llanos con escalones cortos entre ellos
      if (theme.terraces && !lush) {
        const step = 1.8, k = Math.floor(far / step);
        far = (k + THREE.MathUtils.smoothstep(far / step - k, 0.72, 0.9)) * step;
      }
      return GROUND_Y + (far - GROUND_Y) * THREE.MathUtils.smoothstep(d, 3.2, 26);
    }
    const ramp = THREE.MathUtils.smoothstep(d, 2, 16);
    return theme.terrainOffset * (1 - ramp * 0.3) - 0.55 + fbm(x * 0.06, z * 0.06) * 9 * ramp - 2.2 * ramp + ramp * ramp * 1.5;
  };
  // zonas del modelo glTF del hoyo (course.model.zones): el terreno se allana bajo sus estructuras y el decorado
  // no sale dentro. Sin zonas (todos los demás hoyos) no cambia nada
  const zones = modelZonesOf(course);
  const blocked = (x, z, margin) => zones.length > 0 && inZones(zones, x, z, margin);
  const heightAt = flattenZones(river ? (x, z) => river.carve(x, z, baseHeight(x, z)) : baseHeight, zones);
  // el modelo glTF del hoyo asienta sus estructuras (nodos vis_struct_*) en este terreno (courseModel.js)
  scene.userData.terrainHeightAt = heightAt;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  if (grounded && !course.race) {
    // sin losa debajo, el terreno se vería dentro del agujero: se hunden los
    // vértices de las celdas que tocan el hoyo (quedan tapados por el green)
    const [hx, hz] = course.cup, cell = (size / seg) * (focus ? TERRAIN_FOCUS : 1) + CUP_R + 0.02;
    for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getX(i) - hx) < cell && Math.abs(pos.getZ(i) - hz) < cell) pos.setY(i, -0.6);
  }
  const colors = new Float32Array(pos.count * 3);
  const low = new THREE.Color(theme.groundLow), mid = new THREE.Color(theme.groundMid), high = new THREE.Color(theme.groundHigh);
  // prado junto a la pista: enlaza con el antegreen
  const lawn = grounded ? roughTone(theme).multiplyScalar(0.6) : null;
  const c = new THREE.Color(), scree = new THREE.Color(0x8a8f86);
  const neonMid = isNeon ? new THREE.Color(theme.groundMid ?? 0x141828) : null, neonTop = isNeon ? new THREE.Color(theme.neon[0]) : null;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (isNeon) {
      // Gradiente oscuro de aleación metálica con aristas de neón en los picos altos
      const peakH = THREE.MathUtils.clamp((y + 0.5) / 12, 0, 1);
      c.setHex(theme.groundLow ?? 0x090b16);
      c.lerp(neonMid, peakH * 0.8);
      if (peakH > 0.6) {
        c.lerp(neonTop, (peakH - 0.6) * 0.7);
      }
      c.toArray(colors, i * 3);
      continue;
    }
    // la orilla pasa a arena con un degradado, no de golpe
    const shore = THREE.MathUtils.smoothstep(y, waterY + 0.2, waterY + 0.7);
    if (y < 2.5) c.copy(mid).lerp(high, THREE.MathUtils.clamp((y - 0.5) / 3, 0, 1));
    else c.copy(high).lerp(scree, THREE.MathUtils.clamp((y - 4) / 4, 0, 0.7));
    c.lerp(low, 1 - shore);
    // bajo el césped nuevo el suelo lleva su mismo tono (más oscuro): sin franjas claras entre matas
    if (newGrass) {
      const kg = 0.65 * shore * (1 - THREE.MathUtils.smoothstep(distToBounds(bounds, x, z), 6, GRASS_REACH)) * (1 - THREE.MathUtils.smoothstep(y, 2.5, 4));
      if (kg > 0) c.lerp(grassGroundColor(x, z, grassTint, gtmp), kg);
    }
    if (lawn) c.lerp(lawn, 0.85 * (1 - THREE.MathUtils.smoothstep(distToBounds(bounds, x, z), 1.5, 9)));
    // manchas grandes y suaves: prados más claros y más oscuros
    c.offsetHSL(0, 0, (noise(x * 0.15 + 3, z * 0.15) - 0.5) * 0.08 + (hash(x, z) - 0.5) * 0.015);
    c.toArray(colors, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  // neón: el brillo de la rejilla se apaga bajo la pista y junto a ella (assets/neonTerrain.js)
  if (isNeon) geo.setAttribute('aGlow', neonGlowAttribute(pos, (x, z) => distToBounds(bounds, x, z)));
  geo.computeVertexNormals();
  const terrainMat = isNeon
    ? neonTerrainMaterial(getCyberGridTexture(theme.neon[0], theme.groundLow ?? 0x070814))
    : lush
    ? new THREE.MeshStandardMaterial({ vertexColors: true, map: meadowGroundTexture(), roughness: 0.95 })
    : new THREE.MeshLambertMaterial({ vertexColors: true, map: flora.ground ? groundDetailTexture(flora.ground) : null });
  // la textura de detalle se repite cada ~3 m (con la malla deformada, las UV van en metros)
  if (terrainMat.map && !isNeon) terrainMat.map.repeat.set(size / 3, size / 3);
  let terrain = new THREE.Mesh(geo, terrainMat);
  terrain.receiveShadow = true;
  if (isNeon) terrain.name = 'neon-terrain';
  scene.add(terrain);

  // --- agua ---
  let water = null, fish = null;
  if (volcano) {
    // lago de lava (V3, assets/volcanicLake.js): se crea al final, con su tirada del rng
  } else if (waterSupported(theme)) {
    // agua nueva (assets/water.js): rejilla con la MISMA malla que el terreno (seg y warp) para que la espuma caiga en la
    // orilla, cinta para el río, un material compartido; el tiempo es el del viento. A ras de suelo solo se dibuja con río.
    // rng: 0 tiradas (el agua es determinista por el terreno).
    // neón (2026-11-23): agua tóxica con motas y vapor (assets/neonWater.js, rng propio: 0 tiradas), repartidos cerca de
    // la pista (`area`); sin peces (y sin su tirada del rng: el decorado neón no cambia de sitio). La física no cambia.
    if (!grounded || river) {
      const cxF = (bounds.minX + bounds.maxX) / 2, czF = (bounds.minZ + bounds.maxZ) / 2;
      const reach = Math.max((bounds.maxX - bounds.minX) / 2, (bounds.maxZ - bounds.minZ) / 2);
      const area = isNeon ? { x: cxF, z: czF, r: reach + 12 } : null;
      water = addWater(scene, { size, y: waterY, heightAt, river, level: q.lod, theme, warp: focus ? warpCoord : null, seg, area });
      // peces (assets/fish.js): solo con agua dibujada; 1 tirada fija del rng del hoyo (también sin sitios)
      if (water && !isNeon) {
        fish = addFish(scene, {
          rng,
          y: waterY,
          heightAt,
          river,
          courseDist: (x, z) => distToBounds(bounds, x, z),
          tee: course.tee,
          area: { x: cxF, z: czF, r: reach + FISH_REACH },
          theme,
          level: q.lod,
        });
      }
    }
  } else if (theme.lava) {
    // lava (sin caldera): plano de lava de V3, se crea al final con su tirada del rng
  } else if (!isNeon) {
    // (neón entra arriba con waterSupported desde 2026-11-23; los canales `water` del hoyo 15 los sigue dibujando course.js.)
    // plano viejo: solo ciudad sin neón y lava. Las olas se mueven en la tarjeta gráfica (antes se recalculaban en el procesador)
    const waterGeo = new THREE.PlaneGeometry(size, size, 90, 90);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhongMaterial({ color: theme.water ?? (theme.sunIntensity < 2 ? 0x1b5f86 : 0x2bb3e6), shininess: 110, specular: 0xffffff, transparent: true, opacity: 0.86, flatShading: true });
    waterShader(waterMat);
    const water = new THREE.Mesh(waterGeo, waterMat); // (plano viejo: solo ciudad y lava)
    water.position.y = theme.waterLevel;
    // a ras de suelo el terreno no baja hasta el agua: no se dibuja (salvo por el cauce del río)
    if (river?.grounded) water.position.y = river.y;
    if (!grounded || river) scene.add(water);
  }

  mark = tagLayer(scene, mark, 'terrain');
  // --- decorado ---
  // aspecto de farolillos, guirnalda, estrellas, motas y nubes de este tema (themeDecor.js)
  const look = theme.decor ?? {};
  const decorParts = [];
  const addDecor = (part) => {
    if (!part) return; // sin postes o sin tramos de guirnalda: no hay nada que dibujar
    scene.add(part.group);
    if (part.update) animated.push((t) => part.update(t));
    decorParts.push(part);
  };
  // El decorado nuevo ocupa las `n` tiradas del antiguo: gasta n - 1 sin usarlas y la última es su semilla. Así el
  // total no cambia y lo que viene detrás (nieve, erupción, lago de lava) sale igual.
  const replaceDraws = (n, make) => {
    skipDraws(rng, make ? n - 1 : n);
    if (make) addDecor(make());
  };
  const lanternSpots = [], festoonPosts = [];
  // lo que queda lejos de la pista no proyecta sombra (no entra en la caja de la sombra)
  // y, en los temas lisos, se dibuja con menos detalle
  const FAR = 15;
  const place = (minD, maxD, tries, fn) => {
    for (let i = 0; i < Math.round(tries * q.decor * (course.race ? 1.2 : 1)); i++) { // carrera: el circuito es abierto, más arbolado
      const x = (bounds.minX + bounds.maxX) / 2 + (rng() - 0.5) * 2 * (maxD + 8);
      const z = (bounds.minZ + bounds.maxZ) / 2 + (rng() - 0.5) * 2 * (maxD + 12);
      const d = distToBounds(bounds, x, z);
      const y = heightAt(x, z);
      if (d < minD || d > maxD) continue;
      // nada bajo el agua, ni dentro o encima del volcán, ni en el cauce del río
      if (volcano ? volcano.q(x, z) < 2.9 : y < waterY + 0.25) continue;
      if (river && river.dist(x, z) < river.w + 1.1) continue;
      if (blocked(x, z, 1.2)) continue; // dentro de una estructura del modelo (templo, ruinas...)
      // claro alrededor de los árboles del hoyo (los que tocan la bola)
      if (course.trees?.some((t) => Math.hypot(x - t.x, z - t.z) < 5)) continue;
      const before = decor.children.length;
      fn(x, y, z, d);
      if (d > FAR) for (let k = before; k < decor.children.length; k++) decor.children[k].traverse((o) => (o.castShadow = false));
    }
  };
  const detail = (d) => (d > FAR ? Math.max(0, q.lod - 1) : q.lod);

  let ascii = null, cyber = null;
  if (isNeon) {
    // Props perimetrales minimalistas, elegantes y bien separados del campo
    place(3.0, 12, 12, (x, y, z) => {
      decor.add(makeCyberPylon(x, y, z, theme.neon, rng() > 0.7, { level: q.lod, animated }));
    });
    place(3.5, 14, 8, (x, y, z) => {
      decor.add(makeHoloCrystal(x, y, z, theme.neon, rng, animated, { level: q.lod }));
    });

    // nubes, pilares de energía y naves con textura ASCII, lejos (assets/asciiNeon.js, 2026-11-23): ≤ 3 llamadas,
    // rng propio (0 tiradas: el decorado neón no se mueve), se mueven en el sombreador. Sin física.
    ascii = addAsciiNeon(scene, { bounds, theme, level: q.lod, animated });
    // ciudad lejana (assets/neonCity.js, N2: deja libres los pilares ASCII), searchlights y tráfico aéreo.
    // rng propio: las tiradas de la ciudad vieja se conservan (se descartan) y el decorado no se mueve
    cyber = setupCyberpunkEnvironment(scene, decor, bounds, theme, rng, animated, q, { ascii: ascii.group });
    // ciudad propia del hoyo 15 (cables y letreros); los demás neón no la reciben
    if (theme.cyberCity) buildCyberCity(scene, decor, bounds, theme, rng, animated, q);
  } else if (lush) {
    // copas y rocas lisas, arbustos y matas de hierba curvas
    const grass = applyWind(new THREE.MeshStandardMaterial({ color: new THREE.Color(theme.groundHigh).multiplyScalar(0.9), vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), { layer: 'grass' });
    const [tx, tz] = course.tee;
    const clear = (x, z) => !grounded || Math.hypot(x - tx, z - tz) > 9;
    // carrera: árboles a escala real junto a los edificios del circuito (copas de ~8-12 m) y más lejos de la pista
    place(course.race ? 9 : grounded ? 4.5 : 2.2, 40, 140, (x, y, z, d) => {
      if (!clear(x, z)) return;
      const kind = theme.trees[Math.floor(rng() * theme.trees.length)];
      if (kind === 'rockpile' && d < ROCK_PILE_MIN_D) return; // el montón es ancho (radio hasta ~2,7 m): más lejos de la pista
      const tree = plantTree(kind, rng, x, y, z, theme, detail(d));
      if (course.race) tree.scale.multiplyScalar(RACE_TREE_SCALE * (0.85 + rng() * 0.35));
      tree.userData.swayRoot = true;
      decor.add(tree);
    });
    place(course.race ? 6 : grounded ? 3.2 : 2, 22, 60, (x, y, z, d) => {
      if (!clear(x, z)) return;
      const shrub = plantShrub(rng, x, y, z, theme, detail(d));
      if (course.race) shrub.scale.multiplyScalar(RACE_SHRUB_SCALE);
      decor.add(shrub);
    });
    place(grounded ? 2.8 : 1.8, 30, 34, (x, y, z, d) => clear(x, z) && decor.add(placeRock(rng, x, y, z, theme, detail(d))));
    // las flores (assets/flower.js) se añaden con el césped, más abajo
    // matas sueltas de hoy: solo si el césped nuevo no las sustituye (addGrass ya lleva matas altas)
    if (!newGrass) place(grounded ? 1.6 : 1, 16, 220, (x, y, z) => decor.add(makeGrassClump(rng, x, y, z, grass)));
  } else {
    // a ras de suelo nada pisa el antegreen, y detrás del tee queda un claro para la cámara
    const [tx, tz] = course.tee;
    const clear = (x, z) => !grounded || Math.hypot(x - tx, z - tz) > 9;
    place(grounded ? 4.5 : 2.2, 40, 140, (x, y, z, d) => {
      if (!clear(x, z)) return;
      const kind = theme.trees[Math.floor(rng() * theme.trees.length)];
      if (kind === 'rockpile' && d < ROCK_PILE_MIN_D) return; // el montón es ancho (radio hasta ~2,7 m): más lejos de la pista
      const tree = plantTree(kind, rng, x, y, z, theme, detail(d));
      // los árboles se mecen con el viento (en el sombreador, ver assets/wind.js)
      tree.userData.swayRoot = true;
      decor.add(tree);
    });
    place(grounded ? 2.8 : 1.8, 30, 40, (x, y, z, d) => clear(x, z) && decor.add(placeRock(rng, x, y, z, theme, detail(d))));
    // arbustos y grupitos de piedras junto a la pista: el paisaje no queda pelado
    if (flora.ground === 'grass') place(grounded ? 2.2 : 1.4, 14, 55, (x, y, z, d) => clear(x, z) && decor.add(plantShrub(rng, x, y, z, theme, detail(d))));
    place(grounded ? 2.2 : 1.9, 10, 16, (x, y, z, d) => clear(x, z) && decor.add(placeRock(rng, x, y, z, theme, detail(d), 'group')));
    // matas sueltas de hoy: solo en los temas sin césped nuevo (lava y caldera siguen como estaban)
    // lava y caldera: sus matas son de ceniza (addAsh, más abajo); las de hoy ya no se usan allí
    if (!newGrass && !theme.lava && !theme.caldera) place(grounded ? 1.6 : 1, 14, 90, (x, y, z) => decor.add(makeTuft(rng, x, y, z, theme)));
    if ((theme.lanterns && look.lanterns) || (theme.festoon && look.festoon)) {
      // postes alrededor de la pista (con farolillo o con la guirnalda; sunset: hasta 4 farolillos sueltos); solo unos pocos llevan luz real (cada luz cuesta en el móvil)
      const spots = theme.lanterns !== true ? perimeterSpots(course, grounded ? 1.7 : 1.3, 3.2) : [];
      if (!spots.length) place(grounded ? 1.7 : 1.2, grounded ? 3.5 : 3, 30, (x, y, z) => spots.length < 4 && spots.push([x, z]));
      const lamps = [];
      spots.forEach(([x, z], i) => {
        const y = heightAt(x, z), lit = i < 6;
        if (theme.festoon) festoonPosts.push({ x, y, z });
        if (theme.lanterns) {
          // mira hacia la pista, y su luz va con él
          const spot = { x, y, z, i, face: faceCourse(course, x, z) };
          lanternSpots.push(spot);
          if (lit) lamps.push(lanternLight(spot, look.lanterns.colors));
        }
      });
      if (lamps.length) decor.add(...lamps);
      animated.push((t) => {
        for (const l of lamps) {
          const f = 1 + Math.sin(t * 9 + l.userData.phase) * 0.06 + Math.sin(t * 23 + l.userData.phase * 3) * 0.04;
          l.userData.light.intensity = l.userData.base * f;
        }
      });
    }
  }
  // --- los árboles del hoyo (course.trees): fuera del campo, la bola que salta rebota en ellos ---
  if (course.trees && !isNeon) {
    // el árbol redondo del decorado (assets/roundTree.js), variante «ancho» (copa en paraguas) a lo grande: su tronco
    // mide ~t.r a la altura a la que vuela la bola. Semilla fija y sin girar: el tronco queda centrado en (t.x, t.z).
    // Con su propio rng: no gasta tiradas del decorado (lo de detrás sale igual)
    const { leaves, bark } = roundTreePalette(theme);
    course.trees.forEach((t, i) => {
      if (theme.decor?.deadTree) { // La Mansión Encantada: árbol muerto con cara (assets/arbolMuerto.js)
        const dead = makeBounceTree(t, theme.decor.deadTree);
        dead.position.set(t.x, 0, t.z);
        dead.userData.gcbLayer = 'bounceTree'; // fuera de la capa `decor`: el modelo del hoyo no lo oculta
        scene.add(dead);
        return;
      }
      // siempre en Alto (con las tarjetas de hojas que rompen la silueta): es un solo árbol y se ve de cerca
      const oak = detailOak(makeRoundTree(mulberry32(OAK_SEED + i), 'high', bark === undefined ? { leaves, variant: 2 } : { leaves, bark, variant: 2 }));
      oak.scale.setScalar(t.r * OAK_SCALE_PER_R);
      oak.position.set(t.x, heightAt(t.x, t.z) - 0.05, t.z);
      decor.add(oak);
    });
    // la copa no tapa el rincón del hoyo ni la bola (assets/oakSight.js): el foco se pone en cada frame, así manda
    // el hoyo que se juega aunque haya otro montado (los materiales del roble son compartidos)
    if (!theme.decor?.deadTree) {
      const sight = oakSightFocus(course, bounds, heightAt);
      animated.push((t, dt, ball) => setOakSight(sight, ball));
    }
  }
  // --- orillas del río: piedras, juncos y nenúfares (solo cerca: de lejos no se ven) ---
  if (river) {
    const greenBank = flora.ground === 'grass';
    const rockAt = (x, y, z) => placeRock(rng, x, y, z, theme, 0, 'rock', ROCK_RIVER_FACTOR);
    const reach = 46 * Math.max(0.6, q.decor);
    for (let t = -reach; t < reach; t += 1.6) {
      for (const sideK of [-1, 1]) {
        const r = rng();
        const lat = sideK * (river.w + 0.15 + rng() * 1.1);
        const [x, z] = river.along(t + (rng() - 0.5), lat);
        const d = distToBounds(bounds, x, z);
        if (d < 1.5 || r > 0.62 * q.decor + 0.15 || blocked(x, z, 0.6)) continue;
        const y = heightAt(x, z);
        const before = decor.children.length;
        // a ras de suelo, las piedras de la orilla tampoco pisan el claro del tee (salida pegada al borde: El Viejo Roble)
        const teeClear = grounded && Math.hypot(x - course.tee[0], z - course.tee[1]) < 7.5;
        if (r < 0.22) { if (!teeClear) decor.add(rockAt(x, Math.max(y, river.y - 0.1), z)); }
        else if (greenBank && y > river.y - 0.05) decor.add(makeReeds(rng, x, y, z, { level: detail(d) }));
        if (d > FAR) for (let k = before; k < decor.children.length; k++) decor.children[k].traverse((o) => (o.castShadow = false));
      }
      // nenúfares en los remansos
      if (greenBank && rng() < 0.16 * q.decor + 0.04) {
        const [x, z] = river.along(t, (rng() - 0.5) * (river.w * 1.2));
        decor.add(makeLilyPad(rng, x, river.y, z, { level: q.lod }));
      }
    }
  }

  // --- hierba: miles de briznas instanciadas alrededor de la pista ---
  const [tx0, tz0] = course.tee;
  const grassField = newGrass
    ? addGrass(scene, {
        bounds,
        heightAt,
        rng,
        // el presupuesto de matas lo da la calidad (level); la densidad es la del tema
        density: ground ? flora.grass : 0,
        level: q.lod,
        theme,
        reach: GRASS_REACH,
        tint: grassTint,
        // fuera del agua y del cauce, y sin tapar el tee (la cámara está ahí detrás)
        ok: (x, z, y) => y > waterY + 0.18 && (!river || river.dist(x, z) > river.w + 0.3) && Math.hypot(x - tx0, z - tz0) > 1.2 && !blocked(x, z, 0.2),
      })
    : null;

  // --- ceniza (lava y caldera, assets/ash.js): matas grises sobre el suelo de ceniza; sustituye a makeTuft ---
  const ashField = theme.lava || theme.caldera
    ? addAsh(scene, {
        bounds,
        heightAt,
        rng,
        level: q.lod,
        theme,
        reach: 8,
        // fuera del cráter (el lago de lava del volcán) y sin tapar el tee
        ok: (x, z, y) => (volcano ? volcano.q(x, z) >= 2.9 : y > waterY + 0.18) && Math.hypot(x - tx0, z - tz0) > 1.2,
      })
    : null;

  // --- flores: una InstancedMesh por especie (assets/flower.js); sin flores si el tema no las trae ---
  const flowerField =
    !isNeon && !volcano && theme.flowers
      ? addFlowers(scene, {
          bounds,
          heightAt,
          rng,
          density: FLOWER_GAME_DENSITY,
          level: q.lod,
          theme,
          reach: FLOWER_REACH,
          // como las flores de antes: ni bajo el agua ni en el cauce, y a ras de suelo algo más lejos de la pista
          ok: (x, z, y, d) =>
            d >= (grounded ? 1.6 : 1.2) && y >= waterY + 0.25 && (!river || river.dist(x, z) >= river.w + 1.1) && Math.hypot(x - tx0, z - tz0) > 1.2 && !blocked(x, z, 0.3),
        })
      : null;

  mark = tagLayer(scene, mark, 'decor');
  // volcán de fondo (lava sin caldera): su sitio y su luz. De su boca sale la erupción; la montaña se crea al final
  let backVolcano = null;
  if (volcano) volcanoShell(scene, course, volcano, animated);
  else if (theme.lava) backVolcano = backVolcanoSite(scene, bounds, heightAt, animated);
  // montañas lejanas: las de la familia lush (meadowDay) como antes; el resto, con su ficha (themeDecor.js) y las 96 tiradas del antiguo
  mark = scene.children.length;
  if (lush && theme.mountains) lushMountains(scene, theme.mountains, theme.skyHorizon, rng);
  else if (theme.mountains) replaceDraws(96, look.mountains && (() => makeMountains({ rng, level: q.lod, style: look.mountains })));
  tagLayer(scene, mark, 'backdrop');

  // --- nubes ---
  // las lisas de la familia lush; las del resto de temas son las de assets/nubesDecor.js
  if (theme.clouds && lush) {
    const cloudDetail = [2, 3, 4][q.lod];
    const clouds = [];
    // decorado suave: nubes lisas y altas, que no se apoyan en el horizonte
    const lushCloudMat = new THREE.MeshLambertMaterial({ color: theme.clouds, emissive: theme.clouds, emissiveIntensity: 0.55, vertexColors: true });
    for (let i = 0; i < 12; i++) {
      const g = makeLushCloud(rng, lushCloudMat, cloudDetail);
      const a = rng() * Math.PI * 2, r = 55 + rng() * 55;
      g.position.set(Math.cos(a) * r, 24 + rng() * 16, Math.sin(a) * r);
      g.userData.speed = 0.4 + rng() * 0.6;
      clouds.push(g);
      scene.add(g);
    }
    animated.push((t, dt) => {
      for (const cl of clouds) {
        cl.position.x += cl.userData.speed * dt;
        if (cl.position.x > 120) cl.position.x = -120;
      }
    });
  } else if (theme.clouds && !isNeon) {
    // tiradas de cada una de las 12 nubes de antes: cuántos bultos, 3 por bulto, y ángulo, radio, altura y velocidad
    const oldDraws = () => 3 * (3 + Math.floor(rng() * 4)) + 4;
    for (let i = 0; i < 11; i++) skipDraws(rng, oldDraws());
    replaceDraws(oldDraws(), look.clouds && (() => makeDecorClouds({
      rng, level: q.lod, style: look.clouds, sunDir: theme.sunDir,
      center: [(bounds.minX + bounds.maxX) / 2, (bounds.minZ + bounds.maxZ) / 2],
    })));
  }

  // mar de nubes (assets/marNubes.js): debajo y alrededor de un hoyo que flota. Con capa propia: el modelo no lo oculta
  if (theme.cloudSea) {
    const sea = makeCloudSea({
      rng, level: q.lod, style: theme.cloudSea, horizon: theme.skyHorizon, sunDir: theme.sunDir,
      center: [(bounds.minX + bounds.maxX) / 2, (bounds.minZ + bounds.maxZ) / 2],
    });
    sea.group.userData.gcbLayer = 'cloudsea';
    addDecor(sea);
  }
  // manto de niebla por debajo de la pista (assets/marNiebla.js; nada en Bajo). La misma capa: alrededor, no sale en el minimapa
  if (theme.mistSea) {
    const mist = makeMistSea({ rng, level: q.lod, style: theme.mistSea, center: [(bounds.minX + bounds.maxX) / 2, (bounds.minZ + bounds.maxZ) / 2], still: reducedMotion() });
    if (mist) mist.group.userData.gcbLayer = 'cloudsea';
    addDecor(mist);
  }

  if (theme.stars) {
    // las 500 estrellas de antes: 2 tiradas cada una
    replaceDraws(1000, look.stars && (() => makeStars({ rng, level: q.lod, style: look.stars })));
    if (!isNeon) {
      const moon = new THREE.Mesh(new THREE.SphereGeometry(6, 24, 16), new THREE.MeshBasicMaterial({ color: 0xf4f1dc, fog: false }));
      moon.position.copy(sunDir).multiplyScalar(160);
      scene.add(moon);
    }
  }

  // motas: luciérnagas, neón, brasas u hojas; sin motas, la nieve que cae (los de antes: 3 tiradas por punto)
  if (theme.floaters) {
    replaceDraws(3 * theme.floaters.count, look.motes && (() => makeMotes({ rng, level: q.lod, style: look.motes })));
  } else if (theme.snowfall) {
    replaceDraws(3 * 600, look.snow && (() => makeMotes({ rng, level: q.lod, style: look.snow })));
  }

  // montañas de los temas sin fondo de antes (propuestas aprobadas): una tirada, al final, para no mover el decorado de antes
  mark = scene.children.length;
  if (!theme.mountains && look.mountains) addDecor(makeMountains({ rng, level: q.lod, style: look.mountains }));
  tagLayer(scene, mark, 'backdrop');

  // erupción (assets/eruption.js): columna de ceniza y brasas sobre el cráter; solo volcán y caldera.
  // Va al final: su única tirada del rng no mueve el decorado de antes. Sin luces ni física.
  let eruption = null;
  if (theme.eruption) {
    const from = volcano ? { center: [volcano.cx, volcano.cz], radius: 9, base: RIM } : backVolcano.eruption;
    eruption = makeEruption({ rng, ...from, level: q.lod, wind: [1, 0.3] });
    scene.add(eruption.group);
    animated.push((t) => eruption.update(t));
  }
  // lago de lava (V3): disco del cráter (caldera) o plano de la lava (volcano). Va al final, tras la erupción, para
  // que su tirada no mueva el decorado de antes. Una malla y el humo de puntos (2 llamadas).
  let lavaLake = null;
  if (volcano) {
    // humo solo sobre lava: el lago que asoma alrededor de la pista y los canales de lava de la pista
    const smokeAt = (x, z) => lavaSurfaceAt(course, x + volcano.cx, z + volcano.cz, theme.waterLevel);
    lavaLake = makeVolcanicLake(rng, q.lod, { shape: 'disc', rx: volcano.rx, rz: volcano.rz, smokeAt });
    lavaLake.position.set(volcano.cx, theme.waterLevel, volcano.cz);
  } else if (theme.lava && (!grounded || river)) {
    // aquí la lava asoma donde el terreno baja de su altura
    const smokeAt = (x, z) => (heightAt(x, z) < theme.waterLevel - 0.1 ? lavaSurfaceAt(course, x, z, theme.waterLevel) : null);
    lavaLake = makeVolcanicLake(rng, q.lod, { shape: 'plane', rx: size / 2, rz: size / 2, smokeAt });
    lavaLake.position.y = theme.waterLevel;
  }
  if (lavaLake) {
    scene.add(lavaLake);
    animated.push((t) => setVolcanicLakeTime(t));
  }

  mark = scene.children.length;
  // farolillos y guirnalda: los de antes no tiraban, así que su tirada (una cada uno) va lo último
  if (theme.lanterns && look.lanterns) addDecor(makeLanterns({ rng, spots: lanternSpots, level: q.lod, style: look.lanterns }));
  // antorchas: sitios fijos en tierra firme (0 tiradas) y una tirada del rng; sin luces (fase F2)
  if (theme.torches && look.torches) {
    const dry = (x, z) => heightAt(x, z) >= waterY + TORCH_DRY && (!river || river.dist(x, z) > river.w + 0.8) && !blocked(x, z, 0.8);
    const spots = torchSpots(course, look.torches, dry).map(([x, z]) => ({ x, y: heightAt(x, z), z }));
    addDecor(makeTorches({ rng, spots, level: q.lod, style: look.torches }));
  }
  // volcán de fondo: su tirada va lo último, para que la erupción y el lago de lava salgan igual
  if (backVolcano && look.backVolcano) {
    const mountain = makeBackVolcano({ rng, level: q.lod, style: look.backVolcano });
    mountain.group.position.set(...backVolcano.at);
    mountain.group.userData.gcbLayer = 'backdrop';
    addDecor(mountain);
  }
  if (theme.festoon && look.festoon) addDecor(makeFestoon({ rng, spots: festoonPosts, level: q.lod, style: look.festoon }));

  bakeStatic(decor, scene, { center: new THREE.Vector3((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ) / 2) });
  tagLayer(scene, mark, 'decor'); // farolillos, antorchas, guirnalda y el decorado horneado
  return {
    sun,
    sunDir,
    sunDist,
    shadowAnchor,
    river,
    // altura del terreno dibujado (solo dibujo y decorado; la física no la usa)
    heightAt,
    // ball: posición dibujada de la bola (la usa el recorte de la copa del roble; sin ella, solo el rincón)
    update: (t, dt, ball) => animated.forEach((f) => f(t, dt, ball)),
    // trozos de hierba y de flores lejanos: fuera
    lod: (cam) => {
      grassField?.update(cam);
      ashField?.update(cam);
      flowerField?.update(cam);
      // carrera: el agua y los peces quedan bajo el modelo (capa 'terrain' oculta): no se mueven para nadie
      if (fish && (!course.race || fish.group.visible)) {
        // oculta el pez a > FISH_FAR y, con la cámara, el gancho automático la reutiliza
        fish.update(undefined, cam);
        // ondas de salpicadura: los saltos de los últimos RIPPLE_WINDOW s de todos los grupos de peces, UNA llamada
        // que reemplaza (setRipples no fusiona); la vuelta de la hora del viento la resuelve el intervalo
        const t = windShared.uWind.value.w;
        water?.setRipples(fish.splashEvents(((t - RIPPLE_WINDOW) % WIND_WRAP + WIND_WRAP) % WIND_WRAP, t), t);
      }
    },
    dispose: () => {
      fish?.dispose();
      water?.setRipples([]); // el material es compartido: sin anillos colgados del hoyo anterior
      water?.dispose();
      fish = water = null;
      ascii?.dispose(); // sus geometrías y materiales; el atlas de glifos es compartido
      ascii = null;
      cyber?.city.dispose(); // sus geometrías y materiales; la fachada es compartida
      cyber = null;
      // terreno neón: su material es de este hoyo (la rejilla es compartida y se queda)
      if (isNeon && terrain) {
        terrain.geometry.dispose();
        terrain.material.dispose();
        terrain = null;
      }
      decorParts.forEach((part) => part.dispose());
      decorParts.length = 0;
      grassField?.dispose();
      ashField?.dispose();
      flowerField?.dispose();
      if (lavaLake) {
        lavaLake.parent?.remove(lavaLake);
        lavaLake.traverse((o) => o.geometry?.dispose());
        lavaLake = null;
      }
      if (eruption) {
        eruption.group.parent?.remove(eruption.group);
        eruption.dispose();
        eruption = null;
      }
    },
  };
}

/**
 * Olas en el sombreador: el agua sube y baja con dos ondas cruzadas y una
 * franja de espuma clara donde toca la orilla (agua poco profunda = cerca de
 * la costa, que aquí se aproxima con el ruido de las olas).
 */
function waterShader(material) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = windUniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vWave;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float w1 = sin(position.x * 0.35 + uTime * 1.3) * 0.08;
        float w2 = cos(position.z * 0.4 + uTime * 1.1) * 0.08;
        float w3 = sin((position.x + position.z) * 0.9 + uTime * 2.1) * 0.025;
        transformed.y += w1 + w2 + w3;
        vWave = (w1 + w2 + w3) * 5.0;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWave;')
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        // crestas más claras
        gl_FragColor.rgb += vec3(0.12, 0.16, 0.18) * smoothstep(0.35, 0.8, vWave);`,
      );
  };
  material.customProgramCacheKey = () => 'water';
}

// viento (assets/wind.js): el tronco se dobla, la copa además se balancea y aletea;
// los cocos van con el tronco (misma capa) para no despegarse de la palmera
const leafMats = [0x2f9e44, 0x3bb54a, 0x25803a, 0x4cc25a].map((color) => applyWind(new THREE.MeshLambertMaterial({ color, flatShading: true }), { layer: 'canopy' }));
const trunkMat = applyWind(new THREE.MeshLambertMaterial({ color: 0x8b5a2b, flatShading: true }), { layer: 'trunk' });
const snowMat = applyWind(new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), { layer: 'canopy' });
const frondMat = applyWind(new THREE.MeshLambertMaterial({ color: 0x3bb54a, side: THREE.DoubleSide, flatShading: true }), { layer: 'leaf' });
const cocoMat = applyWind(new THREE.MeshLambertMaterial({ color: 0x6b4423, flatShading: true }), { layer: 'trunk' });
const cactusMat = new THREE.MeshLambertMaterial({ color: 0x4f9e3c, flatShading: true });
const deadMat = new THREE.MeshLambertMaterial({ color: 0x3a2a26, flatShading: true });
const mesaMat = new THREE.MeshLambertMaterial({ color: 0xb8653a, flatShading: true });

function shadowAll(g) {
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return g;
}

// Árbol redondo del decorado natural (assets/roundTree.js). Medido sobre 100 semillas:
// el viejo (makeTree 'round', ya con su escala x0,8-1,7) mide de media 2,2 m de alto y 2,2 m
// de ancho; el nuevo sin escalar mide ~2,4 m de alto (1,9-3,3 según variante) y ~2,2 m de ancho.
// ROUND_TREE_SCALE x (0,8..1,25) lo deja en ~2,2 m de alto de media (1,5-4,1 m): el mismo
// peso visual en el paisaje, con menos dispersión (las variantes ya varían la altura).
/** Modo carrera: los árboles se agrandan a la escala de sus edificios (el árbol del motor mide ~4 m; un árbol real de parque, 9-12 m). */
export const RACE_TREE_SCALE = 2.3;
export const RACE_SHRUB_SCALE = 1.6;
export const ROUND_TREE_SCALE = 0.95;
// los robles del hoyo (course.trees): con la semilla 9173 y la escala 3,2 el tronco mide ~0,48 m de radio a 0,5 m de altura
const OAK_SEED = 9173;
const OAK_SCALE_PER_R = 6.4;
const NATURE_LEAVES = [0x2f9e44, 0x3bb54a, 0x25803a, 0x4cc25a]; // hojas del decorado viejo cuando el tema no trae paleta

/** Paleta del árbol redondo para un tema: sus hojas (o las verdes de siempre) y la corteza por defecto. */
export function roundTreePalette(theme) {
  return { leaves: theme?.leaves?.length ? theme.leaves : NATURE_LEAVES, bark: theme?.bark };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Coloca un árbol redondo. Gasta SIEMPRE tres tiradas del rng del hoyo (escala, giro y semilla)
 * y la forma sale de un generador propio: el resto del decorado no depende de la calidad ni de la variante.
 * level: 0/1/2 (quality().lod; de lejos un punto menos) o 'low'|'medium'|'high'.
 */
export function makeNatureRoundTree(rng, x, y, z, theme, level = quality().lod) {
  const s = ROUND_TREE_SCALE * (0.8 + rng() * 0.45);
  const rot = rng() * Math.PI * 2;
  const seed = Math.floor(rng() * 4294967296);
  const { leaves, bark } = roundTreePalette(theme);
  const g = makeRoundTree(mulberry32(seed), level, bark === undefined ? { leaves } : { leaves, bark });
  g.position.set(x, y - 0.05, z);
  g.scale.setScalar(s);
  g.rotation.y = rot;
  g.userData.swayRoot = true;
  return g;
}

// Pino del decorado natural (assets/pine.js). Medido sobre 100 semillas: el viejo (makeTree 'pine', con su
// escala x0,8-1,7) mide de media 2,37 m de alto y 2,32 de ancho; el nuevo, con el factor x0,8-1,25 y sin
// PINE_SCALE, 3,12 m de alto y 2,41 de ancho. 0,76 iguala la altura media (~2,37 m; ancho ~1,84: más esbelto).
export const PINE_SCALE = 0.76;

/** Paleta del pino: las hojas del tema (el pino las oscurece a verde de pino) o las suyas por defecto. */
export function pinePaletteOpts(theme) {
  const o = {};
  if (theme?.leaves?.length) o.leaves = theme.leaves;
  if (theme?.bark !== undefined) o.bark = theme.bark;
  return o;
}

/**
 * Coloca un pino. Gasta SIEMPRE tres tiradas del rng del hoyo (escala, giro y semilla);
 * la forma sale de un generador propio, sin depender de la calidad.
 */
export function makeNaturePine(rng, x, y, z, theme, level = quality().lod) {
  const s = PINE_SCALE * (0.8 + rng() * 0.45);
  const rot = rng() * Math.PI * 2;
  const seed = Math.floor(rng() * 4294967296);
  const g = makePine(mulberry32(seed), level, pinePaletteOpts(theme));
  g.position.set(x, y - 0.05, z);
  g.scale.setScalar(s);
  g.rotation.y = rot;
  g.userData.swayRoot = true;
  return g;
}

// Palmera del decorado natural (assets/palm.js). Medido sobre 100 semillas: la vieja (makeTree palm, escala x0,8-1,7) mide de media 2,64 m de alto y 2,84 de ancho;
// la nueva con PALM_SCALE 1 y factor x0,8-1,25, 4,12 de alto y 3,33 de ancho. 0,64 iguala la altura media (ancho ~2,13).
export const PALM_SCALE = 0.64;

/** Paleta de la palmera: hojas y corteza del tema, o las suyas por defecto. */
export function palmPaletteOpts(theme) {
  const o = {};
  if (theme?.leaves?.length) o.leaves = theme.leaves;
  if (theme?.bark !== undefined) o.bark = theme.bark;
  return o;
}

/**
 * Coloca una palmera. Gasta SIEMPRE tres tiradas del rng del hoyo (escala, giro y semilla);
 * la forma (variante incluida) sale de un generador propio, sin depender de la calidad.
 */
export function makeNaturePalm(rng, x, y, z, theme, level = quality().lod) {
  const s = PALM_SCALE * (0.8 + rng() * 0.45);
  const rot = rng() * Math.PI * 2;
  const seed = Math.floor(rng() * 4294967296);
  const g = makePalm(mulberry32(seed), level, palmPaletteOpts(theme));
  g.position.set(x, y - 0.05, z);
  g.scale.setScalar(s);
  g.rotation.y = rot;
  g.userData.swayRoot = true;
  return g;
}

// Arbusto del decorado natural (assets/shrub.js, mediterráneo de 4 formas). Medido sobre 200 semillas con rng bien repartido
// (mulberry32, como en el juego), caja girada, alto x ancho medios: el viejo liso (makeLushBush) 0,72 x 1,61 m; el facetado
// (makeBush) 1,08 x 1,33; el nuevo con SHRUB_SCALE 1 y factor x0,8-1,25, 1,02 x 1,43 (el alto ~1,4 m, el bajo ~0,6 m).
// Con 1 las dos medidas quedan entre las de los dos viejos: no hace falta escalar.
export const SHRUB_SCALE = 1;

/** Paleta del arbusto: las hojas del tema o las suyas por defecto. */
export function shrubPaletteOpts(theme) {
  const o = {};
  if (theme?.leaves?.length) o.leaves = theme.leaves;
  return o;
}

/**
 * Coloca un arbusto. Gasta SIEMPRE tres tiradas del rng del hoyo (escala, giro y semilla);
 * la forma (variante incluida) sale de un generador propio, sin depender de la calidad.
 */
export function makeNatureShrub(rng, x, y, z, theme, level = quality().lod) {
  const s = SHRUB_SCALE * (0.8 + rng() * 0.45);
  const rot = rng() * Math.PI * 2;
  const seed = Math.floor(rng() * 4294967296);
  const g = makeShrub(mulberry32(seed), level, shrubPaletteOpts(theme));
  g.position.set(x, y - 0.04, z);
  g.scale.setScalar(s);
  g.rotation.y = rot;
  g.userData.swayRoot = true;
  return g;
}

// Flores del decorado natural (assets/flower.js). El campo nuevo saca 3-4,6 veces más flores que el viejo con la
// misma densidad (Alto 88 frente a 29 en el laboratorio); FLOWER_GAME_DENSITY es la fracción del tope de la calidad
// (FLOWER_MAX 200/320/420) que se pide en el juego. AJUSTABLE: 0,13 deja la cantidad media aceptada igual a la de las
// flores viejas (medido en 5 semillas x los 5 hoyos con flores: viejo 25,6/41,8/56,4 en Bajo/Medio/Alto).
export const FLOWER_GAME_DENSITY = 0.13;
export const FLOWER_REACH = 12; // m desde la pista (el viejo `place` llegaba a 12)

// Rocas del decorado natural (assets/rock.js). Escalas medidas (ancho x alto medios, caja precisa, Medio) frente al viejo:
// makeRock(size 1) 1,28 x 1,19 m, size 0,7 0,93 x 0,87, grupo de 3 (size 0,45) 1,23 x 0,69; makeLushRock 1,31 x 0,83;
// rockpile 3,21 x 2,90. Sin escalar el canto mide 0,93 x 0,68 m, la losa 1,28 x 0,19, el grupo 1,46 x 0,55 y el montón
// 2,52 x 2,11. Escalas: canto 1,4 (1,30 x 0,93), losa 1 (queda baja a propósito), grupo 0,85 (1,23 x 0,46), montón 1,3 (3,28 x 2,74).
export const ROCK_SCALE = { boulder: 1.4, slab: 1, group: 0.85, pile: 1.3 };
export const ROCK_PILE_MIN_D = 3.4; // m mínimos de la pista al centro de un montón (radio máx. medido 2,68 m + 0,7 m de margen)
export const ROCK_SLAB_SHARE = 0.3; // de las rocas sueltas, la parte que son losas planas (el resto, cantos rodados)
export const ROCK_RIVER_FACTOR = 0.7; // las piedras de la orilla del río, como el `size` 0,7 de antes
export const ROCK_JITTER = [0.85, 1.15]; // variación de tamaño por roca
export const ROCK_RNG_DRAWS = 1; // tiradas del rng del hoyo por roca (la semilla de su rng propio)

/** Piedra del tema: arenisca en suelo de arena (cañón, playa), pelada en nieve y ceniza, gris (con musgo si el tema es verde) en hierba. */
export function rockMaterialOf(theme) {
  const ground = floraOf(theme).ground;
  return ground === 'sand' ? 'sandstone' : ground === 'grass' ? 'gray' : 'bare';
}

/**
 * Coloca una roca de assets/rock.js. kind: 'rock' (canto rodado o losa, al azar), 'group' o 'pile' (el `rockpile`).
 * Gasta SIEMPRE una tirada del rng del hoyo (ROCK_RNG_DRAWS): la semilla del rng propio de la roca, que decide
 * tipo, giro, tamaño y forma (la roca gasta 259 tiradas propias). factor escala el tamaño (orilla del río).
 */
export function makeNatureRock(rng, x, y, z, theme, level = quality().lod, kind = 'rock', factor = 1) {
  const seed = Math.floor(rng() * 4294967296);
  const r = mulberry32(seed);
  const type = kind === 'rock' ? (r() < ROCK_SLAB_SHARE ? 'slab' : 'boulder') : kind;
  const rot = r() * Math.PI * 2;
  const jitter = ROCK_JITTER[0] + r() * (ROCK_JITTER[1] - ROCK_JITTER[0]);
  const g = makeStoneRock(r, level, { type, theme: roundTreePalette(theme), sceneTheme: theme, material: rockMaterialOf(theme) });
  g.position.set(x, y - 0.04, z);
  g.scale.setScalar(ROCK_SCALE[type] * jitter * factor);
  g.rotation.y = rot;
  return g;
}

// Especiales del decorado natural (assets/specials.js). Medido sobre 100 semillas (Medio, sin escalar; el viejo ya con su x0,8-1,7):
// (rng bien repartido, caja girada a 0) pino nevado viejo 3,46 m de alto, nuevo con SCALE 1 y factor x0,8-1,25 4,08; cactus viejo 2,30, nuevo 2,35; árbol seco viejo 2,38, nuevo 2,13.
// Las escalas igualan la altura media (el factor x0,8-1,25 por árbol ya la reparte).
export const SNOW_PINE_SCALE = 0.85;
export const CACTUS_SCALE = 0.97;
export const DEAD_TREE_SCALE = 1.115;

function makeNatureSpecial(make, scale, opts) {
  return (rng, x, y, z, theme, level = quality().lod) => {
    const s = scale * (0.8 + rng() * 0.45);
    const rot = rng() * Math.PI * 2;
    const seed = Math.floor(rng() * 4294967296);
    const g = make(mulberry32(seed), level, opts(theme));
    g.position.set(x, y - 0.05, z);
    g.scale.setScalar(s);
    g.rotation.y = rot;
    g.userData.swayRoot = true;
    return g;
  };
}

/** Coloca un pino nevado (paleta del tema, como el pino). Gasta SIEMPRE tres tiradas del rng del hoyo (escala, giro, semilla). */
export const makeNatureSnowPine = makeNatureSpecial(makeSnowPine, SNOW_PINE_SCALE, pinePaletteOpts);
/** Coloca un cactus. Gasta SIEMPRE tres tiradas del rng del hoyo. */
export const makeNatureCactus = makeNatureSpecial(makeCactus, CACTUS_SCALE, () => ({}));
/** Coloca un árbol seco. Gasta SIEMPRE tres tiradas del rng del hoyo. */
export const makeNatureDeadTree = makeNatureSpecial(makeDeadTree, DEAD_TREE_SCALE, () => ({}));
/** Árbol calcinado y roca volcánica (V2, assets/volcanic.js): en lava y caldera sustituyen al árbol seco y al montón. */
export const makeNatureVolcanicTree = makeNatureSpecial(makeVolcanicTree, 1, () => ({}));
export const makeNatureVolcanicRock = makeNatureSpecial(makeVolcanicRock, 2.2, () => ({}));

/** Sitio de una planta sin su malla: las tres tiradas del rng del hoyo (escala, giro y semilla) y nada que dibujar. */
function barePlant(rng) {
  rng();
  rng();
  rng();
  return new THREE.Group();
}

/** Lo mismo con una roca: su tirada (ROCK_RNG_DRAWS). */
function bareRock(rng) {
  rng();
  return new THREE.Group();
}

/** Árbol nuevo para el tipo pedido ('round', 'pine', 'palm', 'snowpine', 'cactus', 'deadtree' o el montón 'rockpile'); null si el tipo sigue siendo el viejo. */
export function natureTree(kind, rng, x, y, z, theme, level) {
  if (kind === 'round') return makeNatureRoundTree(rng, x, y, z, theme, level);
  if (kind === 'pine') return makeNaturePine(rng, x, y, z, theme, level);
  if (kind === 'palm') return makeNaturePalm(rng, x, y, z, theme, level);
  if (kind === 'snowpine') return makeNatureSnowPine(rng, x, y, z, theme, level);
  if (kind === 'cactus') return makeNatureCactus(rng, x, y, z, theme, level);
  if (kind === 'deadtree') return theme.lava ? makeNatureVolcanicTree(rng, x, y, z, theme, level) : makeNatureDeadTree(rng, x, y, z, theme, level);
  if (kind === 'rockpile') return theme.lava ? makeNatureVolcanicRock(rng, x, y, z, theme, level) : makeNatureRock(rng, x, y, z, theme, level, 'pile');
  return null;
}

export function makeTree(kind, rng, x, y, z, leaves = leafMats) {
  const g = new THREE.Group();
  const s = 0.8 + rng() * 0.9;
  const leaf = leaves[Math.floor(rng() * leaves.length)];
  if (kind === 'pine') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.18, 0.9, 8), trunkMat);
    trunk.position.y = 0.45;
    g.add(trunk);
    // cuatro pisos de ramas con el borde dentado
    for (let i = 0; i < 4; i++) {
      const cone = new THREE.Mesh(jaggedCone(1.05 - i * 0.22, 0.95, 12, rng), leaf);
      cone.position.y = 0.95 + i * 0.48;
      cone.rotation.y = rng() * 6;
      g.add(cone);
    }
  } else if (kind === 'palm') {
    let py = 0, px = 0;
    const lean = (rng() - 0.5) * 0.25;
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.11 - i * 0.008, 0.14 - i * 0.008, 0.5, 8), trunkMat);
      seg.position.set(px, py + 0.25, 0);
      seg.rotation.z = -lean * i * 0.4;
      g.add(seg);
      py += 0.48;
      px += lean * i * 0.2;
    }
    for (let i = 0; i < 8; i++) {
      const fr = new THREE.Mesh(new THREE.ConeGeometry(0.25, 1.8, 4, 3, true), frondMat);
      fr.scale.set(1, 1, 0.25);
      const pivot = new THREE.Group();
      pivot.position.set(px, py, 0);
      pivot.rotation.y = (i / 8) * Math.PI * 2;
      fr.position.set(0.8, -0.25, 0);
      fr.rotation.set(0, 0, -1.9);
      pivot.add(fr);
      g.add(pivot);
    }
    for (let k = 0; k < 3; k++) {
      const coco = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1), cocoMat);
      coco.position.set(px + Math.cos(k * 2.1) * 0.12, py - 0.12, Math.sin(k * 2.1) * 0.12);
      g.add(coco);
    }
  } else if (kind === 'snowpine') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.8, 6), trunkMat);
    trunk.position.y = 0.4;
    g.add(trunk);
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(jaggedCone(1 - i * 0.25, 1.1, 12, rng), leafMats[2]);
      cone.position.y = 1 + i * 0.6;
      const snow = new THREE.Mesh(jaggedCone(0.62 - i * 0.15, 0.55, 12, rng), snowMat);
      snow.position.y = 1.3 + i * 0.6;
      g.add(cone, snow);
    }
  } else if (kind === 'cactus') {
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 1.4, 6, 12), cactusMat);
    body.position.y = 0.9;
    g.add(body);
    for (const side of [-1, 1]) {
      if (rng() < 0.3) continue;
      const h = 0.7 + rng() * 0.5;
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.5, 6, 10), cactusMat);
      arm.position.set(side * 0.45, h + 0.25, 0);
      const elbow = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.25, 6, 10), cactusMat);
      elbow.rotation.z = Math.PI / 2;
      elbow.position.set(side * 0.28, h, 0);
      g.add(arm, elbow);
    }
  } else if (kind === 'deadtree') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 1.8, 5), deadMat);
    trunk.position.y = 0.9;
    g.add(trunk);
    for (let i = 0; i < 3; i++) {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.8, 4), deadMat);
      const a = (i / 3) * Math.PI * 2 + rng();
      br.position.set(Math.cos(a) * 0.25, 1.2 + i * 0.2, Math.sin(a) * 0.25);
      br.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
      g.add(br);
    }
  } else if (kind === 'rockpile') {
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(lumpy(new THREE.IcosahedronGeometry(0.6 + rng() * 0.6, 1), rng, 0.18), mesaMat);
      r.position.set((rng() - 0.5) * 1.2, 0.3 + i * 0.5, (rng() - 0.5) * 1.2);
      r.scale.y = 0.7;
      g.add(r);
    }
  } else {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.18, 1.2, 8), trunkMat);
    trunk.position.y = 0.6;
    g.add(trunk);
    // dos ramas y una copa de varias bolas abultadas
    for (const side of [-1, 1]) {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 0.6, 6), trunkMat);
      br.position.set(side * 0.18, 1.05, 0);
      br.rotation.z = -side * 0.7;
      g.add(br);
    }
    const n = 4 + Math.floor(rng() * 2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng();
      const blob = new THREE.Mesh(lumpy(new THREE.IcosahedronGeometry(0.55 + rng() * 0.3, 1), rng, 0.12), leaf);
      blob.position.set(Math.cos(a) * 0.38, 1.45 + rng() * 0.35, Math.sin(a) * 0.38);
      g.add(blob);
    }
    const crown = new THREE.Mesh(lumpy(new THREE.IcosahedronGeometry(0.7, 1), rng, 0.12), leaf);
    crown.position.y = 1.95;
    g.add(crown);
  }
  g.position.set(x, y - 0.05, z);
  g.scale.setScalar(s);
  g.rotation.y = rng() * Math.PI * 2;
  return shadowAll(g);
}

// Matas de hierba alta alrededor de la pista: varias hojas finas
const tuftMats = new Map();
function makeTuft(rng, x, y, z, theme) {
  if (!tuftMats.has(theme.groundHigh)) tuftMats.set(theme.groundHigh, applyWind(new THREE.MeshLambertMaterial({ color: new THREE.Color(theme.groundHigh).multiplyScalar(0.85), flatShading: true }), { layer: 'grass' }));
  const mat = tuftMats.get(theme.groundHigh);
  const g = new THREE.Group();
  const n = 4 + Math.floor(rng() * 4);
  for (let k = 0; k < n; k++) {
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.3 + rng() * 0.25, 3), mat);
    const a = rng() * Math.PI * 2;
    blade.position.set(Math.cos(a) * 0.06, 0.15, Math.sin(a) * 0.06);
    blade.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
    g.add(blade);
  }
  g.userData.swayRoot = true;
  g.position.set(x, y - 0.02, z);
  return g;
}

/** Cono con el borde de abajo en dientes de sierra (ramas de abeto). */
function jaggedCone(r, h, n, rng) {
  const geo = new THREE.ConeGeometry(r, h, n, 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y > -h / 2 + 0.01) continue;
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = Math.round((a / (Math.PI * 2)) * n) % 2 ? 1.12 : 0.9;
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
    p.setY(i, y - (k > 1 ? 0.08 : 0) - rng() * 0.03);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Abolla una esfera para que parezca roca o copa de árbol, no una pelota. */
function lumpy(geo, rng, amount) {
  const p = geo.attributes.position;
  const seen = new Map();
  for (let i = 0; i < p.count; i++) {
    // los vértices repetidos se mueven igual para no abrir grietas
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!seen.has(key)) seen.set(key, 1 + (rng() - 0.5) * amount * 2);
    const k = seen.get(key);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Gasta `n` tiradas del rng del hoyo sin usarlas (las de un decorado retirado): lo que viene detrás no cambia. */
function skipDraws(rng, n) {
  for (let i = 0; i < n; i++) rng();
}


// Puntos alrededor del contorno de la pista, separados `gap` y a `off` del borde.
function perimeterSpots(course, off, gap) {
  const b = courseBounds(course);
  const pts = [];
  const minX = b.minX - off, maxX = b.maxX + off, minZ = b.minZ - off, maxZ = b.maxZ + off;
  const edge = (ax, az, bx, bz) => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / gap));
    for (let i = 0; i < n; i++) pts.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]);
  };
  edge(minX, maxZ, maxX, maxZ);
  edge(maxX, maxZ, maxX, minZ);
  edge(maxX, minZ, minX, minZ);
  edge(minX, minZ, minX, maxZ);
  return pts;
}

function haloSprite(color, size) {
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDotTexture(), color, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.setScalar(size);
  return halo;
}

/** Punto más cercano del contorno `poly` a (x, z): { x, z, d (distancia), inside (si el punto está dentro) }. */
function nearestOnPoly(poly, x, z) {
  let best = { x, z, d: Infinity }, inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    const len2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1;
    const k = THREE.MathUtils.clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / len2, 0, 1);
    const px = ax + (bx - ax) * k, pz = az + (bz - az) * k, d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { x: px, z: pz, d };
  }
  return { ...best, inside };
}

/**
 * Sitios [x, z] para antorchas: uno cada `gap` metros de contorno. Desde el borde se sale hacia fuera y se toma el
 * primer sitio seco (dry(x, z), también a 0,35 m alrededor) entre `near` y `far` metros. Ninguno queda a menos de
 * `near` de la pista, ni pegado a otro, ni junto al tee (la cámara va detrás). Sin rng: iguales en todas las calidades.
 */
function torchSpots(course, { gap, near, far }, dry) {
  const { outline, tee } = course;
  const firm = (x, z) => [[0, 0], [0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]].every(([a, b]) => dry(x + a, z + b));
  const edges = outline.map(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length];
    return { ax, az, bx, bz, len: Math.hypot(bx - ax, bz - az) };
  });
  const total = edges.reduce((n, e) => n + e.len, 0);
  const count = Math.max(1, Math.round(total / gap));
  const spots = [];
  for (let k = 0; k < count; k++) {
    let s = ((k + 0.5) / count) * total;
    const e = edges.find((edge) => (s <= edge.len ? true : ((s -= edge.len), false))) ?? edges[edges.length - 1];
    const ux = (e.bx - e.ax) / e.len, uz = (e.bz - e.az) / e.len;
    const px = e.ax + ux * s, pz = e.az + uz * s;
    // hacia fuera: el lado de la arista que no es pista
    const side = nearestOnPoly(outline, px - uz * 0.05, pz + ux * 0.05).inside ? -1 : 1;
    for (let d = near; d <= far; d += 0.5) {
      const x = px - uz * side * d, z = pz + ux * side * d;
      const edge = nearestOnPoly(outline, x, z);
      if (edge.inside) break; // ha llegado a otro brazo de la pista
      if (edge.d < near - 1e-6 || !firm(x, z)) continue;
      const crowded = spots.some(([a, b]) => Math.hypot(a - x, b - z) < gap * 0.7);
      if (!crowded && Math.hypot(x - tee[0], z - tee[1]) > 4.5) spots.push([x, z]);
      break;
    }
  }
  return spots;
}

/** Dirección unitaria [dx, dz] de (x, z) al borde de la pista más cercano. */
function faceCourse(course, x, z) {
  const p = nearestOnPoly(course.outline, x, z);
  return p.d > 1e-6 ? [(p.x - x) / p.d, (p.z - z) / p.d] : [1, 0];
}

/**
 * Altura de la lava que se ve en (x, z), medida desde el lago (que está en `lakeY`), o null si ahí no hay lava o está a
 * menos de VOLCANIC_SMOKE_MARGIN de algo que no lo es: el lago, fuera de la pista; y los canales, dentro de ella.
 */
function lavaSurfaceAt(course, x, z, lakeY) {
  const onTier = (course.tiers ?? []).some((t) => {
    const p = nearestOnPoly(t.poly, x, z);
    return p.inside || p.d < VOLCANIC_SMOKE_MARGIN;
  });
  if (onTier) return null;
  const edge = nearestOnPoly(course.outline, x, z);
  if (!edge.inside) return edge.d >= VOLCANIC_SMOKE_MARGIN ? 0 : null;
  const inChannel = (course.lava ?? []).some((l) => {
    const p = nearestOnPoly(l.poly, x, z);
    return p.inside && p.d >= VOLCANIC_SMOKE_MARGIN;
  });
  return inChannel ? LAVA_CHANNEL_Y - lakeY : null;
}

// Luz de un farolillo (fase F2: la misma de siempre), donde cuelga el papel (assets/farolillos.js)
function lanternLight(spot, colors) {
  const g = new THREE.Group();
  const light = new THREE.PointLight(colors[spot.i % colors.length], 3.2, 6.5, 1.4);
  g.add(light);
  g.userData = { light, base: light.intensity, phase: spot.i * 1.7 };
  g.position.set(...lanternHang(spot));
  return g;
}


// El volcán del hoyo de la caldera: pared de dentro (que se ve desde la cámara
// de magma) con cascadas de lava, borde del cráter y ladera de fuera, recortada
// en terraza donde va el sendero (las zonas elevadas del hoyo).
function volcanoShell(scene, course, v, animated) {
  const { cx, cz, rx, rz } = v;
  // ruido de la roca, igual en los vértices repetidos
  const lumpy = (x, z, y, amp) => 1 + (noise(x * 2.2 + 5, z * 2.2 + y * 0.18) - 0.5) * amp + (noise(x * 7, z * 7 + y * 0.6) - 0.5) * amp * 0.3;
  const emissive = (mat, k) => {
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor * smoothstep(0.35, 0.6, vColor.r - vColor.b) * ${k.toFixed(2)};`,
      );
    };
  };
  const rock = new THREE.Color(0x241b1d), hot = new THREE.Color(0xff5a14), c = new THREE.Color();

  // pared de dentro: de debajo del lago hasta el borde, abriéndose un poco
  const bottom = -5, H = RIM - bottom;
  const inner = new THREE.CylinderGeometry(1.08, 1, H, 120, 16, true).toNonIndexed();
  let pos = inner.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = y > H / 2 - 0.01 ? 1 : lumpy(x, z, y, 0.16);
    pos.setXYZ(i, x * rx * k, y + (y > H / 2 - 0.01 ? 0 : (noise(x * 3, z * 3) - 0.5) * 1.2), z * rz * k);
  }
  // cascadas de lava: franjas que bajan; color por vértice para que sean suaves
  const falls = [0.35, 1.3, 2.15, 3.4, 4.2, 5.05, 5.8];
  let colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const a = Math.atan2(z / rz, x / rx) + Math.PI;
    const h = (y + H / 2) / H;
    const fall = falls.some((f, j) => Math.abs(((a - f + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.03 && h < 0.55 + (j % 3) * 0.13);
    c.copy(rock).offsetHSL(0, 0, (noise(x * 0.4, z * 0.4 + y * 0.3) - 0.5) * 0.06 + h * 0.03);
    if (fall) c.copy(hot).lerp(new THREE.Color(0xffc040), 0.2 + noise(y * 0.5, a * 3) * 0.3);
    else if (h < 0.3) c.lerp(hot, (0.3 - h) * 1.6);
    c.toArray(colors, i * 3);
  }
  inner.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  inner.computeVertexNormals();
  const innerMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, side: THREE.BackSide });
  emissive(innerMat, 1.4);
  const wall = new THREE.Mesh(inner, innerMat);
  wall.position.set(cx, bottom + H / 2, cz);

  // ladera de fuera: anillo de rejilla del borde (q = 1.08·1.12) al pie
  const NA = 160, NR = 34, Q0 = 1.08, Q1 = 1.22, Q2 = 3;
  const opos = [], ocol = [], idx = [];
  for (let j = 0; j <= NR; j++) {
    for (let i = 0; i <= NA; i++) {
      const a = (i / NA) * Math.PI * 2;
      const qq = Q0 + (j / NR) * (Q2 - Q0);
      // el labio del cráter es una cresta: sube desde la pared de dentro y luego baja la ladera
      let y = qq < Q1 ? RIM + Math.sin(((qq - Q0) / (Q1 - Q0)) * Math.PI) * 0.6 : v.slope(qq);
      const k = j === 0 ? 1 : lumpy(Math.cos(a) * 3, Math.sin(a) * 3, qq * 4, 0.1);
      let x = cx + Math.cos(a) * rx * qq * k, z = cz + Math.sin(a) * rz * qq * k;
      y += j === 0 ? 0 : (noise(x * 0.35, z * 0.35) - 0.5) * 1.6;
      // terraza del sendero: la montaña se recorta por debajo de la zona elevada
      for (const t of course.tiers ?? []) {
        const near = t.poly.some(([px, pz]) => Math.hypot(px - x, pz - z) < 6) || pointInPoly(t.poly, x, z);
        // (sin tocar el borde del cráter: detrás de la cueva queda la pared de roca)
        if (near && qq > 1.3 && distPoly(t.poly, x, z) < 1.4 && y > t.h - 0.3) y = t.h - 0.3 - Math.max(0, distPoly(t.poly, x, z) - 1) * 2;
      }
      opos.push(x, y, z);
      // vetas de lava que bajan por la ladera
      const flow = [0.9, 2.6, 4.1, 5.4].some((f) => Math.abs(((a - f + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.02 + noise(qq * 3, f) * 0.03) && qq < 2.3;
      c.copy(rock).offsetHSL(0, 0, (noise(x * 0.5, z * 0.5) - 0.5) * 0.08);
      if (flow || qq < Q1 - 0.05) c.copy(hot).lerp(new THREE.Color(0xffb040), noise(x, z) * 0.4);
      ocol.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) {
    const a = j * (NA + 1) + i, b = a + NA + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  let outer = new THREE.BufferGeometry();
  outer.setAttribute('position', new THREE.Float32BufferAttribute(opos, 3));
  outer.setAttribute('color', new THREE.Float32BufferAttribute(ocol, 3));
  outer.setIndex(idx);
  outer = outer.toNonIndexed();
  outer.computeVertexNormals();
  // solo la cara de fuera: con la cámara dentro de la roca (la bola cruzando por
  // el tubo) la montaña no tapa la vista
  const outerMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
  emissive(outerMat, 1.2);
  const mountain = new THREE.Mesh(outer, outerMat);
  mountain.receiveShadow = true;
  scene.add(wall, mountain);

  // el cráter brilla arriba y el lago ilumina la cámara desde abajo
  const glow = haloSprite(0xff7a2a, 30);
  glow.position.set(cx, RIM + 4, cz);
  glow.material.opacity = 0.3;
  const under = new THREE.PointLight(0xff5a14, 8, 40, 1.4);
  under.position.set(cx, -0.2, cz);
  // (el humo viejo de 10 icosaedros se quitó: lo sustituye la erupción nueva, eruption.js)
  scene.add(glow, under);
  animated.push((t) => {
    under.intensity = 8 + Math.sin(t * 1.9) * 1.5 + Math.sin(t * 5.3) * 0.6;
    glow.material.opacity = 0.26 + Math.sin(t * 0.8) * 0.05;
  });
}

function pointInPoly(poly, x, z) {
  let ok = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ok = !ok;
  }
  return ok;
}

// distancia de (x, z) al polígono (0 dentro)
function distPoly(poly, x, z) {
  if (pointInPoly(poly, x, z)) return 0;
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i];
    const vx = bx - ax, vz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
    best = Math.min(best, Math.hypot(x - ax - vx * t, z - az - vz * t));
  }
  return best;
}

/**
 * Sitio del volcán de fondo, al otro lado del hoyo, y su luz (fase F2: la misma de siempre). Devuelve { at (pie de la
 * montaña), eruption (de dónde sale la ceniza: dentro de la boca; makeEruption la reparte en 0,3 veces el radio) }.
 */
function backVolcanoSite(scene, bounds, heightAt, animated) {
  const x = (bounds.minX + bounds.maxX) / 2 + 4, z = bounds.minZ - 26, y = heightAt(x, z) - 3;
  const light = new THREE.PointLight(0xff5a14, 30, 45, 1.4);
  light.position.set(x, y + BACK_VOLCANO_MOUTH.light, z);
  scene.add(light);
  animated.push((t) => (light.intensity = 30 + Math.sin(t * 2.3) * 6));
  return { at: [x, y, z], eruption: { center: [x, z], radius: BACK_VOLCANO_MOUTH.radius * 3, base: y + BACK_VOLCANO_MOUTH.y } };
}
