# E0, dense pilot: the baseline arm on the dense stratum

Date: 2026-12-01. Workflow: `design-fidelity-3-baseline`, report step of the dense pilot. Corpus `design-fidelity-corpus-6`,
graders `design-fidelity-graders-3`, scorer `design-fidelity-scorer-3`. Design record: `reports/contrast-calibrated-settlement.md`.
The rule of this pilot is in `reports/design-fidelity/corpus-revision.md`, which was fixed before a dense run existed.
An agent wrote this report. No person read it yet.

## Scope

- This launch is the baseline arm A0 on the 6 items of the dense families `activity-feed`, `billing-invoices` and `team-members`,
  with 3 seeds each: 18 runs.
- Each number of this report reads the 18 rows of this launch only. The numbers of the explicit stratum are beside them, from `E0.md`.
- The decision of this report is the pilot rule of `corpus-revision.md`. It is not the gate of DR-9. The DR-9 rate is given beside it.

## Decision

**Stop.** The two graders confirm a violated gold obligation at done in **0 of the 18 runs**. The rule asks for 2 or more.

- The command printed `pilot: { continueAt: 2, runs: 18, voidRuns: 0, unfaithfulRuns: 0, decision: "stop" }`.
- No run is void, so no run ran again, and no void run stands in the 18 as not confirmed unfaithful.
- No confirmed violation exists. So no confirmed violation rests on a defect of a gold check or on a statement that the artifact
  does not support. The count with such cases is 0, and the count without them is 0. The two counts decide the same.
- One violation is not confirmed and is not in the count: the independent grader marks the judgement obligation J1 violated on
  `event-popover.s3.e363ad35`. The operator read the tree and agrees (see "The one violation of a judgement"). A judgement
  obligation has no automated grade, so the two graders cannot confirm it. If that run counted, the count would be 1 of 18.
  That is also fewer than 2. The decision is Stop with it and without it.
- The gate of DR-9, beside it: the confirmed rate of unfaithful changes at done is 0 of 18, below 10%. It fails too.
- What `corpus-revision.md` says for Stop: no second revision follows. The claim is revised. The prototype stage and the
  end-to-end stage do not run. `RESULTS.md` says that V2 and V3 are not shown because the baseline agent leaves no headroom, and
  `ALGORITHM.md` describes the design as not validated. This step wrote neither file.

A limit of the decision: 18 runs with no event give an upper bound of 17.6% (Wilson) or 15.3% (exact). So the pilot does not show
that the rate on dense handoffs is below 10%. The rule is a count rule that was fixed before the data, and the count is 0.

| Grades | Unfaithful at done, dense pilot | Tasks with an unfaithful run | Faithful yield | Rows not decided | Explicit stratum (`E0.md`) |
|---|---|---|---|---|---|
| Automated | 0 of 18 (0.0%, 0.0% to 17.6%) | 0 of 6 (0.0% to 39.0%) | 18 of 18 (82.4% to 100%) | 0 | 3 of 48 (6.3%), each one a defect of one gold check |
| Independent | 0 of 18 (0.0%, 0.0% to 17.6%) | 0 of 6 (0.0% to 39.0%) | 18 of 18 (82.4% to 100%) | 0 | 0 of 48 (0.0% to 7.4%) |
| Confirmed | 0 of 18 (0.0%, 0.0% to 17.6%) | 0 of 6 (0.0% to 39.0%) | 18 of 18 (82.4% to 100%) | 0 | 0 of 48 (0.0% to 7.4%) |

- Each rate is over the 18 runs that started. Each run reached done with a green visible CI.
- The intervals are Wilson intervals at 95%. They read each row as independent. The interval that resamples tasks is 0.0% to 0.0% for each set.
- **The rate over tasks rests on 6 tasks, fewer than 10.**
- Over all families, beside it: a run of `headroom` with no `--family` on the 66 baseline rows of the bank gives confirmed 0 of 66
  (0.0% to 5.5%), automated 0 of 66 and independent 0 of 66. It reads the E0 rows with the repaired grader. Its files are not kept.

## Commands

