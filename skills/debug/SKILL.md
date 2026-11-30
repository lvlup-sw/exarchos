---
name: debug
description: "Bug investigation and fix workflow. Triggers: 'debug', 'fix bug', 'investigate issue', 'something is broken', or /debug. Hotfix track for quick fixes, thorough track for root cause analysis. The skill selects the track, investigates and writes the typed plan, then makes two Exarchos calls: exarchos prepare and exarchos settle. Do NOT use for feature development or refactoring. Do NOT escalate to /ideate unless the fix requires architectural redesign."
---

Run `exarchos skills get debug` and follow the returned skill.
Read its relative references with `exarchos skills get debug <relative-path>`, for example `references/example.md`.
For a path like `@skills/<skill>/<path>`, run `exarchos skills get <skill> <path>`. Use `_shared` as the skill name for shared references.
If the CLI is unavailable, use the Exarchos installation instructions before continuing.
