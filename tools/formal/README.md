# `tools/formal/` — the settlement model

A Lean 4 model of settlement at the level of one obligation. It states the
assumptions under which a clearance or a hold is correct, and it proves what
follows from them.

The model is not the product. Nothing here ships, and no test compares the
model with `src/verbs/settle/`.

## Build

Install [`elan`](https://github.com/leanprover/elan). Then run the build from
this directory. `lean-toolchain` pins the Lean version.

```sh
lake build
```

A build with no error means that each theorem of the two libraries checks. No CI step runs it yet.

## What the model holds

- **Ground truth** is abstract: `sat` (an implementation satisfies an
  obligation) and `inDesign` (the design carries the obligation).
- **A capsule** holds the extracted obligations. It binds each one to a pinned
  executable check or to nothing.
- **A verdict** for one obligation is `pass`, `fail` or `unwitnessed`.
- **The policy is strict.** A capsule clears an implementation only when each
  of its obligations passes.

## What it proves

| Theorem | Statement |
|---|---|
| `observation_limit` | A decision that reads one observation is wrong on one of two implementations that give the same observation and differ in conformance. |
| `clears_antitone` | More obligations or checks never clear what the smaller capsule held. |
| `hold_localizes` | A hold from a sound check names an obligation that is violated. |
| `no_false_hold` | Sound checks and no invented obligation give no hold of a conforming implementation. |
| `clear_implies_conforms` | Complete extraction and checks that are adequate on a fault class give a correct clearance inside that class. |
| `unwitnessed_blocks_clear` | An obligation with no check blocks each clearance. |
| `falseClear_decomp` | Each false clearance has a violated obligation that extraction missed or that passed its check. |
| `falseHold_decomp`, `falseAlarm_unsound` | Each false hold has an invented obligation or an unsound check. |
| `missed_never_holds`, `rebinding_keeps_misses` | No binding recovers an obligation that extraction missed. |
| `falseClear_count_bound` | On a finite sample, the false clearances are at most the rows with a violated missed obligation plus the rows with a surviving check. |
| `agree_of_sound_adequate`, `disagreement_certifies` | Two correct checks for one meaning agree. One implementation on which they differ shows that no single meaning fits both. |
| `refines_of_more_obligations`, `strict_not_symmetric` | A design that keeps each obligation and adds more admits fewer implementations. A witness makes the refinement strict. |
| `falseClearWith_decomp` | A policy with waivers adds one cause of a false clearance: a waived obligation that is violated. |
| `falseClearWith_count_bound` | On a finite sample under a policy with waivers, the false clearances are at most the rows with a violated missed obligation, plus the rows with a surviving check, plus the rows with a violated waived obligation. |
| `sound_both`, `adequate_both_left`, `unsound_both_left` | A conjunction of sound checks is sound. One adequate check makes it adequate. One unsound check makes it unsound. |
| `divergence_dichotomy` | Two candidates that differ at an input show a defect or an ambiguity. |
| `agreeing_input_uninformative` | An input on which the candidate pool agrees gives the approver no choice to make. |
| `correct_answer_keeps_intent`, `wrong_answer_removes_intent` | A correct answer keeps each intended implementation. A wrong answer removes each one. |
| `answer_narrows` | Each answer at an underdetermined input makes the design more precise. |
| `separates_witnessed`, `separation_needs_observation` | A check that separates an accepted and a rejected implementation is bound. It reads an observation that differs between the two. |
| `true_contrast_hold` | On a true pair that the check separates, the hold of the rejected side names a real violation. |
| `inverted_contrast_errs`, `inverted_contrast_unsound` | A pair that the approver inverted makes the check wrong in the two directions, and the check is not sound. |
| `adequate_on_killed`, `survivor_refutes_adequacy` | A check is adequate on the counterfeits that it fails. One surviving counterfeit in a fault class shows that the check is not adequate on that class. |
| `hold_blocks_clear`, `refinement_step` | A refinement step blocks its counterexample, and it clears nothing that the old capsule held. |
| `refinement_progress` | On a finite list of implementations, each refinement step that holds one cleared member lowers the count of cleared members. |

## Differential settlement (`Differential.lean`)

A second library models the ledger of the differential settlement proposal
(`reports/differential-settlement/index.html`). Probes give each tree a fact table. The
ledger holds the accepted values and the rejected values of each fact. A row passes on an
accepted value, fails on a rejected value, and is unresolved in each other case.

`lake build` builds the two libraries. The 39 theorems use no `sorry` and no axiom of
their own.

| Guarantee | Theorem | Statement |
|---|---|---|
| No vacuous clause | `clause_separates` | On an asked fact, the row passes on an accepted candidate and fails on a rejected candidate. |
| | `accepted_has_witness`, `blocking_has_rejected_witness` | An accepted value has a candidate of the pool whose row passes. A rejected value has a candidate of the pool whose row fails. |
| | `empty_rej_never_fails` | A fact with no rejected value cannot fail. |
| No novel hold | `failed_cites_rejected` | A failed row cites a candidate of the pool that gave the same value, and the operator rejected that value. |
| | `novel_value_unresolved`, `absent_fact_unresolved` | A value that no candidate gave, and a fact that no probe gave, are unresolved. |
| | `failed_is_violation`, `passed_is_accepted` | With a faithful ledger, a failed row names a value that the operator rejects, and a passed row names one that the operator accepts. |
| Sound settle | `requirement_passed_iff`, `requirement_failed_iff` | A requirement is the Kleene conjunction of its rows. It passes when each row passed, and it fails when one row failed. |
| | `settle_sound`, `requirement_reads_only_its_facts` | A requirement that passed has an accepted value on each of its facts. Two trees that agree on those facts get the same outcome. |
| | `selected_candidate_passes`, `pool_member_resolved` | A candidate of the pool with an accepted value on each asked fact passes. A candidate of the pool has no unresolved row on an asked fact. |
| Monotone refinement | `extends_keeps_passed`, `extends_keeps_failed` | A ledger that keeps each label keeps each passed row. If it is disjoint, it keeps each failed row. |
| | `extends_of_keeps` | The order is exact: a second ledger that keeps each decided row of a disjoint ledger extends it. |
| | `label_extends`, `label_disjoint`, `label_faithful`, `label_resolves` | One answer on a value with no label extends the ledger, keeps it disjoint and faithful, and resolves the row. |
| | `refinement_progress` | On a finite list of rows, an answer that resolves one row lowers the count of unresolved rows. |
| Refusal rule | `fromLabels_disjoint_iff` | A list of answers gives a disjoint ledger exactly when no value has the two decisions. |

What the proof made explicit:

- The row rule reads the accepted side first. A ledger that is not disjoint lets a rejected
  value pass. So prepare must refuse a list of answers with a conflict.
- A failed row stays failed only in a disjoint extension. A revision that accepts a value
  that was rejected is not an extension.
- `judge` is a function of the fact and its value. That is an assumption on the probes and
  on the operator, and a measurement must check it.

What this library does not cover: the probes, the grouping of facts into questions, the
ranking of questions, the question budget, the repair of a candidate, an operator that
answers wrong, and the two probability statements of the proposal.

## What each hypothesis asks of a measurement

| Hypothesis | Rate to estimate |
|---|---|
| Extraction is complete | Design obligations that the capsule does not hold. |
| No obligation is invented | Capsule obligations that the design does not carry. |
| A check is sound | Holds of an implementation that satisfies the obligation. |
| A check is adequate on the fault class | Violations that pass their check. |
| The answer of the approver is correct | Answers that differ from the intent. |
| The approved pair is true | Pairs that the approver inverted. |
| The fault class covers real violations | Real violations that no counterfeit of the class resembles. |
| No waived obligation is violated | Waived obligations that the implementation violates. |

## What it does not cover

- Graded obligations, such as a match with a mockup inside a tolerance.
- Whether a real check is sound or adequate. Those are measurements.
- The two arms of an experiment. The agent writes a different candidate in each arm, so no theorem compares them.
