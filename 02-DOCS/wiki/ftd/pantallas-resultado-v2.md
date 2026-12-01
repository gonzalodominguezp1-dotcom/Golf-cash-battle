---
author: claude
branch: la-chaqueta-bionica-tarea-09-arreglos
status: approved
date: 2026-11-30
---

# Pantalla de resultado v2 (petición de la persona, 2026-11-30)

Esta petición manda sobre el prompt 09 y sobre el diseño anterior cuando se contradigan. **El menú de pausa le encanta: no se toca** y es la referencia visual (`pauseMenu.css`: cristal oscuro, borde con el color de la mesa, botón principal con `--foil`, tipografía `--display`).

## Lo que ha pedido, punto por punto
1. Móvil: todo cabe en la pantalla, sin scroll de página. Solo se desplaza por dentro la caja con el resultado de los participantes.
2. Orden en móvil: clasificación, debajo la barra de progreso de nivel, debajo los detalles de la partida.
3. Fuera «siguiente objetivo».
4. Final: solo dos botones, Revancha y Lobby. Fuera «Otra mesa».
5. Revancha sin icono de moneda. Desde el 2026-12-01, tampoco lleva el precio (ver «Cambio del 2026-12-01»).
6. Microanimaciones al interactuar con botones y elementos.
7. Escritorio: interfaz de resultado y final completamente nueva, con un orden que tenga sentido, más atractiva y con animaciones.
8. En ambos, fondo plano. Fuera el efecto giratorio.

## Idea: el marcador de un torneo de golf
La clasificación y la tarjeta de golpes son hoy dos cajas que repiten datos. Pasan a ser **un marcador de golf**: una fila por jugador, una columna por hoyo, total y premio. Los golpes usan la notación real de las tarjetas de golf:
- círculo: birdie; doble círculo: eagle o mejor (y hoyo en uno);
- sin marca: par;
- cuadrado: bogey; doble cuadrado: doble bogey o peor.

La forma va siempre con el número y con un texto accesible («Birdie»), nunca solo con color. El podio de columnas desaparece: el puesto se ve en la cabecera y en la fila. Oro, plata y bronce quedan solo en el número de puesto de los tres primeros.

## Fondo
- Un color liso y opaco en los tres estados (`#0b0f18` o el token existente más cercano). Ni rayos, ni halo, ni lámina, ni partículas, ni velo degradado, ni confeti, ni destellos de fondo. Se borran su HTML, CSS, `@keyframes`, constantes y opciones del modelo (`backdrop`), tras hacer grep.
- El color de la mesa aparece solo en bordes, fila propia, barra de nivel y botón principal.
- La celebración la hacen los propios elementos: puesto, premio, fila propia y marcas.
- No se oculta nada con un degradado detrás de los botones.

## Escritorio (>= 1000 px de ancho y > 500 px de alto)
Dos zonas, centradas en un máximo de unos 1180 px. Sin scroll de página a 1280x720 ni a 1920x1080.

```
+----------------------+------------------------------------------+
| VEREDICTO (~360 px)  |  MARCADOR                                |
| VICTORIA             |  #  Jugador      1   2   3   Total  Prem.|
| 1.º   de 4           |  1  Tú          (2)  3  [4]    9   +18   |
| ¡Has ganado!         |  2  Ana          3   3   4    10         |
| +18 (contador)       |  ...  (scroll interno si no caben)       |
| frase del «casi»     +------------------------------------------+
|                      |  NIVEL 12  =========------   +85 XP      |
| [ Revancha ]         +------------------------------------------+
| [ Lobby ]            |  DETALLES: vs par, birdies, mejor hoyo,  |
| texto legal          |  desempate, racha                        |
+----------------------+------------------------------------------+
```
- **Izquierda, de lectura a decisión:** qué ha pasado, qué has ganado y qué hacer. El número de puesto es el elemento más grande, alineado a la izquierda, no una medalla centrada. Los botones van en la misma columna, abajo, seguidos del texto legal.
- **Derecha:** el marcador ocupa el espacio libre y es el protagonista; nivel y detalles debajo, más bajos. La cabecera de columnas (hoyo y par) queda fija al desplazarse. Es una tabla con semántica real (`table`, `th scope`).
- No son cinco tarjetas iguales: el marcador lleva panel propio; nivel y detalles son franjas separadas por una línea.
- La derrota usa la misma composición, sin gris apagado: destaca la frase del «casi» o el mejor hoyo.

