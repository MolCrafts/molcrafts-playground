"""The playground kernel: one IPython shell driven by the page's worker.

The worker calls :meth:`Kernel.execute`, :meth:`Kernel.complete`,
:meth:`Kernel.inspect`, :meth:`Kernel.is_complete` and
:meth:`Kernel.handle_comm`; each returns its reply as a JSON string.
Everything a run produces goes out through the host as it happens:

* ``host.send(json, buffers)`` — an output or comm message, tagged with
  the id of the request that caused it (its *parent*);
* ``host.read_input(prompt, password)`` — blocks until the page answers
  ``input()``; returns ``[status, text]``;
* ``host.rpc(method, params)`` — see :mod:`playground_kernel.rpc`.
"""

import asyncio
import builtins
import getpass
import json
import os
import signal
import sys
from types import FrameType
from typing import Any

import traitlets
from IPython.core.completer import provisionalcompleter, rectify_completions
from IPython.core.interactiveshell import InteractiveShell
from IPython.utils.tokenutil import token_at_cursor

from . import comms, rpc
from .display import KernelDisplayHook, KernelDisplayPublisher
from .streams import OutStream
from .tracebacks import without_innermost
from .wire import dumps

__all__ = ["Kernel", "KernelShell"]

#: ``read_input`` status: the page answered.
INPUT_OK = 1
#: ``read_input`` status: the run was interrupted while waiting.
INPUT_INTERRUPTED = 2
#: The value the page writes into the interrupt buffer.
SIGINT = 2


class KernelShell(InteractiveShell):
    display_pub_class = traitlets.Type(KernelDisplayPublisher)
    displayhook_class = traitlets.Type(KernelDisplayHook)
    #: ipywidgets' Output widget reads ``get_ipython().kernel.get_parent()``.
    kernel = traitlets.Any(None)

    def showtraceback(
        self,
        exc_tuple: tuple[type[BaseException], BaseException, Any] | None = None,
        filename: str | None = None,
        tb_offset: int | None = None,
        exception_only: bool = False,
        running_compiled_code: bool = False,
    ) -> None:
        """An interrupt's traceback ends in the cell, not in ``Kernel._on_sigint``."""
        etype, value, tb = exc_tuple if exc_tuple is not None else sys.exc_info()
        if etype is not None and issubclass(etype, KeyboardInterrupt):
            exc_tuple = (etype, value, without_innermost(tb, Kernel._on_sigint.__code__))
        super().showtraceback(exc_tuple, filename, tb_offset, exception_only, running_compiled_code)

    def _showtraceback(self, etype: type, evalue: BaseException, stb: list[str]) -> None:
        self.kernel.report_error(etype, evalue, stb)

    def enable_gui(self, gui: str | None = None) -> None:
        """No GUI event loop to integrate in a worker."""


