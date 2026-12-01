// Aspecto del decorado de cada tema: farolillos, guirnalda, estrellas, motas flotantes y nubes.
// Solo dibujo: nada de aquí llega a la física.
//
// - UNA ficha por tema, escrita entera. Ninguna hereda ni comparte objetos con otra: para cambiar un tema se edita
//   solo su ficha y los demás no se mueven (lo comprueba tests/theme-decor.test.js).
// - themes.js cuelga cada ficha en theme.decor. Los módulos de assets/ (farolillos, estrellas, motas, nubesDecor)
//   leen solo su apartado; sin apartado, ese elemento no tiene diseño nuevo en el tema.
// - Los colores de los farolillos van en el mismo orden que sus PointLight del juego (fase F2): no se cambian aquí
//   sin cambiar también la luz.
//
// Campos:
//   lanterns { shape: 'barrel' | 'hex' | 'round' | 'float', frame, colors[], halo (m) }
//   festoon  { post, wire, socket, colors[] } (lleva sus postes, sin farolillos)
//   torches  { gap (m entre antorchas a lo largo del contorno), near y far (m: a qué distancia de la pista pueden ir),
//              stone, cane, knot, basket, rim, ember, flame[3] (corazón, cuerpo, punta), halo, size } (solo en tierra firme)
//   stars    { tints[], band (0..1, parte de las estrellas en la franja), tilt (rad), size (m), twinkle (0..1) }
//   motes    { kind: 'firefly' | 'neon' | 'ember' | 'leaf', count (en Alto), color, accent, size (m), rise (m/s), sway (m) }
//   clouds   { top, belly, rim, y: [min, max] (altura), r: [min, max] (distancia al hoyo), puff: [min, max] (tamaño),
//              stretch, height, haze (0..1, cuánto las tapa la niebla como mucho) }
//            La cámara solo ve una franja baja del cielo: con más altura o menos distancia, las nubes no se ven.

