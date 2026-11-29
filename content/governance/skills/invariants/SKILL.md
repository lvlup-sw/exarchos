---
name: invariants
description: "Guided authoring of an architectural invariant catalog entry through a 6-step interview (elicit, locate, weight, enforce, number, commit). The agent edits the catalog file (.exarchos/invariants.md or a registered user catalog) directly, then runs exarchos doctor, whose invariants-catalog check validates the catalog. Correcting an existing entry is an edit of that entry by its id, never a second entry. Defaults to mode: audit; mode: check is an advanced opt-in. Triggers: 'add an invariant', 'author an invariant', 'enforce an architectural rule', 'fix/correct/amend an invariant', or invariants. Do NOT use for: editing workflow state or running a review."
metadata:
  author: exarchos
  version: 2.0.0
  mcp-server: exarchos
  category: authoring
---

# Authoring Invariants Skill

## Overview

This skill turns an architectural rule in the head of the author into a **registered, enforced catalog entry**. It is an authoring conversation, not a question loop.

A catalog is a local file: a Markdown file whose YAML front matter holds `schema-version: 3` and an `invariants:` list. The agent writes the entry into that file, and then validates it:

```bash
{{EXARCHOS_CLI}} doctor
```

The `invariants-catalog` check of doctor parses and merges every registered catalog. A malformed entry, a wrong field, a reused reserved id or an unreadable catalog gives a Warning that names the cause. The next `{{EXARCHOS_CLI}} prepare` binds the catalog into the capsule, and the critic review audits the diff against it.

The division of labor:

- **The agent (you)** interviews the author, drafts the prose, proposes the globs and shapes the entry.
- **doctor** is the validator. Never declare an entry valid on your own authority. An entry is done when doctor reports `invariants-catalog` as Pass.

## When to Use

- The author wants a new architectural rule enforced on their own SDLC path. The rule surfaces at ideate, becomes acceptance criteria at planning, and is audited at review.
- An author says "add an invariant", "enforce that X", "make this a rule".
- An author wants to **correct** an entry that is already committed: a wrong summary, a stale glob, a weak `audit-prompt` (step 7).

## When NOT to Use

- The rule is a one-off lint, not an architectural invariant. A project linter is the right home.
- You are editing workflow state, running a review or planning. Those are other skills.

## The interview (6 steps)

Walk the author through these steps in order. Elicit in prose. Do not make the author think in YAML field names.

### 1. Elicit: the rule becomes `summary`

Ask the author to state the rule in one sentence. Distill it into a precise `summary`. Ask about the *failure* that it prevents ("what goes wrong if this is violated?"). The answer sharpens the summary and the enforcement.

### 2. Locate: `dimension`, `applies-to`, affinities

- `dimension`: a free-text grouping (for example `audit-completeness`, `error-handling`).
- `axis` is `substrate` for runtime behavior or `authoring` for authoring artifacts.
- `references` lists relevant paths or URLs. Use `[]` when the author has no references.
- `applies-to`: the globs that the rule governs. Ask the author to name the paths (`src/handlers/**`, `**/*.ts`). These are **author-named globs**, never inferred from the framework (INV-6: the surface is workload-neutral).
- `phase-affinity`: the phases where it applies (`ideate | plan | delegate | review | synthesize`). Absent means all phases.
- `workflow-affinity`: the workflow types (`feature | debug | refactor | discovery | oneshot`). Absent means all.

### 3. Weight: `severity`, `integrity-class`, and the catalog

- `cost-of-load` is `always-load`, `reference-only`, or `archivable`. Ask when the rule should be loaded.
- `severity.default`: `blocking` or `advisory`.
- `severity.by-workflow` (optional): a lower severity for cheap workflows (for example `oneshot: advisory`).
- `integrity-class` (enum `substrate | sdlc | authoring | user`): the override authority of the entry, not its namespace. For a rule of the consumer project, this is `user`. `substrate` and `sdlc` are the classes of Exarchos itself.
- **The catalog and its id namespace.** The choice is *Exarchos substrate or project rule*:
  - **A user catalog, with `U-N` ids, holds the rules of your project.** It is the default for everyone who consumes Exarchos. Register it as `{ path: <file>, tier: user }`.
  - **The dev catalog, with `INV-N` ids, is the reserved substrate catalog of Exarchos.** Use it **only inside the Exarchos repository**. An `INV-N` id in a consumer catalog collides with the ids that Exarchos ships, and doctor reports an `INV-*` id in a user catalog.

