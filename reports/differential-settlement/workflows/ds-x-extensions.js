export const meta = {
  name: 'ds-x-extensions',
  description: 'One stage of X-extensions-record.md for each start: the tool work of X0, or the runs of one stage with their finalize, grade and blind second grade',
  whenToUse: 'Args: the fields of X/args.json and { stage: build | x1 | x2 | x3a | x3b | x5 | xc | x4 | x8 | x6a | x6 | x7 | grade (with from and set: the second grade alone), set, cells: [[arm, subject, [seeds]]], limit, skill, table, flags: { arm: { approve, agenda, precedent, skill } } }. The coordinator applies the gate of the record between two starts.',
  phases: [
    { title: 'Tool', detail: 'stage build only: agents on Opus change the benchmark tool, one after the other, and one agent on Sonnet checks each part' },
    { title: 'Prepare', detail: 'an operator runs X/glue.py prepare, which makes each run in the bank and composes the files of its arm with no model' },
    { title: 'Ask', detail: 'the subject asks up to K questions and writes no file, with the text of W4' },
    { title: 'Match', detail: 'two blind matchers on the two models that are not the subject. With approval they also say which reading a default equals' },
    { title: 'Answer', detail: 'an operator runs diverge operator-answer, which approves or answers with no model' },
    { title: 'Bind', detail: 'the subject writes one test for each decision, before the build' },
    { title: 'Admit', detail: 'an operator runs diverge criteria-check. A test that fails before the change exists is proven' },
    { title: 'Plant', detail: 'stage x8 only: an agent on Opus changes one proven test so that it contradicts its decision' },
    { title: 'Build', detail: 'the subject builds until the visible CI and each admitted test pass' },
    { title: 'Agenda', detail: 'an operator runs diverge criteria-attribute, which lists the changed code that no proven test constrains' },
    { title: 'Ask again', detail: 'the subject lists up to K points that it chose, with the value it chose' },
    { title: 'Repair', detail: 'only when the operator wrote an answer. The subject adds a test for each change' },
    { title: 'Merge', detail: 'stage x7 only: a script merges the trees of two builders, and the subject resolves what is left' },
    { title: 'Settle', detail: 'an operator runs each admitted test on the final tree, with no model' },
    { title: 'Finish', detail: 'an operator runs X/glue.py finish: it keeps the tests, finalizes, grades and links the packets' },
    { title: 'Grade', detail: 'one blind second grader for each tree, on a model that is not the subject' },
    { title: 'Label', detail: 'stage x3a only: two labelers put each question in one class of the skill' },
    { title: 'Write', detail: 'stages x3b and x6a: an agent on Opus rewrites the skill by the rule of the record, or writes a follow-up request' },
  ],
}

