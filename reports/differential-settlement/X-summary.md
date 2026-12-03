# Summary of the extension stages (X0 to X8)

Date: 2026-12-02. The record is `X-extensions-record.md`. Each stage has its own report. An agent on
`claude-fable-5-2` coordinated the stages. Each subagent ran on Opus, Sonnet or Haiku, and the workflow refuses
a call on another model.

## What each stage found

| Stage | Claim | Handoffs | Outcome |
|---|---|---|---|
| X1 | A design with its decisions inside is the better artifact | held out | **shown**: 1.7% of the open points wrong with the decisions as text, against 25.4% for a plain build |
| X1 | A cheaper model can build from it | held out | **shown**: `haiku` goes from 44 of 177 to 1 of 177 |
| X1 | Tests in the design improve the build over the text | held out | not shown: 2 against 3 of 177 |
| X2 | The author approves a default and writes less | development | does not stay: the written answers fall from 7.5 to 3 or 4, and each of two runs misses one half of the rule |
| X3 | The labels say which classes of question to stop | development | no class meets the rule: the default is wrong for a third of the matched questions or more in each class |
| X5 | A list of the code that no test constrains guides the second ask | development | does not stay: 8.5% against 5.3% |
| X5 | The size of a receipt, with no model | both | a proven test constrains 74% of the changed lines at most, and 19% have no constraint |
| XC | The parts that stay, as one arm | held out | **did not run**: no part stayed |
| X4 | Earlier decisions lower the count of questions | development | gate not passed: 24 questions against 24 |
| X8 | The agent disputes a faulty test | held out | **shown**: 24 of 24 plants disputed, and 0 of 85 other tests |
| X6 | Tests that stay hold a later change | held out | not shown: the later change broke no earlier test in either arm |
| X7 | Two builders and a merge | development | no label: the same product at three times the tokens |

## What it means for the product

1. **The record of decisions is worth more than the run that made it.** A builder that asks nothing gets the
   gain of the ask from that record, at the tokens of a plain build, and a cheaper model gets it too.
2. **The protocol of W4 was not improved.** Approval, pruning and the agenda each failed its rule on the
   development handoffs. Three variants of A8 give 33 violations in 416 pairs, 7.9%, and none is separate from
   the banked 5.3%.
3. **The load of the author stays the open problem.** Approval halves the written answers. Two thirds of the
   questions match no point of the benchmark, so a script cannot say which of them a person wants.
4. **The mechanical parts hold.** Each of the 289 proven tests of X1 passes at settle for each of three models.
   The agent disputes a planted test each time. The attribution gives a size for the receipt.
5. **One fault has no guard:** a test that binds one case of an answer. It shows in W3, X1, X2 and X5.

## What the stages could not test

- A person as the author. Each answer and each approval came from a script.
- A later change that conflicts with an earlier decision. The requests of X6 only reuse and extend.
- A split of a change with parts that share no file. The handoffs are too small.
- Reuse of earlier decisions by another measure than the count of questions.

## Changes to the record while it ran

- X2 ran two times. The script of the first run changed the text of the ask, which the record does not
  describe. The report of X2 gives the two runs.
- X3 took its labels from the runs of X2 and not from W5, because the runs of W5 hold no approval. No run of
  the pruned skill exists, because no class was pruned.
- The run ids hold no arm and no subject. The tool refuses an id that names the subject.
- The prompt of the two builders of X7 is not in the record. The report of X7 states it.

## Cost

About 169 M subagent tokens of the budget of 400 M. XC and the held-out part of X4 did not run.
