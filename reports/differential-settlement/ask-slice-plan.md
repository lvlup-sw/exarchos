# Design units: slice plan

Date: 2026-12-03. The maintainer approved `ask-design.md` on this date. This plan decomposes it.

Method, as for #1928: the work lands as slices, and each slice is a normal pull request. No capsule for each
task, no typed-plan revisions and no refuter rounds. Each slice runs through one slice workflow: build in
steps, the full verification, one independent review with one fix round, and a branch that is ready for a
pull request. The model for the workflow is `workflows/1928-slice.js` in the #1928 coordinator folder, with
its `verify-task.py`.

## Rules for every slice

- The slice owns any file that its change needs. The listed files are the start, not a fence.
- The full verification passes before the review: typecheck, build, `lint:comments`, `render:guard`, knip,
  and the whole root vitest run with the branch binary first on PATH.
- Each subagent runs on Opus or Sonnet. The coordinator builds nothing itself.
- No push, no pull request and no tracker post. A slice ends at a local branch and a drafted body.
- A change to `src/contract/contract-authority.lock.json` goes to the maintainer at review.
- A slice that changes a decision or a leg of the plane updates
  `.remit/knowledge/semantic-plane.context.yaml` in the same pull request.
- A new action changes pinned counts and rosters. The slice finds each one from the failing tests, and it
  changes a pin only where the new action is the cause.
- Old events, receipts and capsules keep their read results.

## Order

| Slice | Repository | Base | Waits for |
|---|---|---|---|
| A. The ask in the skills | Remit | `main` | Nothing |
| B. The unit contract | Strategos | `main` | Nothing |
| C1. Typed decisions and binding | Remit | A | Nothing |
| C2. Units at prepare | Remit | C1 | The release of B |
| D. The read verb and its test | Remit | C2 | C2 |
| E. State and result from settle | Remit | D | C2 |
| F. The skills use the units, and the correction | Remit | E | A merged, D, E |
| G. Checks, testgen and `verified` | Remit | F | C2, E |
| H. More use of Strategos | Remit, with one change in Strategos | G | The change of the contract |
| I. The check run and `verified` | Remit | H | The decision of the maintainer on DR-11 |

A and B started on 2026-12-03. C1 needs no contract of Strategos, so it starts on the branch of A. C2 to G
are one stack on C1.

## Slices

### A: The ask in the skills (DR-1)

- Branch: `design-units/a-ask-skill`, from `main`.
- Files: `content/design/skills/plan/SKILL.md`, `content/design/skills/plan/references/spec-template.md`,
  `content/delivery/skills/oneshot/SKILL.md`, `content/delivery/skills/delegate/SKILL.md`, and the rendered
  tree from `npm run build:skills`.

**Acceptance**

- The plan skill has the ask step between the critique and the approval digest: at most 12 points, each
  with its options and its default, in one message.
- The reply "approve" alone takes each default and approves the design in the same turn.
- The spec template has a Decisions section in plain markdown: id, question, default, status, answer and
  what it applies to. The typed plan block does not change, because its schema is strict.
- A design with no open point gets no question and one line that says so.
- The delegate skill tells a worker to state each delegated point that it chose as a `rationale` entry.
- Planning still makes no Remit call in this slice.

**Notes**

- Write the text with the `simple-english` skill. A reference file has no frontmatter.
- Tests pin skill prose. Find them by the names of the skills, and change a pin only for this text.

### B: The unit contract (DR-3), in Strategos

- Branch: `design-units/unit-contract`, from `main` of Strategos.
- Files: new TypeSpec models under `src/Strategos.Contracts/`, the generated JSON Schema, C# records and Zod
  types, the changelog and the version of the package.

**Acceptance**

- Four models exist: the unit (kind, reference, title, text, digest, design version), the relation
  (implements, applies to, touches, supersedes), the state (approved, settled, unresolved, revised,
  superseded, with the ledger row that set it) and the result (status, evidence, verification, integration
  tip, choices, and the level of a decision: chosen, settled-under, verified).
- A decision is a unit with the fields of DR-2 and the optional check of DR-10.
- The field names follow the descriptors of the ontology library: kind, property, link, lifecycle state.
- One JSON example of each model parses with the Zod type and with the C# record, to the same values.
- The package has a new version. The release is the maintainer's step.

