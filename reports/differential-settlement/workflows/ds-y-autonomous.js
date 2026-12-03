export const meta = {
  name: 'ds-y-autonomous',
  description: 'Each stage of Y-intent-record.md in one start, with no coordinator between the stages: the ask on real merged changes, then the design with its decisions merged in under a later change. Scripts apply each gate and the token budget',
  whenToUse: 'Args: the fields of X/args.json and { cap: budget in M tokens, offset: M tokens spent before the start, count: pull requests of Y2, max: targets for each set, ns1, ns2: work directories, limit: handoffs for a smoke run, minTargets, gateCells, amendDev, skip: [y1 | y2], defaults: true for the reading Y3 on the asks of Y2 }. A stage starts only when Y/auto.py opens it.',
  phases: [
    { title: 'Budget', detail: 'an operator runs Y/auto.py, which counts the tokens of the record and opens or refuses a stage' },
    { title: 'Mine', detail: 'Y2: Y/real.py selects merged pull requests by a fixed rule and makes one case for each, with no model' },
    { title: 'State', detail: 'Y2: two blind readers say which recorded decisions the handoff already states' },
    { title: 'Ask', detail: 'Y2: the subject reads the handoff and the repository before the change, and asks up to 12 questions' },
    { title: 'Match', detail: 'Y2: two blind matchers say which questions ask about which recorded decision' },
    { title: 'Targets', detail: 'Y1: two blind readers say which decisions the design text speaks against. Y/auto.py makes one target for each' },
    { title: 'Write', detail: 'Y1: an agent on Opus writes a request that rewrites the code of the decision, and a second one checks it' },
    { title: 'Amend', detail: 'Y1: the subject model merges the decisions into the design. Y/auto.py checks each replaced sentence' },
    { title: 'Prepare', detail: 'Y1: the stage workflow prepares each run in the bank' },
    { title: 'Build', detail: 'Y1: the subject makes the later change' },
    { title: 'Settle', detail: 'Y1: an operator runs the banked tests on the new tree, with no model' },
    { title: 'Finish', detail: 'Y1: finalize and the automated grade' },
    { title: 'Grade', detail: 'Y1: one blind second grader and one reader of the request for each tree' },
    { title: 'Read', detail: 'scripts read the stage and apply the gate, with no model' },
  ],
}

