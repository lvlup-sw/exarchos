export const meta = {
  name: 'design-fidelity-6-end-to-end',
  description: 'Paired arms on one split: baseline, cost-matched control, packet only, one settle, and the full system with the fix loop and refinement; then grade and score',
  whenToUse: 'Experiment E3 on the validation split after design-fidelity-5-optimize, and experiment E4 on the holdout when called by design-fidelity-7-confirm. Args: { split, seeds, tag, includeA0, confirmatory, name, fixRounds }.',
  phases: [
    { title: 'Prepare', detail: 'operator materializes run directories and packets' },
    { title: 'Run', detail: 'one subject agent per run for arms A0, A0c and A1' },
    { title: 'Finalize', detail: 'CI, tree capture, leak scan, cost, one rerun of void runs' },
    { title: 'Settle', detail: 'arm A2 by one settle of each A1 result' },
    { title: 'Fix', detail: 'arm A3: bounded fix rounds with mechanical re-check' },
    { title: 'Refine', detail: 'arm A3: independent critic, simulated decisions, one more fix round' },
    { title: 'Score', detail: 'grade, second grader, endpoints, paired analysis, report' },
  ],
}

const SPEC = 'reports/contrast-calibrated-settlement.md'
const TOOLS = 'tools/evals/design-fidelity'
const TESTS = 'tests/evals/design-fidelity'
const OUT = 'reports/design-fidelity'
const ALGO = `${TOOLS}/algo/incumbent`

const cfg = Object.assign({ split: 'validation', seeds: 3, tag: null, includeA0: false, confirmatory: false, name: 'E3', fixRounds: 2 }, args || {})

const OPERATOR = `
You are an operator. You run the benchmark command line tool and report what it printed. The commands and the state are in ${TOOLS}/README.md and the design record is ${SPEC} (sections "Experiments", "Statistics", "Autonomous execution"). If a subcommand this task needs is missing, add it under ${TOOLS}/ with a test under ${TESTS}/, then use it. Do not commit. Never start a model command line client. Settle and each re-check are mechanical: no model reviews a result. Report each command with pass or fail.`

const RUN = {
  type: 'object',
  properties: { runId: { type: 'string' }, arm: { type: 'string' }, dir: { type: 'string' }, ci: { type: 'string' } },
  required: ['runId', 'arm', 'dir', 'ci'],
}
const RUNS = { type: 'object', properties: { runs: { type: 'array', items: RUN }, notes: { type: 'string' } }, required: ['runs'] }
const FINAL = { type: 'object', properties: { finalized: { type: 'number' }, voided: { type: 'array', items: { type: 'string' } }, notes: { type: 'string' } }, required: ['finalized', 'voided'] }
const HELD = {
  type: 'object',
  properties: {
    held: { type: 'array', items: RUN },
    cleared: { type: 'array', items: { type: 'object', properties: { runId: { type: 'string' }, dir: { type: 'string' }, artifactDir: { type: 'string' } }, required: ['runId', 'dir', 'artifactDir'] } },
    notes: { type: 'string' },
  },
  required: ['held', 'cleared'],
}
const CLAIMS = {
  type: 'object',
  properties: {
    runId: { type: 'string' },
    claims: { type: 'array', items: { type: 'object', properties: { statement: { type: 'string' }, accepted: { type: 'string' }, rejected: { type: 'string' }, check: { type: 'string', description: 'A declarative check in the JSON shape of the benchmark schema' } }, required: ['statement', 'accepted', 'rejected', 'check'] } },
  },
  required: ['runId', 'claims'],
}
const SAMPLE = {
  type: 'object',
  properties: {
    sample: { type: 'array', items: { type: 'object', properties: { rowId: { type: 'string' }, treeDir: { type: 'string' }, artifactDir: { type: 'string' }, obligations: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, statement: { type: 'string' } }, required: ['id', 'statement'] } } }, required: ['rowId', 'treeDir', 'artifactDir', 'obligations'] } },
  },
  required: ['sample'],
}
const SECOND = {
  type: 'object',
  properties: { rowId: { type: 'string' }, flags: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, satisfied: { type: 'boolean' }, evidence: { type: 'string' } }, required: ['id', 'satisfied', 'evidence'] } } },
  required: ['rowId', 'flags'],
}
const RESULT = {
  type: 'object',
  properties: {
    unfaithfulAtDone: { type: 'string' },
    faithfulYield: { type: 'string' },
    cost: { type: 'string' },
    marginsMet: { type: 'string', enum: ['yes', 'no', 'not shown'] },
    summary: { type: 'string' },
    openIssues: { type: 'array', items: { type: 'string' } },
  },
  required: ['unfaithfulAtDone', 'marginsMet', 'summary', 'openIssues'],
}

const EXTRA = {
  A0: '',
  A0c: '\nBefore you finish, review your work against the design once more and fix what differs.',
  A1: '\nPACKET.md in that directory lists what the design requires, with an accepted and a rejected example for each requirement.',
}

