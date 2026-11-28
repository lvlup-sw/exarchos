# Thorough Track

## Purpose

Fix bugs with rigor. Keep the knowledge in a root cause analysis.

## Stages

```
triage -> investigate -> rca -> design -> [typed plan, prepare] -> debug-implement -> debug-validate -> debug-review -> synthesize -> completed
  |          |           |       |                |                      |                  |                 |               |
  |          |           |       |                |                      |                  |                 |               +- the harness opens the PR
  |          |           |       |                |                      |                  |                 +- critic claim from the review skill
  |          |           |       |                |                      |                  +- integration suite at the tip
  |          |           |       |                |                      +- fix in a linked worktree, with tests
  |          |           |       |                +- the bootstrap records triage, investigate, rca and design
  |          |           |       +- short fix design
  |          |           +- full RCA document
  |          +- systematic investigation
  +- symptom, urgency, track
```

## 1. Triage

As on the hotfix track. The track is thorough when the urgency is `medium` or `low`, or when the root cause is not known.

## 2. Investigate

Use `investigation-checklist.md`. There is no time limit:
- Use an explore subagent for a complex investigation.
- Document all findings.
- Understand the full picture before you propose a fix.

## 3. Root cause analysis

**Design-time constraints first.** Before you select a fix approach, surface a **Constraints** section anchored to `.exarchos/invariants.md` (only when a catalog is registered), with the rules of `@skills/ideate/references/constraint-anchoring.md`. Anchor the "Fix Approach" of the RCA and the fix design against these invariants.

Write the RCA document with `rca-template.md`. Save it to `docs/rca/YYYY-MM-DD-<issue-slug>.md`.

## 4. Fix design

Write a short fix approach (two or three paragraphs, not a full design document). Check that it breaks no anchored invariant. Save it to `docs/rca/YYYY-MM-DD-<issue-slug>-fix.md`. Commit the RCA and the fix design on the integration branch.

## 5. Typed plan and prepare

Write the typed plan with one fix task and this workflow block:

```json
{ "track": "thorough", "symptom": "The parser drops the last line of a file with no newline.", "rcaPath": "docs/rca/2026-11-27-parser-last-line.md", "fixDesignPath": "docs/rca/2026-11-27-parser-last-line-fix.md" }
```

Get approval for the file, then prepare it as the skill shows. The workflow starts at `debug-implement`.

## 6. Fix

```bash
git worktree add .worktrees/<taskId> -b debug/<issue-slug> <baseCommit>
```

Write the characterization test and the fix test, then the fix (see the skill). Commit, and land the branch on the integration ref with `git merge`.

## 7. Review

Run the review skill on the integration tip. It returns one critic claim. Also check:
- [ ] The fix matches the root cause of the RCA.
- [ ] The fix matches the fix design.
- [ ] The regression test fails without the fix.

## 8. Settle

Settle one batch with the fix claim and the critic claim. The settle walks `debug-implement`, `debug-validate`, `debug-review` and `synthesize` to `completed`. A critic verdict of `NEEDS_FIXES` leaves the phase at `debug-review`: fix the findings on the integration ref, review the new tip, and settle a critic-only batch on the same capsule.

## 9. Synthesize

The workflow is complete in Exarchos. Follow the synthesize skill to push the branch and open the PR with harness tools. Put the RCA path in the PR body:

```bash
gh pr edit <number> --body "## Summary
[Brief description]

## Root Cause Analysis
See: docs/rca/YYYY-MM-DD-<issue-slug>.md

## Changes
- [change 1]

## Test Plan
- [test approach]"
```

**Human checkpoint:** confirm the merge.

## Track switching

### Hotfix to thorough

When the 15-minute time box ends without a clear root cause, tell the user, keep the findings, and continue on this track. No workflow exists yet, so the switch makes no Exarchos call.

### Thorough to escalate

If the fix needs architectural changes, stop before prepare and tell the user:

> This issue needs architectural changes that exceed the scope of a bug fix.
> Run `ideate` to design the solution. The investigation notes are in `<path>`.
