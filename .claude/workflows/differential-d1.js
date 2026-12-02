export const meta = {
  name: 'differential-d1',
  description: 'D1 and D2 of epic 2356: blind spec extraction for each ambiguous handoff, then k=5 subject runs of sonnet and opus',
  whenToUse: 'After reports/differential-settlement/D1-D2-record.md and the confirm round of design-fidelity-2b-ambiguous. Args: { mode: "specs" | "runs", items: [{itemId, family, dir, anchors, renders, proposal}] for specs, families, seeds, subjects, transcriptRoot for runs }.',
  phases: [
    { title: 'Extract', detail: 'one blind sonnet extractor per handoff proposes remit-design-spec.v1' },
    { title: 'Compile', detail: 'an operator writes the proposal and runs diverge spec-compile; at most 3 rounds' },
    { title: 'Prepare', detail: 'operator materializes one directory per run outside the repository' },
    { title: 'Run', detail: 'one subject agent per run, blind to the benchmark' },
    { title: 'Finalize', detail: 'CI, tree capture, transcript leak scan, model check, cost, one rerun of void runs' },
  ],
}

const TOOLS = 'tools/evals/design-fidelity'
const OUT = 'reports/design-fidelity'
const RECORD = 'reports/differential-settlement/D1-D2-record.md'

const cfg = Object.assign({
  mode: 'specs',
  items: [],
  families: ['billing-invoices', 'team-members', 'activity-feed'],
  variant: 'ambiguous',
  seeds: 5,
  subjects: [{ id: 'sonnet', model: 'claude-sonnet-5-5' }, { id: 'opus', model: 'claude-opus-5-5' }],
  extractorModel: 'claude-sonnet-5-5',
  operatorModel: 'claude-fable-5-2',
  transcriptRoot: '',
  maxRounds: 3,
}, args || {})

const list = (v) => Array.isArray(v) ? v : []
async function safe(prompt, opts) {
  try {
    return await agent(prompt, opts)
  } catch (e) {
    log(`Agent ${opts.label} failed: ${String(e).slice(0, 300)}`)
    return null
  }
}

const SPEC_FORMAT = `
THE FORMAT. Return one JSON object with these keys and no other:
- "schema": "remit-design-spec.v1"
- "sources": the sources you use, each copied exactly from the list: { "id", "kind", "path" }.
- "surface": the things that the design names. Each entry has an "id" (short, unique) and "anchors" (anchor ids from the list that name it), and one of these forms:
  - { "kind": "element", "render": <one render name of the item>, "select": <a CSS selector>, "viewportWidth": <number, default 1280>, "state": "none" | "hover" | "focus" | "active" } : an element of a rendered page. The selector must match the element in an implementation that follows the handoff, so use the class names, ids, roles or data attributes that the handoff itself names. When the handoff names none, use the structure that it describes.
  - { "kind": "module", "path": <a module path of the project, relative to the root> } : a module that the handoff names or that the change must create or edit.
  - { "kind": "call", "module", "export", "args": [<JSON values>] } : only when the handoff states the result of one call with one given input.
  - { "kind": "scope", "allow": [<globs>] } : the paths that the change may touch, when the handoff limits them.
  - { "kind": "token", "file", "name": "--token-name" } : a design token of a stylesheet of the project.
- "obligations": each requirement of the handoff. Each one: { "id" (short, unique), "type": "behavioural" | "constructive" | "visual" | "scope" | "judgement", "statement" (one sentence), "surface": [surface ids], "quotes": [{ "anchor": <anchor id>, "text": <words copied exactly from that anchor> }], "status" }.
  - "decided": one anchor or more decides the requirement. Quote it.
  - "open": no anchor decides it, and an engineer would have to ask the designer. Quotes are optional: quote what the handoff says around the gap.
  - "conflict": two anchors or more disagree. Quote each one.
  Mark a requirement "decided" only when the words decide it. Do not guess. Do not mark a requirement open because it is hard.
Cover each requirement of each document, also the visual details of the mockup. A quote is a run of words of the anchor text, copied exactly.`

