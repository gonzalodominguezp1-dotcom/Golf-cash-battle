# Contrato entre el modelo y el juego

Quién pone cada cosa en La Fortaleza de los Espectros. Coordenadas del juego: x este, y arriba, z sur; metros.

## Alturas y masas
- Suelos: `groundHeight` del juego (mazmorra 0, base 0,9, cima 2,2; mar a `Y_MAR` = -13). Medidas: `trazado.py`.
- Interiores (galería, mazmorra, sala, hueco de la torre): bóvedas por debajo de y 5,4 (`ceilingY`), en nodos `nocast_ceil_*`. La galería, más baja (unos 3,4).
- Alrededor del puente (x -6..6,2, z -5,4..0,2) no hay suelo: una grieta de roca abierta hasta el mar.
- El foso de la torre (`FOSO`) es un pozo de unos 5 m con galerías a los lados y niebla al fondo.
- Torre alta: el monolito se levanta sobre el hueco de la torre (zona `torre`) hasta y 22-26, con agujas, detrás de la cima. La cima es una terraza al aire libre con sus torreones, pináculos y almenas.

## Nodos del modelo (glb)
| Nombre | Qué es |
|---|---|
| `nocast_floor_<capa>` | todas las capas planas de suelo |
| `nocast_ceil_*` | bóvedas y tejados de los interiores (se ocultan con la cámara por encima de 5,4) |
| `vis_wall_NN` con `seg`, `h` y `g` | muros junto a la pista: se transparentan cuando tapan la bola o cuando la cámara está dentro (a menos de `g` de su eje). `f` = hacia dónde mira el que tiene una sola cara: se quita entero si la cámara está detrás. Lo que se vea desde los dos lados va en otro nodo |
| `nocast_floor_*` | extra `capa`: orden de pintado del suelo, 0 la de abajo (losa 0, ribete 1, alcantarilla 2). Sin ella, el motor ordena por altura media y la losa, de tres pisos, lo taparía todo |
| `vis_alto_<n>` | masas altas (torre alta, arbotantes, partes altas de murallas y torreones): el juego las desvanece si tapan la bola o la cámara está dentro |
| `nocast_lod1_*` | detalle que sobra en calidad Baja. `*_manchas_fuera` y `nocast_luz_fuera` se ocultan en la vista aérea |
| `nocast_luz*`, material `fort_luz` | rendijas y ventanucos encendidos, sin luces (unlit) |

`userData.fortaleza` en el nodo raíz (JSON en texto):
`{ antorchas: [[x,y,z]], braseros: [[x,y,z]], rendijas: [[x,y,z,dx,dz]], almenas: [[x,y,z]], fijos: [[x,y,z,giro,alto]], rompientes: [[x,z]], agua: [[x0,z0,x1,z1,y]], goteras: [[x,y,z]] }`
- `rendijas`: centro de la abertura y dirección horizontal hacia dentro. `almenas`: puntos altos alrededor de los que vuelan los espectros (12 o más).
- `fijos`: espectros quietos que levitan: fondo de la galería (sobre el muro norte de la sala, mirando al sur), altar, foso y mazmorra. El primero es el del pasillo.
- `rompientes`: donde el mar pega en la roca. `agua`: láminas de la mazmorra (y unos -0,35).

## Lo que pone el juego (no va en el glb)
Mar, espuma y rociones, agua de la mazmorra, cielo y nubes, niebla, haces de las rendijas, llamas, espectros, vaho; y los obstáculos que chocan:
rastrillo (`windmills[0]`), rejas de la galería (`movers` 0 y 1), péndulos (`movers` 2 y 3), espectro de la cima (`movers` 4),
bola con cadena (`spinners[0]`), basa de los pilares (`bumpers`; el fuste y el capitel, desde y 1,7, son del glb), rampa de salto y las dos bocas de la jaula montacargas (`portals`).
El foso es del glb: el del motor se oculta con la capa `pits`. El torno del patio (`TORNO`) y el altar (`ALTAR`) son del glb.
