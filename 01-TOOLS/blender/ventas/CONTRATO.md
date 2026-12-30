# Contrato entre el modelo y el juego

Quién pone cada cosa en La Plaza de Las Ventas. Coordenadas del juego: x este, y arriba, z sur; metros. Medidas: `trazado.py` (única fuente; aquí no se copian números que puedan cambiar).

## Alturas y masas
- Todo el suelo de juego es llano, a y 0. Bola de radio 0,13; un muro bajo se salta a partir de y 0,36.
- El edificio es un anillo de `R_CALLEJON` a `R_EDIFICIO` alrededor de `CENTRO`. Tendidos y andanadas quedan fuera de la pista; nada del edificio pisa el suelo de juego, salvo el túnel.
- El callejón del este no se juega: va en el modelo, detrás de la barrera, con su hueco cerrado en x 1,6 al norte y al sur.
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

Toros: 0 y 2 son la variante A (cuernos a los dos lados); el 1, la B (cuernos y cola).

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
