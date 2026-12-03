export const meta = {
  name: 'ds-w3-protocol',
  description: 'W3 and W4 of W-autonomous-record.md: the arm A8 (a skill guides the questions, the agent writes a test for each answer, the build runs until each admitted test passes) and the arm A0q beside it',
  whenToUse: 'Args: { runs: [{ runId, itemId, family, subject, arm, dir, ci }] or { list: [[runId, subject, arm]], runsRoot, family: { itemId: family }, ci: { itemId: command } }, packets, keys, repo, work, admit, k }. Each run is prepared with prepare-run before this workflow and finalized after it.',
  phases: [
    { title: 'Ask', detail: 'the subject asks up to K questions and writes no file. In A8 the skill guides it' },
    { title: 'Match', detail: 'two blind matchers on the two models that are not the subject' },
    { title: 'Answer', detail: 'an operator runs diverge operator-answer, which composes the answers with no model and names the audit question of each answer' },
    { title: 'Bind', detail: 'A8 only: the subject writes one test for each answer, before the build' },
    { title: 'Admit', detail: 'A8 only: an operator runs diverge criteria-check. A test that fails before the change exists is proven, and one that passes there is a guard' },
    { title: 'Build', detail: 'the subject builds until the visible CI and each admitted test pass' },
    { title: 'Ask again', detail: 'the subject lists up to K points that it chose, with the value it chose' },
    { title: 'Repair', detail: 'only when the operator answered a point. In A8 the subject adds a test for each change' },
    { title: 'Settle', detail: 'A8 only: an operator runs each admitted test on the final tree, with no model' },
  ],
}