export const THEME_DECOR = {
  meadow: {
    clouds: { top: 0x3f7086, belly: 0x1a3442, rim: 0x3f8f7c, y: [9, 15], r: [70, 92], puff: [2.7, 5.4], stretch: 1.5, height: 0.6, haze: 0.3 },
  },
  // meadowDay: sin ficha; sus nubes son las de la familia lush (lushEnvironment.js)
  jungle: {
    torches: {
      gap: 7, near: 1.6, far: 4,
      stone: 0x6f6a62, cane: 0xb98a4a, knot: 0x6b4423, basket: 0x7a4a24, rim: 0xd9a760, ember: 0xff5a14,
      flame: [0xfff1b0, 0xffa01e, 0xe8380a], halo: 0xff7a20, size: 1.3,
    },
    clouds: { top: 0xffffff, belly: 0xb4d3c8, rim: 0xfff4d6, y: [9, 14], r: [58, 72], puff: [2.6, 5.2], stretch: 1.15, height: 0.8, haze: 0.2 },
  },
  beach: {
    clouds: { top: 0x365f88, belly: 0x13263e, rim: 0x2f9fb0, y: [9, 15], r: [70, 92], puff: [2.4, 4.8], stretch: 1.9, height: 0.45, haze: 0.3 },
  },
  sunset: {
    lanterns: { shape: 'barrel', frame: 0x2e1a26, colors: [0xff4a3d, 0xffb020, 0xff5fb0, 0xffe066, 0x5fd8ff], halo: 0.95 },
    clouds: { top: 0x5a2468, belly: 0x2a0d3a, rim: 0xff8a4a, y: [9, 15], r: [70, 92], puff: [2.6, 5.1], stretch: 2, height: 0.42, haze: 0.3 },
  },
  snow: {
    clouds: { top: 0x24466a, belly: 0x0d1c30, rim: 0x4fd0b0, y: [9, 15], r: [70, 92], puff: [2.7, 5.4], stretch: 1.6, height: 0.55, haze: 0.3 },
  },
  glacier: {
    clouds: { top: 0xffffff, belly: 0xb9cfe2, rim: 0xfff1df, y: [9, 14], r: [58, 72], puff: [2.4, 5], stretch: 1.4, height: 0.65, haze: 0.2 },
  },
  canyon: {
    clouds: { top: 0x8a3a50, belly: 0x3a1526, rim: 0xd0603a, y: [9, 15], r: [70, 92], puff: [2.3, 4.5], stretch: 2.2, height: 0.38, haze: 0.3 },
  },
  autumn: {
    // sus motas son hojas que caen (bajan y no brillan), no luciérnagas
    motes: { kind: 'leaf', count: 90, color: 0xffa200, accent: 0xd94f1a, size: 0.14, rise: -0.35, sway: 0.5 },
    clouds: { top: 0x432344, belly: 0x1b0e1e, rim: 0xd98a3a, y: [9, 15], r: [70, 92], puff: [2.7, 5.4], stretch: 1.6, height: 0.55, haze: 0.3 },
  },
  night: {
    lanterns: { shape: 'hex', frame: 0x23262f, colors: [0xff4a3d, 0xffb020, 0xff5fb0, 0xffe066, 0x5fd8ff], halo: 0.95 },
    stars: { tints: [0xffffff, 0xcfe0ff, 0xfff0d0], band: 0.4, tilt: 0.5, size: 0.9, twinkle: 0.45 },
    motes: { kind: 'firefly', count: 60, color: 0xd6ff7a, accent: 0x8fe03a, size: 0.26, rise: 0.05, sway: 0.7 },
    clouds: { top: 0x446199, belly: 0x1a274a, rim: 0x7fa8e8, y: [9, 15], r: [70, 92], puff: [2.4, 5], stretch: 1.9, height: 0.45, haze: 0.3 },
  },
  volcano: {
    motes: { kind: 'ember', count: 140, color: 0xff7a2a, accent: 0xb3200a, size: 0.12, rise: 0.9, sway: 0.4 },
    clouds: { top: 0x6a302a, belly: 0x2e1010, rim: 0xb0401c, y: [9, 15], r: [70, 92], puff: [3, 6], stretch: 1.3, height: 0.7, haze: 0.3 },
  },
  caldera: {
    motes: { kind: 'ember', count: 180, color: 0xff8a3a, accent: 0xb82a0c, size: 0.11, rise: 0.7, sway: 0.4 },
    clouds: { top: 0x5c3a36, belly: 0x2e1a1a, rim: 0xc8602c, y: [9, 15], r: [70, 92], puff: [3, 6], stretch: 1.3, height: 0.7, haze: 0.3 },
  },
  // neón: estrellas blancas con algún destello de la paleta de su tema (theme.neon); sin nubes: las suyas son ASCII
  neon: {
    stars: { tints: [0xffffff, 0xffffff, 0x00f0ff, 0xff007f], band: 0.3, tilt: -0.4, size: 0.85, twinkle: 0.5 },
    motes: { kind: 'neon', count: 120, color: 0x00f0ff, accent: 0xff007f, size: 0.16, rise: 0.25, sway: 0.3 },
  },
  neonPink: {
    stars: { tints: [0xffffff, 0xffffff, 0xff007f, 0x00ffa3], band: 0.3, tilt: 0.6, size: 0.85, twinkle: 0.5 },
    motes: { kind: 'neon', count: 120, color: 0xff4fd8, accent: 0x00ffa3, size: 0.16, rise: 0.25, sway: 0.3 },
  },
  cyber2078: {
    stars: { tints: [0xffffff, 0xffffff, 0x00f0ff, 0xff007f], band: 0.3, tilt: -0.4, size: 0.85, twinkle: 0.5 },
    motes: { kind: 'neon', count: 120, color: 0x00f0ff, accent: 0xff007f, size: 0.16, rise: 0.25, sway: 0.3 },
  },
  gardenNight: {
    // solo guirnalda, sin farolillos (usuario, 2026-12-01)
    festoon: { post: 0x2a2438, wire: 0x222222, socket: 0x3a3028, colors: [0xff4a3d, 0xffb020, 0xff5fb0, 0xffe066, 0x5fd8ff] },
    stars: { tints: [0xffffff, 0xe0d4ff, 0xffe2f2], band: 0.35, tilt: -0.6, size: 0.9, twinkle: 0.4 },
    motes: { kind: 'firefly', count: 90, color: 0xd6ff7a, accent: 0xffd75a, size: 0.26, rise: 0.05, sway: 0.7 },
    clouds: { top: 0x44377c, belly: 0x1b1638, rim: 0xc07ad8, y: [9, 15], r: [70, 92], puff: [2.6, 5.3], stretch: 1.7, height: 0.5, haze: 0.3 },
  },
  beachNight: {
    // sin farolillos (salían del agua); las antorchas, en la orilla: la tierra firme empieza a 7-9 m (usuario, 2026-12-01)
    torches: {
      gap: 5, near: 1.6, far: 13,
      stone: 0x6f6a62, cane: 0xb98a4a, knot: 0x6b4423, basket: 0x7a4a24, rim: 0xd9a760, ember: 0xff5a14,
      flame: [0xfff1b0, 0xffa01e, 0xe8380a], halo: 0xff7a20, size: 1.3,
    },
    stars: { tints: [0xffffff, 0xd0f4ff, 0xbfe0ff], band: 0.5, tilt: 0.3, size: 0.95, twinkle: 0.4 },
    motes: { kind: 'firefly', count: 50, color: 0x7affea, accent: 0x3ab8ff, size: 0.24, rise: 0.04, sway: 0.9 },
    clouds: { top: 0x4468a6, belly: 0x182a52, rim: 0x5fc8d8, y: [9, 15], r: [70, 92], puff: [2.4, 4.8], stretch: 2, height: 0.42, haze: 0.3 },
  },
};
