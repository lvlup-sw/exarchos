---
name: review
description: "Single adversarial review pass over the integrated diff at the tip of the integration ref. One fresh-context reviewer judges spec-compliance, code quality and test adequacy together, and returns one critic claim (finding counts, reviewedTip, dimensionResults). The coordinator submits the claim with exarchos settle, which computes the verdict. Triggers: /review, 'review the changes', or after delegation lands its heads. Do NOT use for plan-review (that is its own dispatched gate) or for debugging."
metadata:
  author: exarchos
  version: 3.0.0
  mcp-server: exarchos
  category: workflow
  phase-affinity: review
---

# Review Skill

## Overview

One adversarial review pass over the **complete integrated diff**: the diff from the capsule base to the tip of the integration ref. A single fresh-context reviewer judges spec-compliance, code quality and test adequacy **together**. The pass returns **one critic claim**. The skill makes no Exarchos call. The coordinator submits the claim with `{{EXARCHOS_CLI}} settle`, and settlement computes the verdict at the tip that it observes.

> **Posture:** you are an ADVERSARIAL reviewer. Your job is to find what is wrong, not to confirm what is right.

> **MANDATORY:** before you accept a reason to approve without full verification, read `references/rationalization-refutation.md`. It lists every common excuse with a counter-argument and the correct action.

## Execution Context

This skill runs in a SUBAGENT that the coordinator spawns, not inline. The reviewer starts clean, with no authoring transcript.

The coordinator:
1. Reads the capsule: the `critic` stage of `graph.stages` (its `stageId` and `reviewContext`), `authority.invariants[]` and the pinned base commit of the root tasks.
2. Reads the integration tip after the last landing: `git -C <integration checkout> rev-parse HEAD`.
3. Makes the integrated diff once with git: `git -C <integration checkout> diff <baseCommit>...<tip>`.
4. Dispatches one reviewer agent through the spawn primitive of the runtime. The prompt holds the diff, the tip, the design record path, `reviewContext.acceptance` and the statements of the invariants that `reviewContext.invariantIds` names.

The reviewer is `read-only`. Dispatch it anonymous, with no worktree (see the delegate reference `parallel-strategy.md`).

### Intent grounding (intended-vs-delivered)

`reviewContext.acceptance` and the design record state the **intended** change. Verify the delivered diff against them:

- **Intended-but-missing**: a surface or outcome that the intent calls for and the diff does not deliver. Report it as a `spec` issue.
- **Delivered-but-unintended (scope creep)**: changes outside the intended surfaces with no spec justification. Report it as a `spec` issue.

## What the pass covers

Review the **combined** diff of all tasks in one view. This catches interface mismatches between tasks, bugs that are not visible in one task, and inconsistent patterns. Cover all three lenses in the single pass:

1. **Spec-compliance**: functional completeness, specification alignment, intended-vs-delivered. See `references/spec-compliance-checklist.md`.
2. **Test adequacy**: outcome-based and scaled to the tier. For each medium or high task, read the tests that the task added or changed. Each one must assert the changed behavior and go red against a stubbed-out implementation. A test that cannot fail is a finding against that task. A low-tier task needs no test unless its behavior is not obvious.
3. **Code quality**: correctness, SOLID, error handling, security, performance, maintainability and test quality (behavioral, structure-insensitive, deterministic, specific). See `references/code-quality-checklist.md`, `references/security-checklist.md` and `references/typescript-standards.md`.

### The review checklist

`references/review-checklist.md` holds the checks that the reviewer runs by reading the diff: security patterns (D1), the static-analysis result (D2), context economy (D3), operational resilience (D4) and workflow determinism (D5). Record one entry for each dimension in `dimensionResults`. Set `passed` to `false` only when the dimension has a HIGH finding. A dimension with only MEDIUM or LOW findings gets `passed: true` and its `findingCount`.

Settlement runs the static analysis of each task, the integration suite at the tip, a security pattern scan and the check-mode invariants itself. The reviewer does not run them as gates, and it does not repeat their verdicts. It reports what it reads in the diff.

### Invariants: audit-mode judgment is YOURS

`reviewContext.invariantIds` names the invariants that the critic stage pins. Settlement decides the `mode: check` invariants mechanically. It **cannot decide `mode: audit` invariants**. Those need the judgment of a reviewer, which is you.

**Answer every audit-mode id in `reviewContext.invariantIds`.** For each one, read its statement, judge the diff against it, and:

- **Violated**: report a finding with `category` set to the invariant id, and `severity` from the severity of the invariant (`blocking` gives `HIGH`, `advisory` gives `MEDIUM`). For a `blocking` invariant, record `{ "passed": false, "findingCount": <n> }` under the invariant id in `dimensionResults`. For an `advisory` invariant, record `{ "passed": true, "findingCount": <n> }`, so the MEDIUM finding is counted but does not block.
- **Satisfied**: record `{ "passed": true, "findingCount": 0 }` under the invariant id, so the id is visibly accounted for.