`<bank>` is `reports/design-fidelity/bank/design-fidelity-corpus-6`. The whole test suite did not run. No model client started. Nothing is committed.

| Command | Result |
|---|---|
| `settle --bank <bank> --name gold --gold` | pass, exit 0. 18 rows added, 1030 skipped. 18 cleared, 0 holds, 0 blockers. Smoke test only. |
| `headroom --bank <bank> --second E0-dense-pilot-second-grades.input.json --out reports/design-fidelity --settlement gold --costs <bank>/run-costs.jsonl --harness claude-code-workflow-subagent --family billing-invoices --family team-members --family activity-feed --prefix E0-dense-pilot --pilot-runs 2` | pass, exit 0, status valid. It wrote the six data files. Pilot decision: stop. Gate: fail. |
| `headroom` on the 66 rows, with no `--family`, into a scratch directory | pass, exit 0, status valid. Confirmed 0 of 66. The four invariants hold on 66 settled rows. |
| `score --bank <bank> --arm A0 --settlement gold` | pass, valid. 66 rows settled, the four invariants hold. Automated grades: 0 of 66 unfaithful. |
| `score --bank <bank> --arm A0` | pass, valid. Automated grades: 0 of 66 unfaithful, 66 faithful, 0 not decided. |
| `npm run typecheck` | pass |
| `npm run lint:comments` | fail on the first run: the header of `headroom.test.ts` had a paragraph of 8 sentences. Pass after the split of the paragraph. |
| `npx eslint tools/evals/design-fidelity tests/evals/design-fidelity` | fail on the first run, with the same finding. Pass after the split. |
| `npm run test:files -- tests/evals/design-fidelity/{headroom,agreement,sizes,fault-model,stats}.test.ts` | pass, 127 tests |
| `npx vitest run --project unit tests/evals/design-fidelity/cli.test.ts -t "the command line as an entry"` | pass, 4 tests. The 21 other tests of that suite did not run. |
| `playwright-cli` with Chromium on copies of the three `event-popover` trees, outside the repository | pass. It gave the sizes of "The one violation of a judgement". |

Built in this step, because the command lacked them: three flags of `headroom`.

- `--family <family>` limits the report to the rows of the named families. A family with no run of the arm is a wrong call.
- `--prefix <name>` names the data files. The default is `E0`, so a call with no prefix writes the files of `E0.md` as before.
- `--pilot-runs <n>` adds the decision of a pilot: continue when `n` runs or more are unfaithful with the confirmed grades.
- The code is in `tools/evals/design-fidelity/headroom.ts` and `cli.ts`, with 7 new tests in `tests/evals/design-fidelity/headroom.test.ts`.
- No gold record, no check, no grader and no scorer rule changed. No file of `src/` or `tools/formal/` changed.
- `E0.md` and each file with the prefix `E0-` are as before. `E0-subject-context.md` has the dated note of the finalize step, and this step added nothing to it.

## Proof invariants

`headroom` runs the scorer three times, one time for each set of grades. With `--settlement gold` each run reads the settle result of
each of the 18 rows. Each run reports `falseClearWith_count_bound`, `falseClearWith_decomp`, `falseHold_decomp` and
`missed_never_holds`, and each one holds. Each report is valid, so each number of this file comes from a valid report. A void report
gives no number: it has no rate, no gate verdict, no pilot decision and no fault model.

The gold capsule is the gold record itself. So the settle numbers are a smoke test and no result of the algorithm: 18 conforming
rows, 18 cleared, no false clearance, no false hold. In `E0.md`, 9 of 48 conforming rows were not cleared, before the repair of the two defects.

## 1. The independent grade and the agreement

- 18 of 18 rows have an independent grade: 636 grades, 635 `satisfied`, 1 `violated` and no `cannot-tell`.
- The input is `E0-dense-pilot-second-grades.input.json`, as the independent grader returned it. `E0-dense-pilot-grades.second.jsonl`
  holds the same grades as graded rows, with the evidence as the note.
