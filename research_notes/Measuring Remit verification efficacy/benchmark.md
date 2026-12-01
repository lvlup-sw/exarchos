# Independent benchmark and reference judgments

## Which published methods transfer to Remit?

### Takeaway

Build a reference judgment for what the code does, one for what the supplied evidence supports, and a mapping from the original design to the submitted claims. Existing software-engineering studies offer methods for each part. Their rates describe different tools, tasks and populations.

### Cited Findings

- Le and colleagues recruited 35 professional developers to independently assess 189 patches sampled from eight repair techniques. They used agreement to check the resulting labels and compared them with author judgments and independent test suites. The paper explains why a passing independent suite alone cannot establish correctness on every input. [On Reliability of Patch Correctness Assessment](https://arxiv.org/abs/1805.05983)
- Qi and colleagues rechecked patches from three repair systems and identified faults in evaluation infrastructure as well as accepted patches that discarded valid functionality. For Remit, rerunning a test against the precise candidate tree and checking what it asserts should be separate activities. [An Analysis of Patch Plausibility and Correctness](https://dspace.mit.edu/entities/publication/af99ba00-01ab-41c6-8f7a-57486264ef5a)
- Just and colleagues studied 357 real faults in five open-source programs. Test-suite detection of mutants correlated with detection of real faults after accounting for coverage. Their result concerns test suites and code mutants. Whether seeded intent discrepancies predict detection of naturally occurring design violations requires its own Remit data. [Are mutants a valid substitute for real faults in software testing?](https://homes.cs.washington.edu/~mernst/pubs/mutation-effectiveness-fse2014-abstract.html)
- The Dronology researchers released two versions of linked requirements, design definitions, code, acceptance tests, and assumptions. Their study concerned change impact in an assurance case. Such links can benchmark retrieval and traceability. The existence of a link provides no direct ground truth that the current implementation satisfies a requirement. [SAFA replication artifacts](https://github.com/SAREC-Lab/SAFA-Artifacts)
- The SWE-bench annotator rubric asks whether the specification supplies enough information and whether the tests accept other valid solutions, including solutions that choose different internal identifiers. A later audit found flawed tests in at least 59.4% of a deliberately selected difficult subset. That percentage applies to the audited subset. The audit also documented exposure of some public tasks to frontier models. [Original annotation rubric](https://cdn.openai.com/introducing-swe-bench-verified/swe-b-annotation-instructions.pdf) · [Authors’ follow-up audit](https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/)

### Inferences

- Reuse benchmark methods, and where useful publicly available requirements, for development and calibration. Existing data need an original design, a time-aligned implementation and an independently labeled evidence packet to answer the Remit question. Synthetic changes alone can measure sensitivity to known interventions. A naturally sampled cohort is necessary to estimate the rate of false assurance in a target workflow.

### Gaps

- These studies supply no baseline rate of nonconformance, expected effect size or acceptable false-assurance threshold for Remit. Determine these from a representative pilot and the consequences of the intended deployment decision.

## How should cases be sampled and adjudicated?

### Takeaway

The denominator begins with the original design, including obligations the agent omitted. Freeze the reference labels before running Remit or its comparators.

### Cited Findings

- Checking whether tests match the written problem and admit alternate solutions is a distinct annotation task with a published rubric. Independent professionals have served as a reference panel for patch correctness. [SWE-bench annotation rubric](https://cdn.openai.com/introducing-swe-bench-verified/swe-b-annotation-instructions.pdf) · [Le et al.](https://arxiv.org/abs/1805.05983)

### Inferences

1. **Define the sampling frame.** For example, enumerate consecutive eligible design-backed change requests in specified repositories and dates, with a design recorded before implementation and an identifiable review-ready head. Record sampled, excluded and unrunnable counts and reasons. Retain intermediate or rejected candidate heads when they belong to the frame. A separate sample enriched for corrections, reverts and reviewer-discovered omissions increases diagnostic power. A merge, rejection, revert or fix is a lead for review and has no automatic correctness label. Keep natural and seeded cases separate in every headline rate.
2. **Freeze the design independently.** Before seeing the candidate, two domain-competent annotators independently identify atomic obligations, scope, preconditions, severity, normative versus optional status, and the exact governing design text. Reconcile splits, joins and duplicates with an independent adjudicator. Record requirement IDs, authorized clarifications known before submission and explicitly ambiguous or out-of-scope items. Timestamping prevents later desired changes from becoming original requirements.
3. **Freeze code and evidence separately.** Save design hash, base and head tree/commit, independent build recipe and toolchain, artifact hashes/provenance, submitted claims, and the allowed evidence packet. Give the comparator operator only the inputs it would receive in the target workflow. Keep the evaluation-only acceptance harness, snapshots, gold labels, expected witness, and group assignment outside that workspace and its Git history. Isolate each run and record tool/rule versions.
4. **Judge three axes.** (a) After the design obligations are locked, independently map submitted claims to requirements as full, partial, missing, or contradictory; record spurious claims and permit many-to-many links. (b) Blinded code judges label each obligation at the head as met, violated, or indeterminate, with the exact witness and its scope. Run hidden behavior checks via public entry points, inspect wiring and architectural constraints, or reproduce a prespecified workload. A negative behavioral label requires a counterexample within the design's domain. Record individually satisfied or violated clauses when a compound requirement can be split. (c) Separate evidence judges decide whether the exact submitted packet establishes the asserted proposition under the agreed evidence policy. Record existence, correct revision and path, relevance, and sufficiency separately. A sound implementation with a stale receipt and a bad implementation with a current but irrelevant receipt are distinct outcomes. Missing claims receive no evidence judgment and remain in the design-coverage denominator.
5. **Blind and adjudicate.** Randomize case order and strip labels, reviewer discussions, mutation hints, candidate provenance and group assignment from annotator views when feasible. Require two independent ratings with rationales, a third reviewer to resolve disagreements, and preservation of original votes. Report pre-adjudication class counts, raw agreement, a chance-corrected agreement measure and unresolved count by layer. Distinguish unknown intent, unsupported environment, and operational failure. For determinate-only metrics, also publish the denominator of all sampled cases, exclusions and a sensitivity bound assigning unresolved outcomes both ways. Predefine legitimate abstention and what decision a user receives after escalation.
6. **Add a paired challenge set.** For each parent design, vary one factor at a time. Examples include omitting a mandatory branch while retaining expected files and test names, removing or staling a receipt with identical working code, an equally valid implementation in a different permissible location, a genuinely pre-existing capability, a cosmetic change when the base lacks the requirement, an omitted claim, and an intentionally underspecified performance obligation. Require a witness that distinguishes a proposed violating variant from a conforming control. Discard or relabel equivalent mutants and verify unaffected obligations. Compare a counterfactual and its control within the same parent and disclose cases whose existing CI detects the change.
7. **Protect the holdout.** Split by design lineage and repository before construction or tuning. Group sibling patches, repeated claims, ports and near-duplicates. If repositories are few, describe a within-repository temporal holdout separately from an unseen-project test. Balance negative and positive controls only in the diagnostic cohort. Keep challenge labels private until the Remit version, baselines, decision mapping and thresholds are frozen. Rotate future cases after tuning. Public data contamination matters especially for AI-assisted comparisons. Human curators learning the test set can also tune a deterministic rule engine to it.
8. **Publish enough to replicate.** A compact evaluation row can include repository and design family, original requirement and severity, claim correspondence, implementation judgment, oracle witness, evidence judgment and reason, raw Remit outcome and enforcement state, baseline outcome, assessor IDs and adjudication. Hash identifiable inputs in the public table if necessary and preserve originals for authorized replication. Derive design-level failure from mandatory independently adjudicated obligations, including omissions, and distinguish evidence-level from implementation-level accuracy. Capture real workflow consequences separately from offline agreement.

### Gaps

- Availability of dated designs, non-merged heads, eligible external projects, independent annotators and legacy evidence receipts must be measured in the pilot. If historical receipts are reconstructed, report those cases separately from genuine recorded packets. Several commits from one project support limited claims about transfer to other projects.

## What would one independent example look like?

### Takeaway

Use small families where the evidence and the code can vary independently. Predeclare a behavioral witness specific enough that an alternative implementation passes the same check.

### Cited Findings

- The requirement that a checking test accommodate valid implementations is explicit in the SWE-bench authors’ annotation rubric. The following worked example is a proposed Remit design, with no measured outcome. [Annotation rubric](https://cdn.openai.com/introducing-swe-bench-verified/swe-b-annotation-instructions.pdf)

### Inferences

- **Example.** Design text for a queue API says “At equal priority, dequeue in insertion order.” Submit two distinguishable jobs `z` then `a` at the same priority through the public API, with a fixed worker configuration that prevents dispatch until both are present. Then dequeue both. The externally observed sequence must be `z, a`. Repeat with reversed IDs and with a three-job tie. The hidden evaluator owns this harness. Independently inspect ordering logic for the wider label, and leave any unverified domain aspects explicit.
- **Controls.** A FIFO bucket implementation and a monotonic sequence-number implementation can both conform. A variant sorting ties by ID exposes a counterexample while keeping the expected files, public symbols, and an existing unrelated happy-path test intact. Capture a matched ordinary proof packet for each tree under the same recipe. Separately exchange a correct implementation's packet for an irrelevant or stale one while preserving the implementation snapshot. An unchanged base that already implements FIFO supplies an additional positive control. If the agent omits the tie-order obligation from its submitted claims, that case still contributes to the release-level design result.
- **Reading the results.** If a system confirms the existence of named code and passing tests for both candidates, its structural judgments may be accurate on both packets. Crediting that result as verification of FIFO would create a false assurance on the ID-ordered candidate. If a missing receipt triggers escalation for the correct variant, record the appropriate evidence response alongside its actual behavior and the cost of resolving the escalation. This example distinguishes the two errors without assigning any predicted verdict to the current Remit build.

### Gaps

- This illustration is a proposed fixture, with a fictional requirement. It supplies neither a Remit outcome nor a production failure rate. Validate the runner’s normal evidence inputs and provenance rules against the pinned Remit version before instantiating the family.
