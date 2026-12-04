# The ask step and the design query in Remit

Date: 2026-12-03. Status: a design for the maintainer to approve. The maintainer approved the first draft
and asked for two things: a design that Remit can answer questions about, and defaults that remove work for
the person. Nothing under `src/`, `content/` or `tests/` changed. An agent on `claude-fable-5-2` wrote this.
The product facts are from `origin/main` at `45bf39630`. After approval, the plan skill adds the typed task
block and the file goes to `docs/specs/`.

## Design & Rationale

### Problem Statement

- **A design leaves points open, and the agent fills them in silence.** On the held-out benchmark a plain
  build gets 25.4% of those points wrong. An agent that asks first gets 2.8% wrong.
- **The ask works on this repository.** On 10 merged changes the questions of the agent reach 27 of 33
  decisions that the change recorded. For 13 of those 27 the agent planned to build another thing.
- **A design record is too large to read for one fact.** The two local records with a typed plan are 160 KB
  and 266 KB. The part that one task needs is about 10 KB, 5% of the file. One requirement is about 1.6 KB.
- **A design record is often not on disk.** `docs/specs` is a mount, and a worktree does not have it. Remit
  keeps the text of each prepared design in its bundle store.

### Chosen Approach

1. **Ask before the approval.** The agent lists the open points, each with a default. The person replies one
   time. The answers go into the design record as typed decisions, under the approval that exists today.
2. **Bind each decision to its tasks.** Prepare puts it in the task context of the capsule. A worker gets it
   with no call.
3. **Index the design at prepare, and answer questions about it.** One read-only verb, `remit design`,
   returns the part that a caller names: a task, a requirement, a decision, a file or a term.

No workflow verb is added. The capsule format does not change. A normal run still has two workflow calls.

```mermaid
flowchart LR
  P[Person] -- one reply --> A[Agent in the harness<br/>plan skill]
  A -- design record with decisions --> D[(Design file)]
  P -- approves the digest --> D
  D -- prepare --> R[Remit, no model]
  R -- capsule: tasks hold their decisions --> W[Workers]
  R -- index of units --> X[(Design index)]
  A -. remit design: one unit, not the file .-> X
  W -- claims with rationale, settle --> R
```

### What "query the design semantically" means here

- **A unit has a kind and relations.** The kinds are requirement, task, decision and section. A task
  implements requirements, a decision applies to tasks, a task touches files, and a decision can replace an
  earlier one.
- **A query names a unit or a relation.** "What applies to this file" is a question about relations. The
  answer is correct by construction, because prepare read the typed plan.
- **A term query is a text search.** It uses the full-text index of SQLite. The driver of the repository,
  `better-sqlite3`, has it.
- **No embedding and no model.** Remit makes no model call. The agent brings the meaning: it picks the id,
  the path or the term.

### Is the query more efficient than a file read?

| Measure | File read | `remit design` | Source |
|---|---|---|---|
| Bytes that the agent reads for one task | 160 000 to 266 000 | about 10 000 | Two local design records with a typed plan |
| Bytes for one requirement | The same file | about 1 600 | The same two records |
| Time for the call | under 0.01 s | about 0.1 s for process start | The installed 2.12.1 binary. The build of `main` is not measured |
| Works when `docs/specs` is not mounted | No | Yes | The text is in the bundle store |

- **The query costs about 0.1 s more and returns about 20 times fewer bytes.** For an agent the bytes are
  the cost.
- **The measure is small:** two records. DR-6 makes the comparison a test that must pass before the verb
  ships.
- **Where the file wins, the verb says so.** When the answer is most of a small record, the response gives
  the path and the digest and no text.

### Defaults that remove work for the person

| The person does | The person never does |
|---|---|
| Reads up to 12 questions in one message, each with a default | Edits JSON, or gives a question an id |
| Replies one time in plain words, such as "ok, but 3: keep hand-edited entries" | Answers one question for each turn |
| Says "approve" alone to take each default and approve the design in the same turn | Approves the answers and then the design in two steps |
| Says what is wrong when a chosen point is wrong | Reviews a second list of questions after the build |
| Nothing, when the design leaves no point open | Confirms that there were no questions |

- The agent writes the decisions, links each one to its tasks, and computes the digest.
- Prepare reports the counts and does not refuse a plan with no decisions.
- A point with no answer is `delegated`. The agent states what it chose in its claim, and the receipt lists it.
- Before it asks, the agent loads the earlier decisions for the files of the change. It does not ask again
  about a point that a live decision settles.

### DR-1: The plan skill asks before the approval

After the critique and before the digest, the agent lists at most 12 points that the design does not decide
and that change what it builds. Each question stands alone, names the part, states the options and states
the default. The oneshot skill has the same step in a shorter form.

**Acceptance criteria:**
- Given a design with open points
  When the plan skill reaches the approval
  Then the person sees one message with each question and its default before the digest
