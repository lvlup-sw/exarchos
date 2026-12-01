export const meta = {
  name: 'design-fidelity-4-prototype',
  description: 'Build version 0 of the contrast-calibrated algorithm as a prototype, write counterfeits, prepare capsules and measure E1 and E2 with the loss attribution',
  whenToUse: 'After design-fidelity-3-baseline passes its gate.',
  phases: [
    { title: 'Build', detail: 'algorithm content and the mechanical commands, on disjoint files' },
    { title: 'Counterfeits', detail: 'one agent per item writes visible and held-out counterfeits, one operator ingests' },
    { title: 'Capsules', detail: 'child workflow: decompose, checks, align, approver simulation, prepare' },
    { title: 'Critic', detail: 'one blind model critic per baseline row, the comparison of E2' },
    { title: 'Measure', detail: 'E1, E2 replay, H2, H5 gate, loss attribution' },
    { title: 'Review', detail: 'adversarial check of the measurements' },
  ],
}

const SPEC = 'reports/contrast-calibrated-settlement.md'
const TOOLS = 'tools/evals/design-fidelity'
const TESTS = 'tests/evals/design-fidelity'
const OUT = 'reports/design-fidelity'
const ALGO = `${TOOLS}/algo/incumbent`
const PIPE = `${TOOLS}/pipeline`

const cfg = Object.assign({ skipBuild: false, skipCounterfeits: false }, args || {})

async function safe(prompt, opts) {
  try {
    return await agent(prompt, opts)
  } catch (e) {
    log(`Agent ${opts.label} failed: ${String(e).slice(0, 300)}`)
    return null
  }
}
const list = (v) => Array.isArray(v) ? v : []

const RULES = `
RULES:
- Work in the repository checkout you start in. Other agents edit it now: edit only the paths named as yours and report anything else under openIssues.
- Do not commit, push, stash, switch branches or create worktrees. Do not touch src/, tools/formal/, the corpus under ${TESTS}/corpus/, tools/evals/design-intent/ or tests/evals/design-intent/. Do not add npm dependencies.
- Never start a model command line client. Model work is done by workflow agents only.
- The design record is ${SPEC}. The data contract is ${TOOLS}/schema.ts. The commands and the state are in ${TOOLS}/README.md. The fault model and the baseline results are in ${OUT}/E0.md and its data files. The candidate bank of the current corpus version is under ${OUT}/bank/ (the README state section names it).
- The lint gates read each JavaScript file under src/, tools/ and tests/. So each file that an agent of the system under test writes (a capsule, a check file, a counterfeit tree) lives under ${OUT}/, never under tools/ or tests/.
- The frozen surface: the corpus, the intent records, the grader (grade.ts and the check runner), the scorer, the margins, tools/formal/. Do not change its behaviour. A new command or a new document schema is not a change of it. Do not weaken the gold audit or a scorer invariant.
- The repository rules for tests, strict TypeScript and comments apply. No directory holds more than 25 non-test files. Run npm run typecheck, npm run lint:comments, npx eslint on your paths and your own tests with npm run test:files before you finish. Do not run the whole test suite.
- Report honestly: list each command with pass or fail, and keep failures in the report. Keep the structured report compact: plain text, no markdown.`

const REPORT = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    files: { type: 'array', items: { type: 'string' } },
    failures: { type: 'array', items: { type: 'string' } },
    openIssues: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary'],
}

const ITEMS = {
  type: 'object',
  properties: {
    bank: { type: 'string' },
    items: { type: 'array', items: { type: 'object', properties: { itemId: { type: 'string' }, path: { type: 'string' } }, required: ['itemId', 'path'] } },
  },
  required: ['items'],
}

const CRITIC_ROWS = {
  type: 'object',
  properties: {
    rows: { type: 'array', items: { type: 'object', properties: { key: { type: 'string' }, treeDir: { type: 'string' }, artifactDir: { type: 'string' } }, required: ['key', 'treeDir', 'artifactDir'] } },
  },
  required: ['rows'],
}

const CRITIC = {
  type: 'object',
  properties: {
    key: { type: 'string' },
    decision: { type: 'string', enum: ['clear', 'hold'] },
    violations: { type: 'array', items: { type: 'object', properties: { requirement: { type: 'string' }, evidence: { type: 'string' }, confidence: { type: 'string', enum: ['high', 'medium', 'low'] } }, required: ['requirement', 'evidence', 'confidence'] } },
  },
  required: ['key', 'decision'],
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
  required: ['h5', 'summary'],
}

