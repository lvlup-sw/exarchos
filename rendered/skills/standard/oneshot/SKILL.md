---
name: oneshot
description: "Lightweight workflow for straightforward changes: a short typed plan, one in-session task, and an optional PR. Two Remit calls: remit prepare compiles the capsule, and remit settle judges the task and moves the workflow to completed. The synthesis policy in the plan selects direct commit (never) or a PR (always). Use for trivial fixes, config tweaks, single-file changes, or exploratory work that does not need subagent dispatch or a separate review. Triggers: 'oneshot', 'quick fix', 'small change', or oneshot."
metadata:
  author: remit
  version: 2.0.0
  category: workflow
  phase-affinity: plan
---

# Oneshot Workflow Skill

A oneshot is a workflow with one task that the coordinator does in the session. It makes two Remit calls:

1. `remit prepare` starts the workflow from the approved typed plan and compiles one capsule.
2. `remit settle` judges the task claim, runs the integration suite at the integration tip, and moves the phase to `completed` in its commit.

The lifecycle is `plan`, `implementing`, an optional `synthesize`, and `completed`. Prepare walks `plan` to `implementing`. Settle walks the rest. There is no phase verb.

## VCS Provider

This skill makes no VCS provider call through Remit. When the plan selects a PR, the coordinator creates and merges the PR through its harness, outside governance. The direct-commit path needs no PR.

## When to use oneshot

Use oneshot when **all** of these are true:

- The change is bounded: one file, or a small cluster of two or three files.
- The work fits in one in-session implement-and-verify loop. No subagent dispatch is necessary.
- A short plan is enough. The goal is clear from the task description.
- No separate review is necessary. Direct commit is acceptable, or one PR review is enough.

Examples: a typo fix, a dependency bump, a missing null check, a CI YAML edit, a config key rename, a small helper script, an exploratory spike.

## When NOT to use oneshot

Do not use oneshot for these. Use the feature workflow (`ideate`) instead:

- Refactors that touch many files or modules
- Features that need subagent decomposition
- Work that needs design exploration or a comparison of approaches
- Work that needs a separate critic review
- Changes that land in stages (stacked PRs)

If the change grows larger than one task, stop. Do not settle the oneshot. Start a feature workflow with a new feature ID. The oneshot stream stays inert.

## Synthesis policy

The workflow block of the typed plan holds `synthesisPolicy`. Select it with the user before you write the plan:

| `synthesisPolicy` | Path | Use it when |
|---|---|---|
| `never` (default) | `implementing` to `completed`. The commits stay on the integration branch. | The user wants a direct commit. |
| `always` | `implementing` to `synthesize` to `completed`. Settle judges the synthesis boundary, and the harness opens the PR after the settle. | The user wants a PR for the change. |

Prepare refuses `on-request`, because no settlement can record a later request. If the user changes their mind after prepare, write the plan again with the other policy, get approval for the new bytes, and start a new workflow with a new feature ID.

## Step 1: Write the typed plan

Write a short design record at `docs/specs/YYYY-MM-DD-<feature>.md`, in the format of `@skills/plan/references/spec-template.md`, at `thin` depth:

- One `DR-N` requirement with its acceptance criteria.
- One task in the `remit-plan-v1` block, in the format of `@skills/plan/references/task-template.md`. Give it the files to change, the test files, the risk tier and the acceptance criteria.
- A `decisions` list in the plan block, in the format of the spec template.
- The workflow block with the synthesis policy:

```json
{
  "version": 1,
  "workflow": { "synthesisPolicy": "never" },
  "requirements": ["DR-1"],
  "tasks": [ { "id": "T-01", "title": "Fix the README typo", "implements": ["DR-1"], "blockedBy": [], "files": ["README.md"], "testFiles": [], "riskTier": "low", "boundaryTouching": false, "testLayer": "unit", "acceptance": ["README.md holds no occurrence of 'recieve'."], "instructions": "Replace the misspelled word.", "parallelizable": false } ],
  "decisions": []
}
```

