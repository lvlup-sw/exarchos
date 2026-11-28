# Fix Strategies

How to address common issues found during shepherd assessment.

## Decision: Fix Directly vs. Delegate

Group the action items that you built from your own reads in Step 1 of the
shepherd loop by file. Then apply the first rule that matches each group:

- `delegate-scaffolder` — every item is LOW severity, and one item is a doc
  nit. Dispatch the cheap scaffolder.
- `delegate-fixer` — the group has a HIGH item, or more than one item on the
  file. Spawn the fixer subagent, so that one fixer reads the file once.
- `direct` — one item that is not HIGH. Fix it inline in the shepherd loop.

Test changes still warrant inline handling regardless of recommendation —
keep the TDD cycle tight rather than delegating test edits.

## CI Failures

### Lint / Format

1. Read the failure details with your own tools, via GitHub MCP:
   ```
   mcp__plugin_github_github__pull_request_read({
     method: "get_status", owner: "<owner>", repo: "<repo>", pullNumber: <number>
   })
   ```
   or with `gh`: `gh pr checks <number>`, then `gh run view <run-id> --log-failed`.
2. Checkout the failing branch:
   ```bash
   git checkout <branch-name>
   ```
3. Run the linter locally to reproduce:
   ```bash
   npm run lint    # or project-specific command
   ```
4. Fix the issues
5. Commit and push:
   ```bash
   git add <fixed-files>
   git commit --amend -m "fix: lint errors"
   git push --force-with-lease
   ```

### Test Failures

1. Identify which tests failed from CI output
2. Checkout the branch and reproduce locally:
   ```bash
   npm run test:run
   ```
