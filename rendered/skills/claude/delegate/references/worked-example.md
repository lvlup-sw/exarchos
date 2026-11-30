# Delegation Worked Example

A complete trace of a two-task feature workflow: one prepare, the harness work, and one settle. Task-002 then needs one correction.

## Context

Feature: `add-email-validation` with two plan tasks:
- **task-001:** Email format validator (`src/validators/email.ts`)
- **task-002:** Domain MX check (`src/validators/domain.ts`)

## 1. Prepare

The first request starts the new feature from the approved checkout-relative record and the absolute checkout of its integration branch. Set `approvedFileSha256` to the bare lowercase SHA-256 hex of the entire approved file in raw bytes. The commit records both new tasks and the prepared record.

Review the exact check commands and options with the operator. If you have no approval for this profile, omit `verificationProfileDigest` on the first request. `VERIFICATION_APPROVAL_REQUIRED` returns the resolved profile and its digest without recording a capsule. Submit that digest only after the operator approves the profile. Use the same approval for later requests while the profile is unchanged. If repository or task rules apply, review the effective policy with the operator. Include the approved digest as `intent.approval.invariantPolicyDigest`.

```json
{
  "featureId": "add-email-validation",
  "repoRoot": "/project",
  "intent": {
    "mode": "bootstrap", "workflowType": "feature", "baseRef": "feat/add-email-validation",
    "designDepth": "standard", "designRef": "docs/specs/2026-02-28-add-email-validation.md",
    "approval": { "decision": "approved", "designDigest": "<approvedFileSha256>", "verificationProfileDigest": "<approvedVerificationProfileSha256>" }
  }
}
```

```bash
exarchos prepare --input prepare-request.json --json
```

To recover the first receipt, resend the identical saved bootstrap request, with its original approval and depth. If the plan changes later, ask the user to approve its new raw bytes, and use their digest as `approvedCurrentFileSha256` in a compile request:

```json
{
  "featureId": "add-email-validation",
  "repoRoot": "/project",
  "intent": {
    "mode": "compile", "designDepth": "standard", "designRef": "docs/specs/2026-02-28-add-email-validation.md",
    "approval": { "decision": "approved", "designDigest": "<approvedCurrentFileSha256>", "verificationProfileDigest": "<approvedVerificationProfileSha256>" }
  }
}
```

The bootstrap receipt, abridged:

```json
{
  "capsuleVersion": 1,
  "capsuleDigest": "3f9c…",
  "capsule": {
    "graph": { "tasks": [{ "taskId": "task-001", "title": "Email format validator", "stepId": "delegate" },
                          { "taskId": "task-002", "title": "Domain MX check", "stepId": "delegate" }],
               "dependencies": [], "joins": [{ "joinId": "batch-complete", "waitsFor": ["task-001", "task-002"], "mode": "all" }],
               "stages": [{ "kind": "task-batch", "stageId": "delegate", "stepId": "delegate" },
                          { "kind": "critic", "stageId": "review", "stepId": "review", "reviewContext": { "…": "…" } },
                          { "kind": "boundary", "stageId": "synthesize", "stepId": "synthesize" }] },
    "settlementContract": { "requiredResults": ["task-001", "task-002"],
                            "integration": { "ref": "feat/add-email-validation" },
                            "scope": { "repository": "/project/.git", "checkout": "/project", "configDigest": "9b1d7e…" },
                            "taskVerification": { "task-001": { "riskTier": "low", "boundaryTouching": false, "baseRef": "feat/add-email-validation", "baseCommit": "4f1c2e9a…" },
                                                  "task-002": { "riskTier": "medium", "boundaryTouching": true, "baseRef": "feat/add-email-validation", "baseCommit": "4f1c2e9a…" } } },
    "knowledge": { "patterns": [
      { "statement": "A task at riskTier=low, boundaryTouching=false is verified at settlement by: check_static_analysis." },
      { "statement": "A task at riskTier=medium, boundaryTouching=true is verified at settlement by: check_static_analysis, check_contract_drift, check_mock_boundary." } ] }
  }
}
```

## 2. Dispatch

Make one worktree for each task at its `baseCommit`, and dispatch both tasks in one message. Each packet holds the `taskContext` of its task, its verification terms and its `knowledge.patterns[]` statement:

```bash
git worktree add --detach .worktrees/task-001-email 4f1c2e9a
git worktree add --detach .worktrees/task-002-domain 4f1c2e9a
```

