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
  { separator: '-- hindustani --' },
  { name: 'Bhajani',  file: 'bhajani.wav',  tempo: 140},
  { name: 'Ektaal',  file: 'ektaal.wav',  tempo: 130},
  { name: 'Teental',  file: 'teental.wav',  tempo: 180},
  { separator: '-- flamenco --' },
  { name: 'Rumbas',  file: 'rumbas.wav',  tempo: 105},
  { name: 'Alegrias',  file: 'alegrias.wav',  tempo: 160},
  { name: 'Tangos',  file: 'tangos.wav',  tempo: 170},
  { name: 'Bulerias',  file: 'bulerias.wav',  tempo: 180},
  { name: 'Palmas',  file: 'palmas.wav',  tempo: 110},
  { name: 'Perc Ensemble',  file: 'perc_ensemble.wav',  tempo: 110},
  { separator: '-- latin --' },
  { name: 'Bongos',  file: 'bongos.wav',  tempo: 110},
  { name: 'Congas',  file: 'congas.wav',  tempo: 110},
  { name: 'Shakers',  file: 'shaker.wav',  tempo: 110},
  { name: 'Guaguanco',  file: 'guaguanco.wav',  tempo: 120},
  { name: 'Mozambique',  file: 'mozambique.wav',  tempo: 120},
  { name: 'Mambo',  file: 'mambo.wav',  tempo: 160},
  { separator: '-- misc --' },
  { name: 'Fish Market',  file: 'fish_market.wav',  tempo: 100},
  { name: '70s Beat',  file: 'seventies.wav',  tempo: 108},
];
