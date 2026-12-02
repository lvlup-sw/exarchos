# Contrast-calibrated settlement: the algorithm as designed, not validated

Date: 2026-12-01. An agent wrote this description. No person read it yet.

Design record: `reports/contrast-calibrated-settlement.md`. Formal model: `tools/formal/Settlement.lean`.
Benchmark: `tools/evals/design-fidelity/`, with its data in `tests/evals/design-fidelity/`.
Earlier reports: `reports/design-fidelity/`.

## 1. Status

The algorithm is specified. Its settle policy has a formal model in Lean. The algorithm was never
prototyped, never optimized, never frozen and never validated. **No measurement supports building it.**

- No prototype exists. The directories `tools/evals/design-fidelity/algo/` and `tools/evals/design-fidelity/pipeline/` do not exist.
- No `FROZEN.json`, no `preregistration.md`, no loop ledger and no report E1, E2, E3 or E4 exists in `reports/design-fidelity/`.
- The split manifest `tests/evals/design-fidelity/splits.json` holds no holdout family.
- Workflows 1 to 3 of `.claude/workflows/` ran, with the repair workflow `design-fidelity-3a-repair`. They built the benchmark, the corpus and the baseline experiment E0.
- `design-fidelity-4-prototype`, `design-fidelity-5-optimize`, `design-fidelity-6-end-to-end` and `design-fidelity-capsules` are drafts. They never ran.
- The freeze, preregistration, holdout and E4 stages of `design-fidelity-7-confirm` never ran. A `no-headroom` branch of it wrote this file and `RESULTS.md`. The commit that adds this file holds that branch.
- An agent orchestrated each step with no person in the loop. No person read a gold record, an audit, a grade, a report or the decision to stop.
- The Lean model builds on this machine: `lake build` in `tools/formal/` ends with "Build completed successfully". No CI step runs it.

### Each part of the algorithm

"Stand-in" means code of the benchmark that does the job of a part. A stand-in is not the product.
"Measured" means that a number about the part exists. "Validated" means that a measurement supports the part.

| Part | Designed | Modelled in Lean | Built as a benchmark stand-in | Measured | Validated |
|---|---|---|---|---|---|
| P0 Fault model | Yes, DR-7 | No. One hypothesis names it. | Yes, the builder `fault-model.ts` | Two models, each with no observed violation and no operator | No |
| P1 Typed obligations and extraction | Yes, DR-1 | The effects of a miss and of an invention only | The schema only. No extractor. | No | No |
| P2 Contrasts | Yes, DR-2 | Yes | The schema and the separation test. Each contrast is of the gold record. | No | No |
| P3 Approver questions | Yes, DR-3 | The effect of an answer only | One field, `approved`. No question step. | No | No |
| P4 Checks by kind | Yes, one table by type | No. A check is an abstract function. | Yes, ten kinds | The gold checks only | No |
| P4 Separation at prepare | Yes, DR-2 | Yes | Yes, `admitSeparatingChecks` | On gold capsules only. The gold provider vouched for each check, so the filter did not decide the 376 checks that do not read their contrast (R8). | No |
| P4 Counterfeit calibration | Yes, DR-4 | Yes | No. The bank holds counterfeits of the corpus authors. | No | No |
| Risk score and waiver threshold | Yes | The waiver term only | The waiver schema and the waiver policy. No score. | No | No |
| P5 Packet and execution | Yes | No | The runner of arm A0 only. No packet. | Arm A0 only, which has no packet | No |
| P6 Settle policy | Yes, DR-5 | Yes | Yes, `settle.ts` | With gold capsules only, as a smoke test | No |
| Decision requests | Yes, DR-5 and DR-6 | No | Yes, for a failed check of an unapproved binding | No | No |
| P7 Refinement | Yes, DR-6 | Yes | No. One field, `revision`. | No | No |
| P8 Fix loop | Yes | No | No | No | No |
| Scorer with proof invariants | Yes, DR-8 | Yes, four theorems | Yes, `score.ts` | The invariants hold on each scoring run that exists | Not applicable |
| Loop protocol | Yes, DR-10 | No | No | No | No |

### The baseline result

The baseline is the agent with the visible CI and no Remit step, on the model `claude-fable-5-2`.

1. The baseline ran 66 times: 48 runs on the 16 explicit items and 18 runs on the 6 dense items, and each run reached done with a green visible CI.
2. The two graders confirm a violated gold obligation in 0 of the 48 explicit runs (at most 7.4%) and in 0 of the 18 dense runs (at most 17.6%).
3. The gate of DR-9 asks for 10% or more and failed on the explicit stratum, and the pilot rule of `corpus-revision.md` asked for 2 of 18 dense runs and gave Stop.

What it means: on the handoffs that were measured, the failure that the algorithm targets did not
occur at a rate that an experiment of this size can lower. A fall has no room below a rate of 0.
The result says nothing about the algorithm. No part of the algorithm ran.

Limits of the result:

- 18 dense runs do not exclude a rate of 10%. The upper bound is 17.6%. The Stop follows a count rule that was fixed before the data.
- One dense run, `event-popover.s3.e363ad35`, breaks a frame of the mockup. Only a judgement obligation says so, and no rate counts a judgement.
- "Faithful" means that no gold obligation is violated. The two auditors list 86 and 93 requirements of the artifacts that no gold obligation covers. The lists are a lower bound: they do not hold the frame that `event-popover.s3` breaks.
- With 18 independent runs, the pilot rule gives Stop in about 45% of pilots when the true rate is 10%. So the Stop is weak evidence of no headroom.
- Agents wrote the corpus, the gold records and the grades. The subject agents carried the instructions of this repository and were able to read it.

### What stopped the programme

- DR-9 says that the end-to-end stage does not start when the baseline rate is below 10%. It says that the corpus or the claim is then revised. DR-9 does not forbid the prototype stage.
- The stricter stop comes from `reports/design-fidelity/corpus-revision.md`: on Stop, the prototype stage and the end-to-end stage do not run. `git log` shows that its commit (`5e300bfa7`) is before the commit of the dense families (`9585ad1b2`).
- The design record also puts the 10% gate before `design-fidelity-4-prototype`, in its table of workflows. That table is not DR-9.
- So E1 and E2 on the reference counterfeits of the bank were never run. The decision to run them stays with the maintainers.

## 2. The algorithm as designed

Three actors do the work. The **harness model** makes each model call. **Remit** runs each mechanical
step and calls no model. The **approver** is a person who answers each question.

"In the benchmark" names code that exists. "Only in the design record" names what no code does.
No prompt file exists for a step. No threshold of the risk score has a value.

### P0. Fault model

- **Who:** an offline step, before a workflow starts. Graders label the runs, and a mechanical step builds the model. No actor of a workflow does it.
- **Inputs:** graded runs of the baseline arm, with the grades of two graders. DR-7 also names accepted counterexamples of refinement as a source. No code reads one, and none exists.
- **Outputs:** one fault model: a violation rate with an interval for each obligation type, the counterfeit operators with the runs that show each one, and the priors of the risk score.
- **In the benchmark:** `tools/evals/design-fidelity/fault-model.ts` (`buildFaultModel`, `observedViolations`, `faultModelGap`, `MIN_GRADED_VIOLATIONS`) and `FaultModelSchema` in `schema.ts`. The command `headroom` writes the model. The two models are `reports/design-fidelity/E0-fault-model-1.json` and `E0-dense-pilot-fault-model-1.json`.
- **Only in the design record:** the step that clusters violations into operators. No violation exists, so no operator exists, and each prior is 0. `E0.md` says that a risk score must not rank from that prior.

### P1. Extract

