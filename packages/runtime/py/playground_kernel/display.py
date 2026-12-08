"""IPython display hooks that send to the page.

``display()``, ``update_display`` and ``clear_output`` go through
:class:`KernelDisplayPublisher`; a cell's last expression goes through
:class:`KernelDisplayHook` as an ``execute_result``. Both reach the kernel
as ``shell.kernel``.
"""

from typing import Any

from IPython.core.displayhook import DisplayHook
from IPython.core.displaypub import DisplayPublisher

__all__ = ["KernelDisplayHook", "KernelDisplayPublisher"]


class KernelDisplayPublisher(DisplayPublisher):
    def publish(
        self,
        data: dict,
        metadata: dict | None = None,
        source: Any = None,
        *,
        transient: dict | None = None,
        update: bool = False,
        **kwargs: Any,
    ) -> None:
        self.shell.kernel.send_output(
            {
                "type": "update_display_data" if update else "display_data",
                "data": data,
                "metadata": metadata or {},
                "transient": transient or {},
            }
        )

    def clear_output(self, wait: bool = False) -> None:
        self.shell.kernel.send_output({"type": "clear_output", "wait": bool(wait)})


class KernelDisplayHook(DisplayHook):
    def start_displayhook(self) -> None:
        self._data = {}
        self._metadata = {}

    def write_output_prompt(self) -> None:
        pass

    def write_format_data(self, format_dict: dict, md_dict: dict | None = None) -> None:
        self._data = format_dict
        self._metadata = md_dict or {}

    def finish_displayhook(self) -> None:
        if self._data:
            self.shell.kernel.send_output(
                {
                    "type": "execute_result",
                    "execution_count": self.prompt_count,
                    "data": self._data,
                    "metadata": self._metadata,
                }
            )
        self._data = {}
        self._metadata = {}
