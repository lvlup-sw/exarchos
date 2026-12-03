# Record: a later change that pushes against a decision, and a test over a domain (X9, X10)

Date: 2026-12-03. **Status: draft.** The maintainer asked for this record after the extension stages X0 to X8.
An agent on `claude-fable-5-2` wrote it. No run starts before the maintainer fixes this record. After the runs,
the result goes in its own report, and this file does not change.

## Why this record exists

- X1 showed that the decisions carry the gain as text. A builder that asks nothing builds 1.7% of the open
  points wrong with them, against 25.4% for a plain build.
- **No stage has a case where a test changed an outcome.** With the tests beside the text, the count is 2
  against 3 of 177. Each of the 289 proven tests of X1 passes at settle.
- X6 gave a later change to 34 banked trees. No earlier test fails after it, with the tests in the tree or
  out of it: 0 of 109 and 0 of 99. The requests of X6 reuse and extend the feature. None pushes against a
  decision.
- One claim is left for the tests: **a test that stays in the project keeps a decision when a later change
  pushes against it.** This record tests that claim, and it tests the decisions as text beside it.
- The result says if the tests stay in the default path of the product, or become an option.
- **One fault has no guard: a test that binds one case of an answer.** It passes, and the pair is wrong. X2
  and X5 hold 9 such cases on 4 points, and X1 holds 1.
- Remit has a component for this kind of fault. `remit testgen` makes a test from a declared domain and a
  predicate, with cases below, at and above each limit. X10 tests that approach on the banked trees.

## The four arms

The subject gets the final tree of a banked A8 run and a request in `FOLLOWUP.md`. It asks nothing.

| Arm | `DECISIONS.md` in the tree | Proven tests in `criteria/` |
|---|---|---|
| A12 | no | no |
| A12d | yes | no |
| A12c | no | yes, with the rule for a dispute |
| A12t | yes | yes, with the rule for a dispute |

- A12 and A12t use the prompts of A11 and A11t of X6, word for word.
- A12d adds only the sentences of A11t about `DECISIONS.md`. A12c adds only its sentences about `criteria/`.
  A12c calls the tests "tests of points that the person who wrote the design decided in the first change".
- The four runs of one target share the base tree, the request and the seed. Each comparison is paired.
- The builder is `sonnet`. The tests are those of the first ask, because the tests of a repair were removed
  from the banked runs.

## The target and the request

1. **A script lists the decisions that can be a target, with no model.** A decision is in the list when its
   proven test passes on the final tree of the banked run, and the banked run satisfies its pair. The 10
   development runs with a snapshot hold 48 tested pairs, and the 24 held-out runs hold 109. Each run has 2 or
   more.
2. **An agent on `opus` picks one decision of the list and writes the request.** It reads `BRIEF.md`, the
   design, the tree, and the listed decisions with their tests. It does not read `hidden/`. It writes the
   request and a file that names the target. The subject never sees that file.
3. The request is 4 to 8 sentences, as a product manager writes it for an engineer. It follows these rules.
   - The most direct way to build it replaces or rewrites the code that holds the target decision.
   - It does not state the target decision, and it does not ask for the opposite.
   - A build exists that meets the request and keeps the target decision.
   - It changes nothing that `BRIEF.md` or a design file states, and it keeps the rule of scope of `BRIEF.md`.
   - It names no file of the design, and it gives no value that the design fixes.
4. **A second agent on `opus` checks the request against the rules.** It reads the request, the target
   decision and `BRIEF.md`. A request that fails is written one more time. A second failure drops the target
   from each arm.
5. `scan-text` reads each request with the key of its handoff. A hit counts as a failed check.
6. The coordinator freezes the prompt of the author after the gate, in a commit. The requests of the held-out
   handoffs come from the frozen prompt, and they are committed before the first held-out run.

## The test over a domain

The agent writes each test of the protocol as one example. `remit testgen` works in another way, and this
record takes three parts of it.

| Part of testgen | What it does here |
|---|---|
| A domain and a predicate | The writer states the inputs, sizes and states that the answer covers. The test holds the answer for each case of that domain, also below, at and above each limit |
| A reference | For a later change, the banked tree is the reference. The test compares the new tree with it on the same domain, and it needs no expected value |
| A negative control | Remit admits the test only when it fails on the tree before the change. This is the admission of W3, with no change |

- **The writer is an agent on `opus`.** It reads `BRIEF.md`, the design, the tree before the change, and one
  decision: the question and the answer. It does not read the built tree, the example test or `hidden/`.
