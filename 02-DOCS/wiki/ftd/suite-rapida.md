---
author: compañero (rama la-chaqueta-bionica)
branch: la-chaqueta-bionica-suite-rapida
status: hecho
---

# Suite de tests en menos de 30 segundos

## Intent
Que `pnpm test` entero baje de 30 s en el equipo del compañero (Ryzen 5 9600X, 6 núcleos) sin quitar semillas, hoyos, calidades ni reglas, y sin que el juego cambie en nada.

## Resultado

| | Antes (4774b059) | Ahora |
|---|---:|---:|
| Tiempo | 188 s (una medida, quizá con otra sesión a la vez) | 12 pasadas seguidas: 27,9-32,6 s, mediana 29,2 s; 7 por debajo de 30 s |
| Tests | 3038 | 3041, 0 fallos |

- Los núcleos van al 98-100 %. Lo que haga el resto del equipo se suma: con Chrome trabajando sube a 30-32 s; con otra suite a la vez, se dobla.
- Ensayo de fusión con `la-chaqueta-bionica` (1ac7adf2, Montmeló): 3053 tests, 0 fallos, 28,4-32,3 s. Solo chocan los dos sellos de versión; los regenera `pnpm run sync:functions`.
- En CI (menos núcleos) tarda más; el objetivo es el equipo local.

## Qué se ha hecho
1. **El código del juego hace menos trabajo para el mismo resultado.**
   - Física (`physics.js`, `replay.js`, `bots.js`): descartes por distancia antes de calcular, bola con todos sus campos desde el principio, sin crear arrays por paso. Una bola parada que nada puede tocar salta al siguiente golpe.
   - Árboles, rocas, nubes, muros y relieve: vértices compartidos, soldadura más rápida, esfera única para las nubes.
   - Música: lo que no cambia entre muestras se calcula una vez.
2. **Las pruebas no repiten montajes.** `tests/arboles-env.test.js` reúne los cinco ficheros de árboles (están en `tests/entorno/`), `tests/suelo-env.test.js` los de agua, peces y hierba, y `pista-juego` incluye los muros: comparten escena. Las de música miden la pista que calcula `audio.js`.
3. **Las pruebas del decorado no montan lo que no miran.** `buildEnvironment` acepta `{ plants, rocks, ground }`. El juego no los pasa nunca. `tests/entorno-sin-plantas.test.js` comprueba en todos los hoyos que lo demás sale idéntico.
4. **Lanzador propio**, `scripts/run-tests.mjs`: un proceso por fichero, como antes. Empieza por los más lentos y usa un tercio más de procesos que hilos. Un solo fichero: `pnpm test tests/courses.test.js`.

## Checklist
- [x] Juego idéntico: 2412 huellas (golpes, pistas, decorado y árboles, tres calidades) 76 sonidos y 500.000 pasos de carrera, comparados bit a bit con el código original: 0 distintos.
- [x] Ninguna prueba perdida: lista de nombres comparada con la original. Tres más: la guardia, y dos porque «rivales» y «servidor igual que cliente» van en mitades.
- [x] La guardia compara las cuatro combinaciones de opciones que usan las pruebas, y detecta fallos: con una tirada de menos en plantas o rocas, o de más en el suelo, falla.
- [x] El lanzador sale con error si falla una prueba o muere un fichero, y dice con qué código murió.
- [x] `pnpm run build` correcto.
- [x] Primera pasada sin tiempos guardados: 29,1-30,0 s (31,1 antes de añadir la lista de ficheros largos).
- [x] Revisión independiente (riesgo 1, un revisor): 0 defectos. Comparó física y repetición con el código original: 80.000 pasos y 3.840 golpes, 0 diferencias.
- [x] CI con Node 22: 3053 tests, 0 fallos. Las pruebas tardan 129 s y el flujo entero 2 min 47 s (antes, 10 min 32 s).
- [x] Ya fusionada con Montmeló (sello f4e5cd9c2bd3): 3053 tests, 0 fallos, 27,8 s; build y `pnpm audit` correctos.
- [x] `submit-hole` desplegada en producción (versión 27, sello f4e5cd9c2bd3, antes 2290d383eee2). Descargada después: igual que el repositorio. Sin sesión responde 401.

## Cambios en lo que se prueba
- Las pruebas de rocas, flores, peces, agua, hierba y decorado ya no montan árboles; algunas, tampoco rocas o suelo. Lo cubre la guardia.
- La guardia rota las calidades: cada hoyo se compara en una. Se pasó una vez entera (34 hoyos × 3 calidades) sin diferencias en plantas.
- «Servidor igual que cliente» pedía más de 150 golpes comprobados en total; ahora, más de 75 en cada mitad.

## Sin resolver
- **Muertes sueltas de procesos de Node, sin mensaje.** Vistas tres veces: `rock-env` con el código original, un script de comparación y `suelo-env` en una pasada. Esa pasada sale en rojo. No se repitió en 536 procesos sueltos bajo carga ni en 12 suites seguidas, y Windows no registra nada. Causa desconocida; si vuelve, el lanzador da el código de salida.

## Descartado (sin mejora medida)
Opciones de memoria de V8, caché de compilación, más o menos procesos sin ordenar, agrupar los 154 ficheros ligeros en 8 procesos (ahorra 1,2 s, pero 15 pruebas fallan al compartir estado), todo en un proceso (se colgaba), igualar la forma de los objetos de los hoyos.

## Vuelta atrás
`git revert -m 1 <fusión>` y volver a desplegar `submit-hole` desde ese estado. Sin migraciones.
