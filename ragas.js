/**
 * Popular Hindustani ragas and their svaras.
 * Svaras are the union of aroha + avaroha.
 * Notation: Sa Pa (invariant), Re/re, Ga/ga, Ma/ma, Dha/dha, Ni/ni
 *   uppercase = shuddha, lowercase = komal, Ma = shuddha, ma = tivra
 */
const RAGAS = [
  { name: 'Yaman',             svaras: ['Sa', 'Re', 'Ga', 'Ma', 'Pa', 'Dha', 'Ni'] },
  { name: 'Bilaval',           svaras: ['Sa', 'Re', 'Ga', 'ma', 'Pa', 'Dha', 'Ni'] },
  { name: 'Bhairav',           svaras: ['Sa', 're', 'Ga', 'ma', 'Pa', 'dha', 'Ni'] },
  { name: 'Bhairavi',          svaras: ['Sa', 're', 'ga', 'ma', 'Pa', 'dha', 'ni'] },
  { name: 'Khamaj',            svaras: ['Sa', 'Re', 'Ga', 'ma', 'Pa', 'Dha', 'ni'] },
  { name: 'Asavari',           svaras: ['Sa', 'Re', 'ga', 'ma', 'Pa', 'dha', 'ni'] },
  { name: 'Kafi',              svaras: ['Sa', 'Re', 'ga', 'ma', 'Pa', 'Dha', 'ni'] },
  { name: 'Bhimpalasi',        svaras: ['Sa', 'Re', 'ga', 'ma', 'Pa', 'Dha', 'ni'] },
  { name: 'Malkauns',          svaras: ['Sa', 'ga', 'ma', 'dha', 'ni'] },
  { name: 'Darbari Kanada',    svaras: ['Sa', 'Re', 'ga', 'ma', 'Pa', 'dha', 'ni'] },
  { name: 'Ahir Bhairav',      svaras: ['Sa', 're', 'Ga', 'ma', 'Pa', 'Dha', 'ni'] },
  { name: 'Marwa',             svaras: ['Sa', 're', 'Ga', 'Ma', 'Dha', 'Ni'] },
  { name: 'Purvi',             svaras: ['Sa', 're', 'Ga', 'Ma', 'Pa', 'dha', 'Ni'] },
  { name: 'Todi',              svaras: ['Sa', 're', 'ga', 'Ma', 'Pa', 'dha', 'Ni'] },
  { name: 'Kedar',             svaras: ['Sa', 'Re', 'Ga', 'ma', 'Ma', 'Pa', 'Dha', 'Ni'] },
  { name: 'Hameer',            svaras: ['Sa', 'Re', 'Ga', 'ma', 'Ma', 'Pa', 'Dha', 'Ni'] },
  { name: 'Bihag',             svaras: ['Sa', 'Re', 'Ga', 'ma', 'Ma', 'Pa', 'Dha', 'Ni'] },
  { name: 'Bhupali',           svaras: ['Sa', 'Re', 'Ga', 'Pa', 'Dha'] },
  { name: 'Shivranjani',       svaras: ['Sa', 'Re', 'ga', 'Pa', 'Dha'] },
  { name: 'Bageshri',          svaras: ['Sa', 'Re', 'ga', 'ma', 'Pa', 'Dha', 'ni'] },
  { name: 'Des',               svaras: ['Sa', 'Re', 'Ga', 'ma', 'Pa', 'Dha', 'ni', 'Ni'] },
  { name: 'Brindavani Sarang', svaras: ['Sa', 'Re', 'ma', 'Pa', 'Ni'] },
  { name: 'Alhaiya Bilaval',   svaras: ['Sa', 'Re', 'Ga', 'ma', 'Pa', 'Dha', 'ni', 'Ni'] },
  { name: 'Patdeep',           svaras: ['Sa', 'Re', 'ga', 'ma', 'Pa', 'Dha', 'Ni'] },
  { name: 'Shyam Kalyan',      svaras: ['Sa', 'Re', 'Ga', 'ma', 'Ma', 'Pa', 'Dha', 'Ni'] },
  { name: 'Jaunpuri',          svaras: ['Sa', 'Re', 'ga', 'ma', 'Pa', 'dha', 'ni'] },
  { name: 'Chandrakauns',      svaras: ['Sa', 'ga', 'ma', 'dha', 'Ni'] },
  { name: 'Jaijaivanti',       svaras: ['Sa', 'Re', 'ga', 'Ga', 'ma', 'Pa', 'Dha', 'ni', 'Ni'] },
  { name: 'Miyan ki Malhar',   svaras: ['Sa', 'Re', 'ga', 'ma', 'Pa', 'Dha', 'dha', 'ni'] },
  { name: 'Yaman Kalyan',      svaras: ['Sa', 'Re', 'Ga', 'ma', 'Ma', 'Pa', 'Dha', 'Ni'] },
];