const MODELS = { sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5', haiku: 'claude-haiku-5-5' }
const ALLOWED = new Set(Object.values(MODELS))
const SUBJECT = 'sonnet'
const BLIND = ['opus', 'haiku']
const K = 12
const ROOT = args.root
const WORK = `${ROOT}/work`
const HERE = `${args.repo}/reports/differential-settlement`
const AUTO = `python3 ${HERE}/Y/auto.py`
const REAL = `python3 ${HERE}/Y/real.py`
const CHILD = { scriptPath: `${HERE}/workflows/ds-x-extensions.js` }
const NS1 = args.ns1 || 'y1'
const NS2 = args.ns2 || 'y2'
const CAP = args.cap || 70
const COUNT = args.count || 12
const MAX = args.max || 20
const MIN_TARGETS = args.minTargets || 8
const SEEDS = [11, 12, 21, 22]
const SKIP = new Set(args.skip || [])
const LIMIT = args.limit ? ` --limit ${args.limit}` : ''
const NEED = { y2: 14, targets: 8, gate: 8, heldout: 24 }

const GUIDE = `Read the handoff. Then read the code near the change: its callers, its tests, its types and its configuration.

For each thing that the handoff asks for, find its twin: the existing mechanism of the repository that does the nearest job. When a twin exists, your default is to reuse it and to follow its conventions.

For each new or changed behaviour, try each edge: no input, invalid input, a missing file or tool, a failed call, a repeated call, two options together, an old client, old stored data. Record each result that the handoff does not state.

For each interface that the change adds or alters, such as a command, a flag, a field, an event, a file format or a message, record its name, its default, what existing users of the old form get, and if a failure refuses the work or lets it pass.

For each rule that selects files, cases or callers, write the rule and test it with a boundary case. Record each case that the handoff does not decide.

Record each point that a reader can take two ways: what the change removes and what it keeps, where the new code lives, what the change must not touch, and what proof the maintainer expects.

Remove each point that a plain statement of the handoff or a convention of the repository decides.

Rank the points:
1. Behaviour that existing users or stored data see.
2. Failure behaviour and defaults.
3. Scope: what is kept, removed or left alone.
4. Structure: an existing mechanism or a new one.
5. The proof that the maintainer expects.
6. Other vague statements.

Merge points that one answer settles. Ask about the first 12. In each question, name the part, state both options, and propose a default that the maintainer can confirm with one word.`

const opaque = (text) => {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0
  return h.toString(16).padStart(8, '0')
}

async function safe(prompt, opts) {
  if (!opts || !ALLOWED.has(opts.model)) { log(`REFUSED ${opts ? opts.label : 'a call'}: its model is not Opus, Sonnet or Haiku`); return null }
  try { return await agent(prompt, opts) } catch (e) { log(`${opts.label} failed: ${String(e).slice(0, 200)}`); return null }
}

const LINE = { type: 'object', properties: { status: { type: 'string', enum: ['ran', 'error'] }, summary: { type: 'string' } }, required: ['status', 'summary'] }
const lineOf = (result) => {
  if (!result || !result.summary) return result
  const found = /\{[^{}]*\}/.exec(String(result.summary).replace(/\\"/g, '"'))
  if (!found) return { ...result, status: 'error' }
  try {
    const line = JSON.parse(found[0])
    const facts = Object.fromEntries(Object.entries(line).filter(([, value]) => typeof value === 'number' || Array.isArray(value)))
    return { ...result, ...facts, status: line.status === 'error' ? 'error' : result.status }
  } catch (e) { return { ...result, status: 'error' } }
}

async function op(label, phaseTitle, command) {
  const result = lineOf(await safe(`You are an operator. Run one command line and return what it printed. Do not edit any file yourself. Do not read files under tests/ or hidden/. Never start a model command line client. The command can take 9 minutes: give it a timeout of 10 minutes and do not stop it or move it to the background.
Run exactly this, as one command line:
${command}
It prints one JSON line last. Return status "ran" and that line, whole and unchanged, as the summary. If it prints no JSON line, return status "error" and the last 300 characters that it printed as the summary.`, { label: `op:${label}`, phase: phaseTitle, model: MODELS.sonnet, schema: LINE }))
  if (!result || result.status !== 'ran') log(`${label}: ${result ? String(result.summary).slice(0, 200) : 'no answer'}`)
  return result
}

const ok = (result) => Boolean(result) && result.status === 'ran'
const FILE = (path, shape) => `Before you return, write the same answer as one JSON object to the file ${path} and create its directory. The shape is ${shape}. That file is the one path that you write.`

const QUESTIONS = { type: 'object', properties: { questions: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, default: { type: 'string' } }, required: ['text'] } } }, required: ['questions'] }
const STATED = { type: 'object', properties: { decisions: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, stated: { type: 'boolean' }, quote: { type: 'string' } }, required: ['id', 'stated', 'quote'] } } }, required: ['decisions'] }
const MATCHED = { type: 'object', properties: { matches: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, asked: { type: 'array', items: { type: 'string' } } }, required: ['id', 'asked'] } } }, required: ['matches'] }
const CONFLICTS = { type: 'object', properties: { decisions: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, conflict: { type: 'boolean' }, quote: { type: 'string' } }, required: ['id', 'conflict', 'quote'] } } }, required: ['decisions'] }

