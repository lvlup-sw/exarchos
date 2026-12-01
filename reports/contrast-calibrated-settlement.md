# Contrast-calibrated settlement

Status: workshop draft, 2026-11-30. Design depth: deep. No decomposition yet.

## Design & Rationale

### Problem Statement

Remit claims to verify that an agent built what a design asked for. The pilot in PR 2340 does
not support the claim.

- Remit and the visible test suite each cleared 12 of 20 violating revisions and 20 of 20
  conforming revisions. The difference is 0.0 points.
- None of the 8 holds named the violated obligation.
- A blind assessor with 67 probes exposed 20 of 20 violations. The violations were detectable.

The cause is structural. Settle read the same observation that CI read. The theorem
`observation_limit` in `tools/formal/Settlement.lean` shows that no decision over a shared
observation separates a conforming implementation from a violating one.

The pilot also tested the wrong construct. Its corpus has no mockups, no dependency constraints
and no vague requirements. The failure that Remit must stop is a delivery that is functionally
correct and unfaithful: it passes CI, and it ignores the mockup or uses the wrong dependency.

We must prove three claims with measurements.

| Id | Claim |
|---|---|
| V1 | Decomposition makes a design more precise. It finds ambiguities, and the answers narrow the design. |
| V2 | Settle detects violations that CI clears, at a low false-hold rate, and names the violated obligation. |
| V3 | With Remit, fewer design-unfaithful changes reach "done" than with the same agent and CI alone, at acceptable cost. |

Constraints that the design keeps:

- Remit is model-free. Each model call belongs to the harness. Remit runs checks and compares digests.
- A capsule is immutable. A change of obligations is a new, approved capsule revision.
- Only a check inside the digest that a person approved can hold a task. A later finding is a decision request.
- No real handoffs exist. Each measurement uses a built corpus with hidden intent.
- The source-revert kill probe stays retired (decision of 2026-11-25). This design does not bring it back at settle.

### Chosen Approach

The unit of specification becomes a **contrast**: one concrete accepted artifact, one concrete
rejected artifact, and a check that Remit has run on the two and that separates them. A person
approves contrasts, not prose and not test code.

Five mechanisms follow from that unit.

1. **Contrast ledger.** Each obligation carries a contrast. A check that does not separate its
   contrast does not enter the capsule.
2. **Counterfeit calibration.** A counterfeit is a plausible implementation that passes CI and
   violates one obligation. A fault model, measured from the baseline agent, says which
   counterfeits to build. The kill rate on held-out counterfeits estimates the power of a check
   before the agent runs.
3. **Risk-ranked budget.** Approver questions and check effort go to the obligations that the
   baseline agent violates most often. An obligation below a calibrated risk threshold gets an
   explicit waiver.
4. **Counterexample refinement.** After the first settle, an independent critic and differential
   probes search for violations that the ledger did not hold. Each one becomes a contrast and a
   decision request. An accepted one extends the ledger.
5. **Attribution-driven loops.** The error decomposition from the Lean model assigns each false
   clearance to one stage. The optimization loops work on the stage with the largest loss.

What comes from prior art, and what is new:

| Mechanism | Prior art it builds on | What is new here |
|---|---|---|
| Recall-first extraction, human curation | Spec grounding (47% and 0%, 100% and 33%, 100% and 0%) | Curation by contrast, with the invented-obligation rate as a measured endpoint |
| Contrast with a mechanical separation test | Test-based soundness and completeness of a specification (Lahiri): accept each known pair, reject a mutated output | A person signs the pair. The form extends to constructive and visual obligations. The check can hold a task |
| Questions at splitting inputs | TiCoder, SpecFix, Orchid | One question form for behavioural, constructive and visual obligations. Ranking by measured violation rate, not by split alone |
| Counterfeits | Meta ACH, seeded faults (Mills) | Faults drawn from the measured failures of the same agent. Held-out kill rate used as a per-check power estimate, and tested as a predictor |
| Refinement by counterexample | CEGIS, Angluin's query model, verifier-guided specification repair | The ledger is the learned object. A person signs each step. The authority rule holds |
| Calibrated waivers and tolerances | Learn then Test, conformal risk control | Applied to a settle policy, with the waiver term proved in the model |
| Proof-carrying benchmark | None found | Theorems run as scorer invariants and as the loss attribution of the loops |
| Control-arm measurement | None found for this claim | Paired arms with a cost-matched control |

The novelty statements rest on the searches of this workshop. They are not an exhaustive survey.

### DR-1: Typed obligations, extracted for recall

