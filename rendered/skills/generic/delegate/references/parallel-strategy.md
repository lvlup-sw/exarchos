# Parallel Execution Strategy

## Identifying Parallel Groups

Group the ready nodes of the pinned capsule graph, and respect every fan-in blocker. Use the authored order for ties. A dependent task starts from a clean fork that holds the heads of its direct blockers, and it records its full `forkCommit`. Partial batches keep the same capsule while its terms apply, and a corrected claim takes a new `batchId`.

```markdown
## Parallel Groups

Group A (can run simultaneously):
- Task 001: Types
- Task 002: Interfaces

Group B (depends on Group A):
- Task 003: Implementation
- Task 004: API handlers
```

Dispatch Group B only after the heads of Group A have landed on the integration ref.


## Dispatch Shape by Posture

**What the agent can touch** decides the launch shape, not convenience. Each role has one posture, and each posture has one shape. The table below is that map. Where a runtime cannot launch a shape, the shape resolves to its fallback (below), not to an improvised form.


When a runtime does not support subagent spawn, each shape resolves to its fallback. Read-only work runs inline in the context of the caller. That is degraded, because it is no longer fresh-context, and the caller must say so. A `task-isolated` wave falls back to an **anonymous** dispatch into the shared checkout, one task at a time. A fallback is never named-without-isolation, because a fallback must still run the prompt.


## Model Selection Guide

Model selection comes from `.exarchos.yml`. The tier is the capsule term `settlementContract.taskVerification[taskId].riskTier`, resolved through `agents.tier-models` (per-agent override, then default-model, then fallback). Override the model of one task through the `model` parameter of the dispatch primitive when needed.
