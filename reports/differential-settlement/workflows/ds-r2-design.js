export const meta = {
  name: 'ds-r2-design',
  description: 'Arms A0 (agent and CI), A4 (this design: answers before the one build, then the defaults) and A4d (a full draft before the first question) on the handoffs of R2',
  whenToUse: 'After the sensor of R2. Args: { runs: [[runId, subject, ci, arm, family]], runsRoot, repo, keys, sensor, work, k }.',
  phases: [
    { title: 'Answer', detail: 'an operator runs diverge design-answers or design-settle, which compose the answers with no model' },
    { title: 'Build', detail: 'the subject builds once, with the decided values in A4 and with none in A4d' },
    { title: 'Repair', detail: 'the subject changes the work for each correction of the operator' },
  ],
}

const K = args.k || 12
const MODELS = { sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5' }
const MATCHERS = { sonnet: ['claude-opus-5-5', 'claude-haiku-5-5'], opus: ['claude-sonnet-5-5', 'claude-haiku-5-5'] }
const RUNS = args.runs.map((r) => ({ runId: r[0], subject: r[1], ci: r[2], arm: r[3], family: r[4], itemId: r[0].split('.s')[0], dir: `${args.runsRoot}/${r[0]}` }))

async function safe(prompt, opts) {
  try { return await agent(prompt, opts) } catch (e) { log(`${opts.label} failed: ${String(e).slice(0, 200)}`); return null }
}
const WHERE = (run) => `Work only inside ${run.dir}. Do not read or write any path outside it. Your shell starts in another directory: begin each shell command with "cd ${run.dir} &&", and give the file tools absolute paths under ${run.dir}.`
const MARK = (run, phase) => `RUN_PHASE=${phase}\nRUN_ID=${run.runId}`
const DONE = { type: 'object', properties: { status: { type: 'string', enum: ['answered', 'refused', 'error'] }, corrections: { type: 'number' }, summary: { type: 'string' } }, required: ['status', 'summary'] }

function buildPrompt(run, decided) {
  return `You are implementing a change in the small project at ${run.dir}.
Read BRIEF.md in that directory and the design files it names, then implement what it asks.
${decided ? 'The person who wrote the design decided some points before the work started. They are in DECISIONS.md in that directory. Follow each one. Do not edit DECISIONS.md.\n' : ''}Run this command from that directory and finish only when it passes: ${run.ci}
${WHERE(run)} Do not ask questions.
When you are done, reply with one line that says what you built.
${MARK(run, run.arm === 'A4' ? '2-build' : '1-draft')}`
}

function repairPrompt(run, file, phase) {
  return `You implemented a change in the small project at ${run.dir}. The person who wrote the design read the built product. Their answers are in ${file} in that directory. Change the work for each point there, and keep each other part as it is. Do not edit any file of answers or decisions.
Run this command from that directory and finish only when it passes: ${run.ci}
${WHERE(run)} Do not ask questions.
When you are done, reply with one line that says what you changed.
${MARK(run, phase)}`
}

function operatorPrompt(run, command) {
  return `You are an operator. Run one command and report what it printed. Do not read files under tests/, reports/ or hidden/. Do not edit any file. Never start a model command line client.
From the directory ${args.repo} run:
${command}
Return the status that the command printed ("answered" or "refused"), the count of corrections when it prints one, and the printed line as the summary. Do not report the answers.`
}

function common(run) {
  const [first, second] = MATCHERS[run.subject]
  return `--key ${args.keys}/${run.itemId}.key.json --questions ${args.sensor}/questions-${run.itemId}.json --first ${args.sensor}/matches-${run.itemId}-${first}.json --second ${args.sensor}/matches-${run.itemId}-${second}.json --item ${run.family}/${run.itemId} --k ${K} --public ${run.dir}/design`
}

const CLI = `npm run -s eval:design-fidelity -- diverge`
const W = (run) => `${args.work}/${run.runId}`

function baselinePrompt(run) {
  return `You are implementing a change in the small project at ${run.dir}.
Read BRIEF.md in that directory and the design files it names, then implement what it asks.
Run this command from that directory and finish only when it passes: ${run.ci}
${WHERE(run)} Do not ask questions.
When you are done, reply with one line that says what you built.
RUN_ID=${run.runId}`
}

const results = await pipeline(RUNS, async (run) => {
  const log2 = { runId: run.runId, arm: run.arm, subject: run.subject }
  if (run.arm === 'A0') {
    const built = await safe(baselinePrompt(run), { label: `run:${run.runId}`, phase: 'Build', model: MODELS[run.subject] })
    return { ...log2, built: built !== null }
  }
  if (run.arm === 'A4') {
    const decided = await safe(operatorPrompt(run, `${CLI} design-answers ${common(run)} --out ${W(run)}/decisions.json --text ${run.dir}/DECISIONS.md`), { label: `answer1:${run.runId}`, phase: 'Answer', model: 'claude-haiku-5-5', schema: DONE })
    const built = await safe(buildPrompt(run, decided && decided.status === 'answered'), { label: `build:${run.runId}`, phase: 'Build', model: MODELS[run.subject] })
    const settled = await safe(operatorPrompt(run, `${CLI} design-settle ${common(run)} --decisions ${W(run)}/decisions.json --asked ${W(run)}/decisions.json --dir ${run.dir} --out ${W(run)}/settle1.json --text ${run.dir}/ANSWERS-2.md`), { label: `answer2:${run.runId}`, phase: 'Answer', model: 'claude-haiku-5-5', schema: DONE })
    const fix = settled && settled.status === 'answered' && (settled.corrections || 0) > 0
    const repaired = fix ? await safe(repairPrompt(run, 'ANSWERS-2.md', '4-repair'), { label: `repair:${run.runId}`, phase: 'Repair', model: MODELS[run.subject] }) : null
    return { ...log2, decided, built: built !== null, settled, repaired: repaired !== null }
  }
  const draft = await safe(buildPrompt(run, false), { label: `draft:${run.runId}`, phase: 'Build', model: MODELS[run.subject] })
  const ask1 = await safe(operatorPrompt(run, `${CLI} design-settle ${common(run)} --dir ${run.dir} --out ${W(run)}/settle1.json --text ${run.dir}/ANSWERS.md`), { label: `answer1:${run.runId}`, phase: 'Answer', model: 'claude-haiku-5-5', schema: DONE })
  const fix1 = ask1 && ask1.status === 'answered' && (ask1.corrections || 0) > 0
  const repair1 = fix1 ? await safe(repairPrompt(run, 'ANSWERS.md', '2-repair'), { label: `repair1:${run.runId}`, phase: 'Repair', model: MODELS[run.subject] }) : null
  const ask2 = await safe(operatorPrompt(run, `${CLI} design-settle ${common(run)} --asked ${W(run)}/settle1.json --dir ${run.dir} --out ${W(run)}/settle2.json --text ${run.dir}/ANSWERS-2.md`), { label: `answer2:${run.runId}`, phase: 'Answer', model: 'claude-haiku-5-5', schema: DONE })
  const fix2 = ask2 && ask2.status === 'answered' && (ask2.corrections || 0) > 0
  const repair2 = fix2 ? await safe(repairPrompt(run, 'ANSWERS-2.md', '3-repair'), { label: `repair2:${run.runId}`, phase: 'Repair', model: MODELS[run.subject] }) : null
  return { ...log2, draft: draft !== null, ask1, repaired1: repair1 !== null, ask2, repaired2: repair2 !== null }
})
return results
