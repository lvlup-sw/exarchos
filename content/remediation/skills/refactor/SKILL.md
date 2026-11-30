---
name: refactor
description: "Code improvement workflow with polish and overhaul tracks. Triggers: 'refactor', 'clean up', 'restructure', 'reorganize', or /refactor. The skill explores, selects the track and writes the brief and the typed plan, then makes two Exarchos calls: exarchos prepare and exarchos settle. Existing code only. Do NOT use for bug fixes (/debug) or new features (/ideate)."
metadata:
  author: exarchos
  version: 2.0.0
  mcp-server: exarchos
  category: workflow
  phase-affinity:
    - explore
    - brief
    - polish-implement
    - polish-validate
    - polish-update-docs
    - overhaul-plan
    - overhaul-plan-review
    - overhaul-delegate
    - overhaul-review
    - overhaul-update-docs
    - synthesize
---

# Refactor Workflow Skill

## Overview

Two-track workflow for improving existing code. The **polish** track is for small, contained refactors. The **overhaul** track is for architectural changes and migrations. Both tracks explore before they commit, and both update the documentation.

The exploration, the track choice and the brief are harness work before the first Exarchos call. The brief is the design record, and its typed plan holds a workflow block with the track and the scope assessment. Then the workflow makes two Exarchos calls:

1. `{{EXARCHOS_CLI}} prepare` starts the workflow from the approved plan. Its bootstrap records `explore` and `brief`, and the workflow starts at `polish-implement` or `overhaul-delegate`. On the overhaul track, the delegate skill makes this call.
2. `{{EXARCHOS_CLI}} settle` judges the task claims, the documentation claim and, on the overhaul track, the critic claim. It walks the workflow to `completed` in one commit.

There is no phase verb.

## Triggers

Activate this skill when:
- User runs `{{COMMAND_PREFIX}}refactor` command
- User wants to improve existing code structure
- User mentions "refactor", "restructure", "clean up", "migrate"
- User asks to "move", "extract", "rename", or "reorganize" code

**Disambiguation:** use `{{COMMAND_PREFIX}}refactor` when the code *works* but needs structural improvement. Use `{{COMMAND_PREFIX}}debug` when something is *broken* (error, crash, wrong behavior).

| Signal | Use {{COMMAND_PREFIX}}refactor | Use {{COMMAND_PREFIX}}debug |
|--------|--------------|-----------|
| Code works but is messy or complex | Yes | No |
| Something is broken or wrong | No | Yes |
| "This should be reorganized" | Yes | No |
| Users report a bug or regression | No | Yes |
| SOLID violations in working code | Yes | No |

## Step 1: Explore and select the track

Use `references/explore-checklist.md` to list the files and modules that change, the test coverage of the affected area and the documentation to update. Then select the track with this rule:

| Measure | Polish | Overhaul |
|---------|--------|----------|
| Files affected | 5 or fewer | More than 5 |
| Top-level modules affected | 1 | More than 1 |

Any overhaul measure selects overhaul. The user can force a track with `--polish` or `--overhaul`. Write the result as one sentence, the **scope assessment**, for example "Four files in src/auth, no public API change."

| Aspect | Polish | Overhaul |
|--------|--------|----------|
| Scope | 5 files or fewer, one concern | No limit |
| Tasks | One task, done in the session | A task graph, dispatched to workers |
| Review | Integration suite only | Integration suite and one critic review |
| Documentation | Documentation claim | Documentation claim |
| Synthesis | None: the workflow completes after the documentation | Synthesis boundary, then a PR |

## Step 2: Write the brief and the typed plan

The brief is the design record at `docs/specs/YYYY-MM-DD-refactor-<slug>.md`. Structure its Design & Rationale with `references/brief-template.md`, and write its plan with `@skills/plan/references/spec-template.md`:

- **Polish:** one task, at `thin` depth.
- **Overhaul:** a task graph at `standard` depth. Use the plan skill to decompose and critique it: {{CHAIN next="plan" args="docs/specs/YYYY-MM-DD-refactor-<slug>.md standard"}}

Add the workflow block:

```json
{ "track": "polish", "scopeAssessment": "Four files in src/auth, no public API change." }
```

**Design-time constraints.** Before you commit to an approach, surface a **Constraints** section anchored to the invariants that apply to the refactor. The selection rules are in `@skills/ideate/references/constraint-anchoring.md`. Load `.exarchos/invariants.md` (the `cost-of-load: always-load` entries). When no catalog is registered under `.exarchos.yml: invariants.catalogs`, surface no Constraints section.

