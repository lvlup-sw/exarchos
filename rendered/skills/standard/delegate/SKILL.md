---
name: delegate
description: "Dispatch implementation tasks to agent teammates in git worktrees from a prepared capsule, then settle the batch. Triggers: 'delegate', 'dispatch tasks', 'assign work', or /delegate. Compiles the workflow with remit prepare, spawns one worker for each task context, lands each head on the integration ref, and submits the results with remit settle. Supports --fixes flag. Do NOT use for single-file changes or polish-track refactors."
metadata:
  author: remit
  version: 4.0.0
  category: workflow
  phase-affinity: delegate
---

# Delegation Skill

Dispatch implementation tasks to subagents with full context, worktree isolation and verification scaled to risk. The skill has one flow: **Prepare, Dispatch, Land, Review, Settle.**

A normal workflow makes two Remit calls:

1. `remit prepare` compiles one immutable **capsule** for the workflow. The capsule holds the task graph, the context and the result contract of each task, the verification terms and the authority that judges the work.
2. `remit settle` judges one batch of evidence against that capsule. It verifies each accepted task, judges the critic claim at the integration tip, and moves the phase in its commit.

Between the two workflow calls, workers execute the pinned tasks with the harness's tools. Task verification may use the optional Testgen helper. A correction is another `settle` on the same capsule.

The coordinator also reads the design units of each task before dispatch. A read changes no state, so it is not a workflow call. A worker makes no call.

## Triggers

Activate this skill when:
- User runs `delegate` command
- Implementation plan is ready with extractable tasks
- User wants to parallelize work across subagents

**Exception: oneshot workflows skip delegation.** A oneshot runs one in-session task. If `workflowType` is `oneshot`, do not use this skill. See `@skills/oneshot/SKILL.md`.

## Core Principles

### Fresh Context Per Task (MANDATORY)

Each subagent MUST start with a clean, self-contained context:

- **No shared state assumptions.** Every subagent prompt contains the full task description, file paths, verification requirements and acceptance criteria. Never say "see the plan" or "as discussed earlier."
- **No cross-agent references.** Subagent A does not depend on output from subagent B, unless a dependency edge of the capsule graph orders them.
- **Isolated worktrees.** Each subagent works in its own `git worktree`. Parallel agents in the same worktree corrupt branch state.

`references/rationalization-refutation.md` lists the excuses that break this principle.

### Dispatch mode

Use the harness's native subagent tool for each task when available. Otherwise execute the tasks in order in-session, in the same isolated Git worktrees.

### Model selection: a reasoning TIER, never a version

The tier for a task is the capsule term `settlementContract.taskVerification[taskId].riskTier`. Prepare froze it from the plan. Resolve the model tier from it through `agents.tier-models` (defaults `low → haiku`, `medium → sonnet`, `high → opus`). An operator can override the map in `.remit.yml`. If no term exists for a task (for example, a fixer dispatch outside a batch), omit `model`, so the dispatch takes the session default.

Three rules make the whole policy:

1. **Never write a model version anywhere.** Do not write one in a dispatch, an agent spec, a skill or a prompt. No `claude-*-YYYYMMDD`, no `-latest`, no point releases. Pass the tier alias, and let the harness resolve it against its own catalog.
2. **Strength follows RISK, not role.** The agent choice selects the role (implementer, fixer, reviewer, scaffolder). The tier selects the strength. Every shipped agent spec declares `model: inherit`.
3. **If you need a version, read the catalog. Do not recall one.** A version from memory is stale.

---

## Step 1: Prepare

### Compile the capsule

