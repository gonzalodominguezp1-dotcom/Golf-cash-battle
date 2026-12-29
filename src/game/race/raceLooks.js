// Foto y marco de cada corredor en la clasificación de la carrera.
import { AVATAR_ICONS } from '../../progress/avatar.js';
import { LEVEL_FRAMES } from '../../progress/prestige.js';
import { seatLook } from '../../match/playerRules.js';

/** Foto (icono del catálogo, sin repetir) y marco para `n` rivales simulados. Alguno va sin marco, como un jugador nuevo. */
export function rivalLooks(n, rng = Math.random) {
  const icons = [...AVATAR_ICONS];
  for (let i = icons.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [icons[i], icons[j]] = [icons[j], icons[i]];
  }
  const frames = [null, ...LEVEL_FRAMES];
  return Array.from({ length: n }, (_, i) => ({
    avatar: { icon: icons[i % icons.length].id, image: null },
    frame: frames[Math.floor(rng() * frames.length)],
  }));
}

/** Lo que pinta la clasificación ({ av, frame }): tú, lo que llevas equipado (`mine`); los demás, lo suyo. */
export function raceFace(player, mine) {
  const look = player?.isBot ? player : seatLook(player, mine);
  return { av: look.avatar ?? null, frame: look.frame ?? null };
}
