# Design units in Remit: the ask, the record and the read

Date: 2026-12-03. Status: a design for the maintainer to approve. It replaces the two earlier drafts of this
file. Nothing under `src/`, `content/` or `tests/` changed. An agent on `claude-fable-5-2` wrote it. The
facts about Remit are from `origin/main` at `45bf39630`. The facts about Strategos are from a local clone,
read by an agent on Opus. After approval, the plan skill adds the typed task block and the file goes to
`docs/specs/`.

## Design & Rationale

### Problem Statement

Remit verifies a design, and it can also be the place where the design lives. For that, one thing must
hold: **the tool gives a better build, and it records what the build did, with no added work.**

- **A design leaves points open, and the agent fills them in silence.** A plain build gets 25.4% of those
  points wrong on the held-out benchmark. An agent that asks first gets 2.8% wrong. A builder that gets the
  decisions as text gets 1.7% wrong.
- **The ask works on this repository.** On 10 merged changes the questions reach 27 of 33 recorded
  decisions. For 13 of those 27 the agent planned to build another thing.
- **The result of a build is in the ledger, and no reader can ask for it by requirement.** Settle holds each
  claim, each verdict and each choice of the agent. Nothing joins them to the requirement that they are about.
- **A design record is too large to read for one fact.** Two local records are 160 KB and 266 KB. One task
  needs about 10 KB of that. A worktree often has no copy of the file.

### Chosen Approach

**One object is the centre: the design unit.** A unit is a requirement, a task, a decision or a section of
the design. It holds four things.

| Part of a unit | Written by | When | Added work |
|---|---|---|---|
| Intent: the text that the person approved | The plan | Before the approval | None. It exists today |
| Decisions: the answers to its open points | The ask | Before the approval | One reply of the person |
| State: approved, settled, unresolved, revised, superseded | Remit | Inside prepare and settle | None |
| Result: the verdict, the evidence, the choices of the agent | Remit, from the claims that settle gets | Inside settle | None |

- **The better build comes from the first two parts.** They are the parts with a measured gain.
- **The record comes from the last two parts.** They are a fold of ledger rows that exist today.
- **One read verb returns units.** A caller gets a unit, the units for a task or a file, or the live units
  of a path.

No workflow verb is added. The capsule format does not change. A normal run still has two workflow calls.

```mermaid
flowchart LR
  P[Person] -- one reply --> A[Agent in the harness<br/>plan skill]
  A -- design record with decisions --> D[(Design file)]
  P -- approves the digest --> D
  D -- prepare --> R[Remit, no model]
  R -- units: intent, decisions, state approved --> U[(Design units)]
  R -- capsule: each task holds its slice --> W[Workers]
  W -- claims, evidence, choices: settle --> R
  R -- state and result of each unit --> U
  A -. remit design: units, not files .-> U
```

### The unit

- **Reference.** `<feature>#<id>@<design version>`, such as `ask-step#DR-3@2`. A reference with no version
  means the newest one.
- **Relations.** A task implements requirements. A decision applies to requirements or tasks. A task touches
  files. A unit can supersede a unit of an earlier workflow.
- **Title.** The heading of a requirement, the title of a task, the question of a decision. No one writes a
  summary.
- **State.** Only a row of the ledger changes it.

| State | Set when | By |
|---|---|---|
| `approved` | A pinned capsule holds the unit | prepare |
| `settled` | Settle accepts each task of the unit | settle |
| `unresolved` | Settle ends with a finding on a task of the unit | settle |
| `revised` | A later design version of the same workflow changes its text | prepare |
| `superseded` | A unit of a later workflow names it | prepare |

- **A live unit** is `approved`, `settled` or `unresolved`. The current design of a path is its live units.
- **The state says what Remit verified at settle.** It makes no claim about commits after that. A measure by
  Git revision is out of date almost each time, so this design has none.
- **Result of a task:** the status of its claim, its evidence, its verification results, the integration tip
  that the settlement observed, and each choice that the worker stated.
- **Result of a requirement:** the fold of the results of its tasks.
- **Result of a decision:** the batch that settled under it. For a delegated point, also what the agent chose.
  Remit does not check that the code obeys a decision. Only a test can do that.

### Where the unit is defined