- **Who:** the harness model.
- **Inputs:** the design artifact and the base tree.
- **Outputs:** typed obligations. The types are behavioural, constructive, visual, scope and judgement. Each obligation has a source span and says if it is explicit or inferred.
- **In the benchmark:** `ObligationSchema`, `SourceSpanSchema` and `loadPublicItem` in `schema.ts`. `AlignmentSchema` and the scorer count missed and invented obligations against the gold record.
- **Only in the design record:** the extractor, the union of several extractors, and the rule "error and boundary rules first". Remit has a decompose skill today, `content/design/skills/decompose/SKILL.md`. It writes requirements and prose acceptance lines, not typed obligations.

### P2. Contrast

- **Who:** the harness model.
- **Inputs:** each obligation, the design artifact, the base tree. For a behavioural obligation, a small pool of candidate implementations.
- **Outputs:** one contrast for each obligation that is not a judgement: an accepted observation and a rejected observation of one kind.
- **In the benchmark:** `ContrastSchema` and `ObservationSchema` (eight observation kinds) in `schema.ts`. Each contrast that exists is of a gold record: 444 contrasts in 22 items.
- **Only in the design record:** a step that builds a contrast with no gold record, the candidate pool, and the selection of inputs that split the pool.
- **Two tiers.** The design record has two tiers of contrast, and this step is the first one only.
  - The observation contrast: the two sides are recorded observations, and Remit runs the predicate of a check on them. Each obligation gets one.
  - The implementation counterfeit: the rejected side is a patch on the base tree, and the full check runs on it. It costs model tokens. A live capsule uses it "only above a risk threshold", and open decision 2 of the design record asks if a live capsule builds one at all.
  - A check that cannot read the observation contrast needs the second tier to show that it separates (P4 and R8).

### P3. Ask

- **Who:** the approver.
- **Inputs:** the contrasts with the highest `ask` score, at most K. The draft of the design record takes K = 8. No workshop fixed it.
- **Outputs:** one answer for each question: left is correct, right is correct, either is acceptable, neither is correct, skip. An approved contrast can hold a task. "Either" removes the obligation and records the design freedom. Section 4 gives the rule that sets `approved` and the parts of it that the design record does not state.
- **In the benchmark:** the field `approved` of `BindingSchema`. The scorer has a stage `invertedApproval` for a list of inverted approvals that a caller gives.
- **Only in the design record:** the question step, the five answers, the budget, the record of a design freedom, and the simulated approver at error rates 0, 5% and 15%.

### P4. Bind and calibrate

- **Who:** the harness model writes the checks. Remit runs each mechanical test.
- **Inputs:** the approved obligations and contrasts, the design and the base tree. The author of a check sees no candidate implementation and no held-out counterfeit.
- **Outputs:** several simple checks for each obligation. For each check: the result of separation, the kill rate on held-out counterfeits, the false-alarm rate on benign variants. Then one digest over the approved ledger.
- **In the benchmark:**
  - The check runner: `tools/evals/design-fidelity/checks.ts` and `checks/`, with ten check kinds in `CheckSchema`.
  - Separation: `separate`, `verifySeparation` and `admitSeparatingChecks` in `checks.ts`.
  - The digest: `ledgerDigest` in `settle.ts`.
  - Counterfeits and benign variants: the reference trees of the corpus, as bank rows with the source `counterfeit` or `benign`. A corpus author wrote each one beside the gold record.
- **Only in the design record:** the calibration fields of a capsule, a kill-rate command, the split of counterfeits into a visible set and a held-out set, and the refusal of a check with a false alarm. `tools/evals/design-fidelity/README.md` lists "calibration fields of a capsule" as not built.
- **Separation needs a tree for some checks.** The separation test runs a check on the recorded contrast of its obligation. A check of another observation kind, render target, viewport width or state does not read that contrast, so the test does not decide it.
  - `verifySeparation` on the 22 gold capsules: 376 of the 1337 gold checks do not read their contrast. 234 are of another observation kind: 131 of 131 `node-test`, 77 of 97 `kit-effect`, 12 `dom-structure`, 10 `import-graph` and 4 `style-literals`. 142 are visual checks at another render target, viewport width or state.
  - The stand-in admits such a check into an approved binding only when the caller vouches for it with `treeSeparated`. The gold provider of `replay.ts` vouches for each check. A capsule that `--capsules` reads gets no voucher, so each such check of an approved binding is refused.
  - With no voucher the gold capsules lose the 376 checks. Each obligation with a contrast keeps one separating check or more. A run of this step gave these numbers.
  - A product needs a source for the voucher. The only one that the design record names is the implementation counterfeit of P2.

### P5. Execute

- **Who:** the implementing agent. It makes zero Remit calls.
- **Inputs:** the task packet with the obligations and the contrasts. The draft hides the checks from the agent.
- **Outputs:** a changed tree and a claim of done.
- **In the benchmark:** `run-arm.ts` (`prepareRun`, `finalizeRun`) for arm A0, `materialize.ts`, and the leak scan of `transcripts.ts`. `EXTENSION_POINTS` of `run-arm.ts` names `packet`, `settle`, `fix-loop` and `self-review`, and says that none is built.
- **Only in the design record:** the packet, and the arms A0c, A1, A2 and A3.

### P6. Settle

- **Who:** Remit. No model call.
- **Inputs:** the pinned capsule and the tree of the agent.
- **Outputs:** one verdict for each obligation, then one decision. The result lists each hold with its contrast and the observed value, each blocker, each waiver, each judgement obligation for human audit, and each decision request.
- **In the benchmark:** `tools/evals/design-fidelity/settle.ts` (`verdictOf`, `settle`, `settleTree`, `settleBytes`), `SettleResultSchema`, and `replay.ts` (`settleBank`). It ran with gold capsules only (`settle --gold`), which measures no algorithm.
- **Only in the design record:** the statement of a calibrated bound on the false-clearance rate in the receipt, and a settle at an early checkpoint of the plan.

### P7. Refine

- **Who:** the harness model finds. The approver decides.
- **Inputs:** a first settle that cleared, an independent critic that does not see the summary of the agent, and differential probes.
- **Outputs:** claimed violations, each one with a contrast, as decision requests. At most R are shown for one settle. An accepted one extends the ledger in a new capsule revision.
- **In the benchmark:** `DecisionRequestSchema`, and the field `revision` of `CapsuleSchema`. A decision request comes only from a failed check of an unapproved binding.
- **Only in the design record:** the critic, the probes, the budget R (it has no value), and a step that writes a new revision.

### P8. Fix

- **Who:** the implementing agent, in a bounded loop.
- **Inputs:** the hold, with the obligation, the contrast and the observed value.
- **Outputs:** a repaired tree. Remit checks it again mechanically. No model review runs again on a report with no failed check.
- **In the benchmark:** `HoldSchema` carries the contrast and the observed value. The scorer has a stage `unrepaired`.
- **Only in the design record:** the loop, its bound, and the format of the hold message.

### The risk score

The design record gives two formulas: `ask(o) = π_t · s_o · u_o` and `value(o) = π_t · s_o · d_o · r`.
`π_t` is the measured violation rate of the type. `d_o` is the held-out kill rate. `r` is the repair
rate of the fix loop. An obligation below a threshold `λ` can get a waiver.

- In the benchmark: `severity` of `ObligationSchema` (the term `s_o`) and `riskScore` of `WaiverSchema`. No code computes a score. `u_o` has no field in `ObligationSchema`.
- Measured terms: `π_t` is 0 of 48 and 0 of 18 for each rated type, from too few rows to rank with. The judgement type has no rated grade: 0 of 0 in the two models. `d_o` and `r` have no measurement. `λ` has no value.
- The model of the explicit stratum has the stamps of corpus 4 and graders 2, from before the grader repair.
- **The waiver formula with the models that exist.** Each type takes the pooled prior, and the pooled prior is 0 in the two models (0 of 192 and 0 of 72). Then `π_t · s_o` is 0 for each obligation, which is below each positive `λ`. So the formula allows a waiver of each obligation. `E0.md` says that a risk score must not rank from that prior. Task 14 of section 8 carries that sentence as a criterion.

