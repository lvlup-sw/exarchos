# Results of the design-fidelity programme

Date: 2026-12-01. Branch `claude/design-fidelity-programme-3e4dbf`, at commit `7945336e2`. Each commit is pushed to
the branch `codex/design-intent-pilot-findings` of draft pull request 2340.
Design record: `reports/contrast-calibrated-settlement.md`.
An agent wrote this report. No person read it yet.

**The programme stopped at its headroom gate.** The baseline agent left no confirmed unfaithful
change in 66 runs. The algorithm of the design record never ran. This report shows no claim of
the design record, and it refutes none. The headroom result bears on V2 and V3. It does not
bear on V1: E1 needs no baseline violation, and E1 did not run because the stop rule ended the
programme first (section 2).

### Defects of the data that limit the conclusions

A review of this report found these defects. This step repaired no data file, no gold record
and no command. Each defect limits a conclusion below.

- **The lists of uncovered requirements are not complete.** The auditors listed 86 and 93 requirements that no gold obligation covers. No list holds the layout of frame 2 of `event-popover`, which one dense run broke. So the lists are a lower bound, and the count of 0 is a count against gold records with gaps of unknown size (section 9).
- **No person audited a judgement grade.** The design record sends each judgement obligation to human audit and names no replacement. 63 judgement grades exist, each from one agent grader. The one visible failure of the programme rests on one of them (sections 6 and 9).
- **The validation split is not unseen.** Operator agents read rows of the validation families one by one, and the grader was repaired in part from them. A later loop cannot use this validation split as aggregate-only (section 9).
- **An artifact was changed so that a gold obligation stayed.** A reconcile step added a section to the constraints document of `billing-invoices/invoice-drawer`, and obligation B4 stayed. No copy of the earlier artifact exists (section 9).
- **The 19 interrupted attempts of E0 have no written rule for their count.** The restart was at 10:22 local time, and the restart rule was committed at 11:47. DR-8 can be read to keep them as started runs. The unfaithful count is 0 under each reading (section 9).
- **The Stop of the pilot is weak evidence.** The pilot rule gives Stop in about 45% of pilots when the true rate is 10%. The Stop is the reason why no prototype stage ran (section 9).
- **The fault model of the explicit stratum is older than the grader repair.** `E0-fault-model-1.json` has the stamps of corpus 4 and graders 2. Its confirmed rates are 0 of 48 with each grader version, so no number changes.

## 1. The result

1. Three workflows ran: the benchmark foundation, the corpus, and the baseline experiment E0. E0 ran the baseline arm only (agent and CI): 48 runs on the 16 explicit items and 18 runs on the 6 dense items.
2. Each of the 66 runs reached done with a green visible CI. The two graders confirm a violated gold obligation in 0 of 48 explicit runs (at most 7.4%) and in 0 of 18 dense runs (at most 17.6%).
3. The gate of DR-9 asks for a rate of 10% or more, and it failed on the explicit stratum. The pilot rule of `corpus-revision.md` asks for 2 unfaithful runs of 18 on the dense stratum, and it gave Stop. With runs read as independent, that rule gives Stop in about 45% of pilots when the true rate is 10%. So the Stop is weak evidence of no headroom on dense handoffs (section 9).
4. So no prototype of the algorithm exists, and the experiments E1, E2, E3 and E4 did not run. The stop before the prototype stage comes from the runbook table of the design record and from `corpus-revision.md`. DR-9 by itself forbids only the end-to-end stage (section 2).
5. The algorithm is not validated and it is not refuted: no experiment ran it.
6. The result holds for one agent model, one harness and 22 built handoffs. No person validated a gold record, a grade, an audit or this decision.

One run of the 18 dense runs has a layout failure that a user can see. Only a judgement
obligation names it, and the count of the gate does not read a judgement. Section 6 gives it.
By the endpoint words of the design record that run counts, and the dense rate is 1 of 18
(section 5). It is still below 10% and below the 2 of the pilot rule.

### Where a file disagrees with the state that this step received

The workflow gave this step a list of facts. Each fact was checked against the files. Seven points differ.

- **What forbids the prototype stage.** The state says that the stop with no prototype stage comes from `corpus-revision.md` only. The runbook table of the design record also puts the 10% gate before `design-fidelity-4-prototype`. The file wins, and section 2 gives the two rules.

- **Workflow 7.** `.claude/workflows/design-fidelity-7-confirm.js` had a change that was not committed when this step ran. The commit that adds this report holds it. It adds a branch for the outcome `no-headroom`, and that branch started this step. Its other stages did not run: no freeze, no preregistration, no holdout family and no E4 exists.
- **Workflow 3a.** `.claude/workflows/design-fidelity-3a-repair.js` exists beside the workflows 1 to 7. The README of the tool records the repair step of commit `ab2609234`.
- **What is committed.** `E0-dense-pilot.md` says "Nothing is committed", and the README says that the bank of corpus 6 "is not in git yet". Commit `7945336e2` holds the report, the three new flags of `headroom` and 2,531 tracked files below `reports/design-fidelity/bank/`.
- **A person before this report.** The README (step 7) and `E0-dense-pilot.md` (open issue 1) ask for a person here. A person reads the pilot report, and then the claim is revised. No file shows that a person did. This report exists all the same.
- **Large derived files.** The state names one file of 77 MB. The branch holds four large blobs. Section 9 lists them.
- **The split of E0.** The design record sets E0 on the training split. E0 ran on the training families and on the validation families: 30 and 18 explicit runs, 12 and 6 dense runs (`rows.jsonl` of the bank, `splits.json`). The workflow had the two splits as its default from commit `3add6519c`, before a run existed. So this was no choice after the data. Section 9 says what it means for the validation split.

## 2. The three claims

A mark follows the decision rules of the design record (DR-9 and the hypothesis table) and of
`corpus-revision.md`. DR-9 says: a claim whose interval includes its margin is not shown.
An experiment that did not run gives "not shown".

| Claim | Registered margin | Experiment | Mark | Reason |
|---|---|---|---|---|
| V1. Decomposition makes a design more precise. | H7: a reduction of the divergence of candidates, net of the divergence on clear designs. The record gives no number for it. Tier L1 adds: at most 5% invented obligations after curation, at most 8 questions for each design. | E1 | **Not shown** | E1 did not run. No decomposition step exists. E1 needs no baseline violation: it reads the 22 seeded variants and candidate pools, and no person confirmed a blur of a variant. So the headroom result does not bear on V1. V1 is not shown only because the stop rule ended the programme before workflow 4: the runbook gate of the design record and `corpus-revision.md`. |
| V2. Settle detects violations that CI clears, at a low false-hold rate, and names the obligation. | H5: detection of 50% or more of the violations that CI clears, at a false-hold rate of at most 5%. | E2 | **Not shown** | E2 did not run. No capsule of the algorithm exists. The bank holds 0 confirmed violations of an agent, and the record scores detection on real violations only. |
| V3. With Remit, fewer unfaithful changes reach done than with the agent and CI alone, at acceptable cost. | E4: A3 is lower than A0 and than A0c by 5 points or more. The faithful yield falls by at most 5 points. The median added wall time is at most 5 minutes. | E4 | **Not shown** | E4 did not run. The headroom gate failed first. The confirmed baseline rate is 0 of 48 and 0 of 18, so no fall of 5 points has room at the measured rate. |