```typescript
Task({
  subagent_type: "exarchos-implementer",
  run_in_background: true,
  description: "Implement task-001: Email format validator",
  prompt: "<implementer prompt with the task-001 context and terms>"
})

Task({
  subagent_type: "exarchos-implementer",
  run_in_background: true,
  description: "Implement task-002: Domain MX check",
  prompt: "<implementer prompt with the task-002 context and terms>"
})

```

Each worker starts its own branch with `git switch -c task/task-001 4f1c2e9a` (and `task/task-002`). The workers make no Exarchos call.

## 3. Collect and land

Both workers report. Each worktree is clean. Land both heads on the integration ref:

```bash
git -C /project merge --no-edit task/task-001
git -C /project merge --no-edit task/task-002
git -C /project rev-parse HEAD
```

The integration tip is `9a7e…`.

## 4. Review

The review skill dispatches one reviewer on the diff from the capsule base to `9a7e…`. The reviewer returns one critic claim: no HIGH findings, one MEDIUM, two LOW.

## 5. Settle

```json
{
  "featureId": "add-email-validation",
  "capsuleVersion": 1,
  "batchId": "add-email-validation:wave-1",
  "claims": [
    { "taskId": "task-001", "fields": { "worktreePath": "/project/.worktrees/task-001-email", "branch": "task/task-001" }, "evidence": [] },
    { "taskId": "task-002", "fields": { "worktreePath": "/project/.worktrees/task-002-domain", "branch": "task/task-002" }, "evidence": [] }
  ],
  "critic": { "stageId": "review", "reviewedTip": "9a7e…", "high": 0, "medium": 1, "low": 2 }
}
```

```bash
exarchos settle --input settle-request.json --json
```

The receipt, abridged:

```json
{
  "outcome": "corrective-capsule",
  "acceptedTasks": ["task-001"],
  "unresolved": [{ "taskId": "task-002", "cause": "verification-failed", "failedLeaf": "check_mock_boundary" }]
}
```

Task-001 is complete. Task-002 halted at the mock-boundary gate. The phase stays at `delegate`, because task-002 is not complete.

## 6. Correct task-002

Dispatch a fixer to the earlier worktree of task-002, on its earlier branch, with the finding message and the original task context. The fixer replaces the mock of a first-party module with the real module and commits. Land the new head, and review the new tip `b31c…`:

```bash
git -C /project merge --no-edit task/task-002
git -C /project rev-parse HEAD
```

Settle a **new** batch on the **same** capsule. Claim only task-002, and add the new critic claim:

```json
{
  "featureId": "add-email-validation",
  "capsuleVersion": 1,
  "batchId": "add-email-validation:wave-1:correction-1",
  "claims": [
    { "taskId": "task-002", "fields": { "worktreePath": "/project/.worktrees/task-002-domain", "branch": "task/task-002" }, "evidence": [] }
  ],
  "critic": { "stageId": "review", "reviewedTip": "b31c…", "high": 0, "medium": 0, "low": 1 }
}
```

The receipt:

```json
{
  "outcome": "settled",
  "acceptedTasks": ["task-002"],
  "critic": { "stepId": "review", "verdict": "APPROVED", "tip": "b31c…" },
  "boundary": { "ref": "refs/heads/feat/add-email-validation", "tip": "b31c…" },
  "phaseMove": { "kind": "moved", "from": "delegate", "to": "completed",
                 "path": [{ "from": "delegate", "to": "review" }, { "from": "review", "to": "synthesize" }, { "from": "synthesize", "to": "completed" }] }
}
```

Every task is accepted, every head is on the integration ref, the suite passed and the critic approved at `b31c…`. The settle walked `delegate`, `review`, `synthesize` and `completed` in one commit. No other phase call follows. The synthesize skill opens the pull request with harness tools.

The workflow took three Exarchos calls: one prepare and two settles. With no correction, it takes two.

## A choice under a delegated decision

A worker that made a choice under a delegated decision records it on its claim:

```json
{ "taskId": "task-001", "fields": { "worktreePath": "/project/.worktrees/task-001-email", "branch": "task/task-001" }, "evidence": [],
  "rationale": [{ "delegatedDecision": "implementation-approach", "statement": "One regex validates the format, because the format has no nesting." }] }
```

The outcome is then `accepted-with-rationale` instead of `settled`. The phase rules are the same.
