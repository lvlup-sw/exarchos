# Unified design record

Save the completed file to `docs/specs/YYYY-MM-DD-<feature>.md`. Choose a design depth before writing. The task block has the same shape at every depth.

| Depth | Design sections |
| --- | --- |
| `thin` | Problem Statement and numbered requirements with acceptance criteria. |
| `standard` (default) | Add the chosen approach, technical design, integration points and relevant alternatives. |
| `deep` | Add Exploration with two or three approaches and a research note citation. Cite the note by path and by a `correlationId` recorded in both files. |

Copy the Markdown inside the outer fence. The example shows deep depth. Omit Exploration at standard depth and keep only the problem and requirements at thin depth. Keep the Decisions section at every depth. Replace the example headings, acceptance criteria and requirements with the design's own terms. Replace `__TASK_OBJECTS__` with comma-separated JSON objects using [the task template](./task-template.md).

````markdown
# [Feature Name]

## Design & Rationale

### Problem Statement

The importer needs to validate required fields and reject duplicate identifiers.

### Chosen Approach

Validate records before the importer persists them.

### DR-1: Validate required fields

**Acceptance criteria:**
- Given a record missing a required field
  When the importer validates it
  Then it reports the missing field

### DR-2: Reject duplicate identifiers

**Acceptance criteria:**
- Given two records with the same identifier
  When the importer processes the second record
  Then it reports the duplicate without persisting it

### Technical Design

Use one validator at the import boundary and retain accepted identifiers for the duration of each import.

### Integration Points

The importer calls the validator before writing records.

### Exploration

Research note: `docs/research/import-validation.md`, correlationId `import-validation-research`.
Streaming validation bounds record buffering. Buffered validation can report all errors together but retains the full import.

### Alternatives considered

Buffered validation was excluded because the importer accepts inputs larger than available memory.

## Decomposition

```remit-plan-v1
{
  "version": 1,
  "requirements": ["DR-1", "DR-2"],
  "tasks": [
    __TASK_OBJECTS__
  ]
}
```

## Decisions

| ID | Question | Default | Status | Answer | Applies to |
| --- | --- | --- | --- | --- | --- |
| D-1 | Required-field check: report only the first missing field of a record, or each missing field? | Report only the first missing field. | approved | | DR-1 |
| D-2 | Duplicate check: compare identifiers with case, or without case? | Compare with case. | answered | Compare without case. | DR-2 |
| D-3 | Duplicate check: which structure holds the accepted identifiers during one import? | A hash set. | delegated | | T-02 |
````

Keep exactly one top-level `remit-plan-v1` fence in the actual document. Use valid JSON without comments or trailing commas. List the exact `DR-N` headings from Design & Rationale in `requirements`. The plan block defines the task membership and dependencies. Use surrounding prose for context and deferred scope.

## The Decisions section

The Decisions section holds the answers to the open points of the design. Write it in plain Markdown after the plan block, and never in the plan block. The plan block has no key for decisions, and prepare refuses an unknown key.

| Column | Value |
| --- | --- |
| ID | `D-1`, `D-2` and so on, in the order of the questions. |
| Question | The question as the user saw it. It names the part of the product and states the options. |
| Default | The decision that the implementer builds when the user gives no answer. |
| Status | `approved` (the default is the decision), `answered` (the user wrote another decision) or `delegated` (the implementer decides and states the choice at settle). |
| Answer | The decision of the user. Leave it empty unless the status is `answered`. |
| Applies to | The `DR-N` requirements or the task ids that the point changes. |

A design with no open point keeps the heading and one line under it, for example "The design decides each point that changes the build."

## The workflow block

A plan for a workflow other than `feature` also holds a `workflow` object beside `requirements`. Prepare reads it when it starts the workflow. It selects the track and the synthesis policy, and it supplies the facts of the phases before the first stage. A feature plan omits the block.

| Workflow | `workflow` block |
| --- | --- |
| `feature` | Omit it. |
| `oneshot` | `{ "synthesisPolicy": "never" }` for a direct commit, or `"always"` for a PR. |
| `debug`, hotfix track | `{ "track": "hotfix", "symptom": "<the observed symptom>", "synthesisPolicy": "never" }`, or `"always"` for a PR. |
| `debug`, thorough track | `{ "track": "thorough", "symptom": "<the observed symptom>", "rcaPath": "docs/rca/<file>.md", "fixDesignPath": "<path of the fix design>" }` |
| `refactor` | `{ "track": "polish", "scopeAssessment": "<the scope found in explore>" }`, or `"track": "overhaul"`. |
| `discovery` | Omit it. |

```json
{
  "version": 1,
  "workflow": { "track": "polish", "scopeAssessment": "One module, three files, no public API change." },
  "requirements": ["DR-1"],
  "tasks": [ __TASK_OBJECTS__ ]
}
```

Use only the keys of the table. Prepare refuses a track that the workflow does not route on, the synthesis policy `on-request`, and a thorough debug plan with no `rcaPath` or `fixDesignPath`.