Decompose turns a design artifact into typed obligations. The types are behavioural,
constructive, visual, scope and judgement. Each obligation links to its source span and says if
it is explicit or inferred. Extraction asks for error and boundary rules first and takes the
union of several extractors.

**Acceptance criteria:**
- Given a corpus design with a gold obligation inventory
  When decompose runs
  Then the report gives the missed rate and the invented rate against the inventory, by type
- Given an obligation that no span of the design supports
  When decompose records it
  Then the obligation is marked inferred, and it cannot hold a task until a person approves its contrast
- Given a judgement obligation
  When prepare compiles the capsule
  Then the obligation has no check, and the receipt lists it for human audit

### DR-2: A contrast for each obligation

Each obligation that can hold a task has a contrast and at least one check. Prepare runs each
check on the two sides of the contrast.

**Acceptance criteria:**
- Given a check that passes the accepted side and fails the rejected side
  When prepare verifies the contrast
  Then the check enters the capsule, and the digest covers the obligation, the contrast and the check
- Given a check that gives the two sides the same result
  When prepare verifies the contrast
  Then prepare refuses the check and names the obligation
- Given an obligation with no check that separates its contrast
  When prepare compiles the capsule
  Then the obligation is unwitnessed, and it blocks clearance unless the policy waives it

### DR-3: Approver questions with a bounded budget

The approver sees contrasts, ordered by risk score. Each question shows the two concrete sides.
The answers are: left is correct, right is correct, either is acceptable, neither is correct, skip.

**Acceptance criteria:**
- Given a budget of K questions
  When decompose presents questions
  Then at most K are shown, in descending risk score, and the receipt records the count and the time
- Given the answer "either is acceptable"
  When the ledger is updated
  Then the obligation is removed, and the design freedom is recorded so that later probes do not raise it again
- Given the answer "skip", or no answer inside the budget
  When prepare compiles the capsule
  Then an inferred obligation is advisory only, and an explicit obligation keeps its source-linked form
- Given an input on which the candidate pool agrees
  When questions are selected
  Then no question is asked at that input

### DR-4: Counterfeit calibration

A fault model lists, for each obligation type, the ways the baseline agent violated it with CI
green, with a rate for each. Counterfeit operators come from that list. Counterfeits split into
a set that the check author can see and a held-out set.

**Acceptance criteria:**
- Given a check and a held-out set of counterfeits for its obligation
  When calibration runs
  Then the capsule records the kill rate and the count, and each survivor is listed
- Given a set of benign variants that satisfy the obligation
  When calibration runs
  Then the capsule records the false-alarm rate, and a check with a false alarm is refused
- Given the author of a check
  When the check is written
  Then the author has no access to the held-out counterfeits or to a candidate implementation
- Given the retired settle-time kill probe
  When settle runs
  Then settle builds no counterfeit and reverts no source

### DR-5: Settle by obligation

Settle stays model-free. It gives one verdict for each obligation and applies one policy.

**Acceptance criteria:**
- Given a failed check inside the approved digest
  When settle runs
  Then the task is held, and the hold shows the obligation, its contrast and the observed value
- Given a failed check outside the approved digest
  When settle runs
  Then the task is not held, and a decision request is recorded
- Given a waived obligation
  When settle clears a task
  Then the receipt lists the waiver and the risk score that allowed it
- Given a clearance
  When the receipt is written
  Then it states the calibrated bound on the false-clearance rate and the assumption that the bound needs

### DR-6: Refinement by counterexample

After a first settle that clears, a critic with an independent context and a set of differential
probes look for a violation of the design that the ledger does not hold.

**Acceptance criteria:**
- Given a claimed violation
  When it is reported
  Then it carries a contrast: the behaviour of the candidate and the behaviour that the critic says the design asks for
- Given an approver who accepts the contrast
  When the ledger is extended
  Then a new capsule revision holds the candidate, and each implementation that the old revision held is still held
- Given an approver who answers "either is acceptable"
  When the answer is recorded
  Then the design freedom is stored, and the precision of decision requests counts the request as wrong
- Given a budget of R decision requests for one settle
  When more than R claims exist
  Then the R claims with the highest risk score are shown and the rest are logged
- Given a mechanical report with no failed check after a fix
  When the fix loop continues
  Then no model review runs again on that report

### DR-7: A measured fault model

The fault model is data, not code. It holds the violation rate for each obligation type, the
counterfeit operators, and the priors of the risk score. It is built from graded baseline runs
and from accepted counterexamples.

**Acceptance criteria:**
- Given graded runs of the baseline arm
  When the fault model is built
  Then each type has a violation rate with an interval, and each operator cites the runs that show it
- Given a type with fewer than 10 graded violations
  When the risk score is computed
  Then the score uses the pooled prior and says so
