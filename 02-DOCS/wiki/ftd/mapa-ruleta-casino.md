# La Ruleta (casino)

Mapa local (como el Modo Carrera): no está en `COURSES`, no hay servidor ni torneos. Tema nuevo `casino` (reutilizable para blackjack, póker…).

## Juego
- Eliges franja (0, 1-12, 13-24, 25-36). Sale un número (crypto, uniforme 0-36) y **ese bolsillo se convierte en el hoyo**.
- El campo es una **rueda europea circular** (radio 13 m): anillo de 37 bolsillos en el orden de la rueda (r 9,3-12,5, hoyo a r 10,9) y un cuenco central con torreta, radios de latón, fichas, terciopelo, rastrillos y dados. Código: `src/game/roulette/rouletteCourse.js`.
- Salidas: franjas 1-12 / 13-24 / 25-36 en tres puntos del cuenco (60°, 180°, 300°, r 3,4); la franja 0 sale dentro del bolsillo del 0: si cae el 0, **pleno, 0 golpes**.
- Los obstáculos no se tocan entre sí ni con los muros ni invaden los bolsillos (test de huecos en `tests/roulette.test.js`).

## Entrada dentro del juego
- `src/game/render/rouletteCine.js` + `GolfGame` (`course.cine`): al entrar, la cámara sobrevuela la rueda (el techo se oculta con la cámara por encima), una bola da vueltas, cae en el bolsillo ganador y el bolsillo se transforma en hoyo (aro y bandera). **No se puede interactuar** durante la secuencia. Al acabar, la cámara baja a la salida desde donde quedó y aparece la bola del jugador.
- La línea de tiempo del giro es `roulette/rouletteSpin.js` (pura y probada: la bola acaba exactamente en el centro del bolsillo).
- Reiniciar el hoyo no repite el giro.

## Modelo de Blender
- `01-TOOLS/blender/casino/` (`build_casino.py`, `textures.py`, `export_layout.mjs`): sala de 40 x 60 m y 12 m de alto, columnas, arañas, tragaperras, salón con lámparas de pie, barra. Salida `public/models/casino-blender.glb` (~4,7 MB).
- El techo y sus lámparas son nodos `nocast_ceil_*`: el motor los oculta cuando la cámara pasa por encima de `course.model.ceilingY` (vista aérea limpia).
- Capas planas del suelo: ver [Capas planas que parpadean](../harness/capas-planas-parpadeo.md).

## Pendiente / ideas
- Terciopelo (búnker del tema) se ve como mancha roja con motas; viene del sombreador común.
- Online (torneos) fuera de alcance de momento.

## En las mesas (2026-12-29)
Lo pidió Chakets, con el hoyo siempre aleatorio. [Spec](../sdd/specs/la-ruleta-mesas.md). Índice 31, par 3, máximo 8. Las mesas sortean 17 mapas. El modo de Mapas no cambia (máximo 12, gira en el móvil).
- **Número:** lo sortea el servidor (`roulette_draws`), uniforme de 0 a 36, uno por partida y hoyo. `roulette_table` solo lo da cuando ha elegido toda la mesa o pasan 20 s (`roulette_pick_seconds`).
- **Franja:** se guarda en `roulette_picks` y no se cambia. A quien no elige le toca una al azar.
- **Golpes:** `submit-hole` los repite con la franja y el número guardados (`_roulette_play`), nunca con lo que mande el móvil.
- **Juego:** `src/match/rouletteTable.js` (elección y salidas), `rouletteTableView` en `src/ui/rouletteUi.js`, y `tee` y `plenary` por jugador en `bots.js` y `remoteBall.js`. Los bots eligen al azar, igual en todos los móviles.
- **Pleno:** 0 golpes, sin `sunk_tick`: no arranca el contador de los demás. En el marcador se ve 0; antes, un 0 se pintaba como hoyo sin jugar.
- El giro dura lo mismo para todos, también con movimiento reducido.
- No entra en la media por mapa del antibots (curso -1): la distancia cambia en cada partida.

Comprobado:
- [x] Controles (`verify`): tests, 2881 de 2881; `pnpm build` correcto; `pnpm audit --prod` sin avisos y sin claves en el cambio; trazabilidad, spec y petición de Chakets. `deno check` no ejecutado en local: lo hace la CI. Allí falló por tipos y se corrigió en 836026f7; en local se puede pasar con `pnpm dlx deno@2.9.10 check --node-modules-dir=none --no-lock supabase/functions/*/*.ts`.
- [x] Migración en un Postgres local (PGlite, con tablas mínimas): secreto, permisos, plazo, desconectados, desempate y 74.000 tiradas uniformes.
- [x] Chrome sin ventana, en práctica: escritorio y móvil, pleno, tres hoyos seguidos y desempate en La Ruleta. Sin errores.
- Aceptado tras la revisión de seguridad: el antibots no mide la puntería en este hoyo (sí tiempos y gesto), y `roulette_table` bloquea la partida un instante en cada consulta, como `tournament_status`.
- Hueco conocido: la migración y el pleno dentro de `submit-hole` no se ejecutan en `pnpm test`, que solo mira su texto. Si se toca ese SQL, hay que volver a probarlo en un Postgres.
- [x] Publicado el 2026-12-29 (Chakets lo autorizó): `main` en 836026f7 con la CI en verde, web al día, `submit-hole` versión 26 con la física `2290d383eee2`, y la migración `20261229230000` aplicada sola y registrada. Leído de vuelta: `course_count` 32, máximo 8 en el 31, los demás mapas igual, tablas y número sin acceso desde fuera.
- [ ] Una partida online entre dos personas. No se ha podido probar aquí.

Vuelta atrás: `course_count` a 31. Las partidas abiertas que ya la tengan siguen funcionando.
