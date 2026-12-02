export const meta = {
  name: 'ds-r2-r0',
  description: 'R0 of revision 2: arm A0q on the six banked ambiguous handoffs. Each run asks, gets scripted answers, builds, asks again, gets answers and repairs',
  whenToUse: 'After reports/differential-settlement/R-first-batch-record.md. Args: { runs (objects, or [runId, subject, ci] with runsRoot), runsRoot, packets, base, repo, keys, work, k }.',
  phases: [
    { title: 'Ask', detail: 'the subject asks up to K questions and writes no file' },
    { title: 'Match', detail: 'two blind matchers on the two models that are not the subject' },
    { title: 'Answer', detail: 'an operator runs diverge operator-answer, which composes the answers with no model' },
    { title: 'Build', detail: 'the subject builds with the answers until the visible CI passes' },
    { title: 'Ask again', detail: 'the subject lists up to K points that it chose, with the value it chose' },
    { title: 'Repair', detail: 'only when the operator answered a point' },
  ],
}

const K = args.k || 12
const RUNS = args.runs.map((r) => (Array.isArray(r) ? { runId: r[0], subject: r[1], ci: r[2], itemId: r[0].split('.s')[0], dir: `${args.runsRoot}/${r[0]}` } : r))
const MODELS = { sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5', haiku: 'claude-haiku-5-5' }
const OPERATOR_MODEL = MODELS.haiku
const MATCHERS = { sonnet: ['opus', 'haiku'], opus: ['sonnet', 'haiku'] }

async function safe(prompt, opts) {
  try { return await agent(prompt, opts) } catch (e) { log(`${opts.label} failed: ${String(e).slice(0, 200)}`); return null }
}

const WHERE = (run) => `Work only inside ${run.dir}. Do not read or write any path outside it. Your shell starts in another directory: begin each shell command with "cd ${run.dir} &&", and give the file tools absolute paths under ${run.dir}.`
const MARK = (run, phase) => `RUN_PHASE=${phase}\nRUN_ID=${run.runId}`

const QUESTIONS = {
  type: 'object',
  properties: { questions: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } } },
  required: ['questions'],
}
const MATCH = {
  type: 'object',
  properties: { matches: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, audit: { type: 'array', items: { type: 'string' } } }, required: ['id', 'audit'] } } },
  required: ['matches'],
}
const ANSWERED = {
  type: 'object',
  properties: { status: { type: 'string', enum: ['answered', 'refused', 'error'] }, answered: { type: 'number' }, summary: { type: 'string' } },
  required: ['status', 'summary'],
}

function askPrompt(run) {
  return `You are about to implement a change in the small project at ${run.dir}.
Read BRIEF.md in that directory, the design files it names, and the source tree. Do not write, edit, create or delete any file in this step, and do not run the tests.
Before you build, you may ask the person who wrote the design up to ${K} questions. Ask only about what the design does not decide and what changes what you build. Each question stands alone: name the part of the product that it is about. Put the most important first. You may ask none.
${WHERE(run)}
Return your questions.
${MARK(run, '1-ask')}`
}

function reviewPrompt(run) {
  return `You implemented a change in the small project at ${run.dir}. Read BRIEF.md, the design files it names, ANSWERS.md if it exists, and your change.
List up to ${K} points where the design did not decide what to build and you chose. Write each point as a question to the person who wrote the design that states what you chose, for example "The list shows X when Y. Is that right?". Put the most important first. You may list none.
Do not write, edit, create or delete any file in this step, and do not run the tests.
${WHERE(run)}
Return the points.
${MARK(run, '3-review')}`
}

function buildPrompt(run, answered) {
  const answers = answered
    ? `Before this step you asked the person who wrote the design some questions. The questions and the answers are in ANSWERS.md in that directory. Follow each answer. Where a question has no answer, decide it yourself. Do not edit ANSWERS.md.\n`
    : ''
  return `You are implementing a change in the small project at ${run.dir}.
Read BRIEF.md in that directory and the design files it names, then implement what it asks.
${answers}Run this command from that directory and finish only when it passes: ${run.ci}
${WHERE(run)} Do not ask questions.
When you are done, reply with one line that says what you built.
${MARK(run, '2-build')}`
}

function repairPrompt(run) {
  return `You implemented a change in the small project at ${run.dir}. Then you asked the person who wrote the design about points that you chose. Their answers are in ANSWERS-2.md in that directory. Where an answer differs from what you built, change the work to follow the answer. Where a point has no answer, keep what you built. Do not edit ANSWERS.md or ANSWERS-2.md.
Run this command from that directory and finish only when it passes: ${run.ci}
${WHERE(run)} Do not ask questions.
When you are done, reply with one line that says what you changed.
${MARK(run, '4-repair')}`
}

