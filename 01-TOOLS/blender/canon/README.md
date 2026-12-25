# El Gran Cañón (Blender)

Modelo visual del hoyo **El Gran Cañón** (tema `granCanon`), hecho con un script bpy reproducible.
Sale en `public/models/canon-blender.glb`, que el hoyo carga con `model: { url, hide, far, decks }` en
`src/game/courses.js`. Solo es dibujo: la física sigue en `courses.js`.

Blender hace el césped, las mesas de roca, los muros de contención, el enlosado, los puentes, el arco, la cueva, el
molino, la torre, los faroles, las plantas y el cañón del fondo.
El motor pone los muros de la pista, el tonel, la vagoneta, el balancín, las rampas, el viento, la arena y el hoyo.

## Regenerar

```bash
# 0. una vez: shapely para el Python de Blender, en la carpeta que quieras (con la misma versión de Python que Blender)
python -m pip install --target <carpeta> shapely
export CANON_LIBS=<carpeta>
# 1. trazado del hoyo (courses.js -> layout.json): la física manda
node 01-TOOLS/blender/canon/export_layout.mjs
# 2. modelo + glb + .blend
blender -b -P 01-TOOLS/blender/canon/build_canon.py -- [--layout x.json] [--glb out.glb] [--blend out.blend] [--tmp dir]
# 3. vistas de prueba (muros y obstáculos de mentira, luz parecida a la del juego)
blender -b 01-TOOLS/blender/canon/canon.blend -P 01-TOOLS/blender/canon/ver_canon.py -- --out <carpeta> --vistas ref1,ref2,plaza
# 4. vistas con el motor real, que es lo que cuenta
node scripts/hole-shots.mjs "El Gran Cañón" <carpeta>
```

`canon.blend` se sobrescribe en cada pasada: no lo edites a mano, cambia el script.
Regenera cuando cambien en `courses.js` el contorno, los huecos, los muros, los niveles, las cuestas, la salida, la
copa o los puentes (`model.decks`). Las mesas, el molino, la torre y demás decorado fijo están en las constantes de
`build_canon.py` (MESAS, MOLINO, TORRE, CUEVA, LOSAS).

## Ficheros

| Fichero | Qué hace |
|---|---|
| `export_layout.mjs`, `layout.json` | Vuelca el hoyo de `courses.js`; `layout.json` es la entrada del modelo (generado). |
| `terreno.py` | Trazado y altura del motor, mallas soldadas, acantilados, mesetas, texturas y bruma del fondo. |
| `props.py` | Piezas: cactus, plantas, piedras, faroles, molino, torre, cartel y cajas. |
| `build_canon.py` | Construye el hoyo, lo comprueba, exporta y aligera el glb, y guarda `canon.blend`. |
| `ver_canon.py` | Vistas de prueba en Eevee. |
| `trazado.py`, `trazado.json`, `plano.mjs` | Diseño y plano aprobado del hoyo. |

Usa `kit.py` de `../islas` (`pack_glb`, texturas y materiales).

## Comprobaciones

El script imprime cinco cuentas y todas tienen que ser 0: césped a más de 1 cm de la altura del motor, bordes abiertos
entre césped, tierra y roca, atrezo sin suelo, atrezo en la pista (0,35 m de margen) y caras coplanares solapadas.

La altura es una copia de `groundHeight` (`src/game/render/terrain.js`) en `Trazado.motor`: si cambia una, cambia la
otra. Ejes: punto del juego (x, z) = Blender (x, -z); la altura es la Z de Blender.

## Detalles que conviene saber

- **Topes:** 160.000 triángulos dibujados y 4 MB.
- **Nodos:** `anim_spin_aspas` gira sobre su Z local en el motor; `lod1_` no sale en calidad Baja; `nocast_` no da
  sombra. Las piezas repetidas van con `EXT_mesh_gpu_instancing`.
- **Faroles:** la propiedad `faroles` del nodo raíz trae las posiciones de sus luces, en coordenadas del juego.
- **Bruma del fondo:** la segunda UV apunta a un degradado emisivo (`canon_bruma`). El exportador no declara ese
  `texCoord`; lo pone `instanciar()`. Sin él, la roca sale pálida en el motor aunque en Blender se vea bien.
- **Índices compartidos:** el exportador los comparte entre mallas de igual topología y `pack_glb` los estropearía;
  `indices_propios()` los separa antes.
