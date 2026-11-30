---
name: shepherd
description: "Shepherd PRs through CI and reviews to merge readiness, after the boundary settle completed the workflow. Harness work with no Exarchos call: reads PR, CI and review state with the agent's own tools, fixes failures, addresses every comment, and requests approval. Triggers: 'shepherd', 'tend PRs', 'check CI', or /shepherd."
---

Run `exarchos skills get shepherd` and follow the returned skill.
Read its relative references with `exarchos skills get shepherd <relative-path>`, for example `references/example.md`.
For a path like `@skills/<skill>/<path>`, run `exarchos skills get <skill> <path>`. Use `_shared` as the skill name for shared references.
If the CLI is unavailable, use the Exarchos installation instructions before continuing.
