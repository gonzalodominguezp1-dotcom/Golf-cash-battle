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
//   motes    { kind: 'firefly' | 'neon' | 'ember' | 'leaf' | 'stadium' (confeti que cae), count (en Alto), color, accent, size (m), rise (m/s), sway (m) },
//              dual (firefly: unas de color y otras de accent, en vez de pasar de uno a otro)
//   snow     { kind: 'snow' y lo mismo que motes } (nieve que cae)
//   backVolcano { rock, ash, burnt, lava, lavaHot, glow, glowSize (m) } (volcán de fondo)
//   cupHalo  { base, top, spark, height (m), flare (radio de arriba, en radios del hoyo), strength (0..0,6) }
//   obstacles { kind ('mushroom' | 'totem' | 'buoy' | 'ice' | 'cactus' | 'basalt' | 'neon' | 'stadium' | 'casino' | 'mine' | 'rune' | 'arcade' | 'mansion' | 'ship' | 'prison' | 'scarab'), colors[] (uno por
//              obstáculo, en orden; en casino, los colores de las fichas), body, trim, wood (mushroom, totem, buoy, cactus y
//              casino), lamp (buoy), die (casino: el dado), warn[2] (colores de aviso), glow, warnGlow }
//   cupRim   { kind ('petals' | 'shells' | 'glyphs' | 'frost' | 'sunburst' | 'leaves' | 'stars' | 'magma' | 'tech' | 'stadium' | 'casino' | 'vortex' | 'arcade'), ring y
//              ringGlow (aro del hoyo), a, b, c, tip (colores del dibujo), glow, pulse (0..1, cuánto late) }
//   mountains { kind ('terraces' | 'peaks' | 'mesas' | 'hills'), count, dist, height, width ([min, max]), sun, ambient,
//              haze (color del aire), hazeAmt (bruma en toda la montaña), hazeFar (bruma de más en las lejanas),
//              mist + mistTop (neblina al pie y hasta qué altura relativa), y la paleta de su tipo: tiers[4] + stone
//              (terraces), shade + lit (roca) + snow + snowShade + snowFrom (peaks), strata + top (mesas), dark + mid +
//              light + rim (hills). Sin ficha, no hay montañas nuevas (ver montanas.js)
//   clouds   { top, belly, rim, y: [min, max] (altura), r: [min, max] (distancia al hoyo), puff: [min, max] (tamaño),
//              stretch, height, haze (0..1, cuánto las tapa la niebla como mucho) }
//            La cámara solo ve una franja baja del cielo: con más altura o menos distancia, las nubes no se ven.
//   mill     con kind 'asterisk', un asterisco de piel en un paño: { skin, dark, deep, stain, cloth, clothDark, hem } (asterisco.js)
//   mill     con kind 'portcullis', un rastrillo que cae: { iron, rust, frost, glow } (rastrillo.js)
//   mill     { kind ('wood' | 'tower' | 'neon'), base (zócalo), body, bodyAlt (tablas, banda o paneles), trim (esquinas y
//              marcos), roof, roofAlt (hiladas), window, windowGlow, door (paso), arm, sail, sailAlt (lona a rayas), cap
//              (buje), tip (bombilla de las puntas, o null), edge (aristas de luz, o null), glow, bulbs } (molinos.js;
//              en laboratorio, sin visto bueno)
//   loop     { kind ('day' | 'night' | 'neon' | 'barrel': tonel.js, con hull las duelas, curb el canto, spine los caballetes,
//              frame y lip el hierro y sus remaches, y sign las flechas), colors[] (uno por looping, en orden: los de su luz), bed, line, curb, curbAlt
//              (null = el color del looping), hull, rail, accentRails, frame, spine, plate, plateAlt, lip, sign, glow }
//              (loopings.js; en laboratorio, sin visto bueno)
//   ramp     { kind ('basalt' | 'wood' | 'ice' | 'stadium' | 'timber' | 'bridge'), slab y inset (m: losa y apoyo metido), speed (flechas, m/s), deck, edge, under,
//              support, arrow, arrowGlow, accent, accentGlow, stripeA y stripeB (labio), seam } (rampas.js; en laboratorio)
//   boost    { kind ('ice' | 'planks' | 'cyber' | 'ascii' | 'sign' | 'fair' | 'stadium' | 'racing' | 'dust' | 'arcade'), base, baseAlt, arrow, arrowEdge, frame, frameAlt, accent,
//              speed, glow, pulse (pulso del hoyo 15) } (aceleradores.js; en laboratorio)
//   pit      { wall (paradas [profundidad m, color, brillo]), shadeJitter, floor { color, glow, open (sin fondo: se ve el modelo) }, veins { count por calidad, len,
//              width, color, glow }, icicles { count por calidad, len [min, max], radius, color, tip, glow }, rim (remate de aviso:
//              width, edgeW, stripe, slant, jag, a, b, edge y sus brillos), pulse } (huecos.js; en laboratorio)
//   bunker   { snow (nieve polvo), tint, glow, glowColor, height (m, lomo), rim, damp [humedad o barro: cantidad, escala],
//              grain [granulado: cantidad, granos por metro], deco { shape ('none' | 'pebble' | 'shell' | 'leaf' | 'turf'), density,
//              size, scale, a, b }, glitch { amount (0 = sin glitch), band, shift, speed, a, b } } (bunkeres.js; en
//              laboratorio). Conchas solo en beach y beachNight, hojas solo en autumn y jungle, matas de césped (turf) solo
//              en stadium, glitch solo en neón
//   portal   { in, out } (colores de la entrada y la salida del portal; sin ficha, morado y naranja, course.js)
//            con kind: 'arch', vórtice en pie dentro de un arco (portalArco.js): a (entrada) y b (salida) son { rim (plasma del
//              borde), arm y armB (brazos), hot (hebras claras), deep (núcleo), spark (chispas) }, y el paso de la bola usa in y out
//            con kind: 'mirror', espejo de pie con marco dorado (portalEspejo.js): a y b son { rim (borde y luz), arm y armB (remolino),
//              hot (plata clara), deep (fondo), gold y goldDark (marco), wood (trasera), gem (piedra), wax y flame (velas) }
//            con kind: 'drip', solo en tubos: vía de suero (viaSuero.js), con el líquido del color in
//            con kind: 'cobra', solo en tubos: el tubo no se dibuja, la bola desaparece y sale con un destello (portalCobra.js)
//   quicksand { sand, pale, dark, deep, depth (m), spin (rad/s), arms } (remolino de cada pit con kind 'quicksand': arenasMovedizas.js)
//            con kind: 'cage', jaula montacargas (portalJaula.js): a y b son { iron, rust, frost, glow } (glow: la luz que sube)
//   cupGlyphs { gold, pale, dark, blue, green } (arena que escribe jeroglíficos en corro: arenaJeroglificos.js)
//   cupPulse { r (radio, m), beat (s por latido), color, hot, vein, shade, strength (0..1) } (ondas que salen del hoyo: pulsoHoyo.js)
//   cupSouls { r (radio, m), color, hot, frost, shade, strength (0..1), speed (vidas/s) } (almas que se traga el hoyo)
//   cupSwirl { r (radio, m), color, hot, strength (0..1), speed (vueltas/s), light, lightPower } (espiral de luz tenue
//              alrededor del hoyo, espiralHoyo.js; sin ficha no hay)
//   walls    { kind ('stadium'), housing (carcasa), top (cara de arriba), trim (filo y tapa del poste), stripe (azul de los
//              testeros y del poste), lane (línea de LED de arriba y anillo oro del poste), screens[3] (fondo de cada
//              anuncio), ink[3] (texto de cada anuncio), glow } (vallas LED, stadiumWalls.js; y sus postes, wallCorners.js)
//            { kind ('space'), hull y hullDark (casco), stripeA y stripeB (franja de aviso), led (tira del filo), glow }
//              (mamparos de estación espacial, spaceWalls.js; y sus postes, wallCorners.js)
//            { kind ('ashlar'), stones[] y cap[] (tonos de los sillares y de las losas de la tapa), mortar } (sillares.js)
//            { kind ('rune'), stone, light y dark (sillería, remate y juntas), moss y mossAmt (0..1), carve (0..1, hondura de la
//              greca), inlay (opcional: una pletina de este color en lugar de la greca) } (ruinas rúnicas, runeWalls.js, sobre la familia 'stone'; y sus esquinas, wallCorners.js)
//            { kind ('arcade'), metal, metalLight (remates y cantos), metalDark (zócalo y juntas), glow (brillo del tubo; su color
//              recorre el espectro) } (muros de recreativa, arcadeWalls.js; y sus postes, wallCorners.js)
//            { kind ('casino'), wood y woodDark (caoba), brass y brassHi (latón), leather (cuero), glow } (barandilla de mesa
//              de casino, casinoWalls.js; y sus postes de latón, wallCorners.js)