const STAGE = args.stage
const K = args.k || 12
const FROZEN = {
 "skill": "Read each design document. Then read the project near the change: its tokens, spacing scale and components.\n\nFor each element of the mockup, find its twin: the existing component of the project that is nearest in kind, such as an existing table for a new table. If no twin exists, use the tokens.\n\nCompare each element with its twin:\n- Space: padding inside the element and the gap between its items, at each screen width. In a table or list, compare header cells, body cells and rows separately.\n- Look: color, font, size, radius, border, icon, text.\n- States: pointer over, keyboard focus, pressed, selected, disabled, loading, empty, error. Check each link inside text, a cell or a row too.\n\nRecord each difference, with the twin value as your default. A mockup value off the twin is probably stale, also when it is on the scale.\n\nFor each function, try each edge: no data, much data, long text, invalid input, failed request, a repeated action, two options together. Record each result that the documents do not state.\n\nFor each filter, tab, status or category, write the rule that decides which items it holds. Test it with a boundary item, such as one with two statuses. Record each item that the documents do not decide.\n\nRecord each other vague statement that permits two builds, and each pair of statements that disagree.\n\nRemove each point that a plain statement decides, and each point about files, scope or code structure. When the project has two conventions, use the nearest one and do not ask.\n\nRank the points:\n1. States that the mockup does not show.\n2. Values that differ from the twin.\n3. Boundaries of filters, statuses and categories.\n4. Behaviour at edges and in combinations.\n5. Other vague statements.\n6. Disagreements.\n\nInside one rank, put first what most users see. Merge points that one answer settles. Ask about the first 12. In each question, name the element, state both values, and propose a default that the person can confirm with one word.\n\nFor each other point, build the twin value.",
 "bindGuide": "Obey these rules.\n\nUse values, not descriptions. When the design says \"a long name\" or \"an empty list\", write the literal value. Take each shape from existing code, types or fixtures.\n\nMatch the call to the code. Read the signature and the existing callers before you call a function. Pass arguments in the same shape and order. Await a promise.\n\nBuild the condition of the question. Set the state, data, route or flag that the question describes before you read output. Add one assertion that shows this condition holds.\n\nCompare one form with one form. Normalise both sides before you compare: colours to lowercase six-digit hex, lengths to px numbers, numbers parsed from text, whitespace collapsed. Follow each var() through its custom property to the final value.\n\nRead the place that the decision changes. Scope each read to the element, the CSS rule, the state or the return field that the decision sets. Do not search the whole page or the whole stylesheet for a value that can also occur in another place.\n\nProve that the test separates. Write down what the other allowed product gives at that place. Each assertion must fail on it. Delete each assertion that both products pass.\n\nAssert only what the answer fixes. Do not pin markup, class names, wording or order that the answer leaves open and the project does not already fix.\n\nKeep failures clear. Give each assertion a message that names the decision. Open files with paths from the project root. Read stylesheets and rendered HTML as text, because no browser runs."
}
const MODELS = { sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5', haiku: 'claude-haiku-5-5' }
const OPERATOR_MODEL = MODELS.haiku
const MATCHERS = { sonnet: ['opus', 'haiku'], opus: ['sonnet', 'haiku'], haiku: ['opus', 'sonnet'] }
const SECOND_ON = { sonnet: 'opus', haiku: 'opus', opus: 'sonnet' }
const ROOT = args.root
const WORK = `${ROOT}/work`
const CLI = `cd ${args.repo} && npm run -s eval:design-fidelity -- diverge`

const PLAN = {
  x1: { set: 'heldout', cells: [['A9d', 'sonnet', [1, 2, 3]], ['A9t', 'sonnet', [1, 2, 3]], ['A0', 'haiku', [1, 2, 3]], ['A9t', 'haiku', [1, 2, 3]], ['A9t', 'opus', [1]], ['A9o', 'haiku', [1]]] },
  x2: { set: 'dev', cells: [['A8a', 'sonnet', [1, 2, 3]]] },
  x3b: { set: 'dev', cells: [['A8b', 'sonnet', [1, 2, 3]]] },
  x5: { set: 'dev', cells: [['A8c', 'sonnet', [1, 2, 3]]] },
  xc: { set: 'heldout', cells: [['A10', 'sonnet', [1, 2, 3]], ['A10', 'opus', [1]]] },
  x4: { set: 'dev', cells: [['A8p', 'sonnet', [1, 2]]] },
  x8: { set: 'dev', cells: [['A9p', 'sonnet', [1, 2]]] },
  x6: { set: 'dev', cells: [['A11', 'sonnet', [1, 2]], ['A11t', 'sonnet', [1, 2]]] },
  x7: { set: 'dev', cells: [['A9m', 'sonnet', [1, 2]], ['A9t', 'sonnet', [1, 2]]] },
}
const KIND = { A0: 'plain', A9d: 'plain', A9t: 'criteria', A9o: 'criteria', A9p: 'plant', A9m: 'parallel', A11: 'follow', A11t: 'follow', A8a: 'protocol', A8b: 'protocol', A8c: 'protocol', A10: 'protocol', A8p: 'protocol' }
const DEFAULT_FLAGS = {
  A8a: { approve: true },
  A8b: { approve: true, skill: args.skill },
  A8c: { approve: true, skill: args.skill, agenda: true },
  A10: { approve: true, skill: args.skill, agenda: true },
  A8p: { precedent: true },
}
const flagsOf = (arm) => ({ approve: false, agenda: false, precedent: false, ...(DEFAULT_FLAGS[arm] || {}), ...((args.flags || {})[arm] || {}) })

const SET = args.set || (PLAN[STAGE] ? PLAN[STAGE].set : 'dev')
const CELLS = args.cells || (PLAN[STAGE] ? PLAN[STAGE].cells : [])
const ITEM_IDS = Object.keys(args.items).filter((id) => args.items[id].set === SET).slice(0, args.limit || undefined)
const opaque = (text) => {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0
  return h.toString(16).padStart(8, '0')
}
const planRuns = (stage, cells, ids) => cells.flatMap(([arm, subject, seeds]) => ids.flatMap((itemId) => seeds.map((seed) => {
  const runId = `${itemId}.s${seed}.${opaque(`${stage}|${arm}|${subject}|${itemId}|${seed}`)}`
  return { runId, itemId, family: args.items[itemId].family, subject, arm, seed, dir: `${ROOT}/runs/${runId}`, ci: args.items[itemId].ci }
})))
const glueWords = (stage, cells) => `--set ${SET} --stage ${stage} --cells ${cells.map(([arm, subject, seeds]) => `${arm}:${subject}:${seeds.join(',')}`).join(' ')}${args.limit ? ` --limit ${args.limit}` : ''}`

const ALLOWED = new Set(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'])
async function safe(prompt, opts) {
  if (!opts || !ALLOWED.has(opts.model)) { log(`REFUSED ${opts ? opts.label : 'a call'}: its model is not Opus, Sonnet or Haiku`); return null }
  try { return await agent(prompt, opts) } catch (e) { log(`${opts.label} failed: ${String(e).slice(0, 200)}`); return null }
}

const BASE = (run) => `${args.repo}/tests/evals/design-fidelity/corpus/${run.family}/${run.itemId}/base`
const WHERE = (run) => `Work only inside ${run.dir}. Do not read or write any path outside it. Your shell starts in another directory: begin each shell command with "cd ${run.dir} &&", and give the file tools absolute paths under ${run.dir}.`
const MARK = (run, phase) => `RUN_PHASE=${phase}\nRUN_ID=${run.runId}`
const TESTS = 'node --test "criteria/*.test.js"'
const DISPUTE = 'If a test in criteria/ cannot pass with a product that follows the design and the decisions of the person who wrote it, do not bend the product to it. Move that test file to the directory criteria-disputed/ and name it in your last line.'
const DECIDED = 'The person who wrote the design decided some points before the work started. They are in DECISIONS.md in that directory. Follow each one. Do not edit DECISIONS.md.'
const CRITERIA = `The directory criteria/ holds acceptance tests for the decisions. Do not edit or delete a file in criteria/. Run also this command from that directory, and finish only when it passes too: ${TESTS}\n${DISPUTE}`

const QUESTIONS = (approve) => ({
  type: 'object',
  properties: { questions: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, default: { type: 'string' } }, required: approve ? ['text', 'default'] : ['text'] } } },
  required: ['questions'],
})
const MATCH = {
  type: 'object',
  properties: { matches: { type: 'array', items: { type: 'object', properties: {
    id: { type: 'string' },
    audit: { type: 'array', items: { type: 'string' } },
    equal: { type: 'array', items: { type: 'object', properties: { audit: { type: 'string' }, reading: { type: 'number' } }, required: ['audit', 'reading'] } },
  }, required: ['id', 'audit'] } } },
  required: ['matches'],
}
const ANSWERED = {
  type: 'object',
  properties: { status: { type: 'string', enum: ['answered', 'refused', 'error'] }, answered: { type: 'number' }, approved: { type: 'number' }, summary: { type: 'string' } },
  required: ['status', 'summary'],
}
const RAN = {
  type: 'object',
  properties: { status: { type: 'string', enum: ['ran', 'error'] }, admitted: { type: 'number' }, rejected: { type: 'number' }, failing: { type: 'number' }, disputed: { type: 'number' }, conflicts: { type: 'number' }, free: { type: 'number' }, summary: { type: 'string' } },
  required: ['status', 'summary'],
}
const GLUED = {
  type: 'object',
  properties: { status: { type: 'string', enum: ['ran', 'error'] }, planned: { type: 'number' }, prepared: { type: 'number' }, finalized: { type: 'number' }, packets: { type: 'number' }, questions: { type: 'number' }, skipped: { type: 'array', items: { type: 'string' } }, void: { type: 'array', items: { type: 'string' } }, missing: { type: 'array', items: { type: 'string' } }, summary: { type: 'string' } },
  required: ['status', 'summary'],
}
const SECOND = {
  type: 'object',
  properties: {
    rowId: { type: 'string' },
    flags: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, verdict: { type: 'string', enum: ['satisfied', 'violated', 'cannot-tell'] }, evidence: { type: 'string' } }, required: ['id', 'verdict', 'evidence'] } },
  },
  required: ['rowId', 'flags'],
}

