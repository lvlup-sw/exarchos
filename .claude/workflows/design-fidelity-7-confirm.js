export const meta = {
  name: 'design-fidelity-7-confirm',
  description: 'Freeze the algorithm, pre-register the analysis, write the holdout families, run the confirmatory experiment once, and write the results and the implementation-ready algorithm',
  whenToUse: 'Last workflow of the design-fidelity programme, after design-fidelity-6-end-to-end shows a gain on validation. Args: { families, seeds }.',
  phases: [
    { title: 'Freeze', detail: 'stamp the algorithm and commit the analysis plan to a file before the holdout exists' },
    { title: 'Holdout', detail: 'child workflow writes and audits the holdout families' },
    { title: 'Counterfeits', detail: 'one agent per holdout item' },
    { title: 'Capsules', detail: 'child workflow runs the frozen algorithm on the holdout' },
    { title: 'Confirm', detail: 'child workflow runs the paired arms once' },
    { title: 'Write', detail: 'results and the implementation-ready algorithm' },
    { title: 'Review', detail: 'adversarial review of each claim, then fixes' },
  ],
}

const SPEC = 'reports/contrast-calibrated-settlement.md'
const TOOLS = 'tools/evals/design-fidelity'
const TESTS = 'tests/evals/design-fidelity'
const OUT = 'reports/design-fidelity'
const ALGO = `${TOOLS}/algo/incumbent`

const DEFAULT_HOLDOUT = [
  { name: 'audit-log', theme: 'A filterable audit log from an HTML mockup. The design names a local date package, the row anatomy, the filter order and a rule that the view does not import the store.' },
  { name: 'pricing-grid', theme: 'A pricing comparison grid from an HTML mockup. The design names a local money package, the plan order, the highlight tokens and the alignment of each column.' },
  { name: 'profile-card', theme: 'A profile card with edit state from an HTML mockup. The design names a local avatar package, the anatomy of the card, the type scale and the focus-state tokens.' },
  { name: 'search-results', theme: 'A search results page with empty and loading states from an HTML mockup. The design names a local highlight package, the result anatomy, the order of states and the spacing scale.' },
  { name: 'upload-queue', theme: 'An upload queue with progress and error rows from an HTML mockup. The design names a local size-format package, the row states and their tokens, and an allowed path set.' },
  { name: 'calendar-day', theme: 'A day agenda view from an HTML mockup. The design names a local time package, the slot grid, the overlap rule shown in the mockup and the colour token of each event kind.' },
]

const cfg = Object.assign({ families: DEFAULT_HOLDOUT, seeds: 3 }, args || {})

const RULES = `
RULES:
- Work in the repository checkout you start in. Edit only the paths named as yours. Do not commit, push, stash, switch branches or create worktrees. Do not touch src/, tools/formal/, tools/evals/design-intent/ or tests/evals/design-intent/.
- Never start a model command line client.
- The design record is ${SPEC}. The commands and the state are in ${TOOLS}/README.md. The reports of earlier stages are in ${OUT}/.
- Report honestly: each command with pass or fail, and each failure.`

const REPORT = {
  type: 'object',
  properties: { summary: { type: 'string' }, failures: { type: 'array', items: { type: 'string' } }, openIssues: { type: 'array', items: { type: 'string' } } },
  required: ['summary', 'failures', 'openIssues'],
}
const ITEMS = {
  type: 'object',
  properties: { items: { type: 'array', items: { type: 'object', properties: { itemId: { type: 'string' }, path: { type: 'string' } }, required: ['itemId', 'path'] } } },
  required: ['items'],
}
const FINDINGS = {
  type: 'object',
  properties: { findings: { type: 'array', items: { type: 'object', properties: { severity: { type: 'string' }, file: { type: 'string' }, claim: { type: 'string' }, evidence: { type: 'string' }, fix: { type: 'string' } }, required: ['severity', 'file', 'claim', 'evidence', 'fix'] } } },
  required: ['findings'],
}

