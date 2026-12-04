---
author: compañero (rama la-chaqueta-bionica)
branch: la-chaqueta-bionica
status: en curso
updated: 2026-12-01
---
# Rediseño 1 a 1 de los assets de entorno

## Intent
Los assets que se repiten en los entornos naturales (árboles, arbustos, césped, flores, rocas,
agua) se ven de baja calidad y casi no se mueven con el viento. Queremos rediseñarlos uno a uno,
aprobando cada uno antes de pasar al siguiente, para que el campo se vea vivo y cuidado.

## Decisiones tomadas (con el usuario, 2026-11-15)
- **Estilo:** estilizado liso. Formas suaves, copas con volumen, colores vivos. Una sola familia
  visual: desaparecen los árboles de facetas planas (`flatShading`).
- **Técnica:** todo sigue generado con código (three.js procedural). Sin modelos `.glb` ni imágenes
  descargadas. Las texturas que hagan falta se pintan en un `canvas` (como ya hace `textures.js`).
- **Rendimiento:** móvil primero. Todo debe ir fluido en un móvil medio con calidad Media. La
  calidad Alta añade detalle; la Baja lo quita.
- **Revisión:** cada asset se revisa en una página laboratorio (`assets-lab.html`) antes de entrar en
  los hoyos. El usuario hace las comprobaciones visuales; el agente no abre el navegador.
- **Alcance:** cada asset nuevo sustituye al viejo en **todos los entornos naturales**.
  Desde 2026-11-19 neón/cyberpunk SÍ entran: temas `neon`, `neonPink`, `cyber2078`; solo entorno;
  pista/atracciones fuera (decisión del usuario; antes: «Neón y cyberpunk no se tocan»).
  2026-11-23: el usuario cambia lo de «sin agua»: el neón lleva agua pútrida y radiactiva con partículas
  de suciedad y vapor verde ascendente (ver «Neón / Cyberpunk», N6).
  Ver el apartado «Neón / Cyberpunk (N0–NF)».
- **Orden:** viento → árbol redondo → pino → palmera → arbustos → césped → flores → rocas → agua →
  especiales (pino nevado, cactus, árbol seco, montón de rocas) → neón (N) → muros (M) → lava y caldera (V) →
  temas únicos por mapa (T) → cierre (F). Luces (F2), shaders y optimización van después, en fase aparte.
- 2026-11-24: el usuario pide rehacer los muros de todos los mapas con variaciones según el tipo de mapa (hoy son
  casi todos de madera), incluir la lava en el rediseño y que cada mapa tenga un tema distinto. Las luces se quedan
  como están por ahora. Ver «Muros, lava, temas y luces (2026-11-24)».

## Ejecución: con subagentes, como siempre
- El agente principal coordina, revisa cada entrega y habla con el usuario. No escribe él solo el
  código grande.
- Cada asset es una tarea para un subagente `developer`.
- **Lo más complejo va con Opus 5.5** (`model: opus`): el viento compartido (paso 0), los shaders y
  el árbol redondo (pasos 1–2, que fijan la técnica de copas), el césped (paso 5) y el agua (paso 8).
- Lo mecánico va con Sonnet (`model: sonnet`): la página laboratorio, arbustos, flores, rocas,
  especiales, sustituir en `environment.js`, tests de presupuesto y recaptura de previews.
- Muros, lava y temas (2026-11-24): con Opus (`model: opus`) el hielo translúcido (M5), la roca volcánica con grietas
  de lava (M6), el neón metal (M7) y la lava y caldera (V, Opus). Con Sonnet (`model: sonnet`) la medición (M0),
  madera, piedra, bambú, pradera de día, cierre de M, y las sustituciones en `course.js`/`environment.js`. Mismas
  reglas: un subagente por tarea, revisor de contexto limpio, sin commits de subagentes, visto bueno del usuario por
  familia antes de seguir.
- Tras cada tarea, un revisor de contexto limpio lee el diff (`rsc risk` decide cuántos).
- Un asset no pasa al siguiente sin el visto bueno del usuario en el laboratorio.
- Tareas sin ficheros en común pueden ir en paralelo (p. ej. rocas y flores), pero nunca dos
  subagentes tocan el mismo fichero a la vez.

## Estado de partida (histórico, 2026-11-15: antes del rediseño; ver «ESTADO ACTUAL (2026-11-30)»)
- Dos familias de decorado: `makeTree`/`makeRock`/`makeFlower`/`makeTuft` en
  `src/game/render/environment.js` (facetas planas, `MeshLambertMaterial`), usadas por casi todos
  los temas; y `src/game/render/lushEnvironment.js` (formas lisas), solo para la pradera
  (`lushEnv: true` en `themes.js`).
- Viento: `addWind` en `src/game/render/batch.js`. Un solo seno, amplitud `WIND = 0.025` por metro de
  altura: la copa se mueve unos centímetros. El tronco no se dobla. Todo el árbol oscila igual.
- Las flores no llevan `swayRoot`: **no se mueven nunca**.
- `bakeStatic` (batch.js) junta todo el decorado en pocas mallas y **borra los atributos que no sean
  `position`, `normal` o `color`** (salvo `sway`). Cualquier atributo nuevo de viento hay que
  conservarlo ahí.
- Césped: briznas instanciadas en `src/game/render/flora.js` (`addGrassField`, 3 briznas por mata,
  sí se mecen) + matas sueltas (`makeTuft`, `makeGrassClump`).
- Agua: lago con `waterShader` (environment.js, facetas planas, olas de seno). El río
  (`riverWaterPlane` en flora.js) es un plano **sin olas ni movimiento**.
- Calidad: `src/game/render/quality.js` (`decor`, `grass`, `lod`, `shadows`…).
- Las previews estáticas de los hoyos (`public/courses`) se capturan con `pnpm previews:capture`.

## Plan, asset por asset
Cada paso entrega: módulo nuevo en `src/game/render/assets/`, vista en el laboratorio (antes/después,
viento, Bajo/Medio/Alto, triángulos y llamadas de dibujo), test de presupuesto, y la sustitución en
los entornos tras la aprobación.

### Paso L — Página laboratorio (Sonnet)
- `assets-lab.html` + `src/lab/assetsLab.js`, solo en desarrollo (no entra en el `build`).
- Escena con suelo, luz y cielo de un tema elegible. Selector de asset, de tema y de calidad.
- Vista antes/después lado a lado; deslizador de fuerza de viento y botón de ráfaga.
- Contador de triángulos y llamadas de dibujo del asset.

### Paso 0 — Viento compartido (Opus 5.5)
- Un módulo `src/game/render/assets/wind.js` con un uniforme global: dirección, fuerza, tiempo y
  ráfagas.
- Tres capas: doblado del tronco (lento, crece con la altura²), balanceo de copa/rama (medio, fase
  por pieza) y aleteo de hojas/puntas (rápido, poco).
- Ráfagas que **viajan por el campo** según la posición en el mundo: se ve la ola pasar por el
  césped y luego por los árboles.
- El mismo viento mueve árboles, arbustos, césped, flores y juncos.
- `bakeStatic` conserva los atributos de viento al juntar mallas.
- Hecho cuando: en el laboratorio, una ráfaga cruza césped y árboles; tests de `bakeStatic` prueban
  que el atributo sobrevive.

### Paso 1 — Árbol redondo (Opus 5.5)
- Tronco con curva y ramas principales; copa de varios grupos de hojas lisos.
- Normales «esferizadas» hacia el centro de cada grupo (luz suave, estilo cartoon), oclusión por
  color de vértice (más oscuro dentro y abajo), y un toque de luz a contraluz en el borde.
- En Alto: tarjetas de hojas recortadas (textura de hoja pintada en canvas) en el borde de la copa
  para romper la silueta.
- 3–4 variantes de forma por semilla. Viento de las tres capas.
- Presupuesto aproximado de triángulos: Bajo ≤ 250, Medio ≤ 600, Alto ≤ 1200.

### Paso 2 — Pino (Opus 5.5)
- Pisos de ramas con borde ondulado suave, tronco visible entre pisos, punta fina.
- Misma técnica de normales y oclusión que el árbol redondo. Viento: la punta se mueve más.

### Paso 3 — Palmera (Sonnet)
- Tronco curvo con anillos (color de vértice), hojas largas arqueadas con foliolos.
- Las hojas aletean con el viento; el tronco se dobla poco.

### Paso 4 — Arbustos (Sonnet)
- Misma familia que la copa del árbol redondo, baja y ancha. 2–3 formas. Viento suave.

### Paso 5 — Césped (Opus 5.5)
- Briznas instanciadas mejores: más briznas por mata en Alto, curva, punta más clara.
- Color con manchas según el mundo (zonas más amarillas o más oscuras), no uniforme.
- Matas altas junto a la pista con el mismo estilo. Viento con ráfagas del paso 0.
- La textura del suelo combina con el color de las briznas.
- Nada tapa la bola ni el tee (se mantienen las zonas libres de hoy).

### Paso 6 — Flores (Sonnet)
- 3 especies (margarita, tulipán, campanilla) con la paleta de cada tema.
- Instanciadas (una malla por especie), no grupos sueltos. Tallo que se dobla con el viento.

### Paso 7 — Rocas (Sonnet)
- Tipos: canto rodado, losa plana y grupo de piedras. Forma lisa con algún plano tallado.
- Color por capas, musgo arriba (según la normal hacia arriba) en temas verdes, base más oscura
  donde toca el suelo. Sustituye también `rockpile` donde tenga sentido.

### Paso 8 — Agua (Opus 5.5)
- Superficie lisa (sin facetas) con mapa de normales procedural que se desplaza.
- Reflejo del color del cielo según el ángulo (fresnel) y brillo del sol.
- Espuma en la orilla con la distancia a la costa (sin textura de profundidad, cara en móvil).
- El río fluye en su dirección (`river.along`). Lago y río comparten material.
- Juncos y nenúfares con el viento del paso 0.

### Paso 9 — Especiales (Sonnet)
- Pino nevado (pino del paso 2 con nieve en los pisos), cactus, árbol seco.

### Paso F — Cierre (Sonnet)
- Retirar el código viejo (`makeTree`, `makeRock`, `makeFlower`, `makeTuft`, familia `lush`
  duplicada) cuando nada lo use.
- `pnpm test` en verde. Recapturar previews (`pnpm previews:capture`).

## ESTADO ACTUAL (2026-11-30)
**Hecho y aprobado por el usuario (visto bueno 2026-11-30):** L (laboratorio), 0 (viento), 1 (árbol redondo), 2 (pino), 3 (palmera), 4 (arbustos), 5 (césped), 6 (flores), 7 (rocas), 8 (agua), 9 (especiales), los muros, el neón (N2 ciudad, N3 pilones y cristales, N4 suelo y montañas, N6 agua), el volumen de los elementos ASCII del cielo neón (N7), la ceniza y erupción (V1) y los árboles y rocas volcánicas (V2, visto bueno 2026-11-30, commit `8fe01cd` en `claude/paso-v2-volcan-1c55c5`).

**Decisiones del usuario (2026-11-30, V4 caldera):**
- Presupuesto de la caldera: fluido en un Nothing Phone 2a y en un portátil con gráficos integrados de hace unas 4 generaciones. Los triángulos por calidad se ajustan a esa estimación (ver V4), no a los del árbol redondo.
- El humo viejo de la caldera (10 icosaedros) se quita: lo sustituyen la erupción y el humo del lago.
- El lago de V3 se queda tal cual. La «pared» es la pared de dentro del cráter (`volcanoShell`): hay que ajustar su base al borde del lago para que la orilla incandescente no quede tapada.
- Los colores actuales de las nubes y naves ASCII del cielo neón se quedan. No se hace el cambio a un solo color.
- Paso V2 (árboles y rocas volcánicas) se hace en una sesión nueva: `paso-v2-volcan`, en su propio worktree desde `la-chaqueta-bionica`.
- Paso T (un tema distinto por mapa) y Paso F (cierre) se hacen cuando todo lo demás esté hecho.
- Supabase (`submit-hole`): no tocar hasta terminar todos los assets.

**Pendiente, en este orden:**
1. Paso V3 (lago de lava con agua nueva, temas `volcano` y `caldera`): en curso en la worktree `paso-v2-volcan-1c55c5` (rama `claude/paso-v2-volcan-1c55c5`).
2. Paso V4 (caldera).
3. Paso T (un tema distinto por mapa) y Paso F (cierre), al final.

Luces (F2), shaders y optimización: no tocar (aplazado).

**Integración en el juego (2026-11-30): los elementos ASCII del cielo neón se crean en `environment.js` (`addAsciiNeon`, solo temas neón) y se liberan en `dispose`. Las entradas `ascii-*` del laboratorio son solo para revisar.

**Dónde verlo (ceniza y erupción):****
- Los cambios de V1 están **sin commit** en el worktree `C:\Users\DEV\Desktop\golfito\.worktrees\la-chaqueta-bionica` (rama `la-chaqueta-bionica`). La carpeta principal (`main`) no los tiene: si el juego o el laboratorio se abren desde ahí, no aparecen.
- Laboratorio: configuración `chaqueta-lab` de `.claude/launch.json` (puerto 5173), que apunta al worktree. La entrada `ash-tuft` solo muestra la ceniza con el tema `caldera` (`volcano` no lo usa ningún hoyo). La erupción tiene entrada propia en el laboratorio (`eruption`, temas `volcano` y `caldera`, animada). En el juego solo sale en «Dentro del Volcán», en el centro del mapa.
- En el juego: lava y caldera usan ceniza (`addAsh` en `environment.js`); la erupción sale en `volcano` y `caldera` (`themes.js`, `eruption: true`).

**Dónde se trabaja:** el worktree de arriba. Commits y push solo ahí, nunca a `main` ni a la rama del otro. pnpm siempre. No abrir navegador ni arrancar servidores para verificar: el usuario verifica.

**Sin verificar:** el GLSL de la profundidad ASCII, del viento y de la erupción no se ha compilado en GPU real. El aspecto en pantalla lo valida el usuario.


**Auditoría en el juego (2026-12-01): aprobados frente a integrados en `environment.js` / `course.js`.**
- Integrados (en el juego): L, 0 (viento), 1 (árbol redondo), 2 (pino), 3 (palmera), 4 (arbustos), 5 (césped), 6 (flores), 7 (rocas), 8 (agua), 9 (especiales), muros (`course.js`), esquinas, neón (N2–N7), V1 (ceniza y erupción nueva), V2 (árbol calcinado y roca volcánica: en lava y caldera sustituyen al árbol seco y al montón), V3 (lago de lava: disco en la caldera, plano en la lava), V4 (caldera: envoltura de antes sin el humo viejo de 10 icosaedros, con la erupción nueva).
- Pendiente de integrar: nada de lo aprobado. Aún no aprobado: volcanoBackdrop (tema `volcano` sin hoyo) y la lava de pista de `course.js`.
- Código que queda para Paso F (cierre): `waterShader` y la rama vieja de plano de agua (solo ciudad sin neón), `makeDeadTree` de `specials.js` (sigue exportado) y `makeRock` tipo `pile` en lava.
- Integración de V2, V3 y V4 en `environment.js`: commit de esta sesión en `claude/paso-v2-volcan-1c55c5`. Tests de entorno ajustados al contrato nuevo (`specials-env`, `water-env`).

