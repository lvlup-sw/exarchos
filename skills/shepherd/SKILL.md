---
name: shepherd
description: "Shepherd PRs through CI and reviews to merge readiness, after the boundary settle completed the workflow. Harness work with no Remit call: reads PR, CI and review state with the agent's own tools, fixes failures, addresses every comment, and requests approval. Triggers: 'shepherd', 'tend PRs', 'check CI', or /shepherd."
---

Run `remit skills get shepherd` and follow the returned skill.
Read its relative references with `remit skills get shepherd <relative-path>`, for example `references/example.md`.
For a path like `@skills/<skill>/<path>`, run `remit skills get <skill> <path>`. Use `_shared` as the skill name for shared references.
If the CLI is unavailable, use the Remit installation instructions before continuing.
