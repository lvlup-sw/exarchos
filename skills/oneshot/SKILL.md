---
name: oneshot
description: "Lightweight workflow for straightforward changes: a short typed plan, one in-session task, and an optional PR. Two Remit calls: remit prepare compiles the capsule, and remit settle judges the task and moves the workflow to completed. The synthesis policy in the plan selects direct commit (never) or a PR (always). Use for trivial fixes, config tweaks, single-file changes, or exploratory work that does not need subagent dispatch or a separate review. Triggers: 'oneshot', 'quick fix', 'small change', or oneshot."
---

Run `remit skills get oneshot` and follow the returned skill.
Read its relative references with `remit skills get oneshot <relative-path>`, for example `references/example.md`.
For a path like `@skills/<skill>/<path>`, run `remit skills get <skill> <path>`. Use `_shared` as the skill name for shared references.
If the CLI is unavailable, use the Remit installation instructions before continuing.