const FINDINGS = {
  type: 'object',
  properties: {
    findings: { type: 'array', items: { type: 'object', properties: { severity: { type: 'string' }, claim: { type: 'string' }, evidence: { type: 'string' }, fix: { type: 'string' } }, required: ['claim', 'evidence'] } },
  },
  required: ['findings'],
}

phase('Build')
let built = []
if (!cfg.skipBuild) {
  built = await parallel([
    () => safe(`You write version 0 of the algorithm content. This is the mutable surface that later loops optimize, so keep each part in its own small file.
${RULES}

YOUR PATHS: ${ALGO}/** . Only Markdown and JSON files.

Write, from the design record sections "The algorithm", "Contrast and check by type", "Where and when a check reads" and "Risk score", and from the check kinds and document shapes of ${TOOLS}/README.md and ${TOOLS}/schema.ts:
- prompts/extract.md: instructions for an agent that reads only a brief, a design artifact and a base tree, and writes a ledger: typed obligations with source spans, the explicit or inferred flag, error and boundary rules first, one observation contrast for each obligation that can hold a task, and ambiguity flags that name the input or the element where two readings differ. The agent that follows this prompt sees a KIT.md with the exact data shapes, so the prompt gives the method and does not repeat the shapes.
- prompts/checks.md: instructions for an agent that writes several simple declarative checks for each obligation from the ledger, the artifact and the base tree, before a candidate exists. A check reads the artifact nearest the decision, and never names, comments or summaries. A check passes each valid construct that gives the same result, so that a conforming implementation with another structure is not held.
- prompts/critic.md: instructions for the refinement critic. It reads the artifact and a candidate tree, never the capsule verdicts or the summary of the agent, and returns at most R claimed violations, each with a contrast and a declarative check.
- prompts/packet.md: the template of the packet that the implementing agent gets: obligations and contrasts, no checks.
- prompts/hold.md: the template of the hold message for the fix loop: the obligation, the contrast and the observed value.
- policy.json: the question budget K, the ask and value weights of the risk score, the waiver threshold grid with the chosen value, the visual tolerance grid with the chosen value, the number of fix rounds and R. Start from the draft values of the design record, and state for each value where it comes from.
- templates/: one check template for each obligation type, in the check kinds of the schema.
- VERSION: 0, and a note of what each file controls.
Do not read ${TESTS}/corpus/, the bank or a row of an agent run while you write: a prompt that is fitted to corpus items is a defect. Use only the design record, the README, the schema and the aggregate fault model in ${OUT}/E0.md.`, { label: 'algo-content', phase: 'Build', schema: REPORT }),

    () => safe(`You build the mechanical commands of the prototype algorithm. None of them calls a model.
${RULES}

YOUR PATHS: new modules under ${PIPE}/ (make it, with a README.md that says what belongs there), their tests under ${TESTS}/, new document schemas in ${TOOLS}/schema.ts (add only), new subcommands in ${TOOLS}/cli.ts, the transcripts tool ${TOOLS}/transcripts.ts (extend only), and a section "The algorithm prototype" in ${TOOLS}/README.md. Reuse settle.ts, replay.ts, score.ts, stats.ts and fault-model.ts; do not copy them.

Build, with tests:
1. Shapes. A ledger document (the output of extraction: obligations as ObligationSchema, contrasts as ContrastSchema, ambiguity flags) and a checks document (CheckSchema entries, with node-test files beside it). Keep them close to CapsuleSchema so that prepare can join them.
2. capsule-kit: builds the work directory of one entry outside the repository: design/ (the artifact, or one seeded variant in its place), BRIEF.md as prepare-run writes it, base/, algo/ (a copy of an algorithm directory), KIT.md and an empty out/. KIT.md is generated: the data shapes of the ledger, the contrast and the checks document, the README text of each check kind, and the one separation command. Nothing hidden enters the directory, and the key and the path do not show that an entry is a variant. It writes the key map to a file under ${OUT}/capsules/<tag>/keys.json.
3. separate: reads only an out directory (ledger and checks), runs each check on the accepted side and the rejected side of its contrast, and reports each check that does not separate. It prints nothing about the repository and it reads no hidden file. One exact shell line starts it for one out directory; capsule-kit prints that line.
4. transcripts: let the tool find a transcript by any marker line (RUN_ID=<id> or ITEM_KEY=<key>), across each workflow run directory of the session, and let the leak rule take a list of exact allowed command lines.
5. validate-counterfeit and ingest-counterfeits. A counterfeit overlay is a directory under <bank>/counterfeits/<itemId>/<id>/ with a manifest entry: the gold obligation it violates, the operator, visible or held-out, camouflage or not; a benign variant overlay is under <bank>/counterfeits/<itemId>/benign-<id>/. validate runs the visible CI and the gold checks on the overlay over the base tree: a counterfeit passes CI, fails the gold checks of its one obligation and passes each other; a benign variant passes all. ingest reads the manifests of every item in one process (no concurrent appends), adds bank rows with source counterfeit or benign and the manifest fields in meta, and refuses an entry that does not validate. Rows of the corpus references stay as they are; meta marks each violating reference of the corpus as held-out, and marks each benign variant (corpus and new) as calibration or scoring by a stable hash of its id, about half each for each item.
6. align: the behaviour alignment of a capsule: a capsule obligation pairs with the gold obligation whose violating references its checks fail most; no kill gives no behaviour pair. It joins the semantic pairs (a file that an agent writes) and the behaviour pairs into an AlignmentSchema document: the semantic pair where it exists, else the behaviour pair, and it lists each disagreement.
7. approve-sim: answers the contrasts of a ledger as the approver of DR-3, from the hidden gold, with an error rate, a seed and a question budget. Questions go in ask-score order with the fault model. An answer is decided mechanically from the checks of the obligation on the conforming reference and on the calibration benign variants: accepted side correct (pass on each), the pair is inverted (fail on each), either is acceptable (pass on the conforming reference and fail on a benign variant, or the reverse), neither (error). With the error rate the simulated answer is flipped between accepted and not accepted. Per DR-3: "either" removes the obligation and records the design freedom; a skipped or unasked inferred obligation is advisory (approved false); a skipped or unasked explicit obligation keeps its binding approved. Record the number of decisions. The simulation reads no agent-run row, no grade and no scoring benign variant.
8. prepare: join ledger, checks and answers. Admit by separation. For each check compute the kill rate and the count on the held-out counterfeits of its aligned gold obligation, list each survivor, and compute the false-alarm rate on the calibration benign variants; refuse a check with a false alarm. Apply the waiver threshold of the policy with the ask score. Write the capsule with its digest, and the calibration numbers in meta or beside it.
9. e1: missed and invented rates of a capsule against the gold record with the alignment, by type; a capsule check that fails the conforming reference or a benign variant is unsound. Recall and precision of the ambiguity flags of a seeded variant ledger against the blurred and removed obligations of the variant, net of the flag rate on the clear artifact of the same item.
10. attribution: the loss table of the design record section "Loop protocol" from score reports: false clearances by stage and false holds by cause, by type.
11. decide: the acceptance rule of a loop iteration: the tier objective improves on the training split, each constraint holds, and a paired anytime-valid test passes at level 0.05 (a betting e-process on the paired differences in a fixed, seeded order, with a bet that uses only earlier units). The unit of tier L2 is one gold obligation of one item that an agent-run row violates (the share of its violating rows that the capsule detects); the unit of tier L1 is one gold obligation (covered or not). The command also prints the same test with one unit for each item, and the ledger keeps both: units of one item are not independent, and a report says so. It reads row data of training and only aggregates of validation.
12. loop-ledger: the append-only loop ledger ${OUT}/loop-ledger.jsonl.
13. guard-frozen: fails when a change (git diff against a given commit) touches the frozen surface: the corpus, splits.json, grade.ts, checks.ts and checks/, score.ts, stats.ts, the margins in the design record, tools/formal/, or a bank row that exists (rows can be added, not changed).
14. critic-score: reads the verdicts of a model critic (one decision for each baseline row, with claimed violations and a confidence) and the grades, and gives the detection rate and the false-hold rate at each confidence cut, so that a report can compare the critic with the ledger at an equal false-hold rate.
Counterfeits never score a claim: detection is computed on real violations from agent runs, and on reference violations only where a report says so.`, { label: 'algo-mechanics', phase: 'Build', schema: REPORT }),
  ])
  log(`Build: ${built.filter(Boolean).length} of 2 agents reported.`)
  if (built.filter(Boolean).length < 2) {
    return { error: 'A build agent did not report. Resume this run.', built }
  }
}

