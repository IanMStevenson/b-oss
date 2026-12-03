#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Builds the renderer's container image (b-wrap26-render:latest). With --context-only it stops once
# the build context (dist/image) is ready, which is what `wrangler deploy` in b-wrap26 builds from.
set -euo pipefail
pkg=$(cd "$(dirname "$0")/.." && pwd)
root=$(cd "$pkg/../.." && pwd)
context="$pkg/dist/image"

cd "$root"
for p in b-api b-api-web b-wrap26-core; do npm run build -w "@b-oss/$p"; done
rm -rf "$context"
mkdir -p "$context"
# One file of our own code; the browser driver and fonts are installed in the image at these versions.
npx esbuild "$pkg/src/cli.ts" --bundle --platform=node --format=esm --target=node22 \
  --external:playwright-core --outfile="$context/cli.mjs" --log-level=warning
node -e '
  const fs = require("fs");
  const dependencies = {};
  for (const name of ["playwright-core", "@fontsource/anton", "@fontsource/inter"])
    dependencies[name] = require(require.resolve(name + "/package.json")).version;
  fs.writeFileSync(process.argv[1], JSON.stringify({ private: true, type: "module", dependencies }));
' "$context/package.json"

[ "${1:-}" = --context-only ] && exit 0

args=(--network host)
for v in http_proxy https_proxy; do [ -n "${!v:-}" ] && args+=(--build-arg "$v=${!v}"); done
docker build "${args[@]}" -t b-wrap26-render -f "$pkg/docker/Dockerfile" "$context"
