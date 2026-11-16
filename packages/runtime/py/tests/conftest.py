"""Fakes for the browser globals ``playground_bridge`` imports.

The bridge runs inside a Pyodide worker, where ``js``, ``pyodide.ffi`` and
``pyodide_js`` are ambient. Stand-ins in ``sys.modules`` make it importable
here.
"""

import sys
import types
from pathlib import Path

import pytest

PY_DIR = Path(__file__).resolve().parents[1]


class JsUndefined:
    """A JS property that exists but holds ``undefined``."""


class FakeJsProxy:
    """A ``JsProxy`` over a JS object: no ``.get``; ``undefined`` raises."""

    def __init__(self, **fields):
        self._fields = fields

    def __getattr__(self, name):
        if name not in self._fields:
            raise AttributeError(name)
        value = self._fields[name]
        if isinstance(value, JsUndefined):
            raise AttributeError(name)
        return value


class FakeJsArray:
    """A JS value that converts with ``to_py``."""

    def __init__(self, value):
        self._value = value

    def to_py(self):
        return self._value


class FakeConsole:
    def __init__(self):
        self.warnings = []

    def warn(self, *args):
        self.warnings.append(" ".join(str(a) for a in args))


class FakeSelf:
    def __init__(self):
        self.posted = []
        self.listeners = []

    def postMessage(self, msg):
        self.posted.append(msg)

    def addEventListener(self, kind, handler):
        self.listeners.append((kind, handler))


@pytest.fixture
def bridge(monkeypatch):
    """A fresh ``playground_bridge`` against fake browser globals."""
    js = types.ModuleType("js")
    js.console = FakeConsole()
    js.self = FakeSelf()
    js.Object = types.SimpleNamespace(fromEntries=dict)

    pyodide = types.ModuleType("pyodide")
    ffi = types.ModuleType("pyodide.ffi")
    ffi.create_proxy = lambda fn: fn
    ffi.to_js = lambda obj, **_kw: obj
    pyodide.ffi = ffi
    code = types.ModuleType("pyodide.code")
    # The JS filter wraps the handler; here the wrapper is the handler itself.
    code.run_js = lambda _source: (lambda handler: handler)
    pyodide.code = code

    pyodide_js = types.ModuleType("pyodide_js")
    pyodide_js.buffers = []
    pyodide_js.setInterruptBuffer = pyodide_js.buffers.append

    monkeypatch.setitem(sys.modules, "js", js)
    monkeypatch.setitem(sys.modules, "pyodide", pyodide)
    monkeypatch.setitem(sys.modules, "pyodide.ffi", ffi)
    monkeypatch.setitem(sys.modules, "pyodide.code", code)
    monkeypatch.setitem(sys.modules, "pyodide_js", pyodide_js)
    monkeypatch.syspath_prepend(str(PY_DIR))
    monkeypatch.delitem(sys.modules, "playground_bridge", raising=False)

    import playground_bridge

    playground_bridge._pending.clear()
    return playground_bridge
