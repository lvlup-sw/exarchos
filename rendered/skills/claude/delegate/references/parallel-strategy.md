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


## Dispatching Parallel Tasks

**Critical:** Use a single message with multiple subagent invocations. The spawn primitive of the runtime renders the parallel dispatch:

```typescript
// CORRECT: Single message, parallel execution
Task({
  subagent_type: "exarchos-implementer",
  run_in_background: true,
  description: "Task 001",
  prompt: "<full context for Task 001>"
})

Task({
  subagent_type: "exarchos-implementer",
  run_in_background: true,
  description: "Task 002",
  prompt: "<full context for Task 002>"
})


// WRONG: Separate messages = sequential
```

## Dispatch Shape by Posture

**What the agent can touch** decides the launch shape, not convenience. Each role has one posture, and each posture has one shape. The table below is that map. Where a runtime cannot launch a shape, the shape resolves to its fallback (below), not to an improvised form.


The shapes:

| Posture | Emitted launch shape | At the call site |
|---------|----------------------|------------------|
| `read-only` | `subagent: true`, `naming: "anonymous"`, `workspace: "inherited"` | Anonymous async subagent. **Omit `name`.** No worktree — nothing is mutated. |
| `task-isolated` | `subagent: true`, `naming: "named"`, `workspace: "worktree"` | Named **and** worktree-isolated. Both, never one. |
| `shared-mutating` | `subagent: false`, `naming: "anonymous"`, `workspace: "main-worktree"` | Not a subagent at all — run it in the main worktree. |

### Read-Only Dispatch: Never Name It

Reviewers, plan-review panels and researchers are `read-only`. Worktree isolation buys nothing, because they write nothing. The shape is a plain anonymous async subagent, and `naming: "anonymous"` is a prohibition, not a default:

```typescript
// CORRECT — anonymous fan-out of a read-only panel, no name on any spawn
Task({
  subagent_type: "exarchos-reviewer",
  run_in_background: true,
  description: "Plan review voter 1",
  prompt: "<provisioned review prompt>"
})

Task({
  subagent_type: "exarchos-reviewer",
  run_in_background: true,
  description: "Plan review voter 2",
  prompt: "<provisioned review prompt>"
})


// WRONG — a name with no isolation. The spawn reports success and the agent
// never runs the prompt. Only a fresh anonymous dispatch does the work.
```

You cannot see that WRONG form fail: the spawn succeeds, the agent looks alive, and nothing runs. A plan-review panel dispatched that way produced phantom agents and **zero verdicts**. Verify a read-only wave by its verdicts, never by its liveness.

A `task-isolated` wave is the opposite case, and the two shapes must not be blended. It carries a name **because** it is worktree-isolated and the coordinator lands its branch. A name buys nothing without a worktree, and it costs the entire dispatch.

When a runtime does not support subagent spawn, each shape resolves to its fallback. Read-only work runs inline in the context of the caller. That is degraded, because it is no longer fresh-context, and the caller must say so. A `task-isolated` wave falls back to an **anonymous** dispatch into the shared checkout, one task at a time. A fallback is never named-without-isolation, because a fallback must still run the prompt.


## Dispatch Properties

| Property | Subagent Mode |
|----------|------------------------------------------------------------------------|
| Parallel dispatch | Multiple subagent invocations in one message (see example above) |
| Waiting / monitoring | `TaskOutput({ task_id, block: true })` (no live visibility) |
| Visibility | None (background) |
| Cross-task deps | The coordinator dispatches a dependent task after its blockers land |
| State updates | None. `settle` records the result of each task |
| Quality gates | `settle` runs the gates of each claimed task and the integration suite at the tip |
| Model control | The capsule term `taskVerification[taskId].riskTier` through `agents.tier-models` |
| Max parallelism | Unlimited |
| Resume on crash | The worktrees and their commits survive |

## Waiting for Parallel Completion

```text
// Wait for all background tasks through the result-collection primitive of the runtime
TaskOutput({ task_id, block: true })
// (poll or await each task_id on poll-based runtimes; inline on runtimes that return replies in the dispatching turn)
```

## Model Selection Guide

Model selection comes from `.exarchos.yml`. The tier is the capsule term `settlementContract.taskVerification[taskId].riskTier`, resolved through `agents.tier-models` (per-agent override, then default-model, then fallback). Override the model of one task through the `model` parameter of the dispatch primitive when needed.
