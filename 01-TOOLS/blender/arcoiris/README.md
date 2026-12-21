# La Galaxia Arcoíris (Blender)

Modelo visual del hoyo 23 **La Galaxia Arcoíris** (tema `rainbow`). Lo hace un script bpy reproducible.
Sale en `public/models/arcoiris-blender.glb` y el hoyo lo carga con `model: { url, hide, far }` en `src/game/courses.js`.
Es solo dibujo: la física sigue en `courses.js`. Diseño original (pista de arcoíris que flota en el espacio).

- `layout.py`: saca el contorno de la pista (shapely): la línea central del recorrido con 3 m de ancho y curvas
  redondeadas, el puente ensanchado del sexto tramo y la plataforma redonda del hoyo. Sus números se copian a mano en
  `courses.js` (la física no usa Math.sin).
- `export_layout.mjs`: vuelca el hoyo de `courses.js` a `layout.json` (la física manda).
- `build_arcoiris.py`: construye el modelo, lo exporta, lo empaqueta (con `pack_glb` de `../espacio/build_espacio.py`)
  y guarda `arcoiris.blend`. Usa el kit de geometría de `../espacio/station.py`.

## Regenerar

```bash
node 01-TOOLS/blender/arcoiris/export_layout.mjs
blender -b -P 01-TOOLS/blender/arcoiris/build_arcoiris.py --
# sin Blender instalado: python3.13 con `pip install bpy==5.3.1 shapely pillow`
python 01-TOOLS/blender/arcoiris/build_arcoiris.py --
```

Cada vez que cambian el contorno, la copa o los pits en `courses.js`, hay que regenerar el glb (la cinta lleva esos huecos).

## Qué hay en el glb

| Nodo | Qué es |
|---|---|
| `nocast_floor_field` | La cinta a Z = 0: siete franjas a lo largo del recorrido (textura `arcoiris_cinta`, u = lateral respecto a la línea central, v = recorrido cada 3 m con cheurones tenues), anillos de colores alrededor del hoyo en la plataforma final, huecos exactos en la copa (r 0,26) y los pits. Brilla un poco (emisión 0,22). |
| `nocast_track_lip`, `nocast_track_side`, `nocast_track_under` | Canto de 0,42 m: filo de luz blanca arriba, costado violeta y panza oscura con los huecos de los pits. |
| `vis_asteroide_atajo`, `nocast_asteroide_cristal_*` | El asteroide de detrás de la plataforma del hoyo (`trees` de `courses.js`, r 0,6, h 2,5): tres rocas apiladas con cristales rosas y cian. Rebota la bola del salto del cometa. |
| `nocast_asteroide_*`, `nocast_anim_bob_asteroide_*` | Asteroides alrededor y por debajo; uno de cada tres se mece (`bob_amp`, `bob_period`). |
| `nofog_nocast_destellos` | Destellos de estrellas (octaedros de luz). |
| `nocast_cintas_arcoiris` | Tres cintas de arcoíris que serpentean de 6 a 11 m por debajo de la pista. |
| `nofog_nocast_arco_iris` | Un arco iris gigante en el cielo, por delante de la salida. |
| `nofog_nocast_cielo` | Cúpula de r 900 con nebulosas rosas, violetas y azules, una franja de galaxia y estrellas (`far` 1300). |
| `nofog_nocast_planeta_*`, `nofog_nocast_luna` | Planeta rosa con anillos, turquesa, naranja (detrás) y una luna. |

## Reglas

- **Ejes.** Un punto del juego (x, z) es (x, -z) en Blender. Al exportar, +Y queda arriba.
- **Cámara.** A menos de 4,5 m del contorno nada pasa de 0,55 m, salvo el asteroide del atajo. El script lo comprueba.
- **Presupuesto.** ~30k triángulos y ~1,5 MB.
- El motor pone las barandillas redondas de arcoíris (`src/game/render/assets/rainbowWalls.js`), sus postes
  (`wallCorners.js`), el looping, las rampas, los aceleradores, las estrellas que rebotan, los cometas, el polvo de
  estrellas, el pozo de los pits y el hoyo.
