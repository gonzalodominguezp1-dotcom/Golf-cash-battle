# Prompt para Opus 5.5 — Fase F2: luces, shaders y optimización

Pegar en una sesión nueva de Claude Code, abierta en la worktree `C:\Users\DEV\Desktop\golfito\.claude\worktrees\paso-v2-volcan-1c55c5` (rama `claude/paso-v2-volcan-1c55c5`). Modelo: Opus 5.5, esfuerzo `medium` (es el valor por defecto de Opus 5.5; probar `high` solo si hace falta).

---

Vas a hacer la fase F2 de Golf Cash Battle: luces, shaders y optimización del decorado. Es una fase que el usuario aplazó el 2026-11-24 y ahora quiere hacer. Trabajas solo en esta worktree y rama. Lee primero `02-DOCS/wiki/ftd/assets-entorno-1a1.md` (secciones «ESTADO ACTUAL», «Paso V», «Luces (F2)» y «Reglas que se respetan») antes de tocar nada.

## Objetivo

Reducir el coste de luces y shaders del juego sin cambiar cómo se ve, y dejar medido el coste por calidad. Los dispositivos de referencia son un Nothing Phone 2a (calidad Bajo) y un portátil con gráficos integrados de hace unas cuatro generaciones (calidad Medio). Esos dos deben ir fluidos.

## Qué hay ahora (medido por lectura del código, verifícalo)

Fuentes de luz en el juego:
- `src/game/render/environment.js`: luz de ambiente y sol (`HemisphereLight`, `DirectionalLight`, línea ~134-135), luces de borde de muros (`DirectionalLight`, ~152), `PointLight` de los faroles (~1147, ~1172), de la caldera (`under`, ~1320) y del volcán de fondo (~1398).
- `src/game/render/course.js`: tres `PointLight` de la lava de pista (~867 boca de la cueva, ~946 canales de lava, ~1032 cráter).
- `src/game/render/attractions.js`: `PointLight` de atracciones (377, 596, 693, 734).
- `src/game/render/portal.js` (184) y `src/game/render/skins/skinFx.js` (343).
- `src/game/render/coursePreview.js`: luces de la vista previa del hoyo (no es juego en partida; decide tú si entra).

Shaders propios con coste por píxel: `src/game/render/lava.js`, `src/game/render/assets/water.js` (`waterShaderSource`), `src/game/render/assets/volcanicLake.js` (lago V3, fragment con fbm de 4 octavas), `src/game/render/assets/eruption.js` (ceniza y brasas con textura de ruido), `src/game/render/assets/asciiNeon.js` (cielo neón), `src/game/render/assets/neonWater.js`.

Lo aprobado y ya integrado no se rediseña en esta fase: solo se optimiza o se mueve su luz. Los assets nuevos (V1–V4, agua, neón) no cambian de forma.

## Lo que NO se toca

- Física y colisiones: `src/game/physics.js`, `WALL_HALF`, `wallSegmentsOf`, `WALL_H`, `wallBlocksBall`.
- Cualquier fichero de `src/game/courses.js` y de la copia del servidor (Supabase). No toques `submit-hole`, migraciones ni la copia de funciones.
- `src/main.js` y el arranque: no cambies su lógica.
- No hagas push ni commit sin pedirlo. No toques `main` ni `la-chaqueta-bionica`.
- No uses `npm` ni `npx`: solo `pnpm`.

## Criterios de éxito

1. Coste medido antes y después, por calidad, en la misma semilla y el mismo hoyo: número de luces con sombra, número de luces sin sombra, número de programas de sombreador, llamadas de dibujo y triángulos. Medido con un script de node o con `renderer.info` donde se pueda; si no se puede medir en node, dilo.
2. Ninguna luz desaparece sin sustituto visual acordado: si quitas una luz, justifica qué la sustituye (emisivo, color de vértice, sprite) y deja constancia en la doc.
3. Presupuesto de luces por calidad, con un test que lo fije (Bajo y Medio con menos luces que hoy; Alto igual o menos).
4. `pnpm test` en verde, salvo el fallo ya conocido de sincronía del servidor (`courses.js` vs. la copia de `sync:functions`), que no se arregla aquí.
5. Sin cambios visibles de color o de forma en los temas aprobados, salvo lo que se acuerde con el usuario. Pon en la entrega la lista de cambios visibles que haya.

## Método

1. Mide el punto de partida. Escribe un script de node que cuente luces, programas y llamadas por hoyo y por calidad. Guárdalo en `scripts/` o en `tests/` según encaje.
2. Propón un plan por bloques (luces del hoyo, luces de la caldera, shaders de agua y lava, optimización de sombras) y espera a que el usuario apruebe el orden antes de editar. Esto es un checkpoint.
3. Cada bloque: cambio mínimo, test, medición antes y después, y una línea en la doc. Un bloque no empieza hasta que el anterior esté medido.
4. Lo que tenga aspecto visible se deja en el laboratorio (`/assets-lab.html`) o en una nota para el usuario. No abras el navegador ni hagas capturas: el usuario revisa.

## Dónde preguntar (no decidas tú)

- Si quitar una luz cambia el aspecto de un tema aprobado.
- Si hay que bajar la calidad por debajo de lo que tiene hoy el modo Alto.
- Si el coste sale de un fichero fuera de esta lista.

Pregunta una cosa cada vez, con tu recomendación primero.

## Continuidad

Si quedan puntos abiertos que no bloquean, sigue con ellos sin pedir permiso. Si un subagente o un proceso está en marcha, no des la tarea por terminada hasta recoger su salida.

## Entrega

1. Lista de ficheros tocados, con una línea por fichero.
2. Tabla antes y después por calidad (Bajo, Medio, Alto): luces con sombra, luces sin sombra, programas de sombreador, llamadas y triángulos, con la semilla usada.
3. Resultado de `pnpm test`, con el número de tests que pasan y los que fallan. Si algo no se ha ejecutado, dilo.
4. Qué revisar en el laboratorio y en el juego, y qué cambios visibles hay.
5. Qué no has podido comprobar (GPU real, móvil, iGPU).
6. Anotación en `02-DOCS/wiki/ftd/assets-entorno-1a1.md`, sección F2: qué se hizo, medidas y decisiones del usuario con fecha.
