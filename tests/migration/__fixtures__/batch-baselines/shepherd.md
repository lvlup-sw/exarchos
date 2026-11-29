---
name: shepherd
description: "Shepherd PRs through CI and reviews to merge readiness, after the boundary settle completed the workflow. Harness work with no Exarchos call: reads PR, CI and review state with the agent's own tools, fixes failures, addresses every comment, and requests approval. Triggers: 'shepherd', 'tend PRs', 'check CI', or /shepherd."
metadata:
  author: exarchos
  version: 2.0.0
  mcp-server: exarchos
  category: workflow
  phase-affinity: synthesize
---

# Shepherd Skill

## VCS Provider

Exarchos reads no PR, CI or review state, and it does no VCS write.
Read PR, CI and review state with your own tools: `gh` or the GitHub MCP server for GitHub, `glab` for GitLab, `az repos` for Azure DevOps.
The coordinator posts each comment, enables auto-merge and merges each PR through its harness, outside governance.
If your tools cannot do a read or the harness cannot do a write, stop and report. Do not fall back to an Exarchos action.

> A PR merge in this skill is a remote operation that the coordinator runs through its harness. It is distinct from the integration merge. During delegation the coordinator lands each accepted head on the integration branch through its harness (`@skills/delegate/SKILL.md`). Settle observes each landing by ancestry. This skill lands no integration commit.

Iterative loop that shepherds published PRs through CI checks and code reviews to merge readiness. You read the state of each PR with your own tools, fix failures and address feedback, until the stack is green.

> **Note:** the settle that judged the synthesis boundary moved the workflow to `completed` before the PRs opened. Shepherd is harness work after that settle. It makes no Exarchos call, and it records nothing in Exarchos.

**Position in workflow:**
```text
boundary settle (completed) → synthesize → shepherd (assess → fix → resubmit → loop) → cleanup
                                            ^^^^^^^^ harness work, no Exarchos call
```

## Default Objective

By default, shepherd seeks to **address every piece of feedback on the PR** — appending "address all feedback" to the invocation is redundant, because it is the default, not an opt-in. Each iteration drives toward zero outstanding items across all three feedback channels:

- **CI / checks** — every failing or pending check is fixed or resolved.
- **Formal reviews** — every `CHANGES_REQUESTED` review is addressed.
- **Inline comments** — every inline review comment (human, CodeRabbit, Sentry, bots) gets a fix and/or a reply, **regardless of severity**. A minor or nit-level comment is still feedback: address it, or reply explaining why it is intentionally declined. The goal is that a human scanning the PR sees **every** thread has a response.

A green CI run and an approved review do not make a PR ready while a minor `comment-reply` item remains. **Do not treat them as license to skip it** — only request approval once every `comment-reply` action item is addressed (fix or reply). "Address all feedback" is the standing default.

## Triggers

Activate when:
- User runs `shepherd` or says "shepherd", "tend PRs", "check CI"
- PRs are published and need monitoring through the CI/review gauntlet
- After `synthesize` completes and PRs are enqueued

## Prerequisites

- PRs published by the synthesize skill, and their URLs
- PRs created and pushed (synthesize Step 3 already ran)
- A tool that reads PR, CI and review state for your VCS provider, such as `gh`

## Process

The shepherd loop repeats until all PRs are healthy or escalation criteria are met. Default: 5 iterations.

### Step 1 — Assess

Read each PR in the stack with your own tools. For GitHub with `gh`:
```bash
gh pr view <number> --json number,url,state,headRefName,baseRefName,reviewDecision,autoMergeRequest
gh pr checks <number>
gh api --paginate repos/<owner>/<repo>/pulls/<number>/reviews
gh api --paginate repos/<owner>/<repo>/pulls/<number>/comments
```

The GitHub MCP server, `glab` and `az repos` give the same facts. `references/assess-checklist.md` gives the full read for each dimension:
- CI status of each check
- Formal review status (APPROVED / CHANGES_REQUESTED)
- Inline review comments and their replies (Sentry, CodeRabbit, humans)
- Stack health: the base of each PR and its open, merged or closed state

Read every page of each list. A read that fails or stops early is not "no items": stop the iteration and report.

Make one action item for each open issue that the reads show:

| Type | Source |
|------|--------|
| `ci-fix` | A failing check |
| `review-address` | A `CHANGES_REQUESTED` review |
| `comment-reply` | An inline comment thread with no reply |
| `stack-fix` | A PR with the wrong base, or a branch behind its base |

Each action item holds `type`, `pr`, `description`, `severity` (`critical`, `major` or `minor`) and `normalizedSeverity` (`HIGH`, `MEDIUM` or `LOW`). A comment item also holds `file`, `line`, `reviewer` and `threadId` when the comment gives them.

Then decide the next step:

| Result of the reads | Action |
|---------------------|--------|
| Every check passes, no `CHANGES_REQUESTED` review, every thread has a reply | Skip to Step 4 |
| Any action item | Proceed to Step 2 |
| Checks still pending, no other action item | Inform user, pause, re-assess after delay |
| An escalation trigger | See `references/escalation-criteria.md` |

### Step 2 — Fix