- Given a new agent model or harness version
  When Remit uses a fault model from an older one
  Then the receipt names the version gap

### DR-8: A frozen benchmark with proof-carrying scoring

The benchmark has a corpus with hidden intent, blinded graders, and a scorer that runs the
count theorems of the Lean model as invariants.

**Acceptance criteria:**
- Given a scoring run
  When the count of false clearances exceeds the count of rows with a violated missed obligation, a surviving check or a violated waiver
  Then the run is void, and the report names the rows
- Given a false hold that has no invented obligation and no false alarm
  When scoring runs
  Then the run is void
- Given a change to the corpus, the gold records, a grader or the scorer
  When a loop compares two variants
  Then the comparison is refused until the two variants are scored on the same frozen version
- Given a run that started and did not reach done
  When rates are computed
  Then the run stays in the denominator

### DR-9: A staged proof of V1, V2 and V3

The proof runs in stages. Each stage has a gate, and each claim has margins written before the
data exists.

**Acceptance criteria:**
- Given the baseline arm alone
  When the rate of unfaithful changes at done is below 10%
  Then the end-to-end stage does not start, and the corpus or the claim is revised
- Given the confirmatory stage
  When it runs
  Then it runs once on the sealed holdout, with the margins, the arms and the analysis already committed
- Given a claim whose interval includes its margin
  When the report is written
  Then the report says that the claim is not shown

### DR-10: A loop protocol

Autonomous loops improve the algorithm. They change a named mutable surface, they score on
frozen data, and they cannot read the holdout.

**Acceptance criteria:**
- Given a loop iteration
  When it starts
  Then it reads the loss attribution, names one stage, and writes a predicted change before it runs
- Given an iteration that edits a file of the frozen surface
  When its change is scored
  Then scoring refuses the change
- Given a variant that wins on the training split
  When it is promoted
  Then it is confirmed on the validation split, of which the loop sees only aggregate numbers
- Given 10 iterations at one tier with no accepted change
  When the next iteration is due
  Then the loop stops and asks for a human decision

### Technical Design

#### Terms

| Term | Meaning |
|---|---|
| Obligation | One thing that the design asks of the implementation. |
| Contrast | An accepted side and a rejected side for one obligation. |
| Counterfeit | An implementation that passes CI and violates one obligation. |
| Benign variant | An implementation that differs from a reference and still satisfies the obligation. |
| Fault model | Measured ways and rates at which the baseline agent violates each type with CI green. |
| Ledger | The approved obligations of one capsule, with their contrasts and checks. |
| Done | CI is green and, in a Remit arm, settle cleared the task. |

#### The algorithm

The harness makes each model call. Remit runs each mechanical step. A person answers each question.

| Step | Who | What happens | Theorem or source |
|---|---|---|---|
| P0 Fault model | Offline | Grade baseline runs. Cluster violations by type. Derive operators and rates. | Value equation. Base rate first (spec grounding, 6% benchmark). |
| P1 Extract | Harness | Typed obligations, source spans, inferred flag. Error and boundary rules first. Union of extractors. | `missed_never_holds`: no later step recovers a missed obligation. |
| P2 Contrast | Harness | Build the two sides for each obligation. Sample a small candidate pool for behavioural obligations and keep inputs that split it. | `divergence_dichotomy`, `agreeing_input_uninformative`. |
| P3 Ask | Approver | Answer the top K contrasts by risk score. | `answer_narrows`, `wrong_answer_removes_intent`, `inverted_contrast_unsound`. |
| P4 Bind and calibrate | Harness writes, Remit runs | Several simple checks for each obligation, written from the design and the base tree. Remit verifies separation, runs held-out counterfeits and benign variants, pins the digest. | `separates_witnessed`, `separation_needs_observation`, `adequate_on_killed`, `survivor_refutes_adequacy`, `sound_both`. |
| P5 Execute | Agent | Zero Remit calls. The packet shows obligations and contrasts. | Oracle study: the check does not see the candidate. |
| P6 Settle | Remit | One verdict for each obligation. Strict policy over approved obligations, with listed waivers. | `hold_localizes`, `no_false_hold`, `falseClearWith_decomp`. |
| P7 Refine | Harness finds, approver decides | Counterexamples become contrasts and decision requests. An accepted one extends the ledger. | `refinement_step`, `refinement_progress`, `disagreement_certifies`. |
| P8 Fix | Agent | Bounded loop. The hold message carries the contrast. Mechanical re-check only. | Workflow audit: re-reviews used 75.3% of reviewer tokens. |

#### Contrast and check by type

