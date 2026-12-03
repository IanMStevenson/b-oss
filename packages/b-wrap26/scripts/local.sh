#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Runs the whole of b-wrap26 on this machine with a stand-in for Blipfoto: the renderer container,
# the stand-in and the Worker. Needs the image (npm run image -w @b-oss/b-wrap26-render) and
# VITE_BLIPFOTO_CLIENT_ID in the repository's .env.local. Ctrl+C stops all three.
set -euo pipefail
pkg=$(cd "$(dirname "$0")/.." && pwd)
root=$(cd "$pkg/../.." && pwd)
port=${PORT:-8787}
stand_in=${STAND_IN_PORT:-8788}
renderer=${RENDERER_PORT:-8789}
# The address the site and the stand-in answer on. Anything but 127.0.0.1 lets whoever can reach it
# sign in as any public journal.
host=${HOST:-127.0.0.1}
state="$pkg/.wrangler"

client_id=$(sed -nE 's/^VITE_BLIPFOTO_CLIENT_ID="?([^"[:space:]]+).*/\1/p' "$root/.env.local")
[ -n "$client_id" ] || { echo "VITE_BLIPFOTO_CLIENT_ID is not in .env.local" >&2; exit 1; }

cd "$root"
for p in b-api b-api-web b-wrap26-core; do npm run build -w "@b-oss/$p" >/dev/null; done
npm run build:web -w @b-oss/b-wrap26 >/dev/null

args=(--rm -d --name b-wrap26-renderer --network host -e NODE_USE_ENV_PROXY=1)
for v in http_proxy https_proxy HTTP_PROXY HTTPS_PROXY no_proxy NO_PROXY; do
  [ -n "${!v:-}" ] && args+=(-e "$v")
done
# One left over from a run that was killed outright.
docker rm -f b-wrap26-renderer >/dev/null 2>&1 || true
docker run "${args[@]}" b-wrap26-render --serve "$renderer" --host 127.0.0.1 >/dev/null
trap 'docker stop b-wrap26-renderer >/dev/null 2>&1 || true; kill $(jobs -p) 2>/dev/null || true' EXIT

BLIPFOTO_CLIENT_ID="$client_id" NODE_USE_ENV_PROXY=1 node "$pkg/scripts/stand-in.mjs" "$stand_in" "$host" &

cd "$pkg"
# Throwaway keys, made once and kept with the local database.
mkdir -p "$state"
[ -f "$state/keys" ] || printf 'TOKEN_KEY=%s\nSIGNING_KEY=%s\n' \
  "$(head -c32 /dev/urandom | base64)" "$(head -c32 /dev/urandom | base64)" >"$state/keys"
(
  umask 077
  cp "$state/keys" .dev.vars
  cat >>.dev.vars <<VARS
BLIPFOTO_CLIENT_ID=stand-in
REDIRECT_URI=http://$host:$port/auth/callback
RENDERER_URL=http://127.0.0.1:$renderer
BLIPFOTO_AUTHORIZE_URL=http://$host:$stand_in/authorize
BLIPFOTO_API_URL=http://$host:$stand_in/4/
VARS
)
npx wrangler d1 execute b-wrap26 --local --file src/schema.sql >/dev/null
# The proxy variables are for the outside world; the Worker here only calls this machine.
env -u http_proxy -u https_proxy -u HTTP_PROXY -u HTTPS_PROXY \
  npx wrangler dev --local --ip "$host" --port "$port" --enable-containers=false
