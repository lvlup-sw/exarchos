# Record: a short list of open points by expected loss, with acceptance criteria (T1 to T4)

Date: 2026-12-02. **Status: fixed.** The maintainer approved it on 2026-12-02 with its defaults, and this
commit fixes it before stage 0 starts. An agent wrote it after the report of R2. After the runs, each result
goes in its own report, and this file does not change.

The record had two earlier drafts. The first gave each of the 48 open points of a handoff to the author with a
default, and the maintainer refused that load. The second replaced it with a short list. This record adds the
acceptance criteria of T4, on a hypothesis of the maintainer: a measured requirement in the design artifact
improves the work over a goal that the first pass already meets.

## Why this record exists

- Revision 2 of differential settlement ended at R2 by its stop rule. This record does not reopen it.
- R2 failed on load: a median of 48 questions for each handoff against a margin of 12.
- R2 asked about each point that the handoff leaves open. This record asks about a point only when the
  expected loss of the default is more than the cost of the attention of the author.
- Nothing under `src/` changes. No agent closes or reopens an issue.

## The finding that this record builds on

An agent read the 150 `sonnet` baseline runs of check C2 again, by latent obligation (`checks-data.json`).
These are the six development handoffs.

| Reading | Value |
|---|---|
| Latent obligations that no run violates | 26 of 47 |
| Latent obligations that 5 of 5 runs violate | 15 of 47 |
| Latent obligations between the two | 6 of 47 |
| Decisions for each handoff that remove each violation, with full knowledge | 3.5 |
| Share of the violations on the 3 worst obligations of each handoff | 82% |

| Kind | Violated pairs | Type | Violated pairs |
|---|---|---|---|
| State that the mockup does not show | 73% (22 of 30) | Visual | 60% (42 of 70) |
| Stale mockup value | 67% (20 of 30) | Behavioural | 45% (45 of 100) |
| Omitted | 42% (25 of 60) | Constructive | 12% (5 of 40) |
| Vague | 28% (18 of 65) | Scope | 0% (0 of 25) |
| Conflict | 25% (5 of 20) | | |
| Two conventions | 7% (2 of 30) | | |

- The default of the builder is almost fixed for each point: it is right in each run or wrong in each run.
- So the load that a person needs is about 3 points for each handoff. The problem is to find them.
- The kind and the type predict them in part. With one handoff held out, a rank by kind and type puts 92% of
  the violations in 5 points for each handoff. A random choice of 5 gives 63%. These numbers use the gold
  kinds of 47 obligations, which the tool does not have.

## The design, and the part that this record tests

The design has six parts.

1. **Triage by expected loss.** The tool gives a point to the author only when the chance of a wrong default,
   times its cost, is more than the cost of the attention. It closes each other point with the default of
   the builder and puts it in a log.
2. **Rules in place of instances.** One answer closes a class of points, and the project keeps it.
3. **Pictures for visual points.** After the build the author sees the state with the chosen value.
4. **One table of examples for behaviour.** Each accepted line becomes a check at settle.
5. **A calibrated policy pack.** A policy stays in the pack only when it lowers violations on the bank.
6. **Acceptance criteria.** Each answer becomes a criterion that the build can run and must pass. A criterion
   is a probe with accepted and rejected values, or with a bound on a measured number.

**This record tests part 1, and part 6 in its form with listed values.** Parts 2 to 5 and the bound on a
measured number need work that this record does not start. A later section says what each one needs.

## What the agent knew when it wrote this record

- Each result to R2, and the table above.
- The sensor outputs of R2 for the 8 new handoffs (`R2/`), and these counts from them. No build of the 8
  handoffs exists.

| Count on the 8 new handoffs | Value |
|---|---|
| Points (ranked questions) | 346, from 22 to 58 for each handoff |
| Points of the element row | 127, of which 11 map to a latent audit question |
| Points of the reader flags | 145, of which 42 map to a latent audit question |
| Points of the scope row | 44, of which 10 map to a latent audit question |
| Points of each other row | 30, of which 2 map to a latent audit question |
| Latent obligations in the first 6 ranks of the fixed order of R2 | 35.6% (21 of 59) |
| Latent obligations in the first 12 ranks of the fixed order of R2 | 50.8% (30 of 59) |

- The agent read the counts by row on the 8 handoffs before it wrote the rule of the fit. It did not read a
  latent record, a kind or an audit answer of the 8 handoffs.
- The row `mockup-literal` gives no question on the 8 handoffs. The reader flags name the stale mockup values.
  So no row finds that class with no model, and an earlier statement of the agent on this was wrong.