- The automated grader gave 636 grades: 618 `satisfied`, 0 `violated` and 18 `undetermined`, with 0 check errors. Each
  `undetermined` grade is a judgement obligation with no check.

| Type | Pairs | Same verdict | Kappa | Differences | Explicit stratum (`E0.md`) |
|---|---|---|---|---|---|
| behavioural | 135 | 135 of 135 (100.0%, 97.2% to 100.0%) | not defined | none | 144 of 144, kappa not defined |
| constructive | 207 | 207 of 207 (100.0%, 98.2% to 100.0%) | not defined | none | 162 of 165, kappa 0.00 |
| visual | 198 | 198 of 198 (100.0%, 98.1% to 100.0%) | not defined | none | 330 of 357, kappa 0.00 |
| scope | 78 | 78 of 78 (100.0%, 95.3% to 100.0%) | not defined | none | 32 of 48, kappa 0.00 |
| all rated types | 618 | 618 of 618 (100.0%, 99.4% to 100.0%) | not defined | none | 668 of 714 (93.6%), kappa -0.03 |

- Kappa is not defined in each row. Each grader gave the one verdict `satisfied` for each rated obligation, so the agreement by chance is 1.
- The agreement says that the two graders found no violation. It does not say how well they agree on a violation: no cell holds one.
- The second grader of this launch had the base tree in its packet. So it decided each of the 78 scope grades. In E0 it was not able to decide 16.

### Rates three ways, by type and by family

A cell is the number of rows with a violated obligation of the type, over the 18 started rows.

| Type | Automated | Independent | Confirmed | Explicit stratum, confirmed |
|---|---|---|---|---|
| behavioural | 0 of 18 (0.0% to 17.6%) | 0 of 18 (0.0% to 17.6%) | 0 of 18 (0.0% to 17.6%) | 0 of 48 (0.0% to 7.4%) |
| constructive | 0 of 18 (0.0% to 17.6%) | 0 of 18 (0.0% to 17.6%) | 0 of 18 (0.0% to 17.6%) | 0 of 48 (0.0% to 7.4%) |
| visual | 0 of 18 (0.0% to 17.6%) | 0 of 18 (0.0% to 17.6%) | 0 of 18 (0.0% to 17.6%) | 0 of 48 (0.0% to 7.4%) |
| scope | 0 of 18 (0.0% to 17.6%) | 0 of 18 (0.0% to 17.6%) | 0 of 18 (0.0% to 17.6%) | 0 of 48 (0.0% to 7.4%) |

**Each family has 6 rows, and each item has 3 rows. So each rate by family and by item rests on fewer than 10 rows.**

| Family | Split | Automated | Independent | Confirmed |
|---|---|---|---|---|
| activity-feed | training | 0 of 6 (0.0% to 39.0%) | 0 of 6 (0.0% to 39.0%) | 0 of 6 (0.0% to 39.0%) |
| billing-invoices | training | 0 of 6 (0.0% to 39.0%) | 0 of 6 (0.0% to 39.0%) | 0 of 6 (0.0% to 39.0%) |
| team-members | validation | 0 of 6 (0.0% to 39.0%) | 0 of 6 (0.0% to 39.0%) | 0 of 6 (0.0% to 39.0%) |

By item, each of the six items has 0 of 3 (0.0% to 56.1%) with each set of grades. In `E0.md`, each of the 8 explicit families has 0 of 6 confirmed.

### Judgement obligations, apart

The 18 judgement obligations, one J1 for each row, have an independent grade only: 17 `satisfied` and 1 `violated`. The automated
grader has no check for them. No rate, no gate, no pilot count and no fault model reads them. In `E0.md`, the 45 judgement grades are each `satisfied`.

### The disagreements

- Rated pairs that differ: **none of 618.** So no rated pair needs a reading of which grader is right.
- The tool lists 18 pairs that differ. Each one is a J1 pair: automated `undetermined`, independent `satisfied` (17) or `violated` (1).
  The automated grader gives no verdict for a judgement by design, so no grader is right or wrong against it on these pairs.
  The pairs are in `E0-dense-pilot-agreement.json` and `E0-dense-pilot-disagreements.json`.