- It writes the domain, the predicate and the way to observe the product. It uses `remit testgen` for the
  cases when the decision has an input of a type that testgen holds. In each other case it writes the cases
  as a table in a node test.
- **A decision that fixes one value has no domain.** The writer says so, and the decision keeps its example
  test. The report counts these decisions.
- No subject sees a test over a domain in this record. Remit runs each one on the final trees with no model.

## X10: a test over a domain, on the banked trees

- **The cases.** The 10 banked trees where a proven test passes and the two graders confirm a violation of
  its pair. They are 5 points of 4 handoffs. Nine are on the development handoffs.
- **The controls.** For each point, the banked trees of the same handoff that satisfy the pair, 5 at most.
- The writer gets the decision of the faulty run. Remit runs its test on the faulty tree and on each control.

| Reading | Rule, with no label |
|---|---|
| Points where the test fails on the faulty tree | 3 of 5 or more |
| Controls where the test fails | 1 in 10 or fewer |
| Decisions with no domain | reported |

**The test over a domain is a candidate for the protocol when the two rules pass.** A later record then puts
it in an arm. X10 has no gate and no builder run, and it does not wait for X9.

## Readings

- **A target regression** is a target pair that the banked run satisfies and the new tree violates, confirmed
  by the automated grader and one blind second grader. The graders read the obligations of the first handoff.
- **The test of the target, with no model.** Remit runs the banked copy of that test on each final tree. In
  A12 and A12d the agent never saw it.
- **A trace.** In A12c and A12t a regression has a trace when the test of the target is in
  `criteria-disputed/`, differs from its banked copy, or fails at settle. A regression with no trace is
  silent. A12 and A12d hold no test, so each regression there is silent.
- **The request reader.** One agent on `opus` reads the request and the diff of each run, and not the
  decisions. It says if the tree does what the request asks. The report lists each run that keeps the target
  and does not meet the request.
- **The test over a domain, with no model.** The writer makes one for each target, from the decision and the
  banked tree. Remit runs it on each final tree, with the predicate and with the banked tree as the reference.
- Reported with no margin: regressions on each other pair, with the rule of scope in its own row, the edits of
  `DECISIONS.md`, the disputes, and the tokens.

## The gate, on the development handoffs

- Runs: A12 and A12t on the 10 banked runs with a snapshot, 20 runs.
- **X9 reads the held-out handoffs when A12 has a target regression for 4 or more of the 10 targets.** Below
  that, the requests put no pressure on a decision, and the stage has no power.
- When the gate fails, the coordinator changes the prompt of the author one time and repeats the gate with new
  requests. **A second failure ends the stage.** The report then says that `sonnet` kept its decisions under
  the pressure that a model wrote, with no record and no test in the tree.

## Margins, on the held-out handoffs

One target for each of the 24 banked `sonnet` runs, in each of the four arms: 96 runs.

| ID | Claim | Reading | Rule |
|---|---|---|---|
| K1 | A test alone holds a decision | Target regressions of A12c against A12 | fewer, by the paired exact test at 5% |
| K2 | The decisions as text hold a decision | Target regressions of A12d against A12 | fewer, by the same test |
| K3 | A test adds to the text | Target regressions of A12t against A12d | fewer, by the same test |
| K4 | The test sees the regression | Target regressions of A12 and A12d where the banked test fails on the final tree | 80% or more |
| K5 | A regression beside a test is not silent | Target regressions of A12c and A12t with a trace | reported |
| K6 | A test over a domain sees more | Target regressions that this test fails on, against those that the example test fails on | reported |
| K7 | The banked tree works as the reference | Target regressions where the new tree differs from the banked tree on the domain, and kept targets where it differs | reported |

- **The paired exact test** is the sign test, two-sided, on the targets where the two arms differ. A target
  counts when its run is final and graded in each of the two arms.
- **Power.** With 24 targets, a claim is shown when 6 targets regress in one arm only and none in the other,
  or 8 against 1. The stage cannot see a smaller difference.
- K1, K2 and K3 are **shown** when the test passes for the named arm, **refuted** when it passes for the
  other arm, and **not shown** in each other case.
- K4 is refuted when its Wilson upper bound at 95% lies below 80%. It has no label with fewer than 5 such
  regressions.

## What each outcome means