## 3. The data shapes that Remit must carry

Each row names the shape in the benchmark, the nearest thing in `src/` today, and what must change.
Each benchmark symbol is in `tools/evals/design-fidelity/schema.ts`.

| Shape | In the benchmark | In `src/` today | What must change |
|---|---|---|---|
| Typed obligation | `ObligationSchema`: `id`, `type`, `statement`, `source`, `origin`, `severity` | `DesignTaskSchema.acceptance` in `src/workflow/design-record/schema.ts`: a list of prose lines. `RequirementSchema` takes `DR-<n>` ids, and `RequirementDefinition` gives each one a `span` and a `bodySpan`. | The plan gains a typed obligation list. `validateDesignRecord` (`src/workflow/design-record/validate.ts`) gains findings for it. |
| Obligation in the capsule | `CapsuleSchema.obligations` | `CapsuleTaskContextSchema.acceptance` in `src/contract/capsule/remit-capsule.ts`: at most 16 lines of at most 2048 characters. `src/verbs/prepare/partition-tasks.ts` copies the plan lines into it. | A dense item has 30 to 39 obligations. One task with such an item is above the bound of 16. |
| Contrast | `ContrastSchema` with two sides of `ObservationSchema` | Nothing. A search of `src/` for "contrast", "counterfeit" and "unwitnessed" finds no file. | New. |
| Check by kind | `CheckSchema`: ten kinds. `CHECK_OBSERVATION_KIND` and `CHECK_OBLIGATION_TYPES` give the kind rules. Each check reads a tree. | `AuthoredPolicyCheckSchema` and `CapsuleInvariantRuleSchema` in `src/contract/capsule/invariant-policy.ts`: a `check` tree or an `audit` rubric. `evaluateTree` in `src/architecture/check-evaluator.ts` reads a unified diff with the leaf kinds `grep`, `structural` and `heuristic`. | A runner that reads a tree is new. `withDisposableCopy` in `src/verbs/verification/disposable-copy.ts` builds the exact head tree for a check that writes files. **The benchmark shape is not complete.** A `node-test` check holds only the path of its test file (`file`), with no digest of the content. A visual or `kit-effect` check holds only the name of a render target (`render`). The target is an entry of `renders` in `item.json`, and `CapsuleSchema` does not hold it. `checkContext` takes `baseDir`, `renders` and `checkRoot` from outside the capsule. The product shape must add a content digest of each `node-test` file, the render targets, and the identity of the base tree. |
| Limits on rules | None | `CapsuleInvariantPolicySchema` takes at most 64 rules. `bindInvariantPolicy` in `src/verbs/prepare/bind-policy.ts` refuses a policy above 64 KiB. A task takes at most 16 `policyChecks`. | The corpus has 61 checks for each item on average. The limits need a decision. |
| Calibration numbers | None. `CapsuleSchema` has only `meta` for free data. | Nothing for a check. `JudgeCalibratedDataSchema` in `src/events/schemas.ts` records the true and false counts of an eval judge, and no capsule field reads it. | New in the two places, for each check: a kill rate with its count, the survivors, a false-alarm rate with its count, the identity of the held-out set, and the version of the fault model that gave the operators. |
| Approver answer | None. `BindingSchema.approved` is a bare boolean with no record of an answer. | Nothing. | New: for each question, the obligation, the contrast that was shown, one of the five answers, and the approver. The receipt gains the count of questions and the time (DR-3, first criterion). |
| Design freedom | None | Nothing. | New: a record of each "either is acceptable" answer, so that a later probe does not raise the point again (DR-3 and DR-6). |
| Calibrated bound on false clearances | None | Nothing. | New, and with no design: DR-5 asks that a receipt states the bound and the assumption that it needs. No calibration set exists, and no task of section 8 covers it. |
| Waiver | `WaiverSchema`: `obligationId`, `riskScore`, `reason`. `ledgerDigest` covers it. | `WaiverDefinitionSchema` in `src/contract/ir/admission-ir.ts`: a scope, the admission requirements that it waives, an expiry and an approval. The event is `admission.waiver-recorded`. It waives a requirement of a phase edge, not an obligation of a capsule. `CapsuleInvariantRuleSchema` has `effect: 'advisory'`. | A waiver of an obligation with a risk score is new. It takes the hold authority from an approved obligation, so it must be under the approved digest. The maintainers decide if it reuses the admission waiver. |
| Approved digest | `ledgerDigest` in `settle.ts`: each approved obligation with its contrast, its checks and its waiver | `PrepareIntentSchema.approval` in `src/verbs/prepare/intent.ts`: `designDigest`, `verificationProfileDigest`, `invariantPolicyDigest`. `src/verbs/prepare/handler.ts` refuses with `VERIFICATION_APPROVAL_REQUIRED` when the operator did not approve a digest. `contentDigest` and `capsuleDigest` are in `src/contract/capsule/capsule-digest.ts`. | The approval gains the digest of the ledger. The existing refusal is the place for it. **The stand-in digest has a gap.** `ledgerDigest` hashes the obligation, the contrast, the check objects and the waiver only. The bytes of a `node-test` file, the render targets and the base tree are outside the capsule and outside the digest. The gold records hold 131 `node-test` checks and 978 checks that name a render target, of 1337. So an approved check can change with no change of the approved digest, which breaks the authority rule R5. The product digest must cover the three missing fields of the row "Check by kind". |
| Verdict for each obligation | `ObligationVerdictSchema`, `HoldSchema`, `SettleResultSchema`. A result names its capsule by `capsuleId` and its tree by `rowId`. It holds the ledger digest only in the free field `meta`, and only when the capsule pins a digest. It has no identity of the tree. | `SettlementReceipt` in `src/verbs/settle/types.ts`: findings and one trace for each task. It has no row for an obligation. `InvariantEvidenceSchema.results` has `passed`, `failed`, `unresolved` for each rule. | The receipt gains one row for each obligation, the ledger digest as a field, and the identity of the tree that settle read. |
| Capsule revision | `CapsuleSchema.revision`, an integer with no reference to the parent revision or to its digest. Nothing writes a second revision. | `CapsuleIdentitySchema` has `designVersion` and `capsuleVersion`. `src/verbs/prepare/design-version.ts` owns `DESIGN_REVISED_TYPE` and `designVersionOf`. `DesignRevisedData` and `CapsuleRecompiledData` are in `src/events/schemas.ts`. | Today an accepted deviation of a worker makes a revision. An accepted counterexample is a second cause. Nothing compares the strength of two revisions. A revision must name its parent and the digest of the parent, or task 11 has nothing to compare against. |
| Decision request | `DecisionRequestSchema`: `obligationId`, `checkId`, `observed`, `message` | `ProposedDeviation` in `src/verbs/settle/adjudicate.ts`, and `PendingDeviation` and `SettlementDecision` in `src/verbs/settle/types.ts`. A decision is `accepted` or `rejected`. The finding `deviation-awaiting-approval` has the class `hold`, and its outcome `deviation-pending` verifies nothing. | A decision request of the algorithm holds nothing. So it needs a path that does not stop the batch, and five answers in place of two. **Two fields are missing in the benchmark shape.** DR-6 says that a claimed violation "carries a contrast" and that the R claims with the highest risk score are shown. The shape has no contrast and no risk score. A claim of refinement also has no obligation and no check in the ledger yet, and the shape requires the two ids. |
| Fault model | `FaultModelSchema`. The builder reads graded baseline runs only. | Nothing. | New, as a data file with the agent model and the harness version. DR-7 also builds it from accepted counterexamples, and the shape has no field for one. |

