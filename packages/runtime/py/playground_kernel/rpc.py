"""Calls from Python to the page's RPC router.

``await call("molvis.camera.get_pose", {...})`` sends one request and
returns the reply as Python data. ``invoke`` is the blocking form for
libraries that cannot await; it needs JSPI (``pyodide.ffi.run_sync``) and,
where the browser lacks it, returns the awaitable instead.

An interrupt fails every pending call with ``RpcError("interrupted")``, so
a cell waiting on the page stops.
"""

from typing import Any

__all__ = ["RpcError", "call", "invoke", "methods"]

_host = None


class RpcError(RuntimeError):
    """The page answered with an error. ``code`` says which kind."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def attach(host: Any) -> None:
    """Called once by the kernel."""
    global _host
    _host = host


def _to_python(value: Any) -> Any:
    convert = getattr(value, "to_py", None)
    return convert() if callable(convert) else value


async def call(method: str, params: Any = None) -> Any:
    """Call ``method`` on the page and return its result."""
    if not isinstance(method, str) or not method:
        raise TypeError("method must be a non-empty string")
    if _host is None:
        raise RuntimeError("the playground kernel is not running")
    reply = await _host.rpc(method, {} if params is None else params)
    if not reply.ok:
        raise RpcError(str(reply.code), str(reply.error))
    return _to_python(reply.payload)


def invoke(method: str, params: Any = None) -> Any:
    """Blocking :func:`call`. Without JSPI it returns the awaitable."""
    coro = call(method, params)
    from pyodide.ffi import can_run_sync, run_sync

    return run_sync(coro) if can_run_sync() else coro


async def methods() -> list[str]:
    """Names the page answers to. A ``prefix.*`` entry routes everything under it."""
    return await call("rpc.methods")
