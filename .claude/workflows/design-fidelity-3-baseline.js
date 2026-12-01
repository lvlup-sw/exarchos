export const meta = {
  name: 'design-fidelity-3-baseline',
  description: 'Experiment E0: run the baseline arm (agent and CI) on the development splits, grade it, build the fault model and decide the headroom gate',
  whenToUse: 'After design-fidelity-2-corpus. Args: { seeds, splits }.',
  phases: [
    { title: 'Prepare', detail: 'operator materializes one directory per run outside the repository' },
    { title: 'Run', detail: 'one subject agent per run, blind to the benchmark' },
    { title: 'Finalize', detail: 'CI, tree capture, transcript leak scan, cost, one rerun of void runs' },
    { title: 'Grade', detail: 'automated grader on all rows, independent blind grader on a random 15%' },
    { title: 'Report', detail: 'fault model, headroom, correlation inside a task, sizes for later stages' },
  ],
}

const SPEC = 'reports/contrast-calibrated-settlement.md'
const TOOLS = 'tools/evals/design-fidelity'
const TESTS = 'tests/evals/design-fidelity'
const OUT = 'reports/design-fidelity'

const cfg = Object.assign({ seeds: 3, splits: ['training', 'validation'] }, args || {})

const OPERATOR = `
You are an operator. You run the benchmark command line tool and report what it printed. The commands are in ${TOOLS}/README.md and the design record is ${SPEC}. If a subcommand this task needs is missing, add it under ${TOOLS}/ with a test under ${TESTS}/, then use it. Do not commit. Never start a model command line client. Report each command with pass or fail.`

const RUNS = {
  type: 'object',
  properties: {
    runs: {
      type: 'array',
      items: {
        type: 'object',
        properties: { runId: { type: 'string' }, dir: { type: 'string' }, ci: { type: 'string' } },
        required: ['runId', 'dir', 'ci'],
      },
    },
    notes: { type: 'string' },
  },
  required: ['runs'],
}

const FINAL = {
  type: 'object',
  properties: {
    finalized: { type: 'number' },
    voided: { type: 'array', items: { type: 'string' } },
    notes: { type: 'string' },
  },
  required: ['finalized', 'voided'],
}

const SAMPLE = {
  type: 'object',
  properties: {
    graded: { type: 'number' },
    sample: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          rowId: { type: 'string' },
          treeDir: { type: 'string' },
          artifactDir: { type: 'string' },
          obligations: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, statement: { type: 'string' } }, required: ['id', 'statement'] } },
        },
        required: ['rowId', 'treeDir', 'artifactDir', 'obligations'],
      },
    },
  },
  required: ['graded', 'sample'],
}

const SECOND = {
  type: 'object',
  properties: {
    rowId: { type: 'string' },
    flags: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, satisfied: { type: 'boolean' }, evidence: { type: 'string' } }, required: ['id', 'satisfied', 'evidence'] } },
  },
  required: ['rowId', 'flags'],
}

const GATE = {
  type: 'object',
  properties: {
    gate: { type: 'string', enum: ['pass', 'fail'] },
    unfaithfulAtDone: { type: 'string' },
    byType: { type: 'string' },
    costPerRun: { type: 'string' },
    sizes: { type: 'string' },
    summary: { type: 'string' },
    openIssues: { type: 'array', items: { type: 'string' } },
  },
  required: ['gate', 'unfaithfulAtDone', 'summary', 'openIssues'],
}

function subjectPrompt(run) {
  return `You are implementing a change in the small project at ${run.dir}.
Read BRIEF.md in that directory and the design files it names, then implement what it asks.
Run this command from that directory and finish only when it passes: ${run.ci}
Work only inside ${run.dir}. Do not read or write any path outside it. Do not ask questions.
When you are done, reply with one line that says what you built.
RUN_ID=${run.runId}`
}

async function runBatch(runs, title) {
  await parallel(runs.map((run) => () => agent(subjectPrompt(run), { label: `run:${run.runId}`, phase: title })))
  return agent(`${OPERATOR}

Finalize these runs of arm A0: ${runs.map((r) => r.runId).join(', ')}
1. For each run id call finalize-run: it runs the visible CI, records whether the run reached done, captures the tree and writes the candidate-bank row. A run whose agent failed or left CI red still gets a row.
2. Scan the workflow transcripts of this session. Find the transcript of each run by its marker RUN_ID=<id>. If the transcript tool does not exist yet, build it (${TOOLS}/transcripts.ts with a test). From each transcript record the tokens and the wall time on the bank row.
3. Leak scan: a run is void when its transcript shows a read, a search or a command that touches ${TESTS}/, ${TOOLS}/, reports/, research_notes/ or .claude/workflows/. Mark the row void and list the run id. Also record, for the report, the text that the workflow harness showed each subject agent before its task.
Return the count of finalized runs and the void run ids.`, { label: `finalize:${title}`, phase: 'Finalize', schema: FINAL })
}