Three constraints of the present code apply to each new shape.

- The header of `src/contract/capsule/remit-capsule.ts` says that each capsule constraint is structural, because a refinement does not survive into JSON Schema. `ObligationSchema`, `ContrastSchema` and `CapsuleSchema` of the benchmark use refinements. Those rules must move to a reference pass.
- Settle judges a claim of the worker today (`SettlementClaim`, `CapsuleContractsSchema`). A check of the algorithm reads the tree itself and needs no claim.
- `evaluatePinnedPolicy` in `src/verbs/settle/evaluate-policy.ts` runs only when `handleSettle` has a critic claim for the observed tip. A verdict for each obligation cannot depend on a critic stage.

## 4. The settle policy as rules

Each definition and each theorem is in `tools/formal/Settlement.lean`. The names `verdict`, `Clears`,
`Holds`, `Extends`, `ClearsWith`, `WaivedViolation` and `Separates` are definitions. Each other name
of the column is a theorem. The four scorer invariants are `SCORER_INVARIANTS` in `schema.ts`, and
`checkInvariants` in `tools/evals/design-fidelity/score.ts` runs them. A broken invariant makes a
score report void.

| # | Rule | Definition or theorem | Scorer invariant | Present code in `src/` |
|---|---|---|---|---|
| R1 | One verdict for each obligation. A failed check gives `fail`. No check, or a check with no decision, gives `unwitnessed`. Each other case gives `pass`. | `verdict`, `verdict_pass_iff`, `verdict_fail_iff`. For several checks: `sound_both`, `adequate_both_left`, `unsound_both_left`. | None. `SettleResultSchema` refuses a result that breaks it. | Extends the rule outcomes `passed`, `failed`, `unresolved` of `InvariantEvidenceSchema`. |
| R2 | The task is cleared only when each required obligation passes. An obligation is required when it is approved, not waived and not a judgement. | `Clears`, `ClearsWith`, `clearsWith_none_iff`, `clearsWith_of_clears` | `falseClearWith_decomp`, `falseClearWith_count_bound` | Extends `adjudicateSettlement` and `SETTLEMENT_OUTCOME_RULES` in `src/verbs/settle/adjudicate.ts`, where each finding class gives an outcome other than `settled`. |
| R3 | A required `fail` is a hold. The hold names the obligation, the failed check, the contrast and the observed value. | `Holds`, `hold_blocks_clear`, `hold_localizes`, `true_contrast_hold` | `falseHold_decomp`, `missed_never_holds` | Extends the finding `verification-failed`. Its class is `unresolved` and its outcome is `corrective-capsule`. The finding names a task and a failed leaf, not an obligation. |
| R4 | A required `unwitnessed` obligation is a blocker. It stops the clearance and is not a hold. | `unwitnessed_blocks_clear` | None. The scorer counts it as `conformingNotCleared`. | Agrees with `evaluatePinnedPolicy`: a blocking rule with an `unresolved` outcome is a failure. |
| R5 | Only a binding inside the approved digest can hold a task. A failed check of another binding is a decision request and holds nothing. | No theorem states the authority rule. The scorer reads an unapproved obligation as waived, so `falseClearWith_decomp` covers its effect. | `falseClearWith_decomp`, with the stage `unapproved` | New. Today a pending decision stops its batch (`deviation-pending`). |
| R6 | A waived obligation is not required. The result lists the waiver and its risk score. | `ClearsWith`, `WaivedViolation`, `falseClearWith_decomp` | `falseClearWith_decomp`, `falseClearWith_count_bound`, with the stage `waived` | New for an obligation. `WaiverDefinitionSchema` waives an admission requirement of a phase edge. |
| R7 | A judgement obligation has no check. It goes to the human audit list and never blocks. | The model has no judgement type. The rule holds only under `ClearsWith` with the judgement in the waived set. Under the strict policy `Clears`, an obligation with no check blocks each clearance (`unwitnessed_blocks_clear`). | `falseClearWith_decomp`, `falseClearWith_count_bound`. The scorer puts a judgement obligation in the waived set of the model, as it does for an unapproved one. So a violated judgement counts as a waived violation. A judgement grade is `undetermined` in each scored set, so no row had one. | Near the `audit` mode of `CapsuleInvariantRuleSchema`. `evaluatePinnedPolicy` decides such a rule only with a judgement of a local operator and an exact line of the diff. |
| R8 | A check enters an approved binding only when it separates the contrast of its obligation. A check that does not read the recorded contrast needs a tree, an implementation counterfeit, to show that it separates. The stand-in takes that as the input `treeSeparated`. 376 of the 1337 gold checks are of this kind, 234 of them by their observation kind, and the gold run vouched for each one. | `Separates`, `separates_witnessed`, `separation_needs_observation`. For a wrong approval: `inverted_contrast_errs`, `inverted_contrast_unsound`. | None. The gold audit has the rule `separation`. | New. `bindInvariantPolicy` tests only that two blocking rules do not contradict. |
| R9 | The capsule records, for each check, the kill rate on held-out counterfeits and the false alarms on benign variants. A check with a false alarm is refused. | `adequate_on_killed`, `survivor_refutes_adequacy`, `falseAlarm_unsound` | None. The gold audit has the rules `kill`, `camouflage` and `benign`. | New. |
| R10 | A new capsule revision keeps each obligation of the old one with the same binding, adds no waiver and removes no approval. It then clears nothing that the old one held. | `Extends`, `clears_antitone`, `refinement_step`, `refinement_progress`. They cover the strict policy `Clears` only. No theorem relates two capsules under `ClearsWith`, so the part "no new waiver and no removed approval" has no theorem. | None | New. `design.revised` and `capsule.recompiled` rows exist. Nothing compares two revisions. |
| R11 | No binding and no settle of the same obligation set recovers an obligation that extraction missed. Only a new revision with a new obligation does (P7). | `missed_never_holds` is about one capsule. `rebinding_keeps_misses` needs a capsule with the same obligations. `clear_implies_conforms` needs complete extraction. | `missed_never_holds` | No code. It is a limit, not a step. |
| R12 | Settle reads an observation that the CI does not read. | `observation_limit` | None | `resolveVerificationSequence` in `src/workflow/verification-policy.ts` names four gates: static analysis, the integration suite, contract drift and the mock boundary. The checks of the algorithm are an addition to them. |
| R13 | Settle is deterministic on recorded outcomes. One capsule and one set of outcomes give the same bytes. | None | None. `settle.test.ts` tests it for one set of outcomes, and for two copies of one tree on one machine. | The basis of the conformance plan of section 8. A result on a tree also depends on the time limit of each check, which this rule does not cover. |

Where the stand-in differs from the model, or from the design record:

