# Escenario de El Estanque de las Luciérnagas

Genera `public/models/estanque-blender.glb` a partir del trazado de `src/game/courses.js`. La física sale de `courses.js`;
el modelo solo se ve.

| Fichero | Qué es |
|---|---|
| `export_layout.mjs` | Saca el trazado del hoyo a `layout.json` (con la altura de la copa, para comprobar que el césped coincide) |
| `build_estanque.py` | Césped, muros, estanque, guirnaldas y jardín |
| `plantas.py` | Árboles y arbustos tipo que repite el motor |
| `estanque.blend` | Escena guardada por el script, para mirarla en Blender |

Usa las piezas de `../islas/kit.py`.

## Regenerar

Si cambia el trazado, primero el JSON y después el modelo:

```bash
node 01-TOOLS/blender/estanque/export_layout.mjs
blender -t 4 -b -P 01-TOOLS/blender/estanque/build_estanque.py -- --tmp <carpeta temporal>
```

El script se para si la altura del green no coincide con `groundHeight` (`src/game/render/terrain.js`).

La seta, la arena, la copa, el banderín con el logo, las luciérnagas y el cielo son del motor: no van en el modelo.