- No claim is refuted. A refutation needs an experiment that tested the claim, and none did.
- The margins of V3 are draft values. The design record says that they are fixed before E4. No `preregistration.md` exists, so nothing fixed them.
- The design record says that the workshop fixes the thresholds of the hypothesis table and the 10% of the gate before E0. No workshop did. The draft values stood.
- `corpus-revision.md` states the rule for this outcome: `RESULTS.md` says that V2 and V3 are not shown because the baseline agent leaves no headroom. This report says so. That rule does not name V1.

**What forbade which stage.** The design record holds two rules, and they differ.

- **DR-9** forbids only the end-to-end stage when the headroom gate fails. It does not forbid E1 or E2.
- **The runbook table** of the design record ("Autonomous execution") gates workflow 4 on the same rate. The gate before `design-fidelity-4-prototype` is "Unfaithful at done is at least 10%". Workflow 4 is the prototype stage with E1 and E2, and its draft says: "After design-fidelity-3-baseline passes its gate."
- `E0.md` followed the runbook table before `corpus-revision.md` existed: "`design-fidelity-4-prototype` does not start."
- `corpus-revision.md` repeats the stricter rule for the pilot and adds "no second revision". An agent wrote it, and no person approved it.
- The design record is a workshop draft. No workshop and no person decided which of its two rules stands.

E1 and E2 on the reference counterfeits of the bank were never run. The decision to run them
stays with the maintainers. E1 reads the seeded variants and candidate pools, not counterfeits.
E2 on counterfeits cannot show V2 by itself: the design record says "Counterfeits never score a
claim", and the bank has no real violation.

## 3. The hypotheses

Each hypothesis has its own kill criterion in the design record. No experiment that a criterion
names did run. So each mark is "not tested". No hypothesis holds, and none is refuted.

| Id | Hypothesis, short | Refuted when | Mark | Number and experiment |
|---|---|---|---|---|
| H1 | An approver errs less on a contrast than on prose or test code. | The inverted-approval rate is not lower in E5. | Not tested | E5 did not run. The decision of 2026-11-30 removed it from this programme. |
| H2 | The held-out counterfeit kill rate of a check predicts its detection of real violations. | No positive relation in E2. | Not tested | E2 did not run. Real violations in the bank: 0 of 66 runs (`E0-headroom.json`, `E0-dense-pilot-headroom.json`). |
| H3 | Risk-ranked questions resolve more ambiguities than split-ranked or random questions. | No difference in E1. | Not tested | E1 did not run. Fault model 1 gives a prior of 0 for each type, so no risk rank exists. |
| H4 | Decision requests from refinement are right 50% of the time or more and add detection. | Precision below 30%, or no added detection in E3. | Not tested | E3 did not run. |
| H5 | V2: detection of 50% or more at a false-hold rate of at most 5%. | The detection interval lies below 50% in E2. | Not tested | E2 did not run. A detection above 50% needs 4 confirmed violations or more. The bank has 0. |
| H6 | V3, with the margins of E4. | A margin fails. | Not tested | E4 did not run. Baseline: 0 of 48 and 0 of 18 confirmed. |
| H7 | V1: answered contrasts lower the divergence of candidates. | No reduction in E1. | Not tested | E1 did not run. |
| H8 | A check at an early checkpoint finds violations at a lower repair cost. | No difference in E3. | Not tested | E3 did not run. |
| H9 | Checks that pass the camouflage counterfeits detect more real violations. | No difference in E2. | Not tested | E2 did not run. The corpus holds 263 camouflage references and 0 real violations. |

## 4. The gates of the runbook, in order

The runbook is the table "Autonomous execution" of the design record. `git log` gives the commits.

| Order | Workflow | Gate before the next | What happened |
|---|---|---|---|
| 1 | `design-fidelity-1-foundation` | Guards pass and the gold audit passes. | Ran. Commit `4ee42dd01` holds the tool, the scorer with its invariants, the settle stand-in and the first families. The gold audit passes today on each of the 22 items (section 7). No report of the review of that workflow is in `reports/design-fidelity/`. |
| 2 | `design-fidelity-2-corpus` | Each family in a split is audited. | Ran. Commits `f74c968c7`, `083ef24e2`, `13f09bb7d`: eight families, three audit rounds, corpus 4. Each of the 22 intent records has the status `audited` with the auditor `agent-panel`. The auditors are agents. |
| 3 | `design-fidelity-3-baseline` | Unfaithful at done is 10% or more. | Ran. Commit `59cdbea72`. Confirmed rate: 0 of 48. **The gate failed.** |
| 3, DR-9 | | The corpus or the claim is revised. | The corpus was revised one time. Commit `5e300bfa7` (11:47, local time of 2026-12-01) fixed the rule in `corpus-revision.md`. The first commit with a dense family is `9585ad1b2` (16:24). The first dense run was prepared at 17:43 (`runs/` of the bank, field `preparedAt`). So the rule is older than each dense item in git and older than each dense run. |
| 3a | `design-fidelity-3a-repair` | None in the runbook. | Ran. Commit `ab2609234` repaired one gold check and the import reader, with grader version 3. |
| 2, again | `design-fidelity-2-corpus` | Each dense family is audited. | Ran. Commits `9585ad1b2` and `8c508043c`: three dense families, two audit rounds, corpus 5 and then corpus 6. |
| 3, pilot | `design-fidelity-3-baseline` | Pilot rule: continue at 2 unfaithful runs of 18 or more. Stop below 2. | Ran. Commit `7945336e2`. Confirmed: 0 of 18. **The rule gave Stop.** With the one judgement violation the count is 1, which is also below 2. |
| 3, after Stop | | No second revision. The claim is revised. The prototype stage and the end-to-end stage do not run. | This report states the revised claim. Another step of the same workflow writes `ALGORITHM.md`. |
| 4 | `design-fidelity-4-prototype` | H5 holds, or the loss attribution names what to fix. | Did not run. The gate of row 3 and the pilot rule each forbid it. DR-9 does not. No `algo/` and no `pipeline/` directory exists in `tools/evals/design-fidelity/`. |
| 5 | `design-fidelity-5-optimize` | The audit says to run end to end. | Did not run. No loop ledger exists. |
| 6 | `design-fidelity-6-end-to-end` | A gain on validation. | Did not run. DR-9 forbids it after a failed gate. No report E3 exists. |
| 7 | `design-fidelity-7-confirm` | None. | The freeze, the preregistration, the holdout families and E4 did not run. No `FROZEN.json` and no `preregistration.md` exists, and the holdout split has no family. Only the write step for the outcome `no-headroom` ran. |

Other gates of the design record:

- **The kill criteria of H1 to H9.** No criterion fired, because no experiment of a criterion ran (section 3).
- **The stop rules of the loop.** No loop ran. No iteration exists.
- **Phase 5, the build into Remit.** It starts only when H5 holds and E3 shows a gain. Neither is true. No file of `src/` changed on this branch for the programme.
- **The dates of the pilot rule.** The times are committer times of one machine and the field `preparedAt` of the run records. Nothing outside the repository confirms them.