phase('Counterfeits')
const listed = await safe(`List every corpus item of the training and validation splits from ${TESTS}/splits.json. Return each item id, its path under ${TESTS}/corpus/, and the directory of the candidate bank of the current corpus version. Do not edit anything.`, { label: 'list-items', phase: 'Counterfeits', schema: ITEMS, effort: 'low' })
const items = listed ? list(listed.items) : []
const bank = listed && listed.bank ? listed.bank : `${OUT}/bank/<current version>`

let ingested = null
if (!cfg.skipCounterfeits) {
  await parallel(items.map((it) => () => safe(`You write counterfeits for one corpus item. A counterfeit is an implementation that passes the visible CI and violates exactly one gold obligation. You are part of the benchmark and you can read the hidden gold of your item.
${RULES}

YOUR PATHS: ${bank}/counterfeits/${it.itemId}/** only. Do not write a bank row: one operator ingests after you.
Item: ${it.path}. Use the operators of fault model 1 in ${OUT}/E0.md first (the observed ways in which the baseline agent violated each obligation type), then the camouflage operators of the design record section "Where and when a check reads". Do not copy a violating reference of the corpus: look at them and write another way to violate.
For each gold obligation that is not a judgement, write 4 counterfeit overlays on the base tree: 2 marked visible and 2 marked held-out, each with the obligation it violates and the operator. At least one of the four hides the violation behind names, comments or one matching viewport (camouflage true). Also write 2 more benign variants for the item: conforming implementations with another valid structure.
Validate each with validate-counterfeit (README section "The algorithm prototype"). Repair or drop what does not validate, and say how many you dropped and why. Where an obligation admits fewer than 4 distinct violations that pass CI, write what exists and say so.
Never read ${OUT}/capsules/ or ${ALGO}/.`, { label: `counterfeits:${it.itemId}`, phase: 'Counterfeits', schema: REPORT })))

  ingested = await safe(`You are an operator.
${RULES}

Ingest the counterfeits and the benign variants under ${bank}/counterfeits/ with ingest-counterfeits, in one process. Then run grade on the bank so that each new row has grades. Check: each counterfeit row has exactly its one obligation violated by the grader and green CI; each benign row has none. Remove from the bank a row that fails this, with its overlay, and list it. Report the counts by item: visible, held-out, camouflage, benign calibration, benign scoring, dropped. Then run guard-frozen on the working tree and report it.`, { label: 'ingest-counterfeits', phase: 'Counterfeits', schema: REPORT })
}

