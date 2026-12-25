# molcrafts-playground

[![CI](https://img.shields.io/github/actions/workflow/status/MolCrafts/molcrafts-playground/test.yml?label=CI)](https://github.com/MolCrafts/molcrafts-playground/actions/workflows/test.yml)
[![License](https://img.shields.io/badge/license-BSD--3--Clause-blue)](LICENSE)

molcrafts-playground is a notebook workspace that runs Python in the browser.
The kernel is Pyodide in a web worker, and the interface is a notebook with a
file browser, a code editor, output renderers and widgets. Nothing runs on a
server: the page is a static site, and code, files and the saved session stay
in the visitor's browser. The playground is written in TypeScript as an npm
workspace of two packages, a runtime without a user interface and a React
notebook, and the site that mounts them.

Trying a MolCrafts Python package otherwise means installing a Python
environment first. The playground is built so that molpy and molvis can be run
from a link, with the latest releases installed from PyPI when the kernel
starts. It replaces an earlier JupyterLite deployment with its own notebook,
for two reasons stated in the [roadmap](docs/roadmap.md): one kernel serves
every notebook on the page, where JupyterLite boots Pyodide and reinstalls the
packages for each notebook, and the notebook is shipped as packages so that
the MolVis plugin can mount the same code with its own package list instead
of keeping a copy. The aim is a notebook that does what a JupyterLite notebook
does, except the debugger.

The packages are at version 0.1.0 and are not published to npm. On `dev` the
runtime has its own kernel (a Pyodide worker and IPython, without
JupyterLite), and the notebook and the site are built on Fluent UI 9 and
`@molcrafts/ui` 0.2 after the
[design](https://www.figma.com/design/K6o22zUjX7usxb0IBuesGH).

## Building molcrafts-playground

Node.js 22 and npm are required. `@molcrafts/ui` 0.2.0-alpha.0 comes from
npm.

```bash
git clone https://github.com/MolCrafts/molcrafts-playground.git
cd molcrafts-playground
./scripts/build.sh
```

`scripts/build.sh` installs the workspace, builds the site into `dist/` and
copies `_headers` next to it. During development:

```bash
npm run dev
npm test
npm run typecheck
```

`npm run dev` serves the site at <http://localhost:4174> with the same
cross-origin isolation headers as the deployment, and `npm test` runs the unit
tests of both packages.
`node ../molcrafts-ui/packages/conformance/src/cli.mjs packages/notebook/ui-conformance.json site/ui-conformance.json`
checks the notebook and the site against the static clauses of the MolCrafts
Fluent UI constitution. The checker is a development tool of
[molcrafts-ui](https://github.com/MolCrafts/molcrafts-ui) and is not on npm:
it runs from a checkout beside this one, after
`pnpm install --filter @molcrafts/ui-conformance` there. The kernel itself is tested end to end, on Pyodide 314
from the `pyodide` npm package in a Node worker thread, with
`npm run test:pyodide -w @molcrafts/playground-runtime`; it downloads packages
from the Pyodide CDN and PyPI. The parts of the Python package that need
neither IPython nor Pyodide are tested with
`uvx pytest -q -p no:cacheprovider py/tests` from `packages/runtime`. After a
file in `packages/runtime/py/playground_kernel` is edited,
`npm run gen:py -w @molcrafts/playground-runtime` regenerates the copy embedded
in the worker; a unit test fails while the two differ.

## Deployment

The site is deployed by the Git connection of the Cloudflare Pages project
`molcrafts-playground`: a push to `master` runs `./scripts/build.sh` and
publishes `dist/`. The repository contains no deployment workflow.
[`_headers`](_headers) sets `Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Embedder-Policy: require-corp` on every path; the kernel needs
them for the shared memory through which a running cell is interrupted.

The published site is <https://molcrafts-playground.pages.dev/>. It is built
from `master`, which still holds the JupyterLite deployment; the notebook
workspace described here is on `dev`.
`play.molcrafts.org` is the hostname reserved for the site and does not
resolve yet.

## Example

A page builds one kernel with the packages to install at start, the
workspace files Python sees as `/drive`, and an `RpcRouter` that answers calls
from Python:

```typescript
const rpc = new RpcRouter();
rpc.register("page.location", () => location.href);

const kernel = new Kernel({
  requirements: ["molcrafts-molpy", "molcrafts-molvis", "ipywidgets"],
  store: workspace.store,
  rpc,
});
kernel.subscribe(() => render(kernel.getSnapshot()));
await kernel.start();
```

The snapshot carries the kernel state, the start-up step, each requirement
as queued, installing, installed (with version and source) or failed, the
Python and Pyodide versions, and the log. A notebook cell reaches the page's
methods by name and can list everything the page answers:

```python
from playground_kernel import rpc

await rpc.call("page.location")
await rpc.methods()
```

`rpc.mount("molvis", router)` sends every `molvis.*` call to another router,
which is how a host page adds its own methods.

## Capabilities

- Kernel
  - Pyodide 314.0.6 (Python 3.14), loaded from jsDelivr, in a worker the
    runtime owns; IPython 9 and jedi from the Pyodide distribution, `comm`
    from PyPI
  - Requirements installed with micropip at each start, in order, each
    reported with its version and source (Pyodide or PyPI); the first that
    fails stops the start and is named
  - Start-up scripts after the requirements; a failing one stops the start
    with its traceback
  - Execution: streaming output, rich display, `update_display`,
    `clear_output`, top-level `await`, `input()` and `getpass()`, completion,
    inspection, completeness checks, restart
  - Interrupt as `KeyboardInterrupt`, also while a cell awaits, waits on
    `input()` or waits on the page
  - Figures from matplotlib inline
  - One kernel for every notebook on the page
- Notebook documents
  - nbformat 4 model: code, Markdown and raw cells with metadata, attachments
    and outputs
  - `.ipynb` reading and writing
  - Output reduction: stream merging, `clear_output`, `update_display_data`
  - Export of a notebook as a Python script
- Notebook interface
  - Fluent UI 9 with the MolCrafts teal theme; styles are Griffel only, so
    the notebook renders inside a shadow root without a stylesheet
  - Workbench: application bar, command search, activity rail with the
    Files, Outline and Packages panels, document tabs, kernel log and status
    bar with the start-up progress
  - Fits any window: commands that do not fit fold into a menu, the search
    becomes a button and the side panel opens over the document in a narrow
    window
  - Editor: CodeMirror 6 with Python, Markdown and JSON highlighting,
    completion and inspection
  - Command and edit modes with the Jupyter key bindings and a shortcuts
    dialog
  - Output renderers: plain and ANSI text, HTML, Markdown, LaTeX (MathML),
    SVG, PNG, JPEG, GIF, WebP, JSON and errors
  - Document views: notebook, text editor with Markdown preview, image, and
    download for other binary files
  - Settings: theme (system, light or dark), code font size, line numbers,
    line wrapping, the packages the kernel installs, and resetting the
    playground
- Widgets
  - ipywidgets 8 over kernel comms, as a requirement or after
    `%pip install ipywidgets`: sliders,
    text and number fields, selections, buttons, boxes, tabs, accordion,
    `Output`, `Play`, `jslink`, image, HTML, colour and date pickers
  - anywidget modules (`_esm` and `_css`)
- Files and session
  - One file tree for the file browser and for Python, the working directory
    `/drive`: the page's changes reach Python before each run, and what
    Python writes comes back after it
  - Upload and download of files and notebooks
  - Workspace of files and open tabs saved to IndexedDB and restored on load
  - Example notebooks written into an empty workspace on the first visit
- Page bridge
  - `playground_kernel.rpc.call`, `invoke` and `methods` in Python
  - `RpcRouter` on the page: `register` for one method and `mount` for a
    prefix

`mv.Stage()` in molvis opens a viewer over a local WebSocket and therefore
does not run in this kernel; structure coercion and palette rendering do. The
debugger, terminals, extensions and more than one kernel per page are out of
scope.

## Documentation

- [`docs/roadmap.md`](docs/roadmap.md): The package layout, the phases of the
  notebook and what is done, next and deferred
- [`files`](files): The example notebooks for molpy, molvis and ipywidgets
  that a first visit starts with
- [Issue tracker](https://github.com/MolCrafts/molcrafts-playground/issues)

## Directory organization

- [`packages/runtime`](packages/runtime): `@molcrafts/playground-runtime`, the
  kernel and its worker, RPC router, nbformat model, document store,
  workspace, persistence and widget manager, without React; `py` holds the
  Python package `playground_kernel` and its tests
- [`packages/notebook`](packages/notebook): `@molcrafts/playground-notebook`,
  the React notebook on Fluent UI: cells, editor, output renderers, widget
  views, side panels, settings and workbench
- [`site`](site): The playground page, which restores the workspace, builds
  the kernel and mounts the workbench in the chosen theme
- [`files`](files): The example notebooks and the session README
- [`scripts`](scripts): `build.sh`, the build that Cloudflare Pages runs
- [`docs`](docs): The roadmap

## Contributing

Changes are submitted as pull requests against the `dev` branch of
<https://github.com/MolCrafts/molcrafts-playground>. Install `molci` once per
machine, and the hooks and the sibling checkout `../molcrafts-ui` once per
clone:

```bash
uv tool install "molcrafts-ci @ git+https://github.com/MolCrafts/molcrafts-ci@v1"
uvx pre-commit install
molci partners
```

A commit checks its own files. A push runs the unit tests of the workspace and
of the Python package, and the type check. `master` also runs the end-to-end
kernel tests, the site build and the UI conformance check; a pull request from
a fork gets the push checks. The checks are listed in `.github/ci.toml`, and the
scheme is described in
[molcrafts-ci](https://github.com/MolCrafts/molcrafts-ci/blob/dev/docs/ci.md).

## License

molcrafts-playground is distributed under the [BSD 3-Clause License](LICENSE).
