---
author: Chakets
branch: la-chaqueta-bionica-limpia-mapas
status: approved
---

# Retirar los ocho mapas más sencillos

## Problem & why
Zigzag, Bloques, La Herradura, Molinos de Noche, Las Tuberías, El Molino del Prado, El Abismo y Cyberpunk2078 quedan por debajo del nivel de los mapas nuevos.

## Cost of not building it
Las partidas siguen sorteando hoyos que se ven pobres al lado de los nuevos.

## The cheapest alternative
Sacarlos solo del sorteo y dejarlos en Mapas. Descartada: se pidió quitarlos del juego.

## Goals
Que el juego solo ofrezca los mapas trabajados.

## Non-goals / out of scope
Borrar motor, temas o decorado; añadir mapas nuevos.

## Users & context
Jugadores en Mapas, en práctica y en mesas.

## What the user can do
Elegir entre 11 mapas en Mapas y jugar partidas como hasta ahora.

## What result they get
Partidas y desempates sortean entre 8 huecos: 11, 15, 16, 17, 19, 20, 21 y 22.

## What it must respect
Los huecos no se renumeran (`null`) y el historial no cambia. Nada se despliega sin permiso.

## How it proves it
`pnpm test`, `pnpm build` y comprobación en el navegador por el usuario.

## Behaviour
Una mesa abierta con un hoyo retirado, en sus hoyos o en el desempate ya sorteado, se anula y devuelve la entrada. Migración, juego y `submit-hole` se despliegan a la vez.

## Acceptance criteria
- Mapas muestra 11 mapas, ninguno de los ocho.
- `retired_courses` coincide con los `null` de `COURSE_SLOTS`.
- La suite pasa entera y el juego compila.

## Points to clarify
Ninguno abierto. Aprobada por Chakets el 2026-12-26.
