# El Umbral Rúnico: escenario de Blender

Genera `public/models/runas-blender.glb` a partir de `trazado.json`. Todo sale de código con semilla fija: dos pasadas dan el mismo archivo.

Hace falta Blender 5.2, Node y un Python del sistema con `numpy`, `scipy`, `Pillow` y `shapely`. Desde la raíz del repo, en Git Bash:

```bash
BL="/c/Program Files/Blender Foundation/Blender 5.2/blender.exe"
D=01-TOOLS/blender/runas
TMP_RUNAS=/c/ruta/temporal        # fuera del repo

"$BL" -t 4 -b -P $D/build_runas.py -- --tmp $TMP_RUNAS                   # escribe public/models/runas-blender.glb
"$BL" -t 4 -b -P $D/comprobar.py -- --glb public/models/runas-blender.glb --tmp $TMP_RUNAS
"$BL" -t 4 -b -P $D/ver_runas.py -- --glb public/models/runas-blender.glb --tmp $TMP_RUNAS --out $TMP_RUNAS/ver
```

| Archivo | Qué hace |
|---|---|
| `trazado.py`, `trazado.json` | El trazado del hoyo: la única fuente de medidas. `malla.py` saca los fosos de `trazado.py`: en el JSON van 5 cm apartados del muro |
| `malla.py` | Suelos, bordes de cimiento y terreno; falla si la altura no es la del motor (`altura_motor.mjs`) |
| `texturas.py` | Todas las texturas, con sus normales |
| `piezas.py` | Sillares, tubos, hojas, musgo y runas |
| `camaras.py` | Dónde se pone la cámara de juego y qué altura de piedra deja en cada sitio |
| `build_runas.py` | Monta la escena, hornea la sombra por vértice, exporta y comprime |
| `comprobar.py` | Triángulos, peso, nodos, calle y portales libres, cámaras. `--contra` compara dos exportaciones |
| `ver_runas.py` | Renders con bultos en lugar de lo que dibuja el motor. `--vistas`, `--baja` |

Pilares y peñascos se recortan solos a la altura que deja la cámara (`camaras.py`, que copia `#followTarget` de `GolfGame.js`): para un pilar alto hay que apartarlo de la calle o hacerlo salir del foso.

Ese mapa de alturas se guarda en `--tmp` como `techo_<hash>.npy`; borrarlo solo obliga a recalcularlo. `-t 4` limita Blender a cuatro hilos: no lo lances a la vez que Chrome ni dos veces en paralelo.

Si cambia `trazado.json`, hay que revisar a mano en `build_runas.py` lo que lleva coordenadas fijas: pilares, braseros, peñascos y cascadas. `comprobar.py` avisa si algo queda en medio.

El motor dibuja los muros, los vórtices, las llamas, los cubos, el bumper, la bandera, la espiral y la niebla. La posición de las llamas va en `fires`, en el nodo raíz.