- **The schemas go into Strategos Contracts.** Remit already takes the workflow definition and the invariant
  entry from `@lvlup-sw/strategos-contracts`. The unit, the relation, the state and the result get the same
  path: TypeSpec, then JSON Schema, then Zod.
- **The ontology library of Strategos gives the vocabulary and not the runtime.** Its model has object types,
  typed links, links with properties, and a lifecycle with transitions that an action or an event triggers.
  The unit uses those terms. The library runs on .NET with Postgres or memory, and its semantic search needs
  an embedding service. Remit keeps SQLite and makes no model call.
- **Basileus can load the same records** into the ontology runtime, for graph queries on a host.
- **This is the first built leg of the knowledge binder of the plane (#1745).** It reads rows that exist and
  adds no claim event. The open question `dkg-taxonomy` asks if a second vocabulary is needed. For design
  units the answer is no.

### DR-1: The plan skill asks before the approval

After the critique and before the digest, the agent lists at most 12 points that the design does not decide
and that change what it builds. Each question stands alone, names the part, states the options and states
the default. The person replies one time in plain words. The word "approve" alone takes each default and
approves the design. The oneshot skill has the step in a shorter form.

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
`status` (`approved`, `answered` or `delegated`), `answer` for `answered`, `appliesTo`, `round` (1 before the
build, 2 after it) and an optional `supersedes`. A requirement and a task also get an optional `supersedes`.

**Acceptance criteria:**
- Given a plan with no `decisions` list
  When prepare validates it
  Then the plan passes as today
- Given a decision with no status, an `answered` one with no answer, or a reference that names no unit
  When prepare validates the plan
  Then it refuses with `PLAN_UNSOUND` and names the entry
- Given an edit of a decision after the approval
  When prepare compares the digest
  Then it refuses with `DESIGN_APPROVAL_MISMATCH`

### DR-3: Strategos Contracts defines the unit

The package gets four schemas: the unit, the relation, the state and the result. The names of their fields
follow the descriptors of the ontology library: kind, property, link, lifecycle state and transition.

**Acceptance criteria:**
- Given the new version of the package
  When Remit imports it
  Then the Zod types of the four schemas parse each unit that prepare and settle write
- Given a unit that Remit wrote
  When a .NET reader loads its JSON with the C# records of the package
  Then each field has the same value

### DR-4: Prepare writes the units and binds the decisions

In the commit that pins a capsule, prepare writes each unit of the design with its intent, its relations and
the state `approved`. It marks each unit that the plan supersedes or revises. It adds each `approved` and
`answered` decision to the bound decisions of each task that the decision reaches, and each `delegated`
point to the delegated choices of those tasks. The receipt gives the counts.

**Acceptance criteria:**
- Given a decision that applies to a requirement
  When prepare compiles the capsule
  Then each task that implements the requirement holds the decision, with its digest
- Given the unit store is deleted
  When it is rebuilt from the ledger and the bundle store
  Then each unit, with its state, is the same as before
- Given more than 16 decisions for one task
  When prepare returns
  Then the receipt names each decision that did not fit

### DR-5: Settle writes the state and the result

In the commit of a settlement, Remit folds the batch into the units: the state and the result of each task,
then of each requirement and each decision that they reach. A `rationale` entry of a claim can name a
decision of the plan. The agent sends nothing that it does not send today, but for that name.

**Acceptance criteria:**
- Given a batch where settle accepts each task of a requirement
  When settle returns
  Then the requirement is `settled`, and its result holds the evidence and the integration tip of the batch
- Given a claim with a rationale that names a delegated decision
  When settle returns
  Then the result of that decision holds the choice of the agent
- Given a rationale that names a decision that the plan does not hold
  When settle adjudicates
  Then the claim gets a finding, as for a rationale that names no delegated decision today

### DR-6: `remit design` returns units

One read-only action with the top-level name `design`. It appends no event.

| Read | Call | Returns |
|---|---|---|
| Unit | `remit design --id ask-step#DR-3` | One unit or more, each with its four parts |
| Context | `remit design -f <feature> --task T-04`, or `--files a.ts b.ts` | The units that the task or the files need: the task, its requirements, its decisions |
| Current | `remit design --current --path src/verbs/prepare/` | The live units of each workflow that reach the path, newest first |
| History | `remit design --history ask-step#DR-3` | Each version of the unit, and the row that changed its state, with the actor of a decision |
| Export | `remit design -f <feature> --export decisions` | Markdown from the units: the decisions of a workflow, or the whole record |
| Find | `remit design -q "operator grant"` | Units whose text matches, as heads: reference, kind, title, state, size |

- **Each call takes `--budget <tokens>`.** The response holds the units that fit, most relevant first, and
  names each unit that it left out.
- **Each call takes `--parts`.** A caller that needs the state only does not get the text.
- **Each response carries a digest.** A call with `--if-digest` and the same digest returns "unchanged".
- **Each unit in a response carries its reference and its digest.** An empty answer says that it is empty.
- **Find is a text search** with the full-text index of SQLite. It has no embedding.

**Acceptance criteria:**
- Given a task id
  When the caller asks for its context
  Then the response holds that task, its requirement texts and its decisions, and no other task
- Given a path that tasks of two workflows reach
  When the caller asks for the current units
  Then the response holds the live units of the two workflows and no superseded unit
- Given a worktree with no `docs/specs` mount
  When the caller asks for a requirement
  Then the response holds its text from the bundle store
- Given a budget that the units do not fit
  When the verb responds
  Then the response names each unit that it left out

### DR-7: The read must beat the file, by a test

A benchmark runs the reads of DR-6 on the design records of the dogfood store.

**Acceptance criteria:**
- Given a design record of 20 KB or more
  When the context of a task or one unit returns
  Then the response is at most 15% of the bytes of the record at the median
- Given the same calls
  When the benchmark measures them
  Then the median time is at most 0.3 s on the CI agent
- Given an answer that is more than half of the record, or a record under 4 KB
  When the verb responds
  Then it returns the path and the digest of the record, and says that the file read is cheaper
- Given a run with decisions and results
  When the benchmark counts the calls and the inputs
  Then prepare and settle are the only calls that write, and no input is new but the decision name of DR-5

### DR-8: The skills use the units

- The delegate skill builds each worker packet from the context of its task. A worker makes no call.
- The plan skill reads the current units for the files of the change, one time, before it asks. It states a
  live decision as settled, and it proposes `supersedes` for each unit that the change replaces.
- The skill for a pull request writes the Design Decisions section from the export.
- **This needs one dated change of the decision of 2026-11-05.** It says that an authoring skill holds no
  Remit call. The new text: an authoring skill holds no call that changes state, and it can read.

**Acceptance criteria:**
- Given a live decision for a file of the change
  When the plan skill lists its questions
  Then it states that decision as settled and does not ask about the point
- Given a settled workflow with decisions
  When the pull request skill writes the body
  Then the Design Decisions section holds each decision of the export

### DR-9: A correction after the build

The final report of the agent lists each delegated point with what it chose. The person corrects in plain
words. The agent writes a decision of round 2 into the design record, takes the new approval, and runs the
compile path that exists: a new capsule version, the repair, and settle. The earlier unit becomes `revised`.

**Acceptance criteria:**
- Given a correction by the person
  When the agent records it
  Then the design record holds a decision of round 2, and the next prepare pins a new capsule version
- Given the new capsule version
  When a caller asks for the history of the unit
  Then the response holds the two versions and the actor of the change

### Technical Design

| Part | Where | Change |
|---|---|---|
| Ask text and form | `content/design/skills/plan/SKILL.md`, its spec template, the oneshot skill | New step |
| Unit schemas | Strategos, `src/Strategos.Contracts/` | Four TypeSpec models, then a release of the package |
| Plan schema | `src/workflow/design-record/schema.ts`, `validate.ts`, `plan-checks.ts` | `decisions` and `supersedes`, with their checks |
| Binding | `src/verbs/prepare/bind-knowledge.ts`, `src/verbs/prepare/schemas.ts` | Decisions into task contexts, counts into the receipt |
| Unit store | A projection beside `src/projections/views/lifecycle/` | Unit rows, relation rows and a full-text table in the local store |
| Fold | The commit of prepare and the commit of settle | From `workflow.prepared`, `capsule.recompiled`, `design.revised`, `deviation.decided` and `execution.settled` |
| Claim | `src/registry/actions/orchestrate/settle.ts` | An optional decision name in a `rationale` entry, and one finding |
| Verb | `src/registry/actions/view/lifecycle.ts` and its handler | The action `design`, declared one time, as `find` is |
| Skills | The delegate skill, the plan skill, the pull request skill | Packets, earlier units, the export |
| Knowledge | `.remit/knowledge/semantic-plane.context.yaml`, `tools/audit/core/call-shape/` | The dated change of DR-8, and a census that counts workflow calls only |

- The plan schema is strict. A Remit that does not know `decisions` refuses a plan that holds it.
- The unit store needs the text of the design record in the bundle. Today a bundle can leave it out. Prepare
  must keep it for each typed plan.
- `find` stays as it is. It returns capsules and does not search design text.

### Integration Points

- **Approval.** The digest that the person approves covers the decisions and each `supersedes`.
- **Capsule.** Bound decisions and delegated choices exist. No authority category is added.
- **Settle.** One optional field. The outcome `accepted-with-rationale` exists for a recorded choice.
- **Strategos.** A release of the Contracts package comes first. Remit pins `0.18.0` today.
- **The knowledge binder.** The decision records and the invariants of `.remit/knowledge` stay with the
  interim binder. They can become units when they have a typed shape.

### The design against the invariants

| Rule | How the design meets it |
|---|---|
| Two public workflow verbs (INV-5d) | `design` is a read, like `inspect`, `find` and `capsule` |
| The event log is the source of truth (INV-1) | The unit store is a fold. A rebuild gives the same rows |
| The CLI is queryable and explicit in JSON (INV-5c) | One read verb, one envelope, a reference on each unit |
| The capsule pins authority and scope (INV-11) | Decisions narrow what a task can choose |
| Each action has a response budget (INV-17) | The caller sets a budget, and the response names what it left out |
| Schemas are declared one time (INV-2, INV-5a) | The action is a registry declaration. The unit is a contract of Strategos |
| Workers do not fetch design knowledge | Packets hold the context of each task |
| A human approves a material change | A correction is a design revision with a new approval |

### Alternatives considered

- **Staleness by Git revision.** It is out of date almost each time, and Remit cannot back the claim.
- **The ontology library as the runtime.** It needs .NET, Postgres for a store that persists, and an
  embedding service for semantic search.
- **Unit schemas in Remit first.** It ships sooner. It makes a second source for a contract that Basileus
  reads too.
- **Embedding search.** It needs a model. The relations answer what applies to a task and to a file.
- **A separate decisions file.** It needs a second approval and a second path to bind.
- **A second round of questions after the build.** The author sees 24 questions for each run in the
  protocol. The default is a report and a correction in words.
- **A test for each answer, and decisions merged into the prose.** No measured gain in X1, X6, X9 and Y1.

### What the evidence does not cover

- **Only the ask and the decisions have a measured effect on a build.** The record, the read and the current
  view have none. Their case is the size of the read and the work that they remove.
- **No person answered a question in a stage.** The load of 10 to 12 questions is not measured.
- **No real change was built with answers.**
- **The earlier units before the ask are not shown to cut the questions.** In X4 the count stayed at 12.
- **The size measure rests on two design records.** DR-7 makes it a test.
- **The local clone of Strategos is behind.** It shows the Contracts package at 0.15.0, and Remit pins
  0.18.0. The shape of the package can differ from what this design read.

## Decomposition

The plan skill adds the `remit-plan-v1` block here after the approval. The order of the slices:

| Slice | Requirements | Depends on |
|---|---|---|
| A. The ask in the skills | DR-1 | Nothing. It ships alone |
| B. The unit contract | DR-3 | Nothing. It is work in Strategos |
| C. Typed decisions, the units of prepare and the binding | DR-2, DR-4 | B |
| D. The read verb and its test | DR-6, DR-7 | C. The reads of unit, context and find need no result |
| E. State and result from settle | DR-5 | C |
| F. The skills use the units, and the correction | DR-8, DR-9 | D and E |

Slice A gives the measured gain and waits for nothing. Slices B to D give the smaller read. Slice E makes
Remit the record of what was built.