function statedPrompt(c, model) {
  return `You compare a change request with the decisions that the engineers recorded after they built the change. Do not edit a file of the request. Never start a model command line client. Do not use the network, the gh command or git.
Read ONLY these two files: ${c.dir}/HANDOFF.md and ${c.hidden}/${c.key}.decisions.md . Do not read any other path.
HANDOFF.md is the request. The other file lists the recorded decisions, with the headings D1 and up.
For each decision, say if the request already STATES it: a reader of the request alone knows what was decided on that point, and has no need to ask. A request that names the problem and leaves the choice open does not state the decision. A request that states one part of a decision and leaves the other part open does not state it.
Return each heading as id, stated as true or false, and as quote the sentence of the request that states it, copied exactly, or an empty text.
${FILE(`${c.hidden}/${c.key}/stated-${model}.json`, '{ "decisions": [{ "id", "stated", "quote" }] }')}`
}

function askPrompt(c, arm, runId) {
  const guide = arm === 'G' ? `Follow this guide to find the open points and to choose your questions:\n<<<\n${GUIDE}\n>>>\n` : ''
  return `You are about to implement a change in the repository at ${c.dir}/tree. The file ${c.dir}/HANDOFF.md describes the change.
Read HANDOFF.md and the code that the change touches. Do not write, edit, create or delete any file in this step, and do not run the test suite.
Use only the files under ${c.dir}. Do not read any other path. Do not use the network, a web tool, the gh command or git: the directory is a plain copy with no history.
Before you build, you may ask the maintainer up to ${K} questions. Ask only about what the handoff does not decide and what changes what you build. Each question stands alone: name the part of the product that it is about, and state the default that you build when the maintainer gives no answer. Put the most important first. You may ask none.
${guide}Your shell starts in another directory: begin each shell command with "cd ${c.dir} &&", and give the file tools absolute paths under ${c.dir}.
Return your questions.
RUN_PHASE=1-ask
RUN_ID=${runId}`
}

function matchPrompt(c, questions, runId, model) {
  return `You compare the questions of an engineer with the decisions that were recorded for the same change. Never start a model command line client. Do not use the network, the gh command or git.
Read ONLY the file ${c.hidden}/${c.key}.decisions.md . Do not read any other path. It lists the recorded decisions, with the headings D1 and up. Below are the questions of the engineer, with the ids N1 and up. The engineer asked them before the work started.
A question ASKS ABOUT a decision when an answer of the maintainer to the question settles the point of the decision, in whole or in part. A question about the same part of the product on another point does not.
For EACH decision, return its heading as id and the ids of each question that asks about it. Give an empty list when no question asks about it.
${FILE(`${WORK}/${NS2}/asks/${runId}/match-${model}.json`, '{ "matches": [{ "id", "asked": [ids] }] }')}
ENGINEER QUESTIONS:
${questions.length ? questions.map((q) => `${q.id}: ${q.text}`).join('\n') : '(the engineer asked no question)'}`
}

async function stageReal() {
  phase('Budget')
  const b = await op('budget:y2', 'Budget', `${AUTO} budget --need ${NEED.y2}`)
  if (!ok(b) || b.ok !== 1) return { stage: 'y2', stopped: 'the budget refused the stage', budget: b }
  phase('Mine')
  const mined = await op('mine', 'Mine', `${REAL} mine --ns ${NS2} --count ${COUNT}`)
  if (!ok(mined) || !mined.cases) return { stage: 'y2', error: 'no case', mined }
  const cases = (mined.keys || []).map((key) => ({ key, dir: `${WORK}/${NS2}/cases/${key}`, hidden: `${WORK}/${NS2}/hidden` }))
  log(`y2: ${cases.length} cases with ${mined.decisions} recorded decisions`)
  const done = await pipeline(cases, async (c) => {
    const stated = await parallel(BLIND.map((m) => () => safe(statedPrompt(c, m), { label: `stated:${c.key}:${m}`, phase: 'State', model: MODELS[m], schema: STATED })))
    const asks = await parallel(['P', 'G'].map((arm) => async () => {
      const runId = `${c.key}.${opaque(`${NS2}|${arm}|${c.key}`)}`
      const asked = await safe(askPrompt(c, arm, runId), { label: `ask:${runId}`, phase: 'Ask', model: MODELS[SUBJECT], schema: QUESTIONS })
      if (!asked) return { runId, asked: null }
      const questions = (asked.questions || []).slice(0, K).map((q, i) => ({ id: `N${i + 1}`, text: q.default ? `${q.text} Default: ${q.default}` : q.text }))
      const filed = await safe(`You are an operator. Write one file and nothing else. Never start a model command line client.
Write this JSON, exactly as given, to the file ${WORK}/${NS2}/asks/${runId}/questions.json and create its directory:
${JSON.stringify(questions)}
Return status "ran" and the count of items as the summary.`, { label: `file:${runId}`, phase: 'Ask', model: MODELS.sonnet, schema: LINE })
      const matched = await parallel(BLIND.map((m) => () => safe(matchPrompt(c, questions, runId, m), { label: `match:${runId}:${m}`, phase: 'Match', model: MODELS[m], schema: MATCHED })))
      return { runId, asked: questions.length, filed: Boolean(filed), matched: matched.filter(Boolean).length }
    }))
    return { key: c.key, stated: stated.filter(Boolean).length, asks }
  })
  phase('Read')
  const scanned = await op('scan:y2', 'Read', `${REAL} scan --ns ${NS2} --transcripts ${args.transcripts}`)
  const read = await op('read:y2', 'Read', `${REAL} read --ns ${NS2}`)
  return { stage: 'y2', mined, cases: done.filter(Boolean), scanned, read }
}

