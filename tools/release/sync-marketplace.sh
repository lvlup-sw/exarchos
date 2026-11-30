#!/usr/bin/env bash
# sync-marketplace.sh — Update the lvlup-sw marketplace clone with the current version,
# commit and push the Remit catalog entry.
#
# Called by the /release command after npm publish and local cache sync.
# Can also be run standalone to fix drift: `bash tools/release/sync-marketplace.sh`
#
# Flags:
#   --check    Verify marketplace is in sync without modifying anything (exit 1 on drift)
#   --no-push  Update locally but don't push to remote
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
MARKETPLACE_DIR="${HOME}/.claude/plugins/marketplaces/lvlup-sw"
CATALOGS=(.claude-plugin/marketplace.json .agents/plugins/marketplace.json)
CACHE_DIR="${HOME}/.claude/plugins/cache/lvlup-sw/remit"
INSTALLED_JSON="${HOME}/.claude/plugins/installed_plugins.json"

CHECK_MODE=false
NO_PUSH=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --check) CHECK_MODE=true; shift ;;
    --no-push) NO_PUSH=true; shift ;;
    *) echo "Unknown flag: $1" >&2; exit 2 ;;
  esac
done

if ! command -v jq &>/dev/null; then
  echo "Error: jq is required. Install with: sudo apt install jq" >&2
  exit 2
fi

VERSION=$(jq -er .version "$REPO_ROOT/package.json")

if [[ ! -d "$MARKETPLACE_DIR" ]]; then
  echo "Error: marketplace clone not found at ${MARKETPLACE_DIR}" >&2
  exit 2
fi

cd "$MARKETPLACE_DIR"
# Validate both descriptors before changing either catalog. Other plugins can
# have different source types or additional pins.
for catalog in "${CATALOGS[@]}"; do
  if ! jq -e '
    [.plugins[] | select(.name == "remit")] |
    length == 1 and (.[0].source | .source == "url" and
      (.url == "https://github.com/lvlup-sw/exarchos.git" or .url == "https://github.com/lvlup-sw/remit.git") and
      (.ref | type == "string") and (has("sha") | not))
  ' "$catalog" >/dev/null; then
    echo "Expected one release-tagged Remit Git source in $catalog" >&2
    exit 1
  fi
done

if [[ "$CHECK_MODE" == "true" ]]; then
  ERRORS=0
  for catalog in "${CATALOGS[@]}"; do
    if ! jq -e --arg v "$VERSION" --arg path "$catalog" '
      .plugins[] | select(.name == "remit") |
      .source.ref == ("v" + $v) and (.source | has("version") | not) and
        ($path != ".claude-plugin/marketplace.json" or .version == $v)
    ' "$catalog" >/dev/null; then
      echo "DRIFT: $catalog does not pin remit v$VERSION" >&2
      ERRORS=$((ERRORS + 1))
    fi
  done

  # Check installed_plugins.json
  if [[ -f "$INSTALLED_JSON" ]]; then
    INSTALLED_VERSION=$(jq -r '.plugins["remit@lvlup-sw"][0].version' "$INSTALLED_JSON")
    if [[ "$INSTALLED_VERSION" != "$VERSION" ]]; then
      echo "DRIFT: installed_plugins.json points to ${INSTALLED_VERSION}, repo is ${VERSION}" >&2
      ((ERRORS++)) || true
    fi
    INSTALLED_PATH=$(jq -r '.plugins["remit@lvlup-sw"][0].installPath' "$INSTALLED_JSON")
    if [[ ! -d "$INSTALLED_PATH" ]]; then
      echo "BROKEN: installed_plugins.json points to missing path ${INSTALLED_PATH}" >&2
      ((ERRORS++)) || true
    fi
  fi

  # Check for stale cache entries
  if [[ -d "$CACHE_DIR" ]]; then
    STALE=$(find "$CACHE_DIR" -maxdepth 1 -mindepth 1 -type d -not -name "$VERSION" 2>/dev/null)
    if [[ -n "$STALE" ]]; then
      echo "STALE: found old cache entries (harmless but wasteful):" >&2
      echo "$STALE" | sed 's/^/  /' >&2
    fi
  fi

  if [[ $ERRORS -gt 0 ]]; then
    echo "Marketplace check FAILED (${ERRORS} issue(s))" >&2
    exit 1
  fi
  echo "Marketplace in sync: remit v${VERSION}"
  exit 0
fi

# --- Update mode ---

echo "Syncing marketplace to remit v${VERSION}..."

for catalog in "${CATALOGS[@]}"; do
  scratch=$(mktemp "${catalog}.XXXXXX")
  jq --arg v "$VERSION" --arg path "$catalog" '
    (.plugins[] | select(.name == "remit")) |=
      (.source.ref = ("v" + $v) | del(.source.version) |
       if $path == ".claude-plugin/marketplace.json" then .version = $v else . end)
  ' "$catalog" > "$scratch"
  if ! cmp -s "$catalog" "$scratch"; then
    cat "$scratch" > "$catalog"
  fi
  rm -f "$scratch"
done

if ! git diff --quiet HEAD -- "${CATALOGS[@]}"; then
  git commit --only -m "chore: bump remit to ${VERSION} in marketplaces" -- "${CATALOGS[@]}"
  if [[ "$NO_PUSH" == "false" ]]; then
    git push origin main
  fi
fi

# 4. Verify installed_plugins.json
if [[ -f "$INSTALLED_JSON" ]]; then
  INSTALLED_VERSION=$(jq -r '.plugins["remit@lvlup-sw"][0].version' "$INSTALLED_JSON")
  if [[ "$INSTALLED_VERSION" != "$VERSION" ]]; then
    echo "  WARNING: installed_plugins.json still points to v${INSTALLED_VERSION}"
    echo "  Run step 5 of /release to update it"
  fi
fi

echo "Done."
