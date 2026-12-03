# W0 to W3: a guided ask with a test for each answer, on the development handoffs

Date: 2026-12-02. Record: `W-autonomous-record.md` (commit `2f6dda703`). Data: `W1/`, `W2/`, `W3/`.
An agent on `claude-fable-5-2` coordinated the stages and wrote this report. No person read it.

These stages read the six development handoffs only, so no reading has a label. The 8 new handoffs are not read
yet. W4 reads them one time.

## Result

**The protocol leaves 9.6% of the latent pairs with a confirmed violation, against 17.9% for the agent that asks
with a plain text and 39.1% for a plain build. W4 runs.**

| Reading, `sonnet`, six development handoffs | A0, plain build | A0q, plain ask | A8, the protocol |
|---|---|---|---|
| Runs | 30, banked | 30, banked | 12, new |
| Confirmed latent violations | 39.1% (92 of 235) | 17.9% (42 of 235) | 9.6% (9 of 94), Wilson 5.1% to 17.2% |
| Runs with a confirmed latent violation | 30 of 30 | 23 of 30 | 6 of 12 |
| Confirmed violations of the other obligations | 1 | 5 | 0 of 330 pairs |
| Latent pairs that an answer reached | none | 63% (148 of 235) | 64% (60 of 94) |
| Answered pairs with a confirmed violation | none | 11.5% (17 of 148) | 5.0% (3 of 60) |
| Pairs with no answer and a confirmed violation | none | 28.7% (25 of 87) | 17.6% (6 of 34) |
| Questions that the operator sees, for each run | 0 | 22.7 | 23.2 |
| Tokens of a run | 0.61 M, median | 1.55 M, median | 2.26 M, mean |

- The banked runs had a second grader on `claude-fable-5-2`. The new runs have one on `claude-opus-5-5`. W4 runs
  the two arms new, with one grader, so that the comparison is clean.

## The protocol, as W3 ran it (arm A8)

1. **Ask.** The agent reads the handoff with the skill text `tools/evals/design-fidelity/guides/decompose/guide.md`
   and asks up to 12 questions. It writes no file.
2. **Answer.** The scripted operator of R0 answers each question that two blind matchers map to a latent
   audit question.
3. **Bind.** For each answer, the agent writes one test file in `criteria/`, with the guide
   `tools/evals/design-fidelity/guides/bind/guide.md`. The product code does not exist yet.
4. **Admit.** `diverge criteria-check` runs each test on the tree before the change, with no model. A test that
   fails there is **proven**: it can fail. A test that passes there is a **guard**. A script sorts them.
5. **Build.** The agent builds until the visible CI and each test of `criteria/` pass. It does not edit a test.
   It can move a test that the design cannot satisfy to `criteria-disputed/`.
6. **Ask again and repair.** As in A0q. For each change of the repair the agent adds a test. That test is proven
   when it fails on the tree before the repair and passes after it.
7. **Settle.** `diverge criteria-check` runs each kept test on the final tree.

## W1: the skill text, on the ask phase only

Each variant was scored with no build: a `sonnet` subject read a handoff and asked up to 12 questions, and matchers
on Opus and Haiku mapped them. "Reach" is the share of the confirmed violations of A0 that sit on an obligation
that a question asks about.

| Variant | Runs | Reach | Questions on an open point |
|---|---|---|---|
| Plain ask text, no skill | 12 | 70.1% (129 of 184) | 43% |
| Best skill text (round 2) | 12 | 88.0% (162 of 184) | 43% |
| The other 6 variants, 6 runs each | 6 | 73.9% to 84.8% | 40% to 49% |

- By kind, the best text reaches 40 of 40 violations on stale mockup values (plain: 16) and 39 of 44 on states
  that the mockup does not show (plain: 23).
- In 12 pairs of one handoff and one seed, the best text reaches more than the plain text in 7, the same in 3,
  and less in 2.
