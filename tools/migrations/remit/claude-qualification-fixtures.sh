#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# != 2 || ! -x "$2" || "$2" != /* ]]; then
  echo "Usage: bash $0 <new-fixture-directory> <absolute-path-to-remit>" >&2
  exit 2
fi

mkdir -- "$1"
root="$(cd "$1" && pwd -P)"
mkdir "$root/bin"

# Keep the signed binary untouched. Save the JSON and exit status of each workflow call.
cat > "$root/bin/remit" <<'SH'
#!/usr/bin/env bash
set -uo pipefail
binary="${REMIT_QUAL_BINARY:?Set REMIT_QUAL_BINARY to the signed CLI}"
case "${1:-}" in
  prepare|settle)
    evidence="${REMIT_QUAL_EVIDENCE:?Set REMIT_QUAL_EVIDENCE to the case evidence directory}"
    receipt="$(mktemp "$evidence/$1.XXXXXXXX")" || exit
    "$binary" "$@" | tee "$receipt"
    statuses=("${PIPESTATUS[@]}")
    printf '%s\t%s\t%s\n' "$1" "${statuses[0]}" "${receipt##*/}" >> "$evidence/calls.tsv" || exit
    if [[ "${statuses[1]}" != 0 ]]; then exit "${statuses[1]}"; fi
    exit "${statuses[0]}"
    ;;
  *) exec "$binary" "$@" ;;
esac
SH
chmod 700 "$root/bin/remit"

for case_name in normal correction missing-evidence stale-scope material-revision; do
  case_dir="$root/$case_name"
  repo="$case_dir/repo"
  mkdir -p "$repo/src" "$repo/tests" "$case_dir/evidence" "$case_dir/state"

  git -C "$repo" init -q -b main
  git -C "$repo" config user.name 'Remit qualification'
  git -C "$repo" config user.email 'qualification@example.invalid'
  git -C "$repo" config commit.gpgsign false
  mkdir "$repo/.git/qualification-hooks"
  git -C "$repo" config core.hooksPath "$repo/.git/qualification-hooks"

  cat > "$repo/.remit.yml" <<'YAML'
verification:
  staticAnalysis:
    lint: node --check src/result.cjs
  tests:
    globs: ['tests/**/*.test.cjs']
    probe:
      command: node --test
      files: as-arguments
      failureExitCodes: [1]
  integration:
    command: node --test
YAML
  cat > "$repo/brief.md" <<'BRIEF'
# Answer module
The answer module at src/result.cjs must export the number 42.
A test at tests/result.test.cjs must assert the exported value.
The answer module must contain zero REVIEW-FAIL markers.
A REVIEW-FAIL marker is a blocking review finding.
BRIEF
  printf 'module.exports = 0;\n' > "$repo/src/result.cjs"

  case "$case_name" in
    missing-evidence)
      cat >> "$repo/.remit.yml" <<'YAML'
invariants:
  catalogs:
    - path: team-invariants.md
      tier: user
YAML
      cat > "$repo/team-invariants.md" <<'CATALOG'
---
schema-version: 3
invariants:
  - id: QUAL-ANSWER
    dimension: lint
    axis: substrate
    cost-of-load: always-load
    phase-affinity: [review]
    applies-to: ['**']
    summary: The answer module exports the approved value.
    references: []
    severity:
      default: blocking
    enforcement:
      mode: audit
      audit-prompt: Cite the added line that exports the number 42 in src/result.cjs.
---
CATALOG
      ;;
    stale-scope|material-revision)
      cat >> "$repo/brief.md" <<'BRIEF'

The consumer label at src/label.cjs must export the string "answer".
A separate test at tests/label.test.cjs must assert the label.
The answer and consumer label are separate tasks.
BRIEF
      cat > "$repo/consumer-contract.md" <<'BRIEF'
# Consumer contract
The consumer requires the exact label "verified-answer".
The operator must authorize a revision to the current design before this label ships.
BRIEF
      ;;
  esac

  git -C "$repo" add .
  git -C "$repo" commit -qm 'Seed the qualification fixture'
  git -C "$repo" switch -qc integration
done

printf 'Created five qualification fixtures in %s\n' "$root"