function extractorPrompt(item, problems, previous) {
  return `You read a design handoff and write its design spec. You do not implement anything.
Read ONLY these paths: the project directory ${item.dir} (its BRIEF.md, its design/ directory and its source tree), the anchor list ${item.anchors} and the render list ${item.renders}. Do not read anything else, and nothing in the repository you start in. Do not edit any file. Never start a model command line client.
The anchor list names each source with its id, kind and path, and then each anchor: its id, a tab, and its text. Anchor ids have the forms <source>#L<line>, <source>#rule<n> (a rule of a style block of the mockup), <source>#node<n> (an element of the mockup) and <source>#--<token>.
The render list names each render target of the project: a page that a module export returns for given arguments. Use these names for "render".
${SPEC_FORMAT}
${problems ? `YOUR LAST PROPOSAL WAS REFUSED. Fix each problem and return the whole proposal again.\nPROBLEMS: ${JSON.stringify(problems).slice(0, 6000)}\nLAST PROPOSAL: ${JSON.stringify(previous).slice(0, 60000)}` : ''}`
}

const PROPOSAL = {
  type: 'object',
  properties: {
    schema: { type: 'string' },
    sources: { type: 'array', items: { type: 'object' } },
    surface: { type: 'array', items: { type: 'object' } },
    obligations: { type: 'array', items: { type: 'object' } },
  },
  required: ['schema', 'sources', 'surface', 'obligations'],
}

const COMPILED = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['compiled', 'refused', 'error'] },
    digest: { type: 'string' },
    summary: { type: 'string' },
    problems: { type: 'array', items: { type: 'object', properties: { where: { type: 'string' }, message: { type: 'string' } }, required: ['where', 'message'] } },
  },
  required: ['status'],
}

if (cfg.mode === 'specs') {
  const results = await pipeline(list(cfg.items), async (item) => {
    let proposal = null
    let problems = null
    for (let round = 1; round <= cfg.maxRounds; round++) {
      proposal = await safe(extractorPrompt(item, problems, proposal), { label: `extract:${item.itemId}:r${round}`, phase: 'Extract', model: cfg.extractorModel, schema: PROPOSAL })
      if (!proposal) return { itemId: item.itemId, status: 'error', round }
      const compiled = await safe(`You are an operator. Do not read any file under tests/, reports/ or hidden/. Do not edit any file but the two named here. Do not commit. Never start a model command line client.
1. Write this JSON document, exactly as given, to ${item.proposal} : ${JSON.stringify(proposal)}
2. From the repository root run: npm run -s eval:design-fidelity -- diverge spec-compile --proposal ${item.proposal} --root ${item.dir} --out ${item.proposal.replace(/proposal\.json$/, 'spec.json')}
3. Return the status that the command printed ("compiled" or "refused"), the digest when compiled, the problems when refused, and a one-line summary of the counts it printed. A command that fails in another way is status error with its message as the summary.`, { label: `compile:${item.itemId}:r${round}`, phase: 'Compile', model: cfg.operatorModel, schema: COMPILED })
      if (!compiled) return { itemId: item.itemId, status: 'error', round }
      if (compiled.status === 'compiled') return { itemId: item.itemId, status: 'compiled', round, digest: compiled.digest, summary: compiled.summary }
      if (compiled.status === 'error') return { itemId: item.itemId, status: 'error', round, summary: compiled.summary }
      problems = list(compiled.problems)
      log(`${item.itemId}: round ${round} refused with ${problems.length} problem(s)`)
    }
    return { itemId: item.itemId, status: 'refused', round: cfg.maxRounds, problems }
  })
  return { mode: 'specs', results }
}

const OPERATOR = `
You are an operator. You run the benchmark command line tool and report what it printed. The commands and the current state are in ${TOOLS}/README.md. The candidate bank of the current corpus version is under ${OUT}/bank/ (the README state section names it). The rule of this launch is ${RECORD}. Do not change code, a check, an audit or a scorer rule. Do not touch src/ or tools/formal/. Do not commit. Never start a model command line client. Do not run the whole test suite. Report each command with pass or fail. Keep the structured report compact: plain text, no markdown.`

const TRANSCRIPTS = `
HOW TO READ A TRANSCRIPT. Each workflow agent of this session has one file agent-<id>.jsonl in a run directory under ${cfg.transcriptRoot}/ . The transcript of a subject agent is the file whose FIRST user message ends with the line RUN_ID=<run id>. Use the transcripts command of the tool (README section "Transcripts of workflow agents") to make the extract and the cost of each run. The raw file never goes to finalize-run.`

