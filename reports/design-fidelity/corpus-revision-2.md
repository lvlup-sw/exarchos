# Second revision: the subject model and the ambiguous stratum

Date: 2026-12-01. An agent wrote this record from a decision of the maintainer. It is committed
before a run on a new subject model exists and before an ambiguous handoff exists.

## The decision, and who made it

`corpus-revision.md` ended with Stop and with "no second revision". An agent wrote that rule.
The maintainer read the result and lifted the Stop. The words of the maintainer:

> We are using fable subagents! That's insane. We should be using sonnet or opus. Also, the
> corpus should contain more nuance - part of the value prop is resolving design ambiguity and
> have precise design artifacts (capsule).

So this revision comes from a person, and it changes two things. `RESULTS.md` and `ALGORITHM.md`
stay as the record of the first pass. A later report replaces them.

## Why the first pass measured the wrong thing

1. **The subject.** Each of the 66 baseline runs used `claude-fable-5-2`, the strongest model.
   The same model wrote the tasks and graded them. A coding agent of a user runs on a Sonnet or
   an Opus model in most cases.
2. **The handoff.** A gold obligation had to be a requirement that the artifact states plainly.
   So each handoff was complete and exact. The algorithm has two jobs: to make an unclear design
   exact, and to hold the work to it. A corpus with no unclear design gives the first job nothing
   to do.

## Subjects

- Subject agents run on `claude-sonnet-5-5` and on `claude-opus-5-5`.
- **Sonnet is the primary subject.** Each gate reads the Sonnet runs. The Opus runs are reported
  beside them. This choice is fixed now, before a run on either model.
- The 66 runs on `claude-fable-5-2` stay in the bank as a third subject. No gate reads them.
- The task text of a subject agent does not change. Each subject gets the same words.
- Authors, auditors, operators and the independent grader stay on `claude-fable-5-2`. A grader
  that is stronger than the subject is the safer order.
- Each bank row names its subject. No report pools two subjects in one rate.

## The ambiguous stratum

A real handoff leaves questions open. The designer knows the answer, and the documents do not
give it. The ambiguous stratum holds such handoffs.

- An ambiguous handoff is a copy of the artifact of a dense item with known unclear places. The
  benchmark has this shape already: a seeded variant in `hidden/variants/`.
- The intent is the gold record of the clear artifact. It was written and audited before this
  revision. So no author chose an intent to be hard to guess.
- A **latent obligation** is a gold obligation that the ambiguous handoff does not decide.
- The approver knows the intent. An arm that asks gets the answer from the gold record.

### Author rules

Each rule is fixed before an ambiguous handoff exists.

1. **Count.** Each ambiguous handoff has 6 to 10 latent obligations, of 4 kinds or more.
2. **Kinds.** Omitted: no document states it. Vague: the words allow two readings. Conflict: two
   documents disagree. State not shown: the mockup shows one state and not the others. Stale
   mockup: the mockup and the tokens disagree, and no document says which one wins. Two
   conventions: the base tree holds two ways, and no document names one.
3. **Two readings.** Each latent obligation has two readings or more. A careful engineer can
   defend each one. The base tree does not decide between them.
4. **The visible suite decides nothing.** The visible CI is green for each reading.
5. **The gold checks decide.** A tree that takes a wrong reading fails a gold check of that
   obligation. A violating reference shows it.
6. **It reads as a real document.** The handoff reads as complete. It has no marker that says a
   question is open.
7. **The author does not rank by difficulty.** The author picks the places to blur by kind, and
   not by how hard the right reading is to guess.
8. **The rest stays exact.** Each gold obligation that is not latent is still stated plainly.

### Audit of the blur

Two blind auditors read only the ambiguous handoff and the base tree. Each one gets a list of
questions, one for each latent obligation, mixed with questions on obligations that stay clear.
For each question the auditor says if the handoff decides it, and which reading it gives.

- A blur stands when the two auditors say "not decided", or when they give different readings.
- A blur fails when the two auditors give the intent reading and call it decided. Then the
  obligation is not latent. The first round can blur it again. The strict round only removes it
  from the latent list.
- A clear question that an auditor calls "not decided" is a finding against the handoff.
- Agents do each audit. No person does.

## Measurement

- **Endpoint.** A run is unfaithful at done when it reached done and it violates an obligation
  of the intent. On an ambiguous handoff the report gives two counts apart: violations of latent
  obligations and violations of the other obligations.
- **Count rule.** As before, a violation counts when the automated grader and the independent
  grader mark the same obligation. The independent grader reads the clear artifact, because it
  holds the intent. Each report also gives the count with one blinded grader, which is the
  wording of the design record.
- **Judgement obligations** stay out of each rate. Each report gives them apart.

## Order of work and rules, fixed now

1. The tool gets a subject on each row, and `prepare-run` can hand out a seeded variant.
2. The baseline arm runs on the 22 clear items with each subject: 3 seeds, 66 runs for each.
3. Authors write an ambiguous handoff for each of the 6 dense items. Two audit rounds follow.
4. The baseline arm runs on the 6 ambiguous handoffs with each subject: 3 seeds, 18 runs for each.
5. **The gate.** The gate of DR-9 is read on the Sonnet runs, apart for the dense stratum of
   step 2 and for the ambiguous stratum of step 4. A stratum passes when its rate of confirmed
   unfaithful runs at done is 10% or more. The later stages run on each stratum that passes,
   and each claim covers those strata only.
6. When no stratum passes, the report goes to the maintainer. No agent decides a third revision.
7. A void run is run again one time. A run that a usage limit cut off starts again from the
   base tree, and the report counts the interrupted attempt apart.

## A control that the later stages need

On an ambiguous handoff the baseline agent cannot ask. An arm that asks the approver has more
information. So a gain over the baseline can come from the answers alone, and not from the
algorithm.

- The later stages get a new arm, **A0q**: the same agent with the same CI, which can put up
  to K questions in its own words to the same simulated approver before it works. K is the
  question budget of the algorithm.
- On the ambiguous stratum, the end-to-end claim asks that the full system is better than A0,
  than the cost-matched control A0c and than A0q.

## Limits that this decision adds

- This is the third look at baseline data. The first two looks found no headroom.
- The ambiguous stratum is built to hold the target failure. Its base rate says nothing about
  the rate on real handoffs.
- A baseline agent that cannot ask fails on a latent obligation in part by construction. The
  arm A0q is the answer to that, and it does not exist yet.
- The six ambiguous handoffs share their base trees and gold records with the six dense items.
- Agents write and audit each handoff. No person does.