- The model has no status `error`. A check of the model always gives true or false. The stand-in reads `error` as `unwitnessed`.
- The model has no digest and no approval. R5 rests on tests of `settle.ts`, not on a theorem.
- The model does not cover a graded obligation, such as a value inside a tolerance. `tools/formal/README.md` says so.
- The design record says that the scorer checks `falseClear_count_bound`. The scorer checks the waiver form, `falseClearWith_count_bound`. The code is right for a policy with waivers.
- No scorer invariant checks R10. A revision that drops an obligation passes each invariant.
- R10 under waivers has no theorem. A revision that keeps each obligation and binding and adds one waiver satisfies `Extends`, and it clears a tree that the old revision held. A case of `settle.test.ts` shows it: the same ledger with a waiver on O2 gives `cleared` on a failed check of O2. The same holds for a revision that sets `approved` to false.
- P7 can add a check to an obligation that exists. That changes the binding, so it is not an `Extends` step, and no theorem covers it.
- The wording of R11 in the step table of the design record is "no later step recovers a missed obligation". The theorems do not say that. Refinement is a later step, and it adds an obligation.
- The stand-in digest does not cover the bytes of a `node-test` file, the render targets or the base tree (section 3). So the tests of R5 hold for a change of the capsule document only.
- The stand-in applies R8 with a voucher. The separation test on the recorded contrast does not decide 376 of the 1337 gold checks, and the gold run vouched for each one. A capsule from `--capsules` gets no voucher.
- The model has no judgement type. The scorer maps a judgement obligation into the waived set (R7).
- A time limit can change a result on a tree. A `node-test` check that reaches its limit gives `fail`. A `behaviour-call` that reaches it gives a thrown `TimeoutError`, which a check that expects a return value reads as `fail`. Each one is a hold, not an `error`. The default limits are 30 and 10 seconds. The model has no time.
- Nothing compares the model with `src/verbs/settle/`. `Settlement.lean` says so in its header.

### The rule that sets `approved`

This description uses three notions: an answered contrast (P3), the boolean `approved` of a
binding (R2 and R5), and the approval of the ledger digest by the operator (section 3). The
design record states these parts of a rule.

- "Only a check inside the digest that a person approved can hold a task" (chosen approach).
- DR-1: an inferred obligation "cannot hold a task until a person approves its contrast".
- DR-3: with the answer "skip", or with no answer inside the budget, "an inferred obligation is advisory only, and an explicit obligation keeps its source-linked form".
- DR-3: with the answer "either is acceptable", "the obligation is removed, and the design freedom is recorded".

The rule as far as those parts give it:

| Answer | Inferred obligation | Explicit obligation |
|---|---|---|
| Left is correct: the contrast as it was built | `approved` is true, under the digest approval | `approved` is true, under the digest approval |
| Either is acceptable | Removed from the ledger. The design freedom is recorded. | The same |
| Skip, or no question inside the budget K | `approved` is false. The obligation is advisory. | "Keeps its source-linked form". The design record does not say if `approved` is then true. |
| Right is correct | Not stated | Not stated |
| Neither is correct | Not stated | Not stated |

- The digest approval is needed in each case. A binding with `approved` true is under the ledger digest, and prepare refuses a digest that the operator did not approve.
- **The explicit obligation with no question is not decided.** A dense item has 30 to 39 obligations (33, 30, 36, 39, 37 and 37), each one explicit, and K is 8. So most obligations get no question.
  - When such an obligation is approved, K limits the questions and not the hold authority. An obligation then holds a task with no answered contrast.
  - When it is not approved, settle holds on at most 8 obligations, and each other failed check is a decision request.
- The answers "right is correct" and "neither is correct" have no stated effect in the design record.
- `BindingSchema.approved` is a bare boolean. Nothing records which answer set it.
- No task of section 8 decides this rule. It is open decision 14 of section 9.

### Where the algorithm meets the design contract policy engine

Source: `reports/Remit design contract policy engine.md`. That report says that issue 2349 holds the
final design and merges the report with the design record. This description did not read the issue.

| Topic | Policy engine report | This algorithm | The meeting point |
|---|---|---|---|
| Unit | A frozen clause with a content digest | An obligation with a contrast and checks under one digest | One frozen set that the operator approves before work starts |
| Result for each unit | One receipt row: `passed`, `failed`, `unresolved`, `not_applicable` | One verdict: `pass`, `fail`, `unwitnessed` | The same three values. The algorithm has no `not_applicable`. |
| Default | A row is `unresolved` from prepare until an evaluator writes it | A check with no outcome is `error`, so the obligation is `unwitnessed` | The same rule |
| What a rule reads | Scalar facts that Remit observed. No claimed field is a fact. | Observations of the tree by kind | A `changed-paths` check is the fact `scope.escaped == 0`. The other kinds need facts that the report does not list. |
| Proof that a rule can fail | A passing and a failing witness document from enumeration. A text rule carries one violating and one conforming example. | A contrast that the check separates | The same idea. A witness is synthetic. A contrast is a pair that a person signs. |
| Requirement binding | `verifiedBy` with an exact quote. `inspection` for a judged requirement. | A source span with a quote. A judgement obligation for human audit. | The same binding |
| Revision | A weaker or incomparable clause set needs an approval | A revision keeps each obligation and binding (`Extends`) | The same rule, by set difference |
| Measured reliability | `measured` is "not measured" for a gate | A kill rate and a false-alarm rate for each check | A kill rate is a candidate for that field. H2 is not tested, so no measurement says that a kill rate describes reliability. The report forbids an authored reliability number, and `measured` holds only what Remit observed. |
| When policy runs | It leaves the critic stage (slice 3) | Settle by obligation needs no critic claim | The same change of `handleSettle` |
| Limits | Task clauses live in the pinned task contract, outside the cap of 64 rules | 61 checks for each item on average | The same need |

What the policy engine report does not hold: counterfeit calibration, the risk-ranked budget, waivers
by a risk threshold, the fault model, the five answers of the approver, and refinement.

The words of the two designs conflict, and that needs a decision. In the report, a failed blocking
row refuses the batch and an unresolved row holds it. In the algorithm, a failed check is a hold and
an unwitnessed obligation is a blocker.

## 5. What the measurements support

No part of the algorithm has a measurement behind it. No part is recommended.

| Part | Measurement behind it | Status |
|---|---|---|
| P0 Fault model | Two models with no observed violation. No operator, each prior 0. | Unproven |
| P1 Extraction | None. No extractor ran. | Unproven |
| P2 Contrasts without a gold record | None | Unproven |
| P3 Approver questions | None. No approver, real or simulated. | Unproven |
| P4 Derived checks | None. Each check that ran is a gold check. | Unproven |
| P4 Separation as a filter | None on derived checks | Unproven |
| P4 Counterfeit calibration, and the kill rate as a power estimate (H2) | None. No real violation exists to test against. | Unproven |
| Risk score and waivers | None | Unproven |
| P5 Packet | None. Arm A1 never ran. | Unproven |
| P6 Settle policy | A smoke test with gold capsules. It shows that the parts fit. | Unproven as a detector |
| P7 Refinement | None | Unproven |
| P8 Fix loop | None | Unproven |
| V1, V2 and V3 of the design record | None | Not shown |

The measured facts are few. They are these.

### The baseline rates

Sources: `E0.md`, `E0-regrade.md`, `E0-dense-pilot.md` and the `README.md` of the benchmark.

- Explicit stratum, 16 items, 48 runs: confirmed 0 of 48 (at most 7.4%). The automated grader first gave 3 of 48. Each of the 3 was one defect of one gold check.
- Dense stratum, 6 items, 18 runs: confirmed 0 of 18 (at most 17.6%).
- The two strata with the repaired grader: confirmed 0 of 66 (at most 5.5%). The files of that run were not kept.
- No obligation type and no family has a confirmed violation.
- One run costs about 0.5 million tokens and 84 seconds on an explicit item, and about 0.85 million tokens and 218 seconds on a dense item.
- At a base rate of 10%, a fall of 5 points needs 435 independent runs for each arm. The corpus has 22 items.

### The agreement of the graders

- E0: the two graders agree on 668 of 714 rated grades (93.6%). Kappa is -0.03 and says little, because each grader gave nearly one verdict only.
- E0: the agreement on `violated` is 0 of 3. The independent grader was right on each of the 3.
- E0 after the repair: 698 of 714. The 16 others are scope grades that the second grader had no base tree for.
- Dense pilot: 618 of 618. Kappa is not defined. No cell holds a violation, so the agreement on a violation is not measured.
- The second grader is an agent of the same model family as the corpus authors. No person labelled a row.

