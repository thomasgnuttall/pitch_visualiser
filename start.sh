#!/usr/bin/env bash
# Start the Pitch Visualiser server.
# Always uses the compiam virtualenv regardless of which Python is active.

VENV="$HOME/.virtualenvs/compiam"
PYTHON="$VENV/bin/python"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# ── Sanity checks ─────────────────────────────────────────────────────────────
if [ ! -x "$PYTHON" ]; then
  echo "ERROR: virtualenv not found at $VENV"
  echo "Create it with:  mkvirtualenv -p python3.9 compiam"
  exit 1
fi

echo "Python  : $($PYTHON --version 2>&1)"
echo "Venv    : $VENV"

"$PYTHON" - <<'PYCHECK'
import sys
missing = []
for pkg in ("flask", "compiam", "demucs", "numpy"):
    try:
        __import__(pkg)
    except ImportError:
        missing.append(pkg)
if missing:
    print("ERROR: missing packages:", ", ".join(missing))
    print("Run:  pip install", " ".join(missing))
    sys.exit(1)

import numpy as np, torch
ver = tuple(int(x) for x in np.__version__.split(".")[:2])
if ver >= (2, 0):
    print("WARNING: numpy", np.__version__, "may be incompatible with torch", torch.__version__)
    print("Fix:  pip install 'numpy<2.0'")
    sys.exit(1)
print("Environment OK — numpy", np.__version__, "| torch", torch.__version__)
PYCHECK

if [ $? -ne 0 ]; then
  exit 1
fi

echo ""
echo "Server → http://127.0.0.1:5123"
echo ""

cd "$SCRIPT_DIR"
exec "$PYTHON" server.py