For the first preparation of a new workflow, use the approved handoff from the plan skill. The coordinator supplies `approvedFileSha256`, the bare lowercase SHA-256 hex of the entire approved file as raw bytes. Use the checkout-relative `designRef` and the selected depth. Write the request to a file, and pass the file with `--input`:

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
remit prepare --input prepare-request.json --json
```

For task knowledge, name invariants by catalog id and local decisions by id in the approved plan. For example, `adrRefs: ["ADR-4"]` binds `.remit/knowledge/ADR-4.md`. Each decision must be a UTF-8 file of at most 4,096 bytes. The task packet includes the decision text and the rationale for the requirements that the task implements.

An explicit flag wins over the same key of the file. For a short request, flags alone are correct: `--feature-id`, `--repo-root` and `--intent '<json>'`.

For refactor, supply `"workflowType": "refactor"`. The workflow block of the plan holds the track and the scope assessment. For a user workflow type, supply its registered type.

**Bootstrap retry:** save the original request file. To recover its receipt, or to repair the stream index after `STATE_SYNC_FAILED`, resend the identical saved bootstrap request, with its original approval and depth. The reply is the original receipt, even if the checkout has advanced since.

**Compile continuation:** use `"mode": "compile"` for a later design revision or a newly approved edit on an existing stream. Keep the approved depth and reference. After an edit, get approval for the new bytes of the whole file and use their digest as `approvedCurrentFileSha256`. A stream that has a typed plan takes a typed intent on every later prepare:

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

`repoRoot` is required, and it is an absolute path. Pass the worktree where the integration branch is checked out. `prepare` reads the repository, the config and the invariant catalogs from that checkout. It pins the repository and the checkout in the capsule (`settlementContract.scope`), and the commit of `baseRef` for each task (`baseCommit`).

`prepare` records each new task in the same commit as its prepared record. Keep the receipt: `capsuleVersion` names the terms of every later settlement.

**A capped receipt.** When the receipt is over its response budget, it names its detail read. Read each page with the capsule verb, and follow `data.continuation` until you hold every task context:

```bash
remit capsule --stream-id add-email-validation --capsule-version <capsuleVersion> --offset 0 --limit 10 --json
```

The read is read-only. It reads the pinned custody of that exact capsule version. A refusal means: restore the named custody, or correct the input that the message names. Do not paste the current plan text in its place.

### What the capsule holds

Check `capsule.provenance.compilerVersion` before dispatch. A fresh prepare compiles the newest compiler, which lists the stage path of the whole workflow in `graph.stages`. A workflow whose latest capsule came from an older compiler keeps that compiler for its later prepares.

| In the capsule | What you read off it |
|----------------|----------------------|
| `graph.tasks[]`, `graph.dependencies[]`, `graph.joins[]` | The complete task DAG, the dependency edges, the fan-in joins and the immutable `taskContext` of each task |
| `graph.stages[]` | The stage path: the task batch, then the `critic` stage (its `stageId` and `reviewContext`), then the `boundary` stage |
| `settlementContract.taskVerification[taskId]` | The `riskTier` and `boundaryTouching` of the task (the model tier and the gates that settlement runs), and its pinned `baseRef` and `baseCommit` |
| `settlementContract.integration.ref` | The integration ref. The harness lands every accepted head on it before the settle |
| `settlementContract.scope` | The repository, the checkout that `prepare` read and the digest of its config files. Settlement refuses a worktree outside this scope and a config that changed after `prepare` |
| `knowledge.patterns[]` | One statement for each tier in the batch that names its gates. Put it into the worker prompt verbatim |
| `contracts.taskResults[taskId]` | What the task reports back: `worktreePath` (required), `branch` and its provenance (`files`, `implements`, `tests`, `acceptanceTestRef`) |
| `contracts.deviationEnvelope` | What a worker can propose when a capsule assumption is wrong (`invalidated-assumption`, `missing-context`), and which kinds are material (`materialDeviationKinds`) |
| `authority.invariants[]`, `authority.escalationBoundaries[]` | What judges the work, and what the worker escalates instead of deciding. Put them into every packet |
| `authority.delegatedDecisions[]` | The decisions that the capsule leaves to the worker, each with an `id`. Put them into every packet |
| `knowledge.rationale[]` | The design of record and, under a revised design, the accepted changes after it |
| `graph.tasks[].taskContext.boundKnowledge` | The bound decisions of the task (`decisions`), its delegated choices (`delegatedChoices`) and the testgen request of each decision check (`checks`), from the `decisions` list of the plan. The receipt counts them in `decisions`, and `decisions.unbound` names each decision that did not fit in a task |

**Refusals.** None of these compiled anything:

| Code | Meaning | Do |
|------|---------|----|
| `WORKFLOW_TYPE_UNSUPPORTED` | No registered definition for the workflow type | Stop and report the type to a person |
| `PHASE_NOT_PREPARABLE` | The stream is at a phase that prepare cannot compile | Read the stream with `remit describe -f <featureId>`, and report the phase to a person |
| `NOTHING_TO_PREPARE` | Every planned task is complete | Go to Step 4 (Review) |
| `NO_READY_TASKS` | Tasks are pending, and each one waits on a task that is not complete | Settle or fix the blocking tasks first. Tasks that wait on each other are a cycle to break in the plan |
| `BASE_UNRESOLVED` | The integration branch is missing, ambiguous, or outside the pinned workflow history | Supply an integration branch in `intent.baseRef` that descends from the pinned base, resolve a tag conflict if present, then prepare again |
| `SCOPE_UNRESOLVED` | `repoRoot` is not in a git work tree or is in another repository, the config does not load, a registered catalog does not resolve, or the config does not make static analysis blocking | Correct the cause that the message names, then prepare again (`references/troubleshooting.md`) |
| `UNKNOWN_DEPENDENCY`, `INVALID_TASK_ID`, `INVALID_TASK_STAMP`, `CAPSULE_UNSOUND` | The plan cannot be expressed as a capsule | Fix the plan, approve the edited bytes and prepare again |
| `DESIGN_APPROVAL_MISMATCH`, `PLAN_UNSOUND` | The approved bytes differ from the file, or the typed plan is invalid | Correct the source, get approval for its exact bytes and prepare again |
| `BOOTSTRAP_CONFLICT`, `BOOTSTRAP_INTEGRITY` | The stream has a different start, or its receipt cannot be validated | Check the saved request, and report an integrity failure to a person |
| `RUNTIME_UNFIT` | This runtime lacks a capability that settlement needs to verify the batch | Stop. Do not dispatch: the batch can never settle here |
| `REVISION_UNREADABLE` | The settlement bundle that holds the accepted changes of a design revision cannot be read | Restore the bundle in the run-bundle store, then prepare again |

A prepare with unchanged inputs returns its recorded capsule. A valid prepare with changed inputs records the next capsule version. Keep the same capsule across waves and partial batches while its terms apply. Prepare again for an approved change or a required recompile only.

### Worktrees

Each task works in its own linked worktree, which comes from the harness. The host makes it under native isolation, or the coordinator runs `git worktree add --detach .worktrees/<taskId>-<taskName> <baseCommit>` with the `baseCommit` of the task from the capsule. See `@skills/git-worktrees/SKILL.md`. No Remit call makes a worktree.

A task never runs in the checkout that `prepare` read, or in the primary worktree of the repository. Settlement refuses both (`the-checkout`). Under native isolation, confirm that the first `pwd` of each agent is under `.worktrees/` **before the agent edits a file**.

A root task starts its own branch at `<baseCommit>` with `git switch -c <own branch> <baseCommit>`. A dependent task starts at a clean commit that holds its direct blocker heads and the pinned base. It records that commit as `forkCommit` before it edits, and returns it when the result contract requires it. Settlement refuses a worktree whose HEAD does not hold the base (`base-not-held`), a worktree on `baseRef` (`on-the-base-branch`) and a worktree with uncommitted changes (`uncommitted-changes`).

### Task extraction

The capsule pins the terms **and** the context of each task. Copy `graph.tasks[].taskContext` and the referenced result contract into each packet. Do not parse the current plan text again, and do not shorten the acceptance obligations. Use `taskContext.source` as provenance only.

Build the design part of each packet from the design units of the task. Read them one time for each task, before its dispatch:

```bash
remit design -f <featureId> -t <taskId> --json
```

The answer holds the task, the text of each requirement that the task implements and each decision that reaches the task. It holds no other task. Each unit has its reference and its digest. Put the unit texts and the decisions into the packet verbatim, with their references. The packet is the whole context of the worker, so the worker makes no call and reads no design file.

- **`omitted` names a unit.** The budget left it out. Read again with a larger `--budget`, up to 14000 tokens.
- **The answer holds `fileRead`.** The file read is cheaper than the units. Read the record at `fileRead.path`, check its SHA-256 digest against `fileRead.digest`, and copy the requirement sections of the task into the packet.
- **`empty` is true.** The store holds no units for this capsule, for example a capsule from before the unit store. Use the task context alone.

The task context carries the decisions of the design plan. `taskContext.boundKnowledge.decisions` holds the knowledge files of `adrRefs`, then each `approved` and `answered` decision that reaches the task, with its digest. `taskContext.boundKnowledge.delegatedChoices` holds each `delegated` point, after the delegated decisions of the authority. Do not copy decisions from the design file. The one exception is a decision that `decisions.unbound` of the receipt names for a task: the capsule holds no room for it, so copy its entry from the `decisions` list of the approved plan into the packet of that task. The worker states each delegated point that it chose as a rationale under `implementation-approach`, with a statement that starts with the point id, for example `D-3: a hash set holds the seen ids`.

File paths in a packet are **relative to the worktree** (for example `src/foo.ts`). Never give an absolute path into the parent repository, and never give a `..` path that escapes the worktree root. Either one writes into the main worktree.

For a worked example of the whole flow, see `references/worked-example.md`.

---

## Step 2: Dispatch

Build each subagent prompt from `references/implementer-prompt.md`. Each prompt holds the full task context.

When the harness exposes the installed implementer agent and its instructions, pass just the task context and the capsule terms below. Otherwise include the implementer guidance in the prompt.

### The capsule terms in the prompt

Every packet carries, verbatim from the capsule:

1. **The verification terms of the task**: its `riskTier`, `boundaryTouching` and the `knowledge.patterns[]` statement for that tier. The worker then knows which gates settlement runs on its worktree. The prompt names `<baseCommit>` (or `<forkCommit>`) as the start of its own branch.
2. **The result contract**: the `contracts.taskResults[taskId]` fields. The completion report of the worker is the claim. No evidence field exists: settlement records the evidence when it runs the gates.
3. **The authority**: `authority.invariants[]`, `authority.escalationBoundaries[]` and the **deviation envelope**. If a capsule assumption is wrong, the worker reports a deviation instead of a silent workaround.
4. **The delegated decisions**: `authority.delegatedDecisions[]`, each with its `id`. The worker can record a choice as a rationale that names the `id`.
5. **The design units**: the requirement texts and the decisions from the design read of the task, then `taskContext.boundKnowledge.decisions` and `taskContext.boundKnowledge.delegatedChoices`. The worker builds each bound decision as it is written.
6. **The checks**: each entry of `taskContext.boundKnowledge.checks`, verbatim. An entry is the testgen request of an approved decision. Its `propertyRef` is the unit reference of the decision, and its `cases` are the approved table. The worker adds `framework`, `frameworkVersion` and `target`, runs `remit testgen generate_property_tests --input <request file>`, applies the patch, and writes the binding module. The worker changes no case, because settle compares the cases of the emitted test with the approved table. Testgen is the one Remit command that a worker runs.
7. **The accepted design changes**: under a revised design, the `knowledge.rationale[]` statements after the design of record.

The coordinator owns `prepare`, `settle` and the design reads. A worker makes no Remit call. Workers may load the optional execution guidance named in a task packet and use its permitted verification tools.

Dispatch independent tasks together when the harness supports parallel calls. Give each agent the self-contained implementer prompt and its assigned worktree.

For the grouping strategy and the dispatch posture of each role, see `references/parallel-strategy.md`. Dispatch a dependent task only after its blockers have landed (Step 3).

### Verification Ownership Contract (ONE owner per claim)

Every verification claim has **exactly one owner**. A second run of a claim that you do not own is duplicate work.

| Claim | Owner | Where it runs | Everyone else |
|-------|-------|---------------|---------------|
| "This task's behavior is covered and its tests can fail" | **Settlement** | `settle` runs the gates of each accepted task in the worktree that the claim names, under the tier that the capsule froze | The implementer runs its own tests and reports. The coordinator reads the findings and runs no gate |
| "This task's diff is clean (types, lint, contracts, mocks)" | **Settlement** | Same gates | Same |
| "The integrated tip is green" | **Settlement** | `settle` runs the integration suite once at the tip of the integration ref | Nobody runs the cumulative suite as a gate |
| "The integrated diff is correct" | **Critic** | The reviewer judges the diff at the integration tip, and `settle` judges its claim | The coordinator does not review the diff itself |

---

## Step 3: Collect and Land

### Collect

Collect the completed reports with the harness's result tool, or record them directly for work run in-session.

**Do NOT trust the self-assessment of the implementer.** The claim says where the work is. Settlement decides whether it is done.

**Verify the worktree state.** A dirty `git status` in a worktree is work that the claim does not name. Commit the files of the task, and remove each file that a test run left.

### Land each head on the integration ref

Before the settle, land the head of each task on `settlementContract.integration.ref`, one task at a time, in dependency order. The landing is a harness step with git, and it makes no Remit call:

```bash
git -C <integration checkout> merge --no-edit <task branch>
```

Use a fast-forward or a merge commit. Never squash or rebase a head, because the landed commit then holds no claimed head. Before a landing is tried again, `git merge-base --is-ancestor <task head> <integration ref>` exits 0 to skip the task or 1 to land it, and any other exit stops the landing.

Settlement checks that every accepted head is an ancestor of the integration tip. A head that did not land keeps the synthesis boundary open. Record the integration tip after the last landing: `git -C <integration checkout> rev-parse HEAD`. The reviewer reviews that tip.

---

## Step 4: Review

Run the review skill on the integration tip. It dispatches one fresh-context reviewer, and it returns one **critic claim**. It makes no Remit call.

Load `@skills/review/SKILL.md` with the feature ID.

Put the critic claim that the review skill returns into the batch of Step 5. Its `stageId` is the `stageId` of the `critic` stage of the capsule, and its `reviewedTip` is the integration tip that the reviewer read.

Read the rules in `settlementContract.invariantPolicy`. A mandatory audit needs a local operator judgment at the reviewed tip. Use `critic.invariantAudit.results` with the rule ID, `satisfied`, `violated`, or `insufficient`, and an exact cited line from the rule's diff. Ask the operator to review the rubric, the cited line and the judgment. Copy the approval digest from the settlement diagnostic to `critic.invariantAudit.approvalDigest` after the operator approves it. Use a new batch ID for the correction.


---

## Step 5: Settle

### Build the batch

From each completion report, build one **claim**. The fields are the fields of the result contract, and nothing else. An undeclared field is a finding:

```json
{
  "taskId": "task-001",
  "fields": {
    "worktreePath": "/project/.worktrees/task-001-email",
    "branch": "task/task-001",
    "files": ["src/email.ts"],
    "implements": ["..."],
    "tests": ["tests/email.test.ts"]
  },
  "evidence": []
}
```

**A task that is not completed gets a status, not a result.** A claim has an optional `status`. The default is `completed`. When the task has no result to verify, send one of the other three values:

| `status` | Send it when |
|----------|--------------|
| `failed` | The worker attempted the task and has no result to verify |
| `blocked` | The task cannot proceed until something outside the task changes |
| `skipped` | The task was not attempted in this run |

A claim with one of these three values needs a `reason` of at most 280 characters. It carries no `fields`, no `evidence` and no `rationale`. A completed claim carries no `reason`. Settlement refuses a claim that breaks one of these rules (`INVALID_INPUT`), and it judges nothing. Settlement runs no gate for such a claim, and the task stays unresolved.

**A choice inside the delegated freedom goes on the claim as a rationale.** A completed claim can record at most four choices, each `{ "delegatedDecision": "<id>", "statement": "<the choice>" }`, with a `statement` of at most 280 characters. A rationale changes no gate. An id that the capsule does not list gives the finding `rationale-not-delegated`, and the batch is rejected. A choice outside the delegated decisions is a deviation.

**A deviation says what changes, and for which tasks.** A deviation is `{ deviationKind, statement, affectedTasks?, proposedChange? }`. The worker supplies `proposedChange`. The coordinator fills `affectedTasks`, because only it holds the plan. A batch carries at most sixteen deviations, and one deviation names at most thirty-two tasks. Settlement rejects a deviation that names a finished task (`deviation-names-finished-task`), a task that this batch claims as completed (`deviation-names-claimed-task`) or an unknown task (`deviation-unknown-task`). A worker whose own task rests on a wrong assumption reports the task as `blocked`, and the deviation names that task.

### Submit the batch

Write the request to a file and settle it. The batch holds the task claims and the critic claim:

```json
{
  "featureId": "add-email-validation",
  "capsuleVersion": 1,
  "batchId": "add-email-validation:wave-1",
  "claims": [ { "taskId": "task-001", "fields": { "worktreePath": "...", "branch": "task/task-001" }, "evidence": [] } ],
  "critic": { "stageId": "review", "reviewedTip": "<integration tip sha>", "high": 0, "medium": 1, "low": 2 }
}
```

```bash
remit settle --input settle-request.json --json
```

For the overhaul track of refactor, the batch also holds the `documents` claim of the `overhaul-update-docs` stage. Without it, the walk stays at `overhaul-update-docs`. If no document needs an update, commit a short documentation review record on the integration branch before critic review. Include that new file in the claim at the documentation commit. See `@skills/refactor/references/overhaul-track.md`.

The `batchId` is the settlement key. A retry with the same `batchId` and the identical request returns the recorded verdict. A correction takes a new `batchId`. A submitted batch carries at least one claim or a critic claim. Settlement orders the claimed tasks by the pinned DAG, so you can submit any eligible subset of the graph.

**An interrupt does not stop the call.** The first call can still run to its end. Do not edit, commit or dispatch work in a task worktree until a verdict returns: settlement reverts the task source during its probe and then writes it back. To recover, send the same file again with the same `batchId`.

### Read the receipt

The receipt names one outcome:

| Outcome | What settlement verified | Next call |
|---------|--------------------------|-----------|
| `settled` | Each required task is complete | None |
| `accepted-with-rationale` | Each required task is complete, and a claim records a delegated choice | None |
| `corrective-capsule` | The tasks that passed are complete, and at least one task is unresolved | Settle a new batchId on the same capsule with only the `unresolved` tasks |
| `rejected` | Nothing | Settle the correction under a new batchId |
| `deviation-pending` | Nothing | Settle the same batchId with `decisions` only |
| `recompile-required` | Nothing | Prepare, then settle under the new capsule |

`settle` compiles no capsule under any outcome. Only `prepare` compiles.

**`phaseMove`.** Settlement decides the phase in its commit. Read `phaseMove` of the receipt:

| `phaseMove.kind` | What settlement did | Next step |
|------------------|---------------------|-----------|
| `moved` | Settlement walked the stage path and appended each phase move. The workflow is at `phaseMove.to` | Read `critic` and `boundary` of the receipt (below) |
| `stayed` | No edge admitted, or the walk stopped (`phaseMove.reason`). `phaseMove.edges` gives the verdict of each edge and its `falseFacts` | Correct the false facts, then settle a new batch on the same capsule |
| `not-decided` | Settlement did not decide the phase. `phaseMove.reason` says why | Correct the cause that the reason names, then settle again or prepare again |

Settle records the phase move in the same commit as the receipt. Read `phaseMove.to` for the new phase.

**The critic and the boundary.** The receipt carries `critic` (the verdict at the reviewed tip) and `boundary` (whether the synthesis boundary holds):

- **`critic.verdict: "APPROVED"` and the boundary holds.** Every task is accepted, every head is on the integration ref, the suite passed and the critic approved at that tip. The settle walked to `completed`. Load `@skills/synthesize/SKILL.md` with the feature ID to open the pull request. A recovery read for a missing final receipt, or a prepare for new work after completion, is outside the completed workflow.
- **`critic.verdict: "NEEDS_FIXES"`.** The outcome is `corrective-capsule` with an unresolved entry for the critic stage (cause `critic-needs-fixes`). The phase stays at review. Fix the findings (Corrections, below).
- **`critic.verdict: "BLOCKED"`.** The batch is held (`deviation-pending`) with no pending deviation. Report the blocked reason to a person. After the block is removed, settle a new batch with a new critic claim, or prepare again.
- **A stale critic claim.** A claim for another tip than the observed integration tip gets no verdict. Review the current tip, and settle again.

**`corrective-capsule`.** The tasks that passed are complete (`acceptedTasks`). Read `unresolved`. It has one entry for each task or stage to correct, with the `taskId` and the `cause`:

| `cause` | What it says | Before the correction |
|---------|--------------|-----------------------|
| `verification-failed` | A gate of the task halted. The entry also has the `failedLeaf` | Dispatch a fixer to the worktree of the task (Corrections, below) |
| `worktree-out-of-scope` | The claimed worktree fails a scope rule of the capsule, so no gate ran. The finding message names the rule and the recovery | Do what the message says: fork a worktree of its own from `baseRef` at `baseCommit`, or commit the listed files of the task and remove each file that a test run left |
| `task-failed` | The claim reported the task as `failed` | Dispatch a fixer, or dispatch the task again |
| `task-blocked` | The claim reported the task as `blocked` | Remove the block. If a deviation named the task, the receipt can carry `designRevision` (below) |
| `task-skipped` | The claim reported the task as `skipped` | Dispatch the task |
| `critic-needs-fixes` | The critic found HIGH findings at the reviewed tip | Fix the findings on the integration ref, then review the new tip |

A capped receipt keeps the round, each pending deviation, each decision, the count of the unresolved tasks and the first page of findings without the messages. To find the cause of a halted gate, run the same check in the worktree of the task with the project tools.

**`rejected`.** The request or a deviation is in error, and settlement verified nothing at its read. Read `findings`:
- A shape finding (`missing-field`, `undeclared-field`, `field-type-mismatch`, `unknown-task`, `undeclared-result-shape`, `duplicate-claim`, `missing-claim`, `inadmissible-evidence`): correct the claim.
- `rationale-not-delegated`: remove the entry, or report the choice as a deviation.
- A deviation finding (`deviation-outside-envelope`, `deviation-unknown-task`, `deviation-names-finished-task`, `deviation-names-claimed-task`): correct the deviation. A kind outside the envelope is an escalation.
- `deviation-rejected`: the decision refused the deviation (`deviation-pending`, below).

Then settle the corrected request under a **new** `batchId` on the same capsule.

**`deviation-pending`.** A deviation waits for its decision, and settlement verified nothing. `pendingDeviations` names each deviation by its `deviationId`. **Human checkpoint:** show each deviation with the change that it proposes, and ask a person to decide. Then settle the **same** `batchId` with `decisions` only, and no claims:

```json
{
  "featureId": "add-email-validation",
  "capsuleVersion": 1,
  "batchId": "add-email-validation:wave-1",
  "decisions": [ { "deviationId": "<id>", "decision": "accepted", "actor": "human:<who decided>", "rationale": "<why>" } ]
}
```

Decide every pending deviation in that one call. Settlement refuses a decision that omits one (`DECISION_INCOMPLETE`). After an `accepted` decision, settlement verifies the held work, and the outcome is `settled`, `accepted-with-rationale` or `corrective-capsule`. After a `rejected` decision, the outcome is `rejected` with a `deviation-rejected` finding.

**`designRevision` on the receipt.** The round accepted a deviation of a material kind and recorded one design revision (`design.revised`). Revise the plan, get approval for the new bytes, and prepare a compile continuation (Step 1). Then settle under the new capsule.

**`recompile-required`.** The capsule was stale when the batch arrived: a design revision after the capsule names a task that the batch claims, or a required task that is not complete (`claim-superseded-by-revision`). Prepare a compile continuation, then settle under the new capsule.

**Errors** (nothing adjudicated):

- `CAPSULE_INVALID`, `CAPSULE_NOT_PREPARED`, `CAPSULE_DIGEST_MISMATCH`: the capsule version or the submitted capsule is not the recorded one. Use the `capsuleVersion` of the prepare receipt.
- `CAPSULE_UNRESOLVED`: settlement cannot apply the recorded capsule. Prepare a compile continuation, then claim the tasks in a new batch.
- `OPERATION_DIGEST_MISMATCH`: the `batchId` has a verdict for a different request. Use a new `batchId`. A batch with no verdict whose segments an earlier build ran gets this code too, because the request of each segment now holds `capsuleVersion`. Settle the claims of such a batch under a new batch id.
- `CONCURRENCY_CONFLICT`: the reads that decide the verdict changed before each of three commits. Settle the same `batchId` again.
- `BATCH_NOT_HELD`, `DECISION_INCOMPLETE`: the decisions name a batch that is not held, or answer fewer deviations than the batch waits on.
- `INTENT_SEGMENT_FAILED`, `INTENT_EMISSION_CONTRACT_VIOLATED`: the segment of a task halted, and the halt is not a gate verdict. The completion leaf halts so when `task_complete` refuses the task, or after eight sequence conflicts in a row. Read the message, correct the cause, and settle the claims once under a new batch id.
- `INVALID_INPUT`: a claim breaks a rule of its `status`, `reason` or `rationale`, a claim has no `worktreePath`, or the batch is empty. Correct the request.

### The final report

When the batch settles, report to the person. The report lists each delegated point of the plan, with what the workers chose. Take the choices from the `rationale` entries of the settled claims. A point with no recorded choice gets its default.

```markdown
## Delegated choices

