#!/usr/bin/env bash
# sync-versions.sh — propagate the `package.json` version to every derived call
# site. `package.json` is the single source of truth. Every other site is a
# mechanical projection of it.
#
# Sinks:
#   JSON:
#     .claude-plugin/plugin.json   .version
#                                  .metadata.compat.minBinaryVersion
#     manifest.json                .version
#     plugin.json                  .version (Agent Plugins manifest)
#
# Modes:
#   default            patch every sink
#   --check            verify every sink matches; exit 1 on any drift
#
# Exit codes:
#   0   success (--check pass, or write completed)
#   1   drift detected in --check mode, or a write step failed
#   2   usage / missing-dependency error
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

if ! command -v jq &>/dev/null; then
  echo "Error: jq is required but not installed. Install with: sudo apt install jq (or brew install jq)" >&2
  exit 2
fi

# ─── Defaults ───────────────────────────────────────────────────────────────

PLUGIN_JSON="${REPO_ROOT}/.claude-plugin/plugin.json"
MANIFEST_JSON="${REPO_ROOT}/manifest.json"
PACKAGE_JSON="${REPO_ROOT}/package.json"
PORTABLE_PLUGIN_JSON="${REPO_ROOT}/plugin.json"
CODEX_PLUGIN_JSON="${REPO_ROOT}/.codex-plugin/plugin.json"
CHECK_MODE=false

require_arg() {
  if [[ $# -lt 2 || -z "${2:-}" ]]; then
    echo "Error: $1 requires a value" >&2
    exit 2
  fi
}

# ─── Args ───────────────────────────────────────────────────────────────────

while [[ $# -gt 0 ]]; do
  case "$1" in
    --plugin-json)   require_arg "$1" "${2:-}"; PLUGIN_JSON="$2"; shift 2 ;;
    --manifest-json) require_arg "$1" "${2:-}"; MANIFEST_JSON="$2"; shift 2 ;;
    --package-json)  require_arg "$1" "${2:-}"; PACKAGE_JSON="$2"; shift 2 ;;
    --codex-plugin-json) require_arg "$1" "${2:-}"; CODEX_PLUGIN_JSON="$2"; shift 2 ;;
    --portable-plugin-json)   require_arg "$1" "${2:-}"; PORTABLE_PLUGIN_JSON="$2"; shift 2 ;;
    --check) CHECK_MODE=true; shift ;;
    --help)
      cat <<HELP
Usage: sync-versions.sh [options] [--check]

Propagates the version from package.json (single source of truth) to every
derived manifest.

Options:
  --plugin-json    PATH    Override .claude-plugin/plugin.json
  --manifest-json  PATH    Override manifest.json
  --package-json   PATH    Override the source-of-truth package.json
  --codex-plugin-json PATH       Override the Codex plugin manifest
  --portable-plugin-json PATH    Override the root Agent Plugins manifest
  --check                  Verify all sinks; exit 1 on drift, do not modify.
  --help                   Show this message.

Exit codes:
  0  success    1  drift / write failure    2  usage / missing dependency
HELP
      exit 0 ;;
    *) echo "Error: Unknown argument '$1'" >&2; exit 2 ;;
  esac
done

VERSION=$(node -e "console.log(require(process.argv[1]).version)" "${PACKAGE_JSON}")

# ─── Check mode ─────────────────────────────────────────────────────────────

if [[ "$CHECK_MODE" == "true" ]]; then
  ERRORS=0

  PLUGIN_VER=$(jq -r '.version' "$PLUGIN_JSON")
  PLUGIN_MIN_VER=$(jq -r '.metadata.compat.minBinaryVersion // empty' "$PLUGIN_JSON")
  MANIFEST_VER=$(jq -r '.version' "$MANIFEST_JSON")

  if [[ "$PLUGIN_VER" != "$VERSION" ]]; then
    echo "MISMATCH: plugin.json .version=${PLUGIN_VER}, expected=${VERSION}" >&2
    ERRORS=$((ERRORS + 1))
  fi
  # The minBinaryVersion field is optional — only check it if it exists, so
  # plugin manifests that omit it (no compat declaration) don't trip a false
  # drift report.
  if [[ -n "$PLUGIN_MIN_VER" && "$PLUGIN_MIN_VER" != "$VERSION" ]]; then
    echo "MISMATCH: plugin.json .metadata.compat.minBinaryVersion=${PLUGIN_MIN_VER}, expected=${VERSION}" >&2
    ERRORS=$((ERRORS + 1))
  fi
  if [[ "$MANIFEST_VER" != "$VERSION" ]]; then
    echo "MISMATCH: manifest.json version=${MANIFEST_VER}, expected=${VERSION}" >&2
    ERRORS=$((ERRORS + 1))
  fi
  for file in "$PORTABLE_PLUGIN_JSON" "$CODEX_PLUGIN_JSON"; do
    actual=$(jq -r '.version' "$file")
    if [[ "$actual" != "$VERSION" ]]; then
      echo "MISMATCH: $file version=$actual, expected=$VERSION" >&2
      ERRORS=$((ERRORS + 1))
    fi
  done

  if [[ $ERRORS -gt 0 ]]; then
    echo "Version check failed: ${ERRORS} mismatch(es)" >&2
    exit 1
  fi
  echo "All versions in sync: ${VERSION}"
  exit 0
fi

# ─── Write mode ─────────────────────────────────────────────────────────────

# plugin.json: update both .version and .metadata.compat.minBinaryVersion in a
# single jq pass so the file is never half-written. The minBinaryVersion arm
# is gated on the field already existing — we don't introduce it where the
# manifest didn't declare a compat block.
jq --arg v "$VERSION" '
  .version = $v
  | if (.metadata? // {}) | has("compat") and (.compat | has("minBinaryVersion"))
    then .metadata.compat.minBinaryVersion = $v
    else .
    end
' "$PLUGIN_JSON" > "${PLUGIN_JSON}.tmp"
mv "${PLUGIN_JSON}.tmp" "$PLUGIN_JSON"

jq --arg v "$VERSION" '.version = $v' "$MANIFEST_JSON" > "${MANIFEST_JSON}.tmp"
mv "${MANIFEST_JSON}.tmp" "$MANIFEST_JSON"

for file in "$PORTABLE_PLUGIN_JSON" "$CODEX_PLUGIN_JSON"; do
  jq --arg v "$VERSION" '.version = $v' "$file" > "${file}.tmp"
  mv "${file}.tmp" "$file"
done

echo "Synced version ${VERSION} to:"
echo "  - ${PLUGIN_JSON#${REPO_ROOT}/} (.version, .metadata.compat.minBinaryVersion)"
echo "  - ${MANIFEST_JSON#${REPO_ROOT}/} (.version)"
echo "  - ${PORTABLE_PLUGIN_JSON#${REPO_ROOT}/} (.version)"
echo "  - ${CODEX_PLUGIN_JSON#${REPO_ROOT}/} (.version)"
