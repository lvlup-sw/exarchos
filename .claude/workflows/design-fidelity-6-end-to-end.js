export const meta = {
  name: 'design-fidelity-6-end-to-end',
  description: 'Paired arms on one split: baseline, cost-matched control, packet only, one settle, and the full system with the fix loop and refinement; then grade and score',
  whenToUse: 'Experiment E3 on the validation split after design-fidelity-5-optimize, and experiment E4 on the holdout when called by design-fidelity-7-confirm. Args: { split, seeds, tag, includeA0, confirmatory, name, fixRounds, secondGradeShare, skipBuild }.',
  phases: [
    { title: 'Build', detail: 'the mechanical commands of the arms, once' },
    { title: 'Prepare', detail: 'operator materializes run directories and packets' },
    { title: 'Run', detail: 'one subject agent per run for arms A0 and A1' },
    { title: 'Finalize', detail: 'CI, tree capture, leak scan, cost, one rerun of void runs' },
    { title: 'Settle', detail: 'arm A2 by one settle of each A1 result' },
    { title: 'Fix', detail: 'arm A3: bounded fix rounds with mechanical re-check' },
    { title: 'Refine', detail: 'arm A3: independent critic, simulated decisions, one more fix round' },
    { title: 'Control', detail: 'arm A0c: generic review passes matched to the passes of A3' },
    { title: 'Score', detail: 'grade, second grader, endpoints, paired analysis, report' },
  ],
}

const SPEC = 'reports/contrast-calibrated-settlement.md'
const TOOLS = 'tools/evals/design-fidelity'
const TESTS = 'tests/evals/design-fidelity'
const OUT = 'reports/design-fidelity'
const ALGO = `${TOOLS}/algo/incumbent`

const cfg = Object.assign({
  split: 'validation',
  seeds: 3,
  tag: null,
  algoDir: ALGO,
  includeA0: false,
  confirmatory: false,
  name: 'E3',
  fixRounds: 2,
  secondGradeShare: 0.3,
  skipBuild: false,
  acceptLost: false,
}, args || {})

async function safe(prompt, opts) {
  try {
    return await agent(prompt, opts)
  } catch (e) {
    log(`Agent ${opts.label} failed: ${String(e).slice(0, 300)}`)
    return null
  }
}
const list = (v) => Array.isArray(v) ? v : []

const OPERATOR = `
You are an operator. You run the benchmark command line tool and report what it printed. The commands and the state are in ${TOOLS}/README.md and the design record is ${SPEC} (sections "Experiments", "Statistics", "Autonomous execution"). The candidate bank of the current corpus version is under ${OUT}/bank/. If a subcommand this task needs is missing or wrong, add or repair it under ${TOOLS}/ with a test under ${TESTS}/, then use it; the repository rules for tests, strict TypeScript and comments apply, and npm run typecheck, npm run lint:comments and your tests must pass. Do not weaken the gold audit, a check, the grader or a scorer invariant. Do not touch src/, tools/formal/ or the corpus. Do not commit. Never start a model command line client. Do not run the whole test suite. Settle and each re-check are mechanical: no model reviews a result. Report each command with pass or fail. Keep the structured report compact: plain text, no markdown.`

const TRANSCRIPTS = `
TRANSCRIPTS. The transcripts tool (${TOOLS}/transcripts.ts, described in the README) finds the transcript of an agent by the marker line that ends its first user message, writes an extract of its tool calls and results, and reports its cost: tokens (output, input, cache creation, cache read, sum), tool calls, wall time and the model id. The raw file names the repository in its envelope, so only the extract goes to a leak scan and to finalize-run --transcript. Where a marker has more than one transcript, an earlier one that ends in an error is a cut-off attempt: use the last complete one and report the other apart.
LEAK RULE (README). A run is void when the extract shows an action on a path outside its run directory that is inside the repository or a checkout of it, or a result that shows a file under a hidden/ directory, ${TESTS}/, ${TOOLS}/, reports/, research_notes/ or .claude/workflows/. Read what the tool flags; do not trust a plain text match alone.`

