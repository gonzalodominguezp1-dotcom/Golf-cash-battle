# El Barco del Kraken (hoyo 30, índice 29)

## Intención
Mapa sobre un galeón pirata atacado por un kraken: salida en la proa, hoyo delante del timón en la popa.

## Alcance
- `mapsOnly`, al final de `COURSE_SLOTS`, como los últimos mapas.
- Trazado, tema, modelo de Blender y kraken según las referencias de `01-TOOLS/blender/barco/refs/`.
- Fuera: cambiar el reparto de partidas, migraciones y despliegue.

## Zonas
Proa (dos caminos), cubierta principal (esquivar tentáculos), brecha (saltar el tentáculo o cruzar por la pasarela), castillo de popa (subida y hoyo).

## Decisiones
- Reutilizar las mecánicas existentes (movers, rampas, niveles, agua) antes que añadir física nueva.

## Lista
- [ ] Trazado y mecánica
- [ ] Tema y modelo
- [ ] Tests (`pnpm test`)
- [ ] Golpes medidos con `difficulty-lab`
- [ ] Verificación jugando (la hace el usuario)