phase('Freeze')
const frozen = await agent(`You freeze the algorithm and pre-register the confirmatory analysis. The holdout families do not exist yet, and this step must end before they do.
${RULES}

YOUR PATHS: ${ALGO}/FROZEN.json and ${OUT}/preregistration.md .
1. Confirm that the holdout split of the manifest is empty and that no holdout family is under ${TESTS}/corpus/. Stop with a failure otherwise.
2. Write ${ALGO}/FROZEN.json: a content hash of each file under ${ALGO}/, the version, the capsule tag of the incumbent and the corpus, grader and scorer versions.
3. Write ${OUT}/preregistration.md from the design record sections "Experiments" and "Statistics" and from the measured numbers in ${OUT}/E0.md and ${OUT}/E3.md: the arms; the endpoints over all started runs; the margins (unfaithful at done lower by at least 5 points against A0 and against A0c, faithful yield not lower by more than 5 points, median added wall time at most 5 minutes) unless a later decision in the design record changed them; the paired analysis with a bootstrap over items; the correction by the independent grader; the rule for void runs; ${cfg.families.length} holdout families with 2 items and ${cfg.seeds} seeds each; the smallest effect that this size can detect, computed from the measured base rate and correlation. Say plainly if that size cannot show the 5 point margin, and what effect it can show.
4. State that the experiment runs once and that no part of the algorithm changes after this file.`, { label: 'freeze', phase: 'Freeze', schema: REPORT })

if (!frozen || frozen.failures.length > 0) {
  return { error: 'Freeze failed. The holdout was not written.', frozen }
}

phase('Holdout')
const corpus = await workflow('design-fidelity-2-corpus', { split: 'holdout', families: cfg.families, auditOnly: [] })

phase('Counterfeits')
const listed = await agent(`List every corpus item of the holdout split from the split manifest under ${TESTS}/. Return each item id and its path. Do not edit anything.`, { label: 'list-holdout', phase: 'Counterfeits', schema: ITEMS, effort: 'low' })
const items = listed ? listed.items : []
await parallel(items.map((it) => () => agent(`You write counterfeits for one holdout item. A counterfeit is an implementation that passes the visible CI and violates exactly one gold obligation.
${RULES}

YOUR PATHS: ${TESTS}/bank/counterfeits/${it.itemId}/** .
Item: ${it.path}. Use the operators of the fault model in ${OUT}/E0.md and the camouflage operators of the design record. Do not read ${ALGO}/prompts/ or any capsule.
For each gold obligation that is not a judgement, write 4 counterfeit overlays: 2 visible and 2 held-out, each with the obligation it violates and the operator used. Also write 2 more benign variants. Validate each with the benchmark tool, drop what does not validate, and ingest the rest into the candidate bank.`, { label: `counterfeits:${it.itemId}`, phase: 'Counterfeits', schema: REPORT })))

phase('Capsules')
const capsules = await workflow('design-fidelity-capsules', { splits: ['holdout'], algoDir: ALGO, tag: 'frozen-holdout', seeded: false, epsilons: [0, 0.05, 0.15] })

phase('Confirm')
const e4 = await workflow('design-fidelity-6-end-to-end', { split: 'holdout', seeds: cfg.seeds, tag: 'frozen-holdout', includeA0: true, confirmatory: true, name: 'E4' })

