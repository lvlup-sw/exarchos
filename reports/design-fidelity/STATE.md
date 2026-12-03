# State of the design-fidelity programme

Date: 2026-12-02. An agent wrote this record. It gives the state at and after commit `4b33315b1` of the
branch `codex/design-intent-pilot-findings` (draft PR #2340). Read it before `RESULTS.md`, which
describes the first pass only.

## Where the programme is

The programme has seven stages. The baseline stage ran two times and failed its gate each time.
No stage after the baseline ran. No run used the algorithm.

| Stage | Workflow | State |
|---|---|---|
| Foundation: tool, graders, scorer, proof | `design-fidelity-1-foundation` | Done |
| Corpus: 22 items, 465 gold obligations, audits | `design-fidelity-2-corpus` | Done (corpus 6) |
| Baseline, first pass: subject `fable` | `design-fidelity-3-baseline` | Done. Gate fails |
| Baseline, second pass: subjects `sonnet` and `opus`, clear handoff | `design-fidelity-3-baseline` | Done. Gate fails |
| Ambiguous handoffs: write and audit | `design-fidelity-2b-ambiguous` | Done (corpus 8) |
| Baseline on the ambiguous handoffs | subject runs of D1 and D2, graded in check C2 | Done. Gate passes |
| Prototype, optimize, end-to-end, confirm | workflows 4 to 7 | Not started |

## Results so far

The gate needs 10% of baseline runs to be unfaithful at done. A run counts when the mechanical
checks and the blind grader mark the same obligation.

| Subject | Runs | Confirmed by the two graders | Checks only | Blind grader only |
|---|---|---|---|---|
| `fable` | 66 | 0 | 0 | 0 |
| `sonnet` | 66 | 0 | 2 | 3 |
| `opus` | 66 | 0 | 2 | 2 |

- The gate reads the 18 dense runs of `sonnet`: 0 of 18. The upper bound is 17.6%, so 18 runs do
  not exclude a true rate of 10%.
- A report agent read each disputed run. It found a rated deviation in 3 `sonnet` runs and in
  1 `opus` run, and one more `sonnet` run with a layout fault that no rated obligation covers.
- Most of those deviations are in places where the handoff has two readings or the gold record
  has a gap.
- The three claims of the design record (V1, V2, V3) are "not shown". Hypotheses H1 to H9 are
  "not tested".

## After the baseline: differential settlement

On 2026-12-02 the maintainer approved a new design for the design contract. It is not validated.

- The proposal is `reports/differential-settlement/index.html`. Charter holds it as `art_9GVD7M923W9MN6FXSTYD28VRW0`.
- `tools/formal/Differential.lean` proves the four ledger guarantees: 39 theorems with no `sorry`.
- Epic #2356 tracks the work. It supersedes #2349 as workstream P of #2348, and #2349 is closed.
- Workstreams A to G of #2348 merged to `main` on 2026-12-02 (#2351, #2352, #2353). This branch is older than that merge.
- The next step of #2356 is experiment D0: a replay on the 198 banked runs with no new agent run.
- The stop rule: if D0 to D2 miss their margins, #2356 closes and #2349 reopens.

## Epic #2356 stopped at D1 and D2 (2026-12-02)

An agent ran the experiments of #2356 in the order of the epic. Each margin was fixed in a committed
record before its run. The stop rule of the epic applies: D1 and D2 miss their margins, so the work
stops and the report goes to the maintainer. No agent closed or reopened an issue.

| Experiment | Record | Result | Label |
|---|---|---|---|
| D0, replay on 198 banked runs | `reports/differential-settlement/D0-record.md` | 3 of 3 sites split, `sonnet` median 7.5 questions | shown, with limits in `D0.md` |
| D1, latent obligations split | `reports/differential-settlement/D1-D2-record.md` | `sonnet` 20.2% at `k=3`, 25.5% at `k=5` | refuted |
| D2, clear obligations stay quiet | the same record | `sonnet` 24.5% at `k=5` | refuted |
| D3, a failed row is a real violation | none | not run | not shown |
| D4, fewer unfaithful changes reach done | none | not run | not shown |
| D5, wrong answers | none | not run | not shown |
| D6, the sequential schedule pays in tokens | none | not run | not shown |

- The ambiguous handoffs are in corpus 8 (`design-fidelity-2b-ambiguous`, rounds `reconcile` and
  `confirm`): 6 handoffs, 47 latent obligations, 40 clear questions. The 60 runs of D1 and D2 are in
  bank `design-fidelity-corpus-8`, with the variant `ambiguous`.
- The main finding: blind runs rarely disagree on a latent obligation (6 of 47 for `sonnet` by the
  gold verdicts), and they often agree on a wrong reading (16 of 47). Each `sonnet` run violates a
  latent obligation by the automated grader. `reports/differential-settlement/D1-D2.md` has the detail.
- Nothing under `src/` changed. Slices L, D and R did not start. No product text claims differential
  settlement, so no claim was removed.
- No person validated the handoffs, the audits, the specs, the runs, the grades or the reports.

## Two checks after the stop (2026-12-02)

The maintainer chose two checks after the stop. Neither started a subject run. The margins are in
`reports/differential-settlement/checks-record.md`, and the report is `checks.md` beside it.

| Check | Result | Label |
|---|---|---|
| C1a, latent obligations that the flags of the blind extractors name | 53.2% (25 of 47), margin 70% | refuted |
| C1b, clear questions that the flags name | 2.5% (1 of 40), margin 10% | shown |
| C2, confirmed unfaithful changes at done on the ambiguous handoffs, `sonnet` | 100% (30 of 30), margin 10% | shown |

- C1 fails, because C1a fails. The blind reader still finds two times as many latent obligations as the
  pool of 5 runs (53.2% against 25.5%), with far less noise.
- C2 is the first passed gate of the programme. A second grader on `claude-fable-5-2` confirmed 92 latent
  violations in the 30 `sonnet` runs and 82 in the 30 `opus` runs. On the obligations that the handoff
  decides, the 60 runs have 1 confirmed violation.
- No `sonnet` run violates 26 of the 47 latent obligations. The flags name 13 of the 21 others.
- The choice of a fallback for #2356 stays with the maintainer. No agent closed or reopened an issue.
- On the request of the maintainer, an agent wrote revision 2 of the proposal (`reports/differential-settlement/index.html`,
  revision 6 of the Charter document). It replaces the pool sensor with a list of cells from the spec and readings. The operator
  answers before the one build, and again after it for each point that is still open. The maintainer approved it on 2026-12-02, with the first batch of its experiments: R0, R1 and D3r.
  No experiment tested it yet, and it starts no work in `src/`. Section 8 of the proposal has the order and the stop rule.

## Experiments of revision 2 (2026-12-02)

An agent runs the experiments of section 8 of revision 2 in the approved order: R1 and D3r, then R0.
The record of the first batch is `reports/differential-settlement/R-first-batch-record.md` (commit
`84bcc217c`). It was fixed before each run. The tool gained the cell layer, the clause ledger, the replay
D3r, the scripted operator, the arm `A0q` and phased transcripts, all under `tools/evals/design-fidelity/`.

| Experiment | Report | Result | Label |
|---|---|---|---|
| D3r, failed rows on the trees of the other subject | `reports/differential-settlement/D3r.md` | `sonnet` ledger 100% (80 of 80); the other direction 75.7% with no margin | shown |
| R1, latent obligations that the cells name | `reports/differential-settlement/R1.md` | 29.8% (14 of 47) against 53.2% of the reader alone; the cells and the C1 flags together 70.2% | refuted, so the cell layer is revised before R2 |
| R0, arm A0q on the six banked handoffs | `reports/differential-settlement/R0.md` | `sonnet` 42 confirmed latent violations against 92 of A0 (54.3% removed, stop line 80%); `opus` 75.6% removed | shown: the proposal continues |
| R2, open cells on 8 new handoffs | `reports/differential-settlement/R2.md` | R2a 78.0% (shown), R2c 11.5% (not shown), R2d median 48 questions against 12 (refuted), R2b not read | R2 fails: **the stop rule ends the proposal** |
| R3, R4 and D3 | none | not run, by the stop rule | not shown |

- The work directories, packets, keys and reader outputs are in `~/.local/share/remit-ds-r2/`, outside
  the repository.
- No test file was added, because the maintainer limited the work to `tools/evals/design-fidelity/`
  and `reports/`. A scratch script checked the new pure functions.
- New handoffs: 8 explicit items of `settings-sync`, `ui-panel`, `form-flow` and `card-list`, written and audited
  by Opus agents with `workflows/design-fidelity-2b-ambiguous-r2.js` (rounds `reconcile` and `confirm`, corpus 10):
  59 latent obligations and 52 clear questions.
- From 2026-12-02, on the maintainer's word, no subagent runs on `claude-fable-5-2`. D3r, R1 and R0 used it for
  second graders, matchers and operators.
- R2 failed, so the proposal ends by its stop rule. The report went to the maintainer. No agent closed or
  reopened an issue, and nothing under `src/` changed.
- No person validated a label, a clause, a row or a report of this section.

## The short list experiments (2026-12-02)

After the stop of revision 2 the maintainer approved a new record, `reports/differential-settlement/T-design-time-record.md`
(commit `aa6a706f3`). It tests a short list of 6 open points for each handoff, chosen by expected loss, and acceptance
criteria that the build can run. The proposal page (`index.html`, revision 15 of the Charter document) describes that design.

| Stage | Report | Result | Label |
|---|---|---|---|
| Stage 0, fit the triage on the six development handoffs | `reports/differential-settlement/T-stage0.md` | best triage 44.6% of the confirmed violations with one handoff held out, 58.7% in sample; the gate is 60% | none: **the gate fails, and the experiments stop** |
| T1 to T4 | none | not run, by the gate | not shown |

- The sensor of revision 2 gives 264 points on the six handoffs. 21 of them carry a confirmed violation.
- The triage covers 3 times what a random choice covers, and with 6 points what the fixed order covers with 12.
- No run started on the 8 new handoffs, so they stay held out. No code of the tool changed.
- From 2026-12-02 the agent on `claude-fable-5-2` is the coordinator only. Each subagent runs on Opus, Sonnet or Haiku.
- The next step is a decision of the maintainer. `T-stage0.md` lists four options.
- No person validated a point, a label, a match or the report.

## The guided decomposition experiments (2026-12-02)

The maintainer then proposed a hybrid: a skill that guides the agent through the decomposition of a design, kept
only where runs show that it helps, and a mechanical check that each approved point is in the code. The record is
`reports/differential-settlement/G-guided-record.md` (commit `7193ae491`). The maintainer approved G0 only.

| Stage | Report | Result | Label |
|---|---|---|---|
| G0, a replay of criteria on the 60 banked runs of A0q | `reports/differential-settlement/G0.md` | failed rows on a confirmed violation 0 of 5; answered pairs with a violation that have a failed row 0 of 17; a check reads 11.5% of the answered pairs | refuted: **the arm A7c does not run before a repair** |
| G1, the guides on the development handoffs | none | not started; the maintainer decides | not shown |
| G2 and G3 | none | not run | not shown |

- A clause from a value that a reader predicted does not resolve: the forms differ, an example does not run, or an
  example does not put the product in the condition of its point. D3r was precise because each value was observed.
- After the fact, with the two forms made equal, a check reads about half of the answered pairs, and it is still
  not precise. `G0.md` states this as an estimate with no label.
- No subject ran, and no code of the tool changed.
- The next step is a decision of the maintainer. `G0.md` lists five options.
- No person validated a point, an example, a row or the report.

## The autonomous search (2026-12-02)

The maintainer then asked for workflows that experiment and optimize with no stop for approval. The record is
`reports/differential-settlement/W-autonomous-record.md` (commit `2f6dda703`, with its changes before W4 in
`f198f33db`). The search ended on a protocol that passed each margin on the 8 held-out handoffs.

**The protocol (arm A8).** A skill text guides the questions of the building agent. The agent writes one test
for each answer. `diverge criteria-check` runs each test on the tree before the change, and a test that fails
there is proven. The agent builds until each test passes, and settle runs the tests on the final tree.

| Stage | Report | Result |
|---|---|---|
| W1, the skill text on the ask phase | `W-development.md` | reach 88.0% against 70.1% with a plain ask text |
| W2, a test from an answer on the reference trees | `W-development.md` | 46 of 47 tests pass the conforming tree and fail the violating one |
| W3, the protocol on the development handoffs | `W-development.md` | 9.6% of the latent pairs violated, against 17.9% for A0q |
| W4, the confirmation on the 8 held-out handoffs | `W4.md` | N1 to N5 **shown**: A8 0.6% (1 of 177), A0q 2.8%, A0 25.4%; 0 of 110 points with a proven test violated |
| W5, both arms on the development handoffs with the final operator | `W4.md` | A8 5.3%, A0q 9.6% |

- N1 passes on 1 event against 5 (exact test, p = 0.21). The two asking arms are not separated.
- The operator of R0 gave a fixed answer text. With the audit question beside each answer, A0q falls from 17.4%
  to 9.6% on the development handoffs. `operator-answer --packet` adds the question.
- New in the tool: `diverge criteria-check`, the arm `A8`, a directory option of `phased-finalize`, the guides
  under `tools/evals/design-fidelity/guides/`, and the workflows `ds-w1-ask-optimize.js`,
  `ds-w2-bind-optimize.js` and `ds-w3-protocol.js`. Agents on Opus wrote the tool code.
- The bank of corpus 10 holds the new rows: 48 of A8 and 36 of A0q on the development handoffs and the held-out
  ones for `sonnet`, 24 of A0 on the held-out ones, and 16 for `opus`. Two rows of A8 are void and have a rerun.
- About 151 M subagent tokens. Nothing under `src/` changed. No agent closed or reopened an issue.
- The proposal page (`index.html`) describes this protocol as revision 4.
- No person validated a question, an answer, a test, a grade or a report. The author in each run is a script.

## The extension stages (2026-12-02)

The maintainer approved `X-extensions-record.md` on 2026-12-02. Ten stages ran with no stop for approval.
`differential-settlement/X-summary.md` gives each outcome, and each stage has a report `X1.md` to `X8.md`.

| Stage | Outcome |
|---|---|
| X1, held out | **Shown.** A plain builder with the decisions of an A8 run as text: 3 of 177, 1.7%. With the tests also: 2 of 177. `haiku` with both: 1 of 177, against 44 of 177 for its plain build |
| X2, development | Approval does not stay. The written answers fall from 7.5 to 3 or 4, and each of two runs misses one half of the rule |
| X3, development | No class of question meets the rule to prune |
| X5 | The agenda does not stay: 8.5% against 5.3%. A proven test constrains 74% of the changed lines at most |
| XC | Did not run, because no part stayed |
| X4, development | Gate not passed: a precedent leaves the count at 24 questions |
| X8, held out | **Shown.** The agent disputed 24 of 24 planted tests and 0 of 85 other tests |
| X6, held out | Not shown. A later change broke no earlier test with or without the tests in the tree |
| X7, development | No label. Two builders give the same product at three times the tokens |

- The tool has new commands: `diverge criteria-attribute`, `diverge scan-text` and `operator-answer --approve`,
  and the arms A8a to A11t. Agents on Opus wrote them. Nothing under `src/` changed.
- The glue is `differential-settlement/X/`, and the workflow is `workflows/ds-x-extensions.js`.
- About 169 M subagent tokens of 400 M were used.

## A later change under pressure, and a test over a domain (2026-12-03)

The maintainer approved `differential-settlement/X9-pressure-record.md` on 2026-12-03. The reports are
`X9.md` and `X10.md`.

| Stage | Outcome |
|---|---|
| X10, banked trees | Rule not passed. A test over a domain from `remit testgen` fails on 0 of 5 faulty points. The fault is in the answer, which gives one example of a rule |
| X9, development | **The gate failed two times, and the held-out arms did not run.** The bare builder lost 0 of 10 and then 2 of 10 target decisions. The banked test fails on the 2, and the arm with the decisions and the tests lost none |

- The code of the earlier change holds each decision, so a later builder keeps it. The two lost decisions
  are points where the design still states the other rule.
- The tool has the arms A12, A12d, A12c and A12t. `X/domain.py` runs a test over a domain with no model.
- About 20 M subagent tokens of the 100 M of this record were used.

## The ask on real changes, and a design against a decision (2026-12-03)

The maintainer asked for one workflow that runs the next stages with no coordinator, under a budget. The
record is `differential-settlement/Y-intent-record.md`. The maintainer did not read its rules before the
start. The reports are `Y2.md` and `Y1.md`.

| Stage | Outcome |
|---|---|
| Y2, 10 merged pull requests of this repository | **Shown.** The questions of the agent reach 27 of 33 latent recorded decisions with no guide, and 30 of 33 with a guide. The guide shows no gain |
| Y3, the same asks, no label | The default of the agent differs from the decision for 14 of the 30 reached decisions, and is the same for 11 |
| Y1, development | **The gate failed, and the held-out arms did not run.** The bare builder lost 1 of 13 decisions that two readers call a conflict with the design |

- Y2 has no build and no answer, and each handoff is written after the work. Its share is an upper bound.
- `Y2/sheet.md` lists 94 questions that match no recorded decision. Only the maintainer can mark them.
- The cause that X9 names for its two losses rests on one clear case. The readers of Y1 agree on one of the
  two.
- The workflow is `workflows/ds-y-autonomous.js`. `Y/auto.py` applies each gate and the budget with no
  model, and `Y/real.py` makes the cases of Y2. The tool has the arm A12m.
- About 25 M subagent tokens of the 70 M of this record were used.

## Where each record is

| Subject | File |
|---|---|
| Design under test | `reports/contrast-calibrated-settlement.md` |
| First pass, results and algorithm | `RESULTS.md`, `ALGORITHM.md` |
| First revision and its Stop | `corpus-revision.md` |
| Second revision: subjects and the ambiguous stratum | `corpus-revision-2.md` |
| Baseline of `fable` | `E0.md`, `E0-dense-pilot.md` |
| Baseline of `sonnet` and `opus` | `E0-subjects.md` and the `E0-subjects-*` data files |
| Tool, commands and a dated state log | `tools/evals/design-fidelity/README.md` |
| Bank of runs | `bank/design-fidelity-corpus-6/` |

## Next step by the fixed order

`corpus-revision-2.md` fixes the order. Steps 1 to 3 are done, and the gate of step 3 passes by check C2.
C2 read 30 runs and not 18, so the maintainer decides if step 4 starts.

1. Run `design-fidelity-2b-ambiguous` in the mode `reconcile`, then in the mode `confirm`.
2. Run the baseline on the 6 ambiguous handoffs with each subject: 18 runs for each.
3. Read the gate on the `sonnet` runs of the ambiguous stratum.
4. If the gate passes, add the arm A0q and make workflows 4 to 7 read a subject and a stratum.
5. If the gate fails, the report goes to the maintainer. No agent decides a third revision.

Before step 2, the Finalize prompt of `design-fidelity-3-baseline.js` must match the changed tool.
The model check is now part of each `finalize-run` call, and a run with no model record is void.

## Open items

- Three gold checks have a defect, and two statements have two readings. `E0-subjects.md` lists
  them. No one repaired them.
- Nine tests of `tests/architecture` fail on this branch. The cause is the tracked bank trees
  and two top-level directories that no contract declares. The maintainer did not decide this.
- A 77 MB derived file is in the pushed history of the branch (commit `9585ad1b2`).
- `RESULTS.md` and `ALGORITHM.md` do not cover the second pass. A later report must replace them.
- Each subject agent saw the repository and a relayed request that names the aim of the corpus.

## What no person validated

No person validated the items, the gold obligations, the grades of the blind grader or the
readings of the report agent. Agents did each audit.
