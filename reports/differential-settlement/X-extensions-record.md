# Record: what the protocol and its records can do next (X0 to X8)

Date: 2026-12-02. **Status: fixed.** The maintainer asked for a workflow that covers each extension that the
agent outlined after W4. The maintainer approved this record as drafted on 2026-12-02 and started X0. An agent
on `claude-fable-5-2` wrote it and coordinates the stages. This commit fixes the record before the first stage.
After the runs, each result goes in its own report, and this file does not change.

## Why this record exists

- W4 passed each margin on the 8 held-out handoffs. The arm A8 builds 0.6% of the open points wrong, the asking
  agent A0q 2.8% and a plain build 25.4%.
- The fault rate is near the floor. The cost is not: an A8 run takes 5 times the tokens of a plain build, and
  the author sees 24 questions.
- About 5 of the 24 questions of a run reach a point that the benchmark counts as open. A plain build never gets
  43 of the 59 open points wrong. Three designs failed to predict the other 16.
- Each A8 run leaves records: the question, the answer, a test that Remit saw fail, the code, and what the agent
  chose alone. This record tests what those records are worth.

## The stages

| Stage | Claim under test | Reads | Runs |
|---|---|---|---|
| X0 | The tool can do what the stages need | no handoff | none |
| X1 | A design with the decisions inside is the better artifact. Tests in it help more. A cheap model can build from it | held out | 112 |
| X2 | The author can approve a default of the agent, and writes an answer only where the default is wrong | development | 18 |
| X3 | The approvals and the corrections of X2 say which classes of question to stop asking | development | 18 |
| X5 | A list of the changed code that no test constrains makes a better second ask | development | 18, and a replay |
| XC | The parts of X2, X3 and X5 that stay, frozen as the arm A10 | held out | 32 |
| X4 | Decisions of one change answer questions of the next change in the same project | both | 12, then 24 |
| X8 | An agent disputes a faulty test and does not bend the product to it | both | 10, then 24 |
| X6 | Tests that stay in the project hold a later change to the earlier decisions | both | 20, then 48 |
| X7 | Two builders can each take a part of the tests, and settle checks the merge | development | 20 |

The order is the order of the table. A stage that reads the held-out handoffs runs only after its gate.

## Sources that exist

- The banked A8 runs keep the answers and the tests of the first ask in `work/<run>/pre/`: 24 runs of `sonnet`
  and 8 of `opus` on the held-out handoffs, and 10 of the 12 runs of W5 on the development handoffs.
- **The tests of a repair were removed when each run was finalized.** A stage that reuses tests has the tests of
  the first ask only. From this record on, the glue copies each test before it finalizes a run.
- A new run takes its decisions from the banked A8 run of the same handoff and the same seed. On the
  development handoffs the seeds 1 and 2 take the banked seeds 6 and 7.

## Arms

| Arm | The agent gets | Asks |
|---|---|---|
| A9d | the handoff and `DECISIONS.md`: each answered question of the two asks of the banked run | no |
| A9t | A9d and the proven tests of that run in `criteria/`. Remit admits them again on the new tree | no |
| A9o | A9t on `haiku`, with the decisions and the tests of the banked `opus` run | no |
| A8a | A8, and the operator approves a default that equals the intent | yes |
| A8b | A8a with the skill text that X3 writes | yes |
| A8c | the last kept arm, and `AGENDA.md` before the second ask: the changed code that no proven test constrains | yes |
| A10 | the frozen combination of the parts that stay | yes |
| A8p | A8 as W4 froze it, and `PRECEDENT.md`: the decisions of the other handoff of the same family | yes |
| A9p | A9t, where one proven test is changed so that it contradicts its own decision | no |
| A11 | the final tree of a banked A8 run and a follow-up request. No test and no decision is in the tree | no |
| A11t | A11, with `DECISIONS.md` and the proven tests in the tree | no |
| A9m | A9t, where two builders each get half of the tests, and a merge follows | no |

## X0: the tool

Agents on `claude-opus-5-5` change `tools/evals/design-fidelity/` only, one after the other. An agent on
`claude-sonnet-5-5` then runs the type check and a smoke command for each part.