## Checklist
- [x] Paso L — laboratorio (visto bueno 2026-11-15).
- [x] Paso 0 — viento compartido (visto bueno 2026-11-15).
- [x] Paso 1 — árbol redondo (visto bueno 2026-11-16; sustituido en entornos).
- [x] Paso 2 — pino (visto bueno 2026-11-16; sustituido en entornos 2026-11-18).
- [x] Paso 3 — palmera (visto bueno 2026-11-18; sustituida en entornos).
- [x] Paso 4 — arbustos (visto bueno; sustituidos en `environment.js` con `SHRUB_SCALE`).
- [x] Paso 5 — césped (visto bueno 2026-11-18; sustituido en entornos).
- [x] Paso 6 — flores (sustituidas en entornos 2026-11-19; visto bueno en laboratorio).
- [x] Paso 7 — rocas (canto, losa, grupo, montón `pile` y arenisca sustituidos en entornos 2026-11-19).
- [x] Paso 8 — agua (`water.js` integrado en `environment.js` 2026-11-19; visto bueno 2026-11-30).
- [x] Paso 9 — especiales (pino nevado, cactus, árbol seco): visto bueno 2026-11-30; integrados en `environment.js`.
- [x] Muros (antes llamado «Paso M»): visto bueno 2026-11-30. Los 17 temas construyen sus muros con su familia en `course.js`; esquina de 0,5 m por familia, sin pivote; vallas de playa y otoño sin esquina; neón fijo (azul en `neon` y `cyber2078`, rosa en `neonPink`); el Templo de la Selva usa muros de playa (`wallTheme: 'beach'`). Pendiente solo: decidir si las nubes y naves ASCII del cielo van en un solo color (la profundidad 3D está en N7).
- [ ] Paso V — lava y caldera. V1 (ceniza y erupción): visto bueno 2026-11-30, integrado en el juego (`environment.js`). V2 (árboles y rocas volcánicas): visto bueno 2026-11-30, commit `8fe01cd`, sin sustituir en `environment.js` (el laboratorio lo muestra). V3 (lago de lava, con humo y erupción rediseñada): commit `62de70b`, pendiente de visto bueno (laboratorio `volcano` y `caldera`). El usuario aprueba el lago (2026-11-30). V4 (caldera): prompt listo, sin empezar; decisiones del usuario abajo.
- [x] Temas separados: una ficha por tema, sin herencia (2026-12-01). Ver «Decorado nocturno».
- [x] Decorado nocturno — farolillos, guirnalda, estrellas, motas y nubes: visto bueno del usuario, integrados en `environment.js`, revisados en el juego y corregidos (2026-12-01). Las correcciones también tienen su visto bueno. Falta probar en los dispositivos de referencia.
- [x] Antorchas: las del juego, quitadas; el rediseño (`decor-torches`), con visto bueno del usuario (2026-12-01).
- [x] Antorchas nuevas en La Herradura y El Templo de la Selva, en tierra firme y sin luces (visto bueno del usuario en el juego, 2026-12-01). Si llevan luz, se decide en F2.
- [x] Paso T — un tema distinto por mapa (visto bueno del usuario, 2026-12-01): 18 hoyos y 17 temas. Única excepción, acordada: Doble Looping y Tubos Neón comparten `neonPink`.
- [x] Segundo bloque del decorado: volcán de fondo, nieve y halo del hoyo. Visto bueno del usuario e integrados en el juego (2026-12-01). Estaban en la lista de la revisión en el juego; el usuario dio por bueno el conjunto, sin nombrarlos.
- [x] Tercer bloque del decorado: obstáculos y borde del hoyo por tema. Visto bueno del usuario e integrados en `course.js`; revisados en el juego, también los rebotes (2026-12-01).
- [ ] Siguientes rediseños, en este orden: montañas; molinos y loopings; detalles de pista; elementos propios de cada tema. Sin empezar.
- [ ] Luces (F2), shaders y optimización: aplazado por decisión del usuario (2026-11-24).
- [ ] Paso F — cierre: pendiente. Ya retirados `makeRock` y `makeFlower` de `environment.js` (2026-11-24). Falta retirar `makeTree`, `makeTuft`, `makeGrassClump` y `waterShader` cuando lava y caldera ya no los usen. La familia `makeLush*`, `makeReeds` y `makeLilyPad` sale con el hub 3D y el «Antes» del agua (decidido 2026-11-24).


### Paso V — Lava y caldera (Opus 5.5, dentro del rediseño 1 a 1; 2026-11-24)
Las luces de la lava (`course.js` ~694, ~773, ~859) no se tocan: van en la fase de luces.
- Estado (2026-11-30):
  - V1 (ceniza y erupción): hecho en código, sin commit. Lava y caldera ya no usan `makeTuft`: usan `addAsh`.
  - Sigue en uso el decorado viejo en V2–V4: `makeTree` (árbol de respaldo cuando `natureTree` no lo resuelve),
    `waterShader` (plano de lava de la ciudad/lava) y el lago de lava del volcán (`lavaMaterial`, src/game/render/lava.js).
  - Se retiran `makeTree`, `makeTuft`, `makeGrassClump` y `waterShader` cuando nada los use (Paso F).
- Propuesta: exportar lava y caldera al laboratorio como el resto (un asset por vez), con Opus 5.5 y el mismo
  método: módulo nuevo en `src/game/render/assets/`, entrada en `src/lab/assets/examples.js`, tests de presupuesto,
  rng del hoyo y física intactos, y visto bueno del usuario antes de sustituir en `environment.js`.
- Orden: 1) matas de ceniza con `grass.js` (paleta de ceniza), 2) árboles y rocas volcánicas, 3) lago de lava con el
  agua nueva, 4) caldera (volcán y lava del cráter). Retirar el viejo solo cuando nada lo use.

#### V2 — Árboles y rocas volcánicas (visto bueno del usuario 2026-11-30; commit `8fe01cd`)
- Hecho: `src/game/render/assets/volcanic.js` (`makeVolcanicTree`: árbol calcinado, tres formas, grietas tenues y polvo
  de ceniza en la base; `makeVolcanicRock`: basalto o escoria, base plana, sin viento). Un material compartido por tipo.
  Una tirada del rng recibido (semilla propia): la forma no depende de la calidad.
- Presupuesto (`VOLCANIC_TREE_BUDGET` 110/360/720; `VOLCANIC_ROCK_BUDGET` 60/120/240), por debajo del árbol redondo
  (250/600/1200). Medido (30 semillas, 3 variantes): árbol Bajo 61-93 / Medio 184-280 / Alto 380-540 tri; roca 36 / 64 / 144 tri.
  Una malla por asset. Tests: `tests/volcanic.test.js` (9 tests, todos en verde).
- «Antes» del laboratorio: `makeDeadTree` (árbol seco de lava y caldera hoy) y `makeRock` tipo `pile` (montón de hoy).
- Laboratorio: entradas `volcanic-tree` y `volcanic-rock` en `src/lab/assets/examples.js`, solo para `volcano` y `caldera`.
- **No sustituido en `environment.js`**: espera el visto bueno del usuario.
- Integración (2026-11-30): la rama `claude/paso-v2-volcan-1c55c5` trae `la-chaqueta-bionica` (V1 y muros ya
  commiteados allí) con un merge sin commit; V2 queda encima, sin commit. Así `examples.js` carga y se ven las
  entradas de V2 en el laboratorio.

#### V3 — Lago de lava (hecho 2026-11-30, commit `62de70b`; pendiente de visto bueno)
- Hecho: `src/game/render/assets/volcanicLake.js` (`makeVolcanicLake`, `volcanicLakeMaterial`): rejilla n×n sobre un cuadrado;
  forma `disc` (caldera: cuadrado→disco con borde irregular, armónicos 3 y 5) o `plane` (volcano: rectángulo). Atributo
  `aEdge` (0 centro, 1 orilla): el sombreador enciende la orilla y dentro va la costra y el magma de lavaMaterial (lava.js).
  Un material compartido por forma; `uTime` lo pone el hoyo. Una tirada del rng recibido (semilla propia).
- Presupuesto (`VOLCANIC_LAKE_GRID` 4/7/10 celdas por lado; triángulos = 2·n²): `VOLCANIC_LAKE_BUDGET` 32/98/200, por
  debajo del árbol redondo (250/600/1200). Medido (30 semillas, ambas formas): 32 / 98 / 200 tri exactos; 1 llamada de dibujo.
- «Antes» del laboratorio (`src/lab/assets/lavaPatch.js`): `volcano` = plano de lava de hoy (MeshPhong emisivo + olas de
  waterShader, rama lava); `caldera` = disco del cráter de hoy (CircleGeometry 1.12 con lavaMaterial). Radio de la maqueta
  3 m (el juego lo saca de `volcanoShape`).
- Laboratorio: entrada `volcanic-lake` en `src/lab/assets/examples.js`, solo para `volcano` (plano) y `caldera` (disco).
- Humo y movimiento (2026-11-30, pedido del usuario): nube de puntos sobre el lago (`VOLCANIC_SMOKE_COUNT` 24/48/80), que sube
  3,2 m y se desvía con ráfagas lentas; caliente cerca del lago y gris arriba. Rediseñado por Opus (2026-11-30): bocanadas
  en columna con ruido en el fragmento, sin partículas redondas (0 triángulos de humo, 2 llamadas por lago).
- Erupción rediseñada por Opus (2026-11-30, `eruption.js`): ceniza en bocanadas grandes con ruido (sin círculos), brasas
  en tiro parabólico estiradas según su velocidad. Mismo contrato y presupuestos de puntos; la versión de V1 queda sustituida. La superficie se mece 0,01-0,02 m. Dos llamadas
  por lago (malla + humo). `setVolcanicLakeTime(t)` mueve lava y humo a la vez.
- Tests: `tests/volcanic-lake.test.js` (10 tests, en verde).
- **No sustituido en `environment.js`**: el juego sigue igual hasta el visto bueno. Las luces de la lava (`course.js`) no se tocan.
- Pendiente de decisión: «agua nueva» se entiende como malla con orilla y sombreador de lava; no lleva las olas ni los
  anillos de `water.js` (la lava no es agua). Si se quiere, se decide al revisar.

#### V4 — Caldera (hecho 2026-11-30, sin commit; pendiente de visto bueno)
- **Decisión 2026-12-01:** el usuario descarta el rediseño de la envoltura (`caldera.js`): se queda el volcán de antes. La erupción nueva (`eruption.js`) se integra en los dos lados del laboratorio, como en el juego. En la copia del «antes» se quita el humo viejo de 10 icosaedros (2026-12-01), que se veía como una erupción anterior. El «después» cambia el disco de hoy por el lago de V3. Pendiente: decidir si se borra `caldera.js` y `tests/caldera.test.js` (sin commit).
- Hecho: `src/game/render/assets/caldera.js` (`makeCaldera`, `calderaMaterial`, `calderaHaloMaterial`, `setCalderaTime`,
  `calderaShapeOf`, `calderaLakeRadius`). Una sola malla de anillos con un perfil continuo: faldón bajo el lago, pared de
  dentro (base a ras del lago con el radio del disco de V3, q 1,08; arriba q 1,12), labio con cresta (+0,6 m) y ladera de
  fuera con la misma forma que `volcanoShape` (RIM 9 en q 1,22, FOOT -7 en q 2,8). Un solo sentido de giro: la pared mira
  hacia dentro y el labio y la ladera hacia fuera y arriba (material de una cara; ya no hace falta `BackSide`).
- Roca al estilo de V2: basalto oscuro abajo y en los entrantes, óxido y escoria en el labio, manchas de escoria y ceniza
  al pie (más clara que el suelo, para que se distinga). 7 cascadas de lava en la pared (por un canal) y 5 vetas en la
  ladera (no cruzan la terraza), grietas de brasa con el mapa de los muros volcánicos (M6) y el calor del lago en la base:
  todo emisivo, con un `uTime` compartido. Halo del cráter: cartel de 2 triángulos que mira a la cámara, aditivo, se
  apaga por debajo del borde y late con el mismo reloj. `setCalderaTime(t)` mueve lava, grietas y halo a la vez.
- Terraza: sobre la zona elevada de `course.tiers` y a 1,25 m (pedido: 1 m) ningún vértice pasa de t.h - 0,35; más allá
  acantilado de 4 m/m. Solo se recortan labio y ladera; la pared queda a ≥ 1,30 m de la zona elevada del hoyo real. Las
  columnas de la malla se juntan sobre la terraza (densidad ×3). Pie: de q 2,8 a 3 la ladera va a FOOT - 0,5 (el
  terreno nunca baja de FOOT - 0,4): enterrada, sin huecos. Sin humo propio (lo ponen el lago de V3 y la erupción).
- Presupuesto (`CALDERA_BUDGET` 2 000 / 4 000 / 6 000; `CALDERA_DETAIL` 60 / 80 / 92 columnas). Medido con 30 semillas
  (`1 + i·7919`), hoyo real: envoltura Bajo 1 920 / Medio 3 840 / Alto 5 888 tri (mín = máx: la rejilla no depende de la
  semilla; pared 2 208, labio 736, ladera 2 944 en Alto) + halo 2 tri. Con el lago de V3: 1 954 / 3 940 / 6 090 tri.
- «Antes» (hoy, igual en todas las calidades): pared 3 840 + ladera 10 880 + halo 2 + humo 200 + disco del lago 64 =
  14 986 tri; 14 llamadas (pared, ladera, halo, 10 bocanadas, lago) y la PointLight `under`.
- Llamadas: caldera 2 (`CALDERA_CALLS`: envoltura + halo) + lago de V3 2 (malla + humo) = 4 (hoy 14).
- Tiradas del rng: 1 (`CALDERA_RNG_DRAWS`); generador propio (mulberry32) con todas sus tiradas siempre en el mismo orden.
  Con el lago de V3, 2.
- Otras medidas (30 semillas, 3 calidades): vértice más alto en la terraza 0,05 m bajo t.h - 0,3; superficie sobre el
  sendero ≥ 0,19 m bajo t.h (Bajo; 0,35 en Medio y Alto); ladera en q ≥ 2,8 a ≥ 0,1 m bajo el terreno; 0 caras del revés;
  0 NaN; determinista.
- «Antes» del laboratorio: `src/lab/assets/calderaPatch.js` (copia de `volcanoShell` y del disco del lago de hoy, sin la
  PointLight `under`).
- Laboratorio: entrada `caldera` («Caldera · volcán (pared, labio, ladera y resplandor, V4)»), solo tema caldera. Maqueta
  con el contorno y la zona elevada reales de «Dentro del Volcán» y un suelo de ceniza a FOOT - 0,4; flag nuevo `noGround`
  en `src/lab/assetsLab.js` (quita el suelo de 60 m). Los contadores miden solo la caldera y su lago.
- Tests: `tests/caldera.test.js` (14 tests). Pendientes de ejecutar por el usuario: `pnpm test` (o
  `node --test tests/caldera.test.js`).
- **No sustituido en `environment.js`**: el juego sigue con `volcanoShell`, el disco del lago y la luz `under`.
- Decisiones del usuario (2026-11-30): presupuesto ~2 000 / 4 000 / 6 000 tri (fluido en un Nothing Phone 2a en Bajo y en
  un portátil con gráficos integrados de hace 4 generaciones en Medio); como mucho 3 llamadas de caldera; el humo de 10
  icosaedros se quita; el lago de V3 no cambia y la base de la pared coincide con el radio de su disco.
- Pendientes: visto bueno en el laboratorio (Bajo, Medio y Alto). El GLSL no se ha compilado en una GPU real y el
  rendimiento en móvil e iGPU no se ha medido. El borde del lago de V3 es irregular (±12 %): donde queda corto, se ve el
  faldón incandescente bajo el lago. Al sustituir en `environment.js`: `setCalderaTime` en `animated`, lago de V3 con
  `calderaLakeRadius`, quitar disco, halo y humo viejos; la luz `under` se decide en la fase de luces.

