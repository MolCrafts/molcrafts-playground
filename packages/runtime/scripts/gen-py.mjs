#!/usr/bin/env node
// Embed py/playground_bridge.py as a TS string. test/bridge_source.test.ts
// fails when the two drift, so run `npm run gen:py` after editing the .py.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "py/playground_bridge.py"), "utf8");
writeFileSync(
  join(root, "src/kernel/bridge_source.ts"),
  `/* Generated from py/playground_bridge.py by \`npm run gen:py\`. Do not edit. */\n` +
    `export const PLAYGROUND_BRIDGE_PY = ${JSON.stringify(source)};\n`,
);