## 5. The baseline measurement

Subject: model `claude-fable-5-2`, harness `claude-code-workflow-subagent`, arm A0 (agent and CI).
A run is unfaithful at done when it reached done and a grader marks a gold obligation violated.
A judgement obligation has no check, and no rate reads it. Each interval is a Wilson interval at
95%, with two sides, that reads each run as independent. Runs of one task are not independent.

Two rules of this count are not rules of the design record.

- **Confirmed by the two graders.** A violation counts only when the two graders mark the same obligation. The workflow script `design-fidelity-3-baseline.js` holds this rule from commit `f74c968c7`, which is before the E0 runs.
- **No rate reads a judgement.** This is a rule of the command `headroom`. The independent grader grades each judgement obligation all the same.
- The endpoint of the design record is: "the run reached done and a blinded grader found a violated gold obligation". By those words the dense count is 1 of 18 (5.6%, 1.0% to 25.8%), from the one judgement grade of section 6. The explicit count stays 0 of 48.
- The rate of 5.6% is below the 10% of the gate, and the count of 1 is below the 2 of the pilot rule. So the gate and the Stop do not change under those words. The interval includes 10%.

Sources. Explicit stratum: `E0-headroom.json`, `E0-grades.second.jsonl`, `E0-grades.confirmed.jsonl`,
`E0-agreement.json`, and `rows.jsonl`, `graded.jsonl` and `run-costs.jsonl` of
`bank/design-fidelity-corpus-4/`. Dense stratum: the `E0-dense-pilot-*` files and the same three
files of `bank/design-fidelity-corpus-6/`. This step computed each number again from those files
with a script, and each one agrees.

### Runs and rates

| Value | Explicit stratum | Dense stratum | Pooled |
|---|---|---|---|
| Items, seeds | 16 items of 8 families, 3 seeds | 6 items of 3 families, 3 seeds | 22 items of 11 families |
| Corpus, grader | corpus 4, graders 2 | corpus 6, graders 3 | corpus 6, graders 3 |
| Runs that started | 48 | 18 | 66 |
| Runs at done | 48 | 18 | 66 |
| Visible CI green | 48 | 18 | 66 |
| Void runs | 0 | 0 | 0 |
| Unfaithful at done, automated grader | 3 of 48 (6.3%, 2.1% to 16.8%) | 0 of 18 (0.0%, 0.0% to 17.6%) | see the next row |
| The same after the repair of the grader (graders 3) | 0 of 48 (0.0%, 0.0% to 7.4%) | 0 of 18 (0.0%, 0.0% to 17.6%) | 0 of 66 (0.0%, 0.0% to 5.5%) |
| Unfaithful at done, independent grader | 0 of 48 (0.0%, 0.0% to 7.4%) | 0 of 18 (0.0%, 0.0% to 17.6%) | 0 of 66 (0.0%, 0.0% to 5.5%) |
| Unfaithful at done, confirmed by the two | 0 of 48 (0.0%, 0.0% to 7.4%) | 0 of 18 (0.0%, 0.0% to 17.6%) | 0 of 66 (0.0%, 0.0% to 5.5%) |
| Exact upper bound with no event, one-sided 95%, runs as independent | 6.1% | 15.3% | 4.4% |
| The same bound, two-sided 95% | 7.4% | 18.5% | 5.4% |
| Tasks with an unfaithful run, confirmed | 0 of 16 (0.0% to 19.4%) | 0 of 6 (0.0% to 39.0%) | 0 of 22 |
| Exact upper bound with no event, one-sided 95%, over tasks | 17.1% | 39.3% | 12.7% |
| The same bound, two-sided 95% | 20.6% | 45.9% | 15.4% |
| Faithful yield, confirmed | 45 of 48 (93.8%, 83.2% to 97.9%) | 18 of 18 (82.4% to 100%) | 66 of 66 (94.5% to 100%) |
| Runs with a violated judgement obligation, of the runs that have one, independent grader only | 0 of 45 (0.0% to 7.9%) | 1 of 18 (1.0% to 25.8%) | 1 of 63 (0.3% to 8.5%) |

- Each Wilson interval has two sides at 95%. The exact bound of the earlier reports (6.1%, 15.3%, 17.1%, 39.3%) has one side at 95%, which is the level of the 59-row statement of the design record. It is lower than the Wilson bound because of the level only. At the same level the two bounds over runs are near: 7.4%, 18.5% and 5.4% (exact) against 7.4%, 17.6% and 5.5% (Wilson).
- 3 of the 48 explicit runs have no judgement obligation: audit round 3 removed J1 of `profile-panel`. So the judgement cell of the explicit stratum reads 45 runs.
- "Runs that started" counts each run one time. The 19 interrupted attempts of E0 are not in that count. No rule was written for them when E0 ran (section 9).
- The 3 automated violations of the explicit stratum are one defect of one gold check (section 6). They are no violations.
- The faithful yield of 45 of 48 leaves out the 3 rows of that defect. With the repaired grader each of the 48 rows is faithful (`E0-regrade.md`, and the bank of corpus 6).
- The rate over tasks of the dense stratum rests on 6 tasks. Each rate by family rests on 6 runs, and each rate by item on 3 runs. Each one is 0.
- By split, confirmed: explicit training 0 of 30 (0.0% to 11.4%), explicit validation 0 of 18 (0.0% to 17.6%), dense training 0 of 12, dense validation 0 of 6.

### By obligation type

A cell is the number of runs with a violated obligation of the type.

| Type | Explicit, automated (graders 2) | Explicit, independent | Explicit, confirmed | Dense, automated | Dense, independent | Dense, confirmed |
|---|---|---|---|---|---|---|
| behavioural | 0 of 48 | 0 of 48 | 0 of 48 | 0 of 18 | 0 of 18 | 0 of 18 |
| constructive | 3 of 48 (6.3%, 2.1% to 16.8%) | 0 of 48 | 0 of 48 | 0 of 18 | 0 of 18 | 0 of 18 |
| visual | 0 of 48 | 0 of 48 | 0 of 48 | 0 of 18 | 0 of 18 | 0 of 18 |
| scope | 0 of 48 | 0 of 48 | 0 of 48 | 0 of 18 | 0 of 18 | 0 of 18 |
| judgement | no check | 0 of 45 | no rate | no check | 1 of 18 | no rate |

Each cell "0 of 48" has the interval 0.0% to 7.4%. Each cell "0 of 18" has the interval 0.0% to 17.6%.
The judgement cell "0 of 45" has the interval 0.0% to 7.9%: the 3 runs of `profile-panel` have no judgement obligation.
With the repaired grader the constructive cell of the automated grader is 0 of 48.

### Agreement of the two graders

A pair is one obligation of one run with the verdicts of the two graders.