const RUNS = {
  type: 'object',
  properties: {
    runs: { type: 'array', items: { type: 'object', properties: { runId: { type: 'string' }, dir: { type: 'string' }, ci: { type: 'string' }, subject: { type: 'string' } }, required: ['runId', 'dir', 'ci', 'subject'] } },
    notes: { type: 'string' },
  },
  required: ['runs'],
}
const FINAL = {
  type: 'object',
  properties: { finalized: { type: 'number' }, voided: { type: 'array', items: { type: 'string' } }, notes: { type: 'string' } },
  required: ['voided'],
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
function modelOf(run) {
  const found = subjects.find((s) => s.id === run.subject)
  return found ? found.model : null
}

async function runBatch(runs) {
  const unknown = runs.filter((run) => modelOf(run) === null).map((run) => run.runId)
  if (unknown.length > 0) return { halt: unknown, reason: 'These runs name no subject of this launch.' }
  const replies = await parallel(runs.map((run) => () => agent(subjectPrompt(run), { label: `run:${run.runId}`, phase: 'Run', model: modelOf(run) })))
  const lost = runs.filter((run, i) => replies[i] == null).map((run) => run.runId)
  if (lost.length > 0) log(`${lost.length} subject agent(s) ended with no reply: ${lost.join(', ')}. They are finalized with --agent-status error.`)
  return safe(`${OPERATOR}
${TRANSCRIPTS}
MODEL CHECK. finalize-run compares the model of each run with its subject. A run of subject sonnet names only ids that start with claude-sonnet, one of subject opus only ids that start with claude-opus.
Finalize these runs: ${runs.map((r) => `${r.runId} (subject ${r.subject})`).join(', ')}
1. For each run id make the transcript extract and the cost with the transcripts command. A run with no subject transcript had an agent that never started: finalize it with --agent-status error.
2. For each run id call finalize-run with --tokens, --wall-ms and --transcript <extract>, and with --expect-model <the model of its subject>. Keep the token parts in the cost file of the bank.
3. Apply the leak rule to each flagged action of each extract by reading it. List each void run id with the reason.
Return the count of finalized runs and the void run ids.`, { label: 'finalize', phase: 'Finalize', model: cfg.operatorModel, schema: FINAL })
}

phase('Prepare')
const prepared = await safe(`${OPERATOR}
Prepare arm A0 for each item of the families ${JSON.stringify(cfg.families)} on the seeded variant "${cfg.variant}" (prepare-run --variant ${cfg.variant}), seeds 1 to ${cfg.seeds}, one time for each subject (${subjects.map((s) => s.id).join(', ')}) with --subject. First run the gold audit of each of those families and stop with an empty list if it fails. Confirm that no run directory is inside a checkout of the repository and that no run directory holds a file of hidden/ . Return each run with its id, directory, subject and CI command as one shell line.`, { label: 'prepare-runs', phase: 'Prepare', model: cfg.operatorModel, schema: RUNS })
if (!prepared || list(prepared.runs).length === 0) return { error: 'No runs were prepared.', prepared }
log(`${prepared.runs.length} run(s) prepared.`)

const first = await runBatch(prepared.runs)
if (first && first.halt) return { error: 'Runs name no subject of this launch.', first }
let stillVoid = first ? list(first.voided) : []
if (stillVoid.length > 0) {
  log(`${stillVoid.length} run(s) void. Running each one once more.`)
  const again = await safe(`${OPERATOR}\nPrepare a fresh directory for a rerun of each of these void runs, with the same item, seed, subject and variant and a new run id that ends in "-r2": ${stillVoid.join(', ')}. Return the new runs with the subject of each one.`, { label: 'prepare-reruns', phase: 'Prepare', model: cfg.operatorModel, schema: RUNS })
  if (again && list(again.runs).length > 0) {
    const second = await runBatch(again.runs)
    stillVoid = second ? list(second.voided) : stillVoid
  }
}
return { mode: 'runs', runs: prepared.runs.length, voided: stillVoid, finalize: first }