## Móvil vertical (< 1000 px de ancho)
Altura `100dvh`, `overflow: hidden`, con `env(safe-area-inset-*)`. Filas, de arriba abajo:
1. **Veredicto compacto:** puesto a la izquierda; título y premio a la derecha. Una sola banda, no una columna centrada.
2. **Clasificación:** `flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y`. Es la **única** zona con scroll. Mínimo visible: 3 filas. Filas de 44 px: puesto, avatar, nombre, golpes por hoyo en pequeño con su marca, total y premio. Si hay más filas, se nota (la última se ve cortada o hay una sombra pegada al borde), y al abrir se desplaza dentro de la caja hasta tu fila si no se ve. Se puede enfocar con teclado (`tabindex="0"`, `role="region"`, `aria-label`).
3. **Barra de nivel:** una franja con nivel, barra y XP ganada. Las recompensas pendientes salen aquí como un botón compacto de 44 px («Abrir 2»).
4. **Detalles de la partida:** total, vs par, birdies y mejor hoyo en una fila; desempate, racha y prestigio, si existen, en una segunda línea. Si algo no cabe, se acorta antes de desbordar.
5. **Acciones:** Revancha y Lobby en la misma fila, al 50 % y con la misma altura, de al menos 48 px. Debajo, el texto legal, siempre legible (mínimo 11 px).

Debe caber en 360x640, 360x740, 390x844 y 430x932, con 2, 4 y 8 participantes, con recompensas, racha, prestigio y desempate a la vez. Reduce primero separaciones y tamaño del veredicto con consultas de altura. Ningún texto se solapa.

**Móvil horizontal (<= 500 px de alto):** dos columnas. Izquierda: veredicto y botones. Derecha: clasificación con scroll propio, nivel y detalles en una línea. Debe caber en 844x390 y 740x360.

**Red de seguridad:** si el alto es extremo (menos de 320 px, o texto muy ampliado), la página puede desplazarse para no cortar botones. Es preferible a perder contenido.

## Los otros dos estados
Mismo esqueleto y mismas zonas, para que se sienta una sola pantalla:
- **`hole`:** el veredicto muestra el resultado del hoyo («¡Birdie!», «3 golpes · par 4»). Práctica: marcador provisional y «Siguiente hoyo». Modo Libre: tu tarjeta y **sus botones actuales** (siguiente, repetir, mapa, lobby). «Solo revancha y lobby» se aplica al final, no aquí. Sin franja de nivel.
- **`waiting`:** el veredicto muestra quién falta, el reloj y la posición provisional. El marcador muestra tus golpes. Se mantienen los avisos de `round` y la acción de salir con sus protecciones. El paso a `final` sigue ocurriendo en el sitio.
- **Aviso de desempate (`.rs-tie`):** no cambia de contenido.
- **Partida cancelada o solo con bots:** sin marcador inventado; explica la devolución y deja las dos acciones.

## Botones
- **Revancha:** solo el icono de repetir y el texto «Revancha», también en práctica. Sustituye a la regla anterior de mostrar siempre el precio (ver «Cambio del 2026-12-01»).
- **Lobby:** texto «Lobby» en el estado final. Mantiene su comportamiento, incluido reclamar recompensas al salir.
- Se elimina de verdad lo de «Otra mesa» y «siguiente objetivo»: botón, acción, textos, modelo, `nextGoal`, miniatura, CSS y tests. Antes, grep para confirmar que nadie más lo usa.

## Animaciones
Solo `transform` y `opacity`. Curvas con salida suave, sin rebotes exagerados. Nada gira sin parar.