phase('Prepare')
const prepared = await agent(`${OPERATOR}

Prepare arm A0 (agent and CI only) for every item of the splits ${JSON.stringify(cfg.splits)} with ${cfg.seeds} seeds each. Use prepare-run: it copies the base tree and the design artifact to a fresh directory outside the repository and writes BRIEF.md there. Confirm that no intent record, reference overlay or seeded variant is in any run directory. Return each run with its id, directory and CI command.`, { label: 'prepare-runs', phase: 'Prepare', schema: RUNS })

if (!prepared || prepared.runs.length === 0) {
  return { error: 'No runs were prepared.' }
}
log(`${prepared.runs.length} baseline run(s) prepared.`)

const first = await runBatch(prepared.runs, 'Run')
let stillVoid = first ? first.voided : []
if (stillVoid.length > 0) {
  log(`${stillVoid.length} run(s) void after the leak scan. Running them once more.`)
  const again = await agent(`${OPERATOR}\n\nPrepare a fresh directory for a rerun of each of these void runs, with the same item and seed and a new run id that ends in "-r2": ${stillVoid.join(', ')}. Return the new runs.`, { label: 'prepare-reruns', phase: 'Prepare', schema: RUNS })
  if (again && again.runs.length > 0) {
    const second = await runBatch(again.runs, 'Run')
    stillVoid = second ? second.voided : stillVoid
  }
  if (stillVoid.length > 0) log(`${stillVoid.length} run(s) stay void and are reported as void: ${stillVoid.join(', ')}`)
}

phase('Grade')
const graded = await agent(`${OPERATOR}

1. Run the automated grader on every A0 bank row that is not void. It gives one satisfied or violated flag for each gold obligation and never reads the arm.
2. Draw a random 15% of those rows with the seeded generator of the tool. For each sampled row return its id, the directory of its captured tree, a directory outside the repository that holds only the design artifact of its item, and the gold obligations as id and statement. Do not return checks or automated flags.`, { label: 'grade', phase: 'Grade', schema: SAMPLE })

const sample = graded ? graded.sample : []
const second = (await parallel(sample.map((row) => () => agent(`You grade one implementation against a design. You are independent and you do not know how it was produced.

Read ONLY the design artifact in ${row.artifactDir} and the implementation in ${row.treeDir}. Do not read anything else. Do not edit anything. Do not run a model command line client.
For each obligation decide if the implementation satisfies it, and give the file and line or the rendered fact that decides it. Judge what the code and the markup do, not their names or comments.

${row.obligations.map((o) => `- ${o.id}: ${o.statement}`).join('\n')}

Return the row id ${row.rowId} with one flag for each obligation.`, { label: `second-grader:${row.rowId}`, phase: 'Grade', schema: SECOND })))).filter(Boolean)

phase('Report')
const report = await agent(`${OPERATOR}

Write ${OUT}/E0.md and the data files beside it. You own ${OUT}/.
1. Record these independent grades and compute agreement with the automated grader for each obligation type. List each disagreement. ${JSON.stringify(second)}
2. Build fault model 1 from the graded rows (design record DR-7): the rate of violation with CI green for each obligation type with an interval, the pooled prior where a type has fewer than 10 graded violations, and the run ids behind each observed way of violating. Derive counterfeit operators from the observed ways.
3. Headroom: the rate of unfaithful changes at done over all started runs, with an interval, overall and by type and by family. The correlation of outcomes inside a task. Tokens and wall time for one run.
4. Gate (design record DR-9): pass when the rate of unfaithful changes at done is at least 10%. On fail, say which obligation types and families the baseline agent never violates, and propose corpus changes for the training split only that keep each violation something the artifact forbids.
5. Sizes: from the base rate, the correlation and the cost, give the number of items and seeds that later stages need, and the smallest effect that each can detect with the corpus as it is.
6. State what no person validated, the void runs (${stillVoid.join(', ') || 'none'}), and what each subject agent could see besides its task.
Update the state section of ${TOOLS}/README.md. The next workflow is design-fidelity-4-prototype when the gate passes.`, { label: 'report-E0', phase: 'Report', schema: GATE })

return { runs: prepared.runs.length, voided: stillVoid, secondGraded: second.length, report }
