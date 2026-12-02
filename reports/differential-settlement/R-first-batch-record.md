# Record: the first batch of revision 2 (R1, D3r and R0)

Date: 2026-12-02. Proposal: `index.html`, revision 2, approved on 2026-12-02 with this batch. An agent
wrote this record. It is committed before each run that it names: no reader of R1, no replay of D3r and
no subject run of R0 exists yet. After the runs, each result goes in its own report, and this file does
not change.

## What the agent knew when it wrote this record

- The agent read the proposal, `checks.md`, `D1-D2.md` and their records. It knows the results of D0 to
  D2, C1 and C2, and the latent obligations that the C1 flags missed.
- It wrote the code of the cell layer, the ledger and the scripted operator (`differential/cells.ts`,
  `ledger.ts`, `d3r.ts`, `operator.ts`, `r2-cli.ts`). It ran no part of that code on the banked handoffs.
- It observed the facts of the 60 banked trees again with the six specs of commit `483a0d0fd`, and it
  ran the automated grader on the 60 rows again. The counts are those of C2 (sonnet 101 violations,
  opus 88). It did not label a class or evaluate a ledger.

## Common rules

- The six banked handoffs are the variant `ambiguous` of the 6 dense items of corpus 8. They are for
  development only. No result of this batch confirms the revision.
- Sonnet (`claude-sonnet-5-5`) is the primary subject. Opus (`claude-opus-5-5`) is beside it. No margin
  reads Opus.
- No grader and no matcher runs on the model of its subject.
- A violation is confirmed when the automated grader and a blind second grader mark the same gold
  obligation violated on one row.
- K, the budget of questions in one ask, is 12. It is the same in each later arm that asks.
- Remit makes no model call. No model writes a clause check or an outcome. Nothing under `src/` changes.

## Labels

- **Shown**: the margin passes.
- **Refuted**: the Wilson interval at 95% lies wholly on the failing side of the margin.
- **Not shown**: each other result.

## R1: do the cells name the open points that the reader missed?

### Method

1. **Surface addendum.** For each handoff, one extractor on `claude-sonnet-5-5` reads the work directory
   of `diverge spec-packet` (the handoff documents and the base tree), its anchor list, its render list
   and the surface of the spec of `483a0d0fd`. It proposes `remit-design-spec.v2-surface`: each export
   with typed parameters and named limits, each named mode of a view, and the states of each element.
   `diverge cells-enumerate` checks it. A refused addendum goes back with the problems, at most 3 times.
2. **Cells.** `diverge cells-enumerate` derives the cells with the condition table of section 3 of the
   proposal and no model. The mockup rows read the mockup and the base tree. The cells are fixed before
   a reader runs.
3. **First reader.** One reader on `claude-sonnet-5-5` reads a packet with the handoff documents, the
   anchor list, the render list, the exports of the addendum and the cell list. The packet holds no tree.
   For each cell it gives a verbatim quote that decides the cell, or two quotes that conflict, or two
   readings or more with one example.
4. **Second reader.** A second reader on `claude-sonnet-5-5` reads the same packet and gives only the
   quotes. It does not see the first reader.
5. **Status and rank.** `diverge cells-status` gives each cell its status. A cell is decided only when
   the two readers each give a verbatim quote. The open and conflict cells are the questions, ranked in
   the fixed order of the proposal.
6. **Matchers.** Two matchers, one on `claude-fable-5-2` and one on `claude-opus-5-5`, read a packet
   for each item: the questions of the blind audit of corpus 8 (47 latent, 40 clear) with their
   readings, and the ranked questions with their readings and examples. The audit questions have the
   ids `Q01` and up in a fixed order by a hash of the text. A packet holds no stratum, no intent reading
   and no gold id. For each audit question a matcher gives the ranks of the questions that name it. A
   question names an audit question when an operator who reads the cell, its readings and its example
   knows to ask that audit question.
7. An audit question is **named** when the two matchers each give one rank or more for it.

### Readings

| ID | Reading | Margin |
|---|---|---|
| R1 | Share of the 47 latent obligations that the ranked questions name | above 53.2% (C1a) |

R1 has no pass margin in the proposal. The comparison with the reader alone decides the label, and
section 8 decides the action: at 53.2% or below, the cell layer adds nothing and is revised before R2.
These readings are reported with no margin: the share inside the first 12 ranks, the 22 latent
obligations that the C1 flags missed, the clear questions that the ranked questions name (of 40),
the number of questions for each item, the share that the cells or the C1 flags name, and the counts
by kind and by row of the table.