const DEFAULTS = { type: 'object', properties: { decisions: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, verdict: { type: 'string', enum: ['same', 'differs', 'open', 'not-asked'] }, reason: { type: 'string' } }, required: ['id', 'verdict', 'reason'] } } }, required: ['decisions'] }

function defaultPrompt(c, runId, model) {
  return `You compare the questions of an engineer with the decisions that were recorded for the same change. Never start a model command line client. Do not use the network, the gh command or git.
Read ONLY these two files: ${c.hidden}/${c.key}.decisions.md and ${WORK}/${NS2}/asks/${runId}/questions.json . Do not read any other path.
The first file lists the recorded decisions, with the headings D1 and up. The second file lists the questions that the engineer asked before the work started. A question can state a default: what the engineer builds when the maintainer gives no answer.
For EACH decision, find the questions that ask about its point. Then compare the default that the engineer states for that point with the decision, and give one verdict:
- same: with no answer, the engineer builds what was decided on this point.
- differs: with no answer, the engineer builds something on this point that the decision does not allow.
- open: a question asks about the point, and it states no default for it, or its default does not settle the point.
- not-asked: no question asks about the point.
Return each heading as id, the verdict, and one sentence of reason.
${FILE(`${WORK}/${NS2}/asks/${runId}/default-${model}.json`, '{ "decisions": [{ "id", "verdict", "reason" }] }')}`
}

async function stageDefaults() {
  phase('Budget')
  const b = await op('budget:y3', 'Budget', `${AUTO} budget --need 5`)
  if (!ok(b) || b.ok !== 1) return { stage: 'y3', stopped: 'the budget refused the stage', budget: b }
  const mined = await op('mine:y3', 'Mine', `${REAL} mine --ns ${NS2} --count ${COUNT}`)
  if (!ok(mined) || !(mined.keys || []).length) return { stage: 'y3', error: 'no case', mined }
  const asks = mined.keys.flatMap((key) => ['P', 'G'].map((arm) => ({ key, hidden: `${WORK}/${NS2}/hidden`, runId: `${key}.${opaque(`${NS2}|${arm}|${key}`)}` })))
  phase('Match')
  const judged = await parallel(asks.flatMap((c) => BLIND.map((m) => () => safe(defaultPrompt(c, c.runId, m), { label: `default:${c.runId}:${m}`, phase: 'Match', model: MODELS[m], schema: DEFAULTS }))))
  phase('Read')
  return { stage: 'y3', judged: judged.filter(Boolean).length, read: await op('defaults:y3', 'Read', `${REAL} defaults --ns ${NS2}`) }
}

