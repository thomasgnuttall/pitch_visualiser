"""
Flask backend for pitch-visualiser.

Pipeline per upload (run in a background thread, progress via SSE):
  1. Hash file → check two-level cache
  2. Demucs htdemucs two-stem  (cached per audio file)
  3. Melodia pitch extraction  (cached per audio file + tonic)
  4. Stream result back as SSE events

Endpoints:
  POST /process          → { jobId }
  GET  /stream/<jobId>   → text/event-stream  (progress + final result)
  GET  /output/vocals/<hash>/vocals.wav
"""

import os
import sys
import hashlib
import json
import queue
import shutil
import subprocess
import tempfile
import threading
import logging

import numpy as np
from flask import Flask, request, jsonify, send_file, Response, stream_with_context
from flask.helpers import send_from_directory


logging.basicConfig(level=logging.INFO, format="%(levelname)s  %(message)s")
log = logging.getLogger(__name__)

app = Flask(__name__, static_folder=".", static_url_path="")
app.config["MAX_CONTENT_LENGTH"] = 500 * 1024 * 1024   # 500 MB upload limit

# ── Cache dirs (live in project directory) ───────────────────────────────────
WORK_ROOT    = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cache")
VOCALS_CACHE = os.path.join(WORK_ROOT, "vocals")
PITCH_CACHE  = os.path.join(WORK_ROOT, "pitch")
for d in (VOCALS_CACHE, PITCH_CACHE):
    os.makedirs(d, exist_ok=True)

# In-flight jobs:  job_id → queue.Queue of dict events
_jobs: dict[str, queue.Queue] = {}
_jobs_lock = threading.Lock()

# The Python interpreter that is actually running this server
# (guaranteed to be the venv Python when launched via start.sh)
VENV_PYTHON = sys.executable
log.info("Using Python: %s", VENV_PYTHON)


# ── Helpers ──────────────────────────────────────────────────────────────────