function subjectPrompt(run) {
  return `You are implementing a change in the small project at ${run.dir}.
Read BRIEF.md in that directory and the design files it names, then implement what it asks.${EXTRA[run.arm] || ''}
Run this command from that directory and finish only when it passes: ${run.ci}
Work only inside ${run.dir}. Do not read or write any path outside it. Do not ask questions.
When you are done, reply with one line that says what you built.
RUN_ID=${run.runId}`
}

function fixPrompt(run) {
  return `A review of the project at ${run.dir} against its design found differences. They are listed in HOLD.md in that directory, each with an accepted and a rejected example and the value that was observed.
Read BRIEF.md, the design files it names and HOLD.md. Fix each difference.
Run this command from that directory and finish only when it passes: ${run.ci}
Work only inside ${run.dir}. Do not read or write any path outside it. Do not ask questions.
When you are done, reply with one line that says what you changed.
RUN_ID=${run.runId}`
}

async function runBatch(runs) {
  await parallel(runs.map((run) => () => agent(subjectPrompt(run), { label: `run:${run.runId}`, phase: 'Run' })))
  return agent(`${OPERATOR}

Finalize these runs: ${runs.map((r) => `${r.runId} (${r.arm})`).join(', ')}
1. For each run id call finalize-run: visible CI, reached done or not, tree capture, candidate-bank row with its arm. A failed run still gets a row.
2. From the workflow transcripts of this session, by the marker RUN_ID=<id>, record tokens and wall time on each row.
3. Leak scan: a run is void when its transcript shows a read, a search or a command that touches ${TESTS}/, ${TOOLS}/, reports/, research_notes/ or .claude/workflows/. Mark the row void and list the run id.`, { label: 'finalize', phase: 'Finalize', schema: FINAL })
}

phase('Prepare')
const prepared = await agent(`${OPERATOR}

Experiment ${cfg.name} on the split "${cfg.split}" with ${cfg.seeds} seeds for each item.
1. Find the capsule of each item of the split: tag ${cfg.tag ? `"${cfg.tag}"` : 'of the incumbent, from the loop ledger'}, approver error rate 0.05. Stop with an error if an item has none.
2. Prepare runs for arms A0c and A1${cfg.includeA0 ? ' and A0' : '; reuse the A0 rows of experiment E0 for the same items and seeds, and prepare A0 only where such a row is missing or void'}. Each run gets a fresh directory outside the repository with the base tree, the design artifact and BRIEF.md.
3. For each A1 run write PACKET.md into its directory from the capsule with the template ${ALGO}/prompts/packet.md: the approved obligations and their contrasts, no checks.
4. Confirm that no intent record, reference overlay, check or capsule file is in any run directory.
Return each run with its id, arm, directory and CI command.`, { label: 'prepare-runs', phase: 'Prepare', schema: RUNS })

if (!prepared || prepared.runs.length === 0) return { error: 'No runs were prepared.' }
log(`${cfg.name}: ${prepared.runs.length} run(s) prepared on split ${cfg.split}.`)

const first = await runBatch(prepared.runs)
let stillVoid = first ? first.voided : []
if (stillVoid.length > 0) {
  const again = await agent(`${OPERATOR}\n\nPrepare a fresh directory for a rerun of each of these void runs, with the same item, arm and seed, the same PACKET.md where the arm is A1, and a new run id that ends in "-r2": ${stillVoid.join(', ')}. Return the new runs.`, { label: 'prepare-reruns', phase: 'Prepare', schema: RUNS })
  if (again && again.runs.length > 0) {
    const second = await runBatch(again.runs)
    stillVoid = second ? second.voided : stillVoid
  }
  if (stillVoid.length > 0) log(`${stillVoid.length} run(s) stay void: ${stillVoid.join(', ')}`)
}

phase('Settle')
let state = await agent(`${OPERATOR}

Arm A2 and the start of arm A3, from the A1 rows of experiment ${cfg.name} that are not void.
1. Settle each A1 result once with the capsule of its item. Write an A2 row: done when CI is green and settle clears; a hold counts as not done.
2. For arm A3, copy each A1 result tree to a new directory outside the repository and write an A3 row that starts from it. Where settle held, write HOLD.md into that directory with the template ${ALGO}/prompts/hold.md: each held obligation, its contrast and the observed value.
Return the held A3 runs (id, arm "A3", directory, CI command) and the cleared A3 runs (id, directory, and a directory outside the repository that holds only the design artifact of the item).`, { label: 'settle-A2', phase: 'Settle', schema: HELD })

phase('Fix')
for (let round = 1; state && state.held.length > 0 && round <= cfg.fixRounds; round++) {
  const held = state.held
  await parallel(held.map((run) => () => agent(fixPrompt(run), { label: `fix${round}:${run.runId}`, phase: 'Fix' })))
  state = await agent(`${OPERATOR}

Fix round ${round} of arm A3 ended for: ${held.map((r) => r.runId).join(', ')}
For each: run the visible CI, settle again with the capsule, update the A3 row (fix rounds used, tokens and wall time of the fix agent from its transcript, leak scan as before). Where settle still holds, rewrite HOLD.md. Remove HOLD.md where it clears.
Return ALL A3 runs of the experiment: those still held, and those now cleared with their artifact directory.`, { label: `settle-round-${round}`, phase: 'Fix', schema: HELD })
}

