# Circuito de karting (Blender) — Modo Carrera

Modelo visual del circuito **Ángel Burgueño** para el Modo Carrera (`src/game/race/`). Sale de la foto aérea del
circuito: la línea central está calcada a mano en `trace.py` (píxeles de la foto, `CENTER_PHOTO`) y se recorre **al
revés** que las flechas de la foto (`REVERSED = True`): sentido horario visto desde arriba. La meta sigue en la recta
principal.

## Regenerar

```bash
# 1. trazado: línea central suavizada -> layout.json (Blender) y src/game/race/kartTrack.data.js (física y bots)
python 01-TOOLS/blender/karting/trace.py                 # pip install numpy shapely (Pillow para --png)
python 01-TOOLS/blender/karting/trace.py --png overlay.png foto.jpg   # comprobar el calco sobre la foto
# 2. modelo + glb + .blend (~1 min)
blender -b -P 01-TOOLS/blender/karting/build_karting.py --
blender -b -P 01-TOOLS/blender/karting/build_karting.py -- --render <carpeta> --tmp <carpeta2>   # 3 vistas (Cycles, ~5 min)
```

`karting.blend` se sobrescribe en cada pasada: cambia el script, no el .blend. Las texturas intermedias van a
`.tmp/` (en `.gitignore`); con `--tmp` se pueden mandar fuera del repo.

## Medidas (trace.py comprueba el ensanchado y para si algo se pellizca)

- Escala 0,072 m por píxel de la foto: ~251 m de vuelta, **3,2 m de ancho**, ~72 x 43 m. Radio mínimo de la línea
  central ~2 m (`R_MIN`): `relax()` abre solo las horquillas que bajaban de ahí (con 3,2 m de ancho el borde interior
  queda en ~0,4 m). Asserts: una sola isla, área = largo x ancho (±2 %), radio mínimo >= ancho/2 + 0,3.
- Las barreras rojas y blancas están sobre los muros de la física (contorno e isla de `kartTrack.data.js`), ±0,15 m y
  0,34 m de alto. Los **pianos son siempre azul/blanco** (curvas de radio < 4,5 m) y son solo dibujo.
- Meta (muestra 0): pórtico META con semáforo (sus luces miran a la parrilla, +x local = sentido de carrera). Parrilla:
  4 filas x 2 columnas justo después de la meta; la casilla 0 (pole) es la de delante (mayor índice de muestra).
- **Turbos** (`pick_boosts`): 9 placas cuadradas de 2,6 m en rectas, en las muestras `BOOST_IDX` (de la meta en adelante). Cada una tiene que caber entera en la pista con los ejes y en tramo recto (curvatura < 0,2): si no, `trace.py` para. Para moverlas, cambia `BOOST_IDX` (índice de muestra, 0,25 m) y vuelve a regenerar.
  trace.py las elige y las escribe en `layout.json` y en `kartTrack.data.js` (`boosts`); `raceCourse.js` les pone la
  velocidad (`BOOST_SPEED`, 18) y Blender pinta debajo una placa azul mayor con chevrones luminosos delante y detrás
  (la placa del motor se dibuja encima, en el centro). `physics.js` comprueba el turbo como rectángulo alineado con los
  ejes, por eso se buscan tramos casi alineados con x o z y con las esquinas dentro de la pista.
- **Assets del tema carrera** (`build_racing_props`): conos naranjas a ambos lados y rótulo TURBO (poste con tablero azul)
  antes de cada placa, y una tribuna cubierta (5 gradas con asientos rojo/blanco/azul) frente a la recta de meta, en el
  lado contrario a los boxes. El turbo del motor (`THEME_DECOR.goldenHour.boost`, kind `racing`) es la placa azul con
  flechas blancas y marco a cuadros. Los árboles, arbustos, rocas y la hierba con viento ya **no van en el glb** (`BAKED_TREES = False`): los pone el motor (decorado del tema `goldenHour`, `environment.js`) a y = 0 alrededor del circuito, sin entrar en las `zones` de `raceCourse.js` (edificios, aparcamiento, carretera, tribuna: si cambias su sitio, actualízalas). El campo del glb es un prado verde-dorado (`field_tile`).
  Para revisarlo con el motor real: `/scripts/carrera-lab.html?q=low|medium|high` (Vite).
- **Focos**: torres de celosía de 9,6 m (3 patas, travesaños, diagonales, plataforma, 6 proyectores con cristal
  emisivo) a 2 m del borde de la pista, repartidas por fuera y en la isla, mirando a la muestra de pista más cercana.
  Salen de `trace.py` (`lights`: x, z, aim), con reglas para no pisar pista, boxes ni edificios.
- Entorno: casa blanca de tejado rojo en la isla (donde más hueco hay), edificio principal con cartel KARTING y
  terraza, nave gris con marquesina, aparcamiento con coches, carretera/autovía de arriba con quitamiedos, valla
  perimetral con vallas publicitarias, boxes con garajes, banderas y rodales de árboles (chopos, pinos piñoneros, encinas,
  arbustos) en campo seco con parches. Todos los edificios y la carretera se colocan en `trace.py` (`EXTERNAL`, `LOT`,
  `ROAD_Z`).

## Rendimiento

- El suelo plano (campo, asfalto, goma, líneas, meta, parrilla, placas de turbo, boxes) sale de `trace.py` ya partido
  en polígonos que **no se solapan** (shapely), todos a z = 0: no hay capas coplanares casi iguales (z-fighting). Solo
  los pianos (+1,4 cm), chevrones (+2 cm), carretera (+3 cm) y su pintura (+6 cm) van por encima, con holgura.
- Una malla por material (29 nodos), árboles y neumáticos con vértices compartidos (pocos vértices), sin tapas en
  barreras. ~34k triángulos, ~1,8 MB, sin Draco ni meshopt; texturas JPEG.
- El juego oculta su suelo, laterales, muros, terreno y decorado (`hide` en `raceCourse.js`); quedan el cielo y las
  montañas del tema `meadowDay`.