**Anchor every change to the invariant catalog (evaluation-time Constraints).** Before composing any code fix, load `.exarchos/invariants.md` (entries marked `cost-of-load: always-load`) and surface a **Constraints** section naming the invariants the fix must preserve, then probe each proposed change against them. This is the shepherd evaluation-time equivalent of `ideate`'s Phase 0 and uses the **same single shared source of truth** for the selection rules and catalog-registration gating: `@skills/ideate/references/constraint-anchoring.md`. **Catalog-registration gated:** when no catalog is registered under `.exarchos.yml: invariants.catalogs`, surface no Constraints section and fix directly. This makes "when evaluating changes, apply `.exarchos/invariants.md`" the default — there is no need to request it per invocation.

Before you iterate over the action items, group them by file, and choose one strategy for each group:

| Group | Strategy |
|-------|----------|
| One or two small items in one file | `direct`: fix them inline |
| A HIGH item, or many items across files | `delegate-fixer`: spawn the fixer subagent with the batch |
| Documentation nits only | `delegate-scaffolder`: spawn the scaffolder subagent |

Work through the groups in order, and read `references/fix-strategies.md` for the instructions of each issue type.

**Action item types:**

| Type | Strategy |
|------|----------|
| `ci-fix` | Read the logs with your own tools (`gh run view <run-id> --log-failed`), reproduce locally, fix, commit to stack branch |
| `comment-reply` | Use the reviewer, severity, file, line and full text of the comment to compose a response. `references/fix-strategies.md` gives the severity markers of each reviewer. **Posting:** the coordinator posts both PR-level summary comments and per-thread inline replies through its harness, outside governance. A comment with a lost reply can post twice. Thus before a re-post, read every page of the PR comments with your own tools (`gh api --paginate`). Skip the re-post only on an exact match by PR, thread and body text. A truncated or failed read is never "no reply there": stop before the re-post. If the harness cannot post, stop and report. |
| `review-address` | Fix code for CHANGES_REQUESTED, reply to each thread |
| `stack-fix` | Run `git rebase origin/<base>`, then read the base and state of each PR again with your own tools (`gh pr view <number> --json baseRefName,state`) |
| `escalate` | Consult `references/escalation-criteria.md` |

Every inline review comment must get a reply. The goal is that a human scanning the PR sees every thread has a response.

### Step 3 — Resubmit

After fixes are applied, resubmit the stack:
```bash
git push --force-with-lease
```

Re-enable auto-merge if needed: the coordinator enables it through its harness, outside governance, with the squash strategy. Before a merge or an auto-merge retry, read the PR state with your own tools (`gh pr list --head <branch> --base <base> --state all --json number,url,state`). Do not merge a PR that is already merged, and stop and report on a closed one.

Count the iterations yourself. Exarchos keeps no shepherd count.

Return to Step 1 for the next iteration. Track iteration count against the limit (default 5). If the limit is reached before every PR is ready for approval, escalate per `references/escalation-criteria.md`.

### Step 4 — Request Approval

When the reads of Step 1 show every check green and every comment addressed:

> **Guard:** Confirm there are no remaining `comment-reply` action items before requesting approval. Per the [Default Objective](#default-objective), every inline comment — including minor/nit-level — must be addressed first. If any remain, return to Step 2 instead of requesting approval.

> **Invariant read (when a catalog is registered, before merge):** when `.exarchos.yml` registers an invariant catalog under `invariants.catalogs`, read the PR diff against the invariants of `.exarchos/invariants.md` before you request approval. A fix after the boundary is outside the settled workflow, so no settle judged it. This read is not a gate, and it does not block the merge.

1. Request review with your own tools: `gh pr edit <number> --add-reviewer <approver>`

2. Report to user:
   ```markdown
   ## Ready for Approval

   All CI checks pass. All review comments addressed.
   Approval requested from: <approvers>

   PRs:
   - #123: <url>
   - #124: <url>

   Run the cleanup skill after the merge completes.
   ```

## Domain Knowledge

Consult these references for detailed guidance:
- `references/fix-strategies.md` — Fix approaches per issue type and response templates
- `references/escalation-criteria.md` — When to stop iterating and escalate to the user
- `references/assess-checklist.md` — The read for each PR dimension, with your own tools

### Escalation

When the iteration limit is reached or CI fails again and again, read `references/escalation-criteria.md`. It says when to keep iterating, when to escalate to the user and when to stop the loop.

## Anti-Patterns

| Don't | Do Instead |
|-------|------------|
| Ask Exarchos for PR, CI or review state | Read it with your own tools (Step 1) |
| Force-merge with failing CI | Fix the failures first |
| Ignore inline comments | Address every thread with a reply |
| Skip minor/nit comments because CI is green and a review approved | Address every `comment-reply` item first (see Default Objective) |
| Compose fixes without checking invariants | Anchor each change to `.exarchos/invariants.md` (Step 2) |
| Merge without a diff-vs-invariants read when a catalog is registered | Read the PR diff against the invariants before approval (Step 4) |
| Loop indefinitely | Respect iteration limits, escalate |
| Call Exarchos to record a fix or an iteration | Record nothing in Exarchos. The PR history is the record |
| Treat a failed or partial read as "no items" | Stop the iteration and report |
| Push directly to main | All fixes go through stack branches |

## After the Merge

After approval and the merge, run the cleanup skill to remove the worktrees of the workflow. The workflow is already `completed` in Exarchos.
