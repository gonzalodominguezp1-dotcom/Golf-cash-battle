# Islas en las Nubes (Blender)

Modelo visual del hoyo **Islas en las Nubes** (tema `skyIsles`), hecho con un script bpy reproducible.
Sale en `public/models/islas-blender.glb`, que el hoyo carga con `model: { url, hide, far, decks }` en
`src/game/courses.js`. Solo es dibujo: la física sigue en `courses.js`.

Blender hace las islas (césped, roca, puentes, cascadas, fuente y cristal, portal, ruinas, hiedra e islas lejanas).
El motor pone los muros, la rampa, los obstáculos, el hoyo, el mar de nubes y las plantas.

## Regenerar

```bash
# 1. trazado del hoyo (courses.js -> layout.json): la física manda
node 01-TOOLS/blender/islas/export_layout.mjs           # o: ... "Islas en las Nubes" [salida.json]
# 2. modelo + glb + .blend (con bpy como módulo)
python3 01-TOOLS/blender/islas/build_islas.py [--layout x.json] [--glb out.glb] [--blend out.blend] [--tmp dir]
```

Con Blender instalado: `blender -b -P 01-TOOLS/blender/islas/build_islas.py -- [opciones]`.
Dependencias (según la cabecera del script): bpy o Blender, numpy y shapely.
`islas.blend` se sobrescribe en cada pasada: no lo edites a mano, cambia el script.
Regenera cuando cambien en `courses.js` el contorno, los huecos, los muros, los niveles, las cuestas, la salida,
la copa o los puentes (`model.decks`).

## Ficheros

| Fichero | Qué hace |
|---|---|
| `export_layout.mjs` | Vuelca el hoyo y sus segmentos de muro (`wallSegmentsOf`) a `layout.json`. |
| `layout.json` | Entrada del script de Blender (generado). |
| `kit.py` | Herramientas: acumulador de mallas, piezas básicas, texturas que se repiten, materiales y `pack_glb`. |
| `build_islas.py` | Construye el hoyo, exporta el glb, lo aligera y guarda `islas.blend`. |
| `islas.blend` | Escena resultante (generada). |

El césped sigue la altura de `groundHeight` (`src/game/render/terrain.js`), reproducida en `Layout.ground`: si
cambia una, cambia la otra. Ejes: punto del juego (x, z) = Blender (x, -z); la altura es la Z de Blender.

## Nombres de nodo

Los prefijos se encadenan y los lee `nodeFlags` (`src/game/render/courseModelRules.js`):

| Marca | Efecto |
|---|---|
| `vis_` | visual normal |
| `nocast_` | sin sombra propia |
| `lod1_` | no sale en calidad Baja (la hiedra) |
| `anim_` | lo anima el motor |
| `anim_water_*` | agua que se desplaza (`water_fall*`: solo en el sentido de la caída) |
| `anim_spin_portal` | remolino del portal, gira sobre su eje |
| `anim_bob_cristal`, `anim_orbit_cristal`, `anim_orbit_lascas` | cristal que sube y baja y gira, con sus lascas (`bob_amp`, `bob_period`, `orbit_speed`) |

La roca, la piedra y la maleza se parten por cuadrantes y «lejos», para que la cámara descarte lo que no ve.

## Plantas (`proto_*` + `flora`)

El glb no lleva la vegetación colocada. Trae tipos en el origen y en gris (`nocast_proto_tree_{a,b}_{wood,leaf}`,
`nocast_proto_bush_{a,b}_leaf`) y, en la propiedad `flora` del nodo raíz, un JSON en coordenadas del juego:

```
{ trees: [[x, y, z, escala, paleta]], shrubs: [[x, y, z, escala]], grass: [...], flowers: [...] }
```

El motor (`src/game/render/assets/floraModelo.js`) saca los tipos, los instancia con tono por instancia y viento,
y pone la hierba y las flores de los demás hoyos. La cantidad de matas y flores depende de la calidad. Las
hojas (materiales `*_leaf`) se pintan a dos caras con la misma normal (`evenLeaves`).

## Fuego (`fires`)

Las antorchas de piedra (`brazier`, `torch_bowl`) son cuenco y brasas; la llama la dibuja el motor
(`src/game/render/assets/fuegoModelo.js`) donde dice la propiedad `fires` del nodo raíz: `[[x, y, z, escala]]`, en
coordenadas del juego.

## Comprobaciones que imprime el script

- `escalones cortados`: puntos donde se tocaban bordes de islas a distinta altura; ahí se corta el césped.
- `paredes de cesped` y `agua dentro de la roca`: tienen que salir a 0.
- `AVISO: sin suelo bajo la pieza`: un árbol o una columna ha quedado en el aire.

El faldón (`skirt`) nace de las aristas del césped (`rim_edges`): si se muestrea aparte, se separa del suelo.

## Compresión del glb

Sin Draco (desactivado en la exportación). Las imágenes salen en WebP (calidad 82) y `pack_glb` usa
`KHR_mesh_quantization` y `KHR_texture_transform`:

- posiciones a `int16`, con escala uniforme y centro en el nodo de la malla. No se tocan los `proto_*`, el cristal,
  las lascas ni los nodos que ya tienen transformación o hijos;
- UV a `uint16` normalizado, con la escala en la textura; los materiales translúcidos (`BLEND`, como el agua) se
  quedan en `float` porque el motor mueve su textura;
- normales a `int8` y colores a `uint8`;
- fuera las UV de los materiales sin textura.
