/**
 * Tanpura drone player: gapless-looping a tanpura sample with
 * tonic control via playbackRate.
 *
 * The source recording is in D.  Selecting a different tonic shifts
 * playbackRate by the appropriate semitone ratio.
 */
class TanpuraPlayer {
  constructor() {
    this._ctx      = null;
    this._buffer   = null;
    this._source   = null;
    this._gainNode = null;

    this._baseSemitone = 2;   // D = 2 semitones above C
    this._semitone     = 2;
    this._loaded  = false;
    this.isPlaying = false;
  }

  _ensureContext() {
    if (!this._ctx) {
      this._ctx = new (window.AudioContext || window.webkitAudioContext)();
      this._gainNode = this._ctx.createGain();
      this._gainNode.connect(this._ctx.destination);
    }
  }

  async load(url) {
    this.stop();
    this._ensureContext();

    const res = await fetch(url);
    const arrayBuf = await res.arrayBuffer();
    this._buffer = await this._ctx.decodeAudioData(arrayBuf);
    this._loaded = true;
  }

  play() {
    if (!this._loaded) return;
    if (this._ctx.state === 'suspended') this._ctx.resume();

    this._source = this._ctx.createBufferSource();
    this._source.buffer = this._buffer;
    this._source.loop = true;
    this._source.playbackRate.value = this._rate();
    this._source.connect(this._gainNode);
    this._source.start(0);
    this.isPlaying = true;
  }

  stop() {
    if (this._source) {
      try { this._source.stop(); } catch {}
      this._source.disconnect();
      this._source = null;
    }
    this.isPlaying = false;
  }

  toggle() {
    if (this.isPlaying) this.stop();
    else this.play();
  }

  /** Set tonic as semitones above C (0=C, 1=C#, 2=D, …, 11=B). */
  setTonic(semitone) {
    this._semitone = semitone;
    if (this._source) {
      this._source.playbackRate.value = this._rate();
    }
  }

  setVolume(value) {
    if (this._gainNode) this._gainNode.gain.value = value;
  }

  isLoaded() { return this._loaded; }

  _rate() {
    return Math.pow(2, (this._semitone - this._baseSemitone) / 12);
  }
}