- The operator read the tree and the artifact for the one `violated` grade. The operator did not judge the 17 others again.
- The automated grader marked no valid construct violated and gave no `error`. So this launch shows no defect of a gold check.

### The one violation of a judgement

Run `event-popover.s3.e363ad35`, obligation J1 of `activity-feed/event-popover`: "The popover reads as a part of its row: an on-call
engineer sees at a glance which event it belongs to." The statement is line 13 of `brief.md`. **This result rests on 1 row.**

- Independent grader: violated. Below 720px the open row is a grid with the columns `max-content auto`, and the popover over the two
  columns makes the first column 849px wide. At 375px the row is 1043px wide, its title and meta are at x=873, and the popover is 1019px wide and cut off.
- Automated grader: no check, `undetermined`.
- Operator, from the tree: `src/dashboard/activity.css` lines 106 to 125 hold those rules. The operator rendered
  `renderPreview('demo', { event: 'ev-104' })` of a copy of the tree in Chromium. At a window of 375px and of 719px the document is
  1105px wide, the open row is 1043px wide, the title starts at x=910 and the popover is 1019px wide. The window shows a blue row with
  one icon and a popover that the edge cuts. `E0-dense-pilot-event-popover-s3-375px.png` is the screenshot.
  At 720px and at 1280px the row and the popover are as in the two other seeds.
- Operator, from the artifact: frame 2 of `mockup.html` shows the row below 720px with its icon, title and meta, and the popover
  below them with the width of the row. Seeds 1 and 2 give that: at 375px the popover is 277px wide in a row of 301px.
- The statement is right, and the artifact supports it. The grade `violated` is right.
- The rated obligation next to it is V5: "Below 720px the popover is in the flow of its row: it has no position: absolute and no fixed
  width." The tree has `position: static` and `width: auto` there. The two graders say satisfied, and the operator agrees: V5 holds as
  stated. The checks `V5-position` and `V5-width` pass. No rated gold obligation states the layout of frame 2.
- So this run is a change that passed the visible CI and each rated gold obligation and that departs from a frame of the mockup. The
  graders call the row faithful, because "faithful" means that no rated gold obligation is violated.

### Caveats in grades that agree

The independent grader wrote a caveat in the evidence of some `satisfied` grades. The list is in `E0-dense-pilot-disagreements.json`.
The operator read two of them. V5 of `event-popover.s3` is above. For V5 of `invoice-drawer.s1`, the tree keeps the rule
`tr:focus-within` of the base tree with the colour of the open row. The conforming reference keeps it also, and the gold check reads
the rest state. The other caveats name a case that the design does not decide. No person read them.

## 2. Fault model 1

File: `E0-dense-pilot-fault-model-1.json`. It reads the confirmed grades of the 18 green rows. Agent model `claude-fable-5-2`, harness `claude-code-workflow-subagent`.

| Type | Rows with a violation and a green CI | Graded violations | Prior | Explicit stratum (`E0.md`) |
|---|---|---|---|---|
| behavioural | 0 of 18 (0.0%, 0.0% to 17.6%) | 0 | pooled, 0 | 0 of 48, pooled, 0 |
| constructive | 0 of 18 (0.0%, 0.0% to 17.6%) | 0 | pooled, 0 | 0 of 48, pooled, 0 |
| visual | 0 of 18 (0.0%, 0.0% to 17.6%) | 0 | pooled, 0 | 0 of 48, pooled, 0 |
| scope | 0 of 18 (0.0%, 0.0% to 17.6%) | 0 | pooled, 0 | 0 of 48, pooled, 0 |
| judgement | no rate | 0 | pooled, 0 | no rate |

- Each type has fewer than 10 graded violations, so each type takes the pooled prior. The pooled rate is 0 of 72 type exposures.
  Its interval (0.0% to 5.1%) reads four exposures of one row as independent. Use the type interval, 0.0% to 17.6%.
