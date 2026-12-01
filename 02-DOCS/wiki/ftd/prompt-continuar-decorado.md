# Prompt — Continuar el rediseño del decorado (montañas lejanas)

Pegar en una sesión nueva de Claude Code. Modelo: Opus 5.5, esfuerzo `medium`. Escrito el 2026-12-01.
Documento del trabajo: [assets-entorno-1a1.md](assets-entorno-1a1.md).

---

Vas a continuar el rediseño del decorado de Golf Cash Battle (three.js y Vite), elemento por elemento. Carril: **FTD**. Háblame en español,
con frases cortas y registro técnico. La siguiente tarea son las **montañas lejanas**. Entrégalas en el laboratorio, no en el juego.

## 1. Dónde trabajas
- Worktree: `C:\Users\DEV\Desktop\golfito\.claude\worktrees\paso-v2-volcan-1c55c5`, rama `claude/paso-v2-volcan-1c55c5`.
  Empieza cada comando con `cd` a esa carpeta y comprueba la rama: el directorio de trabajo puede cambiar entre turnos. No toques la carpeta principal
  (`C:\Users\DEV\Desktop\golfito`, `main`): tiene cambios ajenos, incluida su propia copia de `assets-entorno-1a1.md`.
- Último commit al escribir esto: `6cf76b9` (antorchas y Paso T). La rama iba 25 commits por delante y 0 por detrás de `origin/main`,
  sin push y sin fusión abierta. Haz `git fetch origin` y vuelve a comprobarlo. Si faltan commits de `origin/main`, dímelo; no los fusiones por tu cuenta.
- El segundo bloque (volcán de fondo, nieve y halo del hoyo) y el tercero (obstáculos y bordes del hoyo) están **en el juego**. Al escribir esto
  estaban **sin commit**. Mira `git status` y `git log`: si siguen sin commit, son trabajo aprobado. No los descartes ni los reviertas.
  - Modificados: `02-DOCS/wiki/ftd/assets-entorno-1a1.md`, `02-DOCS/wiki/harness/decisions.md`, `02-DOCS/wiki/index.md`,
    `src/game/render/assets/motas.js`, `src/game/render/course.js`, `src/game/render/environment.js`, `src/game/themeDecor.js`,
    `src/lab/assets/decorExamples.js`, `src/lab/assets/decorPatch.js` y `tests/decor-env.test.js`.
  - Nuevos: `src/game/render/assets/{bordeHoyo,haloHoyo,obstaculos,volcanFondo}.js`,
    `tests/{obstaculos-borde,obstaculos-juego,volcan-nieve-halo}.test.js`, este prompt y `02-DOCS/raw/worklog/2026-12-01-obstaculos-borde-hoyo.md`.
- **Nunca entran en los commits:** `.claude/skills/`, y `scripts/measure-render.mjs` y `02-DOCS/raw/f2-luces/`, que son de F2. El medidor sí puedes usarlo.
- Antes de editar, mira si hay otra sesión trabajando en esta worktree. No cierres procesos ni toques el trabajo de otras sesiones.

## 2. Qué leer primero
1. `CLAUDE.md`.
2. `02-DOCS/wiki/ftd/assets-entorno-1a1.md`: la checklist y, en «Decorado nocturno», «Orden de los siguientes rediseños», «Segundo bloque», «Tercer
   bloque», «Decisiones del usuario (2026-12-01)» y «Evidencia y pendientes». Las secciones antiguas de ese documento son historial: si se contradicen, vale
   lo más reciente.
3. Código: `src/game/themeDecor.js`, `src/game/render/assets/decorKit.js`, `src/game/render/environment.js` y
   `src/lab/assets/{decorExamples,decorPatch}.js`. Como modelo reciente: `volcanFondo.js` y `tests/volcan-nieve-halo.test.js`.

## 3. Estado y orden aprobado
1. Volcán de fondo: en el juego.
2. Nieve: en el juego.
3. Obstáculos: aprobados y en el juego.
4. **Montañas lejanas y fondos para otros temas: lo siguiente.**
5. Molinos y loopings (`attractions.js`).
6. Detalles de pista: rampas, aceleradores, huecos, búnkeres y tubos.
7. Elementos propios de cada tema (nuevos): ruinas, barcas, carámbanos, carretas, calabazas…

También están aprobados y en el juego el halo del hoyo, el borde del hoyo por tema, las antorchas y el Paso T. Ya he revisado
la integración en el juego, incluidos los rebotes, y la he dado por buena sin correcciones. No la rediseñes ni la reabras sin que te lo pida.

