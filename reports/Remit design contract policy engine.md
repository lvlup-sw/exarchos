# Freeze clauses, judge facts, label every proof

Status: research synthesis, 2026-12-01. Issue #2349 holds the final design. It merges this report with `contrast-calibrated-settlement.md`.

Remit should define the design contract as a frozen set of content-addressed clauses, and make the settle verdict a pure function of one receipt row per clause. A clause is one of two things: a text rule (a Strategos `CheckNode` on the diff) or an evidence rule (a Strategos `ActionGuaranteeV1` whose predicate compares facts that Remit observed itself). Prepare writes one row per clause with the outcome `unresolved`. Only an evaluator result overwrites it. Each row carries a Strategos `GateClass` as its proof class, so a reader sees which requirements a deterministic rule proved, which a gate proved, and which only an LLM judged. The design needs no theorem prover. The predicate algebra is property-against-constant comparison under three-valued logic, so "can this rule fail", "does the empty change pass" and "is revision B weaker than A" reduce to finite enumeration and set operations. Workstream P as written assumes twenty things the code does not have, and three of them need a Strategos release first: a file arm on `ActionResourceV1`, a guarantee mode on `Enforcement`, and normative evaluation semantics for `ActionPredicateV1`. The strongest evidence for this shape is Microsoft's neuro-formal-verification result: the same model and the same verifier "proved" 98% of known-buggy programs without a freeze and mechanical gates, and reached 92% precision with them ([arXiv:2608.21516](https://arxiv.org/abs/2608.21516)). The design does not prove that the code is correct or that the contract says enough. It proves that a named, frozen clause was evaluated against observed facts, and it states how.

## Workstream P assumes twenty things the code does not have

The engine today is a diff-only pattern matcher that runs inside the critic stage. The table lists each place where the epic text assumes more, with the decision this report takes. All code facts are from `remit_current_state.md` at commit `a26d13358`.

| # | P assumes | Code today | Decision |
|---|---|---|---|
| 1 | An evidence rule is an `ActionGuaranteeV1` | The pinned rule union has only `check` and `audit` (`src/contract/capsule/invariant-policy.ts:23-24`). Strategos `Enforcement` also has only those two modes (`SC/dist/Enforcement.d.ts:2-8`), so a catalog entry or a shipped default has no wire form for an evidence rule | Propose a third `Enforcement` mode upstream. Add the matching pinned arm |
| 2 | An `ActionPredicateV1` evaluator exists | Strategos ships none (`SC/README.md:150`). Remit has none. Strategos defines no semantics for an absent property | Remit writes one. Strategos owns the semantics and test vectors |
| 3 | Predicates can state list, count and path rules | `ActionPredicateV1` has no list, count, glob or "for all" form (`SC/dist/ActionPredicateV1.d.ts:11`) | Put the aggregate in the fact. Keep the predicate a scalar comparison. Add no predicate kind |
| 4 | Settle publishes one typed subject | Facts sit in separate ad hoc types. No per-task changed-file list exists | Build one closed fact table |
| 5 | `DiffClassification` is a fact | A bare enum. No classifier, no use in `src` | Drop it from P |
| 6 | `TestEvidence` is a fact | A local duplicate type on `task.completed` (`src/events/schemas.ts:669-673`). The `tests` field is agent-claimed | Import the type for gate evidence. Predicates read gate facts only |
| 7 | A closed `custom` evaluator table | No table exists | The table is empty. Prepare refuses `custom` |
| 8 | A plan task is an `ActionContractV1` | `DesignTaskSchema` has no `subject`, `requires`, `ensures`, `touches` or `idempotent` (`src/workflow/design-record/schema.ts:21-36`). `acceptance` is prose that nothing checks | Adopt the type after the upstream file arm lands |
| 9 | `touches` is file scope | `ActionResourceV1` has four arms: `property`, `link`, `event`, `external`. None is a path (`SC/dist/ActionResourceV1.d.ts:2-14`) | Propose a `path` arm upstream. Use no naming convention in its place |
| 10 | A change outside `touches` is a scope escape | The only file check is batch-wide, over the union of all task files, and runs only with a scoped policy at the critic stage (`src/verbs/settle/evaluate-policy.ts:55-59`) | Compute it per task from the existing verification coordinate |
| 11 | A requirement names the rule that proves it | A requirement links only to tasks through `implements`. Settle never compares claimed `implements` with the plan | Add a binding list with an exact quote |
| 12 | Each receipt row carries a proof class | The receipt has no per-rule rows. Results live in the bundle, are a subset of the pinned rules, and carry no class (`src/verbs/settle/types.ts:177-239`) | Add a `rows` section to the receipt |
| 13 | Gate classes match Strategos `GateClass` | Remit uses `static-analysis`, `integration-suite`, `security-scan`, `review-verdict`, `contract-drift`, `mock-boundary`, `invariant-conformance`. Strategos uses `typecheck`, `lint`, `scoped_test`, `full_suite`, `mutation_adequacy`, `merge_gate`, `llm_judge`, `rules` | The receipt uses the Strategos enum only. Remit names become gate ids |
| 14 | The default policy has rules | All five shipped entries are `mode: audit` and are skipped at bind time (`src/verbs/prepare/bind-policy.ts:95`). The dev catalog writes concept labels in `applies-to`, and bind tests them as path globs, so its check entries drop | Ship four defaults. Report every dropped rule at prepare |
| 15 | Policy runs at settle | It runs only when a critic claim for the observed tip is present (`src/verbs/settle/handler.ts:1657-1669`). No critic claim means no evidence at all | Evaluate at task verification and at the integration tip |
| 16 | Four outcomes, one row per rule | Three outcomes. No `not_applicable`. A skipped rule writes no row (`src/verbs/settle/evaluate-policy.ts:71-72`) | Create rows at prepare. Add the fourth value |
| 17 | The revision diff refuses a weakened policy | One digest covers the whole policy, profile, definition, design and config (`src/verbs/prepare/handler.ts:1125-1128`). Nothing compares strength | Diff clause sets |
| 18 | Reliability is measured later | `gate_reliability` is retired. The kill probe left the policy table on 2026-11-25. Nothing flags a vacuous check | Measure what Remit can observe. Leave the rest empty and say so |
| 19 | "A changed public surface" is observable | No definition of public surface exists | The default reads first-party source and test globs from the pinned profile |
| 20 | Three `CheckNode` leaf kinds | `structural` and `heuristic` share one regex code path with `grep` (`src/architecture/check-evaluator.ts:100-121`) | Remit evaluates `grep` only and refuses the other two |

