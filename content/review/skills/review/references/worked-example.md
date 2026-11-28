# Worked Example: Review of the Integrated Diff

## Context

Feature: guard conditions for a request router. The coordinator lands the heads of all tasks on the integration ref, and dispatches one reviewer. The reviewer receives the integrated diff, the integration tip, the design record path and the `reviewContext` of the critic stage.

## Inputs Received

- **Diff:** `git diff 4f1c2e9a...9a7e3b10` (420 lines)
- **Tip:** `9a7e3b10…`, the integration tip after the last landing
- **Design record:** `docs/specs/2026-02-15-router-guards.md`, with 4 tasks

## Step 1: Read Spec Artifacts

The reviewer reads the design record (`docs/specs/2026-02-15-router-guards.md`). Its Design & Rationale section specifies 5 guard conditions; the decomposition section breaks them into 4 tasks with 12 test cases.

## Step 2: Run Verification Commands

```
npm run test:run          — 47 passed, 0 failed
npm run test:coverage     — 89% line, 82% branch
npm run typecheck          — clean
Test read — each of the 4 tasks has a test that fails against a stubbed-out implementation
```

All automated checks pass.

## Step 3: Trace Spec to Implementation

Subagent maps each design requirement to diff hunks:

| Requirement | Found in Diff | Test Exists |
|-------------|--------------|-------------|
| Guard: `planReviewComplete` | Yes — `guards.ts:34` | Yes |
| Guard: `allTasksComplete` | Yes — `guards.ts:52` | Yes |
| Guard: `allReviewsPassed` | Yes — `guards.ts:68` | Yes |
| Guard: `docsUpdated` | Yes — `guards.ts:81` | Yes |
| Error message on guard failure | **NOT FOUND** | No |

## Gap Found

Design specifies: "Guards must return descriptive error messages on failure." The implementation returns `false` without messages. This is a real spec gap.

## False-Positive Correction

Subagent initially flags "Missing rate-limit guard" as a spec gap. On re-reading the design, rate limiting is listed under "Future Work," not current scope. Subagent removes this from findings.

**Agent reasoning:** "Rate limiting appears in the design's Future Work section (not Technical Design). Flagging it would be scope creep. Removing from issues list."

## Critic Claim

```json
{
  "summary": "4 of 5 spec requirements met. Missing guard failure error messages.",
  "issues": [{
    "severity": "HIGH",
    "category": "spec",
    "file": "src/guards.ts",
    "line": 34,
    "description": "Guards return boolean without error messages",
    "required_fix": "Return { allowed: boolean, reason: string } per design spec"
  }],
  "critic": {
    "stageId": "review",
    "reviewedTip": "9a7e3b10…",
    "high": 1, "medium": 0, "low": 0,
    "dimensionResults": { "D1": { "passed": true, "findingCount": 0 }, "D2": { "passed": true, "findingCount": 0 } }
  }
}
```

The coordinator settles the claim. Settlement computes `NEEDS_FIXES`, because `high` is 1. The outcome is `corrective-capsule` with the cause `critic-needs-fixes`, and the phase stays at review. The coordinator dispatches a fixer, lands the fix, and asks for a review of the new tip.