Before the approval, read the code that the change touches. Find the points that the plan does not decide and that change what gets built. Ask about at most 12 of them in one message, the most important first. Each question stands alone, names the part, states the options and states your default. The user replies one time. Give each point the status `approved`, `answered` or `delegated`, as the spec template shows. A point with no answer is `delegated`. If no point is open, ask nothing, say so to the user in one line, and keep the `decisions` list empty, as in the example.

Write each point into the `decisions` list before you take the digest, with `round` 1 and the answer of an `answered` point. The list is the only record of the answers. If the reply is "approve" alone, record each point as `approved`. That reply is the approval of the file, so do not ask again. After any other reply, or when no point is open, show the file to the user and ask for approval. Read the approved file as raw bytes and keep its bare lowercase SHA-256 hex digest.

## Step 2: Prepare

For the PR path (`always`), create and check out an integration branch from the PR target before prepare. This example uses `git switch -c fix-readme-typo main`. The PR still targets `main`. For direct commit (`never`), use the branch you intend to update.

Write the bootstrap request to a file. Use the absolute checkout path as `repoRoot` and the checked-out integration branch as `baseRef`.

Review the exact check commands and options with the operator. If you have no approval for this profile, omit `verificationProfileDigest` on the first request. `VERIFICATION_APPROVAL_REQUIRED` returns the resolved profile and its digest without recording a capsule. Submit that digest only after the operator approves the profile. Use the same approval for later requests while the profile is unchanged. If repository or task rules apply, review the effective policy with the operator. Include the approved digest as `intent.approval.invariantPolicyDigest`.

```json
{
  "featureId": "fix-readme-typo",
  "repoRoot": "/project",
  "intent": {
    "mode": "bootstrap", "workflowType": "oneshot", "baseRef": "fix-readme-typo",
    "designDepth": "thin", "designRef": "docs/specs/2026-11-27-fix-readme-typo.md",
    "approval": { "decision": "approved", "designDigest": "<approved file sha256>", "verificationProfileDigest": "<approvedVerificationProfileSha256>" }
  }
}
```

```bash
remit prepare --input prepare-request.json --json
```

The receipt holds the capsule. `graph.stages` lists `single-agent:implementing`, and `boundary:synthesize` when the policy is `always`. Keep `capsuleVersion`, the `taskId` of the one task, its `baseCommit` and `settlementContract.integration.ref`. A refusal names its code and its recovery. The refusal table of `@skills/delegate/SKILL.md` applies.

## Step 3: Implement

Do the task in a linked worktree, never in the checkout that prepare read:

```bash
git worktree add .worktrees/<taskId> -b oneshot/<taskId> <baseCommit>
```

Scale the verification to the risk of the change, as `@skills/_shared/references/verification.md` describes. A oneshot defaults to the low tier: static analysis is enough for a trivial fix. A change to a schema, a type, an API, a shared contract or an I/O boundary is a higher tier. Cover the changed behavior with tests. Test-after is correct, but each test must be able to fail: a test that passes against a stubbed implementation covers nothing. Test-first (TDD) is an opt-in, never a requirement.

Build from the task context in the capsule, `graph.tasks[].taskContext`. Prepare puts each `approved` or `answered` decision of the list into `taskContext.boundKnowledge.decisions`, and each `delegated` point into `taskContext.boundKnowledge.delegatedChoices`. Build each bound decision as it is written, and choose each delegated point yourself.

Commit each logical change as one atomic commit. Leave no uncommitted file in the worktree.

## Step 4: Land and settle

Land the task branch on the integration ref with git. Settlement checks that the head is an ancestor of the integration tip:

```bash
git -C <integration checkout> merge --no-edit oneshot/<taskId>
```

For the delegated points of the plan in `boundKnowledge.delegatedChoices` (each id is an id of the `decisions` list, such as `D-1`), add to the claim at most four `rationale` entries with the `delegatedDecision` `implementation-approach`. Each statement starts with the point id, for example `D-1: a hash set holds the seen ids`, and holds at most 280 characters. With more than four points, put several points in one statement.