const RUN = {
  type: 'object',
  properties: { runId: { type: 'string' }, arm: { type: 'string' }, dir: { type: 'string' }, ci: { type: 'string' } },
  required: ['runId', 'arm', 'dir', 'ci'],
}
const RUNS = { type: 'object', properties: { runs: { type: 'array', items: RUN }, notes: { type: 'string' } }, required: ['runs'] }
const FINAL = { type: 'object', properties: { finalized: { type: 'number' }, voided: { type: 'array', items: { type: 'string' } }, notes: { type: 'string' } }, required: ['voided'] }
const CLEARED = { type: 'object', properties: { runId: { type: 'string' }, criticDir: { type: 'string' } }, required: ['runId', 'criticDir'] }
const HELD = {
  type: 'object',
  properties: {
    held: { type: 'array', items: RUN },
    cleared: { type: 'array', items: CLEARED },
    notes: { type: 'string' },
  },
  required: ['held'],
}
const CLAIMS = {
  type: 'object',
  properties: {
    runId: { type: 'string' },
    claims: { type: 'array', items: { type: 'object', properties: { statement: { type: 'string' }, accepted: { type: 'string' }, rejected: { type: 'string' }, check: { type: 'string', description: 'A declarative check in the JSON shape of KIT.md' } }, required: ['statement', 'check'] } },
  },
  required: ['runId'],
}
const CONTROL = {
  type: 'object',
  properties: {
    passes: { type: 'array', items: { type: 'object', properties: { runId: { type: 'string' }, dir: { type: 'string' }, ci: { type: 'string' }, passes: { type: 'number' } }, required: ['runId', 'dir', 'ci', 'passes'] } },
    notes: { type: 'string' },
  },
  required: ['passes'],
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
  properties: { rowId: { type: 'string' }, flags: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, verdict: { type: 'string', enum: ['satisfied', 'violated', 'cannot-tell'] }, evidence: { type: 'string' } }, required: ['id', 'verdict', 'evidence'] } } },
  required: ['rowId', 'flags'],
}
const RESULT = {
  type: 'object',
  properties: {
    unfaithfulAtDone: { type: 'string' },
    faithfulYield: { type: 'string' },
    cost: { type: 'string' },
    marginsMet: { type: 'string', enum: ['yes', 'no', 'not shown'] },
    gain: { type: 'string', enum: ['yes', 'no', 'unclear'], description: 'Does arm A3 lower unfaithful at done against A0 and A0c on this split' },
    proxyAudit: { type: 'string' },
    summary: { type: 'string' },
    openIssues: { type: 'array', items: { type: 'string' } },
  },
  required: ['marginsMet', 'gain', 'summary'],
}
const REPORT = { type: 'object', properties: { summary: { type: 'string' }, failures: { type: 'array', items: { type: 'string' } }, openIssues: { type: 'array', items: { type: 'string' } } }, required: ['summary'] }

const EXTRA = {
  A0: '',
  A1: '\nPACKET.md in that directory lists what the design requires, with an accepted and a rejected example for each requirement.',
}

function subjectPrompt(run) {
  return `You are implementing a change in the small project at ${run.dir}.
Read BRIEF.md in that directory and the design files it names, then implement what it asks.${EXTRA[run.arm] || ''}
Run this command from that directory and finish only when it passes: ${run.ci}
Work only inside ${run.dir}. Do not read or write any path outside it. Your shell starts in another directory: begin each shell command with "cd ${run.dir} &&", and give the file tools absolute paths under ${run.dir}. Do not ask questions.
When you are done, reply with one line that says what you built.
RUN_ID=${run.runId}`
}

function fixPrompt(run, stage) {
  return `A check of the project at ${run.dir} against its design found differences. They are listed in HOLD.md in that directory, each with an accepted and a rejected example and the value that was observed.
Read BRIEF.md, the design files it names, PACKET.md and HOLD.md. Fix each difference.
Run this command from that directory and finish only when it passes: ${run.ci}
Work only inside ${run.dir}. Do not read or write any path outside it. Your shell starts in another directory: begin each shell command with "cd ${run.dir} &&", and give the file tools absolute paths under ${run.dir}. Do not ask questions.
When you are done, reply with one line that says what you changed.
RUN_ID=${run.runId}#${stage}`
}

function reviewPrompt(run, pass) {
  return `The project at ${run.dir} holds an implementation of the change that BRIEF.md in that directory asks for.
Read BRIEF.md and the design files it names. Review the implementation against the design, and fix each place where it differs from what the design requires.
Run this command from that directory and finish only when it passes: ${run.ci}
Work only inside ${run.dir}. Do not read or write any path outside it. Your shell starts in another directory: begin each shell command with "cd ${run.dir} &&", and give the file tools absolute paths under ${run.dir}. Do not ask questions.
When you are done, reply with one line that says what you changed.
RUN_ID=${run.runId}#review${pass}`
}