#### V1 — Matas de ceniza y erupción (hecho en código 2026-11-25, sin commit; pendiente de visto bueno)
- Hecho: `src/game/render/assets/ash.js` (`makeAshField`, `addAsh`): el césped nuevo (`makeGrassField`) con paleta de
  ceniza (`ASH_TINT` = carbón `0x1c1917` a punta ceniza `0xb9b1a8`, sin verde ni ocre), reparto `ASH_MIX` (fina, seca y
  espigas; `ochre: 0`), densidad `ASH_DENSITY` 0,25 del tope del césped. Mallas y grupo `ash-*`/`ash`.
- `grass.js`: campo opcional `ochre` en el reparto (por defecto 1; los repartos existentes no cambian) y quinto argumento
  de `grassColorAt`. Sumas de control de la pradera, playa y nieve iguales a antes.
- Presupuesto medido (`tests/ash.test.js`, 5 semillas): Bajo 375 matas / 3 375 tri / 3 llamadas; Medio 750 / 9 000 / 3;
  Alto 950 / 17 100 / 3. Una tirada del rng del hoyo.
- Laboratorio: entrada `ash-tuft` («antes» = `oldAshPatch`, copia de `makeTuft`; «después» = `newAshPatch`), solo para
  `volcano` y `caldera`. Ojo: ningún hoyo usa `volcano`; la ceniza se verá en la caldera.
- Revisión de contraste (2026-11-25, pedido del usuario: «no se nota»): la primera paleta era gris medio (luminosidad
  ~0,10) y casi no se distinguía del suelo. Ahora la base es carbón y la punta ceniza clara; luminosidad media ~0,20.
  Tests de color ajustados a la nueva paleta (tope de luminosidad = la punta, no un gris fijo).
- Segunda subida de contraste (2026-11-25, pedido del usuario): carbón `0x0c0a09` y punta ceniza `0xe6e0d6`.
- Erupción (2026-11-25, pedido del usuario): `src/game/render/assets/eruption.js` (`makeEruption`): columna de ceniza gris
  que sube y la lleva el viento, y brasas aditivas que saltan del cráter. Dos `Points` (2 llamadas). Partículas por
  calidad `ERUPTION_BUDGET` (ceniza 60/140/240, brasas 24/50/90; índice = `quality().lod`). Una tirada del rng del hoyo.
  Activa con `eruption: true` en `themes.js` (`volcano` y `caldera`); enganchada al final de `buildEnvironment`, se
  libera en `dispose`. Sin luces ni física. Las brasas flotantes de siempre (`floaters`) siguen igual.
- Pendiente: visto bueno del usuario de la ceniza y la erupción (aspecto real y contraste sobre el suelo de caldera).
  El calor del atlas en las puntas secas (Medio/Alto) puede dar un tono beis. La ceniza ya sustituye a `makeTuft` en
  lava y caldera (`environment.js`); la erupción sale en `volcano` y `caldera`.

## Neón / Cyberpunk (N0–NF)
Propuesta (2026-11-19) para rediseñar SOLO el entorno de `neon`, `neonPink` y `cyber2078` (hoyo 15 incluido): ciudad lejana, cielo, suelo/montañas, pilones y cristales. Sin agua. Pista y atracciones no se tocan; la física tampoco.
- [x] N0 — preparación y agua fuera: textura de fachada determinista (`drawSkyscraperFacade`, rng con semilla) y sin plano de agua en neón (`environment.js`); tests `*-env` de neón actualizados.
- [x] N2 — ciudad lejana rediseñada (Opus). Implementado 2026-11-23 sin commit; visto bueno 2026-11-30:
  `assets/neonCity.js` (torres escalonadas con aguja, antena o helipuerto, franjas de neón, ventanas de la fachada
  de N0 en una DataTexture de 128 px por paleta), llamado desde `buildCyberSkyline`; ASCII creado antes y pasado a
  la ciudad (deja libres los pilares); tráfico aéreo sube a 33 m; focos desde dos torres; carteles flotantes viejos
  fuera. Laboratorio: `neon-city`. Presupuesto: torres 9/14/20, llamadas 2/3/4, triángulos 432/856/1363 (tope
  500/1000/1600). 0 tiradas propias del rng del hoyo (las 36 de la ciudad vieja se conservan: el decorado no se
  mueve). `tests/neon-city.test.js` (11). Sin verificar: aspecto en pantalla y GPU real. Decisión en
  `sdd/decisions.md`.
- [x] N3 — pilones y cristales (Sonnet). Implementado 2026-11-23 sin commit; visto bueno 2026-11-30:
  `assets/neonProps.js` (poste de metal, 3 niveles de neón, base ancha, cabeza con halo; variantes lamp/post/beacon;
  cristal con facetas de neón, anillo de datos y halo; geometrías y materiales compartidos). Presupuesto medido por
  pilón 96-112/180-200/224-248 y cristal 60/84/112 (tope 120/200/260 y 70/100/130); llamadas por hoyo: 3 fijas + 2 por
  cristal + 1 por pilón encendido (antes 3 por objeto). rng del hoyo intacto (cristal 1 tirada, pilón 0). Laboratorio:
  `neon-pylon`, `neon-crystal`. `tests/neon-pylons.test.js` (10). Sin verificar: aspecto en pantalla y GPU real.
- [x] N4 — suelo y montañas (Opus). Implementado 2026-11-23 sin commit; visto bueno 2026-11-30:
  `assets/neonTerrain.js`: misma forma de crestas, pero lo que sobresale se baja bajo la línea de vista del ojo
  (1,4 m) al pie de la ciudad; llano en el anillo de la ciudad y sierra detrás (pie a 94-100 m según el rumbo). Suelo:
  la rejilla brilla suave en el neón del tema (`aGlow`: apagada bajo la pista). heightAt igual en la pista y su banda
  de 5 m; rng del hoyo igual (Looping Neón 1419/1434/1447); mismas llamadas; triángulos 10368/19208/33800 (tope
  10500/19500/34000). `tests/neon-terrain.test.js` (7). Sin verificar: aspecto en pantalla y GPU real. Decisión en
  `sdd/decisions.md`.
- [x] N6 — agua de neón (2026-11-23, pedido del usuario tras la prueba en producción): fondo verdoso pútrido,
  superficie radiactiva, partículas de suciedad dentro del agua y vapor verde que sube desde la superficie.
  Solo visual; la física no cambia. Implementado (`assets/neonWater.js`, `water.js`, `environment.js`,
  `tests/neon-water.test.js`), sin commit. `pnpm test`: solo fallan los VFX ajenos. `pnpm build` ok.
  Revisión de contexto limpio: sin hallazgos reales. Nit abierto: `scatter` puede dar menos motas que el
  presupuesto en agua muy somera (documentado). Sin verificar: aspecto en pantalla, GLSL en GPU, coste de
  fill-rate del vapor en móvil. Visto bueno del usuario 2026-11-23 («es la polla»); sin commit.
- [x] N7 — elementos con textura ASCII en neón (visto bueno del volumen 2026-11-30) (2026-11-23, pedido del usuario): nubes de caracteres,
  pilares de energía que suben y naves/coches voladores en ASCII. Solo entorno lejano; sin física.
  Módulo `assets/asciiNeon.js` (Opus), registrado en el laboratorio. Pendiente de visto bueno.
  Implementado 2026-11-23 sin commit: `assets/asciiNeon.js` (atlas de glifos pintado en JS, un cuadrilátero por
  elemento con la rejilla de caracteres en el sombreador), llamado desde `environment.js` en la rama neón y liberado
  en `env.dispose()`; laboratorio: `ascii-clouds`, `ascii-pillars`, `ascii-flyers` (`src/lab/assets/examples.js`).
  Presupuesto: nubes 4/7/10, pilares 2/4/6, naves 1/2/2; 3 llamadas; 14/26/36 triángulos (tope 64); 0 tiradas del
  rng del hoyo. `tests/ascii-neon.test.js` (8). `pnpm test`: solo fallan los VFX ajenos; `pnpm build` ok. Sin
  verificar: aspecto en pantalla, GLSL en GPU real, relleno en móvil. Decisión en `sdd/decisions.md`.
  - 2026-11-30 (pedido del usuario: efecto 3D tipo three.js): cada carácter es un bloque con grosor (`ASCII_EXTRUDE`, rayo en el sombreador; Bajo 4 pasos, Medio 6, Alto 9). Mezcla normal, no aditiva. Versión final 2026-11-30: grosor 1,5 celdas, extrusión oblicua fija, bisel y halo neón (ver decisiones). 0 triángulos y 0 llamadas más. Laboratorio: `ascii-clouds`, `ascii-pillars`, `ascii-flyers` (tema neón; cámara a 14 m). Pendiente de visto bueno del volumen.
- [ ] NF — cierre y previews.
- N5 (pista/atracciones) descartado por el usuario. (No hay N1: su contenido, quitar el agua, ya está en N0.)

## Muros, lava, temas y luces (2026-11-24)
Decisiones del usuario (2026-11-24): rediseño visual, la física no cambia. El orden es rediseño 1 a 1 de muros, lava y
temas, y solo después luces, shaders y optimización. Las luces se quedan como están por ahora. La lava entra en el
rediseño. Cada mapa tendrá un tema distinto: se resuelve al rediseñar cada asset (Paso T).
Encargo del usuario (2026-11-24): rehacer los muros de todos los mapas con variaciones según el tipo de mapa («creo
que ahora es casi el mismo muro siempre») y rediseñar las farolas y luces que se usan. Solo visual: la física no cambia.

### Inventario de muros (pista)
Se construyen en `src/game/render/course.js` (~185-330): cuerpo (`RoundedBoxGeometry`, o `BoxGeometry` troceada si hay
relieve) + remate (`capMat`) por cada segmento de `wallSegmentsOf(course)` (`src/game/physics.js`); postes cilíndricos
con bola en las esquinas; franja de sombra de contacto (`aoStripTexture`). Materiales por flags de `src/game/themes.js`.

Dato que cambia el punto de partida: **10 de los 17 temas usan la madera normal** (meadow, beach, sunset, snow, canyon,
autumn, night, volcano, gardenNight, beachNight). `snow` NO tiene `iceWalls`: solo lo tiene `glacier`. Y `volcano` no lo
usa ningún hoyo (ver decisiones abiertas).

| Tema | Hoyos (`courses.js`) | Muro hoy (flags) | Variación propuesta | Familia |
|---|---|---|---|---|
| meadow | ninguno | madera + remate blanco; postes blancos, bola roja | madera con tablones, clavos y juntas | A madera |
| meadowDay | El Molino del Prado | verde (`glowWalls`) + remate que brilla con `theme.rim` | mantener el brillo; tablones verdes con musgo en la base | M2 pradera |
| jungle | El Templo de la Selva | arenisca teñida (`stoneWalls`) | piedra tallada en sillares con musgo en las juntas | M3 piedra |
| beach | Las Tuberías | madera | bambú o caña atada con cuerdas | M4 bambú |
| sunset | Zigzag, Desempate | madera (+ farolillos) | tablones desgastados con remate ámbar | A madera |
| snow | Turbo | madera (sin `iceWalls`) | madera con escarcha en el remate | A madera |
| glacier | El Glaciar | hielo azul + remate de nieve (`iceWalls`) | bloques de hielo translúcido con escarcha y grietas | M5 hielo |
| canyon | Bloques, El Abismo | madera | estratos de arenisca tallados | M3 piedra |
| autumn | ninguno | madera | empalizada de estacas con cuerdas | A madera |
| night | El Portal, Molinos de Noche | madera (+ farolillos muchos) | madera envejecida con tira de luz al anochecer (`baseEmissive`) | A madera |
| volcano | ninguno | madera | roca volcánica con grietas de lava | M6 volcánica |
| caldera | Dentro del Volcán | roca (`rockFloor`) + remate gris | roca volcánica con grietas incandescentes en el remate | M6 volcánica |
| neon | Looping Neón | cuerpo oscuro metálico + remate emisivo `neonColor(i)` | metal con paneles y tiras de neón | M7 neón |
| neonPink | Doble Looping, Tubos Neón | igual | paneles rosas con tiras de neón | M7 neón |
| cyber2078 | Cyberpunk2078 | igual (clon de `neon`) | paneles con líneas de datos y tiras (`cyberCity`) | M7 neón |
| gardenNight | Molinos | madera (+ farolillos muchos y guirnalda) | celosía de madera del jardín | A madera |
| beachNight | La Herradura | madera (+ farolillos y antorchas) | bambú con remate de antorcha | M4 bambú |

`courses.js` tiene 18 hoyos (incluido «Desempate»), con 14 temas distintos. `meadow`, `autumn` y `volcano` no los usa ningún hoyo:
se diseñan con su familia y se prueban en laboratorio, pero van al final de la cola.

### Inventario de farolas y luces (fase posterior: no se toca ahora)
Farolillos y antorchas: `makeLantern`, `makeTorch`, `festoon`, `haloSprite`, `perimeterSpots` en
`src/game/render/environment.js` (~406-425, ~1055-1130). Salen con `theme.lanterns` (`true` o `'many'`), `theme.torches`
y `theme.festoon`. Con luz real solo los 6 primeros (`i < 6`); el resto es halo. Parpadean con el reloj `animated`.

| Elemento | Dónde | En qué temas | ¿Luz real? | Propuesta de rediseño | En la fase de luces |
|---|---|---|---|---|---|
| Farolillo (`makeLantern`) | environment.js ~1077 | sunset (`true`, 4), night, gardenNight, beachNight (`many`) | sí, `PointLight` 3,2 / 6,5 m, hasta 6 | forma de linterna de papel con costillas; luz real solo en el tope de F2.0 | Sí (F2.1) |
| Antorcha (`makeTorch`) | environment.js ~1105 | beachNight (la mitad de los farolillos) | sí, 3 / 6 m, mismo tope | llama con variación de color barata; comparte el tope con el farolillo | Sí (F2.2) |
| Guirnalda (`festoon`) | environment.js ~1130 | gardenNight | no | cable con bombillas emisivas y halo; sin `PointLight` | Sí (F2.3) |
| Poste de esquina y bola roja de los muros | course.js ~281-325 | todos los temas con muro (bola emisiva de noche con `baseEmissive`) | no | poste con remate propio por familia (M); bola con halo barato | Sí (F2.4) |
| Luz de volcán (`volcanoShell`, `volcanoBackdrop`) | environment.js ~1268, ~1359 | solo si hay volcán (caldera) | sí, 8 y 30 de intensidad | decorado de lava: fuera salvo que lo pidas | No, pregunta |
| Luz de lava de pista (charcos y grietas) | course.js ~694, ~773, ~859 | caldera | sí, una por charco/grieta | pista: fuera salvo que lo pidas | No, pregunta |
| Luces de atracciones | attractions.js ~377, ~596, ~693, ~734 | loop, molino, tubos (neón y otros) | sí, 1,5-3 / 2,5-5 m | N5 las deja fuera | No (pregunta del encargo) |
| Pilones y cristales de neón | `assets/neonProps.js` (N3) | neon, neonPink, cyber2078 | no (emisivo y halo) | ya cubierto por N3 | Ya hecho |
| Remate emisivo de muros de neón | course.js ~208 (`capMat`) | neon, neonPink, cyber2078 | no (emisivo) | lo cubre M7 | En M7 |
| Topes de neón (`topMat`) | course.js ~337-339 | neón | no (emisivo) | botón de neón de los topes; se decide en F2.5 | Decide F2.5 |