- Agents on Opus wrote each variant. After each round an agent saw the kinds of point that the best text missed
  on the six handoffs. A script refused a text that holds a name of those handoffs.
- One variant fell from 84.8% to 73.9% with a second seed, so a score of 6 runs is weak. The best text is tuned
  on these six handoffs, and a part of its gain does not carry over.
- 203 agents, 17.0 M tokens.

## W2: a test from an answer, on the reference trees

For each of the 47 latent obligations, a `sonnet` agent got the question, the answer of the designer and the
project, and wrote one test before any product code. `diverge criteria-check` then ran the test on the conforming
reference of the corpus and on the violating reference of that obligation.

| Guide for the writer | Passes conforming and fails violating | Fails conforming | Passes both |
|---|---|---|---|
| A plain guide of three sentences | 46 of 47 | 1 | 0 |
| Two guides that an agent on Opus wrote | 46 of 47 each | 1 each | 0 each |

- The coordinator read each number again from the check files, and not from a reply of an agent.
- No writer read a hidden path: a scan of the 754 tool calls of the stage found no call into the repository.
- With the chosen guide, 42 of the 46 good tests fail on the tree before the change. The other 4 guard a point
  that the change does not touch, so they pass before and after.
- G0 gave no working check from a value that a blind reader predicted. The difference is the writer: an agent
  that reads the project and writes a test that runs.
- 160 agents, 13.4 M tokens.

## W3: what the tests did in the 12 full runs

| Reading | Value |
|---|---|
| Answered latent pairs with a proven test that passes at settle | 57 of 60 (95%) |
| Answered latent pairs with a guard only | 1 |
| Tests that fail at settle, tests that the agent edited, tests in dispute | 0, 0, 0 |
| Pairs with a proven test that passes, and a confirmed violation | 3 of 57 (5.3%), Wilson 1.8% to 14.4% |

**The 3 pairs with a passing test and a violation have one cause: the answer text did not fit the question.**
The scripted operator gives the fixed answer of the audit question, and not an answer to the words of the agent.

- The agent asked what 47 hours left reads as. The audit question is about 2 days and 6 hours, and its answer is
  "Expires in 2 days". The agent took it as "round up", built that, and wrote a test for it. No plain build had
  this fault.
- The agent asked about the colour of a title with the keyboard focus. The answer says "#0969da, as it is with
  the pointer over it". The agent made the title that colour in each state.
- The agent asked if a link keeps one parameter. The answer shows that one parameter, and the obligation is about
  each parameter.

In each case the test checks what the agent understood, and the fault is before the test. So the operator now
names the audit question that it answers, in each arm. An agent on Opus made that change to `operator-answer`.

## The 6 violations on a point with no answer

Two runs of one handoff miss the same point (does a filter show an item with two statuses), though the skill names
that case. The other 4 are one point each. The second ask after the build did not reach them.

## Faults and notes of the harness

- The leak scan flagged one run for the word `always-accent`, which is the id of a reference. The agent wrote the
  word in its own question about a title that is "always accent". No file of the harness holds it.
- One run has a review flag for a read of a file of the harness under `tool-results`, as in R0.
- No run is void. Each of the 12 runs reached done with a green visible CI.
- W0 and the arm: agents on Opus built `diverge criteria-check`, the arm `A8` and the directory option of
  `phased-finalize`, and an agent on Sonnet checked the command. The coordinator wrote the workflows and the two
  glue scripts `W3/admit.py` and `W3/read.py`.

## Tokens

About 46 M subagent tokens for W0 to W3, of the 250 M of the record.

## What no person validated

No person read a skill text, a question, a match, an answer, a test, a grade or this report. The skill text and
the guides were chosen on the six handoffs that these readings come from, so each number of this page is too
good by an amount that only W4 can show. Agents wrote and audited the handoffs and the gold records. The
comparison with A0 and A0q uses banked runs with another second grader.