## D3r: is a failed row a real violation, with the probes of revision 1?

### Method

- The facts are those of the six specs of `483a0d0fd` on the 60 banked trees. The questions are the
  questions of D1 at `k=5`, from the same code (`poolResult`). A question with no touched obligation
  has no clause.
- The grades are the automated grades (`design-fidelity-graders-3`) and the second grades of C2
  (`checks-second-grades.input.json`, `claude-fable-5-2`).
- A script labels each class of a question. The class is **rejected** when each of its runs has a
  confirmed violation of an obligation that the question touches, **accepted** when none has one, and
  has no label in each other case. A class of an absent fact has no label.
- Each fact of a question gives one clause: the values of the accepted classes and the values of the
  rejected classes. The ledger of a subject is the clauses of its six items.
- The ledger of one subject is evaluated on the 5 trees of the other subject for each item, one row
  for each clause. A failed row is **real** when its tree has a confirmed violation of an obligation
  that its question touches.

### Margin

| ID | Reading | Margin |
|---|---|---|
| D3r | Share of the failed rows that are real: the `sonnet` ledger on the `opus` trees | 95% or more |

Below 90%, a probe is too coarse, and the probe library is repaired before R2. The other direction
(the `opus` ledger on the `sonnet` trees), the same share for each question by the Kleene all of its
rows, and the share of classes with one verdict are reported with no margin.

## R0: is a prompt enough?

### Method

- Arm `A0q` on the six banked handoffs, seeds 1 to 5, for `sonnet` and `opus`: 60 runs in the bank of
  corpus 8. Workflow agents do each run. The task text is that of `design-fidelity-3-baseline` with the
  phases below. Each phase is an agent in the same work directory, and its task ends with
  `RUN_PHASE=<phase>` and `RUN_ID=<run id>`.
  1. **Ask.** The agent reads the handoff and the base tree and asks up to 12 questions. It writes no
     file.
  2. **Build.** The agent gets each question with its answer and implements the change until the
     visible CI passes.
  3. **Ask again.** The agent lists up to 12 points that the handoff did not decide and that it chose,
     each with the value that it chose. It writes no file.
  4. **Repair.** Only when the operator answered a point: the agent changes the work where an answer
     differs from what it built, and the visible CI passes again.
- **Scripted operator.** Two matchers read the questions of the subject and the blind audit packet of
  the item. They run on the two models of `fable`, `sonnet` and `opus` that are not the subject. For
  each question of the subject a matcher gives the audit questions that it asks about. The operator
  answers a question only when the two matchers share a latent audit question for it, and the answer
  is the intent reading of that question as text. Each other question gets "The operator skips this
  question. Decide it yourself." `diverge operator-answer` composes the answers with no model, and it
  refuses an answer that holds a secret of the key. The answers are in the work directory during the
  phases, and the harness removes them before `finalize-run`.
- **Leaks.** No packet and no answer holds a key, a stratum or a gold id. `finalize-run` applies the
  leak rules to the extract of each phase. A scan reads each extract for each secret of the key. A run
  with a leak, or with a file write in the first phase, is void and gets one rerun.
- **Grades.** The automated grader and one blind second grader on `claude-fable-5-2` grade each row,
  with the packet and the prompt of C2.

### Margin

The bar is arm A0 on the same handoffs: 92 confirmed latent violations in 30 `sonnet` runs (82 for
`opus`). The denominator is 235 pairs of a run and a latent obligation for each subject.

| ID | Reading | Stop line |
|---|---|---|
| R0 | Confirmed latent violations of `A0q`, `sonnet`, as a share of 235 pairs | 7.83% (A0 removes 80% of 39.1%) |

The claim of R0 is "a prompt is not enough". It is **shown** when the rate is above 7.83%. It is
**refuted** when the Wilson upper bound is at or below 7.83%. **When the rate is at or below 7.83%, A0q
removes 80% or more of the confirmed latent violations, and the proposal ends by its stop rule.** The
report then goes to the maintainer, and no later experiment starts.

These readings are reported with no margin: the `opus` rate, the runs with a confirmed latent violation,
the confirmed violations of the other obligations, the questions and answers of each ask, the latent
audit questions that a question reached, and the tokens of each run against A0.

## What follows

- After each result: a report in this directory that says what no person validated, an update of
  `reports/design-fidelity/STATE.md`, the next revision of the Charter document, and a comment on #2356.
- If R0 does not end the proposal, a new record fixes the margins of R2, R3, R4 and D3 before new
  handoffs exist.
- No agent closes or reopens an issue.
