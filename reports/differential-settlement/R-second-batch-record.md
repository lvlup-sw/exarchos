# Record: the second batch of revision 2 (R2, R3, R4 and D3)

Date: 2026-12-02. Proposal: `index.html`, revision 2. An agent wrote this record after the report of R0
and before any new handoff exists. It fixes the revision of the cell layer that R1 asks for, the new
handoffs, the arms and each margin. After the runs, each result goes in its own report, and this file
does not change.

## What the agent knew when it wrote this record

- The results of D3r, R1 and R0 (`D3r.md`, `R1.md`, `R0.md`), and each earlier result of the programme.
- The agent wrote the revision of the cell layer below after it read the misses of R1 on the six banked
  handoffs. It ran the scope and construction rows on one banked handoff (`member-table`: 7 scope cells
  and 5 construction cells) to check the code. It ran no part of the revision on a new handoff, because
  none exists.
- The code of the arm A4 (`design-operator.ts`, `cell-probes.ts`, the commands `design-answers` and
  `design-settle`) and of the workflows `ds-r2-sensor.js` and `ds-r2-design.js` exists. No subject ran it.

## The revision of the cell layer

R1 is refuted, so section 8 asks for a revision before R2. The revision is `--revision 2` of
`cells-enumerate` and `cells-status`. It has four parts, and nothing else changes.

1. **Scope row.** One cell for each top-level entry of `src/` of the base tree, for `test`, `vendor` and
   `package.json` when they exist, and one cell for the place of new tests. No model writes these cells.
2. **Construction row.** One cell for each export of a module under `src/` of the base tree whose name
   the handoff holds as a whole word: the change uses it, or builds the same thing by hand.
3. **Reader flags.** The first reader also lists each other point that it can read two ways and that no
   cell covers, with quotes, readings and an example. A flag is a cell of the row `reader-flag`. It is a
   conflict when it cites two verbatim quotes at two anchors, and open in each other case.
4. **A question needs two readings.** The definition of a question in section 2 is an open or conflict cell
   with its readings and its example. An open cell with fewer than two readings is on the receipt with no
   question.

## Common rules

- Sonnet (`claude-sonnet-5-5`) is the primary subject, and Opus (`claude-opus-5-5`) is beside it. Each
  margin reads Sonnet. Each Opus number is reported with no margin.
- No grader and no matcher runs on the model of its subject. A violation is confirmed when the automated
  grader and one blind second grader on `claude-fable-5-2` mark the same gold obligation violated.
- K is 12 in each ask of each arm, as the record of the first batch fixed it.
- The scripted operator answers only a question that two blind matchers map to one latent audit question,
  and its answer comes from the intent reading of the gold record. No packet and no answer holds a key, a
  stratum or a gold id. Each answer text is scanned for each secret of the key before a subject sees it,
  and each extract of a subject is scanned after its run.
- No full build runs before the first question, except in the arm A4d.
- The labels are those of the first batch: **shown** when the margin passes, **refuted** when the Wilson
  interval at 95% lies wholly on the failing side, and **not shown** in each other case.
- Remit makes no model call, and no model writes a clause check or an outcome. Nothing under `src/` changes.

## New handoffs

- The workflow is `workflows/design-fidelity-2b-ambiguous-r2.js`: a copy of
  `.claude/workflows/design-fidelity-2b-ambiguous.js` that adds one rule. Its agents do not read
  `reports/differential-settlement/` or `reports/design-fidelity/STATE.md`, so they see neither section 1 of
  the proposal nor `checks.md` nor `D1-D2.md`. The author rules are those of `corpus-revision-2.md`.
- The families are `settings-sync`, `ui-panel`, `form-flow` and `card-list`: 8 items of the stratum
  `explicit`, which no earlier ambiguous handoff touches. The variant id is `ambiguous`.
- The workflow runs in the mode `reconcile` and then in the mode `confirm`, and each round freezes a new
  corpus version. The latent obligations are those that stand after `confirm`.
- R2 needs 6 handoffs or more and 40 latent obligations or more. If the 8 items give fewer, the same two
  rounds run on `nav-shell` and `report-export`, and their items join. With fewer after that, R2 is not run
  and the report goes to the maintainer.

## R2: do the open cells name latent obligations on new handoffs?

### Method

The sensor is that of R1 with the revision above, on each new handoff, with `ds-r2-sensor.js`:

1. A blind extractor on `claude-sonnet-5-5` writes the spec of `remit-design-spec.v1`, with the prompt and
   the compile loop of `differential-d1`.
2. A blind extractor on `claude-sonnet-5-5` writes the surface addendum. `cells-enumerate --revision 2`
   compiles it, at most 3 rounds.
3. The first reader and the second reader on `claude-sonnet-5-5` read the handoff documents, the anchor
   list, the render list, the exports and the cell list. They see no tree.
4. `cells-status --revision 2` gives the ranked questions.
5. Three matchers, on `claude-fable-5-2`, `claude-opus-5-5` and `claude-sonnet-5-5`, read the blind audit
   questions of the handoff and the ranked questions. For each ranked question a matcher gives the audit
   questions that it names, and for each reading the audit reading that states the same behaviour. An audit
   question is **named** when the matchers on `fable` and `opus` each give one ranked question or more for it.

