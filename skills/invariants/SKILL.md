---
name: invariants
description: "Guided authoring of an architectural invariant catalog entry through a 6-step interview (elicit, locate, weight, enforce, number, commit). The agent edits the catalog file (.exarchos/invariants.md or a registered user catalog) directly, then runs exarchos doctor, whose invariants-catalog check validates the catalog. Correcting an existing entry is an edit of that entry by its id, never a second entry. Defaults to mode: audit; mode: check is an advanced opt-in. Triggers: 'add an invariant', 'author an invariant', 'enforce an architectural rule', 'fix/correct/amend an invariant', or invariants. Do NOT use for: editing workflow state or running a review."
---

Run `exarchos skills get invariants` and follow the returned skill.
Read its relative references with `exarchos skills get invariants <relative-path>`, for example `references/example.md`.
For a path like `@skills/<skill>/<path>`, run `exarchos skills get <skill> <path>`. Use `_shared` as the skill name for shared references.
If the CLI is unavailable, use the Exarchos installation instructions before continuing.
