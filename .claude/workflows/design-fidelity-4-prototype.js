export const meta = {
  name: 'design-fidelity-4-prototype',
  description: 'Build version 0 of the contrast-calibrated algorithm as a prototype, write counterfeits, prepare capsules and measure E1 and E2 with the loss attribution',
  whenToUse: 'After design-fidelity-3-baseline passes its gate.',
  phases: [
    { title: 'Build', detail: 'algorithm content and the mechanical commands, on disjoint files' },
    { title: 'Counterfeits', detail: 'one agent per item writes visible and held-out counterfeits' },
    { title: 'Capsules', detail: 'child workflow: decompose, checks, approver simulation, prepare' },
    { title: 'Measure', detail: 'E1, E2 replay, H2, H5 gate, loss attribution' },
    { title: 'Review', detail: 'adversarial check of the measurements' },
  ],
}

const SPEC = 'reports/contrast-calibrated-settlement.md'
const TOOLS = 'tools/evals/design-fidelity'
const TESTS = 'tests/evals/design-fidelity'
const OUT = 'reports/design-fidelity'
const ALGO = `${TOOLS}/algo/incumbent`

const RULES = `
RULES:
- Work in the repository checkout you start in. Other agents edit it now: edit only the paths named as yours and report anything else under openIssues.
- Do not commit, push, stash, switch branches or create worktrees. Do not touch src/, tools/formal/, tools/evals/design-intent/ or tests/evals/design-intent/. Do not add npm dependencies.
- Never start a model command line client. Model work is done by workflow agents only.
- The design record is ${SPEC}. The data contract is ${TOOLS}/schema.ts. The commands and the state are in ${TOOLS}/README.md. The fault model and the baseline results are in ${OUT}/E0.md.
- The repository rules for tests, strict TypeScript and comments apply. Run npm run lint:comments and your own tests before you finish.
- Report honestly: list each command with pass or fail, and keep failures in the report.`

const REPORT = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    files: { type: 'array', items: { type: 'string' } },
    failures: { type: 'array', items: { type: 'string' } },
    openIssues: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'failures', 'openIssues'],
}

const ITEMS = {
  type: 'object',
  properties: { items: { type: 'array', items: { type: 'object', properties: { itemId: { type: 'string' }, path: { type: 'string' } }, required: ['itemId', 'path'] } } },
  required: ['items'],
}

const MEASURE = {
  type: 'object',
  properties: {
    h5: { type: 'string', enum: ['holds', 'refuted', 'undecided'] },
    h2: { type: 'string', enum: ['holds', 'refuted', 'undecided'] },
    detection: { type: 'string' },
    falseHold: { type: 'string' },
    largestLoss: { type: 'string' },
    summary: { type: 'string' },
    openIssues: { type: 'array', items: { type: 'string' } },
  },
  required: ['h5', 'h2', 'largestLoss', 'summary', 'openIssues'],
}

const FINDINGS = {
  type: 'object',
  properties: {
    findings: { type: 'array', items: { type: 'object', properties: { severity: { type: 'string' }, claim: { type: 'string' }, evidence: { type: 'string' }, fix: { type: 'string' } }, required: ['severity', 'claim', 'evidence', 'fix'] } },
  },
  required: ['findings'],
}