### 4. Enforce: `mode: audit` by default, `mode: check` as an opt-in

**Use `mode: audit` by default.** Draft the `audit-prompt` from the elicited rule: a question that the reviewer answers against the diff. Audit mode is judgment, and it is always portable:

```yaml
enforcement:
  mode: audit
  audit-prompt: >-
    Does this diff let a request handler return before emitting an audit event?
    Cite the offending file + line.
```

Offer `mode: check` only as an **advanced opt-in** when the rule is mechanically checkable. Propose a declarative combinator tree over grep, structural or heuristic leaves, and show it for confirmation. Validate the registered catalog with doctor after writing the approved entry. See `@references/check-mode.md` for the vocabulary and the opt-in flow. The enforcement DSL is strict and declarative: there is no `script`, `exec` or `code` field (INV-4), so you cannot write an executable check even if asked.

### 5. Number: the next free id

Read the target catalog and take the next free id in its namespace: one more than the highest `U-N` in a user catalog, or the highest `INV-N` in the dev catalog. Never reuse an id, also not the id of a removed entry.

### 6. Commit: draft, confirm, write, verify

This step is a **gate, not a formality**. Always:

1. Draft the full entry, with its id, and show it to the author as the YAML that you will add, with the catalog path.
2. Ask explicitly: "Add this entry to `<catalog>`?" Do not write before the author confirms.
3. After the confirmation, append the entry to the `invariants:` list of the front matter. Keep the indentation and the field order of the existing entries.
4. If the catalog is new, create it from the starter below, and register it in `.exarchos.yml` under `invariants.catalogs`.
5. Run `{{EXARCHOS_CLI}} doctor`. If `invariants-catalog` is a Warning, fix the cause that it names and run doctor again.
6. Commit the catalog (and `.exarchos.yml`) with git.

**Starter for a new user catalog** (for example `.exarchos/invariants.md`):

```markdown
---
title: Project Invariants
description: >
  Architectural invariants of this project.
schema-version: 3
invariants: []
---

# Project Invariants
```

```yaml
invariants:
  catalogs:
    - { path: .exarchos/invariants.md, tier: user }
```

Never overwrite an existing catalog with the starter.

### 7. Amend: correct an entry that is already committed

Steps 1 to 6 author a NEW entry. To correct an existing entry, edit that entry in place, found by its id:

- **The id does not change.** Every `references:` pointer and every audit record that names the old id goes stale if it changes. A rename is not an amendment.
- **Change only the fields that the author named.** Keep every other field as it is. Do not restate the entry from memory, and do not drop a `references` list or an affinity that the author did not mention. A changed field is replaced whole (a new `enforcement` replaces the whole block).
- **Never add a second entry with the same id.** The loader refuses a catalog with a duplicate id.

The gate is the same as step 6: show the before and after of the entry, get explicit confirmation, write it, run `{{EXARCHOS_CLI}} doctor`, and commit.

If no entry carries the id, list the ids of the catalog and ask the author which one to amend, or author a new entry. If the catalog reads no entries at all, check that you named the right catalog before you conclude that the entry is missing.

## Worked example

For one `U-*` entry authored through all 6 steps, see `@references/worked-example.md`.

## Anti-Patterns

| Do not | Do instead |
|--------|------------|
| Add a second entry to "update" one | Edit the existing entry by its id |
| Re-author a whole entry to change one field | Change only the named fields, and keep the rest |
| Rename the `id` of an entry | The id is the primary key of the catalog |
| Declare an entry valid yourself | Run `{{EXARCHOS_CLI}} doctor`, and fix each warning |
| Use `mode: check` by default | Use `mode: audit`. `check` is an opt-in (`@references/check-mode.md`) |
| Write before the author confirms | Show the entry, and ask explicitly |
| Author an `INV-N` id in a consumer repo | Use a user catalog with `U-N` ids |
| Infer globs from the framework | Ask the author to name the globs (INV-6) |
| Skip doctor after the write | Validate the resolved catalog every time |
