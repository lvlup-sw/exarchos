#!/usr/bin/env bash
# Build an isolated static release directory; never deploys it.
set -euo pipefail
root=$(cd "$(dirname "$0")/../../.." && pwd)
out=$(mktemp -d "${TMPDIR:-/tmp}/remit-site.XXXXXXXX")
cd "$root"
REMIT_DOCS_ROOT=1 npm run docs:build -- --outDir "$out/dist" >&2
for suffix in sh ps1; do
  for name in remit exarchos; do
    cp "tools/release/get-exarchos.$suffix" "$out/dist/get-$name.$suffix"
    cmp "tools/release/get-exarchos.$suffix" "$out/dist/get-$name.$suffix"
  done
done
cp tools/release/remit-site/cloudflare.config.ts "$out/"
printf '%s\n' "$out"
