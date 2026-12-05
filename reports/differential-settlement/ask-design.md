# Design units in Remit: the ask, the record, the read and the check

Date: 2026-12-03. Status: approved by the maintainer on 2026-12-03. It replaces the earlier drafts of this
file. Nothing under `src/`, `content/` or `tests/` changed. An agent on `claude-fable-5-2` wrote it. The
facts about Remit are from `origin/main` at `45bf39630`. The facts about Strategos are from a local clone,
read by an agent on Opus. The slices are in `ask-slice-plan.md`.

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
- **A decision can carry a check.** Testgen makes its cases from a typed domain, the person approves the
  expected values, and settle runs the check on two trees. A decision that passes is `verified`.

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
- **Only a prepare row and a settlement row change a state.** A decision on a deviation and a design
  revision are in the history of a unit, with the actor. They set no state.
- **`revised` and `superseded` are terminal.** A plan that supersedes a unit that is not live is refused, with
  the reference of the unit that replaced it. The lifecycle table of the Strategos contract holds these
  rules, and a test of Remit checks the fold against it.
- **The lifecycle table picks each state.** This rule was added on 2026-12-04. Each transition of the table
  has a trigger and a guard. The guard is a predicate in the language of the workflow kernel, over the facts
  of one unit at one ledger row. The fold of Remit derives the facts and asks the table for the next state.
  It holds no rule of its own for a state. The evaluator of the stage guarantees runs the guards.

| Fact | Type | Meaning |
|---|---|---|
| `unit.pinned` | boolean | The prepared row is the first row that pins this unit |
| `unit.textChanged` | boolean | The prepared row pins a later design version of the same workflow with other text for this unit |
| `unit.namedInSupersedes` | boolean | A unit of the prepared row names this unit in `supersedes` |
| `batch.reachedTasks` | integer | The tasks of the unit that the batch accepts or leaves unresolved. For a decision, an accepted task that states a choice for it also counts |
| `tasks.count` | integer | The tasks of the unit |
| `tasks.unresolved` | integer | The tasks of the unit that are unresolved after the row |
| `tasks.notSettled` | integer | The tasks of the unit that are not settled after the row |

The tasks of a task are the task itself. The tasks of a requirement are the tasks that implement it. The
tasks of a decision are the tasks that it applies to, directly or through a requirement.

| To | From | Trigger | Guard |
|---|---|---|---|
| `approved` | no state | `workflow.prepared` | `unit.pinned` is true |
| `revised` | a live state | `workflow.prepared` | `unit.textChanged` is true and `unit.namedInSupersedes` is false |
| `superseded` | a live state | `workflow.prepared` | `unit.namedInSupersedes` is true |
| `settled` | `approved`, `unresolved` | `execution.settled` | `batch.reachedTasks` is 1 or more, `tasks.count` is 1 or more, `tasks.notSettled` is 0 and `tasks.unresolved` is 0 |
| `unresolved` | `approved`, `settled` | `execution.settled` | `batch.reachedTasks` is 1 or more and `tasks.unresolved` is 1 or more |

- For one state, one trigger and one set of facts, at most one guard holds. A test of the contract proves
  this for each combination of the facts. A fact that is absent admits no transition.
- A guard uses only a conjunction and a comparison of one fact with a boolean or an integer. The evaluator
  of Remit resolves each of these.
- When one prepared row changes the text of a unit and also names it in `supersedes`, the unit is
  `superseded`, because the author named it.
- A requirement gets its result when the table admits `settled` for its facts at the settlement row. Remit
  holds no copy of that guard.
- **The state says what Remit verified at settle.** It makes no claim about commits after that. A measure by
  Git revision is out of date almost each time, so this design has none.
- **Result of a task:** the status of its claim, its evidence, its verification results, the integration tip
  that the settlement observed, and each choice that the worker stated.
- **Result of a requirement:** the fold of the results of its tasks.
- **Result of a decision** has one of three levels.

| Level | Meaning | Needs |
|---|---|---|
| `chosen` | The point was delegated, and the result holds what the agent chose | Nothing |
| `settled-under` | The tasks of the decision settled while the decision was bound | Nothing |
| `verified` | The check of the decision fails on the base commit and passes on the final tree | A check, by DR-10 |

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
build, 2 after it), an optional `supersedes` and an optional `check` (DR-10). A requirement and a task also
get an optional `supersedes`.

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
The package also holds the lifecycle of a unit as a table. Each transition has the state before, the state
after, the type of the ledger row that triggers it, and a guard over the declared facts of a unit.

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
words. A correction follows one rule: **a unit is never edited. A new decision supersedes it.**

| When the person corrects | What records it |
|---|---|
| Before settle | A deviation, in the loop that exists |
| After settle | A new workflow. Its plan holds a decision that supersedes the earlier unit, and prepare marks that unit `superseded` |

No prepare runs on a settled workflow, and no second writer of a design revision is added. The maintainer
decided this on 2026-12-04. The first text of this requirement named a compile path after the build, and
the plane has none: only settle starts a revision, and prepare refuses a workflow whose phase moved on.

