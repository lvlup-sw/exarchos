# Local design intent evaluation

Run from the source checkout with its installed dependencies, Git, Node, npm and Bun. The runner builds this checkout's Remit binary, creates temporary Git repositories and SQLite stores, and runs each check on the workstation. The output directory must be new and its parent must exist.

```sh
npm run eval:design-intent -- reports/my-local-study
npm run test:files -- tests/scripts/score-design-intent.test.ts tests/scripts/design-intent-field.test.ts
```

Open `results.md` for the paired comparison. Each table entry links to its raw decision, Git revision, capsule, gate events, elapsed times, local command output and held-back observations. `manifest.json` records the source revision, runtime versions, input hashes and completion state. An interrupted run keeps its rows. Repeat in a new directory to obtain a complete measurement.

## How the pilot works

Each of the 20 authored designs has a conforming candidate and a candidate with a reproducible behavioral violation. The original design and its structured plan are separate files. Three mandatory obligations are deliberately absent from their plans. The configured risk tier, accepted plan and visible examples are fixed within each pair. The harness seeds the delegation stage, calls the packaged CLI to prepare the plan, lands the candidate, and submits its first task claim.

The baseline runs the visible Node tests on every revision. The matched comparator requires both the syntax check and the visible suite on the landed revision. Remit can check that suite at the integration tip even when low risk skips the task-level suite. Both comparisons precede the oracle. The harness checks the candidate commit before and after settlement and runs the held-back probes outside Remit's input. One existing packaged test also checks that Remit catches a regression in another module.

Three supplementary runs exercise a missing evidence reference at the same commit, a different valid implementation, and a task whose required behavior was already present in its base. The primary denominator remains one conforming and one violating revision per design. A separate assessor received only the original design texts and input-format clarifications. Its extracted obligations and executable examples are frozen in `blind-reference.json`. `independent-reference.json` records its observations on the candidate bytes bound to each row. A passing example supports only that input. A counterexample can refute a candidate's label.

To recheck retained rows after a run, use the same checkout and frozen inputs.

```sh
node tools/evals/design-intent/score.mjs reports/my-local-study/rows reports/my-local-study/rescored.md
node tools/evals/design-intent/check-reference.mjs reports/my-local-study/rows reports/my-local-study/replayed-reference.json
```

The pilot measures first automatic settlement under controlled plans. Finite examples, hand-authored omissions and a deliberately balanced sample limit the claim. To estimate an operational error rate, freeze independent design families and eligibility criteria before collecting results. Include natural failures and alternative solutions, preserve revision history, and keep related candidates together. Record two independent design/behavior judgments, adjudicate disagreements and retain indeterminate cases. Report false clearance and clean yield together and keep failed commands, missing evidence and semantic diagnoses separate. Measure active human time directly. The research report discusses paired intervals, powering an independent holdout and setting decision margins. [Study design](../../../reports/Measuring%20Remit%20verification%20efficacy.md)

## Shadow observation and randomized review

`tools/evals/design-intent/field.mjs` supports a prospective local study of a single-task checkpoint. In shadow mode everyone sees the ordinary review packet. In trial mode the coordinator randomizes whole reviewer pools to receipt visibility; assign independent pools and preserve ordinary review in both arms. Use enough independent pools for any inference across teams. The helper outputs descriptive risks and missing-data bounds. These bounds are distinct from sampling uncertainty. A whole-workflow intervention would need assignment before planning.

Enroll a batch of consecutive eligible changes together **before review**. Freeze eligibility, study mode, checkpoint, pool membership and follow-up policy first. Record exclusions. Each entry in `enrollment.json` names the case, reviewer pool, exact candidate Git SHA, approved design file and local capture file. Paths are relative to the enrollment file. The capture has `headCommit`, `designDigest` (SHA-256 of design bytes), `taskId` and `receipt` (native settlement data). The pilot rows use this shape. Use `receiptFile: null` for an unavailable receipt so the case stays enrolled. The coordinator is responsible for obtaining the capture on the exact review-ready revision and saving the original design and evidence.

```json
[
  {"id":"change-001","pool":"team-a","candidate":"0123456789abcdef0123456789abcdef01234567","designFile":"design-001.md","receiptFile":"capture-001.json"},
  {"id":"change-002","pool":"team-b","candidate":"abcdef0123456789abcdef0123456789abcdef01","designFile":"design-002.md","receiptFile":null}
]
```

```sh
node tools/evals/design-intent/field.mjs allocate trial enrollment.json review-study
node tools/evals/design-intent/field.mjs summarize review-study/allocation.json followup.json
```

Use `shadow` in place of `trial` for silent collection. Keep the allocation file with the coordinator. Give each reviewer only the matching file under `review/` alongside the normal design, diff and local checks. Give outcome assessors `audit-input.json` and the source artifacts. Assessors should stay blind to receipt, trial arm and each other's judgments. The tool creates local files. Distribution and the review itself take place in the participating team's workflow.

For each case, have the assessors independently judge the enrolled revision against its frozen design and the actual merged SHA against the design approved at merge. Record both votes, witnesses, approved revisions and adjudication in the source audit. Supply the adjudicated fields in a JSON array of follow-ups. For example, a case still open at follow-up can be recorded as follows. The timestamp must be the actual observation time, at or after enrollment.

```json
[{"id":"change-001","asOf":"2027-01-30T20:00:00.000Z","candidateJudgment":"violating","activeReviewMinutes":9,"disposition":"open","mergedAt":null,"mergedSha":null,"governingDesignSha256":null,"judgment":null}]
```

Use `merged`, `open` or `abandoned` for disposition. A merged case requires the merge timestamp, full merged SHA, governing design hash and a judgment of `conforming`, `violating` or `indeterminate`. Record observed active review minutes through the study window or use null when unmeasured. Analyze by assigned arm, including unavailable or ignored receipts. The 30-day endpoint uses every enrollment. Unknown merge truth and unfinished follow-up widen its bounds. The summary also counts initial candidate judgments against automatic clearances, even if the revision changes during review.