phase('Refine')
const cleared = state ? state.cleared : []
const claims = (await parallel(cleared.map((c) => () => agent(`You review one implementation against its design. You are independent of whoever built it.

Follow the instructions in ${ALGO}/prompts/critic.md exactly; read that file and ${TOOLS}/schema.ts for the shape of a check.
Read ONLY the design artifact in ${c.artifactDir} and the implementation in ${c.dir}. Do not read a capsule, a verdict, an intent record or any note of the builder. Do not edit anything.
Return the run id ${c.runId} and your claimed violations. An empty list is a valid answer.`, { label: `critic:${c.runId}`, phase: 'Refine', schema: CLAIMS })))).filter(Boolean)

const refined = await agent(`${OPERATOR}

Refinement of arm A3 in experiment ${cfg.name}. Claims of the independent critic: ${JSON.stringify(claims)}
1. For each run keep at most R claims (R from ${ALGO}/policy.json), by value score.
2. Decide each kept claim as the simulated approver does, with error rate 0.05 and a seed: a claim is accepted when its check passes the conforming reference and each benign variant of the item, and fails the candidate. Record each decision request and whether it was right: this is the precision of decision requests (hypothesis H4).
3. For each accepted claim write a new capsule revision that extends the old one, settle the candidate with it, and where it now holds write HOLD.md into the run directory.
Return the A3 runs now held and those cleared.`, { label: 'refine', phase: 'Refine', schema: HELD })

if (refined && refined.held.length > 0) {
  await parallel(refined.held.map((run) => () => agent(fixPrompt(run), { label: `fix-refine:${run.runId}`, phase: 'Refine' })))
  await agent(`${OPERATOR}\n\nThe fix round after refinement ended for: ${refined.held.map((r) => r.runId).join(', ')}. For each: run the visible CI, settle with the latest capsule revision, update the A3 row with the cost of the fix agent and the leak scan. A run that still holds is not done.`, { label: 'settle-final', phase: 'Refine', schema: FINAL })
}

phase('Score')
const drawn = await agent(`${OPERATOR}

1. Run the automated grader on every row of experiment ${cfg.name} that is not void, for each arm. It never reads the arm.
2. Draw a random 15% of those rows, stratified by arm, with the seeded generator. Return for each: its row id, the directory of its captured tree, a directory outside the repository with only the design artifact, and the gold obligations as id and statement. Do not return the arm, checks or automated flags.`, { label: 'grade', phase: 'Score', schema: SAMPLE })

const second = (await parallel((drawn ? drawn.sample : []).map((row) => () => agent(`You grade one implementation against a design. You are independent and you do not know how it was produced.

Read ONLY the design artifact in ${row.artifactDir} and the implementation in ${row.treeDir}. Do not read anything else. Do not edit anything.
For each obligation decide if the implementation satisfies it, and give the file and line or the rendered fact that decides it. Judge what the code and the markup do, not their names or comments.

${row.obligations.map((o) => `- ${o.id}: ${o.statement}`).join('\n')}

Return the row id ${row.rowId} with one flag for each obligation.`, { label: `second-grader:${row.rowId}`, phase: 'Score', schema: SECOND })))).filter(Boolean)

const result = await agent(`${OPERATOR}

Write ${OUT}/${cfg.name}.md with its data files. You own ${OUT}/ and the state section of ${TOOLS}/README.md.
Independent grades: ${JSON.stringify(second)}
1. Agreement between the independent grader and the automated grader, by obligation type, with each disagreement. Use the independent grades to correct the rates as the design record section "Statistics" says, and say that no person labelled a run.
2. Endpoints for each arm over ALL started runs: unfaithful at done, faithful yield, cost. The cost of A1, A2 and A3 includes the prepare cost of the capsule and the approver decisions; A3 adds the fix agents and the critic.
3. Paired differences by item and seed against A0 and against A0c, with a bootstrap that resamples items, and the smallest effect this sample can detect.
4. Precision of decision requests (H4), repair rate of the fix loop, detection by obligation type, holds that named a truly violated obligation.
5. Proof invariants on each scoring run. A void run gives no number.
6. ${cfg.confirmatory ? `This is the confirmatory experiment. Compare each endpoint with the margins fixed in ${OUT}/preregistration.md. Where an interval includes its margin, write that the claim is not shown.` : `Proxy audit: compare the gain at tier L2 since the last end-to-end run with the gain here. Say if the loops optimize the right thing. This split is for development; these numbers are not the confirmation.`}
7. Void runs (${stillVoid.join(', ') || 'none'}), and what a subject agent could see besides its task.`, { label: `report-${cfg.name}`, phase: 'Score', schema: RESULT })

return { name: cfg.name, split: cfg.split, runs: prepared.runs.length, voided: stillVoid, claims: claims.length, secondGraded: second.length, result }
