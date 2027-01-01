# Wiki de Golf Cash Battle

Mapa de la documentación del proyecto. Cada página cubre un tema y enlaza con el código donde vive.

## Proyecto

- [Juego y economía](juego/reglas-y-economia.md): modos de juego, hoyos, niveles de mesa, comisión y reparto del bote.
- [Iconos](juego/iconos/index.md): set de iconos dibujados a mano en 3D, hoja numerada y cómo usarlos.
- [Arquitectura y stack](arquitectura/estructura-y-stack.md): tecnologías, carpetas de `src/` y cómo se conectan las partes.
- [Backend en Supabase](backend/supabase.md): tablas, funciones, Edge Functions, migraciones y configuración del panel.
- [Validación de golpes y antibots](backend/validacion-y-antibots.md): cómo el servidor comprueba cada tiro y cómo marca cuentas sospechosas.
- [Flujo de trabajo y despliegue](operacion/flujo-y-despliegue.md): ramas, PR, CI, Vercel, scripts y secretos.
- [Pendiente antes de dinero real](operacion/dinero-real-pendiente.md): lo que falta para cobrar a jugadores de verdad.
- [Bienvenida y tutorial](ftd/tutorial-bienvenida.md): popup tras verificar el email, tutorial por pasos y «Ver tutorial» en Ajustes (en curso).
- [Rediseño del decorado](ftd/assets-entorno-1a1.md): diseños, medidas, decisiones y pendientes (en curso). [Prompt para continuarlo](ftd/prompt-continuar-decorado.md).
- [La Ruleta (casino)](ftd/mapa-ruleta-casino.md): campo circular de ruleta europea dentro de un casino, giro dentro del juego y hoyo que nace en el bolsillo ganador.
- [El Gran Estadio](ftd/mapa-gran-estadio.md): hoyo 21 dentro de un estadio de fútbol de noche, modelo de Blender (en revisión).
- [La Estación Orbital](ftd/mapa-estacion-orbital.md): hoyo 22 en una estación espacial (tema `space`), modelo de Blender; solo en Mapas (en curso).
- [Islas en las Nubes](ftd/mapa-islas-en-las-nubes.md): hoyo 23 de islas flotantes con vacío y atajos (tema `skyIsles`), modelo de Blender; en Mapas y en las mesas.
- [La Galaxia Arcoíris](ftd/mapa-galaxia-arcoiris.md): hoyo 24, una sola cinta en espiral sobre el espacio (tema `galaxia`), modelo de Blender; en Mapas y en mesas.
- [El Gran Cañón](sdd/specs/gran-canon.md): hoyo 25, mesas de roca con tres rutas, tonel y molino (tema `granCanon`), modelo de Blender; en Mapas y en mesas. [Verificación](sdd/verifications/gran-canon-2026-12-24.md).
- [El Umbral Rúnico](ftd/mapa-umbral-runico.md): hoyo 26, ruinas rúnicas en un bosque de noche con portal de arco (tema `runas`), modelo de Blender; en Mapas y en mesas. [Verificación](sdd/verifications/umbral-runico-2026-12-25.md).
- [Salón Arcade](ftd/salon-arcade.md): hoyo 28, pinball flotando sobre una ciudad arcade (tema `neon` unificado, con sonido y música propios), modelo de Blender; en Mapas y en mesas. En curso: ver «Falta».
- La Mansión Encantada: hoyo 29, mansión encantada que se juega por fuera y por dentro (tema `mansion`), modelo de Blender; en Mapas y en mesas.
- [Los seis mapas en las mesas](ftd/mesas-seis-mapas.md): Galaxia, Gran Cañón, Umbral, Estanque, Arcade y Mansión entran en el sorteo; con [El Gran Cañón](ftd/mapa-gran-canon.md).
- [El Estanque de las Luciérnagas](ftd/mapa-estanque-luciernagas.md): hoyo 27, jardín de noche con un estanque koi en medio (tema `gardenNight`), modelo de Blender; en Mapas y en mesas.
- [El Barco del Kraken](ftd/mapa-barco-kraken.md): hoyo 30, barco pirata atacado por un kraken, con tentáculos que golpean por turnos y una brecha que se salta (tema `barco`), modelo de Blender; en Mapas y en mesas.
- [La Plaza de Las Ventas](ftd/mapa-plaza-ventas.md): hoyo 33, la plaza de toros de Madrid a escala con datos del catastro, solo en Mapas. [Verificación](sdd/verifications/plaza-de-las-ventas-2026-12-30-r2.md).
- [La Fortaleza de los Espectros](ftd/mapa-fortaleza.md): hoyo 31, prisión gótica en un océano helado, con dos rutas, péndulos y un hoyo que se traga almas (tema `fortaleza`), modelo de Blender; en Mapas y en mesas.
- [La Gran Operación](ftd/mapa-gran-operacion.md): hoyo 34, dentro de un paciente de quirófano, del asterisco al corazón, con tres rutas y pitidos de monitor (tema `operacion`), modelo de Blender; solo en Mapas. [Verificación](sdd/verifications/gran-operacion-2026-12-30.md).
- [Nürburgring corto](ftd/mapa-nurburgring-corto.md): segundo circuito del modo carrera, 9 turbos, entorno de Blender y ventana para elegir mapa en la sala.
- [Circuito Ángel Burgueño, entorno nuevo](ftd/mapa-burgueno-entorno.md): karting español rehecho en Blender, misma pista.
- [Spec: Circuito de Montmeló](sdd/specs/circuito-montmelo.md): tercer circuito del modo carrera, 406 m, 16 curvas y seis zonas (construido; falta probarlo en móvil y en sala). [Plan](sdd/plans/circuito-montmelo.md). [Verificación](sdd/verifications/circuito-montmelo-2027-01-01.md).
- [Conducción en el modo carrera](ftd/carrera-conduccion.md): mantener pulsado para avanzar, volante, rebote suave y cámara cercana (en curso).
- [Publicidad propia en los circuitos](ftd/carreras-publi-propia.md): carteles solo de Golf Cash Battle y sin pintadas en el asfalto.
- [Efectos de las bolas míticas](ftd/bolas-miticas-efectos.md): las cinco, con choques que se doblan sobre el muro; falta el visto bueno (en curso).
- [Efectos de las bolas legendarias](ftd/bolas-legendarias-efectos.md): objeto 3D en el hoyo; hechos Dragón Carmesí y Rey del Mes, falta el visto bueno (en curso).
- [Efectos de la bola que desaparecen](ftd/efectos-bola-desaparecen.md): sustituida; el control de rendimiento se retiró.
- [Pantalla de carga de Mapas](ftd/pantalla-carga-mapas.md): todas las tarjetas de Mapas se cargan enteras con progreso real y los efectos de la bola van siempre al máximo (en curso).
- [Retirar los mapas más sencillos](ftd/retirar-mapas-simples.md): fuera ocho hoyos; quedan 11, 8 en el sorteo.
- [Música de los mapas](ftd/musica-mapas.md): siete pistas grabadas, cinco por código y grada más alta en El Gran Estadio (en curso).
- [Banderín con el logo en todos los mapas](ftd/banderin-logo-todos-los-mapas.md): sin telas lisas ni a cuadros; fotos de Mapas regeneradas.
- [Suite de tests en menos de 30 s](ftd/suite-rapida.md): de 188 a unos 29 s sin quitar pruebas; lanzador propio.

