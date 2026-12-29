---
author: compañero (rama la-chaqueta-bionica)
branch: la-chaqueta-bionica
status: in-progress
---
# Efectos de las bolas legendarias

## Intent
Cada legendaria cambia tres momentos: el avance (estela o rastro, nunca los dos), el choque y el hoyo, con un objeto 3D
propio. Golpe, reposo y aura se quedan como están. Solo imagen: ni física, ni azar de la simulación, ni tiempo de juego.
Diseño: `02-DOCS/attachments/efectos-bolas/blueprint-legendarias.md`.

## Fases
- [x] 1. Pieza común `HoleProp`, Dragón Carmesí y Rey del Mes. **Falta el visto bueno en el juego.**
- [x] 2a. Supernova Solar, Tormenta Voltaica y Galaxia (estela, choque y hoyo). **Falta verlas en el juego.**
- [x] 2b. Aro de Oro, Damasco Imperial y Diamante. **Falta verlas en el juego.**
- [x] 2c. Kintsugi, Esmeralda, Antimateria, Criónova y Cima. **Falta verlas en el juego.**
  - [x] Kintsugi, Antimateria y Criónova (rastro en el suelo). **Falta verlas en el juego.**
  - [x] Esmeralda Real y Cima Mensual (rastro, choque y hoyo). **Falta verlas en el juego.**

## Cómo funciona (`src/game/render/skins/`)
- `holeProp.js`: un objeto por bola en `HOLE_PROPS`. Nace al embocar, dura 1,8 s como mucho (se recorta) y se libera al
  acabar, en `reset`, en `dispose` y al cambiar de calidad. No existe en Baja. Una o dos llamadas de dibujo.
  `HolePrimer` calcula antes las mallas y compila sus shaders, para que embocar no dé un tirón.
- `meshKit.js`: piezas para modelar en código (caras, tubos, púas, bolas).
- Dragón Carmesí: `dragonRibbon.js` (estela: cuerpo, cresta, garras y llamas), marca `claws` y `holeDragon.js`.
- Rey del Mes: `GROUND_LOOKS.rank_mensual_oro` con rollo (`roll`, misma llamada de dibujo), marca `shield`, que se ajusta
  a la cara del muro, y `holeCrown.js`. Sin estela en ninguna calidad (`CARPET_FX` en `skins.js`).
- Supernova Solar: `supernovaFx.js` (estela y choque) y `holeSun.js`. Ya no mancha el suelo al rodar: su avance es la estela.
- Tormenta Voltaica: `stormFx.js` y `holeStorm.js` (nube de volumen y dos rayos, `STRIKES`). `maxParticles` 18.
- Galaxia: `galaxyFx.js` y `holeGalaxy.js`, en una sola llamada porque los asteroides (`RockTrail`) gastan otra. En el choque
  saltan más asteroides (`RockTrail.burst`). En Baja no hay asteroides: solo la estela simple.
- Dibujo del choque: `stamps.look` (función GLSL `mark`, contrato en `ownFrag` de `impactStamp.js`) con `STAMP.own`. Cada bola
  compila solo el suyo; el de las míticas no se toca.
- Destellos: `flash: true` en `SIG` pasa los fogonazos del choque y la luz del hoyo por `FlashGate` (`fxRules.js`, 0,5 s entre
  dos). La marca sale igual, sin el blanco. En el hoyo, `flash(u)` de la definición dice cuánto brilla, para medirlo en tests.
- Aro de Oro (`aroOro.js`), Damasco Imperial (`damasco.js`) y Diamante (`diamante.js`): estela, choque y hoyo de cada una en
  su archivo. Lo común (oro, gema, acero, cristal, aros, estrellas) está en `jewelKit.js`.
- Choque con piezas en 3D: `stampLooks.js` da a `ImpactStamp` una malla y un dibujo propios de la bola. La marca del muro y
  las piezas (astrolabio, tajos, esquirlas) van en la misma malla instanciada: sigue siendo una llamada. Cerca de la punta
  de un muro las piezas encogen. Tipos de `STAMP` desde 40.
- Kintsugi Neón (`kintsugi.js`), Antimateria (`antimateria.js`) y Criónova (`crionova.js`): sin estela en ninguna calidad
  (`none`); rastro, choque y hoyo de cada una en su archivo. Lo común (grietas, roca, hielo, bloques, púas, losas) está en
  `slabKit.js`. Tipos de `STAMP` 60, 61 y 62.
- Rastro con piezas: `slabTrail.js` (`SlabTrail`, hereda de `GroundTrail`; se elige con `ground.slabs` en `SIG`). Cinta y piezas
  (bloques, púas) van en una sola malla: una llamada. Las piezas se colocan con una textura pequeña; miden media bola como
  mucho, se saltan el hoyo y se hunden al parar la bola. Escribe profundidad: `nudge` decide qué queda encima.
