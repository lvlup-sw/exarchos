# Two checks after the stop of #2356

Date: 2026-12-02. Epic: #2356. Record: `checks-record.md` (commit `3e4fb1769`), fixed before a matcher or a
second grader ran. Data: `checks-data.json`, `checks-matches.json` and `checks-second-grades.input.json`.
An agent wrote this report. No person read it.

## Result

**C1 fails: the flags name too few latent obligations. C2 passes: the ambiguous handoffs give a stratum
with headroom.**

| ID | Reading | Margin | Result | Wilson 95% | Label |
|---|---|---|---|---|---|
| C1a | Latent obligations that the flags name | 70% or more | 53.2% (25 of 47) | 39.2% to 66.7% | refuted |
| C1b | Clear questions that the flags name | 10% or less | 2.5% (1 of 40) | 0.4% to 12.9% | shown |
| C2 | Confirmed unfaithful changes at done, `sonnet` | 10% or more | 100% (30 of 30) | 88.6% to 100% | shown |

C1 passes only when C1a and C1b pass, so C1 fails. The `opus` rate of C2 is 30 of 30 also, and no margin
reads it.

## C1: what the flags name

- The two matchers gave the same answer on each of the 87 questions. So the rule "the two matchers agree"
  removed no match.
- The six specs hold 47 flags. 25 flags name a latent obligation, and one of those names a clear question
  also. 22 flags name no question of the audit. This report does not say if those 22 are real open points.
- The one clear question that a flag names is on `day-feed`: "can the change add a token". The flag is the
  conflict on the row padding, which names a latent obligation also.

| Group | Named |
|---|---|
| Behavioural | 13 of 20 |
| Visual | 7 of 14 |
| Constructive | 4 of 8 |
| Scope | 1 of 5 |
| Kind `conflict` | 4 of 4 |
| Kind `omitted` | 7 of 12 |
| Kind `stale-mockup` | 3 of 6 |
| Kind `state-not-shown` | 3 of 6 |
| Kind `two-conventions` | 3 of 6 |
| Kind `vague` | 5 of 13 |
| The handoff blurs the statement | 20 of 35 |
| The handoff removes the statement | 5 of 12 |

By item: `day-feed` 7 of 8, `event-popover` 5 of 8, `invoice-drawer` 4 of 8, `invoice-list` 4 of 9,
`invite-dialog` 4 of 7, `member-table` 1 of 7. One extractor wrote each spec one time, so the report has no
estimate of the spread between two extractions of one handoff.

### The reader against the pool

Each row reads the same 47 latent obligations. The noise readings are not the same reading: C1b counts the
40 clear questions of the audit, and D2 counts the 159 clear gold obligations.

| Sensor | Latent obligations found | Noise |
|---|---|---|
| Pool of 5 `sonnet` runs, split by probes (D1, D2) | 25.5% (12 of 47) | 24.5% (39 of 159) |
| One blind reader of the handoff (C1) | 53.2% (25 of 47) | 2.5% (1 of 40) |
| The reader or the pool | 66.0% (31 of 47) | not read |

The reader finds two times as many latent obligations as the pool, with one flag for each 5 questions of
the pool (47 flags for 6 items, against a median of 21.5 questions for each item). The two together stay
below the margin of 70%.

## C2: the gate

- One second grader on `claude-fable-5-2` read each of the 60 packets. It returned 1060 grades for each
  subject.
- The two graders agree on 97.5% of the rated pairs for `sonnet` (kappa 0.86) and on 97.8% for `opus`
  (kappa 0.87).
- Each of the 30 `sonnet` runs has one confirmed violation or more, and each of the 30 `opus` runs also.

| Subject | Confirmed latent violations | Confirmed violations of each other obligation | Automated latent | Second grader latent |
|---|---|---|---|---|
| `sonnet` | 92 | 1 | 98 | 95 |
| `opus` | 82 | 0 | 88 | 86 |

Almost each unfaithful change is on a latent obligation. On the obligations that the handoff decides, the
runs are faithful: 1 confirmed violation in 60 runs. This agrees with the two failed gates on the clear
handoffs.

## The two checks together

Each count below reads the confirmed grades of the 5 `sonnet` runs of an item.

| Latent obligations | Count | A flag names it | A flag or a pool split |
|---|---|---|---|
| No run violates it | 26 | 12 | 16 |
| Some runs violate it | 6 | 5 | 6 |
| Each run violates it | 15 | 8 | 9 |
| One run or more violates it | 21 | 13 | 15 |

- **For 26 of the 47 latent obligations, no `sonnet` run is wrong.** The default of the model is the intent
  reading. A question on such an obligation costs the operator time and changes no result.
- **The flags name 13 of the 21 obligations that a run violates** (62%). Those 13 hold 53 of the 92
  confirmed latent violations (58%). With the pool splits, the count is 62 of 92 (67%).
- **The flags name 8 of the 15 obligations that each run violates.** The pool cannot see these by its
  design (limit G6). The reader sees about half of them.
- The 8 violated obligations with no flag: 3 behavioural ones where the handoff says nothing or is vague
  on an edge input, 3 where the mockup is stale, and 2 where the mockup does not show a state or a
  pointer look. For `opus` the counts are 12 of 20 and 48 of 82.
- An earlier count in `D1-D2.md` gave 16 obligations that each `sonnet` run violates. That count reads the
  automated grader only. The confirmed count is 15.

## What the agent knew

- The agent fixed the margins after it knew the results of D1 and D2, and before a matcher or a second
  grader ran. The margins are those of D1, D2 and the design record of the benchmark.
- The matchers did not see a stratum, an intent reading or a gold id. The key was in another directory.
- The second grader saw the clear artifact and the implementation, as the baseline workflow does. No
  subject of these runs is a Fable model.
- `corpus-revision-2.md` names 18 runs for the gate. C2 read all 30, as the record says.

## What follows

- The report goes to the maintainer. No agent closes or reopens an issue. Nothing under `src/` changed.
- C1 does not support the fallback "blind readers as sensor" at the margin of D1. It does show that the
  reader is a better sensor than the pool on these six handoffs.
- C2 passes the gate that failed two times on the clear handoffs. By the fixed order of
  `corpus-revision-2.md`, the step after a passed gate is the arm A0q. The maintainer decides if this
  gate reading stands, because the record of C2 is newer than that order.

## What no person validated

No person read a flag, a match, a grade or this report. Two models decided if a flag names a question,
and the rule for "names" is a judgement. One model wrote each spec. One model was the second grader, and
agents wrote and audited the gold records that the automated grader reads. 9 of the 47 latent obligations
stand on one blind reader only.