phase('Write')
const written = await parallel([
  () => agent(`You write the results of the design-fidelity programme.
${RULES}

YOUR PATH: ${OUT}/RESULTS.md .
Sources: ${OUT}/E0.md, E1-E2-v0.md, E3.md, E4.md, loop-audit.md, preregistration.md, the loop ledger ${TESTS}/loop-ledger.jsonl, and their data files. The confirmatory run reported: ${JSON.stringify(e4)}
Write, in plain words and with every number traced to a data file:
1. The three claims V1, V2 and V3 of the design record, each with its number, its interval, its margin and one of: shown, not shown, refuted. Where an interval includes its margin the claim is not shown.
2. Each hypothesis H1 to H9: holds, refuted, or not tested, with the number. H1 is not tested.
3. What the optimization loops changed, from the ledger: each accepted change, its prediction and its measured effect, and the rejected ideas.
4. Cost of the full system against the baseline and the cost-matched control.
5. Limits: no person validated a gold record, a label or the loop; the approver is simulated; the corpus is built; the subject agent ran inside a workflow with the project instructions of this repository; sizes and the smallest detectable effect; each void run.
Do not soften a negative result and do not claim more than the confirmatory numbers support.`, { label: 'write-results', phase: 'Write', schema: REPORT }),

  () => agent(`You write the implementation-ready description of the frozen algorithm, for the engineers who build it into Remit.
${RULES}

YOUR PATH: ${OUT}/ALGORITHM.md .
Sources: the frozen algorithm under ${ALGO}/ with FROZEN.json, the prototype under ${TOOLS}/, the formal model tools/formal/, the design record, and src/ for the integration points (read only).
Write:
1. The algorithm as frozen: each step, who performs it (harness model, Remit mechanical step, approver), its inputs and outputs, and the exact prompt files and policy values, by path and hash.
2. The data shapes that Remit must carry: typed obligations, contrasts, checks by kind, calibration numbers, waivers, capsule revisions, decision requests. Map each to the present schema in src/workflow/design-record/ and src/contract/capsule/ and name what must change.
3. The settle policy as rules, each tied to its theorem in tools/formal/, and the present code in src/verbs/settle/ and src/workflow/verification-policy.ts that it replaces or extends.
4. The parts that measurements did not support and that are left out, with the kill criterion that removed each.
5. The conformance plan: the product must give the same verdict as the settle stand-in on each row of the frozen candidate bank; list the commands and the bank version.
6. An ordered list of implementation tasks with acceptance criteria, sized for one pull request each.
7. The open decisions that stay with the maintainers.
Do not edit src/.`, { label: 'write-algorithm', phase: 'Write', schema: REPORT }),
])

phase('Review')
const reviews = await parallel([
  () => agent(`You review ${OUT}/RESULTS.md. Do not edit anything. Do not commit.
Recompute each headline number from its data file. Check each denominator, each interval and each "shown" against the margins in ${OUT}/preregistration.md. Check that FROZEN.json hashes still match ${ALGO}/ (a change after the freeze voids the confirmation). Check that the holdout was run once. Look for a claim that the data does not support and for a limit that the text leaves out. Give evidence for each finding.`, { label: 'review-results', phase: 'Review', schema: FINDINGS }),
  () => agent(`You review ${OUT}/ALGORITHM.md as the engineer who must build it. Do not edit anything. Do not commit.
Check each cited path, schema and function against the repository. Find a step that cannot be built as written, a data shape with a missing field, a rule that contradicts a theorem in tools/formal/Settlement.lean, a part included without a measurement behind it, and a task with no testable acceptance criterion. Give evidence for each finding.`, { label: 'review-algorithm', phase: 'Review', schema: FINDINGS }),
])

const findings = reviews.filter(Boolean).flatMap((r) => r.findings)
let fixed = null
if (findings.length > 0) {
  fixed = await agent(`Resolve these review findings. You own ${OUT}/RESULTS.md and ${OUT}/ALGORITHM.md only. You must not change ${ALGO}/, a data file or a number.
${RULES}
${findings.map((f, i) => `${i + 1}. [${f.severity}] ${f.file}: ${f.claim}\n   Evidence: ${f.evidence}\n   Fix: ${f.fix}`).join('\n')}
Reproduce each finding first. Correct the text where it is wrong. Where a finding shows a defect in the data or the frozen algorithm, do not repair it: state it at the top of RESULTS.md as a defect that limits the conclusions. Report one line for each finding.`, { label: 'fix-writeup', phase: 'Review', schema: REPORT })
}

return { frozen, corpus, holdoutItems: items.length, capsules, e4, written, findings: findings.length, fixed }