## Words

- **Point**: one ranked question of the R2 sensor, with its condition, its readings and its example.
- **Triage**: a function with no model that gives each point of a handoff a score and an order.
- **Budget**: the number of points that the author sees for one handoff. It is 6 in this record.
- **Short list**: the first points of the triage order, up to the budget.
- **Covered**: a latent obligation is covered when the two matchers each map a point of the short list to its
  audit question.

## Stage 0: fit the triage on the development handoffs

This stage reads the six development handoffs only. It has no label.

1. The revision 2 sensor runs on the six development handoffs. The specs and the addenda of R1 are used
   again, and `cells-enumerate --revision 2` adds the scope and construction rows with no model. The two
   readers run on `claude-sonnet-5-5` with the prompts of `ds-r2-sensor.js`.
2. Matchers on `claude-opus-5-5` and `claude-haiku-5-5` map each point to the audit questions, with the prompt
   of R2.
3. The target of a point is the count of confirmed `sonnet` violations of C2 on the latent obligations that it
   maps to. A point that maps to none has the target 0.
4. The triage reads only what the tool has before a build: the row, the class, the status, the kind of the
   example, the rank of R2, the count of readings and the surface of a point. It is allowed to read one more
   field: a kind label from one blind agent on `claude-sonnet-5-5` that sees no key.
5. The agent is free to change the triage in this stage. It reports each form that it tried.
6. **Development gate.** Each handoff is held out in turn, and the triage is fitted on the other five. Summed
   over the six, the short lists cover 60% or more of the confirmed violations. If no triage passes, no later
   stage runs, and the report goes to the maintainer.
7. **Freeze.** The triage, its table and the prompt of the label agent go in one commit. After that commit no
   one changes them, and only then does a run on the 8 new handoffs start.

## Arms

| Arm | Handoff | Build |
|---|---|---|
| A0 | the ambiguous handoff | one plain build, the task text of the baseline |
| A6 | the handoff and a decisions document for the short list | the same build and the same task text |
| A6c | the handoff, the same decisions document and its criteria | the same task text, with one more rule: run the criteria and repair until no row fails |
| A0q | the ambiguous handoff | the asking agent of R0 (`ds-r2-r0.js`), K of 12 in each ask |

- **The decisions document of A6.** For each point of the short list that the two matchers map to the same
  latent audit question, a command with no model writes the condition and the intent reading of the gold
  record. A point of the short list that maps to none uses one place of the budget and gets no entry.
- The first lines of the document say that it closes points that the other design documents leave open.
- The document is the file `design/decisions.md` of the work directory. It is removed before the grade.
- **The criteria of A6c.** For each entry of the decisions document whose example is a probe, a command with
  no model compiles one clause. The accepted values are the values of each reading that the two matchers map
  to the intent reading. The rejected values are the values of each other reading. `diverge design-settle`
  runs the probes on the work directory and prints one row for each clause.
- In A6c the subject can run that command. Remit runs it again after done, and only that run is read.
- In A0, A6 and A6c no operator answers a subject.
- 3 seeds for each item, each arm and each subject: 24 runs for each arm and subject, 192 runs in all.
- Each run gets a row in the bank of corpus 10. A void run gets one rerun.

## Common rules

- Sonnet is the primary subject, and Opus is beside it. Each margin reads `sonnet`. Each `opus` number is
  reported with no margin. The short list is the same for the two subjects.
- No subagent runs on `claude-fable-5-2`. The models of each role are those of the change table of
  `R-second-batch-record.md`.
- The matchers of the author are on `claude-opus-5-5` and `claude-haiku-5-5` for a `sonnet` run
  (`R2/matches.json`, no new run). For an `opus` run they are on `claude-sonnet-5-5` and `claude-haiku-5-5`.
- A violation is confirmed when the automated grader and one blind second grader mark the same gold
  obligation violated. The second grader of a `sonnet` run is on `claude-opus-5-5`, and that of an `opus`
  run is on `claude-sonnet-5-5`.
- A rate is the share of pairs of a run and an obligation. For `sonnet`, each arm has 177 latent pairs and
  243 other pairs.
- A label is **shown** when the margin passes. It is **refuted** when the Wilson interval at 95% lies wholly
  on the failing side. It is **not shown** in each other case.
- No document holds a key, a stratum or a gold id. Each document is scanned for each secret of the key before
  a subject sees it. Each extract of a subject is scanned after its run.
