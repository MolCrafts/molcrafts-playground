import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { DocumentStore } from "../../src/files/store.ts";
import type { Kernel } from "../../src/kernel/kernel.ts";
import { RpcRouter } from "../../src/rpc/router.ts";
import { WidgetManager, WIDGET_VIEW_MIME, widgetViewModelId } from "../../src/widgets/manager.ts";
import { nodeKernel, run } from "./harness.ts";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check: () => boolean, label: string, ms = 20_000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${label}`);
    await sleep(20);
  }
}

describe("a running kernel", () => {
  let kernel: Kernel;
  let store: DocumentStore;
  let widgets: WidgetManager;

  before(async () => {
    store = new DocumentStore();
    store.writeText("data/input.txt", "hello from the page\n");
    store.writeBase64("data/raw.bin", Buffer.from([0, 255, 1, 254]).toString("base64"));
    const rpc = new RpcRouter();
    rpc.register("page.echo", (params) => ({ echoed: params }));
    rpc.register("page.fail", () => {
      throw new Error("page says no");
    });
    rpc.register("page.never", () => new Promise(() => {}));
    kernel = nodeKernel({ requirements: ["ipywidgets"], store, rpc, startup: [{ label: "greet", source: "GREETING = 'hi'" }] });
    widgets = new WidgetManager(kernel);
    await kernel.start();
  });

  after(() => {
    widgets.dispose();
    kernel.dispose();
  });

  test("start-up reports each step, the packages and the versions", () => {
    const snapshot = kernel.getSnapshot();
    assert.equal(snapshot.status, "idle");
    assert.equal(snapshot.progress, null);
    assert.match(snapshot.versions?.python ?? "", /^3\.14\./);
    assert.equal(snapshot.versions?.pyodide, "314.0.6");
    assert.equal(snapshot.packages.length, 1);
    const [widgetsPackage] = snapshot.packages;
    assert.equal(widgetsPackage?.status, "installed");
    assert.equal(widgetsPackage?.installed?.name, "ipywidgets");
    assert.equal(widgetsPackage?.installed?.source, "pypi");
    assert.match(widgetsPackage?.installed?.version ?? "", /^8\./);
  });

  test("start-up scripts ran in the user namespace; cells count from 1", async () => {
    const { reply, events } = await run(kernel, "GREETING");
    assert.deepEqual(reply, { status: "ok", executionCount: 1 });
    assert.deepEqual(events, [
      { type: "execute_result", execution_count: 1, data: { "text/plain": "'hi'" }, metadata: {} },
    ]);
  });

  test("streams, display, update_display and clear_output arrive in order", async () => {
    const { events } = await run(
      kernel,
      [
        "import sys",
        "from IPython.display import display, HTML, clear_output",
        "print('out')",
        "print('err', file=sys.stderr)",
        "h = display(HTML('<b>1</b>'), display_id=True)",
        "h.update(HTML('<b>2</b>'))",
        "clear_output(wait=True)",
      ].join("\n"),
    );
    assert.deepEqual(
      events.map((event) => event.type === "stream" ? `${event.name}:${event.text}` : event.type),
      ["stdout:out\n", "stderr:err\n", "display_data", "update_display_data", "clear_output"],
    );
    const shown = events[2];
    const updated = events[3];
    assert.equal(shown?.type === "display_data" && shown.data["text/html"], "<b>1</b>");
    assert.equal(updated?.type === "update_display_data" && updated.data["text/html"], "<b>2</b>");
    const id = shown?.type === "display_data" ? shown.transient?.display_id : undefined;
    assert.ok(id);
    assert.equal(updated?.type === "update_display_data" ? updated.transient?.display_id : undefined, id);
  });

  test("an exception is an error output and an error reply", async () => {
    const { reply, events } = await run(kernel, "d = {}\nd['charges']");
    assert.equal(reply.status, "error");
    assert.equal(reply.status === "error" && reply.ename, "KeyError");
    assert.equal(reply.status === "error" && reply.evalue, "'charges'");
    const error = events.find((event) => event.type === "error");
    assert.ok(error?.type === "error" && error.traceback.some((line) => line.includes("KeyError")));
  });

  test("input() and getpass() wait for the page's answer", async () => {
    const asked: string[] = [];
    const { text, reply } = await run(
      kernel,
      "import getpass\nname = input('Name: ')\nsecret = getpass.getpass()\nprint(name.upper(), len(secret))",
      {
        onInput: async (request) => {
          asked.push(`${request.prompt}|${request.password}`);
          await sleep(50);
          return request.password ? "sésame" : "caffeine";
        },
      },
    );
    assert.equal(reply.status, "ok");
    assert.deepEqual(asked, ["Name: |false", "Password: |true"]);
    assert.equal(text, "CAFFEINE 6\n");
  });

  test("interrupt stops a busy loop with KeyboardInterrupt", async () => {
    const running = run(kernel, "while True:\n    pass");
    await until(() => kernel.status === "busy", "busy");
    await sleep(300);
    kernel.interrupt();
    const { reply } = await running;
    assert.equal(reply.status === "error" && reply.ename, "KeyboardInterrupt");
    // The traceback ends at the interrupted line, not in the kernel's handler.
    const traceback = reply.status === "error" ? reply.traceback.join("\n") : "";
    assert.ok(!traceback.includes("_on_sigint"), traceback);
    assert.match(traceback, /pass/);
    assert.equal((await run(kernel, "1 + 1")).reply.status, "ok");
  });

  test("interrupt stops an awaiting loop inside the cell", async () => {
    const running = run(kernel, "import asyncio\nfor _ in range(1000):\n    await asyncio.sleep(0.01)");
    await until(() => kernel.status === "busy", "busy");
    await sleep(200);
    kernel.interrupt();
    const { reply } = await running;
    assert.equal(reply.status === "error" && reply.ename, "KeyboardInterrupt");
  });

  test("interrupt while waiting on input() raises KeyboardInterrupt", async () => {
    let asked = false;
    const running = run(kernel, "input('?')", {
      onInput: () => {
        asked = true;
        return new Promise(() => {});
      },
    });
    await until(() => asked, "the input request");
    kernel.interrupt();
    const { reply } = await running;
    assert.equal(reply.status === "error" && reply.ename, "KeyboardInterrupt");
  });

  test("completion, inspection and is_complete", async () => {
    await run(kernel, "import os\ncaffeine_atoms = 24");
    const code = "x = caffeine_a";
    const completion = await kernel.complete(code, code.length);
    assert.ok(completion.matches.includes("caffeine_atoms"));
    assert.equal(completion.cursorStart, "x = ".length);
    assert.equal(completion.cursorEnd, code.length);
    // Cursor offsets are UTF-16 on the page and code points in Python.
    const wide = "s = '😀'; os.pa";
    const wideCompletion = await kernel.complete(wide, wide.length);
    assert.ok(wideCompletion.matches.includes("path"));
    assert.equal(wideCompletion.cursorStart, wide.length - 2);
    const help = await kernel.inspect("len", 3);
    assert.match(String(help?.["text/plain"] ?? ""), /Return the number of items/);
    assert.equal(await kernel.inspect("no_such_name_here", 5), null);
    assert.deepEqual(await kernel.isComplete("for i in range(3):"), { status: "incomplete", indent: "    " });
    assert.equal((await kernel.isComplete("x = 1")).status, "complete");
    assert.equal((await kernel.isComplete("x = )")).status, "invalid");
  });

  test("/drive: Python reads the page's files and its writes come back", async () => {
    const { text } = await run(
      kernel,
      [
        "import os",
        "print(os.getcwd())",
        "print(open('data/input.txt').read(), end='')",
        "print(list(open('data/raw.bin', 'rb').read()))",
        "os.makedirs('results', exist_ok=True)",
        "open('results/out.csv', 'w').write('a,b\\n1,2\\n')",
        "open('results/blob.npy', 'wb').write(bytes([147, 78, 85, 77, 0, 200]))",
        "os.remove('data/input.txt')",
      ].join("\n"),
    );
    assert.equal(text, "/drive\nhello from the page\n[0, 255, 1, 254]\n");
    assert.equal(store.readText("results/out.csv"), "a,b\n1,2\n");
    const blob = store.readFile("results/blob.npy");
    assert.equal(blob.format, "base64");
    assert.deepEqual([...Buffer.from(blob.content, "base64")], [147, 78, 85, 77, 0, 200]);
    assert.equal(store.has("data/input.txt"), false);
    assert.equal(store.has("__pycache__"), false);
  });

  test("/drive: page edits, renames and new notebooks reach Python before the next run", async () => {
    store.writeText("notes.md", "# v1");
    assert.equal((await run(kernel, "print(open('notes.md').read())")).text, "# v1\n");
    store.writeText("notes.md", "# v2");
    store.createNotebook("made_on_page.ipynb");
    const { text } = await run(kernel, "import json\nprint(open('notes.md').read())\nprint(json.load(open('made_on_page.ipynb'))['nbformat'])");
    assert.equal(text, "# v2\n4\n");
    store.rename("notes.md", "docs/notes.md");
    assert.equal((await run(kernel, "import os\nprint(os.path.exists('notes.md'), open('docs/notes.md').read())")).text, "False # v2\n");
  });

  test("RPC: Python calls the page's router", async () => {
    const { text, reply } = await run(
      kernel,
      [
        "from playground_kernel import rpc",
        "print(await rpc.call('page.echo', {'atoms': [1, 2], 'name': 'water'}))",
        "print(await rpc.call('rpc.ping'))",
        "try:",
        "    await rpc.call('page.fail')",
        "except rpc.RpcError as err:",
        "    print(err.code, err)",
        "try:",
        "    await rpc.call('page.missing')",
        "except rpc.RpcError as err:",
        "    print(err.code)",
      ].join("\n"),
    );
    assert.equal(reply.status, "ok", JSON.stringify(reply));
    assert.equal(text, "{'echoed': {'atoms': [1, 2], 'name': 'water'}}\npong\nhandler_error page says no\nmethod_not_found\n");
  });

  test("RPC: interrupt ends a call the page never answers", async () => {
    const running = run(kernel, "from playground_kernel import rpc\nawait rpc.call('page.never')");
    await until(() => kernel.status === "busy", "busy");
    await sleep(200);
    kernel.interrupt();
    const { reply } = await running;
    assert.equal(reply.status, "error");
    assert.ok(reply.status === "error" && ["KeyboardInterrupt", "RpcError"].includes(reply.ename), JSON.stringify(reply));
  });

  test("widgets: the page sees the model and changes flow both ways", async () => {
    const { events } = await run(
      kernel,
      [
        "import ipywidgets as w",
        "seen = []",
        "slider = w.IntSlider(value=3, description='Atoms')",
        "slider.observe(lambda change: seen.append(change['new']), 'value')",
        "slider",
      ].join("\n"),
    );
    const shown = events.find((event) => event.type === "execute_result");
    const bundle = shown?.type === "execute_result" ? shown.data : {};
    assert.ok(WIDGET_VIEW_MIME in bundle);
    const id = widgetViewModelId(bundle);
    assert.ok(id);
    const model = widgets.get(id);
    assert.equal(model?.get("value"), 3);
    assert.equal(model?.get("description"), "Atoms");

    model!.update({ value: 7 });
    await until(() => (widgets.get(id)?.get("value") as number) === 7, "page value");
    const { text } = await run(kernel, "print(slider.value, seen)");
    assert.equal(text, "7 [7]\n");

    await run(kernel, "slider.value = 11");
    await until(() => widgets.get(id)?.get("value") === 11, "kernel value");
  });

  test("widgets: an Output widget captures what is printed inside it", async () => {
    const { events } = await run(kernel, "out = w.Output()\nwith out:\n    print('captured')\nprint('cell')\nout");
    const streams = events.filter((event) => event.type === "stream");
    assert.deepEqual(streams, [{ type: "stream", name: "stdout", text: "cell\n" }]);
    const shown = events.find((event) => event.type === "execute_result");
    const id = shown?.type === "execute_result" ? widgetViewModelId(shown.data) : null;
    assert.ok(id);
    const outputs = widgets.get(id)?.get("outputs");
    assert.deepEqual(outputs, [{ output_type: "stream", name: "stdout", text: "captured\n" }]);
  });

  test("a comm handled while a cell awaits leaves the cell its output and input", async () => {
    const { events } = await run(kernel, "import ipywidgets as w\nbutton = w.Button()\nbutton");
    const shown = events.find((event) => event.type === "execute_result");
    const id = shown?.type === "execute_result" ? widgetViewModelId(shown.data) : null;
    assert.ok(id);
    let asked = false;
    const running = run(
      kernel,
      "import asyncio\nprint('before', flush=True)\nawait asyncio.sleep(0.6)\nprint('after')\nx = input('?')\n42",
      {
        onInput: async () => {
          asked = true;
          return "typed";
        },
      },
    );
    await until(() => kernel.status === "busy", "busy");
    await sleep(150);
    widgets.get(id)!.sendCustom({ event: "click" });
    const { reply, text, events: cellEvents } = await running;
    assert.equal(reply.status, "ok");
    assert.equal(text, "before\nafter\n");
    assert.equal(asked, true);
    assert.ok(cellEvents.some((event) => event.type === "execute_result" && event.data["text/plain"] === "42"));
  });

  test("interrupt stops a cell awaiting a future nothing will complete, and a long sleep", async () => {
    for (const code of ["import asyncio\nawait asyncio.get_running_loop().create_future()", "import asyncio\nawait asyncio.sleep(60)"]) {
      const running = run(kernel, code);
      await until(() => kernel.status === "busy", "busy");
      await sleep(200);
      const asked = Date.now();
      kernel.interrupt();
      const { reply, events } = await running;
      assert.ok(Date.now() - asked < 5000, "the interrupt took effect at once");
      assert.equal(reply.status === "error" && reply.ename, "KeyboardInterrupt", code);
      const error = events.find((event) => event.type === "error");
      assert.equal(error?.type === "error" && error.ename, "KeyboardInterrupt");
    }
    assert.equal((await run(kernel, "print('still alive')")).text, "still alive\n");
  });

  test("/drive: a dangling symlink neither hangs the run nor reaches the page", async () => {
    const { reply } = await run(kernel, "import os\nos.symlink('nowhere', 'dangling')\nopen('beside.txt', 'w').write('ok')");
    assert.equal(reply.status, "ok");
    assert.equal(store.has("dangling"), false);
    assert.equal(store.readText("beside.txt"), "ok");
    assert.equal((await run(kernel, "1")).reply.status, "ok");
  });

  test("/drive: a folder replaced by a file (and back) ends the same on both sides", async () => {
    await run(kernel, "import os\nos.makedirs('dd', exist_ok=True)\nopen('dd/x', 'w').write('x')");
    assert.equal(store.readText("dd/x"), "x");
    await run(kernel, "import shutil\nshutil.rmtree('dd')\nopen('dd', 'w').write('f')");
    assert.equal(store.readText("dd"), "f");
    // The page does the reverse: the file becomes a folder again.
    store.delete("dd");
    store.writeText("dd/y.txt", "y");
    const { text } = await run(kernel, "import os\nprint(os.path.isdir('dd'), open('dd/y.txt').read())");
    assert.equal(text, "True y\n");
  });

  test("restart gives a fresh interpreter with the page's files", async () => {
    await run(kernel, "fresh = False");
    await kernel.restart();
    assert.equal(kernel.status, "idle");
    const { reply, text } = await run(kernel, "print('fresh' in dir(), GREETING, open('results/out.csv').read().splitlines()[0])");
    assert.deepEqual(reply, { status: "ok", executionCount: 1 });
    assert.equal(text, "False hi a,b\n");
  });
});

describe("a kernel that cannot start", () => {
  test("a requirement without a Pyodide wheel fails the start and names the package", async () => {
    const kernel = nodeKernel({ requirements: ["packaging", "molcrafts-no-such-package-xyz", "pyyaml"] });
    await assert.rejects(kernel.start());
    const snapshot = kernel.getSnapshot();
    assert.equal(snapshot.status, "dead");
    assert.equal(snapshot.failure?.kind, "package");
    assert.equal(snapshot.failure?.kind === "package" && snapshot.failure.requirement, "molcrafts-no-such-package-xyz");
    assert.deepEqual(
      snapshot.packages.map((item) => `${item.requirement}:${item.status}`),
      ["packaging:installed", "molcrafts-no-such-package-xyz:failed", "pyyaml:queued"],
    );
    assert.equal(snapshot.packages[0]?.installed?.source, "pyodide");
    assert.ok(snapshot.packages[1]?.error);
    const reply = await kernel.execute("1");
    assert.equal(reply.status, "error");
    kernel.dispose();
  });

  test("a failing start-up script fails the start with its traceback", async () => {
    const kernel = nodeKernel({ startup: [{ label: "broken", source: "import no_such_module_xyz" }] });
    await assert.rejects(kernel.start());
    const failure = kernel.getSnapshot().failure;
    assert.equal(failure?.kind, "startup");
    assert.equal(failure?.kind === "startup" && failure.label, "broken");
    assert.equal(failure?.kind === "startup" && failure.ename, "ModuleNotFoundError");
    kernel.dispose();
  });
});
