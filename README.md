# molcrafts-playground

Browser notebook for the MolCrafts packages that run in Pyodide. Hosted on
Cloudflare Pages. The page is our own React shell, not JupyterLite.

Public URL: <https://play.molcrafts.org/>

`play` is a function hostname, same shape as `docs` and `app`. The repo name
stays `molcrafts-playground`. The site is attached to Pages as a custom
domain, at the origin root, so the COOP/COEP headers apply without a path
prefix.

## What the kernel has

Pyodide 314.0.6 loads from jsDelivr. That version is fixed because
`jupyterlite-pyodide-kernel` 0.8.6 is built against it. It is not uploaded
with the site.

Each kernel start runs `micropip.install` for the latest:

- `molcrafts-molrs`
- `molcrafts-molpy`
- `molcrafts-molvis`

micropip resolves their dependencies the same way. Pure-Python and
`pyemscripten` wheels come from PyPI (`mollog`, `molcfg`, `websockets`).
Packages Pyodide already ships (`numpy`, and `pyyaml` / `rich` when those
are the matches) come from that same Pyodide build. This repo does not pin
those versions and does not vendor the wheels. A new PyPI release is what
the next kernel start installs.

`mv.Stage()` needs a local WebSocket host. That call does not run in this
kernel. Structure coercion and palette rendering do. The interactive viewer
is [app.molcrafts.org/molvis/](https://app.molcrafts.org/molvis/).

## Packages

One npm workspace:

| Path | Package | What it is |
|------|---------|------------|
| `packages/runtime` | `@molcrafts/playground-runtime` | Kernel, RPC router, nbformat model, files, session, autosave. No React. |
| `packages/notebook` | `@molcrafts/playground-notebook` | The React notebook: cells, editor, outputs, file browser, workbench. |
| `site` | — | play.molcrafts.org: builds the kernel and mounts the workbench. |

The MolVis plugin is meant to mount the same notebook package with its own
kernel policy and an RPC router mounted under `molvis.`.
[docs/roadmap.md](docs/roadmap.md) lists what is done and what is next.

### Calling the page from Python

Every kernel imports `playground_bridge`:

```python
import playground_bridge
await playground_bridge.call("page.location")   # the site registers this one
await playground_bridge.methods()                # everything the page answers
```

The page answers through `RpcRouter`. `register("name", handler)` adds one
method; `mount("prefix", routerOrFunction)` sends every `prefix.*` call
elsewhere.

### Files

The file browser and Python see the same files: the kernel's working
directory is `/drive`, backed by the session store. The session (files and
open tabs) is saved to IndexedDB in this browser.

## Build and test

The notebook components still come from the sibling `molcrafts-ui` checkout.
Build that package, then the site:

```bash
cd ../molcrafts-ui && pnpm --filter @molcrafts/ui build
cd ../molcrafts-playground && ./scripts/build.sh
```

`scripts/build.sh` installs the workspace and writes `dist/`, with `_headers`
(COOP and COEP). Cloudflare Pages runs the same script, so that build cannot
succeed until `@molcrafts/ui` is published and this repo depends on it.

```bash
npm run dev         # http://localhost:4174, with COOP/COEP
npm test            # runtime and notebook unit tests
npm run typecheck
npm run test:py -w @molcrafts/playground-runtime   # the Python bridge
```

After editing `packages/runtime/py/playground_bridge.py`, run
`npm run gen:py -w @molcrafts/playground-runtime`; a test fails until the
embedded copy matches.

## Deploy

The Pages project `molcrafts-playground` is connected to this GitHub
repository. A push to `master` runs `./scripts/build.sh` and publishes
`dist/`. There is no GitHub Action and no direct upload.

Production: <https://molcrafts-playground.pages.dev/>

`play.molcrafts.org` is a custom domain on the `molcrafts-playground` Pages
project. It stays pending until the `molcrafts.org` zone has a CNAME from
`play` to `molcrafts-playground.pages.dev`.
