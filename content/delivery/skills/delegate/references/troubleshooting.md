# Troubleshooting

## An Exarchos Call Failed

`{{EXARCHOS_CLI}} prepare` and `{{EXARCHOS_CLI}} settle` return one JSON envelope with `--json`. A failed call has `success: false` and an `error.code`. The exit code is `1` for invalid input, `2` for a refusal of the handler and `3` for an uncaught failure.

1. Read `error.code` and `error.message`. The message names the cause and the recovery.
2. Read the workflow with `{{EXARCHOS_CLI}} describe -f <featureId> --json`. `_meta.workflowExists` says whether the stream exists. A missing `.state.json` file is not a signal.
3. Run `{{EXARCHOS_CLI}} doctor` when the cause is the install, the config or the runtime.
4. A retry of the same request with the same `batchId` (settle) or the same bootstrap request (prepare) returns the recorded receipt and appends nothing.

## Workflow State Does Not Match Git

The stream records what settlement accepted. Git records what the harness landed. When they disagree:
1. Compare `{{EXARCHOS_CLI}} describe -f <featureId>` with `git log` of the integration ref and `git worktree list`.
2. A task that settlement accepted and the harness did not land: land its head, then settle the critic for the new tip.
3. A head that the harness landed and settlement did not accept: claim the task in a new batch on the same capsule.

Do not write workflow state by hand. Only `settle` and `prepare` write it.

## Worktree Creation Failed
If `git worktree add` fails:
1. Check if the branch already exists: `git branch --list <branch-name>`
2. Check if a worktree already exists at the path: `git worktree list`
3. If stale worktree: `git worktree prune` then retry
4. If branch conflict: use a unique branch name

## A Claimed Worktree Out of Scope (`worktree-out-of-scope`)

Before any gate runs, settlement observes with git the worktree that each completed claim names, when the capsule pins a scope (`settlementContract.scope`). A worktree that fails a rule gives the finding `worktree-out-of-scope` of the unresolved class. The task runs no gate, and its `unresolved` entry has the cause `worktree-out-of-scope`. The other tasks of the batch still verify. The finding message names the first rule that fails, what git observed, and the recovery:

| Rule | The worktree fails when | Recovery |
|------|-------------------------|----------|
| `unobservable` | A git call timed out or did not start | Make the worktree readable to git |
| `not-a-worktree-root` | The path is outside a git work tree, or it is not the root of its work tree | Fork a worktree of its own from `<baseRef>` at `<baseCommit>` |
| `other-repository` | Its git common dir is not the repository that the capsule pins | Fork the worktree in the pinned repository |
| `the-checkout` | It is the checkout that `prepare` read, or the primary worktree of the repository. The message says which | Fork a linked worktree of its own |
| `on-the-base-branch` | It is on the integration branch (`baseRef`) | Fork a worktree on a branch of its own |
| `other-branch` | The claim names a branch, and the worktree is on another branch or detached | Name the branch of the worktree in the claim, or fork a new worktree |
| `base-not-held` | HEAD does not hold `<baseCommit>` | Fork from `<baseRef>` at `<baseCommit>`, or rebase the branch onto `<baseCommit>` |
| `uncommitted-changes` | `git status --porcelain` is not empty. The message lists up to five paths | Commit the listed files of the task. Remove a listed file that a gate run left, and do not commit it |
| `shared-worktree` | Another claim of the batch, or the completion row of another task, names the same worktree | Fork a worktree of its own for the task |

After the recovery, claim the task in a new batch on the same capsule. A complete task whose worktree was removed gives no finding.

**A linked `node_modules` gives `uncommitted-changes`.** The ignore pattern `node_modules/` matches a directory, not a symbolic link, so git lists a linked `node_modules` as untracked. Add `node_modules`, without a trailing slash, to `.gitignore` or to the exclude file of the common dir.

## A Halted Gate (`verification-failed`)

Settlement runs the gates of each claimed task in its worktree. A halt gives the cause `verification-failed` and the `failedLeaf`. Run the same check with the project tools in the worktree of the task to see the cause:

| `failedLeaf` | Check to run in the worktree |
|--------------|------------------------------|
| `check_static_analysis` | The lint and the typecheck of the project |
| `check_contract_drift` | The contract or schema generator of the project, then `git diff` |
| `check_mock_boundary` | The tests of the task, and a search for mocks of first-party modules |
| `check_integration_suite` | The integration suite of the project at the tip that settlement observed |
| `task_complete` | Nothing to run. Read the finding message: it names the refusal |

When the config disables `check_static_analysis`, settlement refuses at prepare (`SCOPE_UNRESOLVED`). Make the gate enabled and blocking in the `.exarchos.yml` of the checkout. Then fix the task and settle the claim under a new `batchId`.

