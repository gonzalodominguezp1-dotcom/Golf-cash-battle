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
- [x] 3. Midas y Horizonte. Rehechos tras la primera revisión: choque y hoyo de Midas con volumen; estela, choque y
  absorción final de Horizonte.
- [x] 4. Platino. [x] 5. Ánima y Marea. Aspecto aprobado en la página de prueba. **Falta verlo en una partida y en un móvil.** Ánima rehecha tras la segunda revisión: seda de canto fino,
  copias pegadas a la bola, almas blancas casi sólidas: tres en el hoyo y una en el choque, que se queda en la pared y sube; ahí la seda se corta (`RibbonTrail.sever`) y nace otra y hoyo violeta.
- [x] 6. Inspector de skins: botones Golpe, Avance, Choque, Hoyo y Todos (`src/ui/skinFxScenes.js`, `tests/`). **Falta verlo en el juego.**
- [ ] 7. Repaso: presupuesto medido en móvil y reducir movimiento.

## Cómo funciona
- `src/game/render/skins/groundTrail.js`: cinta plana; cada borde lleva la altura del terreno. Se corta en pared, salto y
  portal, no pinta sobre el hoyo y se vacía al caer al agua. Un aspecto por bola en `GROUND_LOOKS`.
- `envelopeShell.js`: plano hacia la cámara, vacío por dentro (nunca tapa la bola), estirado hacia atrás. Nace a 5 u/s;
  el rasgo mítico, a 9. Un aspecto por bola en `ENVELOPE_LOOKS`. Sustituye al aura y al `shell` en las bolas que la usan.
- `impactStamp.js`: marcas, una malla instanciada. **La de pared se dobla sobre el muro** (suelo, cara, canto) y se
  recorta en sus extremos; el oro además levanta la malla. Medido en capturas: 0 píxeles fuera del muro. El azar por
  instancia va en `flat varying`: interpolado, ensucia los bordes con punteado.
- `wallFit.js`: qué muro se ha golpeado, su normal y cuánto queda a cada lado. Muros a 0,37 de alto y 0,30 de fondo. Contra
  aspas o bloques móviles no hay muro fijo: la marca va al suelo.
- `solids.js`: monedas, gotas y cristales con gravedad, rebote en terreno y muro, y caída por el hoyo.
- `liquidSheet.js`: corona del hoyo (oro o agua) y ola de Marea. `spectres.js`: fantasmas, almas, medusas y `WaterJets`
  (chorrillos y burbujas de Marea en reposo; sustituyen a las cáusticas del suelo, que ya no existen).
  `ringStack.js`: aros de Platino. Solo en Media y Alta.
- `mythicGlsl.js`: GLSL común. Alfa premultiplicado: base oscura y brillo en la misma llamada, para que se vea de día.
- `SIG` de `skinFx.js` declara qué piezas usa cada bola (`ground`, `envelope`, `ribbonLook`, `stamps`, `rest`,
  `moments`, `calm`).
- Altura: `SkinFX` recibe `groundAt` (`surfaceHeight` de `terrain.js`: césped, rampa y puente). Vale para todas las bolas.
- **Apagada desde 2026-12-27** (`main.js` no pasa nivel) hasta decidir la regla. Evolución: `src/progress/skinEvolution.js` la calcula con la tarjeta de la partida y `GolfGame.load({ evolution })` la
  aplica. No vive en `SkinFX` porque en vivo se crea uno nuevo por hoyo. En Modo Libre, carrera y ruleta es 0. Las no
  míticas se quedan en 0 (varias tienen `uState` en su shader y cambiarían).
- Textura de Midas: `public/skins/fx/midas_trail.webp`, hecha con `scripts/make-ground-trail.mjs` (quita la bola,
  endereza y hace que se repita): `node scripts/make-ground-trail.mjs <2a.png> public/skins/fx/midas_trail.webp 430 1560`.

## Cuadros negros: reglas para cualquier efecto nuevo
Un solo píxel NaN o infinito hace que el resplandor (bloom) pinte un rectángulo negro enorme. Pasó al apuntar y en el hoyo
(27-12-2026). No se ve en todas las GPU ni en una página sin bloom. Todo está en `src/game/render/finite.js`:
- Crea el material con `fxMaterial(...)`, nunca con `new THREE.ShaderMaterial`: escribes GLSL normal y `pow`, `normalize`,
  `atan` y `smoothstep` se protegen solos. Hay test.
- Termina siempre en `compose()`: acota color y opacidad. Opacidad fuera de 0..1 resta luz al fondo.
- Los dibujos de las bolas (`patterns/`) pasan solos por `safeGlsl`, y su salida por `guardMaterial`.
- `guardBloom` es la red final. No la quites ni la uses de excusa: evita el rectángulo, pero el píxel sigue mal.

## Llamadas de dibujo persistentes
Topes 2 / 5 / 7 (Baja / Media / Alta), comprobados en los tests con todos los momentos seguidos para las cinco bolas.
En Baja no hay marcas, sólidos ni seres: solo rastro o estela y partículas.

## Comprobado
- `tests/skin-fx-mythic.test.js`: presupuesto, sin estela en Midas y Platino, reducir movimiento, liberación de memoria,
  altura, cortes, embocada en 1,8 s y evolución.
- Shaders compilados en Chromium con software, sin errores. Falta verlo en partida y medir en un móvil real.
