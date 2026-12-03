#!/usr/bin/env bash
#
# Retry `npm ci` with a per-attempt timeout to survive transient registry/CDN
# stalls on CI runners.
#
# Background: the product package pulls native prebuilds like `better-sqlite3`
# whose binaries download from GitHub Releases — outside the npm cache. A single
# network hiccup made a plain `npm ci` hang silently until the job's 15-minute
# wall-clock timeout, killing the whole run with no retry. This wrapper kills a
# stalled attempt early and retries, so a transient stall costs ~one timeout
# window instead of the entire job. See RCA
# docs/rca/2026-05-30-state-source-integrity.md.
#
# Any arguments are forwarded verbatim to `npm ci` (e.g. `--omit=dev`).
#
# Tunables (env):
#   NPM_CI_ATTEMPTS            attempts before giving up        (default 3)
#   NPM_CI_TIMEOUT_SECONDS     SIGTERM deadline per attempt     (default 300)
#   NPM_CI_KILL_AFTER_SECONDS  SIGKILL grace after SIGTERM      (default 30)
#   NPM_CI_RETRY_SLEEP_SECONDS pause between attempts           (default 5)
set -uo pipefail

attempts="${NPM_CI_ATTEMPTS:-3}"
timeout_s="${NPM_CI_TIMEOUT_SECONDS:-300}"
kill_after_s="${NPM_CI_KILL_AFTER_SECONDS:-30}"
retry_sleep_s="${NPM_CI_RETRY_SLEEP_SECONDS:-5}"

# Node 24.19 and later headers give `node::ObjectWrap` a cleanup hook. That hook
# aborts the process when the garbage collector frees a better-sqlite3 statement
# (nodejs/node#65446). On a Node 24 runtime, a source build therefore compiles
# against the 24.18.1 headers. All Node 24 releases share one ABI, so the addon
# loads on the newer runtime. A source build is `true` or the package name, as
# prebuild-install reads it. A target that the caller sets is kept.
# Remove this block when a Node 24 release with the fix ships.
case "${npm_config_build_from_source:-}" in
  true | better-sqlite3) source_build=1 ;;
  *) source_build=0 ;;
esac
if [ "$source_build" = "1" ] && [ -z "${npm_config_target:-}" ] &&
  [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null)" = "24" ]; then
  export npm_config_target=24.18.1
  echo "==> native addons build against the Node ${npm_config_target} headers (nodejs/node#65446)"
fi

for i in $(seq 1 "$attempts"); do
  echo "==> npm ci attempt ${i}/${attempts} (timeout ${timeout_s}s, kill-after ${kill_after_s}s): npm ci $*"
  # `-k`: `timeout` sends SIGTERM at ${timeout_s}; if `npm ci` — or a child it
  # spawned (node-gyp / prebuild-install) — ignores SIGTERM, escalate to
  # SIGKILL after a ${kill_after_s} grace so a wedged install can never outlive
  # the window (a plain `timeout` would itself block waiting on the ignorer).
  if timeout -k "${kill_after_s}s" "${timeout_s}" npm ci "$@"; then
    exit 0
  fi
  # Only pause+retry between attempts — never sleep after the final one.
  if [ "${i}" -lt "${attempts}" ]; then
    echo "==> npm ci attempt ${i}/${attempts} stalled or failed; retrying in ${retry_sleep_s}s..." >&2
    sleep "${retry_sleep_s}"
  fi
done

echo "==> npm ci failed after ${attempts} attempts" >&2
exit 1