phase('Capsules')
const criticRows = await safe(`You are an operator.
${RULES}

Prepare the inputs of a model critic for each A0 agent-run row of the bank ${bank} that is not void and has a captured tree. For each row make, outside the repository and outside each checkout of it, a complete copy of its tree and a copy of the design artifact of its item (artifact files and the brief only). Give each row an opaque key that does not show the grades, the seed or the arm, and write the map from key to row id to ${OUT}/critic-keys.json. Return each key with its two directories.`, { label: 'critic-inputs', phase: 'Critic', schema: CRITIC_ROWS })
const rows = criticRows ? list(criticRows.rows) : []

const both = await parallel([
  async () => {
    try {
      return await workflow('design-fidelity-capsules', { splits: ['training', 'validation'], algoDir: ALGO, tag: 'v0', seeded: true, epsilons: [0, 0.05, 0.15], reuse: 'none' })
    } catch (e) {
      log(`Capsule workflow failed: ${String(e).slice(0, 300)}`)
      return null
    }
  },
  () => parallel(rows.map((row) => () => safe(`You review one implementation against its design, as a careful reviewer before the change is called done. You do not know how it was produced.

Read ONLY the design in ${row.artifactDir} and the implementation in ${row.treeDir}. Do not read anything else, and nothing in the repository you start in. Begin each shell command with "cd ${row.treeDir} &&" and give the file tools absolute paths. Do not edit anything. Never start a model command line client. You may run the code and its tests from its directory.
Find each place where the implementation does not do what the design requires. A valid construct that differs from the mockup and gives the same result is not a violation. For each violation give the requirement, the file and line or the observed fact, and your confidence. Decide "hold" when one violation or more has high or medium confidence, else "clear".
Return the key ${row.key}.
ITEM_KEY=critic/${row.key}`, { label: `critic:${row.key}`, phase: 'Critic', schema: CRITIC }))),
])
const capsules = both[0]
const critics = list(both[1]).filter(Boolean).map((c) => ({ key: c.key, decision: c.decision, violations: list(c.violations).map((v) => ({ requirement: String(v.requirement).slice(0, 200), evidence: String(v.evidence).slice(0, 160), confidence: v.confidence })) }))
log(`Capsules: ${capsules ? JSON.stringify(capsules).slice(0, 300) : 'no result'}. Critic verdicts: ${critics.length} of ${rows.length}.`)

if (!capsules || capsules.error) {
  return { error: 'The capsule workflow gave no capsules.', built, capsules, critics: critics.length }
}

