import pytest
from playground_kernel.streams import OutStream


class Clock:
    def __init__(self):
        self.now = 0.0

    def __call__(self):
        return self.now


def stream(**options):
    sent = []
    clock = Clock()
    out = OutStream("stdout", lambda name, text: sent.append((name, text)), clock=clock, **options)
    return out, sent, clock


def test_partial_lines_wait_for_flush():
    out, sent, clock = stream()
    clock.now = 10
    out.write("no newline")
    assert sent == []
    out.flush()
    assert sent == [("stdout", "no newline")]
    out.flush()
    assert sent == [("stdout", "no newline")], "an empty flush sends nothing"


def test_lines_are_batched_within_the_interval():
    out, sent, clock = stream(interval=0.05)
    clock.now = 1.0
    out.write("a\n")
    assert sent == [("stdout", "a\n")]
    clock.now = 1.01
    out.write("b\n")
    out.write("c\n")
    assert sent == [("stdout", "a\n")]
    clock.now = 1.07
    out.write("d\n")
    assert sent == [("stdout", "a\n"), ("stdout", "b\nc\nd\n")]


def test_a_full_buffer_flushes_without_a_newline():
    out, sent, _ = stream(limit=8)
    out.write("1234")
    assert sent == []
    out.write("5678")
    assert sent == [("stdout", "12345678")]


def test_print_reaches_the_stream():
    out, sent, clock = stream()
    clock.now = 5
    print("x", 1, file=out)
    assert sent == [("stdout", "x 1\n")]


def test_bytes_are_refused_like_a_text_file():
    out, _, _ = stream()
    with pytest.raises(TypeError, match="must be str, not bytes"):
        out.write(b"x")
