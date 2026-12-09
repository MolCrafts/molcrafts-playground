#!/bin/sh
# Build the static playground into dist/.
# The workspace is packages/runtime, packages/notebook and site/.
set -eu
cd "$(dirname "$0")/.."
npm install
npm run build
cp _headers dist/_headers