- Remit makes no model call, and no model writes a clause check or an outcome.

## Order

1. Stage 0. If its gate fails, stop.
2. The runs of A0 on the 8 new handoffs, then T1.
3. If T1 is shown: the runs of A6 and A6c, then T2 and T4.
4. If T2 is shown: the runs of A0q, then T3.

## T1: does the short list hold the points that matter?

T1 is a replay. It reads the A0 runs and the frozen triage, and it starts no other run.

| ID | Reading | Margin |
|---|---|---|
| T1a | Confirmed latent violations of A0 on an obligation that the short list covers, `sonnet` | 60% or more |
| T1b | The same share for the short list of 6, against the first 12 ranks of the fixed order of R2 | the short list at or above the fixed order |

- T1a is refuted when its Wilson upper bound lies below 60%. T1b has no interval. It is refuted when the short
  list lies below the first 6 ranks of the fixed order also.
- T1 is shown when the two readings pass. **When T1 is not shown, A6 does not run, and the report goes to the
  maintainer.**
- Reported with no margin: the same share for a budget of 3 and of 12, and for 6 points chosen at random.
- Reported with no margin: the share of the violations on an obligation that some point names. This is the
  top limit of each triage, and it is the reading R2b that the stop rule left unread.
- Reported with no margin: the count of latent obligations with 0, 1, 2 and 3 violations in 3 runs. It
  tests the finding that the default is fixed for each point.
- Reported with no margin: the share of the violations by gold kind. It is the top limit of two rules: one
  for stale mockup values and one for states that the mockup does not show.

## T2: do fewer unfaithful changes reach done with 6 answers?

| ID | Reading | Margin |
|---|---|---|
| T2a | Confirmed latent violations, A6 against A0, `sonnet` | the A6 rate at 60% of the A0 rate or below |
| T2b | Confirmed violations of the other obligations, A6 against A0, `sonnet` | the A6 rate at most 2 points above the A0 rate |

- T2a is refuted when the Wilson lower bound of the A6 rate lies above 60% of the A0 rate.
- T2b is refuted when the Wilson lower bound of the A6 rate lies above the A0 rate plus 2 points.
- T2 is shown when the two readings pass. **When T2a is not shown, A0q does not run, and the report goes to
  the maintainer.**
- Reported with no margin: the violations of A6 on a covered obligation, by kind. An answer that did not
  reach the tree is one of these.

## T3: is the short list a better trade than the asking agent?

The asking agent shows the operator up to 24 points for each run. A6 shows 6 for each handoff.

| ID | Reading | Margin |
|---|---|---|
| T3a | Confirmed latent violations that the arm removes from A0, A6 against A0q, `sonnet` | A6 removes 75% or more of the count that A0q removes |
| T3b | Tokens, median: one A6 run and the sensor of its item, against one A0q run, `sonnet` | A6 below A0q |

- The sensor of an item is its spec extractor, its addendum extractor with the compile operator, its two
  readers and its label agent. It is counted in full for each run: one build for each design.
- The matchers are not counted for A6 or for A0q, because they are a part of the scripted author.
- The bar of T3a is a rate: the A0 rate minus 75% of the difference between the A0 rate and the A0q rate.
  T3a passes when the A6 rate is at or below the bar. It is refuted when the Wilson lower bound of the A6 rate
  lies above the bar.
- T3 is shown when the two readings pass.
- Reported with no margin: the A6 rate against the A0q rate, and the points that the operator of A0q answered.

## T4: does a criterion that the build can run carry the answer into the code?

R0 gives the reason for this test. Each run reached done with a green visible suite, and 17 of the 42 `sonnet`
violations of A0q were on a point that the operator answered.

| ID | Reading | Margin |
|---|---|---|
| T4a | Confirmed violations on a covered obligation, A6c against A6, `sonnet` | the A6c rate at or below the A6 rate |
| T4b | Failed rows of the last settle of the A6c runs that are real, `sonnet` | 95% or more |
| T4c | Confirmed violations of the other obligations, A6c against A0, `sonnet` | the A6c rate at most 2 points above the A0 rate |

- The rate of T4a is the share of pairs of a run and a covered latent obligation.
- T4a is refuted when the Wilson interval of the A6c rate lies wholly above the A6 rate.
- A failed row is real when its tree has a confirmed violation of the latent obligation of its point. T4b is the
  reading D3 of revision 2, which the stop rule left unread.
- Each reading gets its own label. T4 is no stop rule.
- Reported with no margin: the rows by outcome, the share of the clauses that can fail, and the tokens of A6c
  against A6.
