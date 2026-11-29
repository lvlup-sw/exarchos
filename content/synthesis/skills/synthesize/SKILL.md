---
name: synthesize
description: "Create pull requests from a completed workflow with harness tools, after the settle that judged the synthesis boundary. Use when the user says 'create PR', 'submit for review', 'synthesize', or runs /synthesize. Pushes the integration branch, writes the PR description, creates the PRs and enables auto-merge with gh or the provider CLI. Makes no Exarchos call. Do NOT use before the boundary settle reaches completed. Not for draft PRs."
metadata:
  author: exarchos
  version: 3.0.0
  mcp-server: exarchos
  category: workflow
  phase-affinity: synthesize
---

# Synthesis Skill

## VCS Provider

Exarchos reads no PR, CI or review state, and it does no VCS write.
Read PR, CI and review state with your own tools: `gh` or the GitHub MCP server for GitHub, `glab` for GitLab, `az repos` for Azure DevOps.
The coordinator creates each PR, enables auto-merge, merges and posts each comment through its harness, outside governance.
If your tools cannot do a read or the harness cannot do a write, stop and report. There is no Exarchos fallback.

## Overview

Synthesis is harness work. It starts after the settle that judged the synthesis boundary, and it makes **no Exarchos call**.

The settle that judges the boundary moves the workflow to `completed` in its commit. The boundary holds when every task of the capsule is accepted, every accepted head is an ancestor of the integration tip, the integration suite is green at that tip and the critic approved at that tip.

> **Not to be confused with the integration landing.** The delegate skill lands each accepted head on the integration branch with git, before the settle. Synthesis lands nothing on the integration branch. It opens the PRs that carry the integration branch to `main`.

## Triggers

Activate this skill when:
- User runs the `synthesize` command
- A settle receipt reached `completed` with `critic.verdict: "APPROVED"` and a `boundary`
- Ready to submit PRs

## Process

### Step 1: Confirm the boundary

Read the last settle receipt. It must show `phaseMove.to: "completed"`, `critic.verdict: "APPROVED"` and a `boundary` with the integration ref and its tip. If you do not hold the receipt, read the workflow:

```bash
{{EXARCHOS_CLI}} describe -f <featureId> --json
```

The phase must be `completed`. If it is not, the boundary is open: go back to the delegate skill or the review skill, and settle again. Do not open a PR for an open boundary.

Check that the branch to submit holds the boundary tip: `git merge-base --is-ancestor <boundary tip> <branch>`. A commit after the boundary tip is work that no settle judged. Leave it out of the PR, or start a new workflow for it with `{{EXARCHOS_CLI}} prepare`.

### Step 2: Write the PR descriptions

For each PR, write a structured description that follows `references/pr-descriptions.md`. Required sections: **Summary**, **Changes**, **Test Plan**, and a footer. A project can override the sections with `.exarchos/pr-template.md`.

**Title format:** `<type>: <what>` (max 72 chars)

Write the body to a temp file, and check it against the required sections yourself before the create:

```bash
cat > /tmp/pr-body.md <<'BODY'
## Summary
[2-3 sentences: what changed, why it matters]

## Changes
- **Component** -- Description of change

## Test Plan
[Testing approach and coverage]

---
**Results:** Tests X pass · Build 0 errors
**Design:** [doc](path)
**Related:** #issue
BODY
```

Put the intent of the design record into the Summary, so a reader sees what was asked for.

### Step 3: Submit and merge