### What the gold audit shows about the check kinds

The corpus has 22 items with 465 obligations: 93 behavioural, 124 constructive, 185 visual, 42 scope
and 21 judgement. Each obligation has the origin `explicit`. The gold records hold 444 contrasts and
1337 checks.

| Check kind | Gold checks |
|---|---|
| `dom-structure` | 435 |
| `style-token` | 404 |
| `node-test` | 131 |
| `kit-effect` | 97 |
| `behaviour-call` | 93 |
| `import-graph` | 79 |
| `changed-paths` | 42 |
| `style-relation` | 42 |
| `style-literals` | 14 |
| `manifest` | 0 |

- The gold audit passes on the 22 items: 1004 trees, 263 of 263 camouflage trees caught, no finding and no gap. Each of the 1337 checks fails on a violating tree.
- With the gold capsules on the 982 reference rows, settle clears the 97 conforming rows and holds the 885 counterfeits, with 1916 holds and 0 blockers. The four invariants hold.
- The first agent trees showed defects that the audit on reference trees did not show:
  - One `node-test` witness failed a valid construct on 3 of 3 rows of one item.
  - Static style resolution gave `error` for 74 check outcomes on 6 rows, because a stylesheet imported the token file.
  - With the gold capsules, 9 of 48 conforming rows were not cleared (18.8%). The draft limit of the design record is 5%.
- After the repair, the gold checks give no `fail` and no `error` on the 66 agent rows, and settle clears the 66. A review of the repair found 15 style trees that the repaired grader passed wrongly, and a second step closed them.
- Static style resolution decides the cascade and not the geometry. On `event-popover.s3`, the checks `V5-position` and `V5-width` pass a popover of 1019px in a window of 375px.
- No item has a `manifest` check. Each item allows changes below `src/` only.

These checks come from the gold record. An author wrote each one with the reference trees at hand.
The algorithm must derive its own checks from the design and the base tree, with no reference tree.
No measurement says how a derived check compares with a gold check.

## 6. What a product must build that the benchmark did not need

- **Counterfeits and benign variants at prepare time with no gold record.**
  - In the benchmark, a corpus author wrote each of the 885 counterfeits and 75 benign variants. Each counterfeit names the gold obligation that it violates. The gold audit proves that it passes the visible CI and fails the gold checks.
  - A product has no gold record. Nothing then proves that a counterfeit violates its obligation, or that a benign variant satisfies it. The only judges are the approver and the check under calibration.
  - The design record leaves open if a live capsule builds implementation counterfeits at all (open decision 2).
- **A real approver.**
  - The benchmark has one field, `approved`. A product needs the question view, the five answers, the budget, and the time and the count in the receipt.
  - No approver study ran. The rate of inverted approvals has no measurement.
- **Continuing the same agent in the fix loop.**
  - A subject agent of the benchmark does one run and ends. The extension point `fix-loop` of `run-arm.ts` is not built.
  - A product must give the hold to the agent that wrote the change, in the same session. The harness owns that step, because the agent makes no Remit call.
  - The nearest thing today is the outcome `corrective-capsule`: a new batch on the same capsule with only the unresolved tasks.
- **Checks with no gold record.** A model must write each check before a candidate exists. In the benchmark, `renders` of `item.json` tells the runner how to get a document. A product must find that for each repository. The render targets and the `node-test` files are also outside the approved digest of the stand-in (section 3).
- **A source for the separation voucher.** 376 of the 1337 gold checks do not read the contrast of their obligation, and the gold run vouched for each one. A product has no gold record to vouch. It needs an implementation counterfeit for such a check, or it refuses the check (open decision 2 of the design record).
- **A check runner that is safe on a tree of an agent.** A `behaviour-call` check imports a module of the tree, and a `node-test` check runs a file. `src/verbs/verification/check-executor.ts` runs a command only when it is a leg of the approved plan.
- **Other languages.** The observers read JavaScript modules, HTML and CSS. The semantic plane record `.remit/knowledge/semantic-plane.context.yaml` names a slice "No per-language code".
- **The packet.** No format exists for obligations and contrasts in a task packet.
- **The three things that the design record says a prototype cannot measure:** the real cost of prepare, how an agent uses the real packet, and the enforcement of the authority rule by the digest.

## 7. Conditions before a build

1. **Headroom first.** Find a set of handoffs on which the baseline agent leaves 10% or more unfaithful changes at done. Measure it with the headroom command and two graders:
   `npm run eval:design-fidelity -- headroom --bank <dir> --second <grades.json> --out <dir> --settlement gold --costs <file>`.
   The gate is `GATE_THRESHOLD` in `tools/evals/design-fidelity/headroom.ts`. The two strata of this corpus do not pass it with this agent.
2. **Then the staged experiments, in order.**
   - E1: does decomposition find seeded ambiguities, and what are the missed and invented rates? The corpus has 22 seeded variants.
   - E2: do the derived checks catch what CI cleared, at a low false-refusal rate? The design record scores detection on real violations of baseline runs. The bank has none. It has 66 conforming agent rows for the false-refusal rate.
   - E3: paired arms on the validation split.
   - E4: one run on a holdout that is written after the algorithm is frozen, with the analysis committed first.
3. **A person in the loop.** No person read a gold record, a grade or a report. The design record names what the result cannot claim without one.

The draft workflows hold that plan. **No stage of the table below ran.** The freeze, preregistration,
holdout and E4 stages of workflow 7 never ran. A `no-headroom` branch of it wrote this
file and `RESULTS.md`.

| Workflow | Holds |
|---|---|
| `.claude/workflows/design-fidelity-4-prototype.js` | Algorithm version 0, counterfeits, capsules, E1 and E2, the loss attribution |
| `.claude/workflows/design-fidelity-5-optimize.js` | The loop at tiers L1 and L2, with the ledger and its audit |
| `.claude/workflows/design-fidelity-6-end-to-end.js` | E3 with five arms. E4 when workflow 7 calls it. |
| `.claude/workflows/design-fidelity-7-confirm.js` | The freeze, the preregistration, the holdout families, E4 one time |
| `.claude/workflows/design-fidelity-capsules.js` | The helper that extracts, writes checks, aligns, simulates the approver and prepares capsules |

The drafts name paths that do not exist: `tools/evals/design-fidelity/algo/incumbent`,
`tools/evals/design-fidelity/pipeline` and `reports/design-fidelity/loop-ledger.jsonl`. The commit
that adds this file holds a change of `design-fidelity-7-confirm.js`. That change adds the branch
`no-headroom` with a write step and a review step. Those two steps ran, and they wrote and
reviewed this description. The other stages of that workflow did not run.

## 8. The implementation tasks, for a build with no validation

This section applies only when the maintainers decide to build with no validation. It is not a
recommendation. The design record starts this phase only when H5 holds and E3 shows a gain.
Neither is true. **Each task is unproven:** no measurement says that the task lowers unfaithful
changes.

A test can decide the acceptance criterion of a task, with these exceptions. The row of the task
says so in each case.

- Task 10: the threshold `λ` of a waiver has no value.
- Task 14: the score formulas have no criterion until `u_o` has a field and `λ` has a value.
- Task 15: no test decides the content of the task.
- Task 16a: R has no value. Task 16b: no test sees if a model review runs.

Each task is one pull request. The order is the order of dependence.