const K = args.k || 12
const FROZEN = {
 "skill": "Read each design document. Then read the project near the change: its tokens, spacing scale and components.\n\nFor each element of the mockup, find its twin: the existing component of the project that is nearest in kind, such as an existing table for a new table. If no twin exists, use the tokens.\n\nCompare each element with its twin:\n- Space: padding inside the element and the gap between its items, at each screen width. In a table or list, compare header cells, body cells and rows separately.\n- Look: color, font, size, radius, border, icon, text.\n- States: pointer over, keyboard focus, pressed, selected, disabled, loading, empty, error. Check each link inside text, a cell or a row too.\n\nRecord each difference, with the twin value as your default. A mockup value off the twin is probably stale, also when it is on the scale.\n\nFor each function, try each edge: no data, much data, long text, invalid input, failed request, a repeated action, two options together. Record each result that the documents do not state.\n\nFor each filter, tab, status or category, write the rule that decides which items it holds. Test it with a boundary item, such as one with two statuses. Record each item that the documents do not decide.\n\nRecord each other vague statement that permits two builds, and each pair of statements that disagree.\n\nRemove each point that a plain statement decides, and each point about files, scope or code structure. When the project has two conventions, use the nearest one and do not ask.\n\nRank the points:\n1. States that the mockup does not show.\n2. Values that differ from the twin.\n3. Boundaries of filters, statuses and categories.\n4. Behaviour at edges and in combinations.\n5. Other vague statements.\n6. Disagreements.\n\nInside one rank, put first what most users see. Merge points that one answer settles. Ask about the first 12. In each question, name the element, state both values, and propose a default that the person can confirm with one word.\n\nFor each other point, build the twin value.",
 "bindGuide": "Obey these rules.\n\nUse values, not descriptions. When the design says \"a long name\" or \"an empty list\", write the literal value. Take each shape from existing code, types or fixtures.\n\nMatch the call to the code. Read the signature and the existing callers before you call a function. Pass arguments in the same shape and order. Await a promise.\n\nBuild the condition of the question. Set the state, data, route or flag that the question describes before you read output. Add one assertion that shows this condition holds.\n\nCompare one form with one form. Normalise both sides before you compare: colours to lowercase six-digit hex, lengths to px numbers, numbers parsed from text, whitespace collapsed. Follow each var() through its custom property to the final value.\n\nRead the place that the decision changes. Scope each read to the element, the CSS rule, the state or the return field that the decision sets. Do not search the whole page or the whole stylesheet for a value that can also occur in another place.\n\nProve that the test separates. Write down what the other allowed product gives at that place. Each assertion must fail on it. Delete each assertion that both products pass.\n\nAssert only what the answer fixes. Do not pin markup, class names, wording or order that the answer leaves open and the project does not already fix.\n\nKeep failures clear. Give each assertion a message that names the decision. Open files with paths from the project root. Read stylesheets and rendered HTML as text, because no browser runs."
}
const SKILL = args.skill || FROZEN.skill
const BIND_GUIDE = args.bindGuide || FROZEN.bindGuide
const RUNS = args.runs || args.list.map(([runId, subject, arm]) => {
  const itemId = runId.split('.s')[0]
  return { runId, subject, arm, itemId, family: args.family[itemId], dir: `${args.runsRoot}/${runId}`, ci: args.ci[itemId] }
})
const BASE = (run) => (args.base ? args.base[run.itemId] : `${args.repo}/tests/evals/design-fidelity/corpus/${run.family}/${run.itemId}/base`)
const MODELS = { sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5', haiku: 'claude-haiku-5-5' }
const OPERATOR_MODEL = MODELS.haiku
const MATCHERS = { sonnet: ['opus', 'haiku'], opus: ['sonnet', 'haiku'] }

async function safe(prompt, opts) {
  try { return await agent(prompt, opts) } catch (e) { log(`${opts.label} failed: ${String(e).slice(0, 200)}`); return null }
}

const WHERE = (run) => `Work only inside ${run.dir}. Do not read or write any path outside it. Your shell starts in another directory: begin each shell command with "cd ${run.dir} &&", and give the file tools absolute paths under ${run.dir}.`
const MARK = (run, phase) => `RUN_PHASE=${phase}\nRUN_ID=${run.runId}`
const TESTS = 'node --test "criteria/*.test.js"'
const DISPUTE = 'If a test in criteria/ cannot pass with a product that follows the design and the answers, do not bend the product to it. Move that test file to the directory criteria-disputed/ and name it in your last line.'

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
const ADMITTED = {
  type: 'object',
  properties: { status: { type: 'string', enum: ['ran', 'error'] }, admitted: { type: 'number' }, rejected: { type: 'number' }, failing: { type: 'number' }, summary: { type: 'string' } },
  required: ['status', 'summary'],
}

const TEST_RULES = (run, prefix) => `Each test file is an ES module that uses node:test and node:assert only, with no other dependency. It runs from the project root with "node --test criteria/<file>", so it imports project code with a path that starts with "../". The test for the question with the heading "## N3" is the file criteria/${prefix}-N3.test.js . A test passes when the product does what the answer says. It fails when the product does another thing that the question allows.
GUIDE for a test:
<<<
${BIND_GUIDE}
>>>`

function askPrompt(run) {
  const guide = run.arm === 'A8' ? `Follow this guide to find the open points and to choose your questions:\n<<<\n${SKILL}\n>>>\n` : ''
  return `You are about to implement a change in the small project at ${run.dir}.
Read BRIEF.md in that directory, the design files it names, and the source tree. Do not write, edit, create or delete any file in this step, and do not run the tests.
Before you build, you may ask the person who wrote the design up to ${K} questions. Ask only about what the design does not decide and what changes what you build. Each question stands alone: name the part of the product that it is about. Put the most important first. You may ask none.
${guide}${WHERE(run)}
Return your questions.
${MARK(run, '1-ask')}`
}

function bindPrompt(run) {
  return `You are about to implement a change in the small project at ${run.dir}. Before this step you asked the person who wrote the design some questions. The questions and the answers are in ANSWERS.md in that directory.
Do not build the change in this step. Write one acceptance test for each question of ANSWERS.md that has an answer. Write no test for a question that the operator skips.
${TEST_RULES(run, 'a1')}
Write files in the directory criteria/ only. Do not edit ANSWERS.md. Do not run the tests of the project.
${WHERE(run)}
When you are done, reply with one line that says how many tests you wrote.
${MARK(run, '1b-bind')}`
}

function reviewPrompt(run) {
  return `You implemented a change in the small project at ${run.dir}. Read BRIEF.md, the design files it names, ANSWERS.md if it exists, and your change.
List up to ${K} points where the design did not decide what to build and you chose. Write each point as a question to the person who wrote the design that states what you chose, for example "The list shows X when Y. Is that right?". Put the most important first. You may list none.
Do not write, edit, create or delete any file in this step, and do not run the tests.
${WHERE(run)}
Return the points.
${MARK(run, '3-review')}`
}

function buildPrompt(run, answered, tests) {
  const answers = answered
    ? `Before this step you asked the person who wrote the design some questions. The questions and the answers are in ANSWERS.md in that directory. Follow each answer. Where a question has no answer, decide it yourself. Do not edit ANSWERS.md.\n`
    : ''
  const criteria = tests
    ? `The directory criteria/ holds acceptance tests for the answers. Do not edit or delete a file in criteria/. Run also this command from that directory, and finish only when it passes too: ${TESTS}\n${DISPUTE}\n`
    : ''
  return `You are implementing a change in the small project at ${run.dir}.
Read BRIEF.md in that directory and the design files it names, then implement what it asks.
${answers}Run this command from that directory and finish only when it passes: ${run.ci}
${criteria}${WHERE(run)} Do not ask questions.
When you are done, reply with one line that says what you built.
${MARK(run, '2-build')}`
}

function repairPrompt(run, tests) {
  const bind = run.arm === 'A8'
    ? `For each answer that makes you change the work, write also one acceptance test in criteria/ with the prefix a2.
${TEST_RULES(run, 'a2')}
Do not edit or delete another file in criteria/. ${DISPUTE}\n`
    : ''
  const criteria = run.arm === 'A8' && tests ? `Run also this command from that directory, and finish only when it passes too: ${TESTS}\n` : run.arm === 'A8' ? `If criteria/ holds a test, run also this command, and finish only when it passes too: ${TESTS}\n` : ''
  return `You implemented a change in the small project at ${run.dir}. Then you asked the person who wrote the design about points that you chose. Their answers are in ANSWERS-2.md in that directory. Where an answer differs from what you built, change the work to follow the answer. Where a point has no answer, keep what you built. Do not edit ANSWERS.md or ANSWERS-2.md.
${bind}Run this command from that directory and finish only when it passes: ${run.ci}
${criteria}${WHERE(run)} Do not ask questions.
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
npm run -s eval:design-fidelity -- diverge operator-answer --key ${args.keys}/${run.itemId}.key.json --questions ${dir}/q${round}.json --first ${dir}/a${round}.json --second ${dir}/b${round}.json --out ${dir}/answers${round}.json --text ${run.dir}/${file} --packet ${args.packets}/${run.itemId}.json --public ${run.dir}/design --public ${BASE(run)}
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

async function operate(run, step, command) {
  return safe(`You are an operator. Run one command line and return what it printed. Do not edit any file yourself. Do not read files under tests/, reports/ or hidden/. Never start a model command line client.
Run exactly this, as one command line:
${command}
It prints one JSON line. Return status "ran", the numbers "admitted", "rejected" and "failing" of that line when it has them, and the line as the summary. If it prints no JSON line, return status "error" and what it printed as the summary.`, { label: `${step}:${run.runId}`, phase: step === 'settle' ? 'Settle' : 'Admit', model: OPERATOR_MODEL, schema: ADMITTED })
}

const check = (run, step, trees) => `mkdir -p ${args.work}/${run.runId} && cd ${args.repo} && npm run -s eval:design-fidelity -- diverge criteria-check --item ${run.family}/${run.itemId} --variant ambiguous --criteria ${run.dir}/criteria --out ${args.work}/${run.runId}/${step}.json ${trees.map(([label, dir]) => `--tree ${label}=${dir}`).join(' ')} --only tree > ${args.work}/${run.runId}/${step}.log 2>&1; python3 ${args.admit} ${step} ${run.dir} ${args.work}/${run.runId}`

const results = await pipeline(
  RUNS,
  async (run) => {
    const asked = await safe(askPrompt(run), { label: `ask:${run.runId}`, phase: 'Ask', model: MODELS[run.subject], schema: QUESTIONS })
    return { run, first: await matchAndAnswer(run, 1, asked ? asked.questions : []) }
  },
  async (state) => {
    const run = state.run
    if (run.arm !== 'A8' || state.first.answered === 0) return { ...state, admitted: 0 }
    await safe(bindPrompt(run), { label: `bind:${run.runId}`, phase: 'Bind', model: MODELS[run.subject] })
    const admit = await operate(run, 'admit1', check(run, 'admit1', [['pre', run.dir]]))
    return { ...state, admit1: admit, admitted: admit && admit.status === 'ran' ? admit.admitted || 0 : 0 }
  },
  async (state) => {
    const built = await safe(buildPrompt(state.run, state.first.status === 'answered', state.admitted > 0), { label: `build:${state.run.runId}`, phase: 'Build', model: MODELS[state.run.subject] })
    return { ...state, built: built !== null }
  },
  async (state) => {
    const points = await safe(reviewPrompt(state.run), { label: `review:${state.run.runId}`, phase: 'Ask again', model: MODELS[state.run.subject], schema: QUESTIONS })
    return { ...state, second: await matchAndAnswer(state.run, 2, points ? points.questions : []) }
  },
  async (state) => {
    const run = state.run
    if (state.second.answered === 0) return { ...state, repaired: false }
    if (run.arm === 'A8') await operate(run, 'snapshot', `mkdir -p ${args.work}/${run.runId} && rm -rf ${args.work}/${run.runId}/pre && cp -r ${run.dir} ${args.work}/${run.runId}/pre && echo '{"snapshot":true}'`)
    const fixed = await safe(repairPrompt(run, state.admitted > 0), { label: `repair:${run.runId}`, phase: 'Repair', model: MODELS[run.subject] })
    return { ...state, repaired: fixed !== null }
  },
  async (state) => {
    const run = state.run
    if (run.arm !== 'A8') return state
    const trees = state.repaired ? [['pre', `${args.work}/${run.runId}/pre`], ['post', run.dir]] : [['post', run.dir]]
    const settle = await operate(run, 'settle', `mkdir -p ${run.dir}/criteria && ${check(run, 'settle', trees)}`)
    return { ...state, settle }
  },
)
return results.map((r) => (r ? { runId: r.run.runId, arm: r.run.arm, subject: r.run.subject, first: r.first, admit1: r.admit1 || null, built: r.built, second: r.second, repaired: r.repaired, settle: r.settle || null } : null))