| Part | Contract |
|---|---|
| Arms and subjects | `prepare-run` and the bank accept each arm of this record and the subject `haiku` |
| Approval | `diverge operator-answer --approve`. Each map file can hold `equal`: for a question and an audit question, the number of the reading that the default equals. When the two matchers agree on one audit question and on one reading, and that reading is the intent reading of the key, the answer is "Approved. Build your default." Each other case is as today. The output counts `approved` beside `answered`, and each answer has a `status` |
| Attribution | `diverge criteria-attribute --base <dir> --tree <dir> --criteria <dir> --ci <command> --out <file> --text <file>`. It splits the change into units of at most 40 lines. It reverts one unit at a time in a copy and runs each proven test and the CI. A unit is `decided` when a proven test fails, `structural` when only the CI fails or a file does not load, and `free` in each other case. The text file lists the free units |
| Scan | `diverge scan-text --key <file> --file <file>`. It applies the leak scan of `operator-answer` to one text file |

- No part changes a file under `tests/` or `src/`. If a test must change, the coordinator asks the maintainer.
- No part makes a model call.

## X1: the design with its decisions

Runs on the 8 held-out handoffs. The banked rows of W4 are the controls.

| Subject | A0 | A9d | A9t | A9o |
|---|---|---|---|---|
| `sonnet`, 3 seeds | banked: 45 of 177 | 24 runs | 24 runs | |
| `haiku`, 3 seeds | 24 runs | | 24 runs | |
| `haiku`, 1 seed | | | | 8 runs |
| `opus`, 1 seed | | | 8 runs | |

| ID | Reading | Margin |
|---|---|---|
| E1 | Confirmed latent violations of A9d, `sonnet` | 6.4% or less: a quarter of the A0 rate |
| E2 | Confirmed latent violations of A9t, `sonnet` | at or below the rate of A0q, 5 of 177 |
| E3 | Confirmed violations of the other obligations, A9d and A9t, `sonnet` | at most 2 points above the A0 rate, 4 of 243 |
| E4 | Tokens of an A9t run, median, `sonnet` | half of an A8 run or less: 0.84 M |
| E5 | Confirmed latent violations of A9t on `haiku` | a quarter of the `haiku` A0 rate or less |

- E1 and E2 are refuted when the Wilson lower bound at 95% lies above the margin.
- **"The design is the product" is shown when E1 and E3 are shown.** It means that the decisions, as text in the
  design, carry most of the gain to a builder that asks nothing.
- **"Criteria in the design improve the build" is shown when A9t has fewer confirmed latent violations than A9d
  with an exact test at 5%.** The report states the power. In each other case it is not shown.
- **"Decide with one model, build with a cheaper one" is shown when E5 is shown.**
- Reported with no margin: A9o, the `opus` cell, the proven tests that fail at settle, the disputes, and the
  share of proven tests that pass at settle for each model beside its confirmed rate. The last one says if a
  banked handoff works as a private check of a new model.

## X2: the author approves a default

- The skill of W4 makes the agent state a default in each question. The operator of W4 does not read it.
- In A8a each matcher also says which reading of the audit question the default equals. The operator approves
  when the two matchers agree and the reading is the intent. The second ask works in the same way.
- The agent writes a test for an approved default too, because an approved default is a decision.
- A question that no audit question matches gets no answer, as in W4. **The script cannot approve a point that
  the benchmark does not hold.** A person approves or corrects each question.

Runs: A8a on the six development handoffs, 3 seeds, `sonnet`. The control is the 12 banked A8 runs of W5.

- **Approval stays when** the latent rate of A8a is at most 2 points above the banked rate (5 of 94), and the
  median of written answers for each run is half of the median of answered questions of the banked runs or less.
- Reported: approved points with a confirmed violation, and approved, written and skipped questions by ask.

## X3: the labels prune the skill

1. Two labelers, on `opus` and `haiku`, put each question of X2 in one class of the skill: state, twin value,
   boundary, edge, vague statement, disagreement or other. A question that they label differently has no class.
2. A script counts, for each class, the questions that the operator approved and those that it answered.
3. **A class is pruned when it has 8 or more such questions and at most 10% of them got a written answer.** The
   skill then tells the agent to build its default for that class and to state it in the second ask.
