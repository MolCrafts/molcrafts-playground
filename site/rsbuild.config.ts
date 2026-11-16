import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { defineConfig } from "@rsbuild/core";
import { pluginReact } from "@rsbuild/plugin-react";
import { rspack } from "@rspack/core";

const siteRoot = dirname(fileURLToPath(import.meta.url));
// Resolve from the runtime package: it owns the kernel dependency.
const runtimeRequire = createRequire(join(siteRoot, "../packages/runtime/package.json"));
const kernelRoot = dirname(runtimeRequire.resolve("@jupyterlite/pyodide-kernel/package.json"));
const pypi = join(kernelRoot, "pypi");
const pipliteWheel = readdirSync(pypi).find((name) => name.startsWith("piplite-") && name.endsWith(".whl"));
if (!pipliteWheel) {
  throw new Error(`piplite wheel missing in ${pypi}`);
}

const copy = [
  { from: join(kernelRoot, "lib", "coincident.worker.js"), to: "coincident.worker.js" },
  ...readdirSync(pypi)
    .filter((name) => name.endsWith(".whl") || name === "all.json")
    .map((name) => ({ from: join(pypi, name), to: name })),
];

export default defineConfig({
  plugins: [pluginReact()],
  source: {
    entry: { index: "./src/main.tsx" },
    define: {
      __PIPLITE_WHEEL__: JSON.stringify(pipliteWheel),
    },
  },
  resolve: {
    // @molcrafts/ui is linked from a sibling checkout with its own node_modules;
    // two Reacts break every hook.
    dedupe: ["react", "react-dom"],
  },
  server: {
    port: 4174,
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    },
  },
  output: {
    distPath: { root: join(siteRoot, "../dist") },
    assetPrefix: "/",
    copy,
    cleanDistPath: true,
  },
  html: {
    title: "MolCrafts Playground",
    meta: { viewport: "width=device-width, initial-scale=1" },
  },
  tools: {
    rspack: (config) => {
      // `import text from "./file.ipynb?raw"`: the example files, as text.
      config.module = config.module ?? {};
      config.module.rules = [{ resourceQuery: /^\?raw$/, type: "asset/source" }, ...(config.module.rules ?? [])];
      config.plugins = config.plugins ?? [];
      config.plugins.push(
        new rspack.NormalModuleReplacementPlugin(
          /[\\/]@jupyterlite[\\/]pyodide-kernel[\\/]lib[\\/]_pypi\.js$/,
          join(siteRoot, "src/pypi_stub.js"),
        ),
      );
    },
  },
});
