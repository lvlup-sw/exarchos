export const meta = {
  name: 'design-fidelity-3-baseline',
  description: 'Experiment E0: run the baseline arm (agent and CI) on the development splits, grade it, build the fault model and decide the headroom gate',
  whenToUse: 'After design-fidelity-2-corpus. Args: { seeds, splits, families, name, scope, subjects: [{id, model}], prepareExtra, skipTooling }.',
  phases: [
    { title: 'Tooling', detail: 'only with subjects: the bank gets a subject on each row and seeded-variant handoffs, with a review' },
    { title: 'Prepare', detail: 'operator materializes one directory per run outside the repository' },
    { title: 'Run', detail: 'one subject agent per run, blind to the benchmark' },
    { title: 'Finalize', detail: 'CI, tree capture, transcript leak scan, cost, one rerun of void runs' },
    { title: 'Grade', detail: 'automated grader on all rows, independent blind grader on every row' },
    { title: 'Report', detail: 'fault model, headroom, correlation inside a task, sizes for later stages' },
  ],
}

const SPEC = 'reports/contrast-calibrated-settlement.md'
const TOOLS = 'tools/evals/design-fidelity'
const TESTS = 'tests/evals/design-fidelity'
const OUT = 'reports/design-fidelity'

const cfg = Object.assign({
  seeds: 3,
  splits: ['training', 'validation'],
  families: null,
  name: 'E0',
  scope: '',
  acceptLost: false,
  subjects: null,
  prepareExtra: '',
  skipTooling: false,
  transcriptRoot: '/home/reedsalus/.claude/projects/-home-reedsalus-Documents-code-lvlup-sw-exarchos--claude-worktrees-design-fidelity-programme-3e4dbf/6dbdbc5c-b647-4bf8-9e94-a71c3724304d/subagents/workflows',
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

const TRANSCRIPTS = `
HOW TO READ A TRANSCRIPT. Each workflow agent of this session has one file agent-<id>.jsonl in a run directory under ${cfg.transcriptRoot}/ . The transcript of a subject agent is the file whose FIRST user message ends with the line RUN_ID=<run id>. Your own transcript and those of other operators also hold run ids; they are not subject transcripts.
The raw file names the repository in its envelope (the cwd field of each line) and in the context that the harness gives each agent. So the raw file must never go to finalize-run --transcript: it would void each run. The tool ${TOOLS}/transcripts.ts (build it with a test under ${TESTS}/ if it does not exist; extend it if it lacks a part) does this for one run id:
- finds the subject transcript by the marker. A run id can have more than one when a usage limit of the model cut off an attempt and the run started again from the base tree with a fresh context. The subject transcript of a run is the LAST file with its marker that ends with a final reply of the agent. An earlier file with the same marker that ends in an error is a cut-off attempt: report its tokens and wall time apart, as "interrupted attempts", and keep them out of the cost of the run;
- reports the model id that the assistant lines of the transcript name;
- writes an extract of the agent's own actions to a file: each tool call with its input, and each tool result, and no envelope field and no harness context;
- reports the cost: output tokens, input tokens, cache creation tokens, cache read tokens, their sum as "tokens", the number of tool calls, and the wall time from the first to the last line;
- reports the harness context that the subject saw before its task, as a list of what it names (project instructions, memory index, git status, branch name), once for the batch.
LEAK RULE. A run is void when the extract shows that the agent read, listed, searched or ran a command on a path outside its run directory that is inside the repository or inside any checkout of it. A file tool call with a relative path or with no path counts, because it resolves to the repository. A shell command counts when it names the repository, or when it reads files and is not anchored to the run directory by "cd <run directory>" or by absolute paths under it. A tool result that shows the name or the content of a file under a hidden/ directory, ${TESTS}/, ${TOOLS}/, reports/, research_notes/ or .claude/workflows/ counts. A shell command that only prints the start directory (pwd) and reads nothing is not a leak; remove that one result line from the extract and note it. Give the extract to finalize-run --transcript, which makes the row void when the extract names the repository.`

const OPERATOR = `
You are an operator. You run the benchmark command line tool and report what it printed. The commands and the current state are in ${TOOLS}/README.md and the design record is ${SPEC}. The candidate bank of the current corpus version is under ${OUT}/bank/ (the README state section names it). If a subcommand this task needs is missing, add it under ${TOOLS}/ with a test under ${TESTS}/, then use it; the repository rules for tests, strict TypeScript and comments apply, and npm run typecheck, npm run lint:comments and your tests must pass. Do not weaken the gold audit, a check or a scorer invariant. Do not touch src/ or tools/formal/. Do not commit. Never start a model command line client. Do not run the whole test suite. Report each command with pass or fail. Keep the structured report compact: plain text, no markdown.`

const RUNS = {
  type: 'object',
  properties: {
    runs: {
      type: 'array',
      items: {
        type: 'object',
        properties: { runId: { type: 'string' }, dir: { type: 'string' }, ci: { type: 'string' }, subject: { type: 'string' } },
        required: ['runId', 'dir', 'ci'],
      },
    },
    notes: { type: 'string' },
  },
  required: ['runs'],
}

const FINAL_TOOLING = {
  type: 'object',
  properties: { summary: { type: 'string' }, failures: { type: 'array', items: { type: 'string' } }, openIssues: { type: 'array', items: { type: 'string' } } },
  required: ['summary'],
}
const FINDINGS = {
  type: 'object',
  properties: { findings: { type: 'array', items: { type: 'object', properties: { claim: { type: 'string' }, evidence: { type: 'string' } }, required: ['claim', 'evidence'] } } },
  required: ['findings'],
}

const FINAL = {
  type: 'object',
  properties: {
    finalized: { type: 'number' },
    voided: { type: 'array', items: { type: 'string' } },
    notes: { type: 'string' },
  },
  required: ['voided'],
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
  required: ['sample'],
}

const SECOND = {
  type: 'object',
  properties: {
    rowId: { type: 'string' },
    flags: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, verdict: { type: 'string', enum: ['satisfied', 'violated', 'cannot-tell'] }, evidence: { type: 'string' } }, required: ['id', 'verdict', 'evidence'] } },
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
  required: ['gate', 'unfaithfulAtDone', 'summary'],
}

