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

## Dispatch and collect results

Start independent tasks together when the harness supports parallel subagent calls. Each implementer works in its assigned Git worktree. If the harness has no subagent tool, keep the worktree isolation and execute the tasks in dependency order in-session.

Give a read-only reviewer the exact revision and review context. Use a fresh anonymous subagent when the harness supports it. If review runs in-session, report that the reviewer shared the implementer's context. Reserve edits to the integration checkout for the coordinator.

Collect each result before landing its head. A dependent task starts after its blockers have landed. Use the result tool of the harness for background work and record results directly for in-session work.

## Model Selection Guide

Use `settlementContract.taskVerification[taskId].riskTier` from the capsule to select a model through `agents.tier-models` in `.remit.yml`. The defaults are `low → haiku`, `medium → sonnet`, and `high → opus`. If the capsule has no tier for the task, omit `model` to use the session default. Override the model of one task through the `model` parameter of the dispatch primitive when needed.
