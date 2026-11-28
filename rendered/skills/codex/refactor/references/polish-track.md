# Polish Track

## Purpose

Fast path for small, contained refactors. One session, minimal ceremony. The coordinator can write the code itself.

## Stages

```
explore -> brief -> [prepare] -> polish-implement -> polish-validate -> polish-update-docs -> completed
   |         |          |              |                    |                    |
   |         |          |              |                    |                    +-- documentation claim
   |         |          |              |                    +-- integration suite at the tip
   |         |          |              +-- one task in a linked worktree
   |         |          +-- the bootstrap records explore and brief
   |         +-- brief and typed plan, approved
   +-- scope assessment: 5 files or fewer, one module
```

## 1. Explore

Use `explore-checklist.md`. Confirm that 5 files or fewer change, in one top-level module.

## 2. Brief and plan

Use `brief-template.md` for the problem, the goals, the approach, the out-of-scope items, the success criteria and the documents to update. Write one task in the typed plan, and the workflow block `{ "track": "polish", "scopeAssessment": "<sentence>" }`. Get approval for the file, then prepare.

## 3. Implement

Work in a linked worktree from the `baseCommit` of the task:

```bash
git worktree add .worktrees/<taskId> -b refactor/<slug> <baseCommit>
```

- Write the characterization tests first.
- Add or update tests where behavior changes (test-after is correct).
- Commit after each logical change.
- Stop when the scope grows past the brief.

Before you land, check the scope against the polish limits:

```bash
git diff --name-only <baseCommit>...HEAD
```

The limits are 5 changed files and 2 top-level directories, and each changed implementation file has a test file. A change to a structural file (`index.ts`, `types.ts`, or a path that holds `interface`) in a diff that spans more than one top-level directory also passes a limit. If the diff passes a limit, stop and switch to overhaul (see the skill).

Land the branch on the integration ref:

```bash
git -C <integration checkout> merge --no-edit refactor/<slug>
```

## 4. Update the documentation

Use `doc-update-checklist.md`. Commit the documentation on the integration branch, and note the commit.

## 5. Settle

```json
{
  "featureId": "refactor-<slug>",
  "capsuleVersion": 1,
  "batchId": "refactor-<slug>:1",
  "claims": [ { "taskId": "T-01", "fields": { "worktreePath": "/project/.worktrees/T-01", "branch": "refactor/<slug>" }, "evidence": [] } ],
  "documents": [ { "stageId": "polish-update-docs", "paths": ["docs/architecture/auth.md"], "head": "<documentation commit>" } ]
}
```

```bash
exarchos settle --input settle-request.json --json
```

Settlement runs the gates of the task, the integration suite at the tip and the document check. One settle walks the stage path to `completed`. A receipt that is not `settled` takes a correction: fix the cause, and settle a new `batchId` on the same capsule.

## Completion criteria

- [ ] Scope assessment completed (5 files or fewer)
- [ ] Brief approved with the typed plan
- [ ] Characterization tests written first, and the oracle unchanged
- [ ] Task landed on the integration ref
- [ ] Documentation updated and claimed
- [ ] The settle moved the phase to `completed`