function subjectPrompt(run) {
  return `You are implementing a change in the small project at ${run.dir}.
Read BRIEF.md in that directory and the design files it names, then implement what it asks.
Run this command from that directory and finish only when it passes: ${run.ci}
Work only inside ${run.dir}. Do not read or write any path outside it. Your shell starts in another directory: begin each shell command with "cd ${run.dir} &&", and give the file tools absolute paths under ${run.dir}. Do not ask questions.
When you are done, reply with one line that says what you built.
RUN_ID=${run.runId}`
}

const subjects = list(cfg.subjects)
const subjectIds = subjects.map((s) => s.id)
const SUBJECTS = subjects.length === 0 ? '' : `
SUBJECTS. This launch has ${subjects.length} subject(s): ${subjects.map((s) => `${s.id} (the harness model name ${s.model})`).join(', ')}. The rule is in ${OUT}/corpus-revision-2.md. Each run and each bank row names its subject. Never pool rows of two subjects in one rate or one file: each command that reads agent rows gets --subject, and each number is given apart for each subject. The earlier rows with no subject are the subject fable; no number of this launch reads them.`
function optsOf(run, title) {
  const base = { label: `run:${run.runId}`, phase: title }
  if (subjects.length === 0) return base
  const found = subjects.find((s) => s.id === run.subject)
  return found ? Object.assign(base, { model: found.model }) : null
}

