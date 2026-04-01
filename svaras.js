/**
 * Hindustani svara mapping.
 *
 * Svaras repeat every 1200 cents (one octave).
 * The tonic (Sa) is set by the user; all pitch values
 * are interpreted relative to it.
 */

const SVARAS = [
  { name: 'Sa',  cents: 0 },
  { name: 're',  cents: 100 },
  { name: 'Re',  cents: 200 },
  { name: 'ga',  cents: 300 },
  { name: 'Ga',  cents: 400 },
  { name: 'ma',  cents: 500 },
  { name: 'Ma',  cents: 600 },
  { name: 'Pa',  cents: 700 },
  { name: 'dha', cents: 800 },
  { name: 'Dha', cents: 900 },
  { name: 'ni',  cents: 1000 },
  { name: 'Ni',  cents: 1100 },
];

const SvaraUtils = {
  /**
   * Given an absolute pitch in cents and a tonic in cents,
   * return the svara name and octave label.
   */
  centsToSvara(cents, tonic) {
    const rel = cents - tonic;
    const octave = Math.floor(rel / 1200);
    let remainder = rel % 1200;
    if (remainder < 0) remainder += 1200;

    let closest = SVARAS[0];
    let minDist = Infinity;
    for (const s of SVARAS) {
      const d = Math.abs(s.cents - remainder);
      if (d < minDist) {
        minDist = d;
        closest = s;
      }
    }

    let label = closest.name;
    if (octave > 0) label += "'".repeat(octave);
    else if (octave < 0) label += ",".repeat(-octave);
    return label;
  },

  /**
   * Generate y-axis tick marks for a given pitch range.
   * Returns array of { cents, label } for every svara boundary.
   */
  generateTicks(minCents, maxCents, tonic) {
    const ticks = [];
    const startOctave = Math.floor((minCents - tonic) / 1200) - 1;
    const endOctave = Math.ceil((maxCents - tonic) / 1200) + 1;

    for (let oct = startOctave; oct <= endOctave; oct++) {
      for (const s of SVARAS) {
        const absCents = tonic + oct * 1200 + s.cents;
        if (absCents >= minCents - 50 && absCents <= maxCents + 50) {
          ticks.push({ cents: absCents, label: s.name });
        }
      }
    }

    return ticks;
  },
};
