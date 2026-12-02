# D3r: a failed row against a confirmed violation, on the banked runs

Date: 2026-12-02. Proposal: revision 2 (`index.html`). Record: `R-first-batch-record.md` (commit
`84bcc217c`), fixed before the replay. Data: `D3r-data.json`. An agent wrote this report. No person read it.

## Result

**D3r is shown on its margin. The other direction, which no margin reads, is below 90%.**

| Reading | Result | Wilson 95% | Margin | Label |
|---|---|---|---|---|
| Real failed rows, `sonnet` ledger on the `opus` trees | 100% (80 of 80) | 95.4% to 100% | 95% or more | shown |
| Real failed questions, the same direction | 100% (39 of 39) | 91.0% to 100% | none | — |
| Real failed rows, `opus` ledger on the `sonnet` trees | 75.7% (246 of 325) | 70.7% to 80.0% | none | — |
| Real failed questions, the same direction | 50.7% (37 of 73) | 39.5% to 61.8% | none | — |
| Classes with one verdict, `sonnet` pools | 88.3% (326 of 369) | 84.7% to 91.2% | none | — |
| Classes with one verdict, `opus` pools | 89.4% (1036 of 1159) | 87.5% to 91.0% | none | — |

The record reads the `sonnet` ledger only. Its point and its Wilson lower bound are at 95% or more, so
the label is "shown", and the repair rule of the record (below 90%) does not apply.

## What the replay did

- It took the 82 `sonnet` questions and the 105 `opus` questions of D1 at `k=5` that touch a gold
  obligation. A script labelled each class from the confirmed grades of its runs, and each fact of a
  question became one clause.
- The `sonnet` ledger has 142 clauses, and 115 of them have no rejected value, so they cannot fail. The
  `opus` ledger has 528 clauses, and 441 cannot fail.
- On the 30 trees of the other subject, the `sonnet` ledger gave 240 passed, 80 failed and 390
  unresolved rows. The `opus` ledger gave 2068 passed, 325 failed and 247 unresolved rows.

## Where the failed rows are

- **`sonnet` ledger.** The 80 failed rows are on 11 trees of 3 items, and they touch 4 latent
  obligations: V2 of `day-feed`, C11 and V6 of `invoice-drawer`, and V3 and V5 of `invoice-list`. Each
  failed row is real. The rows of one tree are not independent: 16 of them can come from the style facts
  of one element. So 80 of 80 is a weaker claim than 80 independent rows.
- **`opus` ledger.** The 79 failed rows that are not real have two causes.
  - 44 rows are the style facts of one element on one `invoice-list` tree (`s2.9cedbb22`). The
    second grader marks V5 violated on that tree, and the automated grader gives no verdict for V5
    there, because its check gives an error. So the violation is not confirmed. This is a gap of the
    grader. It is not a gap of the probe.
  - 35 rows are on the 5 `sonnet` trees of `event-popover`. The facts are the attribute set and the
    text of the popover and of the open row. The `opus` runs that wrote one value of these facts
    also violated C6, so the script rejected that value. The `sonnet` trees have the same value, and the
    two graders agree that they satisfy C6 and C7. The fact does not decide C6, because C6 is about the
    rows that are not open. The rejected value went with a violation and did not cause it. This is the
    coarse probe that the record names.

## What this means for the design

- A class label from runs can reject a value that only goes with a violation. With an operator, the
  same risk exists when a question shows a fact that does not decide the point. Assumption A1 says that the
  judgement of the operator depends only on the fact values of the question. The `event-popover` case is a
  fact whose value does not carry the point.
- In revision 2 the facts of a clause come from the example of a cell, which is chosen to tell the
  readings apart. This replay used the probes of revision 1 and the splits of a pool. It does not test
  the cell probes. D3 on the runs of R4 tests them.
- The record fixed the `sonnet` direction as the margin before the replay. The other direction is below
  90%, and this report states it so that the next record can read both directions.

## What the agent knew and what changed after the record

- The record was fixed before the replay. No rule changed after it.
- The agent observed the facts again with the code of D1, because D1 kept no fact value. The counts
  of the automated grades are those of C2.
- The replay reads no new model output. It reads the second grades of C2.

## What no person validated

No person read a class label, a clause, a row or this report. The labels rest on the automated grader and
on one second grader on `claude-fable-5-2`, and agents wrote and audited the gold records that the grader
reads. The six handoffs were written by agents, and the agent that wrote the proposal read each miss of them.
The touch rule is the mapping of D1 from a question to a gold obligation, and no person checked it.
