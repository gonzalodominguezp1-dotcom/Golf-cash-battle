---
author: ejecutor (developer) por encargo del orquestador
branch: chaqueta-ajustes-sala
status: in-progress
---
# Ajustes de sala: acceso desde el hub y textos de premio en móvil

## Intent
La persona quiere que JUGAR no cambie nunca de función y que el acceso a la sala sea una pestaña unida a un borde dorado. Además, los textos de premio en Mesas y en emparejamiento se ven mal en móvil.

## Scope
1. Hub: sin sala, JUGAR normal. Con sala (2+ miembros), borde dorado alrededor de JUGAR y encima una pestaña «Sala» (icono de grupo + texto) que va a `#/sala`. JUGAR sigue yendo a Mesas. Archivos: `src/screens/hub.js`, `hub.css`, `texts/hub.js`.
2. Textos de premio en móvil: Mesas (`tables.js`, `style.css`) y emparejamiento (`matchmaking.js`, `style.css`). Principal arriba, secundario debajo.
- Fuera de alcance: tarea 3, el rediseño de `sala.js`/`sala.css` (lo apunta el orquestador).

## Checklist
- [x] Test rojo del hub (pestaña, JUGAR intacto, borde, ≥44 px, foco, ocultar al deshacer la sala)
- [x] Hub: pestaña y borde implementados
- [x] Test rojo de estructura de premio en Mesas y emparejamiento
- [x] Mesas: premio arriba, bote y puestos debajo en móvil (≤560 px)
- [x] Emparejamiento: nota dividida en principal y secundario, apilada en móvil
- [x] `decisions.md` «Hub (C)» actualizado
- [ ] Comprobación visual de la persona (móvil vertical y horizontal, escritorio)

## Decisión de jerarquía
Principal = «Gana hasta X monedas» (la cifra que motiva a jugar; ya era la línea grande de la tarjeta). Secundario = bote y 2.º/3.º puesto.

## Evidence
- RED: `tests/screen-hub.test.js` fallaba con «la pestaña existe en el DOM» y sin regla `outline: 4px solid #ffd34d` en `.hub-play-slot--room`. Tests nuevos de Mesas y emparejamiento fallaban (sin `mm-pot-note-main`, sin media móvil).
- GREEN: `pnpm exec node --test tests/screen-hub.test.js tests/screen-tables.test.js tests/screen-matchmaking.test.js` en verde. Totales de `pnpm test` y `pnpm run build` en el informe del ejecutor.
