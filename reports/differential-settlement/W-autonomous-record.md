# Record: an autonomous search for a workable design (W0 to W4)

Date: 2026-12-02. **Status: fixed.** On 2026-12-02 the maintainer asked for workflows that experiment and
optimize with no stop for approval, until a workable solution exists. The maintainer allowed changes to the
algorithm and to the value of the product. An agent on `claude-fable-5-2` wrote this record and coordinates the
stages. This commit fixes the record before the first stage.

## What changes from the records before

- `G-guided-record.md` waited for an approval before each stage. This record does not wait. It replaces the order
  of that record, and it keeps its evidence.
- The search is free on the six development handoffs. The 8 new handoffs stay held out, and one stage reads them
  one time, with margins that this record fixes now.
- One rule of the earlier goal is open to change: "no model writes a clause check". G0 showed that a value that
  a reader predicts makes no working check. In this record the building agent can write a test for an approved
  point. Remit runs it and admits it with no model. Remit still makes no model call.

## The design that the search starts from

1. **Decompose.** A skill guides the building agent through the design. The agent lists the points that the
   design leaves open and asks the author about up to K of them.
2. **Bind.** For each answer, the agent writes one small test that runs in the project. Remit admits a test only
   when a mechanical rule shows that it can fail.
3. **Build.** The agent builds until each admitted test passes.
4. **Settle.** Remit runs the admitted tests on the final tree: each approved point is implemented, violated or
   not checkable.
5. **Review.** After the build the agent states what it chose at each other point, and the author corrects.

The search can change each part. It keeps a change only when a measure of the development handoffs moves.

## Stages

| Stage | What it does | Reads | Measure |
|---|---|---|---|
| W0 | An agent on Opus builds a command that runs a test file on a tree of the corpus: the base tree, the conforming reference and each violating reference | no handoff | a smoke test |
| W1 | Optimizes the text of the skill on the ask phase only: no build. Each round, agents on Opus write variants, `sonnet` subjects ask, two matchers map the questions, and a script scores them | development | share of the confirmed A0 violations on an obligation that the first K questions reach |
| W2 | Optimizes how a test is written and admitted. A `sonnet` agent writes a test from an answer, and the command of W0 runs it on the reference trees | development | share of the latent obligations with an admitted test that passes the conforming tree and fails the violating one |
| W3 | Runs the whole protocol on the development handoffs, to find faults of the harness | development | confirmed violations against the banked A0q runs |
| W4 | Confirms the frozen protocol against A0q | **held out** | the margins below |

- W1 and W2 use proxies, because a full run costs about 2 M tokens and a proxy run costs a tenth of that.
- A text of the skill names no part of a development handoff. A script refuses a variant that holds the name of
  an item, a family or an export of the six handoffs.
- The coordinator can add a stage or repeat one on the development handoffs. It states each change in the report.

## The confirmation, fixed now

Runs: A0q and the frozen arm on the 8 new handoffs, 3 seeds for `sonnet`. `opus` runs 1 seed with no margin.

| ID | Reading, `sonnet` | Margin |
|---|---|---|
| N1 | Confirmed latent violations, the frozen arm against A0q | at 60% of the A0q rate or below |
| N2 | Confirmed violations of the other obligations, the frozen arm against A0q | at most 2 points above the A0q rate |
| N3 | Questions that the operator sees, median for each run, the frozen arm against A0q | at or below A0q |
| N4 | Answered pairs with an admitted test that passes at settle, and a confirmed violation | 5% or less |
| N5 | Answered pairs with an admitted test | 50% or more |

- N1 is refuted when the Wilson lower bound at 95% of the rate of the frozen arm lies above 60% of the A0q rate.
  N4 is refuted when its Wilson lower bound lies above 5%. Each other case that misses a margin is "not shown".
- **The solution is workable when N1, N2 and N3 are shown.** The claim of a mechanical check also needs N4 and N5.
- If the search changes the algorithm so that a reading has no meaning, the coordinator changes that reading in
  a commit before the first run of W4, and the commit states the reason. No margin changes after a run of W4.
- If W3 shows no gain on the development handoffs, W4 does not run, and the report says what failed.

## Rules

- The agent on `claude-fable-5-2` is the coordinator only. Each subagent is on Opus, Sonnet or Haiku.
- Sonnet is the primary subject. No grader and no matcher runs on the model of its subject.
- A violation is confirmed when the automated grader and one blind second grader mark the same gold obligation.
- No packet, no answer and no text of the skill holds a key, a stratum or a gold id. Each answer is scanned
  before a subject sees it, and each extract is scanned after its run.
- An agent that writes a test sees the handoff and the answer. It does not read `hidden/`, a reference tree or
  a gold check.
- Work stays in `tools/evals/design-fidelity/` and `reports/`. Nothing under `src/` changes. No agent closes or
  reopens an issue.
- **Budget: 250 M subagent tokens for the five stages.** The coordinator stops and reports when a stage does
  not fit in what is left.

## Changes before W4 (2026-12-02)

The record allows a change of a reading before the first run of W4. This commit makes three. `W-development.md`
gives the reasons, and no run of W4 exists yet.

1. **N4 and N5 read a proven test.** A test is proven when it fails on the tree before the change, or before the
   repair, and passes at settle. A test that passes before the change is a guard. It stays in the build, and N4
   and N5 do not count it. The record said "admitted test" and did not say what admits a test.
2. **The operator names the audit question that it answers,** in A0q and in A8. In W3 the fixed answer text
   misled the agent 3 times, because the agent read it against its own example. `operator-answer --packet` adds
   the question, and the leak scan reads it too. A scan of the 8 new handoffs found no secret in a question.
3. **The frozen arm is A8** as `workflows/ds-w3-protocol.js` runs it at this commit, with the skill text and the
   guide for a test that the file holds. The glue scripts are `W3/admit.py` and `W3/read.py`.

The runs of W4 are prepared at this commit: 64 rows in the bank of corpus 10. The margins N1 to N5 do not change.

## What follows

- A report for each stage in this directory, an update of `STATE.md`, and the next revision of the Charter
  document when the search ends.
