# Troubleshooting

## Handling Failures

### Test Failure (Unexpected)

If tests fail during synthesis (they passed in review):

1. Return to review phase to investigate
2. Re-run `review` to diagnose
3. Dispatch fixes via `delegate --fixes`
4. Return to synthesis after review passes

### PR Checks Fail

1. Wait for CI feedback
2. Create fix task for failures
3. Push fixes to the stack branches
4. Re-run synthesis verification

### Merge Queue Rejection

If the merge queue rejects a PR:
1. Check CI status with your own tools: `gh pr checks <number>`
2. Fix failing checks
3. Push fixes and re-enqueue

## Handling PR Feedback

If the user receives PR review comments:

1. Run the shepherd skill on the PR URL.

2. Shepherd reads PR comments and CI with its own tools, and applies fixes directly
3. After fixes, return to merge confirmation

## Final Report Template

```markdown
## Synthesis Complete

### Pull Requests
[PR URLs recorded in synthesis.prUrl]

### Stack Branches
- task/001-types
- task/002-api
- task/003-tests

### Test Results
- Unit tests: PASS
- Type check: PASS
- Lint: PASS
- Build: PASS

### Next Steps
1. Wait for CI/CD checks
2. Request code review (if required)
3. Merge when approved
4. Worktrees will be cleaned up after merge

### Documentation
- Spec: docs/specs/YYYY-MM-DD-feature.md
```

## The Workflow Is Not Completed
If `{{EXARCHOS_CLI}} describe -f <featureId>` does not show the phase `completed`:
1. The synthesis boundary is open. Read the last settle receipt: `boundary` and `critic` say which leg failed.
2. Go back to the delegate skill or the review skill, fix the cause and settle again.
3. Do not open a PR for an open boundary.

## The Branch Moved After the Boundary
If the branch to submit holds commits after the boundary tip:
1. Those commits are work that no settle judged, and the workflow is already `completed`.
2. Leave them out of the PR, or test and review them yourself.
3. A change that needs governance is a new workflow with `{{EXARCHOS_CLI}} prepare`.

## PR Creation Failed
If the harness PR creation fails:
1. Check the error output for specific guidance
2. Read the open PRs of the branch with your own tools (`gh pr list --head <branch> --state open --json url,state`) to verify the branch state
3. If rebase conflict: run `git rebase origin/<base>` to resolve
4. If authentication issue: check VCS provider token permissions
5. Before a new create, run the Idempotency procedure of the synthesize skill again. A create with a lost reply can leave an open PR.

If your tools cannot create the PR, stop and report. There is no Exarchos fallback.

## Stack Rebase Conflict
If `git rebase` encounters conflicts:
1. Resolve conflicts manually in each affected file
2. Run `git add <resolved-files>` then `git rebase --continue`
3. After resolution, push with `git push --force-with-lease`

## Performance Notes

- Complete each step fully before advancing -- quality over speed
- Do not skip validation checks even when the change appears trivial
- Verify all tests pass before creating PR. Do not skip the pre-submit validation step.