| Type | Accepted side | Rejected side | Check | Example counterfeit operators |
|---|---|---|---|---|
| Behavioural | An input with the intended output | The same input with a plausible wrong output | Example or property test | Boundary off by one, wrong default, wrong error path, missing state change |
| Constructive | A manifest or import fragment with the named dependency or pattern | A fragment with the common substitute | Predicate over the tree, the manifest or the imports | Popular library in place of the named one, inline copy, import across a layer |
| Visual | The element of the mockup with its computed tokens and layout relations | The same element after a perturbation | Computed-style and structure assertions for each element, inside a tolerance | Default theme of the component library, spacing scale shift, font substitute, order change, missing state |
| Scope | A path inside the allowed set | A path outside it | Predicate over changed paths | Edit of a generated file, edit of an unrelated module |
| Judgement | None | None | No check. Human audit. | None |

Two tiers keep the cost of contrasts low.

- **Observation contrast.** The two sides are recorded observations, and Remit runs the predicate
  of the check on them. This needs no implementation. Each obligation gets one.
- **Implementation counterfeit.** The rejected side is a patch on the base tree, and the full
  check runs on it. This costs model tokens. It is used in the benchmark for each check template,
  and in a live capsule only above a risk threshold.

Visual checks use relations between elements where they can: order, alignment, spacing ratio,
token identity. A relation survives a change of content. A pixel difference does not.

#### Where and when a check reads

A functionally correct result masks an unfaithful choice. Three rules follow.

- **Read the artifact nearest the decision.** A dependency obligation reads the manifest and the
  import graph. A structure obligation reads the rendered tree. No check reads the summary, the
  rationale or the commit message of the agent, and the critic of refinement does not see them.
- **Check early what is decided early.** An agent fixes the dependency, the component library
  and the page structure in its first steps. An obligation of that kind binds to an early
  checkpoint: the plan or the first scaffold task. A violation found there costs less to repair.
- **Build counterfeits that hide.** A camouflage operator keeps the violation and changes the
  surface: a wrapper named after the required dependency, a comment that mentions it, a style
  that matches the mockup at one viewport only. A check that reads names or text fails these.

#### Risk score

For an obligation `o` of type `t`:

```
ask(o)   = π_t · s_o · u_o
value(o) = π_t · s_o · d_o · r
```

- `π_t`: the measured rate at which the baseline agent violates type `t` with CI green.
- `s_o`: severity from the design. The default is 1.
- `u_o`: uncertainty. The balance of the pool split, extractor disagreement, or the inferred flag.
- `d_o`: the held-out counterfeit kill rate of the checks of `o`.
- `r`: the measured repair rate of the fix loop.

`ask` orders approver questions. `value` orders check effort and decision requests. An obligation
with `π_t · s_o` below a threshold `λ` can be waived. A calibration set selects `λ` so that the
rate of violated waivers stays below a stated bound.

The score puts effort where the baseline agent fails. That is the response to the result that
grounding gives no gain when the base bug rate is 6%.

#### Theory

The model in `tools/formal/` proves the following. Each row is a design rule.

| Result | Rule |
|---|---|
| `observation_limit` | Settle must read an observation that CI does not read. |
| `separation_needs_observation` | A check that separates a contrast reads an observation that differs between the two sides. Separation is the mechanical proof that a check escapes the observation limit for that pair. |
| `falseClear_decomp`, `falseClearWith_decomp` | Each false clearance has one of three causes: a missed obligation, a surviving check, a violated waiver. |
| `falseHold_decomp` | Each false hold has one of two causes: an invented obligation, an unsound check. |
| `falseClear_count_bound` | The counts obey the same bound on each finite sample. The scorer checks it. |
| `true_contrast_hold`, `inverted_contrast_unsound` | A correct approval gives a true hold on the rejected side. A wrong approval makes the check unsound and inadequate at once. |
| `adequate_on_killed`, `survivor_refutes_adequacy` | A check is adequate on the counterfeits that it kills. One survivor disproves adequacy on its fault class. |
| `sound_both`, `unsound_both_left` | Several sound checks stay sound together. One unsound check spoils the set. |
| `refinement_step`, `refinement_progress` | A refinement step blocks its counterexample and clears nothing new. On a finite set of violators, the count of cleared ones falls with each step. |
| `answer_narrows`, `strict_not_symmetric` | An answer at an underdetermined input makes the design strictly more precise. |

Each hypothesis of these results is a rate that the benchmark estimates:

