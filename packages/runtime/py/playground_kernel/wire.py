"""JSON for messages to the page.

Every kernel message crosses to JavaScript as one JSON string; binary comm
buffers travel beside it. Values JSON lacks are converted the way Jupyter
converts them: bytes become base64, dates ISO 8601, numpy scalars and
arrays plain numbers and lists. ``NaN`` and the infinities become ``null``,
because ``JSON.parse`` rejects the tokens Python's encoder writes for them.
"""

import base64
import datetime
import json
import math
from typing import Any

__all__ = ["dumps"]

_SEPARATORS = (",", ":")


def _default(value: Any) -> Any:
    if isinstance(value, (bytes, bytearray, memoryview)):
        return base64.b64encode(bytes(value)).decode("ascii")
    if isinstance(value, (datetime.datetime, datetime.date, datetime.time)):
        return value.isoformat()
    if isinstance(value, (set, frozenset)):
        return list(value)
    # numpy scalars have ``item``, arrays ``tolist``; checked by duck type so
    # this module does not import numpy.
    for name in ("tolist", "item"):
        convert = getattr(value, name, None)
        if callable(convert):
            return convert()
    raise TypeError(f"{type(value).__name__} is not JSON serializable")


def _finite(value: Any) -> Any:
    """``value`` with every non-finite float replaced by ``None``."""
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, dict):
        return {key: _finite(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_finite(item) for item in value]
    if isinstance(value, (str, int, bool)) or value is None:
        return value
    return _finite(_default(value))


def dumps(message: Any) -> str:
    """Encode ``message`` for ``JSON.parse``."""
    try:
        return json.dumps(message, default=_default, allow_nan=False, separators=_SEPARATORS)
    except ValueError as err:
        if "Out of range float" not in str(err):
            raise
    return json.dumps(_finite(message), allow_nan=False, separators=_SEPARATORS)