These answers go in the `dimensionResults` of the `critic` claim that you give to `settle`. Settlement gives `NEEDS_FIXES` for a claim that marks a dimension as failed, whatever its counts.

An audit-mode invariant that you did not answer is **not** a passing invariant. It is a check that did not run.

## Required output format

The reviewer MUST return one JSON object. Any other format is an error.

```json
{
  "summary": "1-2 sentence summary",
  "issues": [
    {
      "severity": "HIGH | MEDIUM | LOW",
      "category": "spec | tdd | coverage | security | solid | dry | perf | naming | test-quality | <invariant id> | other",
      "file": "path/to/file",
      "line": 123,
      "description": "Issue description",
      "required_fix": "What must change"
    }
  ],
  "critic": {
    "stageId": "<stageId of the critic stage>",
    "reviewedTip": "<the integration tip that the reviewer read>",
    "high": 0,
    "medium": 0,
    "low": 0,
    "dimensionResults": { "D1": { "passed": true, "findingCount": 0 } }
  }
}
```

The counts of `critic` are the counts of `issues` by severity. When the review cannot proceed (no spec, an unreadable diff, a question that only a person can answer), add `blockedReason` to `critic`. See `references/critic-claim.md` for the field rules.

## Verdict

Settlement computes the verdict from the claim at the tip that it observes. The reviewer does not choose it:

| Claim | Verdict |
|-------|---------|
| `blockedReason` is present | `BLOCKED` |
| `high` is more than 0 | `NEEDS_FIXES` |
| A `dimensionResults` entry has `passed: false` | `NEEDS_FIXES` |
| Otherwise | `APPROVED` |

A claim for another tip than the observed integration tip is stale and gets no verdict. A claim at a tip where the integration suite failed gets no verdict either.

## Settle the claim

**From the delegate skill:** return the critic claim to the coordinator. The coordinator puts it into the batch of the delegate skill (Step 5) beside the task claims, and settles one batch.

**After a critic fix:** when no task claim waits, settle a critic-only batch on the same capsule, under a new `batchId`:

```json
{
  "featureId": "<featureId>",
  "capsuleVersion": <capsuleVersion>,
  "batchId": "<featureId>:critic-2",
  "critic": { "stageId": "review", "reviewedTip": "<tip>", "high": 0, "medium": 0, "low": 1 }
}
```

```bash
{{EXARCHOS_CLI}} settle --input critic-request.json --json
```

Read the receipt as the delegate skill says (Step 5, Read the receipt):

- **`APPROVED` and the boundary holds**: the settle walked to `completed`. Go to the synthesize skill.
- **`NEEDS_FIXES`**: the outcome is `corrective-capsule` with the cause `critic-needs-fixes`. Fix the HIGH findings with the delegate skill in fix mode (`--fixes`). Land the fixes, review the new tip, and settle a critic-only batch again.
- **`BLOCKED`**: report the blocked reason to a person.

There is no phase verb. Settlement moves the phase in its commit.

## Fix loop

Settlement sets no limit on critic rounds. Use the escalation bound of the config (`escalation.maxIterations`, default **5**):

- **Auto-fix**: under the bound, and the findings are mechanical. Dispatch the fixers, land the fixes and review again.
- **Escalate to the user**: the bound is reached, OR a finding is **intent-touching** (a `spec` issue that changes what was asked for). Show the findings and ask how to continue. A person decides, not the loop.

> **Companion plugin (platform-dependent):** on platforms with skill support, the coordinator can also run `impeccable:critique` for frontend diffs. Add its findings to `issues` and to the counts, and pass them as `pluginFindings` on the critic claim.

## Anti-patterns

| Don't | Do instead |
|-------|-----------|
| Confirm what is right | Hunt for what is wrong (adversarial posture) |
| Approve tests you did not read | Read the tests of each medium or high task, and confirm each one can fail |
| Treat an unanswered audit-mode invariant as a pass | Answer every audit-mode id in `reviewContext.invariantIds` |
| Review another tip than the claim names | Review the tip that you put in `reviewedTip` |
| Rubber-stamp on a rationalization | Read `references/rationalization-refutation.md` |
| Let scope creep pass | Report intended-vs-delivered drift as a `spec` issue |
| Block on LOW-priority nits | Record them, and keep blocking for HIGH |

## References

| File | Purpose |
|------|---------|
| `references/critic-claim.md` | The fields of the critic claim, and what settlement does with it |
| `references/review-checklist.md` | The checks of dimensions D1 to D5 |
| `references/spec-compliance-checklist.md` | Spec-compliance criteria |
| `references/code-quality-checklist.md` | Code quality criteria |
| `references/security-checklist.md` | Security criteria |
| `references/typescript-standards.md` | TypeScript conventions |
| `references/review-report-template.md` | A report layout for a person |
| `references/rationalization-refutation.md` | Excuses to approve without verification |
| `references/worked-example.md` | One review from the diff to the critic claim |
