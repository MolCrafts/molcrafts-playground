#!/bin/sh
# Build the static playground into dist/.
# The workspace is packages/runtime, packages/notebook and site/. It links
# @molcrafts/ui from the sibling molcrafts-ui checkout (a file: dependency) at
# its 0.2.0-alpha.0 interface (molcrafts-ui dev), which is not yet on npm.
set -eu
cd "$(dirname "$0")/.."
if [ ! -f ../molcrafts-ui/packages/ui/dist/index.js ]; then
  echo "Build @molcrafts/ui first: cd ../molcrafts-ui && pnpm --filter @molcrafts/ui build" >&2
  exit 1
fi
npm install
npm run build
cp _headers dist/_headers
