# Nürburgring corto (Blender) — Modo Carrera

Modelo visual del circuito **Nürburgring corto** (`src/game/race/`). El trazado y los 9 turbos salen del plano numerado
(`trace.py`); la pista se dibuja con las piezas del karting (`../karting/build_karting.py`, importado) y el entorno es propio.

## Regenerar

```bash
# 1. trazado -> layout.json y src/game/race/nurburgringTrack.data.js
python3 01-TOOLS/blender/nurburgring/trace.py
# 2. modelo -> public/models/nurburgring-blender.glb y nurburgring.blend (~10 s; pip install bpy numpy shapely pillow)
python3 01-TOOLS/blender/nurburgring/build_nurburgring.py --tmp <carpeta>
```

- `nurburgring.blend` se sobrescribe: cambia el script, no el .blend.
- El script imprime las **zonas** (huellas donde el motor no planta hierba, árboles ni rocas). Si mueves algo, cópialas a
  `NURBURGRING_ZONES` (`src/game/race/raceCourse.js`).
- Para si algo pisa la pista, si algo alto queda a menos de 2,5 m de su borde o si dos huellas se montan (`Plano.reserva`).
- `python3 atlas.py a.png b.png` saca el atlas de rótulos y su mapa de brillo para verlos sueltos.

## Qué hay

- **Recta de meta**: gran tribuna cubierta (9 filas, el público salta), banderas, pantalla gigante; detrás, zona fan con 10
  puestos, mesas, escenario y noria que gira, y un aparcamiento lleno.
- **Isla**: boxes con 7 garajes, terraza y torre de control, tráileres, carpas de equipo, ruedas y balas de paja.
- **Curvas**: seis tribunas menores, nueve torres de comisarios, grava, neumáticos, conos, tablero con número y TURBO en cada
  turbo, vallas publicitarias de Golf Cash Battle (`publi.py`; sin pintadas en el asfalto).
- **Eifel**: colina con la torre en ruinas de Nürburg, estanque, pueblo de entramado con iglesia, viñedos, granja, cuatro
  campings, helipuerto, carretera con tráfico y pasarela, lomas de abetos que cierran el horizonte, globos y un helicóptero.

## Cómo está hecho

- Escala del mundo ~1:2 (un coche mide 2,1 m), como el karting.
- Una malla por material y sector (35 nodos, 30 en Bajo). `nocast_lod1_*` es el detalle que solo sale en Media y Alta.
- `atlas.py` pinta (PIL) una textura de 1024 px con público, vallas, pantallas, fachadas y ruedas: una fila de público es un
  solo rectángulo. Otra imagen pequeña dice qué brilla (ventanas, pantallas, luces).
- Alturas del suelo: campo 0, carretera +1 cm, césped segado +1,4, grava +2, pintura +3. Hay una solera a -4 cm bajo la pista
  que tapa las juntas entre asfalto y goma. La capa del motor va por la altura **media** del nodo: no juntes la solera con el asfalto. El asfalto tiene que ser la segunda capa: si no, tapa los turbos vistos de lejos.
- `cuantiza()` pasa posiciones a 16 bits y uv del atlas a 16 bits (KHR_mesh_quantization): sin Draco ni meshopt.

## Rendimiento

`scripts/carrera-lab.html`, 960x600, misma máquina (SwiftShader). Media / máximo por fotograma de 12 vistas de bola + aérea
(karting: 7 + aérea). 81k triángulos (45k en Bajo), glb de 2,93 MB (karting: 1,85 MB).

| Calidad | Llamadas karting | Llamadas Nürburgring | Triángulos karting | Triángulos Nürburgring |
|---|---|---|---|---|
| Bajo | 53 / 63 | 46 / 64 (-12 % / +2 %) | 81,7k / 83,9k | 87,8k / 94,6k (+8 % / +13 %) |
| Medio | 52 / 64 | 55 / 73 (+5 % / +14 %) | 115,6k / 121,2k | 151,7k / 164,9k (+31 % / +36 %) |
| Alto | 57 / 78 | 57 / 73 (0 % / -6 %) | 195,5k / 227,0k | 195,4k / 222,0k (0 % / -2 %) |

Son llamadas y triángulos, no fotogramas por segundo: falta medirlo en un móvil de verdad.
