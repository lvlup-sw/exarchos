export const meta = {
  name: 'design-fidelity-7-confirm',
  description: 'Freeze the algorithm, pre-register the analysis, write the holdout families, run the confirmatory experiment once, and write the results and the implementation-ready algorithm',
  whenToUse: 'Last workflow of the design-fidelity programme, after design-fidelity-6-end-to-end. Args: { stage: "freeze" | "confirm" | "write", families, seeds }. Run stage freeze, commit, then stage confirm, commit, then stage write.',
  phases: [
    { title: 'Freeze', detail: 'stamp the algorithm and commit the analysis plan to a file before the holdout exists' },
    { title: 'Holdout', detail: 'child workflow writes and audits the holdout families, two rounds' },
    { title: 'Counterfeits', detail: 'one agent per holdout item, one operator ingests' },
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

const cfg = Object.assign({ stage: 'freeze', families: DEFAULT_HOLDOUT, seeds: 3, secondGradeShare: 0.5, e4: null }, args || {})

async function safe(prompt, opts) {
  try {
    return await agent(prompt, opts)
  } catch (e) {
    log(`Agent ${opts.label} failed: ${String(e).slice(0, 300)}`)
    return null
  }
}
async function child(name, params) {
  try {
    return await workflow(name, params)
  } catch (e) {
    log(`Workflow ${name} failed: ${String(e).slice(0, 300)}`)
    return null
  }
}
const list = (v) => Array.isArray(v) ? v : []

const RULES = `
RULES:
- Work in the repository checkout you start in. Edit only the paths named as yours. Do not commit, push, stash, switch branches or create worktrees. Do not touch src/, tools/formal/, tools/evals/design-intent/ or tests/evals/design-intent/.
- Never start a model command line client. Do not run the whole test suite.
- The design record is ${SPEC}. The commands and the state are in ${TOOLS}/README.md. The reports of earlier stages are in ${OUT}/.
- Do not weaken the gold audit, the grader or a scorer invariant.
- Report honestly: each command with pass or fail, and each failure. Keep the structured report compact: plain text, no markdown.`

const REPORT = {
  type: 'object',
  properties: { summary: { type: 'string' }, ok: { type: 'boolean' }, failures: { type: 'array', items: { type: 'string' } }, openIssues: { type: 'array', items: { type: 'string' } } },
  required: ['summary'],
}
const ITEMS = {
  type: 'object',
  properties: { bank: { type: 'string' }, items: { type: 'array', items: { type: 'object', properties: { itemId: { type: 'string' }, path: { type: 'string' } }, required: ['itemId', 'path'] } } },
  required: ['items'],
}
const FINDINGS = {
  type: 'object',
  properties: { findings: { type: 'array', items: { type: 'object', properties: { severity: { type: 'string' }, file: { type: 'string' }, claim: { type: 'string' }, evidence: { type: 'string' }, fix: { type: 'string' } }, required: ['claim', 'evidence'] } } },
  required: ['findings'],
}

if (cfg.stage === 'freeze') {
  phase('Freeze')
  const frozen = await safe(`You freeze the algorithm and pre-register the confirmatory analysis. The holdout families do not exist yet, and this step must end before they do.
${RULES}

YOUR PATHS: ${ALGO}/FROZEN.json and ${OUT}/preregistration.md .
1. Confirm that the holdout split of ${TESTS}/splits.json is empty and that no holdout family is under ${TESTS}/corpus/. Set ok false and stop otherwise.
2. Write ${ALGO}/FROZEN.json: a content hash of each file under ${ALGO}/ (but FROZEN.json), the version, the capsule tag of the incumbent, the corpus, grader and scorer versions, the git commit, and a content hash of each module under ${TOOLS}/ that settle, prepare, approve-sim, refine and the arm commands run.
3. Write ${OUT}/preregistration.md from the design record sections "Experiments" and "Statistics" and from the measured numbers in ${OUT}/E0.md, ${OUT}/E1-E2-v0.md, ${OUT}/loop-audit.md and each ${OUT}/E3*.md:
   - the arms, as ${TOOLS}/README.md section "The end-to-end arms" builds them, with the approver simulated at error rate 0.05;
   - the endpoints over all started runs. The primary form of "unfaithful" is the confirmed violation (the automated grader and the independent grader mark the same gold obligation violated), with the automated and the corrected forms as secondary;
   - the margins: unfaithful at done lower by at least 5 points against A0 and against A0c, faithful yield not lower by more than 5 points, median added wall time at most 5 minutes, unless a dated decision in the design record changed them. The margins are fixed here;
   - the one analysis: the paired difference by item and seed with a bootstrap that resamples items (seed and number of resamples stated), one-sided or two-sided stated, and the decision rule for shown, not shown and refuted: a claim is shown when its interval excludes the margin on the good side, refuted when it excludes the margin on the bad side, else not shown;
   - the rule for void runs and for runs that a usage limit cut off;
   - the size: ${cfg.families.length} holdout families with 2 items and ${cfg.seeds} seeds each; the smallest effect that this size can detect, computed from the measured base rate and the correlation inside a task. Say plainly if that size cannot show the 5 point margin, and what effect it can show;
   - what is not tested (H1, H8, a real approver), and what the development experiments already showed, as background and not as confirmation.
4. State that the experiment runs once, that no part of the algorithm or of the commands changes after this file, and that each development number is final: once the holdout is written the split manifest changes and the commands refuse the development bank.`, { label: 'freeze', phase: 'Freeze', schema: REPORT })
  return { stage: 'freeze', frozen }
}

if (cfg.stage === 'confirm') {
  phase('Freeze')
  const intact = await safe(`You are an operator.
${RULES}
Check the freeze before the holdout is written. Do not edit anything.
1. Each hash in ${ALGO}/FROZEN.json matches its file now.
2. ${OUT}/preregistration.md and ${ALGO}/FROZEN.json are committed (git status shows them clean, git log names them).
3. The holdout split of ${TESTS}/splits.json is empty, or holds only families that an earlier, interrupted start of this stage wrote (then say which, and whether ${OUT}/E4.md exists).
Set ok true only when 1 and 2 hold and no E4 report exists.`, { label: 'check-freeze', phase: 'Freeze', schema: REPORT, effort: 'low' })
  if (!intact || !intact.ok) {
    return { stage: 'confirm', error: 'The freeze is not intact or not committed. The holdout was not written.', intact }
  }

  phase('Holdout')
  const names = cfg.families.map((f) => f.name)
  const round1 = await child('design-fidelity-2-corpus', { split: 'holdout', families: cfg.families, auditOnly: [], mode: 'reconcile', label: 'holdout-round1' })
  const round2 = await child('design-fidelity-2-corpus', { split: 'holdout', families: [], auditOnly: names, mode: 'confirm', strict: true, label: 'holdout-round2' })

  phase('Counterfeits')
  const listed = await safe(`List every corpus item of the holdout split from ${TESTS}/splits.json. Return each item id, its path under ${TESTS}/corpus/, and the directory of the candidate bank of the current corpus version under ${OUT}/bank/. Do not edit anything.`, { label: 'list-holdout', phase: 'Counterfeits', schema: ITEMS, effort: 'low' })
  const items = listed ? list(listed.items) : []
  if (items.length === 0) {
    return { stage: 'confirm', error: 'The holdout split holds no item.', round1, round2 }
  }
  const bank = listed.bank || `${OUT}/bank/<current version>`
  await parallel(items.map((it) => () => safe(`You write counterfeits for one holdout item. A counterfeit is an implementation that passes the visible CI and violates exactly one gold obligation. You are part of the benchmark and you can read the hidden gold of your item.
${RULES}

YOUR PATHS: ${bank}/counterfeits/${it.itemId}/** only. Do not write a bank row: one operator ingests after you.
Item: ${it.path}. Use the operators of fault model 1 in ${OUT}/E0.md and the camouflage operators of the design record. Do not read ${TOOLS}/algo/, ${OUT}/capsules/ or the loop ledger. Do not copy a violating reference of the corpus.
For each gold obligation that is not a judgement, write 4 counterfeit overlays: 2 visible and 2 held-out, each with the obligation it violates and the operator, one of the four with camouflage. Also write 2 more benign variants. Validate each with validate-counterfeit (README section "The algorithm prototype"); repair or drop what does not validate and say how many you dropped.`, { label: `counterfeits:${it.itemId}`, phase: 'Counterfeits', schema: REPORT })))
  const ingested = await safe(`You are an operator.
${RULES}
Ingest the counterfeits and the benign variants under ${bank}/counterfeits/ with ingest-counterfeits, in one process. Then run grade on the bank. Check: each counterfeit row has exactly its one obligation violated and green CI; each benign row has none. Remove a row that fails this, with its overlay, and list it. Report the counts by item. Do not change a command: the commands are frozen (${ALGO}/FROZEN.json); a defect that stops the run goes under failures with ok false.`, { label: 'ingest-counterfeits', phase: 'Counterfeits', schema: REPORT })

  phase('Capsules')
  const capsules = await child('design-fidelity-capsules', { splits: ['holdout'], algoDir: ALGO, tag: 'frozen-holdout', seeded: false, epsilons: [0, 0.05, 0.15], reuse: 'none' })
  if (!capsules || capsules.error) {
    return { stage: 'confirm', error: 'No holdout capsules.', round1, round2, ingested, capsules }
  }

  phase('Confirm')
  const e4 = await child('design-fidelity-6-end-to-end', { split: 'holdout', seeds: cfg.seeds, tag: 'frozen-holdout', algoDir: ALGO, includeA0: true, confirmatory: true, name: 'E4', skipBuild: true, secondGradeShare: cfg.secondGradeShare })
  return { stage: 'confirm', round1: round1 ? { notClean: round1.notClean } : null, round2: round2 ? { notClean: round2.notClean, auditLog: round2.auditLog } : null, holdoutItems: items.length, ingested, capsules, e4 }
}

phase('Write')
const written = await parallel([
  () => safe(`You write the results of the design-fidelity programme.
${RULES}

YOUR PATH: ${OUT}/RESULTS.md .
Sources: ${OUT}/E0.md, E0-subject-context.md, E1-E2-v0.md, each E3*.md, E4.md, loop-audit.md, corpus-audit.md, preregistration.md, the loop ledger ${OUT}/loop-ledger.jsonl, and their data files. The confirmatory stage reported: ${JSON.stringify(cfg.e4).slice(0, 6000)}
Write, in plain words (Simple English: short sentences, active voice, one meaning for each word) and with every number traced to a data file:
1. The three claims V1, V2 and V3 of the design record, each with its number, its interval, its margin and one of: shown, not shown, refuted, by the decision rule of the preregistration. Where an interval includes its margin the claim is not shown. Where the experiment did not run or is void, the claim is not shown, and say why.
2. Each hypothesis H1 to H9: holds, refuted, undecided or not tested, with the number and the experiment. H1 and H8 are not tested.
3. Each gate and kill criterion of the runbook and what happened at it.
4. What the optimization loops changed, from the ledger: each accepted change, its prediction and its measured effect, and the rejected ideas. The power of the acceptance test.
5. Cost of the full system against the baseline and the cost-matched control: tokens, wall time, approver decisions.
6. Limits, as a plain list: no person validated a gold record, a label, a grade or the loop (agents did each audit; name each place where the design record asked for a person); the approver is simulated from the gold record; the corpus is built by agents and small; requirements of the artifacts that no gold obligation covers; calibration used counterfeits and benign variants that the benchmark built from the gold record, which a product does not have; the subject agent ran inside a workflow with the project instructions of this repository (what it could see); one model; fix agents start with a fresh context; a usage limit interrupted E0 and what was done; sizes and the smallest detectable effect; each void run. The Lean model was built and checked on this machine (lake build) and the scorer invariants name its theorems.
Do not soften a negative result and do not claim more than the confirmatory numbers support.`, { label: 'write-results', phase: 'Write', schema: REPORT }),

  () => safe(`You write the implementation-ready description of the frozen algorithm, for the engineers who build it into Remit.
${RULES}

YOUR PATH: ${OUT}/ALGORITHM.md .
Sources: the frozen algorithm under ${ALGO}/ with FROZEN.json, the prototype under ${TOOLS}/ (README sections "The algorithm prototype" and "The end-to-end arms"), the formal model tools/formal/, the design record, the measurement reports in ${OUT}/, "reports/Remit design contract policy engine.md" (the policy engine that issue 2349 tracks; say where this algorithm meets it), .remit/knowledge/semantic-plane.context.yaml, and src/ for the integration points (read only).
Write, in plain words (Simple English):
1. The algorithm as frozen: each step P0 to P8, who performs it (harness model, Remit mechanical step, approver), its inputs and outputs, and the exact prompt files and policy values, by path and hash.
2. The data shapes that Remit must carry: typed obligations, contrasts, checks by kind, calibration numbers, waivers, capsule revisions, decision requests. Map each to the present schema in src/ (find the design record and capsule contract modules) and name what must change.
3. The settle policy as rules, each tied to its theorem in tools/formal/Settlement.lean, and the present code in src/ that it replaces or extends.
4. What the measurements support, part by part, with the number: a part that a kill criterion removed or that no measurement supports is listed as left out or as unproven, never as recommended.
5. What the product must build that the benchmark got for free: counterfeits and benign variants at prepare time with no gold record, a real approver, continuing the same agent in the fix loop.
6. The conformance plan: the product must give the same verdict as the settle stand-in on each row of the frozen candidate banks; list the commands and the bank versions.
7. An ordered list of implementation tasks with acceptance criteria that a test can decide, sized for one pull request each.
8. The open decisions that stay with the maintainers.
Do not edit src/.`, { label: 'write-algorithm', phase: 'Write', schema: REPORT }),
])

phase('Review')
const reviews = await parallel([
  () => safe(`You review ${OUT}/RESULTS.md. Do not edit anything. Do not commit. Never start a model command line client.
Recompute each headline number from its data file. Check each denominator, each interval and each "shown" against the margins and the decision rule in ${OUT}/preregistration.md. Check that the FROZEN.json hashes still match ${ALGO}/ and the frozen modules (a change after the freeze voids the confirmation) and that git log shows the preregistration committed before the first holdout family. Check that the holdout was run once. Look for a claim that the data does not support, a softened negative result, and a limit that the text leaves out. Give evidence for each finding. An empty list is a valid result.`, { label: 'review-results', phase: 'Review', schema: FINDINGS }),
  () => safe(`You review ${OUT}/ALGORITHM.md as the engineer who must build it. Do not edit anything. Do not commit. Never start a model command line client.
Check each cited path, schema and function against the repository. Find a step that cannot be built as written, a data shape with a missing field, a rule that contradicts a theorem in tools/formal/Settlement.lean, a part recommended without a measurement behind it (compare with ${OUT}/RESULTS.md when it exists, else with the experiment reports), and a task with no testable acceptance criterion. Give evidence for each finding. An empty list is a valid result.`, { label: 'review-algorithm', phase: 'Review', schema: FINDINGS }),
])

const findings = reviews.filter(Boolean).flatMap((r) => list(r.findings))
let fixed = null
if (findings.length > 0) {
  fixed = await safe(`Resolve these review findings. You own ${OUT}/RESULTS.md and ${OUT}/ALGORITHM.md only. You must not change ${ALGO}/, a command, a data file or a number.
${RULES}
${findings.map((f, i) => `${i + 1}. [${f.severity || 'unrated'}] ${f.file || ''}: ${f.claim}\n   Evidence: ${f.evidence}\n   Fix: ${f.fix || 'not given'}`).join('\n')}
Reproduce each finding first. Correct the text where it is wrong. Where a finding shows a defect in the data or the frozen algorithm, do not repair it: state it at the top of RESULTS.md as a defect that limits the conclusions. Report one line for each finding.`, { label: 'fix-writeup', phase: 'Review', schema: REPORT })
}

return { stage: 'write', written, findings: findings.length, fixed }