Show the file to the user and ask for approval. Keep the bare lowercase SHA-256 hex digest of the approved bytes.

## Step 3: Prepare

**Polish:** prepare the approved plan here:

Review the exact verification commands and options with the operator. If the profile still needs approval, omit `verificationProfileDigest` from the first request. `VERIFICATION_APPROVAL_REQUIRED` returns the resolved profile and its digest. Submit that digest after the operator approves the profile. If repository or task rules apply, review the effective policy with the operator. Include the approved digest as `intent.approval.invariantPolicyDigest`.

```json
{
  "featureId": "refactor-<slug>",
  "repoRoot": "/project",
  "intent": {
    "mode": "bootstrap", "workflowType": "refactor", "baseRef": "main",
    "designDepth": "thin", "designRef": "docs/specs/2026-11-27-refactor-<slug>.md",
    "approval": { "decision": "approved", "designDigest": "<approved file sha256>", "verificationProfileDigest": "<approvedVerificationProfileSha256>" }
  }
}
```

```bash
{{EXARCHOS_CLI}} prepare --input prepare-request.json --json
```

The receipt holds the capsule. `graph.stages` lists the stage path of the track. The refusal table of `@skills/delegate/SKILL.md` applies.

**Overhaul:** do not prepare here. The delegate skill prepares the approved plan, with `"workflowType": "refactor"`, as its first step.

## Step 4: Characterization tests (both tracks)

After prepare creates the capsule, create the linked task worktree at the task base. Capture current behavior in that worktree before changing the implementation. For overhaul, each assigned worker does this in its own task worktree.

1. **Before the change:** write tests in the task worktree that document what the code **does now**. Use the most suitable observable seam (API, CLI, integration boundary or function).
2. **During the change:** each characterization failure means that behavior changed. Decide: intended or accidental?
3. **After the change:** record which failures were expected. The other characterization tests become regression tests.

### Oracle integrity

The characterization tests are the oracle. Before you settle, compare the pinned task base with the integration tip to include the committed test changes:

```bash
git diff <task base commit> <integration tip> -- tests/
```

A refactor can **add** tests. It must **never silently change** an existing characterization assertion: an edited oracle passes against the changed behavior and hides the regression that it was written to catch. If an assertion must change, that is a behavior change. State it and give the reason.

## Step 5: Do the work and settle

**Polish:** follow `references/polish-track.md`. Do the one task in a linked worktree, land it, update the documentation, and settle one batch with the task claim and the documentation claim:

```bash
{{EXARCHOS_CLI}} settle --input settle-request.json --json
```

A polish receipt that is not `settled` takes a correction: fix the cause, land the new head, and settle a new `batchId` on the same capsule.

**Overhaul:** follow `references/overhaul-track.md`. The delegate skill prepares and dispatches the task graph. Commit the documentation on the integration branch before reviewing its tip for the critic claim. Then settle with both claims: {{CHAIN next="delegate" args="refactor-<slug>"}}

Use `references/doc-update-checklist.md` for the documentation. The documentation claim lists each path that the update produced, and the commit that holds them:

```json
"documents": [ { "stageId": "polish-update-docs", "paths": ["docs/architecture/auth.md"], "head": "<commit sha>" } ]
```

Settlement checks that each path is in the tree of that commit. List at least one path: an updated document, or the document that you checked when no update is necessary.

## Step 6: Finish

- **Polish:** the settle walks `polish-implement`, `polish-validate` and `polish-update-docs` to `completed`. Push the integration branch with git.
- **Overhaul:** the settle walks `overhaul-delegate`, `overhaul-review`, `overhaul-update-docs` and `synthesize` to `completed`. Open the PR with harness tools: {{CHAIN next="synthesize" args="refactor-<slug>"}}

## Track switching

If the scope grows past the polish limits before prepare, select overhaul and write the plan again. After prepare, the track is a term of the capsule. If a polish task changes more than 5 files or spans more than one top-level module, stop. Do not settle it. Write an overhaul plan, get approval for it, and start a new workflow with a new feature ID. The polish stream stays inert.

## Anti-patterns

| Do not | Do instead |
|--------|------------|
| Skip exploration | Assess the scope first (`references/explore-checklist.md`) |
| Use polish for large changes | Select overhaul when the scope grows |
| Skip the documentation update | The documentation claim is a stage of both tracks |
| Add features during a refactor | Stay inside the goals of the brief |
| Skip tests because "it only moves code" | A refactor needs test verification |
| Work in the checkout that prepare read | Work in a linked worktree |
| Edit workflow state or move the phase by hand | Settle again. Only prepare and settle write workflow state |