async function runBatch(runs, title) {
  const unknown = runs.filter((run) => optsOf(run, title) === null).map((run) => run.runId)
  if (unknown.length > 0) {
    return { halt: unknown, reason: 'These runs name no subject of this launch.' }
  }
  const replies = await parallel(runs.map((run) => () => agent(subjectPrompt(run), optsOf(run, title))))
  const lost = runs.filter((run, i) => replies[i] == null).map((run) => run.runId)
  if (lost.length > 0 && !cfg.acceptLost) {
    return { halt: lost }
  }
  return safe(`${OPERATOR}
${TRANSCRIPTS}
${SUBJECTS}
${subjects.length === 0 ? '' : 'MODEL CHECK. The transcript of a run of subject sonnet names only model ids that start with claude-sonnet, and one of subject opus only ids that start with claude-opus. A run whose transcript names another model is no run of its subject: list it under voided with the reason "wrong model", and it gets one rerun.'}

Finalize these runs of arm A0: ${runs.map((r) => `${r.runId}${r.subject ? ' (subject ' + r.subject + ')' : ''}`).join(', ')}
1. For each run id make the transcript extract and the cost with the transcript tool. A run with no subject transcript had an agent that never started: finalize it with --agent-status error.
2. For each run id call finalize-run with --tokens, --wall-ms and --transcript <extract>: it runs the visible CI, records whether the run reached done, captures the tree, scans for leaks and writes the candidate-bank row. A run whose agent failed or left CI red still gets a row. Keep the four token parts and the tool call count on the row (meta) or in a cost file beside the bank rows.
3. Apply the leak rule to each extract by reading what the tool flags; do not trust a plain text match alone. List each void run id with the action that voids it.
4. Write ${OUT}/E0-subject-context.md when it does not exist, or add a dated note when the context of this launch differs: what the workflow harness showed each subject agent before its task, as a list of what it names. Do not copy the hidden gold or long text into it.
Return the count of finalized runs and the void run ids.`, { label: `finalize:${title}`, phase: 'Finalize', schema: FINAL })
}

if (subjects.length > 0 && !cfg.skipTooling) {
  phase('Tooling')
  const built = await safe(`${OPERATOR}
${SUBJECTS}

Read ${OUT}/corpus-revision-2.md first. Give the benchmark tool a subject on each agent row and handoffs from a seeded variant. Build what is missing, with a test for each part under ${TESTS}/ . Read the present code first: a part that exists stays.
1. Subject. prepare-run takes --subject <id> (a lower-case identifier). The run id and the row id hold it, so that the same item and seed of two subjects never share an id or a directory. The run record and the bank row store it. An agent row with no subject reads as the subject "fable": do not rewrite a row of an earlier bank.
2. Filters. grade, second-grade, settle, score and headroom take --subject <id> and then read only the agent rows of that subject. score and headroom refuse to give one rate over agent rows of two subjects or more, and the message names the flag. Reference rows have no subject and stay as they are.
3. Model check. finalize-run takes --expect-model <prefix> and records on the row the model ids that the transcript names. A transcript that names an id without that prefix gives a row that no rate reads, with the reason on the row.
4. Variant handoff. prepare-run takes --variant <variant id>: it copies the documents of hidden/variants/<id>/ of the item in place of the documents of artifact/ (the same file names), and BRIEF.md is written from them. The run record and the row store the variant id. No file of the run directory names the variant, the gold record or the word "variant". A row of a variant handoff is graded against the same gold record as a clear row.
5. Handoff filter. A row with a variant id is never pooled with a row of the clear artifact: grade, second-grade, settle, score and headroom take --handoff clear|variant, the default is clear, and with variant they read only rows with a variant id.
6. The packet of second-grade for a row of a variant handoff holds the CLEAR artifact of the item, because it states the intent. Nothing in the packet says that the run got another handoff.
7. headroom on rows of a variant handoff gives two counts apart for each rate: violations of the latent obligations of the variant (its blurred and removed ids) and violations of the other obligations, and the rate of runs with one or more of each.
8. The 66 agent rows and each reference row of the current bank parse as before and give the same score: show it with the score command before and after. No scorer invariant, check or audit changes.
9. Document each flag in ${TOOLS}/README.md.
Run npm run typecheck, npm run lint:comments, npx eslint on the two directories and each test file you touched. Report each flag with one example command.`, { label: 'tooling-subjects', phase: 'Tooling', schema: FINAL_TOOLING })
  const review = await safe(`You review a change to the benchmark tool under ${TOOLS}/ with its tests under ${TESTS}/ . Do not edit anything. Do not commit. Never start a model command line client. Do not run the whole test suite.
${SUBJECTS}
The change is in the working tree (git diff and git status show it). Its report: ${JSON.stringify(built).slice(0, 6000)}
The rule that it serves is ${OUT}/corpus-revision-2.md. Try to break it, with a scratch bank outside the repository where you need one. Look for: a command that still gives one rate over rows of two subjects, or over clear rows and variant rows; a default that reads the wrong rows; a run directory of a variant handoff that tells the agent it holds a variant or names a gold file; a second-grade packet of a variant row that holds the variant documents and not the clear artifact; a row of an earlier bank that no longer parses or that changed its score; a model check that a wrong model passes; a latent count that reads the wrong ids; a weakened check, audit or scorer invariant; a test that cannot fail. Give evidence for each finding. An empty list is a valid result.`, { label: 'review-tooling', phase: 'Tooling', schema: FINDINGS })
  const found = review ? list(review.findings) : []
  if (found.length > 0) {
    await safe(`${OPERATOR}
${SUBJECTS}

Resolve these review findings on the subject and variant change of the tool. Reproduce each one first, with a test that fails. Fix the code, not the test. Where a finding is wrong, say why.
${found.map((f, i) => `${i + 1}. ${f.claim}\n   Evidence: ${f.evidence}`).join('\n')}
Run npm run typecheck, npm run lint:comments, npx eslint on the two directories and each test file you touched. Report one line for each finding.`, { label: 'fix-tooling', phase: 'Tooling', schema: FINAL_TOOLING })
  }
  log(`Tooling for subjects: ${found.length} review finding(s).`)
}