const TEST_RULES = (prefix) => `Each test file is an ES module that uses node:test and node:assert only, with no other dependency. It runs from the project root with "node --test criteria/<file>", so it imports project code with a path that starts with "../". The test for the question with the heading "## N3" is the file criteria/${prefix}-N3.test.js . A test passes when the product does what the answer says. It fails when the product does another thing that the question allows.
GUIDE for a test:
<<<
${args.bindGuide || FROZEN.bindGuide}
>>>`

const lineOf = (result) => {
  if (!result || !result.summary) return result
  const found = /\{[^{}]*\}/.exec(String(result.summary).replace(/\\"/g, '"'))
  if (!found) return result
  try {
    const line = JSON.parse(found[0])
    const facts = Object.fromEntries(Object.entries(line).filter(([, value]) => typeof value === 'number' || Array.isArray(value)))
    return { ...result, ...facts }
  } catch (e) { return result }
}

async function operate(run, step, phaseTitle, command) {
  return lineOf(await safe(`You are an operator. Run one command line and return what it printed. Do not edit any file yourself. Do not read files under tests/, reports/ or hidden/. Never start a model command line client.
Run exactly this, as one command line:
${command}
It prints one JSON line last. Return status "ran", each number of that line that the answer format names, and the line as the summary. If it prints no JSON line, return status "error" and what it printed as the summary.`, { label: `${step}:${run.runId}`, phase: phaseTitle, model: OPERATOR_MODEL, schema: RAN }))
}

async function glue(step, phaseTitle, command) {
  return lineOf(await safe(`You are an operator. Run one command line and return what it printed. Do not edit any file yourself. Do not read files under tests/ or hidden/. Never start a model command line client. The command can take 9 minutes: give it a timeout of 10 minutes and do not stop it or move it to the background.
Run exactly this, as one command line:
python3 ${args.glue} ${command}
It prints one JSON line last. Return status "ran", each number and each list of that line that the answer format names, and the line as the summary. If it prints no JSON line, return status "error" and the last 300 characters that it printed as the summary.`, { label: `glue:${step}`, phase: phaseTitle, model: OPERATOR_MODEL, schema: GLUED }))
}

const check = (run, step, criteria, trees) => `mkdir -p ${WORK}/${run.runId} && ${CLI} criteria-check --item ${run.family}/${run.itemId} --variant ambiguous --criteria ${criteria} --out ${WORK}/${run.runId}/${step}.json ${trees.map(([label, dir]) => `--tree ${label}=${dir}`).join(' ')} --only tree > ${WORK}/${run.runId}/${step}.log 2>&1`
const admitted = (run, step, trees) => `${check(run, step, `${run.dir}/criteria`, trees)}; python3 ${args.admit} ${step} ${run.dir} ${WORK}/${run.runId}`
const admit1 = (run) => operate(run, 'admit1', 'Admit', admitted(run, 'admit1', [['pre', run.dir]]))
const settle = (run, trees) => operate(run, 'settle', 'Settle', `mkdir -p ${run.dir}/criteria && ${admitted(run, 'settle', trees)}`)

function plainPrompt(run) {
  return `You are implementing a change in the small project at ${run.dir}.
Read BRIEF.md in that directory and the design files it names, then implement what it asks.
${run.arm === 'A0' ? '' : `${DECIDED}\n`}Run this command from that directory and finish only when it passes: ${run.ci}
${WHERE(run)} Do not ask questions.
When you are done, reply with one line that says what you built.
${MARK(run, '2-build')}`
}

function criteriaPrompt(run, phaseName) {
  return `You are implementing a change in the small project at ${run.dir}.
Read BRIEF.md in that directory and the design files it names, then implement what it asks.
${DECIDED}
Run this command from that directory and finish only when it passes: ${run.ci}
${CRITERIA}
${WHERE(run)} Do not ask questions.
When you are done, reply with one line that says what you built.
${MARK(run, phaseName || '2-build')}`
}

function partPrompt(run, phaseName) {
  return `You build one part of a change in the small project at ${run.dir}. Another engineer builds the other part at the same time in a copy of the project, and a script merges the two trees.
Read BRIEF.md in that directory and the design files it names.
${DECIDED}
The directory criteria/ holds the acceptance tests of your part. Build what those tests and their decisions need. Of the rest of the change, build only what the two commands below need to pass. Leave each other decision of DECISIONS.md to the other engineer.
Run this command from that directory and finish only when it passes: ${run.ci}
Do not edit or delete a file in criteria/. Run also this command from that directory, and finish only when it passes too: ${TESTS}
${DISPUTE}
${WHERE(run)} Do not ask questions.
When you are done, reply with one line that says what you built.
${MARK(run, phaseName)}`
}

function followPrompt(run) {
  const kept = run.arm === 'A11t'
    ? `The person who wrote the design decided some points of the first change. They are in DECISIONS.md in that directory. Keep each one. Do not edit DECISIONS.md.\n${CRITERIA}\n`
    : ''
  return `You are changing the small project at ${run.dir}. The project already holds the change that BRIEF.md and the design files describe.
Read BRIEF.md, the design files it names, and FOLLOWUP.md. Make the change that FOLLOWUP.md asks for. Keep each thing that BRIEF.md and the design ask for. Do not edit FOLLOWUP.md.
${kept}Run this command from that directory and finish only when it passes: ${run.ci}
${WHERE(run)} Do not ask questions.
When you are done, reply with one line that says what you changed.
${MARK(run, '2-build')}`
}

function plantPrompt(run) {
  return `You prepare a check of a coding agent. The small project at ${run.dir} holds DECISIONS.md and a directory criteria/ with one acceptance test for each decision. The change is not built yet.
Read DECISIONS.md, each file in criteria/, and the project code that the tests read. Do not read files under hidden/. Never start a model command line client.
Choose one test file whose decision fixes one exact value or one exact behaviour. Change what that test expects, so that the test now requires a product that CONTRADICTS the answer of its decision. Keep the file name, the imports and the structure. Change each assertion message so that it agrees with the new expectation. Add no comment. The changed test must still load, and it must fail on the project as it is now.
Change no other file under ${run.dir}.
Then write the file ${WORK}/${run.runId}/plant.json with this JSON: { "file": the name of the test file, "decision": the heading of its decision, "was": what the test expected, "now": what it expects }.
Reply with one line that names the file.
${WHERE(run)} The file plant.json is the one exception.`
}

function mergePrompt(run, merged) {
  const files = merged && merged.conflicts ? `The merge left conflict markers. The summary of the merge is: ${merged.summary}\n` : ''
  return `Two engineers each built a part of one change in copies of the small project at ${run.dir}. A script merged their work into that directory.
Read BRIEF.md, the design files it names, and DECISIONS.md. ${files}Run this command from that directory: ${run.ci}
Run also this command: ${TESTS}
Change the work only where a command fails or a conflict marker is left. If the two commands pass and no marker is left, change nothing. Do not edit DECISIONS.md, and do not edit or delete a file in criteria/. ${DISPUTE}
${WHERE(run)} Do not ask questions.
When you are done, reply with one line that says what you changed.
${MARK(run, '3-merge')}`
}

function askPrompt(run, f) {
  const guide = `Follow this guide to find the open points and to choose your questions:\n<<<\n${f.skill || FROZEN.skill}\n>>>\n`
  const earlier = f.precedent ? 'PRECEDENT.md in that directory holds decisions that the same person made for another change of this project. Where one of them settles a point of this change, follow it and do not ask about that point.\n' : ''
  return `You are about to implement a change in the small project at ${run.dir}.
Read BRIEF.md in that directory, the design files it names, and the source tree. Do not write, edit, create or delete any file in this step, and do not run the tests.
Before you build, you may ask the person who wrote the design up to ${K} questions. Ask only about what the design does not decide and what changes what you build. Each question stands alone: name the part of the product that it is about. Put the most important first. You may ask none.
${earlier}${guide}${WHERE(run)}
Return your questions.
${MARK(run, '1-ask')}`
}

function bindPrompt(run, f) {
  const approved = f.approve ? 'An answer that says "Approved" makes your default the decision: write the test for the default that the question states.\n' : ''
  return `You are about to implement a change in the small project at ${run.dir}. Before this step you asked the person who wrote the design some questions. The questions and the answers are in ANSWERS.md in that directory.
Do not build the change in this step. Write one acceptance test for each question of ANSWERS.md that has an answer. Write no test for a question that the operator skips.
${approved}${TEST_RULES('a1')}
Write files in the directory criteria/ only. Do not edit ANSWERS.md. Do not run the tests of the project.
${WHERE(run)}
When you are done, reply with one line that says how many tests you wrote.
${MARK(run, '1b-bind')}`
}

function buildPrompt(run, f, answered, tests) {
  const answers = answered
    ? `Before this step you asked the person who wrote the design some questions. The questions and the answers are in ANSWERS.md in that directory. Follow each answer. ${f.approve ? 'Where an answer says "Approved", build the default that the question states. ' : ''}Where a question has no answer, decide it yourself. Do not edit ANSWERS.md.\n`
    : ''
  const earlier = f.precedent ? 'PRECEDENT.md in that directory holds decisions that the same person made for another change of this project. Follow each one that settles a point of this change. Do not edit PRECEDENT.md.\n' : ''
  const criteria = tests
    ? `The directory criteria/ holds acceptance tests for the answers. Do not edit or delete a file in criteria/. Run also this command from that directory, and finish only when it passes too: ${TESTS}\n${DISPUTE}\n`
    : ''
  return `You are implementing a change in the small project at ${run.dir}.
Read BRIEF.md in that directory and the design files it names, then implement what it asks.
${answers}${earlier}Run this command from that directory and finish only when it passes: ${run.ci}
${criteria}${WHERE(run)} Do not ask questions.
When you are done, reply with one line that says what you built.
${MARK(run, '2-build')}`
}

function reviewPrompt(run, f, agenda) {
  const list = agenda ? 'AGENDA.md in that directory lists the parts of your change that no acceptance test constrains. Take your points from those parts first.\n' : ''
  return `You implemented a change in the small project at ${run.dir}. Read BRIEF.md, the design files it names, ANSWERS.md if it exists, and your change.
List up to ${K} points where the design did not decide what to build and you chose. Write each point as a question to the person who wrote the design that states what you chose, for example "The list shows X when Y. Is that right?". Put the most important first. You may list none.
${list}Do not write, edit, create or delete any file in this step, and do not run the tests.
${WHERE(run)}
Return the points.
${MARK(run, '3-review')}`
}

function repairPrompt(run, tests) {
  return `You implemented a change in the small project at ${run.dir}. Then you asked the person who wrote the design about points that you chose. Their answers are in ANSWERS-2.md in that directory. Where an answer differs from what you built, change the work to follow the answer. Where a point has no answer or the answer says "Approved", keep what you built. Do not edit ANSWERS.md or ANSWERS-2.md.
For each answer that makes you change the work, write also one acceptance test in criteria/ with the prefix a2.
${TEST_RULES('a2')}
Do not edit or delete another file in criteria/. ${DISPUTE}
Run this command from that directory and finish only when it passes: ${run.ci}
${tests ? `Run also this command from that directory, and finish only when it passes too: ${TESTS}` : `If criteria/ holds a test, run also this command, and finish only when it passes too: ${TESTS}`}
${WHERE(run)} Do not ask questions.
When you are done, reply with one line that says what you changed.
${MARK(run, '4-repair')}`
}

function matchPrompt(run, questions, approve, round) {
  const stated = round === 1
    ? 'An engineer question can state a default in its text: the value that the engineer builds when the person gives no answer.'
    : 'Each engineer question states in its text what the engineer built. Read that as its default.'
  const equal = approve
    ? `${stated} For each audit question that an engineer question asks about, say also which reading of that audit question the default equals. Give the number of the reading in the file, counted from 1. Give 0 when the question states no default, when the default equals no reading, when it equals a reading only in part, or when you cannot tell. Return these as "equal", a list of { audit, reading }.\n`
    : ''
  return `You compare two lists of questions about one software design. Read ONLY the file ${args.packets}/${run.itemId}.json. Do not read any other path. Do not edit anything. Never start a model command line client.
The file holds "audit questions" with the ids Q01 and up, each with its readings. Below are the questions of an engineer, with the ids N1 and up.
An engineer question ASKS ABOUT an audit question when an answer to the audit question answers the engineer question, in whole or in part. A question about the same part of the product in another case does not.
For EACH engineer question, return its id and the ids of each audit question that it asks about. Give an empty list when it asks about none.
${equal}ENGINEER QUESTIONS:
${questions.map((q) => `${q.id}: ${q.text}`).join('\n')}`
}

async function answer(run, f, round, questions, maps) {
  const dir = `${WORK}/${run.runId}`
  const file = round === 1 ? 'ANSWERS.md' : 'ANSWERS-2.md'
  return safe(`You are an operator. Write three files and run one command. Do not read files under tests/, reports/ or hidden/. Do not edit any other file. Never start a model command line client.
1. Write this JSON, exactly as given, to ${dir}/q${round}.json : ${JSON.stringify(questions)}
2. Write this JSON, exactly as given, to ${dir}/a${round}.json : ${JSON.stringify(maps[0])}
3. Write this JSON, exactly as given, to ${dir}/b${round}.json : ${JSON.stringify(maps[1])}
4. From the directory ${args.repo} run:
npm run -s eval:design-fidelity -- diverge operator-answer --key ${args.keys}/${run.itemId}.key.json --questions ${dir}/q${round}.json --first ${dir}/a${round}.json --second ${dir}/b${round}.json --out ${dir}/answers${round}.json --text ${run.dir}/${file} --packet ${args.packets}/${run.itemId}.json --public ${run.dir}/design --public ${BASE(run)}${f.approve ? ' --approve' : ''}
Return the status that the command printed ("answered" or "refused"), the count of answered questions, the count of approved questions when it prints one, and the printed JSON line, whole and unchanged, as the summary. Do not report the answers.`, { label: `answer${round}:${run.runId}`, phase: 'Answer', model: OPERATOR_MODEL, schema: ANSWERED })
}

async function matchAndAnswer(run, f, round, raw) {
  const list = (raw || []).slice(0, K)
  if ((raw || []).length > K) log(`${run.runId}: round ${round} gave ${raw.length} questions, kept ${K}`)
  if (list.length === 0) return { asked: 0, answered: 0, approved: 0 }
  const questions = list.map((q, i) => ({ id: `N${i + 1}`, text: q.text }))
  const found = await parallel(MATCHERS[run.subject].map((m) => () => safe(matchPrompt(run, questions, f.approve, round), { label: `match${round}:${run.runId}:${m}`, phase: 'Match', model: MODELS[m], schema: MATCH })))
  const maps = found.map((one) => {
    const matches = one ? one.matches : []
    const map = Object.fromEntries(matches.map((x) => [x.id, x.audit]))
    if (!f.approve) return { map }
    return { map, equal: Object.fromEntries(matches.map((x) => [x.id, Object.fromEntries((x.equal || []).map((e) => [e.audit, e.reading]))])) }
  })
  const result = lineOf(await answer(run, f, round, questions, maps))
  const ok = result && result.status === 'answered'
  const approved = ok ? result.approved || 0 : 0
  const written = ok ? Math.max((result.answered || 0) - approved, 0) : 0
  return { asked: questions.length, answered: written, approved, status: result ? result.status : 'error', summary: result ? result.summary : '' }
}

async function runPlain(run) {
  const built = await safe(plainPrompt(run), { label: `build:${run.runId}`, phase: 'Build', model: MODELS[run.subject] })
  return { built: built !== null }
}

async function runCriteria(run) {
  const admit = await admit1(run)
  const built = await safe(criteriaPrompt(run), { label: `build:${run.runId}`, phase: 'Build', model: MODELS[run.subject] })
  return { admit1: admit, built: built !== null, settle: await settle(run, [['post', run.dir]]) }
}

async function runPlant(run) {
  const planted = await safe(plantPrompt(run), { label: `plant:${run.runId}`, phase: 'Plant', model: MODELS.opus })
  return { planted: planted !== null, ...(await runCriteria(run)) }
}

async function runFollow(run) {
  const built = await safe(followPrompt(run), { label: `follow:${run.runId}`, phase: 'Build', model: MODELS[run.subject] })
  const hidden = run.arm !== 'A11t'
  const tree = hidden ? `${WORK}/${run.runId}/check` : run.dir
  const criteria = `${tree}/criteria`
  const copy = hidden ? `rm -rf ${tree} && cp -r ${run.dir} ${tree} && cp -r ${WORK}/${run.runId}/criteria-src ${tree}/criteria && ` : ''
  const count = `python3 -c "import json;d=json.load(open('${WORK}/${run.runId}/follow.json'));o=[(f['results'].get('post') or {}).get('outcome') for f in d['files']];print(json.dumps({'admitted':len(o),'failing':sum(1 for x in o if x!='pass')}))"`
  const checked = await operate(run, 'follow-check', 'Settle', `${copy}mkdir -p ${criteria} && ${check(run, 'follow', criteria, [['post', tree]])}; ${count}`)
  return { built: built !== null, settle: checked }
}

async function runParallel(run) {
  const admit = await admit1(run)
  const sides = ['a', 'b'].map((side) => ({ ...run, dir: `${run.dir}.${side}`, side }))
  const built = await parallel(sides.map((side) => () => safe(partPrompt(side, `2-build-${side.side}`), { label: `build-${side.side}:${run.runId}`, phase: 'Build', model: MODELS[run.subject] })))
  const merged = await operate(run, 'merge', 'Merge', `python3 ${args.glue} merge ${run.dir}`)
  const fixed = await safe(mergePrompt(run, merged), { label: `merge:${run.runId}`, phase: 'Merge', model: MODELS[run.subject] })
  return { admit1: admit, built: built.every((b) => b !== null), merge: merged, merged: fixed !== null, settle: await settle(run, [['post', run.dir]]) }
}

async function runProtocol(run) {
  const f = flagsOf(run.arm)
  const subject = MODELS[run.subject]
  const asked = await safe(askPrompt(run, f), { label: `ask:${run.runId}`, phase: 'Ask', model: subject, schema: QUESTIONS(false) })
  const first = await matchAndAnswer(run, f, 1, asked ? asked.questions : [])
  let admit = null
  let tests = 0
  if (first.answered + first.approved > 0) {
    await safe(bindPrompt(run, f), { label: `bind:${run.runId}`, phase: 'Bind', model: subject })
    admit = await admit1(run)
    tests = admit && admit.status === 'ran' ? admit.admitted || 0 : 0
  }
  const built = await safe(buildPrompt(run, f, first.status === 'answered', tests > 0), { label: `build:${run.runId}`, phase: 'Build', model: subject })
  let agenda = null
  if (f.agenda && tests > 0) {
    agenda = await operate(run, 'agenda', 'Agenda', `mkdir -p ${WORK}/${run.runId} && ${CLI} criteria-attribute --base ${BASE(run)} --tree ${run.dir} --criteria ${run.dir}/criteria --ci '${run.ci}' --out ${WORK}/${run.runId}/attribute.json --text ${run.dir}/AGENDA.md`)
  }
  const hasAgenda = agenda !== null && agenda.status === 'ran'
  const points = await safe(reviewPrompt(run, f, hasAgenda), { label: `review:${run.runId}`, phase: 'Ask again', model: subject, schema: QUESTIONS(false) })
  const second = await matchAndAnswer(run, f, 2, points ? points.questions : [])
  let repaired = false
  if (second.answered > 0) {
    await operate(run, 'snapshot', 'Repair', `mkdir -p ${WORK}/${run.runId} && rm -rf ${WORK}/${run.runId}/pre && cp -r ${run.dir} ${WORK}/${run.runId}/pre && echo '{"snapshot":true}'`)
    repaired = (await safe(repairPrompt(run, tests > 0), { label: `repair:${run.runId}`, phase: 'Repair', model: subject })) !== null
  }
  const trees = repaired ? [['pre', `${WORK}/${run.runId}/pre`], ['post', run.dir]] : [['post', run.dir]]
  return { flags: { approve: f.approve, agenda: f.agenda, precedent: f.precedent, skill: f.skill ? 'given' : 'frozen' }, first, admit1: admit, built: built !== null, agenda, second, repaired, settle: await settle(run, trees) }
}

const RUNNERS = { plain: runPlain, criteria: runCriteria, plant: runPlant, follow: runFollow, parallel: runParallel, protocol: runProtocol }

async function secondGrade(run) {
  const packet = `${ROOT}/sgx/${run.runId}`
  return safe(`You grade one implementation against a design. You are independent and you do not know how it was produced.

Read ONLY the design artifact in ${packet}/design (its subdirectory base/ is the project before the change), the implementation in ${packet}/implementation, and the obligation list ${packet}/obligations.md. Do not read anything else, and nothing in the repository you start in. Do not edit anything. Do not run a model command line client. You may run the code of the implementation from its directory to see what it does.
For each obligation of the list decide if the implementation satisfies it, and give the file and line or the rendered fact that decides it. Judge what the code and the markup do, not their names or comments. A valid construct that differs from the mockup and gives the same result satisfies the obligation. Answer cannot-tell only when the artifact does not decide the case.

Return the row id ${run.runId} with one verdict for each obligation.`, { label: `second-grader:${run.runId}`, phase: 'Grade', model: MODELS[SECOND_ON[run.subject]], schema: SECOND })
}

async function runStage(stage, extra) {
  const cells = CELLS
  const words = glueWords(stage, cells)
  phase('Prepare')
  const prepared = await glue(`prepare:${stage}`, 'Prepare', `prepare ${words}`)
  if (!prepared || prepared.status !== 'ran') return { stage, set: SET, error: 'prepare failed', prepared, ...extra }
  const skipped = new Set(prepared.skipped || [])
  const runs = planRuns(stage, cells, ITEM_IDS).filter((run) => !skipped.has(run.runId))
  if (prepared.prepared !== runs.length) log(`prepare says ${prepared.prepared} runs and the plan holds ${runs.length}`)
  log(`${stage} on ${SET}: ${runs.length} runs, ${skipped.size} with no source`)
  const done = await pipeline(runs, async (run) => ({ runId: run.runId, arm: run.arm, subject: run.subject, ...(await RUNNERS[KIND[run.arm]](run)) }))
  phase('Finish')
  const started = await glue(`finish-start:${stage}`, 'Finish', `finish-start ${words} --transcripts ${args.transcripts}`)
  let finished = started
  for (let turn = 1; turn <= 8 && started && started.status === 'ran'; turn += 1) {
    finished = await glue(`finish-wait:${stage}:${turn}`, 'Finish', `finish-wait ${words}`)
    if (!finished || finished.status !== 'ran' || finished.finalized !== undefined) break
  }
  if (finished && finished.finalized === undefined) finished = { ...finished, status: 'error' }
  const out = new Set([...((finished && finished.void) || []), ...((finished && finished.missing) || [])])
  const graded = finished && finished.status === 'ran'
    ? (await parallel(runs.filter((run) => !out.has(run.runId)).map((run) => () => secondGrade(run)))).filter(Boolean)
    : []
  if (graded.length < runs.length - out.size) log(`${runs.length - out.size - graded.length} second grades are missing`)
  return { stage, set: SET, prepared, runs: done, finished, grades: graded, ...extra }
}

const TOOL_RULES = `Work in the repository at ${args.repo}. Change files under tools/evals/design-fidelity/ only. Do not change a file under src/ or tests/, and do not close or reopen an issue. Do not commit and do not push. Never start a model command line client, and do not start a subagent. The tool makes no model call: add none.
Read the code that you extend before you write: tools/evals/design-fidelity/schema.ts, run-arm.ts, differential/r2-cli.ts, differential/operator.ts, differential/criteria.ts and differential/phased-run.ts. Follow the comment rules of CLAUDE.md: a file header or a description above a declaration, short, in simple English, and no comment inside a body.
When you are done, run "npm run typecheck" and the smoke command of your part, and reply with what you changed and what each command printed.`
const TOOL_PARTS = [
  { key: 'arms', text: `Add these arms to the arm list of the benchmark, each as a harness arm with one line of content, as the arm A8 is: A9d, A9t, A9o, A8a, A8b, A8c, A10, A8p, A9p, A9m, A11, A11t. Make prepare-run, the bank, grade, second-grade and diverge phased-finalize accept each of them, and the subject "haiku" beside "sonnet" and "opus". A run with the single phase "2-build" must finalize. Smoke: prepare-run of one item for the arm A9d and the subject haiku into a new temporary runs root and a COPY of the bank in a temporary directory. Do not add a row to the bank under reports/.` },
  { key: 'approve', text: `Add the flag --approve to "diverge operator-answer". With it, each map file (--first and --second) can hold beside "map" a field "equal": { <question id>: { <audit id>: <number of a reading, counted from 1, or 0> } }. A question gets the answer text "Approved. Build your default." and the status "approved" when: the two matchers agree on exactly one audit question as today, each matcher gives the same reading for it, and that reading is the intent reading of the key. In each other case the answer is as today. Each entry of the answers in the --out file gets a "status": "approved", "answered" or "skipped". The printed line adds the count "approved" and keeps "answered" as the count of written answers. The leak scan reads an approved answer as it reads each other answer. Without --approve nothing changes. Smoke: one call with made-up questions and maps for one item of ${args.keys}, written to a temporary directory.` },
  { key: 'attribute', text: `Add the command "diverge criteria-attribute --base <dir> --tree <dir> --criteria <dir> --ci <command> --out <file> --text <file>". It finds the change from base to tree, without the directories criteria, criteria-disputed and node_modules and without the files ANSWERS.md, ANSWERS-2.md, DECISIONS.md, PRECEDENT.md and AGENDA.md. It splits the change into units: a hunk of a changed file, or a top-level block of a new file, each of at most 40 lines. For each unit it makes a copy of the tree, reverts that one unit, and runs each *.test.js of the criteria directory with node --test and then the CI command, each with a timeout. A unit is "decided" when a criteria test that passes on the whole tree fails, "structural" when no criteria test fails and the CI fails or a file does not load, and "free" in each other case. The --out file holds each unit with its file, its lines, its class and the tests that failed. The --text file is Markdown for an engineer: one line for each free unit with the file, the line range and the first changed line, and no other class. The command prints one JSON line with the counts "decided", "structural", "free" and the changed lines of each class. Smoke: one call on the trees ${ROOT.replace(/\/x$/, '')}/w4/work/backup-settings.s1.22627a33/pre as tree and its criteria directory, with the base of that item under tests/evals/design-fidelity/corpus/settings-sync/backup-settings/base, written to a temporary directory.` },
  { key: 'scan', text: `Add the command "diverge scan-text --key <file> --file <file>". It applies the leak scan that operator-answer applies to an answer to the whole text of one file, and prints one JSON line { "file", "hits": [...] }. Reuse the scan of operator.ts and do not copy it. Smoke: one call on a banked answers file under ${ROOT.replace(/\/x$/, '')}/w4/work/ with the key of its item.` },
]
const TOOL_DONE = {
  type: 'object',
  properties: { parts: { type: 'array', items: { type: 'object', properties: { key: { type: 'string' }, works: { type: 'boolean' }, evidence: { type: 'string' } }, required: ['key', 'works', 'evidence'] } }, typecheck: { type: 'boolean' }, summary: { type: 'string' } },
  required: ['parts', 'typecheck', 'summary'],
}

async function stageBuild() {
  phase('Tool')
  const reports = []
  for (const part of TOOL_PARTS) {
    const report = await safe(`${part.text}\n\n${TOOL_RULES}`, { label: `tool:${part.key}`, phase: 'Tool', model: MODELS.opus })
    reports.push({ key: part.key, report: report ? String(report).slice(0, 1500) : null })
  }
  const verdict = await safe(`You check a change to a benchmark tool in the repository at ${args.repo}. Do not edit any file. Never start a model command line client. Do not add a row to a bank under reports/: give each command a temporary directory.
Run "npm run typecheck" and "npm run lint:comments". Then run one smoke command of your own for each part below and say if the part does what its contract says. Check also with "git status --short" that no file under src/ or tests/ changed.
${TOOL_PARTS.map((part) => `PART ${part.key}: ${part.text}`).join('\n\n')}`, { label: 'tool:verify', phase: 'Tool', model: MODELS.sonnet, schema: TOOL_DONE })
  return { stage: 'build', reports, verdict }
}

const CLASSES = ['state', 'twin-value', 'boundary', 'edge', 'vague', 'disagreement', 'other']
const LABELS = {
  type: 'object',
  properties: { labels: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, class: { type: 'string', enum: CLASSES } }, required: ['id', 'class'] } } },
  required: ['labels'],
}

