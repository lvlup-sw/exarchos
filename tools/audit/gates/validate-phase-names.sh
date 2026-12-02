#!/usr/bin/env bash
# Validate Phase Names
# Validates phase IDs used in skill frontmatter.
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

Validate that skill docs use stage or harness phase IDs.

Required:
  --repo-root <path>    Repository root with content/ and src/workflow/stages/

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

STAGE_TEMPLATE="$(cd -- "$REPO_ROOT" && pwd)/src/workflow/stages/template.ts"
TOOL_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../../.." && pwd)"
ALL_VALID_PHASES="$(
    cd -- "$TOOL_ROOT"
    node --import tsx --input-type=module - "$STAGE_TEMPLATE" <<'JS'
import { pathToFileURL } from 'node:url';

const { stageStepIds } = await import(pathToFileURL(process.argv[2]).href);
// Skills also use phase affinity for harness work before prepare.
const harnessPhases = [
    'plan',
    'triage', 'investigate', 'rca', 'design',
    'explore', 'brief', 'overhaul-plan', 'overhaul-plan-review',
];
for (const step of [...stageStepIds(), ...harnessPhases]) console.log(step);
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
