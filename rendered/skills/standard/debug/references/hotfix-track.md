# Hotfix Track

## Purpose

Fix production issues or critical regressions as fast as possible. Speed over ceremony.

## Stages

```
triage -> investigate -> [typed plan, prepare] -> hotfix-implement -> hotfix-validate -> completed
  |          |                  |                      |                  |               (never)
  |          |                  |                      |                  +- integration suite at the tip
  |          |                  |                      +- minimal fix in a linked worktree
  |          |                  +- the bootstrap records triage and investigate
  |          +- 15 minutes, time-boxed
  +- symptom, urgency, track
```

With `synthesisPolicy: "always"`, `hotfix-validate` goes to `synthesize`, and the settle judges the synthesis boundary.

## 1. Triage

Use `triage-questions.md` to collect:
- the symptom
- the reproduction steps
- the urgency and why
- the affected area

Select the track with the rule of the skill: `critical` or `high` urgency with a known root cause is hotfix. Everything else is thorough.

## 2. Investigate (15 minutes)

Use `investigation-checklist.md`. Note the start time. Check the elapsed time after each major finding. At 15 minutes, answer the checkpoint questions. If the root cause is not clear, switch to the thorough track (`thorough-track.md`) and keep every finding.

## 3. Typed plan and prepare

Write the typed plan with one fix task and this workflow block:

```json
{ "track": "hotfix", "symptom": "Users cannot log in after the session cookie rename.", "synthesisPolicy": "never" }
```

Get approval for the file, then prepare it as the skill shows. The workflow starts at `hotfix-implement`.

## 4. Fix

Apply the minimal fix in a linked worktree from the `baseCommit` of the task:
- Change only what is necessary.
- Add no feature and no refactor.
- Add a regression test that fails without the fix.

Commit the fix and land it on the integration ref with `git merge`.

## 5. Settle

Settle one claim for the fix task. Settlement runs the gates of the task and the integration suite at the tip. The settle walks `hotfix-implement` to `hotfix-validate` to `completed` (or to `synthesize` and `completed` with `always`).

## 6. Follow-up

Write a follow-up note for a full RCA at `docs/follow-ups/YYYY-MM-DD-<issue-slug>.json`:

```json
{
  "type": "follow-up",
  "created": "<UTC timestamp>",
  "source": "hotfix:<featureId>",
  "task": "Create proper RCA for hotfix: <issue-slug>",
  "context": {
    "symptom": "<symptom>",
    "quickFix": "<fix description>",
    "affectedFiles": ["<files>"]
  }
}
```

**Human checkpoint:** confirm the merge.