- D-3: Which order? Chose: the reverse source order.
- D-5: Which cache? No choice recorded. Default: no cache.
```

The person can correct a choice in plain words.

### A correction from the person

A unit is never edited. A new decision supersedes it. Where the correction goes depends on the settle of the batch:

| When the person corrects | What records it |
|---|---|
| Before settle | A deviation, in the loop that exists. Put it on the batch with the tasks that it changes, and settle. The person decides it with `decisions` (`deviation-pending`, above) |
| After settle | A new workflow with a new feature ID. Its plan holds a decision with a `supersedes` that names the earlier unit, as `<earlier featureId>#<decision id>`. Prepare of the new workflow marks that unit `superseded` |

Do not prepare the settled workflow again: prepare refuses a workflow whose phase moved on (`PHASE_NOT_PREPARABLE`). Do not write a design revision for the correction: only settle records one. After the prepare of the new workflow, this read shows the state `superseded`, the row that set it and the decision that replaced it:

```bash
remit design --history <earlier featureId>#<decision id> --json
```

---

## Corrections

A correction is another `settle` on the same capsule, under a new `batchId`. There is no other recovery call.

### Fix a failed task

Give a fresh fixer the settlement finding, actual test output, and the original task context. If the harness can resume the original worker, do so when the operator prefers to keep its context.