**Notes**

- Read the present state of the package first. The clone that the design read is behind the version that
  Remit pins.
- The open fields of the process layer in `OntologicalLifecycle.tsp` can take these models later. This
  slice does not change them.

### C1: Typed decisions and binding (DR-2, and the binding of DR-4)

- Branch: `design-units/c1-typed-decisions`, on `design-units/a-ask-skill`.
- Files: `src/workflow/design-record/schema.ts`, `validate.ts`, `plan-checks.ts`,
  `src/verbs/prepare/bind-knowledge.ts`, `src/verbs/prepare/schemas.ts`, the prepare handler, the plan and
  oneshot skills and the spec template for the typed `decisions` list.

**Acceptance**

- The acceptance criteria of DR-2, without `check`. Slice G adds it.
- Each `approved` and `answered` decision is a bound decision of each task that it reaches, with its digest.
  Each `delegated` point is a delegated choice of those tasks.
- The receipt of prepare holds the three counts, and it names each decision that did not fit in a task.
- A plan with no `decisions` list prepares to the same capsule digest as before this slice.
- The skills write the decisions into the typed block. The plain section of slice A goes out, or the skill
  renders it from the typed block.

**Notes**

- This slice carries the measured part: a builder that gets the decisions gets 1.7% wrong.
- A `supersedes` of a decision is checked for its form only. C2 checks that the named unit exists.

### C2: Units at prepare (the unit store of DR-4)

- Branch: `design-units/c2-units-at-prepare`, on C1, after the release of B.
- Files: a new projection beside `src/projections/views/lifecycle/`, the prepare handler, the plan schema
  for `supersedes` of a requirement and a task, `package.json` for the new package version.

**Acceptance**

- Prepare writes each unit of the design with its intent, its relations and the state `approved`, in the
  shapes of the Strategos contract. It marks each unit that the plan supersedes or revises.
- Prepare keeps the text of the design record in the bundle for each typed plan.
- The unit store rebuilds from the ledger and the bundle store to the same rows.

### D: The read verb and its test (DR-6, DR-7)

- Branch: `design-units/d-read-verb`, on C2.
- Files: `src/registry/actions/view/lifecycle.ts`, a handler beside `src/projections/views/lifecycle/`, the
  generated CLI surface, a benchmark under `tests/benchmarks/`.

**Acceptance**

- The acceptance criteria of DR-6 for unit, context, find and export of the record, and of DR-7.
- The reads that need a result (current by state, history) return what prepare wrote. E completes them.
- The action is declared one time. `find` does not change.

### E: State and result from settle (DR-5)

- Branch: `design-units/e-settle-record`, on D.
- Files: `src/registry/actions/orchestrate/settle.ts`, `src/verbs/settle/adjudicate.ts`, the settle handler,
  the projection of C.

**Acceptance**

- The acceptance criteria of DR-5.
- A settlement of a capsule from before this slice folds to units with a state and no decision.
- Current and history of D return the state and the result.
- A settlement of a plan with decisions and no unit contract still settles: C1 ships before this slice.

### F: The skills use the units, and the correction (DR-8, DR-9)

- Branch: `design-units/f-skills-read`, on E, after A merged.
- Files: the plan, delegate and oneshot skills, the pull request skill, the knowledge file,
  `tools/audit/core/call-shape/`.

**Acceptance**

- The acceptance criteria of DR-8 and DR-9. DR-9 changed on 2026-12-04: a correction after settle is a new
  workflow whose decision supersedes the earlier unit. No prepare runs on a settled workflow.
- The knowledge file holds the dated change: an authoring skill makes no call that changes state, and it can
  read.
- The call-shape census counts workflow calls only, and it passes.

### G: Checks, testgen and `verified` (DR-10, DR-11)

- Branch: `design-units/g-checks`, on F.
- Files: the plan schema, the settle handler and its check runner, `src/verbs/settle/adjudicate.ts`, the
  plan skill, and `src/testgen/` only if a case with an expected value needs a change.

**Acceptance**

- The acceptance criteria of DR-10.
- DR-11 is not in this slice. The design marks it open on 2026-12-04, and it waits on the maintainer. Slice I
  carries it after the decision.