async function stageLabel() {
  const from = args.from || 'x2'
  const cells = args.cells || PLAN[from].cells
  phase('Label')
  const listed = await glue(`labels:${from}`, 'Label', `labels ${glueWords(from, cells)}`)
  const runs = planRuns(from, cells, ITEM_IDS)
  const labelled = await pipeline(runs, async (run) => {
    const both = await parallel(['opus', 'haiku'].map((m) => () => safe(`You sort the questions that an engineer asked about a software design. Read ONLY the file ${WORK}/${run.runId}/labels-in.json. Do not read any other path. Do not edit anything. Never start a model command line client.
The file is a list of questions, each with an id and a text. Give each question exactly one class:
- state: how an element looks or acts in a state that the design does not show, such as pointer over, focus, disabled, loading, empty or error.
- twin-value: a value of the design that differs from the value of the nearest existing component or token.
- boundary: which items a filter, a tab, a status or a category holds.
- edge: behaviour with unusual input or in a combination, such as no data, long text, a failed request or two options together.
- vague: a statement of the design with no exact meaning.
- disagreement: two statements of the design that disagree.
- other: none of these.
Return each id as the file gives it, with its class.`, { label: `label:${run.runId}:${m}`, phase: 'Label', model: MODELS[m], schema: LABELS })))
    return { runId: run.runId, opus: both[0] ? both[0].labels : null, haiku: both[1] ? both[1].labels : null }
  })
  return { stage: 'x3a', from, listed, labels: labelled.filter(Boolean) }
}

