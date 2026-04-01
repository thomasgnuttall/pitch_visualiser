# Pitch Visualiser

A web-based tool for visualising the pitch contour of a recorded performance, designed for Indian classical music analysis. Upload an audio file, specify the tonic (Sa), and the app separates the vocals, extracts the predominant pitch, and renders a live-scrolling pitch curve you can play back, annotate, and analyse.

---

## What it does

1. **Source separation** — optionally isolates the vocal stem from accompaniment using [Demucs](https://github.com/facebookresearch/demucs)
2. **Pitch extraction** — runs [Melodia](https://github.com/MTG/essentia) via [compiam](https://github.com/MTG/compiam) to extract the predominant pitch frame-by-frame
3. **Visualisation** — renders the pitch contour on an interactive canvas with svara grid lines, zoom/pan, and a scrolling playhead
4. **Playback** — plays back the audio in sync with the cursor, with independent speed and pitch transposition controls

### Features

- Tonic-relative cent scale with labelled svara grid lines
- Raga mode: highlight the allowed notes for a given Hindustani raga
- Octave-jump correction and Gaussian smoothing
- Variable playback speed (0.25×–2×) with pitch preserved
- Audio transposition (shift tonic up/down a semitone) independent of the pitch track
- Region selection and loop playback
- Result caching — re-opening a processed file is instant

---

## Requirements

| Requirement | Version |
|---|---|
| macOS | 12+ recommended |
| Python | 3.9 |
| [virtualenvwrapper](https://virtualenvwrapper.readthedocs.io) | any |
| numpy | < 2.0 (torch compatibility) |
| A modern browser | Chrome / Firefox / Safari |

---

## Installation

### 1. Install virtualenvwrapper

If you don't already have it:

```bash
pip install virtualenvwrapper
```

Add the following to your `~/.zshrc` or `~/.bashrc`:

```bash
export WORKON_HOME=$HOME/.virtualenvs
source $(which virtualenvwrapper.sh)
```

Then reload your shell:

```bash
source ~/.zshrc
```

### 2. Create the virtualenv

```bash
mkvirtualenv -p python3.9 compiam
```

### 3. Install Python dependencies

```bash
workon compiam
pip install flask compiam demucs 'numpy<2.0'
```

> **Note:** `demucs` pulls in PyTorch, which is a large download (~2 GB). This step may take a few minutes.

### 4. Clone / download the project

```bash
git clone <repo-url> pitch_visualiser
cd pitch_visualiser
```

---

## Launching

```bash
./start.sh
```

The script validates your environment, then starts the Flask server. Open your browser at:

```
http://127.0.0.1:5123
```

> `start.sh` always uses the `~/.virtualenvs/compiam` virtualenv, regardless of whichever Python is currently active in your shell.

---

## Usage

1. Click **Load Audio** and select an MP3, WAV, FLAC, OGG, M4A, or AAC file
2. Choose the tonic (**Sa**) from the dropdown — this is the base note of the performance
3. Optionally uncheck **Separate vocals** if you want to skip Demucs (faster, but noisier pitch for mixed recordings)
4. Click **Extract Pitch** — progress is shown for each pipeline stage
5. Once loaded, use the transport controls to play, pause, stop, or loop a selected region

### Controls

| Control | Description |
|---|---|
| Sa (tonic) | Root note used to normalise the pitch axis |
| Separate vocals | Run Demucs before pitch extraction |
| Raga | Highlight svara grid lines for a given raga |
| Fix octave jumps | Correct large octave-boundary discontinuities in the pitch curve |
| Smooth / sigma | Apply Gaussian smoothing to the pitch curve |
| Transpose | Shift the audio playback pitch up or down (pitch track unchanged) |
| Speed | Change playback tempo without affecting pitch (0.25×–2×) |
| X zoom / Y zoom | Zoom the time and cent axes independently |
| Loop | Toggle looped playback over the current canvas selection |

### Cached files

Processed results are stored in `cache/` inside the project directory. Previously processed files appear in the **— cached files —** dropdown and load instantly without re-running the pipeline. Each (audio file, tonic) pair is cached separately.

---

## Project structure

```
pitch_visualiser/
├── server.py        # Flask backend — pipeline, caching, API routes
├── app.js           # Frontend application logic
├── renderer.js      # Canvas pitch curve renderer
├── audio.js         # Audio engine (HTMLAudioElement + Tone.js PitchShift)
├── svaras.js        # Svara definitions and grid tick generation
├── ragas.js         # Hindustani raga svara sets
├── index.html       # Single-page UI
├── style.css        # Styles
├── start.sh         # Launch script
└── cache/           # Runtime cache (auto-created)
    ├── vocals/      # Demucs vocal stems, keyed by audio hash
    └── pitch/       # Melodia CSV output, keyed by audio hash + tonic
```
