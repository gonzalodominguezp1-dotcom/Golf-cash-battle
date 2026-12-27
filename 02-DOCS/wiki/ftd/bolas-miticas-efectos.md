---
author: compañero (rama la-chaqueta-bionica)
branch: la-chaqueta-bionica
status: in-progress
---
# Efectos de las bolas míticas

## Intent
Cada mítica cuenta un verbo con sus efectos: Horizonte absorbe, Midas transforma, Ánima deja ecos, Marea inunda y
Platino ordena. Solo cambia la imagen: ni física, ni azar de la simulación, ni tiempo de juego.

## Regla principal
- Midas y Platino (`GROUND_FX` en `skins.js`): solo rastro en el suelo, choque y hoyo. Estela `none`, sin capa y sin
  aura en ninguna calidad. El golpe y el labio son los genéricos del juego.
- Horizonte, Ánima y Marea: estela, capa envolvente y el resto de momentos. Sin rastro en el suelo.

## Fases
- [x] 1. Arreglos: altura real, estela `none`, evolución conectada, avisos nuevos.
- [x] 2. Piezas: `GroundTrail`, `EnvelopeShell`, `ImpactStamp`.
- [x] 3. Midas y Horizonte. **Parada: falta el visto bueno en el juego.**
- [ ] 4. Platino (hoy rueda sin rastro: su firma es de esta fase).
- [ ] 5. Ánima y Marea (hoy, como antes).
- [ ] 6. Inspector de skins: botones por momento.
- [ ] 7. Repaso: presupuesto medido en móvil y reducir movimiento.

## Cómo funciona
- `src/game/render/skins/groundTrail.js`: cinta plana; cada borde lleva la altura del terreno. Se corta en pared, salto y
  portal, no pinta sobre el hoyo y se vacía al caer al agua. Un aspecto por bola en `GROUND_LOOKS`.
- `envelopeShell.js`: plano hacia la cámara, vacío por dentro (nunca tapa la bola), estirado hacia atrás. Nace a 5 u/s;
  el rasgo mítico, a 9. Un aspecto por bola en `ENVELOPE_LOOKS`. Sustituye al aura y al `shell` en las bolas que la usan.
- `impactStamp.js`: marcas en pared o suelo, una malla instanciada. Dibujos en `STAMP`.
- `mythicGlsl.js`: GLSL común. Alfa premultiplicado: base oscura y brillo en la misma llamada, para que se vea de día.
- `SIG` de `skinFx.js` declara qué piezas usa cada bola (`ground`, `envelope`, `ribbonLook`, `stamps`, `rest`,
  `moments`, `calm`).
- Altura: `SkinFX` recibe `groundAt` (`surfaceHeight` de `terrain.js`: césped, rampa y puente). Vale para todas las bolas.
- Evolución: `src/progress/skinEvolution.js` la calcula con la tarjeta de la partida y `GolfGame.load({ evolution })` la
  aplica. No vive en `SkinFX` porque en vivo se crea uno nuevo por hoyo. En Modo Libre, carrera y ruleta es 0. Las no
  míticas se quedan en 0 (varias tienen `uState` en su shader y cambiarían).
- Textura de Midas: `public/skins/fx/midas_trail.webp`, hecha con `scripts/make-ground-trail.mjs` (quita la bola,
  endereza y hace que se repita): `node scripts/make-ground-trail.mjs <2a.png> public/skins/fx/midas_trail.webp 430 1560`.

## Llamadas de dibujo persistentes (máximo en los tests)
| Bola | Baja (tope 2) | Media (tope 5) | Alta (tope 7) |
| --- | --- | --- | --- |
| Midas | 2: rastro, partículas | 3: + marcas | 3 |
| Horizonte | 2: puntos, partículas | 5: cinta, partículas, disco, capa, marcas | 5 |

Aparte, un instante, los anillos (hasta 4), como en las demás bolas.

## Comprobado
- `tests/skin-fx-mythic.test.js`: presupuesto, sin estela en Midas y Platino, reducir movimiento, liberación de memoria,
  altura, cortes, embocada en 1,8 s y evolución.
- Shaders compilados en Chromium con software, sin errores. Falta verlo en partida y medir en un móvil real.
