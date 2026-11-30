---
name: debug
description: "Bug investigation and fix workflow. Triggers: 'debug', 'fix bug', 'investigate issue', 'something is broken', or /debug. Hotfix track for quick fixes, thorough track for root cause analysis. The skill selects the track, investigates and writes the typed plan, then makes two Exarchos calls: exarchos prepare and exarchos settle. Do NOT use for feature development or refactoring. Do NOT escalate to /ideate unless the fix requires architectural redesign."
metadata:
  author: exarchos
  version: 2.0.0
  mcp-server: exarchos
  category: workflow
  phase-affinity:
    - triage
    - investigate
    - rca
    - design
    - debug-implement
    - debug-validate
    - debug-review
    - hotfix-implement
    - hotfix-validate
    - synthesize
---

# Debug Workflow Skill

## Overview

Investigation-first workflow for bugs and regressions. It has two tracks: **hotfix** (fast, minimal ceremony) and **thorough** (full root cause analysis).

The triage, the investigation, the root cause analysis and the fix design are harness work before the first Exarchos call. The skill then writes a typed plan whose workflow block records the track and the facts of those phases, and it makes two Exarchos calls:

1. `{{EXARCHOS_CLI}} prepare` starts the workflow from the approved plan. Its bootstrap records the triage, investigation and design phases, and the workflow starts at the implement step of the track.
2. `{{EXARCHOS_CLI}} settle` judges the fix claim, runs the integration suite at the integration tip, judges the critic claim on the thorough track, and walks the workflow to `completed` in one commit.

There is no phase verb. If the investigation ends before a fix (no fix is necessary, or the fix needs a redesign), no workflow starts, so there is nothing to cancel.

## Triggers

Activate this skill when:
- User runs `debug` command
- User reports a bug or regression
- User needs to investigate an error
- User says "fix this bug" or similar

**Disambiguation:** use `debug` when something is *broken* (error, crash, wrong behavior). Use `refactor` when the code *works* but needs structural improvement.

| Signal | Use debug | Use refactor |
|--------|-----------|--------------|
| Something is broken or wrong | Yes | No |
| Code works but is messy or complex | No | Yes |
| Users report a bug or regression | Yes | No |
| Performance degradation | Start with debug (investigate) | Escalate to refactor if structural |
| Error in production logs | Yes | No |

## Step 1: Triage and select the track

Use `references/triage-questions.md` to collect the symptom, the reproduction steps, the urgency and the affected area. Then select the track with this rule:

| Urgency | Root cause known | Track |
|---------|------------------|-------|
| `critical` or `high` | yes | hotfix |
| `critical` or `high` | no | thorough |
| `medium` or `low` | either | thorough |

The user can force a track with `--hotfix` or `--thorough`. `--escalate` hands the problem to `ideate` and starts no debug workflow.

## Track comparison

| Aspect | Hotfix | Thorough |
|--------|--------|----------|
| Urgency | P0 (production down) | P1 or P2 |
| Investigation | 15 minutes, time-boxed | No time limit |
| RCA document | No | Yes (`docs/rca/`) |
| Review | Integration suite only | Integration suite and one critic review |
| Synthesis | `synthesisPolicy` `never` (direct commit) or `always` (PR) | Always a PR (synthesis boundary) |
| Stage path after prepare | `hotfix-implement`, `hotfix-validate`, then `completed` or `synthesize` | `debug-implement`, `debug-validate`, `debug-review`, `synthesize` |

## Step 2: Investigate

Use `references/investigation-checklist.md`.

**Hotfix time box.** Note the start time of the investigation. Check the elapsed time after each major finding. At 15 minutes, stop and answer the checkpoint questions of the checklist. If the root cause is not clear, tell the user and switch to the thorough track. Keep every finding.

## Step 3: Root cause and fix design (thorough track only)

Before you select a fix approach, surface a **Constraints** section anchored to the invariants that apply to the fix. The selection rules are in `@skills/ideate/references/constraint-anchoring.md`. Load `.exarchos/invariants.md` (the `cost-of-load: always-load` entries). When no catalog is registered under `.exarchos.yml: invariants.catalogs`, surface no Constraints section. The hotfix track skips this step.

1. Write the RCA document with `references/rca-template.md`. Save it to `docs/rca/YYYY-MM-DD-<issue-slug>.md`.
2. Write a short fix design (two or three paragraphs, not a full design document). Save it beside the RCA, for example `docs/rca/YYYY-MM-DD-<issue-slug>-fix.md`.
3. Commit both files on the integration branch.

For the details of each step, see `references/thorough-track.md`. For the hotfix track, see `references/hotfix-track.md`.

## Step 4: Write the typed plan

Write the design record at `docs/specs/YYYY-MM-DD-debug-<issue-slug>.md` in the format of `@skills/plan/references/spec-template.md`, at `thin` depth. It holds one `DR-N` requirement (the correct behavior), one fix task, and the workflow block:

| Track | `workflow` block |
|-------|------------------|
| hotfix | `{ "track": "hotfix", "symptom": "<symptom>", "synthesisPolicy": "never" }` (or `"always"` for a PR) |
| thorough | `{ "track": "thorough", "symptom": "<symptom>", "rcaPath": "docs/rca/<rca>.md", "fixDesignPath": "docs/rca/<fix>.md" }` |

Prepare refuses a thorough plan with no `rcaPath` or `fixDesignPath`, and the synthesis policy `on-request`. Show the file to the user and ask for approval. Keep the bare lowercase SHA-256 hex digest of the approved bytes.

## Step 5: Prepare

