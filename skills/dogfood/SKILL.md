---
name: dogfood
description: "Review failed Exarchos CLI calls from the current session, diagnose root causes, and categorize each into code bug, documentation issue, or user error. Use when the user says 'dogfood', 'review failures', 'what went wrong', 'triage errors', or runs /dogfood. Scopes to the Exarchos workflow verbs (exarchos prepare, exarchos settle) and the reads beside them (exarchos describe, exarchos capsule, exarchos export, exarchos doctor). Do NOT use for debugging application code or non-Exarchos tool failures."
---

Run `exarchos skills get dogfood` and follow the returned skill.
Read its relative references with `exarchos skills get dogfood <relative-path>`, for example `references/example.md`.
For a path like `@skills/<skill>/<path>`, run `exarchos skills get <skill> <path>`. Use `_shared` as the skill name for shared references.
If the CLI is unavailable, use the Exarchos installation instructions before continuing.
