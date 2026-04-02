/**
 * Beat player: loops pre-recorded tala samples with tempo control.
 *
 * Uses the Web Audio API AudioBufferSourceNode for sample-accurate
 * gapless looping.  Tempo is changed via playbackRate; a Tone.js
 * PitchShift node compensates so pitch stays constant.
 *
 * Chain: AudioBufferSourceNode ──► Tone.PitchShift ──► GainNode ──► Destination
 */
class BeatPlayer {
  constructor() {
    this._ctx        = null;
    this._buffer     = null;
    this._source     = null;
    this._gainNode   = null;
    this._pitchShift = null;

    this._baseTempo = 120;
    this._tempo     = 120;
    this._loaded    = false;
    this.isPlaying  = false;
  }

  _ensureContext() {
    if (!this._ctx) {
      this._ctx = Tone.getContext().rawContext;
      this._pitchShift = new Tone.PitchShift({ pitch: 0, windowSize: 0.08 });
      this._gainNode = this._ctx.createGain();
      // PitchShift output → GainNode → destination
      this._pitchShift.connect(Tone.getDestination());
      // We'll connect source → pitchShift.input.input (native node)
    }
  }

  async load(filename, baseTempo) {
    this.stop();
    this._ensureContext();

    this._baseTempo = baseTempo;
    this._tempo     = baseTempo;

    const res = await fetch(`/beats/${filename}`);
    const arrayBuf = await res.arrayBuffer();
    this._buffer = await this._ctx.decodeAudioData(arrayBuf);
    this._loaded = true;
  }

  play() {
    if (!this._loaded) return;
    Tone.start();

    const rate = this._tempo / this._baseTempo;

    this._source = this._ctx.createBufferSource();
    this._source.buffer = this._buffer;
    this._source.loop = true;
    this._source.playbackRate.value = rate;

    // Route through gain then into PitchShift
    this._source.connect(this._gainNode);
    this._gainNode.connect(this._pitchShift.input.input);

    this._pitchShift.pitch = -12 * Math.log2(rate);

    this._source.start(0);
    this.isPlaying = true;
  }

  stop() {
    if (this._source) {
      try { this._source.stop(); } catch {}
      this._source.disconnect();
      this._source = null;
    }
    if (this._gainNode) {
      this._gainNode.disconnect();
    }
    this.isPlaying = false;
  }

  toggle() {
    if (this.isPlaying) this.stop();
    else this.play();
  }

  setTempo(bpm) {
    this._tempo = bpm;
    const rate = this._tempo / this._baseTempo;
    if (this._source) {
      this._source.playbackRate.value = rate;
    }
    if (this._pitchShift) {
      this._pitchShift.pitch = -12 * Math.log2(rate);
    }
  }

  setVolume(value) {
    if (this._gainNode) this._gainNode.gain.value = value;
  }

  getTempo() { return this._tempo; }
  getBaseTempo() { return this._baseTempo; }
  isLoaded() { return this._loaded; }
}
