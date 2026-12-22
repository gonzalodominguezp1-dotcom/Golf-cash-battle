# Ruta de las Cascadas (Blender)

Modelo del hoyo 24 **La Ruta de las Cascadas** (tema `cascadas`), hecho con un script bpy reproducible.
Sale en `public/models/ruta-blender.glb` y el hoyo lo carga con `model: { url, hide }` en `src/game/courses.js`.
Solo es dibujo: la física sigue en `courses.js`.

El modelo dibuja todo el escenario (oculta `floor`, `banks`, `water`, `walls`, `terrain`, `decor` y `backdrop` del
motor). El motor pone lo que mueve la física: rampas, rocas que rebotan, molino, tobogán de la cueva, bloques móviles,
arena, hielo y el hoyo.

## Regenerar

```bash
# 1. trazado del hoyo (courses.js -> layout.json): la física manda
node 01-TOOLS/blender/ruta/export_layout.mjs
# 2. modelo + glb + .blend (bpy 5.x como módulo, con shapely 2.1+; unos segundos)
python3 01-TOOLS/blender/ruta/build_ruta.py
```

Sin Blender instalado vale `pip install bpy==5.3.1 shapely` en un entorno de Python 3.13.
`ruta.blend` se sobrescribe en cada pasada: no lo edites a mano, cambia el script.
Cada vez que cambien el contorno, los muros, el agua, las terrazas o el hoyo en `courses.js`, hay que regenerar el glb.
Para verlo en el juego: `node scripts/hole-shots.mjs "La Ruta de las Cascadas" <carpeta>`.

## Qué hay en el glb

| Nodo | Qué es |
|---|---|
| `nocast_floor_field` | todo el suelo jugable en una sola malla (sin capas superpuestas, no parpadea): color por zona, tablas y la roseta del embudo, con la boca recortada |
| `vis_cliffs` | caras de los desniveles y cantiles hasta el valle |
| `vis_parapets`, `vis_wall_NN` | muros y pretiles; los de la escalera van por separado para transparentarse si tapan la bola |
| `nocast_anim_water_rios` | río, barranco y foso |
| `nocast_anim_water_fall_grandes`, `nocast_anim_water_fall_cortina` | cascadas y la cortina de la cueva |
| `nocast_foam`, `nocast_rainbow` | espuma y arcoíris del templo |
| `vis_rocks`, `vis_temple`, `vis_wood` | peñas, templo y columnas, troncos, postes y pilotes |
| `nocast_pines`, `nocast_valley`, `nocast_peaks` | pinar, valle y montañas |

Reglas: ejes del juego (x, z) = Blender (x, -z); +Y arriba al exportar. Sin Draco ni meshopt (`pack_glb` cuantiza
normales y colores, `KHR_mesh_quantization`). Las alturas salen de `levels` y `mounds` con la misma cuenta que
`render/terrain.js`. Presupuesto: ≤ 3 MB y ≤ 60.000 triángulos (hoy ~43k y ~2,2 MB).
