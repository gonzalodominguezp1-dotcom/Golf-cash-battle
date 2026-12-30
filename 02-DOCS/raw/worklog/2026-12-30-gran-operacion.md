# 2026-12-30 · La Gran Operación

- Hecho: mapa completo y, tras la primera partida de la persona, revisión visual: compuerta visible desde dentro, muros del salto, bilis animada, órganos rehechos y entorno vivo.
- Segunda tanda: muros de un solo color, órganos y arterias separados con comprobador de cruces, animación del hoyo (un latido que sale hacia fuera; la primera versión, giratoria, se descartó) y salida circular.
- Causas: el asterisco entero se ocultaba con la bola dentro; los muros sueltos de `trazado.py` no se barrían en `campo.bordes`.
- Aprendido: con `hide: ['walls']`, un muro sin malla en el modelo es invisible. Hay prueba en `tests/operacion-mapa.test.js`.
- Pendiente: probarlo en un móvil real, commit y orden del índice con La Plaza de Las Ventas.
- Ficha: [mapa-gran-operacion](../../wiki/ftd/mapa-gran-operacion.md)