| Hypothesis | Rate | Experiment |
|---|---|---|
| Extraction is complete | Missed obligations | E1 |
| No obligation is invented | Invented obligations after curation | E1 |
| The contrast is true | Inverted approvals | E1 simulated, E5 human |
| A check is sound | False alarms on benign variants and conforming runs | E2 |
| A check is adequate on the fault class | Survivors among real violations | E2 |
| The fault class covers real violations | Real violations outside each operator | E0, E2 |
| No waived obligation is violated | Violated waivers | E2, E3 |

The model does not prove V3. The agent writes a different candidate in each arm, so no theorem
compares the arms. V3 is a measurement.

The refinement loop follows Angluin's query model. The approver answers membership queries. The
critic and the probes stand in for the equivalence query. A stand-in gives a probabilistic
guarantee only, and each round of search spends part of the error budget. So the number of
refinement rounds is bounded, and the confirmatory stage does not reuse data that a round saw.

#### Hypotheses and kill criteria

Each new mechanism has a hypothesis that data can refute, and a rule for what happens then.
The thresholds in this table and the 10% gate of DR-9 are draft values. The workshop fixes them
before E0.

| Id | Hypothesis | Refuted when | Then |
|---|---|---|---|
| H1 | An approver errs less on a contrast than on prose or on test code, in no more time. | The inverted-approval rate on contrasts is not lower in E5. | Keep contrasts for the checks. Present the cheapest form. |
| H2 | The held-out counterfeit kill rate of a check predicts its detection of real violations. | No positive relation in E2 across obligations. | Remove the power estimate from receipts. Keep counterfeits as a separation filter only. |
| H3 | At an equal budget K, risk-ranked questions resolve more outcome-relevant ambiguities than split-ranked or random questions. | No difference in E1. | Use the split ranking of TiCoder. |
| H4 | Decision requests from refinement are right at least 50% of the time and add detection after the first settle. | Precision below 30%, or no added detection in E3. | Refinement is off by default. |
| H5 | V2: at a false-hold rate of at most 5%, the ledger detects at least 50% of the violations that CI clears. | Detection interval lies below 50% in E2. | Return to extraction and check templates. No end-to-end run. |
| H6 | V3, with the margins of E4. | Any margin fails. | Report that V3 is not shown. |
| H7 | V1: answered contrasts lower the divergence of candidates, net of the divergence on clear designs. | No reduction in E1. | Drop the precision claim. |
| H8 | A check at an early checkpoint finds constructive and structural violations at a lower repair cost than the same check at the end. | No difference in repair rate or cost in E3. | Settle at the end only. |
| H9 | Checks that pass the camouflage counterfeits detect more real violations than checks that fail them. | No difference in E2. | Drop the camouflage operators. |

#### Corpus

Each item holds:

- a design artifact as a person hands it off: prose, a mockup in HTML, dependency and layer constraints
- a base repository with a visible CI suite
- a hidden intent record: gold obligations by type, with gold checks
- seeded variants: the same design with k obligations blurred or removed, so the ambiguities are known

Rules:

- Items are grouped in design families. Each split holds whole families.
- A person writes or audits each intent record. The system under test never writes one.
- Each gold check is audited mechanically before the corpus is frozen. It must pass each conforming reference and fail each mutated one. People who judge a specification as text miss errors that this audit finds.
- An obligation can state what a change must keep. Most tasks change existing code, and the design then asks for a difference and for a frame around it.
- The corpus has three splits: training, validation and a sealed holdout.
- The candidate bank holds graded baseline outputs, counterfeits and benign variants. It is frozen by version.

The corpus must contain the target failure. Each item has at least one visual or constructive
obligation that a functionally correct implementation can violate.

#### Experiments

| Id | Question | Method | Agent runs |
|---|---|---|---|
| E0 Headroom | How often does the baseline agent reach done with a violation, by type? | Baseline arm on the training split. Blinded grading. Builds fault model 1 and the candidate bank. | Baseline only |
| E1 Precision (V1) | Does decomposition find seeded ambiguities and narrow the design? | Recall and precision of flags on seeded variants. Missed and invented rates. Candidate divergence before and after answers, net of clear designs. Approver simulated from the gold record at error rates 0, 5% and 15%. | Candidate pools only |
| E2 Detection (V2) | Do ledger checks catch what CI cleared? | Replay checks on the candidate bank. Survival, false-hold and localization rates by type. Compare with a model critic at the same false-hold rate. Test H2. | None |
| E3 End to end, development | Does the full system change outcomes? | Paired arms on the validation split. | All arms |
| E4 Confirmation (V3) | The pre-registered claim. | Paired arms on the sealed holdout. One run. | All arms |
| E5 Approver study | What is the real approver error and time? | A small within-subject study: contrast, prose and test code. | None |

Arms of E3 and E4, on the same tasks and seeds:

| Arm | Content | It isolates |
|---|---|---|
| A0 | Agent and CI | The baseline |
| A0c | Agent, CI and a generic self-review with the token budget that A3 used | The effect of more tokens alone |
| A1 | Agent, CI and the packet of obligations and contrasts. No settle. | The effect of a better prompt |
| A2 | A1 and one settle. A hold counts as not done. | The effect of the verdict |
| A3 | A2, the fix loop and refinement | The full system |

Endpoints, over all runs that started:

- **Unfaithful at done:** the run reached done and a blinded grader found a violated gold obligation.
- **Faithful yield:** the run reached done with no violated gold obligation.
- **Cost:** tokens, wall time, approver decisions and approver minutes.

Margins of the confirmatory stage: A3 lowers unfaithful-at-done by at least 5 points against
A0 and against A0c. Faithful yield is not lower by more than 5 points. The median added wall
time is at most 5 minutes. These are the draft margins of the PR 2340 report. They are fixed
before E4 and can change before then.

#### Statistics

- **Sample size.** A fall from 30% to 15% needs about 120 independent runs for each arm at
  two-sided 5% and 80% power, and about 95 one-sided. Runs of one task are not independent. With
  m seeds for each task and intraclass correlation ρ, multiply by 1 + (m − 1)ρ. E0 measures the
  base rate and ρ, and the size of E4 is set from them.
- **Analysis.** Paired difference by task and seed, with a bootstrap that resamples tasks.
- **Labels.** Automated graders label each run. People label a random 15%, blind to the arm.
  Prediction-powered inference combines the two, so the intervals stay valid when the automated
  grader errs.
- **Guarantee.** Learn then Test selects the waiver threshold and the visual tolerance on a
  calibration set. The receipt can then state that the false-clearance rate is at most α with
  probability 1 − δ. Zero false clearances in 59 calibration rows supports 5% at 95%. In 29 rows
  it supports 10%. The statement holds for tasks that resemble the calibration set, and the
  receipt says so.
- **Loops.** A loop compares variants many times and stops when it likes. Paired anytime-valid
  tests keep the error rate under that use. Fixed-sample tests do not.
- **Invariants.** Each scoring run checks the count bounds of the model. A violation voids the run.

#### Loop protocol

Three tiers, cheapest first. A variant earns a run at a tier by a win at the tier below.

| Tier | Data | Time | Objective | Constraint |
|---|---|---|---|---|
| L1 Extraction | E1 data, no agent runs | Minutes | Recall of gold obligations and of seeded ambiguities | Invented rate after curation at most 5%. At most K questions for each design. |
| L2 Replay | E2 candidate bank | Minutes | Detection of real violations | False-hold rate at most 5%. Localization reported. |
| L3 End to end | E3 arms on a task subset, then the full validation split | Hours | Unfaithful at done | Yield and cost margins. |

One iteration:

1. Read the loss attribution. It splits false clearances into missed, unbound, waived, survived
   and unrepaired, and false holds into invented, unsound and inverted approval.
2. Pick the largest term. Write a hypothesis and the predicted change of one metric.
3. Change one item of the mutable surface.
4. Score at the lowest tier that can show the effect.
5. Keep the change only when the objective improves, each constraint holds, and the anytime-valid test passes.
6. Append the hypothesis, the diff, the numbers and the decision to the loop ledger. Rejected ideas stay in it.

| Surface | Content | Who can change it |
|---|---|---|
| Mutable | Decompose content and extraction prompts. Question ranking weights. Check templates by type. Counterfeit operators. Tolerance and threshold grids. Hold message format. Critic prompt of refinement. | A loop |
| Frozen | Corpus and splits. Intent records. Graders. Scorer. Margins. The Lean model. The authority rule. The candidate bank version. | A person. A change starts a new comparison series. |

Guards against overfitting and gaming:

- The loop sees rows of the training split and only aggregate numbers of the validation split.
- The holdout is sealed. A person starts each holdout run. The budget is 3 runs, and each is logged.
- After a holdout run, new families replace the used ones, and the used ones move to training.
- Detection is scored on real violations from baseline runs. Counterfeits never score a claim.
- Each iteration runs as a Remit workflow whose capsule has scope obligations on the frozen
  paths. The loop is checked by the tool that it improves.
- After each 5 accepted changes, a proxy audit compares the gain at L2 with the gain at L3. A
  loop that improves L2 and not L3 is optimizing the wrong thing, and it stops.
- A person reviews the loop ledger after each 10 iterations and before each tier change.

Stop rules: the loop ends when E4 can start, when 10 iterations at a tier accept nothing, or
when a kill criterion of the hypothesis table fires.