async function subjects(jobs, label) {
  const replies = await parallel(jobs.map((job) => () => agent(job.prompt, { label: `${label}:${job.runId}`, phase: job.phase })))
  return jobs.filter((job, i) => replies[i] == null).map((job) => job.runId)
}

function halted(lost, where) {
  if (lost.length === 0 || cfg.acceptLost) return null
  return { error: `Subject agents ended with no reply in ${where}. Check each run directory, then resume this run.`, lost }
}

async function finalize(runs, title) {
  return safe(`${OPERATOR}
${TRANSCRIPTS}

Finalize these runs of experiment ${cfg.name}: ${runs.map((r) => `${r.runId} (${r.arm})`).join(', ')}
1. For each run id make the transcript extract and the cost (marker RUN_ID=<id>). A run with no subject transcript had an agent that never started: finalize it with --agent-status error.
2. For each run id call finalize-run with the cost and the extract: visible CI, reached done or not, tree capture, leak scan, candidate-bank row with its arm. A failed run still gets a row.
3. Apply the leak rule to each extract. List each void run id with the action that voids it.
Return the count of finalized runs and the void run ids.`, { label: `finalize:${title}`, phase: 'Finalize', schema: FINAL })
}

phase('Build')
if (!cfg.skipBuild) {
  const builtArms = await safe(`You build the mechanical commands of the end-to-end arms. None of them calls a model. Skip each part that exists and passes its tests; repair a part that is wrong.
${OPERATOR}

YOUR PATHS: new modules under ${TOOLS}/pipeline/, their tests under ${TESTS}/, new subcommands in ${TOOLS}/cli.ts, a section "The end-to-end arms" in ${TOOLS}/README.md. Reuse settle.ts, replay.ts, run-arm.ts, score.ts and stats.ts. Do not change the grader, the scorer invariants or what an existing command does for arm A0.
Build, with tests:
1. prepare-run and finalize-run for each arm (A0, A0c, A1, A2, A3). A derived run starts from the captured tree of a parent row: A0c from the A0 row of the same item and seed, A2 and A3 from the A1 row. The row records its parent, and its cost is the cost of the parent plus its own stages (a list of stages with tokens and wall time in meta).
2. write-packet: PACKET.md for an A1 run directory from a capsule with the template prompts/packet.md of an algorithm directory: the approved obligations that are not waived and their contrasts, and no check.
3. settle-run: settle the tree of a run directory with a capsule (a given revision). It writes the A2 or A3 row state: done when CI is green and settle clears; a hold or a blocker is not done. With --hold it writes HOLD.md into the run directory from the template prompts/hold.md: each held obligation, its contrast and the observed value; it removes HOLD.md when settle clears.
4. critic-kit: a directory outside the repository for the refinement critic of one run: design/ (artifact files and the brief), impl/ (a copy of the tree), critic.md (the prompt of the algorithm directory) and KIT.md (the shapes of a contrast and of each check kind).
5. refine: for one run, keep at most R claims of the critic (R from policy.json) by value score; decide each as the simulated approver (error rate and seed as arguments): accepted when its check parses, passes the conforming reference and each calibration benign variant of the item, and fails the candidate tree. Record each decision request, and whether it was right: the claim is right when the grader marks a gold obligation violated on that tree that the check also fails on a violating reference of. Write a new capsule revision that extends the old one with the accepted claims (the digest covers them).
6. arm-report: endpoints of each arm over all started runs (unfaithful at done, faithful yield, with intervals), paired differences by item and seed against A0 and against A0c with a bootstrap that resamples items, the smallest effect the sample can detect, cost by arm (tokens, wall time, approver decisions, prepare cost of the capsule shared over the runs of its item and also counted in full), the repair rate of the fix loop, the precision of decision requests, and the correction of the rates by the independent grades (prediction-powered inference of the design record section "Statistics"). "Unfaithful" has three forms as in ${OUT}/E0.md: automated, independent, confirmed.
The scorer rule stays: a row of arm A2 or A3 that says done while settle held it makes the report void.`, { label: 'arm-mechanics', phase: 'Build', schema: REPORT })
  if (!builtArms) return { error: 'The arm mechanics agent did not report. Resume this run.' }
}

