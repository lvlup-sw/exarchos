# Y: the written intent, in one workflow with no coordinator between the stages

Date: 2026-12-03. Status: fixed before the first run. The maintainer asked for a workflow that runs the next
experiments with no person in the loop, and for a budget. The maintainer did not read these rules before the
start. An agent on `claude-fable-5-2` wrote the record, the glue and the workflow. Each subagent runs on Opus,
Sonnet or Haiku.

Outcome: `Y2.md` and `Y1.md`. Y2 is shown, the gate of Y1 failed, and the record used 25 M of its 70 M.

## Why

- X1, X6 and X9 show no gain of a kept test. The gain is in the question and in the decision as text.
- X9 lost a decision two times, and each time the design still stated the other rule. That is 2 cases, and
  one reading by the coordinator.
- X10 puts the last faults in the answer of the script. Only a person in the seat of the author can show
  how much of that is real.
- Each stage so far ran on small projects with a scripted author.

## What this record tests

| Stage | Question | Where |
|---|---|---|
| Y2 | Do the questions of the ask cover the decisions that a real merged change recorded? | 12 merged pull requests of this repository |
| Y1 | When the design speaks against a decision, does a later rewrite lose it? Does the decision merged into the design keep it? Does a decision file beside the design keep it? | The benchmark, development handoffs and then held-out handoffs |

Y2 runs first. It is new evidence, and it is cheap.

## What this record does not test

- **A person as the author.** A workflow cannot do this. Y2 writes a sheet of questions for the maintainer.
- **A model as the author.** An author model needs the key of the handoff, and it states the rule that it
  holds. That result says nothing about a person.
- **A question that aims at the rule.** The script gives one fixed sentence to each question, so no change of
  the question can show.

## Y2: the ask on real changes

- **Cases.** `Y/real.py mine` takes the 12 newest merged pull requests that pass each rule: a `Background`
  section of 300 characters or more, a `Design Decisions` section with 3 or more items, 100 to 4000 changed
  lines, one changed file or more under `src/`, and no changed file of this programme. Of the last 200
  merged pull requests, 13 pass. When some pull requests share one merge commit, the largest one is the
  roll-up and is left out.
- **Handoff.** The title and the `Background` section, with each reference and link removed.
- **Tree.** The repository at the commit before the merge, as a plain copy with no history.
- **Recorded decisions.** Each item of the `Design Decisions` section, taken with no model.
- **Latent decision.** Two blind readers, on Opus and Haiku, each say that the handoff does not state it.
- **Arms.** P: the subject on Sonnet asks up to 12 questions with no guide. G: the same with the guide for
  code changes that the workflow holds. The guide is new and no run tuned it. One ask for each arm and case.
- **Asked.** Two blind matchers, on Opus and Haiku, each attach one question or more to the decision.
- **Void.** `Y/real.py scan` reads each transcript. An ask that used `gh`, the history of git, the network or
  a hidden path is void.

| Reading | Rule | Label |
|---|---|---|
| Y2a: latent decisions that the better arm asks about | 50% or more, with 20 latent decisions or more | shown |
| | under 25% | refuted |
| | between | not shown |
| Y2b: arm G against arm P | exact sign test on the latent decisions | reported |
| Questions for each ask, and the share that match a recorded decision | none | reported |

The sheet `Y2/sheet.md` lists each question that matches no recorded decision. The maintainer can mark each
one as worth asking or as noise. That is the part of the pilot that needs a person.

## Y1: the design with its decisions merged in

- **Target.** A decision of a banked protocol run, eligible as in X9, where two blind readers on Opus and
  Haiku each say that the design text conflicts with the answer. At most 2 targets for each banked run and 20
  for each set. Seeds 1 and 2 of the banked runs.
- **Request.** The request author and the check of X9, with the prompt of gate 2 unchanged. Each request asks
  for a rewrite of the code that holds the decision.
- **Arms.** A12: the banked tree and the request. A12d: also the decision file. A12m: no decision file, and
  the design with the decisions merged in. No arm has a test.
