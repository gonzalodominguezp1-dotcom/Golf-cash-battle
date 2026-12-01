# Prompt para Opus 5.5 — Decorado nocturno y nubes (rediseño)

Pegar en una sesión nueva de Claude Code. Modelo: Opus 5.5, esfuerzo `medium`.

Trabaja en esta misma worktree: `C:\Users\DEV\Desktop\golfito\.claude\worktrees\paso-v2-volcan-1c55c5`, rama `claude/paso-v2-volcan-1c55c5`. Es la rama donde ya corre el servidor de desarrollo (`vite`, puerto 5173, que sirve `/assets-lab.html`), así que los cambios se ven sin arrancar otro servidor.

Antes de editar: la rama tiene una fusión con `main` pendiente de cerrar (`git status` lo muestra). Pregunta al usuario si la cierra con commit o si la aborta antes de tocar nada. No empieces con la fusión abierta.

---

Vas a rediseñar estos elementos del decorado, que todavía son los de siempre: farolillos, la guirnalda de farolillos, las estrellas, las luciérnagas, las brasas flotantes y las nubes que no se han rediseñado. Incluye las estrellas, las luciérnagas y las brasas de los temas de neón y de volcán, porque el usuario lo ha pedido expresamente. Lo que ya está aprobado y en el juego (ceniza, erupción, lago, caldera, V2, neón N2–N7 salvo lo que se indica aquí, árboles, rocas, agua, muros) no se toca.

Lee antes `02-DOCS/wiki/ftd/assets-entorno-1a1.md` (secciones «ESTADO ACTUAL», «Reglas que se respetan» y la checklist) y el laboratorio (`src/lab/assets/examples.js`, `src/lab/assetsLab.js`), para ver cómo se registran y se miden las entradas.

## Objetivo

Cada elemento tiene que pasar por el mismo método que V1–V4: módulo nuevo en `src/game/render/assets/`, entrada en el laboratorio con «antes» (lo de hoy) y «después» (lo nuevo), presupuesto por calidad medido, tests, y sustitución en el juego solo cuando el usuario apruebe en el laboratorio. El juego no cambia hasta el visto bueno.

Calidades: Bajo (Nothing Phone 2a) y Medio (portátil con gráficos integrados de hace unas cuatro generaciones) tienen que ir fluidas. Alto es lo que se ve en un equipo potente.

## Qué hay hoy (verifica en el código)

- **Farolillos** (`makeLantern`, `src/game/render/environment.js` ~1124; `perimeterSpots` ~1102; `makeTorch` ~1152 solo en `beachNight`). Los usan los temas `sunset`, `night`, `gardenNight` y `beachNight` (`theme.lanterns`). Cada farolillo lleva una `PointLight` (~1147 y ~1172). Las luces de farolillo son de la fase de luces (F2): no las quites en esta fase; si el farolillo nuevo necesita brillo, usa emisivo o sprite, y deja la luz tal como está.
- **Guirnalda** (`festoon`, ~1177). Solo `gardenNight` (`theme.festoon`).
- **Estrellas** (`theme.stars`, ~548-564): `THREE.Points` con `PointsMaterial`, parpadeo en `animated`. Temas `night`, `neon`, `neonPink`, `gardenNight`, `beachNight`. Las de `neon` y `neonPink` también se rediseñan (decisión del usuario), manteniendo su paleta de neón.
- **Luciérnagas** (`theme.floaters`, ~563-575, `fl`). Temas `night`, `gardenNight`, `beachNight`, `autumn`, `neon` y `neonPink`. Las de neón también se rediseñan (decisión del usuario).
- **Brasas flotantes** (`theme.floaters` en `volcano` y `caldera`): son las motas de la lava del volcán. También se rediseñan. Ojo con la erupción nueva (`eruption.js`, que ya tiene sus propias brasas): no las dupliques ni las confundas; el lote de brasas flotantes son las del decorado, no las de la erupción.
- **Nubes**: `theme.clouds` (~506-546), con dos caminos: el de la familia lush (`makeLushCloud`, `lowClouds`, temas `meadowDay`, `jungle`, `glacier`) y el cubo viejo de nubes para el resto (`sunset`, `beach`, `snow`, `canyon`, `autumn`, `night`, `volcano`, `caldera`, `gardenNight`, `beachNight`). **Rediseña solo el camino viejo**; el lush es otra familia y no entra aquí.

