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
# Each suite first looks for a better-sqlite3 module that the CI image built.
# Its path holds the lockfile version, the Node ABI, the platform and the CPU.
# The suite copies that module and loads it once. When the image has no such
# module, the static suite builds it from source in the background while the
# compile steps run. pr-lane.mjs waits for that build before any step that can
# load the module. The static suite then uploads the module as a build
# artifact, and the tests suite downloads it and loads it once. When the
# download or the load fails, the tests suite builds the module from source.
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

native_version="$(jq -r '.packages["node_modules/better-sqlite3"].version // empty' package-lock.json)"
native_abi="$(node -p 'process.versions.modules')"
native_target="$(node -p 'process.platform + "-" + process.arch')"
if [[ ! "$native_version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ || ! "$native_abi" =~ ^[0-9]+$ || ! "$native_target" =~ ^[a-z0-9]+-[a-z0-9]+$ ]]; then
  fail "unexpected better-sqlite3 key: version '${native_version}', ABI '${native_abi}', target '${native_target}'"
fi
native_name="better-sqlite3-${native_version}-abi${native_abi}-${native_target}.node"
native_baked="/opt/prebuilt/better-sqlite3/${native_version}/node-v${native_abi}-${native_target}/better_sqlite3.node"
native_module=node_modules/better-sqlite3/build/Release/better_sqlite3.node

native_check() {
  node -e 'new (require("better-sqlite3"))(":memory:").prepare("select 1").get()'
}

native_rebuild() {
  npm_config_build_from_source=true npm_config_nodedir="$node_prefix" npm rebuild better-sqlite3 && native_check
}

native_build_and_share() {
  local status=0
  native_rebuild || status=$?
  if ((status == 0)) && command -v buildkite-agent >/dev/null; then
    mkdir -p "$work/native-out"
    cp "$native_module" "$work/native-out/$native_name"
    (cd "$work/native-out" && buildkite-agent artifact upload "$native_name") ||
      echo "pr-lane: the upload of ${native_name} failed, so the tests suite builds it again"
  fi
  echo "$status" >"$work/native.status.tmp"
  mv "$work/native.status.tmp" "$work/native.status"
}

native_use_baked() {
  [[ -f "$native_baked" && ! -L "$native_baked" ]] || return 1
  mkdir -p "$(dirname "$native_module")"
  cp "$native_baked" "$native_module"
  native_check
}

native_restore() {
  command -v buildkite-agent >/dev/null || return 1
  mkdir -p "$work/native-in"
  buildkite-agent artifact download "$native_name" "$work/native-in" --step static || return 1
  [[ -f "$work/native-in/$native_name" && ! -L "$work/native-in/$native_name" ]] || return 1
  mkdir -p "$(dirname "$native_module")"
  cp "$work/native-in/$native_name" "$native_module"
  native_check
}

native_pid=""
phase "Looking for ${native_baked} in the CI image"
if native_use_baked; then
  echo "using the better-sqlite3 module that the CI image built"
elif [[ "$suite" == static ]]; then
  rm -f "$native_module"
  phase "Building ${native_name} in the background"
  native_build_and_share >"$work/native.log" 2>&1 &
  native_pid=$!
  trap 'if [[ -n "$native_pid" ]]; then wait "$native_pid" || true; fi; rm -rf "$work"' EXIT
  export REMIT_PR_NATIVE_STATUS="$work/native.status" REMIT_PR_NATIVE_LOG="$work/native.log" REMIT_PR_NATIVE_PID="$native_pid"
else
  phase "Restoring ${native_name} from the static step"
  if ! native_restore; then
    rm -f "$native_module"
    phase "Rebuilding better-sqlite3"
    native_rebuild
  fi
fi

phase "Running ci:pr:${suite} --mode ${mode}"
unset https_proxy HTTPS_PROXY http_proxy HTTP_PROXY no_proxy NO_PROXY npm_config_proxy npm_config_https_proxy
export npm_config_offline=true
status=0
npm run "ci:pr:${suite}" -- --base "$base" --mode "$mode" --summary "$work/remit-summary.json" || status=$?
if [[ -f "$work/remit-summary.json" ]] && command -v buildkite-agent >/dev/null; then
  (cd "$work" && buildkite-agent artifact upload remit-summary.json)
fi
exit "$status"
