---
name: dogfood
description: "Review failed Remit CLI calls from the current session, diagnose root causes, and categorize each into code bug, documentation issue, or user error. Use when the user says 'dogfood', 'review failures', 'what went wrong', 'triage errors', or runs /dogfood. Scopes to the Remit workflow verbs (remit prepare, remit settle) and the reads beside them (remit describe, remit capsule, remit export, remit doctor). Do NOT use for debugging application code or non-Remit tool failures."
---

Run `remit skills get dogfood` and follow the returned skill.
Read its relative references with `remit skills get dogfood <relative-path>`, for example `references/example.md`.
For a path like `@skills/<skill>/<path>`, run `remit skills get <skill> <path>`. Use `_shared` as the skill name for shared references.
If the CLI is unavailable, use the Remit installation instructions before continuing.
