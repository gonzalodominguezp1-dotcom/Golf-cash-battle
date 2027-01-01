import { test } from 'node:test';
import { servidorIgualQueCliente } from './helpers/partida.js';
import { mitad } from './helpers/rivales.js';

// Repartido en dos ficheros (-a y -b) para que corran a la vez: entre los dos, todos los hoyos.
test('el servidor obtiene los mismos golpes que el cliente en todos los hoyos (mitad a)', () => servidorIgualQueCliente(mitad(0)));
