# Record: a later change that pushes against a decision (X9)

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
- The coordinator adds the four arms to `X/glue.py`, and two stages to `workflows/ds-x-extensions.js`: one
  writes and checks the requests, and one runs the arms. A script `X/read_pressure.py` gives each reading.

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
- **Two questions are not in this stage.** The first is a request that reverses a decision openly, and if the
  record then shows the change. The second is a guard for a test that binds one case of an answer.

## Cost, as an estimate and not a margin

| Part | Tokens |
|---|---|
| The arms in the tool | 3 M |
| Requests and checks for 34 targets | 6 M |
| The gate: 20 runs, with graders and readers | 13 M |
| Held out: 96 runs | 34 M |
| Held out: 96 second graders and 96 request readers | 14 M |
| Total | 70 M |

A repeat of the gate adds about 15 M. **Budget: 90 M subagent tokens**, from the 231 M that are left of the
400 M of `X-extensions-record.md`. The coordinator stops and reports when a part does not fit.

## What the maintainer decides before this record is fixed

1. The gate, the margins and the table of outcomes stay as written, or change.
2. The held-out handoffs are read a third time, or the stage ends at the development handoffs with no label.
3. The budget is 90 M tokens.
4. One target for each run, or two. Two targets give 48 for each arm and cost about 45 M more. The rule of 6
   targets stays, so the stage then sees a difference of 12% of the targets and not of 25%.