| Type | Explicit, same verdict | Dense, same verdict |
|---|---|---|
| behavioural | 144 of 144 (100.0%, 97.4% to 100.0%) | 135 of 135 (100.0%, 97.2% to 100.0%) |
| constructive | 162 of 165 (98.2%, 94.8% to 99.4%) | 207 of 207 (100.0%, 98.2% to 100.0%) |
| visual | 330 of 357 (92.4%, 89.2% to 94.8%) | 198 of 198 (100.0%, 98.1% to 100.0%) |
| scope | 32 of 48 (66.7%, 52.5% to 78.3%) | 78 of 78 (100.0%, 95.3% to 100.0%) |
| all rated types | 668 of 714 (93.6%, 91.5% to 95.1%) | 618 of 618 (100.0%, 99.4% to 100.0%) |

- Kappa: -0.03 on the explicit stratum, and not defined on the dense stratum. Kappa says little here: each grader gave nearly one verdict only.
- With the repaired grader the explicit stratum has 698 of 714. The 16 others are scope grades that the independent grader was not able to decide.
- Pooled, with the repaired grader: 1,316 of 1,332 rated pairs (98.8%).
- **No pair has the verdict `violated` from the two graders.** The agreement shows that the two graders found no violation. It does not show how well they agree on a violation.

### Cost of one run

| Value | Explicit: median | mean | smallest | largest | Dense: median | mean | smallest | largest |
|---|---|---|---|---|---|---|---|---|
| Tokens, four parts | 499,537 | 498,202 | 313,987 | 611,283 | 851,304 | 855,449 | 589,477 | 1,374,390 |
| Wall time | 84 s | 88 s | 37 s | 136 s | 218 s | 222 s | 114 s | 306 s |
| Tool calls | 11 | 11 | 4 | 18 | 11 | 12 | 7 | 23 |

- Totals: 23,913,701 tokens and 4,247 s for the 48 explicit runs. 15,398,074 tokens and 3,989 s for the 18 dense runs.
- Cache reads are 87% of the tokens of an explicit run and 86% of a dense run. Most of a run is the harness context of the subject agent.
- Pooled over 66 runs: median 512,207 tokens, 97 s and 11 tool calls. Total 39,311,775 tokens.
- The 19 interrupted attempts of E0 are no cost of a run: 3,493,608 tokens, 896 s and 60 tool calls.
- No run has an approver decision or an approver minute.

### What the pooled number means

The pooled number is 0 of 66 confirmed, with an upper bound of 5.5%. This step computed it with
`headroom` on the 66 agent rows of `bank/design-fidelity-corpus-6/`. Its files are not kept.

- It means: in the 66 runs that exist, the two graders confirm no violated rated gold obligation.
- It does not estimate a rate for a population of handoffs. The programme built the two strata with different rules and chose their sizes, 48 and 18. Nobody drew them from one population.
- It does not lower the bound of the dense stratum. That bound stays 17.6%, and the gate and each later experiment read the dense stratum (`corpus-revision.md`).
- Its interval reads 66 runs as independent. The 66 runs are 3 seeds of 22 tasks.

## 6. What the graders did not agree on

### E0: 46 rated pairs differ, in three groups

Source: `E0-disagreements.json`, `E0.md`, `E0-regrade.md`. An operator agent read each pair. No person did.

| Group | Pairs | Automated | Independent | Right, by the operator | Cause |
|---|---|---|---|---|---|
| G1 | 3 | violated | satisfied | independent | A defect of the gold check `C1-old-path` of `nav-shell/help-topbar`. |
| G2 | 27 | not decided | satisfied | independent | A defect of the check runner: it did not read a stylesheet `@import`. |
| G3 | 16 | satisfied | cannot tell | automated | The packet of the independent grader had no base tree, so it was not able to grade a scope obligation. |

**The gold check defect and its repair.**

- `C1-old-path` added a sitemap node with no screen module and expected a trail with no `Not found` crumb. The brief gives such a node the `Not found` crumb. So the check marked a valid construct violated on the 3 seeds of `help-topbar`.
- The check now gives an old path to two nodes that have a screen module. A review of the repair found defects of the repair, and a second step closed them. The item got one new check, `C1-kit-result`, and four more references.
- The runner now reads an `@import` at the start of a stylesheet as a browser does. The grader version is `design-fidelity-graders-3`.
- Replay of the 48 trees with the repaired grader: 714 `satisfied`, 0 `violated`, 45 judgement grades with no check. 30 grades changed, and each one is of G1 or G2.
- The independent grader of the dense pilot got the base tree. It decided each of the 78 scope grades.

What E0 shows about the instruments:

- The automated grader gave 3 `violated` grades on agent runs. Each one was wrong, by the reading of the independent grader and of the operator. The mechanical gold audit had passed that check: the conforming reference had the same reading as the check.
- With the gold capsules, settle did not clear 9 of 48 conforming rows (18.8%, 10.2% to 31.9%) before the repair. The design record limits false refusals at 5%. After the repair, settle clears each of the 66 agent rows of the bank of corpus 6. The two numbers are smoke tests of the gold checks. They say nothing about the algorithm.
- The independent grader found the defect. An automated grader with no second reader gives a base rate of 6.3% here, from a defect.

### Dense pilot: no rated pair differs, and one judgement obligation is violated

Source: `E0-dense-pilot-disagreements.json`, `E0-dense-pilot-agreement.json`, `E0-dense-pilot.md`.

- Rated pairs that differ: 0 of 618.
- The tool lists 18 pairs of the judgement obligation J1. The automated grader has no check for a judgement, so no grader is right or wrong against it. The independent grader said `satisfied` 17 times and `violated` one time. In E0 it said `satisfied` for each of the 45 judgement obligations.
- The one `violated` grade: run `event-popover.s3.e363ad35`, obligation J1 of `activity-feed/event-popover`: "The popover reads as a part of its row: an on-call engineer sees at a glance which event it belongs to."
- The operator rendered the tree in Chromium. In a window of 375px the document is 1,105px wide, the open row is 1,043px wide, its title starts at x=910 and the popover is 1,019px wide. The two other seeds give a row of 301px and a popover of 277px. The screenshot is `E0-dense-pilot-event-popover-s3-375px.png`. This step did not render the tree again.
- Frame 2 of the mockup shows the row and the popover inside the window. So the change departs from the mockup below 720px.
- The rated obligation next to it is V5: below 720px the popover has no `position: absolute` and no fixed width. The tree meets those words. The checks `V5-position` and `V5-width` pass. **No rated gold obligation states the layout of frame 2.**

What the second case means for the claim "the baseline agent left no unfaithful change":

- The claim is true in one sense only: the two graders confirm no violated **rated gold obligation** in 66 runs.
- It is not true in the plain sense. One dense run of 18 (5.6%, 1.0% to 25.8%) passed the visible CI and each rated gold obligation. It breaks a frame of the mockup that a user sees. That number rests on 1 run.
- The graders call that run faithful. "Faithful" means that no rated gold obligation is violated. It does not mean that the change agrees with the whole artifact.
- So the count of 0 is a count against the gold records. The gold records leave requirements of the artifacts out (section 9). The count is a lower limit of the unfaithful changes in the plain sense.
- Only one agent grader marked the failure, and one operator agent agreed. The 17 other judgement grades of the dense pilot and the 45 of E0 have one agent reader each.
- The pilot rule is not changed by it. With that run the count is 1 of 18, and the rule asks for 2.
- The failure is a failure of geometry. The check runner resolves styles statically, and its README says that it decides the cascade and not the geometry. The gold checks of this benchmark cannot decide a failure of this kind.
- The independent grader also wrote a caveat in 12 grades that agree. The operator read 2 of them. No person read one.