**Acceptance criteria:**
- Given a settled workflow and a correction by the person
  When the agent records it
  Then it starts a new workflow whose plan holds a decision with a `supersedes` that names the earlier unit
- Given the prepare of that new workflow
  When a caller asks for the history of the earlier unit
  Then the response holds the state `superseded`, the row that set it, and the reference of the decision
  that replaced it

### DR-10: A decision can carry a check

A decision has an optional `check`. It is off by default. The agent proposes one for a decision that states
a rule over inputs, and the one reply of the person covers it.

| Kind of check | What the plan holds | What the build adds |
|---|---|---|
| `testgen` | A typed domain and a table of cases: each input with its expected value | A binding module. Testgen emits the test from the approved table |
| `test` | The path of a test file | The test file |

- **The question shows the table.** For a rule, the default in the question is a short table of cases at
  the limits of the domain, such as "0 gives `0`, 99 gives `99`, 100 gives `99+`". The
  agent takes the inputs at the limits of the domain by the rule that testgen uses for a bound: the lowest
  value, the next, the value before the highest, and the highest. It adds the rows at the limits of the rule
  itself. The agent fills the expected values, and the person corrects a row in plain words. The receipt of
  prepare names a limit of the domain that the table does not cover.
- **The approval covers the table.** The worker cannot change an expected value, because the digest of the
  design holds it.
- **The reference links the two.** The `propertyRef` of the testgen request is the reference of the decision.
- **A decision that fixes one value has no domain.** It gets no check, or a `test`.
- Testgen is an optional component. Without it, a `test` check works.

**Acceptance criteria:**
- Given a decision with a `testgen` check
  When the worker runs testgen with the request of the plan
  Then the emitted test holds each approved case, and its `propertyRef` is the reference of the decision
- Given a test file whose cases differ from the approved table
  When settle reads the check
  Then the check does not count, and the claim gets a finding
- Given a decision with no check
  When settle returns
  Then its result is `settled-under` or `chosen`, as in DR-5

### DR-11: Settle runs a check on two trees

**Open on 2026-12-04, and not built.** On 2026-11-25 the maintainer scoped the proof that reverted source
files out of Remit: Remit does not run a test to prove that it can fail, and the review judges that. A run
of a check on the base commit inside settle is a proof of the same kind. Slice G also found that a binding
which ignores the expected value can read `verified`, and that the guard for it is a second run with one
changed value, which is a mutation check. The maintainer decides if settle runs the check on the base
commit, or if the worker supplies that outcome as evidence. The text below is the first form.

**Decided on 2026-12-05, and not built.** The maintainer authorized the open steps of this work in one
message, with no separate answer to this question. The recommendation of the author is the decision until
the maintainer says otherwise: settle does not run a check on the base commit, and the worker supplies the
outcome on the base commit as evidence. Slice I rewrites the acceptance criteria below in that form before it
builds.

The capsule pins the base commit and the integration tip. Settle runs each check on the two.

| Whose decision | On the base commit | On the final tree | Result |
|---|---|---|---|
| A decision of this workflow | fails | passes | `verified` |
| A decision of this workflow | passes | passes | `settled-under`, with a note that the check cannot fail |
| A decision of this workflow | any | fails | A finding on its tasks |
| A live decision of an earlier workflow, for a file that this change touches | passes | passes | It stays `verified` |
| The same | passes | fails | A finding that names the decision. The plan supersedes it, or the build is repaired |

- A test that does not load on the base commit counts as a failure there.
- Settle runs the command that testgen returns for the emitted test, or the test command of the project for
  a `test` check.
- **This is the two-tree comparison of the experiments.** There it agreed with the grader on each of 20
  trees, and the banked test failed on 3 of 3 lost decisions and on none of 50 kept ones.

**Acceptance criteria:**
- Given a decision whose check fails on the base commit and passes on the final tree
  When settle returns
  Then the result of the decision is `verified`, with the two outcomes and the two commits
- Given a change that makes the check of an earlier live decision fail
  When settle adjudicates
  Then the batch holds a finding that names the earlier decision, and the decision keeps its state
- Given a plan that supersedes that earlier decision
  When settle adjudicates the same change
  Then the check of the earlier decision does not run

### Technical Design

