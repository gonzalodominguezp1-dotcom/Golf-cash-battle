# La Galaxia Arcoíris (Blender)

Modelo visual del hoyo 23 **La Galaxia Arcoíris** (índice 22, tema `prisma`). Lo hace un script bpy reproducible.
Sale en `public/models/arcoiris-blender.glb` y el hoyo lo carga con `model: { url, hide, far }` en `src/game/courses.js`.
Es solo dibujo: la física sigue en `courses.js`.

- `export_layout.mjs`: vuelca el hoyo de `courses.js` a `layout.json` (la física manda).
- `build_arcoiris.py`: construye el modelo, lo exporta, lo empaqueta (con `pack_glb` de `../espacio/build_espacio.py`),
  marca los materiales de luz como sin iluminación (`KHR_materials_unlit`) y guarda `arcoiris.blend`.

## Regenerar

```bash
node 01-TOOLS/blender/arcoiris/export_layout.mjs
# python 3.13 con `pip install bpy==5.3.1 shapely numpy`
python 01-TOOLS/blender/arcoiris/build_arcoiris.py
```

Hay que regenerarlo cada vez que cambien en `courses.js` el contorno, los huecos, las paredes, los niveles, las cuestas,
el aro (`rods`), la salida o la copa (el test compara `layout.json` con el hoyo).

## Qué hay en el glb

Suelo de las seis islas y los puentes de arcoíris a la altura del relieve (la misma cuenta que `render/terrain.js`),
dibujos del suelo (`nocast_floor_lines` y `nocast_floor_finish`, ver `02-DOCS/wiki/harness/capas-planas-parpadeo.md`),
muros finos de luz (el motor oculta los suyos), rocas, prisma, planeta, columnas, aro del salto, panzas de las islas,
planetas, asteroides, galaxia y cielo. ~35.000 triángulos, ~1,8 MB, 8 mallas.

El motor pone el looping, las rampas, los aceleradores, las setas, el aspa, el polvo de estrellas, los agujeros de luz,
los pozos de los huecos y el hoyo. Si el modelo no carga, los muros son los de `render/assets/prismaWalls.js`.

Las líneas centrales de los puentes y las formas de las islas están repetidas en `build_arcoiris.py` (con ellas se trazó
el contorno): si cambia la planta, actualizarlas ahí.