**Entrada del final (máximo 1,4 s; un clic o una tecla la adelanta sin activar ningún botón):**
1. El puesto entra con un golpe corto de escala (0-300 ms) y aparece el título.
2. El premio cuenta hasta su valor (300-1100 ms).
3. Las filas del marcador entran una a una, de abajo arriba (del último al primero), cada 60 ms con un tope total de 400 ms. La fila propia llega la última y su borde se enciende una vez.
4. Las marcas de golpes aparecen después, de izquierda a derecha.
5. La barra se llena. Si hay subida de nivel, el número de nivel hace un único salto.
6. Los botones ya están visibles desde el principio: no hay que esperar a la animación para leerlos.

**Microinteracciones:**
- **Botones:** al pasar el ratón suben 2 px (solo con `hover: hover`); al pulsar, bajan a escala 0,97 en 90 ms y vuelven en 180 ms. Revancha: un brillo la cruza una vez al pasar o enfocar, y su icono da media vuelta una vez. Lobby: su icono se desplaza 3 px.
- **Botón «Abrir»:** su icono da un salto corto al pasar o pulsar. Cuando ya no quedan recompensas, se desvanece sin mover de golpe el resto.
- **Filas:** al pasar o tocar, se iluminan con un cambio de opacidad de una capa y el avatar crece un 6 %. Las filas no parecen botones (sin cursor de mano): no hacen nada al pulsarlas.
- **Marcas de golpes:** al pasar por la celda, la marca crece un 12 %.
- **Barra de nivel y detalles:** al pasar o tocar, la cifra se realza un instante.
- **Foco de teclado:** visible siempre y sin depender del movimiento.
- Los botones bloqueados (los primeros 900 ms o con una acción en marcha) no responden con microanimaciones como si estuvieran activos, pero siguen legibles.

`prefers-reduced-motion`: valores finales al momento, sin desplazamientos, escala ni contadores. `html.doc-hidden` pausa cualquier animación infinita que quede (el punto de «jugando»). Se quita el latido permanente de Revancha.

## Lo que no puede cambiar
Las protecciones de dinero y XP de la ronda 1 y 2: bloqueo de 900 ms y sus rearmes, capas, `e.repeat`, una acción a la vez, `isConnected`, pausa cerrada al mostrar el resultado, confirmaciones de salida, `stopLive` antes de pintar, `recordOnce`, `settleOnce`, reintentos de cierre, foco, `aria-live` sin contadores, nombres escapados, `setIdle` y el texto legal visible.

## Cambio del 2026-12-01 (petición de la persona)
- [x] Móvil: Revancha y Lobby ocupan el 50 % de la fila cada uno y tienen la misma altura. El margen global de `.ghost` era lo que dejaba Lobby más bajo. En escritorio siguen apilados, con el mismo espaciado.
- [x] Móvil horizontal de menos de 900 px de ancho: los dos botones se compactan por igual para que «Revancha» quepa en su mitad.
- [x] Revancha: solo icono y texto, sin precio ni «gratis». La persona lo pidió expresamente; sustituye a la regla de juego responsable que obligaba a mostrar el precio en el botón.
- **Riesgo que queda:** en las mesas de pago, Revancha se inscribe y cobra la entrada al pulsar, sin confirmación. Ya no se ve el importe en el botón. Se mantiene el bloqueo de 900 ms contra toques accidentales.
- **Cerrada el 2026-12-01 por decisión de la persona.** El código está en `main` (`b2e6223`). No consta el resultado de la comprobación visual por tamaños.
- **Evidencia (2026-12-01, antes del commit, sobre 3332c8d con los cambios):** `pnpm test` 1838/1838; `pnpm build` correcto; `pnpm audit --prod` sin vulnerabilidades conocidas; sin credenciales en el diff. Cada cambio de comportamiento responde a la petición de la persona.
- **No ejecutado:** `deno check` (no se toca `supabase/functions`), prueba visual en navegador (la hace la persona) y revisión independiente de `rsc risk` (recomienda 1).
