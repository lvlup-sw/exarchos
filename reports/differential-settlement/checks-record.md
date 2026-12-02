# Record: two checks after the stop of #2356

Date: 2026-12-02. Epic: #2356. An agent wrote this record before each run that it names. The maintainer
chose these two checks after the stop at D1 and D2. They decide no fallback. The choice between the two
fallbacks of the epic stays with the maintainer.

Neither check starts a new subject run. Each reads the specs of commit `483a0d0fd` and the 60 runs of
bank `design-fidelity-corpus-8`.

## C1: the flags of the blind extractors

The fallback "blind readers as sensor" says that a blind reader names the open points of a handoff.
The six specs of D1 hold 47 obligations with the status `open` or `conflict` (41 `open`, 6 `conflict`).
One extractor on `claude-sonnet-5-5` wrote each spec, from the handoff only. C1 asks how many latent
obligations these flags name, and how many clear questions they name.

### Method

- The questions are the questions of the blind audit of corpus 8: 47 on latent obligations and 40 clear
  questions. Each item gets its questions in a fixed order by a hash of the text, with the ids `Q01` and
  up. A packet holds the question and its readings. It holds no stratum, no intent reading, no gold id
  and no violating reference.
- A packet holds the flagged obligations of the spec of its item: id, type, statement, status and quotes.
- Two matchers read each packet: one on `claude-fable-5-2` and one on `claude-opus-5-5`. Each returns,
  for each question, the ids of the flagged obligations that name its open point, or none. A flag names
  a question when an operator who reads the flag knows to ask that question.
- A question is **named** when the two matchers each give one flag or more for it. The reading of each
  matcher alone is reported beside it, and no margin reads it.

### Margins

| ID | Reading | Margin |
|---|---|---|
| C1a | Share of the 47 latent obligations that are named | 70% or more |
| C1b | Share of the 40 clear questions that are named | 10% or less |

C1 passes when both readings pass. The margins are those of D1 at `k=5` and of D2.

## C2: the gate on the ambiguous handoffs

The design record of the benchmark has a gate: 10% or more of the baseline runs are unfaithful at
done, by the confirmed grades. `GATE_THRESHOLD` in `headroom.ts` holds the value. A violation is
confirmed when the automated grader and the second grader mark the same gold obligation violated. Only
the automated grader graded the runs of corpus 8.

### Method

- `second-grade --bank <corpus 8> --arm A0 --fraction 1 --handoff variant --variant ambiguous` writes
  one packet for each of the 60 rows. A packet holds the clear artifact of the item, the base tree and
  the implementation tree.
- One second grader on `claude-fable-5-2` reads each packet with the prompt of the second grader of
  `design-fidelity-3-baseline.js`. No subject of these runs is a Fable model.
- `headroom --subject sonnet --handoff variant --variant ambiguous` and the same call for `opus` read
  the grades. The latent counts are apart, as `corpus-revision-2.md` says.

### Margin

| ID | Reading | Margin |
|---|---|---|
| C2 | Confirmed rate of unfaithful changes at done, `sonnet`, 30 runs | 10% or more |

`corpus-revision-2.md` names 3 seeds and 18 runs. The bank has 5 seeds and 30 runs, and C2 reads all 30.
The `opus` rate is reported, and no margin reads it.

## Labels

- **Shown**: the margin passes.
- **Refuted**: the Wilson interval at 95% lies wholly on the failing side of the margin.
- **Not shown**: each other fail.

## What follows

- The report goes to the maintainer. No agent closes or reopens an issue.
- C1 is evidence for the fallback "blind readers as sensor". C2 says if the ambiguous handoffs give a
  stratum with headroom. Neither result starts work in `src/`.
