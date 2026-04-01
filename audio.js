/**
 * Audio engine: HTMLAudioElement for reliable transport + time tracking,
 * routed through a Tone.js PitchShift node for independent speed/pitch control.
 *
 * Chain: HTMLAudioElement ──► MediaElementAudioSourceNode ──► Tone.PitchShift ──► Destination
 *
 * HTMLAudioElement.playbackRate changes both speed and pitch.
 * PitchShift.pitch is held at (transpose − 12·log₂(rate)) so the rate-induced
 * pitch change is cancelled and only the user's transpose offset is audible.
 *
 * Using HTMLAudioElement (rather than Tone.Player) gives us a reliable
 * .currentTime that needs no manual clock arithmetic, and an `ended` event
 * that fires only at natural track end with no race conditions.
 */

class AudioEngine {
  constructor() {
    this._audioEl = new Audio();
    // Disable browser-side pitch preservation — PitchShift handles it.
    this._audioEl.preservesPitch = false;

    this._pitchShift  = null;   // Tone.PitchShift, created once
    this._mediaSource = null;   // MediaElementAudioSourceNode, created once
    this._blobUrl     = null;

    this.isPlaying   = false;
    this._rate       = 1.0;
    this._transpose  = 0;

    this.loopEnabled = false;
    this.loopStart   = 0;
    this.loopEnd     = 0;
    this.duration    = 0;

    this.onTimeUpdate = null;
    this.onEnded      = null;
    this._rafId       = null;

    // `ended` only fires at natural track end, never when .pause()/.stop() is called.
    this._audioEl.addEventListener('ended', () => {
      if (!this.isPlaying) return;
      this.isPlaying = false;
      this._stopTick();
      if (this.onEnded) this.onEnded();
    });
  }

  // ── Initialisation ────────────────────────────────────────────────────────

  _ensureNodes() {
    if (this._pitchShift) return;

    const rawCtx = Tone.getContext().rawContext;

    this._pitchShift = new Tone.PitchShift({ pitch: 0, windowSize: 0.1 });
    this._pitchShift.toDestination();

    // MediaElementAudioSourceNode can only be created once per element.
    this._mediaSource = rawCtx.createMediaElementSource(this._audioEl);

    // Effect.input is a Tone.Gain wrapper; Effect.input.input is the native
    // GainNode underneath it.  Native .connect() requires a native AudioNode.
    this._mediaSource.connect(this._pitchShift.input.input);
  }

  // ── Loading ───────────────────────────────────────────────────────────────

  async loadFile(file) {
    const arrayBuffer = await file.arrayBuffer();
    await this.loadArrayBuffer(arrayBuffer);
  }

  async loadArrayBuffer(arrayBuffer) {
    this._ensureNodes();
    this.stop();

    if (this._blobUrl) URL.revokeObjectURL(this._blobUrl);
    this._blobUrl = URL.createObjectURL(new Blob([arrayBuffer]));
    this._audioEl.src = this._blobUrl;

    // Wait for enough metadata to read .duration
    await new Promise((resolve, reject) => {
      if (this._audioEl.readyState >= 1) {
        this.duration = this._audioEl.duration;
        return resolve();
      }
      const onMeta  = () => { cleanup(); this.duration = this._audioEl.duration; resolve(); };
      const onError = () => { cleanup(); reject(new Error('Audio load error')); };
      const cleanup = () => {
        this._audioEl.removeEventListener('loadedmetadata', onMeta);
        this._audioEl.removeEventListener('error', onError);
      };
      this._audioEl.addEventListener('loadedmetadata', onMeta);
      this._audioEl.addEventListener('error', onError);
    });
  }

  // ── Transport ─────────────────────────────────────────────────────────────

  play(fromTime) {
    if (!this._blobUrl) return;

    // Tone.start() resumes the AudioContext and is safe to call repeatedly.
    Tone.start();

    if (fromTime !== undefined) {
      this._audioEl.currentTime = Math.max(0, Math.min(fromTime, this.duration));
    }

    this._audioEl.playbackRate   = this._rate;
    this._pitchShift.pitch       = this._effectivePitch();

    this._audioEl.play().catch(() => {});
    this.isPlaying = true;
    this._stopTick();   // cancel any stale tick before starting a fresh one
    this._startTick();
  }

  pause() {
    if (!this.isPlaying) return;
    this._audioEl.pause();
    this.isPlaying = false;
    this._stopTick();
  }

  stop() {
    this._audioEl.pause();
    this._audioEl.currentTime = 0;
    this.isPlaying = false;
    this._stopTick();
  }

  seek(time) {
    const t = Math.max(0, Math.min(time, this.duration));
    this._audioEl.currentTime = t;
    if (this.onTimeUpdate) this.onTimeUpdate(t);
  }

  // ── Settings ──────────────────────────────────────────────────────────────

  setLoop(enabled, start, end) {
    this.loopEnabled = enabled;
    this.loopStart   = start || 0;
    this.loopEnd     = end   || this.duration;
  }

  setPlaybackRate(rate) {
    this._rate = rate;
    this._audioEl.playbackRate = rate;
    if (this._pitchShift) this._pitchShift.pitch = this._effectivePitch();
  }

  setTranspose(semitones) {
    this._transpose = semitones;
    if (this._pitchShift) this._pitchShift.pitch = this._effectivePitch();
  }

  getCurrentTime() {
    return this._audioEl.currentTime;
  }

  // ── Internal ──────────────────────────────────────────────────────────────

  _effectivePitch() {
    return this._transpose - 12 * Math.log2(this._rate);
  }

  _startTick() {
    const tick = () => {
      if (!this.isPlaying) return;

      const t = this._audioEl.currentTime;

      // Region loop: seek back to start once we pass the end boundary
      if (this.loopEnabled && this.loopEnd > this.loopStart && t >= this.loopEnd) {
        this._audioEl.currentTime = this.loopStart;
        if (this.onTimeUpdate) this.onTimeUpdate(this.loopStart);
        this._rafId = requestAnimationFrame(tick);
        return;
      }

      if (this.onTimeUpdate) this.onTimeUpdate(t);
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  _stopTick() {
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }
}
