---
author: compañero (rama la-chaqueta-bionica)
branch: la-chaqueta-bionica
status: en curso
updated: 2026-11-30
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
- [ ] Paso T — un tema distinto por mapa: sin empezar.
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

### Paso T — Un tema distinto por mapa (2026-11-24, sin empezar)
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

## Reglas que se respetan
- Solo la física decide el juego: el decorado nunca cambia colisiones ni la simulación.
- Todo con `rng` con semilla: el mismo hoyo sale siempre igual.
- pnpm siempre (nunca npm/npx).
- Trabajo en la rama `la-chaqueta-bionica`; no se hace push a `main` ni a la rama del otro.

## Evidence
Evidencias de los pasos aprobados (2026-11-30) borradas: el estado vive en la checklist y en «ESTADO ACTUAL». Pendiente de evidencia: ceniza y erupción (V1).

## Next step
Ver «ESTADO ACTUAL (2026-11-30)»: visto bueno de ceniza y erupción (V1).