- The first step of the slice runs the testgen emitters with a case that holds an expected value, and
  records how the emitted test exposes its cases. The design did not verify this.
- The first step also reads why the proof that reverted source files was retired, and states how the run at
  the base commit differs.

### H: More use of Strategos

Remit takes the workflow kernel, the authority shape and the action predicates from Strategos today. This
slice uses two more parts. It was added on 2026-12-04.

- Branch: `design-units/h-strategos`, on G.
- In Strategos, on the branch of slice B: a table of the transitions of a unit, and the corpus of examples
  as a part of the npm package.
- Files in Remit: the tests of the fold, and the conformance suite under `tools/conformance/`.

**Acceptance**

- **The revision rule needs no new term.** The first plan added two terms to the built-in authority. Prepare
  copies the authority into each task, so the two terms put a receipt after eight revisions over its budget
  of 8000 tokens, and each new capsule changed. The authority that exists already holds the rule: a decision
  that supersedes an approved unit before settle is an invalidated assumption, which is an escalation
  boundary, and after settle it is a new workflow with its own approval. The commit with the two terms is
  kept on the local branch `design-units/wip-h-authority-terms` and is not in the stack.
- **The lifecycle is a table of the contract.** The Strategos contract lists each transition of a unit: the
  state before, the state after, and the type of the ledger row that triggers it. A test of Remit proves
  that each transition of its fold is in the table, and that a test reaches each row of the table.
- **The corpus is shared.** The conformance suite of Remit reads each example of the Strategos corpus, and
  it checks each unit that the integration tests of prepare and settle write with the schemas of the package.
- **The table picks each state.** This part was added on 2026-12-04, after the stack was built. Each
  transition of the table has a guard over the facts of a unit, as the design states. The fold of prepare and
  the fold of settle derive the facts and take the state from the table, with the evaluator of the stage
  guarantees. The stored rows do not change. The change of the fold of prepare is in the layer of C2, the
  change of the fold of settle is in the layer of E, and the test is in the layer of H.

**Notes**

- This slice changes no compiled term and no capsule.

### I: The check run and `verified` (DR-11)

The slice was added on 2026-12-04, when slice G left DR-11 open. It starts only after the maintainer decides
DR-11.

- Branch: `design-units/i-check-run`, on H.
- Files: the settle handler and its check runner, `src/verbs/settle/adjudicate.ts`, the fold of the unit
  results, and the delegate skill if the worker supplies the outcome on the base commit as evidence.

**Acceptance**

- The acceptance criteria of DR-11, in the form that the maintainer decides: settle runs the check on the
  base commit, or the worker supplies that outcome as evidence.
- The guard that slice G found: a binding that ignores the expected value does not read `verified`.

## One pull request

The maintainer asked on 2026-12-04 for three pull requests in place of one for each slice, and later on the
same day for one. Slice H moved below slice F, with no change of the final tree.

- The one pull request is lvlup-sw/remit#2392, from `design-units/g-checks` to `main`. It holds each slice
  from A to H.
- lvlup-sw/remit #2384, #2385, #2387, #2388, #2390, #2391 and #2393 are closed without a merge.
- It is a draft until the release of the Strategos contract and the new pin.
- `pr-2392-body.md` in this folder holds its description.

## What needs the maintainer

- The release of the Strategos package after B.
- The contract authority lock in D, E and G.
- The dated change of the rule of 2026-11-05 in F.
- The decision on DR-11 before slice I starts. On 2026-12-05 the maintainer authorized the open steps in one
  message. The recommendation stands until the maintainer says otherwise: the worker supplies the outcome on
  the base commit as evidence.
- The code that agents wrote through the shell before the worktree rule was in the scripts is kept, on the
  same authorization. It passed each review and the full verification.
- The release of the contract waits for the cutover of the Strategos repository. The publisher runs only in
  `lvlup-sw/bifrost`, with the variable `BIFROST_UNIFIED_PUBLISH_ENABLED` set to true. On 2026-12-05 the
  variable was false and the repository was still `lvlup-sw/strategos`.
- The place of the design of record. It is `reports/differential-settlement/ask-design.md` on the branch of
  pull request #2340 today. The move to the docs repository is the maintainer's step.
- The merge of each pull request. The maintainer allowed the pushes and the pull requests of this stack.
