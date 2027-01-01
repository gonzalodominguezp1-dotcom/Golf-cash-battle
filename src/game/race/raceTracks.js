// Circuitos del modo carrera, en el orden en que salen (Mapas y la ventana de la sala). Solo datos ligeros: lo usan las
// pantallas sin cargar los trazados (raceCourse.js). Los textos van en src/screens/texts/race.js.
export const MONTMELO_ID = 'montmelo';
export const NURBURGRING_ID = 'nurburgring-corto';
export const BURGUENO_ID = 'angel-burgueno';

export const RACE_TRACKS = [
  { id: MONTMELO_ID, name: 'Circuito de Montmeló', preview: 'courses/carrera-montmelo.webp' },
  { id: NURBURGRING_ID, name: 'Nürburgring corto', preview: 'courses/carrera-nurburgring.webp' },
  { id: BURGUENO_ID, name: 'Circuito Ángel Burgueño', preview: 'courses/carrera-karting.webp' },
];

/** id válido, o el Burgueño: es el único circuito que conocen las versiones anteriores (en una sala no mandan circuito). */
export function raceTrackId(id) {
  return RACE_TRACKS.some((t) => t.id === id) ? id : BURGUENO_ID;
}

// Circuito que la sala trae marcado en su ventana: el de «Jugar con amigos» de Mapas o el de la última carrera en sala.
let preselected = null;
export function preselectRaceTrack(id) { preselected = raceTrackId(id); }
/** null si aún no se ha elegido ninguno. */
export function preselectedRaceTrack() { return preselected; }