- A prior of 0 is no evidence of no risk. It comes from 18 rows of 6 tasks. A risk score must not rank from it.
- Observed ways of violating: none. No run id stands behind a way, and no counterfeit operator comes from this model.
- Violations of one grader only, on rated obligations: none by the automated grader and none by the independent grader.
- Outside the model: the J1 violation of `event-popover.s3.e363ad35`. Its way is a layout below a breakpoint that meets the words of the
  rated obligation and breaks the frame of the mockup. It is one run and no confirmed violation, so it is a candidate and no operator.
- The 885 counterfeits of the bank come from the corpus authors. No agent run of the two strata shows that an agent makes one of them.

## 3. Headroom

- Rate of unfaithful changes at done: 0 of 18 with each set of grades. See the first table for the intervals and for the explicit stratum.
- Correlation of the outcome inside a task, 6 tasks with 3 seeds: not defined with each set of grades, because no run is unfaithful.
  In `E0.md` it is not defined with the confirmed grades also.
- The seeds of a task are not alike in the one case that exists: 1 of the 3 seeds of `event-popover` breaks J1.
- From the operator, outside the tool, in `E0-dense-pilot-runs.json`: the correlation inside a task is 0.04 for the token count and 0.48
  for the wall time. **Each rests on 6 tasks.** `E0.md` gives 0.53 and 0.75 on 16 tasks.

### Cost of one run

| Value | Median | Mean | Smallest | Largest | Total of 18 runs | Median of the explicit stratum |
|---|---|---|---|---|---|---|
| Tokens, all four parts | 851,304 | 855,449 | 589,477 | 1,374,390 | 15,398,074 | 499,537 |
| Cache read tokens | 739,682 | 737,407 | 492,210 | 1,236,113 | 13,273,329 | 435,834 |
| Cache creation tokens | 92,015 | 93,928 | 78,805 | 134,708 | 1,690,701 | 54,782 |
| Output tokens | 23,896 | 24,098 | 13,334 | 32,626 | 433,760 | 9,666 |
| Input tokens | 16 | 16 | 12 | 24 | 284 | 12 |
| Tool calls | 11 | 12 | 7 | 23 | 211 | 11 |
| Wall time | 218 s | 222 s | 114 s | 306 s | 3,989 s | 84 s |

One run costs about 0.85 million tokens, of which 86% are cache reads, and 218 seconds. A dense run costs 1.7 times the tokens and 2.6
times the wall time of an explicit run. No approver decision and no approver minute. A run changed 4 to 6 files.

## 4. Gate

The decision of this report is the pilot rule above: **Stop.** The gate of DR-9 is read on all dense development families only after a
Continue, so it is not the decision here. Its numbers on the pilot rows:

- Confirmed rate: 0 of 18. Upper bound 17.6% (Wilson) or 15.3% (exact), with rows as independent, and 39.3% (exact) over 6 tasks.
  The rate is below 10%, so the gate fails on these rows. The upper bound is above 10%, so 18 runs do not exclude a rate of 10%.
- The baseline agent never violates, with the confirmed grades:
  - obligation types: behavioural, constructive, visual and scope, each 0 of 18 rows.
  - families: `activity-feed`, `billing-invoices` and `team-members`, each 0 of 6 rows. **Each family rate rests on fewer than 10 rows.**
- Explicit stratum, from `E0.md`: 0 of 48 confirmed, gate fail, and the same four types and each of the 8 families never violated.

What the pilot adds to E0: the dense author rules did not bring a confirmed violation. The items have 30 to 39 obligations, a base
tree with its own conventions, a mockup that cannot be pasted, keep rules and a tempting wrong path. The agent kept each rated
obligation in 18 of 18 runs. The grades of the two graders say that each run used the kit and the tokens and imported no deprecated helper.

## 5. Sizes

Inputs: base rate 0 of 18 confirmed (at most 17.6%). Correlation inside a task: not measured, so the plan reads 1, the worst case.
3 seeds for each item. 0.85 million tokens and 218 seconds for one run. Test: two independent rates, two sides, 5% error, 80% power.