#### Threats to validity

- **Built corpus.** No real handoff is measured. The claim covers designs that resemble the corpus.
- **Simulated approver.** A gold-record approver is an upper bound. E1 reports three error rates, and E5 measures the real one on a small group.
- **Circular gold.** A model that helps write an intent record can share blind spots with the extractor. People write or audit each record, and the human-labelled subset corrects the graders.
- **Visual checks.** No published validation exists. Visual results are reported apart from the other types.
- **Fault model drift.** A new agent model fails in new ways. Receipts name the version gap, and E0 is repeated for a new model.
- **Scale.** Most prior results are on single functions. The corpus uses repository tasks, and prior effect sizes are not assumed to transfer.

#### Order of work

The algorithm is validated before it is built into Remit. A prototype in
`tools/evals/design-fidelity/` runs each step as a script, with its data and tests in
`tests/evals/design-fidelity/`. It ships to no user. The name differs from the pilot of PR 2340,
which owns `design-intent/`, so the two do not collide.

| Phase | What is built | What it proves | Change in `src/` |
|---|---|---|---|
| 1 | The corpus, the graders, the scorer with its invariants, the baseline arm | E0: the headroom and the fault model | None |
| 2 | Prototype extraction, contrasts and questions as prompts and scripts | E1, with loops at tier L1 | None |
| 3 | Prototype check runner and a settle stand-in | E2, with loops at tier L2 | None |
| 4 | Prototype arms A1, A2 and A3 on the stand-in | E3, with loops at tier L3 | None |
| 5 | The frozen algorithm in decompose, prepare and settle | Conformance with the prototype | Yes |
| 6 | Nothing new | E4 on the product | None |

The settle stand-in is small because settle is model-free. It runs the pinned checks, gives one
verdict for each obligation and applies the policy. The Lean model is its specification.

Phase 5 starts only when H5 holds and E3 shows a gain. The product must then give the same
verdict as the stand-in on each row of the frozen candidate bank. Settle is deterministic, so
the comparison is exact. A difference is a defect in one of the two.

E4 runs on the product, not on the prototype. A result from the prototype supports the
algorithm. Only a result from the product supports a claim about Remit.

The prototype cannot measure three things: the real cost of prepare inside a workflow, how an
agent uses the real packet format, and the enforcement of the authority rule by the digest.
Phase 5 and E4 cover them.

#### Autonomous execution

Decision of 2026-11-30: phases 1 to 4 run with no manual step, each stage as a workflow. The
deliverable is an optimized algorithm with its measurements, ready to build into Remit. Phase 5
and phase 6 are out of scope of this run. These rules replace each human gate.

| Human gate in this record | Replacement | What the result then cannot claim |
|---|---|---|
| A person writes or audits each intent record | The mechanical gold audit, then two independent auditor agents who see only the design artifact and the obligations, never the checks or an implementation. A gold obligation that an auditor cannot support from the artifact is removed. | That a person agrees with the gold records. |
| Human labels on a random 15% of runs | A second grader: an independent agent, blind to the arm, on a random 15%. Disagreement with the automated grader is reported. | Validity against human judgement. |
| A person starts each holdout run | The holdout families are written after the algorithm is frozen, by agents that never see its prompts or its results. It runs once. | Nothing is lost. This is stricter than a sealed set. |
| A person reviews the loop ledger | A reviewer agent with a fresh context audits the ledger at each tier change, with the proxy audit. | Human review of the loop. |
| E5, the approver study | Not run. The approver is simulated at error rates 0, 5% and 15%. | H1, and any claim about real approver error or time. |

How an agent run is made:

- A subject agent of a workflow does each run. The headless command line client has no valid
  login on this machine, and a login is a manual step.
- The harness copies the base tree and the design artifact to a directory outside the
  repository. The subject agent gets the brief, that directory and the CI command. Its prompt
  does not name the benchmark, the obligations or the arm.
- After each batch, a scan of the transcripts looks for a read of the corpus, the bank or this
  record. A run with such a read is void and is run again.
- Tokens and wall time of a run come from its transcript.
- The subject agent carries the project instructions of this repository in each arm. The arms
  stay comparable. The absolute rates can differ from those of an agent in a clean project.

Sizes are set after E0, from the measured base rate, the correlation inside a task and the
cost of one run. The report states the smallest effect that each experiment can detect.

The stages are saved workflows in `.claude/workflows/`. Run them in order. Read the result of
one before the next starts, and change the arguments or the script where the result asks for it.

