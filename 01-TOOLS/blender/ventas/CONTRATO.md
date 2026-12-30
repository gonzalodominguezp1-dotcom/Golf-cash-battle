# Contrato entre el modelo y el juego

Quién pone cada cosa en La Plaza de Las Ventas. Coordenadas del juego: x este, y arriba, z sur; metros. Medidas: `trazado.py` (única fuente; aquí no se copian números que puedan cambiar).

## Medidas reales
- Escala `ESCALA` = 0,361 (11 / 30,5): el ruedo real tiene 61 m de diámetro. 1 m real son 0,361 del juego.
- Del catastro (INSPIRE, 2026-12-30), en metros reales desde el centro: muro del tendido 32,5; muro exterior 62,3; galería baja 66,7; frente de la Puerta Grande 76, de 33 m de ancho. Torres laterales a 108° y 107° a los lados de la Puerta Grande (las grandes) y a 55° y 53° (las pequeñas).
- Alturas, estimadas sobre `04-fachada-entrada.jpg` con las personas como escala (no oficiales): remate central 32 m, torres 30, cornisa lateral 25, clave de la puerta 10,7, anillo de cuatro plantas 20, galería baja 7,5.
- Orientación (plano de localidades aportado por la persona): toriles enfrente de la Puerta Grande, o sea, donde sale la bola; el Palco Real y la sombra, al este del juego; el reloj, enfrente, al oeste. El sol viene del este del juego, que es el oeste real por la tarde.
- `barrio.json`: edificios de alrededor, ya en coordenadas del juego, con sus plantas. Cada planta, 3,1 m reales.

## Alturas y masas
- Todo el suelo de juego es llano, a y 0. Bola de radio 0,13; un muro bajo se salta a partir de y 0,36.
- El edificio es un anillo de `R_CALLEJON` a `R_EDIFICIO` alrededor de `CENTRO`. Tendidos y andanadas quedan fuera de la pista; nada del edificio pisa el suelo de juego, salvo el túnel.
- El callejón del este no se juega: va en el modelo, detrás de la barrera, cerrado en x 1,6 al norte y al sur.
- Túnel (`TUNEL`): bóveda en nodos `nocast_ceil_*`, por debajo de `ceilingY`. El valor se fija al integrar, con la cámara delante.
- Fachada en z `Z_FACHADA`, mirando al norte del juego (-z). El hoyo está a unos 3 m de ella, así que el último tiro la tiene de frente.

## Lo que exige el motor (no se puede cambiar desde el arte)
| Pieza | Choque real | Consecuencia para el modelo |
|---|---|---|
| Toros, `movers` | Caja `w` x `d` alineada con los ejes; se mueve en `axis` | Cuerpo, cuernos y cola dentro de la caja a la altura de la bola (y < 0,3). Por encima puede volar un poco |
| Banderillas, `spinners` | Cápsula de largo `len` y medio grueso `half` | El papel rizado no pasa de `half` a los lados. Arpón y remate, dentro de `len` |
| Muleta, `windmills` | Caja de ancho `w` en x y medio grueso `half`, en `gateZ` | Solo puede cerrar pasos que van de norte a sur. Cierra de golpe: el paño tiene que estar abajo justo mientras cierra |
| Capotes, `boosts` | Rectángulo recto; empuja hacia `dir` | El vuelo apunta a `dir` y el paño llena el rectángulo |
| Barro, `sand` | Rectángulo recto | La mancha es irregular, pero no se sale del rectángulo ni deja esquinas grandes limpias |
| Barrera, burladero y bordillo | Línea con medio grueso 0,15 | Tabla de 0,30 m de grueso, centrada en la línea |
| Bolardos, `bumpers` | Círculo de radio `r` | Base de ese radio |
| Rampa, `ramps` | Cuña; por detrás, pared de altura `h` | El labio ES el bordillo en ese tramo: no dejar hueco entre los dos, la bola se encaja |

Toros: los tres con una cabeza y una cola. La caja es la de las pezuñas; se dan la vuelta en los extremos.
Muros: todo tramo de la física lleva su pieza. Entre la fachada y las esquinas de la explanada va bordillo, porque la plaza es redonda y se aleja.

## Nodos del modelo (glb)
Los mismos nombres y reglas que [la Fortaleza](../fortaleza/CONTRATO.md):
- `nocast_floor_<capa>`: suelos planos (albero, rayas, callejón, túnel, adoquín), con `capa` para el orden de pintado.
- `nocast_ceil_*`: bóveda del túnel.
- `vis_wall_NN` (`seg`, `h`, `g`, `f`): barrera, burladero y muros junto a la pista.
- `vis_alto_<n>`: tendidos, andanadas, torres y cuerpo central: se desvanecen si tapan la bola.
- `nocast_lod1_*`: detalle que sobra en calidad Baja.

`userData.ventas` en el nodo raíz (JSON en texto): `{ publico: [[x,y,z,giro]], banderas: [[x,y,z]], farolas: [[x,y,z]], capotes: [[x,y,z,giro]] }`. `capotes` son los de adorno, colgados de la barrera y sin choque.

## Lo que pone el juego (no va en el glb)
Toros, banderillas, muleta, capotes que lanzan, barro, bolardos y rampa; público, banderas al viento, polvo, cielo y sonido.

## Peso
glb de 5 MB como mucho: un arco y un tramo de tendido, repetidos por instancias.

## Reparto de ficheros en la fase 3
| Quién | Ficheros |
|---|---|
| Principal | `01-TOOLS/blender/ventas/*`, `src/game/courses.js`, `src/game/render/course.js`, `courseModel*.js`, `GolfGame.js`, `quality.js`, `environment.js`, `coursePreviewStatic.js`, listas de los tests que ya existen |
| Piezas | `src/game/render/assets/ventasPiezas.js` (nuevo), `obstaculos.js`, `molinos.js`, `aceleradores.js`, `bunkeres.js`, `src/lab/assets/*`, `tests/ventas-piezas.test.js` |
| Tema y sonido | `themes.js`, `themeDecor.js`, `src/game/render/assets/ventasAire.js` (nuevo), `src/game/audio.js`, `src/game/audio/ventas*.js`, `tests/ventas-tema.test.js` |

Nombres que comparten: tema `ventas`; estilo de toros `toro`, de banderillas `banderilla`, de muleta `muleta`, de capotes `capote`, de búnker `barro`.
