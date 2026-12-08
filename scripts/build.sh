#!/bin/sh
# Build the static playground into dist/.
# The workspace is packages/runtime, packages/notebook and site/. It links
# @molcrafts/ui from the sibling molcrafts-ui checkout (a file: dependency),
# which must hold the 0.1.0-alpha.1 interface (molcrafts-ui master, also on
# npm); 0.2.0-alpha.0 on molcrafts-ui dev retired the controls used here.
set -eu
cd "$(dirname "$0")/.."
if [ ! -f ../molcrafts-ui/packages/ui/dist/index.js ]; then
  echo "Build @molcrafts/ui first: cd ../molcrafts-ui && pnpm --filter @molcrafts/ui build" >&2
  exit 1
fi
npm install
npm run build
cp _headers dist/_headers