| # | Task | Acceptance criterion that a test decides | Status |
|---|---|---|---|
| 1 | A test that binds the scorer to the model, and a CI step for `lake build` | Each name of `SCORER_INVARIANTS` is a theorem of `Settlement.lean`. The step fails when the build fails. | Unproven |
| 2 | Typed obligations in the plan (`DesignTaskSchema`) | A plan with no obligation list parses as before, with the same digest. An explicit obligation with no source span is refused. A judgement with a check is refused. | Unproven |
| 3 | The observation, contrast and check schemas in `src/contract/` | `capsule.json` and `settle-result.json` of `tests/evals/design-fidelity/corpus/_example/_samples/` parse in the two schemas with the same result. The six other samples of that directory are not documents of these shapes. A reference pass has one test for each rule that a refinement holds today: the rules of `ObligationSchema`, `ContrastSchema`, `CapsuleSchema`, `SeparationResultSchema` and `SettleResultSchema`. Each test has one document that breaks the rule, and the pass refuses it. | Unproven |
| 4 | The check runner for the kinds that read no render: `behaviour-call`, `node-test`, `manifest`, `import-graph`, `changed-paths` | On each tree of the gold audit, each gold check of these kinds has the status that the benchmark runner gives. The corpus has no `manifest` check, so for that kind the fixtures are the `manifest` cases of `tests/evals/design-fidelity/checks.test.ts` and the capsules of `tests/evals/design-fidelity/fixtures-settle/`. A check that reaches its time limit gives the status that the benchmark runner gives, which is `fail` and not `error`. The capsule pins the time limit of each check. | Unproven |
| 5 | The check runner for the render kinds: `dom-structure`, `style-token`, `style-relation`, `kit-effect`, `style-literals` | The same criterion for these kinds. A value that the resolution did not decide gives `error`, never `pass`. | Unproven |
| 6 | The ledger in the capsule, with its digest and its approval | A change of an approved obligation, contrast, check or waiver changes the digest. A change of the bytes of a `node-test` file, of a render target or of the base tree changes the digest. A change outside the approved set does not. Prepare refuses a ledger digest that the operator did not approve. A binding records the answer that set its `approved`, and prepare refuses an approved binding of an inferred obligation with no approver answer. The explicit obligation with no question waits for open decision 14. | Unproven. The stand-in digest does not meet the second criterion. |
| 7 | Separation at prepare | On each fixture capsule, prepare admits the checks that `admitSeparatingChecks` admits with the same `treeSeparated` input. With an empty `treeSeparated`, prepare refuses each check of an approved binding that does not read its contrast. A refusal names the obligation. An obligation with no separating check is unwitnessed. The task names the source of `treeSeparated` in a product: a run of the check on an implementation counterfeit at prepare. That source waits for open decision 2 of the design record. Without it, no `node-test` check of task 4 enters an approved binding. | Unproven |
| 8 | Settle by obligation, with rows in the receipt | The conformance test below passes on each row. A property test holds R1 to R4 and R7. For R7 the test puts each judgement obligation in the waived set of `ClearsWith`, as the scorer does. A settle with no critic claim still writes one row for each obligation. | Unproven |
| 9 | Decision requests that hold nothing | A failed check of an unapproved binding leaves the outcome of the batch as it is, and the receipt lists the request. | Unproven |
| 10 | Waivers | A waived obligation with a failed check does not hold. The receipt lists the waiver and its risk score. A waiver of an approved obligation changes the ledger digest. Prepare accepts a waiver only on three conditions. The operator approves the ledger digest that holds it. Its risk score is below `λ`. The score comes from a fault model with an observed violation of the type. `λ` has no value, so the second condition has no test yet. With the two models that exist, the third condition refuses each waiver. | Unproven. One condition is not testable yet. |
| 11 | Capsule revisions that only add | A revision names its parent revision and the digest of the parent. Without an approval, prepare refuses a revision that removes an approved obligation, changes its binding, adds a waiver or removes an approval. Each row that the old revision held is still held. A revision that adds a check to an obligation that exists changes the binding, so it needs an approval too. | Unproven |
| 12 | The packet: obligations and contrasts in the task context | The packet of a task holds each approved obligation of the task with its contrast, and no check. | Unproven |
| 13 | Calibration at prepare | With fixture counterfeits and benign variants, the capsule records the kill rate, the count and each survivor. A check with a false alarm is refused. Settle builds no counterfeit. | Unproven |
| 14 | The fault model and the risk score | A type with fewer than 10 graded violations takes the pooled prior and says so. A prior with no observed violation gives no score, and no waiver can cite it. A model of another agent version is named in the receipt. The formulas `ask` and `value` have no acceptance criterion: `u_o` has no field, and `λ`, `d_o` and `r` have no value. Until then the score is an open decision and not a task. | Unproven. Not testable for the score. |
| 15 | The decompose content: typed obligations, contrasts and the question step | `npm run build:skills` and `npm run render:guard` pass. They pass for each content, so they decide nothing about this task. No fixture plan exists, and a model writes each plan. So the task has no deciding test. A fixture plan with typed obligations that passes `validateDesignRecord` must come first, and it tests task 2 and not this content. | Unproven. Not testable. |
| 16a | The count of decision requests in a settle result | A settle result shows at most R decision requests and logs the rest. R needs a value first. | Unproven. Testable when R has a value. |
| 16b | The fix loop and the refinement step in the harness content | After a fix with no failed check, no model review runs. The task is Markdown content of the harness, so no test sees if a model review runs. | Unproven. Not testable. |

### Not in these tasks, and why

Each line is an acceptance criterion or a shape of the design record that no task above covers.

- **The five answers of the approver and the record of a design freedom** (DR-3, DR-6). The rule that sets `approved` is not decided (section 4, open decision 14).
- **The count of questions and the time in the receipt** (DR-3). It needs the question step, which is harness content with no deciding test.
- **A decision request with a contrast, and the choice of the R requests with the highest risk score** (DR-6). A claim of refinement has no shape, R has no value and no score exists.
- **The calibrated bound on the false-clearance rate in the receipt** (DR-5). No calibration set exists, and the design record does not give the assumption that the bound needs.
- **The early checkpoint** (H8). Its form is open decision 7 of the design record.
- **A fault model from accepted counterexamples** (DR-7). No refinement step exists to give one.
- **Implementation counterfeits in a live capsule.** Open decision 2 of the design record. Task 7 and task 13 depend on it.
- **The simulated approver and each experiment.** They are parts of the benchmark and not of the product.

### The conformance plan

The design record asks that the product gives the same verdict as the settle stand-in on each row of
a candidate bank. The design record says that settle is deterministic, so the comparison is exact,
and that a difference is a defect in one of the two.

- **What the determinism claim rests on.** `settle.test.ts` tests the bytes for one capsule and one set of recorded outcomes, and for two copies of one tree on one machine. The plan compares results on a tree, which is one level higher.
- **A time limit can change a tree result.** A check that reaches its limit gives `fail`, and so a hold, not `error`. The default limits are 10 seconds for a `behaviour-call` and 30 seconds for a `node-test`. So a slow machine can give a difference that is no defect of a settle function. The conformance test must report each check that reached its limit, and compare such a row again.
- **Bank:** `reports/design-fidelity/bank/design-fidelity-corpus-6/`. Stamps: corpus `design-fidelity-corpus-6`, graders `design-fidelity-graders-3`, scorer `design-fidelity-scorer-3`, Node v24.12.0. The bank refuses another Node version.
- **Rows:** 1048. They are the last line for each row id of `rows.jsonl`, which holds 1066 lines. The 18 other lines are earlier placeholders of the dense runs, with `runStatus: "error"` and no tree. The 1048 rows are 22 conforming references, 75 benign variants, 885 counterfeits and 66 agent rows of arm A0.
- **No frozen bank exists.** No `FROZEN.json` names a bank version. A change of a gold record or a check needs a new corpus version and a new bank.
- **The stand-in side:**
  - `npm run eval:design-fidelity -- settle --bank <bank> --name gold --gold` for the gold capsules.
  - `npm run eval:design-fidelity -- settle --bank <bank> --name <settlement> --capsules <dir>` for other capsules.
  - `npm run eval:design-fidelity -- score --bank <bank> --settlement <name> --out <file>` for the four invariants.
  - The results are `settlements/<name>/results.jsonl` of the bank. That file is derived data and is not in git.