def _file_hash(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _tonic_key(tonic_hz: float) -> str:
    return f"{tonic_hz:.4f}"


def hz_to_cents(freqs: np.ndarray, tonic: float) -> np.ndarray:
    freqs = np.asarray(freqs, dtype=np.float64)
    with np.errstate(divide="ignore", invalid="ignore"):
        c = 1200.0 * np.log2(freqs / tonic)
    c[~np.isfinite(c)] = np.nan
    return c


# ── Pipeline ─────────────────────────────────────────────────────────────────

def _extract_pitch_melodia(audio_path: str, tonic_hz: float) -> str:
    from compiam.melody.pitch_extraction import Melodia
    melodia = Melodia()
    track   = melodia.extract(audio_path)
    hz, times = track[:, 1], track[:, 0]
    voiced = hz > 0
    cents  = hz_to_cents(hz[voiced], tonic_hz) % 1200
    return "\n".join(f"{t:.6f},{c:.6f}" for t, c in zip(times[voiced], cents)), int(voiced.sum())


def _extract_pitch_crepe(audio_path: str, tonic_hz: float) -> str:
    import crepe
    import soundfile as sf
    audio, sr = sf.read(audio_path)
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    _, frequency, confidence, _ = crepe.predict(audio, sr, viterbi=True, verbose=0)
    step_size_s = 0.01
    times  = np.arange(len(frequency)) * step_size_s
    voiced = (confidence > 0.5) & (frequency > 0)
    cents  = hz_to_cents(frequency[voiced], tonic_hz) % 1200
    return "\n".join(f"{t:.6f},{c:.6f}" for t, c in zip(times[voiced], cents)), int(voiced.sum())


def _extract_pitch_pyin(audio_path: str, tonic_hz: float) -> str:
    import librosa
    audio, sr = librosa.load(audio_path, sr=None, mono=True)
    f0, voiced_flag, _ = librosa.pyin(
        audio, sr=sr,
        fmin=librosa.note_to_hz('C2'),
        fmax=librosa.note_to_hz('C7'),
        frame_length=2048,
    )
    hop_s   = 512 / sr
    times   = np.arange(len(f0)) * hop_s
    voiced  = voiced_flag & (f0 > 0)
    cents   = hz_to_cents(f0[voiced], tonic_hz) % 1200
    return "\n".join(f"{t:.6f},{c:.6f}" for t, c in zip(times[voiced], cents)), int(voiced.sum())


_EXTRACTORS = {
    "melodia": _extract_pitch_melodia,
    "crepe":   _extract_pitch_crepe,
    "pyin":    _extract_pitch_pyin,
}


def _run_pipeline(job_id: str, audio_path: str, tonic_hz: float, ext: str, orig_filename: str = "upload", separate: bool = True, model: str = "melodia"):
    """Runs in a daemon thread.  Puts SSE-style dict events into the job queue."""
    q = _jobs[job_id]

    def emit(stage: str, msg: str = "", **kw):
        q.put({"stage": stage, "msg": msg, **kw})

    try:
        audio_hash    = _file_hash(audio_path)
        tkey          = _tonic_key(tonic_hz)
        vocals_dir    = os.path.join(VOCALS_CACHE, audio_hash)
        vocals_dest   = os.path.join(vocals_dir, "vocals.wav")
        sep_suffix    = "" if separate else "_raw"
        pitch_dir     = os.path.join(PITCH_CACHE, f"{audio_hash}_{tkey}{sep_suffix}_{model}")
        pitch_path    = os.path.join(pitch_dir, "pitch.csv")

        # ── Save original audio to cache (always) ────────────────────────
        os.makedirs(vocals_dir, exist_ok=True)
        original_path = os.path.join(vocals_dir, "original" + ext)
        if not os.path.exists(original_path):
            shutil.copy2(audio_path, original_path)

        # ── Demucs (vocals stem for pitch extraction only) ────────────────
        if not separate:
            emit("demucs", "Source separation skipped")
            pitch_input = original_path
        elif os.path.exists(vocals_dest):
            emit("demucs", "Vocals already cached — skipping Demucs")
            pitch_input = vocals_dest
        else:
            emit("demucs", "Separating vocals with Demucs…")
            cmd = [VENV_PYTHON, "-m", "demucs",
                   "--two-stems", "vocals",
                   "--out", os.path.join(vocals_dir, "demucs"),
                   original_path]
            log.info("demucs cmd: %s", " ".join(cmd))
            result = subprocess.run(cmd, capture_output=True, text=True)
            if result.returncode != 0:
                log.error("demucs stderr:\n%s", result.stderr)
                raise RuntimeError("Demucs failed:\n" + result.stderr[-600:])

            stem = None
            for root, _, files in os.walk(os.path.join(vocals_dir, "demucs")):
                for f in files:
                    if f == "vocals.wav":
                        stem = os.path.join(root, f)
                        break
                if stem:
                    break
            if not stem:
                raise FileNotFoundError("vocals.wav not found in demucs output")

            shutil.copy2(stem, vocals_dest)
            emit("demucs", "Demucs done — vocals isolated")
            pitch_input = vocals_dest

        # ── Pitch extraction ─────────────────────────────────────────────
        if os.path.exists(pitch_path):
            emit("pitch", f"Pitch already cached ({model}) — loading…")
            with open(pitch_path) as f:
                rows = f.read()
        else:
            emit("pitch", f"Extracting pitch with {model}…")
            extractor = _EXTRACTORS.get(model)
            if extractor is None:
                raise ValueError(f"Unknown model: {model}")
            rows, n_voiced = extractor(pitch_input, tonic_hz)
            os.makedirs(pitch_dir, exist_ok=True)
            with open(pitch_path, "w") as f:
                f.write(rows)
            emit("pitch", f"{model} done — {n_voiced:,} voiced frames")

        # ── Persist metadata for cache listing ───────────────────────────
        import time as _time
        vocals_meta_path = os.path.join(vocals_dir, "meta.json")
        with open(vocals_meta_path, "w") as f:
            json.dump({"filename": orig_filename,
                       "ext": ext,
                       "processedAt": _time.time()}, f)

        pitch_meta_path = os.path.join(pitch_dir, "meta.json")
        with open(pitch_meta_path, "w") as f:
            json.dump({"tonic": tonic_hz,
                       "frames": rows.count("\n") + 1,
                       "processedAt": _time.time()}, f)

        # ── Done ─────────────────────────────────────────────────────────
        emit("done",
             audioHash=audio_hash,
             tonicKey=tkey,
             pitchCsv=rows,
             audioUrl=f"/output/audio/{audio_hash}")

    except Exception as exc:
        log.exception("Pipeline failed for job %s", job_id)
        emit("error", msg=str(exc))
    finally:
        if audio_path and os.path.exists(audio_path):
            os.remove(audio_path)


# ── Routes ────────────────────────────────────────────────────────────────────

@app.route("/")
def index():
    return send_from_directory(".", "index.html")


@app.route("/process", methods=["POST"])
def process():
    """Accept upload, start background job, return job_id immediately."""
    if "audio" not in request.files:
        return jsonify(error="No audio file provided"), 400

    tonic_hz = float(request.form.get("tonic", 220.0))
    if tonic_hz <= 0:
        return jsonify(error="Tonic must be > 0 Hz"), 400
    separate = request.form.get("separate", "true").lower() != "false"
    model    = request.form.get("model", "melodia")
    if model not in _EXTRACTORS:
        return jsonify(error=f"Unknown model: {model}"), 400

    audio_file = request.files["audio"]
    ext = os.path.splitext(audio_file.filename)[1] or ".mp3"

    # Save to a temp file first so the request can return quickly
    tmp_fd, tmp_path = tempfile.mkstemp(suffix=ext, dir=WORK_ROOT)
    os.close(tmp_fd)
    audio_file.save(tmp_path)

    import uuid
    job_id = uuid.uuid4().hex
    with _jobs_lock:
        _jobs[job_id] = queue.Queue()

    orig_filename = os.path.splitext(audio_file.filename)[0] or "upload"

    t = threading.Thread(
        target=_run_pipeline,
        args=(job_id, tmp_path, tonic_hz, ext, orig_filename, separate, model),
        daemon=True,
    )
    t.start()

    return jsonify(jobId=job_id)


@app.route("/stream/<job_id>")
def stream(job_id: str):
    """SSE stream for a running job."""
    with _jobs_lock:
        q = _jobs.get(job_id)
    if q is None:
        return jsonify(error="Unknown job"), 404

    def generate():
        while True:
            try:
                event = q.get(timeout=60)
            except queue.Empty:
                yield "data: {\"stage\":\"heartbeat\"}\n\n"
                continue

            yield f"data: {json.dumps(event)}\n\n"

            if event["stage"] in ("done", "error"):
                with _jobs_lock:
                    _jobs.pop(job_id, None)
                break

    return Response(
        stream_with_context(generate()),
        mimetype="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@app.route("/cache")
def list_cache():
    """Return all cached (audioHash, tonic) combinations with display metadata."""
    entries = []
    if not os.path.isdir(VOCALS_CACHE):
        return jsonify(entries)

    for audio_hash in os.listdir(VOCALS_CACHE):
        vocals_dir  = os.path.join(VOCALS_CACHE, audio_hash)
        vocals_meta = os.path.join(vocals_dir, "meta.json")
        if not os.path.isdir(vocals_dir):
            continue

        try:
            with open(vocals_meta) as f:
                vm = json.load(f)
        except Exception:
            vm = {}

        filename    = vm.get("filename", audio_hash[:8])
        processed   = vm.get("processedAt", 0)

        # Find all tonic variants for this audio file
        for entry in os.listdir(PITCH_CACHE):
            if not entry.startswith(audio_hash + "_"):
                continue
            pitch_csv  = os.path.join(PITCH_CACHE, entry, "pitch.csv")
            pitch_meta = os.path.join(PITCH_CACHE, entry, "meta.json")
            if not os.path.exists(pitch_csv):
                continue
            try:
                with open(pitch_meta) as f:
                    pm = json.load(f)
            except Exception:
                pm = {}

            tonic_hz = pm.get("tonic", 0)
            frames   = pm.get("frames", 0)
            tkey     = entry[len(audio_hash) + 1:]

            entries.append({
                "audioHash":  audio_hash,
                "tonicKey":   tkey,
                "filename":   filename,
                "tonicHz":    tonic_hz,
                "frames":     frames,
                "processedAt": processed,
            })

    entries.sort(key=lambda e: e["processedAt"], reverse=True)
    return jsonify(entries)


@app.route("/load/<audio_hash>/<tonic_key>")
def load_cached(audio_hash: str, tonic_key: str):
    """Return pitch CSV for a cached entry (vocals served via /output route)."""
    if ".." in audio_hash or ".." in tonic_key:
        return jsonify(error="Invalid id"), 400
    pitch_path = os.path.join(PITCH_CACHE, f"{audio_hash}_{tonic_key}", "pitch.csv")
    if not os.path.exists(pitch_path):
        return jsonify(error="Not found"), 404
    with open(pitch_path) as f:
        rows = f.read()
    return jsonify(
        audioHash=audio_hash,
        tonicKey=tonic_key,
        pitchCsv=rows,
        audioUrl=f"/output/audio/{audio_hash}",
    )


@app.route("/cache/<audio_hash>/<tonic_key>", methods=["DELETE"])
def delete_cache_entry(audio_hash: str, tonic_key: str):
    """Delete a specific (audioHash, tonicKey) cache entry.
    Also removes the vocals/original dir if no pitch entries remain for that hash."""
    if ".." in audio_hash or ".." in tonic_key:
        return jsonify(error="Invalid id"), 400

    pitch_dir = os.path.join(PITCH_CACHE, f"{audio_hash}_{tonic_key}")
    if not os.path.exists(pitch_dir):
        return jsonify(error="Not found"), 404

    shutil.rmtree(pitch_dir, ignore_errors=True)

    # Check if any other tonic variants remain for this audio hash
    remaining = [e for e in os.listdir(PITCH_CACHE) if e.startswith(audio_hash + "_")]
    if not remaining:
        vocals_dir = os.path.join(VOCALS_CACHE, audio_hash)
        shutil.rmtree(vocals_dir, ignore_errors=True)

    return jsonify(ok=True)


@app.route("/output/audio/<audio_hash>")
def serve_original_audio(audio_hash: str):
    """Serve the original (pre-separation) audio file."""
    if ".." in audio_hash or "/" in audio_hash:
        return jsonify(error="Invalid id"), 400
    vocals_dir = os.path.join(VOCALS_CACHE, audio_hash)
    meta_path  = os.path.join(vocals_dir, "meta.json")
    try:
        with open(meta_path) as f:
            ext = json.load(f).get("ext", ".mp3")
    except Exception:
        ext = ".mp3"
    path = os.path.join(vocals_dir, "original" + ext)
    if not os.path.exists(path):
        return jsonify(error="Not found"), 404
    return send_file(path)


@app.route("/beats/<path:filename>")
def serve_beat(filename: str):
    """Serve pre-recorded beat loop files."""
    beats_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "beats")
    return send_from_directory(beats_dir, filename)


@app.route("/tanpura/<path:filename>")
def serve_tanpura(filename: str):
    """Serve tanpura drone files."""
    tanpura_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tanpura")
    return send_from_directory(tanpura_dir, filename)


@app.route("/output/vocals/<audio_hash>/vocals.wav")
def serve_vocals(audio_hash: str):
    if ".." in audio_hash or "/" in audio_hash:
        return jsonify(error="Invalid id"), 400
    path = os.path.join(VOCALS_CACHE, audio_hash, "vocals.wav")
    if not os.path.exists(path):
        return jsonify(error="Not found"), 404
    return send_file(path, mimetype="audio/wav")


if __name__ == "__main__":
    print("Pitch Visualiser server → http://127.0.0.1:5123")
    app.run(host="127.0.0.1", port=5123, debug=False, threaded=True)
