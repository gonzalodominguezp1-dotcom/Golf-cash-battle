# El Umbral Rúnico: escenario de Blender

Genera `public/models/runas-blender.glb` a partir de `trazado.json`. Todo sale de código con semilla fija: dos pasadas dan el mismo archivo.

Hace falta Blender 5.2, Node y un Python del sistema con `numpy`, `scipy`, `Pillow` y `shapely`. Desde la raíz del repo, en Git Bash:

```bash
BL="/c/Program Files/Blender Foundation/Blender 5.2/blender.exe"
D=01-TOOLS/blender/runas
TMP_RUNAS=/c/ruta/temporal        # fuera del repo

"$BL" -b -P $D/build_runas.py -- --tmp $TMP_RUNAS                   # escribe public/models/runas-blender.glb
"$BL" -b -P $D/comprobar.py -- --glb public/models/runas-blender.glb --tmp $TMP_RUNAS
"$BL" -b -P $D/ver_runas.py -- --glb public/models/runas-blender.glb --tmp $TMP_RUNAS --out $TMP_RUNAS/ver
```

| Archivo | Qué hace |
|---|---|
| `trazado.py`, `trazado.json` | El trazado del hoyo: la única fuente de medidas |
| `malla.py` | Suelos, bordes de cimiento y terreno; falla si la altura no es la del motor (`altura_motor.mjs`) |
| `texturas.py` | Todas las texturas, con sus normales |
| `piezas.py` | Sillares, tubos, hojas, musgo y runas |
| `build_runas.py` | Monta la escena, hornea la sombra por vértice, exporta y comprime |
| `comprobar.py` | Triángulos, peso, nodos, calle y portales libres, cámaras. `--contra` compara dos exportaciones |
| `ver_runas.py` | Renders con bultos en lugar de lo que dibuja el motor. `--vistas`, `--baja` |

Si cambia `trazado.json`, hay que revisar a mano en `build_runas.py` lo que lleva coordenadas fijas: pilares, braseros, peñascos y cascadas. `comprobar.py` avisa si algo queda en medio.

El motor dibuja los muros, los vórtices, las llamas, los cubos, el bumper, la bandera, la espiral y la niebla. La posición de las llamas va en `fires`, en el nodo raíz.
