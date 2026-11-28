#!/usr/bin/env bash
# Validate Phase Names
# Ensures skill docs use authored phase IDs (not display names or legacy action strings).
#
# Usage: validate-phase-names.sh --repo-root <path>
#
# Exit codes:
#   0 = all phase names valid
#   1 = mismatches found
#   2 = usage error
set -euo pipefail

# ============================================================
# ARGUMENT PARSING
# ============================================================

REPO_ROOT=""

usage() {
    cat << 'USAGE'
Usage: validate-phase-names.sh --repo-root <path>

Validate that skill docs use authored phase IDs.

Required:
  --repo-root <path>    Repository root (must contain content/ and src/workflow/definitions/)

Exit codes:
  0  All phase names valid
  1  Mismatches found
  2  Usage error
USAGE
}

while [[ $# -gt 0 ]]; do
    case "$1" in
        --repo-root)
            if [[ -z "${2:-}" ]]; then
                echo "Error: --repo-root requires a path argument" >&2
                exit 2
            fi
            REPO_ROOT="$2"
            shift 2
            ;;
        --help)
            usage
            exit 0
            ;;
        *)
            echo "Error: Unknown argument '$1'" >&2
            usage >&2
            exit 2
            ;;
    esac
done

if [[ -z "$REPO_ROOT" ]]; then
    echo "Error: --repo-root is required" >&2
    usage >&2
    exit 2
fi

if [[ ! -d "$REPO_ROOT/content" ]]; then
    echo "Error: No content/ directory found at $REPO_ROOT" >&2
    exit 2
fi

# ============================================================
# READ THE AUTHORED PHASE IDS
# ============================================================

ALL_VALID_PHASES="$(node --input-type=commonjs - "$REPO_ROOT/src/workflow/definitions" <<'JS'
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const definitions = process.argv[2];
const steps = new Set();
for (const file of readdirSync(definitions).filter((name) => name.endsWith('.workflow.json'))) {
    const definition = JSON.parse(readFileSync(join(definitions, file), 'utf8'));
    for (const step of definition.steps) steps.add(step.stepId);
}
if (steps.size === 0) throw new Error('No authored phase IDs');
for (const step of steps) console.log(step);
JS
)" || exit 2

# ============================================================
# COLLECT AND VALIDATE PHASE-AFFINITY FROM SKILL FRONTMATTER
# ============================================================

ERRORS=()

# Parse phase-affinity from SKILL.md frontmatter
while IFS= read -r -d '' skill_md; do
    [[ ! -f "$skill_md" ]] && continue

    # Skip test fixtures
    if [[ "$skill_md" == *"/test-fixtures/"* ]]; then
        continue
    fi

    skill_name="$(basename "$(dirname "$skill_md")")"

    # Extract frontmatter (between --- fences)
    in_frontmatter=false
    in_affinity=false
    line_num=0
    while IFS= read -r line; do
        line_num=$((line_num + 1))
        if [[ "$line" == "---" ]]; then
            if [[ "$in_frontmatter" == true ]]; then
                break  # End of frontmatter
            else
                in_frontmatter=true
                continue
            fi
        fi

        if [[ "$in_frontmatter" != true ]]; then
            continue
        fi

        # Detect phase-affinity key
        if [[ "$line" =~ ^[[:space:]]*phase-affinity: ]]; then
            # Check for inline value (single string)
            value="${line#*phase-affinity:}"
            value="${value#"${value%%[![:space:]]*}"}"  # trim leading whitespace
            if [[ -n "$value" ]]; then
                # Single-value phase-affinity
                if ! echo "$ALL_VALID_PHASES" | grep -Fxq -- "$value"; then
                    ERRORS+=("$skill_md:$line_num: phase-affinity '$value' is not a valid authored phase ID")
                fi
                continue
            fi
            in_affinity=true
            continue
        fi

        # Parse list items under phase-affinity
        if [[ "$in_affinity" == true ]]; then
            if [[ "$line" =~ ^[[:space:]]*-[[:space:]]+(.*) ]]; then
                phase_value="${BASH_REMATCH[1]}"
                phase_value="${phase_value#"${phase_value%%[![:space:]]*}"}"  # trim
                if ! echo "$ALL_VALID_PHASES" | grep -Fxq -- "$phase_value"; then
                    ERRORS+=("$skill_md:$line_num: phase-affinity '$phase_value' is not a valid authored phase ID")
                fi
            else
                in_affinity=false  # End of list
            fi
        fi
    done < "$skill_md"
done < <(find "$REPO_ROOT/content" -name SKILL.md -print0)

# ============================================================
# OUTPUT
# ============================================================

echo "## Phase Name Validation Report"
echo ""

if [[ ${#ERRORS[@]} -eq 0 ]]; then
    echo "All phase-affinity values match authored phase IDs."
    echo ""
    echo "**Result: PASS**"
    exit 0
else
    echo "**Issues found: ${#ERRORS[@]}**"
    echo ""
    for err in "${ERRORS[@]}"; do
        echo "- $err"
    done
    echo ""
    echo "**Result: FAIL**"
    exit 1
fi