The fix continues the earlier branch of the task. It does not start a new branch. `references/fix-mode.md` gives the recipe for each runtime. After the fix, land the new head (Step 3), review the new tip (Step 4) and settle a new batch that claims only the unresolved tasks, with the new critic claim. Do not run a gate chain by hand: the settle runs it.

A worker that reports failure before the batch is settled does not stop the batch. Fix the task first and claim it as completed in the same batch, or claim it as `failed` with its reason and settle now. The second path completes the other tasks at once, and it costs one more settle for the correction.

### Fix critic findings

On `critic-needs-fixes`, dispatch a fixer for the HIGH findings from `references/fixer-prompt.md`, in a worktree from the integration tip. Land the fix on the integration ref. Review the new tip, and settle a critic-only batch (a critic claim and no task claims) on the same capsule. Settlement runs the integration gate over the accepted heads of every capsule task, so a critic-only batch needs no task claim.

### Fix mode (--fixes)

`delegate --fixes` takes the findings of a review and dispatches one fixer for each finding. See `references/fix-mode.md`.

### Settlement sets no limit on corrections

Decide when to stop and ask a person. A design that keeps failing is a deviation, not another fix.

---

## Context Compaction Recovery

If context compaction occurs during delegation:
1. Read the workflow with `remit describe -f <featureId> --json`. It gives the phase, the tasks and the recent events, the `execution.settled` rows among them.
2. Check the worktrees with `git worktree list` and `ls .worktrees/`, and check the branch of each.
3. Do NOT create branches again or dispatch agents again until you confirm that they are lost.
4. Send the saved request file of an interrupted settle again with the same `batchId`. The reply is its recorded verdict.

