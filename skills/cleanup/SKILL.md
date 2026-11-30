---
name: cleanup
description: "Post-merge harness cleanup. Verifies that the PRs merged with the agent's own tools, removes the worktrees of the workflow and syncs the merged branches. Makes no Exarchos call: the boundary settle already moved the workflow to completed. Use when the user says 'cleanup', 'mark as done', or runs /cleanup. Do NOT use before PRs are merged."
---

Run `exarchos skills get cleanup` and follow the returned skill.
Read its relative references with `exarchos skills get cleanup <relative-path>`, for example `references/example.md`.
For a path like `@skills/<skill>/<path>`, run `exarchos skills get <skill> <path>`. Use `_shared` as the skill name for shared references.
If the CLI is unavailable, use the Exarchos installation instructions before continuing.
