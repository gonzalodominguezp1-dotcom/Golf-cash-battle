---
type: spec
title: Spec — Los seis mapas de Mapas entran en las mesas
description: Qué y por qué para que los seis hoyos solo de Mapas salgan en las partidas de mesa.
tags: [sdd, spec]
timestamp: 2026-12-28T00:00:00Z
topic: sdd
slug: mesas-seis-mapas
branch: la-chaqueta-bionica-mesas
status: approved
---

# Spec — Los seis mapas de Mapas entran en las mesas

> Recoge la petición escrita del compañero de Gonzalo y su OK de publicación («Sí, publica», límite en 30 s) del
> 2026-12-28. Aprobó la petición y el resumen; el texto de esta spec no lo ha leído (ver la cola de decisiones).

## Problem & why
Seis mapas aprobados solo se pueden jugar en Mapas. Las partidas de mesa no los sortean.

## Cost of not building it
Las mesas siguen con ocho hoyos y los seis mapas nuevos no se juegan compitiendo.

## The cheapest alternative
Dejarlos en Mapas. No basta: el objetivo es jugarlos en mesa.

## Goals
- La Galaxia Arcoíris, El Gran Cañón, El Umbral Rúnico, El Estanque de las Luciérnagas, Salón Arcade y La Mansión
  Encantada salen en las partidas locales y online.

## Non-goals / out of scope
- Cambiar trazados, pares, máximos de golpes o gráficos.
- Cambiar el límite de 30 s o la lista de hoyos retirados.
- Pagos o partidas con dinero real durante las pruebas.

## Users & context
Jugadores que entran en una mesa, con bots en local o con otras personas online.

## What the user can do
Cualquier jugador que entra en una mesa puede recibir en el sorteo uno de estos seis hoyos y jugarlo entero.

## What result they get
El sorteo tiene 29 posiciones. Máximos: 20, 22, 20, 6, 10 y 25 golpes. El servidor valida los golpes de estos hoyos
igual que el juego.

## What it must respect
Los hoyos retirados no vuelven. Las partidas y el historial no se renumeran. El orden de publicación es web,
validación de hoyos y, solo cuando coinciden, base de datos.

## How it proves it
`pnpm test` y `pnpm build`; rondas de bots repetidas en la copia del servidor; mesas locales en el navegador; en
producción, la versión de la validación igual a la de la web y la lectura de la configuración. Evidencia en
[mesas-seis-mapas](../../ftd/mesas-seis-mapas.md).

## Behaviour
- Main path: el sorteo elige hoyos entre los no retirados, incluidos los seis; cada uno se juega y se valida.
- Edge cases: el desempate también puede tocar uno de los seis; quien no emboca a tiempo recibe el máximo.
- Error paths: si la validación no coincide con la web, el hoyo no se da por válido; por eso el orden de publicación.

## Acceptance criteria
- Given el juego, When se calcula el sorteo, Then tiene 29 posiciones y coincide con el del servidor.
- Given la migración, When se leen los máximos, Then son los del juego y los retirados no cambian.
- Given una ronda jugada en cualquiera de los seis, When el servidor la repite, Then da los mismos golpes.
- Given la publicación terminada, When se consulta la validación, Then su versión es la de la web.

## Points to clarify
- **suposición tomada** — el límite de 30 s se queda. *Base:* confirmado al publicar. *Riesgo:* en los tres mapas
  largos, quien juegue despacio se lleva el máximo.