3. Fix the failing tests (maintain TDD — don't delete tests, fix the code or update test expectations if the behavior changed intentionally)
4. Verify all tests pass locally before pushing
5. Commit and resubmit

### Build / TypeCheck Failures

1. Reproduce locally:
   ```bash
   npm run build && npm run typecheck
   ```
2. Fix type errors or build issues
3. Commit and resubmit

### Flaky Tests

If a test passes locally but fails in CI:
1. Check if it's a known flaky test
2. Read the check state again with your own tools (`gh pr checks <number>`), and re-run the failed jobs (`gh run rerun <run-id> --failed`) or push an empty commit to retrigger
3. If consistently flaky, fix the test or mark it with a skip annotation and create a follow-up issue

## Addressing Inline Review Comments

**Every inline review comment on every PR must be addressed with a reply.** This applies to ALL sources — Sentry, CodeRabbit, humans, and any other bot that leaves comments.

### Reading Comments

Read all inline review comments for a PR with your own tools, via GitHub MCP (or `gh api --paginate repos/<owner>/<repo>/pulls/<number>/comments`):
```
mcp__plugin_github_github__pull_request_read({
  method: "get_review_comments",
  owner: "<owner>",
  repo: "<repo>",
  pullNumber: <number>
})
```

Filter to find unaddressed root comments (threads with no replies):
- Root comments have `in_reply_to_id: null`
- A thread is addressed if any comment has `in_reply_to_id` equal to the root comment's `id`

### Replying to Comments

Use GitHub MCP tools to reply:
```
mcp__plugin_github_github__add_reply_to_pull_request_comment({
  owner: "<owner>",
  repo: "<repo>",
  pullNumber: <number>,
  commentId: <numeric_comment_id>,
  body: "<response>"
})
```

### Response Categories

For each comment, determine the appropriate response:

| Category | Action | Reply template |
|----------|--------|---------------|
| Real bug | Fix the code, then reply | "Fixed — [description of fix]. Test added: `TestName`." |
| Valid suggestion (implement) | Apply the change, then reply | "Fixed — [description of change]." |
| Valid suggestion (defer) | Reply with rationale | "Acknowledged — [rationale]. Tracked for Phase N / follow-up." |
| Intentional design choice | Reply explaining | "Intentional — [explanation of why the current approach is correct]." |
| Already fixed (outdated) | Reply confirming | "Fixed in [commit/PR description] — [brief explanation]." |
| False positive | Reply explaining | "[Explanation of why this doesn't apply in this context]." |

### Per-reviewer parsing (Sentry, CodeRabbit, Human, GitHub-Copilot)

You set the severity of each comment item when you build it from your read.
Use the marker that the reviewer puts in the comment body:

| Reviewer | Marker | `normalizedSeverity` |
|----------|--------|----------------------|
| CodeRabbit | `Potential issue`, or a "Critical" or "Major" heading | `HIGH` |
| CodeRabbit | `Refactor suggestion` | `MEDIUM` |
| CodeRabbit | `Verification agent`, or a "Nitpick" or "Minor" heading | `LOW` |
| Sentry | `CRITICAL` or `HIGH` tag | `HIGH` |
| Sentry | `MEDIUM` tag | `MEDIUM` |
| Sentry | `LOW` tag | `LOW` |
| Human, GitHub Copilot | None | `MEDIUM` |
| Any reviewer | No known marker | `MEDIUM` |

The severity changes only the dispatch strategy. Every thread still gets a
reply, whatever its severity.

### GitHub Actions Bot Comments

`github-actions[bot]` typically posts automated gate results (review-gate, CI summaries). These are usually **informational** and don't require replies. However, if the gate check shows a failure, investigate the cause.

## Stack Issues

### Needs Rebase

When the base branch (usually `main`) has advanced:
```bash
git rebase origin/<base>
git push --force-with-lease
```

If rebase has conflicts:
1. Resolve conflicts in each affected file
2. `git add <resolved-files>` then continue:
   ```bash
   git rebase --continue
   ```
3. After resolution, push: `git push --force-with-lease`

### Wrong Base Branch

If a PR targets the wrong base:
```bash
gh pr edit <number> --base <correct-base>
git rebase origin/<correct-base>
git push --force-with-lease
```

### Stack Validation

If the stack looks broken, read the base and state of each PR with your own tools:
```bash
gh pr list --state all --head <branch> --json number,state,headRefName,baseRefName
```

Each PR must target the branch of the PR below it, and the bottom PR must target the base of the stack.
Fix a wrong base with `gh pr edit <number> --base <correct-base>`, then resubmit.

## Commit Strategy for Fixes

When making fixes to stack branches:

1. **Checkout the target branch:**
   ```bash
   git checkout <branch-name>
   ```

2. **Apply fixes and amend:**
   ```bash
   git add <fixed-files>
   git commit --amend -m "fix: <description>"
   ```

3. **Rebase dependent branches (bottom-up, onto updated parent):**
   ```bash
   git rebase <updated-parent-branch>
   ```

4. **Push the fixes:**
   ```bash
   git push --force-with-lease
   ```

**IMPORTANT:** After pushing, verify auto-merge is still enabled with your own tools: `gh pr view <number> --json autoMergeRequest`.

## Responding on PRs

When addressing feedback, reply to each comment thread individually using the GitHub MCP `add_reply_to_pull_request_comment` tool. This ensures:
- Each reviewer sees their specific feedback was acknowledged
- GitHub marks threads as having replies
- The PR audit trail shows every concern was addressed

For bulk summaries after a round of fixes, post a general PR comment via GitHub MCP:
```
mcp__plugin_github_github__add_issue_comment({
  owner: "<owner>",
  repo: "<repo>",
  issue_number: <number>,
  body: "Addressed review feedback:\n- Fixed Sentry bug: ...\n- Replied to DI concern...\n\nAll inline review threads have replies."
})
```
If the harness cannot post the comment, stop and report. Do not fall back to an Exarchos action. A comment with a lost reply can post twice. Thus before a re-post, read every page of the PR comments with your own tools (`gh api --paginate`). Skip the re-post only on an exact match by PR, thread and body text. A truncated or failed read stops the re-post.
