// Skins de bola: solo cambian la apariencia, nunca la física ni el resultado.
// unlock: { level } por nivel, { wins } por victorias o { challenge } por logro.

// Tiers de rareza. `color` es el marco del tier.
export const TIERS = {
  common: { name: 'Común', order: 0, color: '#9AA4B2', icon: '●' },
  uncommon: { name: 'Poco común', order: 1, color: '#4ADE80', icon: '◆' },
  rare: { name: 'Rara', order: 2, color: '#3B82F6', icon: '▲' },
  epic: { name: 'Épica', order: 3, color: '#A855F7', icon: '⬟' },
  legendary: { name: 'Legendaria', order: 4, color: '#F59E0B', icon: '★' },
  mythic: { name: 'Mítica', order: 5, color: '#EF4444', icon: '✦' },
};

/** Alias retrocompatible: antes eran Bronce…Esmeralda, ahora son los tiers. */
export const RARITIES = TIERS;

// Acabado, efectos y sonido por defecto de cada tier (el «upgrade base»).
const TIER_FINISH = {
  common: { preset: 'satin', roughness: 0.42, metalness: 0, clearcoat: 0 },
  uncommon: { preset: 'pearl', roughness: 0.28, metalness: 0, clearcoat: 0.6 },
  rare: { preset: 'pbr', roughness: 0.2, metalness: 0.3, clearcoat: 1 },
  epic: { preset: 'layered', roughness: 0.15, metalness: 0.45, clearcoat: 1 },
  legendary: { preset: 'hdr', roughness: 0.12, metalness: 0.7, clearcoat: 1 },
  mythic: { preset: 'reactive', roughness: 0.08, metalness: 0.9, clearcoat: 1 },
};
const TIER_FX = {
  common: { trail: { style: 'default', width: 0.5, taper: 0 }, aura: null, hit: 'generic', roll: null, wall: 'generic', lip: null, sink: 'generic' },
  uncommon: { trail: { style: 'ribbon', width: 0.6, taper: 0.3 }, aura: null, hit: 'puff', roll: null, wall: 'generic', lip: null, sink: 'generic' },
  rare: { trail: { style: 'ribbon', width: 0.7, taper: 0.5 }, aura: null, hit: 'tinted', roll: 'glints', wall: 'tinted', lip: null, sink: 'tinted' },
  epic: { trail: { style: 'ribbon_particles', width: 0.8, taper: 0.6 }, aura: null, hit: 'burst', roll: 'glints', wall: 'burst', lip: null, sink: 'burst' },
  legendary: { trail: { style: 'shaped', width: 1, taper: 0.7 }, aura: 'soft', hit: 'burst', roll: 'sparks', wall: 'burst', lip: 'flash', sink: 'cinematic' },
  mythic: { trail: { style: 'shaped', width: 1.1, taper: 0.8 }, aura: 'pulse', hit: 'signature', roll: 'signature', wall: 'signature', lip: 'flash', sink: 'transform' },
};
// Sets reales de src/game/audio.js: neon, steel, solar, dragon, ice, void, holo, gold. Los tiers bajos usan 'generic' (sin voz extra).
const TIER_SFX = { common: 'generic', uncommon: 'generic', rare: 'steel', epic: 'holo', legendary: 'steel', mythic: 'void' };

// Legendarias con rastro en el suelo: sin estela ni chispas al rodar. El golpe, el reposo y el aura son los de su tier.
const CARPET_FX = { trail: { style: 'none' }, roll: null };

// Midas y Platino: solo rastro en el suelo, choque y hoyo. Ni estela, ni capa envolvente, ni aura; el resto, lo genérico
// del juego (golpe y labio).
const GROUND_FX = { trail: { style: 'none' }, aura: null, roll: null, hit: 'generic', lip: null };

function defineSkin(d) {
  const tier = d.tier;
  const trailColor = d.trail;
  const fx = TIER_FX[tier];
  return {
    ...d,
    rarity: tier, // alias legado de `tier`
    lore: d.lore ?? '',
    palette: { base: d.base, accent: d.accent, secondary: d.secondary ?? d.accent, glow: d.shimmer ?? d.accent },
    finish: { ...TIER_FINISH[tier], ...(d.finish ?? {}) },
    shader: d.shader ?? null,
    fx: { ...fx, ...(d.fx ?? {}), trail: { color: trailColor, ...fx.trail, ...(d.fx?.trail ?? {}) } },
    sfx: { set: d.sfx ?? TIER_SFX[tier] ?? 'generic' },
    counter: d.counter ?? (tier === 'legendary' || tier === 'mythic'),
    variants: d.variants ?? ['base'],
    rarePatterns: d.rarePatterns ?? [],
  };
}