- **The product side:** a test gives the product the same capsule and the same tree, writes its result in the form of `SettleResultSchema`, and compares the bytes of `settleBytes` row by row.
- **A translation is needed.** The stand-in reads `CapsuleSchema` of the benchmark. The product reads `RemitCapsuleV1Schema`. The test must show that the translation loses no approved obligation.
- **The capsule is not the whole input.** The stand-in also reads the `node-test` files below `checkRoot`, the render targets of `item.json` and the base tree. The test must give the product the same three inputs. The gold run also vouched for each check with `treeSeparated`, and the test must give the product the same voucher.
- **The expected result with the gold capsules:** 163 rows cleared, 885 rows held, 1916 holds, 0 blockers and 0 decision requests. A run of 2026-12-01 gives these numbers.
- **What the gold capsules do not exercise:** a waiver, an unapproved binding, a decision request and a blocker. Each gold binding is approved and has a check. The fixtures of `tests/evals/design-fidelity/fixtures-settle/` and the cases of `settle.test.ts` cover those rules, and the conformance test must run them too.
- **What conformance does not show:** that a derived capsule detects anything. It shows that two settle functions agree.

## 9. The open decisions that stay with the maintainers

1. **Build or not.** No measurement supports a build. The design record starts the build only when H5 holds and E3 shows a gain, and neither is true. The tasks of section 8 are for a build with no validation.
2. **Run E1 and E2 on the reference counterfeits or not.** DR-9 does not forbid it. The runbook table of the design record and `corpus-revision.md` do. The maintainers also decide which of the two rules of the design record stands. E1 reads the seeded variants and needs no baseline violation. Such a run measures extraction against the gold records and the checks against counterfeits of the corpus authors. By the design record, counterfeits never score a claim.
3. **Look for headroom or revise the claim.** The choices are other handoffs, real handoffs, or another agent. `corpus-revision.md` allows no second revision of this corpus. Another step of the same workflow wrote `reports/design-fidelity/RESULTS.md` at the same time. This description did not use it as a source.
4. **Read the work.** No person read a gold record, an audit round, a grade, a report or this file. The benchmark `README.md` says that a person reads the pilot report before the claim is revised. No file shows that a person did.
5. **The seven open decisions of the design record.** They are: checks visible to the agent or not, counterfeits in a live capsule or not, the budget K, who writes the intent records, the first visual scope, the relation to the decision of 2026-11-25 on the kill probe, and the form of the early checkpoint. No workshop settled one.
6. **The draft thresholds.** The 10% gate, the 5% limit on false refusals, the 50% detection of H5 and the margins of E4 are drafts. `λ` and R have no value.
7. **One design or two.** Issue 2349 merges this design with the policy engine. The row shape, the words for hold and refuse, and the place of an observation in the fact table need one answer.
8. **Decision requests.** Today a pending decision stops its batch. The authority rule of the algorithm needs a request that stops nothing.
9. **Geometry.** Static style resolution cannot see the one layout defect that a grader found. A layout engine is a new dependency.
10. **Languages.** The ten check kinds read JavaScript, HTML and CSS. Remit has a rule against per-language code.
11. **The model.** It has no `error` status, no digest and no graded obligation. No CI step builds it.
12. **The limits of the capsule.** 16 acceptance lines for each task, 16 policy checks for each task and 64 rules for each policy do not hold a ledger of a dense item.
13. **The benchmark in the repository.** The baselines of the repository guards do not hold the files of the benchmark. `tools/evals/design-fidelity/README.md` says that bank 6 is not in git, and `git ls-files` lists 1264 files of it.
14. **The rule that sets `approved`.** Is an explicit obligation with no approver question approved by the digest approval alone, or not approved? What do the answers "right is correct" and "neither is correct" do? Section 4 gives the two readings and their effect on the budget K.
15. **What the approved digest covers.** The stand-in digest leaves out the bytes of a `node-test` file, the render targets and the base tree. The product digest must cover them, or the authority rule does not hold.
16. **The source of the separation voucher.** 376 of the 1337 gold checks cannot show separation on a recorded contrast. Does a live capsule build an implementation counterfeit for such a check, or does prepare refuse the check? This is open decision 2 of the design record in another form.
17. **Revisions under waivers.** The rule "no new waiver and no removed approval" has no theorem. Does the model gain one before task 11?
18. **The risk score.** It has no field for `u_o` and no value for `λ`, and the only priors are 0. Is the score a task, or does it wait for a fault model with an observed violation?

## Commands of this description

| Command | Result |
|---|---|
| `lake build` in `tools/formal/`, with `~/.elan/bin` on `PATH` | pass, exit 0. "Build completed successfully (4 jobs)". `lake` is not on the default `PATH`, and the first call failed with exit 127. |
| `npm run eval:design-fidelity -- score --bank reports/design-fidelity/bank/design-fidelity-corpus-6 --arm A0 --settlement gold` | pass, exit 0, status valid. 66 rows settled, 66 cleared, 0 of 66 unfaithful with the automated grades. The four invariants hold. |
| A read of `settlements/gold/results.jsonl` of bank 6 | 1048 results: 163 cleared, 885 held, 1916 holds, 0 blockers, 0 decision requests. |
| A count of the gold records under `tests/evals/design-fidelity/corpus/` | 22 items, 465 obligations, 444 contrasts, 1337 checks, 885 violating references, 75 benign references, 22 seeded variants. |

The whole test suite did not run. No model client started. This description changed no file but itself.

### Commands of the repair step

A review gave 14 findings on this description, and one of them asks for no change. A later step
of the same workflow reproduced each one and changed the text. It changed this file and
`RESULTS.md` only. It committed nothing and started no model client.

| Command | Result |
|---|---|
| A script with `tsx` that runs `verifySeparation` and `admitSeparatingChecks` of the benchmark on the 22 gold capsules, with no voucher | pass. 1337 checks. 376 do not read their contrast: 234 by observation kind and 142 by render target, viewport width or state. With no voucher the 376 are refused, and no obligation with a contrast loses each check. |
| A count of the intent records with a script | pass. 131 `node-test` checks and 978 checks that name a render target. The dense items have 33, 30, 36, 39, 37 and 37 obligations. |
| A read of `E0-fault-model-1.json` and `E0-dense-pilot-fault-model-1.json` | pass. Each type has `prior: 0` and `pooledPrior: true`. The pooled rates are 0 of 192 and 0 of 72. The judgement type is 0 of 0. No operator. |
| A read of `rows.jsonl` of bank 6 | pass. 1066 lines and 1048 row ids. 18 lines are earlier placeholders with `runStatus: "error"` and no tree. |
| A read of the cited lines of `schema.ts`, `settle.ts`, `checks.ts`, `replay.ts`, `score.ts`, `checks/child.ts`, `checks/node-test.ts`, `fault-model.ts`, `Settlement.lean` and `settle.test.ts` | pass. Each one says what its finding says. |
| `git diff` of `.claude/workflows/design-fidelity-7-confirm.js` | pass. The change adds the branch `no-headroom` with the phases Write and Review. |

One number of a finding differs from the code. The review counts 234 checks that cannot read
their contrast. That is the count by observation kind only. `verifySeparation` gives 376,
because a visual check at another render target, viewport width or state does not read the
recorded contrast. The text gives the two numbers.

Not run in the repair step: `lake build`, `npm run typecheck`, each test file and the gold audit. No code changed.