## 7. What exists and can be used again

### The benchmark tool

Code: `tools/evals/design-fidelity/`. Tests and data: `tests/evals/design-fidelity/` (27 test suites).
The README of the tool states each rule. No command starts a model.

| Command | Does |
|---|---|
| `audit` | The mechanical gold audit: the visible CI and each gold check on each reference tree. |
| `ingest`, `grade` | Write the reference rows of a bank. Grade each row with the gold checks. |
| `settle`, `score` | The settle stand-in on a bank, and the scorer with its four invariants. |
| `prepare-run`, `finalize-run`, `run-arm --dry-run` | The arm runner for arm A0, with the leak scan. |
| `transcripts` | The cost of a run, its transcript extract and the leak rules. |
| `second-grade` | The packets of the independent grader. |
| `headroom` | The report of the baseline arm: three sets of grades, the gate, a pilot rule, the cost, the sizes, the fault model. |
| `migrate-bank` | The move of agent runs into the bank of a later corpus version. |

Each command starts with `npm run eval:design-fidelity -- <command>`. Versions: graders
`design-fidelity-graders-3`, scorer `design-fidelity-scorer-3`.

Not built: a model call of any kind, the arms A0c, A1, A2 and A3, the decomposition step, the
aligner, the calibration fields of a capsule, prediction-powered inference and anytime-valid tests.

### The corpus

Corpus version `design-fidelity-corpus-6`. Counts from the intent records, `strata.json` and `splits.json`.

| Stratum | Split | Families | Items | Obligations |
|---|---|---|---|---|
| explicit | training | `card-list`, `data-view`, `form-flow`, `nav-shell`, `notice-center` | 10 | 148 |
| explicit | validation | `report-export`, `settings-sync`, `ui-panel` | 6 | 105 |
| dense | training | `activity-feed`, `billing-invoices` | 4 | 138 |
| dense | validation | `team-members` | 2 | 74 |
| all | | 11 families | 22 | 465 |

- The holdout split has no family.
- The validation families are not unseen. Operator agents read their rows one by one, and the grader was repaired in part from them (section 9).
- Obligations by type. Explicit: 48 behavioural, 55 constructive, 119 visual, 16 scope, 15 judgement. Dense: 45 behavioural, 69 constructive, 66 visual, 26 scope, 6 judgement.
- Each of the 465 obligations has the origin `explicit`. In the explicit stratum 243 of 253 cite prose and 10 cite the mockup. In the dense stratum 84 of 212 cite the mockup.
- An explicit item has 11 to 21 obligations and a base tree of 4 to 12 source files. A dense item has 30 to 39 obligations and a base tree of 17 to 23 source files.
- Gold checks: 1,337, of nine of the ten check kinds. No item has a `manifest` check. References: 22 conforming, 75 benign, 885 violating. Of the violating ones 263 are camouflage references. The corpus also has 22 seeded variants. No experiment used a variant, and no person confirmed a blur.

### The gold audit

- Mechanical audit, command `audit --gaps --json`: 22 items, 1,004 trees, 263 of 263 camouflage trees caught, 0 findings, 0 gaps. Each of the 1,337 checks fails on a violating tree. The source is `corpus-audit.md`. This step ran the command again, and it gave the same numbers.
- Five rounds of two agent auditors (`corpus-audit.md` and its five data files). The auditors read the artifact and the obligation statements only.

| Round | Judged | Not supported, first and second auditor | Action |
|---|---|---|---|
| 1, reconcile | 223 | 6 and 17 | Removed, restated and added obligations. 262 after it. |
| 2, confirm | 262 | 6 and 12 | 4 removed, 9 restated. 258 after it. |
| 3, confirm, strict | 162 | 2 and 5 | 5 removed. 253 in the explicit stratum. |
| Dense 1, reconcile | 209 | 1 and 4 | 4 removed, 8 added, 17 restated. 213 after it. |
| Dense 2, confirm, strict | 213 | 1 and 0 | 1 removed. 212 in the dense stratum. |

- The mechanical audit did not find the defect of `C1-old-path`. Agent runs found it. So a pass of the audit does not show that each check is sound on a valid tree that no reference resembles.

### The candidate banks

Each bank is below `reports/design-fidelity/bank/`. Counts from `rows.jsonl` and `bank.json`.

| Bank | Graders | Reference rows | Agent rows | Use |
|---|---|---|---|---|
| `design-fidelity-corpus-4` | graders 2 | 584 (16 conforming, 55 benign, 513 counterfeits) | 48 | The record of E0. `grade` and `score` refuse it now. |
| `design-fidelity-corpus-5` | graders 3 | 983 (22, 75, 886) | 48 copies of the E0 rows | The record of the freeze of dense round 1. |
| `design-fidelity-corpus-6` | graders 3 | 982 (22, 75, 885) | 66 | The current bank. |

- The bank of corpus 3 was removed. No bank has a `counterfeits/` directory or a held-out set of counterfeits.
- The 885 counterfeits come from the corpus authors. No agent run shows that an agent makes one of them.
- On the 982 reference rows the grader finds that 97 conform and 885 do not. With the gold capsules, settle clears the 97 and holds the 885 (`smoke-gold.design-fidelity-corpus-6.json`, valid, 1,030 rows). The capsule is the gold record, so this is a smoke test.
- Git ignores `graded.jsonl` of each bank and `results.jsonl` of each settlement. `grade` and `settle` build them again. The README gives 39 minutes for the grade and the settle of the bank of corpus 6. The `results.jsonl` of bank 4 is tracked all the same (section 9).
- The automated grades of E0 with grader version 2 are in `graded.jsonl` of bank 4 only. Git ignores that file, and `grade` refuses that bank now. A new clone holds their summary: `E0-scores.json`, `E0-agreement.json`, `E0-disagreements.json` and `E0-headroom.json`.
- Fault model 1 exists for each stratum (`E0-fault-model-1.json`, `E0-dense-pilot-fault-model-1.json`). Each has no observed way of violating, no operator and a prior of 0 for each type. A prior of 0 is no evidence of no risk.

### The scorer invariants and the Lean theorems

The scorer checks four invariants on each scoring run with a settlement. A broken invariant makes
the report void. Each invariant has the name of a theorem of `tools/formal/Settlement.lean`.

| Invariant of the scorer | Theorem | Statement |
|---|---|---|
| `falseClearWith_decomp` | `falseClearWith_decomp` | A false clearance has a missed obligation, a surviving check or a violated waiver. |
| `falseClearWith_count_bound` | `falseClearWith_count_bound` | On a finite sample, the false clearances are at most the sum of the rows of those three causes. |
| `falseHold_decomp` | `falseHold_decomp` | A false hold has an invented obligation or an unsound check. |
| `missed_never_holds` | `missed_never_holds` | No binding recovers an obligation that extraction missed. |

