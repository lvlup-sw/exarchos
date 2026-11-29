# The Critic Claim

The reviewer returns one critic claim. The coordinator puts it into a settle request under the key `critic`. Settlement validates it with the schema of the settle request, and refuses a claim that breaks a rule (`INVALID_INPUT`).

| Field | Rule |
|-------|------|
| `stageId` | The `stageId` of the `critic` stage of the capsule (`graph.stages`). For a feature it is `review` |
| `reviewedTip` | The full SHA (40 or 64 hex characters) of the integration tip that the reviewer read |
| `high`, `medium`, `low` | The counts of the findings by severity, whole numbers from 0 |
| `blockedReason` | Optional. Present only when the review cannot proceed. It gives `BLOCKED` |
| `dimensionResults` | Optional. One entry for each dimension or invariant id: `{ "passed": <boolean>, "findingCount": <n> }`. `passed` is `false` only when the dimension has a HIGH finding or a blocking invariant is violated |
| `pluginFindings` | Optional. The findings of a companion plugin, as objects |

## What settlement does with it

1. Settlement observes the tip of the integration ref and runs the integration suite there.
2. A claim whose `reviewedTip` is not that tip is stale and gets no verdict.
3. A claim at a tip where the suite failed gets no verdict.
4. Otherwise settlement computes the verdict: `BLOCKED` when `blockedReason` is present, `NEEDS_FIXES` when `high` is more than 0 or a `dimensionResults` entry has `passed: false`, and `APPROVED` otherwise.
5. Settlement runs the critic checks of the capsule on the diff from the capsule base to that tip: a security pattern scan (advisory) and the check-mode invariants that `reviewContext.invariantIds` pins. A blocking check-mode violation gives a HIGH finding, so the critic does not approve.
6. `APPROVED` with every task accepted and every head on the integration ref closes the synthesis boundary, and the settle walks to `completed`.

## Dimensions

| Key | Dimension | Source |
|-----|-----------|--------|
| `D1` | Security | `review-checklist.md`, security patterns |
| `D2` | Static analysis | `review-checklist.md`, the lint and typecheck result |
| `D3` | Context economy | `review-checklist.md` |
| `D4` | Operational resilience | `review-checklist.md` |
| `D5` | Workflow determinism | `review-checklist.md` |
| `<invariant id>` | One audit-mode invariant | The statement of the invariant in the capsule authority |
