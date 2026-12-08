# Playground roadmap

Goal: the notebook at play.molcrafts.org does what a JupyterLite notebook
does, except the debugger. The notebook code ships as packages, and the
MolVis plugin mounts the same packages instead of keeping its own copy.

## Packages

| Package | Role | Depends on |
|---------|------|------------|
| `@molcrafts/playground-runtime` | Kernel (own Pyodide worker and IPython), RPC router, nbformat model, documents, workspace, persistence. No React. | Pyodide (loaded at run time) |
| `@molcrafts/playground-notebook` | React notebook: cells, editor, outputs, keyboard, file browser, workbench. | runtime, `@molcrafts/ui`, CodeMirror 6 |
| `site/` | play.molcrafts.org. Builds a kernel with its package list and mounts the workbench. | notebook |

The MolVis plugin will build its own kernel with molvis pinned to its page,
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
   sub-routers mount under a prefix. The Python side ships in the runtime.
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

## Status (2026-12-08)

The runtime's kernel is rewritten: the worker, the protocol and the Python
package `playground_kernel` are the runtime's own, on Pyodide 314 and
IPython 9, without JupyterLite. Start-up reports each step and each package,
and a failure names its cause. Tested end to end on real Pyodide
(`test:pyodide`).

The notebook and the site are rewritten on Fluent UI 9 and `@molcrafts/ui`
0.2 after the [Figma design](https://www.figma.com/design/K6o22zUjX7usxb0IBuesGH):
Griffel styles only (no stylesheet, so a shadow root can host it), a
workbench with command search, Files, Outline and Packages panels, a kernel
log, Settings, and a layout that folds for narrow windows. Checked in the
browser at 1440, 1024, 768 and 390 pixels wide and at 200% zoom, light and
dark; the conformance checker of molcrafts-ui reports no findings.

Departures from the design: Settings has no Editor page (its options are
under Appearance), and the status bar has no "Saved" item, because autosave
reports only failures, which show as an error bar.

Next:

- Publish `@molcrafts/ui` 0.2 to npm and depend on it from the registry, so
  Pages can build without the sibling checkout.
- The MolVis plugin on these packages (mount its router under `molvis.`).
- Update the example notebooks to the current molpy API
  (`mp.io.smiles.SmilesIr` can no longer be constructed).
- Code-split CodeMirror, KaTeX and Fluent out of the first load (one 1.6 MB
  chunk today).

## Status of the first notebook (2026-10-15)

Done and checked in the browser: phases 1–9.

- Streaming outputs, `\r` progress lines, `clear_output`, `update_display`.
- `input()` / `getpass()`, Tab completion, Shift+Tab help.
- Interrupt raises `KeyboardInterrupt` in the running cell, also while it
  sleeps or prints.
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

Deferred: CSV and other data-file viewers.