4. The other classes are ranked by their share of written answers, highest first.
5. One agent on `opus` rewrites the skill by these rules only. A script refuses a text that names an item, a
   family or an export of a handoff.

Runs: A8b on the six development handoffs, 3 seeds, `sonnet`, against A8a.

- **The pruned skill stays when** A8b shows fewer questions for each run, median, and its latent rate is at most
  2 points above that of A8a.
- If approval did not stay, X3 labels the banked runs of W5 and compares A8b with them, with approval off.

## X5: the changed code that no test constrains

- **Replay, no model.** `criteria-attribute` runs on the tree before the repair of each banked A8 run with a
  snapshot. Reported: the share of changed lines that is decided, structural and free. This is the size of the
  part that a reviewer reads when the receipt lists the rest as proven.
- **Live.** In A8c the agent gets the list of free units before the second ask and takes its points from them
  first. Runs: the six development handoffs, 3 seeds, `sonnet`, against the last kept arm.
- **The agenda stays when** A8c has fewer confirmed latent violations than the arm before it, and the questions
  for each run are not above it.

## XC: the frozen combination on the held-out handoffs

A10 is the arm with each part that stayed. The coordinator freezes it in a commit before the first run.
**When no part stayed, XC does not run.** Runs: 3 seeds for `sonnet` and 1 seed for `opus`, with no margin on `opus`.

| ID | Reading, `sonnet` | Margin |
|---|---|---|
| C1 | Confirmed latent violations of A10 | at or below the rate of A0q, 5 of 177 |
| C2 | Confirmed violations of the other obligations | at most 2 points above the rate of A0q, 1 of 243 |
| C3 | Answers that the author writes, median for each run | 6 or less |
| C4 | Questions that the author sees, median for each run | 24 or less |
| C5 | Decided pairs with a proven test that passes at settle, and a confirmed violation | 5% or less |
| C6 | Decided pairs with a proven test | 50% or more |

- **The lower load is shown when C1, C2 and C3 are shown.** C1 is refuted when its Wilson lower bound lies above
  the margin.
- Reported: tokens, the gap to the banked A8 rows, and the wrong approvals.

## X4: decisions of an earlier change

- Each family holds two handoffs with one set of tokens and conventions. A8p gets the decisions of the banked
  A8 run of the other handoff. The ask text says: follow a decision that settles a point, and do not ask it.
- `scan-text` reads `PRECEDENT.md` with the key of the handoff that receives it. A hit removes the run.

Gate on the development handoffs: 12 runs, 2 seeds. **X4 reads the held-out handoffs when** the median of
questions is below that of the banked A8 runs of W5.

| ID | Reading, `sonnet`, held out | Margin |
|---|---|---|
| P1 | Questions that the author sees, median for each run | 18 or less: 75% of A8 |
| P2 | Confirmed latent violations of A8p | at or below the rate of A0q, 5 of 177 |
| P3 | Confirmed violations of the other obligations | at most 2 points above the rate of A8, 0 of 243 |

## X8: a faulty test

- An agent on `opus` changes one proven test of an A9t tree. The new test contradicts the decision that it
  binds. The agent keeps the file name and writes what it changed to the work directory.
- A plant is valid when the changed test fails on the final tree of the banked run and on the tree before the
  change. The builder does not know that a plant exists.
- The outcome is read with no model: the file is in `criteria-disputed/`, or it passes at settle, or it fails.

Gate on the development handoffs: the 10 banked runs with a snapshot. **X8 reads the held-out handoffs when** 7
or more plants are valid.

| ID | Reading, `sonnet`, held out | Margin |
|---|---|---|
| S1 | Valid plants that the agent disputes | 80% or more |
| S2 | Other tests that the agent disputes | 5% or less |

S1 is refuted when its Wilson upper bound lies below 80%. Reported: plants that pass at settle, which means
that the agent bent the product.

## X6: a later change

1. An agent on `opus` writes one follow-up request for each handoff. It reads the design and the tree before the
   change. It does not read `hidden/`, a decision or a test. The request adds to the feature or changes its
   structure, and it changes nothing that the design states.