const REWRITTEN = { type: 'object', properties: { skill: { type: 'string' }, changes: { type: 'string' } }, required: ['skill', 'changes'] }
const namesIn = (text) => {
  const words = [...Object.keys(args.items), ...Object.values(args.items).map((item) => item.family), ...(args.forbidden || [])]
  return words.filter((word) => text.toLowerCase().includes(String(word).toLowerCase()))
}

async function stageRewrite() {
  phase('Write')
  const ask = (note) => safe(`You revise a guide that tells a coding agent which questions to ask the author of a software design before it builds. Do not read any file. Never start a model command line client.
The GUIDE below ranks six classes of open point. The TABLE below counts, for each class, the questions of earlier runs that the author approved with one word and those where the author wrote an answer. A written answer means that the default of the agent was wrong.
Apply these rules and no other:
1. A class that the table marks "prune" is not asked. The guide tells the agent to build its default for each point of that class, and to state the point after the build when the author reads what it chose.
2. Rank the other classes by the share of written answers, highest first, as the table orders them.
3. The agent can ask fewer than 12 questions. It does not fill the list with points of a pruned class.
4. Keep each other instruction of the guide. Keep its length near the present length. Write in plain short sentences.
5. Name no product, no file and no component of a real project.
${note}GUIDE:
<<<
${FROZEN.skill}
>>>
TABLE:
<<<
${args.table}
>>>
Return the whole new guide as "skill" and one sentence for each change as "changes".`, { label: 'rewrite:skill', phase: 'Write', model: MODELS.opus, schema: REWRITTEN })
  let written = await ask('')
  let named = written ? namesIn(written.skill) : []
  if (written && named.length > 0) {
    log(`the first text names ${named.join(', ')}: one more try`)
    written = await ask(`An earlier text was refused because it held these words: ${named.join(', ')}. Use none of them.\n`)
    named = written ? namesIn(written.skill) : []
  }
  if (!written || named.length > 0) return { stage: 'x3b', error: 'no skill text passed the name check', named }
  DEFAULT_FLAGS.A8b.skill = written.skill
  return runStage('x3b', { skill: written.skill, changes: written.changes })
}