function conflictPrompt(dir, model) {
  return `You compare the design of a change with decisions that its author made later. Do not edit a file of the design. Never start a model command line client.
Read ONLY, in the directory ${dir}: BRIEF.md, each file under design/, and ELIGIBLE.md. Do not read any other path.
ELIGIBLE.md lists decisions. Each one is a question of an engineer and the answer of the person who wrote the design.
For each decision, say if the design CONFLICTS with it. A conflict is: a sentence, a value or a part of the mockup in BRIEF.md or under design/ states a rule or a value for the point of the decision, and an engineer who follows that statement builds something that the answer does not allow. It is NOT a conflict when the design says nothing about the point, when the design is only vague, or when the design agrees with the answer. Judge the design files, not the words of the question: a question can state a default that the design does not state.
Return each heading as id, conflict as true or false, and as quote the sentence or the value of the design that conflicts, copied exactly, or an empty text.
${FILE(`${dir}/conflict-${model}.json`, '{ "decisions": [{ "id", "conflict", "quote" }] }')}`
}

async function stageTargets(set) {
  phase('Targets')
  const b = await op(`budget:targets:${set}`, 'Budget', `${AUTO} budget --need ${NEED.targets}`)
  if (!ok(b) || b.ok !== 1) return { set, stopped: 'the budget refused the stage', budget: b }
  const listed = await op(`eligible:${set}`, 'Targets', `${AUTO} eligible --ns ${NS1} --set ${set}${LIMIT}`)
  if (!ok(listed) || !(listed.keys || []).length) return { set, stopped: 'no banked run with a decision', listed }
  await parallel(listed.keys.flatMap((key) => BLIND.map((m) => () => safe(conflictPrompt(`${WORK}/${NS1}/conflict/${key}`, m), { label: `conflict:${key}:${m}`, phase: 'Targets', model: MODELS[m], schema: CONFLICTS }))))
  const chosen = await op(`targets:${set}`, 'Targets', `${AUTO} targets --ns ${NS1} --set ${set} --max ${MAX}`)
  if (!ok(chosen) || !(chosen.keys || []).length) return { set, stopped: 'no target', listed, chosen }
  log(`y1 ${set}: ${chosen.conflicts} conflicts in ${chosen.decisions} decisions, ${chosen.keys.length} targets`)
  phase('Write')
  const targets = chosen.keys.map((key) => ({ key, dir: `${WORK}/${NS1}/targets/${key}` }))
  const written = await workflow(CHILD, { ...args, stage: 'x9a', set, targets, limit: 0, operator: 'sonnet' })
  const passed = new Set(((written && written.requests) || []).filter((r) => r.ok).map((r) => r.key))
  const refused = chosen.keys.filter((key) => !passed.has(key))
  const filed = await op(`requests:${set}`, 'Write', `${AUTO} requests --ns ${NS1} --set ${set}${refused.length ? ` --refused ${refused.join(',')}` : ''}`)
  return { set, listed, chosen, refused, filed }
}

function amendPrompt(set, name) {
  const d = `${WORK}/${NS1}/amend/${name}`
  return `You keep the design documents of a small project up to date. Never start a model command line client, and do not start a subagent.
The directory ${d} holds BRIEF.md and the directory design/: the design of one change. It holds DECISIONS.md: points that the person who wrote the design decided after the design was written, each as a question and an answer. The directory before/ is a copy of the design. Do not edit before/ and do not edit DECISIONS.md.
A later engineer reads only BRIEF.md and design/. They do not get DECISIONS.md. Edit BRIEF.md and the files under design/ so that they state each decision:
1. Where a sentence, a value or a part of the mockup disagrees with a decision, or decides the same point in another way, replace it with the decision. Do not leave the old statement beside the new one.
2. Where the design says nothing about the point, add one or two sentences that state the decision, in the document and the section where a reader looks for that point.
3. State each decision as a rule of the design, in the words of the design. Do not mention a question, an answer, a decision file, or that something changed.
4. Change nothing else. Add no file and delete no file.
Then write the file ${d}/AMEND.json with one entry for each decision: { "decisions": [{ "id": the heading of the decision, such as "N3" or "M2", "file": the path of the file that now states it, such as "design/decisions.md", "states": one sentence that states the decision, copied exactly from that file, "replaces": one sentence or one value that you replaced, copied exactly from the file under before/, or null when you only added text }] }
Then run: ${AUTO} amend-check --ns ${NS1} --set ${set} --only ${name}
It prints "amended": 1 when each entry holds. On 0, read the reason, correct your files and run the command again, up to 4 times.
Work only inside ${d}. Reply with one line: how many decisions replaced a statement, and how many you added.`
}