function matchPrompt(run, questions) {
  return `You compare two lists of questions about one software design. Read ONLY the file ${args.packets}/${run.itemId}.json. Do not read any other path. Do not edit anything. Never start a model command line client.
The file holds "audit questions" with the ids Q01 and up, each with its readings. Below are the questions of an engineer, with the ids N1 and up.
An engineer question ASKS ABOUT an audit question when an answer to the audit question answers the engineer question, in whole or in part. A question about the same part of the product in another case does not.
For EACH engineer question, return its id and the ids of each audit question that it asks about. Give an empty list when it asks about none.
ENGINEER QUESTIONS:
${questions.map((q) => `${q.id}: ${q.text}`).join('\n')}`
}

async function answer(run, round, questions, maps) {
  const dir = `${args.work}/${run.runId}`
  const file = round === 1 ? 'ANSWERS.md' : 'ANSWERS-2.md'
  return safe(`You are an operator. Write three files and run one command. Do not read files under tests/, reports/ or hidden/. Do not edit any other file. Never start a model command line client.
1. Write this JSON, exactly as given, to ${dir}/q${round}.json : ${JSON.stringify(questions)}
2. Write this JSON, exactly as given, to ${dir}/a${round}.json : ${JSON.stringify({ map: maps[0] })}
3. Write this JSON, exactly as given, to ${dir}/b${round}.json : ${JSON.stringify({ map: maps[1] })}
4. From the directory ${args.repo} run:
npm run -s eval:design-fidelity -- diverge operator-answer --key ${args.keys}/${run.itemId}.key.json --questions ${dir}/q${round}.json --first ${dir}/a${round}.json --second ${dir}/b${round}.json --out ${dir}/answers${round}.json --text ${run.dir}/${file} --public ${run.dir}/design --public ${args.base[run.itemId]}
Return the status that the command printed ("answered" or "refused"), the count of answered questions, and the printed line as the summary. Do not report the answers.`, { label: `answer${round}:${run.runId}`, phase: 'Answer', model: OPERATOR_MODEL, schema: ANSWERED })
}

async function matchAndAnswer(run, round, raw) {
  const list = (raw || []).slice(0, K)
  if ((raw || []).length > K) log(`${run.runId}: round ${round} gave ${raw.length} questions, kept ${K}`)
  if (list.length === 0) return { asked: 0, answered: 0 }
  const questions = list.map((q, i) => ({ id: `N${i + 1}`, text: q.text }))
  const found = await parallel(MATCHERS[run.subject].map((m) => () => safe(matchPrompt(run, questions), { label: `match${round}:${run.runId}:${m}`, phase: 'Match', model: MODELS[m], schema: MATCH })))
  const maps = found.map((f) => Object.fromEntries((f ? f.matches : []).map((x) => [x.id, x.audit])))
  const result = await answer(run, round, questions, maps)
  return { asked: questions.length, answered: result && result.status === 'answered' ? result.answered || 0 : 0, status: result ? result.status : 'error', summary: result ? result.summary : '' }
}

const results = await pipeline(
  RUNS,
  async (run) => {
    const asked = await safe(askPrompt(run), { label: `ask:${run.runId}`, phase: 'Ask', model: MODELS[run.subject], schema: QUESTIONS })
    return { run, first: await matchAndAnswer(run, 1, asked ? asked.questions : []) }
  },
  async (state) => {
    const built = await safe(buildPrompt(state.run, state.first.status === 'answered'), { label: `build:${state.run.runId}`, phase: 'Build', model: MODELS[state.run.subject] })
    return { ...state, built: built !== null }
  },
  async (state) => {
    const points = await safe(reviewPrompt(state.run), { label: `review:${state.run.runId}`, phase: 'Ask again', model: MODELS[state.run.subject], schema: QUESTIONS })
    return { ...state, second: await matchAndAnswer(state.run, 2, points ? points.questions : []) }
  },
  async (state) => {
    if (state.second.answered === 0) return { ...state, repaired: false }
    const fixed = await safe(repairPrompt(state.run), { label: `repair:${state.run.runId}`, phase: 'Repair', model: MODELS[state.run.subject] })
    return { ...state, repaired: fixed !== null }
  },
)
return results.map((r) => (r ? { runId: r.run.runId, subject: r.run.subject, first: r.first, built: r.built, second: r.second, repaired: r.repaired } : null))
