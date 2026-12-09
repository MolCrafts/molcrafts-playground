import sys
import traceback

from playground_kernel.tracebacks import without_innermost


def _handler():
    raise KeyboardInterrupt


def _cell():
    _handler()


def _caught(function):
    try:
        function()
    except KeyboardInterrupt:
        return sys.exc_info()[2]
    raise AssertionError("no KeyboardInterrupt")


def _names(tb):
    return [frame.name for frame in traceback.extract_tb(tb)]


def test_drops_the_handler_and_ends_at_the_interrupted_line():
    tb = _caught(_cell)
    trimmed = without_innermost(tb, _handler.__code__)
    assert _names(trimmed) == ["_caught", "_cell"]
    assert traceback.extract_tb(trimmed)[-1].line == "_handler()"


def test_leaves_the_original_traceback_alone():
    tb = _caught(_cell)
    without_innermost(tb, _handler.__code__)
    assert _names(tb) == ["_caught", "_cell", "_handler"]


def test_keeps_a_traceback_whose_innermost_frame_is_another_function():
    tb = _caught(_cell)
    assert without_innermost(tb, _cell.__code__) is tb


def test_keeps_a_lone_entry_and_no_traceback():
    def lone():
        raise KeyboardInterrupt

    try:
        lone()
    except KeyboardInterrupt:
        tb = sys.exc_info()[2].tb_next  # the lone() frame only
    assert without_innermost(tb, lone.__code__) is tb
    assert without_innermost(None, lone.__code__) is None
