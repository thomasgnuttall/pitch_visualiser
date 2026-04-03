/**
 * Main application: wires together file loading, renderer, audio engine,
 * scrollbar, and transport controls.
 *
 * When an audio file is loaded, it is sent to the Flask backend which:
 *   1. Separates vocals with Demucs
 *   2. Extracts predominant pitch with Melodia
 *   3. Normalises to the given tonic (Hz) in cents mod 1200
 * The returned vocals audio is used for playback; the pitch CSV populates
 * the visualiser.
 */

(function () {
  // --- DOM refs ---
  const audioInput        = document.getElementById('audio-input');
  const audioFilename     = document.getElementById('audio-filename');
  const cacheTrigger      = document.getElementById('cache-trigger');
  const cacheMenu         = document.getElementById('cache-menu');
  const tonicSelect       = document.getElementById('tonic-select');
  const ragaSelect        = document.getElementById('raga-select');
  const modelSelect       = document.getElementById('model-select');
  const separateToggle    = document.getElementById('separate-toggle');
  const transposeSelect   = document.getElementById('transpose-select');
  const speedSlider       = document.getElementById('speed-slider');
  const speedLabel        = document.getElementById('speed-label');
  const octaveFixToggle   = document.getElementById('octave-fix-toggle');
  const smoothToggle      = document.getElementById('smooth-toggle');
  const waveformToggle    = document.getElementById('waveform-toggle');
  const smoothSigma       = document.getElementById('smooth-sigma');
  const processBtn        = document.getElementById('process-btn');
  const processStatus     = document.getElementById('process-status');
  const canvas            = document.getElementById('pitch-canvas');
  const noDataMsg         = document.getElementById('no-data-msg');
  const processingOverlay = document.getElementById('processing-overlay');
  const processingStage   = document.getElementById('processing-stage');
  const processingDetail  = document.getElementById('processing-detail');
  const playBtn           = document.getElementById('play-btn');
  const stopBtn           = document.getElementById('stop-btn');
  const loopBtn           = document.getElementById('loop-btn');
  const timeDisplay       = document.getElementById('time-display');
  const zoomInBtn         = document.getElementById('zoom-in');
  const zoomOutBtn        = document.getElementById('zoom-out');
  const zoomFitBtn        = document.getElementById('zoom-fit');
  const zoomYInBtn        = document.getElementById('zoom-y-in');
  const zoomYOutBtn       = document.getElementById('zoom-y-out');
  const zoomYFitBtn       = document.getElementById('zoom-y-fit');
  const selInfo           = document.getElementById('selection-info');
  const selStart          = document.getElementById('sel-start');
  const selEnd            = document.getElementById('sel-end');
  const selDuration       = document.getElementById('sel-duration');
  const clearSelBtn       = document.getElementById('clear-selection');
  const scrollThumb       = document.getElementById('scrollbar-thumb');
  const scrollTrack       = document.getElementById('scrollbar-track');

  // --- Beat player DOM refs ---
  const beatSelect     = document.getElementById('beat-select');
  const beatToggle     = document.getElementById('beat-toggle');
  const beatTempoDown  = document.getElementById('beat-tempo-down');
  const beatTempoUp    = document.getElementById('beat-tempo-up');
  const beatTempoDisp  = document.getElementById('beat-tempo-display');
  const beatVolume     = document.getElementById('beat-volume');

  // --- Tanpura DOM refs ---
  const tanpuraToggle = document.getElementById('tanpura-toggle');
  const tanpuraTonic  = document.getElementById('tanpura-tonic');
  const tanpuraVolume = document.getElementById('tanpura-volume');

  // --- Instances ---
  const renderer       = new PitchRenderer(canvas);
  const audio          = new AudioEngine();
  const beatPlayer     = new BeatPlayer();
  const tanpuraPlayer  = new TanpuraPlayer();

  // --- Theme cycling on title click ---
  document.querySelector('header h1').addEventListener('click', () => {
    cycleTheme();
    renderer.requestDraw();
  });

  // --- Waveform peak computation ---
  async function computeWaveformPeaks(arrayBuffer, numBuckets) {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const decoded  = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    const channel  = decoded.getChannelData(0);
    const bucketSize = Math.ceil(channel.length / numBuckets);
    const peaks = new Float32Array(numBuckets);
    for (let b = 0; b < numBuckets; b++) {
      let max = 0;
      const start = b * bucketSize;
      const end   = Math.min(start + bucketSize, channel.length);
      for (let i = start; i < end; i++) {
        const abs = Math.abs(channel[i]);
        if (abs > max) max = abs;
      }
      peaks[b] = max;
    }
    audioCtx.close();
    return { peaks, duration: decoded.duration };
  }

  let rawPitchData = [];     // as returned by server (mod-1200)
  let pitchData    = [];     // what the renderer sees (may be unwrapped)
  let hasAudio     = false;
  let hasPitch     = false;
  let isFollowing  = true;
  let pendingFile  = null;
  let processing   = false;

  // --- Cache dropdown ---
  async function populateCacheDropdown() {
    try {
      const res     = await fetch('/cache');
      const entries = await res.json();

      cacheMenu.innerHTML = '';
      if (entries.length === 0) {
        cacheTrigger.style.display = 'none';
        return;
      }
      cacheTrigger.style.display = '';

      for (const e of entries) {
        const item  = document.createElement('div');
        item.className = 'cache-item';

        const label = document.createElement('button');
        label.className = 'cache-item-label';
        label.textContent = `${e.filename}  (Sa = ${e.tonicHz.toFixed(2)} Hz, ${e.frames.toLocaleString()} frames)`;
        label.addEventListener('click', () => loadCacheEntry(e.audioHash, e.tonicKey));

        const del = document.createElement('button');
        del.className = 'cache-item-delete';
        del.textContent = '✕';
        del.title = 'Remove from cache';
        del.addEventListener('click', async (ev) => {
          ev.stopPropagation();
          await fetch(`/cache/${e.audioHash}/${e.tonicKey}`, { method: 'DELETE' });
          populateCacheDropdown();
        });

        item.appendChild(label);
        item.appendChild(del);
        cacheMenu.appendChild(item);
      }
    } catch { /* server may not be ready yet */ }
  }

  // Toggle menu open/close
  cacheTrigger.addEventListener('click', () => {
    cacheMenu.classList.toggle('hidden');
  });

  // Close menu when clicking outside
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#cache-dropdown')) {
      cacheMenu.classList.add('hidden');
    }
  });

  async function loadCacheEntry(audioHash, tonicKey) {
    cacheMenu.classList.add('hidden');
    showOverlay('Loading from cache\u2026', '');
    try {
      const res  = await fetch(`/load/${audioHash}/${tonicKey}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || res.statusText);

      updateOverlay('Loading audio\u2026', '');
      const vocalsRes = await fetch(data.audioUrl);
      const arrayBuf  = await vocalsRes.arrayBuffer();
      await audio.loadArrayBuffer(arrayBuf);
      hasAudio = true;
      updateButtons();

      computeWaveformPeaks(arrayBuf, 4000).then(({ peaks, duration }) => {
        renderer.setWaveform(peaks, duration);
      }).catch(() => {});

      updateOverlay('Rendering pitch curve\u2026', '');
      applyPitchData(parsePitchCsv(data.pitchCsv));
      buildTransposeDropdown(parseFloat(tonicKey));
      noDataMsg.style.display = 'none';

      hideOverlay();
      processStatus.textContent = `Loaded from cache — ${pitchData.length.toLocaleString()} frames`;
    } catch (err) {
      hideOverlay();
      processStatus.textContent = 'Cache load failed: ' + err.message;
    }
  }

  populateCacheDropdown();

  // --- File selection ---
  audioInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    pendingFile = file;
    audioFilename.textContent = file.name;
    processBtn.disabled = false;

    // Load audio immediately for playback + waveform
    try {
      const arrayBuf = await file.arrayBuffer();
      await audio.loadArrayBuffer(arrayBuf);
      hasAudio = true;
      updateButtons();
      noDataMsg.style.display = 'none';
      updateDuration();

      // Show waveform automatically
      waveformToggle.checked = true;
      renderer.showWaveform = true;
      computeWaveformPeaks(arrayBuf, 4000).then(({ peaks, duration }) => {
        renderer.setWaveform(peaks, duration);
      }).catch(() => {});

      processStatus.textContent = 'Audio loaded — ready to extract pitch.';
    } catch (err) {
      processStatus.textContent = 'Failed to load audio: ' + err.message;
    }
  });

  // --- Transpose dropdown ---
  // Populated with all 12 notes in the same octave as the loaded tonic.
  // Selecting a note shifts the audio by that many semitones from the original
  // tonic; the pitch track is unaffected.
  const NOTES   = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const A4_HZ   = 440;
  const A4_MIDI = 69;

  function hzToMidi(hz) {
    return Math.round(A4_MIDI + 12 * Math.log2(hz / A4_HZ));
  }

  function buildTransposeDropdown(tonicHz) {
    transposeSelect.innerHTML = '';
    const tonicMidi = hzToMidi(tonicHz);
    const oct       = Math.floor(tonicMidi / 12) - 1;   // same convention as tonic dropdown

    for (let s = 0; s < 12; s++) {
      const midi = oct * 12 + 12 + s;
      const hz   = A4_HZ * Math.pow(2, (midi - A4_MIDI) / 12);
      const opt  = document.createElement('option');
      opt.value  = s - (tonicMidi % 12);   // semitone offset from original tonic
      opt.textContent = `${NOTES[s]}${oct}  (${hz.toFixed(1)} Hz)`;
      if (s === tonicMidi % 12) opt.selected = true;
      transposeSelect.appendChild(opt);
    }
    transposeSelect.disabled = false;
    audio.setTranspose(0);
  }

  transposeSelect.addEventListener('change', () => {
    audio.setTranspose(parseInt(transposeSelect.value, 10));
  });

  // --- Raga dropdown ---
  (function buildRagaDropdown() {
    for (const raga of [...RAGAS].sort((a, b) => a.name.localeCompare(b.name))) {
      const opt = document.createElement('option');
      opt.value = raga.name;
      opt.textContent = raga.name;
      ragaSelect.appendChild(opt);
    }
  })();

  ragaSelect.addEventListener('change', () => {
    const name = ragaSelect.value;
    if (!name) {
      // Cleared — restore Sa + Pa only
      renderer.activeSvaras = new Set(['Sa', 'Pa']);
    } else {
      const raga = RAGAS.find(r => r.name === name);
      if (raga) renderer.activeSvaras = new Set(raga.svaras);
    }
    renderer.requestDraw();
  });

  // --- Tonic note dropdown ---
  (function buildTonicDropdown() {
    const NOTES  = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
    const A4_HZ  = 440;
    const A4_MIDI = 69;
    // Octaves 2, 3, 4 cover ~65 Hz – 494 Hz, spanning all common vocal ranges
    for (let oct = 2; oct <= 4; oct++) {
      const group = document.createElement('optgroup');
      group.label = `Octave ${oct}`;
      NOTES.forEach((name, semitone) => {
        const midi = (oct + 1) * 12 + semitone;   // C0 = MIDI 12
        const hz   = A4_HZ * Math.pow(2, (midi - A4_MIDI) / 12);
        const opt  = document.createElement('option');
        opt.value  = hz.toFixed(4);
        opt.textContent = `${name}${oct}  (${hz.toFixed(1)} Hz)`;
        // Default to A3 (220 Hz) — common tonic for Indian classical
        if (name === 'A' && oct === 3) opt.selected = true;
        group.appendChild(opt);
      });
      tonicSelect.appendChild(group);
    }
  })();

  // --- Extract Pitch button ---
  processBtn.addEventListener('click', () => {
    if (!pendingFile || processing) return;
    const tonicHz = parseFloat(tonicSelect.value);
    if (isNaN(tonicHz) || tonicHz <= 0) return;
    runPipeline(pendingFile, tonicHz);
  });

  async function runPipeline(file, tonicHz) {
    processing = true;
    processBtn.disabled = true;
    processStatus.textContent = '';
    noDataMsg.style.display = 'none';

    showOverlay('Uploading audio\u2026', file.name);

    // ── 1. POST file → get job ID ────────────────────────────────────────
    const formData = new FormData();
    formData.append('audio', file);
    formData.append('tonic', tonicHz);
    formData.append('separate', separateToggle.checked);
    formData.append('model', modelSelect.value);

    let jobId;
    try {
      const res  = await fetch('/process', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || res.statusText);
      jobId = data.jobId;
    } catch (err) {
      hideOverlay();
      processStatus.textContent = 'Upload failed: ' + err.message;
      processing = false;
      processBtn.disabled = false;
      return;
    }

    // ── 2. Stream progress via SSE ───────────────────────────────────────
    await new Promise((resolve) => {
      const es = new EventSource(`/stream/${jobId}`);

      es.onmessage = async (e) => {
        const event = JSON.parse(e.data);

        if (event.stage === 'heartbeat') return;

        if (event.stage === 'demucs') {
          updateOverlay('Demucs — source separation', event.msg);
        } else if (event.stage === 'pitch') {
          updateOverlay('Pitch extraction', event.msg);
        } else if (event.stage === 'done') {
          es.close();

          updateOverlay('Loading vocals audio\u2026', '');
          try {
            const vocalsRes  = await fetch(event.audioUrl);
            const arrayBuf   = await vocalsRes.arrayBuffer();
            await audio.loadArrayBuffer(arrayBuf);
            hasAudio = true;
            updateButtons();

            computeWaveformPeaks(arrayBuf, 4000).then(({ peaks, duration }) => {
              renderer.setWaveform(peaks, duration);
            }).catch(() => {});
          } catch (err) {
            hideOverlay();
            processStatus.textContent = 'Failed to load vocals: ' + err.message;
            processing = false;
            processBtn.disabled = false;
            resolve();
            return;
          }

          updateOverlay('Rendering pitch curve\u2026', '');
          applyPitchData(parsePitchCsv(event.pitchCsv));
          buildTransposeDropdown(tonicHz);

          hideOverlay();
          processStatus.textContent = `Done \u2014 ${pitchData.length.toLocaleString()} frames`;
          processing = false;
          processBtn.disabled = false;
          populateCacheDropdown();
          resolve();

        } else if (event.stage === 'error') {
          es.close();
          hideOverlay();
          processStatus.textContent = 'Error: ' + event.msg;
          processing = false;
          processBtn.disabled = false;
          resolve();
        }
      };

      es.onerror = () => {
        es.close();
        hideOverlay();
        processStatus.textContent = 'Connection to server lost.';
        processing = false;
        processBtn.disabled = false;
        resolve();
      };
    });
  }

  // --- Octave-jump correction -------------------------------------------
  // Identifies contiguous segments separated by near-octave jumps (> 600 cents
  // within MAX_GAP_S seconds) and shifts each segment by a cumulative multiple
  // of 1200 cents so that all transitions become small.
  //
  // Algorithm (O(n)):
  //   Walk frame-by-frame maintaining a running `offset`.
  //   At each rapid transition (dt < MAX_GAP_S):
  //     - compute the effective jump = (curr + offset) - (prev + prevOffset)
  //     - if |jump| > 600 cents, snap offset by the nearest multiple of 1200
  //       so that the jump is minimised
  //   The offset is carried forward through silence gaps too, so the whole
  //   track is anchored to the same register.
  const MAX_GAP_S  = 0.1;
  const JUMP_THRESH = 600;

  function fixOctaveJumps(data) {
    if (data.length === 0) return data;

    const corrections = new Array(data.length).fill(0);
    let offset = 0;

    for (let i = 1; i < data.length; i++) {
      const dt = data[i].time - data[i - 1].time;
      corrections[i] = offset;                          // inherit current offset

      if (dt >= MAX_GAP_S) continue;                   // silence — carry offset but don't trigger correction

      const prevEff = data[i - 1].cents + corrections[i - 1];
      const currEff = data[i].cents + offset;
      const dc      = currEff - prevEff;

      if (Math.abs(dc) > JUMP_THRESH) {
        offset -= Math.round(dc / 1200) * 1200;        // snap to nearest octave
        corrections[i] = offset;
      }
    }

    return data.map((p, i) => ({ time: p.time, cents: p.cents + corrections[i] }));
  }

  // --- Centre on middle octave ----------------------------------------------
  // After octave-jump correction the curve may be anchored to any octave
  // depending on where the first segment happens to start.  This step applies
  // one global shift (a multiple of 1200 cents) so that the median pitch lands
  // as close as possible to 600 cents — the centre of the base octave —
  // keeping the whole curve within the middle octave ± 1.
  function centreOnMiddleOctave(data) {
    if (data.length === 0) return data;
    const vals   = data.map(p => p.cents).sort((a, b) => a - b);
    const median = vals[Math.floor(vals.length / 2)];
    const shift  = Math.round((600 - median) / 1200) * 1200;
    if (shift === 0) return data;
    return data.map(p => ({ time: p.time, cents: p.cents + shift }));
  }

  // --- Gaussian smooth ------------------------------------------------
  // Applied within each contiguous segment (gaps > MAX_GAP_S are not
  // smoothed across). Kernel is built once per sigma value.
  function gaussianSmooth(data, sigma) {
    if (data.length === 0 || sigma <= 0) return data;

    const radius = Math.ceil(sigma * 3);
    const kernel = [];
    let ksum = 0;
    for (let i = -radius; i <= radius; i++) {
      const w = Math.exp(-(i * i) / (2 * sigma * sigma));
      kernel.push(w);
      ksum += w;
    }
    for (let i = 0; i < kernel.length; i++) kernel[i] /= ksum;

    const out   = data.map(p => ({ time: p.time, cents: p.cents }));
    const cents = data.map(p => p.cents);
    const times = data.map(p => p.time);

    for (let i = 0; i < data.length; i++) {
      let sum = 0, wsum = 0;
      for (let k = -radius; k <= radius; k++) {
        const j = i + k;
        if (j < 0 || j >= data.length) continue;
        // Don't smooth across gaps
        if (Math.abs(times[j] - times[i]) > MAX_GAP_S * (Math.abs(k) + 1)) continue;
        const w = kernel[k + radius];
        sum  += cents[j] * w;
        wsum += w;
      }
      out[i].cents = wsum > 0 ? sum / wsum : cents[i];
    }
    return out;
  }

  function buildPitchData(raw) {
    let d = octaveFixToggle.checked ? centreOnMiddleOctave(fixOctaveJumps(raw)) : raw;
    if (smoothToggle.checked) d = gaussianSmooth(d, parseFloat(smoothSigma.value));
    return d;
  }

  function applyPitchData(raw) {
    rawPitchData = raw;
    pitchData    = buildPitchData(raw);
    hasPitch     = true;
    updateDuration();
  }

  function reprocessPitch() {
    if (!hasPitch) return;
    pitchData = buildPitchData(rawPitchData);
    updateDuration();
  }

  speedSlider.addEventListener('input', () => {
    const rate = parseFloat(speedSlider.value);
    speedLabel.textContent = rate.toFixed(2) + '×';
    audio.setPlaybackRate(rate);
  });

  octaveFixToggle.addEventListener('change', reprocessPitch);
  smoothToggle.addEventListener('change', reprocessPitch);
  waveformToggle.addEventListener('change', () => {
    renderer.showWaveform = waveformToggle.checked;
    renderer.requestDraw();
  });
  smoothSigma.addEventListener('input', () => { if (smoothToggle.checked) reprocessPitch(); });

  function parsePitchCsv(text) {
    const data = [];
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const parts = trimmed.split(/[,\t\s]+/);
      if (parts.length >= 2) {
        const time  = parseFloat(parts[0]);
        const cents = parseFloat(parts[1]);
        if (!isNaN(time) && !isNaN(cents)) data.push({ time, cents });
      }
    }
    data.sort((a, b) => a.time - b.time);
    return data;
  }

  function updateDuration() {
    let totalDuration = 0;
    if (hasAudio)  totalDuration = Math.max(totalDuration, audio.duration);
    if (hasPitch && pitchData.length > 0)
      totalDuration = Math.max(totalDuration, pitchData[pitchData.length - 1].time + 0.5);

    if (hasPitch) {
      renderer.setData(pitchData, totalDuration);
    } else {
      renderer.totalDuration = totalDuration;
      renderer.viewDuration  = Math.min(30, totalDuration);
      renderer.requestDraw();
      if (renderer.onViewChange) renderer.onViewChange();
    }

    updateTimeDisplay(0);
    updateScrollbar();
  }

  // --- Overlay helpers ---
  function showOverlay(stage, detail) {
    processingStage.textContent  = stage;
    processingDetail.textContent = detail;
    processingOverlay.classList.remove('hidden');
  }

  function updateOverlay(stage, detail) {
    processingStage.textContent  = stage;
    processingDetail.textContent = detail;
  }

  function hideOverlay() {
    processingOverlay.classList.add('hidden');
  }

  // --- Transport ---
  playBtn.addEventListener('click', () => {
    if (!hasAudio) return;
    if (audio.isPlaying) {
      audio.pause();
      playBtn.innerHTML = '&#9654; Play';
    } else {
      audio.play();
      playBtn.innerHTML = '&#10074;&#10074; Pause';
      isFollowing = true;
    }
  });

  stopBtn.addEventListener('click', () => {
    audio.stop();
    playBtn.innerHTML = '&#9654; Play';
    renderer.setPlayhead(0);
    updateTimeDisplay(0);
  });

  loopBtn.addEventListener('click', () => {
    if (!renderer.selection) return;
    const wasLoop = audio.loopEnabled;
    if (wasLoop) {
      audio.setLoop(false);
      loopBtn.classList.remove('active');
      loopBtn.classList.add('inactive');
    } else {
      audio.setLoop(true, renderer.selection.start, renderer.selection.end);
      loopBtn.classList.add('active');
      loopBtn.classList.remove('inactive');
      const t = audio.getCurrentTime();
      if (t < renderer.selection.start || t > renderer.selection.end)
        audio.seek(renderer.selection.start);
    }
  });

  function updateButtons() {
    playBtn.disabled = !hasAudio;
    stopBtn.disabled = !hasAudio;
    loopBtn.disabled = !hasAudio;
  }

  // How far ahead (seconds) to draw the playhead cursor relative to the audio
  // clock, compensating for RAF lag (~1 frame) plus Tone.js PitchShift
  // processing latency (~50 ms at windowSize 0.1 s).
  const PLAYHEAD_VISUAL_OFFSET = 0.09;

  // --- Audio time sync ---
  audio.onTimeUpdate = (time) => {
    const visualTime = time + PLAYHEAD_VISUAL_OFFSET;
    renderer.setPlayhead(visualTime);
    if (isFollowing) renderer.followPlayhead(visualTime);
    updateTimeDisplay(time);  // display real time, not the visual offset
    updateScrollbar();
  };

  audio.onEnded = () => { playBtn.innerHTML = '&#9654; Play'; };

  // --- Renderer callbacks ---
  renderer.onSeek = (time) => {
    if (hasAudio) {
      audio.seek(time);
      renderer.setPlayhead(time);
      updateTimeDisplay(time);
      isFollowing = false;
    }
  };

  renderer.onSelectionChange = (sel) => {
    if (sel) {
      selInfo.classList.remove('hidden');
      selStart.textContent    = formatTime(sel.start);
      selEnd.textContent      = formatTime(sel.end);
      selDuration.textContent = (sel.end - sel.start).toFixed(2);
      if (audio.loopEnabled) audio.setLoop(true, sel.start, sel.end);
    } else {
      selInfo.classList.add('hidden');
      if (audio.loopEnabled) {
        audio.setLoop(false);
        loopBtn.classList.remove('active');
        loopBtn.classList.add('inactive');
      }
    }
  };

  renderer.onViewChange = () => { updateScrollbar(); };

  let _followResumeTimer = null;
  renderer.onUserScroll = () => {
    isFollowing = false;
    clearTimeout(_followResumeTimer);
    // Resume auto-follow 4 seconds after the user stops scrolling
    _followResumeTimer = setTimeout(() => { isFollowing = true; }, 4000);
  };

  clearSelBtn.addEventListener('click', () => { renderer.clearSelection(); });

  // --- Zoom ---
  zoomInBtn.addEventListener('click',  () => renderer.zoomIn());
  zoomOutBtn.addEventListener('click', () => renderer.zoomOut());
  zoomFitBtn.addEventListener('click', () => renderer.zoomFit());
  document.getElementById('zoom-y-in').addEventListener('click',  () => renderer.zoomYIn());
  document.getElementById('zoom-y-out').addEventListener('click', () => renderer.zoomYOut());
  document.getElementById('zoom-y-fit').addEventListener('click', () => renderer.zoomYFit());

  // --- Scrollbar ---
  let scrollDragging = false;
  let scrollDragStartX = 0;
  let scrollDragStartRatio = 0;

  function updateScrollbar() {
    const info       = renderer.getScrollInfo();
    const trackWidth = scrollTrack.clientWidth;
    const thumbWidth = Math.max(20, trackWidth * info.thumbRatio);
    const maxLeft    = trackWidth - thumbWidth;
    const left       = maxLeft * (isNaN(info.ratio) ? 0 : Math.max(0, Math.min(1, info.ratio)));
    scrollThumb.style.width = thumbWidth + 'px';
    scrollThumb.style.left  = left + 'px';
  }

  scrollThumb.addEventListener('mousedown', (e) => {
    e.preventDefault();
    scrollDragging = true;
    scrollDragStartX     = e.clientX;
    scrollDragStartRatio = renderer.getScrollInfo().ratio;
    scrollThumb.classList.add('dragging');
  });

  window.addEventListener('mousemove', (e) => {
    if (!scrollDragging) return;
    const trackWidth = scrollTrack.clientWidth;
    const thumbWidth = scrollThumb.clientWidth;
    const maxLeft    = trackWidth - thumbWidth;
    if (maxLeft <= 0) return;
    const dx       = e.clientX - scrollDragStartX;
    const dRatio   = dx / maxLeft;
    const newRatio = Math.max(0, Math.min(1, scrollDragStartRatio + dRatio));
    renderer.scrollTo(newRatio * (renderer.totalDuration - renderer.viewDuration));
  });

  window.addEventListener('mouseup', () => {
    if (scrollDragging) {
      scrollDragging = false;
      scrollThumb.classList.remove('dragging');
    }
  });

  scrollTrack.addEventListener('click', (e) => {
    if (e.target === scrollThumb) return;
    const rect  = scrollTrack.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    renderer.scrollTo(ratio * (renderer.totalDuration - renderer.viewDuration));
  });

  // --- Keyboard shortcuts ---
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    switch (e.key) {
      case ' ':        e.preventDefault(); playBtn.click(); break;
      case 'Escape':   renderer.clearSelection(); break;
      case 'l': case 'L': if (renderer.selection) loopBtn.click(); break;
      case 'ArrowLeft':
        e.preventDefault();
        if (hasAudio) audio.seek(audio.getCurrentTime() - (e.shiftKey ? 5 : 1));
        break;
      case 'ArrowRight':
        e.preventDefault();
        if (hasAudio) audio.seek(audio.getCurrentTime() + (e.shiftKey ? 5 : 1));
        break;
      case '+': case '=': renderer.zoomIn();  break;
      case '-':           renderer.zoomOut(); break;
      case 'f': case 'F': renderer.zoomFit(); break;
    }
  });

  // --- Beat player ---
  const TEMPO_STEP = 5;

  (function buildBeatDropdown() {
    for (const beat of BEATS) {
      if (beat.separator) {
        const opt = document.createElement('option');
        opt.disabled = true;
        opt.textContent = beat.separator;
        beatSelect.appendChild(opt);
      } else {
        const opt = document.createElement('option');
        opt.value = beat.name;
        opt.textContent = beat.name;
        beatSelect.appendChild(opt);
      }
    }
  })();

  function updateBeatUI() {
    const loaded = beatPlayer.isLoaded();
    beatToggle.disabled    = !loaded;
    beatTempoDown.disabled = !loaded;
    beatTempoUp.disabled   = !loaded;
    beatTempoDisp.textContent = loaded ? beatPlayer.getTempo() + ' bpm' : '--';
    beatToggle.innerHTML = beatPlayer.isPlaying ? '&#9632;' : '&#9654;';
    beatToggle.classList.toggle('active', beatPlayer.isPlaying);
  }

  beatSelect.addEventListener('change', async () => {
    const name = beatSelect.value;
    if (!name) {
      beatPlayer.stop();
      updateBeatUI();
      return;
    }
    const beat = BEATS.find(b => b.name === name);
    if (!beat) return;
    try {
      await beatPlayer.load(beat.file, beat.tempo);
    } catch { /* ignore load errors */ }
    updateBeatUI();
  });

  beatToggle.addEventListener('click', () => {
    beatPlayer.toggle();
    updateBeatUI();
  });

  beatTempoDown.addEventListener('click', () => {
    beatPlayer.setTempo(Math.max(30, beatPlayer.getTempo() - TEMPO_STEP));
    updateBeatUI();
  });

  beatTempoUp.addEventListener('click', () => {
    beatPlayer.setTempo(Math.min(300, beatPlayer.getTempo() + TEMPO_STEP));
    updateBeatUI();
  });

  beatVolume.addEventListener('input', () => {
    beatPlayer.setVolume(parseFloat(beatVolume.value));
  });

  // Set initial volume to match slider default
  beatPlayer.setVolume(parseFloat(beatVolume.value));

  // --- Tanpura player ---
  const TANPURA_NOTES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];

  (function buildTanpuraTonicDropdown() {
    TANPURA_NOTES.forEach((name, i) => {
      const opt = document.createElement('option');
      opt.value = i;
      opt.textContent = name;
      if (i === 2) opt.selected = true;   // D = original recording
      tanpuraTonic.appendChild(opt);
    });
  })();

  // Pre-load the tanpura sample
  tanpuraPlayer.load('/tanpura/tanpura.wav').catch(() => {});
  tanpuraPlayer.setVolume(parseFloat(tanpuraVolume.value));

  function updateTanpuraUI() {
    tanpuraToggle.innerHTML = tanpuraPlayer.isPlaying
      ? '&#9632; Tanpura'
      : '&#9654; Tanpura';
    tanpuraToggle.classList.toggle('active', tanpuraPlayer.isPlaying);
  }

  tanpuraToggle.addEventListener('click', () => {
    tanpuraPlayer.toggle();
    updateTanpuraUI();
  });

  tanpuraTonic.addEventListener('change', () => {
    tanpuraPlayer.setTonic(parseInt(tanpuraTonic.value, 10));
  });

  tanpuraVolume.addEventListener('input', () => {
    tanpuraPlayer.setVolume(parseFloat(tanpuraVolume.value));
  });

  // --- Helpers ---
  function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = seconds - m * 60;
    return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
  }

  function updateTimeDisplay(current) {
    const total = hasAudio
      ? audio.duration
      : (hasPitch && pitchData.length ? pitchData[pitchData.length - 1].time : 0);
    timeDisplay.textContent = `${formatTime(current)} / ${formatTime(total)}`;
  }
})();