const RAW_SKINS = [
  { id: 'classic', name: 'Bola Blanca', tier: 'common', lore: 'La de siempre: blanca y sin adornos.', pattern: 'solid', base: '#ffffff', accent: '#ffffff', trail: '#ffffff', finish: { roughness: 0.45, metalness: 0, clearcoat: 0, dimples: 0.5 }, unlock: null },
  { id: 'sunset', name: 'Atardecer', tier: 'uncommon', pattern: 'gradient', base: '#ffb347', accent: '#ff2e88', trail: '#ff7ab8', unlock: { level: 3 } },
  { id: 'galaxy', lowTex: 'skins/low/galaxy.webp', lowEmissive: 0.8, name: 'Galaxia', tier: 'epic', sfx: 'void', shader: 'galaxy', pattern: 'galaxy', lore: 'Un millón de soles girando en tu bolsillo.', base: '#0b0620', accent: '#b26bff', secondary: '#35d6ff', shimmer: '#ffb86b', trail: '#c99bff', finish: { shiny: true, roughness: 0.08, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.1, envMapIntensity: 0.6, dimples: 0.03 }, fx: { trail: { width: 2.35, taper: 0 } }, unlock: { level: 5 } },
  { id: 'supernova_solar', lowTex: 'skins/low/supernova_solar.webp', lowEmissive: 0.9, name: 'Supernova Solar', tier: 'legendary', sfx: 'solar', pattern: 'solar_supernova', base: '#ed450c', accent: '#ffb703', secondary: '#fffbeb', shimmer: '#ffffff', trail: '#ffb703', finish: { roughness: 0.55, metalness: 0.1, clearcoat: 0, iridescence: 0, envMapIntensity: 0.3, dimples: 0.3 }, fx: { trail: { width: 2.35, taper: 0 } }, unlock: { challenge: 'streak5' } },
  { id: 'gold', lowTex: 'skins/low/gold.webp', lowEmissive: 0.2, name: 'Oro puro', tier: 'epic', sfx: 'gold', shader: 'gold', pattern: 'solid', base: '#ffcc33', accent: '#fff3b0', trail: '#ffd84d', finish: { shiny: true, roughness: 0.14, metalness: 1, clearcoat: 0.2, clearcoatRoughness: 0.1, envMapIntensity: 1.1, dimples: 0.03 }, unlock: { wins: 5 } },
  { id: 'lava', name: 'Lava', tier: 'epic', sfx: 'dragon', shader: 'lava', pattern: 'flame', base: '#1a0b0a', accent: '#ff5a1f', secondary: '#ffb429', shimmer: '#fff0b0', trail: '#ff4a1a', finish: { shiny: true, roughness: 0.3, metalness: 0.2, clearcoat: 0.4, clearcoatRoughness: 0.12, envMapIntensity: 0.9, dimples: 0.04 }, unlock: { level: 8 } },
  { id: 'ice', lowTex: 'skins/low/ice.webp', lowEmissive: 0.12, name: 'Criónova', tier: 'legendary', sfx: 'ice', pattern: 'gem', base: '#bff4ff', accent: '#4fb8ff', trail: '#bff4ff', finish: { shiny: true, roughness: 0.12, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.2, iridescence: 0, envMapIntensity: 0.6, dimples: 0.04 }, fx: CARPET_FX, unlock: { challenge: 'tiebreak' } },
  { id: 'crimson_dragon', lowTex: 'skins/low/crimson_dragon.webp', lowEmissive: 0.6, name: 'Dragón Carmesí', tier: 'legendary', sfx: 'dragon', pattern: 'dragon_scales', lore: 'Duerme sobre su tesoro; su ojo se abre cuando todo está en calma.', base: '#190408', accent: '#e11d48', secondary: '#ff9a3c', shimmer: '#ff6a1a', trail: '#ff4d1a', finish: { shiny: true, roughness: 0.28, metalness: 0.7, clearcoat: 0.2, clearcoatRoughness: 0.15, envMapIntensity: 0.9, dimples: 0.04 }, fx: { trail: { width: 2.35, taper: 0 } }, unlock: { challenge: 'bigwins3' } },
  { id: 'kintsugi_neon', lowTex: 'skins/low/kintsugi_neon.webp', lowEmissive: 0.6, name: 'Kintsugi Neón', tier: 'legendary', sfx: 'neon', pattern: 'kintsugi', base: '#0a070c', accent: '#e205ff', secondary: '#00e5ff', shimmer: '#e205ff', trail: '#e205ff', shader: 'kintsugi_neon', finish: { shiny: true, roughness: 0.28, metalness: 0, clearcoat: 0.08, clearcoatRoughness: 0.25, iridescence: 0, envMapIntensity: 0.25, dimples: 0.03 }, fx: CARPET_FX, unlock: { challenge: 'aces3' } },
  { id: 'diamond', lowTex: 'skins/low/diamond.webp', lowEmissive: 0.3, name: 'Diamante', tier: 'legendary', sfx: 'ice', shader: 'diamond', pattern: 'gem', base: '#ffffff', accent: '#6fd3f2', trail: '#e0fbff', finish: { shiny: true, roughness: 0.04, metalness: 0, clearcoat: 0.1, clearcoatRoughness: 0.05, envMapIntensity: 0.3, dimples: 0.02 }, fx: { trail: { width: 2.35, taper: 0 } }, unlock: { wins: 15 } },
  { id: 'holo', lowTex: 'skins/low/holo.webp', lowEmissive: 0.15, name: 'Prisma Holo', tier: 'epic', sfx: 'holo', pattern: 'rainbow', base: '#ffffff', accent: '#ffffff', trail: 'rainbow', finish: { shiny: true, roughness: 0.22, metalness: 1, clearcoat: 0, iridescence: 0.6, envMapIntensity: 1.0, dimples: 0.03 }, unlock: { level: 12 } },
  { id: 'damascus_imperial', lowTex: 'skins/low/damascus_imperial.webp', lowEmissive: 0.1, name: 'Damasco Imperial', tier: 'legendary', sfx: 'steel', pattern: 'damascus', base: '#022c22', accent: '#10b981', secondary: '#38ef7d', shimmer: '#53eaa3', trail: '#38ef7d', finish: { shiny: true, roughness: 0.2, metalness: 1, clearcoat: 0, iridescence: 0, envMapIntensity: 1.1, dimples: 0.03 }, fx: { trail: { width: 2.35, taper: 0 } }, unlock: { challenge: 'birdies15' } },
  { id: 'emerald', lowTex: 'skins/low/emerald.webp', lowEmissive: 0.4, name: 'Esmeralda real', tier: 'legendary', sfx: 'steel', shader: 'emerald', pattern: 'gem', base: '#0b6b45', accent: '#3dffa8', trail: '#3dffa8', finish: { shiny: true, roughness: 0.08, metalness: 0, clearcoat: 0.2, clearcoatRoughness: 0.06, envMapIntensity: 0.4, dimples: 0.02 }, fx: CARPET_FX, unlock: { wins: 30 } },
  { id: 'event_horizon', lowTex: 'skins/low/event_horizon.webp', lowEmissive: 0.7, name: 'Horizonte de Sucesos', tier: 'mythic', sfx: 'void', lore: 'Ni la luz escapa de ella.', pattern: 'solid', base: '#000000', accent: '#ffb25c', secondary: '#ff4d8d', shimmer: '#7a5cff', trail: '#ffb25c', finish: { shiny: true, roughness: 0.34, metalness: 0, clearcoat: 0, clearcoatRoughness: 0.25, iridescence: 0, envMapIntensity: 0.18, dimples: 0.02 }, fx: { trail: { width: 1.9, taper: 0 } }, unlock: { challenge: 'wins50' } },
  { id: 'midas_touch', lowTex: 'skins/low/midas_touch.webp', lowEmissive: 0.2, name: 'Toque de Midas', tier: 'mythic', sfx: 'gold', lore: 'Todo lo que rueda se vuelve oro.', pattern: 'solid', base: '#ffcf4a', accent: '#b8860b', secondary: '#5a3a00', shimmer: '#ffffff', trail: '#ffcf4a', finish: { shiny: true, roughness: 0.08, metalness: 1, clearcoat: 0.15, clearcoatRoughness: 0.1, iridescence: 0, envMapIntensity: 0.85, dimples: 0.03 }, fx: GROUND_FX, unlock: { challenge: 'aces5' } },
  { id: 'antimatter_void', lowTex: 'skins/low/antimatter_void.webp', lowEmissive: 0, name: 'Antimateria del Vacío', tier: 'legendary', sfx: 'void', lore: 'Pesa mucho más de lo que debería. Nadie sabe de qué está hecha.', pattern: 'void_cracks', shader: 'antimatter_void', base: '#1d1a26', accent: '#9a86c8', secondary: '#c9c4dc', shimmer: '#8a82a8', trail: '#6f6888', finish: { shiny: true, roughness: 0.4, metalness: 0.85, clearcoat: 0, clearcoatRoughness: 0.2, iridescence: 0, envMapIntensity: 1.35, dimples: 0 }, fx: { aura: null, roll: null, trail: { style: 'none' }, maxParticles: 18, trailRate: 3 }, unlock: { challenge: 'bigwins5' } },
  { id: 'tormenta_voltaica', lowTex: 'skins/low/tormenta_voltaica.webp', lowEmissive: 0.65, name: 'Tormenta Voltaica', tier: 'legendary', sfx: 'neon', lore: 'Lleva una tormenta encerrada en cristal.', pattern: 'plasma', shader: 'tormenta_voltaica', base: '#1a1040', accent: '#a855f7', secondary: '#f1f5f9', shimmer: '#38bdf8', trail: '#a855f7', finish: { shiny: true, roughness: 0.1, metalness: 0, clearcoat: 0, clearcoatRoughness: 0.1, iridescence: 0, envMapIntensity: 0.3, dimples: 0.03 }, fx: { trail: { width: 2.35, taper: 0 }, maxParticles: 18, trailRate: 8 }, unlock: { level: 15 } },
  { id: 'anima_errante', lowTex: 'skins/low/anima_errante.webp', lowEmissive: 0.5, name: 'Ánima Errante', tier: 'mythic', sfx: 'holo', lore: 'Ha recorrido tantos campos que ya no recuerda el suyo.', pattern: 'spirit', shader: 'anima_errante', base: '#e9e6ff', accent: '#8a7dff', secondary: '#0de0f8', shimmer: '#cbbcff', trail: '#8a7dff', finish: { shiny: true, roughness: 0.34, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.25, iridescence: 0, envMapIntensity: 0.5, dimples: 0.03 }, fx: { trail: { width: 2.2, taper: 0 }, roll: null, maxParticles: 20, trailRate: 5 }, unlock: { challenge: 'matches150' } },
  { id: 'turquesa_pulida', lowTex: 'skins/low/turquesa_pulida.webp', lowEmissive: 0.2, name: 'Turquesa Pulida', tier: 'common', lore: 'Piedra de río pulida hasta brillar. Con sus vetas de siempre.', pattern: 'solid', shader: 'turquesa_pulida', base: '#2ec4b6', accent: '#7ff2e4', secondary: '#5b3a1e', shimmer: '#d4fff8', trail: '#7ff2e4', finish: { shiny: true, roughness: 0.2, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.2, envMapIntensity: 0.5, dimples: 0.03 }, unlock: { level: 2 } },
  { id: 'onix_veteado', lowTex: 'skins/low/onix_veteado.webp', lowEmissive: 0.35, name: 'Ónix Veteado', tier: 'uncommon', lore: 'Negra como una noche larga, con vetas de mármol y polvo de oro.', pattern: 'solid', shader: 'onix_veteado', base: '#0b0b0e', accent: '#e9e4d8', secondary: '#d9a441', shimmer: '#ffffff', trail: '#e9e4d8', finish: { shiny: true, roughness: 0.14, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.12, envMapIntensity: 0.4, dimples: 0.03 }, unlock: { challenge: 'matches10' } },
  { id: 'colibri', lowTex: 'skins/low/colibri.webp', lowEmissive: 0.25, name: 'Colibrí', tier: 'uncommon', lore: 'Plumas que cambian de color según desde dónde la mires. Hecha para los birdies.', pattern: 'solid', shader: 'colibri', base: '#0f6b5a', accent: '#19e3c8', secondary: '#c43bff', shimmer: '#9dffe9', trail: '#19e3c8', finish: { shiny: true, roughness: 0.26, metalness: 0.4, clearcoat: 0, envMapIntensity: 0.9, dimples: 0.03 }, unlock: { challenge: 'birdies5' } },
  { id: 'ambar_fosil', lowTex: 'skins/low/ambar_fosil.webp', lowEmissive: 0.15, name: 'Colmena Real', tier: 'rare', lore: 'Diez birdies y el enjambre ya te conoce. Cuidado: las dueñas siguen en casa.', pattern: 'solid', shader: 'ambar_fosil', base: '#e08a1e', accent: '#ffc24a', secondary: '#5a2d08', shimmer: '#fff1c4', trail: '#ffc24a', finish: { shiny: true, roughness: 0.22, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.14, envMapIntensity: 0.45, dimples: 0.03 }, unlock: { challenge: 'birdies10' } },
  { id: 'laurel_imperial', lowTex: 'skins/low/laurel_imperial.webp', lowEmissive: 0.3, name: 'Laurel Imperial', tier: 'rare', lore: 'Corona de laurel sobre esmalte verde. La primera victoria nunca se olvida.', pattern: 'solid', shader: 'laurel_imperial', base: '#0d3b24', accent: '#e7c25a', secondary: '#f7e6a8', shimmer: '#fff6cf', trail: '#e7c25a', finish: { shiny: true, roughness: 0.18, metalness: 0.6, clearcoat: 0.2, clearcoatRoughness: 0.15, envMapIntensity: 0.9, dimples: 0.03 }, unlock: { wins: 1 } },
  { id: 'diana_neon', lowTex: 'skins/low/diana_neon.webp', lowEmissive: 0.2, name: 'Póker de Ases', tier: 'epic', lore: 'Un hoyo en uno es sacar el as de la manga. Aquí van los cuatro.', pattern: 'solid', shader: 'diana_neon', base: '#f4ecd8', accent: '#d0102e', secondary: '#0c0b18', shimmer: '#ffd76a', trail: '#ffd76a', finish: { shiny: true, roughness: 0.22, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.1, envMapIntensity: 0.75, dimples: 0.03 }, unlock: { challenge: 'ace' } },
  { id: 'fibra_veloz', lowTex: 'skins/low/fibra_veloz.webp', lowEmissive: 0.6, name: 'Fibra Veloz', tier: 'epic', lore: 'Fibra de carbono con venas de brasa. Cuanto más rápido ruedas, más brilla.', pattern: 'solid', shader: 'fibra_veloz', base: '#0c0d10', accent: '#ff6a00', secondary: '#ffb347', shimmer: '#ffd9a0', trail: '#ff6a00', finish: { shiny: true, roughness: 0.2, metalness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.08, envMapIntensity: 0.7, dimples: 0.03 }, unlock: { challenge: 'streak3' } },
  { id: 'doblon_oro', lowTex: 'skins/low/doblon_oro.webp', lowEmissive: 0.3, name: 'Doblón de Oro', tier: 'epic', lore: 'Un botín de monedas antiguas, una a una acuñadas. Para quien se lleva el bote gordo.', pattern: 'solid', shader: 'doblon_oro', base: '#c9922a', accent: '#ffd666', secondary: '#6b4410', shimmer: '#fff0b8', trail: '#ffd666', finish: { shiny: true, roughness: 0.28, metalness: 1, clearcoat: 0, envMapIntensity: 1.1, dimples: 0.03 }, unlock: { challenge: 'bigwin' } },
  { id: 'abyssal_tide', lowTex: 'skins/low/abyssal_tide.webp', lowEmissive: 0.5, name: 'Marea Abisal', tier: 'mythic', sfx: 'ice', lore: 'Trae consigo la luz del fondo del mar.', pattern: 'abyss_veins', shader: 'abyssal_tide', base: '#0b1e36', accent: '#19e3d0', secondary: '#4b6bff', shimmer: '#7dffd8', trail: '#19e3d0', finish: { shiny: true, roughness: 0.3, metalness: 0, clearcoat: 0.15, clearcoatRoughness: 0.2, envMapIntensity: 0.22, dimples: 0.03 }, fx: { trail: { width: 2.1, taper: 0 }, roll: null, maxParticles: 20, trailRate: 6 }, unlock: { challenge: 'birdies50' } },
  // Solo por código (unlock: { code: true }): el código está en codes.js. Se guarda como instancia en el inventario.
  { id: 'culo_chileno', name: 'El Culo del Chileno', tier: 'epic', sfx: 'generic', lore: 'Se le bajó el calzoncillo en el primer swing y ya no se lo subió.', pattern: 'butt', texRes: 384, base: '#eeaa86', accent: '#d52b1e', secondary: '#0039a6', shimmer: '#ffd9c2', trail: '#ffffff', finish: { preset: 'pearl', roughness: 0.45, metalness: 0, clearcoat: 0.15, clearcoatRoughness: 0.4, iridescence: 0, envMapIntensity: 0.55, dimples: 0.04 }, fx: { roll: null }, unlock: { code: true } },
  { id: 'huevo_mio', name: 'El Huevo Mío', tier: 'legendary', sfx: 'generic', lore: 'No se compra, no se gana: se canjea. Y tiene vida propia.', pattern: 'flesh', shader: 'huevo_mio', base: '#c68a78', accent: '#9a4542', secondary: '#4b2721', shimmer: '#f3c7b6', trail: '#c98a7c', finish: { preset: 'pearl', roughness: 0.42, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.45, iridescence: 0, envMapIntensity: 0.55, dimples: 0.04 }, fx: { roll: null }, decor: { hair: { medium: 200, high: 340, color: '#0c0807' } }, unlock: { code: true } },
  // Colección «Ojo Loco»: el mismo ojo realista en tres estados (base, fumao con la esclerótica roja y drogao con
  // la pupila dilatada). Cada variante es su propia skin, para que los rivales la vean tal cual.
  // Fumao y Drogao llevan párpados pintados (`eye.lid`, ver eyelidPass en skinArt.js): Fumao, caídos y pesados; Drogao,
  // abiertos de par en par. Ojo Loco base no los lleva a propósito: no parpadea.
  { id: 'ojo_loco', name: 'Ojo Loco', tier: 'epic', sfx: 'holo', lore: 'No parpadea. Nunca. Gira solo, a tirones, vigilándolo todo.', pattern: 'eyeball', shader: 'ojo_loco', texRes: 384, eye: { iris: '#1e8cff', iris2: '#04195c', collar: '#6fd3ff', pupil: 0.24, red: 0.15 }, base: '#f6f1ea', accent: '#1e8cff', secondary: '#c8394a', shimmer: '#ffffff', trail: '#9fd0ff', finish: { preset: 'pearl', roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, iridescence: 0, envMapIntensity: 0.8, dimples: 0.05 }, unlock: { level: 10 } },
  { id: 'ojo_loco_fumao', name: 'Ojo Loco Fumao', tier: 'epic', sfx: 'holo', lore: 'Rojo como un tomate y tranquilo como un domingo.', pattern: 'eyeball', texRes: 512, eye: { iris: '#6f9a3c', iris2: '#2c3f16', collar: '#9a6a22', pupil: 0.3, red: 1, lid: { skin: '#cf9a82', hu: 0.31, hl: 0.4, width: 1, tilt: -0.04, crease: 0.09, fold: 1, puff: 0.95, bag: '#8c5a63', flush: 0.75, wrinkle: 0.8, shadow: 0.85, lash: 0.8, lashFall: 1, veins: 1 } }, base: '#f3d6cc', accent: '#6f9a3c', secondary: '#c0182a', shimmer: '#ffd0d0', trail: '#ff8a8a', finish: { preset: 'pearl', roughness: 0.14, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 0, envMapIntensity: 0.75, dimples: 0.05 }, unlock: { level: 20 } },
  { id: 'ojo_loco_drogao', name: 'Ojo Loco Drogao', tier: 'epic', sfx: 'void', lore: 'La pupila se le comió el iris. Ve colores que tú no.', pattern: 'eyeball', texRes: 512, eye: { iris: '#4aa3e8', iris2: '#0f2e52', collar: '#c49a3a', pupil: 0.8, red: 0.4, lid: { skin: '#ecc3ad', hu: 0.82, hl: 0.66, width: 1.06, tilt: 0.1, crease: 0.3, fold: 0.12, puff: 0.15, bag: '#a67d8f', flush: 0.15, wrinkle: 0.12, shadow: 0.35, lash: 1.1, veins: 0.55 } }, base: '#f6efe8', accent: '#4aa3e8', secondary: '#c8394a', shimmer: '#b26bff', trail: '#b26bff', finish: { preset: 'pearl', roughness: 0.1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, iridescence: 0.2, envMapIntensity: 0.85, dimples: 0.05 }, unlock: { level: 30 } },
  // Camuflaje de maestría: celdas de oro pulido y de diamante facetado con juntas negras.
  { id: 'oro_diamante', name: 'Oro y Diamante', tier: 'epic', sfx: 'gold', lore: 'El camuflaje que solo luce quien ha ganado de verdad.', pattern: 'camo_oro_diamante', texRes: 384, base: '#ffcf4a', accent: '#cfe9ff', secondary: '#06070d', shimmer: '#ffffff', trail: '#ffe7a0', shader: 'oro_diamante', finish: { shiny: true, roughness: 0.2, metalness: 1, clearcoat: 0.5, clearcoatRoughness: 0.1, iridescence: 0, envMapIntensity: 1.25, dimples: 0.04 }, unlock: { wins: 25 } },
  { id: 'illuminati', name: 'Bola Illuminati', tier: 'epic', sfx: 'gold', lore: 'Nivel 33. El ojo que todo lo ve ya sabía que llegarías.', pattern: 'illuminati', texRes: 384, base: '#0b2a1e', accent: '#ffd34d', secondary: '#1f5a3e', shimmer: '#fff6c8', trail: '#ffd86b', finish: { roughness: 0.3, metalness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.1, iridescence: 0, envMapIntensity: 0.9, dimples: 0.2 }, unlock: { level: 33 } },
  // Prestigio (por nivel) y ranking de victorias: se consiguen con los logros 'prestige*' y 'rank*'.
  { id: 'prestigio_bronce', lowTex: 'skins/low/prestigio_bronce.webp', lowEmissive: 0.6, name: 'Aro de Bronce', tier: 'rare', sfx: 'steel', lore: 'Veinticinco niveles de oficio.', shader: 'prestigio_bronce', pattern: 'gem', base: '#f1d3b0', accent: '#cd7f32', trail: '#ffb067', finish: { shiny: true, roughness: 0.28, metalness: 1, clearcoat: 0.2, envMapIntensity: 1.0, dimples: 0.03 }, unlock: { challenge: 'prestige25' } },
  { id: 'prestigio_plata', lowTex: 'skins/low/prestigio_plata.webp', lowEmissive: 0.65, name: 'Aro de Plata', tier: 'epic', sfx: 'steel', lore: 'Cincuenta niveles y aún afina el golpe.', shader: 'prestigio_plata', pattern: 'gem', base: '#eef2f7', accent: '#9aa8b8', trail: '#ffffff', finish: { shiny: true, roughness: 0.2, metalness: 1, clearcoat: 0.3, envMapIntensity: 1.1, dimples: 0.03 }, unlock: { challenge: 'prestige50' } },
  { id: 'prestigio_oro', lowTex: 'skins/low/prestigio_oro.webp', lowEmissive: 0.8, name: 'Aro de Oro', tier: 'legendary', sfx: 'gold', lore: 'Setenta y cinco niveles de campo.', shader: 'prestigio_oro', pattern: 'stars', base: '#ffe28a', accent: '#d99a00', secondary: '#fff7d1', trail: '#ffc83d', finish: { shiny: true, roughness: 0.16, metalness: 1, clearcoat: 0.3, envMapIntensity: 1.1, dimples: 0.03 }, fx: { trail: { width: 2.35, taper: 0 } }, unlock: { challenge: 'prestige75' } },
  { id: 'prestigio_platino', lowTex: 'skins/low/prestigio_platino.webp', lowEmissive: 0.9, name: 'Aro de Platino', tier: 'mythic', sfx: 'holo', lore: 'Cien niveles. El campo ya la conoce de memoria.', shader: 'prestigio_platino', pattern: 'rainbow', base: '#dffcf8', accent: '#7fe3d6', secondary: '#ffffff', shimmer: '#d6fff9', trail: '#7fe3d6', finish: { shiny: true, roughness: 0.1, metalness: 1, clearcoat: 0.4, envMapIntensity: 1.2, dimples: 0.03 }, fx: GROUND_FX, unlock: { challenge: 'prestige100' } },
  { id: 'rank_semanal', lowTex: 'skins/low/rank_semanal.webp', lowEmissive: 0.85, name: 'Aurora Boreal', tier: 'rare', lore: 'Para quien pisa la cima de la semana: el cielo del norte, encerrado en una bola.', pattern: 'solid', shader: 'aurora_boreal', base: '#06121f', accent: '#3dffb0', secondary: '#a35bff', shimmer: '#b9fff0', trail: '#3dffb0', finish: { shiny: true, roughness: 0.12, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.15, envMapIntensity: 0.6, dimples: 0.03 }, unlock: { challenge: 'rankWeekTop10' } },
  { id: 'rank_semanal_oro', lowTex: 'skins/low/rank_semanal_oro.webp', lowEmissive: 0.15, name: 'Número Uno', tier: 'epic', lore: 'El que manda esta semana corre con el uno pintado. Que te alcancen.', pattern: 'solid', shader: 'numero_uno', base: '#c20a18', accent: '#ff2a2a', secondary: '#ffd45a', shimmer: '#ffffff', trail: '#ff3b30', finish: { shiny: true, roughness: 0.2, metalness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.08, envMapIntensity: 0.55, dimples: 0.03 }, unlock: { challenge: 'rankWeekFirst' } },
  { id: 'rank_mensual', lowTex: 'skins/low/rank_mensual.webp', lowEmissive: 0.35, name: 'Cima Mensual', tier: 'legendary', sfx: 'holo', lore: 'Diez cumbres para diez nombres. Uno es el tuyo.', shader: 'rank_mensual', pattern: 'gradient', base: '#3b1a6e', accent: '#a855f7', secondary: '#ffd9f4', shimmer: '#ffe08a', trail: '#c99bff', finish: { shiny: true, roughness: 0.3, metalness: 0, clearcoat: 0, envMapIntensity: 1.0, dimples: 0.03 }, fx: CARPET_FX, unlock: { challenge: 'rankMonthTop10' } },
  { id: 'rank_mensual_oro', lowTex: 'skins/low/rank_mensual_oro.webp', lowEmissive: 0.25, name: 'Rey del Mes', tier: 'legendary', sfx: 'solar', lore: 'Un mes entero en el trono. La corona pesa; no la sueltes.', shader: 'rank_mensual_oro', pattern: 'gradient', base: '#8a0a1c', accent: '#ffc83d', secondary: '#fff1d6', shimmer: '#ffe08a', trail: '#ffc83d', finish: { shiny: true, roughness: 0.2, metalness: 0, clearcoat: 0, envMapIntensity: 1.0, dimples: 0.02 }, fx: CARPET_FX, unlock: { challenge: 'rankMonthFirst' } },
  { id: 'rank_historico', lowTex: 'skins/low/rank_historico.webp', lowEmissive: 0.2, name: 'Salón de la Fama', tier: 'legendary', sfx: 'steel', lore: 'Cien nombres grabados en mármol y bronce. El tuyo ya es historia.', shader: 'rank_historico', pattern: 'dual', base: '#12101a', accent: '#ffd23f', secondary: '#ff5a6e', shimmer: '#fff2c2', trail: '#ffd23f', finish: { shiny: true, roughness: 0.3, metalness: 0, clearcoat: 0, envMapIntensity: 0.85, dimples: 0.02 }, unlock: { challenge: 'rankHistTop100' } },
];