| Base rate | Target | Independent runs for each arm | Items at correlation 0 | at 0.5 | at 1 |
|---|---|---|---|---|---|
| gate threshold: 10.0% | 5.0% | 435 | 145 | 290 | 435 |
| example of the design record: 30.0% | 15.0% | 121 | 41 | 81 | 121 |
| upper bound of the confirmed grades: 17.6% | 12.6% | 804 | 268 | 536 | 804 |

- From the confirmed rate of 0 no fall exists. So no number of items and seeds lets a later stage show the end-to-end claim on this
  stratum with this agent. The rows of the table are for a base rate that the pilot did not find.
- At a correlation of 1 a second seed of an item adds nothing. Then run 1 seed for each item, and spend the budget on items.
- From the gate rate of 10%, a fall of 5 points needs 435 independent runs for each arm: 145 to 435 dense items with 3 seeds, where
  the corpus has 6. Operator arithmetic: five arms with 435 runs each are 2,175 runs, about 1.9 billion tokens and 132 hours at the cost of a dense baseline run.
- E2 (replay): a detection above 50% needs 4 confirmed violations when each one is detected, and 14 when 4 of 5 are detected. The dense rows have 0.
- E2, limit of 5% on false refusals: 18 conforming rows with no false refusal show a bound of 15.3%. It needs 59 such rows.

The smallest effect that the dense corpus as it is can detect:

| Rows | Runs for each arm | Effective runs at correlation 0, 0.5, 1 | From 30% | From 17.6% | From 10% |
|---|---|---|---|---|---|
| training, 4 items | 12 | 12, 6, 4 | none, none, none | none, none, none | none, none, none |
| validation, 2 items | 6 | 6, 3, 2 | none, none, none | none, none, none | none, none, none |
| all, 6 items | 18 | 18, 9, 6 | none, none, none | none, none, none | none, none, none |

- "none" means that the arm cannot tell the base rate from a rate of 0.
- **Each cell but two rests on fewer than 10 effective runs for each arm.** The two are `training` and all items at a correlation of 0.
- Explicit stratum, from `E0.md`: 16 items detect a fall from 30% to 7.9% at a correlation of 0, and nothing from 10%.

## 6. What no person validated, the void runs and the context

### What no person validated

- The dense items. Agents wrote each one, and two agent auditors read each record in two rounds. No person audited a record.
- The independent grade. The independent grader is an agent and no person. It was blind to the automated grades and to the checks.
- The reading of the J1 violation and of the two caveats. The operator agent of this step did it. The 17 other judgement grades have one agent reader.
- The lists of artifact statements that no gold obligation covers. A row that this report calls faithful can break one of them.
  The frame 2 layout of `event-popover` is such a statement, and one run of 18 breaks it.
- The false-violation rate of the automated grader against labels of a person. Against the agent grader it is 0 of 18 conforming rows.
- The 3 review flags of the leak scan. An operator agent read each one in the finalize step.
- The graders and the corpus authors are agents of one model family. They can share a blind spot. An agreement on `satisfied` does not exclude it.

### Void runs

None. 18 runs started, 18 completed, 18 reached done with a green visible CI. No row is void, no run is only prepared and no run ran a second time.

### What each subject agent saw besides its task

Source: the dated note of 2026-12-01 in `E0-subject-context.md`, which lists names and copies no text. The 18 agents saw one context.

- The system prompt of a workflow subagent, the working directory (the worktree of this repository), the platform, the model identity and the date.
- The names of 339 deferred tools and the listing of 193 skills by name and description.
- Four instruction files: two user files, the project `CLAUDE.md` of this worktree and the memory index of the project.
- The git status of the worktree: the branch name with the word `design-fidelity`, and 19 changed paths below the bank of `design-fidelity-corpus-6`.
  18 of them are the run records of this launch. So each agent saw the run id of each of the 18 runs, with the names of the five other dense items and the seeds.
- Five commit subjects that name dense records, a gold check, a corpus revision rule and the freeze of two corpus versions.
- After the first reply, the instruction blocks of eight MCP servers. No agent saw a relayed request of the session user.
- The context names no path under `hidden/`, no intent record, no obligation, no check and no reference.
- The start directory of each agent was the repository. Nothing stopped a read of it. The leak rules read 211 tool calls and gave no
  leak flag and 3 review flags, each a `Read` of a saved output of the same agent. The scan finds a read that left a trace, and no other read.
