"""``sys.stdout`` and ``sys.stderr`` for the kernel.

Writes are buffered and sent as ``stream`` messages. The worker has no
background thread, so flushing happens on writes: when a line ends and
``interval`` has passed since the last send, or when the buffer reaches
``limit``. The kernel flushes before every other output, before ``input()``
and when a run ends, so output keeps its order.
"""

import io
import time
from collections.abc import Callable

__all__ = ["OutStream"]


class OutStream(io.TextIOBase):
    def __init__(
        self,
        name: str,
        publish: Callable[[str, str], None],
        *,
        interval: float = 0.05,
        limit: int = 65536,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        super().__init__()
        self.name = name
        self._publish = publish
        self._interval = interval
        self._limit = limit
        self._clock = clock
        self._parts = []
        self._size = 0
        self._last = clock()

    @property
    def encoding(self) -> str:
        return "utf-8"

    def writable(self) -> bool:
        return True

    def isatty(self) -> bool:
        return False

    def write(self, text: str) -> int:
        if not isinstance(text, str):
            raise TypeError(f"write() argument must be str, not {type(text).__name__}")
        if not text:
            return 0
        self._parts.append(text)
        self._size += len(text)
        if self._size >= self._limit or ("\n" in text and self._clock() - self._last >= self._interval):
            self.flush()
        return len(text)

    def flush(self) -> None:
        if not self._parts:
            return
        text = "".join(self._parts)
        self._parts = []
        self._size = 0
        self._last = self._clock()
        self._publish(self.name, text)