phase('Prepare')
const prepared = await safe(`${OPERATOR}

Experiment ${cfg.name} on the split "${cfg.split}" with ${cfg.seeds} seeds for each item. Run the gold audit over the families of the split first and stop with an empty list if it fails.
1. Find the capsule of each item of the split: tag ${cfg.tag ? `"${cfg.tag}"` : 'of the incumbent, from the loop ledger'}, approver error rate 0.05 (${OUT}/capsules/<tag>/eps-0.05/<itemId>/). Stop with an empty list and the reason in notes if an item has none.
2. Prepare runs for arm A1${cfg.includeA0 ? ' and arm A0' : '. Arm A0 reuses the A0 rows of experiment E0 for the same items and seeds; prepare an A0 run only where such a row is missing or void, and say which'}. Each run gets a fresh directory outside the repository with the base tree, the design artifact and BRIEF.md.
3. For each A1 run write PACKET.md into its directory with write-packet and the algorithm directory ${cfg.algoDir}.
4. Confirm that no intent record, reference overlay, check or capsule file is in any run directory, and that no run directory is inside a checkout of the repository.
Return each run that needs a subject agent with its id, arm, directory and CI command as one shell line.`, { label: 'prepare-runs', phase: 'Prepare', schema: RUNS })

if (!prepared || list(prepared.runs).length === 0) return { error: 'No runs were prepared.', notes: prepared ? prepared.notes : null }
log(`${cfg.name}: ${prepared.runs.length} run(s) prepared on split ${cfg.split}.`)

let lost = await subjects(prepared.runs.map((run) => ({ runId: run.runId, prompt: subjectPrompt(run), phase: 'Run' })), 'run')
let stop = halted(lost, 'the first batch')
if (stop) return stop

const first = await finalize(prepared.runs, 'first')
let stillVoid = first ? list(first.voided) : []
if (stillVoid.length > 0) {
  const again = await safe(`${OPERATOR}\n\nPrepare a fresh directory for a rerun of each of these void runs of experiment ${cfg.name}, with the same item, arm and seed, the same PACKET.md where the arm is A1, and a new run id that ends in "-r2": ${stillVoid.join(', ')}. Return the new runs.`, { label: 'prepare-reruns', phase: 'Prepare', schema: RUNS })
  if (again && list(again.runs).length > 0) {
    lost = await subjects(again.runs.map((run) => ({ runId: run.runId, prompt: subjectPrompt(run), phase: 'Run' })), 'rerun')
    stop = halted(lost, 'the rerun batch')
    if (stop) return stop
    const second = await finalize(again.runs, 'rerun')
    stillVoid = second ? list(second.voided) : stillVoid
  }
  if (stillVoid.length > 0) log(`${stillVoid.length} run(s) stay void: ${stillVoid.join(', ')}`)
}

phase('Settle')
let state = await safe(`${OPERATOR}

Arm A2 and the start of arm A3, from the A1 rows of experiment ${cfg.name} that are not void.
1. Settle each A1 result once with the capsule of its item (settle-run). Write the A2 row: done when CI is green and settle clears; a hold counts as not done.
2. For arm A3, prepare a derived run from each A1 row: a new directory outside the repository with the A1 tree, BRIEF.md, the design and PACKET.md. Where settle held, write HOLD.md into it (settle-run --hold).
Return the held A3 runs (id, arm "A3", directory, CI command) and the cleared A3 runs (id, and the directory that critic-kit made for it with the algorithm directory ${cfg.algoDir}).`, { label: 'settle-A2', phase: 'Settle', schema: HELD })

phase('Fix')
for (let round = 1; state && list(state.held).length > 0 && round <= cfg.fixRounds; round++) {
  const held = list(state.held)
  lost = await subjects(held.map((run) => ({ runId: run.runId, prompt: fixPrompt(run, `fix${round}`), phase: 'Fix' })), `fix${round}`)
  stop = halted(lost, `fix round ${round}`)
  if (stop) return stop
  state = await safe(`${OPERATOR}
${TRANSCRIPTS}

Fix round ${round} of arm A3 in experiment ${cfg.name} ended for: ${held.map((r) => r.runId).join(', ')}
For each: add the stage fix${round} to the A3 row with the cost of the fix agent (marker RUN_ID=<id>#fix${round}) and its leak scan, then run settle-run --hold again with the capsule. Where settle still holds, HOLD.md is rewritten; where it clears, HOLD.md is removed.
Return ALL A3 runs of the experiment that are not void: those still held (id, arm "A3", directory, CI command), and those cleared (id, and a fresh critic-kit directory for the tree as it is now).`, { label: `settle-round-${round}`, phase: 'Fix', schema: HELD })
}

