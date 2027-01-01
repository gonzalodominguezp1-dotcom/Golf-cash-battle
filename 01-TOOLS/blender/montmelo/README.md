# Circuito de Montmeló (Blender) — Modo Carrera

Escenario del tercer circuito (`src/game/race/`). El trazado sale del plano numerado (`trace.py` → `layout.json`); la pista se
dibuja con `../karting/build_karting.py` y se reutilizan piezas de `../nurburgring/` y `../karting/build_burgueno.py`, sin tocarlos.

## Regenerar (Windows, Git Bash, Blender 5.2)

`<deps>` y `<tmp>` son carpetas temporales fuera del repo.

```bash
B="C:/Program Files/Blender Foundation/Blender 5.2"
# 1. dependencias, aparte de Blender (su Python es 3.13 y ya trae numpy)
"$B/5.2/python/bin/python.exe" -m pip install --target <deps> --only-binary=:all: --no-deps shapely pillow
# 2. modelo -> public/models/montmelo-blender.glb y montmelo.blend (~5 s)
"$B/blender.exe" --background --factory-startup --python-exit-code 1 --python 01-TOOLS/blender/montmelo/build_montmelo.py -- \
  --deps <deps> --tmp <tmp> --zonas <tmp>/MONTMELO_ZONES.js </dev/null
# 3. imágenes de comprobación (sin --vistas salen todas menos la cenital)
"$B/blender.exe" --background 01-TOOLS/blender/montmelo/montmelo.blend --python 01-TOOLS/blender/montmelo/render_montmelo.py -- \
  --out <tmp>/r --vistas portada,cenital,aire_E,juego_12 --ancho 1200 </dev/null
# 4. orden de las capas del suelo
node --test tests/race-capas-turbo.test.js
```

- `montmelo.blend` se sobrescribe: cambia el script, no el .blend.
- El script escribe las **zonas** (donde el motor no planta nada). Si mueves algo, cópialas a `MONTMELO_ZONES` (`raceCourse.js`).
- Para si algo pisa la pista, si algo alto queda a menos de 2,5 m de su borde o si dos huellas se montan (`Plano.reserva`).
  La excepción es el pórtico de meta.

## Qué hay

- **A. Recta:** tribuna principal con cubierta blanca, gradas V, J, K, E y F, boxes de 12 garajes con torre, paddock con masía.
- **B. Curvas 1-3:** gradas T1 y A, grava clara, pinar. **C. 4-6:** praderas con público, gradas L y M.
- **D. 7-9:** gradas S y N, pinar y la pradera de la bajada. **E. Estadio:** gradas curvas B, G y C alrededor de la 12.
- **F. 14-16:** gradas H e I, pantalla y pianos rojo y blanco (las barreras van en azul y blanco para distinguirlos).
- **Alrededor:** carretera, naves, campos, colinas bajas, sierra al fondo, dirigible, globos y helicóptero.

`atlas_montmelo.py` pinta los rótulos: español y publicidad solo de Golf Cash Battle. Las alturas del suelo son las de
Nürburgring (campo, asfalto, césped segado, pintura, grava).

## Medidas

Las imprime el script: 81.046 triángulos (48.421 sin `lod1_`), 34 nodos (29 sin `lod1_`) y un GLB de 2,75 MB. No hay medida de fotogramas por segundo.
