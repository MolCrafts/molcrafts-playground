"""Traceback editing that needs neither IPython nor Pyodide."""

from types import CodeType, TracebackType

__all__ = ["without_innermost"]


def without_innermost(tb: TracebackType | None, code: CodeType) -> TracebackType | None:
    """``tb`` without its innermost entry when that entry runs ``code``.

    The kernel raises ``KeyboardInterrupt`` from its SIGINT handler, which
    makes the handler the innermost frame, and IPython never hides the
    innermost frame, ``__tracebackhide__`` or not. Without it the traceback
    ends at the line the interrupt stopped. ``tb`` itself is not changed; a
    lone entry is kept.
    """
    entries = []
    entry = tb
    while entry is not None:
        entries.append(entry)
        entry = entry.tb_next
    if len(entries) < 2 or entries[-1].tb_frame.f_code is not code:
        return tb
    rebuilt = None
    for entry in reversed(entries[:-1]):
        rebuilt = TracebackType(rebuilt, entry.tb_frame, entry.tb_lasti, entry.tb_lineno)
    return rebuilt
