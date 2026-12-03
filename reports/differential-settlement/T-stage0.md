# Stage 0: the triage does not pass its gate, and the experiments stop

Date: 2026-12-02. Record: `T-design-time-record.md` (commit `aa6a706f3`), fixed before this stage. Data: `T0/`.
An agent on `claude-fable-5-2` coordinated the stage and wrote this report. No person read it.

## Result

**The development gate fails. No triage over the features of the record covers 60% of the confirmed
violations with 6 points for each handoff. By the record, no later stage runs: no run started on the 8 new
handoffs, and T1 to T4 have no result.**

| Reading, six development handoffs, `sonnet` | Covered violations, of 92 | Share |
|---|---|---|
| Gate: 6 points for each handoff, one handoff held out in turn | 55.2 or more | 60% |
| Best triage of 240 forms, held out | 41 | 44.6% |
| Best triage of 117 forms, fitted and read on the same six handoffs | 54 | 58.7% |
| Fixed order of revision 2, first 6 points | 28 | 30.4% |
| Fixed order of revision 2, first 12 points | 41 | 44.6% |
| 6 points at random, mean of 2000 draws | 13.5 | 14.7% |
| The best 6 points for each handoff, with full knowledge | 77 | 83.7% |
| The best 3 points for each handoff, with full knowledge | 60 | 65.2% |

- The gate is not close. A table that is fitted and read on the same handoffs is the top limit of each table
  over these features, and it lies below the gate also.
- The stage has no label, because it reads development handoffs only.

## What the triage does do

| Points for each handoff | Best triage, held out | Fixed order of revision 2 |
|---|---|---|
| 3 | 22.8% (21) | 10.9% (10) |
| 6 | 44.6% (41) | 30.4% (28) |
| 12 | 55.4% (51) | 44.6% (41) |
| 18 | 57.6% (53) | 46.7% (43) |
| 24 | 68.5% (63) | 63.0% (58) |

- The best form scores a point by its row and its kind label, with no other term.
- It covers 3 times what a random choice covers, and with 6 points what the fixed order covers with 12.
- So the features hold a signal. It halves the load for the same cover. It does not reach the cover that the
  record asks for.

## Why it fails

- **Most points are not open points that matter.** The sensor gives 264 points on the six handoffs. The two
  matchers map 42 of them to a latent obligation, and 21 of them (8%) to one that a run violates.
- **The kinds do not carry over from the gold records to the points.** The rates by kind of the record are
  rates among real latent obligations. The label agent gives the kind "state that the mockup does not show"
  to 82 points, and 4 of them carry a violation. It gives "stale mockup value" to 15 points, and 1 carries one.
- **The sensor is not the limit.** Some point names an obligation for 77 of the 92 violations (83.7%), and 18
  of the 21 violated obligations. The points that matter are in the list. The features do not tell them from
  the others.
- **By handoff, the held-out triage is uneven.** It covers 10 of 10 violations of `member-table` and 1 of 18 of
  `event-popover`, where the points that matter are open points of four rows.

## What ran

| Step | Agents | Result |
|---|---|---|
| Cells of revision 2, with the specs and the addenda of R1 | none | 337 cells |
| First reader, second reader | 12 on `claude-sonnet-5-5` | 104 reader flags |
| Status and rank, revision 2 | none | 264 points, from 32 to 59 for each handoff |
| Matchers | 6 on `claude-opus-5-5`, 6 on `claude-haiku-5-5` | 42 points map to a latent obligation |
| Label agent | 6 on `claude-sonnet-5-5`, `workflows/ds-short-list-label.js` | one kind for each point |
| Fit, `T0/fit.py` and `T0/fit2.py` | none | 240 forms held out, 117 forms in sample |

- The subagents used about 2.9 M tokens. No subject ran, and no agent ran on `claude-fable-5-2`.
- No code of the tool changed. The arms `A6` and `A6c` and the commands of the record were not built, because
  the gate comes first.
- The target of a point is the count of confirmed `sonnet` violations of C2 on the latent obligations that the
  two matchers map it to. The second grades of C2 came from `claude-fable-5-2`, before the rule on that model.

## The forms that the agent tried

1. **A table of means** (`fit.py`, 132 forms). The score of a point is the mean target of its bucket, shrunk
   to the mean of all points. Buckets: 11 sets of the features row, class, status, kind of example and kind
   label. Options: two weights of the shrink, a score that falls for each point already taken from a bucket,
   and one point for each surface. Best: row and label, 41. Median: 30. Worst: 16.
2. **An additive model** (`fit2.py`, 108 forms). A ridge regression over one column for each value of a
   feature, on the target or on "has a violation". Best: row, status and label, 40.
3. **The top limit** (in sample, 117 forms of the table of means, with no hold out). Best: 54.

`T0/fit-forms.json` and `T0/fit2-forms.json` hold each form and its result. The agent tried no other form and
no other feature. The record allows the features above and one kind label, and nothing else from a model.

## What changed during the stage

- The first reader of `member-table` wrote `"example": null` for 10 flags, which the schema refuses. The agent
  removed the 10 empty fields and changed nothing else. The file as the reader wrote it is
  `T0/member-table.reader1.raw.json`.
- No margin and no rule of the record changed.

## What this means for the design

- **Part 1 of the design, the triage, is not shown.** A fixed table over what Remit has before a build does
  not find the few points where the default of the builder is wrong. The short list of 6 is not supported.
- **The finding that the record builds on stands.** The default of the builder is fixed for each point, and 3
  points for each handoff hold 65% of the violations when the sensor is the source. The problem is still to
  find them, and this stage did not solve it.
- **The agent that asks its own questions stays the best arm found.** It knows its own default. In R0 its
  answers reached 63% of the latent pairs with up to 24 points for each run.
- **Part 6, the acceptance criteria, has no result.** T4 came after T1 in the order of the record, so it did
  not run. It does not need the triage: the answers of the asking agent can become criteria also. That is a
  new record.

## What the maintainer decides

No agent starts one of these. Each needs a new record.

1. **A signal that this record did not allow.** For example a blind agent that states the default that it
   builds, against a second estimate of what the author wants. The record allowed one kind label only.
2. **A triage after the build.** The default is then a fact that a probe reads, and not a guess.
3. **The criteria on the asking agent.** A0q with each answer as a criterion that the build can run, against
   A0q alone. It tests the hypothesis of the maintainer with no triage.
4. **Stop here.** The asking agent is the result of the programme, at 2.5 times the tokens of a plain build.

## What no person validated

No person read a point, a flag, a label, a match or this report. Agents wrote and audited the six handoffs and
their gold records, and the agent that wrote the proposal read each miss of them. One reader run and one label
run stand behind each handoff, so the numbers do not show the variance of the sensor. A point counts only when
the matchers on Opus and on Haiku both map it, which lowers each count on this page. The fit rests on 21 points
with a violation.
