---
name: rehydrate
description: "Read workflow state after a context break and restore the working context: the phase, the task progress, the capsule terms and the next step. Read-only: it runs exarchos describe and exarchos capsule, and writes nothing. Use when the user says 'resume', 'rehydrate', 'where were we', or runs /rehydrate, or when the agent has drifted after context compaction. Do NOT use to change workflow state: only exarchos prepare and exarchos settle write it."
---

Run `exarchos skills get rehydrate` and follow the returned skill.
Read its relative references with `exarchos skills get rehydrate <relative-path>`, for example `references/example.md`.
For a path like `@skills/<skill>/<path>`, run `exarchos skills get <skill> <path>`. Use `_shared` as the skill name for shared references.
If the CLI is unavailable, use the Exarchos installation instructions before continuing.
