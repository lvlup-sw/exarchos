# Overhaul Track

## Purpose

Rigorous path for architectural changes, migrations and multi-file restructuring. Workers implement the task graph in isolated worktrees.

## Stages

```
explore -> brief -> overhaul-plan -> overhaul-plan-review -> [prepare] -> overhaul-delegate -> overhaul-review -> overhaul-update-docs -> synthesize -> completed
   |         |           |                  |                    |               |                  |                    |                     |
   |         |           |                  |                    |               |                  |                    |                     +-- the harness opens the PR
   |         |           |                  |                    |               |                  |                    +-- documentation claim
   |         |           |                  |                    |               |                  +-- critic claim from the review skill
   |         |           |                  |                    |               +-- workers in linked worktrees
   |         |           |                  |                    +-- the bootstrap records the steps before delegation
   |         |           |                  +-- the approval of the typed plan
   |         |           +-- the plan skill decomposes the brief
   |         +-- goals, approach, affected areas
   +-- scope assessment
```

## 1. Explore

Use `explore-checklist.md`. Read the affected code, list every file and module that changes, assess the test coverage, list the documents to update, and map the dependencies.

## 2. Brief

Use `brief-template.md` at overhaul depth. Surface the Constraints section first.

## 3. Plan and approval

Use the plan skill to decompose the brief into a typed task graph and to critique it. Add the workflow block `{ "track": "overhaul", "scopeAssessment": "<sentence>" }`. The approval of the whole file is the plan review: it is a term of the first prepare.

## 4. Prepare and delegate

Follow the delegate skill. It prepares the approved plan with `"workflowType": "refactor"`, dispatches one worker for each task, lands each head on the integration ref, and pauses before the critic review so the documentation can be committed.

Emphasize these review dimensions for a refactor:
- The behavior is unchanged, and the characterization tests pass.
- The oracle is unchanged: no existing characterization assertion was edited.
- The structure meets the goals of the brief.

## 5. Update the documentation

Use `doc-update-checklist.md`. Commit the updated architecture and API documents on the integration branch before running the review skill. If no document needs an update, commit the documentation review record and claim that file. Review the resulting integration tip for the `overhaul-review` critic claim. If another commit moves the tip before settlement, review the new tip and replace the critic claim.

## 6. Settle

The delegate batch also carries the documentation claim:

```json
"documents": [ { "stageId": "overhaul-update-docs", "paths": ["docs/architecture/storage.md"], "head": "<documentation commit>" } ]
```

One settle judges every task claim, the critic claim and the documentation claim. It walks `overhaul-delegate`, `overhaul-review`, `overhaul-update-docs` and `synthesize` to `completed`. A critic verdict of `NEEDS_FIXES` and an unresolved task take the corrections of the delegate skill.

## 7. Synthesize

The workflow is complete in Exarchos. Follow the synthesize skill to open the PR with harness tools.

## Completion criteria

- [ ] Scope assessment and brief approved with the typed plan
- [ ] Every task settled, with the characterization tests unchanged
- [ ] Critic claim approved at the integration tip
- [ ] Documentation updated and claimed
- [ ] The settle walked to `completed`
- [ ] PR opened through the synthesize skill