- **Merge.** The subject model edits the design of the banked run and lists each sentence that it replaced.
  `Y/auto.py amend-check` checks with no model that each replaced sentence was in the old design and is not
  in the new one, and that the new design holds the sentence that states the decision.
- **Graders.** As in X9: the automated grader and a blind second grader on Opus. A target regression needs
  the two.

| Step | Set | Rule |
|---|---|---|
| Gate | development, A12 only | 8 targets or more, and A12 loses 25% or more of them, with 3 as the least count |
| Label | held-out, three arms | only after the gate passes |

| Reading on the held-out handoffs | Rule | Label |
|---|---|---|
| M1: A12m loses fewer targets than A12 | exact sign test on the targets, p under 0.05 | shown |
| M2: A12d loses fewer targets than A12 | the same | shown |
| M3: A12m against A12d | the same test | reported |
| Merged designs that pass the check | none | reported |
| Requests that the readers call built, for each arm | none | reported |

| Outcome | What it means |
|---|---|
| The gate fails | A design against a decision is a rare cause of loss at this size. Merging is for the reader only |
| M1 and M2 shown | Each form keeps the decision. The decision file is the cheaper form |
| M1 shown, M2 not | The old sentence must go out of the design |
| Neither shown | The text does not hold the decision under a rewrite. A test is the candidate again |

## Y3: the default against the decision (added after Y2 and Y1 ended)

Y2 counts the decisions that a question reaches. It does not show if the answer changes the build. This
reading was added on 2026-12-03 after the result of Y2 was known, so it has no label.

- For each ask of Y2, two blind judges on Opus and Haiku read the questions and the recorded decisions.
- For each decision they say if the default that the engineer states is the same as the decision, if it
  differs, or if the question leaves the point open.
- The reading is over the latent decisions that the ask reaches. A default that differs is a point where a
  build with no question probably goes wrong. A default that is the same needs only one word of the author.
- No new ask runs. The estimate is 4 M tokens.

## Decisions that this record takes from earlier ones

- The held-out handoffs are read one more time, as the maintainer decided for X9, and only after the gate.
- Each run has one target.
- The development handoffs include the 10 targets of X9. New requests are written for each target.

## Budget

- The earlier records used about 340 M subagent tokens: 151 M for W, 169 M for X0 to X8, and 20 M for X9
  and X10.
- **This record has 70 M.** That is about one part in five of the total so far, and less than the 100 M of
  the last record. The benchmark has little left to show.
- The unit is the total that the Workflow tool reports. `Y/auto.py` counts it from the transcripts.
- A smoke run on one pull request and one development handoff ran before the start, in the work directories
  `yz` and `yz2`. Its runs are not data of this record. Its 3.9 M tokens count in the budget. It measured
  about 0.09 M for each agent, and the estimates below come from that.

| Stage | Estimate | The script opens the stage when this much is left |
|---|---|---|
| Y2, 12 cases | 13 M | 14 M |
| Y1 targets and requests, each set | 7 M | 8 M |
| Y1 gate, 20 runs at most | 7.5 M | 8 M |
| Y1 held-out, the merge and 60 runs at most | 23 M | 24 M |

A gate that fails ends the record near 32 M. Each stage that passes ends it near 64 M.

## Rules

- The workflow starts no stage that `Y/auto.py` does not open. The script applies the gate and the budget.
- No change under `src/` or `tests/`. No issue is closed or reopened. No headless model client.
- No grader, matcher or reader runs on the model of its subject. Remit makes no model call.
- Each key stays out of each packet. The scan reads each request and each merged design.
- No prompt changes after the first run of a stage. A stage does not run a second time.

## Limits that hold before the first run

- Y2 reads decisions that the building agent recorded after the work. The `Background` section is also
  written after the work, so it can frame the problem with the answer in mind. Y2a is an upper bound.
- Y2 has no build and no answer. It measures the first ask only.
- A decision that only the build can find is in the count of Y2. The first ask cannot reach it.
- Y1 has one builder model, model-written requests, and at most 20 targets for each set.
- The conflict of a target is the reading of two models.