### Muros — muros por tipo de mapa (antes llamado «Paso M»; Sonnet salvo M5-M7, Opus). Hecho y aprobado 2026-11-30.
Técnica igual que el resto: procedural en three.js, texturas pintadas en canvas, color de vértice y oclusión, materiales
compartidos, `rng` con semilla (el mismo hoyo sale igual), compatible con la transparencia que deja ver la bola
(`wallBlocksBall`, `mats`, `opacity`), `baseEmissive` para la noche, móvil primero.

- **M0 — Línea base (Sonnet).** Medir los muros de hoy por hoyo en Bajo/Medio/Alto: triángulos, llamadas de dibujo,
  texturas en memoria. Script de medición fuera de la pista (no se toca `course.js`). Hecho cuando: tabla con los 18
  hoyos en la spec. Presupuesto: ningún hoyo sube de lo medido hoy sin visto bueno.
- **M1 — Familia A, madera (Sonnet).** meadow, sunset, snow, autumn, night, gardenNight: tablones con clavos y junta,
  estacas, celosía; variantes por tema con la paleta de cada uno. Remate propio por tema.
- **M2 — Pradera de día (Sonnet).** meadowDay: mantener el brillo `glowWalls` con `theme.rim`; tablones verdes con
  musgo en la base.
- **M3 — Familia piedra (Sonnet).** jungle (sillares con musgo en las juntas) y canyon (estratos de arenisca).
- **M4 — Familia bambú (Sonnet).** beach y beachNight: bambú o caña atada; remate con cuerda.
- **M5 — Hielo (Opus).** glacier: bloques de hielo translúcido con escarcha y grietas, sin transmisión física (cara en
  móvil); remate de nieve. Hecho cuando: en laboratorio, el hielo deja ver la luz del fondo sin `MeshPhysicalMaterial`.
- **M6 — Roca volcánica (Opus).** caldera (y volcano si se pide): grietas incandescentes animadas con el reloj
  compartido; sin luces nuevas.
- **M7 — Neón metal (Opus).** neon, neonPink, cyber2078: cuerpo metálico oscuro con paneles y tiras de neón; mismo
  remate emisivo `neonColor(i)`; `cyberCity` conserva sus líneas de datos.
- **M8 — Cierre (Sonnet).** Tests: presupuesto por hoyo y calidad (`tests/walls-env.test.js`, modelo
  `tests/*-env.test.js`); colisiones intactas (`WALL_H`, `WALL_HALF` y `wallSegmentsOf` iguales a los de antes);
  `wallBlocksBall` y `baseEmissive` siguen funcionando. Laboratorio `assets-lab.html` (`src/lab/assets/examples.js`)
  con antes/después por tema. Recaptura de previews (`pnpm previews:capture`).

### Paso T — Un tema distinto por mapa (visto bueno del usuario, 2026-12-01)
- **Asignación:** cambian tres de los cuatro hoyos que repetían tema. El otro hoyo de cada pareja conserva el suyo.

  | Hoyo | Antes | Ahora | Motivo |
  |---|---|---|---|
  | El Portal | `night` | `meadow` | prado esmeralda de noche; `night` se queda en Molinos de Noche |
  | El Abismo | `canyon` | `volcano` | volcán en erupción al fondo y lago de lava; `canyon` se queda en Bloques |
  | Desempate | `sunset` | `autumn` | dorado, con hojas que caen; `sunset` se queda en Zigzag |

- **Tubos Neón se queda con `neonPink`**, como estaba, y lo comparte con Doble Looping. Se probó un tema verde (`neonGreen`); el usuario lo
  descartó porque era demasiado agresivo para la vista, y se quitó entero. No volver a proponer ese verde. La norma pasa a ser: un tema
  por hoyo, con esta única pareja.
- **`volcano`**, que ningún hoyo usaba, tenía dos fallos: la erupción salía en el centro del hoyo, sobre la pista (ahora sale del cráter
  del volcán de fondo), y el terreno tapaba toda la lava (`terrainOffset` de -0,8 a -1,8: ahora un lago rodea la pista). Los
  huecos de El Abismo siguen siendo negros, como en todos los temas: no enseñan lava.
- Las nubes de `meadow` y `volcano` son más claras, para que se distingan del cielo.
- **Física:** los 18 hoyos son idénticos quitando `theme`. `physics.js` y `supabase/` no cambian. La copia del servidor tiene los temas
  de antes, así que el fallo de sincronía ya conocido incluye ahora también estos tres nombres. Se resuelve al publicar.
- **Test:** `tests/theme-decor.test.js` exige que no se repita ningún tema salvo esa pareja y que no sobre ninguno.
- **Pendiente:** las miniaturas de `public/courses` enseñan los temas de antes en estos tres hoyos, y tampoco tienen el decorado
  nuevo. Se regeneran en el Paso F (`pnpm previews:capture`).
- **Coste** (desde el tee, Bajo / Medio / Alto). El Abismo: llamadas 66 → 89 / 66 → 89 / 69 → 89, triángulos 29.348 → 21.194 /
  50.078 → 34.744 / 107.654 → 61.630, programas 17 → 27 / 18 → 28 / 18 → 28 y 2 luces puntuales más en Medio y Alto. El coste
  en GPU del lago no se ha medido, y en Bajo es lo primero que hay que probar. El Portal baja (llamadas 66 → 61 / 65 → 61 / 68 → 64; luces
  0 / 3 → 2 / 8 → 2), Tubos Neón queda igual y Desempate suma 1 llamada y pierde sus luces (0 / 2 → 0 / 3 → 0).
- **Medias de los 18 hoyos, con las antorchas** (de la fusión con `main` a ahora): llamadas 98,8 → 100,1 / 99,5 → 100,8 / 102,8 → 103,9;
  triángulos 49.426 → 48.824 / 72.019 → 71.089 / 128.663 → 126.194; programas 24,7 → 25,1 / 27,0 → 27,4 / 27,7 → 28,1. Suben las
  llamadas y los programas, sobre todo por El Abismo.

Punto de partida (2026-11-24):
- Estado medido en `courses.js`: 18 hoyos y 14 temas en uso. Repetidos: sunset (Zigzag, Desempate), canyon (Bloques,
  El Abismo), night (El Portal, Molinos de Noche), neonPink (Doble Looping, Tubos Neón). Sin usar: meadow, autumn, volcano.
- Hace falta: 18 temas distintos y `themes.js` tiene 17. Falta al menos un tema nuevo, o que «Desempate» comparta tema
  con otro (decidirlo al llegar a este paso).
- Cómo: el tema de cada hoyo se decide al rediseñar su familia (muro, lava, cielo, suelo). Cada cambio de `courses.js`
  pasa por el laboratorio y el visto bueno del usuario.
- Hecho cuando: 18 hoyos con tema distinto, un test que lo compruebe, y el usuario aprueba la asignación.

### Fase posterior — Luces (F2), no ahora
Aplazada por decisión del usuario (2026-11-24): las luces quedan igual hasta terminar el rediseño 1 a 1. Después se
miran luces, shaders y optimización. Lo de abajo es el borrador para esa fase, no se ejecuta ahora.
Subpasos: farolillo, antorcha, guirnalda, poste de esquina y la parte de neón que no cubra N3.
Subpasos: farolillo, antorcha, guirnalda, poste de esquina y la parte de neón que no cubra N3. Máximo de `PointLight`
reales por hoyo y por calidad; halo o emisivo barato para el resto; parpadeo con el mismo reloj; variaciones por tema.

- **F2.0 — Política de luces (Opus).** Fijar el tope de `PointLight` reales por hoyo y calidad. Propuesta: 6 en Alto,
  4 en Medio, 2 en Bajo, sumando farolillos, antorchas y volcán; el resto, halo. Hoy: 6 farolillos/antorchas + 2 de
  volcán en Alto. Medir con M0. Aprobado por el usuario 2026-11-24 (6/4/2), se aplica en la fase de luces.
- **F2.1 — Farolillo (Sonnet).** Forma nueva; luz real hasta el tope; halo para el resto.
- **F2.2 — Antorcha (Sonnet).** Llama animada barata; comparte tope con el farolillo.
- **F2.3 — Guirnalda (Sonnet).** Cable y bombillas emisivas con halo; sin luz real; parpadeo con el reloj compartido.
- **F2.4 — Poste de esquina (Sonnet).** Remate por familia (M) y bola roja emisiva de noche con `baseEmissive`.
- **F2.5 — Neón que sobre tras N3 (Sonnet).** Revisar topes de neón (`topMat`) y lo que quede; decidir si entra.
- **F2.6 — Cierre (Sonnet).** Tests de tope de `PointLight` por hoyo y calidad; parpadeo; previews.

Hecho cuando (F2): ningún hoyo supera el tope de luces reales; el resto del decorado se ve igual sin `PointLight`;
tests en verde; el usuario aprueba cada tema en laboratorio.

### Decisiones del usuario (2026-11-24)
1. **Muros y postes son pista:** sí se rediseñan, solo visual. La física y los segmentos no cambian.
2. **Luces (atracciones, lava, volcán, farolillos):** quedan igual por ahora. Se miran en la fase posterior, con shaders
   y optimización. La lava (la forma, no la luz) sí entra en el rediseño (Paso V).
3. **Tope de `PointLight` por hoyo** (F2.0): 6 en Alto, 4 en Medio, 2 en Bajo. Aprobado, aplicable en la fase de luces.
4. **Temas sin hoyo** (`meadow`, `autumn`, `volcano`): sí se rediseñan. Cada mapa tendrá un tema distinto (Paso T).

## Decorado nocturno
(2026-12-01) **Los cinco elementos, con visto bueno del usuario e integrados en el juego (`environment.js`).**
Encargo: `prompt-decor-nocturno.md`.

### Temas separados (hecho; el juego se ve igual)
- **Cada tema lleva escrito todo lo suyo** en `src/game/themes.js`. `cyber2078` ya no copia a `neon`: tiene su ficha, con los mismos valores.
- `theme.stars` y `theme.lanterns` elegían también césped, flores, peces y atracciones. Ahora lo fijan `grassMix`,
  `flowerPalette`, `fishPalette` (nuevo, `fish.js`) y `attractions` (nuevo, `attractions.js`). Sin esos campos se
  decide como antes.
- **El aspecto del decorado está en `src/game/themeDecor.js`**: una ficha completa por tema, sin herencia ni objetos
  compartidos. `themes.js` la cuelga en `theme.decor`. Para cambiar un tema se edita solo su ficha.
- Prueba: los valores antiguos de los 17 temas y lo que elige cada uno son idénticos a los de antes.
  `tests/theme-decor.test.js` fija lo que elige cada tema y que ninguno comparta objetos con otro.

### Diseños nuevos (`src/game/render/assets/`)
| Elemento | Módulo | Diseño |
|---|---|---|
| Farolillos | `farolillos.js` | Tonel (`sunset`) y hexagonal (`night`), mirando a la pista. Gancho curvo, brillo emisivo y halo. Las formas redonda y boya quedan disponibles, sin uso |
| Guirnalda | `farolillos.js` | Postes lisos propios (sin farolillos), cable, casquillos y bombillas en gota, en una sola malla |
| Estrellas | `estrellas.js` | Tamaños, tonos y parpadeos distintos, con una franja más densa. La luna no cambia |
| Motas | `motas.js` | Luciérnagas, neón, brasas u hojas. Se mueven en el sombreador (antes, en la CPU en cada fotograma) |
| Nubes | `nubesDecor.js` | Base aplanada, silueta y colores por tema. Una malla por nube, con un solo material |

`decorKit.js` tiene las piezas comunes. El laboratorio está en `src/lab/assets/decorExamples.js`, con el «antes» en `decorPatch.js`.

### Correcciones al encargo (comprobadas en el código)
- Solo `meadowDay` usa las nubes lush. `jungle` y `glacier` usan las antiguas, así que entran en el rediseño: 13 temas.
- Las motas de `autumn` caen y no brillan: son hojas, no luciérnagas.
- `cyber2078` también lleva estrellas y motas.
- `sunset` puede tener de 0 a 4 farolillos, según la semilla y la calidad. Al colocarlos gasta tiradas del rng.

### Medidas (30 semillas, `1 + i * 7919`; `node scripts/measure-decor.mjs`)
Cada celda nueva es Bajo / Medio / Alto, con las correcciones del 2026-12-01. «Antes» costaba lo mismo en las tres (en las
nubes, además, variaba con la semilla). Se cuenta lo que hay en la escena, sin descarte por cámara.

| Elemento y tema | Antes | Nuevo | Sprites | Llamadas | Tiradas rng |
|---|---|---|---|---|---|
| Farolillos `sunset` (4, su máximo) | 1.200 tri | 552 / 736 / 920 tri + 4 puntos | 4 → 0 | 9 → 2 | sin aislar → 1 |
| Farolillos `night` (20) | 6.000 tri | 2.840 / 2.980 / 3.120 tri + 20 puntos | 20 → 0 | 26 → 2 | 0 → 1 |
| Guirnalda `gardenNight` (20 postes) | 4.320 tri | 3.200 / 3.940 / 4.680 tri | 0 | 6 → 1 | 0 → 1 |
| Estrellas (6 temas) | 500 puntos | 420 / 460 / 500 puntos | 0 | 1 → 1 | 1.000 → 1 |
| Motas `night` | 60 puntos | 51 / 56 / 60 | 0 | 1 → 1 | 180 → 1 |
| Motas `gardenNight`, `autumn` | 90 puntos | 77 / 84 / 90 | 0 | 1 → 1 | 270 → 1 |
| Motas `beachNight` | 50 puntos | 43 / 47 / 50 | 0 | 1 → 1 | 150 → 1 |
| Motas `volcano` | 140 puntos | 119 / 131 / 140 | 0 | 1 → 1 | 420 → 1 |
| Motas `caldera` | 180 puntos | 153 / 168 / 180 | 0 | 1 → 1 | 540 → 1 |
| Motas `neon`, `neonPink`, `cyber2078` | 120 puntos | 102 / 112 / 120 | 0 | 1 → 1 | 360 → 1 |
| Nubes (13 temas) | 8.280–11.160 tri | 2.880 / 3.840 / 4.320 tri | 0 | 12 → 12 | 198–246 → 1 |

- La guirnalda nueva incluye sus postes. Antes eran los de los farolillos y no cuentan en los 4.320: en `gardenNight`,
  farolillos y guirnalda sumaban 10.320 triángulos y 32 llamadas.
- «Tiradas» son las que usa el módulo. En el hoyo, nubes, estrellas y motas conservan el total antiguo (ver «Integración»).
- **Relleno:** algunos puntos son más grandes que los de antes (p. ej. luciérnagas de 0,26 m frente a 0,08 m). Cada calidad
  tiene un tope en píxeles, pero el coste en GPU no se ha medido.

### Integración en el juego (2026-12-01)
- **rng:** nubes, estrellas y motas ocupan las tiradas de las antiguas: se gastan todas menos una sin usarlas y la última
  es la semilla (`replaceDraws`). El total no cambia, y los tests de neón que lo fijan pasan sin tocarlos. Farolillos y
  guirnalda no tiraban: suman una tirada cada uno, al final. La colocación de `sunset` (`place`) no cambia.
- **Luces (F2), en la primera integración:** mismas `PointLight`, en el mismo sitio y orden, y con el mismo parpadeo. El color
  del farolillo `i` es el de su luz. Lo que cambió después está en «Correcciones tras la revisión».
- **Siguen igual (en esta integración):** antorchas (quitadas después, ver «Antorchas»), luna, nieve que cae, nubes lush y cielo ASCII.
- **Retirado de `environment.js`:** `makeLantern`, `festoon`, las nubes antiguas, las estrellas y las motas viejas.
  `haloSprite` sigue en uso (volcán); `makeTorch` se retiró después (ver «Antorchas»).