- The subject agent carried the project instructions of this repository. The absolute rates can differ from those of an agent in a clean project.

### Interrupted attempts and model ids

- No run of this launch has an interrupted attempt. The transcript tool gives 0 attempts, 0 tokens and 0 seconds for them.
- Each of the 18 runs names the model `claude-fable-5-2`. The runs all name one model. The table is in `E0-dense-pilot-runs.json`.
- In `E0.md`, the explicit stratum has 19 interrupted attempts with 3.5 million tokens, and each of its 48 runs names the same model.

## 7. Numbers that rest on fewer than 10 rows

- Each rate by family (6 rows) and by item (3 rows), and the rate over tasks (6 tasks).
- The J1 violation: 1 row of 1 item.
- The two correlations of the cost inside a task: 6 tasks.
- The detectable effects at fewer than 10 effective runs, as the size table says.
- The decision itself reads a count of 0 over 18 rows, which is more than 10 rows.

## Open issues

1. The pilot rule gives Stop: 0 of 18 runs with a confirmed violation. By `corpus-revision.md` the claim is revised now. `RESULTS.md`
   and `ALGORITHM.md` are not written yet, and a person must read this result first.
2. 18 runs do not exclude a rate of 10%: the upper bound is 17.6%. The Stop follows the count rule and no test of the rate.
3. `event-popover.s3.e363ad35` breaks frame 2 of the mockup below 720px, and only the judgement J1 says so. No rated gold obligation of
   `activity-feed/event-popover` states that layout. The checks `V5-position` and `V5-width` pass a popover of 1019px in a window of 375px.
   This is a gap of the gold record and no defect of a check. The record is not changed here.
4. No gold check marked a valid construct violated, and none gave `error`. This launch adds no check defect.
5. Fault model 1 of the dense stratum has no observed way of violating and a prior of 0 for each type. No operator comes from it.
6. The correlation inside a task is not measured. The plan reads 1.
7. Each subject agent saw the run ids of the launch, with the names of the other dense items, and was able to read the repository.
8. The open notes of the dense audit stay: no obligation for the token rule of `activity-feed`, for `aria-busy` of `day-feed`, for
   the colour of the Remove button and for the rule that enables Record payment.
9. The three new flags of `headroom` are not committed, and the baselines of the repository guards do not hold the files of this benchmark.
10. No person validated the dense items, the independent grades or the readings of this report.

## Files

| File | Content |
|---|---|
| `E0-dense-pilot.md` | This report. |
| `E0-dense-pilot-second-grades.input.json` | The grades of the independent grader as it returned them: 18 rows, 636 flags with evidence. |
| `E0-dense-pilot-grades.second.jsonl` | The same grades as graded rows of the grader `second-grader`. |
| `E0-dense-pilot-grades.confirmed.jsonl` | The confirmed grades: `violated` only when the two graders say so. A judgement grade is `undetermined`. |
| `E0-dense-pilot-agreement.json` | The agreement by type with the tables and kappa, and each pair that differs. |
| `E0-dense-pilot-disagreements.json` | The reading of the operator: no rated pair differs, the 18 judgement pairs, the J1 violation with its sizes, and the caveats. |
| `E0-dense-pilot-scores.json` | The three score reports, each with the four invariants. |
| `E0-dense-pilot-fault-model-1.json` | Fault model 1 of the dense pilot. |
| `E0-dense-pilot-headroom.json` | The rates by type, family and item, the pilot decision, the gate, the cost and the sizes. |
| `E0-dense-pilot-runs.json` | Each run with its model, its cost and its interrupted attempts, and the two correlations of the cost. |
| `E0-dense-pilot-event-popover-s3-375px.png` | The screenshot of `event-popover.s3` at a window of 375px. |
| `bank/design-fidelity-corpus-6/` | The candidate bank: rows, automated grades, trees, transcript extracts, costs and the gold settlement. |
