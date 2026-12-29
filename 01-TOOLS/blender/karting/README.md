# Circuito de karting (Blender) — Modo Carrera

Modelo visual del circuito **Ángel Burgueño** para el Modo Carrera (`src/game/race/`). Sale de la foto aérea del
circuito: la línea central está calcada a mano en `trace.py` (píxeles de la foto, `CENTER_PHOTO`) y se recorre **al
revés** que las flechas de la foto (`REVERSED = True`): sentido horario visto desde arriba. La meta sigue en la recta
principal.

## Regenerar

```bash
# 1. trazado: línea central suavizada -> layout.json (Blender) y src/game/race/kartTrack.data.js (física y bots)
python3 01-TOOLS/blender/karting/trace.py                 # pip install numpy shapely (Pillow para --png)
python3 01-TOOLS/blender/karting/trace.py --png overlay.png foto.jpg   # comprobar el calco sobre la foto
# 2. modelo -> public/models/karting-blender.glb y karting.blend (~20 s; pip install bpy numpy shapely pillow)
python3 01-TOOLS/blender/karting/build_burgueno.py --tmp <carpeta>
```

- `build_burgueno.py` es el generador (entorno y exportación). `build_karting.py` ya no se ejecuta: es el módulo con las piezas
  de la pista que comparte con `../nurburgring/`. `rotulos.py` pinta el atlas (público, vallas, fachadas, pantallas). La publicidad es solo de Golf
  Cash Battle (`../nurburgring/publi.py`).
- `karting.blend` se sobrescribe: cambia el script, no el .blend. Sin `--tmp`, las texturas van a `.tmp/` (en `.gitignore`).
- El script imprime las **zonas** donde el motor no planta nada. Si mueves algo, cópialas a `KARTING_ZONES`
  (`src/game/race/raceCourse.js`).
- Para si algo pisa la pista, si algo de más de 1 m queda a menos de 2,5 m de su borde (salvo postes finos) o si dos huellas se
  montan (`Plano.reserva`).

## Medidas (trace.py comprueba el ensanchado y para si algo se pellizca)

- Escala 0,072 m por píxel de la foto: ~251 m de vuelta, **3,2 m de ancho**, ~72 x 43 m. Radio mínimo de la línea
  central ~2 m (`R_MIN`): `relax()` abre solo las horquillas que bajaban de ahí (con 3,2 m de ancho el borde interior
  queda en ~0,4 m). Asserts: una sola isla, área = largo x ancho (±2 %), radio mínimo >= ancho/2 + 0,3.
- Las barreras rojas y blancas están sobre los muros de la física (contorno e isla de `kartTrack.data.js`), ±0,15 m y
  0,34 m de alto. Los **pianos son siempre azul/blanco** (curvas de radio < 4,5 m) y son solo dibujo.
- Meta (muestra 0): pórtico META con semáforo (sus luces miran a la parrilla, +x local = sentido de carrera). Parrilla:
  4 filas x 2 columnas justo después de la meta; la casilla 0 (pole) es la de delante (mayor índice de muestra).
- **Turbos** (`pick_boosts`): 7, uno por marca roja de la foto (`BOOST_MARKS`, metros del juego). Cada uno es el tramo de línea
  central de 2,6 m centrado en el punto de la línea central más cercano a su marca, de 2,6 m de ancho, partido en 4 piezas
  (cuadriláteros convexos, cada una con su `dir` = tangente local). Si la marca cae en una curva, el turbo va curvado. Los
  turbos van en la pista, no fuera: las marcas R1 y R5 caen a 1,5 y 1,4 m de la línea central y ahí la
  distancia no baja de eso. `trace.py` para si una pieza no cabe en la pista o no es convexa. Salen en `layout.json` y en
  `kartTrack.data.js` (`boosts`: x, z, w, d, dir, r = radio de descarte, pieces: p, dir, s). `raceCourse.js` les pone la
  velocidad (`BOOST_SPEED`, 18) y `physics.js` (`onBoost`) comprueba punto en cuadrilátero convexo y devuelve la pieza (su
  dir). El **dibujo** lo hace solo el motor (`makeBoost` con `pieces`, sombreador `racing`): el modelo ya no lleva placa
  azul, chevrones ni cortes en la línea blanca de borde, y el asfalto es liso delante y detrás del turbo.