## Criterios de éxito

1. Un módulo por elemento: `farolillos.js` (farolillo y guirnalda), `estrellas.js`, `luciernagas.js`, `nubesNoche.js` o el nombre que encaje. Sin cambios en la física, ni en `WALL_HALF`, `wallSegmentsOf`, `WALL_H` ni `wallBlocksBall`.
2. Presupuesto por calidad medido con semillas (30 semillas, `1 + i * 7919`): triángulos, puntos, sprites y llamadas de dibujo. Los números de hoy también, con el mismo script. Por debajo de lo que hay hoy en Bajo y Medio; Alto igual o menor.
3. Una tirada del rng del hoyo por elemento, en todas las calidades. Si el elemento va en un bloque que ya gasta tiradas, el número de tiradas no cambia el resto del hoyo (ver cómo lo hace V1 con la erupción: al final de `buildEnvironment`).
4. Tests en `tests/` al estilo de `tests/volcanic-lake.test.js`: presupuesto, llamadas, determinismo, rng, sin NaN, y que la forma no depende de la calidad.
5. Entrada en el laboratorio por elemento, con «antes» (copia de lo de hoy, en un fichero `*Patch.js` como `lavaPatch.js`) y «después». Solo los temas que lo usan.
6. Sustitución en `environment.js` solo tras el visto bueno del usuario, y entonces se quita el código viejo que quede sin uso.
7. `pnpm test` en verde, salvo el fallo ya conocido de sincronía de `courses.js` con la copia del servidor. Ese no se arregla aquí.

## Método

1. Mide el punto de partida (script de node, misma semilla, cada calidad, cada tema que lo usa).
2. Propón un diseño por elemento con su presupuesto y sus riesgos, en un resumen corto. **Espera el visto bueno del usuario antes de programar.** Ese es el primer checkpoint.
3. Un elemento a la vez: módulo, test, entrada en el laboratorio, medición. No empieces el siguiente hasta que el anterior esté medido.
4. Tú no abres el navegador ni haces capturas: el usuario revisa el laboratorio. Déjale la lista de qué revisar.
5. Para la parte de diseño visual, si hay un subagente de diseño, úsalo para proponer el aspecto; el código lo escribes tú o un subagente de implementación.

## Qué NO se toca

- Neón aprobado: las nubes y naves ASCII del cielo neón (`asciiNeon.js`), la ciudad, el suelo, el agua y los muros de neón. Las estrellas y luciérnagas de neón sí entran (ver arriba).
- Luces de farolillos, lava y caldera (`course.js` ~867/946/1032, `environment.js` ~1147/1172/1320/1398): fase F2.
- Lush (`makeLushCloud`, `lushMountains`, `makeLushTree`) y el hub 3D (`hubScene.js`): otras tareas.
- `courses.js`, la copia del servidor de funciones y Supabase.
- No hagas commit ni push sin pedirlo. No toques `main` ni `la-chaqueta-bionica`.
- Usa `pnpm`, nunca `npm` ni `npx`.

## Dónde preguntar (no decidas tú)

- Quitar o cambiar luces de farolillo.
- Si las brasas flotantes del volcán y la erupción se ven duplicadas tras el rediseño.
- Si un presupuesto baja tanto que se nota.
- Si el cambio de estrellas de neón altera la paleta aprobada.

Pregunta una cosa cada vez, con tu recomendación primero.

## Continuidad

Si quedan puntos abiertos que no bloquean, sigue con ellos. Si un subagente o un proceso está en marcha, no des la tarea por terminada hasta recoger su salida.

## Entrega

1. Propuesta de diseño por elemento (antes del código), con presupuesto y riesgos. Después del visto bueno, el resto.
2. Ficheros tocados, una línea por fichero.
3. Tabla antes y después por calidad y por tema: triángulos, puntos, sprites, llamadas y tiradas del rng, con la semilla.
4. Resultado de `pnpm test` (cuántos pasan y cuántos fallan).
5. Qué revisar en el laboratorio: tema, entrada, Bajo, Medio y Alto.
6. Qué no has podido comprobar (GPU real, móvil, iGPU).
7. Anotación en la doc, sección «Decorado nocturno»: qué se hizo, medidas y decisiones del usuario con fecha.
