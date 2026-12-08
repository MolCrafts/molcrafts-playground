"""The ``comm`` package wired to the page.

ipywidgets and anywidget open comms through ``comm.create_comm`` and find
targets through ``comm.get_comm_manager``; both are module attributes the
kernel replaces, as ipykernel does.
"""

from typing import Any

import comm
from comm.base_comm import BaseComm, CommManager

__all__ = ["KernelComm", "install"]


class KernelComm(BaseComm):
    def __init__(self, *args: Any, kernel: Any, **kwargs: Any) -> None:
        # Set before ``BaseComm.__init__``: a primary comm publishes
        # ``comm_open`` from inside it.
        self._kernel = kernel
        super().__init__(*args, **kwargs)

    def publish_msg(
        self,
        msg_type: str,
        data: dict | None = None,
        metadata: dict | None = None,
        buffers: list | None = None,
        **keys: Any,
    ) -> None:
        content = {"comm_id": self.comm_id, "data": data or {}, **keys}
        self._kernel.send_comm(msg_type, content, metadata or {}, buffers or [])


def install(kernel: Any) -> CommManager:
    """Route every new comm through ``kernel``; return the manager."""
    manager = CommManager()

    def create_comm(*args: Any, **kwargs: Any) -> KernelComm:
        return KernelComm(*args, kernel=kernel, **kwargs)

    comm.create_comm = create_comm
    comm.get_comm_manager = lambda: manager
    return manager