export const THEME_DECOR = {
  meadow: {
    obstacles: { kind: 'mushroom', colors: [0x2fb8a0, 0x7a5cff, 0xffb84a], body: 0xf2ead6, trim: 0xffffff, wood: 0x8a6238, warn: [0xe0561e, 0xf4f1e6], glow: 0.3, warnGlow: 0.25 },
    cupRim: { kind: 'petals', ring: 0xffffff, ringGlow: 0.5, a: 0x3fe0c0, b: 0xa08cff, c: 0x1f7a4c, tip: 0xeafff6, glow: 0.35, pulse: 0.25 },
    clouds: { top: 0x3f7086, belly: 0x1a3442, rim: 0x3f8f7c, y: [9, 15], r: [70, 92], puff: [2.7, 5.4], stretch: 1.5, height: 0.6, haze: 0.3 },
    bunker: { snow: false, tint: 0xf6e6c4, glow: 0.3, glowColor: 0xfff0d8, height: 0.035, rim: 0.76, damp: [0.08, 1.4], grain: [0.2, 90], deco: { shape: 'pebble', density: 0.07, size: 0.035, scale: 3, a: 0x9a8c78, b: 0x6f6656 }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  // sin nubes aquí: las suyas son las de la familia lush (lushEnvironment.js)
  meadowDay: {
    obstacles: { kind: 'mushroom', colors: [0xe8483a, 0xffa92e, 0x9b59d6], body: 0xfff3dc, trim: 0xffffff, wood: 0xa8713f, warn: [0xe8483a, 0xfffaf0], glow: 0.05, warnGlow: 0.05 },
    cupRim: { kind: 'petals', ring: 0xffffff, ringGlow: 0.15, a: 0xff6fa3, b: 0xffd23f, c: 0x3f9f45, tip: 0xfff6fb, glow: 0.05, pulse: 0 },
    // El Molino del Prado: casa de madera con tejado de paja y velas a rayas; looping de feria azul con bordillos rojos
    mill: {
      kind: 'wood', base: 0x9a958a, body: 0xa8713f, bodyAlt: 0x8f5c30, trim: 0x5e3b1e, roof: 0xc9a45a, roofAlt: 0xb08a44,
      window: 0x4a6fa5, windowGlow: 0, door: 0x3a2a1e, arm: 0x7a4a24, sail: 0xfff6e0, sailAlt: 0xe8483a, cap: 0x6e4526, tip: null, edge: null, glow: 0, bulbs: false,
    },
    loop: {
      kind: 'day', colors: [0xff5a4e, 0x3d8bff, 0xffc145], bed: 0x2f86d6, line: 0xffffff, curb: 0xe8483a, curbAlt: 0xfffaf0, hull: 0xa8713f,
      rail: 0xf4f4f0, accentRails: false, frame: 0x7a4c2a, spine: 0x8a5a30, plate: 0x8f949c, plateAlt: 0x6f747e, lip: 0xe8b83c, sign: 0xfffaf0, glow: 0,
    },
    boost: { kind: 'fair', base: 0x2f86d6, baseAlt: 0x4a9fe8, arrow: 0xfffaf0, arrowEdge: 0xe8483a, frame: 0xe8483a, frameAlt: 0x9e2f24, accent: 0xfffaf0, speed: 1.4, glow: 0, pulse: false },
    // El Viejo Roble: rampa de tablas de feria (madera clara con flechas rojas y blancas)
    ramp: { kind: 'wood', slab: 0.05, inset: 0.04, speed: 0.6, deck: 0xb07a45, edge: 0x8a5a32, under: 0x3a2616, support: 0x7d776a, arrow: 0xfffaf0, arrowGlow: 0, accent: 0xe8483a, accentGlow: 0, stripeA: 0xe8483a, stripeB: 0xfffaf0, seam: 0x5e3b1e },
    bunker: { snow: false, tint: 0xfff6e2, glow: 0.12, glowColor: 0xffffff, height: 0.035, rim: 0.78, damp: [0.06, 1.4], grain: [0.18, 90], deco: { shape: 'pebble', density: 0.07, size: 0.035, scale: 3, a: 0xa89a84, b: 0x7a705e }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  jungle: {
    obstacles: { kind: 'totem', colors: [0x1fc49a, 0xff8a2e, 0x3f8fe8], body: 0xd8ac6c, trim: 0xe6cf9a, wood: 0x7a4c2a, warn: [0xd9382a, 0xf4e2b4], glow: 0.2, warnGlow: 0.05 },
    cupRim: { kind: 'glyphs', ring: 0xfffaf0, ringGlow: 0.15, a: 0x8f8162, b: 0xe8b93c, c: 0x2f8f78, tip: 0xb3a37e, glow: 0.2, pulse: 0 },
    torches: {
      gap: 7, near: 1.6, far: 4,
      stone: 0x6f6a62, cane: 0xb98a4a, knot: 0x6b4423, basket: 0x7a4a24, rim: 0xd9a760, ember: 0xff5a14,
      flame: [0xfff1b0, 0xffa01e, 0xe8380a], halo: 0xff7a20, size: 1.3,
    },
    // montañas: torres de selva escalonadas (templo-montaña) que salen de la neblina: cantiles de piedra del color de los
    // muros, repisas de selva cada vez más claras y una copa redonda (2026-12-01, laboratorio)
    mountains: {
      kind: 'terraces', count: 10, dist: [88, 110], height: [16, 30], width: [20, 30], sun: [-0.45, 0.85, 0.3], ambient: 0.55,
      tiers: [0x1f5a3c, 0x2f7a46, 0x3f9450, 0x5aae58], stone: 0xa89a78,
      haze: 0xbfe6cf, hazeAmt: 0.15, hazeFar: 0.3, mist: 0.75, mistTop: 0.38,
    },
    clouds: { top: 0xffffff, belly: 0xb4d3c8, rim: 0xfff4d6, y: [9, 14], r: [58, 72], puff: [2.6, 5.2], stretch: 1.15, height: 0.8, haze: 0.2 },
    ramp: { kind: 'wood', slab: 0.05, inset: 0.04, speed: 0.6, deck: 0x8a5a32, edge: 0x6c4326, under: 0x2c1d12, support: 0x6f6a5a, arrow: 0xe9c46a, arrowGlow: 0, accent: 0xcaa66a, accentGlow: 0, stripeA: 0xe9c46a, stripeB: 0x3a2414, seam: 0x3a2616 },
    bunker: { snow: false, tint: 0x8c6a46, glow: 0.12, glowColor: 0xd8c0a0, height: 0.026, rim: 0.6, damp: [0.6, 1.6], grain: [0.12, 70], deco: { shape: 'leaf', density: 0.12, size: 0.05, scale: 3, a: 0x4f7a2c, b: 0x7a6a28 }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  beach: {
    obstacles: { kind: 'buoy', colors: [0xff3d5a, 0xff8a2e], body: 0x2a4a68, trim: 0xf6fbff, wood: 0x8a6238, lamp: 0xffd86b, warn: [0xff3d5a, 0xf6fbff], glow: 0.9, warnGlow: 0.3 },
    cupRim: { kind: 'shells', ring: 0xffffff, ringGlow: 0.5, a: 0xd8c08a, b: 0xff7a9c, c: 0x35d6e8, tip: 0xf4e4b8, glow: 0.4, pulse: 0.2 },
    clouds: { top: 0x365f88, belly: 0x13263e, rim: 0x2f9fb0, y: [9, 15], r: [70, 92], puff: [2.4, 4.8], stretch: 1.9, height: 0.45, haze: 0.3 },
    bunker: { snow: false, tint: 0xfff4e0, glow: 0.3, glowColor: 0xfff2dc, height: 0.03, rim: 0.8, damp: [0.06, 1.2], grain: [0.18, 100], deco: { shape: 'shell', density: 0.1, size: 0.04, scale: 3, a: 0xfff4ea, b: 0xf2b8a0 }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  sunset: {
    obstacles: { kind: 'mushroom', colors: [0xff5f8f, 0xff9a3c, 0x8f5cff], body: 0xf6e2d0, trim: 0xfff0c0, wood: 0x7a4a38, warn: [0xff5a3c, 0xffe9c4], glow: 0.3, warnGlow: 0.25 },
    cupRim: { kind: 'sunburst', ring: 0xffffff, ringGlow: 0.5, a: 0xff9a3c, b: 0xff5f8f, c: 0xa05cff, tip: 0xffe08a, glow: 0.4, pulse: 0.2 },
    lanterns: { shape: 'barrel', frame: 0x2e1a26, colors: [0xff4a3d, 0xffb020, 0xff5fb0, 0xffe066, 0x5fd8ff], halo: 0.95 },
    mountains: { kind: 'peaks', count: 12, dist: [88, 110], height: [12, 24], width: [16, 26], sun: [-0.7, 0.5, -0.6], ambient: 0.5, shade: 0x160628, lit: 0x3a1458, snow: 0xe0607a, snowShade: 0x2a0c44, snowFrom: 0.86, lean: 0.08, jag: 0.08, haze: 0x6a1378, hazeAmt: 0.12, hazeFar: 0.3, mist: 0.75, mistTop: 0.45 },
    clouds: { top: 0x5a2468, belly: 0x2a0d3a, rim: 0xff8a4a, y: [9, 15], r: [70, 92], puff: [2.6, 5.1], stretch: 2, height: 0.42, haze: 0.3 },
    bunker: { snow: false, tint: 0xffd8b4, glow: 0.32, glowColor: 0xffc8a0, height: 0.035, rim: 0.74, damp: [0.08, 1.4], grain: [0.2, 90], deco: { shape: 'pebble', density: 0.07, size: 0.035, scale: 3, a: 0xb0705a, b: 0x8a5240 }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  snow: {
    obstacles: { kind: 'ice', colors: [0x5cc8f0, 0x7a9cff], body: 0xeaf6ff, trim: 0xc8f4ff, warn: [0x2a6fe0, 0xeaf6ff], glow: 0.3, warnGlow: 0.35 },
    cupRim: { kind: 'frost', ring: 0xffffff, ringGlow: 0.5, a: 0x6fb8e0, b: 0x8fd0f0, c: 0x9fe8ff, tip: 0xf4fcff, glow: 0.45, pulse: 0.25 },
    snow: { kind: 'snow', count: 600, color: 0xffffff, accent: 0xb8e4ff, size: 0.11, rise: -0.6, sway: 0.5 },
    clouds: { top: 0x24466a, belly: 0x0d1c30, rim: 0x4fd0b0, y: [9, 15], r: [70, 92], puff: [2.7, 5.4], stretch: 1.6, height: 0.55, haze: 0.3 },
    boost: { kind: 'ice', base: 0xa9d8f5, baseAlt: 0x6fb2e2, arrow: 0xffffff, arrowEdge: 0x3f9be0, frame: 0xf2f9ff, frameAlt: 0x8fb8d6, accent: 0xffffff, speed: 1.4, glow: 0.15, pulse: false },
    bunker: { snow: false, tint: 0xf2ece0, glow: 0.3, glowColor: 0xeef2ff, height: 0.035, rim: 0.8, damp: [0.05, 1.2], grain: [0.16, 90], deco: { shape: 'pebble', density: 0.05, size: 0.035, scale: 3, a: 0x9aa0aa, b: 0x767c88 }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  // cielo angelical: oro y mármol. Orbes de cristal dorado, nubes que frenan (nieve polvo blanca), aceleradores, rampas y
  // looping de mármol con oro, y huecos que caen a las nubes (de la piedra al blanco que brilla)
  heaven: {
    obstacles: { kind: 'ice', colors: [0xffd66b, 0xffe9a8, 0xf5c04a], body: 0xfffaf0, trim: 0xffe08a, warn: [0xe0a92a, 0xfffaf0], glow: 0.4, warnGlow: 0.2 },
    cupRim: { kind: 'sunburst', ring: 0xffffff, ringGlow: 0.6, a: 0xffd66b, b: 0xfff1c4, c: 0xf2b84a, tip: 0xfffbe6, glow: 0.5, pulse: 0.3 },
    motes: { kind: 'firefly', count: 90, color: 0xfff1b0, accent: 0xffffff, size: 0.1, rise: 0.12, sway: 0.4 },
    clouds: { top: 0xffffff, belly: 0xf3dcc4, rim: 0xffe3a8, y: [9, 14], r: [58, 72], puff: [2.6, 5.2], stretch: 1.5, height: 0.6, haze: 0.2 },
    loop: {
      kind: 'day', colors: [0xffc94a], bed: 0xfff4dc, line: 0xffffff, curb: 0xe0a92a, curbAlt: 0xfffaf0, hull: 0xe8dcc0,
      rail: 0xffd66b, accentRails: true, frame: 0xfffaf0, spine: 0xd9a23a, plate: 0xe8dcc0, plateAlt: 0xcbbd9c, lip: 0xfffaf0, sign: 0xfffaf0, glow: 0.3,
    },
    ramp: { kind: 'ice', slab: 0.04, inset: 0.04, speed: 0.8, deck: 0xfaf4e6, edge: 0xffe08a, under: 0xb8a888, support: 0xe8dcc0, arrow: 0xd9a23a, arrowGlow: 0.5, accent: 0xfff1c4, accentGlow: 0.3, stripeA: 0xfffaf0, stripeB: 0xe0a92a, seam: 0xd8ccb0 },
    boost: { kind: 'ice', base: 0xffe6a0, baseAlt: 0xf5c862, arrow: 0xffffff, arrowEdge: 0xd9a23a, frame: 0xfffaf0, frameAlt: 0xe8cf9a, accent: 0xffffff, speed: 1.6, glow: 0.35, pulse: false },
    pit: { wall: [[0, 0xe8dcc4, 0.1], [0.15, 0xcdbb9a, 0.05], [0.4, 0xa89678, 0], [0.8, 0xc8d8ec, 0.15], [1.4, 0xeaf4ff, 0.4], [2.2, 0xffffff, 0.6]], shadeJitter: 0.12, floor: { color: 0xffffff, glow: 0.7 }, veins: { count: { low: 0, medium: 2, high: 4 }, len: 0.6, width: 0.025, color: 0xffe08a, glow: 0.8 }, icicles: { count: { low: 0, medium: 0, high: 0 }, len: [0.1, 0.2], radius: 0.03, color: 0xfffaf0, tip: 0xffffff, glow: 0 }, rim: { width: 0.2, edgeW: 0.03, stripe: 0.32, slant: 0.12, jag: 0.03, a: 0xfffaf0, aGlow: 0.1, b: 0xe0a92a, bGlow: 0.3, edge: 0xffe08a, edgeGlow: 0.7 }, pulse: { speed: 0.6, amount: 0.1 } },
    bunker: { snow: true, tint: 0xffffff, glow: 0.35, glowColor: 0xfff4dc, height: 0.05, rim: 0.85, damp: [0, 1], grain: [0.06, 90], deco: { shape: 'none', density: 0, size: 0.04, scale: 3, a: 0xffffff, b: 0xffffff }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  // estadio de noche (El Gran Estadio y los próximos mapas de estadio): todo propio del tema, nada prestado. Azul,
  // blanco y oro. Vallas publicitarias LED de banda con sus postes, balones de fútbol, aspersores de riego, petos de
  // entrenamiento, punto de cal en el hoyo, calvas de tierra pisada con matas de césped, rampa y aceleradores de
  // césped artificial con cal y LED, y confeti que cae
  stadium: {
    walls: { kind: 'stadium', housing: 0x15181f, top: 0x2a2f3a, trim: 0xf4f6ff, stripe: 0x2f6fe0, lane: 0xf2c94c, screens: [0x1f4fd0, 0xf2c94c, 0xf4f6ff], ink: [0xffffff, 0x0b1a3c, 0x1f4fd0], glow: 1 },
    obstacles: { kind: 'stadium', colors: [0x1f4fd0, 0x14161c, 0xf2c94c], body: 0xf7f8fb, trim: 0xdfe6f2, warn: [0x1f4fd0, 0xf4f6ff], glow: 0.2, warnGlow: 0.08 },
    cupRim: { kind: 'stadium', ring: 0xffffff, ringGlow: 0.6, a: 0xf4f6ff, b: 0x2f6fe0, c: 0xf2c94c, tip: 0xffffff, glow: 0.45, pulse: 0.25 },
    motes: { kind: 'stadium', count: 70, color: 0xffffff, accent: 0xf2c94c, size: 0.12, rise: -0.35, sway: 0.7 },
    stars: { tints: [0xffffff, 0xcfe0ff, 0xfff0d0], band: 0.35, tilt: 0.3, size: 0.8, twinkle: 0.4 },
    ramp: { kind: 'stadium', slab: 0.05, inset: 0.05, speed: 0.7, deck: 0x2f8a33, edge: 0x1f4fd0, under: 0x0f2350, support: 0x2a2f3a, arrow: 0xffffff, arrowGlow: 0.35, accent: 0xf2c94c, accentGlow: 0.6, stripeA: 0x1f4fd0, stripeB: 0xf4f6ff, seam: 0x256f2a },
    boost: { kind: 'stadium', base: 0x2f8a33, baseAlt: 0x267a2c, arrow: 0xffffff, arrowEdge: 0xf2c94c, frame: 0x1f4fd0, frameAlt: 0x0f2350, accent: 0xf2c94c, speed: 1.6, glow: 0.5, pulse: false },
    // el gol de la portería norte (entrada) en azul y la salida de la portería sur en oro
    portal: { in: 0x2f6fe0, out: 0xf2c94c },
    bunker: { snow: false, tint: 0xb8875a, glow: 0.1, glowColor: 0xffe2c0, height: 0.025, rim: 0.8, damp: [0.16, 1.6], grain: [0.25, 110], deco: { shape: 'turf', density: 0.2, size: 0.07, scale: 3, a: 0x3f9a3c, b: 0x2c7a2c }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  // casino (La Ruleta y los próximos mapas de mesa de casino): todo propio del tema, nada prestado. Caoba, latón,
  // granate, paño verde, rojo y negro de ruleta y marfil. Barandillas de mesa (caoba lacada, cenefa de latón y cuero
  // granate acolchado con tachuelas) con postes de latón y bola, pilas de fichas de póker, rastrillos de crupier, dados
  // de casino, hoyo con el aro de latón y las casillas de la ruleta, y calvas de terciopelo burdeos que frenan
  casino: {
    walls: { kind: 'casino', wood: 0x5a2a18, woodDark: 0x3a1a10, brass: 0xd8a845, brassHi: 0xf2d48a, leather: 0x6e0f1a, glow: 1 },
    // colors: las fichas (una pila empieza por su color y sigue la lista); body: marfil (rayas, centro y puntos del
    // dado); trim: latón; wood: caoba (rastrillo); die: rojo del dado; warn: latón y caoba oscura (el rastrillo)
    obstacles: { kind: 'casino', colors: [0xc4161c, 0x15110f, 0x16824a, 0x1f4fb0, 0xf3ecd8], body: 0xf3ecd8, trim: 0xd8a845, wood: 0x5a2a18, die: 0xc4161c, warn: [0xf2d48a, 0x3a1a10], glow: 0.12, warnGlow: 0.06 },
    cupRim: { kind: 'casino', ring: 0xf2d48a, ringGlow: 0.45, a: 0xc4161c, b: 0x15110f, c: 0x13a05a, tip: 0xd8a845, glow: 0.3, pulse: 0.2 },
    bunker: { snow: false, tint: 0x7a1426, glow: 0.05, glowColor: 0xff8090, height: 0.03, rim: 0.86, damp: [0.3, 2.6], grain: [0.12, 320], deco: { shape: 'none', density: 0, size: 0.04, scale: 3, a: 0x6e0f1a, b: 0x4a0a12 }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  glacier: {
    obstacles: { kind: 'ice', colors: [0x3fa6dc, 0x4f8fe0], body: 0xfbfdff, trim: 0x9fdcf6, warn: [0x1a5fc0, 0xf4fbff], glow: 0.05, warnGlow: 0.05 },
    cupRim: { kind: 'frost', ring: 0x1f5f94, ringGlow: 0, a: 0x3f8fc4, b: 0x5fb0dc, c: 0x2f7fb3, tip: 0x8fd0f0, glow: 0, pulse: 0 },
    snow: { kind: 'snow', count: 600, color: 0xffffff, accent: 0xa9cbe6, size: 0.12, rise: -0.6, sway: 0.5 },
    // montañas: agujas alpinas (cuernos inclinados) que salen de la neblina: roca pizarra a la vista en los cantiles, nieve
    // en las caras tendidas, nieve azul a sombra y blanca a sol (así la cima se recorta contra el horizonte claro)
    mountains: {
      kind: 'peaks', count: 11, dist: [88, 110], height: [18, 32], width: [14, 22], sun: [0.45, 0.75, 0.4], ambient: 0.45,
      shade: 0x34496a, lit: 0x8ea4bf, snow: 0xffffff, snowShade: 0x8fa9d2, snowFrom: 0.5,
      haze: 0xe4f1fa, hazeAmt: 0.12, hazeFar: 0.3, mist: 0.9, mistTop: 0.45,
    },
    clouds: { top: 0xffffff, belly: 0xb9cfe2, rim: 0xfff1df, y: [9, 14], r: [58, 72], puff: [2.4, 5], stretch: 1.4, height: 0.65, haze: 0.2 },
    ramp: { kind: 'ice', slab: 0.04, inset: 0.04, speed: 0.8, deck: 0xe6f2fa, edge: 0xb8dcf0, under: 0x4f7ea2, support: 0x8cbede, arrow: 0x2f7fb3, arrowGlow: 0.35, accent: 0xd6f0ff, accentGlow: 0.15, stripeA: 0xe8f6ff, stripeB: 0x2f7fb3, seam: 0x9cc6e2 },
    pit: { wall: [[0, 0xf2fbff, 0.25], [0.08, 0xbfe6fb, 0.2], [0.22, 0x7cc4ec, 0.18], [0.45, 0x3f8fc8, 0.12], [0.8, 0x1d4f86, 0.05], [1.3, 0x0b1c38, 0], [2.2, 0x02050c, 0]], shadeJitter: 0.14, floor: { color: 0x03070f, glow: 0 }, veins: { count: { low: 0, medium: 0, high: 0 }, len: 0.5, width: 0.02, color: 0x9ad8ff, glow: 0 }, icicles: { count: { low: 6, medium: 10, high: 16 }, len: [0.12, 0.3], radius: 0.03, color: 0xbfe6fb, tip: 0xf4fcff, glow: 0.3 }, rim: { width: 0.2, edgeW: 0.03, stripe: 0.32, slant: 0.12, jag: 0.03, a: 0xf4fbff, aGlow: 0.05, b: 0x2f7fb3, bGlow: 0.1, edge: 0x9ad8ff, edgeGlow: 0.45 }, pulse: { speed: 0.8, amount: 0.08 } },
    bunker: { snow: true, tint: 0xe2eeff, glow: 0.14, glowColor: 0xe8f4ff, height: 0.045, rim: 0.82, damp: [0, 1], grain: [0.08, 90], deco: { shape: 'none', density: 0, size: 0.04, scale: 3, a: 0x8a8070, b: 0x6a6256 }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  canyon: {
    obstacles: { kind: 'cactus', colors: [0xff5fa0, 0xffc13c], body: 0x3f9a5c, trim: 0xfff0c8, wood: 0x9a5a34, warn: [0xffc13c, 0x5a1a24], glow: 0.35, warnGlow: 0.3 },
    cupRim: { kind: 'sunburst', ring: 0xfff6e0, ringGlow: 0.5, a: 0xffc13c, b: 0x6a1f30, c: 0x8f3040, tip: 0xffe2a0, glow: 0.25, pulse: 0.15 },
    mountains: { kind: 'mesas', count: 9, dist: [88, 110], height: [12, 24], width: [16, 26], sun: [0.6, 0.75, -0.2], ambient: 0.38, strata: [0x4a1820, 0x62242a, 0x7a322e, 0x5c2226, 0x904232], top: 0xb8603e, haze: 0x330f1e, hazeAmt: 0.15, hazeFar: 0.3, mist: 0.75, mistTop: 0.4 },
    clouds: { top: 0x8a3a50, belly: 0x3a1526, rim: 0xd0603a, y: [9, 15], r: [70, 92], puff: [2.3, 4.5], stretch: 2.2, height: 0.38, haze: 0.3 },
    bunker: { snow: false, tint: 0xf09468, glow: 0.3, glowColor: 0xff9a70, height: 0.04, rim: 0.7, damp: [0.05, 1.2], grain: [0.22, 80], deco: { shape: 'pebble', density: 0.1, size: 0.035, scale: 3, a: 0x8a4a2e, b: 0x6a3624 }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  autumn: {
    obstacles: { kind: 'mushroom', colors: [0xc23a1e, 0x8a4ab0, 0x5a7a2e], body: 0xf0dcb8, trim: 0xffe9b8, wood: 0x6e4526, warn: [0xb3261e, 0xfff0cc], glow: 0.2, warnGlow: 0.2 },
    cupRim: { kind: 'leaves', ring: 0xffffff, ringGlow: 0.5, a: 0xb3321e, b: 0x7a2f6a, c: 0x6a4a1e, tip: 0xffd27a, glow: 0, pulse: 0 },
    // sus motas son hojas que caen (bajan y no brillan), no luciérnagas
    motes: { kind: 'leaf', count: 90, color: 0xffa200, accent: 0xd94f1a, size: 0.14, rise: -0.35, sway: 0.5 },
    mountains: { kind: 'hills', count: 12, dist: [88, 110], height: [10, 18], width: [22, 34], sun: [0.55, 0.7, 0.4], ambient: 0.5, dark: 0x2a1020, mid: 0x4e2226, light: 0xa85a2e, rim: 0.5, haze: 0x291024, hazeAmt: 0.12, hazeFar: 0.3, mist: 0.7, mistTop: 0.45 },
    clouds: { top: 0x432344, belly: 0x1b0e1e, rim: 0xd98a3a, y: [9, 15], r: [70, 92], puff: [2.7, 5.4], stretch: 1.6, height: 0.55, haze: 0.3 },
    bunker: { snow: false, tint: 0xe2be8c, glow: 0.3, glowColor: 0xffd0a0, height: 0.035, rim: 0.72, damp: [0.18, 1.6], grain: [0.2, 85], deco: { shape: 'leaf', density: 0.14, size: 0.05, scale: 3, a: 0xd9692a, b: 0xa8341e }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  night: {
    obstacles: { kind: 'mushroom', colors: [0x4b8bff, 0xa06bff, 0xff8fd0], body: 0xdfe6ff, trim: 0xf4f8ff, wood: 0x6a5a7a, warn: [0xff5a6e, 0xeef2ff], glow: 0.4, warnGlow: 0.3 },
    cupRim: { kind: 'stars', ring: 0xffffff, ringGlow: 0.5, a: 0x7cb3ff, b: 0xffe08a, c: 0xb48cff, tip: 0xffffff, glow: 0.6, pulse: 0.35 },
    // Molinos de Noche: torre encalada con sillares, banda azul, teja, farol y bombillas en las aspas
    mill: {
      kind: 'tower', base: 0x6f6a78, body: 0xd9d2c5, bodyAlt: 0x3f5a8a, trim: 0x8a8496, roof: 0xb8403a, roofAlt: 0x8f2f2c,
      window: 0xffc46b, windowGlow: 1, door: 0x2a2630, arm: 0x5a3a24, sail: 0xe8dcc0, sailAlt: 0xc9b48a, cap: 0x3d3d5c, tip: 0xffd27a, edge: null, glow: 0.9, bulbs: true,
    },
    lanterns: { shape: 'hex', frame: 0x23262f, colors: [0xff4a3d, 0xffb020, 0xff5fb0, 0xffe066, 0x5fd8ff], halo: 0.95 },
    stars: { tints: [0xffffff, 0xcfe0ff, 0xfff0d0], band: 0.4, tilt: 0.5, size: 0.9, twinkle: 0.45 },
    motes: { kind: 'firefly', count: 60, color: 0xd6ff7a, accent: 0x8fe03a, size: 0.26, rise: 0.05, sway: 0.7 },
    clouds: { top: 0x446199, belly: 0x1a274a, rim: 0x7fa8e8, y: [9, 15], r: [70, 92], puff: [2.4, 5], stretch: 1.9, height: 0.45, haze: 0.3 },
    bunker: { snow: false, tint: 0xb8c2dc, glow: 0.32, glowColor: 0xb0c4ff, height: 0.035, rim: 0.74, damp: [0.1, 1.4], grain: [0.18, 90], deco: { shape: 'pebble', density: 0.06, size: 0.035, scale: 3, a: 0x7c869e, b: 0x56607a }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  volcano: {
    obstacles: { kind: 'basalt', colors: [0xff5a14, 0xff8a2a], body: 0x3a2e30, trim: 0x6a5652, warn: [0xffe08a, 0x1c1416], glow: 1.1, warnGlow: 0.5 },
    cupRim: { kind: 'magma', ring: 0xfff0d8, ringGlow: 0.6, a: 0xff7a1a, b: 0xff3c0a, c: 0x1c1416, tip: 0x3a2c2c, glow: 1, pulse: 0.4 },
    backVolcano: { rock: 0x2c2023, ash: 0x584a48, burnt: 0x170f11, lava: 0xff4a0c, lavaHot: 0xffc040, glow: 0xff5a14, glowSize: 12 },
    cupHalo: { base: 0xffa030, top: 0xff3c0a, spark: 0xffe08a, height: 1.05, flare: 1.35, strength: 0.5 },
    motes: { kind: 'ember', count: 140, color: 0xff7a2a, accent: 0xb3200a, size: 0.12, rise: 0.9, sway: 0.4 },
    clouds: { top: 0x6a302a, belly: 0x2e1010, rim: 0xb0401c, y: [9, 15], r: [70, 92], puff: [3, 6], stretch: 1.3, height: 0.7, haze: 0.3 },
    ramp: { kind: 'basalt', slab: 0.06, inset: 0.04, speed: 0.9, deck: 0x262022, edge: 0x342827, under: 0x120c0c, support: 0x1f1818, arrow: 0xff5a20, arrowGlow: 1, accent: 0xff3a10, accentGlow: 0.8, stripeA: 0xff8a2a, stripeB: 0x180f0f, seam: 0x0b0707 },
    pit: { wall: [[0, 0x2e2220, 0], [0.1, 0x4f2c20, 0.04], [0.22, 0x221918, 0], [0.4, 0x5c2414, 0.14], [0.7, 0x120c0b, 0], [1.3, 0x050303, 0], [1.8, 0x3a0e04, 0.25], [2.2, 0xc8400e, 0.7]], shadeJitter: 0.22, floor: { color: 0xff5a14, glow: 0.85 }, veins: { count: { low: 4, medium: 6, high: 8 }, len: 0.6, width: 0.03, color: 0xff6a1a, glow: 1.1 }, icicles: { count: { low: 0, medium: 0, high: 0 }, len: [0.1, 0.2], radius: 0.03, color: 0x2e2220, tip: 0x2e2220, glow: 0 }, rim: { width: 0.2, edgeW: 0.03, stripe: 0.32, slant: 0.12, jag: 0.03, a: 0x1d1514, aGlow: 0, b: 0xff7a1a, bGlow: 0.55, edge: 0xffb040, edgeGlow: 0.9 }, pulse: { speed: 1.6, amount: 0.18 } },
  },
  caldera: {
    obstacles: { kind: 'basalt', colors: [0xff6a1a, 0xffa030], body: 0x463838, trim: 0x786460, warn: [0xffd23f, 0x2a1a16], glow: 1, warnGlow: 0.45 },
    cupRim: { kind: 'magma', ring: 0xfff0d8, ringGlow: 0.6, a: 0xffa030, b: 0xff5a1a, c: 0x2a2022, tip: 0x4a3a38, glow: 0.9, pulse: 0.4 },
    cupHalo: { base: 0xffb040, top: 0xff5a1a, spark: 0xffe6a0, height: 0.95, flare: 1.3, strength: 0.45 },
    motes: { kind: 'ember', count: 180, color: 0xff8a3a, accent: 0xb82a0c, size: 0.11, rise: 0.7, sway: 0.4 },
    clouds: { top: 0x5c3a36, belly: 0x2e1a1a, rim: 0xc8602c, y: [9, 15], r: [70, 92], puff: [3, 6], stretch: 1.3, height: 0.7, haze: 0.3 },
    ramp: { kind: 'basalt', slab: 0.06, inset: 0.04, speed: 0.9, deck: 0x2b2326, edge: 0x3b2d2b, under: 0x150e0e, support: 0x241b1b, arrow: 0xff7a1a, arrowGlow: 1.1, accent: 0xff5212, accentGlow: 0.9, stripeA: 0xffa53a, stripeB: 0x1a1414, seam: 0x0d0909 },
  },
  // neón (Salón Arcade): metal azul noche y luces de recreativa; sin nubes: las suyas son ASCII
  neon: {
    // rebotes magenta, cian y ámbar, como los tres de la mesa de las referencias
    obstacles: { kind: 'arcade', colors: [0xff4fd8, 0x35d6ff, 0xffd07a], body: 0x232a4a, trim: 0x4a5580, warn: [0xffd07a, 0x161a30], glow: 0.9, warnGlow: 0.6 },
    cupRim: { kind: 'arcade', ring: 0xffffff, ringGlow: 0.95, a: 0xffffff, b: 0x4dffb8, c: 0x35d6ff, tip: 0xffffff, glow: 0.7, pulse: 0.15 },
    // muros de metal con tubo de neón (arcadeWalls.js): el color del tubo no va aquí, recorre el espectro
    walls: { kind: 'arcade', metal: 0x3a446f, metalLight: 0x6f7db0, metalDark: 0x232a4c, glow: 1 },
    stars: { tints: [0xffffff, 0xffffff, 0x35d6ff, 0xff4fd8], band: 0.3, tilt: -0.4, size: 0.85, twinkle: 0.5 },
    motes: { kind: 'neon', count: 120, color: 0x35d6ff, accent: 0xff4fd8, size: 0.16, rise: 0.25, sway: 0.3 },
    loop: {
      kind: 'neon', colors: [0x35d6ff, 0xff4fd8, 0x9a5cff], bed: 0x1a2248, line: 0xffffff, curb: 0x2b3357, curbAlt: null, hull: 0x12162e,
      rail: 0x35d6ff, accentRails: true, frame: 0x343d68, spine: 0x9a5cff, plate: 0x1e2444, plateAlt: 0x343d68, lip: 0x343d68, sign: 0x0e1126, glow: 0.9,
    },
    // placa de metal con flechas ámbar
    boost: { kind: 'arcade', base: 0x14182f, baseAlt: 0x3a2a1c, arrow: 0xffd07a, arrowEdge: 0xfff4dc, frame: 0x56618f, frameAlt: 0x232a4a, accent: 0xff4fd8, speed: 1.6, glow: 0.9, pulse: false },
    // túnel de pinball: entrada magenta y salida cian
    portal: { kind: 'arcade', in: 0xff4fd8, out: 0x35d6ff },
    bunker: { snow: false, tint: 0x5a5470, glow: 0.22, glowColor: 0x6a64a0, height: 0.03, rim: 0.7, damp: [0, 1], grain: [0.22, 90], deco: { shape: 'none', density: 0, size: 0.04, scale: 3, a: 0x8a8070, b: 0x6a6256 }, glitch: { amount: 0.6, band: 9, shift: 0.05, speed: 1.4, a: 0x35d6ff, b: 0xff4fd8 } },
  },
  cyber2078: {
    obstacles: { kind: 'neon', colors: [0x00f0ff, 0xff007f, 0xffd23f], body: 0x1a1830, trim: 0x2c2a4a, warn: [0xffd23f, 0x16142a], glow: 0.9, warnGlow: 0.6 },
    cupRim: { kind: 'tech', ring: 0x00f0ff, ringGlow: 0.7, a: 0xffd23f, b: 0x00f0ff, c: 0xff007f, tip: 0xffffff, glow: 0.6, pulse: 0.3 },
    // Cyberpunk2078: molino de paneles con aristas cian y velas rosas; looping de metal con bordillos de aviso amarillos
    mill: {
      kind: 'neon', base: 0x0e0c1e, body: 0x14122a, bodyAlt: 0x1d1a3a, trim: 0x2c2a4a, roof: 0x1d0f33, roofAlt: 0x26143f,
      window: 0xffd23f, windowGlow: 0.9, door: 0x0a0914, arm: 0x222244, sail: 0x1a1830, sailAlt: 0xff007f, cap: 0x00f0ff, tip: 0xff007f, edge: 0x00f0ff, glow: 0.9, bulbs: false,
    },
    loop: {
      kind: 'neon', colors: [0x00f0ff, 0xff007f, 0xffd23f], bed: 0x1a1d2a, line: 0xffd23f, curb: 0x16142a, curbAlt: 0xffd23f, hull: 0x12101f,
      rail: 0x00f0ff, accentRails: true, frame: 0x2c2a4a, spine: 0xff007f, plate: 0x161a2e, plateAlt: 0x161a2e, lip: 0x2c2a4a, sign: 0x0c0e1e, glow: 0.9,
    },
    stars: { tints: [0xffffff, 0xffffff, 0x00f0ff, 0xff007f], band: 0.3, tilt: -0.4, size: 0.85, twinkle: 0.5 },
    motes: { kind: 'neon', count: 120, color: 0x00f0ff, accent: 0xff007f, size: 0.16, rise: 0.25, sway: 0.3 },
    boost: { kind: 'cyber', base: 0x1a1400, baseAlt: 0x2a2000, arrow: 0xffd23f, arrowEdge: 0xffd23f, frame: 0xf2f2f2, frameAlt: 0xb8b8b8, accent: 0xffd23f, speed: 0.9, glow: 0.3, pulse: true },
    bunker: { snow: false, tint: 0x4a4854, glow: 0.2, glowColor: 0x5a5870, height: 0.03, rim: 0.7, damp: [0.2, 2.2], grain: [0.2, 90], deco: { shape: 'none', density: 0, size: 0.04, scale: 3, a: 0x8a8070, b: 0x6a6256 }, glitch: { amount: 0.6, band: 9, shift: 0.05, speed: 1.4, a: 0xffd23f, b: 58879 } },
  },
  gardenNight: {
    obstacles: { kind: 'mushroom', colors: [0xff5fb0, 0x5fd8ff, 0xffb020], body: 0xece4ff, trim: 0xfff6d8, wood: 0x6a5478, warn: [0xff5fb0, 0xf6f0ff], glow: 0.4, warnGlow: 0.3 },
    cupRim: { kind: 'petals', ring: 0xffffff, ringGlow: 0.5, a: 0xff7ac8, b: 0xb88cff, c: 0x2a7a5a, tip: 0xfff0fa, glow: 0.45, pulse: 0.25 },
    // solo guirnalda, sin farolillos (usuario, 2026-12-01)
    festoon: { post: 0x2a2438, wire: 0x222222, socket: 0x3a3028, colors: [0xff4a3d, 0xffb020, 0xff5fb0, 0xffe066, 0x5fd8ff] },
    stars: { tints: [0xffffff, 0xe0d4ff, 0xffe2f2], band: 0.35, tilt: -0.6, size: 0.9, twinkle: 0.4 },
    motes: { kind: 'firefly', count: 90, color: 0xd6ff7a, accent: 0xffd75a, size: 0.26, rise: 0.05, sway: 0.7 },
    clouds: { top: 0x44377c, belly: 0x1b1638, rim: 0xc07ad8, y: [9, 15], r: [70, 92], puff: [2.6, 5.3], stretch: 1.7, height: 0.5, haze: 0.3 },
    bunker: { snow: false, tint: 0xc8c0dc, glow: 0.32, glowColor: 0xc4b8ff, height: 0.035, rim: 0.74, damp: [0.1, 1.4], grain: [0.18, 90], deco: { shape: 'pebble', density: 0.06, size: 0.035, scale: 3, a: 0x8a82a0, b: 0x625a78 }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  beachNight: {
    obstacles: { kind: 'buoy', colors: [0xff7a2e, 0xff4a6a], body: 0x24405e, trim: 0xeaf8ff, wood: 0x7a5636, lamp: 0x7affea, warn: [0xff7a2e, 0xeaf8ff], glow: 0.9, warnGlow: 0.3 },
    cupRim: { kind: 'shells', ring: 0xffffff, ringGlow: 0.5, a: 0xb8a67a, b: 0xff8a5a, c: 0x3ab8ff, tip: 0xe0d2a4, glow: 0.45, pulse: 0.25 },
    // sin farolillos (salían del agua); las antorchas, en la orilla: la tierra firme empieza a 7-9 m (usuario, 2026-12-01)
    torches: {
      gap: 5, near: 1.6, far: 13,
      stone: 0x6f6a62, cane: 0xb98a4a, knot: 0x6b4423, basket: 0x7a4a24, rim: 0xd9a760, ember: 0xff5a14,
      flame: [0xfff1b0, 0xffa01e, 0xe8380a], halo: 0xff7a20, size: 1.3,
    },
    stars: { tints: [0xffffff, 0xd0f4ff, 0xbfe0ff], band: 0.5, tilt: 0.3, size: 0.95, twinkle: 0.4 },
    motes: { kind: 'firefly', count: 50, color: 0x7affea, accent: 0x3ab8ff, size: 0.24, rise: 0.04, sway: 0.9 },
    mountains: { kind: 'mesas', count: 8, dist: [88, 110], height: [8, 16], width: [16, 26], sun: [-0.4, 0.6, -0.5], ambient: 0.3, strata: [0x0e1e32, 0x142a44, 0x1a3452, 0x12243c, 0x22406a], top: 0x5aa6c8, haze: 0x0a1c3b, hazeAmt: 0.1, hazeFar: 0.3, mist: 0.7, mistTop: 0.4 },
    clouds: { top: 0x4468a6, belly: 0x182a52, rim: 0x5fc8d8, y: [9, 15], r: [70, 92], puff: [2.4, 4.8], stretch: 2, height: 0.42, haze: 0.3 },
    boost: { kind: 'planks', base: 0x3a4652, baseAlt: 0x242e38, arrow: 0x7affea, arrowEdge: 0x1f8fff, frame: 0x6b4a2e, frameAlt: 0x3a2618, accent: 0xb8fff4, speed: 1.4, glow: 0.55, pulse: false },
    bunker: { snow: false, tint: 0xc6d0e8, glow: 0.34, glowColor: 0xb8d0ff, height: 0.03, rim: 0.76, damp: [0.08, 1.2], grain: [0.18, 100], deco: { shape: 'shell', density: 0.09, size: 0.04, scale: 3, a: 0xe4e0f0, b: 0xb8a8c8 }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },  // La Estación Orbital (hoyo 22): metal gris azulado con luz cian y blanca. Orbes de energía (reactor con anillo),
  // brazos de radar (barras de energía con avisos amarillo y negro), cajas de carga con circuitos; el hoyo con aro
  // técnico; propulsores y rampa de chapa con flechas cian; el vacío, un pozo de metal que se apaga hacia el azul del
  // espacio con borde de rayas de peligro; placas de gravedad violetas que frenan; el salto de hiperespacio, cian y blanco
  space: {
    obstacles: { kind: 'neon', colors: [0x3ff4ff, 0xeafcff, 0x7aa8ff], body: 0x2a3140, trim: 0x8a96aa, warn: [0xffc21f, 0x14161c], glow: 0.8, warnGlow: 0.5 },
    cupRim: { kind: 'tech', ring: 0x3ff4ff, ringGlow: 0.7, a: 0xeafcff, b: 0x3ff4ff, c: 0x7aa8ff, tip: 0xffffff, glow: 0.6, pulse: 0.3 },
    stars: { tints: [0xffffff, 0xdfe8ff, 0xfff0dc], band: 0.25, tilt: 0.5, size: 0.7, twinkle: 0.25 },
    ramp: { kind: 'ice', slab: 0.04, inset: 0.04, speed: 0.9, deck: 0x5c6676, edge: 0x3ff4ff, under: 0x262c38, support: 0x8a96aa, arrow: 0x3ff4ff, arrowGlow: 0.8, accent: 0xeafcff, accentGlow: 0.5, stripeA: 0xffc21f, stripeB: 0x14161c, seam: 0x3a4250 },
    boost: { kind: 'ice', base: 0x3a4250, baseAlt: 0x2a3140, arrow: 0x3ff4ff, arrowEdge: 0xeafcff, frame: 0x8a96aa, frameAlt: 0x5c6676, accent: 0x3ff4ff, speed: 1.8, glow: 0.7, pulse: false },
    pit: { wall: [[0, 0x5c6676, 0.05], [0.15, 0x3a4250, 0], [0.5, 0x1c2230, 0], [1, 0x0a1430, 0.15], [1.6, 0x0a1c4a, 0.35], [2.2, 0x10285a, 0.5]], shadeJitter: 0.08, floor: { color: 0x000000, glow: 0, open: true }, veins: { count: { low: 1, medium: 2, high: 4 }, len: 0.6, width: 0.02, color: 0x3ff4ff, glow: 0.9 }, icicles: { count: { low: 0, medium: 0, high: 0 }, len: [0.1, 0.2], radius: 0.03, color: 0x8a96aa, tip: 0xeafcff, glow: 0 }, rim: { width: 0.2, edgeW: 0.03, stripe: 0.3, slant: 0.14, jag: 0, a: 0xffc21f, aGlow: 0.25, b: 0x14161c, bGlow: 0, edge: 0x3ff4ff, edgeGlow: 0.8 }, pulse: { speed: 0.8, amount: 0.15 } },
    bunker: { snow: false, tint: 0x6a5acd, glow: 0.45, glowColor: 0x9a8cff, height: 0.02, rim: 0.8, damp: [0, 1], grain: [0.1, 120], deco: { shape: 'none', density: 0, size: 0.04, scale: 3, a: 0xb8b0ff, b: 0x8a80e0 }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
    portal: { in: 0x3ff4ff, out: 0xeafcff },
    // mamparos de casco (spaceWalls.js) y sus postes (wallCorners.js)
    walls: { kind: 'space', hull: 0x3a4352, hullDark: 0x232a36, stripeA: 0xffc21f, stripeB: 0x15171c, led: 0x3ff4ff, glow: 1 },
  },
  // La Galaxia Arcoíris: latón y luz fría, como las barandillas de la cinta; el ámbar marca lo que se mueve. Las piezas van
  // oscuras para que destaquen sobre las bandas de color
  galaxia: {
    obstacles: { kind: 'neon', colors: [0xffd86b, 0x6fe3ff, 0xeaf6ff], body: 0x2a2f4a, trim: 0xc9a45c, warn: [0xffb43a, 0x14182c], glow: 0.8, warnGlow: 0.5 },
    cupRim: { kind: 'stars', ring: 0xffffff, ringGlow: 0.8, a: 0xffd86b, b: 0x6fe3ff, c: 0xeaf6ff, tip: 0xffffff, glow: 0.6, pulse: 0.3 },
    loop: {
      kind: 'neon', colors: [0xffc46b, 0x6bd5ff, 0xff7ad9], bed: 0x181c34, line: 0xeaf6ff, curb: 0xc9a45c, curbAlt: 0x6fe3ff, hull: 0x12162a,
      rail: 0xeaf6ff, accentRails: true, frame: 0x2a2f4a, spine: 0xc9a45c, plate: 0x1e2340, plateAlt: 0x343b62, lip: 0x2a2f4a, sign: 0x12162a, glow: 0.8,
    },
    ramp: { kind: 'ice', slab: 0.05, inset: 0.04, speed: 1.1, deck: 0x232845, edge: 0xc9a45c, under: 0x12162a, support: 0xc9a45c, arrow: 0xffd86b, arrowGlow: 0.9, accent: 0x6fe3ff, accentGlow: 0.6, stripeA: 0xffb43a, stripeB: 0x14182c, seam: 0x343b62 },
    boost: { kind: 'ice', base: 0x232845, baseAlt: 0x171b33, arrow: 0xffd86b, arrowEdge: 0xffffff, frame: 0xc9a45c, frameAlt: 0x8a6f3c, accent: 0x6fe3ff, speed: 1.8, glow: 0.8, pulse: false },
    bunker: { snow: false, tint: 0x3a2f7a, glow: 0.4, glowColor: 0x9a8cff, height: 0.02, rim: 0.8, damp: [0, 1], grain: [0.2, 140], deco: { shape: 'none', density: 0, size: 0.04, scale: 3, a: 0xffffff, b: 0xffffff }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  // Islas en las Nubes: ruinas de piedra clara, cristal cian y oro viejo. El cian es el del cristal de la fuente y el
  // portal de la salida; el oro marca lo que se mueve
  skyIsles: {
    obstacles: { kind: 'totem', colors: [0x35d6ff, 0x7be9ff, 0x2fb4f0], body: 0xd8ccb0, trim: 0xf2c65a, wood: 0x8d8270, warn: [0xf2b43a, 0x5b5346], glow: 0.7, warnGlow: 0.2 },
    cupRim: { kind: 'sunburst', ring: 0xffffff, ringGlow: 0.7, a: 0xf2c65a, b: 0xfff3cf, c: 0x35d6ff, tip: 0xffffff, glow: 0.5, pulse: 0.3 },
    ramp: { kind: 'ice', slab: 0.05, inset: 0.05, speed: 0.8, deck: 0xcfc4aa, edge: 0xf2c65a, under: 0x7d735f, support: 0xa79b82, arrow: 0x35d6ff, arrowGlow: 0.9, accent: 0x7be9ff, accentGlow: 0.6, stripeA: 0xe6dcc2, stripeB: 0xd9a23a, seam: 0xa79b82 },
    bunker: { snow: false, tint: 0xf3dfae, glow: 0.05, glowColor: 0xfff0cc, height: 0.05, rim: 0.85, damp: [0, 1], grain: [0.08, 90], deco: { shape: 'none', density: 0, size: 0.04, scale: 3, a: 0xffffff, b: 0xffffff }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  // El Gran Cañón: madera curtida, hierro forjado y piedra gris cálida sobre roca roja; el dorado del polvo marca lo que
  // empuja. Los mismos colores de madera, hierro y piedra que el modelo (01-TOOLS/blender/canon)
  granCanon: {
    obstacles: { kind: 'mine', colors: [0xa8604a, 0x9a5642, 0xe0a83a], body: 0xa8604a, trim: 0xd9a888, wood: 0x7c6048, warn: [0xd8b484, 0x5e4030], glow: 0.12, warnGlow: 0 },
    cupRim: { kind: 'sunburst', ring: 0xffffff, ringGlow: 0.3, a: 0xf2dcb0, b: 0xc8452c, c: 0x8a3a26, tip: 0xfff2d8, glow: 0.05, pulse: 0 },
    loop: {
      kind: 'barrel', colors: [0xc8452c, 0xe0a83a, 0xf2dcb0], bed: 0x407c2a, line: 0x4e8c34, curb: 0x957558, curbAlt: 0x806148, hull: 0x86694f,
      rail: 0x6b5341, accentRails: false, frame: 0x6c737e, spine: 0x6b5341, plate: 0x6c737e, plateAlt: 0x50565f, lip: 0xaab0b8, sign: 0xf6e3b4, glow: 0,
    },
    ramp: { kind: 'timber', slab: 0.05, inset: 0.05, speed: 0.8, deck: 0x957558, edge: 0x6b5341, under: 0x2c1a10, support: 0x6b5341, arrow: 0xf6e3b4, arrowGlow: 0.05, accent: 0x6c737e, accentGlow: 0, stripeA: 0x6b5341, stripeB: 0x26150d, seam: 0x3a2214 },
    boost: { kind: 'dust', base: 0xa87e58, baseAlt: 0x8a6244, arrow: 0xfff3d2, arrowEdge: 0x4a2a1a, frame: 0x6b5341, frameAlt: 0x50565f, accent: 0xf6d896, speed: 1.6, glow: 0.3, pulse: false },
    bunker: { snow: false, tint: 0xf6e2b8, glow: 0.05, glowColor: 0xffe8c0, height: 0.05, rim: 0.6, damp: [0.05, 1.3], grain: [0.14, 90], deco: { shape: 'pebble', density: 0.07, size: 0.035, scale: 3, a: 0xb06a48, b: 0xc9a27c }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
    walls: { kind: 'ashlar', stones: [0x9c8064, 0xa68a6c, 0x8e7258, 0xae9274, 0x96785c], cap: [0xae9474, 0xa48a6a, 0xb69c7c], mortar: 0x5e4836 },
  },
  // El Umbral Rúnico: piedra gris pizarra con musgo y tallas que brillan. El cian y el violeta son magia; el rosa marca lo
  // que se mueve (los cubos de la calle este)
  runas: {
    obstacles: { kind: 'rune', colors: [0xff7fa6, 0xf07fc8, 0xff8f9e], body: 0x5c6167, trim: 0x8c9399, warn: [0x4fd8ff, 0x2e3237], glow: 1.1, warnGlow: 0.7 },
    cupRim: { kind: 'vortex', ring: 0xf4eeff, ringGlow: 0.35, a: 0xb77bff, b: 0x7f5fd8, c: 0x4fd8ff, tip: 0xe6d6ff, glow: 0.55, pulse: 0.25 },
    cupSwirl: { r: 1.15, color: 0xa78bff, hot: 0xe9dcff, strength: 0.5, speed: 0.35, light: 0xa27bff, lightPower: 0.9 },
    motes: { kind: 'firefly', dual: true, count: 90, color: 0x5fe0ff, accent: 0xb06bff, size: 0.2, rise: 0.05, sway: 0.8 },
    walls: { kind: 'rune', stone: 0x72757a, light: 0x9b9ea1, dark: 0x32353a, moss: 0x43592f, mossAmt: 0.5, carve: 0.6 },
    loop: {
      kind: 'night', colors: [0x4fd8ff, 0xb77bff, 0xe95bd9], bed: 0x2e3237, line: 0x9fe9ff, curb: 0x5c6167, curbAlt: 0x8c9399, hull: 0x24282c,
      rail: 0x8c9399, accentRails: true, frame: 0x3a4046, spine: 0x5c6167, plate: 0x2e3237, plateAlt: 0x454b51, lip: 0x5c6167, sign: 0x24282c, glow: 0.7,
    },
    ramp: { kind: 'basalt', slab: 0.06, inset: 0.05, speed: 0.7, deck: 0x565c62, edge: 0x8c9399, under: 0x24282c, support: 0x3f454b, arrow: 0x4fd8ff, arrowGlow: 0.8, accent: 0xb77bff, accentGlow: 0.6, stripeA: 0x8c9399, stripeB: 0x2e3237, seam: 0x33383d },
    boost: { kind: 'rune', base: 0x353b42, baseAlt: 0x20252b, arrow: 0x2bb4e0, arrowEdge: 0x7fe0f5, frame: 0x4b5259, frameAlt: 0x23282d, accent: 0xb77bff, speed: 0.9, glow: 0.35, pulse: false },
    pit: { wall: [[0, 0x5c6167, 0.02], [0.15, 0x454b51, 0], [0.5, 0x2a3234, 0], [1, 0x18211f, 0.05], [1.6, 0x23403e, 0.2], [2.2, 0x3f6f6c, 0.35]], shadeJitter: 0.12, floor: { color: 0x3f6f6c, glow: 0.35 }, veins: { count: { low: 1, medium: 2, high: 3 }, len: 0.5, width: 0.02, color: 0x4fd8ff, glow: 0.8 }, icicles: { count: { low: 0, medium: 0, high: 0 }, len: [0.1, 0.2], radius: 0.03, color: 0x4d7a2e, tip: 0x6f9a3e, glow: 0 }, rim: { width: 0.18, edgeW: 0.03, stripe: 0.3, slant: 0, jag: 0.03, a: 0x8c9399, aGlow: 0, b: 0x5c6167, bGlow: 0, edge: 0x4fd8ff, edgeGlow: 0.5 }, pulse: { speed: 0.6, amount: 0.25 } },
    // musgo húmedo: frena como la arena
    bunker: { snow: false, tint: 0x64863f, glow: 0.02, glowColor: 0x5f9a4a, height: 0.045, rim: 0.7, damp: [0.75, 1.6], grain: [0.3, 70], deco: { shape: 'pebble', density: 0.1, size: 0.035, scale: 3, a: 0x7a828a, b: 0x565c62 }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
    // vórtice en pie dentro de un arco de piedra (assets/portalArco.js); in y out, también las partículas y la onda del paso
    portal: {
      in: 0x8f6bff, out: 0x4fd8ff, kind: 'arch',
      a: { rim: 0x9a6bff, arm: 0x7a5cff, armB: 0x8fa8ff, hot: 0xe2d8ff, deep: 0x0c0626, spark: 0xb79bff },
      b: { rim: 0x3fcfff, arm: 0xe95bd9, armB: 0x7f6bff, hot: 0xffd6f6, deep: 0x090a2c, spark: 0x8fe6ff },
    },
  },
  // La Mansión Encantada: piedra gris azulada, hierro negro y latón viejo. El naranja es de velas y ventanas; el verde y el
  // violeta, de los espíritus
  mansion: {
    // colors: la marca que brilla en lápidas y cruces, y el bajo de la sábana de cada fantasma
    obstacles: { kind: 'mansion', colors: [0xa98bff, 0x7dffb0, 0xffb052], body: 0xa0a4ba, trim: 0xd0d3e2, warn: [0xe0a944, 0x4c4859], glow: 0.7, warnGlow: 0.25 },
    // árbol de rebote (course.trees): corteza muerta y cara de calabaza (assets/arbolMuerto.js)
    deadTree: { bark: 0x8a7d9c, dark: 0x4a4258, moss: 0x5f8260, glow: 0xffa03c },
    // círculo de espiritismo en oro y violeta
    cupRim: { kind: 'stars', ring: 0xfff6e0, ringGlow: 0.5, a: 0xf2c05a, b: 0xb48cff, c: 0x7dffb0, tip: 0xfff0c8, glow: 0.65, pulse: 0.3 },
    // luz tenue de velas alrededor; con ella, el dibujo del aro sigue el embudo de la cripta
    cupSwirl: { r: 1.1, color: 0xffb060, hot: 0xffe6b8, strength: 0.35, speed: 0.2, light: 0xffa650, lightPower: 0.9 },
    stars: { tints: [0xffffff, 0xcfd8ff, 0xe6d8ff], band: 0.35, tilt: 0.5, size: 0.8, twinkle: 0.45 },
    // fuegos fatuos: unos verdes y otros violetas
    motes: { kind: 'firefly', dual: true, count: 70, color: 0x8dffc8, accent: 0xb48cff, size: 0.24, rise: 0.06, sway: 0.9 },
    walls: { kind: 'rune', stone: 0x7d7b90, light: 0xb0aec4, dark: 0x343140, moss: 0x3f5a42, mossAmt: 0.25, carve: 0.6, inlay: 0xf0bc58 },
// puente roto del foso: tablas viejas con clavos de hierro; la punta astillada, clara, dice dónde acaba
    ramp: { kind: 'bridge', slab: 0.06, inset: 0.05, speed: 0.8, deck: 0x8a6a52, edge: 0x6b4e3c, under: 0x1c1418, support: 0x5a4236, arrow: 0xffcf7a, arrowGlow: 0.55, accent: 0x34323c, accentGlow: 0.3, stripeA: 0xe8c890, stripeB: 0x140e12, seam: 0x1c1214 },
    boost: { kind: 'ice', base: 0x0c100e, baseAlt: 0x050706, arrow: 0x3dff7c, arrowEdge: 0xd6ffe2, frame: 0x2fd468, frameAlt: 0x12522c, accent: 0x9dffbe, speed: 1.8, glow: 0.8, pulse: false },
    // fosa: piedra arriba, tierra negra y niebla verde al fondo; el borde lleva un filo verde para verlo a tiempo
    pit: { wall: [[0, 0x6a6878, 0.02], [0.15, 0x5a5668, 0.03], [0.5, 0x4a4452, 0.08], [1, 0x343a3c, 0.12], [1.6, 0x26503e, 0.3], [2, 0x2c6048, 0.4]], shadeJitter: 0.14, floor: { color: 0x2c6048, glow: 0.4 }, veins: { count: { low: 1, medium: 2, high: 3 }, len: 0.45, width: 0.022, color: 0x6b5a3f, glow: 0 }, icicles: { count: { low: 0, medium: 0, high: 0 }, len: [0.1, 0.2], radius: 0.03, color: 0x6b5a3f, tip: 0x8a7550, glow: 0 }, rim: { width: 0.18, edgeW: 0.03, stripe: 0.3, slant: 0, jag: 0.03, a: 0xa3a1b4, aGlow: 0, b: 0x5d5a6b, bGlow: 0, edge: 0x7dffb0, edgeGlow: 0.55 }, pulse: { speed: 0.6, amount: 0.25 } },
    // tierra removida de tumba, con piedrecillas y astillas de hueso
    bunker: { snow: false, tint: 0x927a60, glow: 0.05, glowColor: 0xb08a68, height: 0.05, rim: 0.62, damp: [0.45, 1.5], grain: [0.3, 60], deco: { shape: 'pebble', density: 0.1, size: 0.035, scale: 3, a: 0xd8cfb8, b: 0x6a5a4c }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
    // espejo de pie (assets/portalEspejo.js); in y out, también las partículas y la onda del paso
    portal: {
      in: 0xb79bff, out: 0x9fe8ff, kind: 'mirror',
      a: { rim: 0xa98bff, arm: 0xcfc4f5, armB: 0x7a5fd0, hot: 0xf6f2ff, deep: 0x150f2c, gold: 0xe0ae4a, goldDark: 0x7a5420, wood: 0x6b4838, gem: 0x9a6bff, wax: 0xf2e6cc, flame: 0xffb347 },
      b: { rim: 0x8fd8ff, arm: 0xc4e2f2, armB: 0x5f7fd0, hot: 0xf2fbff, deep: 0x0d1430, gold: 0xe0ae4a, goldDark: 0x7a5420, wood: 0x6b4838, gem: 0x5fd0ff, wax: 0xf2e6cc, flame: 0xffb347 },
    },
  },
  // El Barco del Kraken: madera cálida, latón e hierro. El verde venenoso es del kraken; el azul, de las velas
  barco: {
    obstacles: { kind: 'ship', colors: [0xb8743c, 0xc4803f, 0xa86634], body: 0xb8743c, trim: 0x6a7078, wood: 0x9a5c30, warn: [0xe0ae4a, 0x5a3420], glow: 0.05, warnGlow: 0.18 },
    // rosa de los vientos en oro y azul
    cupRim: { kind: 'stars', ring: 0xffffff, ringGlow: 0.4, a: 0xf2c05a, b: 0x3f86e0, c: 0xc8342c, tip: 0xfff0c8, glow: 0.4, pulse: 0.2 },
    clouds: { top: 0x8a7a94, belly: 0x3e3c54, rim: 0xff9a56, y: [9, 15], r: [70, 92], puff: [2.8, 5.6], stretch: 2.1, height: 0.42, haze: 0.3 },
    motes: { kind: 'firefly', count: 40, color: 0xffd08a, accent: 0xffffff, size: 0.12, rise: 0.03, sway: 0.6 },
    // el molino de este tema es un tentáculo que golpea la cubierta (assets/kraken.js)
    mill: { kind: 'tentacle' },
    ramp: { kind: 'bridge', slab: 0.06, inset: 0.05, speed: 0.8, deck: 0xb07a48, edge: 0x7d4f2c, under: 0x24140c, support: 0x6b4226, arrow: 0xffe6a8, arrowGlow: 0.35, accent: 0xe0ae4a, accentGlow: 0.15, stripeA: 0xe8c890, stripeB: 0x3a2214, seam: 0x3a2214 },
    boost: { kind: 'planks', base: 0x7a4c2a, baseAlt: 0x5e3a20, arrow: 0xffd76a, arrowEdge: 0xe08a2c, frame: 0xc9973e, frameAlt: 0x7d4f2c, accent: 0xfff0b8, speed: 1.6, glow: 0.45, pulse: false },
    // arena de los sacos de lastre
    bunker: { snow: false, tint: 0xecd29a, glow: 0.05, glowColor: 0xffe2a8, height: 0.05, rim: 0.62, damp: [0.08, 1.3], grain: [0.16, 90], deco: { shape: 'pebble', density: 0.05, size: 0.03, scale: 3, a: 0xb89468, b: 0xd8c094 }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  // La Fortaleza de los Espectros: gris pizarra, azul acero y óxido oscuro. El azul pálido (escarcha) marca siempre lo que
  // golpea o lo que lleva a otro sitio
  fortaleza: {
    // colors: la escarcha de rejas, péndulos y espectro. body: piedra; trim: óxido
    obstacles: { kind: 'prison', colors: [0xaee0ff, 0xc6eaff, 0x93d2f7], body: 0x6d7883, trim: 0x8a5a42, warn: [0xb9e4fb, 0x39424b], glow: 0.55, warnGlow: 0.3 },
    // hielo gris azulado, agarrado a la losa: escarcha en el filo y poco brillo (el cielo reflejado parecía una pegatina)
    ice: { deep: 0x8fb0c2, pale: 0xb4cdd9, frost: 0xf2f8fb, rough: 0.34, env: 0.4 },
    // sin aro ni dibujo: la misma piedra hasta el filo del hoyo
    cupRim: { plain: true, kind: 'frost', ring: 0xf4fcff, ringGlow: 0.85, a: 0x9bd8f8, b: 0x5f9cc4, c: 0x7cc4ec, tip: 0xe6f7ff, glow: 0.6, pulse: 0.25 },
    // almas que giran sobre la losa y se traga el hoyo
    cupSouls: { r: 1.55, color: 0x5aa6cc, hot: 0xa9ddf5, frost: 0x8fcdec, shade: 0x0a141c, strength: 0.9, speed: 0.11 },
    // aguanieve y bruma: motas pálidas que derivan
    motes: { kind: 'firefly', count: 60, color: 0xc4def0, accent: 0xffffff, size: 0.12, rise: 0.05, sway: 0.9 },
    // el molino de este tema es un rastrillo (assets/rastrillo.js)
    mill: { kind: 'portcullis', iron: 0x59626b, rust: 0x8a5a42, frost: 0xb9e4fb, glow: 0.7 },
    // losas partidas del puente; en las juntas y en el labio, escarcha en vez de lava
    ramp: { kind: 'basalt', slab: 0.06, inset: 0.05, speed: 0.8, deck: 0x6a747e, edge: 0x525b64, under: 0x1b2026, support: 0x454e57, arrow: 0xd8f1ff, arrowGlow: 0.6, accent: 0x8cc8ea, accentGlow: 0.35, stripeA: 0xc6eaff, stripeB: 0x232a31, seam: 0x2a3138 },
    // foso: sillería que se pierde en la niebla; el filo de escarcha lo enseña a tiempo
    pit: { wall: [[0, 0x6c7680, 0.04], [0.15, 0x545d66, 0.03], [0.5, 0x39414a, 0.03], [1, 0x272e35, 0.05], [1.6, 0x46545f, 0.15], [2, 0x5c6d7a, 0.25]], shadeJitter: 0.16, floor: { color: 0x5c6d7a, glow: 0.25 }, veins: { count: { low: 0, medium: 1, high: 2 }, len: 0.4, width: 0.02, color: 0x9fcbe6, glow: 0.1 }, icicles: { count: { low: 5, medium: 8, high: 12 }, len: [0.1, 0.26], radius: 0.025, color: 0xa8d4ec, tip: 0xecf9ff, glow: 0.25 }, rim: { width: 0.18, edgeW: 0.03, stripe: 0.32, slant: 0, jag: 0.03, a: 0x8c98a3, aGlow: 0.02, b: 0x47515a, bGlow: 0, edge: 0xaee0ff, edgeGlow: 0.55 }, pulse: { speed: 0.6, amount: 0.15 } },
    // escombros: cascotes de sillar sobre polvo gris
    bunker: { snow: false, tint: 0x99a2aa, glow: 0.05, glowColor: 0xb9c8d4, height: 0.05, rim: 0.6, damp: [0.35, 1.4], grain: [0.3, 55], deco: { shape: 'pebble', density: 0.1, size: 0.04, scale: 3, a: 0xc2cad1, b: 0x4d565f }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
    // solo si el modelo, que trae los muros, no carga
    walls: { kind: 'ashlar', stones: [0x66707a, 0x5a646e, 0x727d87, 0x505a63, 0x6b7680], cap: [0x86919c, 0x7a858f, 0x8f9ba6], mortar: 0x2f363d },
    // jaula montacargas (assets/portalJaula.js); in y out, también las partículas y la onda del paso
    portal: {
      in: 0x8fd2f7, out: 0xa9cfe2, kind: 'cage',
      a: { iron: 0x68727c, rust: 0x8f5c42, frost: 0xb9e4fb, glow: 0x7fd0ff },
      b: { iron: 0x68727c, rust: 0x8f5c42, frost: 0xbfe2f4, glow: 0x86bcd8 },
    },
  },
  // La Plaza de Las Ventas: almagre de la barrera, albero, papel rizado y los paños de torear. El rosa del capote marca solo lo
  // que lanza la bola; el rojo de la muleta, solo lo que cierra el paso. Sin `walls`: la barrera es del modelo
  ventas: {
    // los campos propios de cada pieza los explica assets/ventasPiezas.js. papel, palo y acero: banderillas; granito: bolardos
    obstacles: {
      kind: 'toro', colors: [0xc8102e, 0xf2c230, 0x1f7a3a], body: 0x191210, trim: 0xe4d6b4, wood: 0xb98a55, warn: [0xc8102e, 0xf2efe6], glow: 0, warnGlow: 0,
      pelo: 0x191210, lomo: 0x2b1c13, hocico: 0x2a2220, polvo: 0xb08a55, cuerno: 0xe4d6b4, punta: 0x1d1815, pezuna: 0x17120f,
      divisas: [[0xc8102e, 0xf2c230], [0x1f7a3a, 0xf2efe6], [0x1d4fa3, 0xf2efe6]],
      papel: [[0xc8102e, 0xf4bd17, 0xf4bd17, 0xc8102e], [0xf5f1e8, 0xc8102e], [0x12833f, 0xf5f1e8]],
      palo: 0xb98a55, acero: 0xb9bec4, granito: 0x9b968e,
    },
    // sin aro: la acera llega hasta el filo del hoyo
    cupRim: { plain: true, kind: 'sunburst', ring: 0x7c2a20, ringGlow: 0, a: 0xb5202a, b: 0xe0ad32, c: 0xc65a3c, tip: 0xf1ece0, glow: 0.1, pulse: 0 },
    mill: { kind: 'muleta', cloth: 0xb3121d, hem: 0x8a0d17, wood: 0xa87845, cord: 0xcdb88c },
    // tablones de carpintería de plaza, pintados de almagre en los cantos
    ramp: { kind: 'timber', slab: 0.06, inset: 0.05, speed: 0.7, deck: 0xb08757, edge: 0x7c2a20, under: 0x3a2118, support: 0x7c2a20, arrow: 0xf1ece0, arrowGlow: 0.05, accent: 0xe0ad32, accentGlow: 0, stripeA: 0xf1ece0, stripeB: 0x7c2a20, seam: 0x6d4f31 },
    // out: el rosa del capote; lining: el vuelto amarillo; stitch: los pespuntes
    boost: { kind: 'capote', out: 0xe8407f, lining: 0xe9ae24, stitch: 0xffe3ef, base: 0xd0467e, baseAlt: 0xa93263, arrow: 0xf6ecd2, arrowEdge: 0xe0b03a, frame: 0xe0b03a, frameAlt: 0xb98a26, accent: 0xe0b03a, speed: 1.4, glow: 0.05, pulse: false },
    // albero regado y pisado: oscuro, liso y con algún terrón
    bunker: { kind: 'barro', snow: false, tint: 0x7d5d3f, glow: 0, glowColor: 0xffe2b4, height: 0.025, rim: 0.7, damp: [0.55, 1.5], grain: [0.2, 60], deco: { shape: 'pebble', density: 0.05, size: 0.035, scale: 3, a: 0x94734f, b: 0x57402b }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
  },
  // La Gran Operación: juguete de plástico y látex. Verde claro = empuja; amarillo y negro = foso
  operacion: {
    // colors: glóbulos rojos; body: hueso; trim: acero; wood: la otra mitad de las píldoras; warn: tonos de hueso, sin rayas de aviso
    obstacles: { kind: 'surgery', colors: [0xd3202a, 0xc21a26, 0xdf2f33], body: 0xf3e8cf, trim: 0xb9c3c9, wood: 0xf39a1f, warn: [0xfff6e0, 0xc39a62], glow: 0.08, warnGlow: 0.15 },
    // el hoyo va limpio: el corazón ya es la diana
    cupRim: { plain: true, kind: 'petals', ring: 0xffffff, ringGlow: 0.3, a: 0xe0342c, b: 0xb3121b, c: 0xff8a80, tip: 0xffe0dc, glow: 0.2, pulse: 0.4 },
    // latido: con cada pico del monitor sale del hoyo una onda en forma de corazón que enciende las venas del suelo
    cupPulse: { r: 1.85, beat: 1, color: 0xff6f63, hot: 0xffe2d6, vein: 0x8c0a1c, shade: 0x3a0208, strength: 0.9 },
    // el molino de este tema es el asterisco de piel (assets/asterisco.js)
    mill: { kind: 'asterisk', skin: 0xb97a5c, dark: 0x5a2c22, deep: 0x1c0b09, stain: 0x4a2a10, cloth: 0x4f9ccb, clothDark: 0x2f6f9c, hem: 0xe8f4f8 },
    // depresor de madera
    ramp: { kind: 'wood', slab: 0.06, inset: 0.05, speed: 0.8, deck: 0xdcb277, edge: 0xc4965c, under: 0x6b4a2c, support: 0xb98a54, arrow: 0xffffff, arrowGlow: 0.35, accent: 0xffc52e, accentGlow: 0.15, stripeA: 0xffc52e, stripeB: 0x23262a, seam: 0xa87a48 },
    // el colon empuja: flechas verdes sobre tejido oscuro
    boost: { kind: 'racing', base: 0x8f2f3e, baseAlt: 0xb0444f, arrow: 0xb9ffb0, arrowEdge: 0x4fe06a, frame: 0xc9525c, frameAlt: 0x7a2432, accent: 0xb9ffb0, speed: 1.6, glow: 0.7, pulse: false },
    pit: { wall: [[0, 0x7a1f2a, 0.04], [0.2, 0x5a1520, 0.03], [0.8, 0x3a0c16, 0.03], [2, 0x16040a, 0.02]], shadeJitter: 0.12, floor: { color: 0x120308, glow: 0 }, veins: { count: { low: 0, medium: 2, high: 4 }, len: 0.5, width: 0.03, color: 0xb0444f, glow: 0.1 }, icicles: { count: { low: 0, medium: 0, high: 0 }, len: [0.1, 0.2], radius: 0.02, color: 0x8f2f3e, tip: 0xc9525c, glow: 0 }, rim: { width: 0.16, edgeW: 0.03, stripe: 0.3, slant: 0.1, jag: 0, a: 0xffc52e, aGlow: 0.1, b: 0x23262a, bGlow: 0, edge: 0xc9d2d8, edgeGlow: 0.1 }, pulse: { speed: 0.8, amount: 0.1 } },
    // algodones
    bunker: { snow: true, tint: 0xffffff, glow: 0.1, glowColor: 0xffffff, height: 0.05, rim: 0.7, damp: [0, 1], grain: [0.08, 40], deco: { shape: 'none', density: 0, size: 0.03, scale: 3, a: 0xffffff, b: 0xf0f4f6 }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
    portal: { in: 0x7fd8ff, out: 0xbdeeff, kind: 'drip' },
  },
  // La Tumba del Faraón: arenisca, lapislázuli, turquesa y oro. El escarabajo alado es su emblema: puerta y bloques
  tumba: {
    // body: arenisca; trim: arenisca tallada; wood: hueco de la talla; colors: oro, lapislázuli y turquesa
    obstacles: { kind: 'scarab', colors: [0xd9a52e, 0x2a4fa0, 0x2fa79b], body: 0xc79c66, trim: 0xdcb984, wood: 0x6e4a2c, warn: [0xd9a52e, 0x6e4a2c], glow: 0, warnGlow: 0 },
    // solo un filete de oro: el césped llega hasta el filo del hoyo
    cupRim: { plain: true, kind: 'sunburst', ring: 0xfff2c4, ringGlow: 0.25, a: 0xd9a52e, b: 0x2a4fa0, c: 0x2fa79b, tip: 0xfff0c0, glow: 0.2, pulse: 0 },
    // arena de oro que escribe jeroglíficos alrededor del hoyo (assets/arenaJeroglificos.js). Exclusivo de este tema
    cupGlyphs: { gold: 0xe8ad35, pale: 0xffe6a0, dark: 0xb57a26, blue: 0x3a6fe0, green: 0x35c4b4 },
    // aceleradores del rodeo: lapislázuli con flechas de oro. layer: por encima de las capas del suelo del modelo (césped 2,
    // hilo 3); sin él, en la vista general los tapaba el césped
    boost: { kind: 'racing', base: 0x1c3a80, baseAlt: 0x2a4fa0, arrow: 0xffd76a, arrowEdge: 0xfff0c0, frame: 0xd9a52e, frameAlt: 0x8a6420, accent: 0x2fa79b, speed: 1.6, glow: 0.4, pulse: false, layer: 4 },
    // arenas movedizas: embudo que gira en cada pit con kind 'quicksand' (assets/arenasMovedizas.js)
    quicksand: { sand: 0xb8895e, pale: 0xe6c18a, dark: 0x4a2e1c, deep: 0x1c100a, depth: 0.5, spin: 0.55, arms: 3 },
    motes: { kind: 'firefly', count: 40, color: 0xffd890, accent: 0xfff4d0, size: 0.08, rise: 0.03, sway: 0.5 },
    // pozo de sillares: hoy no se ve (los fosos de la tumba son abismo abierto o remolino)
    pit: { wall: [[0, 0x9a744a, 0.04], [0.3, 0x6e5038, 0.03], [0.9, 0x3a2a30, 0.03], [2, 0x15101c, 0.02]], shadeJitter: 0.14, floor: { color: 0x100c16, glow: 0 }, veins: { count: { low: 0, medium: 1, high: 2 }, len: 0.4, width: 0.02, color: 0x6e5038, glow: 0 }, icicles: { count: { low: 0, medium: 0, high: 0 }, len: [0.1, 0.2], radius: 0.02, color: 0x6e5038, tip: 0x9a744a, glow: 0 }, rim: { width: 0.16, edgeW: 0.03, stripe: 0.34, slant: 0, jag: 0.02, a: 0xc79c66, aGlow: 0, b: 0x7d5a34, bGlow: 0, edge: 0xd9a52e, edgeGlow: 0.1 }, pulse: { speed: 0.5, amount: 0 } },
    // arena del desierto con ondas del viento
    bunker: { snow: false, tint: 0xe2ba7c, glow: 0, glowColor: 0xffe2b4, height: 0.04, rim: 0.7, damp: [0.05, 1.4], grain: [0.14, 80], deco: { shape: 'pebble', density: 0.03, size: 0.03, scale: 3, a: 0xb89058, b: 0xf0d6a0 }, glitch: { amount: 0, band: 8, shift: 0, speed: 1, a: 0xffffff, b: 0xffffff } },
    // solo si el modelo, que trae los muros, no carga
    walls: { kind: 'ashlar', stones: [0xc79c66, 0xb98d58, 0xd3aa74, 0xad8250, 0xc09560], cap: [0xd9b47e, 0xcfa870, 0xe0be8a], mortar: 0x6e4a2c },
    // la cobra: el tubo no se ve; destello de oro en la boca y en el tesoro (assets/portalCobra.js)
    portal: { in: 0xffcf5a, out: 0xffe08a, kind: 'cobra' },
  },
};

// goldenHour (modo carrera) lleva las mismas fichas que meadowDay (copia: ningun tema comparte objetos con otro)
THEME_DECOR.goldenHour = structuredClone(THEME_DECOR.meadowDay);
// turbo de karting: azul eléctrico como la placa que pinta Blender debajo, flechas blancas con filo cian y marco a cuadros
THEME_DECOR.goldenHour.boost = { kind: 'racing', base: 0x10306e, baseAlt: 0x1d5fd0, arrow: 0xffffff, arrowEdge: 0x7fe0ff, frame: 0xf4f4f0, frameAlt: 0x131313, accent: 0xffb347, speed: 2.2, glow: 0.6, pulse: false };
delete THEME_DECOR.goldenHour.bunker; // la carrera no tiene búnkeres (las fichas de búnker son solo de temas con arena)