Then write one claim for the task and settle it:

```json
{
  "featureId": "fix-readme-typo",
  "capsuleVersion": 1,
  "batchId": "fix-readme-typo:1",
  "claims": [ { "taskId": "T-01", "fields": { "worktreePath": "/project/.worktrees/T-01", "branch": "oneshot/T-01" }, "evidence": [] } ]
}
```

```bash
remit settle --input settle-request.json --json
```

Settlement runs the gates of the task in its worktree and the integration suite at the integration tip. It then walks the stage path in one commit:

- `settled` with `phaseMove.kind: "moved"` and `phaseMove.to: "completed"`: the workflow is complete.
- `corrective-capsule`: the task is unresolved. Read `unresolved[].cause`, fix the task in its worktree, land the new head, and settle a new `batchId` on the same capsule.
- `rejected`: correct the claim and settle a new `batchId`.
- `phaseMove.kind: "stayed"` or `"not-decided"`: correct the false facts that `phaseMove.edges` or `phaseMove.reason` names, then settle a new `batchId`.

The other outcomes and errors are in `@skills/delegate/SKILL.md`. A retry of the same request with the same `batchId` returns the recorded verdict.

## Step 5: Finish

**Direct commit (`never`).** The commits are on the integration branch. Push them with git if the branch has a remote. Report:

```markdown
## Oneshot Complete (direct commit)

Workflow: <featureId>
Plan: <one-line summary>
Commits: <hash list>
```

**PR (`always`).** The settle reached the synthesis boundary, and the workflow is complete in Remit. Follow `@skills/synthesize/SKILL.md` to open the PR with harness tools. The PR review is the only review. Report:

```markdown
## Oneshot Complete (PR)

Workflow: <featureId>
PR: <url>
Tests: X pass | Build: 0 errors
```

Each report also lists each delegated point of the plan, with what you chose. Take the choices from the `rationale` entries of the settled claim. A point with no recorded choice gets its default:

```markdown
## Delegated choices

- D-1: Which data structure? Chose: a hash set holds the seen ids.
```

The person can correct a choice in plain words. A unit is never edited. A new decision supersedes it:

- **Before settle**, the correction is a deviation, in the loop that exists. Change the work, put the deviation on the batch, and settle as Step 4 describes.
- **After settle**, the correction is a new workflow with a new feature ID. Its plan holds a decision with a `supersedes` that names the earlier unit, as `<earlier featureId>#<decision id>`. Prepare of the new workflow marks that unit `superseded`. Do not prepare the settled workflow again: prepare refuses it (`PHASE_NOT_PREPARABLE`). Do not write a design revision for the correction.

`remit design --history <earlier featureId>#<decision id> --json` then shows the state `superseded`, the row that set it and the decision that replaced it.

## Anti-patterns

| Do not | Do instead |
|--------|------------|
| Skip the plan ("it is obvious") | Write the short typed plan. It is the approval and the record |
| Work in the checkout that prepare read | Work in a linked worktree from the `baseCommit` of the task |
| Skip verification because "it is a oneshot" | The low tier still passes static analysis. A higher tier adds tests that can fail |
| Grow a oneshot into a feature | Start a feature workflow with a new feature ID |
| Bundle unrelated changes into one commit | Keep commits atomic |
| Edit workflow state or move the phase by hand | Settle again. Only prepare and settle write workflow state |

## Completion criteria

- [ ] Typed plan with `workflowType` `oneshot` in the prepare request and the synthesis policy in the workflow block
- [ ] Plan approved by its digest, and `remit prepare` returned a capsule
- [ ] Task done in a linked worktree, verified to its risk tier, with atomic commits
- [ ] Task head landed on the integration ref
- [ ] `remit settle` moved the phase to `completed`
- [ ] For `always`: the PR opened through `@skills/synthesize/SKILL.md`