## `prepare` Refuses `SCOPE_UNRESOLVED` or `BASE_UNRESOLVED`

`prepare` records nothing when it refuses. Its message names the cause and the recovery.

`SCOPE_UNRESOLVED` has five causes:

- `repoRoot` is not inside a git work tree. Pass as `repoRoot` the absolute path of the worktree where the integration branch is checked out.
- The latest capsule of the workflow pins another repository. Run `prepare` with a `repoRoot` in a checkout of the pinned repository. A repository that moved, or a new clone, cannot continue the workflow: put the clone back at the pinned path, or start a new workflow for the rest of the work.
- The `.exarchos.yml` of the checkout does not load or cannot be read. Repair or remove the file.
- A registered invariant catalog does not resolve against the checkout. Put a valid catalog at the path that the message names, or remove its registration.
- The config of the checkout makes `check_static_analysis` disabled or warning-only. Make it blocking, because a task completes only on a passing static-analysis record.

`BASE_UNRESOLVED` has three causes:

- The workflow records no integration branch. Supply it in `intent.baseRef` of the prepare request.
- The repository of the checkout holds no commit of the integration branch. Create the branch, or pass as `repoRoot` a worktree of the repository that holds it.
- A completed blocker of a batch task has a landed commit that the base commit does not hold. Land the accepted head of the blocker on the integration branch with a fast-forward or a merge commit (delegate Step 3), then `prepare` again. Do not land a head by a squash or a rebase: the landed commit then holds no accepted head, and settlement keeps the boundary open.

## `settle` Refuses `CAPSULE_UNRESOLVED`

When a batch needs a segment, settlement refuses three more kinds of capsule, and it records nothing:

- **A capsule that pins no scope**, from an earlier compiler, or a task with no `baseCommit`. On a submission, `prepare` again under a compiler that pins the scope, then claim the tasks in a new batch. On a decision round, decide by rejecting, which runs no segment, or `prepare` again and claim the tasks in a new batch.
- **A capsule that pins no verification profile**, from a compiler before `exarchos-prepare-5`. On a submission, `prepare` again with this build, whose compiler pins the profile, then claim the tasks in a new batch. On a decision round, decide by rejecting, which runs no segment, or `prepare` again and claim the tasks in a new batch.
- **A config that changed after `prepare`.** The digest of `.exarchos.yml` and `.exarchos.yaml` at the checkout differs from `scope.configDigest`. On a submission, `prepare` again with the same `repoRoot`, then claim the tasks in a new batch. On a decision round, a new `prepare` does not help, because a held batch stays on its capsule version. Put the config files back to the bytes that `prepare` read and send the same decision again, or decide by rejecting, then `prepare` again and propose the deviation again in a new batch.

## `settle` Refuses `CAPSULE_UNRESOLVED`

When a batch needs a segment, settlement refuses three more kinds of capsule, and it records nothing:

- **A capsule that pins no scope**, from an earlier compiler, or a task with no `baseCommit`. On a submission, `prepare` again under a compiler that pins the scope, then claim the tasks in a new batch. On a decision round, decide by rejecting, which runs no segment, or `prepare` again and claim the tasks in a new batch.
- **A capsule that pins no verification profile**, from a compiler before `exarchos-prepare-5`. On a submission, `prepare` again with this build, whose compiler pins the profile, then claim the tasks in a new batch. On a decision round, decide by rejecting, which runs no segment, or `prepare` again and claim the tasks in a new batch.
- **A config that changed after `prepare`.** The digest of `.exarchos.yml` and `.exarchos.yaml` at the checkout differs from `scope.configDigest`. On a submission, `prepare` again with the same `repoRoot`, then claim the tasks in a new batch. On a decision round, a new `prepare` does not help, because a held batch stays on its capsule version. Put the config files back to the bytes that `prepare` read and send the same decision again, or decide by rejecting, then `prepare` again and propose the deviation again in a new batch.

## Subagent Not Responding
If a spawned subagent does not respond:
1. Check the task output through the result-collection primitive of the runtime (`{{SUBAGENT_RESULT_API}}`)
2. If the subagent is stuck: stop it with the task-stop primitive of the runtime and dispatch it again

## The Synthesis Boundary Stays Open

The settle accepted every task, and the phase did not reach `completed`. Read `boundary` and `critic` of the receipt:

- A head is not on the integration ref: land it, review the new tip and settle a critic-only batch.
- The integration suite failed at the tip: fix the tip, land the fix, review the new tip and settle a critic-only batch.
- The critic claim named another tip: review the current tip and settle a critic-only batch.
- The critic verdict is `NEEDS_FIXES`: fix the HIGH findings (fix-mode.md), then settle a critic-only batch.
