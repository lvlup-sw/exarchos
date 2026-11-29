# Fix Mode (--fixes)

A fix is harness work. Exarchos takes the result as another `{{EXARCHOS_CLI}} settle` on the same capsule. There is no fix call, no runbook and no phase move by hand.

## Trigger

```bash
{{COMMAND_PREFIX}}delegate --fixes <featureId>
```

The coordinator also starts a fix after a settle receipt that names unresolved work:

- an `unresolved` entry with the cause `verification-failed`, `task-failed`, `task-blocked` or `task-skipped`: fix the task
- an `unresolved` entry with the cause `critic-needs-fixes`: fix the HIGH findings of the critic claim

## Fix Mode Process

1. **Collect the findings.** For a task, take the finding message and the `failedLeaf` from the receipt. For the critic, take the HIGH findings that the reviewer returned with its critic claim.
2. **Build one fix task for each finding.** Use `fixer-prompt.md`. Put the full issue context and the original task context into the prompt.
3. **Dispatch the fixers** through the spawn primitive of the runtime:

   ```typescript
   {{SPAWN_AGENT_CALL agent="fixer" description="Fix: [issue summary]" prompt="[fixer-prompt template with issue details]"}}
   ```

   <!-- requires:native:session:resume -->
   **Optimization (opt-in):** on runtimes with native session resume, you can resume the original agent, so it keeps its implementer context. A fresh dispatch stays correct and is the default.
   <!-- /requires -->

4. **Land each fix** on the integration ref with git, in dependency order.
5. **Review the new integration tip** with the review skill. It returns a new critic claim.
6. **Settle a new batch on the same capsule.** Claim only the unresolved tasks, and add the new critic claim. For a critic fix alone, send the critic claim and no task claim.

## The Fixer Continues the Earlier Branch

A fix of a task continues the branch of the earlier attempt of that task. A fixer does not start a new branch. The recipe for each runtime:

1. **Without native isolation**, dispatch the fixer to the earlier worktree of the task. It works there, on the earlier branch.
2. **With native isolation**, the fixer gets a new worktree of its own. Git refuses to switch that worktree to a branch that the earlier worktree holds, and git refuses to remove a worktree with changes. So, before the dispatch:
   - Commit the listed files of the task in the earlier worktree, and remove each file that a test run left there.
   - Run `git worktree remove <earlier path>`.
   - Tell the fixer to run `git switch <earlier branch>` in its own worktree as its base step.
3. In both cases, the fixer rebases the branch onto `<baseCommit>` when HEAD does not hold it, and it keeps the branch name. When the rebase stops on a conflict, the fixer runs `git rebase --abort` and reports the conflict.
4. Before its report, the fixer removes each untracked file that a test run left, and commits none of them. Settlement refuses a worktree whose status is not empty (`uncommitted-changes`).
5. The claim names the worktree of the fixer and the same `branch` as the earlier claim, or no branch when the earlier claim named none.

**A fix on a new branch halts.** After a static-analysis failure, a fix on a new branch halts at the completion step of settlement, because the failing record of the earlier branch stays active. The recovery: move the fix commits onto the earlier branch of the task, and settle the claim with that branch under a new batch id.

A fix of a critic finding has no task branch. The fixer works in a new worktree from the integration tip, on a new branch, and the coordinator lands that branch on the integration ref.

## Fix Task Structure

Each fix task holds:

| Field | Description |
|-------|-------------|
| issue | Problem description from the finding |
| file | File path that needs the fix |
| line | Line number, if known |
| worktree | The worktree of the fix |
| branch | The branch that owns the fix |
| priority | HIGH / MEDIUM / LOW |

## After the Fixes

```text
{{COMMAND_PREFIX}}delegate --fixes -> [fixes applied and landed] -> review of the new tip -> settle (new batchId, same capsule)
```

The settle runs the gates of each claimed task again and the integration suite at the new tip. The coordinator runs no gate chain by hand.
