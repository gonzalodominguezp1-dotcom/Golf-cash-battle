import { test } from 'node:test';
import { mitad, rivalesTerminan } from './helpers/rivales.js';

// Repartido en dos ficheros (-a y -b) para que corran a la vez: entre los dos, todos los hoyos.
test('los rivales pueden terminar cada hoyo (mitad a)', () => rivalesTerminan(mitad(0)));
