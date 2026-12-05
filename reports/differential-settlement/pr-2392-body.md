## Background

A coding agent fills the open points of a design in silence. The design-fidelity benchmark measured the harm, and four records of experiments tested what removes it.

| Builder | Open points built wrong |
|---|---|
| Plain build | 25.4% (45 of 177) |
| Agent that asks before the build | 2.8% (5 of 177) |
| Builder that asks nothing and gets the decisions as text | 1.7% (3 of 177) |
| Full protocol of the proposal, with a test for each answer | 0.6% (1 of 177) |

On 10 merged pull requests of this repository, the ask reached 27 of 33 recorded decisions that the handoff did not state. For 13 of those 27, the default of the agent differed from the decision.

This pull request builds the approved design "Design units in Remit". Remit asks before the approval, keeps each decision in the typed plan, binds it to its tasks, records what settle found for each part of the design, and returns the record to a later reader. It replaces the eight slice pull requests of this work: #2384, #2385, #2387, #2388, #2390, #2391 and #2393 are closed, and this one holds each commit.

**Sources**

- The design, the slice plan and each report of the experiments: lvlup-sw/docs#30, which is merged (`exarchos/reports/differential-settlement/ask-design.md` is the design of record).
- The contract of the unit and its lifecycle table: Contracts 0.19.0, merged in lvlup-sw/strategos#324. It was first proposed in lvlup-sw/strategos#321.
- The proposal of the algorithm: the Charter document "Differential settlement" (`art_9GVD7M923W9MN6FXSTYD28VRW0`, revision 17, 2026-12-03).
- The open spike on a noisy working context: #2389.

## Design Decisions

**The algorithm, as built**

1. **Ask.** After the critique and before the approval, the plan skill lists at most 12 open points in one message. Each point has its options and a default. The reply "approve" alone takes each default and is the approval.
2. **Record.** The `remit-plan-v1` block holds a typed `decisions` list. Each decision is `approved`, `answered` or `delegated`. The approval digest of the design file covers it.
3. **Bind.** Prepare binds each approved and answered decision, with its digest, into each task that it reaches. A delegated point becomes a delegated choice of those tasks. In the same commit, prepare writes each unit of the design with its relations and the state `approved`.
4. **Build.** The harness executes the capsule with no Remit call. A worker states each delegated point that it chose as a rationale entry.
5. **Settle.** Settle judges the evidence as before. It then folds the settlement into the state and the result of each unit.
6. **Read.** The action `design` returns a unit, the context of a task or of files, the current design of a path, the history of a unit, an export and a text search. A later builder reads the record and asks nothing.
7. **Correct.** Before settle, a correction is a deviation. After settle, it is a new workflow whose decision supersedes the earlier unit. A unit is never edited.

**The unit**

- A unit is a requirement, a task, a decision or a headed section. Its reference is `<feature>#<id>@<design version>`.
- The relations are `implements`, `appliesTo`, `touches` and `supersedes`.
- The result of a decision has a level: `chosen` for a delegated point, `settled-under` when its tasks settled while it was bound.

**The lifecycle**

Only a prepare row and a settlement row change the state of a unit. The lifecycle table of the Strategos contract picks each state. Each transition has a guard in the predicate language of the workflow kernel. The folds of Remit derive seven facts of a unit, and the evaluator of the stage guarantees runs the guards. Remit holds no copy of the table.

| To | From | Trigger | Guard |
|---|---|---|---|
| `approved` | no state | `workflow.prepared` | `unit.pinned` is true |
| `revised` | a live state | `workflow.prepared` | `unit.textChanged` is true and `unit.namedInSupersedes` is false |
| `superseded` | a live state | `workflow.prepared` | `unit.namedInSupersedes` is true |
| `settled` | `approved`, `unresolved` | `execution.settled` | `batch.reachedTasks` ≥ 1, `tasks.count` ≥ 1, `tasks.notSettled` = 0, `tasks.unresolved` = 0 |
| `unresolved` | `approved`, `settled` | `execution.settled` | `batch.reachedTasks` ≥ 1, `tasks.unresolved` ≥ 1 |

- `revised` and `superseded` are terminal. A plan that supersedes a unit that is not live is refused, with the reference of the unit that replaced it.
- For one state, one trigger and one set of facts, at most one guard holds. A test proves this for each combination.
- A decision on a deviation and a design revision go into the history of a unit, with the actor. They set no state.

**What differs from the Charter proposal**

