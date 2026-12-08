# Selva (Blender)

Modelo visual del hoyo **La Selva Esmeralda** (tema `jungle`), hecho con un script bpy reproducible.
Sale en `public/models/selva-blender.glb`, que el hoyo carga con `model: { url, hide, zones }` en `src/game/courses.js`.
Solo es dibujo: la física sigue en `courses.js`.

Blender hace **solo el césped del campo y las estructuras complejas**. Muros, rampa, arena, agua (con sus orillas),
laterales de la maqueta, terreno, árboles, plantas y antorchas los pone el motor con sus propios assets
(`hide: ['floor']`: solo se oculta su césped).

## Regenerar

```bash
# 1. trazado del hoyo (courses.js -> layout.json): la física manda
node 01-TOOLS/blender/selva/export_layout.mjs            # o: ... "La Selva Esmeralda"
# 2. modelo + glb + .blend + zones.json (bpy 5.x como módulo; ~3 s)
python3 01-TOOLS/blender/selva/build_selva.py
# con imágenes de comprobación (Cycles CPU, ~1 min por vista); --heights {nodo: y} sube cada estructura a la
# altura del terreno del motor (sin él quedan en y = 0 sobre un plano a -0.95)
python3 01-TOOLS/blender/selva/build_selva.py --render /tmp/selva --only-render overview,tee,top,back [--heights h.json]
```

Con Blender instalado: `blender -b -P 01-TOOLS/blender/selva/build_selva.py -- [opciones]`.
`selva.blend` se sobrescribe en cada pasada: no lo edites a mano, cambia el script.
Si mueves una estructura (constantes `TEMPLE`, `ARCH`, `COLUMNS`, `HEADS` del script), copia el `zones.json` nuevo a
`model.zones` en courses.js: el motor no planta árboles ni rocas dentro y allana el terreno donde pone `flat`.

## Qué hay en el glb

| Nodo | Qué es |
|---|---|
| `nocast_floor` | césped a cuadros de 1 m sobre el outline, y = 0, con huecos exactos en los polígonos `lava` (water) y en la copa (radio 0.24): el motor pone ahí su agua y sus orillas |
| `vis_bridge` | puente de madera arqueado sobre el paso seco del río (`model.bridges` de courses.js): el tablero sigue `y = h·sin(π·t)` al mm (el motor sube la bola con la misma función); largueros enrasados, pilotes y barandilla con pasamanos a y + 0.58 (la bola pasa por debajo). El césped lleva un hueco bajo el tablero |
| `vis_struct_*` | templo, arco, columnas, cabezas de piedra y bloques; origen en el centro de la base (y = 0) y zócalo enterrado 1.5 m: el motor los asienta en su terreno |

Reglas: ejes del juego (x, z) = Blender (x, -z); +Y arriba al exportar. Sin Draco ni meshopt (la CSP no deja wasm):
el script cuantiza normales (BYTE, `KHR_mesh_quantization`) y colores (UNSIGNED_BYTE). Presupuesto: ≤ 3 MB y ≤ ~60k
triángulos. Las estructuras van fuera del outline (su huella, con 0.5 m de margen, en `model.zones`): a menos de 4.5 m del contorno nada pasa de ~0.6 m (la cámara de
seguimiento va hasta ~4 m por detrás de la bola), lo alto al fondo y nada en el río del motor (x 14..20).