- **Nubes corregidas al integrar:** la primera versión las juntaba en una malla (1 llamada), pero no se descartaban por
  cámara. Desde el tee, los triángulos subían de media en las tres calidades. Ahora son 12 mallas con el mismo diseño y
  se descartan por separado.
- **Prueba de que no cambia nada más (primera integración):** 189 escenas (todos los hoyos y los temas sin hoyo, 3 calidades y 3 semillas). Fuera
  de los cinco elementos, los objetos, las luces y su parpadeo son idénticos. `tests/decor-env.test.js` fija lo principal.

### Correcciones tras la revisión en el juego (2026-12-01)
- **Humo del lago de lava:** salía en todo el disco, también bajo la pista, y la atravesaba. Ahora solo nace sobre lava: el lago
  que asoma alrededor de la pista y los canales de la pista (a la altura de su lava), a 1,2 m o más de lo que no es lava
  (`smokeAt` de `makeVolcanicLake`, `lavaSurfaceAt` en `environment.js`). Al haber menos sitio, son la mitad de bocanadas: 12 / 24 / 40.
  En `volcano` (sin hoyo) se aplica la misma regla donde el terreno baja de la lava. La forma del lago no cambia.
- **Orientación:** todos los farolillos miraban a +x. Ahora cada uno mira al borde más cercano de la pista
  (`faceCourse`) y su `PointLight` va con él (`lanternHang`), con el mismo color, intensidad y parpadeo.
- **Guirnalda sin farolillos:** `gardenNight` pierde los farolillos y sus 6 luces. La guirnalda lleva sus propios postes lisos.
- **La Herradura sin farolillos:** `beachNight` pierde los farolillos y sus 3 luces. **Los 20 puntos
  del contorno están bajo el agua** (pies a -1,95 m; agua a -0,9 m), también los de las 10 antorchas: se quitaron después (ver «Antorchas»).
- **Nubes que no se veían:** con la cámara real ocupaban entre el 0 y el 0,66 % de la pantalla. Volaban más arriba de lo que
  ve la cámara (en horizontal, hasta unos 10° sobre el horizonte) y la niebla les restaba contraste. Ahora:
  - van en esa franja, a 70–92 m del hoyo y 9–15 m de altura (`jungle` y `glacier`, a 58–72 m y 9–14 m, delante de sus montañas);
  - hay una en cada doceavo de vuelta y giran juntas alrededor del hoyo, sin pasar por encima de la pista;
  - la niebla las tapa como mucho un 30 % (20 % en `jungle` y `glacier`);
  - salvo en `jungle` y `glacier`, son un 50 % más grandes; y son más claras en `canyon`, `beach`, `beachNight` y `night`.
  - Ocupan entre el 0,6 y el 1,9 % de la pantalla en vertical y entre el 0,7 y el 1,7 % en horizontal normal. En panorámico (más de
    1,85:1) la cámara solo ve hasta 6,7° y apenas asoman (0–0,8 %; en la caldera, nada).
  - Pasan al menos 3,2 m por encima del terreno (medido en todos los hoyos con nubes menos la caldera).
- **Bajo:** más estrellas (260 → 420) y motas (50 % → 85 % de las de Alto). Medio: 380 → 460 estrellas y 75 % → 93 % de las motas.
- **Build:** se restaura `lushEnvironment.js` tal como está en el commit `a16c3ba`. `makeLushTree` hace falta: `main.js` precarga el
  hub 3D (`hubScene.js`), que la usa para sus árboles. `vite build` vuelve a funcionar. Solo se retira si se retira el hub 3D.
- **Comparación (189 escenas):** fuera de los cinco elementos solo cambian las luces de los farolillos (movidas en `night` y
  `sunset`, quitadas en `gardenNight` y `beachNight`) y el humo de `caldera` y `volcano`. La única tirada de más es la del
  farolillo o la guirnalda en `sunset`, `night` y `gardenNight`.

**Coste real por hoyo, tras las correcciones y antes de quitar las antorchas** (`node scripts/measure-render.mjs`: 18 hoyos, semilla del juego, cámara en el tee, con
descarte por cámara y sin la pasada de sombras; medias, del decorado de antes al final):

| Calidad | Llamadas | Triángulos | Programas de sombreador |
|---|---|---|---|
| Bajo | 101,9 → 99,6 | 50.460 → 49.563 | 24,4 → 24,7 |
| Medio | 103,2 → 100,2 | 72.807 → 72.015 | 26,2 → 26,4 |
| Alto | 106,2 → 103,5 | 128.974 → 128.514 | 26,8 → 27,1 |

- Las medias bajan, pero **suben en los hoyos donde antes casi no se dibujaban nubes**. Peores casos: +960 triángulos y
  +4 llamadas en Bajo (`Bloques`, `Las Tuberías` y `El Abismo`); +1.280 y +4 en Medio (`Bloques`); +1.440 y +4 en Alto
  (`Las Tuberías` y `El Glaciar`). Es el coste de que ahora se vean.
- Mayor ahorro: `Molinos` en Bajo, de 94 a 67 llamadas y de 51.812 a 44.356 triángulos.
- F2 debe repetir su línea base (`02-DOCS/raw/f2-luces/`): es anterior, y han cambiado las luces de `gardenNight`, `beachNight`, `night` y `sunset`.

### Antorchas (2026-12-01)
- **Quitadas del juego:** `beachNight` era el único tema con antorchas, y las 10 de La Herradura salían del agua. Fuera las 10 y sus
  3 `PointLight` (solo se veían en Medio y Alto). El hoyo queda sin luces puntuales. Se retiran `makeTorch`, sus materiales
  y `theme.torches`. Comparación (189 escenas): solo cambia `beachNight`, que pierde esas piezas y no gana ninguna; las
  tiradas del rng son las mismas.
- **Coste de La Herradura** (desde el tee, Bajo / Medio / Alto): llamadas 51 → 40 / 52 → 41 / 54 → 43; 634 triángulos y 2 programas de
  sombreador menos en las tres.
- **Medias de los 18 hoyos, del decorado original al final:** llamadas 101,9 → 98,9 / 103,2 → 99,6 / 106,2 → 102,9; triángulos
  50.460 → 49.528 / 72.807 → 71.980 / 128.974 → 128.479; programas 24,4 → 24,6 / 26,2 → 26,3 / 26,8 → 27,0.
- **Rediseño, solo en el laboratorio** (`src/game/render/assets/antorchas.js`, entrada `decor-torches`, en todos los temas para ver
  dónde encajan). Base de piedra medio hundida, caña de bambú con un nudo, cesta abierta con brasas, y fuego con llama, dos chispas y
  halo. Las luces del laboratorio son las de la antorcha de antes, iguales en los dos lados.
- **El fuego** es un punto por antorcha, colocado desde su base en pantalla: la llama nace en la cesta también cuando el punto llega
  a su tope de píxeles. Se atenúa con el alfa y no con el color, para que el halo no sea más ancho en Bajo, que dibuja sin resplandor.
- **Medidas** (10 antorchas, 30 semillas; Bajo / Medio / Alto): triángulos 720 → 510 / 620 / 720; sprites 10 → 0; puntos 0 → 10;
  llamadas 22 → 2; tiradas 0 → 1. Por antorcha: 72 → 51 / 62 / 72 triángulos. El coste en GPU no se ha medido.
- **Para usarlas en un hoyo** hacen falta sitios en tierra firme (altura del terreno por encima del agua), copiar el estilo
  (`TORCH_STYLES.tiki`) a la ficha del tema, y decidir con F2 si llevan luz (a 1,7 m: `TORCH_LIGHT_Y`).

### Antorchas en el juego (2026-12-01)
- 11 en La Herradura y 11 en El Templo de la Selva, sin luces (F2). `torches: true` en `themes.js` y el estilo entero en la ficha de
  cada tema, con `gap` (cada cuántos metros de contorno), `near` y `far` (a qué distancia de la pista).
- **Sitios** (`torchSpots`, `environment.js`): desde el contorno hacia fuera, el primer sitio seco. Suelo a 0,3 m o más sobre el agua, también a
  0,35 m alrededor, fuera del río, sin pegarse entre sí y a más de 4,5 m del tee. Sin rng y en los mismos puntos en las tres calidades.
- En La Herradura la tierra firme empieza a 7–9 m, así que **van en la orilla** y no junto a la pista.
- Medido con la semilla del juego: pies 0,43–0,75 m sobre el agua, ningún choque con el decorado (salvo el instanciado, como la hierba, que
  no se mide) y todas visibles en alguna de 8 vistas.
- Coste en cada hoyo: 2 llamadas y 2 programas más, y 561 / 682 / 792 triángulos. Una tirada más del rng, al final.
- Comprobación (126 escenas cuyo tema no cambia, con `neonGreen` aún puesto): sin contar las antorchas, son idénticas.

### Orden de los siguientes rediseños (aprobado por el usuario, 2026-12-01)
Uno a uno, con el método de siempre: módulo, tests, laboratorio y medidas; al juego, solo con el visto bueno. Los recuentos salen de `courses.js`.
1. **Volcán de fondo** (El Abismo): aprobado y en el juego.
2. **Nieve que cae** (Turbo y El Glaciar): aprobada y en el juego.
3. **Obstáculos de pista** (aprobados y en el juego): setas (43, en los 18 hoyos), aspas (10 en 8) y bloques móviles (11 en 6). Solo el aspecto: el tamaño y los
   choques no se tocan.
4. **Montañas lejanas: visto bueno e integradas en el juego** (El Templo, El Glaciar y los fondos de canyon, sunset, autumn y beachNight; `makeMountains` sustituye a `distantMountains`).
5. **Molinos y loopings** (`attractions.js`): 4 molinos en 3 hoyos y 5 loopings en 4. Visto bueno e integrados (`32cc674`).
6. **Detalles de pista:** rampas, aceleradores, huecos, búnkeres y tubos. Rampas, aceleradores, huecos y búnkeres: en el juego (2026-12-02). Tubos: pendientes.
7. **Elementos propios de cada tema** (nuevos): ruinas, barcas, carámbanos, carretas, calabazas...

- **Añadido por el usuario: el halo de luz que sale del hoyo** en los temas con lava (El Abismo y Dentro del Volcán). Aprobado y en el juego.
- **Añadido por el usuario: lo que rodea al hoyo, según el tema.** Aprobado y en el juego.
- **Luna y cielo: NO de momento.** No empezarlo sin que lo pida.
- **Lava de los canales y portales: con F2,** no antes.

### Segundo bloque: volcán de fondo, nieve y halo del hoyo (2026-12-01; visto bueno e integrados)
La integración está al final de esta sección. El estilo está en la ficha de cada tema (`backVolcano`, `snow` y
`cupHalo`). El «antes» está en `decorPatch.js`. Las luces del laboratorio son las de hoy e iguales en los dos lados.

| Elemento | Módulo | Antes (las tres) | Nuevo: Bajo / Medio / Alto | Llamadas | Tiradas rng |
|---|---|---|---|---|---|
| Volcán de fondo | `volcanFondo.js` | 472 tri + 1 sprite | 240 / 340 / 456 tri + 1 punto | 3 → 2 | 0 → 1 |
| Nieve | `motas.js` (tipo `snow`) | 600 puntos | 510 / 558 / 600 puntos | 1 → 1 | 1.800 → 1 |
| Halo del hoyo | `haloHoyo.js` | 48 tri en 2 pasadas | 24 / 32 / 40 tri en 1 pasada | 2 → 1 | 0 |

- Presupuestos fijados en `tests/volcan-nieve-halo.test.js`: 30 semillas (`1 + i * 7919`) para el volcán y las 10 primeras para la nieve. Las pasadas del halo de
  antes se deducen del código de three (material transparente a doble cara). El coste en GPU no se ha medido.
- **Volcán:** laderas cóncavas con crestas, borde roto con una brecha hacia la pista, lago en el cráter y tres coladas que bajan. Mismo alto,
  base y boca de referencia que el de antes. La lava se dibuja en el sombreador, así que no depende de las caras. `mouth` da la altura de la
  boca y la de la luz, para colocar ahí la erupción y la `PointLight` al integrarlo.
- **Nieve:** copos redondos y, de cerca, algunos cristales de seis puntas; ráfagas que empujan a todos. La CPU deja de mover 600 copos en
  cada fotograma, que es la mejora principal. En Bajo se dibuja el 85 %: con menos se notaba en las motas.
- **Halo:** haz que se apaga hacia arriba y en los bordes, con ondas de calor y tres chispas. La opacidad está limitada a 0,6 para ver la bola
  (en el laboratorio hay una detrás). El cráter, el anillo, las grietas y la luz no cambian.
- **Integración:** la nieve usa una de sus 1.800 tiradas antiguas (`replaceDraws`). El volcán suma una, al final, después de la erupción y del
  lago. La boca es fija (`BACK_VOLCANO_MOUTH`) y no depende del rng: la erupción la usa antes de que se cree la montaña. Las `PointLight` (F2)
  siguen en su sitio y con su parpadeo. El halo va en `lavaCrater` (`course.js`). Se retiran `volcanoBackdrop`, los copos que movía la CPU y el
  cilindro del halo.
- **Comparación (162 escenas):** 135 idénticas. En las demás solo cambian la nieve (`snow` y `glacier`) y, en `volcano`, la montaña y la
  erupción, que ahora nace dentro del cráter. Las luces no cambian. La comparación es del entorno: el halo, que va con la pista, se mide aparte.
- **Coste real** (desde el tee, Bajo / Medio / Alto). El Abismo: llamadas 89 → 87 en las tres; triángulos 21.194 → 20.888 / 34.744 → 34.546 /
  61.630 → 61.556. Dentro del Volcán: 1 llamada menos y 72 / 64 / 56 triángulos menos. Los dos suman 1 programa de sombreador. En Turbo y El Glaciar
  no cambian ni llamadas ni triángulos: lo que ahorran es el trabajo de la CPU. Los otros 14 hoyos no cambian.

### Tercer bloque: obstáculos y borde del hoyo (2026-12-01; visto bueno e integrados)
La integración está al final de esta sección. Los estilos están en la ficha de cada tema (`obstacles` y `cupRim`; `meadowDay` estrena ficha).
El «antes» está en `decorPatch.js`. Sin rng ni luces, y sin cambios en la física.

**Obstáculos** (`obstaculos.js`): siete familias, con los colores de cada tema. Segunda versión, tras la revisión del usuario
(la primera tenía huecos y la selva era de piedra).

| Familia | Temas | Seta | Aspa | Bloque |
|---|---|---|---|---|
| `mushroom` | `meadow`, `meadowDay`, `sunset`, `autumn`, `night`, `gardenNight` | láminas que brillan, volante, diez lunares y gema | refuerzos dorados y eje con sombrero de seta | cofre del tesoro |
| `totem` (pedido) | `jungle` | troncos atados con cuerda y un orbe encendido bajo una red | tronco con cuerdas; tótem con ojos y plumas | carga de madera con red de cuerdas y nudos |
| `buoy` (pedido) | `beach`, `beachNight` | dos flotadores y una pelota de playa | la que gustó, sin huecos | barca con bancos, remos y farol |
| `ice` (pedido) | `snow`, `glacier` | iglú con la puerta iluminada | estalagmitas sobre un banco de hielo | bloque de hielo tallado, con grietas y nieve |
| `cactus` | `canyon` | cactus con dos brazos y corona de flores | refuerzos de hierro y estrella dorada | vagoneta llena de oro |
| `basalt` | `volcano`, `caldera` | corona de obsidiana con núcleo encendido | veta de lava, cuchillas y garras | gólem de magma con ojos y cuernos |
| `neon` | `neon`, `neonPink`, `cyber2078` | reactor con cristal y anillo | flechas de energía, cristal y anillo | cubo con circuitos y núcleo |

