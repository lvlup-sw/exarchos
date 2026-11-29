---
name: git-worktrees
description: "Git worktree management for parallel agent team development. Triggers: 'create worktree', 'worktree setup', or during /delegate dispatch. Do NOT use for branch creation without delegation context."
metadata:
  author: exarchos
  version: 1.0.0
  mcp-server: exarchos
  category: utility
  phase-affinity: delegate
---

# Git Worktrees Skill

## Overview

Create and manage isolated git worktrees for parallel development tasks. This is harness work with git. No Exarchos call makes, checks or removes a worktree. Settlement observes the worktree that each claim names.

## Triggers

Activate this skill when:
- Multiple tasks can run in parallel
- User runs `delegate` with parallelizable tasks
- Need isolated environment for subagent work
- User explicitly requests worktree setup

## Worktree Directory Location

**Priority Order:**
1. `.worktrees/` - If exists and gitignored
2. `worktrees/` - If exists and gitignored
3. Check `CLAUDE.md` for project conventions
4. Ask user if unclear

**Safety Check (REQUIRED):**
```bash
# Verify directory is gitignored before creating
git check-ignore -q .worktrees && echo "Safe" || echo "NOT GITIGNORED"
```

If not gitignored, add to `.gitignore`:
```
.worktrees/
```

## Worktree Lifecycle

### 1. Create Worktree

```bash
# Create feature branch
git branch feature/task-name main

# Create worktree
git worktree add .worktrees/task-name feature/task-name

# Verify creation
git worktree list
```

**Naming Convention:** `.worktrees/<task-id>-<brief-name>`
- Example: `.worktrees/001-user-auth`
- Example: `.worktrees/002-api-endpoints`

### 2. Setup Environment

See `references/commands-reference.md` for the full environment setup table and scripts per project type.

### 3. Baseline Verification

Run the baseline tests with the project test command in the worktree, to confirm that it is ready:

```bash
cd .worktrees/task-name && <project test command>
```

Take the test command from `.exarchos.yml` (`test`), or from the task runner of the project (`npm run test:run`, `cargo test`, `go test ./...`, `pytest`, `dotnet test`).

**On a pass:** the worktree is ready for implementation.
**On a failure, or no test command:** investigate before you continue.

If baseline fails:
1. Check if main branch has failing tests
2. Report issue to user
3. Do not proceed with implementation

### 4. Work in Worktree

Subagents work in worktree directory:
- Full isolation from other tasks
- Commits go to feature branch
- Can run tests independently

### 5. Cleanup After Merge

```bash
# After PR merged, remove worktree
git worktree remove .worktrees/task-name

# Optionally delete branch
git branch -d feature/task-name

# Prune stale worktree refs
git worktree prune
```

## Parallel Worktree Management

See `references/commands-reference.md` for parallel worktree creation examples, tracking format, and the full commands reference table.

## Worktree Validation

### Why Validate?

Subagents MUST verify they're in a worktree before making changes. Working in the main project root causes:
- Merge conflicts between parallel tasks
- Accidental changes to shared state
- Build/test interference

### Worktree Verification

Check the worktree with git before any file change:

```bash
pwd
git rev-parse --show-toplevel
git rev-parse --git-common-dir
```

The path must be under `.worktrees/`, the top level must be that path, and the common dir must be the `.git` of the main repository. When a check fails, you are NOT in a linked worktree: STOP at once, and do not change a file.

### Subagent Instructions

Include in all implementer prompts:

```markdown
## CRITICAL: Worktree Verification (MANDATORY)

Before making ANY file changes, run `pwd` and confirm that the path is under `.worktrees/`.

If it is not: STOP and report an error.
DO NOT proceed with any modifications outside a worktree.
```

## Anti-Patterns

| Don't | Do Instead |
|-------|------------|
| Create worktrees in tracked directory | Use gitignored `.worktrees/` |
| Skip baseline test verification | Always verify tests pass first |
| Leave stale worktrees | Clean up after merge |
| Forget dependency installation | Run project setup in each worktree |
| Mix work across worktrees | One task per worktree |

## Integration with Delegation

When delegation skill spawns parallel tasks:
1. Create worktree for each parallel group
2. Set up environment
3. Verify baseline tests
4. Dispatch subagent with worktree path
5. Track progress
6. Land the head of each task on the integration ref through the harness, one worktree at a time, in dependency order, before the review and the settle
7. Clean up each worktree after its accepted head has landed

## Landing Handoff

The coordinator lands the head of each task through its harness, as the delegate skill describes (`@skills/delegate/SKILL.md`, section "Land each head on the integration ref"). It lands each head on `settlementContract.integration.ref` before the review and before the settle, because the critic and the synthesis boundary read the integration tip. It lands one head at a time, in dependency order, from the integration checkout with an empty `git status --porcelain`. Use a fast-forward or a merge commit, for example `git merge --no-edit <task branch>`. Never squash or rebase a head: the landed commit then holds no claimed head, and settlement keeps the boundary open. Before a landing is tried again, `git merge-base --is-ancestor <task head> <integration-branch>` exits 0 to skip the worktree or 1 to land it, and any other exit stops the landing. The landing makes no Exarchos call. Settle observes the landing by ancestry.

Worktree cleanup (step 7 above) runs after `git merge-base --is-ancestor <accepted head> <integration-branch>` exits 0 for that worktree.

This landing is local git on the integration branch. It is **not** the pull request of the synthesize phase: the coordinator creates and merges that pull request through its harness, outside governance.

## Completion Criteria

For worktree setup:
- [ ] Directory is gitignored
- [ ] Worktree created successfully
- [ ] Environment dependencies installed
- [ ] Baseline tests pass
- [ ] Ready for subagent work

For worktree cleanup:
- [ ] Feature branch merged to main
- [ ] Worktree removed
- [ ] Branch deleted (if merged)
- [ ] Stale refs pruned
