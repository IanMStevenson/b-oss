#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Draws a wrap in the container: render-local.sh <figures.json> <out-dir> [--video]
set -euo pipefail
stats=$(realpath "$1")
mkdir -p "$2"
out=$(realpath "$2")
shift 2
# Host networking and the proxy variables are only for fetching photos from behind a proxy.
# The container's user may not map to yours (user-namespace remapping), so the output directory is
# opened up for the length of the run.
mode=$(stat -c %a "$out")
chmod 777 "$out"
trap 'chmod "$mode" "$out"' EXIT
args=(--rm --network host -e NODE_USE_ENV_PROXY=1)
for v in http_proxy https_proxy HTTP_PROXY HTTPS_PROXY no_proxy NO_PROXY; do
  [ -n "${!v:-}" ] && args+=(-e "$v")
done
docker run "${args[@]}" -v "$stats:/in/stats.json:ro" -v "$out:/out" \
  b-wrap26-render --stats /in/stats.json --out /out "$@"