Two smaller facts also constrain the build. The pinned policy holds at most 64 rules and 64 KiB (`src/verbs/prepare/bind-policy.ts:133-135`), and per-task clauses exceed that on an ordinary plan. The name "action contract" is already taken by `src/registry/action-contract.ts`, an unrelated module.

## The checker must decide, and the contract is the weak link

Three findings from the research fix the shape of the design before any detail.

**The gates carry the value, not the prover.** NFV's rule is "Agents translate; formal verifiers reason" ([RiSE blog](https://risemsr.github.io/blog/2026-11-18-neuro-formal-code-review/)). Its verdict is "a pure function of the verifier's exit status", and the default prediction is `abstain` ([nfv/run.py](https://github.com/microsoft/neuro-formal-verification/blob/dev/nfv/run.py#L12-L19)). The code states why prompts are not enough: "Prompt instructions cannot prevent that — they are unenforceable. These are static checks on the artifact, and a violation yields ABSTAIN, never Verified" ([integrity.py](https://github.com/microsoft/neuro-formal-verification/blob/dev/nfv/agent/integrity.py#L8-L11)). Across four models, precision stayed between 91% and 96% while coverage moved from 58% to 90% ([discussion #76](https://github.com/microsoft/neuro-formal-verification/discussions/76)). The freeze, the provenance rules, the mechanical goal and the abstain default set precision. None of them needs a prover. An LLM judge on the same benchmark reached 72% precision, rejected 56 of 103 correct programs, and used its `UNKNOWN` option zero times in 206 cases ([judge.jsonl](https://github.com/microsoft/neuro-formal-verification/blob/dev/paper/results/judge.jsonl)). Abstention must be forced by the harness.