- Given the reply "approve"
  When the agent records it
  Then each point is `approved`, and the agent hands off the digest of the file with those decisions
- Given a design with no open point
  When the skill reaches the approval
  Then it asks nothing and says so in one line

### DR-2: The typed plan holds the decisions

The `remit-plan-v1` block gets an optional list `decisions`. An entry has `id`, `question`, `default`,
`status` (`approved`, `answered` or `delegated`), `answer` for `answered`, `appliesTo` (requirements or
tasks), `round` (1 before the build, 2 after it) and an optional `supersedes` (ids of earlier decisions).

**Acceptance criteria:**
- Given a plan with no `decisions` list
  When prepare validates it
  Then the plan passes as today
- Given a decision with no status, an `answered` one with no answer, or an `appliesTo` that names no unit
  When prepare validates the plan
  Then it refuses with `PLAN_UNSOUND` and names the decision
- Given an edit of a decision after the approval
  When prepare compares the digest
  Then it refuses with `DESIGN_APPROVAL_MISMATCH`, as for each other edit

### DR-3: Prepare binds each decision to its tasks

`bindTaskKnowledge` adds each `approved` and `answered` decision to `boundKnowledge.decisions` of each task
that `appliesTo` reaches. A `delegated` point goes to `delegatedChoices`. The receipt of prepare gives the
three counts. A task takes 16 bound decisions at most. The receipt names each decision that did not fit, and
no decision is dropped in silence.

**Acceptance criteria:**
- Given a decision that applies to a requirement
  When prepare compiles the capsule
  Then each task that implements the requirement holds the decision, with its digest
- Given a plan with decisions
  When prepare returns
  Then the receipt holds the counts, and the capsule format version is still `1`

### DR-4: Prepare builds the design index

In the commit that pins a capsule, prepare writes the units of the design to an index in the local store:
each requirement with its text, each task, each decision, and each headed section of the prose. Each unit
holds its workflow, its design version, its relations and the files that it reaches. The index is a read
model. A rebuild from the ledger and the bundle store gives the same rows.

**Acceptance criteria:**
- Given a prepared workflow
  When the index is deleted and rebuilt
  Then each unit is the same as before
- Given a new design version of a workflow
  When prepare pins it
  Then a query with no version returns units of the new version only

### DR-5: `remit design` answers a question about the design

One read-only action with the top-level name `design`. It appends no event, and it has a response budget.

| Call | Returns |
|---|---|
| `remit design -f <feature> --task T-04` | The task, the text of each requirement that it implements, and its decisions |
| `remit design -f <feature> --id DR-3` | One unit, by its id. A decision id works the same way |
| `remit design --file src/verbs/prepare/handler.ts` | Over each local workflow: the live decisions and the requirements whose tasks reach the file |
| `remit design -q "operator grant"` | Units that match the term, best first: id, kind, title, size and the first line |
| `remit design -f <feature> --outline` | The id, the title and the size of each unit |

- A decision that a later one names in `supersedes` is not live. `--file` and `-q` leave it out, and `--id`
  returns it with the id of the one that replaced it.
- A response over the budget returns the heads of the units and a continuation, as other reads do.

**Acceptance criteria:**
- Given a task id
  When the caller asks with `--task`
  Then the response holds that task, its requirement texts and its decisions, and no other task
- Given a file that tasks of two workflows reach
  When the caller asks with `--file` and no feature
  Then the response holds the live decisions of the two workflows, newest first
- Given a worktree with no `docs/specs` mount
  When the caller asks for a requirement
  Then the response holds its text from the bundle store

### DR-6: The query must beat the file read, by a test

A benchmark runs the five calls of DR-5 on the design records of the dogfood store.

**Acceptance criteria:**
- Given a design record of 20 KB or more
  When `--task` or `--id` returns
  Then the response is at most 15% of the bytes of the record at the median
- Given the same calls
  When the benchmark measures them
  Then the median time is at most 0.3 s on the CI agent
- Given an answer that is more than half of the record, or a record under 4 KB
  When the verb responds
  Then it returns the path and the digest of the record, and says that the file read is cheaper

### DR-7: The skills use the query

- The delegate skill builds each worker packet from `remit design --task`. A worker makes no call.
- The plan skill calls `remit design --file` one time for the files of the change, before it asks.
- **This needs one dated change of the decision of 2026-11-05.** It says that an authoring skill holds no
  Remit call. The new text: an authoring skill holds no call that changes state, and it can read.

**Acceptance criteria:**
- Given a live decision for a file of the change
  When the plan skill lists its questions
  Then it states that decision as settled and does not ask about the point

### DR-8: A chosen point, and a correction after the build

A worker states each delegated point that it chose as a `rationale` entry of its claim. The final report of
the agent lists them. The person corrects in plain words. The agent then writes a decision of round 2 into
the design record, takes the new approval, and runs the compile path that exists: a new capsule version, the
repair, and settle.

