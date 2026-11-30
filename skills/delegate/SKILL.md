---
name: delegate
description: "Dispatch implementation tasks to agent teammates in git worktrees from a prepared capsule, then settle the batch. Triggers: 'delegate', 'dispatch tasks', 'assign work', or /delegate. Compiles the workflow with exarchos prepare, spawns one worker for each task context, lands each head on the integration ref, and submits the results with exarchos settle. Supports --fixes flag. Do NOT use for single-file changes or polish-track refactors."
---

Run `exarchos skills get delegate` and follow the returned skill.
Read its relative references with `exarchos skills get delegate <relative-path>`, for example `references/example.md`.
For a path like `@skills/<skill>/<path>`, run `exarchos skills get <skill> <path>`. Use `_shared` as the skill name for shared references.
If the CLI is unavailable, use the Exarchos installation instructions before continuing.