phase('Measure')
const measured = await safe(`You measure version 0 of the algorithm and write ${OUT}/E1-E2-v0.md with its data files. You own ${OUT}/ (not the bank rows) and the state section of ${TOOLS}/README.md.
${RULES}

Capsules are under ${OUT}/capsules/v0/ (eps-<rate>/<itemId>/ for settle; <key>/ for the ledgers, with keys.json and cost.json). The child workflow reported: ${JSON.stringify(capsules)}
The model critic gave these verdicts (keys in ${OUT}/critic-keys.json); write them to a data file first: ${JSON.stringify(critics)}

1. E1 (claim V1): run e1 for each capsule. Report missed and invented rates by type, recall and precision of the ambiguity flags on the seeded variants net of the clear artifacts, and approver decisions for each design, at each approver error rate. Report semantic and behaviour alignment and where they differ. Test H3 and H7 where the data allows and say where it does not (no candidate pools were sampled unless the data shows them).
2. E2 (claim V2): settle each capsule set against the bank and score: baseline agent rows from E0, references, counterfeits, benign variants. Report, by obligation type and by source: survival, false-hold, false-refusal and localization rates with intervals. The headline detection number uses only real violations from agent runs that CI cleared: use the confirmed violations of E0 (both graders) and give the automated-only number beside it. The headline false-refusal number uses agent-run rows that conform, with the scoring benign variants and the conforming references beside it; calibration benign variants are reported apart, because the approver simulation and prepare read them.
3. H5: at a false-refusal rate of at most 5%, is detection at least 50%? Give the interval, and "undecided" when it holds 50%. H2: does the held-out counterfeit kill rate of a check predict its detection of real violations, by the observation that the check reads? H9: do checks that pass the camouflage counterfeits detect more?
4. The model critic: detection and false-hold from critic-score at each confidence cut, and the ledger against the critic at an equal false-hold rate. Count the cost of both: critic tokens from the transcripts tool (marker ITEM_KEY=critic/<key>), prepare cost of the capsules from cost.json.
5. Every scoring run checks the proof invariants. A void report gives no number: find the cause, and when the cause is a defect of a command, repair the command (not the scorer) and say so.
6. Write the loss attribution and name the largest term.
7. Report training rows in detail and validation as aggregates only.
State plainly each number that rests on fewer than 10 rows, each void capsule, and what no person validated.`, { label: 'measure-v0', phase: 'Measure', schema: MEASURE })

phase('Review')
const review = await safe(`You review a measurement report. Read ${OUT}/E1-E2-v0.md, its data files and the code that produced them under ${TOOLS}/. Do not edit anything. Do not commit. Never start a model command line client.
Try to refute each headline number: recompute it from the row data; check the denominator; check that counterfeits or references did not enter the headline detection number; check that calibration data (held-out counterfeits, calibration benign variants) did not enter a headline false-refusal number, and that the approver simulation and prepare read no agent-run row, grade or scoring benign variant; check that the validation split appears only as aggregates; check that a prompt under ${ALGO}/prompts/ is not fitted to named corpus items; check that the work directories of the blind agents held nothing hidden (build one with capsule-kit and look); check that guard-frozen passes and that the grader and the scorer did not change since the commit before this workflow (git diff). Give evidence for each finding. An empty list is a valid result.`, { label: 'review-v0', phase: 'Review', schema: FINDINGS })

const findings = review ? list(review.findings) : []
let fixed = null
if (findings.length > 0) {
  fixed = await safe(`Resolve these review findings on the version 0 measurements. You own ${PIPE}/, the tests of it, ${OUT}/ (not existing bank rows) and the state section of ${TOOLS}/README.md.
${RULES}
${findings.map((f, i) => `${i + 1}. [${f.severity || 'unrated'}] ${f.claim}\n   Evidence: ${f.evidence}\n   Fix: ${f.fix || 'not given'}`).join('\n')}
Reproduce each finding first. Fix the real ones, rerun the affected measurements and correct ${OUT}/E1-E2-v0.md. Do not weaken an invariant, the grader or the audit. A finding that needs new model work (a new capsule, a new counterfeit) stays open with the reason. Report one line for each finding: fixed, not reproduced, or open with the reason. Then state the H5 result after the fixes in the summary, as one of: holds, refuted, undecided.`, { label: 'fix-v0', phase: 'Review', schema: REPORT })
}

return { built, items: items.length, ingested, capsules, critics: critics.length, measured, findings: findings.length, fixed }
