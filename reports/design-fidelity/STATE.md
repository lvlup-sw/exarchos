# State of the design-fidelity programme

Date: 2026-12-02. An agent wrote this record. It gives the state at and after commit `4b33315b1` of the
branch `codex/design-intent-pilot-findings` (draft PR #2340). Read it before `RESULTS.md`, which
describes the first pass only.

## Where the programme is

The programme has seven stages. The baseline stage ran two times and failed its gate each time.
No stage after the baseline ran. No run used the algorithm.

| Stage | Workflow | State |
|---|---|---|
| Foundation: tool, graders, scorer, proof | `design-fidelity-1-foundation` | Done |
| Corpus: 22 items, 465 gold obligations, audits | `design-fidelity-2-corpus` | Done (corpus 6) |
| Baseline, first pass: subject `fable` | `design-fidelity-3-baseline` | Done. Gate fails |
| Baseline, second pass: subjects `sonnet` and `opus`, clear handoff | `design-fidelity-3-baseline` | Done. Gate fails |
| Ambiguous handoffs: write and audit | `design-fidelity-2b-ambiguous` | Draft. No run used it |
| Baseline on the ambiguous handoffs | `design-fidelity-3-baseline` | Not started |
| Prototype, optimize, end-to-end, confirm | workflows 4 to 7 | Not started |

## Results so far

The gate needs 10% of baseline runs to be unfaithful at done. A run counts when the mechanical
checks and the blind grader mark the same obligation.

| Subject | Runs | Confirmed by the two graders | Checks only | Blind grader only |
|---|---|---|---|---|
| `fable` | 66 | 0 | 0 | 0 |
| `sonnet` | 66 | 0 | 2 | 3 |
| `opus` | 66 | 0 | 2 | 2 |

- The gate reads the 18 dense runs of `sonnet`: 0 of 18. The upper bound is 17.6%, so 18 runs do
  not exclude a true rate of 10%.
- A report agent read each disputed run. It found a rated deviation in 3 `sonnet` runs and in
  1 `opus` run, and one more `sonnet` run with a layout fault that no rated obligation covers.
- Most of those deviations are in places where the handoff has two readings or the gold record
  has a gap.
- The three claims of the design record (V1, V2, V3) are "not shown". Hypotheses H1 to H9 are
  "not tested".

## After the baseline: differential settlement

On 2026-12-02 the maintainer approved a new design for the design contract. It is not validated.

- The proposal is `reports/differential-settlement/index.html`. Charter holds it as `art_9GVD7M923W9MN6FXSTYD28VRW0`.
- `tools/formal/Differential.lean` proves the four ledger guarantees: 39 theorems with no `sorry`.
- Epic #2356 tracks the work. It supersedes #2349 as workstream P of #2348, and #2349 is closed.
- Workstreams A to G of #2348 merged to `main` on 2026-12-02 (#2351, #2352, #2353). This branch is older than that merge.
- The next step of #2356 is experiment D0: a replay on the 198 banked runs with no new agent run.
- The stop rule: if D0 to D2 miss their margins, #2356 closes and #2349 reopens.

## Where each record is

| Subject | File |
|---|---|
| Design under test | `reports/contrast-calibrated-settlement.md` |
| First pass, results and algorithm | `RESULTS.md`, `ALGORITHM.md` |
| First revision and its Stop | `corpus-revision.md` |
| Second revision: subjects and the ambiguous stratum | `corpus-revision-2.md` |
| Baseline of `fable` | `E0.md`, `E0-dense-pilot.md` |
| Baseline of `sonnet` and `opus` | `E0-subjects.md` and the `E0-subjects-*` data files |
| Tool, commands and a dated state log | `tools/evals/design-fidelity/README.md` |
| Bank of runs | `bank/design-fidelity-corpus-6/` |

## Next step by the fixed order

`corpus-revision-2.md` fixes the order. Steps 1 and 2 are done.

1. Run `design-fidelity-2b-ambiguous` in the mode `reconcile`, then in the mode `confirm`.
2. Run the baseline on the 6 ambiguous handoffs with each subject: 18 runs for each.
3. Read the gate on the `sonnet` runs of the ambiguous stratum.
4. If the gate passes, add the arm A0q and make workflows 4 to 7 read a subject and a stratum.
5. If the gate fails, the report goes to the maintainer. No agent decides a third revision.

Before step 2, the Finalize prompt of `design-fidelity-3-baseline.js` must match the changed tool.
The model check is now part of each `finalize-run` call, and a run with no model record is void.

## Open items

- Three gold checks have a defect, and two statements have two readings. `E0-subjects.md` lists
  them. No one repaired them.
- Nine tests of `tests/architecture` fail on this branch. The cause is the tracked bank trees
  and two top-level directories that no contract declares. The maintainer did not decide this.
- A 77 MB derived file is in the pushed history of the branch (commit `9585ad1b2`).
- `RESULTS.md` and `ALGORITHM.md` do not cover the second pass. A later report must replace them.
- Each subject agent saw the repository and a relayed request that names the aim of the corpus.

## What no person validated

No person validated the items, the gold obligations, the grades of the blind grader or the
readings of the report agent. Agents did each audit.