class Kernel:
    def __init__(self, host: Any) -> None:
        self.host = host
        #: Id of the request being handled; outputs carry it.
        self.parent = None
        self._error = None
        self._interrupt_view = None
        #: The task running the current cell, so an interrupt can cancel it.
        self._task = None
        self._interrupted = False
        # Before the shell imports matplotlib: figures render inline.
        os.environ.setdefault("MPLBACKEND", "module://matplotlib_inline.backend_inline")
        self.shell = KernelShell.instance(kernel=self, colors="neutral")
        self.stdout = OutStream("stdout", self._send_stream)
        self.stderr = OutStream("stderr", self._send_stream)
        sys.stdout = self.stdout
        sys.stderr = self.stderr
        builtins.input = self._input
        getpass.getpass = self._getpass
        self.comm_manager = comms.install(self)
        rpc.attach(host)

    # ── outbound ───────────────────────────────────────────────────────────

    def get_parent(self, channel: str | None = None) -> dict:
        return {"header": {"msg_id": self.parent}} if self.parent else {}

    def flush_streams(self) -> None:
        self.stdout.flush()
        self.stderr.flush()

    def send_output(self, event: dict) -> None:
        self.flush_streams()
        self._send({"type": "output", "parent": self.parent, "event": event})

    def send_comm(self, msg_type: str, content: dict, metadata: dict, buffers: list) -> None:
        self.flush_streams()
        message = {
            "type": "comm",
            "parent": self.parent,
            "msg_type": msg_type,
            "content": content,
            "metadata": metadata,
        }
        self._send(message, [bytes(buffer) for buffer in buffers])

    def report_error(self, etype: type, evalue: BaseException, stb: list[str]) -> None:
        if self._interrupted and issubclass(etype, asyncio.CancelledError):
            # The page interrupted an awaiting cell by cancelling its task.
            interrupt = KeyboardInterrupt()
            etype, evalue = KeyboardInterrupt, interrupt
            stb = self.shell.InteractiveTB.structured_traceback(KeyboardInterrupt, interrupt, None)
        self._error = {"ename": etype.__name__, "evalue": str(evalue), "traceback": list(stb)}
        self.send_output({"type": "error", **self._error})

    def _send(self, message: dict, buffers: list | tuple = ()) -> None:
        self.host.send(dumps(message), list(buffers))

    def _send_stream(self, name: str, text: str) -> None:
        self._send({"type": "output", "parent": self.parent, "event": {"type": "stream", "name": name, "text": text}})

    # ── requests ───────────────────────────────────────────────────────────

    async def execute(self, msg_id: str, code: str, silent: bool = False) -> str:
        self.parent = msg_id
        self._error = None
        self._interrupted = False
        self._task = asyncio.current_task()
        shell = self.shell
        try:
            transformed, preprocessing_exc = shell.transform_cell(code), None
        except Exception:
            transformed, preprocessing_exc = code, sys.exc_info()
        try:
            result = await shell.run_cell_async(
                code,
                store_history=not silent,
                silent=silent,
                transformed_cell=transformed,
                preprocessing_exc_tuple=preprocessing_exc,
            )
        finally:
            self._task = None
            self.flush_streams()
        count = None if silent else result.execution_count
        if result.success:
            return dumps({"status": "ok", "execution_count": count})
        error = self._error
        if error is None:
            exc = result.error_before_exec or result.error_in_exec
            error = {"ename": type(exc).__name__, "evalue": str(exc), "traceback": []}
        return dumps({"status": "error", "execution_count": count, **error})

    def complete(self, code: str, cursor_pos: int) -> str:
        with provisionalcompleter():
            found = list(rectify_completions(code, self.shell.Completer.completions(code, cursor_pos)))
        start = found[0].start if found else cursor_pos
        end = found[0].end if found else cursor_pos
        return dumps(
            {
                "matches": [item.text for item in found],
                "cursor_start": start,
                "cursor_end": end,
                "types": [item.type for item in found],
            }
        )

    def inspect(self, code: str, cursor_pos: int, detail_level: int = 0) -> str:
        name = token_at_cursor(code, cursor_pos)
        try:
            bundle = self.shell.object_inspect_mime(name, detail_level=detail_level)
        except KeyError:
            return dumps({"found": False, "data": {}})
        return dumps({"found": True, "data": bundle})

    def is_complete(self, code: str) -> str:
        status, indent = self.shell.input_transformer_manager.check_complete(code)
        return dumps({"status": status, "indent": " " * indent if status == "incomplete" else ""})

    def handle_comm(self, msg_id: str, msg_type: str, content_json: str, metadata_json: str, buffers: Any) -> None:
        """A ``comm_open``, ``comm_msg`` or ``comm_close`` from the page."""
        message = {
            "header": {"msg_id": msg_id, "msg_type": msg_type},
            "content": json.loads(content_json),
            "metadata": json.loads(metadata_json),
            "buffers": [memoryview(_as_bytes(buffer)) for buffer in buffers],
        }
        handler = {
            "comm_open": self.comm_manager.comm_open,
            "comm_msg": self.comm_manager.comm_msg,
            "comm_close": self.comm_manager.comm_close,
        }[msg_type]
        # A cell may be awaiting: its buffered output and its parent stay its own.
        self.flush_streams()
        cell_parent = self.parent
        self.parent = msg_id
        try:
            handler(None, None, message)
        finally:
            self.flush_streams()
            self.parent = cell_parent

    # ── input ──────────────────────────────────────────────────────────────

    def _read(self, prompt: object, password: bool) -> str:
        self.flush_streams()
        status, text = self.host.read_input(str(prompt), bool(password))
        if int(status) == INPUT_INTERRUPTED:
            raise KeyboardInterrupt
        return str(text)

    def _input(self, prompt: object = "") -> str:
        return self._read(prompt, False)

    def _getpass(self, prompt: str = "Password: ", stream: Any = None) -> str:
        return self._read(prompt, True)

    # ── interrupt ──────────────────────────────────────────────────────────

    def interrupt_awaiting(self) -> None:
        """Cancel the cell if it is awaiting.

        The worker calls this when the page's interrupt reaches it, which
        means no Python is running: a busy cell would have kept the worker
        from reading the message, and the interrupt buffer stops that case.
        """
        task = self._task
        if task is not None and not task.done():
            self._interrupted = True
            task.cancel()

    def install_interrupt_handler(self, view: Any) -> None:
        """``view`` is the interrupt buffer Pyodide already watches."""
        self._interrupt_view = view
        signal.signal(signal.SIGINT, self._on_sigint)

    def _on_sigint(self, _signum: int, frame: FrameType | None) -> None:
        """Stop the running cell, wherever the request landed.

        Between the steps of an awaiting cell, Pyodide's event loop runs
        Python outside the cell's stack. An interrupt raised there would end
        that callback and leave the cell running, so it is re-armed until
        it lands inside the cell. The page clears the buffer when the run
        ends.
        """
        if _in_cell(frame):
            raise KeyboardInterrupt
        if self._interrupt_view is not None:
            self._interrupt_view[0] = SIGINT


def _as_bytes(buffer: Any) -> bytes:
    """A JS typed array (``JsProxy``) or any bytes-like value as ``bytes``."""
    to_bytes = getattr(buffer, "to_bytes", None)
    return to_bytes() if callable(to_bytes) else bytes(buffer)


def _in_cell(frame: FrameType | None) -> bool:
    """Whether ``frame`` is part of the cell IPython is running."""
    while frame is not None:
        code = frame.f_code
        if code.co_name == "run_code" and "IPython" in code.co_filename:
            return True
        frame = frame.f_back
    return False