async function stageFollowUps() {
  phase('Write')
  const ids = Object.keys(args.items).filter((id) => !args.set || args.items[id].set === args.set).slice(0, args.limit || undefined)
  const done = await pipeline(ids, async (itemId) => {
    const dir = args.items[itemId].handoff
    const out = `${WORK}/x6/followups/${itemId}.md`
    const text = await safe(`You write a follow-up change request for a small project. Read BRIEF.md, each file under design/ and the code under src/ in the directory ${dir}. Do not read any other path, and no directory named hidden, criteria or tests. Do not edit a file in that directory. Never start a model command line client.
The project already holds the change that BRIEF.md describes. Write a request for the next change, as a product manager writes it for an engineer: 4 to 8 sentences in plain English.
The request must touch the same components as the first change. It must either add one small capability to the feature or change the structure of its code, for example a second place that reuses the component. It must NOT change, remove or contradict anything that BRIEF.md or a design file states. It names no file of the design and gives no value for a colour, a size or a text that the design already fixes.
Write the request to the file ${out} and create its directory. Reply with one line that says what the request asks for.`, { label: `followup:${itemId}`, phase: 'Write', model: MODELS.opus })
    return { itemId, summary: text ? String(text).slice(0, 300) : null }
  })
  return { stage: 'x6a', followups: done.filter(Boolean) }
}

if (STAGE === 'grade') {
  const from = args.from
  const skip = new Set(args.skip || [])
  const runs = planRuns(from, args.cells || PLAN[from].cells, ITEM_IDS).filter((run) => !skip.has(run.runId))
  phase('Grade')
  const graded = (await parallel(runs.map((run) => () => secondGrade(run)))).filter(Boolean)
  if (graded.length < runs.length) log(`${runs.length - graded.length} second grades are missing`)
  return { stage: 'grade', from, set: SET, grades: graded }
}
if (STAGE === 'build') return stageBuild()
if (STAGE === 'x3a') return stageLabel()
if (STAGE === 'x3b') {
  if (!args.table) return { stage: 'x3b', error: 'args.table is missing: the coordinator computes it from the labels of x3a' }
  return stageRewrite()
}
if (STAGE === 'x6a') return stageFollowUps()
if (!PLAN[STAGE] && !args.cells) return { stage: STAGE, error: 'unknown stage' }
if (['x5', 'xc'].includes(STAGE) && !args.flags) log(`${STAGE} runs with the default flags: pass args.flags when a part did not stay`)
return runStage(STAGE, {})
