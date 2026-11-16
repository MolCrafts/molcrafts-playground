"""Reply decoding and the interrupt buffer.

A reply that strands its future hangs the cell forever, so every reply
shape the page sends is covered here.
"""

import asyncio

import pytest
from conftest import FakeJsArray, FakeJsProxy, JsUndefined


def reply(bridge, **fields):
    """Deliver one reply for a pending ``req-1`` and return its future."""
    loop = asyncio.new_event_loop()
    try:
        fut = loop.create_future()
        bridge._pending["req-1"] = fut
        data = FakeJsProxy(type=bridge.REPLY, id="req-1", **fields)
        bridge.on_page_message(FakeJsProxy(data=data))
        return fut
    finally:
        loop.close()


class TestField:
    def test_reads_a_present_value(self, bridge):
        assert bridge.field(FakeJsProxy(payload=2), "payload") == 2

    def test_absent_and_undefined_give_the_default(self, bridge):
        assert bridge.field(FakeJsProxy(ok=True), "error") is None
        assert bridge.field(FakeJsProxy(payload=JsUndefined()), "payload", "x") == "x"

    def test_never_uses_a_mapping_accessor(self, bridge):
        data = FakeJsProxy(type=bridge.REPLY)
        assert not hasattr(data, "get")
        assert bridge.field(data, "anything") is None


class TestReplies:
    def test_success_converts_js_values(self, bridge):
        fut = reply(bridge, ok=True, payload=FakeJsArray({"x": [1, 2]}), error=None, code=None)
        assert fut.result() == {"x": [1, 2]}

    def test_success_without_payload_is_none(self, bridge):
        assert reply(bridge, ok=True).result() is None

    def test_failure_raises_rpc_error_with_code(self, bridge):
        fut = reply(bridge, ok=False, error="no RPC method x", code="method_not_found")
        with pytest.raises(bridge.RpcError, match="no RPC method x") as caught:
            fut.result()
        assert caught.value.code == "method_not_found"

    def test_failure_without_ok_is_a_failure(self, bridge):
        with pytest.raises(bridge.RpcError):
            reply(bridge, error="broken").result()

    def test_other_channels_are_ignored(self, bridge):
        loop = asyncio.new_event_loop()
        try:
            fut = loop.create_future()
            bridge._pending["req-1"] = fut
            bridge.on_page_message(FakeJsProxy(data=FakeJsProxy(type="coincident")))
            bridge.on_page_message(FakeJsProxy(data=None))
            assert not fut.done()
        finally:
            loop.close()

    def test_reply_without_id_warns(self, bridge):
        import js

        bridge.on_page_message(FakeJsProxy(data=FakeJsProxy(type=bridge.REPLY, ok=True)))
        assert any("without an id" in w for w in js.console.warnings)

    def test_duplicate_reply_is_dropped(self, bridge):
        assert reply(bridge, ok=True, payload=1).result() == 1
        bridge.on_page_message(FakeJsProxy(data=FakeJsProxy(type=bridge.REPLY, id="req-1", ok=True)))


class TestCall:
    def test_posts_a_request_and_awaits_the_reply(self, bridge):
        import js

        async def run():
            task = asyncio.ensure_future(bridge.call("files.list", {"dir": ""}))
            await asyncio.sleep(0)
            posted = js.self.posted[-1]
            assert posted["type"] == bridge.REQUEST
            assert posted["method"] == "files.list"
            assert posted["params"] == {"dir": ""}
            data = FakeJsProxy(type=bridge.REPLY, id=posted["id"], ok=True, payload=["a"])
            bridge.on_page_message(FakeJsProxy(data=data))
            return await task

        assert asyncio.run(run()) == ["a"]

    def test_rejects_bad_arguments_before_posting(self, bridge):
        import js

        with pytest.raises(TypeError):
            asyncio.run(bridge.call("", None))
        with pytest.raises(TypeError):
            asyncio.run(bridge.call("x", [1]))
        assert js.self.posted == []


def test_interrupt_buffer_is_handed_to_pyodide(bridge, monkeypatch):
    import pyodide_js

    monkeypatch.setattr(bridge.signal, "signal", lambda *_: None)
    marker = object()
    bridge.on_page_message(FakeJsProxy(data=FakeJsProxy(type=bridge.INTERRUPT_BUFFER, buffer=marker)))
    assert pyodide_js.buffers == [marker]


def test_listener_is_bound_on_import(bridge):
    import js

    assert ("message", bridge.on_page_message) in js.self.listeners


def test_js_filter_admits_only_bridge_messages(bridge):
    assert f'type === "{bridge.REPLY}"' in bridge._FILTER_JS
    assert f'type === "{bridge.INTERRUPT_BUFFER}"' in bridge._FILTER_JS


class FakeCode:
    def __init__(self, name, filename):
        self.co_name = name
        self.co_filename = filename


class FakeFrame:
    def __init__(self, name, filename, back=None):
        self.f_code = FakeCode(name, filename)
        self.f_back = back


def cell_frame():
    run_code = FakeFrame("run_code", "/lib/python3.14/site-packages/IPython/core/interactiveshell.py")
    return FakeFrame("<module>", "<ipython-input-1>", back=run_code)


def callback_frame():
    return FakeFrame("_run", "/lib/python3.14/asyncio/events.py")


class TestInterrupt:
    def install(self, bridge, monkeypatch):
        handlers = {}
        monkeypatch.setattr(bridge.signal, "signal", lambda sig, fn: handlers.__setitem__(sig, fn))
        view = [0]
        bridge.on_page_message(FakeJsProxy(data=FakeJsProxy(type=bridge.INTERRUPT_BUFFER, buffer=view)))
        return handlers[bridge.signal.SIGINT], view

    def test_raises_in_the_running_cell(self, bridge, monkeypatch):
        handler, _ = self.install(bridge, monkeypatch)
        with pytest.raises(KeyboardInterrupt):
            handler(bridge.signal.SIGINT, cell_frame())

    def test_rearms_from_a_callback_outside_the_cell(self, bridge, monkeypatch):
        handler, view = self.install(bridge, monkeypatch)
        handler(bridge.signal.SIGINT, callback_frame())
        assert view[0] == bridge.SIGINT_REQUEST
