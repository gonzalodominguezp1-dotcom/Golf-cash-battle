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