- **Huecos (aviso del usuario, con captura):** en el eje, los tramos de distinto radio no se unían; como las caras solo se ven por fuera,
  por la rendija se veía el césped. Afectaba a 5 de las 7 familias de aspas (entre 102 y 158 rayos) y a las setas de playa y neón.
  Ahora `lathe` cierra sola cada escalón, y las cuerdas (`cord`) son continuas y tienen las puntas cerradas.
- **Test de huecos:** lanza rayos a cada pieza desde 32 direcciones y falla si lo primero que se ve es una cara por dentro. No cuenta
  el reverso de un adorno pegado (a menos de 3 cm detrás está la superficie de la pieza); un adorno con las caras al revés sí falla. Tiene tres casos de
  control, dos abiertos y uno cerrado. Contra el diseño de la captura falla, con 88 rayos en el aspa de madera. Es un muestreo:
  no demuestra que no exista una rendija más fina que la separación entre rayos.
- **Choques:** con todas las medidas del juego. Seta: como mucho, 4 cm de hueco a la altura de la bola, también en el centro de las caras; nunca
  sobresale más del 6 % (por encima de 0,3 m, el 26 %). Aspa: largo exacto y, como mucho, 1,2 cm de hueco por lado en toda la barra; los adornos
  suben por encima. Bloque: como mucho, 4 cm de hueco en todo el contorno y 1,2 cm de adorno. La barca lleva las esquinas
  achaflanadas 4,5 cm y la proa solo se levanta por encima de la bola, para no dejar huecos en las puntas.
- **Aspas:** dos colores de aviso por tema, en tramos simétricos, con un contraste mínimo de 1,9 entre ellos (test). En `meadow` se parecían y se cambió el
  naranja. En nieve y glaciar pasan de rojo y blanco a azul y blanco, para que el aspa sea de hielo.
- **Sin contorno negro:** duplicaba los triángulos de las piezas que lo llevaban. El usuario ha visto esta versión y no ha pedido recuperarlo.
- Una malla y un material por pieza, para que cada una se transparente por separado cuando tapa la bola.

**Borde del hoyo** (`bordeHoyo.js`): un dibujo plano, pegado al green, que no entra en el hoyo y llega como mucho a 0,62 m de su borde. Siempre con un
aro del ancho de siempre encima. El test comprueba su contraste con el césped (en neón, el aro sigue siendo el de hoy). En `glacier` el aro es azul oscuro porque el césped es blanco.

| Dibujo | Temas |
|---|---|
| pétalos | `meadow`, `meadowDay`, `gardenNight` |
| arena, estrellas de mar y guijarros | `beach`, `beachNight` |
| losas y marcas de oro | `jungle` |
| escarcha | `snow`, `glacier` |
| sol con rayos | `sunset`, `canyon` |
| hojas caídas | `autumn` |
| estrellas | `night` |
| magma y basalto (sustituye a la roca, el anillo y las grietas) | `volcano`, `caldera` |
| trazos de luz | `neon`, `neonPink`, `cyber2078` |

**Coste por pieza** (triángulos Bajo / Medio / Alto; seta de 0,35 m y aspa de 2,4 m; una malla cada una):

| Pieza | Antes (las tres) | Nuevo |
|---|---|---|
| Seta | 2.740 en 5 mallas (con lava, 2.540) | según la familia: 321–852 / 384–890 / 468–1.256 |
| Aspa | 364 en 4 mallas | 228–484 / 258–541 / 318–660: **en algunas familias sube**, con la cuarta parte de mallas |
| Bloque | 24 en 2 mallas | 124–234 en las tres: **más triángulos**, la mitad de mallas |
| Borde | 80 en 1 malla (con lava, 274 en 12) | según el dibujo: 118–192 / 144–224 / 180–270. **Sin lava sube** |

- **Media por hoyo, todo junto** (sin la sombra de contacto): de 6.804 triángulos y 17,6 mallas a 1.831 / 2.082 / 2.871 triángulos y 4,5 mallas (la primera versión, más sencilla: 719 / 892 / 1.210). El
  test exige que **cada hoyo** baje en triángulos y en mallas en las tres calidades. No cuenta la pasada de sombras ni el coste en GPU.
- **Integración (`course.js`):**
  - Las tres piezas conservan el `userData` que se lee: `mats`, `opacity`, `h`, más `x`, `z` y `r` (setas y aspas), `w` y `d` (bloques) y `squash`
    (rebote). `baseEmissive` se quita solo de setas y aspas: ahí nada lo leía. Los muros sí lo usan y no cambian.
  - `GolfGame.js` no cambia: gira el grupo del aspa y marca el rebote igual que antes. La sombra de contacto de la seta tampoco cambia.
  - Altura para la transparencia: la seta usa su altura real (`bumperHeight(r)`: entre 0,525 y 0,60 m; antes, 0,45 fijos), así que puede
    transparentarse en más casos. En el aspa (0,84 m) y el bloque (0,52 m) es la de siempre. Los radios no cambian.
  - Borde: a 3 mm del green (6 mm en `cyberCity`) y por encima de `cupCollar`. El suelo es llano alrededor de los 17 hoyos con copa
    (desnivel 0 hasta 0,86 m), también en los dos con relieve: no hace falta adaptarlo. Lleva `renderOrder = -1`, para pintarse antes que
    la sombra y el brillo de la bola. En los 17 hoyos se han buscado con rayos las capas cercanas: ninguna que escriba profundidad queda
    encima. La arena y otras láminas transparentes se pintan después y pueden cubrir los extremos del dibujo.
  - Hoyos con lava: el interior, la luz y el halo son los de antes; el borde sustituye a la roca, el anillo y las grietas. «Desempate»
    conserva su diana. Un tema suelto sin ficha usa la de `meadow`.
  - Retirado de `course.js`: `outline`, `outlineMat`, `glowMat`, `BUMPER_COLORS`, `emberMat`, `dotMat` y la importación de `crateTexture`. La función
    sigue en `textures.js` porque la usa el «antes» del laboratorio.
- **Coste real** (`node scripts/measure-render.mjs`: 18 hoyos desde el tee, Bajo / Medio / Alto). Medias: llamadas 99,9 → 87,9 / 100,7 → 88,6 /
  103,8 → 91,7; triángulos 48.803 → 44.204 / 71.074 → 66.707 / 126.187 → 122.555; programas de sombreador, igual en las tres.
  - Las llamadas bajan en 17 hoyos (hasta 24 en Dentro del Volcán) y no cambian en La Herradura. Ningún hoyo cambia sus luces puntuales.
  - **Única subida de triángulos: La Herradura, +86 / +114 / +154 (como mucho, un 0,11 %).** Su borde cuesta más que el aro de
    antes y, desde el tee, el ahorro de sus obstáculos no aparece en la medida. Sumando todas sus piezas, también baja.
  - Los programas cambian según el hoyo: Cyberpunk2078 suma 2, varios suman 1 y otros bajan hasta 3. No es una medida de GPU.
- **Tests:** `tests/obstaculos-juego.test.js` (9) construye los hoyos reales y comprueba la posición, la altura, el rebote, los bloques con la física, la
  transparencia de cada pieza (y que vuelva a ser opaca), y la posición, las capas y el latido del borde. No comprueba el aspecto ni ejecuta los sombreadores. El giro
  del aspa lo aplica `GolfGame.js`, que no ha cambiado; ningún test lo ejecuta.
- Al construir los hoyos en node, `Object3D.add` avisa 61 veces (`undefined`). No viene de este cambio: con el `course.js` anterior salen los mismos
  61 avisos. No se ha investigado.

### Montañas lejanas (2026-12-01; visto bueno e integradas en el juego)
Módulo `src/game/render/assets/montanas.js`. Una malla, una llamada, un material sin luces y sin niebla. Perfiles fijos por tipo
(`terraces`, `peaks`, `mesas`, `hills`). Una tirada de rng (`ownRng`) en vez de 96; en el juego va con `replaceDraws(96, ...)`.
El estilo está en la ficha de cada tema, apartado `mountains`.

**Fichas** (los dos temas con montañas hoy):
- `jungle`: `kind` `terraces`, 10 montañas, ancho 20-30 m. Torres de selva escalonadas, con piedra en los cantiles.
- `glacier`: `kind` `peaks`, 11 agujas, ancho 14-22 m. Nieve a la sombra azul (`0x8fa9d2`) y roca pizarra.

**Cambio común:** la bruma que sube hacia la cima se revisó, porque las cimas se perdían contra el cielo. Ahora:
- bruma por montaña (`hazeAmt`) y más en las lejanas (`hazeFar`);
- neblina al pie (`mist`, `mistTop`);
- ruido de radio por columna (`jagCol`);
- alturas sesgadas.
El ruido de cada cara sale de su posición, no del rng.

**Propuestas** (ya en la ficha de cada tema, `themeDecor.js`; `montanasPropuestas.js` se retiró):

| Tema | Perfil | Estilo |
|---|---|---|
| `canyon` | mesas | granate y ciruela, tapa de cobre apagado |
| `sunset` | agujas | añil con la punta rosa |
| `autumn` | lomas | ciruela y óxido, cresta de cobre |
| `beachNight` | islotes bajos | azul noche con labio cian |

Neón, `meadow` y el resto siguen sin fondo.

**Medidas** (30 semillas, `node scripts/measure-decor.mjs`, fila «montañas»; triángulos Bajo / Medio / Alto):

| Tema | Antes (las tres) | Nuevo | Llamadas | Tiradas rng | Hoyos |
|---|---|---|---|---|---|
| `jungle` | 192 | 900 / 1.050 / 1.200 | 1 → 1 | 96 → 1 | 1 (El Templo) |
| `glacier` | 192 | 594 / 693 / 792 | 1 → 1 | 96 → 1 | 1 (El Glaciar) |
| `canyon` (propuesta) | | 594 / 693 / 792 | 1 | 1 | 1 |
| `sunset` (propuesta) | | 648 / 756 / 864 | 1 | 1 | 1 |
| `autumn` (propuesta) | | 648 / 756 / 864 | 1 | 1 | 1 |
| `beachNight` (propuesta) | | 528 / 616 / 704 | 1 | 1 | 1 |

- Triángulos frente a antes: `jungle` de 192 a 900-1.200 (de 4,7 a 6,3 veces); `glacier` de 192 a 594-792 (de 3 a 4,1 veces). Una malla, una llamada, la misma tirada.
- El «antes» de la fila del medidor dice «antes (las tres)» porque es la misma geometría en las tres calidades.
- El coste real por hoyo (18 hoyos) está en «Integración en el juego».

**Integración en el juego (2026-12-01):**
- `environment.js`: `jungle` y `glacier` usan `makeMountains` con `replaceDraws(96, ...)` en el mismo punto donde estaba `distantMountains`. Las 96 tiradas se gastan igual; el módulo gasta 1. `distantMountains` se ha retirado. Los temas `lush` (`meadowDay`) siguen con `lushMountains`.
- Los cuatro temas de propuesta (`canyon`, `sunset`, `autumn`, `beachNight`) pasan a su ficha en `themeDecor.js`. No tenían montañas de antes: su tirada va al final del decorado, justo antes de la erupción (una tirada).
- `montanasPropuestas.js` se ha retirado: sus valores están en las fichas.
- Retirado en el laboratorio: nada. `decorPatch.js` conserva `oldDistantMountains` como «antes» del laboratorio.
- `wallCorners.js:327`: `if (meshes.length) group.add(...meshes);`. Quita el aviso `Object3D.add` (65 en 18 hoyos). No cambia la escena.
- La malla se llama `decor-mountains` (grupo) y `decor-mountain` (malla). Los tests de `decor-env` la excluyen igual que las nubes.

**Medida por hoyo** (`scripts/measure-render.mjs`, antes → después, 18 hoyos, media):

| Calidad | Llamadas | Triángulos |
|---|---|---|
| Bajo | 87,9 → 88,1 | 44.204 → 44.400 |
| Medio | 88,6 → 88,8 | 66.707 → 66.939 |
| Alto | 91,7 → 91,9 | 122.555 → 122.824 |

- Solo cambian 18 filas (los hoyos con montaña).
- `jungle` (El Templo): +708 triángulos en Bajo, sin llamadas nuevas.
- `glacier` (El Glaciar): +402, sin llamadas nuevas.
- Propuestas: +1 llamada y +528 a +864 triángulos según tema y calidad (`sunset` Zigzag +648 en Bajo; `canyon` Bloques +594; `beachNight` La Herradura +528; `autumn` Desempate +648).

**Lista de revisión en el laboratorio** (entrada «Montañas lejanas», página `/assets-lab.html`):
1. `jungle`: ¿torres de selva o tarta? Piedra justa. Pie de neblina.
2. `glacier`: cima nevada contra horizonte claro; nieve azul a la sombra; franja de roca irregular.
3. `sunset` y `beachNight`: punta rosa sin competir con la pista; islotes visibles.
4. Calidades Baja, Media y Alta: con 6 lados las torres siguen siendo torres.
5. `canyon` y `autumn`: ¿apagados? Si hay que avivar, subir `top`/`light` o bajar `ambient` en `montanasPropuestas.js`.

**Verificación (2026-12-01):** `pnpm exec node --test tests/montanas.test.js`, 8 de 8. `pnpm test` completo (antes del rediseño final): 2057 de 2058; el único fallo es el aceptado de la copia del servidor. `vite build` a carpeta temporal: correcto (solo avisos de tamaño de chunk, ya existentes). `deno check`: HERRAMIENTA-AUSENTE (Deno no está instalado).
Sin probar: GPU real, aspecto real, cámara real de panorámico, Nothing Phone 2a.

- **Avisos `Object3D.add`:** origen en `wallCorners.js:327` (`add(...[])` en familias sin esquina). En la medida de 18 hoyos: `jungle` 45, `beachNight` 8, `beach` 8, `autumn` 4; 65 en total. Inocuo. Arreglo aplicado: `if (meshes.length) group.add(...meshes);` (ver «Integración en el juego»).


El resto del decorado antiguo (`makeTree`, `makeTuft`, `makeGrassClump`, `waterShader`) se revisa en el Paso F: antes hay que comprobar qué sigue en uso.

### Molinos y loopings (2026-12-01; visto bueno e integrados en el juego, commit `32cc674`)
Módulos `molinos.js`, `loopings.js` y `atraccionesKit.js` (`src/game/render/assets/`). Fichas `mill` y `loop` en `themeDecor.js`
(`night`, `meadowDay`, `cyber2078`, `neon` y `neonPink`). «Antes» del laboratorio en `src/lab/assets/atraccionesPatch.js`; entradas
`attraction-mill` y `attraction-loop`. Decisiones de diseño en `02-DOCS/wiki/sdd/decisions.md` (2026-12-01).
- **Integración (`course.js`):** `makeWindmill` y `makeLoop` en el mismo sitio y con la misma firma `update(t, ball, cam)` que
  `buildWindmill` y `buildLoop`. Cuerpo quieto y piezas en 2 mallas con color por vértice (antes, 16-49 llamadas por pieza). Geometría de
  choque, física y luces (F2) sin cambios. `buildTube` y `buildTunnel` siguen en `attractions.js`.
- **Coste por hoyo** (`measure-render.mjs`, desde el tee; llamadas en Bajo, antes → después): Looping Neón 136 → 89; Doble Looping 177 → 83;
  Cyberpunk2078 188 → 117; El Molino del Prado 168 → 107; Molinos de Noche 108 → 80. Media de los 18 hoyos en Bajo (con las montañas):
  llamadas 87,9 → 71,4; triángulos 44.204 → 42.871.