- `trace.py` también coloca los focos (`lights`) y los edificios de la versión antigua (`buildings`, `lot`, `road_z`): el modelo
  de ahora solo usa los focos y el sitio de la casa.

## Qué hay

- **Recta de meta**: boxes de cal y teja con arcos, terraza con toldo y torre del reloj, muro de azulejo, karts en la calle de
  boxes, mediana con macetones y banderas, y la tribuna principal con toldo de rayas (el público salta). Al fondo, la casa
  blanca de tejado rojo, tres molinos que giran en su cerro y el pueblo blanco con campanario.
- **Isla**: patio de la casa (alberca, pozo, limoneros, kart en peana), fuente, girasoles, chumberas, agaves y karts.
- **Norte**: edificio KARTING con terraza de sombrillas y guirnaldas, nave con marquesina, viña, aparcamiento, gasolinera,
  depósito de agua y autovía con tráfico y panel azul.
- **Este**: feria con portada, tiovivo y sillas voladoras que giran, castillo hinchable y ocho casetas; chiringuito Bar La Curva.
- **Sur y oeste**: paddock con tráileres, podio y grúa con pantalla; cortijo, trigo, girasoles, olivares, plaza de toros y ermita.
- **Alrededor**: seis tribunas, comisarios, lomas de olivar con pinos y cipreses, tres globos y una avioneta con pancarta.
- **Turbos**: tablero de azulejo con número y TURBO y conos en los siete. La placa azul la dibuja el motor (`makeBoost`).
- La publicidad es solo de Golf Cash Battle; no hay pintadas en el asfalto.

## Cómo está hecho

- Escala del mundo ~1:2 (un coche mide 2,1 m). Una malla por material y sector: 41 nodos, 35 en Bajo. `nocast_lod1_*` es el
  detalle que solo sale en Media y Alta.
- Público de grada: tramos de cuatro personas del atlas girados a un lado y a otro, para que no canten de lado. Los que están cerca de la
  pista son muñecos de bulto (`persona`).
- **Ojo con las capas del suelo**: el motor las ordena por la altura media de cada nodo y pinta los turbos justo por encima de la
  segunda. El asfalto tiene que ser esa segunda capa (`H_VIA`, `H_HIERBA`); si sube, los turbos desaparecen vistos de lejos.
- El suelo de la pista sale de `trace.py` en polígonos que no se solapan. Posiciones y uv a 16 bits; sin Draco ni meshopt.

## Rendimiento

`scripts/carrera-lab.html`, 960x600, SwiftShader. Media / máximo por fotograma de 18 vistas de bola + aérea. 102,7k triángulos
(50,5k en Bajo), glb de 3,00 MB (el anterior: 34k y 1,85 MB).

| Calidad | Llamadas antes | Llamadas ahora | Llamadas Nürburgring | Triángulos antes | Triángulos ahora | Triángulos Nürburgring |
|---|---|---|---|---|---|---|
| Bajo | 51 / 64 | 47 / 63 (-7 % / -2 %) | 46 / 64 | 81,2k / 87,4k | 91,5k / 99,9k (+13 % / +14 %) | 87,8k / 94,6k |
| Medio | 50 / 65 | 55 / 72 (+11 % / +11 %) | 55 / 73 | 115,1k / 122,4k | 171,7k / 190,7k (+49 % / +56 %) | 151,7k / 164,9k |
| Alto | 53 / 67 | 59 / 73 (+12 % / +9 %) | 57 / 82 | 191,9k / 214,0k | 227,0k / 263,0k (+18 % / +23 %) | 197,1k / 223,9k |

Son llamadas y triángulos, no fotogramas por segundo: falta medirlo en un móvil de verdad.
