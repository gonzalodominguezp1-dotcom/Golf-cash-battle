# La Galaxia Arcoíris: modelo de Blender

Una sola cinta de vidrio esmaltado que flota en el espacio y se enrosca en espiral hasta el hoyo. El modelo es solo
visual: la física lee `src/game/courses.js`.

## Cómo se genera

Hacen falta Blender 5.2, Node y un Python del sistema con `shapely` (el de Blender no lo trae).

```bash
B="/c/Program Files/Blender Foundation/Blender 5.2/blender.exe"
"$B" -b -P 01-TOOLS/blender/galaxia/build_galaxia.py --            # glb y galaxia.blend (medio minuto)
"$B" -b 01-TOOLS/blender/galaxia/galaxia.blend -P 01-TOOLS/blender/galaxia/ver_galaxia.py -- --out DIR --vistas tee,cup
node 01-TOOLS/blender/galaxia/export_layout.mjs                    # solo comprueba que no haya escalones en el suelo
```

| Fichero | Qué hace |
|---|---|
| `trazado.py` | Define la línea central. Escribe `layout.json` y el bloque de `courses.js`. No es parte del build: no se importa. |
| `export_layout.mjs` | Da la altura de cada punto con `groundHeight` del motor. Sin argumentos, busca escalones. |
| `malla.py` | Recorta el suelo real con shapely, le pone UV y altura, y saca los caminos de barandilla, canto y aviso. |
| `texturas.py` | Todas las texturas, calculadas con numpy. |
| `build_galaxia.py` | Barridos, decorado, cielo, exportación y empaquetado. |
| `ver_galaxia.py` | Renders de comprobación (Cycles, GPU si hay). Añade bultos provisionales por lo que dibuja el motor. |

Si cambia `trazado.py`, basta con ejecutarlo y volver a construir: ningún número del trazado está copiado aquí.
`build_galaxia.py` se detiene si `layout.json` cambia a mitad del build.

Se reutilizan `islas/kit.py` (acumulador, piezas, ruido, materiales), `espacio/cosmos.py` (ruido en la esfera, rocas,
perfil de anillos, esferas) y `pack_glb` de `espacio/build_espacio.py`.

## Geometría

- Punto del juego (x, z) = Blender (x, -z); la altura es la Z de Blender.
- El suelo visible es `suelo` menos `hueco`, `labio`, `bordes` y el agujero de la copa (radio 0,24).
- UV de la cinta: u, de un borde al otro; v, metros de línea central / 4. En el núcleo, u es el radio y v el ángulo, y
  por eso las bandas se cierran en anillos. Salida, andén y nicho llevan esmalte añil con filete de latón.
- Las siete bandas ocupan `hw - 0,15` a cada lado. Los 15 cm restantes van bajo la barandilla o el aviso.
- Barandilla: cara interior a 0,15 m del contorno, 0,37 m de alto. Por fuera no pasa de 0,14 m, para que se lea el
  vacío entre vueltas de la espiral. No hay en `bordes`, `hueco` ni `labio`: ahí va la tira ámbar.
- Los muros laterales de las rampas también llevan barandilla: el motor los oculta con la capa `walls`.
- A menos de 4,5 m del contorno nada sube más de 0,55 m sobre el suelo, salvo la puerta (`nocast_ceil_puerta`). El motor
  solo oculta los `nocast_ceil_*` con la cámara alta si el hoyo lleva `model.ceilingY`.

## Nodos

| Nodo | Qué es |
|---|---|
| `floor_cinta`, `floor_nucleo`, `floor_faldon` | Suelo |
| `nocast_floor_aviso`, `nocast_floor_lines` | Tiras de aviso y filetes, 1,2 y 2,4 cm por encima |
| `vis_laton`, `vis_metal`, `nocast_luz`, `vis_cristal` | Barandilla, canto, costillas, luces y racimos, juntos por material |
| `vis_faro_laton`, `vis_faro_metal`, `vis_faro_cristal`, `nocast_faro_luz`, `vis_faro_roca` | El faro, con sus mallas aparte. La vista previa de Mapas los oculta (`previewSceneryOf`) |
| `nocast_anim_bob_puerta_*` | Aro de cristal roto de la salida |
| `anim_orbit_astrolabio_*` | Tres anillos anidados que voltean, y su núcleo |
| `nocast_anim_orbit_faro`, `nocast_anim_orbit_manta`, `nofog_nocast_anim_orbit_cometa` | Haz, manta y cometa |
| `nofog_nocast_*` | Cielo, estrellas, gigante anillado, halo, luna y galaxia espiral |

Los astros llevan la luz horneada con un sol algo más frontal que el del tema (`SOL`): con el del tema, el gigante se
vería casi todo en sombra desde la salida.

## Presupuesto

150.000 triángulos y 4 MB. El build avisa si se pasa. Las imágenes van en WebP, los vértices repetidos se sueldan
(`soldar`) y `pack_glb` cuantiza posiciones, normales y UV (`KHR_mesh_quantization`). Sin Draco ni meshopt.