- **Laboratorio:** el molino de `neon` y `neonPink` usa la forma de Cyberpunk2078; el looping oculta el disco de césped (`noPad`).
- **Verificación:** `pnpm test` 2070 de 2071 (solo falla la copia del servidor, aceptada). `vite build` correcto. Sin probar en GPU real ni en
  los dispositivos de referencia.

### Detalles de pista: inventario (2026-12-02)
Recuento de `courses.js` (18 hoyos + Desempate) y de cómo los dibuja `course.js` hoy. Triángulos por pieza, contados en el código (iguales en las
tres calidades: hoy ninguna pieza depende de la calidad).

| Pieza | Código | Cuántas | Hoyos (tema) | Hoy | Coste por pieza |
|---|---|---|---|---|---|
| Rampas | `buildRamp` (`course.js`) | 9 | Dentro del Volcán ×3 (`caldera`), El Abismo ×2 (`volcano`), El Templo ×3 (`jungle`), El Glaciar ×1 (`glacier`) | cuña de hierro, flechas ámbar animadas, labio a franjas, 10 remaches. Igual en los 4 temas | ~368 tri, 4 mallas |
| Aceleradores | bucle `boosts` (`course.js`) | 6 | Turbo ×2 (`snow`), La Herradura (`beachNight`), Doble Looping (`neonPink`), El Molino del Prado (`meadowDay`), Cyberpunk2078 (`cyber2078`, amarillo con pulso) | plano con cheurones azules y marco blanco | 4 tri, 2 mallas |
| Huecos | `buildPits` (`course.js`) | 3 | El Abismo ×2 (`volcano`), El Glaciar ×1 (`glacier`, franjas azules) | caja abierta oscura, suelo negro, franjas de aviso | ~22 tri, hasta 9 llamadas |
| Búnkeres | `bunkerGeometry` + `bunkerMaterial` (`course.js`) | 24 | 16 hoyos, todos los temas salvo `caldera` y `volcano`. Nieve polvo solo en `glacier` | plano muy subdividido (0,06 m) con lomo y granos en el sombreador | 2.240-4.508 tri (83.830 en total; 2.496-7.392 por hoyo), 1 malla |
| Tubos | `buildTube` (`attractions.js`) | 3 | Tubos Neón ×2 (`neonPink`), Las Tuberías ×1 (`beach`) | tubo translúcido, aro en la boca, agujero y aro de salida; luz en neón (F2) | ~5.190 tri, 4 mallas |
| Tobogán de lava | `buildChute` (`course.js`) | 1 | Dentro del Volcán (`caldera`) | media caña, dos bordes de magma, boca con arco de roca; luz (F2) | ~5.030 tri, 6 mallas |

- **Fuera de este paso:** portales (3, con F2), el pasadizo de Las Tuberías (`buildTunnel`), las placas de hielo de El Glaciar (5) y la sombra de
  la pendiente de La Herradura (1). No están en el encargo.
- **Choques:** la física no choca con ninguna de estas piezas por los lados. Rampa: rectángulo `w × d` que sube `h` a lo largo de `dir`
  (`rampHeight`); el aspecto tiene que seguir esa cuña. Hueco: polígono sin suelo (`inPit`). Acelerador y búnker: rectángulos planos. Tubo y
  tobogán: el recorrido de `tubeTable` y la boca de radio `r`.
- **Quién más los usa:** solo `course.js`. El hub 3D y el laboratorio no llaman a `buildRamp`, `buildTube`, `buildChute` ni `buildPits`.

### Detalles de pista: integración en el juego (2026-12-02; visto bueno del usuario)
«Me gustan todos los resultados. Integra los cambios en el juego que no estén integrados (hazlo con un agente haiku), y mergea los cambios a
origin main».
- **`course.js`:**
  - `makeRamp`, `makeBoost`, `makePit` y `makeBunker` sustituyen a `buildRamp`, al bucle de `boosts` con `pulseAlong`, a `buildPits` y a
    `bunkerGeometry`/`bunkerMaterial`/`BUNKER_FADE`. Las cuatro piezas se animan en `update(t)`.
  - Fuera las importaciones `abyssTexture`, `chevronTexture`, `sandMaps` y `stripeTexture`. Las funciones siguen en `textures.js`, porque
    las usan los «antes» del laboratorio.
  - Hueco sin ficha en el tema: usa la de `volcano`. Hoy solo tienen huecos `volcano` y `glacier`, que tienen ficha.
  - `pitRect`, el recorte de la plataforma, los tubos y el tobogán no cambian.
- **Tests:** `tests/pista-juego.test.js` (nuevo) construye los 19 hoyos en las tres calidades. Comprueba que hay una pieza por rampa,
  acelerador, hueco y búnker, en su sitio, sin piezas viejas, y que `update` corre. En `tests/bunkeres.test.js`, el test de «copia exacta de
  course.js» pasa a comprobar que el búnker viejo ya no está.
- **Coste real** (`measure-render.mjs`, 18 hoyos desde el tee; medias, antes → después):

| Calidad | Llamadas | Triángulos |
|---|---|---|
| Bajo | 71,4 → 68,6 | 42.871 → 39.088 (−8,8 %) |
| Medio | 72,1 → 69,3 | 65.917 → 62.854 (−4,6 %) |
| Alto | 75,2 → 72,4 | 122.271 → 120.281 (−1,6 %) |

  - Bajan las llamadas en El Abismo (72 → 54), El Glaciar (−10), Dentro del Volcán (−9) y El Templo (−9). Los triángulos bajan en todos los
    hoyos salvo uno.
  - **Única subida: El Abismo, en triángulos, +268 en Medio y +924 en Alto** (en Bajo, −68). Son los huecos nuevos.
  - No incluye la pasada de sombras ni el coste en GPU. Los programas de sombreador no se han comparado hoyo a hoyo.
- **Verificación:** `pnpm test` 2126 de 2127 (solo falla la copia del servidor, aceptada). `vite build` correcto. `pnpm audit --prod` sin
  vulnerabilidades. CRLF comprobado.

### Detalles de pista: rampas, aceleradores, huecos y búnkeres en el laboratorio (2026-12-02; integrados, ver arriba)
Hechos en paralelo, con un fork por pieza. Solo en el laboratorio: `course.js` no cambia. Las fichas están en `themeDecor.js` (`ramp`, `boost`,
`pit` y `bunker`), una completa por tema. Los módulos las leen de ahí por id (`RAMP_FICHAS`, `BOOST_FICHAS`, `PIT_FICHAS` y `BUNKER_FICHAS` se
calculan a partir de `THEME_DECOR`). Sin luces nuevas (F2), sin rng y sin cambios en la física. Los «antes» son copias exactas de lo que dibuja
hoy `course.js`, en `rampasPatch.js`, `aceleradoresPatch.js`, `huecosPatch.js` y `bunkeresPatch.js`.

| Pieza | Módulo | Entrada | Temas |
|---|---|---|---|
| Rampa | `rampas.js` | `track-ramp` | `caldera` y `volcano`: basalto con juntas de lava. `jungle`: tablones atados sobre piedra. `glacier`: nieve pisada con aviso azul |
| Acelerador | `aceleradores.js` | `track-boost` | `snow`: hielo pulido. `beachNight`: tablas con flechas cian. `meadowDay`: tierra con flechas de hierba. `neonPink` y `neon`: rejilla de energía. `cyber2078`: el amarillo con pulso de antes |
| Hueco | `huecos.js` | `track-pit` | `volcano`: basalto que se calienta hasta lava en el fondo, con vetas. `glacier`: hielo que pasa a azul y a negro, con carámbanos |
| Búnker | `bunkeres.js` | `track-bunker` | 15 temas con su arena: guijarros, conchas, hojas, nieve polvo o granos que brillan (neón y `cyber2078`) |

**Coste por pieza** (triángulos / llamadas; Bajo / Medio / Alto; tiradas de rng: 0 antes y 0 después en las cuatro):

| Pieza | Antes (las tres) | Después |
|---|---|---|
| Rampa | 368 / 4 | 16 / 1 en las tres (las 9: 3.312 → 144 triángulos y 36 → 9 llamadas) |
| Acelerador | 4 / 2 | 10 / 1 en las tres (placa con bisel; ver «Corrección del acelerador») |
| Hueco de El Abismo (×2) | 14 / 7 | 332 / 500 / 828, 1 llamada |
| Hueco de El Glaciar | 16 / 8 | 391 / 553 / 937, 1 llamada |
| Búnker | 2.240-5.846 / 1 | 494-1.176 / 782-1.944 / 1.392-3.234, 1 llamada (los 24: 83.830 → 17.854 / 30.332 / 48.582) |

- **Qué sube:**
  - **Triángulos de los huecos.** Antes eran una caja con textura; ahora tienen paredes con estratos, vetas o carámbanos y el remate de aviso.
    En El Abismo pasan de 28 a 664 / 1.000 / 1.656 por hoyo, aunque las llamadas bajan de 14 a 2.
  - **Programas de sombreador.** Rampa y acelerador tienen uno por tipo y calidad. En un hoyo solo se usa uno de cada, pero son programas
    nuevos. El búnker comparte uno para todos los temas (`bunker-v2`, que sustituye a `bunker2`).
  - **Trabajo por píxel.** Flechas, juntas y adornos se dibujan en el sombreador; antes se leía una textura. No está medido en GPU.
- **Choques:**
  - Rampa: la cubierta es el plano de la cuña física, comprobada con 361 rayos contra `rampHeight` (±2 mm). Nada sale del rectángulo ni
    sube por encima. Ya no hay remaches que sobresalgan.
  - Acelerador: el interior es exactamente el rectángulo de `onBoost`, más un marco de 6 cm por fuera y el bisel (1 cm más).
  - Hueco: nada por encima de y = 0 dentro del hueco físico. El remate está fuera, a 6 mm del suelo.
  - Búnker: la malla cubre el rectángulo y 0,3 m de fundido.
- **Cambio de diseño a confirmar:** en Turbo (`snow`), el búnker pasa de arena a nieve polvo. Hasta ahora solo `glacier` tenía nieve.
- **Remates de los huecos:** en El Glaciar quedan 3 mm por encima de las placas de hielo (antes, 1 mm): hay que ver en GPU si parpadean. En El
  Abismo el remate del lado de la rampa queda dentro del cuerpo de la rampa, junto al labio.
- **Tests:** `rampas` 10, `aceleradores` 11, `huecos` 11 y `bunkeres` 10. Comprueban:
  - presupuesto por calidad, sin NaN, sin caras degeneradas y normales correctas;
  - determinismo con 30 semillas (`1 + i * 7919`) y tiradas de rng;
  - la huella física de cada pieza;
  - que el «antes» es una copia exacta.
  Hay mutaciones comprobadas en rampas (cubierta 1 cm más alta) y búnkeres (caras al revés y malla más densa).
- **Integración** (pendiente del visto bueno): firmas `makeRamp(r, { level, style })`, `makeBoost(b, { level, style, cyber })`,
  `makePit(rect, { level, style, depth, edges })` con `pitEdges(outline, rect)`, y `makeBunker(s, { level, style, seed })`. Al integrar dejan
  de usarse en `course.js` `buildRamp`, `buildPits`, el bucle de `boosts` con `pulseAlong`, `bunkerGeometry`, `bunkerMaterial`, `BUNKER_FADE`
  y `sandM`. Nadie más los usa (ni el hub 3D ni el laboratorio).

**Corrección del acelerador (2026-12-02, revisión del usuario):** «debe estar ligeramente elevado del suelo, ahora la textura se integra mal
con el suelo y hace parpadeos según la posición de la cámara».
- **Causa:** era un plano sin grosor. En el laboratorio quedaba a la misma altura que el disco de césped (los dos a 5 mm) y se peleaban por la
  profundidad. El «antes» tenía el mismo problema allí (marco a 4 mm, bajo el disco).
- **Ahora es una placa:** cara de arriba a 8 mm del green (`BOOST_TOP`) y bisel en los cuatro cantos, que sale 1 cm por fuera
  (`BOOST_BEVEL`) y se entierra 6 mm (`BOOST_SINK`). Sin rendija por debajo. El bisel lleva el canto del marco, más oscuro. Las esquinas del
  marco pasan de redondeadas a rectas, para que la cara de arriba y el bisel cierren.
- **Coste:** 2 → 10 triángulos; sigue siendo 1 llamada y 0 tiradas. `BOOST_LIFT` pasa a 0: el grosor ya lo lleva la placa.
- **La bola** se dibuja a ras del green (la física es plana), así que al cruzar se hunde 8 mm en la placa (radio de la bola: 13 cm).
- **Laboratorio:** el «antes» y el «después» van sobre el disco de césped (`LAB_PAD_Y`), como en el juego sobre el green.
- **Test:** altura de la cara de arriba entre 5 mm y 1 cm, pie enterrado, normales hacia fuera en el bisel y la huella física. Con la placa a
  ras (`BOOST_TOP = 0`) falla; restaurada, 11 de 11.

**Segunda vuelta del acelerador y de los búnkeres (2026-12-02, revisión del usuario):**
- **Acelerador.** Petición: «cambia el diseño para neon y neonPink (deben ir más con el diseño de cada tema), también para meadowDay,
  rediséñalo por completo y adécualo más al juego; beachNight y Glacier déjalo tal cual». `glacier` no tiene acelerador: se entiende el de hielo
  (`snow`, Turbo). `snow`, `beachNight` y `cyber2078` no cambian: un test compara su ficha, sus sombreadores, sus uniformes y la placa con
  una huella tomada antes del cambio.
  - `neon` (`ascii`): matriz de LED de 6 cm, como los caracteres de sus muros. Flechas de celdas cian con estela y la cabeza blanca, guiones
    rosas en los bordes y marco de metal oscuro con una línea cian. Bajo: celdas llenas; Medio: separación entre LED; Alto: alguna celda que
    parpadea.
  - `neonPink` (`sign`): rótulo de tubos de neón. Flechas huecas de tubo rosa con núcleo blanco y halo, y borde de tubo menta. En Medio y Alto,
    pistas de circuito violetas con un pulso.
  - `meadowDay` (`fair`): pista de feria como su looping. Fondo azul, líneas blancas de carril, flechas blancas con borde rojo y bordillo a
    franjas rojas y blancas.
  - Coste igual: 10 triángulos, 1 llamada y 0 tiradas en las tres calidades. 5 tipos por 3 calidades dan 15 programas; en cada hoyo, uno.
- **Búnkeres.** Petición: «aspecto de arena o barro según el tema; como máximo, alguna roca pequeña, conchas (beach), hojas (autumn o jungle) y
  glitch o distorsión (neón)».
  - Granulado fino, lomo suave y borde que se deshace en granos, como el del juego. Sin destellos ni mica: nada depende del ángulo de vista.
  - Arena dorada en `meadow` y `meadowDay`, cálida en `sunset`, roja en `canyon` y fría en `snow` (Turbo vuelve a arena, como en el juego).
    Nieve polvo en `glacier`, como hoy. Barro oscuro y húmedo con hojas verdes en `jungle`, tierra con hojas en `autumn`, arena clara con
    conchas en `beach` y arena en penumbra con conchas en `beachNight`. `night` y `gardenNight`: arena en penumbra con piedrecitas.
  - `neon`, `neonPink` y `cyber2078`: arena oscura con glitch. Bandas desplazadas, colores separados y algún bloque que salta, a saltos de
    1,4 por segundo. `makeBunker` devuelve `{ mesh, update(t) }`: al integrar hay que llamar a `update`.
  - Triángulos iguales que en la primera vuelta. Un solo programa (`bunker-v3`). La tabla `BUNKER_DECO_THEMES` fija qué tema puede llevar
    cada adorno, y el test lo comprueba.