// Build de portal (VITE_PORTAL): no hay mesas de pago ni ranking online, así que las
// bolas de esos desafíos se ganan con otros que sí se pueden hacer jugando gratis.
const PORTAL = Boolean(import.meta.env?.VITE_PORTAL || globalThis.__GB_PORTAL_TEST__);
const PORTAL_SKINS = {
  rank_semanal: { collection: 'trofeos', lore: 'Veinticinco partidas a sus espaldas.' },
  rank_semanal_oro: { collection: 'trofeos', lore: 'En la muerte súbita nunca tiembla.' },
  rank_mensual: { collection: 'trofeos', lore: 'Colecciona birdies como quien colecciona sellos.' },
  rank_mensual_oro: { collection: 'trofeos', lore: 'Diez victorias seguidas sin despeinarse.' },
  rank_historico: { collection: 'trofeos', lore: 'Trescientas partidas. Una leyenda del minigolf.' },
};
const PORTAL_CHALLENGES = {
  bigwin: { name: 'Gana 10 partidas', goal: 10, stat: 'wins' },
  bigwins3: { name: 'Gana 25 partidas', goal: 25, stat: 'wins' },
  bigwins5: { name: 'Gana 100 partidas', goal: 100, stat: 'wins' },
  rankWeekTop10: { name: 'Juega 25 partidas', goal: 25, stat: 'matches' },
  rankWeekFirst: { name: 'Gana 3 desempates', goal: 3, stat: 'tiebreakWins' },
  rankMonthTop10: { name: 'Consigue 25 birdies', goal: 25, stat: 'birdies' },
  rankMonthFirst: { name: 'Gana 10 partidas seguidas', goal: 10, stat: 'bestStreak' },
  rankHistTop100: { name: 'Juega 300 partidas', goal: 300, stat: 'matches' },
};

