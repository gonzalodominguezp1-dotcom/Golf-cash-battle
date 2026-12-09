# Circuito de karting (Blender) — Modo Carrera

Modelo visual del circuito **Ángel Burgueño** para el Modo Carrera (`src/game/race/`). Sale de la foto aérea del
circuito: la línea central está calcada a mano en `trace.py` (píxeles de la foto, en el sentido de las flechas).

## Regenerar

```bash
# 1. trazado: línea central suavizada -> layout.json (Blender) y src/game/race/kartTrack.data.js (física y bots)
python3 01-TOOLS/blender/karting/trace.py                 # pip install numpy shapely
python3 01-TOOLS/blender/karting/trace.py --png overlay.png foto.jpg   # comprobar el calco sobre la foto
# 2. modelo + glb + .blend (~10 s)
blender -b -P 01-TOOLS/blender/karting/build_karting.py --
python3 01-TOOLS/blender/karting/build_karting.py --render <carpeta>  # con el módulo bpy de PyPI; vista aérea (Cycles)
```

`karting.blend` se sobrescribe en cada pasada: cambia el script, no el .blend.

## Medidas

- Escala 0,065 m por píxel de la foto: 228 m de vuelta, 2,1 m de ancho, ~65 x 40 m.
- Las barreras rojas y blancas están sobre los muros de la física (contorno e isla de `kartTrack.data.js`), ±0,15 m y
  0,34 m de alto. Los pianos (rojo/blanco y azul/blanco donde la foto los tiene azules) salen en las curvas de radio
  < 4,5 m y son solo dibujo.
- La meta (muestra 0 de la línea central) tiene pórtico con cartel META y semáforo; la parrilla son 8 casillas justo
  después. La calle de boxes, los garajes, los edificios, el aparcamiento, la carretera y los focos son decorado.
- El juego oculta su suelo, laterales, muros, terreno y decorado (`hide` en `raceCourse.js`); quedan el cielo y las
  montañas del tema `meadowDay`. Sin Draco ni meshopt; texturas JPEG. ~1,8 MB, ~28k triángulos.
