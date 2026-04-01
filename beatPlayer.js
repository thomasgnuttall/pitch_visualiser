/**
 * Beat player: loops pre-recorded tala samples with tempo control.
 *
 * Uses a separate Audio element so it plays independently of the main
 * AudioEngine used for the pitch visualiser.  Tempo is changed via
 * playbackRate (pitch shifts proportionally — fine for percussion).
 */
class BeatPlayer {
  constructor() {
    this._audio = new Audio();
    this._audio.loop = true;
    this._audio.preservesPitch = false;

    this._baseTempo = 120;
    this._tempo     = 120;
    this._loaded    = false;
    this.isPlaying  = false;
  }

  /** Load a beat file from the /beats/ directory. */
  async load(filename, baseTempo) {
    this.stop();
    this._baseTempo = baseTempo;
    this._tempo     = baseTempo;
    this._audio.src = `/beats/${filename}`;
    this._audio.playbackRate = 1;

    await new Promise((resolve, reject) => {
      if (this._audio.readyState >= 2) return resolve();
      const onReady = () => { cleanup(); resolve(); };
      const onError = () => { cleanup(); reject(new Error('Beat load error')); };
      const cleanup = () => {
        this._audio.removeEventListener('canplaythrough', onReady);
        this._audio.removeEventListener('error', onError);
      };
      this._audio.addEventListener('canplaythrough', onReady);
      this._audio.addEventListener('error', onError);
    });

    this._loaded = true;
  }

  play() {
    if (!this._loaded) return;
    this._audio.playbackRate = this._tempo / this._baseTempo;
    this._audio.play().catch(() => {});
    this.isPlaying = true;
  }

  stop() {
    this._audio.pause();
    this._audio.currentTime = 0;
    this.isPlaying = false;
  }

  toggle() {
    if (this.isPlaying) this.stop();
    else this.play();
  }

  setTempo(bpm) {
    this._tempo = bpm;
    this._audio.playbackRate = this._tempo / this._baseTempo;
  }

  getTempo() { return this._tempo; }
  getBaseTempo() { return this._baseTempo; }
  isLoaded() { return this._loaded; }
}
