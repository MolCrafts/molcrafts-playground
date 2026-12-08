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
the MolVis plugin can mount the same code with its own kernel policy instead
of keeping a copy. The aim is a notebook that does what a JupyterLite notebook
does, except the debugger.

The packages are at version 0.1.0 and are not published to npm. They depend on
`@molcrafts/ui`, which the workspace takes from a sibling checkout.

## Building molcrafts-playground

Node.js 22 and npm are required, and pnpm for the sibling
[molcrafts-ui](https://github.com/MolCrafts/molcrafts-ui) checkout, whose
`@molcrafts/ui` package must be built first. The notebook uses the
`0.1.0-alpha.1` interface of that package, which is the `master` branch of
molcrafts-ui; `0.2.0-alpha.0` on its `dev` branch no longer has these
controls.

```bash
git clone https://github.com/MolCrafts/molcrafts-playground.git
git clone https://github.com/MolCrafts/molcrafts-ui.git
cd molcrafts-ui
pnpm install --frozen-lockfile
pnpm build:ui
cd ../molcrafts-playground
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
tests of both packages. The Python side of the page bridge is tested with
`uvx pytest -q -p no:cacheprovider py/tests` from `packages/runtime`. After
`packages/runtime/py/playground_bridge.py` is edited,
`npm run gen:py -w @molcrafts/playground-runtime` regenerates the copy embedded
in the runtime; a unit test fails while the two differ.

## Deployment

The site is deployed by the Git connection of the Cloudflare Pages project
`molcrafts-playground`: a push to `master` runs `./scripts/build.sh` and
publishes `dist/`. The repository contains no deployment workflow.
[`_headers`](_headers) sets `Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Embedder-Policy: require-corp` on every path; the kernel needs
them for the shared memory through which a running cell is interrupted.

The published site is <https://molcrafts-playground.pages.dev/>. It is built
from `master`, which still holds the JupyterLite deployment; the notebook
workspace described here is on `dev`. `scripts/build.sh` stops when the
sibling molcrafts-ui checkout is absent, so a Pages build of the workspace
requires `@molcrafts/ui` to be taken from the npm registry instead.
`play.molcrafts.org` is the hostname reserved for the site and does not
resolve yet.

## Example

The page answers calls from Python through an `RpcRouter`. The site registers
one method and passes the router to the kernel
([`site/src/services.ts`](site/src/services.ts)):

```typescript
const rpc = new RpcRouter();
rpc.register("page.location", () => location.href);

const kernel = new BrowserKernel({
  policy: standalonePolicy(),
  assets: {
    workerUrl: assetUrl("coincident.worker.js"),
    pipliteWheelUrl: assetUrl(__PIPLITE_WHEEL__),
    pipliteUrls: [assetUrl("all.json")],
  },
  store: session.store,
  rpc,
});
```

Every kernel imports the module `playground_bridge`, so a notebook cell reaches
that method by name and can list everything the page answers:

```python
import playground_bridge

await playground_bridge.call("page.location")
await playground_bridge.methods()
```

`rpc.mount("molvis", router)` sends every `molvis.*` call to another router,
which is how a host page adds its own methods.

## Capabilities

- Kernel
  - Pyodide 314.0.6, loaded from jsDelivr; the version is fixed by
    `@jupyterlite/pyodide-kernel` 0.8.6, whose worker the kernel drives over
    the Jupyter message protocol
  - Packages from the Pyodide distribution: `micropip`, `numpy`, `pyyaml`,
    `rich`
  - Packages installed with micropip at each kernel start, unpinned:
    `molcrafts-molrs`, `molcrafts-molpy`, `molcrafts-molvis`
  - Install policies: `standalonePolicy` for the site and
    `molvisPluginPolicy`, which pins molvis to the version of its host page
  - Execution: streaming output, `input()`, completion, inspection,
    completeness checks, restart, and interrupt as `KeyboardInterrupt`
  - One kernel for every notebook on the page
- Notebook documents
  - nbformat 4 model: code, Markdown and raw cells with metadata, attachments
    and outputs
  - `.ipynb` reading and writing
  - Output reduction: stream merging, `clear_output`, `update_display_data`
  - Export of a notebook as a Python script
- Notebook interface
  - Editor: CodeMirror 6 with Python, Markdown and JSON highlighting,
    completion and inspection
  - Command and edit modes with the Jupyter key bindings, a command palette
    and a shortcuts dialog
  - Output renderers: plain and ANSI text, HTML, Markdown, LaTeX, SVG, PNG,
    JPEG, GIF, WebP, JSON and errors
  - Document views: notebook, text editor, image, and download for other
    binary files
  - Light and dark themes
- Widgets
  - ipywidgets 8 over kernel comms, after `%pip install ipywidgets`: sliders,
    text and number fields, selections, buttons, boxes, tabs, accordion,
    `Output`, `Play`, `jslink`, image, HTML, colour and date pickers
  - anywidget modules (`_esm` and `_css`)
- Files and session
  - One file tree for the file browser and for Python, mounted as the working
    directory `/drive`
  - Upload and download of files and notebooks
  - Session of files and open tabs saved to IndexedDB and restored on load
  - Example notebooks written into an empty session on the first visit
- Page bridge
  - `playground_bridge.call`, `invoke` and `methods` in Python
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
  kernel, RPC router, nbformat model, document store, session, persistence and
  widget manager, without React; `py` holds the Python bridge and its tests
- [`packages/notebook`](packages/notebook): `@molcrafts/playground-notebook`,
  the React notebook: cells, editor, output renderers, widget views, file
  browser and workbench
- [`site`](site): The playground page, which restores the session, builds the
  kernel and mounts the workbench
- [`files`](files): The example notebooks and the session README
- [`scripts`](scripts): `build.sh`, the build that Cloudflare Pages runs
- [`docs`](docs): The roadmap

## Contributing

Changes are submitted as pull requests against the `dev` branch of
<https://github.com/MolCrafts/molcrafts-playground>. The `test` workflow runs
the unit tests, the type check and the site build of the workspace and the
tests of the Python bridge.

## License

molcrafts-playground is distributed under the [BSD 3-Clause License](LICENSE).
