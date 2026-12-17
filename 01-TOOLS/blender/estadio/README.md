# Estadio (Blender)

Modelo visual del hoyo **El Gran Estadio** (tema `stadium`), hecho con un script bpy reproducible.
Sale en `public/models/estadio-blender.glb`, que el hoyo carga con `model: { url, hide }` en `src/game/courses.js`.
Solo es dibujo: la física sigue en `courses.js`.

Blender hace **solo el césped del campo y las estructuras**: el estadio y la ciudad de alrededor. Muros (vallas de
neón del juego en azul, blanco y oro: `wallNeon` del tema), rampa, ría, calvas, aspersores, portero, balones, portales,
hoyo, estrellas y confeti los pone el motor con sus propios assets (`hide: ['floor', 'terrain', 'decor', 'backdrop']`).

## Regenerar

```bash
# 1. trazado del hoyo (courses.js -> layout.json): la física manda
node 01-TOOLS/blender/estadio/export_layout.mjs
# 2. modelo + glb + .blend (~5 s)
blender -b -P 01-TOOLS/blender/estadio/build_estadio.py --
# con imágenes de comprobación de noche (Cycles; --gpu usa OptiX/CUDA si hay)
blender -b -P 01-TOOLS/blender/estadio/build_estadio.py -- --render <carpeta> --only-render aerial,interior,goal,facade --gpu
```

`estadio.blend` se sobrescribe en cada pasada: no lo edites a mano, cambia el script.

## Qué hay en el glb

| Nodo | Qué es |
|---|---|
| `nocast_floor` | césped del campo hasta las gradas: 18 franjas de corte y damero suave, con huecos exactos en la ría (lava `water`) y en la copa (r 0,24) |
| `nocast_floor_lines` | líneas del campo a escala 1:2 (bandas, medio campo, círculo central, áreas, puntos y medias lunas, córners), a 2 cm |
| `vis_goal_n/s`, `nocast_goalnet_*` | porterías con red recortada; la física es la caja de `goalWalls` |
| `nocast_stand_*` | tres anfiteatros (18, 16 y 19 filas) de butacas azules (tesela de 4 butacas x color de vértice), escaleras, vomitorios, palcos acristalados, cintas LED y letras de butacas blancas (GOLF CASH BATTLE en las laterales, GCB en los fondos) |
| `nocast_roof*`, `nocast_floodlights` | cubierta blanca con nervios y letras azules; tribuna oeste de chapa con cerchas; fila de focos |
| `nocast_facade*`, `nocast_tower_*` | fachada de pilares con arcos, bandas de vestíbulos encendidos, rótulo y emblema (balón de golf con corona); cuatro torres de rampas en espiral |
| `nocast_scoreboard*` | dos videomarcadores en los fondos |
| `nocast_city*`, `nocast_ground`, `nocast_traffic` | manzanas con ventanas encendidas, tres rascacielos, avenidas y estelas de coches |

| `nocast_scoreboard_logo`, `nocast_facade_logo` | el logo del juego (`logo.png`, sacado de `public/icon-maskable.svg`), solo en los dos marcadores y sobre la entrada de la fachada este; plano con alfa (BLEND) y emisión suave, separado de la pared |

La hinchada ya no va en el glb: `build_crowd` escribe `public/models/estadio-crowd.json` (1400 personas con posición, orientación, sexo, ropa, piel y fase) y el motor las dibuja instanciadas (`src/game/render/assets/hinchada.js`).

Reglas: ejes del juego (x, z) = Blender (x, -z); +Y arriba al exportar. Sin Draco ni meshopt (la CSP no deja wasm):
normales a BYTE y colores a UNSIGNED_BYTE (`pack_glb`). Cada cara mira hacia donde se ve (`oface`/`sweep(facing)`):
el motor descarta las caras de espaldas. A menos de 4,5 m del contorno nada pasa de ~0,6 m: la grada empieza a 4,6 m
con un antepecho de 0,55 m. Presupuesto: ≤ 3 MB (hoy 2,88 MB, ~49k triángulos). Sin escudos ni marcas reales.

Sin Blender instalado vale el módulo `bpy` (`pip install bpy`, Python 3.13): `python build_estadio.py -- ...` hace lo mismo que
`blender -b -P` (1-2 s). Hay que regenerar el glb cada vez que cambian el hoyo (`cup`) o las rías (`lava` con `water`) en
`courses.js`: el césped del modelo lleva los huecos recortados en esos sitios. Regenerado el 2026-12-10 para el trazado
del gol al gol (hoyo en el punto de penalti). Desde entonces el trazado no tiene agua (`lava: []`): el césped va entero, sin huecos en la zona de la portería norte.