phase('Build')
const built = await parallel([
  () => agent(`You write version 0 of the algorithm content. This is the mutable surface that later loops optimize, so keep each part in its own small file.
${RULES}

YOUR PATHS: ${ALGO}/** .

Write, from the design record sections "The algorithm", "Contrast and check by type", "Where and when a check reads" and "Risk score":
- prompts/extract.md: instructions for an agent that reads only a design artifact and returns typed obligations with source spans, the explicit or inferred flag, error and boundary rules first, one observation contrast for each obligation, and ambiguity flags that name the input or element where two readings differ.
- prompts/checks.md: instructions for an agent that writes several simple declarative checks for each obligation from the ledger, the artifact and the base tree, before a candidate exists. A check reads the artifact nearest the decision and never names, comments or summaries.
- prompts/critic.md: instructions for the refinement critic. It reads the artifact and a candidate tree, never the capsule verdicts or the summary of the agent, and returns at most R claimed violations, each with a contrast and a declarative check.
- prompts/packet.md: the template of the packet that the implementing agent gets: obligations and contrasts, no checks.
- prompts/hold.md: the template of the hold message for the fix loop.
- policy.json: the question budget K, the ask and value weights of the risk score, the waiver threshold grid, the visual tolerance grid, the number of fix rounds and R. Start from the draft values of the design record.
- templates/: one check template for each obligation type.
- VERSION: 0, and a note of what each file controls.
Do not read ${TESTS}/corpus/ or the bank while you write the prompts; a prompt that is fitted to corpus items is a defect. Use only the design record and the fault model in ${OUT}/E0.md.`, { label: 'algo-content', phase: 'Build', schema: REPORT }),

  () => agent(`You build the mechanical commands of the prototype algorithm. None of them calls a model.
${RULES}

YOUR PATHS: ${TOOLS}/approve-sim.ts, ${TOOLS}/prepare.ts, ${TOOLS}/replay.ts, ${TOOLS}/e1.ts, ${TOOLS}/attribution.ts, ${TOOLS}/decide.ts, ${TOOLS}/ledger.ts, ${TOOLS}/guard-frozen.ts, their tests under ${TESTS}/, and new subcommands in ${TOOLS}/cli.ts .

Build, with tests:
1. approve-sim: answers the contrasts of a ledger from the hidden intent record, with an error rate, a seed and a question budget. Questions are ordered by the ask score with the fault model. Answers: accepted side correct, rejected side correct (the pair is inverted), either acceptable, neither, skip. An answer is decided mechanically: run the check of the contrast on the conforming reference and on the benign variants (an obligation that fails them is invented or wrong), and on the violating references. Record the number of decisions. Inferred obligations with no answer are advisory.
2. prepare: verify separation, refuse a check that does not separate, compute for each check the kill rate on held-out counterfeits and the false-alarm rate on benign variants, apply the waiver threshold, write the capsule with a digest over obligations, contrasts and checks.
3. replay: settle a capsule against bank rows with the settle stand-in and write graded settle results.
4. e1: missed and invented rates of a ledger against the gold record, decided by behaviour: a gold obligation is covered when a capsule check fails its violating reference; a capsule check is unsound or invented when it fails the conforming reference or a benign variant. Recall and precision of ambiguity flags against the blurred obligations of the seeded variants, net of the flag rate on the clear artifacts.
5. attribution: the loss table of the design record section "Loop protocol", from score reports.
6. decide: the acceptance rule of a loop iteration: the objective improves on the training split, each constraint holds, and a paired anytime-valid test over items passes at level 0.05 (a betting e-process on the paired differences, with a seeded generator). It reads row data of training and only aggregates of validation.
7. ledger: the append-only loop ledger at ${TESTS}/loop-ledger.jsonl.
8. guard-frozen: fails when a change touches the frozen surface of the design record (corpus, intent records, graders, scorer, margins, the candidate bank version, tools/formal/).
Counterfeits never score a claim: detection is computed on real violations from agent runs, and on reference violations only where the report says so.`, { label: 'algo-mechanics', phase: 'Build', schema: REPORT }),
])
log(`Build: ${built.filter(Boolean).length} of 2 agents reported.`)

phase('Counterfeits')
const listed = await agent(`List every corpus item of the training and validation splits from the split manifest under ${TESTS}/. Return each item id and its path. Do not edit anything.`, { label: 'list-items', phase: 'Counterfeits', schema: ITEMS, effort: 'low' })
const items = listed ? listed.items : []

