import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@rsbuild/core";
import { pluginReact } from "@rsbuild/plugin-react";

const siteRoot = dirname(fileURLToPath(import.meta.url));

/** Cross-origin isolation: the kernel's interrupt and input() need SharedArrayBuffer. */
const ISOLATION = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
  plugins: [pluginReact()],
  source: {
    entry: { index: "./src/main.tsx" },
  },
  resolve: {
    // @molcrafts/ui is linked from a sibling checkout with its own
    // node_modules: two Reacts break every hook, and two Fluents split the
    // theme context.
    dedupe: ["react", "react-dom", "@fluentui/react-components", "@fluentui/react-icons"],
  },
  server: { port: 4174, headers: ISOLATION },
  output: {
    // ES module output, so the kernel worker stays a module worker:
    // otherwise the bundler makes it classic, and Pyodide refuses to load there.
    module: true,
    distPath: { root: join(siteRoot, "../dist") },
    assetPrefix: "/",
    cleanDistPath: true,
  },
  html: {
    title: "MolCrafts Playground",
    meta: { viewport: "width=device-width, initial-scale=1" },
    // The page fills the window; Fluent sets everything else.
    tags: [{ tag: "style", children: "html,body,#root{margin:0;height:100%}", head: true }],
  },
  tools: {
    rspack: (config) => {
      // `import text from "./file.ipynb?raw"`: the example files, as text.
      config.module = config.module ?? {};
      config.module.rules = [{ resourceQuery: /^\?raw$/, type: "asset/source" }, ...(config.module.rules ?? [])];
    },
  },
});
