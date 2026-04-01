/**
 * Canvas-based pitch curve renderer with scrolling, zooming,
 * playhead, and selection overlay.
 */

class PitchRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    // Data
    this.pitchData = [];       // [{ time, cents }]
    this.tonic = 0;

    // View state
    this.viewStartTime = 0;    // left edge in seconds
    this.viewDuration = 30;    // visible window in seconds
    this.totalDuration = 0;
    this.minCents = 0;
    this.maxCents = 1200;

    // Layout constants
    this.MARGIN_LEFT = 55;
    this.MARGIN_RIGHT = 20;
    this.MARGIN_TOP = 10;
    this.MARGIN_BOTTOM = 30;

    // Waveform overlay
    this._waveformPeaks = null;  // Float32Array of peak amplitudes (one per bucket)
    this._waveformDuration = 0;
    this.showWaveform = false;

    // Active svaras (those with prominent gridlines); Sa and Pa on by default
    this.activeSvaras = new Set(['Sa', 'Pa']);
    this._tickHits = [];   // [{baseName, y}] — rebuilt each draw for click detection

    // Playhead
    this.playheadTime = 0;

    // Selection
    this.selection = null;     // { start, end } in seconds

    // Interaction state
    this._isSelecting = false;
    this._selectAnchor = 0;
    this._dragDistance = 0;
    this._mouseDownX = 0;
    this._isPanning = false;
    this._panStartX = 0;
    this._panStartTime = 0;

    // Lazy rendering: only draw visible data
    this._animFrame = null;

    this._setupResize();
    this._setupInteraction();
  }

  _setupResize() {
    const ro = new ResizeObserver(() => this._resize());
    ro.observe(this.canvas.parentElement);
    this._resize();
  }

  _resize() {
    const parent = this.canvas.parentElement;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = parent.clientWidth * dpr;
    this.canvas.height = parent.clientHeight * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawWidth = parent.clientWidth;
    this.drawHeight = parent.clientHeight;
    this.requestDraw();
  }

  _setupInteraction() {
    this.canvas.addEventListener('mousedown', (e) => this._onMouseDown(e));
    this.canvas.addEventListener('mousemove', (e) => this._onMouseMove(e));
    window.addEventListener('mouseup', (e) => this._onMouseUp(e));
    this.canvas.addEventListener('wheel', (e) => this._onWheel(e), { passive: false });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _xToTime(x) {
    const plotW = this.drawWidth - this.MARGIN_LEFT - this.MARGIN_RIGHT;
    return this.viewStartTime + ((x - this.MARGIN_LEFT) / plotW) * this.viewDuration;
  }

  _timeToX(t) {
    const plotW = this.drawWidth - this.MARGIN_LEFT - this.MARGIN_RIGHT;
    return this.MARGIN_LEFT + ((t - this.viewStartTime) / this.viewDuration) * plotW;
  }

  _centsToY(c) {
    const plotH = this.drawHeight - this.MARGIN_TOP - this.MARGIN_BOTTOM;
    return this.MARGIN_TOP + plotH - ((c - this.minCents) / (this.maxCents - this.minCents)) * plotH;
  }

  _yToCents(y) {
    const plotH = this.drawHeight - this.MARGIN_TOP - this.MARGIN_BOTTOM;
    const plotB = this.drawHeight - this.MARGIN_BOTTOM;
    return this.minCents + ((plotB - y) / plotH) * (this.maxCents - this.minCents);
  }

  _hitTestLabel(y) {
    for (const hit of this._tickHits) {
      if (Math.abs(y - hit.y) < 8) return hit.baseName;
    }
    return null;
  }

  _onMouseDown(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Click on svara label to toggle
    if (e.button === 0 && x < this.MARGIN_LEFT) {
      const baseName = this._hitTestLabel(y);
      if (baseName) {
        if (this.activeSvaras.has(baseName)) this.activeSvaras.delete(baseName);
        else this.activeSvaras.add(baseName);
        this.requestDraw();
        return;
      }
    }

    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      // Middle-click or Alt+drag: pan
      e.preventDefault();
      this._isPanning = true;
      this._panStartX = x;
      this._panStartTime = this.viewStartTime;
      this.canvas.style.cursor = 'grabbing';
      return;
    }

    if (e.button === 2) {
      // Right-click drag: pan
      this._isPanning = true;
      this._panStartX = x;
      this._panStartTime = this.viewStartTime;
      this.canvas.style.cursor = 'grabbing';
      return;
    }

    if (x < this.MARGIN_LEFT) return;

    if (e.button === 0) {
      // Left click: start selection (drag to select region)
      this._isSelecting = true;
      this._selectAnchor = this._xToTime(x);
      this.selection = { start: this._selectAnchor, end: this._selectAnchor };
      this._dragDistance = 0;
      this._mouseDownX = x;
    }
  }

  _onMouseMove(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Pointer cursor when hovering over a svara label
    if (x < this.MARGIN_LEFT && !this._isPanning && !this._isSelecting) {
      this.canvas.style.cursor = this._hitTestLabel(y) ? 'pointer' : '';
    } else if (!this._isPanning) {
      this.canvas.style.cursor = '';
    }

    if (this._isPanning) {
      const plotW = this.drawWidth - this.MARGIN_LEFT - this.MARGIN_RIGHT;
      const dt = -((x - this._panStartX) / plotW) * this.viewDuration;
      this.viewStartTime = Math.max(0, Math.min(
        this._panStartTime + dt,
        this.totalDuration - this.viewDuration
      ));
      this.requestDraw();
      if (this.onUserScroll) this.onUserScroll();
      if (this.onViewChange) this.onViewChange();
      return;
    }

    if (this._isSelecting) {
      this._dragDistance = Math.abs(x - this._mouseDownX);
      const t = this._xToTime(x);
      this.selection = {
        start: Math.min(this._selectAnchor, t),
        end: Math.max(this._selectAnchor, t),
      };
      this.selection.start = Math.max(0, this.selection.start);
      this.selection.end = Math.min(this.totalDuration, this.selection.end);
      this.requestDraw();
      if (this.onSelectionChange) this.onSelectionChange(this.selection);
    }
  }

  _onMouseUp(e) {
    if (this._isPanning) {
      this._isPanning = false;
      this.canvas.style.cursor = '';
      return;
    }

    if (this._isSelecting) {
      this._isSelecting = false;
      if (this._dragDistance < 4) {
        // It was a click, not a drag — seek to that position
        this.selection = null;
        if (this.onSelectionChange) this.onSelectionChange(null);
        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const t = this._xToTime(x);
        if (this.onSeek) this.onSeek(Math.max(0, Math.min(t, this.totalDuration)));
      } else if (this.selection && Math.abs(this.selection.end - this.selection.start) < 0.05) {
        this.selection = null;
        if (this.onSelectionChange) this.onSelectionChange(null);
      }
    }
  }

  _onWheel(e) {
    e.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Normalise to pixels (deltaMode 1 = lines, 2 = pages)
    const scale = e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? 400 : 1;
    const dx = e.deltaX * scale;
    const dy = e.deltaY * scale;

    if (e.ctrlKey || e.metaKey) {
      // Ctrl/Cmd + scroll: horizontal zoom around cursor
      const pivotTime = this._xToTime(x);
      const factor    = dy > 0 ? 1.12 : 0.89;
      const newDur    = Math.max(2, Math.min(this.viewDuration * factor, this.totalDuration));
      const ratio     = (pivotTime - this.viewStartTime) / this.viewDuration;
      this.viewStartTime = Math.max(0, Math.min(
        pivotTime - ratio * newDur,
        this.totalDuration - newDur
      ));
      this.viewDuration = newDur;
    } else if (e.shiftKey) {
      // Shift + scroll: vertical zoom around cursor pitch
      const pivotCents = this._yToCents(y);
      const factor     = dy > 0 ? 1.08 : 0.93;
      const range      = this.maxCents - this.minCents;
      const newRange   = Math.max(100, Math.min(range * factor, 6000));
      const ratio      = (pivotCents - this.minCents) / range;
      this.minCents    = pivotCents - ratio * newRange;
      this.maxCents    = this.minCents + newRange;
    } else {
      // Plain scroll: deltaX → pan time axis, deltaY → pan pitch axis
      if (Math.abs(dx) > 0) {
        const scrollX = (dx / 100) * this.viewDuration * 0.2;
        this.viewStartTime = Math.max(0, Math.min(
          this.viewStartTime + scrollX,
          this.totalDuration - this.viewDuration
        ));
        if (this.onUserScroll) this.onUserScroll();
      }
      if (Math.abs(dy) > 0) {
        const scrollY = (dy / 100) * (this.maxCents - this.minCents) * 0.2;
        this.minCents += scrollY;
        this.maxCents += scrollY;
      }
    }

    this.requestDraw();
    if (this.onViewChange) this.onViewChange();
  }

  setData(pitchData, totalDuration) {
    this.pitchData = pitchData;
    this.totalDuration = totalDuration;

    // Compute pitch range from data
    let min = Infinity, max = -Infinity;
    for (const p of pitchData) {
      if (p.cents < min) min = p.cents;
      if (p.cents > max) max = p.cents;
    }

    if (min === Infinity) {
      min = 0; max = 1200;
    }

    const padding = (max - min) * 0.1 || 100;
    this.minCents = min - padding;
    this.maxCents = max + padding;

    // Initial view: show all or first 30 seconds
    this.viewStartTime = 0;
    this.viewDuration = Math.min(30, totalDuration);

    this.requestDraw();
    if (this.onViewChange) this.onViewChange();
  }

  /**
   * Set pre-computed waveform peak data for background rendering.
   * @param {Float32Array} peaks  – absolute peak amplitude per bucket (0..1)
   * @param {number} duration     – total audio duration in seconds
   */
  setWaveform(peaks, duration) {
    this._waveformPeaks = peaks;
    this._waveformDuration = duration;
    this.requestDraw();
  }

  setTonic(tonic) {
    this.tonic = tonic;
    this.requestDraw();
  }

  setPlayhead(time) {
    this.playheadTime = time;
    this.requestDraw();
  }

  clearSelection() {
    this.selection = null;
    this.requestDraw();
    if (this.onSelectionChange) this.onSelectionChange(null);
  }

  zoomIn() {
    const mid = this.viewStartTime + this.viewDuration / 2;
    this.viewDuration = Math.max(2, this.viewDuration * 0.7);
    this.viewStartTime = Math.max(0, mid - this.viewDuration / 2);
    this.requestDraw();
    if (this.onViewChange) this.onViewChange();
  }

  zoomOut() {
    const mid = this.viewStartTime + this.viewDuration / 2;
    this.viewDuration = Math.min(this.totalDuration, this.viewDuration * 1.4);
    this.viewStartTime = Math.max(0, Math.min(mid - this.viewDuration / 2, this.totalDuration - this.viewDuration));
    this.requestDraw();
    if (this.onViewChange) this.onViewChange();
  }

  zoomFit() {
    this.viewStartTime = 0;
    this.viewDuration = this.totalDuration;
    this.requestDraw();
    if (this.onViewChange) this.onViewChange();
  }

  zoomYIn() {
    const mid = (this.minCents + this.maxCents) / 2;
    const newRange = Math.max(100, (this.maxCents - this.minCents) * 0.7);
    this.minCents = mid - newRange / 2;
    this.maxCents = mid + newRange / 2;
    this.requestDraw();
  }

  zoomYOut() {
    const mid = (this.minCents + this.maxCents) / 2;
    const newRange = Math.min(6000, (this.maxCents - this.minCents) * 1.4);
    this.minCents = mid - newRange / 2;
    this.maxCents = mid + newRange / 2;
    this.requestDraw();
  }

  zoomYFit() {
    if (this.pitchData.length === 0) return;
    let min = Infinity, max = -Infinity;
    for (const p of this.pitchData) {
      if (p.cents < min) min = p.cents;
      if (p.cents > max) max = p.cents;
    }
    const padding = (max - min) * 0.1 || 100;
    this.minCents = min - padding;
    this.maxCents = max + padding;
    this.requestDraw();
  }

  scrollTo(time) {
    this.viewStartTime = Math.max(0, Math.min(time, this.totalDuration - this.viewDuration));
    this.requestDraw();
    if (this.onViewChange) this.onViewChange();
  }

  /** Follow the playhead: keep it in view */
  followPlayhead(time) {
    const margin = this.viewDuration * 0.1;
    if (time > this.viewStartTime + this.viewDuration - margin) {
      this.viewStartTime = time - this.viewDuration * 0.2;
    } else if (time < this.viewStartTime + margin) {
      this.viewStartTime = time - this.viewDuration * 0.8;
    }
    this.viewStartTime = Math.max(0, Math.min(this.viewStartTime, this.totalDuration - this.viewDuration));
  }

  requestDraw() {
    if (this._animFrame) return;
    this._animFrame = requestAnimationFrame(() => {
      this._animFrame = null;
      this.draw();
    });
  }

  draw() {
    const ctx = this.ctx;
    const w = this.drawWidth;
    const h = this.drawHeight;

    ctx.clearRect(0, 0, w, h);

    const plotL = this.MARGIN_LEFT;
    const plotR = w - this.MARGIN_RIGHT;
    const plotT = this.MARGIN_TOP;
    const plotB = h - this.MARGIN_BOTTOM;
    const plotW = plotR - plotL;
    const plotH = plotB - plotT;

    const visStart = this.viewStartTime;
    const visEnd   = this.viewStartTime + this.viewDuration;

    // Background
    ctx.fillStyle = '#06001e';
    ctx.fillRect(0, 0, w, h);

    // --- Selection highlight ---
    if (this.selection) {
      const x1 = Math.max(plotL, this._timeToX(this.selection.start));
      const x2 = Math.min(plotR, this._timeToX(this.selection.end));
      if (x2 > x1) {
        ctx.fillStyle = 'rgba(89, 195, 195, 0.08)';
        ctx.fillRect(x1, plotT, x2 - x1, plotH);
        ctx.strokeStyle = 'rgba(89, 195, 195, 0.35)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(x1, plotT); ctx.lineTo(x1, plotB);
        ctx.moveTo(x2, plotT); ctx.lineTo(x2, plotB);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // --- Waveform background ---
    if (this.showWaveform && this._waveformPeaks && this._waveformDuration > 0) {
      const peaks   = this._waveformPeaks;
      const numBuckets = peaks.length;
      const bucketDur  = this._waveformDuration / numBuckets;

      // Map visible time range to bucket indices
      const bStart = Math.max(0, Math.floor(visStart / bucketDur));
      const bEnd   = Math.min(numBuckets - 1, Math.ceil((visStart + this.viewDuration) / bucketDur));

      // Downsample if more buckets than pixels
      const visibleBuckets = bEnd - bStart + 1;
      const bStep = Math.max(1, Math.floor(visibleBuckets / (plotW * 2)));

      const midY = plotT + plotH / 2;

      ctx.beginPath();
      // Upper half (positive)
      for (let b = bStart; b <= bEnd; b += bStep) {
        const t = (b + 0.5) * bucketDur;
        const x = this._timeToX(t);
        const amp = peaks[b];
        const y = midY - amp * (plotH / 2);
        if (b === bStart) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      // Lower half (mirror, walk backwards)
      for (let b = Math.min(bEnd, bStart + Math.floor(visibleBuckets / bStep) * bStep); b >= bStart; b -= bStep) {
        const t = (b + 0.5) * bucketDur;
        const x = this._timeToX(t);
        const amp = peaks[b];
        const y = midY + amp * (plotH / 2);
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(120, 180, 255, 0.09)';
      ctx.fill();
    }

    // --- Y-axis: svara grid lines and labels ---
    const ticks = SvaraUtils.generateTicks(this.minCents, this.maxCents, this.tonic);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = '14px VT323, Courier New, monospace';

    this._tickHits = [];

    for (const tick of ticks) {
      const y = this._centsToY(tick.cents);
      if (y < plotT || y > plotB) continue;

      const baseName = tick.label.replace(/[',]/g, '');
      const isActive = this.activeSvaras.has(baseName);
      const isSa     = baseName === 'Sa';
      const isPa     = baseName === 'Pa';

      // Grid line
      if (isActive) {
        ctx.strokeStyle = isSa ? 'rgba(255, 215, 0, 0.45)' : 'rgba(89, 195, 195, 0.25)';
        ctx.lineWidth   = isSa ? 1.5 : 1;
      } else {
        ctx.strokeStyle = 'rgba(155, 79, 209, 0.06)';
        ctx.lineWidth   = 1;
      }
      ctx.beginPath();
      ctx.moveTo(plotL, y);
      ctx.lineTo(plotR, y);
      ctx.stroke();

      // Label
      ctx.fillStyle = isActive
        ? (isSa ? '#ffd700' : '#59c3c3')
        : '#3a1a6a';
      ctx.fillText(tick.label, plotL - 6, y);

      this._tickHits.push({ baseName, y });
    }

    // --- X-axis: time labels ---
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#3a1a6a';
    ctx.font = '11px VT323, Courier New, monospace';

    const timeStep = this._niceTimeStep(this.viewDuration, plotW);
    const tStart = Math.ceil(this.viewStartTime / timeStep) * timeStep;
    for (let t = tStart; t <= this.viewStartTime + this.viewDuration; t += timeStep) {
      const x = this._timeToX(t);
      if (x < plotL || x > plotR) continue;

      // Short tick mark
      ctx.strokeStyle = 'rgba(155, 79, 209, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, plotB);
      ctx.lineTo(x, plotB + 4);
      ctx.stroke();

      // Label
      ctx.fillText(this._formatTime(t), x, plotB + 6);
    }

    // --- Pitch curve ---
    // Binary search to find visible data range (lazy rendering)
    let lo = this._bisectLeft(this.pitchData, visStart) - 1;
    let hi = this._bisectRight(this.pitchData, visEnd) + 1;
    lo = Math.max(0, lo);
    hi = Math.min(this.pitchData.length - 1, hi);

    // Determine pixel-level downsampling for large datasets
    const visibleCount = hi - lo + 1;
    const step = Math.max(1, Math.floor(visibleCount / (plotW * 2)));

    // Build path once, draw twice (glow layer + crisp layer) — avoids costly shadowBlur
    const GAP_THRESHOLD = 0.15; // seconds - gap detection
    ctx.beginPath();
    let drawing = false;
    let prevTime = -Infinity;

    for (let i = lo; i <= hi; i += step) {
      const p = this.pitchData[i];
      const x = this._timeToX(p.time);
      const y = this._centsToY(p.cents);

      if (p.time - prevTime > GAP_THRESHOLD || !drawing) {
        ctx.moveTo(x, y);
        drawing = true;
      } else {
        ctx.lineTo(x, y);
      }
      prevTime = p.time;
    }

    // Glow pass (wide, semi-transparent)
    ctx.strokeStyle = 'rgba(244, 91, 105, 0.25)';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Crisp pass
    ctx.strokeStyle = '#f45b69';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // --- Playhead ---
    const phX = this._timeToX(this.playheadTime);
    if (phX >= plotL && phX <= plotR) {
      // Glow pass
      ctx.strokeStyle = 'rgba(255, 215, 0, 0.2)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(phX, plotT);
      ctx.lineTo(phX, plotB);
      ctx.stroke();

      // Crisp pass
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(phX, plotT);
      ctx.lineTo(phX, plotB);
      ctx.stroke();

      // Triangle marker
      ctx.fillStyle = '#ffd700';
      ctx.beginPath();
      ctx.moveTo(phX - 5, plotT);
      ctx.lineTo(phX + 5, plotT);
      ctx.lineTo(phX, plotT + 8);
      ctx.closePath();
      ctx.fill();
    }

    // --- Plot border ---
    ctx.strokeStyle = 'rgba(155, 79, 209, 0.15)';
    ctx.lineWidth = 1;
    ctx.strokeRect(plotL, plotT, plotW, plotH);
  }

  _bisectLeft(arr, time) {
    let lo = 0, hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid].time < time) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  _bisectRight(arr, time) {
    let lo = 0, hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid].time <= time) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  _niceTimeStep(duration, plotWidth) {
    const minPixelsBetween = 80;
    const maxTicks = plotWidth / minPixelsBetween;
    const raw = duration / maxTicks;
    const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
    for (const s of steps) {
      if (s >= raw) return s;
    }
    return 600;
  }

  _formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = seconds - m * 60;
    return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
  }

  /** Scrollbar: returns { ratio, thumbRatio } */
  getScrollInfo() {
    if (!this.totalDuration) return { ratio: 0, thumbRatio: 1 };
    return {
      ratio: this.viewStartTime / Math.max(0.001, this.totalDuration - this.viewDuration),
      thumbRatio: Math.min(1, this.viewDuration / this.totalDuration),
    };
  }
}