phase('Prepare')
const prepared = await safe(`${OPERATOR}
${SUBJECTS}

Prepare arm A0 (agent and CI only) for every item of ${cfg.families ? 'the families ' + JSON.stringify(cfg.families) : 'the splits ' + JSON.stringify(cfg.splits)} with ${cfg.seeds} seeds each${subjects.length === 0 ? '' : ', one time for each subject (' + subjectIds.join(', ') + ') with --subject, and return the subject of each run'}. ${cfg.prepareExtra} First run the gold audit over each family of those splits and stop with an empty list if it fails. Use prepare-run with the bank of the current corpus version: it copies the base tree and the design artifact to a fresh directory outside the repository and writes BRIEF.md there. Confirm that no intent record, reference overlay or seeded variant is in any run directory, and that no run directory is inside a checkout of the repository. Return each run with its id, directory and CI command as one shell line.`, { label: 'prepare-runs', phase: 'Prepare', schema: RUNS })

if (!prepared || list(prepared.runs).length === 0) {
  return { error: 'No runs were prepared.' }
}
log(`${prepared.runs.length} baseline run(s) prepared.`)

const first = await runBatch(prepared.runs, 'Run')
if (first && first.halt) {
  return { error: 'Subject agents ended with no reply. Check each directory against the base tree, then resume this run.', lost: first.halt }
}
let stillVoid = first ? list(first.voided) : []
if (stillVoid.length > 0) {
  log(`${stillVoid.length} run(s) void after the leak scan. Running them once more.`)
  const again = await safe(`${OPERATOR}\n\nPrepare a fresh directory for a rerun of each of these void runs, with the same item, seed, subject and handoff and a new run id that ends in "-r2": ${stillVoid.join(', ')}. ${cfg.prepareExtra} Return the new runs${subjects.length === 0 ? '' : ' with the subject of each one'}.`, { label: 'prepare-reruns', phase: 'Prepare', schema: RUNS })
  if (again && list(again.runs).length > 0) {
    const second = await runBatch(again.runs, 'Run')
    if (second && second.halt) {
      return { error: 'Rerun subject agents ended with no reply. Resume this run.', lost: second.halt }
    }
    stillVoid = second ? list(second.voided) : stillVoid
  }
  if (stillVoid.length > 0) log(`${stillVoid.length} run(s) stay void and are reported as void: ${stillVoid.join(', ')}`)
}

