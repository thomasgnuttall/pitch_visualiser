/**
 * Beat loop configuration.
 *
 * Each entry maps a tala name (as shown in the dropdown) to:
 *   - file:  filename inside the /beats/ directory
 *   - tempo: default BPM of the original recording
 *
 * To add a new beat: drop the .wav into /beats/ and add an entry here.
 */
const BEATS = [
  { name: 'Bhajani',  file: 'bhajani.wav',  tempo: 140},
  { name: 'Alegrias',  file: 'alegrias.wav',  tempo: 160},
  { name: 'Tangos',  file: 'tangos.wav',  tempo: 170},
  { name: 'Bulerias',  file: 'bulerias.wav',  tempo: 180},
  { name: 'Teental',  file: 'teental.wav',  tempo: 180},
  { name: 'Ektaal',  file: 'ektaal.wav',  tempo: 130},
];