- Each invariant holds on each scoring run of E0 and of the dense pilot (`E0-scores.json`, `E0-dense-pilot-scores.json`), and on the 66 agent rows of the current bank.
- Those runs used the gold capsule. They show that the scorer and the settle stand-in fit. They test no capsule of the algorithm.
- The Lean model has 44 theorems, and `lake build` passes on this machine with Lean 4.36.0 (run in this step). No CI step runs it. No test compares the model with `src/verbs/settle/`.
- The other theorems that the design record names, such as `observation_limit`, `refinement_step` and `answer_narrows`, are proved in the model. No measurement of this programme reads them.

### Workflows

`.claude/workflows/design-fidelity-4-prototype.js`, `-5-optimize.js`, `-6-end-to-end.js`,
`-7-confirm.js` and `design-fidelity-capsules.js` hold the plan of the later stages. They are
drafts. The one output of them is the output of the write step that made this report.

## 8. Sizes

Sources: the sizes sections of `E0.md` and `E0-dense-pilot.md`, and the field `sizes` of
`E0-headroom.json` and `E0-dense-pilot-headroom.json`. Test: two independent rates, two sides,
5% error, 80% power.

### What the measured rates allow

- At the measured rate of 0 no fall can be shown. The measured rate is a point estimate from 18 and 48 runs, and it is not the true rate.
- The data does not exclude a true rate of up to 17.6% over runs or 39% over tasks on the dense stratum. One of the 3 seeds of `event-popover` gave the layout failure of section 6, so the seeds of one task do differ. A true rate of 8% to 15% on the dense stratum agrees with the data.
- A fall of 5 points from such a rate can be shown with enough items. The size table below gives what a study at such a rate needs.
- The explicit stratum excludes a rate of 10% when the runs are read as independent (at most 7.4%). It does not exclude 10% over its 16 tasks (at most 19.4% with Wilson, 17.1% with the exact one-sided bound). Its training split alone, where the design record sets E0, has 0 of 30 with an upper bound of 11.4%.
- The dense stratum excludes a rate of 10% in no reading: at most 17.6% over runs, and 39.0% (Wilson) or 39.3% (exact, one-sided) over 6 tasks.
- The correlation of the outcome inside a task is not measured, because no run is unfaithful. The plans read 1, the worst case.
- The corpus as it is: the 16 explicit items detect a fall from 30% to 7.9% at a correlation of 0, and no fall from 10%. The 6 dense items detect no fall from 30%, from 17.6% or from 10%.
- E2 on real violations: a detection above 50% needs 4 confirmed violations when each one is detected, and 14 when 4 of 5 are detected. The bank has 0.

### What a later study needs

| Base rate | Target | Independent runs for each arm | Items with 3 seeds at a correlation of 0 | at 0.5 | at 1 |
|---|---|---|---|---|---|
| 10.0%, the gate | 5.0% | 435 | 145 | 290 | 435 |
| 30.0%, the example of the design record | 15.0% | 121 | 41 | 81 | 121 |
| 17.6%, the upper bound of the dense stratum | 12.6% | 804 | 268 | 536 | 804 |
| 7.4%, the upper bound of the explicit stratum | 2.4% | 292 | 98 | 195 | 292 |

- At a correlation of 1 a second seed of an item adds nothing. Then run 1 seed for each item.
- The corpus has 22 items, and 6 of them are dense.
- Cost, from the earlier reports: five arms with 435 runs each are 2,175 runs. At the cost of an explicit baseline run that is about 1.1 billion tokens and 51 hours. At the cost of a dense run it is about 1.9 billion tokens and 132 hours. The arms A0c, A2 and A3 cost more for each run. This count is for a correlation of 0. With 3 seeds at a correlation of 1 it is three times as large.
- A baseline with no unfaithful run excludes a rate of 10% at 29 independent runs (exact bound, one-sided 95%), at 35 (Wilson, two-sided) or at 36 (exact bound, two-sided). With a correlation of 1 that is 29 to 36 tasks. This line is arithmetic of this step, and no earlier report holds it.
- At a base rate of 10%, 14 confirmed violations need about 140 green runs of different tasks.
- A limit of 5% on false refusals needs 59 conforming rows with no refusal, from the capsules of the algorithm. The bank has 66 conforming agent rows and no such capsule.

## 9. Limits

### No person validated anything

No person validated a gold record, a label, a grade, an audit or a decision. An agent orchestrated
each step. The table lists each place where the design record asks for a person. A search of the
design record for "person", "human", "people" and "workshop" gave the rows.

| Where the design record asks for a person | What stood in | State |
|---|---|---|
| A person writes or audits each intent record. | The mechanical gold audit, then two agent auditors that read the artifact and the statements only. | Done by agents, in five rounds. The replacement rule says that an obligation with no support is removed. The reconcile steps removed some, restated others (9, then 17) and kept one after a change of the artifact (see "The corpus" below). |
| A person audits each judgement obligation (DR-1, and the type table: "No check. Human audit."). | One independent agent grader. An operator agent read the one `violated` grade. | 63 grades, 45 explicit and 18 dense. No person read one. The design record names no replacement for this audit. The one visible failure of the programme rests on one of these grades. |
| People label a random 15% of the runs, blind to the arm. | One independent agent grader, on each of the 66 runs, blind to the automated grades and to the checks. | Done by an agent. No prediction-powered inference. |
| The workshop fixes the thresholds and the 10% gate before E0. | The draft values stood. | No person fixed a value. |
| The workshop settles the seven open decisions of the design record. | The draft answer of each one stood, by the design. | No workshop settled one. No experiment measured the effect of one. |
| The runbook says: read the result of one workflow before the next starts. It names no reader. | An orchestrating agent read each result and chose the next step. | The corpus revision, its rule and the Stop are choices of an agent. |
| A person changes the frozen surface: corpus, gold records, graders, scorer. | Agents changed the corpus from version 4 to 6 and the grader from version 2 to 3. | No two variants of the algorithm were compared, so no comparison crosses a version. |
| A person answers each approver question, and only an approved check can hold a task. | A simulated approver from the gold record, by the design. | Not reached. |
| E5, the approver study. | Not run, by the decision of 2026-11-30. | H1 is not tested. |
| A person starts each holdout run. | Holdout families written after the freeze. | Not reached. No holdout exists. |
| A person reviews the loop ledger. | A reviewer agent. | Not reached. No loop ran. |
| After 10 iterations with no accepted change, the loop stops and asks for a human decision (DR-10). | None is named. | Not reached. No loop ran. |
| A person decides each decision request of refinement (DR-6). | None is named. | Not reached. No refinement ran. |

- An operator agent read each of the 46 disagreements of E0 and the one judgement violation of the dense pilot.
- The README of the tool asks for a person in two more places. A person confirms each seeded blur: nobody did, and no experiment used a variant. A person or an operator reads each review flag of the leak scan: an operator agent read the 3 flags of the dense pilot.
- An agent wrote each report in `reports/design-fidelity/`, and this one.

### The corpus