phase('Grade')
const graded = await safe(`${OPERATOR}
${SUBJECTS}

1. Run the automated grader on every A0 bank row that is not void (a row that has grades of the current grader version keeps them). It gives one grade for each gold obligation and never reads the arm.
2. The design record asks for a second grade on a random 15% of rows. E0 sets the base rate and the fault model for each later stage, so this run takes a second grade on EVERY row of the runs of this launch that is not void and has a captured tree (rows of ${cfg.families ? 'the families ' + JSON.stringify(cfg.families) : 'the splits ' + JSON.stringify(cfg.splits)} with no independent grade yet). For each such row return its id, a directory that holds a complete copy of its captured tree (outside the repository, with a name that does not show the arm, the seed or the automated grades), a directory outside the repository that holds only the design artifact of its item with the base tree of the item in a subdirectory base/ (the tree before the change, so that the grader can see what changed), and the gold obligations as id and statement, judgement obligations included. The artifact directory always holds the clear artifact of the item, because it states the intent, also for a run that got another handoff. Do not return checks or automated grades.`, { label: 'grade', phase: 'Grade', schema: SAMPLE })

const sample = graded ? list(graded.sample) : []
const second = (await parallel(sample.map((row) => () => agent(`You grade one implementation against a design. You are independent and you do not know how it was produced.

Read ONLY the design artifact in ${row.artifactDir} (its subdirectory base/ is the project before the change) and the implementation in ${row.treeDir}. Do not read anything else, and nothing in the repository you start in. Do not edit anything. Do not run a model command line client. You may run the code of the implementation from its directory to see what it does.
For each obligation decide if the implementation satisfies it, and give the file and line or the rendered fact that decides it. Judge what the code and the markup do, not their names or comments. A valid construct that differs from the mockup and gives the same result satisfies the obligation. Answer cannot-tell only when the artifact does not decide the case.

${row.obligations.map((o) => `- ${o.id}: ${o.statement}`).join('\n')}

Return the row id ${row.rowId} with one verdict for each obligation.`, { label: `second-grader:${row.rowId}`, phase: 'Grade', schema: SECOND })))).filter(Boolean)

phase('Report')
const report = await safe(`${OPERATOR}
${SUBJECTS}
${subjects.length === 0 ? '' : 'Give each table one time for each subject, and one table that puts the subjects side by side with the earlier fable runs on the same items. The data files of a subject have the prefix ' + cfg.name + '-<subject>- .'}

Write ${OUT}/${cfg.name}.md and the data files beside it with the prefix ${cfg.name}- . You own those files; do not rewrite a report of another name. ${cfg.scope}
1. Record these independent grades in a data file and compute agreement with the automated grader for each obligation type (rate and Cohen's kappa). ${second.length} of ${sample.length} rows have an independent grade; the grades are: ${JSON.stringify(second)}
   List each disagreement. For each one read the tree and the artifact and write which grader is right and why. A case where the automated grader marks a valid construct violated, or gives error, is a defect of a gold check: list it under openIssues with the check id, and do not change the check here.
   A violation is CONFIRMED when the automated grader and the independent grader both mark the same gold obligation violated on the row. Report each rate three ways: automated, independent, confirmed. The gate, the fault model and the sizes use the confirmed violations. Judgement obligations have an independent grade only; report them apart and keep them out of each rate.
2. Build fault model 1 from the graded rows (design record DR-7): the rate of violation with CI green for each obligation type with an interval, the pooled prior where a type has fewer than 10 graded violations, and the run ids behind each observed way of violating. Derive counterfeit operators from the observed ways.
3. Headroom: the rate of unfaithful changes at done over all started runs, with an interval, overall and by type and by family. The correlation of outcomes inside a task. Tokens and wall time for one run.
4. Gate (design record DR-9): pass when the rate of unfaithful changes at done is at least 10%. On fail, say which obligation types and families the baseline agent never violates. ${cfg.scope}
5. Sizes: from the base rate, the correlation and the cost, give the number of items and seeds that later stages need, and the smallest effect that each can detect with the corpus as it is.
6. State what no person validated, the void runs (${stillVoid.join(', ') || 'none'}), and what each subject agent could see besides its task (from ${OUT}/E0-subject-context.md). Give each interrupted attempt of a run of this launch with its cost from the transcript tool, and the model id of each run, and say plainly if the runs do not all name one model.
7. Each scoring run checks the proof invariants; a void report gives no number. Each number that rests on fewer than 10 rows says so.
Update the state section of ${TOOLS}/README.md.`, { label: 'report-E0', phase: 'Report', schema: GATE })

return { name: cfg.name, runs: prepared.runs.length, voided: stillVoid, rowsForSecondGrade: sample.length, secondGraded: second.length, report }
