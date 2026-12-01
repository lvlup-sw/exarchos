# Prior art for design intent verification

correlationId: `design-intent-contrast-2026-11`

This note records the evidence behind `reports/contrast-calibrated-settlement.md`.
Each row says how far the source was read. A claim in the design that rests on a row marked
"snippet" or "memory" needs a full read before it goes into a public report.

## Question

Which published results tell us how to verify that an agent built what a design asked for, and
which parts of that problem have no published answer?

## Evidence register

Read status: **full** = the paper or its relevant appendix was read in this workshop.
**snippet** = only an abstract or a search summary was read. **memory** = cited from memory and
not re-read.

### Specifications, tests and intent

| Source | Finding | Use in the design | Read |
|---|---|---|---|
| Spec grounding, [arXiv 2607.06636](https://arxiv.org/html/2607.06636) | A ticket plus enumerated rules, one test per rule, detected 30 of 30 bugs. Edge-prompted tests found 18 of 30 and ungrounded tests 0 of 30. Appendix I.2: a hand-written rule list gave 100% detection and 0% false alarm. A model-derived list gave 47% and 0%. A model-derived list prompted for error and boundary rules gave 100% and 33%. Mutation score did not favour grounded tests (93.9% against 95.9%). The gap vanished on a benchmark with a 6% bug rate. | Extract for recall, curate for precision. One simple check per rule. Do not use source mutation score as the adequacy measure. Measure the base rate first. | full |
| Google contracts study, [arXiv 2608.17177](https://arxiv.org/html/2608.17177) | Agent-written contracts raised detect@5 from 53.4% to 63.2% on 90 historical bugs at 1.38 times the tokens. Runs whose contract covered the violated behaviour detected 54.9% against 19.4%. No precision metric. | Coverage of the violated obligation is the lever. Cost is a first-class endpoint. | full |
| Gated spec-driven workflow audit, [arXiv 2611.05094](https://arxiv.org/html/2611.05094) | Observational, no control arm. Re-reviews used 75.3% of reviewer tokens. 39 of 81 reviewer prompts held orchestrator text. | No published control-arm result exists for the end-to-end claim. Keep reviewer context independent. No model re-review after a clean mechanical report. | full |
| Intent formalization, Lahiri, [arXiv 2603.17150](https://arxiv.org/html/2603.17150) | Position article with no new experiment. The user is the only oracle for a specification. A specification is scored before an implementation exists: it is sound when it accepts each known input and output pair, and its completeness is the fraction of mutated outputs that it rejects. Mutations must reflect natural mistakes. These metrics found three mislabelled and two inconsistent specifications that human labelling missed, and experts rated an incomplete specification as strong. Results cover self-contained functions. Candidate sampling is costly for larger tasks. Change intent is an open problem. | Direct antecedent of the observation contrast and of the counterfeit kill rate for behavioural obligations. Evidence that people err when they judge a specification as text. Use the two metrics to audit the gold intent records. | full body, references not read |
| TiCoder, [arXiv 2208.05950](https://arxiv.org/pdf/2208.05950), [arXiv 2404.10100](https://arxiv.org/abs/2404.10100) | Tests ranked by how they split a candidate pool. The user answers yes, no or undefined. User study: correctness 0.40 to 0.84. About half of users misjudged an edge-case test when the output was hidden. A wrong answer prunes each valid program. The simulated user is a reference oracle. | Ask only at splitting inputs. Show the concrete output. Treat approver error as a measured rate. Report results at several simulated error rates. | full |
| SpecFix, [arXiv 2505.07270](https://arxiv.org/abs/2505.07270) | Sample 20 programs, cluster by behaviour, score ambiguity by entropy. Majority vote can select the wrong cluster. No detection precision or recall. | Use the pool to find questions, never to answer them. | full |
| Orchid, [arXiv 2604.21505](https://arxiv.org/abs/2604.21505) | Ambiguity defined as two plausible readings that differ on an input. Conflict rate 14% on clear requirements and 28% under ambiguity. Direct detection precision about 50%. | Subtract the divergence rate of clear designs. Build the seeded-ambiguity corpus the same way. | full |
| Ambig-SWE, [arXiv 2502.13069](https://arxiv.org/abs/2502.13069) | Interaction recovers up to 89% of full-specification performance. | A small number of good questions is worth their cost. | full |
| nl2postcond, [arXiv 2310.01831](https://arxiv.org/abs/2310.01831) | A simple prompt gave accept@1 0.77 and bug-completeness 0.52. A stronger prompt gave 0.85 bug-completeness and accept@1 0.63. | Soundness and adequacy trade against each other. Report the two rates together, never one. | full |
| Jin and Chen, [arXiv 2508.12358](https://arxiv.org/abs/2508.12358) | A model judge accepted correct code 52.4% of the time, falling to 11.0% with an explain-and-fix prompt. | A model critic cannot hold a task on its own claim. | full |
| Test oracle study, [arXiv 2410.21136](https://arxiv.org/abs/2410.21136) | Generated oracles follow the actual behaviour of the code they see. | Write each check before a candidate exists, from the design and the base tree only. | full |
| Meta JiTTest, [arXiv 2601.22832](https://arxiv.org/abs/2601.22832) | 8 of 41 reported catches were confirmed (19.5%). | Late findings are decision requests, and their precision is an endpoint. | full |
| Meta ACH, [arXiv 2501.12862](https://arxiv.org/abs/2501.12862) | Concern-specific mutants, then tests that kill them. 4,660 candidate mutants gave 571 tests. Engineers accepted 73%. | Closest prior art for counterfeits. Their faults target privacy concerns in code. Ours target design obligations and calibrate a verdict. | snippet |
| CodeRefuser, [arXiv 2605.17029](https://arxiv.org/html/2605.17029) | Task abstention for code generation. | Background for the "either is acceptable" answer. | full |
| Specification refinement with counterexamples: [arXiv 2604.03758](https://arxiv.org/html/2604.03758), [arXiv 2610.05132](https://arxiv.org/pdf/2610.05132), [arXiv 2604.10392](https://arxiv.org/html/2604.10392), [arXiv 2506.18315](https://arxiv.org/pdf/2506.18315) | Verifier counterexamples refine formal specifications. No human approver and no contrast pairs in the summaries. | Refinement by counterexample is established for formal specifications. The human-signed version is not. | snippet |
| Requirements elicitation, [ESEM 2026](https://drops.dagstuhl.de/entities/document/10.4230/LIPIcs.ESEM.2026.82) | Models give higher recall and analysts higher precision. | Agrees with the 47% and 33% result. | snippet |
| Capture-recapture for inspections, [Briand, El Emam, Freimut and Laitenberger](https://www.ehealthinformation.ca/web/default/files/wp-files/2001-A-Comprehensive-Evaluation.pdf) | Estimates of missed defects are unreliable with few inspectors. | Do not estimate missed obligations from two extractors. Use seeded obligations. | snippet |
| Vision2Web, [arXiv 2603.26648](https://arxiv.org/html/2603.26648v1) | Benchmark for visual web development. | Background for visual tasks. No validation of per-element checks found. | snippet |

### Theory and statistics

| Source | Finding | Use in the design | Read |
|---|---|---|---|
| Angluin, "Learning regular sets from queries and counterexamples", Information and Computation 75(2), 1987 | A learner with membership and equivalence queries learns exactly. Random sampling can replace an equivalence query for a probabilistic guarantee, and round i needs about (1/ε)(ln(1/δ) + i·ln 2) clean samples. | The approver answers membership queries. The critic and the differential probes approximate equivalence queries. Each refinement round spends part of δ. | memory |
| Solar-Lezama et al., "Combinatorial sketching for finite programs", ASPLOS 2006 | Counterexample-guided inductive synthesis. | The refinement loop applies the same scheme to the ledger and not to the program. | memory |
| Mills, "On the statistical validation of computer programs", IBM, 1972 | Seeded faults estimate the detection rate. | Held-out counterfeits estimate the power of a check. | memory |
| Learn then Test, [arXiv 2110.01052](https://arxiv.org/abs/2110.01052). Conformal risk control, [arXiv 2208.02814](https://arxiv.org/abs/2208.02814) | A calibration set selects a threshold with a finite-sample bound on a risk. Needs exchangeable data. | Calibrate the waiver threshold and the visual tolerance. | snippet |
| Prediction-powered inference, [arXiv 2301.09633](https://arxiv.org/abs/2301.09633), [arXiv 2311.01453](https://arxiv.org/abs/2311.01453). Noisy judges, [arXiv 2601.05420](https://arxiv.org/html/2601.05420) | A small random human-labelled subset corrects automated labels and keeps valid intervals. | Human labels on a random 15% of runs. | full for 2601.05420, snippet for the rest |
| Anytime-valid evaluation: [arXiv 2512.03109](https://arxiv.org/pdf/2512.03109v1), [SERPANT, ICML 2026](https://proceedings.mlr.press/v306/gu26l.html), [Deadline-Valid Replay, ICML 2026](https://icml.cc/virtual/2026/80034), [arXiv 2606.20820](https://arxiv.org/pdf/2606.20820) | E-processes keep error control under continuous monitoring and early stopping. | Paired comparisons inside the optimization loops. | snippet |
| Dwork et al., "The reusable holdout", Science 349, 2015 | Adaptive reuse of a holdout overfits it. Limited, noised access keeps validity. | Aggregate-only validation and a sealed holdout with a run budget. | memory |

## Gaps in the literature

1. No study measures the end-to-end claim with a control arm.
2. No study measures how often an approver signs a wrong test, check or rule.
3. No study validates per-element visual checks against human judgement of fidelity.
4. No study shows that a kill rate on design-level violations predicts detection of real ones.
   The one mutation-score result points the other way for source-level mutants.
5. Almost all results are on single functions. One appendix covers stateful tasks.

## Used by analogy

[arXiv 2608.20378](https://arxiv.org/html/2608.20378), "Truth Lies Deep: Countering Semantic
Camouflage via Latent Intent Verification" (Rahman, preprint, read in full from the HTML).

The paper is about jailbreak detection, not about code. A linear probe trained on explicit
harmful prompts is tested on 100 disguised ones. At the final layer it detects 18% to 22%. At
about 15% of the depth it detects 58% to 65%. The author's reading: the signal of intent is
present early and is masked by the time of the output.

The evidence is weak. One author, three small models, 100 prompts, no false-positive rate, no
variance, and a baseline that is a probe and not a deployed guardrail. Some numbers in the
abstract and the body disagree. It supports no number in the design. It gives four ideas:

| Idea in the paper | Analogue in the design |
|---|---|
| Verify where the signal still exists, not at the output. | An agent fixes the dependency, the component library and the page structure early. Functional correctness then masks the choice. Check those obligations at an early checkpoint. |
| Train on explicit cases, test on disguised ones. Transfer depends on where the probe reads. | Counterfeits are explicit and real violations are disguised. Hypothesis H2 is this transfer. Report it by the observation that the check reads. |
| A disguise changes the surface and keeps the intent. | Add counterfeits that hide the violation behind names, comments and one matching viewport. A check that reads the surface fails them. |
| The author lists adaptive attacks on the probed layer as a limit. | An agent that sees a check can satisfy the check and not the obligation. This bears on the open decision about check visibility. |

## Sources not read

- The ASE 2025 paper on multi-model completeness of requirements. The PDF did not extract.
- The full ESEM 2026 paper. Only the abstract was read.