| Order | Workflow | Does | Gate before the next |
|---|---|---|---|
| 1 | `design-fidelity-1-foundation` | Data contract, scorer with proof invariants, settle stand-in, two corpus families, arm runner, gold audit, review | Guards pass and the gold audit passes |
| 2 | `design-fidelity-2-corpus` | Six more families, mechanical audit, two blind auditors for each family, split manifest | Each family in a split is audited |
| 3 | `design-fidelity-3-baseline` | E0: baseline runs, leak scan, grading, fault model 1, headroom | Unfaithful at done is at least 10% |
| 4 | `design-fidelity-4-prototype` | Algorithm version 0, counterfeits, capsules, E1 and E2, loss attribution | H5 holds, or the loss attribution names what to fix |
| 5 | `design-fidelity-5-optimize` | Loop at tiers L1 and L2, with the ledger and its audit | The audit says to run end to end |
| 6 | `design-fidelity-6-end-to-end` | E3: five arms on validation, proxy audit | A gain on validation. Return to 5 otherwise |
| 7 | `design-fidelity-7-confirm` | Freeze, preregistration, holdout families, E4 once, `RESULTS.md` and `ALGORITHM.md` | None. This is the deliverable |

`design-fidelity-capsules` is a helper that 4, 5 and 7 call. Reports go to
`reports/design-fidelity/`. The first run of workflow 1 was stopped during its first stage and
left no files.

#### Open decisions for the workshop

In autonomous mode the draft answer of each decision below stands, and the results report its effect where an ablation measures it.

1. Does the implementing agent see the checks, or only the obligations and contrasts? The draft hides the checks and tests visibility as an ablation.
2. Do live capsules build implementation counterfeits, or does only the benchmark build them?
3. The approver budget K. The draft uses 8 for each design.
4. Who writes the intent records.
5. The first visual scope. The draft takes HTML mockups only.
6. Confirmation that prepare-time and benchmark-time counterfeits do not reopen the decision of 2026-11-25.
7. The form of the early checkpoint. The harness makes zero Remit calls during execution. The draft keeps that rule and settles an early scaffold task of the plan.

### Integration Points

- `content/design/skills/decompose/` gains typed obligations, contrasts and the question step.
- `src/workflow/design-record/schema.ts`: the free-text `acceptance` of a task gains a typed obligation list with contrasts.
- `src/contract/capsule/`: the capsule carries the ledger, the contrasts, the checks, the calibration numbers and the waivers under one digest.
- Prepare verifies separation and runs calibration. Each is a mechanical step.
- `src/verbs/settle/` and `src/workflow/verification-policy.ts`: one verdict for each obligation, the waiver policy, and the decision-request path for findings outside the digest.
- `tests/evals/design-intent/` and `tools/evals/design-intent/` from PR 2340 hold the corpus, the candidate bank, the scorer and the loop ledger.
- `tools/formal/` holds the model. The scorer invariants cite its theorems by name.
- `.remit/knowledge/semantic-plane.context.yaml` records each decision when a leg lands.

### Exploration

Research note: `research_notes/design-intent-prior-art.md`, correlationId `design-intent-contrast-2026-11`.

Three approaches were compared.

- **Tune the present ladder and critic.** Lowest cost. It cannot work: settle reads the
  observation that CI reads, and `observation_limit` rules out a gain. The pilot agrees.
- **A rule ledger with one test for each rule, approved as prose.** This ports spec grounding
  and TiCoder. It has direct evidence for behavioural rules on small tasks. It has no answer for
  visual and constructive obligations, no measure of check power, and no control of approver error.
- **Contrast-calibrated settlement.** It keeps the rule ledger and adds contrasts, counterfeits,
  the risk score and refinement. It costs more at prepare. Each addition has a hypothesis and a
  kill criterion, so the design falls back to the second approach where the data does not support it.

### Alternatives considered

- **A model judge that holds tasks.** Excluded. A model critic rejected correct code in about half of cases in one study, and Remit is model-free.
- **Source mutation score as the adequacy measure.** Excluded. It did not favour grounded tests in the spec grounding study, and the settle-time probe is retired.
- **Estimating missed obligations from the overlap of two extractors.** Excluded. Capture-recapture is unreliable with few inspectors. Seeded obligations replace it.
- **Pixel comparison for visual fidelity.** Excluded as the holding check. Content changes break it. It stays as supporting evidence.
- **Majority vote over the candidate pool to answer a question.** Excluded. The pool can agree on the wrong reading. The pool finds questions and a person answers them.
- **One end-to-end experiment with no stages.** Excluded. Without the baseline rate, the experiment can be run with no headroom and prove nothing.

## Decomposition

Not written. Plan adds the task block after the workshop settles the open decisions.
