# Unified design record

Save the completed file to `docs/specs/YYYY-MM-DD-<feature>.md`. Choose a design depth before writing. The task block has the same shape at every depth.

| Depth | Design sections |
| --- | --- |
| `thin` | Problem Statement and numbered requirements with acceptance criteria. |
| `standard` (default) | Add the chosen approach, technical design, integration points and relevant alternatives. |
| `deep` | Add Exploration with two or three approaches and a research note citation. Cite the note by path and by a `correlationId` recorded in both files. |

Copy the Markdown inside the outer fence. The example shows deep depth. Omit Exploration at standard depth and keep only the problem and requirements at thin depth. Keep the `decisions` list at every depth. Replace the example headings, acceptance criteria and requirements with the design's own terms. Replace `__TASK_OBJECTS__` with comma-separated JSON objects using [the task template](./task-template.md).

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
  ],
  "decisions": [
    { "id": "D-1", "question": "Required-field check: report only the first missing field of a record, or each missing field?", "default": "Report only the first missing field.", "status": "approved", "appliesTo": ["DR-1"], "round": 1 },
    { "id": "D-2", "question": "Duplicate check: compare identifiers with case, or without case?", "default": "Compare with case.", "status": "answered", "answer": "Compare without case.", "appliesTo": ["DR-2"], "round": 1 },
    { "id": "D-3", "question": "Duplicate check: which structure holds the accepted identifiers during one import?", "default": "A hash set.", "status": "delegated", "appliesTo": ["T-02"], "round": 1 }
  ]
}
```
````

Keep exactly one top-level `remit-plan-v1` fence in the actual document. Use valid JSON without comments or trailing commas. List the exact `DR-N` headings from Design & Rationale in `requirements`. The plan block defines the task membership and dependencies. Use surrounding prose for context and deferred scope.

## The decisions list

The `decisions` list of the plan block holds the answers to the open points of the design. It is the only record of these answers. Do not write them again in a Markdown section. The approval digest covers the list, so an edit after the approval makes prepare refuse with `DESIGN_APPROVAL_MISMATCH`.

| Key | Value |
| --- | --- |
| `id` | `D-1`, `D-2` and so on, in the order of the questions. It differs from each requirement and task id. |
| `question` | The question as the user saw it. It names the part of the product and states the options. |
| `default` | The decision that the implementer builds when the user gives no answer. |
| `status` | `approved` (the default is the decision), `answered` (the user wrote another decision) or `delegated` (the implementer decides and states the choice at settle). |
| `answer` | The decision of the user. Write it only when the status is `answered`. |
| `appliesTo` | The `DR-N` requirements or the task ids that the point changes. |
| `round` | `1` for a point that the user answers before the build. `2` is for a point that comes after the build. |
| `supersedes` | Optional. Each decision of an earlier workflow that this decision replaces, as `<feature>#<id>` or `<feature>#<id>@<version>`. |
| `check` | Optional. A check of a decision that states a rule over inputs. See [the check of a decision](#the-check-of-a-decision). |

Each text holds at most 4,096 UTF-8 bytes. Prepare refuses with `PLAN_UNSOUND` and names the entry when a decision has no status, an `answered` decision has no answer, or an `appliesTo` value names no requirement or task of the plan.

Prepare binds the decisions into the capsule. Each `approved` and `answered` decision is a bound decision of each task that it reaches: the tasks that it names, and the tasks that implement the requirements that it names. Each `delegated` point is a delegated choice of those tasks. A task holds at most 16 bound decisions, and the receipt of prepare names each decision that did not fit.

A design with no open point has an empty list, `"decisions": []`. A plan with no `decisions` key is a plan from before the ask, and it prepares as before.

## The check of a decision

A decision that states a rule over inputs can carry a `check`. It is off by default. The approval digest covers the check, so the implementer cannot change an expected value.

| Kind | Keys |
| --- | --- |
| `testgen` | `domain`: an `input` domain and an `expected` domain, in the domain types of testgen. `cases`: the table, each row an `input` and its `expected` value. |
| `test` | `path`: the relative path of a test file that the build adds. |

```json
{ "id": "D-4", "question": "Badge: which text for a count over 99?", "default": "0 gives 0, 99 gives 99, 100 gives 99+, 1000 gives 99+.", "status": "approved", "appliesTo": ["DR-1"], "round": 1,
  "check": { "kind": "testgen",
    "domain": { "input": { "kind": "integer", "min": "0", "max": "1000" }, "expected": { "kind": "string", "alphabet": "0123456789+", "minLength": 1, "maxLength": 4 } },
    "cases": [ { "input": "0", "expected": "0" }, { "input": "99", "expected": "99" }, { "input": "100", "expected": "99+" }, { "input": "1000", "expected": "99+" } ] } }
```

A `testgen` table holds 2 to 256 rows. Prepare refuses with `PLAN_UNSOUND` and names the decision when a domain breaks a rule of testgen, a value is outside its domain, or two rows have the same input. A decision that fixes one value has no domain. It gets no check, or a `test` check. The `propertyRef` of the testgen request is the reference of the decision. The request holds the table only, with no `generation`, because a generated row has no approved expected value.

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

## Earlier units

A unit of an earlier workflow that this change replaces gets a `supersedes` reference, as `<feature>#<id>` or `<feature>#<id>@<version>`. The plan skill finds these units in the current design read of the files of the change, and it proposes each reference before the approval.

| Where | Form |
| --- | --- |
| A requirement | Write the entry of `requirements` as an object: `{ "id": "DR-2", "supersedes": ["billing#DR-4"] }`. A plain id keeps its meaning. |
| A task | Add `"supersedes": ["billing#T-03"]` to the task object. |
| A decision | Add `"supersedes": ["billing#D-2"]` to the decision entry. |

The approval digest covers each reference. Prepare marks each unit that a reference names as superseded, so a later current read does not return it.
