# fix(vcs): Require numeric pull request ids before gh calls

The `merge_pr`, `check_ci`, `get_pr_comments` and `add_pr_comment` actions accepted any non-empty `prId`. The GitHub provider put that text in the `gh` argument list with no `--`, and in `gh api` paths. A value such as `--admin` made `gh pr merge` skip branch protection. A pull request URL or a path changed the target repository or API route. The GitLab and Azure DevOps providers had the same input path.

The tests in (a reference) prove the fix.
