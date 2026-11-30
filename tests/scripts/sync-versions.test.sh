#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "$0")/../.." && pwd)"
fixture="$(mktemp -d)"
trap 'rm -rf "$fixture"' EXIT

printf '%s\n' '{"version":"9.8.7"}' > "$fixture/package.json"
printf '%s\n' '{"version":"0.0.0","metadata":{"compat":{"minBinaryVersion":"0.0.0"}}}' > "$fixture/plugin.json"
printf '%s\n' '{"version":"0.0.0"}' > "$fixture/manifest.json"
printf '%s\n' '{"version":"0.0.0"}' > "$fixture/portable-plugin.json"

cp "$fixture/portable-plugin.json" "$fixture/codex-plugin.json"

args=(
  --codex-plugin-json "$fixture/codex-plugin.json"
  --package-json "$fixture/package.json"
  --plugin-json "$fixture/plugin.json"
  --manifest-json "$fixture/manifest.json"
  --portable-plugin-json "$fixture/portable-plugin.json"
)

if "$repo_root/tools/release/sync-versions.sh" "${args[@]}" --check; then
  echo "Version check accepted stale manifests" >&2
  exit 1
fi
"$repo_root/tools/release/sync-versions.sh" "${args[@]}"
"$repo_root/tools/release/sync-versions.sh" "${args[@]}" --check
jq -e '.version == "9.8.7" and .metadata.compat.minBinaryVersion == "9.8.7"' "$fixture/plugin.json" > /dev/null
for name in manifest portable-plugin codex-plugin; do
  jq -e '.version == "9.8.7"' "$fixture/$name.json" > /dev/null
done
