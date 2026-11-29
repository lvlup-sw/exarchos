# Worked example — authoring one `U-*` entry end-to-end

This walks the 6-step interview for one consumer-authored invariant in a user
catalog, from a rule in the head of the author to a verified catalog entry. The
agent writes the entry into the catalog file, and `exarchos doctor` validates
it.

## The rule

> "Every HTTP request handler must emit an audit event before it returns a
> response — we got burned by a handler that silently returned without
> recording the request."

## Step 1 — Elicit → `summary`

The agent distills the rule and probes the failure it prevents:

> Agent: "What goes wrong if a handler returns without emitting the event?"
> Author: "We lose the audit trail for that request — it's invisible to
> compliance."

Distilled `summary`:

> Every request handler emits an audit event before returning a response.

## Step 2 — Locate

The agent asks the author to name the paths and the phase where the rule bites.

- `dimension`: `audit-completeness`
- `applies-to`: `src/handlers/**` (the author named this glob — not inferred)
- `phase-affinity`: `[review]` (it is a code-shape rule, audited at review)
- `workflow-affinity`: omitted ⇒ all workflow types

## Step 3 — Weight

- `axis` is `substrate` because the rule governs runtime behavior.
- `cost-of-load` is `always-load` and `references` points to the handlers.
- `severity.default`: `blocking` (a missing audit event is a compliance gap)
- `severity.by-workflow`: `{ oneshot: advisory }` (downgrade for cheap throwaway work)
- `integrity-class`: `user` (the entry's override authority — consumer-authored)
- author into the **user catalog** (`U-N` ids), registered as
  `{ path: .exarchos/invariants.md, tier: user }`. The dev catalog (`INV-N`) is
  the reserved substrate catalog of Exarchos, used only inside the Exarchos
  repository.

## Step 4 — Enforce (DEFAULT `mode: audit`)

The author has no mechanical signal in mind, so the agent stays on the default
`mode: audit` and drafts the prompt from the elicited rule:

```yaml
enforcement:
  mode: audit
  audit-prompt: >-
    Does this diff let a request handler in src/handlers/** return a response
    before emitting an audit event? Cite the offending file + line.
```

(If the author later wants a mechanical grep check, the agent switches to
`mode: check` (see `check-mode.md`) and shows the combinator tree for confirmation. Doctor validates the registered catalog after the approved entry is written.)

## Step 5 — Number

The agent reads the catalog. It already has `U-1` and `U-2`, so the next free
id is `U-3`.

## Step 6 — Commit (draft → confirm → write → verify)

### 6a. Draft

The agent drafts the entry with its id:

```yaml
  - id: U-3
    dimension: audit-completeness
    axis: substrate
    cost-of-load: always-load
    references: [src/handlers/]
    integrity-class: user
    phase-affinity: [ review ]
    applies-to:
      - src/handlers/**
    severity:
      default: blocking
      by-workflow:
        oneshot: advisory
    enforcement:
      mode: audit
      audit-prompt: >-
        Does this diff let a request handler in src/handlers/** return a response
        before emitting an audit event? Cite the offending file + line.
    summary: >-
      Every request handler emits an audit event before returning a response.
```

### 6b. Show + confirm

The agent shows the entry and asks explicitly:

> "This adds `U-3` (audit-completeness, blocking, audit mode) to
> `.exarchos/invariants.md`. Add it?"

It does **not** write until the author confirms.

### 6c. Write (only after confirmation)

The agent appends the entry to the `invariants:` list of the front matter. The
catalog is already registered in `.exarchos.yml`, so the registration does not
change.

### 6d. Verify

```bash
exarchos doctor
```

The `invariants-catalog` check parses and merges the catalog, and reports Pass:
no malformed entry and no reserved-namespace id. The agent commits the catalog
with git. The next `exarchos prepare` binds `U-3` into the capsule, and the
critic review audits each diff under `src/handlers/**` against it.