**No empieces nada de esto sin que te lo pida:**
- Luna y cielo: «NO de momento».
- Lava de los canales y portales: con F2.
- F2 (luces y sombreadores), Paso F (cierre y miniaturas de `public/courses`) y publicar: más adelante.
- `neonGreen`: rechazado, demasiado agresivo para la vista. No propongas ese verde. Tubos Neón y Doble Looping comparten `neonPink`:
  es la única pareja permitida; los demás hoyos tienen temas distintos.

## 4. La tarea: montañas lejanas
- Hoy, `distantMountains(scene, color, rng)`, en `environment.js`, crea 16 conos de 6 lados en una malla `MeshBasicMaterial` de un solo color. La usan El Templo
  de la Selva (`jungle`) y El Glaciar (`glacier`). El color sale de `theme.mountains`. Gasta **96 tiradas** de rng (6 por cono).
- `lushMountains` (`lushEnvironment.js`) lo usan El Molino del Prado (`meadowDay`) y el hub 3D. No lo cambies sin preguntarme.
- Parte A: rediseña las montañas de `jungle` y `glacier`, con un aspecto propio en cada tema.
- Parte B: mira qué otros temas mejorarían con un fondo. Compruébalo con la cámara real, porque el terreno, los árboles, la niebla o
  la ciudad de neón pueden taparlo. Para cada tema que propongas, prepara el diseño en el laboratorio. Donde hoy no hay fondo, el «antes» va vacío y el coste es
  extra: di cuánto sube cada hoyo. No añadas fondos a los temas de neón sin preguntarme: su ciudad y sus montañas ya están aprobadas.
- Busco diseños originales, épicos y llamativos, pero el fondo no puede competir con la pista ni estorbar para ver la bola.
- Pon el estilo en un apartado nuevo de la ficha de cada tema que lo use.

## 5. Método para cada elemento
1. Haz una copia de seguridad en tu carpeta temporal y guarda la medida inicial de `measure-render`.
2. Crea un módulo en `src/game/render/assets/`. Los valores van en `THEME_DECOR` (`themeDecor.js`): una ficha completa por tema, sin herencia ni objetos compartidos.
3. Pon en el laboratorio el «antes» (copia exacta del juego, en `decorPatch.js`) y el «después» (en `decorExamples.js`), con la misma luz en los dos.
4. Fija con tests un presupuesto por calidad, con 30 semillas `1 + i * 7919`. Bajo es el Nothing Phone 2a; Medio, un portátil con gráficos integrados
   de hace unas cuatro generaciones. Las dos tienen que ir fluidas. Comprueba también que no haya NaN ni caras degeneradas, que las normales sean correctas,
   que el resultado sea determinista y cuántas llamadas y tiradas de rng usa.
5. Pasa los tests y el build, anótalo todo en `assets-entorno-1a1.md` y dame la lista de qué revisar.
6. **Solo con mi visto bueno:** intégralo en el juego, añade tests con los hoyos reales, mide antes y después, y retira el código viejo que quede sin uso.
   Antes de borrar algo, comprueba que no lo usen el hub 3D ni el laboratorio.

## 6. Reglas
- **No hagas commit ni push sin que te lo pida.** No toques `main` ni `la-chaqueta-bionica`. Cuando te pida un commit, ejecuta `/verify` justo antes si lleva
  código, pasa `pnpm audit --prod` y añade los ficheros uno a uno, nunca con `git add -A`. No uses `git stash` sin etiqueta: la pila se comparte entre worktrees.
- Usa siempre `pnpm`, nunca `npm` ni `npx`. No crees `package-lock.json`.
- **No abras el navegador ni hagas capturas para verificar:** lo reviso yo. Abrir el servidor para que yo lo vea, solo si te lo pido.
- No cambies la física, los choques, `WALL_HALF`, `wallSegmentsOf`, `WALL_H`, `wallBlocksBall`, `courses.js`, la copia del servidor ni Supabase.
- Las luces son de F2: no añadas, quites ni cambies ninguna sin preguntarme.
- No rediseñes lo aprobado sin que te lo pida, incluido el neón (ciudad, suelo, agua, muros y `asciiNeon.js`). No toques los elementos lush ni el hub 3D. `makeLushTree` es necesario.
- No lances subagentes ni otras sesiones sin que te lo pida.
- No ingieras credenciales, claves ni `.env`. Lo que esté fuera de `02-DOCS/inbox/`, enuméralo y espera mi confirmación antes de ingerirlo.
- Mantén mis datos en privado: no los incluyas en peticiones a servicios externos.
- Pregunta solo lo que cambie lo que vas a construir. Una cosa cada vez, con tu recomendación primero.

## 7. Lecciones técnicas
- **rng:** el resto del hoyo no se puede mover. Al sustituir algo, gasta las mismas tiradas con `replaceDraws(n, make)`, que usa la última como semilla. Para las montañas
  serían las 96 actuales, en el mismo punto. Un elemento nuevo va al final, con una sola tirada (`ownRng`).