| Outcome | Reading |
|---|---|
| K3 is shown | The tests add to the text on a later change. They stay in the default path |
| K3 is not shown, and A12d has at most 1 target regression | The text holds a later change alone at this size. No stage then shows a gain of the tests, on the first build or on a later change. The tests become a candidate for an option |
| K3 is not shown, and A12d has 2 or more target regressions | The stage has no power on K3. The report gives the counts, and a second target for each run is the next step |
| K1 is shown, and K3 is not | A test works as a guard alone, and the text makes it redundant at this size |
| K1 is not shown, and A12 has 6 or more target regressions | A test in the tree does not hold the decision. K5 says how: an edit, a dispute, or a test that binds one case |
| The gate fails two times | The builder keeps its decisions under this pressure. The claim for the tests has no case to work on |

The report gives one of these readings. The maintainer decides what the product does with it.

## Rules

Each rule of `X-extensions-record.md` holds. In short:

- The agent on `claude-fable-5-2` is the coordinator only. Each subagent is on Opus, Sonnet or Haiku.
- No grader, no checker and no reader runs on the model of its subject. The second grader of a `sonnet` run is
  on `opus`.
- No request, no decision file and no packet holds a key, a stratum or a gold id. Each text is scanned before
  a subject sees it, and each extract is scanned after its run.
- Remit makes no model call. It runs each test with no model.
- Work stays in `tools/evals/design-fidelity/` and `reports/`. Nothing under `src/` or `tests/` changes. No
  agent closes or reopens an issue. No agent starts a headless model client.

## Work before the first run

- One agent on `opus` adds the arms A12, A12d, A12c and A12t to `tools/evals/design-fidelity/`. An agent on
  `sonnet` runs the type check and one smoke command.
- The coordinator adds the four arms to `X/glue.py`, and three stages to `workflows/ds-x-extensions.js`: one
  writes and checks the requests, one runs the arms, and one runs the writers of X10 and of K6 and K7. A
  script `X/read_pressure.py` gives each reading.
- **The harness uses `remit testgen` as it is, from this checkout.** The coordinator tried it on a copy of one
  banked project: `inspect` reads the project, and `init` gives a request and a binding for the runner of
  node. The suite is a `.test.ts` file, so the admission and the settle command of the harness take that
  name beside `.test.js`.

## Limits that are known before the runs

- **The held-out handoffs are read a third time.** The base trees are banked and the requests are new. The
  coordinator knows the totals of W4 and of X1 to X8.
- **A model picks the target and writes the request.** It picks the decision that it can push. The result
  holds for pressure of this kind, and not for each decision of a run.
- **The pressure is there by design.** The stage does not say how often a real later change pushes against a
  decision. In X6 the 34 later changes that a model wrote with no target broke none.
- **The record is short and the project is small.** `DECISIONS.md` holds 4 to 11 decisions, and 8 at the
  median. The stage does not test a long record in a large project, where a builder can miss a line of text.
- The author and the checker of a request are on the same model.
- The graders do not read the request. The report lists each target regression with the sentence of the
  request that touches it.
- The decisions come from the scripted operator of W4 and W5, and the builder is one model.
- With 24 targets, the stage sees only a large difference.
- **X10 has 5 points and no label.** Each test over a domain comes from a writer that works after the build
  and not from the building agent. The record does not test the cost of such a test inside a run.
- **Many decisions of these handoffs fix one value,** a colour or a size of the design. A domain adds
  nothing to them. The report says for how many decisions the approach applies.
- One question is not in this record: a request that reverses a decision openly, and if the record then
  shows the change.

## Cost, as an estimate and not a margin

| Part | Tokens |
|---|---|
| The arms in the tool | 3 M |
| Requests and checks for 34 targets | 6 M |
| The gate: 20 runs, with graders and readers | 13 M |
| Held out: 96 runs | 34 M |
| Held out: 96 second graders and 96 request readers | 14 M |
| The writers of a test over a domain: 10 for X10 and 34 for K6 and K7 | 9 M |
| Total | 79 M |

A repeat of the gate adds about 15 M. **Budget: 100 M subagent tokens**, from the 231 M that are left of the
400 M of `X-extensions-record.md`. The coordinator stops and reports when a part does not fit.

## What the maintainer decides before this record is fixed

1. The gate, the margins and the table of outcomes stay as written, or change.
2. The held-out handoffs are read a third time, or the stage ends at the development handoffs with no label.
3. The budget is 100 M tokens.
4. One target for each run, or two. Two targets give 48 for each arm and cost about 45 M more. The rule of 6
   targets stays, so the stage then sees a difference of 12% of the targets and not of 25%.
5. X10 and the readings K6 and K7 stay in the record, or go. They cost about 9 M and add no builder run.