- Rastro con piezas en 3D (`pieceTrail.js`, clase `PieceTrail`): la cinta de `GroundTrail` y un corro fijo de piezas en la misma
  malla, una sola llamada. Se activa con `ground: { pieces, gap, lifetime }` en `SIG`. Cada pieza brota a un lado, a la altura de
  su suelo; se hunde al envejecer, al ceder su hueco o al parar la bola. No nace sobre el hoyo ni al otro lado de un escalón.
- Esmeralda Real (`esmeralda.js`) y Cima Mensual (`cima.js`): rastro, choque (`STAMP.geode` 80, `STAMP.avalanche` 81, con piezas en
  3D) y hoyo de cada una en su archivo. Sin estela en ninguna calidad (`CARPET_FX`). Los cristales llevan contorno oscuro (una
  copia algo mayor vista por dentro) para recortarse sobre el césped.
- Con la bola ya en el hoyo se ocultan aura y capa de las bolas con objeto: así cabe en el presupuesto. Vuelven en `reset`.

## Añadir otra legendaria
1. Un archivo `holeX.js` que exporte `{ life, face?, solid, fx?, uniforms, pose }` (contrato en la cabecera de
   `holeProp.js`) y su línea en `HOLE_PROPS`.
2. En `SIG` de `skinFx.js`: `ribbonLook` o `ground`, `stamps` (con `look`), `calm`, `quietSink` y `flash` si tiene fogonazos.
3. Añadir su id a `READY` en `tests/skin-fx-legendary.test.js`.

Si el choque lleva piezas en 3D: `stampLook({ life, pieces, move, mark })` de `jewelKit.js` y su línea en `STAMP_LOOKS`. `life`
tiene que ser la misma que en `SIG` (lo comprueba un test).

## Llamadas de dibujo persistentes (máximo medido: avance / choque / hoyo)
| Bola | Baja | Media | Alta |
|---|---|---|---|
| Dragón Carmesí | 2 / 2 / 2 | 3 / 4 / 5 | 4 / 5 / 5 |
| Rey del Mes | 1 / 2 / 2 | 2 / 4 / 5 | 3 / 5 / 5 |
| Supernova Solar | 2 / 2 / 2 | 3 / 4 / 5 | 4 / 5 / 5 |
| Tormenta Voltaica | 2 / 2 / 2 | 3 / 4 / 5 | 4 / 5 / 5 |
| Galaxia | 2 / 2 / 2 | 3 / 4 / 5 | 3 / 4 / 5 |
| Aro de Oro | 2 / 2 / 2 | 3 / 4 / 5 | 4 / 5 / 5 |
| Damasco Imperial | 2 / 2 / 2 | 3 / 4 / 5 | 4 / 5 / 5 |
| Diamante | 2 / 2 / 2 | 3 / 4 / 5 | 4 / 5 / 5 |
| Kintsugi Neón | 1 / 2 / 2 | 2 / 4 / 5 | 3 / 5 / 5 |
| Antimateria del Vacío | 1 / 2 / 2 | 1 / 3 / 5 | 1 / 3 / 5 |
| Criónova | 1 / 2 / 2 | 2 / 4 / 5 | 3 / 5 / 5 |
| Esmeralda Real | 1 / 2 / 2 | 2 / 4 / 5 | 3 / 5 / 5 |
| Cima Mensual | 1 / 2 / 2 | 2 / 4 / 5 | 3 / 5 / 5 |

## Comprobado
- `tests/skin-fx-legendary.test.js`: presupuesto, memoria, Baja sin objeto, 1,8 s, Rey sin estela, reducir movimiento.
- `tests/skin-fx-aire.test.js`: estela sin rastro, marca propia, tres destellos por segundo como mucho, asteroides y mallas.
- Capturas de los efectos reales en un Chromium sin ventana, fuera del juego: sin errores de shader; las míticas, igual.
- `tests/skin-fx-joyas.test.js`: malla del choque, muro y suelo, ancho de la estela y movimiento del hoyo de Oro, Damasco y Diamante.
- `tests/skin-fx-suelo.test.js`: rastro (ancho, alto, altura real, hoyo, parada, portal, agua, memoria), choque y hoyo de Kintsugi,
  Antimateria y Criónova.
- `tests/skin-fx-suelo-piezas.test.js`: medidas de las piezas, hundido al parar, hoyo y escalones, choque y hoyo de Esmeralda y Cima.
- Categorías nuevas, marcador al cargar y evolución apagada: `tests/skins-categorias.test.js` y `skins-catalog.test.js`.
- `pnpm test` en verde (2026-12-27). Build, Deno y navegador: no ejecutados (lo prueba el compañero).
- Falta: verlo en partida y medir en un móvil real.
