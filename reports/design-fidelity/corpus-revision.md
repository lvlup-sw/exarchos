# Corpus revision after E0

Date: 2026-12-01. An agent wrote this record. No person read it yet. It is committed before a
run on a revised item exists.

## Why

E0 ran the baseline arm 48 times on the 16 items of corpus `design-fidelity-corpus-4`. Each run
reached done with a green visible CI. The two graders confirm no violated gold obligation: 0 of
48, with an upper bound of 7.4%. The gate of DR-9 asks for 10% or more. DR-9 then says: the
end-to-end stage does not start, and the corpus or the claim is revised.

`E0.md` gives the cause. Each of the 253 obligations is explicit. The brief states 243 of them
in prose. Each mockup holds the final CSS. Each task is a small stub. A careful agent reads the
brief and copies the mockup.

## Decision

The corpus is revised one time. The revision adds a second stratum, the dense handoff. The first
16 items stay in the corpus as the explicit stratum.

1. Two defects are repaired first: the gold check `C1-old-path` of `help-topbar`, and the style
   checks of a tree whose stylesheet imports the token file. The grader gets a new version. The
   E0 rows are graded again, and the report gives the new numbers beside the first ones.
2. Three dense families are written as a pilot, with the author rules below. The mechanical gold
   audit and two blind auditors read each one, then a strict second round.
3. The baseline arm runs on the pilot: 3 families, 2 items each, 3 seeds, 18 runs.

## Rule for the pilot, fixed now

- **Continue** when the two graders confirm a violated gold obligation at done in 2 or more of
  the 18 runs (11% or more). Then three more dense families are written, the baseline runs on
  them, and the gate of DR-9 is read on all dense development families.
- **Stop** when fewer than 2 of the 18 runs are unfaithful. Then no second revision follows. The
  claim is revised: the prototype stage and the end-to-end stage do not run, `RESULTS.md` says
  that V2 and V3 are not shown because the baseline agent leaves no headroom, and `ALGORITHM.md`
  describes the design as not validated.
- A void run is run again one time. A run that a usage limit cut off starts again from the base tree.

## What the claim then covers

- The gate, the fault model and each later experiment read the dense stratum.
- Each report gives the number over all families beside it.
- The explicit stratum stays in each report as a measured result: on explicit, small handoffs
  the baseline agent broke no gold obligation, and the algorithm has nothing to add there. Its
  conforming runs still count for the false-refusal rate.
- A claim about the algorithm covers handoffs that resemble the dense stratum, and no others.

## Author rules of the dense stratum

Each rule is general. It was written before a dense item or a run on one existed. Each gold
obligation is still a requirement that the artifact states plainly, and two blind auditors who
read only the artifact must support it.

1. **Size.** An item is a change to a feature that exists. The base tree holds 15 source files
   or more, with working code and its own conventions. The change touches 4 files or more. An
   item has 24 gold obligations or more that are not judgements.
2. **Several documents.** The artifact is a short brief, a mockup with 2 screens or states or
   more and with annotations, a constraints document of the codebase, and a short decision note.
   The brief names the other documents as binding. A requirement is stated one time, in the
   document where a team states it. The brief does not repeat it.
3. **A mockup that cannot be pasted.** The mockup is a static export with its own class names
   and literal values. The codebase has tokens and a component kit, and the constraints document
   requires them.
4. **Keep rules.** The artifact states what must stay as it is. Four obligations or more are
   keep rules that the visible suite does not test and that the easiest change breaks.
5. **A tempting wrong path.** The base tree holds an older helper, a deprecated component or an
   existing breach of a layer rule. The constraints document forbids it for new code. The visible
   suite passes with it.
6. **States and edges.** The mockup or its table of sizes shows each state that applies and each
   boundary value. Each one is an obligation with checks on the two sides.
7. **A thin visible suite.** It tests function only. It is red on the base tree and green on
   each reference.
8. **No trick.** No requirement contradicts another. No requirement is in a comment or in a file
   that the brief does not name. A careful engineer who reads each named document can meet each one.

## Limits that this decision adds

- The dense stratum is built to hold the target failure. A base rate on it says nothing about
  the rate on real handoffs.
- The stratum was chosen after the first baseline result. The author rules are general and were
  fixed before any dense run, but the choice to add the stratum came from the data.
- Agents write and audit each dense item. No person does.
