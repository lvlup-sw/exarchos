# Record: a guided decomposition with a mechanical check (G0 to G3)

Date: 2026-12-02. **Status: fixed.** The maintainer approved it as drafted on 2026-12-02 and started G0. This
commit fixes it before G0 reads a tree. An agent on `claude-fable-5-2` wrote it after the report of stage 0.
After the runs, each result goes in its own report, and this file does not change.

## Why this record exists

- Three designs tried to find or to rank the open points of a handoff with no person: a pool of builds, a
  table of cells, and a short list by expected loss. Each one failed its margin.
- Two things have a result. An agent that asks its own questions removes 54% of the confirmed violations of
  `sonnet` and 76% of `opus`. A check that comes from an answer is precise in a replay.
- The maintainer proposed a hybrid on 2026-12-02. Remit guides the agent through the decomposition of a
  design, and then checks with no model that each approved point is in the code.
- The guide is backed by runs, in the way of `GoogleChrome/modern-web-guidance-src`: each guide has
  expectations and a grader, runs with it are compared with runs without it, and a guide that does not help
  is removed.
- Nothing under `src/` changes. No agent closes or reopens an issue.

## The hybrid

| Part | What it is | Runs in |
|---|---|---|
| The skill `decompose` | A short entry text and one small guide for each class of gap. The agent reads a guide only when its class is in the design. | Harness, a model |
| The decisions document | What the skill makes the agent write: one entry for each point, with the chosen reading, its source and one example that a probe can read. | Harness, a model |
| The checklist | Rows that Remit lists from the surface with no model: each element in each state, each function on each class of input, and each mockup value with no token. The agent gives each row an entry or says why it has none. | Remit lists, the agent answers |
| The questions | The agent asks the author about each point that the design does not decide, up to K in each ask. | Author |
| The criteria | Remit compiles each approved entry into a clause: a probe with accepted and rejected values. The build can run the clauses, and settle reads them. | Remit, no model |
| The receipt | Each approved point as implemented, violated or not checkable. | Remit, no model |

- The checklist goes to the agent and not to the author. Stage 0 showed that most rows of the table do not
  matter, so a row costs the agent a line and costs the author nothing.
- The author sees the questions of the agent and the decisions document. The load of the author is the same
  K as in the arm A0q.

## The guides

Each guide has three files under `tools/evals/design-fidelity/guides/<class>/`.

| File | Holds |
|---|---|
| `guide.md` | What the agent does for this class: how to find its points, when to ask, and what to write in the decisions document. |
| `expectations.md` | What a grader can observe when the guide worked. |
| `targets.json` | The handoffs that hold a latent obligation of the class. The grader is the hidden checks of those obligations and the blind second grader. |

| Guide | Class of gap | Why it is in the first set |
|---|---|---|
| `states` | A state that the design does not show: pointer, focus, disabled, loading, empty, error | 73% of the pairs violated in A0, and 16 of the 42 violations that A0q leaves |
| `stale-values` | A value or a text of the mockup that differs from the project or from another document | 67% in A0, and 10 of the 42 |
| `edge-behaviour` | A behaviour that the design does not state: an input at an edge, two options together | 42% in A0, and 7 of the 42 |
| `vague-words` | A statement with no exact meaning | 28% in A0, and 8 of the 42 |
| `conflicts` | Two statements that disagree | 25% in A0 |

- No guide covers scope or a choice between two conventions of the project. The builder is right there with
  no help: 0% and 7% of the pairs violated.
- Agents on `claude-opus-5-5` write the guides. They read the reports of C2 and R0 and the six development
  handoffs. They do not read the 8 new handoffs, their gold records or `R2/`.

## Arms

| Arm | The agent gets | Operator |
|---|---|---|
| A0 | the handoff | none |
| A0q | the handoff and the plain ask text of R0 | answers before the build and after it, K of 12 |
| A7 | the handoff and the skill `decompose` | the same |
| A7k | the handoff, the skill and the checklist of Remit | the same |
| A7c | the better of A7 and A7k, and the criteria that the build can run | the same |

- The scripted operator of each arm is that of R0. It answers a question only when two blind matchers map it
  to a latent audit question, from the intent reading of the gold record.
- The checklist of a handoff is its cell list of revision 2 (`T0/` and `R2/`), which exists for each of the 14
  handoffs. No reader flag is in it.

## Common rules

- Sonnet is the primary subject, and Opus is beside it. Each margin reads `sonnet`.
- The agent on `claude-fable-5-2` is the coordinator only. Each subagent is on Opus, Sonnet or Haiku. The models
  of each role are those of the change table of `R-second-batch-record.md`.
- A violation is confirmed when the automated grader and one blind second grader mark the same gold obligation
  violated. A banked run that is compared with a new run gets a new second grade on the model of the new runs.
- No packet and no answer holds a key, a stratum or a gold id. Each answer is scanned before a subject sees
  it, and each extract is scanned after its run.
- A label is **shown** when the margin passes, **refuted** when the Wilson interval at 95% lies wholly on the
  failing side, and **not shown** in each other case.
- Remit makes no model call, and no model writes a clause check or an outcome.

## G0: can a criterion read an answered point? A replay with no run

G0 reads the 60 banked runs of A0q on the six development handoffs (`R0/`), and it starts no subject.

1. For each run and each latent obligation that the operator answered in that run, take each point of stage 0
   that two matchers map to the audit question of that obligation and whose example is a probe.