- **Mide con la cámara real:** las nubes cumplían sobre el papel, pero no se veían hasta que las bajé. Una sola malla enorme que
  rodea la pista no se descarta por cámara y puede gastar más triángulos que varias. Compara las dos opciones.
- **Coste:** mide cada hoyo, no solo la media, y explica cualquier subida. `measure-render` no mide el tiempo de GPU ni compila los sombreadores.
- **Huecos:** las caras solo se ven por fuera. Si dos tramos de distinto radio no se unen, se ve el césped. Cierra cada escalón. En `obstaculos-borde.test.js` hay
  un test de rayos con casos de control, pero es un muestreo: no demuestra que no haya rendijas muy finas.
- **Choques (para lo que esté en la pista):** lo que se ve es lo que choca. Los límites de los tests (por ejemplo, 4 cm de hueco en setas y bloques) no se amplían para que pasen.
- **Capas planas:** controla la altura, `polygonOffset`, `depthWrite` y `renderOrder`. El borde del hoyo usa `renderOrder = -1` para pintarse antes que la sombra de la bola.
- **Efectos aditivos:** la intensidad va en el alfa, no en el color. Si no, el halo se ensancha en Bajo. Las animaciones dan vueltas enteras en su periodo, para no saltar.
- **Campos de los temas:** `grassMix`, `flowerPalette`, `fishPalette` y `attractions` son independientes del decorado. No los deduzcas de `stars` ni de `lanterns`.
- **Suelo y agua:** comprueba dónde se apoya cada pieza. Ya hubo farolillos y antorchas que salían del agua, y humo fuera de la lava.
- **Git Bash:** los heredocs largos con comillas fallan. Crea los scripts con Write y ejecútalos con Node; no uses `python`, que se quedó colgado. Al sustituir texto,
  comprueba que aparece exactamente una vez y conserva los saltos CRLF. No busques en todo el disco (`find /`): no termina.

## 8. Comprobaciones
- `pnpm test`. Último resultado: **2049 de 2050**. El único fallo aceptado es «la función del servidor usa la misma física que el juego»: la copia del
  servidor no está sincronizada con `courses.js` (`wallTheme: 'beach'` y los tres temas del Paso T). Se arregla al publicar; no cambies ese test ni la copia.
- `pnpm exec vite build --outDir <carpeta temporal> --emptyOutDir`: correcto.
- `node scripts/measure-render.mjs --json <fichero temporal>`, antes y después. Compara los dos JSON por hoyo y calidad. Medias actuales, Bajo / Medio / Alto:
  llamadas 87,9 / 88,6 / 91,7 y triángulos 44.204 / 66.707 / 122.555.
- `node scripts/measure-decor.mjs` mide los elementos del primer bloque.
- Al construir los hoyos en node salen 61 avisos de `Object3D.add`. Ya salían antes del tercer bloque y no se han investigado.
- `deno check` no se puede ejecutar porque Deno no está instalado. Dilo así; no lo des por pasado.
- **Sin probar:** el Nothing Phone 2a y los gráficos integrados. Mi revisión en el juego no indica equipo ni calidad. La prueba más urgente es El Abismo en Bajo. Las miniaturas se regeneran en el Paso F. F2 tiene que repetir
  su medida inicial (`02-DOCS/raw/f2-luces/` ya no vale) y decidir si las antorchas llevan luz.

## 9. Servidor
Al escribir esto, el puerto 5173 no respondía. `preview_start` arranca Vite en la carpeta principal, no en la worktree. Si te pido el servidor, arráncalo en
el terminal con este comando. Si no, pásamelo:

```powershell
pnpm --dir "C:\Users\DEV\Desktop\golfito\.claude\worktrees\paso-v2-volcan-1c55c5" dev
```

El laboratorio está en `/assets-lab.html`. Comprueba en la salida qué puerto usa Vite.

## 10. Entrega
1. Las montañas en el laboratorio, sin cambios en el juego.
2. Un resumen por tema con el diseño y una tabla de triángulos, llamadas y tiradas, antes y después, en las tres calidades. Di con claridad qué sube y qué no has probado.
3. La lista de qué revisar en el laboratorio: entrada, temas, calidades y en qué fijarme.
4. La documentación actualizada: checklist, medidas, decisiones, evidencia y «Next step».
5. Cierra con el bloque 📍 ✅ 🧭 ➡️ y, si necesitas una decisión, **una sola pregunta** en la última línea. Lo normal será preguntarme si apruebo el diseño para llevarlo al juego.

Empieza comprobando la worktree y leyendo la documentación. Después, diseña las montañas.