| Proposal | Built | Reason |
|---|---|---|
| One test for each answer, admitted when it fails on the tree before the change | A check on a decision is an option. It has an approved table of cases, and settle compares the emitted cases with the table | Four stages show no gain of a test for the build over the decisions as text. Remit runs no test on the base commit: that part of the design is open |
| A second ask after the build, up to 24 questions for each run | One ask before the approval. The worker reports its delegated choices at settle | The load on the author |
| Receipt rows `implemented`, `violated`, `not checkable` | The state of each unit and the level of each decision result. No result has the level `verified` yet | The level needs the run on the base commit |
| A skill pack that evals keep | The ask is text of the plan skill | On real pull requests the guide moved 27 of 33 to 30 of 33, p = 0.25 |

**Other decisions**

- The state of a unit is not a guarantee of the workflow definition. The definition is the same for each design, and each capsule pins its digest.
- The unit shapes are in Strategos Contracts. The ontology library is not used. Only its names are.
- No measure of staleness by Git revision. The state says what Remit verified at settle.
- A plan with no `decisions` list compiles the same capsule as before. Old events, receipts and capsules keep their read results. No compiled term changes.
- Missing custody of an older bundle does not fail a prepare or a settle. The store marks that stream as incomplete, and each read names it.
- An authoring skill makes no call that changes state. It can read. This changes the rule of 2026-11-05, and the knowledge file holds the dated change.
- A task holds at most 16 bound decisions and 32 delegated choices. The receipt names each decision that did not fit.
- A read must cost less than the file. When the file read is cheaper, the read points to the file.
- One prepared row that changes the text of a unit and also names it in `supersedes` gives one state, `superseded`.
- For a decision, an accepted task that states a choice for it counts as a reached task.

**Not in this pull request**

- The level `verified`. Settle will not run a check on the base commit. The worker will supply that outcome as evidence, and a later slice builds it.
- Two new terms of the built-in authority for the revision rule. They put a receipt over its budget of 8000 tokens, and the present authority holds the rule.
- Capture of a decision during execution, and reads by a worker. The spike #2389 gates them.

## Changes

- **Skills** (`content/`, `rendered/`) — the plan and oneshot skills ask and write the typed decisions. The delegate skill and the implementer prompt read them from the task context. The pull request skill writes Design Decisions from the decisions export.
- **Plan schema and plan check** — typed decisions, `supersedes` on a requirement, a task and a decision, and an optional `check`. Prepare refuses `PLAN_UNSOUND` and names the entry.
- **Prepare** — binds the decisions, writes the units, marks revised and superseded units, keeps the text of the design record in the bundle, and binds a testgen request to the worker packet.
- **Unit store** — a projection with rows for units, relations, states, results and history, a fold position for each stream, and a full-text table. A rebuild gives the same rows.
- **Settle** — folds each settlement into the state and the result of each unit. A claim can name a decision of the plan. Settle refuses an emitted test whose cases differ from the approved table.
- **`design` action** — declared one time in the registry. `find` does not change.
- **Lifecycle reader** — one module reads the table of the contract and runs each guard through the evaluator of the stage guarantees.
- **Tests** — a walk over sequences of fold steps against the table, a test with a changed table, a determinism test, the Strategos corpus in the conformance suite, and a read benchmark.
- **Pins and generated files** — the registered actions snapshot, one pin of `tests/architecture/stored-shapes-profile.test.ts`, and the capsule schema lines for the check.
- **Knowledge file** — dated entries for the decisions of this work.

The diff is 102 files, +10807 and -189. `src/` has 40 files with +4141, and `tests/` and `tools/` have 49 files with +6178.

## Verification Performed

- The head df5cd2eb0 passed typecheck, build, render:guard, lint:comments, knip and the full suite against a pinned binary: 8922 tests passed, 0 failed, 44 skipped.
- Two lower points of the branch passed the same checks: e9d4ae88d and 3b14c502b.
- A differential run drove the folds before and after the guard change with 12000 random sequences. The stored rows had 0 differences, apart from the one case that the design names.
- The read benchmark measured a median answer of 2.6% of the design record.
- One independent review approved each slice. Three independent reviews read the guard change, and the last one approved.
- The contract is not published yet, and the pin in `package.json` is 0.18.0. The checks ran with a local build of the contract.
- After the contract merged, the head passed the same checks again with a package built from the merge commit 35f0f27d of Strategos: 8922 tests passed, 0 failed.
- No Buildkite run was made.
- Limits of the evidence: the author in each benchmark run is a script, and no person validated a handoff, an answer or a grade.

## Post-Merge Operations

Before the merge:

1. Publish Strategos Contracts 0.19.0 from the main branch of Strategos. The publisher runs only after the repository cutover, with `BIFROST_UNIFIED_PUBLISH_ENABLED` set to true.
2. Change the pin of `@lvlup-sw/strategos-contracts` in `package.json` and the lockfile.
3. Mark this pull request ready.
4. Post `/bk`.

After the merge:

1. Install the new binary, so that the skills call the action `design`.