// Exclusivas del portal: no se ganan con desafíos, solo caen al azar (al acabar
// partidas, más fácil ganando) o en el cofre del anuncio recompensado. Gratis.
const PORTAL_DROPS = ['galaxy', 'gold', 'holo', 'diamond', 'midas_touch', 'event_horizon'];
for (const id of PORTAL_DROPS) PORTAL_SKINS[id] = { ...PORTAL_SKINS[id], collection: 'exclusivas', unlock: { drop: true } };

// Bola de maestría: se gana al tener todas las que se consiguen jugando (no cuenta las exclusivas).
const MASTERY_SKIN = { id: 'maestria_oro_diamante', name: 'Maestría Oro y Diamante', tier: 'mythic', sfx: 'gold', collection: 'maestría', lore: 'Solo para quien lo ha conseguido todo.', pattern: 'gem', base: '#ffd86b', accent: '#e0fbff', secondary: '#ffffff', shimmer: '#ffffff', trail: '#ffe9a8', finish: { roughness: 0.08, metalness: 1, clearcoat: 0.7, clearcoatRoughness: 0.04, iridescence: 0.35, envMapIntensity: 1.4, dimples: 0.2 }, unlock: { challenge: 'mastery' } };

// en portales no entran las skins secretas de código (bromas internas, no aptas para un portal familiar)
// portal (todos los públicos): fuera las de código y las que bromean con drogas
const PORTAL_HIDDEN = new Set(['ojo_loco_fumao', 'ojo_loco_drogao']);
export const SKINS = [...RAW_SKINS.filter((d) => !(PORTAL && (d.unlock?.code || PORTAL_HIDDEN.has(d.id)))), ...(PORTAL ? [MASTERY_SKIN] : [])].map((d) => defineSkin(PORTAL && PORTAL_SKINS[d.id] ? { ...d, ...PORTAL_SKINS[d.id] } : d));
export const DROP_SKINS = SKINS.filter((s) => s.unlock?.drop);
export const isMasterySkin = (s) => s.unlock?.challenge === 'mastery';
/** Skins que cuentan para la maestría: las que se ganan jugando. */
export const COLLECTION_SKINS = SKINS.filter((s) => !s.unlock?.drop && !isMasterySkin(s));