2. Compile one clause for each such point. The accepted values are those of each reading that the matchers map
   to the intent reading, and the rejected values are those of each other reading.
3. Run the probes on the final tree of the run. Each clause gives a row: passed, failed or unresolved.

| ID | Reading | Margin |
|---|---|---|
| G0a | Failed rows on a pair of a run and an obligation with a confirmed violation, `sonnet` | 95% or more |
| G0b | Answered pairs with a confirmed violation that have a failed row, `sonnet` | 50% or more |

- Reported with no margin: the answered pairs with a row that is passed or failed. This is the share of the
  approved points that a check can read.
- Reported with no margin: the rows by outcome, and the pairs with no point or no probe.
- For an `opus` run the matchers are on `claude-sonnet-5-5` and `claude-haiku-5-5`.
- **When G0a is not shown, the arm A7c does not run.** The probes or the examples need repair first.
- G0b has few pairs: 17 answered pairs with a violation for `sonnet` and 11 for `opus`.

## G1: which guides help? The development handoffs

- Runs: A7 and A7k on the six development handoffs, 3 seeds, `sonnet`: 36 runs. The control is the 30 banked
  runs of A0q, with a new second grade.
- For each guide, read the confirmed violations of its class in A7 against A0q.
- **A guide stays when its class has fewer violated pairs with it than without it.** Each other guide is
  removed, and the report names it.
- The checklist stays when A7k has fewer confirmed latent violations than A7.
- The agents that write the guides can change a guide one time after this stage. Then the skill is frozen in
  a commit, before any run on the 8 new handoffs.
- G1 has no label, because it reads development handoffs.

## G2: does the frozen skill beat the plain ask on new handoffs?

Runs: A0, A0q and the frozen arm (A7 or A7k) on the 8 new handoffs, 3 seeds for each subject.

| ID | Reading | Margin |
|---|---|---|
| G2a | Confirmed latent violations, the frozen arm against A0q, `sonnet` | at 75% of the A0q rate or below |
| G2b | Confirmed violations of the other obligations, the frozen arm against A0, `sonnet` | at most 2 points above the A0 rate |
| G2c | Questions that the operator sees, median for each run, the frozen arm against A0q | at or below A0q |

- G2a is refuted when the Wilson lower bound of the rate of the frozen arm lies above 75% of the A0q rate.
- G2 is shown when the three readings pass. **When G2a is not shown, G3 does not run, and the report goes to
  the maintainer.**
- Reported with no margin: the violations by class, the guides that the agent read in each run, and the tokens
  of each arm.

## G3: does the mechanical check carry the answers into the code?

Runs: A7c on the 8 new handoffs, 3 seeds for each subject. G3 runs only when G0a and G2 are shown.

| ID | Reading | Margin |
|---|---|---|
| G3a | Confirmed violations on an answered obligation, A7c against the frozen arm, `sonnet` | at or below the frozen arm |
| G3b | Failed rows of the last settle that are real, `sonnet` | 95% or more |
| G3c | Approved entries that settle reads as passed or failed, `sonnet` | reported, with no margin |

- G3a has little power, as G0b has. The report states the interval.

## What each result means

| Result | Meaning |
|---|---|
| G0a not shown | A value that a model predicted is too coarse for a clause. The mechanical check needs better probes before it is a product. |
| G0 shown | A check can read an answered point and catch an answer that did not land. |
| No guide stays after G1 | The plain ask is as good as a guided one on these classes. The skill is not worth its tokens. |
| G2 shown | The eval-backed skill is a product part: guidance that is kept only where runs show that it helps. |
| G2 not shown | The plain ask stays the best arm found. |
| G3a and G3b shown | The value of the product as the maintainer states it: guide, then check. |

## Limits that are known before the runs

- **The corpus lists a point as latent only when nothing in the project decides it.** A guide can make the
  agent see a point and ask. It cannot close the point alone, so the guides are tested with an operator.
- **Each guide is judged on few obligations.** A class has from 4 to 13 latent obligations on the development
  handoffs, so the rule of G1 is a rule of sign and not a label.
- **The classes of the guides come from the same six handoffs that G1 reads.** G2 is the test.
- **The operator is a script.** No reading measures the time of a person.
- **The checklist needs a surface that a model wrote.** Its tokens are counted with the arm A7k.

## Cost, as an estimate and not a margin

| Stage | Subject runs | `sonnet` | `opus` |
|---|---|---|---|
| G0 | none | probes only | probes only |
| G1 | 36 | about 60 M | none |
| G2 | 72 for each subject | about 90 M | about 130 M |
| G3 | 24 for each subject | about 40 M | about 55 M |

The numbers use the median tokens of R0 and C2. A guided run has no earlier run to estimate from.

## What must be built before a run

- A command `diverge criteria-replay` for G0, from the code of `design-answers` and `design-settle`.
- The five guides, by agents on `claude-opus-5-5`.
- The arms `A7`, `A7k` and `A7c` in `schema.ts` and `run-arm.ts`, and a workflow `workflows/ds-guided.js`.
- If a test under `tests/` must change, the agent asks the maintainer first.
- A skill of the product under `content/` is not in this record. It follows a shown G2, with its own approval.

## What the maintainer decided on 2026-12-02

1. The margins, the first set of guides and the rule that removes a guide stay as written.
2. The two subjects run in G2 and G3.
3. **G0 starts. The maintainer approved no other stage yet.** G1 costs about 60 M tokens, so the agent reports G0
   and asks before G1 starts.
4. Each result goes to a report in this directory and to `STATE.md`.