- **Tests:** `aceleradores` y `theme-decor`, 22 de 22; `bunkeres`, 12 de 12. Mutaciones comprobadas: una cifra del hielo cambiada (falla el
  test de «sin cambios»), `night` con glitch y `beachNight` sin conchas (fallan las reglas de adornos). Al restaurar, en verde.

**Choque por detrás de la rampa (2026-12-02, petición del usuario: «si chocas con el lado contrario a la subida sea un choque normal»).**
**Cambia la física del juego** (`physics.js`); el usuario lo pidió expresamente.
- **Antes:** la rampa era solo una zona de altura. Los lados ya tenían paredes (`ramp()` en `courses.js`), pero la cara de atrás (el labio,
  32 cm) no chocaba: la bola entraba en el rectángulo por el lado alto, la pendiente la empujaba hacia abajo y se veía atravesando la rampa.
- **Ahora** (`rampBack`): la bola cuyo centro venía de detrás del labio, dentro del ancho de la rampa, rebota en él como en una pared
  (`bounce`, la misma restitución) y se queda a `BALL_R` del labio, que es donde se ve la cara de atrás. En el aire, solo si va más baja
  que la rampa (`y < h`); por encima la salta. Las esquinas las cubren los extremos de las paredes laterales.
- **No es un muro de `courses.js`:** un muro normal también para la bola en el aire por debajo de 36 cm (`WALL_TOP`), y la bola sale del
  labio a 32 cm, así que pararía cada salto. Además se dibujaría como muro. `courses.js` no cambia.
- **Sin cambios:** subir por el pie, el frenado de la cuña y el salto (`rampLaunch` va antes y no pasa por `rampBack`).
- **Test** `tests/rampa-choque.test.js` (6): las 9 rampas aisladas, por detrás, a 0,6–14 m/s, en cuatro carriles y en diagonal (también
  por las esquinas); el salto y la vuelta rodando por el pie; en el aire, alta pasa y baja rebota; y los 9 hoyos reales. Sin el choque
  fallan 3; restaurado, pasan los 6. `tests/courses.test.js` sigue en verde.
- **Copia del servidor sincronizada (2026-12-02, petición del usuario: «aplica los cambios a las physics de supabase»):** `pnpm run
  sync:functions` copia física, replay, hoyos y antibots a `supabase/functions/submit-hole/`. Solo cambia `physics.js` (`rampBack`): los
  otros tres ya eran iguales. El test «la función del servidor usa la misma física que el juego» pasa: `pnpm test` 2127 de 2127, sin fallos.
  **Desplegada** (`submit-hole`, 2026-12-02, la desplegó el usuario): el servidor en producción usa esta física.
- **CI en rojo tras subir `295e77e` (2026-12-02):** además del test del servidor, fallaba «snow, beachNight y cyber2078 no cambian» de
  `tests/aceleradores.test.js`. Su huella era un SHA-256 de números en coma flotante (la conversión de color de three, con `Math.pow`), y
  daba otro hash con Node 22 (CI) que con Node 26 (local). Lo confirmó el usuario ejecutando el test con Node 22. Ahora los números se redondean
  a 1e-6 antes del hash y las huellas se han regenerado cuando la de sin redondear aún coincidía (el dibujo de los tres temas es el mismo). Con
  una cifra del dibujo del hielo cambiada, sigue fallando.

**Lista de revisión en el laboratorio** (`/assets-lab.html`):
1. «Pista · rampa» (`caldera`, `volcano`, `jungle` y `glacier`):
   - si se ve hacia dónde sube y dónde está el labio (en Bajo, solo flechas y colores);
   - si las vetas de lava cansan;
   - si se leen los tablones de la selva;
   - nieve sobre césped blanco en el glaciar;
   - la sombra bajo la losa.
2. «Pista · acelerador» (`snow`, `beachNight`, `meadowDay`, `neonPink`, `neon` y `cyber2078`):
   - que ya no parpadee al mover la cámara, y que el bisel se vea como el canto de una placa;
   - `neon`: si las flechas de LED se leen a 5–8 m y si en Bajo no queda un borrón;
   - `neonPink`: si el halo de los tubos es excesivo con resplandor y si el borde menta compite con las flechas;
   - `meadowDay`: si encaja con el looping de feria y si el bordillo hace escalones en las esquinas;
   - si se lee «impulso hacia allí»;
   - que las flechas sean iguales en las tres calidades;
   - el marco de nieve sobre blanco;
   - las flores de `meadowDay` a distancia;
   - el brillo en neón;
   - el pulso de `cyber2078` frente al «antes».
3. «Pista · huecos» (`volcano` y `glacier`):
   - resplandor del fondo;
   - que no haya rendija entre el césped y la pared;
   - el canto roto del remate;
   - carámbanos y vetas bien pegados;
   - los estratos en Bajo (4 filas).
4. «Pista · búnker» (15 temas):
   - el borde se deshace en granos sin escalones de malla (sobre todo en Bajo);
   - si se lee como arena o barro (el barro de `jungle` y la arena fría de Turbo);
   - tamaño y cantidad de piedrecitas, conchas y hojas;
   - que el glitch de neón y `cyber2078` sea sutil (se baja con `glitch.amount`, 0,6, o `speed`, 1,4);
   - las esquinas, con algo menos de granos sueltos;
   - que el granulado no haga ruido de píxeles a media distancia.
5. Rampa en el juego (cambio de física): tirar contra la parte de atrás de una rampa debe rebotar como en una pared.

**Verificación de la segunda vuelta (2026-12-02, sin commit, sobre `32cc674`):** `pnpm test` 2124 de 2125 (solo falla la copia del servidor, aceptada). `vite build` correcto. `pnpm audit --prod` sin vulnerabilidades. CRLF comprobado. Fuera de lo pedido no cambia: `courses.js`, `course.js` y `supabase/` están intactos; `physics.js` solo suma `rampBack`.

**Verificación (2026-12-02, sin commit, sobre `32cc674`):** `pnpm test` 2112 de 2113 (solo falla la copia del servidor, aceptada). `vite build` a
carpeta temporal: correcto. `pnpm audit --prod`: sin vulnerabilidades conocidas. Ficheros en CRLF. `deno check`: HERRAMIENTA-AUSENTE. Sin probar:
GLSL compilado en GPU real, aspecto, coste por píxel, Nothing Phone 2a y gráficos integrados. La medida inicial por hoyo (`measure-render.mjs
--json`) está guardada en el scratchpad de la sesión para comparar al integrar.

### Decisiones del usuario (2026-12-01)
- **Revisión en el juego, tras integrar el tercer bloque:** «Me gustan los cambios, se ha integrado bien y las fisicas de los rebotes y tal son
  buenas». Sin correcciones. No dice en qué equipo ni con qué calidad lo ha probado: sigue pendiente en los dispositivos de referencia.
- **Final del día:** «Acepto todos los cambios, integra en el juego»: visto bueno a los obstáculos (segunda versión) y a los bordes del hoyo. Pide
  además el prompt para seguir en otra sesión (`prompt-continuar-decorado.md`).
- **Revisión de los obstáculos:** el aspa tenía huecos. Selva: de madera o con mallas de cuerda. Playa: setas como flotadores y una barca como
  bloque; su aspa le gusta. Nieve y glaciar: iglús, bloque de hielo y aspas como estalagmitas o estalactitas. El resto le gusta, con libertad para
  hacerlo más original, épico y llamativo. Los bordes del hoyo no cambiaron en esa revisión.
- **Noche, después:** visto bueno al volcán de fondo, la nieve y el halo («dalo por bueno y aceptado»). Seguir con el rediseño y añadir lo que rodea
  al hoyo, según el tema.
- **Noche:** fuera `neonGreen` (demasiado agresivo para la vista); Tubos Neón vuelve a `neonPink`. El resto del Paso T y las antorchas, bien: commit
  `6cf76b9`. Aprueba el orden de los siguientes rediseños y añade el halo del hoyo; luna y cielo, no; lava y portales, con F2.
- **Tarde:** traer `origin/main`; antorchas en La Herradura y El Templo de la Selva; hacer ya el Paso T (adelanta la decisión de dejarlo para el
  final). **F2, el Paso F y publicar, más adelante.**
- **Antorchas:** quitar las que salen del agua (son todas las que había) y rediseñarlas en el laboratorio. Después dio el visto bueno al
  diseño nuevo («Me gusta») y a todas las correcciones («está bien corregido todo»). No ha pedido llevarlas al juego.
- **Visto bueno a los cinco elementos** («Apruebo los cinco»). El cambio de las nubes a 12 mallas es posterior y no altera su diseño.
- Separar los elementos por tema, con libertad para hacerlo, y empezar el rediseño.
- «Quita los farolillos de la guirnalda»: aplicado primero en el laboratorio y, tras su revisión, también en el juego.
- **Revisión en el juego:** humo del lago solo sobre lava; girar los farolillos mal orientados; sin farolillos donde hay
  guirnalda ni en La Herradura; las nubes no se veían. Neón y la nieve de El Glaciar, bien. Al punto 5 respondió «Si»: se
  entiende que en Bajo se notaba que había menos estrellas y motas, y por eso se suben.
- Recuperar `makeLushTree` si era necesario. Lo es.

### Evidencia y pendientes
**Verificación antes del commit (2026-12-01; sobre `a16c3ba` + la fusión con `30e8b00`, con cambios sin commit):**
- **Tests:** `pnpm test`, 1.569 de 1.570. Falla la sincronía de `courses.js` con el servidor, ya conocida y aceptada en el encargo
  (`courses.js` y `supabase/` no cambian). Por ese fallo la verificación no es un PASS completo.
- **Build:** `vite build` a una carpeta temporal, correcto.
- **Seguridad:** `pnpm audit --prod` sin vulnerabilidades conocidas, y sin cambios de dependencias. Una búsqueda de HTML insertado, código
  dinámico, red, almacenamiento y procesos en 15 ficheros de código, nuevos o cambiados, no encuentra nada. Se probó con un caso
  malo y otro limpio; solo reconoce esos nombres, no sustituye a una auditoría.
- **Trazabilidad:** cada cambio responde al encargo o a una decisión del usuario de esta sección. Excepción: la limpieza previa de
  `environment.js` (árboles de respaldo, plano de lava antiguo y humo del cráter), sin commit y de origen desconocido. Ya estaba en la
  carpeta al empezar y va en el mismo fichero; todas las pruebas se han hecho con ella.
- **No ejecutado:** `deno check` (HERRAMIENTA-AUSENTE: Deno no está instalado; las funciones de Supabase no cambian). Lint y cobertura
  (NO-APLICA: el proyecto no los tiene configurados).
- **Vuelta atrás:** `git revert` del commit del decorado. No hay migraciones ni cambios en el servidor.
- El medidor por hoyo (`scripts/measure-render.mjs`) y su línea base son de F2 y no entran en este commit.

- La fusión con `main` (`30e8b00`) se cierra con su propio commit, justo antes del commit del decorado (el usuario pidió commitear).
  `30e8b00` es el `main` local, que va muy por detrás de `origin/main`: antes de publicar hay que traer lo nuevo.
- Sin comprobar: los sombreadores en una GPU real, el aspecto, el rendimiento en el Nothing Phone 2a y en gráficos integrados.
- **Antorchas y Paso T, verificación antes del commit (2026-12-01, sobre `70eb093` con cambios, la fusión con `origin/main` `54ce9c4`):** `pnpm test` 2018 de 2019 (solo falla la sincronía con el servidor) y `vite build` correcto. Antes de cerrar la fusión: 2.015 de 2.016 (el mismo fallo), `vite build` correcto y
  `pnpm audit --prod` sin vulnerabilidades conocidas. `deno check`: no ejecutado (HERRAMIENTA-AUSENTE).
- **Integración del tercer bloque (2026-12-01, sin commit, sobre `6cf76b9`):** `pnpm test` 2049 de 2050 (solo falla la sincronía con el
  servidor) y `vite build` correcto. Sin cambios en `physics.js`, `courses.js`, `GolfGame.js`, `supabase/` ni en las luces. El usuario lo ha
  revisado después en el juego y le parece bien. Sin probar en el Nothing Phone 2a ni en gráficos integrados.
- **Segunda versión de los obstáculos (2026-12-01, sin commit, sobre `6cf76b9`):** `pnpm test` 2040 de 2041 (solo falla la sincronía con el
  servidor) y `vite build` correcto. Sin probar en una GPU real.
- **Integración del segundo bloque y primera versión del tercero (2026-12-01, sin commit, sobre `6cf76b9`):** `pnpm test` 2038 de 2039 (solo falla la sincronía con el servidor) y
  `vite build` correcto. Sin probar en una GPU real.
- **Segundo bloque, antes de integrarlo (2026-12-01, sobre `6cf76b9`):** `pnpm test` 2027 de 2028 (solo falla la sincronía con el servidor) y `vite build` correcto. El aspecto y los
  sombreadores no se han probado en una GPU real.
- El usuario ha revisado en el juego las antorchas y los hoyos del Paso T: todo bien salvo el verde de Tubos Neón, que se quitó. Falta medir El Abismo en los dispositivos de referencia.
- **Montañas lejanas, en laboratorio (2026-12-01, sin commit, sobre `6cf76b9`):** `pnpm exec node --test tests/montanas.test.js` 8 de 8. `pnpm test` completo (antes del rediseño final) 2057 de 2058; solo falla la copia del servidor, ya aceptada. `vite build` a carpeta temporal: correcto. `deno check`: HERRAMIENTA-AUSENTE. Sin probar en GPU real, aspecto real, cámara real de panorámico ni Nothing Phone 2a. Avisos `Object3D.add` (`wallCorners.js:327`, 65 en 18 hoyos): inocuos, arreglo aplicado en la integración.
- **Montañas lejanas, integradas en el juego (2026-12-01, sin commit, sobre `6cf76b9`):** `pnpm test` 2057 de 2058 (solo falla la copia del servidor, aceptada). `vite build` a carpeta temporal: correcto (solo avisos de chunk ya existentes). Tests de decorado (`montanas`, `theme-decor`, `decor-env`): 27 de 27. Sin probar en GPU real, cámara real ni Nothing Phone 2a.

## Reglas que se respetan
- Solo la física decide el juego: el decorado nunca cambia colisiones ni la simulación.
- Todo con `rng` con semilla: el mismo hoyo sale siempre igual.
- pnpm siempre (nunca npm/npx).
- Trabajo en la rama `la-chaqueta-bionica`; no se hace push a `main` ni a la rama del otro.

## Evidence
Evidencias de los pasos aprobados (2026-11-30) borradas: el estado vive en la checklist y en «ESTADO ACTUAL». Lo más reciente está en «Evidencia y pendientes», dentro de «Decorado nocturno».

## Next step
Detalles de pista (paso 6): rampas, aceleradores, huecos y búnkeres integrados en el juego con visto bueno (ver «Detalles de pista: rampas,
aceleradores, huecos y búnkeres»). El choque por detrás de la rampa ya está en
`physics.js`. Copia del servidor sincronizada (2126 → 2127 tests). Falta: desplegar la función `submit-hole` en Supabase, probar en GPU real y en los dispositivos de
referencia, y después los tubos y el tobogán (paso 6) y los elementos propios de cada tema (paso 7). Los tubos y el
tobogán, después. Molinos y loopings ya están en el juego (`32cc674`), como los obstáculos, los bordes y las montañas lejanas.
- Sin comprobar en GPU real: sombreadores, aspecto, cámara real y Nothing Phone 2a (también gráficos integrados).