Review the exact verification commands and options with the operator. If the profile still needs approval, omit `verificationProfileDigest` from the first request. `VERIFICATION_APPROVAL_REQUIRED` returns the resolved profile and its digest. Submit that digest after the operator approves the profile. If repository or task rules apply, review the effective policy with the operator. Include the approved digest as `intent.approval.invariantPolicyDigest`.

```json
{
  "featureId": "debug-<issue-slug>",
  "repoRoot": "/project",
  "intent": {
    "mode": "bootstrap", "workflowType": "debug", "baseRef": "main",
    "designDepth": "thin", "designRef": "docs/specs/2026-11-27-debug-<issue-slug>.md",
    "approval": { "decision": "approved", "designDigest": "<approved file sha256>", "verificationProfileDigest": "<approvedVerificationProfileSha256>" }
  }
}
```

```bash
{{EXARCHOS_CLI}} prepare --input prepare-request.json --json
```

The receipt holds the capsule. `graph.stages` lists the stage path of the track. Keep `capsuleVersion`, the task id, its `baseCommit`, `settlementContract.integration.ref` and, on the thorough track, the `stageId` of the `critic` stage. The refusal table of `@skills/delegate/SKILL.md` applies.

## Step 6: Fix

Do the fix in a linked worktree from the `baseCommit` of the task, never in the checkout that prepare read:

```bash
git worktree add .worktrees/<taskId> -b debug/<issue-slug> <baseCommit>
```

Add a focused regression test that fails without the fix. On the thorough track, first capture the buggy behavior as a characterization test:

1. **Before the fix:** write a test that documents the current (buggy) behavior. It passes with the bug present.
2. **The fix test:** write a test that describes the correct behavior. It fails.
3. **Apply the fix.** The fix test passes, and the characterization test now fails.
4. **Verify.** Confirm the characterization test now fails for the expected reason. Remove it or update it to assert the corrected behavior before committing. Keep the passing fix test as a regression test and rerun the suite.

Change only what the fix needs. Commit the fix atomically, and land the branch on the integration ref:

```bash
git -C <integration checkout> merge --no-edit debug/<issue-slug>
```

## Step 7: Review (thorough track only)

Run `@skills/review/SKILL.md` on the integration tip. It returns one critic claim, and it makes no Exarchos call. Also check that the fix matches the RCA root cause and the fix design.

## Step 8: Settle

Write one batch with the fix claim and, on the thorough track, the critic claim:

```json
{
  "featureId": "debug-<issue-slug>",
  "capsuleVersion": 1,
  "batchId": "debug-<issue-slug>:1",
  "claims": [ { "taskId": "T-01", "fields": { "worktreePath": "/project/.worktrees/T-01", "branch": "debug/<issue-slug>" }, "evidence": [] } ],
  "critic": { "stageId": "debug-review", "reviewedTip": "<integration tip sha>", "high": 0, "medium": 0, "low": 1 }
}
```

```bash
{{EXARCHOS_CLI}} settle --input settle-request.json --json
```

Omit `critic` on the hotfix track. Settlement runs the gates of the fix in its worktree and the integration suite at the integration tip. One settle walks the stage path to `completed`. A receipt with `corrective-capsule`, `rejected`, a stayed `phaseMove` or `critic.verdict: "NEEDS_FIXES"` takes a correction: fix the cause, land the new head, and settle a new `batchId` on the same capsule. The full receipt table is in `@skills/delegate/SKILL.md`.

## Step 9: Finish

- **Hotfix, `never`.** The fix is on the integration branch. Push it with git. Write a follow-up note for a full RCA (`references/hotfix-track.md`).
- **Hotfix `always`, or thorough.** The settle reached the synthesis boundary, and the workflow is complete in Exarchos. Follow `@skills/synthesize/SKILL.md` to open the PR with harness tools. On the thorough track, link the RCA in the PR body.

**Human checkpoint:** confirm the merge.

## Escalation

If the fix needs architectural changes, stop before prepare. Tell the user:

> This issue needs architectural changes that exceed the scope of a bug fix.
> Run `ideate` to design the solution. The investigation notes are in `<path>`.

No debug workflow starts, so nothing needs to be cancelled. After prepare, an abandoned workflow is an inert stream: it gets no later settlement, and `{{EXARCHOS_CLI}} describe -f <featureId>` shows it.

## Resume after a context break

Run `@skills/rehydrate/SKILL.md`. It reads the workflow with `{{EXARCHOS_CLI}} describe` and the capsule with `{{EXARCHOS_CLI}} capsule`.

## Completion criteria

### Hotfix

- [ ] Root cause identified, even briefly
- [ ] Minimal fix in a linked worktree, with a regression test
- [ ] `{{EXARCHOS_CLI}} settle` moved the phase to `completed`
- [ ] Follow-up RCA note written
- [ ] Changes pushed or merged

### Thorough

- [ ] RCA documented in `docs/rca/` and fix design written
- [ ] Fix matches the RCA, with a characterization test and a fix test
- [ ] Critic claim from the review skill in the settle batch
- [ ] `{{EXARCHOS_CLI}} settle` walked to `completed` at the synthesis boundary
- [ ] PR opened through the synthesize skill and merged

## Anti-patterns

| Do not | Do instead |
|--------|------------|
| Start coding before you understand the bug | Investigate first, always |
| Skip the RCA on the thorough track | Document it for future learning |
| Exceed 15 minutes on a hotfix investigation | Switch to the thorough track |
| Add features during a bug fix | Fix only the bug |
| Skip tests because "it is just a fix" | A fix needs a regression test |
| Edit workflow state or move the phase by hand | Settle again. Only prepare and settle write workflow state |

## Troubleshooting

See `references/troubleshooting.md` for CLI refusals, a stayed phase move and track switching.
