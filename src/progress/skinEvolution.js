// Evolución de las bolas míticas durante la partida: de 0 a 5, uno por cada hoyo al par o mejor. Se calcula con la
// tarjeta (no se guarda en SkinFX: en vivo se crea uno nuevo en cada hoyo), así que vuelve sola tras recargar y
// empieza en 0 en cada partida. Solo cambia la imagen.
export const MAX_EVOLUTION = 5;

/** `card`: [{ strokes, par } | null]. Las bolas que no son míticas se quedan siempre en 0. */
export function skinEvolution(skin, card) {
  if (skin?.tier !== 'mythic') return 0;
  let n = 0;
  for (const h of card ?? []) if (h && h.strokes >= 0 && h.par != null && h.strokes <= h.par) n++;
  return Math.min(MAX_EVOLUTION, n);
}
