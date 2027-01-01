---
type: ftd
title: Ajustes de La Tumba del Faraón
description: Hoyo sin escarabajo ni destello, galería sin la banda marrón, rodeo con aceleradores y arena movediza que se traga la bola.
tags: [ftd, mapas, tumba]
timestamp: 2027-01-01T00:00:00Z
author: Chakets
branch: la-chaqueta-bionica-tumba-ajustes
status: in-progress
---
# Ajustes de La Tumba del Faraón

[Spec](../sdd/specs/tumba-faraon.md) · [Verificación del mapa](../sdd/verifications/tumba-faraon-2026-12-31.md)

## Intent
Cambios pedidos por Chakets tras jugar el mapa.

## Scope
- [x] Fuera el escarabajo al embocar y el rayo de sol, su charco de luz y sus motas. Se celebra con el confeti de los demás mapas.
- [x] Fuera la banda marrón junto al bordillo norte de la galería.
- [x] Fuera los dos búnkeres del rodeo; en su lugar, dos aceleradores (6,5 m/s): recta de entrada y bajada tras la ese.
- [x] Animación al caer en la arena movediza, también para los rivales.

Fuera: física, sonidos, música y los cuatro remolinos, que siguen igual.

## Decisiones
- **La banda** era el alma del bordillo (`comun.py`, `bordillo`): una recta de punta a punta sobre un suelo que baja a tramos, así
  que asomaba por encima de las piedras. Ahora se corta donde cambia la pendiente.
- **Arena movediza** (`swallowPose` en `arenasMovedizas.js`): 0,95 s en espiral hacia el centro, acompasada con los dos «glup» del
  sonido. Es solo dibujo: en la física la bola ya ha vuelto al sitio del golpe. Apuntar o tirar la corta. Con movimiento reducido
  baja sin dar vueltas.
- **`layer` en la ficha del acelerador:** sin él, en la vista general lo tapaba el césped del modelo.

## Evidence
- 3038 tests de 3038 y compilación en verde (2027-01-01, sobre la versión final). Móvil y partida con rivales: no comprobados.
- Modelo: 145.385 triángulos y 4,97 MB. Capturas de la galería, los aceleradores, la vista general y la bola hundiéndose, revisadas.
- Dificultad, 400 partidas simuladas, semilla 1: media 10,18; sin embocar 0,3 %.
- **Efecto secundario:** el rodeo pasa a usarse en el 92 % de las partidas (antes, 45 % con 6000) y el paso recto ya no ahorra golpes
  (-2,69, e.t. 0,71). Dejan de cumplirse AC4 y AC5 de la spec en las arenas. Pendiente de decisión de Chakets.
- `plano-medido.png` y `medidas.txt` son del trazado anterior.

## Next step
Decidir si se reequilibra el paso recto.
