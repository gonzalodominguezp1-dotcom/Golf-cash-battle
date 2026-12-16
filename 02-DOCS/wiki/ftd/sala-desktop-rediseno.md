---
title: Sala en escritorio: rediseño completo (flujo y estados)
status: in-progress
date: 2026-12-16
author: Chakets (la-chaqueta-bionica)
branch: la-chaqueta-bionica
---

# Sala en escritorio: rediseño completo

## Trabajo a resolver (ux)

- **Quién:** jugador habitual, con amigos conectados. Puede llegar sin sala, con invitaciones o ya dentro de un grupo.
- **Trabajo:** formar un grupo con amigos, quedar «Listo» y arrancar la búsqueda de partida; o unirse a la sala abierta de un amigo.
- **Hecho cuando:** el grupo está completo y listo (o la persona está en una sala de un amigo) y lo ve en pantalla.
- **Riesgo:** bajo (no mueve dinero por sí misma). Salir de una sala o expulsar a alguien sí es destructivo: ya tiene confirmación.

## Decisiones aprobadas

1. Botón «Crear sala» cuando no hay sala (usa `parties.create()`, como `src/screens/maps.js`). Sin él la pantalla no tiene ninguna acción posible.
2. Contenido en columna centrada de unos 1280 px; el fondo sigue cubriendo toda la ventana.
3. Vacío de «Buscar sala» con acceso a Amigos. La búsqueda sigue limitada a amigos conectados, sin salas públicas.

## Mapa de flujo

| # | Paso (en palabras de la persona) | Pantalla / zona | Acción principal | Estados al llegar | Salida |
| --- | --- | --- | --- | --- | --- |
| 1 | Entro a Sala | Pantalla completa | Crear sala / Buscar | sin sala, con invitaciones, en grupo, bloqueada | Lobby (botón de volver) |
| 2 | Creo mi sala | Escenario | Crear sala | sin sala | Cancelar: no hay nada que deshacer |
| 3 | Invito a un amigo | Escenario, hueco «+» | Invitar | solo, con huecos libres, llena (sin «+») | Cerrar el diálogo |
| 4 | Acepto una invitación | Invitaciones (arriba del escenario) | Unirse | invitación pendiente, sala llena al aceptar | No |
| 5 | Mis amigos quedan | Asientos | Listo | esperando, todos listos (halo) | Salir de la sala |
| 6 | Elijo mesa | Mesa del grupo (fichas) | Elegir mesa | sin mesa, mesa elegida | Cambiar de mesa |
| 7 | Arranco la búsqueda | Barra inferior | Buscar partida | todos listos | Cancelar búsqueda |
| 8 | Me uno a la sala de un amigo | Panel lateral «Buscar sala» | Unirse | cargando, con salas, vacío, error | Actualizar |

## Matriz de estados (escritorio)

Vacío = sin datos todavía. N/A permitido. Cada celda es el comportamiento que hay que cumplir.

| Zona | Por defecto | Cargando | Vacío (nuevo) | Error | Sin permiso / bloqueada | Desbordamiento |
| --- | --- | --- | --- | --- | --- | --- |
| Cabecera | «Sala» + estado | N/A | «Sin sala» | N/A | N/A | Nombre largo: truncado con texto completo |
| Escenario sin sala | Asientos fantasma + «Crear sala» | N/A | Invitaciones recibidas arriba si las hay | Aviso en el escenario | Invitados: sin «Crear» ni «+» | N/A |
| Escenario solo | Asiento propio + «+» | N/A | N/A | N/A | N/A | N/A |
| Escenario esperando | Asientos con «Listo» | N/A | N/A | Aviso de sala (`last_error`) | N/A | Nombres largos truncados |
| Escenario todos listos | Halo y «Buscar partida» | N/A | N/A | Aviso | N/A | N/A |
| Escenario llena | Asientos llenos, sin «+» | N/A | N/A | N/A | N/A | N/A |
| Mesa del grupo | Fichas de mesa | N/A | N/A | N/A | Solo líder cambia la mesa | N/A |
| Buscar sala | Lista de salas de amigos | Dos filas esqueleto (tras ~300 ms) | «Ningún amigo tiene sala con plazas» + acceso a Amigos | «No se pudo buscar» + «Actualizar» (si había lista, se queda la anterior) | N/A | Muchas salas: lista con desplazamiento |
| Bloqueada (invitado o sin nombre) | Motivo y botón de acción | N/A | N/A | N/A | Explica quién puede activarla | N/A |

## Lista de comprobación

Cada casilla se marca solo con la prueba observada en «Evidencia».

- [ ] El flujo del mapa tiene salida (volver) en cada paso. Prueba: revisión del mapa.
- [x] «Crear sala» aparece sin sala, solo con nombre y solo en modo sala. Prueba: `tests/sala-crear.test.js` (pasa).
- [x] «+» no aparece en sala llena ni sin sala. Prueba: `tests/screen-sala.test.js` existente (pasa).
- [x] La búsqueda de salas sigue limitada a amigos. Prueba: `tests/sala-rules.test.js` existente (pasa); no se tocó la búsqueda.
- [x] «Buscar sala» vacío enlaza a Amigos y el enlace tiene listener tras repintar. Prueba: `tests/sala-crear.test.js` (pasa).
- [ ] Estados de «Buscar sala»: cargando (esqueleto) y error con «Actualizar» como reintento. Pendiente: hoy solo existe el texto de carga y de error; falta el esqueleto.
- [x] Escritorio ≥900 px: columna centrada ≤1280 px, zonas explícitas, sin escalonado, envoltorios vacíos ocultos. Prueba: `tests/layout-desktop-sala.test.js` (pasa). Falta la comprobación visual de la persona.
- [x] Móvil sin cambios en CSS. Prueba: `tests/layout-desktop-sala.test.js` («fuera de su @media») y `tests/layout-desktop-lobby.test.js` (pasan). Falta la comprobación visual de la persona.
- [ ] Movimiento reducido para animaciones nuevas. Pendiente: no hay animaciones nuevas todavía (el esqueleto de carga queda por hacer).

## Evidencia

- `pnpm exec node --test tests/layout-desktop-sala.test.js tests/layout-desktop-lobby.test.js tests/screen-sala.test.js` → 42 pass, 0 fail (tras el CSS de rejilla).
- `pnpm exec node --test tests/screen-sala.test.js tests/layout-desktop-sala.test.js tests/sala-rules.test.js tests/sala-sql.test.js` → 60 pass, 0 fail (tras «Crear sala» y el enlace).
- `pnpm exec node --test tests/sala-crear.test.js` → 2 pass, 0 fail.
- `pnpm test` completo: un único fallo en `tests/rock-env.test.js` (test de la roca, sin relación con la sala) que tarda más de 110 s; se ejecuta aparte para ver su resultado real.

## Siguiente paso

1. `Explore`: confirmar qué selectores fija `tests/screen-sala.test.js` antes de cambiar markup.
2. Test de rejilla de escritorio en rojo, luego el CSS (`developer`, TDD).
3. Markup de «Crear sala» y del estado vacío de «Buscar sala».
4. `pnpm test` y build; comprobación visual de la persona en 1920×1080, 1280×720 y 900×700, y móvil 390×844.