- **T4a has little power.** If A6 leaves 1 covered pair in 10 violated, each arm has about 10 violations. The
  report states the interval, and a small difference gets the label "not shown".

## What each result means

| Result | Meaning |
|---|---|
| The gate of stage 0 fails | The features that the tool has before a build do not find the points that matter. |
| T1 not shown | The triage does not hold on new handoffs. The short list is not the product. |
| T1 shown and T2 not shown | The short list names the right points, and a written answer does not reach the build. The check at settle is the next thing to test. |
| T2 shown and T3 shown | 6 answers for each design are the better trade. Parts 2 to 5 of the design come next. |
| T2 shown and T3 not shown | The asking agent stays the best arm found. The short list is an option where the load of a person counts most. |
| T4a shown and T4b shown | A criterion carries the answer better than text, and settle can hold work on a failed row. |
| T4b not shown | A value that a reader predicted is too coarse for a criterion. The probe or the example needs repair. |

## Limits that are known before the runs

- **The fit reads 6 handoffs.** The table of the triage rests on 47 latent obligations and 92 violations.
- **The author is a script.** It answers a point only when two matchers map it to a latent audit question.
  No reading measures the time of a person or the worth of a picture against a question.
- **The triage is fitted to `sonnet`.** A wrong default is a property of the model. Each model needs its own fit.
- **The points come from one sensor run for each handoff.** The readings do not show its variance.
- **The handoffs are synthetic.** Agents wrote and audited them, and the items are small projects.
- **The corpus lists a point as latent only when nothing in the project decides it.** So no arm of this
  corpus gets credit for a point that it closes from the conventions of the project.
- **The corpus holds no performance obligation.** T4 tests a criterion with listed values. It does not test a
  bound on a measured number, such as a time or a size.
- **A reader predicted each value of a clause.** A value that no tree gives leaves its row unresolved, and an
  unresolved row does not make the build repair.

## Cost, as an estimate and not a margin

By the median tokens of R0 and C2, which read other handoffs:

| Step | `sonnet` | `opus` |
|---|---|---|
| A0: 24 runs for each subject | about 15 M | about 20 M |
| A6: 24 runs for each subject | about 15 M | about 20 M |
| A6c: 24 runs for each subject, with no earlier run to estimate from | 15 M or more | 20 M or more |
| A0q: 24 runs for each subject | about 37 M | about 54 M |

Stage 0 needs 12 readers, 12 matchers and at most 14 label agents, and no subject run. Each batch of runs
also needs one second grader for each run, and A0q needs two matchers and one operator for each ask.

## What must be built before a run

- The arms `A6` and `A6c` in `schema.ts` and `run-arm.ts`, as arms of the harness.
- A command `diverge triage` that reads the points and the frozen table and writes the short list.
- A command `diverge design-document` that writes the decisions document with no model.
- A workflow `workflows/ds-short-list.js`: the label agent, the matcher on `claude-sonnet-5-5` and the builds.
- If a test under `tests/` must change, the agent asks the maintainer first.

## What the other parts need, in a later record

| Part | What it needs before a test |
|---|---|
| A bound on a measured number | Items with a performance obligation, and a probe that measures it the same way each time. |
| Rules in place of instances | Families of handoffs that share one convention, so that an answer on one design is right on the next. |
| Pictures for visual points | A person. A script cannot tell a picture from a question. |
| A table of examples | The check at settle that comes from an accepted line, and D3 on real runs. |
| A calibrated policy pack | A stratum where the project or a common practice decides the point, and runs with and without each policy. |

## What the maintainer decided on 2026-12-02

1. **The budget and the margins stay as written:** a budget of 6, 60% for T1a, 60% of A0 for T2a and 75% of A0q
   for T3a.
2. **The two subjects run.**
3. **Each result goes to a report in this directory and to `STATE.md`.** The maintainer named no issue.
4. **The agent that coordinates the runs is on `claude-fable-5-2`. It is the coordinator only.** Each subagent
   is on `claude-opus-5-5`, `claude-sonnet-5-5` or `claude-haiku-5-5`: each subject, reader, matcher, label
   agent, grader and operator, and each agent that writes code of the tool.
5. The coordinator writes this record and each report, fits the triage with a script, and reads each result.
   It writes no code of the tool.

## What follows

- After each result: a report in this directory that says what no person validated, and an update of
  `reports/design-fidelity/STATE.md`.
- No agent closes or reopens an issue.