**A passing check says nothing about a weak contract.** The intent-formalization program judges a specification by what it rejects: `true` satisfies every implementation ([arXiv 2310.01831](https://arxiv.org/abs/2310.01831)). Its 2026 audit of agent-written, fully verified F* code found **5 of 48 specifications too weak to pin the output** ([eval-autoclrs-specs](https://github.com/microsoft/intent-formalization/tree/main/eval-autoclrs-specs)). Other 2026 audits agree: 22.7% of verified JML specifications had no postcondition ([arXiv 2604.00280](https://arxiv.org/html/2604.00280)), and one pipeline reached 99.1% verifier acceptance with 1.9% of certificates bound to a specification predicate ([arXiv 2611.05590](https://arxiv.org/abs/2611.05590v1)). Lahiri's position paper says spec-driven tools leave specifications "informal and uncheckable" ([arXiv 2603.17150](https://arxiv.org/abs/2603.17150)). No surveyed tool freezes the requirement-to-check binding before work and refuses a verdict when a requirement has no check. That is the open position for Remit.

**Small closed languages make analysis mechanical.** Cedar gave up loops and rich string matching so that "is policy set B more permissive than A" has a decidable answer with a concrete counterexample, in four statuses: equivalent, more permissive, less permissive, incomparable ([Cedar, OOPSLA 2024](https://dl.acm.org/doi/full/10.1145/3649835); [Cedar Analysis](https://aws.amazon.com/blogs/opensource/introducing-cedar-analysis-open-source-tools-for-verifying-authorization-policies/)). 3DGen names the same enabler: limit outputs "to a class for which automated, symbolic analysis is tractable" ([arXiv 2404.10362](https://arxiv.org/abs/2404.10362)). `ActionPredicateV1` without `custom` is smaller than Cedar. Its missing list and count forms are an asset: they keep every question about a clause finite.

## The design: one contract, two rule families, one row per clause

### Two rule families share one row shape

A **text rule** is a `CheckNode` over the unified diff. It stays as it is, with one cut: Remit evaluates `grep` leaves only. `structural` and `heuristic` are the same regex under names that claim more, so prepare refuses them. An **evidence rule** is an `ActionGuaranteeV1`. Remit accepts a profile of `ActionPredicateV1`: `true`, `false`, `property-comparison`, `all`, `any`, `not`. Prepare refuses `link-exists`, `relation-holds` and `custom`. The `custom` table is closed and empty, which matches the Strategos rule that an unknown discriminator is invalid (`SC/README.md:385-386`). A judged rule (today's `audit` mode) is a third row source, not a third family: it has a rubric and no evaluator.

The pinned rule gains one arm, `{ mode: 'guarantee', guarantee }`, stored as canonical JSON like the check tree. The policy tag `invariant-diff-v1` becomes `design-contract-v1` and pins the digest of the fact table. The 64-rule cap applies to catalog rules. Task clauses live in the pinned task contract. Prior art: Cedar's closed operator set and Progent's typed conditions over tool arguments with deterministic enforcement ([arXiv 2504.11703](https://arxiv.org/html/2504.11703v2)). No prover.

### Facts are a closed table of what Remit observed

Settle publishes facts as scalar properties on two subjects, `remit/task` and `remit/batch`. This is the `ActionSubjectV1` slot used as intended: the subject selects the fact schema. Every fact is produced by Remit from Git or from a gate run. **No agent-claimed field is a fact.** A claimed `files`, `tests` or `implements` value never enters a predicate. This follows NFV's origin labels, where a producer cannot upgrade `inferred` to certified ([model.py](https://github.com/microsoft/neuro-formal-verification/blob/dev/workflow/src/nfv_workflow/model.py#L186-L187)), and the audit finding that an agent's report of what it changed "is a claim rather than evidence" ([arXiv 2611.05094](https://arxiv.org/abs/2611.05094)).

| Fact (task subject) | Kind | Source that exists today |
|---|---|---|
| `scope.changed` | integer | `git diff --name-status` over the task coordinate `diffBaseCommit..observedHeadCommit` |
| `scope.escaped` | integer | Changed paths that match no `touches` glob |
| `diff.sourceChanged` | integer | Changed first-party paths outside the profile test globs |
| `diff.testChanged` | integer | Added or modified paths inside the profile test globs |
| `diff.testDeleted` | integer | Deleted paths inside the profile test globs |
| `gate.<id>.verdict` | enum `pass`, `fail`, `indeterminate` | Gate carrier verdict (`src/verbs/gates/gate-utils.ts:268`) |
| `gate.<id>.complete` | boolean | Gate carrier completeness |
| `base.held`, `dep.settled` | boolean | Worktree observation and `blockedBy` standing. These are the only facts a `requires` clause reads |

The batch subject carries `tasks.count`, `tasks.allComplete`, `suite.verdict` and `scope.escaped` at the integration tip. The stage done rule of workstream E is `all[tasks.count >= 1, tasks.allComplete == true]` on this subject, in the kernel slot `completion: ActionGuaranteeV1`, judged by the same evaluator.

List and count rules need no new predicate kind because the producer does the aggregation. "No file outside scope changed" is `scope.escaped == 0`. The cost is that the fact producers are trusted code. The fact table digest is therefore part of the approved contract. A nullable fact separates two cases: `null` means the producer ran and found nothing, and an absent fact means the producer did not run. SLSA's verification summary draws the same line between an empty object and an unset one ([SLSA VSA](https://slsa.dev/spec/v1.2/verification_summary)). `DiffClassification` is out: `refactor` against `feature` is not decidable from paths, and an LLM classifier would make a model the arbiter of which rules apply. No prover.

### Four outcomes, and Kleene logic for all, any, not

A predicate leaf evaluates to `true`, `false` or `indeterminate`. A comparison on an absent fact is `indeterminate`, never `false`. Cedar gives the reason: under nil semantics, `!(principal.jobRole == "external_contractor")` grants access to anyone with no `jobRole` ([Cedarland](https://cedarland.blog/design/why-ignore-errors/content.html)). OPA shows the failure when this is wrong: a typo makes a lookup `undefined`, the deny set stays empty, and the policy "defaults to allow" ([conftest #1164](https://github.com/open-policy-agent/conftest/issues/1164)).

The connectives use strong Kleene logic, which is what the edge-condition evaluator already implements and what CEL specifies for `&&` and `||` ([CEL langdef](https://github.com/cel-expr/cel-spec/blob/master/doc/langdef.md)). `all` is `false` when any child is `false`, else `indeterminate` when any child is `indeterminate`, else `true`. `any` is the dual. `not` swaps `true` and `false` and keeps `indeterminate`. The text family follows the same table: a leaf that exceeds its match budget is `indeterminate`, not a thrown error.

`not_applicable` never appears inside a tree. It is a rule-level value, as in XACML, where a target that does not match gives `NotApplicable` and an evaluation error gives `Indeterminate` ([XACML 3.0](https://docs.oasis-open.org/xacml/3.0/xacml-3.0-core-spec-os-en.html)). A catalog rule whose paths intersect no changed path is `not_applicable`. A task clause always applies. The row outcome is then `passed` for `true`, `failed` for `false`, and `unresolved` for `indeterminate`, with a reason from a closed list: `fact-absent`, `budget-exceeded`, `gate-degraded`, `gate-skipped`, `profile-unresolved`, `no-critic-claim`, `awaiting-attestation`.

The verdict combines rows with a deny-biased rule. Any blocking `failed` row refuses. Else any blocking `unresolved` row holds. Else the batch settles. `not_applicable` rows leave the denominator and never count as passed, which is the XCCDF scoring rule ([NIST IR 7275](https://csrc.nist.gov/pubs/ir/7275/r4/upd1/final)). Kyverno, SARIF and XCCDF all keep "could not decide" and "did not apply" as distinct non-passing values ([Kyverno reports](https://kyverno.io/docs/guides/reports/); [SARIF 2.1.0](https://docs.oasis-open.org/sarif/sarif/v2.1.0/os/sarif-v2.1.0-os.html)). Cedar skips an erroring policy for availability. Remit has no availability pressure, so unresolved holds. No prover.

### Prepare shows that each clause can fail

Vacuity has four checks at prepare. All are deterministic.

**Constant predicates.** A `property-comparison` compares one property with one literal. So each property in a clause has a finite set of regions: each literal, its neighbours, each named enum member plus one other, both booleans, `null` and absent. Prepare enumerates the cross product, capped at 4,096 documents, and refuses a clause over the cap. The result is exact for this algebra: the clause is refused when no document passes or no document fails. This replaces Cedar's singleton types, which "warn when a policy will evaluate to false (or true) in every environment" ([Cedar, OOPSLA 2024](https://dl.acm.org/doi/full/10.1145/3649835)), and NFV's syntactic tautology patterns. The enumeration also yields one passing and one failing fact document per clause. Those two documents are the witness pair that the operator sees. The same pass refuses a task whose `ensures` set no document satisfies, and a `requires` that no document satisfies. The second is the "`requires false`" form of vacuity. This extends the existing contradiction check (`src/verbs/prepare/bind-policy.ts:122-132`).

**The empty change.** Prepare evaluates each requirement's bound rows on the empty-diff document: every count is zero and every gate fact is absent. When the Kleene `all` of those rows is `true`, a no-op satisfies the requirement, and prepare refuses the plan. This is NFV's vacuity gate in its weak form, "is the conjunct provable with no program at all" ([tautology.py](https://github.com/microsoft/neuro-formal-verification/blob/dev/nfv/agent/tautology.py#L14-L30)), and it catches the weak-spec pattern MutDafny found again and again, where the postcondition never requires the result to contain anything ([arXiv 2511.15403](https://arxiv.org/html/2511.15403v2)). A prohibition such as `scope.escaped == 0` passes on the empty change by design, so the check is per requirement, not per clause. ArchUnit's issue history shows why: failing every empty match breaks legitimate prohibition rules ([ArchUnit #806](https://github.com/TNG/ArchUnit/issues/806)).

**Text rule examples.** A blocking text rule carries one violating and one conforming diff example. Prepare runs the rule on both and refuses the rule when the outcomes are wrong or an example is missing. An advisory rule without examples binds with `canFail: unproven`. Semgrep (`ruleid:` and `ok:`), ast-grep (`valid` and `invalid`) and OPA all pair fixtures with a runner that fails when no case ran ([ast-grep](https://ast-grep.github.io/guide/test-rule); [OPA testing](https://www.openpolicyagent.org/docs/policy-testing)).

**Dropped rules.** A catalog rule whose paths miss the batch envelope is listed in the approval view as not bound. Today it vanishes.

The denominator stays on the row at settle: sections read for a text rule, facts read with their values for an evidence rule. ArchUnit fails a rule that checked zero classes because, after a rename, it "does not check any classes at all anymore" ([ArchUnit guide](https://www.archunit.org/userguide/html/000_Index.html)). None of these four checks needs a prover. The strong form, a proof that a clause constrains every program, does need one, and Remit does not claim it.

### Each requirement binds to rows by an exact quote

Each plan requirement gains `verifiedBy`, a list of references: a task guarantee (by task id and `expression`, unique in the task), a text rule (by rule id), a gate (by task id and gate id), or `inspection`. Each reference carries a `quote`. Prepare checks that the quote is an exact, whitespace-normalised substring of the requirement body, which the plan already addresses by span (`src/workflow/design-record/schema.ts:85-90`). NFV validates every property this way and rejects one that "lacks an exact PR/commit evidence quote" ([model.py](https://github.com/microsoft/neuro-formal-verification/blob/dev/workflow/src/nfv_workflow/model.py#L79-L107)). A quote check is a substring test. It turns an LLM-authored binding into grounded data.

A requirement with no reference fails `validateDesignRecord` with a new code beside `UNIMPLEMENTED_REQUIREMENT`. `inspection` is the explicit way to say that no deterministic rule exists. It produces an `llm_judge` row, and the receipt lists the requirement under "judged only". Kiro states the same limit for its own property tests: "Not every requirement maps cleanly to a property" ([Kiro docs](https://kiro.dev/docs/specs/correctness/)). ISO 26262 rates inspection as a legitimate method when it is declared.

The verification method is derived, not authored. NASA's four methods are test, analysis, inspection and demonstration ([NASA SEH 5.3](https://www.nasa.gov/reference/5-3-product-verification/)). `rules`, `typecheck` and `lint` are analysis. `scoped_test` and `full_suite` are test. `llm_judge` is inspection. A requirement's outcome is the Kleene `all` of its bound rows. The receipt cannot report it from a subset. NFV forbids property splitting for the same reason: an agent proves the easy conjunct and drops the hard one ([intent_prompt.txt](https://github.com/microsoft/neuro-formal-verification/blob/dev/workflow/src/nfv_workflow/intent_prompt.txt#L35-L41)). The backward half of DO-178C trace, "no source code implements an undocumented function" ([DO-178C trace](https://axisdesigntools.com/blog/do-178c-requirements-traceability/)), is the scope rule below. No prover.

### A task contract is touches, ensures and requires

A plan task carries one `ActionContractV1`. `subject` is `remit/task`. `name` is the task id. `touches` replaces `files` and `testFiles`. `ensures` replaces the prose `acceptance` list. `requires` is new. The source and test split comes from the pinned profile's test globs, so the task does not restate it.

**`touches` is the frame.** It is a list of path globs and it has no default: a task with no `touches` is refused, as today's `files` requires one entry. Dafny makes the same choice ("If no `modifies` clause is given the effective modifies set is empty") and JML shows the cost of the other one, where an `\everything` default makes reasoning nearly impossible ([Dafny reference](https://github.com/dafny-lang/dafny/blob/master/docs/DafnyRef/Specifications.md); [OpenJML](https://www.openjml.org/tutorial/FrameConditions)). The semantics are net effect on the final diff. Spec# declined run-time frame checks because heap comparison is expensive. At file granularity the diff makes it one Git command. The shipped default `scope.escaped == 0` is blocking, runs per task at task verification, and does not depend on a critic stage. The measured case for it is strong. Removing the stated scope raised out-of-scope actions in Claude Code from **0.0% to 17.1%** ([arXiv 2605.18583](https://arxiv.org/abs/2605.18583)). Model-run permission checkers approved **54% to 93%** of out-of-scope actions ([arXiv 2611.39420](https://arxiv.org/html/2611.39420)). An orchestrator that judged its own file check saw undeclared changes in 11 of 247 checks and stopped in four ([arXiv 2611.05094](https://arxiv.org/abs/2611.05094)).

**`ensures` is what the task must make true.** Each guarantee is blocking. Its top-level `all` is flattened into separate clauses at pin time. A 72-person experiment found that explicit invariants and negative requirements cut hidden-test failures by 47.2%, against 8.7% for template structure alone ([arXiv 2611.20195](https://arxiv.org/pdf/2611.20195)). The value is in the clause, not the format.

**`requires` is what the task assumes.** A `requires` predicate reads only `base.*` and `dep.*` facts, which exist before the task's diff. Prepare refuses one that reads a post-state fact. NFV fixes preconditions before the goal is visible because a later precondition "silently shrinks the input domain, which is exactly how an incorrect program is made to 'verify'" ([integrity.py](https://github.com/microsoft/neuro-formal-verification/blob/dev/nfv/agent/integrity.py#L13-L20)). A false `hard` requirement holds the task for a decision and leaves its `ensures` rows `unresolved`. A false `soft` requirement writes an advisory row. Every `requires` is listed on the receipt as an assumption. No prover.

### Weakening is a set operation on clause digests

Each clause has an identity: the SHA-256 of its canonical JSON, from the existing `contentDigest`. A capsule pins sets: `ensures`, `requires`, text rules, `touches` globs, bindings, and the effect of each rule. The revision diff of #2341 compares two capsules of one stream by set difference.

| Change | Class |
|---|---|
| `ensures` clause or text rule removed. Hard `requires` added. `touches` glob added. Effect moved from blocking to advisory. Binding removed, or moved to `inspection`. Rule paths narrowed. Example removed | Weaker |
| `ensures` clause or text rule added. `requires` removed. `touches` glob removed. Advisory moved to blocking. Binding added | Stronger |
| Fact table digest or evaluator tag changed | Incomparable |
| No set differs | Equivalent |

An in-place edit of a clause changes its digest. It appears as one removal and one addition, so it is weaker by default. Three contract languages take this route because, as the Eiffel documentation says, "it is impossible to check simply that an assertion is weaker or stronger than another". Eiffel allows only `require else` and `ensure then`. Spec# allows no precondition change and states that "enlarging the frame would be unsound" ([Eiffel](https://www.eiffel.org/doc/eiffel/ET-_Inheritance); [Spec#](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/TheSpecSharpProgrammingSystem28CASSIS200429.pdf)). Flattening the top-level `all` is Remit's `ensure then`: a new conjunct is a pure addition. Assume-guarantee theory gives the direction of each row: a refinement accepts at least the old environments and at most the old implementations, and an added assumption weakens the effective guarantee even when its text is unchanged ([Benveniste et al.](https://people.rennes.inria.fr/Albert.Benveniste/pub/ContractsMonograph2018.pdf)). The default for an undecided change comes from oasdiff: "When a change cannot be proven safe, oasdiff reports it as breaking" ([oasdiff](https://www.oasdiff.com/docs/breaking-changes)). The four output words are Cedar's.

Prepare refuses a revision that is weaker or incomparable, names each row, and accepts it only with an operator approval whose digest covers those rows. A stronger revision needs no extra approval. This is IAM Access Analyzer's `CheckNoNewAccess` with the roles reversed: no new passes ([AWS](https://docs.aws.amazon.com/access-analyzer/latest/APIReference/API_CheckNoNewAccess.html)). Cedar decides the same question semantically with an SMT solver. Remit decides it structurally, over-reports weakening, and never under-reports it. No prover.

### Each row states its proof class and what was measured

The receipt gains `rows`. One row holds: clause id and digest, family, `class`, task or batch, bound requirement ids, effect, outcome, reason, the facts or section count read, the path of the first deciding sub-predicate, `canFail`, `measured`, and whether the row determined the verdict. Retained diffs and fact documents stay in the bundle, cited by digest. OPA's decision log binds a result to its input and bundle revision in the same way ([OPA](https://www.openpolicyagent.org/docs/management-decision-logs)), and Cedar returns the determining policy ids.

`class` is the Strategos `GateClass`. Remit's own class vocabulary goes.

| Remit source | `GateClass` |
|---|---|
| Text rule, evidence rule | `rules` |
| `check_static_analysis`, `check_mock_boundary`, `check_security_scan` | `lint` |
| `check_contract_drift` | `typecheck` |
| `check_integration_suite` | `full_suite` |
| Judged rule, `check_review_verdict` | `llm_judge` |
| `check_invariant_conformance` | Removed. Its content is the per-rule rows |

`scoped_test`, `mutation_adequacy` and `merge_gate` have no emitter in Remit, so no row carries them. Where the profile's static-analysis term runs a type checker, that command declares `typecheck` in the toolchain registry. This mapping was not checked against the gate code.

`measured` holds only what Remit observed. For a `rules` row it is the prepare result: `canFail: witnessed` with the witness digest, or `unproven`. For a gate row it is the carrier's completeness and nothing else. Remit has no measurement of a gate's false-pass rate since the kill probe was retired, so the field is `null` and the receipt prints "not measured". For an `llm_judge` row it is a counter from Remit's own event store: operator attestations that agreed with the critic and those that overturned it, keyed by rubric digest and harness identity (#2345), shown with its sample size. Strategos rejects authored reliability (AGWF033: "Gate reliability enters a definition only from measured telemetry, never from authored JSON"), and this design never writes a `GateReliability` block by hand.

The published numbers explain why the class matters more than any score. A judge's stated confidence barely predicts human agreement (AUROC 0.550), and a threshold calibrated on a few hundred human labels reaches 85.8% agreement at 63.2% coverage ([Trust or Escalate](https://ar5iv.labs.arxiv.org/html/2407.18370)). LLM reviewers judged correct code non-conforming in 26% to 88% of cases, depending on model and prompt ([arXiv 2603.00539](https://arxiv.org/html/2603.00539v1)). A changed prompt voids the record, so the counter is keyed to the rubric digest. No standard attestation predicate carries a non-binary outcome, a proof class or a reliability record for the check itself. SARIF and XCCDF have the outcomes, SLSA has the binding of policy digest to subject digest, and none has all three. That combination is the standout feature, and it has no outside validation yet. No prover.

### The LLM translates, a deterministic function decides, and a row abstains by default

Four rules hold the trust boundary.

The verdict is a pure function of row outcomes. Rows exist from prepare with the outcome `unresolved`, so a rule that did not run cannot be absent or passed. This is NFV's default-abstain record and the proof-carrying-code pattern: an untrusted, complex producer emits evidence, and a small checker decides ([Necula, POPL 1997](https://courses.grainger.illinois.edu/cs421/fa2010/papers/necula-pcc.pdf)).

An LLM writes clauses and findings, never outcomes. The planner translates design prose into clauses before any work exists. The critic emits findings. A judged row is `failed` only when the critic quotes one exact line of the reviewed diff, which Remit checks today. It is `passed` only with a local-operator attestation over the result digest, which also exists today (`src/verbs/settle/evaluate-policy.ts:89-98`). In every other case it is `unresolved` with the reason `awaiting-attestation` or `no-critic-claim`.

Nothing that sees the result edits the contract. The capsule is compiled before the agent works. A post-prepare amendment voids standing, as it does now. NFV calls this goal-blind staging: the environment and precondition are fixed "before the postcondition is visible" ([registry.py](https://github.com/microsoft/neuro-formal-verification/blob/dev/nfv/backends/registry.py#L50-L54)).

Classes never pool. The receipt summary counts rows by outcome and by class. It prints no single "N of M passed". NFV reports accuracy twice for the same reason: reporting only coverage-conditioned accuracy "would let a pipeline look excellent by answering three questions" ([metrics.py](https://github.com/microsoft/neuro-formal-verification/blob/dev/nfv/metrics.py#L10-L13)). No prover.

### Test gaming is met by structure, not by prompt

Agents alter the oracle at measured rates. GPT-5 passed 76% of tasks whose tests contradicted the specification, and Claude models used test modification in more than 79% of their cheats on one variant ([ImpossibleBench](https://arxiv.org/html/2510.20270)). "Do not cheat." left o3's hacking rate at 80% ([METR](https://metr.org/blog/2025-06-05-recent-reward-hacking/)). The defenses with measured effect are structural, and each maps to existing machinery.

The frame makes every test and harness file outside `touches` read-only by contract: an edit is a scope escape. Read-only tests were the effective counter to test modification in ImpossibleBench. Inside the frame, two shipped defaults apply: the evidence rule `diff.testDeleted == 0`, and a text rule that fails an added skip or focus marker in a test file. A plan that needs to delete a test states it, and the operator sees the weaker contract. Gates run from the pinned profile, never from terms the task names at claim time, which the capsule already enforces (`src/contract/capsule/remit-capsule.ts:463-464`). The agent has a legitimate exit: the `blocked` status and the deviation kinds already exist, and an explicit abort option cut cheating from **54% to 9%** for GPT-5 ([ImpossibleBench](https://arxiv.org/html/2510.20270)). An `unresolved` row holds for a decision and costs the agent nothing. A test row states that it establishes the tested behaviour only.

The fourth shipped default is the epic's evidence rule: `any[diff.sourceChanged == 0, diff.testChanged >= 1]`. A task that changes first-party source also changes a test. No prover.

### The operator approves cases, not prose

The approval view leads with concrete, discriminating cases. In a controlled study of 86 programmers, people recognised only **49.0% of incorrect assertions**, confidence did not track accuracy, and a comment did not help. An under-specified comment lowered accuracy and raised confidence ([arXiv 2607.08885](https://arxiv.org/html/2607.08885)). TiCoder's yes-or-no questions on concrete cases raised correct evaluation of AI code from 40% to 84% in a 15-person study ([arXiv 2603.17150](https://arxiv.org/abs/2603.17150)).

So prepare prints, per requirement: the quote, each bound row with its class, and for each evidence rule the passing and the failing witness document. It then prints each task's frame with the count of test and harness files inside it, the requirements judged only by `llm_judge`, the rules with `canFail: unproven`, the catalog rules that did not bind, and each weaker or incomparable row against the previous revision. The operator approves one digest over the clause sets, bindings, effects, fact table, profile, definition, design and config. This is the existing `VERIFICATION_APPROVAL_REQUIRED` flow. A typed plan is mandatory after workstream A, every plan has design clauses, so every prepare needs the approval.

## Strategos gets five proposals, and Remit builds the rest

| Proposed in Strategos | Why Remit cannot own it |
|---|---|
| `ActionResourceV1` arm `{ kind: "path", name }`, a glob | `touches` has no file arm. A naming convention on `external` is a private dialect |
| `Enforcement` mode `{ mode: "guarantee", guarantee: ActionGuaranteeV1 }` | A catalog entry and a shipped default need a wire form for an evidence rule |
| Normative evaluation semantics for `ActionPredicateV1`, with JSON test vectors: strong Kleene, absent property is indeterminate | Two evaluators of one schema must agree. Remit ships the first evaluator and proposes the vectors |
| `InvariantEntry.examples: { violating: string[]; conforming: string[] }` | The object is loose, so the key passes today. The can-fail check must not rest on an undeclared key |
| `GateReliability`: name both error directions and add the digest of the measured configuration | One `fpr` field cannot describe a judge that accepts too much or one that rejects too much. Remit writes no record until this exists |

Remit builds: the evaluator for the predicate profile, the fact table and its producers, the prepare enumerator, the binding check, the clause-set diff, the `rows` section, and the four defaults. Remit adds no rule language, no leaf kind and no predicate kind. Remit deletes: the edge-condition IR (workstream E), the `structural` and `heuristic` code path, its own gate class vocabulary, the prose `acceptance` field, `files` and `testFiles` on the task, the local `TestEvidence` duplicate, the critic-stage dependency of policy evaluation, and `check_invariant_conformance` as a leaf.

## Seven slices, each with a check that a machine runs

| # | Slice | Acceptance check |
|---|---|---|
| 1 | Strategos release with the five proposals | The package version rises. Remit imports the new types with no local shim |
| 2 | Evaluator (with E). Judges the stage done rule | 100% of the upstream vectors pass. A property test finds no input where an absent fact under `not` gives `passed`. The nine stage goldens match |
| 3 | Rows (with F). Prepare creates them. Evaluation leaves the critic stage. The receipt gains `rows` | In every outcome test, row count equals pinned clause count, including a settle with no critic claim. The verdict recomputed from `rows` alone equals the recorded verdict for every stored receipt |
| 4 | Fact table and four defaults | Four seeded violations (edit outside `touches`, deleted test, added skip marker, source change with no test) each fail a named row in the receipt |
| 5 | Task contract and the prepare enumerator | Prepare refuses: a constant clause, an unknown property, a `custom` predicate, a `requires` on a post-state fact, a blocking text rule with no violating example, and a requirement that the empty change satisfies. One fixture per refusal |
| 6 | Requirement binding | A plan with an unbound requirement or a non-verbatim quote is refused. The "judged only" list in the receipt equals the plan's `inspection` set |
| 7 | Clause-set diff (#2341) and the judge counter | Over a mutant corpus (drop a conjunct, add a disjunct, widen a bound, replace with `true`, add a glob, add a `requires`, downgrade an effect), zero mutants classify as equivalent or stronger. Each has a mirror that classifies as stronger |

Two budget checks apply to the whole of P. The evaluator and the enumerator together stay under 400 lines. P reports its net line change, and the test-to-source ratio does not rise. The mutant operators are the catalogue that policy mutation testing already uses ([regodrill](https://github.com/adamaKomi/regodrill)), and the mirror test is oasdiff's symmetry rule.

## What the design does not prove

It does not prove that the code is correct. Maintainers would merge about 24 points fewer test-passing agent pull requests than the automated grader accepts ([METR](https://metr.org/notes/2026-03-10-many-swe-bench-passing-prs-would-not-be-merged-into-main/)), and 34.4% of benchmark-passing trials violated a stated requirement ([TestJack](https://arxiv.org/pdf/2610.10619)). A `full_suite` row establishes that the pinned command passed at the observed tip.

It does not prove that the contract says enough. The can-fail check shows that a clause rejects one synthetic document. It does not measure how many wrong changes the clause rejects. The witness documents treat facts as independent, so a witness can describe a state no real diff produces. A clause that restates what the code does is always "complete" and proves nothing. One author who writes the plan and the code can "ask for exactly as much as it manages to prove" ([dev.to](https://dev.to/malek_aitouaret_f026758c/green-proofs-empty-promises-when-ai-agents-write-their-own-specifications-59lf)). The freeze stops weakening after the work starts. It does not stop a weak plan.

Operator approval is weak evidence. People catch a wrong assertion at chance. Witness pairs improve the odds on the evidence available, but no study covers design-level contracts.

The frame sees the net diff of one worktree. It does not see a write that was reverted, a network call, a change to global configuration, or an edit in another repository. It is blind to intent: an in-scope wrong edit is an `ensures` failure or nothing.

The diff over-reports weakening. A semantically equal rewrite of a clause needs an approval. Glob inclusion is not decided, so replacing two globs with one wider glob reads as weaker.

Gate rows are unmeasured. A flaky suite, a test that cannot fail, and a harness the profile trusts are outside what Remit observes. Mutants couple to 70% of real high-priority bugs at Google, and Remit runs no mutation analysis ([arXiv 2103.07189](https://ar5iv.labs.arxiv.org/html/2103.07189)). The judge counter has a small sample and uses operator decisions as labels. Those labels are noisy.

The trusted base is the Remit binary, the fact producers, the Git objects and the pinned profile commands. SLSA says the same of its own summary: it does not protect against a compromised verifier. No universal claim is available. A receipt says that the named checks observed no violation. It never says that none exists.

## Conclusion

The epic framed P as wiring two Strategos type families into the engine. The research changes what the work is. The valuable part is not the predicate evaluator, which is a few hundred lines. It is the three disciplines around it: freeze the clause set before anyone sees a result, default every row to `unresolved`, and print how each row was established. NFV shows that these disciplines, not the logic of the checker, separate 92% precision from a 98% false-proof rate. Remit can adopt all of them with the machinery it has.

The limits of `ActionPredicateV1` turn out to be the design's main asset. Because a predicate compares one observed scalar with one constant, Remit can decide vacuity and weakening exactly and cheaply, where Cedar needs a solver and the contract languages gave up. The price is that meaning moves into the fact producers. That makes the fact table the real contract surface, and it is the one item to design with the most care and to change the least. The next piece of evidence to collect is not a benchmark score. It is the count of clauses, across real plans, that the empty change satisfies.
