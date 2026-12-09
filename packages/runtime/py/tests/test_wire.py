import datetime
import json

import pytest
from playground_kernel.wire import dumps


class Scalar:
    """Duck-typed numpy scalar."""

    def __init__(self, value):
        self.value = value

    def item(self):
        return self.value


class Array:
    """Duck-typed numpy array."""

    def __init__(self, values):
        self.values = values

    def tolist(self):
        return list(self.values)


def test_values_json_lacks_are_converted():
    message = {
        "bytes": b"\x00\xff",
        "when": datetime.date(2026, 12, 8),
        "set": {3},
        "scalar": Scalar(7),
        "array": Array([1.5, 2.5]),
    }
    assert json.loads(dumps(message)) == {
        "bytes": "AP8=",
        "when": "2026-12-08",
        "set": [3],
        "scalar": 7,
        "array": [1.5, 2.5],
    }


def test_non_finite_floats_become_null_everywhere():
    message = {"a": float("nan"), "b": [1.0, float("inf"), {"c": -float("inf")}], "d": Scalar(float("nan"))}
    assert json.loads(dumps(message)) == {"a": None, "b": [1.0, None, {"c": None}], "d": None}


def test_output_parses_as_strict_json():
    text = dumps({"x": float("nan")})
    assert "NaN" not in text


def test_unknown_objects_still_raise():
    with pytest.raises(TypeError, match="object is not JSON serializable"):
        dumps({"x": object()})


def test_circular_reference_is_not_mistaken_for_nan():
    loop = []
    loop.append(loop)
    with pytest.raises(ValueError, match="Circular"):
        dumps(loop)