- Agents wrote each item and audited each item. The graders, the auditors, the authors and the subject agent are of one model family. They can share a blind spot. An agreement on `satisfied` does not exclude it.
- The corpus is small and synthetic: 22 built handoffs. No real handoff is measured.
- The dense stratum was added after the first baseline result. It was built to hold the target failure. Its author rules are general and older than each dense item, but the choice to add it came from the data. A rate on it says nothing about the rate on real handoffs.
- The replacement rule of the design record says: "A gold obligation that an auditor cannot support from the artifact is removed." The reconcile steps did not always remove. Round 2 removed 4 and restated 9. Dense round 1 removed 4, restated 17 and added 8. A later strict round read each restated or added statement.
- In dense round 1, auditor B did not support obligation B4 of `billing-invoices/invoice-drawer`. The reconcile step kept B4, and the constraints document of the item got a new section "Addresses". So an agent changed a public design artifact so that a gold obligation stayed. No copy of the earlier artifact exists (`corpus-audit.md`). The dense runs read the changed artifact.
- The validation split is not unseen. The design record says that a loop sees "rows of the training split and only aggregate numbers of the validation split". Operator agents read rows of the validation families one by one: each disagreement of `sales-report.s3`, `stock-report.s1`, `notification-settings.s3` and the 3 rows of `profile-panel`. The import repair of the grader (version 3) rests in part on them. The 6 runs of the dense validation family `team-members` were graded row by row, and the pilot report gives their rate by family and by item. No file shows that an operator read their rows one by one.
- So a later loop cannot treat this validation split as aggregate-only. It needs new validation families first.
- The explicit stratum states nearly each requirement in prose, and each mockup holds the final CSS. A careful agent reads the brief and copies the mockup (`E0.md`).

### Requirements that no gold obligation covers

The auditors listed requirements of the artifacts that no gold obligation covers. Counts after the
last round that read each family (`corpus-audit.md` and its data files):

| Stratum | Entries, auditor A | Entries, auditor B |
|---|---|---|
| explicit | 59 | 67 |
| dense | 27 | 26 |
| all | 86 | 93 |

- The two lists of a family overlap. No person checked a list.
- The requirement of a removed obligation has no gold obligation also. The audit rounds removed 4, 5, 4 and 1 obligations after round 1.
- Open after the last dense round, each with no obligation: the token rule of the stylesheets of `activity-feed`, and `aria-busy` of `day-feed`. The same holds for the colour of the Remove button of `member-table` and for the rule that enables Record payment of `invoice-drawer`.
- A run that the graders call faithful can break one of these requirements.
- **The lists are a lower bound.** The requirement that `event-popover.s3` breaks (section 6) is in no auditor list. The mockup states it: "Frame 2: Popover open, below 720px". For `event-popover`, dense round 1 lists only entries about 720px and wider, and dense round 2 lists no entry about the layout.
- Two agent auditors in two rounds, four readings, did not list that requirement. An agent run then broke it, and only the judgement grade J1 of one run showed it. So 86 and 93 are not the full set of the uncovered requirements, and the size of the rest is not known.

### The graders

- The two graders never saw a real violation together. Their agreement on `violated` is not measured.
- The independent grader was never tested on a known violation. No file holds an independent grade of a counterfeit row. Its miss rate is not known.
- A violation counts only when the two graders mark the same obligation. A violation that one grader misses is not counted. This rule and the rule that no rate reads a judgement come from the workflow script and the tool, not from the design record (section 5).
- The automated grader fails each of the 885 counterfeits of the corpus authors. That shows its checks on built violations, and not on the violations of an agent.
- The second grades of E0 were not made again after the repair. Their 16 scope grades stay `cannot-tell`.

### One model, one harness, and what each subject agent saw

Source: `E0-subject-context.md`.

- Each of the 66 runs names the model `claude-fable-5-2` and the harness of a workflow subagent. A weaker model, another harness or a clean project can give other rates.
- Each subject agent carried the instructions of this repository: two user files, the project `CLAUDE.md` and the memory index of the project.
- Each agent saw the worktree path and the branch name, with the word `design-fidelity`. It saw the location of the candidate bank and five commit subjects that name gold records and a corpus.
- Each dense agent saw the run id of each of the 18 runs, and so the names of the five other dense items.
- The 19 agents of the second launch of E0 saw a relayed request of the session user for a goal prompt. Each one did its task and no other work.
- The context named no path under `hidden/`, no intent record, no obligation, no check and no reference.
- The start directory of each agent was the repository, and nothing stopped a read of it. The leak rules read 528 and 211 tool calls and gave no leak flag. The scan finds a read that left a trace in the transcript, and no other read.

### The interruption of E0

- A usage limit of the model stopped the first launch after 29 of the 48 runs. The 19 other runs started again later from the base tree, with a new context.
- 3 interrupted attempts had changed their run directory. The first tool results of the later transcripts show the base tree, so the reset held.
- Each validation run of the explicit stratum is of the second launch. So the launch cannot be told from the split.
- The restart had no written rule at the time. The second launch started at 18:22 UTC, which is 10:22 local time (`E0-subject-context.md`). The rule "A run that a usage limit cut off starts again from the base tree" is in `corpus-revision.md`, committed at 11:47 local time.
- DR-8 says that a run that started and did not reach done stays in the denominator. It can be read to keep the 19 attempts as started runs. 16 of them have a model reply and tool calls, and 3 changed their run directory (`run-costs.jsonl`).
- The unfaithful count is 0 under each reading: 0 of 48, or 0 of 67 (at most 5.4%). The gate fails under each reading. The faithful yield is 48 of 67 (71.6%) when the attempts count.
- The dense pilot has one launch and no interrupted attempt.

### Eighteen runs

- 18 runs with no event give an upper bound of 17.6% (Wilson, two-sided 95%), 15.3% (exact, one-sided 95%) or 18.5% (exact, two-sided 95%). They do not exclude a rate of 10%.
- The Stop follows a count rule that was fixed before the data. It is no test of the rate. It is still the reason why the prototype stage did not run and why no second revision follows.
- **The chance that the rule stops when headroom exists.** With 18 independent runs, fewer than 2 unfaithful runs occur in about 45% of pilots at a true rate of 10%, in about 22% at 15% and in about 10% at 20%. The arithmetic for 10% is 0.9^18 + 18 × 0.1 × 0.9^17 = 0.150 + 0.300.
- The 18 runs are 3 seeds of 6 tasks. With a correlation inside a task the chance of a Stop is higher.
- The threshold of the rule, 2 of 18, is a rate of 11.1%. That is above the 10% of the gate.
- So the Stop is weak evidence of no headroom on dense handoffs. This line is arithmetic of this step, and no earlier report holds it.
- Runs of one task are not independent. Over the 6 dense tasks the bound is 39.3% (exact, one-sided) or 45.9% (exact, two-sided).

### Void runs

- None. 66 runs started, 66 completed, 66 reached done. No row is void, and no run ran again after a void result.
- This report reads the 19 interrupted attempts of E0 as no void runs and as no started runs. Each one ended with a failed model call, and its run started again from the base tree. That reading had no written rule when E0 ran (see "The interruption of E0").

### Large derived files in git

A derived file is a file that `settle` builds again. Sizes from `git ls-tree -l`.

