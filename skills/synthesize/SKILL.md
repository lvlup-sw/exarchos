---
name: synthesize
description: "Create pull requests from a completed workflow with harness tools, after the settle that judged the synthesis boundary. Use when the user says 'create PR', 'submit for review', 'synthesize', or runs /synthesize. Pushes the integration branch, writes the PR description, creates the PRs and enables auto-merge with gh or the provider CLI. Makes no Exarchos call. Do NOT use before the boundary settle reaches completed. Not for draft PRs."
---

Run `exarchos skills get synthesize` and follow the returned skill.
Read its relative references with `exarchos skills get synthesize <relative-path>`, for example `references/example.md`.
For a path like `@skills/<skill>/<path>`, run `exarchos skills get <skill> <path>`. Use `_shared` as the skill name for shared references.
If the CLI is unavailable, use the Exarchos installation instructions before continuing.
