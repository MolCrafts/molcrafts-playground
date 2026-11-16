"""Bridge between the playground kernel worker and the page.

Installed as the module ``playground_bridge`` before any user code runs.

* ``await call("molvis.camera.get_pose", {...})`` sends one request to the
  page's RPC router and returns its reply as Python data.
* ``invoke`` is the synchronous form for libraries that cannot await. It
  needs JSPI (``pyodide.ffi.run_sync``); without it, it returns the
  awaitable.
* The page sends a shared interrupt buffer once, so the Stop button raises
  ``KeyboardInterrupt`` in running Python.

Imports no science packages, so ``py/tests`` can drive it with a fake ``js``.
"""

import asyncio
import signal
import uuid

import js
from pyodide.code import run_js
from pyodide.ffi import create_proxy, to_js

REQUEST = "playground_rpc"
REPLY = "playground_rpc_reply"
INTERRUPT_BUFFER = "playground_interrupt_buffer"
#: The value the page writes into the interrupt buffer (SIGINT).
SIGINT_REQUEST = 2


class RpcError(RuntimeError):
    """The page answered with an error. ``code`` says which kind."""

    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


#: Request id -> future waiting for the page's reply.
_pending: dict[str, asyncio.Future] = {}


def field(obj, name, default=None):
    """Read one property of a JS object.

    A ``JsProxy`` is not a mapping (no ``.get``), and a property holding
    ``undefined`` raises ``AttributeError``. Reading through ``getattr``
    with a default is the one accessor that handles both.
    """
    value = getattr(obj, name, default)
    return default if value is None else value


def to_python(value):
    """JS objects and arrays become dicts and lists; Python values pass."""
    convert = getattr(value, "to_py", None)
    return convert() if callable(convert) else value


def on_page_message(event) -> None:
    """Handle one message from the page; ignore every other channel."""
    data = getattr(event, "data", None)
    if data is None:
        return
    kind = field(data, "type")
    if kind == INTERRUPT_BUFFER:
        _install_interrupt_buffer(field(data, "buffer"))
        return
    if kind != REPLY:
        return
    req_id = field(data, "id")
    if req_id is None:
        js.console.warn("[playground] RPC reply without an id; dropping")
        return
    fut = _pending.pop(str(req_id), None)
    if fut is None or fut.done():
        return
    if field(data, "ok", False):
        fut.set_result(to_python(field(data, "payload")))
    else:
        message = str(field(data, "error") or "RPC call failed")
        fut.set_exception(RpcError(str(field(data, "code") or "handler_error"), message))


#: The shared buffer, so the SIGINT handler can ask again.
_interrupt_view = None


def _in_cell(frame) -> bool:
    """Whether ``frame`` is part of the cell IPython is running."""
    while frame is not None:
        code = frame.f_code
        if code.co_name == "run_code" and "IPython" in code.co_filename:
            return True
        frame = frame.f_back
    return False


def _on_sigint(_signum, frame) -> None:
    """Stop the running cell, wherever the request landed.

    While a cell sleeps, the kernel's output flushing runs as callbacks
    outside the cell's stack. An interrupt raised there would kill the
    callback and leave the cell running, so re-arm instead; the page clears
    the buffer when the run ends.
    """
    __tracebackhide__ = True  # IPython leaves this frame out of the traceback
    if _in_cell(frame):
        raise KeyboardInterrupt
    if _interrupt_view is not None:
        _interrupt_view[0] = SIGINT_REQUEST


def _install_interrupt_buffer(buffer) -> None:
    global _interrupt_view
    if buffer is None:
        return
    import pyodide_js

    _interrupt_view = buffer
    pyodide_js.setInterruptBuffer(buffer)
    signal.signal(signal.SIGINT, _on_sigint)


async def call(method, params=None):
    """Call ``method`` on the page and return its result."""
    if not isinstance(method, str) or not method:
        raise TypeError("method must be a non-empty string")
    if params is not None and not isinstance(params, dict):
        raise TypeError("params must be a dict")
    req_id = uuid.uuid4().hex
    fut = asyncio.get_running_loop().create_future()
    _pending[req_id] = fut
    message = {"type": REQUEST, "id": req_id, "method": method, "params": params or {}}
    try:
        js.self.postMessage(to_js(message, dict_converter=js.Object.fromEntries))
    except Exception:
        _pending.pop(req_id, None)
        raise
    return await fut


def invoke(method, params=None):
    """Blocking :func:`call`. Without JSPI it returns the awaitable.

    Only the missing-capability case is caught: a failing call raises.
    """
    coro = call(method, params)
    try:
        from pyodide.ffi import run_sync
    except ImportError:
        return coro
    return run_sync(coro)


async def methods():
    """Names the page answers to. A ``prefix.*`` entry routes everything under it."""
    return await call("rpc.methods")


# The worker's message channel also carries the kernel's own traffic.
# Filtering in JS keeps Python out of those callbacks: a KeyboardInterrupt
# that fired inside one would be swallowed there instead of stopping the
# user's code.
_FILTER_JS = f"""
(handler) => (event) => {{
  const type = event && event.data && event.data.type;
  if (type === "{REPLY}" || type === "{INTERRUPT_BUFFER}") handler(event);
}}
"""

#: Kept alive for the life of the worker; dropping them unbinds the listener.
_handler = create_proxy(on_page_message)
_listener = run_js(_FILTER_JS)(_handler)
js.self.addEventListener("message", _listener)
