#!/usr/bin/env bash
#
# Runs one suite of the Buildkite pull request lane on the tested merge.
#
# Usage: scripts/ci/pr-lane.sh <static|tests>
#
# The script checks that the image matches the toolchain pins. It selects the
# lane mode from the diff against the first parent of the tested merge. It
# installs from the lockfile with no package scripts, then runs
# `npm run ci:pr:<suite>` offline. tools/ci/pr-lane.mjs owns what each suite runs.
#
# The credential-free lane installs only from the public npm registry.
set -euo pipefail

suite="${1:-}"
case "$suite" in
  static | tests) ;;
  *)
    echo "usage: scripts/ci/pr-lane.sh <static|tests>" >&2
    exit 2
    ;;
esac

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

node_major=22

fail() {
  echo "pr-lane: $*" >&2
  exit 1
}

phase() {
  echo "--- :npm: $*"
}

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

phase "Checking the candidate"
shopt -s nullglob
local_env=(.env*)
shopt -u nullglob
if ((${#local_env[@]} > 0)); then
  fail "the candidate contains a local environment file: ${local_env[*]}"
fi

if [[ -L .bun-version || ! -f .bun-version ]] || (($(wc -c <.bun-version) > 64)); then
  fail ".bun-version is unavailable"
fi
bun_pin="$(tr -d '[:space:]' <.bun-version)"
if [[ ! "$bun_pin" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ || "$(bun --version)" != "$bun_pin" ]]; then
  fail ".bun-version differs from the Bun in the CI image. Publish a new image and bump it in .buildkite/pipeline.yml first"
fi
if [[ ! "$(node --version)" =~ ^v${node_major}\.[0-9]+\.[0-9]+$ ]]; then
  fail "the Node major of the CI image is not ${node_major}"
fi
node_prefix="$(dirname "$(dirname "$(realpath "$(command -v node)")")")"
if [[ ! -f "$node_prefix/include/node/node.h" ]]; then
  fail "the CI image has no Node headers for the native rebuild"
fi

phase "Selecting the lane mode"
parents="$(git --no-replace-objects cat-file -p HEAD | sed -n '1,/^$/s/^parent //p')"
base="${parents%%$'\n'*}"
if [[ ! "$base" =~ ^[0-9a-f]{40}$ ]]; then
  fail "the tested merge has no parent commit"
fi
if [[ "$suite" == tests && "$(git rev-parse --is-shallow-repository)" == true ]]; then
  git fetch --quiet --unshallow --tags origin
fi
if ! git cat-file -e "$base^{commit}" 2>/dev/null; then
  git fetch --quiet --depth=1 origin "$base"
fi
git --no-replace-objects diff --name-only -z --no-renames "$base" HEAD >"$work/changed"
mode=selected
while IFS= read -r -d '' path; do
  case "$path" in
    package-lock.json | package.json | .npmrc | .bun-version | vitest.config.* | tsconfig*.json | */tsconfig*.json | tests/helpers/* | tools/ci/*)
      mode=full
      ;;
  esac
done <"$work/changed"
echo "base ${base}, mode ${mode}"

phase "Checking public lockfile sources"
if [[ -L package-lock.json || ! -f package-lock.json ]]; then
  fail "package-lock.json is unavailable"
fi
jq -e '
  .packages | type == "object" and all(to_entries[];
    .key == "" or (.value | .link != true and
      (if has("resolved")
       then .resolved | type == "string" and startswith("https://registry.npmjs.org/")
       else .version | type == "string" and test("^[0-9]+[.][0-9]+[.][0-9]+([-+][0-9A-Za-z.+-]+)?$")
       end)))
' package-lock.json >/dev/null || fail "lockfile entries must use npmjs.org or an exact registry version"

touch "$work/user.npmrc" "$work/global.npmrc"
unset GITHUB_PACKAGES_TOKEN NPM_TOKEN NODE_AUTH_TOKEN
export CI=true DO_NOT_TRACK=1
export npm_config_cache="$work/npm-cache" npm_config_update_notifier=false npm_config_fund=false npm_config_audit=false
export npm_config_registry=https://registry.npmjs.org/
export npm_config_userconfig="$work/user.npmrc" npm_config_globalconfig="$work/global.npmrc"
phase "Installing"
npm ci --ignore-scripts
phase "Rebuilding better-sqlite3"
npm_config_build_from_source=true npm_config_nodedir="$node_prefix" npm rebuild better-sqlite3

phase "Running ci:pr:${suite} --mode ${mode}"
unset https_proxy HTTPS_PROXY http_proxy HTTP_PROXY no_proxy NO_PROXY npm_config_proxy npm_config_https_proxy
export npm_config_offline=true
status=0
npm run "ci:pr:${suite}" -- --base "$base" --mode "$mode" --summary "$work/exarchos-summary.json" || status=$?
if [[ -f "$work/exarchos-summary.json" ]] && command -v buildkite-agent >/dev/null; then
  (cd "$work" && buildkite-agent artifact upload exarchos-summary.json)
fi
exit "$status"
