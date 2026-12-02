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

const cfg = Object.assign({ stage: 'freeze', outcome: 'confirmed', families: DEFAULT_HOLDOUT, seeds: 3, secondGradeShare: 0.5, e4: null }, args || {})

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

if (cfg.outcome === 'no-headroom') {
  const FACTS = `
STATE OF THE PROGRAMME (check each point against the files; where a file disagrees, the file wins and you say so):
- Workflows 1 to 3 ran: the foundation, the corpus, and the baseline experiment E0. Workflows 4 to 7 and the capsules workflow in .claude/workflows/ are drafts that never ran. No algorithm prototype exists: no directory ${TOOLS}/algo/ and no ${TOOLS}/pipeline/, no FROZEN.json, no preregistration.md, no loop ledger, no report E1, E2, E3 or E4, no holdout family.
- E0 (${OUT}/E0.md, ${OUT}/E0-regrade.md): the baseline arm, 48 runs on the 16 items of the explicit stratum. The gate of DR-9 failed.
- ${OUT}/corpus-revision.md: one corpus revision with a rule fixed before a dense run existed. git log shows the order of the commits.
- ${OUT}/E0-dense-pilot.md: the baseline arm, 18 runs on the 6 dense items. The pilot rule gave Stop. By that rule no second revision follows, and the prototype stage and the end-to-end stage do not run.
- DR-9 of the design record forbids only the end-to-end stage when the headroom gate fails. The stricter stop (no prototype stage) comes from corpus-revision.md. Say this plainly: E1 and E2 on the reference counterfeits of the bank were never run, and the decision to run them stays with the maintainers.
- An agent orchestrated each step with no person in the loop. No person read a gold record, an audit, a grade, a report or this decision.
- The Lean model in tools/formal/ was built and checked on this machine with lake build.`

  phase('Write')
  const wrote = await parallel([
    () => safe(`You write the results of the design-fidelity programme. The programme stopped at its headroom gate. Your report must say so in its first paragraph.
${RULES}
${FACTS}

YOUR PATH: ${OUT}/RESULTS.md .
Sources: the design record, tools/formal/README.md, research_notes/design-intent-prior-art.md, ${OUT}/E0.md, E0-regrade.md, E0-dense-pilot.md, corpus-revision.md, corpus-audit.md, E0-subject-context.md, each data file beside them, ${TOOLS}/README.md, and git log of this branch.
Write in plain words (Simple English: short sentences, active voice, one meaning for each word). Trace each number to a data file by name. Recompute each headline number from its data file before you write it.
1. The result in at most six sentences: what ran, what the baseline agent did, why the programme stopped, and what that means for the algorithm (not validated, and not refuted: it never ran).
2. The three claims V1, V2 and V3 of the design record. Mark each one shown, not shown or refuted, by the decision rules of the design record and of corpus-revision.md, with the margin that the design record registered for it. An experiment that did not run gives not shown, with the reason. Do not mark a claim refuted when no experiment tested it.
3. Each hypothesis H1 to H9 of the design record: holds, refuted, undecided or not tested, with the number and the experiment, by its own kill criterion. H1 and H8 are not tested.
4. Each gate and kill criterion of the runbook table of the design record, in order, and what happened at it. Include the corpus revision and the pilot rule.
5. The baseline measurement, as tables for the explicit stratum and the dense stratum: runs, runs at done, CI green, void runs, unfaithful at done by the automated grader, by the independent grader and confirmed by the two, each with its interval; the same by obligation type; agreement of the two graders; tokens, wall time and tool calls for one run. Give the pooled number beside them and say what a pooled number over two strata does and does not mean.
6. Each thing that the graders did not agree on and what it shows: the gold check defect of E0 and its repair, and the judgement obligation that the independent grader marked violated in the dense pilot (a layout failure that no rated gold obligation covers). Say what the second case means for the claim that the baseline agent left no unfaithful change.
7. What exists and can be used again: the benchmark tool and its commands, the corpus by stratum and split, the gold audit numbers, the candidate banks by version, the scorer invariants and the Lean theorems that they name.
8. Sizes: what the measured rates allow and what a later study needs, from the sizes section of each report.
9. Limits, as a plain list. No person validated a gold record, a label, a grade, an audit or a decision; name each place where the design record asked for a person and what stood in for the person. Agents wrote and audited each item. The dense stratum was added after the first baseline result and was built to hold the target failure. The corpus is small and synthetic. Requirements of the artifacts that no gold obligation covers, with the counts by auditor from corpus-audit.md. One model and one harness; what each subject agent could see besides its task. A usage limit interrupted E0, and what was done. Eighteen runs do not exclude a rate of 10%. Each void run. The 77 MB derived file that one commit of the branch holds.
10. Open decisions for the maintainers, as questions and not as advice: for example a corpus of real handoffs, a weaker or cheaper agent, E1 and E2 on reference counterfeits, or closing the programme.
Do not soften the negative result. Do not claim that the algorithm fails: no experiment ran it. Do not claim that agents are faithful in general: the result holds for this agent, this harness and these handoffs.`, { label: 'write-results', phase: 'Write', schema: REPORT }),

    () => safe(`You write the description of the contrast-calibrated settlement algorithm for the engineers of Remit. The algorithm is specified and its settle policy has a formal model. It was never prototyped, optimized, frozen or validated. Your first section must say so, and must say that no measurement supports building it.
${RULES}
${FACTS}

YOUR PATH: ${OUT}/ALGORITHM.md .
Sources: the design record (the chosen approach, DR-1 to DR-10, the technical design, the integration points), tools/formal/ with its README and Settlement.lean, ${TOOLS}/ with its README (the benchmark holds stand-ins for some parts: typed checks by kind, the graders, the settle command with a gold capsule, the scorer invariants), the reports in ${OUT}/, "reports/Remit design contract policy engine.md" (the policy engine that issue 2349 tracks; say where this algorithm meets it), .remit/knowledge/semantic-plane.context.yaml, and src/ for the integration points (read only).
Write in plain words (Simple English):
1. Status: one table with a row for each part of the algorithm and the columns designed, modelled in Lean, built as a benchmark stand-in, measured, validated. Then the result of the baseline in three sentences and what it means: on the handoffs that were measured, the failure that the algorithm targets did not occur at a rate that an experiment of this size can lower.
2. The algorithm as designed: each step P0 to P8, who performs it (harness model, Remit mechanical step, approver), its inputs and its outputs. For each step say what exists in the benchmark by path and what exists only in the design record. Cite no prompt file or policy value that does not exist.
3. The data shapes that Remit must carry: typed obligations, contrasts, checks by kind, calibration numbers, waivers, capsule revisions, decision requests. Map each one to the present schema in src/ (find the design record and capsule contract modules) and name what must change. Cite each path and symbol only after you opened it.
4. The settle policy as rules, each tied to its theorem in tools/formal/Settlement.lean by name, the scorer invariant that checks it, and the present code in src/ that it replaces or extends.
5. What the measurements support, part by part. A part with no measurement behind it is listed as unproven. No part is recommended. The measured facts are few: the baseline rates, the agreement of the graders, and what the gold audit shows about the check kinds of the benchmark (those checks come from the gold record, and the algorithm must derive its own).
6. What a product must build that the benchmark did not need: counterfeits and benign variants at prepare time with no gold record, a real approver, continuing the same agent in the fix loop.
7. Conditions before a build: a set of handoffs on which the baseline agent leaves 10% or more unfaithful changes at done, measured with the headroom command; then the staged experiments E1 to E4. Name the draft workflows that hold that plan and say that they never ran.
8. The implementation tasks in order, for the case that the maintainers decide to build with no validation: each one sized for one pull request, with an acceptance criterion that a test can decide, and each one marked unproven. Include the conformance plan: the product gives the same verdict as the settle stand-in on each row of a candidate bank; name the commands and the bank version.
9. The open decisions that stay with the maintainers.
Do not edit src/. Do not write that the algorithm works, and do not write that it fails.`, { label: 'write-algorithm', phase: 'Write', schema: REPORT }),
  ])

  phase('Review')
  const checks = await parallel([
    () => safe(`You review ${OUT}/RESULTS.md. Do not edit anything. Do not commit. Never start a model command line client.
${FACTS}
Recompute each number of the report from its data file in ${OUT}/ and from the bank that the report names. Check each denominator and each interval. Check each mark (shown, not shown, refuted, holds, not tested) against the decision rule of the design record ${SPEC} and of ${OUT}/corpus-revision.md. Check with git log that corpus-revision.md was committed before the first commit that holds a dense family. Look for: a claim that the data does not support, in either direction (the algorithm called refuted or called promising; the agent called faithful in general); a softened negative result; a limit that the text leaves out; a place where the design record asked for a person and the report does not say that no person did it. Give evidence for each finding. An empty list is a valid result.`, { label: 'review-results', phase: 'Review', schema: FINDINGS }),
    () => safe(`You review ${OUT}/ALGORITHM.md as the engineer who must build from it. Do not edit anything. Do not commit. Never start a model command line client.
${FACTS}
Open each cited path, symbol, command and theorem name and check that it exists and says what the text says. Find: a part that the text recommends or calls proven with no measurement behind it (compare with ${OUT}/E0.md and ${OUT}/E0-dense-pilot.md, and with ${OUT}/RESULTS.md when it exists); a cited file that does not exist; a step that differs from the design record ${SPEC} with no reason given; a rule that contradicts a theorem in tools/formal/Settlement.lean; a data shape with a missing field; a task with no acceptance criterion that a test can decide; a sentence that says the algorithm works or that it fails. Give evidence for each finding. An empty list is a valid result.`, { label: 'review-algorithm', phase: 'Review', schema: FINDINGS }),
  ])

  const found = checks.filter(Boolean).flatMap((r) => list(r.findings))
  let repaired = null
  if (found.length > 0) {
    repaired = await safe(`Resolve these review findings. You own ${OUT}/RESULTS.md and ${OUT}/ALGORITHM.md only. You must not change a command, a data file, a gold record or a number in a data file.
${RULES}
${FACTS}
${found.map((f, i) => `${i + 1}. [${f.severity || 'unrated'}] ${f.file || ''}: ${f.claim}\n   Evidence: ${f.evidence}\n   Fix: ${f.fix || 'not given'}`).join('\n')}
Reproduce each finding first. Correct the text where it is wrong. Where a finding is wrong, leave the text and say why. Where a finding shows a defect in the data, do not repair it: state it at the top of RESULTS.md as a defect that limits the conclusions. Report one line for each finding.`, { label: 'fix-writeup', phase: 'Review', schema: REPORT })
  }
  return { stage: 'write', outcome: cfg.outcome, written: wrote, reviewers: checks.filter(Boolean).length, findings: found, fixed: repaired }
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