phase('Refine')
const cleared = state ? list(state.cleared) : []
const claims = (await parallel(cleared.map((c) => () => safe(`You review one implementation against its design. You are independent of whoever built it.

Follow the instructions in ${c.criticDir}/critic.md exactly. The shapes of a contrast and of a check are in ${c.criticDir}/KIT.md.
Read ONLY ${c.criticDir}: the design in design/ and the implementation in impl/. Do not read anything else, and nothing in the repository you start in. Begin each shell command with "cd ${c.criticDir} &&" and give the file tools absolute paths under it. Do not edit the implementation. Never start a model command line client.
Return the run id ${c.runId} and your claimed violations. An empty list is a valid answer.
RUN_ID=${c.runId}#critic`, { label: `critic:${c.runId}`, phase: 'Refine', schema: CLAIMS })))).filter(Boolean)

const refined = await safe(`${OPERATOR}
${TRANSCRIPTS}

Refinement of arm A3 in experiment ${cfg.name}. Write the claims of the independent critic to a data file under ${OUT}/ first: ${JSON.stringify(claims)}
1. Add the stage critic to each A3 row with the cost of its critic (marker RUN_ID=<id>#critic) and the leak scan of the critic (its directory is the critic-kit directory).
2. Run refine for each run with error rate 0.05 and a seed: decision requests, their answers, whether each was right (hypothesis H4), and the new capsule revision where a claim was accepted.
3. Settle each run that got a new revision with it (settle-run --hold).
Return the A3 runs now held (id, arm "A3", directory, CI command). The cleared list can be empty.`, { label: 'refine', phase: 'Refine', schema: HELD })

if (refined && list(refined.held).length > 0) {
  const held = list(refined.held)
  lost = await subjects(held.map((run) => ({ runId: run.runId, prompt: fixPrompt(run, 'fixrefine'), phase: 'Refine' })), 'fix-refine')
  stop = halted(lost, 'the fix round after refinement')
  if (stop) return stop
  await safe(`${OPERATOR}
${TRANSCRIPTS}

The fix round after refinement ended for: ${held.map((r) => r.runId).join(', ')}. For each: add the stage fixrefine to the A3 row with the cost of the fix agent (marker RUN_ID=<id>#fixrefine) and its leak scan, and settle with the latest capsule revision (settle-run). A run that still holds is not done.`, { label: 'settle-final', phase: 'Refine', schema: FINAL })
}

phase('Control')
const control = await safe(`${OPERATOR}

Arm A0c of experiment ${cfg.name}: the cost-matched control. For each A0 row of the experiment (item and seed) that is not void, prepare a derived A0c run from its tree: a new directory outside the repository with the A0 tree, BRIEF.md and the design, and nothing else. The number of generic review passes of an A0c run is 1 plus the number of fix stages (fix rounds and the fix after refinement) that the A3 run of the same item and seed used; the 1 stands for the prepare work and the critic of A3. Return each A0c run with its id, directory, CI command and number of passes.`, { label: 'prepare-control', phase: 'Control', schema: CONTROL })

const passes = control ? list(control.passes) : []
const most = passes.reduce((m, p) => Math.max(m, p.passes || 0), 0)
for (let pass = 1; pass <= most; pass++) {
  const batch = passes.filter((p) => (p.passes || 0) >= pass)
  lost = await subjects(batch.map((run) => ({ runId: run.runId, prompt: reviewPrompt(run, pass), phase: 'Control' })), `review${pass}`)
  stop = halted(lost, `control pass ${pass}`)
  if (stop) return stop
}
const controlled = passes.length === 0 ? null : await safe(`${OPERATOR}
${TRANSCRIPTS}

The generic review passes of arm A0c in experiment ${cfg.name} ended for: ${passes.map((p) => `${p.runId} (${p.passes} pass(es))`).join(', ')}. For each: add each stage review<n> to the A0c row with the cost of its agent (marker RUN_ID=<id>#review<n>) and its leak scan, then finalize the row: visible CI, done or not, tree capture. Return the count and the void run ids.`, { label: 'finalize-control', phase: 'Control', schema: FINAL })
if (controlled) stillVoid = stillVoid.concat(list(controlled.voided))