| Part | Where | Change |
|---|---|---|
| Ask text and form | `content/design/skills/plan/SKILL.md`, its spec template, the oneshot skill | New step |
| Unit schemas | Strategos, `src/Strategos.Contracts/` | Four TypeSpec models, then a release of the package |
| Plan schema | `src/workflow/design-record/schema.ts`, `validate.ts`, `plan-checks.ts` | `decisions`, `supersedes` and the `check` of a decision, with their validation |
| Check runner | The settle handler, with the test commands that settle runs today | Each check on the base commit and on the final tree |
| Testgen | `src/testgen/` | No change is planned. The request has `propertyRef`, `domain`, `cases` and a seed today. A case holds the input and the expected value |
| Binding | `src/verbs/prepare/bind-knowledge.ts`, `src/verbs/prepare/schemas.ts` | Decisions into task contexts, counts into the receipt |
| Unit store | A projection beside `src/projections/views/lifecycle/` | Unit rows, relation rows and a full-text table in the local store |
| Fold | The commit of prepare and the commit of settle | States from `workflow.prepared`, `capsule.recompiled` and `execution.settled`. `design.revised` and `deviation.decided` feed the history only |
| Claim | `src/registry/actions/orchestrate/settle.ts` | An optional decision name in a `rationale` entry, and one finding |
| Verb | `src/registry/actions/view/lifecycle.ts` and its handler | The action `design`, declared one time, as `find` is |
| Skills | The delegate skill, the plan skill, the pull request skill | Packets, earlier units, the export |
| Knowledge | `.remit/knowledge/semantic-plane.context.yaml`, `tools/audit/core/call-shape/` | The dated change of DR-8, and a census that counts workflow calls only |

- The plan schema is strict. A Remit that does not know `decisions` refuses a plan that holds it.
- The unit store needs the text of the design record in the bundle. Today a bundle can leave it out. Prepare
  must keep it for each typed plan.
- `find` stays as it is. It returns capsules and does not search design text.
- The cases of the emitted test are compared with the approved table by digest. Slice G ran the emitters:
  each case is one test that holds the case as a canonical JSON literal, and the digest of the cases read
  from the file equals the digest of the table. No run is needed for the comparison.
- A case holds its expected value by a convention: the domain is a record with an input field and an
  expected field. A testgen request for a table uses its cases only, with no generation.
- The workflow layer cannot import testgen, so the plan validation holds a copy of the domain grammar. A
  test keeps the two the same.
- The gate registry holds a class `test-adequacy` for a proof that reverted source files, and no action
  produces it today. DR-11 does not revert files. It runs the check in a tree at the base commit.

### Integration Points

- **Approval.** The digest that the person approves covers the decisions and each `supersedes`.
- **Capsule.** Bound decisions and delegated choices exist. No authority category is added.
- **Settle.** One optional field in a claim, and the run of the checks. The outcome
  `accepted-with-rationale` exists for a recorded choice.
- **Testgen.** The worker calls it to emit the test. It writes no file itself: the agent applies its patch.
  The plan skill does not call it. A guard permits an authoring skill only a registered read of Remit, and
  the guard did not change.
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
| A human approves a material change | A correction after settle is a new workflow with its own approval |
| Remit makes no model call | Testgen makes the cases with no model. The agent writes the binding |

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
- **A test for each answer as the default.** No stage shows that a test makes the build more faithful, so
  the check is an option. It is in the design for the record: it is what makes a result `verified`.
- **Decisions merged into the prose.** The gate of Y1 failed, with 1 loss in 13.
- **The state of a unit as a guarantee of the workflow definition.** The definition holds the stages of a
  workflow type. It is the same for each design, and each capsule pins its digest. A guarantee for each unit
  makes the definition differ for each design, and a change of the definition changes each capsule. The
  guards are in the lifecycle table, in the same predicate language.

### What the evidence does not cover

- **Only the ask and the decisions have a measured effect on a build.** The record, the read and the current
  view have none. Their case is the size of the read and the work that they remove.
- **No person answered a question in a stage.** The load of 10 to 12 questions is not measured.
- **No real change was built with answers.**
- **The earlier units before the ask are not shown to cut the questions.** In X4 the count stayed at 12.
- **The size measure rests on two design records.** DR-7 makes it a test.
- **A check proves what the table says.** In X10 a test over a domain caught 0 of 5 faults, because each
  answer of the script was one example of a rule. The table of cases is the guard for that fault, and no
  stage tests it with a person.
- **Testgen made the cases for 18 typed domains in the experiments.** 2 of 10 decisions had no domain.
- **A check costs tokens of the builder.** No stage measures that cost alone.
- **The local clone of Strategos is behind.** It shows the Contracts package at 0.15.0, and Remit pins
  0.18.0. The shape of the package can differ from what this design read.

## Decomposition

`ask-slice-plan.md` holds the plan of each slice. The order of the slices:

| Slice | Requirements | Depends on |
|---|---|---|
| A. The ask in the skills | DR-1 | Nothing. It ships alone |
| B. The unit contract | DR-3 | Nothing. It is work in Strategos |
| C. Typed decisions, the units of prepare and the binding | DR-2, DR-4 | B |
| D. The read verb and its test | DR-6, DR-7 | C. The reads of unit, context and find need no result |
| E. State and result from settle | DR-5 | C |
| F. The skills use the units, and the correction | DR-8, DR-9 | D and E |
| G. Checks, testgen and the `verified` level | DR-10, DR-11 | C and E |

Slice A gives the measured gain and waits for nothing. Slices B to D give the smaller read. Slice E makes
Remit the record of what was built, and slice G lets that record say `verified`.