First run the [Idempotency](#idempotency) procedure for every head of the stack. If it stops, create no PR. Then, for each head of the stack, bottom-up:

1. **Push** the branch: `git push -u origin <branch>`.
2. **Create** -- For a create candidate, the coordinator creates the PR through its harness, outside governance. It uses base `<parent-branch>`, head `<branch>`, the title `<type>: <what>` and the body file. For a reused open match, create no PR.
3. **Enable auto-merge** -- the coordinator enables auto-merge on the PR through its harness, outside governance, with the squash strategy.
4. **Apply the benchmark label** when the work adds benchmarks: `gh pr edit <number> --add-label has-benchmarks`.

If the harness cannot do one of these writes, stop and report. There is no Exarchos fallback.

For the merge order of a stack, see `references/merge-ordering.md`. For GitHub-native stacking, see `references/github-native-stacking.md`.

**Human checkpoint:** output "Stacked PRs enqueued: [URLs]. Waiting for CI/merge queue." then **PAUSE for user input**: "Merge stack? (yes/no/feedback)"

- **'yes'**: the PRs merge. Then run the cleanup skill to remove the worktrees.
- **'feedback'**: run the shepherd skill on the PR URL, then come back here.
- **'no'**: stop. The workflow is complete in Exarchos, and the PRs stay open.

## Idempotency

Exarchos records no PR, so your own reads decide whether a PR exists. The coordinator runs this procedure with its own tools for every head of the stack, before the harness creates any PR. The reads below use `gh`. For GitLab use `glab mr list`, and for Azure DevOps use `az repos pr list`, with the same filters.

1. For each head, run `gh pr list --head <head> --base <base> --state all --limit 100 --json url,state,headRefName,baseRefName`, and then the same read without `--base`. Keep each result whose `headRefName` equals the head.
2. Compare `state` without case. `OPEN` is open and `MERGED` is merged. Any other value, `CLOSED` included, is a stop. An unknown state is never "no match".
3. Classify each head:
   - One open match into the expected base is reused, and you create no PR for it. An open PR carries the current tip of its head branch.
   - A head with no match is a create candidate.
4. Stop and report, and create no PR for any head, on one of these:
   - a merged or closed match. A merged PR carries only the tip of its head branch at merge time, so it does not prove that it holds the boundary tip. It can be an old PR of another workflow on a reused branch name.
   - more than one match for a head
   - an open match into another base than the base of the head below it, or `main` for the bottom head
   - a failed read. A read that returns as many PRs as its `--limit` is a failed read, because more PRs can exist.

The user resolves the reason for each stop.

## Direct Edits to Stack Branches

You can edit a stack branch at any time: edit the files, then stage and amend (`git add <files> && git commit --amend`). Push with the **explicit-SHA** lease, never a bare `--force-with-lease`:

```bash
git push --force-with-lease=<ref>:<expected-sha>
```

A bare lease anchors to the local remote-tracking ref, which can be stale, and it can overwrite a concurrent push. `<expected-sha>` is the remote SHA that you last read with `git ls-remote --heads origin <ref>`. Read it again before each push.

An edit after the boundary tip is outside the settled workflow, and no settle judges it. Run the project tests and the review checklist on it yourself. A change that needs governance is a new workflow with `{{EXARCHOS_CLI}} prepare`.

## Completion Output

When the PR is created and its checks pass, report:

```markdown
## Synthesis Complete

PR: [URL]
Tests: X pass | Build: 0 errors
```

## Anti-Patterns

| Don't | Do Instead |
|-------|------------|
| Open a PR before the boundary settle | Settle the critic and the tasks until the phase is `completed` |
| Push new work after the boundary tip as if it were judged | Test and review it yourself, or start a new workflow |
| Force push stack branches with a bare lease | Use the explicit-SHA lease |
| Delete worktrees before merge | Wait for merge confirmation, then run the cleanup skill |
| Fall back to an Exarchos call for a PR write | Use your own tools, or stop and report |

## Handling Failures

See `references/troubleshooting.md` for push failures, PR check failures and merge queue rejections.

## Completion Criteria

- [ ] The last settle receipt shows `completed`, an approved critic and a boundary
- [ ] PR descriptions written per `references/pr-descriptions.md`
- [ ] PRs created and auto-merge enabled
- [ ] PR links given to the user