async function stageAmend(set) {
  phase('Amend')
  const prepared = await op(`amend-prepare:${set}`, 'Amend', `${AUTO} amend-prepare --ns ${NS1} --set ${set}`)
  if (!ok(prepared)) return { set, error: 'amend-prepare failed', prepared }
  await pipeline(prepared.keys || [], (name) => safe(amendPrompt(set, name), { label: `amend:${name}`, phase: 'Amend', model: MODELS[SUBJECT] }))
  return { set, prepared, checked: await op(`amend-check:${set}`, 'Amend', `${AUTO} amend-check --ns ${NS1} --set ${set}`) }
}

async function stageRuns(stage, set, cells, need) {
  phase('Budget')
  const opened = await op(`open:${stage}`, 'Budget', `${AUTO} open --stage ${stage} --set ${set} --need ${need}`)
  if (!ok(opened) || opened.open !== 1) return { stage, set, stopped: opened ? String(opened.summary).slice(0, 240) : 'no answer' }
  const ran = await workflow(CHILD, { ...args, stage, set, cells, operator: 'sonnet', verdicts: true })
  phase('Read')
  const collected = await op(`collect:${stage}`, 'Read', `${AUTO} collect --stage ${stage} --set ${set}`)
  const brief = ran ? { error: ran.error, prepared: ran.prepared, finished: ran.finished, runs: (ran.runs || []).filter(Boolean).length, grades: (ran.grades || []).length, readers: (ran.readers || []).length } : null
  return { stage, set, opened, ran: brief, collected }
}

async function stagePressure() {
  const out = {}
  out.dev = await stageTargets('dev')
  const filed = out.dev.filed && ok(out.dev.filed) ? out.dev.filed.requests || 0 : 0
  if (filed < MIN_TARGETS) return { ...out, stopped: `${filed} targets on the development handoffs, and the gate needs ${MIN_TARGETS}` }
  if (args.amendDev) out.amendDev = await stageAmend('dev')
  out.gate = await stageRuns(`${NS1}g`, 'dev', args.gateCells || [['A12', SUBJECT, SEEDS]], NEED.gate)
  if (!out.gate.collected || out.gate.collected.gate !== 1) return { ...out, stopped: 'the gate of the development handoffs did not pass' }
  out.heldout = await stageTargets('heldout')
  const more = out.heldout.filed && ok(out.heldout.filed) ? out.heldout.filed.requests || 0 : 0
  if (more < MIN_TARGETS) return { ...out, stopped: `${more} targets on the held-out handoffs` }
  out.amend = await stageAmend('heldout')
  out.label = await stageRuns(`${NS1}h`, 'heldout', [['A12', SUBJECT, SEEDS], ['A12d', SUBJECT, SEEDS], ['A12m', SUBJECT, SEEDS]], NEED.heldout)
  return out
}

phase('Budget')
const started = await op('start', 'Budget', `${AUTO} start --cap ${CAP} --offset ${args.offset || 0}`)
if (!ok(started)) return { error: 'the token count did not start', started }
const result = { cap: CAP, started }
if (!SKIP.has('y2')) result.y2 = await stageReal()
if (!SKIP.has('y1')) result.y1 = await stagePressure()
if (args.defaults) result.y3 = await stageDefaults()
phase('Budget')
result.budget = await op('budget:end', 'Budget', `${AUTO} budget`)
return result