### Margins

| ID | Reading | Margin |
|---|---|---|
| R2a | Latent obligations that the ranked questions name | 70% or more |
| R2b | Latent obligations that a confirmed `sonnet` A0 run violates, named | 80% or more |
| R2c | Clear audit questions that the ranked questions name | 10% or less |
| R2d | Ranked questions before the build, median over the items | 12 or fewer |

- R2d counts the whole ranked list, and not only the K questions that the operator sees. K caps the
  questions that the operator sees, so a count after K cannot fail.
- R2a, R2c and R2d are read when the sensor is done. R2b is read when the A0 runs of R4 are graded.
- **R2 passes when the four readings pass. When one of them fails, the proposal ends by the stop rule.**
  The report goes to the maintainer, and no later run starts.
- Reported with no margin: the share inside the first 12 ranks, the counts by row and by kind, and the
  share of latent obligations that a cell of the table names without the reader flags.

## The runs of R3 and R4

- Arms on the new handoffs, 3 seeds for each item and for each subject:
  - **A0**: agent and visible CI, the task text of `design-fidelity-3-baseline`.
  - **A0q**: the arm of R0, `ds-r2-r0.js`.
  - **A4**: this design, `ds-r2-design.js`. The operator answers the first K ranked questions before the
    one build. The answers compile into the clause ledger. After the build, `design-settle` evaluates the
    ledger on the tree, and the operator answers the failed and unresolved rows and the defaults of up to K
    questions that no ask showed. The agent repairs each correction.
  - **A4d**: the same design with a full draft before the first question. The operator answers up to K
    questions with the defaults of the draft, the agent repairs, and a second ask of up to K follows.
- A0 runs first. If R2b fails, the other arms do not run.
- Each run gets a row in the bank of the current corpus version. A void run gets one rerun.

## R3: is asking before the build the better order?

| ID | Reading | Margin |
|---|---|---|
| R3 | Confirmed latent violations for each run, A4 against A4d, `sonnet` | A4 at or below A4d |
| R3 | Tokens for each run, A4 against A4d, `sonnet` | A4 below A4d |

R3 is shown when both readings pass. It is refuted when the Wilson interval of the A4 rate of pairs of a
run and a latent obligation lies wholly above the A4d rate. If R3 fails, the draft-first order is offered for
small tasks. R3 is no stop rule. The questions of each ask, and the share that changes nothing, are reported.

## R4: do fewer unfaithful changes reach done?

| ID | Reading | Margin |
|---|---|---|
| R4 | Confirmed latent violations for each run, A4 against A0q, `sonnet` | A4 at 75% of A0q or below |

The rate is the share of pairs of a run and a latent obligation. R4 is refuted when the Wilson lower bound
of the A4 rate lies above 75% of the A0q rate. **When R4 fails, the proposal ends by the stop rule.**
Tokens are reported for each arm.

## D3: is a failed row a real violation?

| ID | Reading | Margin |
|---|---|---|
| D3 | Failed rows of the final settle of the A4 runs that are real | 95% or more |

A failed row is real when its tree has a confirmed violation of a latent obligation that the matchers map its
question to. Below 90%, a probe is too coarse, and the probe library is repaired. The rows of A4d and the rows
of the settle before a repair are reported with no margin.

## Change before the runs: no subagent on Fable (2026-12-02)

The maintainer said on 2026-12-02 that no subagent runs on `claude-fable-5-2`. This change is fixed before
any run of this batch. A first `reconcile` round of the new handoffs had started with authors and readers on
`claude-fable-5-2`. It was stopped, and each file that it wrote was removed, so no handoff of it exists.

| Role | Before | Now |
|---|---|---|
| Authors, audit readers and the freeze of the new handoffs | `claude-fable-5-2` | `claude-opus-5-5` |
| Second grader of a `sonnet` run | `claude-fable-5-2` | `claude-opus-5-5` |
| Second grader of an `opus` run | `claude-fable-5-2` | `claude-sonnet-5-5` |
| Matchers of the sensor (R2a, R2c) | `fable` and `opus` | `opus` and `claude-haiku-5-5` |
| Matchers of the operator of A0q and A4, `sonnet` runs | `fable` and `opus` | `opus` and `haiku` |
| Matchers of the operator of A0q and A4, `opus` runs | `fable` and `sonnet` | `sonnet` and `haiku` |
| Operators that run a command | `claude-fable-5-2` | `claude-haiku-5-5` |

- The rule "no grader and no matcher on the model of its subject" holds in each row.
- A0 runs with `ds-r2-design.js` and the task text of the baseline, so no workflow agent runs with no model.
- R0 and C2 used `claude-fable-5-2` for the second grader and a matcher. The bars of R4 come from runs of
  this batch, so no margin of this batch reads a grade of Fable.
- `haiku` is a weaker model than `fable`. A question is named, or answered, only when the two matchers
  agree, so a weaker matcher can lower R2a and the answers of the operator. The report states the agreement
  of the two matchers.

## What follows

- After each result: a report in this directory that says what no person validated, an update of
  `reports/design-fidelity/STATE.md`, the next revision of the Charter document, and a comment on #2356.
- No agent closes or reopens an issue.