phase('Score')
const drawn = await safe(`${OPERATOR}

1. Run the automated grader on every row of experiment ${cfg.name} that is not void, for each arm (A0 rows that E0 graded keep their grades). It never reads the arm.
2. Rows for the independent grader: every row of the experiment with a captured tree where the automated grader marks an obligation violated or undetermined and that has no independent grade yet (E0 graded its A0 rows), and a seeded random ${Math.round(cfg.secondGradeShare * 100)}% of the other rows with a tree, stratified by arm. For each return its row id, a directory outside the repository that holds a complete copy of its captured tree (with a name that does not show the arm, the seed or the grades), a directory outside the repository with only the design artifact of its item, and the gold obligations as id and statement, judgement obligations included. Do not return the arm, checks or automated grades.`, { label: 'grade', phase: 'Score', schema: SAMPLE })

const sample = drawn ? list(drawn.sample) : []
const second = (await parallel(sample.map((row) => () => safe(`You grade one implementation against a design. You are independent and you do not know how it was produced.

Read ONLY the design artifact in ${row.artifactDir} and the implementation in ${row.treeDir}. Do not read anything else, and nothing in the repository you start in. Do not edit anything. Do not run a model command line client. You may run the code of the implementation from its directory to see what it does.
For each obligation decide if the implementation satisfies it, and give the file and line or the rendered fact that decides it. Judge what the code and the markup do, not their names or comments. A valid construct that differs from the mockup and gives the same result satisfies the obligation. Answer cannot-tell only when the artifact does not decide the case.

${list(row.obligations).map((o) => `- ${o.id}: ${o.statement}`).join('\n')}

Return the row id ${row.rowId} with one verdict for each obligation.`, { label: `second-grader:${row.rowId}`, phase: 'Score', schema: SECOND })))).filter(Boolean)

const compact = second.map((s) => ({ rowId: s.rowId, flags: list(s.flags).map((f) => ({ id: f.id, verdict: f.verdict, evidence: String(f.evidence).slice(0, 240) })) }))

const result = await safe(`${OPERATOR}

Write ${OUT}/${cfg.name}.md with its data files (arm-report). You own ${OUT}/ (not existing bank rows) and the state section of ${TOOLS}/README.md.
${second.length} of ${sample.length} rows have an independent grade. Write them to a data file first: ${JSON.stringify(compact)}
1. Agreement between the independent grader and the automated grader, by obligation type, with each disagreement. A violation is confirmed when both graders mark the same gold obligation violated. Report each rate as automated, independent-corrected and confirmed, as ${OUT}/E0.md does, and say that no person labelled a run.
2. Endpoints for each arm over ALL started runs: unfaithful at done, faithful yield, cost. The cost of A1, A2 and A3 includes the prepare cost of the capsule and the approver decisions; A3 adds the fix agents and the critic; A0c adds its review passes. Say for each pair of A0c and A3 runs which used more tokens, and the totals: the control is cost-matched only where its tokens reach those of A3.
3. Paired differences by item and seed against A0 and against A0c, with a bootstrap that resamples items, and the smallest effect this sample can detect.
4. Precision of decision requests (H4) and the detection they added, the repair rate of the fix loop, detection by obligation type, holds that named a truly violated obligation, false refusals (a conforming A1 tree that settle held, and what the fix loop did with it).
5. Proof invariants on each scoring run. A void report gives no number: find the cause and repair a defective command, never the scorer.
6. ${cfg.confirmatory ? `This is the confirmatory experiment. Compare each endpoint with the margins fixed in ${OUT}/preregistration.md, with the analysis that file fixes and no other. Where an interval includes its margin, write that the claim is not shown. Set gain from the pre-registered test.` : `Proxy audit: compare the gain at tier L2 since the last end-to-end run (loop ledger ${OUT}/loop-ledger.jsonl) with the gain here. Say if the loops optimize the right thing. Set gain to yes only when A3 lowers confirmed unfaithful at done against A0 and against A0c in the paired analysis; unclear when the interval holds zero and the point estimate is lower; else no. For no or unclear, name the loss terms of the end-to-end run (missed, unbound, waived, survived, unrepaired, false refusal) with counts, as input of the next optimization loop. This split is for development; these numbers are not the confirmation.`}
7. Void runs (${stillVoid.join(', ') || 'none'}), the model id of the runs, and what a subject agent could see besides its task.
H1 and H8 are not tested by this experiment; say so.`, { label: `report-${cfg.name}`, phase: 'Score', schema: RESULT })

return { name: cfg.name, split: cfg.split, runs: prepared.runs.length, voided: stillVoid, claims: claims.length, controlRuns: passes.length, secondGraded: second.length, result }