**Acceptance criteria:**
- Given a delegated point
  When settle returns
  Then the receipt holds the choice of the agent for it
- Given a correction by the person
  When the agent records it
  Then the design record holds a decision of round 2, and the next prepare pins a new capsule version

### Technical Design

| Part | Where | Change |
|---|---|---|
| Ask text and form | `content/design/skills/plan/SKILL.md`, its spec template, `content/delivery/skills/oneshot/SKILL.md` | New step |
| Plan schema | `src/workflow/design-record/schema.ts`, `validate.ts`, `plan-checks.ts` | Optional `decisions` list and its checks |
| Binding | `src/verbs/prepare/bind-knowledge.ts`, `src/verbs/prepare/schemas.ts` | Decisions into task contexts, counts into the receipt |
| Index | A new projection beside `src/projections/views/lifecycle/`, written in the commit of prepare | Unit rows and a full-text table |
| Verb | `src/registry/actions/view/lifecycle.ts` and its handler | The action `design`, declared one time, as `find` is |
| Skills | `content/delivery/skills/delegate/SKILL.md`, the plan skill | Packets from the query. Earlier decisions before the ask |
| Knowledge | `.remit/knowledge/semantic-plane.context.yaml` | The dated change of DR-7 |

- The plan schema is strict. A Remit that does not know `decisions` refuses a plan that holds it. A plan with
  no list stays valid in each version.
- The index needs the text of the design record in the bundle. Today a bundle can leave it out. Prepare must
  keep it for each typed plan.
- `find` stays as it is. It finds capsules by envelope fields and does not search design text.
- The call-shape census under `tools/audit/core/call-shape/` holds the rule that an authoring skill makes
  no Remit call. DR-7 changes that rule for a read, so the census must count workflow calls only.

### Integration Points

- **Approval.** The digest that the person approves covers the decisions. No new approval field.
- **Capsule.** `boundKnowledge.decisions` and `delegatedChoices` exist. No authority category is added.
- **Settle.** No change. Claims carry `rationale`, and the signed receipt holds the design digest.
- **Deviation loop.** A correction after the build is a design revision, with the third call that the plane
  permits.

### The design against the invariants

| Rule | How the design meets it |
|---|---|
| Two public workflow verbs (INV-5d) | `design` is a read, like `inspect`, `find` and `capsule` |
| The CLI is queryable and explicit in JSON (INV-5c) | One read verb with selectors and one envelope |
| The event log is the source of truth (INV-1) | The index is a fold of the ledger and the bundle store |
| The capsule pins authority and scope (INV-11) | Decisions narrow what a task can choose |
| Each action has a response budget (INV-17) | Heads and a continuation over the budget |
| Schemas are declared one time (INV-2, INV-5a) | The action is a registry declaration. The block is part of the plan schema |
| The runtime assumes no workload (INV-6) | The ask text is skill content |
| Workers make no call during execution | Packets hold the slice of each task |

### Alternatives considered

- **A separate decisions file beside the design.** It needs a second approval and a second path to bind.
- **Embedding search.** It needs a model, and Remit has none. The typed relations answer the questions that
  the stages show: what applies to a task, and what applies to a file.
- **A wider `find`.** `find` returns capsules and excludes design text by its contract. A second meaning
  under one verb is harder to learn than a second verb.
- **A second round of questions after the build.** The author sees 24 questions for each run in the
  protocol. No stage measures the second round alone, so the default is silence and a correction in words.
- **A test for each answer, and decisions merged into the prose.** No measured gain in X1, X6, X9 and Y1.

### What the evidence does not cover

- **No person answered a question in a stage.** The load of 10 to 12 questions for each change is not
  measured. `Y2/sheet.md` holds 94 questions that match no recorded decision.
- **No real change was built with answers.** The benchmark shows the gain for small projects.
- **The earlier decisions before the ask are not shown to cut the questions.** In X4 the count stayed at 12.
  They are there so that the agent does not contradict a decision.
- **The one-reply form and the approval in one word are new.** X2 shows that approval halves the written
  answers. It does not show that the fault rate stays.
- **The index of the knowledge files is not in this design.** The plane file is 355 KB, and it is the largest
  read of this repository. It needs a typed shape first.

## Decomposition

The plan skill adds the `remit-plan-v1` block here after the approval. The order of the slices:

| Slice | Requirements | Ships alone |
|---|---|---|
| A. The ask in the skills | DR-1 | Yes. The answers are in the design file that the builder reads |
| B. The typed decisions and the binding | DR-2, DR-3 | Yes, after A |
| C. The index and `remit design` | DR-4, DR-5, DR-6 | Yes. It serves each design, with or without decisions |
| D. The skills use the query | DR-7, DR-8 | After B and C |

Slice C does not wait for A or B. It gives the largest saving for the agent, and it rests on no result of
the experiments.
