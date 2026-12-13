// Constantes compartidas por las familias de muros del Paso M. Solo visual: la mitad de ancho
// sale de WALL_HALF (física) y no cambia. La altura nueva es ligeramente mayor que la de hoy.
import { WALL_HALF } from '../../physics.js';

/** Altura del cuerpo de los muros nuevos (hoy 0,32 m en course.js; +15 % a petición del usuario). */
export const WALL_BODY_H_NEW = 0.37;
/** Altura del cuerpo de hoy (referencia para el laboratorio). */
export const WALL_BODY_H_OLD = 0.32;
/** Grosor del remate. */
export const CAP_H = 0.06;
/** Mitad de ancho del muro (física). */
export { WALL_HALF };