export const CHALLENGES = [
  { id: 'matches10', name: 'Juega 10 partidas', goal: 10, stat: 'matches' },
  { id: 'birdies5', name: 'Consigue 5 birdies', goal: 5, stat: 'birdies' },
  { id: 'birdies10', name: 'Consigue 10 birdies', goal: 10, stat: 'birdies' },
  { id: 'ace', name: 'Haz un hoyo en uno', goal: 1, stat: 'aces' },
  { id: 'streak3', name: 'Gana 3 partidas seguidas', goal: 3, stat: 'bestStreak' },
  { id: 'streak5', name: 'Gana 5 partidas seguidas', goal: 5, stat: 'bestStreak' },
  { id: 'tiebreak', name: 'Gana un desempate', goal: 1, stat: 'tiebreakWins' },
  { id: 'bigwin', name: 'Gana una mesa de Oro o superior', goal: 1, stat: 'bigWins' },
  { id: 'bigwins3', name: 'Gana 3 mesas de Oro o superior', goal: 3, stat: 'bigWins' },
  { id: 'birdies15', name: 'Consigue 15 birdies', goal: 15, stat: 'birdies' },
  { id: 'aces3', name: 'Haz 3 hoyos en uno', goal: 3, stat: 'aces' },
  { id: 'wins50', name: 'Gana 50 partidas', goal: 50, stat: 'wins' },
  { id: 'aces5', name: 'Haz 5 hoyos en uno', goal: 5, stat: 'aces' },
  { id: 'bigwins5', name: 'Gana 5 mesas de Oro o superior', goal: 5, stat: 'bigWins' },
  { id: 'matches50', name: 'Juega 50 partidas', goal: 50, stat: 'matches' },
  { id: 'matches150', name: 'Juega 150 partidas', goal: 150, stat: 'matches' },
  { id: 'birdies50', name: 'Consigue 50 birdies', goal: 50, stat: 'birdies' },
  { id: 'prestige25', name: 'Alcanza el nivel 25', goal: 25, stat: 'level' },
  { id: 'prestige50', name: 'Alcanza el nivel 50', goal: 50, stat: 'level' },
  { id: 'prestige75', name: 'Alcanza el nivel 75', goal: 75, stat: 'level' },
  { id: 'prestige100', name: 'Alcanza el nivel 100', goal: 100, stat: 'level' },
  // hitos de ranking: los concede el servidor al cerrar la semana/mes (ver Progress.setServerStats)
  { id: 'rankWeekTop10', name: 'Termina una semana en el top 10', goal: 1, stat: 'weeklyTop10' },
  { id: 'rankWeekFirst', name: 'Sé el nº 1 de una semana', goal: 1, stat: 'weeklyFirst' },
  { id: 'rankMonthTop10', name: 'Termina un mes en el top 10', goal: 1, stat: 'monthlyTop10' },
  { id: 'rankMonthFirst', name: 'Sé el nº 1 de un mes', goal: 1, stat: 'monthlyFirst' },
  { id: 'rankHistTop100', name: 'Entra en el top 100 histórico', goal: 1, stat: 'histTop100' },
  ...(PORTAL ? [{ id: 'mastery', name: 'Consigue todas las bolas que se ganan jugando', goal: COLLECTION_SKINS.length, stat: 'collection' }] : []),
]
  .map((c) => (PORTAL && PORTAL_CHALLENGES[c.id] ? { ...c, ...PORTAL_CHALLENGES[c.id] } : c))
  // en el portal, los desafíos cuya bola pasó a exclusiva ya no dan nada: fuera
  .filter((c) => !PORTAL || SKINS.some((s) => s.unlock?.challenge === c.id));

/** Skins de trofeo (ranking y prestigio): se ganan en el servidor, no las lleva un bot ni se sortean. */
export const isTrophySkin = (s) => /^(rank_|prestigio_)/.test(s.id);

export const skinById = (id) => SKINS.find((s) => s.id === id) ?? SKINS[0];
