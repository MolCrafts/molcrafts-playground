# Playground roadmap

Goal: the notebook at play.molcrafts.org does what a JupyterLite notebook
does, except the debugger. The notebook code ships as packages, and the
MolVis plugin mounts the same packages instead of keeping its own copy.

## Packages

| Package | Role | Depends on |
|---------|------|------------|
| `@molcrafts/playground-runtime` | Kernel, RPC router, nbformat model, documents, session, persistence. No React. | `@jupyterlite/pyodide-kernel` |
| `@molcrafts/playground-notebook` | React notebook: cells, editor, outputs, keyboard, file browser, workbench. | runtime, `@molcrafts/ui`, CodeMirror 6 |
| `site/` | play.molcrafts.org. Builds a kernel with `standalonePolicy` and mounts the workbench. | notebook |

The MolVis plugin will build its own kernel with `molvisPluginPolicy`,
mount its RPC router under `molvis.`, and render the notebook package.

## Phases

1. **Workspace.** One npm workspace at the repo root, one lockfile.
2. **nbformat model.** Code, markdown and raw cells. Outputs are nbformat
   outputs, not a flattened string. `ipynb` round-trips cell types,
   metadata, attachments and outputs. Kernel messages fold into outputs
   through one reducer (stream merge, `clear_output(wait=True)`,
   `update_display_data` by `display_id`).
3. **Kernel protocol.** Streaming execute, `input()`, completion,
   inspection, `is_complete`, restart, interrupt.
4. **RPC router.** Worker → page calls route by method name. Handlers and
   sub-routers mount under a prefix. The Python bridge ships in the runtime.
5. **Files in Python.** The file browser and Python's `open()` see the same
   files (the kernel drive is backed by the document store).
6. **Persistence.** Autosave the session to IndexedDB, restore on load.
   Upload and download files and notebooks.
7. **Notebook UI.** CodeMirror 6 editor with Python highlighting, completion
   and Shift+Tab inspection. Command and edit mode with Jupyter key bindings.
   Markdown cells. Output renderers for ANSI text, HTML, SVG, PNG/JPEG,
   Markdown, LaTeX, JSON and errors. Text-file editor.
8. **Look.** Light and dark themes, the workbench layout from `@molcrafts/ui`.
9. **Widgets.** ipywidgets over kernel comms.

Out of scope: the debugger, terminals, extensions, multiple kernels per page.

One kernel serves every notebook on the page. JupyterLite starts one per
notebook; here that would be one Pyodide boot and micropip install each, and
the MolVis plugin needs a single stage.

## Status (2026-10-15)

Done and checked in the browser: phases 1–9.

- Streaming outputs, `\r` progress lines, `clear_output`, `update_display`.
- `input()` / `getpass()`, Tab completion, Shift+Tab help.
- Interrupt raises `KeyboardInterrupt` in the running cell, also while it
  sleeps or prints. The bundled JupyterLite kernel cannot interrupt.
- Python `open()` and the file browser share files; the session survives
  reloads.
- Command/edit mode with the Jupyter keys, Markdown with KaTeX, menus and
  the command palette, light and dark themes.
- ipywidgets 8 after `%pip install ipywidgets`: the widget protocol and
  model state live in the runtime (`WidgetManager`, no React); React views
  in the notebook package load on first use. Sliders, text and number
  fields, selections, buttons, boxes, tabs, accordion, Output (`with out:`
  and callback output), Play, `jslink`, Image, HTML/HTMLMath, color and
  date pickers, and anywidget (`_esm` / `_css`). `interact` works.
  Widgets with their own front end in an npm package (ipympl, bqplot)
  show a note instead. Widget state is not saved in the notebook; after a
  reload a widget output shows its text form until the cell runs again.
- The kernel log is collapsed to one status line, as in Colab: the kernel
  state and its newest message, rolling in over the last one. Click it to
  open the full log.

Next:

- The MolVis plugin on these packages (mount its router under `molvis.`).
- Code-split CodeMirror, KaTeX and the kernel out of the first load
  (one 1.5 MB chunk today).
- Depend on `@molcrafts/ui` from npm, so Pages can build without the sibling
  checkout. The widgets need its range/vertical `Slider` and the bordered
  secondary button, both in `0.1.0-alpha.1` (molcrafts-ui PR #20), which is on
  npm. The workspace still links the sibling checkout through `file:`
  dependencies, and that checkout must be at `0.1.0-alpha.1` (molcrafts-ui
  `master`): `0.2.0-alpha.0` on its `dev` branch retired the controls the
  notebook imports.

Deferred: CSV and other data-file viewers.