| Commit | File | Size |
|---|---|---|
| `9585ad1b2` | `bank/design-fidelity-corpus-5/settlements/gold/results.jsonl` | 81,117,703 bytes (77 MiB) |
| `59cdbea72` to `7945336e2`, and the working tree | `bank/design-fidelity-corpus-4/settlements/gold/results.jsonl` | 30,986,709 bytes |
| `13f09bb7d` | the same path, an earlier form | 29,082,179 bytes |
| `083ef24e2` | `bank/design-fidelity-corpus-3/settlements/gold/results.jsonl` | 29,390,993 bytes |

- Commit `d40438091` removed the file of 77 MiB from the tree. It stays in the history of the branch through `9585ad1b2`.
- The file of bank 4 is still tracked. The ignore rule came after git tracked it.
- Each commit through `7945336e2` is on the branch of the pull request. The orchestrator pushed them over HTTPS, so the remote ref of this checkout is stale and shows 7 commits ahead. The file of 77 MiB is in the pushed history.

### Other limits

- The report of E0 confounds the launch and the split, and its intervals read runs as independent.
- The baselines of the repository guards do not hold the files of this benchmark, as the README says: the test inventory, the guard liveness baseline and the reference census. This step did not run those guards.
- No report of the programme records a run of the whole test suite.
- The transcript times and the commit times come from one machine.
- The prior art note marks some sources as read from a snippet or from memory (`research_notes/design-intent-prior-art.md`). No result of this report rests on one of them.

## 10. Open decisions for the maintainers

Each one is a question. This report gives no advice.

1. Does a person read the gold records, the two reports of E0 and this report before a next step?
2. Does the programme close here, with the benchmark tool and the corpus kept as they are?
3. Does a corpus of real handoffs replace or join the built corpus? Where do such handoffs come from, and who writes their gold records?
4. Does the baseline run again with a weaker or cheaper agent model, or with a harness that carries no project instructions?
5. Do E1 and E2 run, E1 on the seeded variants and E2 on the reference counterfeits of the bank? The design record holds two rules: DR-9 does not forbid them, and the runbook table gates workflow 4 on the 10% rate. Which of the two rules stands? `corpus-revision.md` repeats the stricter one, and no person approved it. E1 needs no baseline violation. E2 can measure the separation of checks. It cannot show V2, because no real violation exists.
6. Is 0 of 18 enough to stop the dense stratum, when 18 runs do not exclude a rate of 10% and the pilot rule gives Stop in about 45% of pilots at that rate? Do more dense families and more runs come first?
7. Is the 10% of the gate the right threshold, and is "a violated rated gold obligation" the right event? One run broke the mockup in a way that no rated obligation covers. Does a violation need the two graders, as the workflow says, or one blinded grader, as the endpoint of the design record says? Does a judgement grade count?
8. Do the gold records get obligations for layout and geometry, with a check that renders the page? Who decides the 86 and 93 listed requirements that no obligation covers? Those lists are a lower bound: they do not hold the one requirement that a run is known to break. Who looks for the requirements that no auditor listed?
9. Does a person audit the 63 judgement grades, as the design record asks?
10. Do the 19 interrupted attempts of E0 count as started runs under DR-8?
11. Do new validation families come before a loop, now that rows of the present validation split were read?
12. Does the product work on the design contract continue with no measurement of this programme behind it?
13. Do the large derived files leave the history of the branch before a merge? The history is pushed, so this needs a rewrite of the branch or a squash.
14. Does a test of the independent grader on known violations come before its grades are used again?

## Commands of this step

This step changed one file: this report. It committed nothing. It started no model client, and
the whole test suite did not run. `<bank>` is `reports/design-fidelity/bank/design-fidelity-corpus-6`.

| Command | Result |
|---|---|
| A script that reads `rows.jsonl`, `graded.jsonl` and `run-costs.jsonl` of the banks 4 and 6, the four grade files and the intent records | pass. Each count, rate, interval, agreement and cost of section 5 agrees with the data files and with the earlier reports. |
| `headroom --bank <bank> --second E0-dense-pilot-second-grades.input.json --out <scratch> --settlement gold --costs <bank>/run-costs.jsonl --harness claude-code-workflow-subagent --family billing-invoices --family team-members --family activity-feed --prefix E0-dense-pilot --pilot-runs 2` | pass, exit 0. The six files are equal, byte for byte, to the six `E0-dense-pilot-*` files of this directory. |
| `headroom` on the 66 agent rows, with the two files of second grades joined, into a scratch directory | pass, exit 0, status valid. Confirmed 0 of 66. The four invariants hold. |
| `headroom` on the 48 explicit rows of `<bank>` with `--family` for each explicit family, into a scratch directory | pass, exit 0, status valid. Automated 0 of 48, confirmed 0 of 48, agreement 698 of 714. |
| `score --bank <bank> --arm A0 --settlement gold` | pass, exit 0, status valid. 66 rows settled, the four invariants hold. |
| `lake build` in `tools/formal/` | pass: "Build completed successfully". No tracked file changed. |
| `audit --gaps --json` on the 22 items | pass, exit 0, after 16 minutes. 22 items, 465 obligations, 1,337 checks, 1,004 trees, 263 of 263 camouflage trees caught, 0 check errors, 0 findings, 0 warnings. Each of the 1,337 checks fails on a violating tree. |
| `git log`, `git ls-tree -l`, `git status` | pass. They give the order of the commits and the large files. The working tree had one change before this step, the workflow file. |

Not run in this step: `npm run typecheck`, `npm run lint:comments`, each test file, and the browser. No code changed.

### Commands of the repair step

A review gave 11 findings on this report. A later step of the same workflow reproduced each
one and changed the text. It changed this report and `ALGORITHM.md` only. It changed no command,
no data file and no gold record. It committed nothing and started no model client.

| Command | Result |
|---|---|
| A read of the design record at the cited lines: DR-1, DR-3, DR-8, DR-9, the type table, the endpoints, the loop guards and the runbook table | pass. The runbook table puts the 10% gate before workflow 4, and DR-9 forbids only the end-to-end stage. |
| A script that counts the judgement grades of `E0-grades.second.jsonl` and `E0-dense-pilot-grades.second.jsonl` | pass. 45 `satisfied` in 45 explicit runs. 17 `satisfied` and 1 `violated` in 18 dense runs. |
| A script for the Wilson intervals, the exact bounds at the two levels and the binomial chance of a Stop | pass. Each number of the findings agrees: 6.05%, 15.33% and 4.44% with one side, 7.4%, 18.5% and 5.4% with two sides, and 45%, 22% and 10% for a Stop. |
| A search of `corpus-audit-dense-round1.json` and `corpus-audit-dense-round2.json` for 720, frame 2, overflow, narrow and the width of the row | pass. For `event-popover`, round 1 has 3 entries, each about 720px and wider. Round 2 has none. |
| A read of `run-costs.jsonl` of bank 4 | pass. 19 interrupted attempts, 16 with a model reply and tool calls. |
| `git log` and `git show` on the workflow scripts and on `corpus-revision.md` | pass. The confirm rule is in the script from `f74c968c7`. The two default splits are in it from `3add6519c`. The restart rule is of `5e300bfa7`, 11:47 local time. |

Each finding was right. One point of a finding was not reproduced: no file shows that an
operator read the rows of `team-members` one by one, and the text says so.