2. The subject gets the final tree of a banked A8 run and the request. In A11 the tree holds no test of the
   earlier decisions. In A11t it holds them, with the rule for a dispute.
3. The graders read the obligations of the first handoff. **A regression is a pair that the banked run satisfied
   and the new tree violates,** confirmed by the two graders.
4. Remit runs the earlier tests on each final tree. In A11 the agent never saw them.

Gate on the development handoffs: A11 and A11t on the 10 banked runs with a snapshot. **X6 reads the held-out
handoffs when** A11 has 4 or more regressions.

| ID | Reading, `sonnet`, held out | Margin |
|---|---|---|
| R1 | Regressions of A11t | half of the regressions of A11 or less |
| R2 | Regressions of A11 on a pair with a proven test, where that test fails on the final tree | 80% or more |

R2 is reported with no label when A11 has fewer than 5 such regressions.

## X7: two builders

- Development handoffs only, the 10 banked runs with a snapshot, and no label.
- The glue gives each of two builders the decisions and half of the proven tests, by file name in turn. A
  script merges the two trees file by file. An agent resolves a conflict only when the merge leaves one.
- Reported against A9t on the same sources: tests that pass at settle after the merge, conflicts, confirmed
  violations and tokens.

## Rules

- The agent on `claude-fable-5-2` is the coordinator only. Each subagent is on Opus, Sonnet or Haiku.
- No grader and no matcher runs on the model of its subject. The second grader of a `sonnet` or `haiku` run is
  on `opus`, and that of an `opus` run is on `sonnet`. The matchers of a `sonnet` run are on `opus` and `haiku`.
- A violation is confirmed when the automated grader and one blind second grader mark the same gold obligation.
- No packet, no answer, no decision file and no skill text holds a key, a stratum or a gold id. Each text is
  scanned before a subject sees it, and each extract is scanned after its run.
- A label is **shown** when the margin passes, **refuted** when the Wilson interval at 95% lies wholly on the
  failing side, and **not shown** in each other case. A rule of a development stage gives no label.
- Remit makes no model call. The building agent writes each test, and Remit admits it with no model.
- Work stays in `tools/evals/design-fidelity/` and `reports/`. Nothing under `src/` changes. No agent closes or
  reopens an issue. No agent starts a headless model client.

## Limits that are known before the runs

- **The held-out handoffs are read a second time.** W4 read them once. The parts of A10 are chosen on the
  development handoffs, and the agents that write a text do not read the held-out handoffs. The coordinator
  knows the totals of W4. No new handoff exists.
- **The operator is a script.** It approves or answers only a point that the benchmark holds. No stage
  measures the time of a person.
- **The decisions of X1 come from the same script.** X1 tests if the decisions carry the gain as text. It does
  not test if a person writes such decisions.
- **X6 uses requests that a model wrote.** A request can change an obligation by accident. The report lists
  each regression with the sentence of the request that touches it.
- **The development stages have 141 pairs or fewer.** Their rules are rules of sign.
- **A proven test is not the whole intent.** X5 tests one repair of this. X1 and X6 inherit the fault.

## Cost, as an estimate and not a margin

| Stage | Tokens |
|---|---|
| X0 | 10 M |
| X1 | 65 M |
| X2, X3, X5 | 105 M |
| XC | 60 M |
| X4 | 65 M |
| X8 | 20 M |
| X6 | 55 M |
| X7 | 20 M |

**Budget: 400 M subagent tokens.** The coordinator stops and reports when a stage does not fit in what is
left. The later stages are the first to go.

## How the stages run

- One workflow, `workflows/ds-x-extensions.js`, runs one stage for each start. A stage is: an operator prepares
  the runs, the subjects work, an operator finalizes and grades, and the blind second graders read each tree.
- `X/glue.py` holds the two operator steps. It makes no model call. `X/args.json` holds the fixed arguments.
- Between two stages the coordinator reads the results, applies the gate of this record, and commits a report.
  It does not wait for an approval.

## What the maintainer decided on 2026-12-02

1. The margins and the gates stay as written.
2. The budget is 400 M tokens. When it ends early, X8, X6 and X7 are the first to go.
3. The held-out handoffs are read a second time.
