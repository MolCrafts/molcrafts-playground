"""``wire``, ``streams`` and ``tracebacks`` import nothing from IPython or Pyodide, so they
run on CPython. The rest of the kernel is tested in real Pyodide by
``npm run test:pyodide``."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