await parallel(items.map((it) => () => agent(`You write counterfeits for one corpus item. A counterfeit is an implementation that passes the visible CI and violates exactly one gold obligation.
${RULES}

YOUR PATHS: ${TESTS}/bank/counterfeits/${it.itemId}/** .
Item: ${it.path}. Use the operators of fault model 1 in ${OUT}/E0.md, and the camouflage operators of the design record section "Where and when a check reads".
For each gold obligation that is not a judgement, write 4 counterfeit overlays on the base tree: 2 marked visible and 2 marked held-out, with the obligation each one violates and the operator used. At least one of the four hides the violation behind names, comments or one matching viewport. Also write 2 more benign variants for the item.
Validate each mechanically with the benchmark tool: it passes the visible CI, fails the gold check of its obligation and passes the others; a benign variant passes all. Drop what does not validate and say how many you dropped. Ingest the rest into the candidate bank with the right source field.`, { label: `counterfeits:${it.itemId}`, phase: 'Counterfeits', schema: REPORT })))

phase('Capsules')
const capsules = await workflow('design-fidelity-capsules', { splits: ['training', 'validation'], algoDir: ALGO, tag: 'v0', seeded: true, epsilons: [0, 0.05, 0.15] })

phase('Measure')
const measured = await agent(`You measure version 0 of the algorithm and write ${OUT}/E1-E2-v0.md with its data files. You own ${OUT}/ and the state section of ${TOOLS}/README.md.
${RULES}

Capsules are under ${TESTS}/capsules/v0/. The child workflow reported: ${JSON.stringify(capsules)}

1. E1 (claim V1): run e1 for each capsule. Report missed and invented rates by type, recall and precision of ambiguity flags on the seeded variants net of clear artifacts, approver decisions for each design, at each approver error rate. Test H3 and H7 where the data allows and say where it does not.
2. E2 (claim V2): replay each capsule against the bank: baseline agent rows from E0, references, counterfeits, benign variants. Report, by obligation type and by source: survival, false-hold and localization rates with intervals. The headline detection number uses only real violations from agent runs that CI cleared.
3. H5: at a false-hold rate of at most 5%, is detection at least 50%? H2: does the held-out counterfeit kill rate of a check predict its detection of real violations, by the observation that the check reads? H9: do checks that pass the camouflage counterfeits detect more?
4. Every scoring run checks the proof invariants. A void run gives no number.
5. Write the loss attribution and name the largest term.
6. Report training rows in detail and validation as aggregates only.
State plainly each number that rests on fewer than 10 rows.`, { label: 'measure-v0', phase: 'Measure', schema: MEASURE })

phase('Review')
const review = await agent(`You review a measurement report. Read ${OUT}/E1-E2-v0.md, its data files and the code that produced them under ${TOOLS}/. Do not edit anything. Do not commit.
Try to refute each headline number: recompute it from the row data; check the denominator; check that counterfeits or references did not enter the headline detection number; check that the validation split appears only as aggregates; check that a prompt under ${ALGO}/prompts/ is not fitted to named corpus items; check that the approver simulation cannot see more than the design record allows. Give evidence for each finding.`, { label: 'review-v0', phase: 'Review', schema: FINDINGS })

let fixed = null
if (review && review.findings.length > 0) {
  fixed = await agent(`Resolve these review findings on the version 0 measurements. You own ${TOOLS}/, ${TESTS}/ and ${OUT}/.
${RULES}
${review.findings.map((f, i) => `${i + 1}. [${f.severity}] ${f.claim}\n   Evidence: ${f.evidence}\n   Fix: ${f.fix}`).join('\n')}
Reproduce each finding first. Fix the real ones, rerun the affected measurements and correct ${OUT}/E1-E2-v0.md. Do not weaken an invariant or the audit. Report one line for each finding: fixed, not reproduced, or open with the reason.`, { label: 'fix-v0', phase: 'Review', schema: REPORT })
}

return { built, items: items.length, capsules, measured, findings: review ? review.findings.length : null, fixed }