## Gobierno y normas

- [Constitución](sdd/constitution.md): reglas no negociables del proyecto (stack, calidad, seguridad, accesibilidad, rendimiento).
- [Configuración SDD](sdd/config.yaml): comandos de prueba y verificación que usa el flujo SDD.
- [Spec: UI por pantallas](sdd/specs/ui-pantallas.md): hub de iconos, pantallas completas con router de pila y splash de marca (borrador).
- [Spec: Amigos y Mesas, grupo con conectados](sdd/specs/amigos-mesas-grupo-conectados.md): invitaciones de grupo en Amigos (Aceptar/Rechazar) y Mesas solo con amigos conectados (pendiente de revisión humana, escrita tras implementar).
- [Spec: El Umbral Rúnico](sdd/specs/umbral-runico.md): mapa de ruinas rúnicas con portales de arco y tema propio (aprobada). [Plan](sdd/plans/umbral-runico.md).
- [Plan: UI por pantallas](sdd/plans/ui-pantallas.md): router de pila, ciclo de vida de pantallas, hub 3D, splash, migración de `main.js` y tareas T001-T044 por fases.
- [Análisis: UI por pantallas](sdd/analysis/ui-pantallas.md): cruce de constitución, spec y plan antes de implementar; hallazgos H1-H6 y M1-M12 (aplicados al plan).
- [Pausa: cómo retomar la UI por pantallas](sdd/progress/ui-pantallas-pausa.md): estado, reglas de orquestación, brief de subagentes y prompt para retomar.
- [Decisiones del harness](harness/decisions.md): registro de decisiones de RSC.
- [Capas planas que parpadean (z-fighting)](harness/capas-planas-parpadeo.md): cómo separar alfombras, filetes y dibujos del suelo en los modelos de Blender; lo que se hace mal de primeras.
- [Plan de instalación](harness/installation-plan.md) y [perfil de usuario](harness/user-profile.md).

## Entrada de documentos

- `../raw/`: documentos sin procesar. Se añaden ahí y después se convierten en páginas de esta wiki.
- [Spec: seis mapas en las mesas](sdd/specs/mesas-seis-mapas.md): Galaxia, Gran Cañón, Umbral, Estanque, Arcade y Mansión en el sorteo (aprobada).
- [Spec: La Plaza de Las Ventas](sdd/specs/plaza-de-las-ventas.md): mapa en la plaza de toros de Madrid, del burladero a la Puerta Grande, con el hoyo fuera (construido; falta el visto bueno jugando).
- [Spec: La Tumba del Faraón](sdd/specs/tumba-faraon.md): mapa dentro de una pirámide, seis zonas, arenas movedizas y atajo de la cobra (construida). [Plan](sdd/plans/tumba-faraon.md). [Verificación](sdd/verifications/tumba-faraon-2026-12-31.md). [Ajustes](ftd/mapa-tumba-faraon-ajustes.md). [Imágenes](../attachments/tumba-faraon/README.md).
- [Spec: La Fortaleza de los Espectros](sdd/specs/fortaleza-espectros.md): mapa de fortaleza prisión gótica en un océano helado, siete zonas y dos rutas (hecha). [Plan](sdd/plans/fortaleza-espectros.md) y [diario](sdd/progress/fortaleza-espectros.md).
- [Spec: La Plaza de Las Ventas](sdd/specs/plaza-de-las-ventas.md): mapa de la plaza de toros, del burladero al hoyo tras la Puerta Grande (borrador, sin empezar).