## When integration advances mid-wave

The integration ref can advance while workers run (another landing, a rebase). Settlement measures each task diff from its pinned `baseCommit` or `forkCommit`, so an advance does not change the verdict of a task. A head that no longer merges cleanly is a harness problem. Resolve it in the integration checkout with a merge commit: run `git merge <task branch>`, resolve the conflict, and commit. Keep the task head unchanged. Never rebase or squash a claimed or accepted head, because the new commit is not the head that settlement judges, and the synthesis boundary then does not hold. Then review the new tip and settle. See `references/troubleshooting.md`.

## References

| File | Purpose |
|------|---------|
| `references/implementer-prompt.md` | The implementer prompt template |
| `references/fixer-prompt.md` | The fixer prompt template, with adversarial verification |
| `references/fix-mode.md` | The fix recipe for each runtime and the `--fixes` flow |
| `references/parallel-strategy.md` | Grouping strategy and dispatch posture |
| `references/worktree-enforcement.md` | Why each task needs its own worktree |
| `references/testing-patterns.md` | Testing patterns for the worker prompt |
| `references/pbt-patterns.md` | Property-based testing patterns |
| `references/rationalization-refutation.md` | Excuses that break the core principles |
| `references/worked-example.md` | One workflow from prepare to settle |
| `references/troubleshooting.md` | Refusals and harness problems, with their recovery |
