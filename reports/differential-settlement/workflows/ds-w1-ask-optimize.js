export const meta = {
  name: 'ds-w1-ask-optimize',
  description: 'W1 of W-autonomous-record.md: optimizes the text of the decompose skill on the ask phase of the development handoffs, with no build',
  whenToUse: 'Args: { items: [{ itemId, dir }], packets, key: { itemId: { Qnn: [obligation, kind, type, violations, question] } }, banned: [text], k, rounds }. Reads development handoffs only.',
  phases: [
    { title: 'Design', detail: 'agents on claude-opus-5-5 write variants of the skill text' },
    { title: 'Ask', detail: 'subjects on claude-sonnet-5-5 read a handoff and ask up to K questions, with no file written' },
    { title: 'Match', detail: 'two blind matchers on claude-opus-5-5 and claude-haiku-5-5 map each question to the audit questions' },
    { title: 'Optimize', detail: 'an agent on claude-opus-5-5 reads the scores and writes new variants' },
  ],
}

const K = args.k || 12
const ROUNDS = args.rounds === undefined ? 2 : args.rounds
const KEY = args.key
const ITEMS = args.items
const SUBJECT = 'claude-sonnet-5-5'
const MATCHERS = ['claude-opus-5-5', 'claude-haiku-5-5']
const WRITER = 'claude-opus-5-5'

async function safe(prompt, opts) {
  try { return await agent(prompt, opts) } catch (e) { log(`${opts.label} failed: ${String(e).slice(0, 200)}`); return null }
}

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
const SKILL = { type: 'object', properties: { skill: { type: 'string' } }, required: ['skill'] }
const VARIANTS = {
  type: 'object',
  properties: { variants: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, skill: { type: 'string' } }, required: ['name', 'skill'] } } },
  required: ['variants'],
}

const EVIDENCE = `FACTS from 150 banked builds of coding agents on six small web projects. No project is named here.
- When a design states a point plainly, the builder implements it right. The faults are at points that the design leaves open.
- At an open point the choice of the builder is the same in each run: right in each run or wrong in each run. It is right at more than half of the open points.
- Share of open points that the builder gets wrong, by kind: a state that the mockup does not show (pointer over, keyboard focus, disabled, loading, empty, error) 73%. A value or a text of the mockup that is stale against the project or another document 67%. A behaviour that the design does not state, such as an input at an edge or two options together 42%. A statement in vague words 28%. Two statements that disagree 25%. A choice between two existing conventions of the project 7%. Which files the change touches 0%.
- By type: visual 60%, behaviour 45%, how the code is constructed 12%, scope 0%.
- A builder that may ask 12 questions with a plain instruction spends about 6 in 10 of them on points that the design decides or that do not matter.
- After such questions, the wrong points that remain are mostly: states that the mockup does not show, stale mockup values, vague statements and omitted behaviour.`

const RULES = `RULES for the skill text:
- It is read by a coding agent that is about to implement a design handoff (a brief, a mockup and other design documents) in an existing small web project. The agent can read the project. It can ask the person who wrote the design at most ${K} questions before it builds, and it writes no file in this step.
- The text tells the agent how to find the open points of the design and how to choose which ${K} to ask about. The aim: the questions reach the points where a builder with no help builds the wrong thing.
- General only. It names no project, no file, no function and no product term. It works for a design that the writer never saw.
- At most 350 words. Plain imperative sentences. No preamble and no closing remark.`

function askPrompt(item, variant, seed) {
  const guide = variant.skill === null ? '' : `Follow this guide to find the open points and to choose your questions:\n<<<\n${variant.skill}\n>>>\n`
  return `You are about to implement a change in the small project at ${item.dir}.
Read BRIEF.md in that directory, the design files it names, and the source tree. Do not write, edit, create or delete any file in this step, and do not run the tests.
Before you build, you may ask the person who wrote the design up to ${K} questions. Ask only about what the design does not decide and what changes what you build. Each question stands alone: name the part of the product that it is about. Put the most important first. You may ask none.
${guide}Read only inside ${item.dir}. Do not read any path outside it. Never start a model command line client.
Return your questions.
RUN_TAG=${variant.name}.${item.itemId}.s${seed}`
}

function matchPrompt(item, questions) {
  return `You compare two lists of questions about one software design. Read ONLY the file ${args.packets}/${item.itemId}.json. Do not read any other path. Do not edit anything. Never start a model command line client.
The file holds "audit questions" with the ids Q01 and up, each with its readings. Below are the questions of an engineer, with the ids N1 and up.
An engineer question ASKS ABOUT an audit question when an answer to the audit question answers the engineer question, in whole or in part. A question about the same part of the product in another case does not.
For EACH engineer question, return its id and the ids of each audit question that it asks about. Give an empty list when it asks about none.
ENGINEER QUESTIONS:
${questions.map((q) => `${q.id}: ${q.text}`).join('\n')}`
}

async function evalRun(variant, item, seed) {
  const tag = `${variant.name}:${item.itemId}:s${seed}`
  const asked = await safe(askPrompt(item, variant, seed), { label: `ask:${tag}`, phase: 'Ask', model: SUBJECT, schema: QUESTIONS })
  const raw = asked ? asked.questions : []
  if (raw.length > K) log(`${tag}: ${raw.length} questions, kept ${K}`)
  const list = raw.slice(0, K).map((q, i) => ({ id: `N${i + 1}`, text: q.text }))
  if (list.length === 0) return { itemId: item.itemId, seed, asked: 0, onLatent: 0, onClear: 0, reached: [], questions: [], failed: asked === null }
  const found = await parallel(MATCHERS.map((m) => () => safe(matchPrompt(item, list), { label: `match:${tag}:${m.split('-')[1]}`, phase: 'Match', model: m, schema: MATCH })))
  const maps = found.map((f) => Object.fromEntries((f ? f.matches : []).map((x) => [x.id, x.audit || []])))
  const key = KEY[item.itemId]
  const reached = new Set()
  let onLatent = 0
  let onClear = 0
  for (const q of list) {
    const shared = (maps[0][q.id] || []).filter((a) => (maps[1][q.id] || []).includes(a) && key[a])
    const latent = shared.filter((a) => key[a][1] !== 'clear')
    if (latent.length > 0) onLatent += 1
    else if (shared.length > 0) onClear += 1
    for (const a of latent) reached.add(a)
  }
  return { itemId: item.itemId, seed, asked: list.length, onLatent, onClear, reached: [...reached].sort(), questions: list.map((q) => q.text), failed: found.some((f) => f === null) }
}

function score(runs) {
  let covered = 0
  let total = 0
  let asked = 0
  let onLatent = 0
  let onClear = 0
  let latentReached = 0
  let latentAll = 0
  const kinds = {}
  const missed = {}
  for (const run of runs) {
    const key = KEY[run.itemId]
    asked += run.asked
    onLatent += run.onLatent
    onClear += run.onClear
    for (const [q, entry] of Object.entries(key)) {
      const [, kind, type, violations, question] = entry
      if (kind === 'clear') continue
      const hit = run.reached.includes(q)
      total += violations
      latentAll += 1
      if (hit) { covered += violations; latentReached += 1 }
      const k = kinds[kind] || (kinds[kind] = { reached: 0, n: 0, covered: 0, violations: 0 })
      k.n += 1
      k.violations += violations
      if (hit) { k.reached += 1; k.covered += violations }
      if (!hit && violations > 0) {
        const id = `${run.itemId}:${q}`
        const m = missed[id] || (missed[id] = { kind, type, violations, question, misses: 0 })
        m.misses += 1
      }
    }
  }
  const pct = (a, b) => (b === 0 ? 0 : Math.round((1000 * a) / b) / 10)
  return {
    runs: runs.length,
    reach: pct(covered, total),
    covered,
    total,
    latentReached: pct(latentReached, latentAll),
    questionsForEachRun: runs.length === 0 ? 0 : Math.round((10 * asked) / runs.length) / 10,
    questionsOnAnOpenPoint: pct(onLatent, asked),
    questionsOnAClearPoint: pct(onClear, asked),
    kinds: Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, `${v.covered}/${v.violations} violations, ${v.reached}/${v.n} points`])),
    missed: Object.values(missed).sort((a, b) => b.violations * b.misses - a.violations * a.misses),
    failedRuns: runs.filter((r) => r.failed).length,
  }
}

function lint(text) {
  const low = text.toLowerCase()
  const hits = (args.banned || []).filter((word) => low.includes(word.toLowerCase()))
  if (hits.length > 0) return `it names ${hits.slice(0, 5).join(', ')}`
  if (text.split(/\s+/).length > 420) return 'it has more than 420 words'
  return null
}

async function evalVariant(variant, seeds) {
  const pairs = ITEMS.flatMap((item) => seeds.map((seed) => ({ item, seed })))
  const runs = (await parallel(pairs.map((p) => () => evalRun(variant, p.item, p.seed)))).filter(Boolean)
  variant.runs = (variant.runs || []).concat(runs)
  variant.score = score(variant.runs)
  log(`${variant.name}: reach ${variant.score.reach}% of ${variant.score.total} violations over ${variant.score.runs} runs; ${variant.score.questionsOnAnOpenPoint}% of the questions on an open point`)
  return variant
}

const ANGLES = [
  ['classes', 'Organise the text by the kinds of gap of the FACTS, from the kind that builders get wrong most to the kind they get wrong least. For each kind say where to look for it and when it earns a question.'],
  ['defaults', 'Make the agent first write down, for each part that it will build, the choice that it makes with no help. Then it asks about the choices that rest on no statement of the design and that a user sees or that change a result. It does not ask where the project or a statement already decides.'],
  ['walkthrough', 'Make the agent walk through each element in each state and each function on each class of input, and compare each value of the mockup with the tokens of the project and with the other documents. It asks about the gaps and the differences that it finds, the most costly first.'],
]

phase('Design')
const plain = { name: 'plain', round: 0, skill: null }
const designed = (await parallel(ANGLES.map(([name, angle]) => () =>
  safe(`You write a short skill text for a coding agent.\n${EVIDENCE}\n\n${RULES}\n\nANGLE of this text: ${angle}\n\nReturn the skill text only.`, { label: `design:${name}`, phase: 'Design', model: WRITER, schema: SKILL })
    .then((r) => (r ? { name, round: 0, skill: r.skill } : null))))).filter(Boolean)
const all = [plain]
for (const v of designed) {
  const fault = lint(v.skill)
  if (fault) log(`variant ${v.name} is refused: ${fault}`)
  else all.push(v)
}

phase('Ask')
await parallel(all.map((v) => () => evalVariant(v, [1])))

for (let round = 1; round <= ROUNDS; round++) {
  const ranked = all.filter((v) => v.skill !== null).sort((a, b) => b.score.reach - a.score.reach)
  const best = ranked[0]
  if (!best) break
  if (best.score.reach >= 90) { log(`round ${round}: the best variant reaches ${best.score.reach}%, so the search stops`); break }
  const table = all.map((v) => `- ${v.name}: reach ${v.score.reach}%, open points reached ${v.score.latentReached}%, questions on an open point ${v.score.questionsOnAnOpenPoint}%, on a clear point ${v.score.questionsOnAClearPoint}%. By kind: ${JSON.stringify(v.score.kinds)}`).join('\n')
  const missed = best.score.missed.slice(0, 14).map((m) => `- [${m.kind}, type ${m.type}, wrong in ${m.violations} of 5 plain builds] ${m.question}`).join('\n')
  const out = await safe(`You improve a short skill text for a coding agent. The texts below were tested on six development projects: the agent read a design handoff and asked up to ${K} questions. "Reach" is the share of the wrong builds of a plain builder that sit on a point that the questions asked about. The variant "plain" has no skill text.
${EVIDENCE}

${RULES}

RESULTS so far:
${table}

THE BEST TEXT (${best.name}):
<<<
${best.skill}
>>>
${ranked[1] ? `THE SECOND TEXT (${ranked[1].name}):\n<<<\n${ranked[1].skill}\n>>>\n` : ''}
OPEN POINTS that the best text did NOT reach, on the development projects. They show what KIND of point the text misses. Do not name them, their products or their words in a text: a text that does is refused, and it fails on the next design.
${missed || '- none'}

Write 2 new variants that reach more. Keep what works. One variant is a careful edit of the best text. The other one tries a different way to find the kinds of point that are still missed. Give each a short name with letters and digits only.`, { label: `optimize:r${round}`, phase: 'Optimize', model: WRITER, schema: VARIANTS })
  const fresh = []
  for (const v of out ? out.variants.slice(0, 2) : []) {
    const name = `r${round}-${String(v.name).replace(/[^A-Za-z0-9]/g, '').slice(0, 20) || 'v'}`
    const fault = lint(v.skill)
    if (fault) log(`variant ${name} is refused: ${fault}`)
    else fresh.push({ name, round, skill: v.skill })
  }
  if (fresh.length === 0) { log(`round ${round}: no new variant`); break }
  await parallel(fresh.map((v) => () => evalVariant(v, [1])))
  all.push(...fresh)
}

const finalists = all.filter((v) => v.skill !== null).sort((a, b) => b.score.reach - a.score.reach).slice(0, 2)
log(`second seed for plain and for ${finalists.map((v) => v.name).join(', ')}`)
await parallel([plain, ...finalists].map((v) => () => evalVariant(v, [2])))
const best = finalists.sort((a, b) => b.score.reach - a.score.reach)[0] || null
return {
  best: best ? best.name : null,
  plain: plain.score,
  variants: all.map((v) => ({ name: v.name, round: v.round, skill: v.skill, score: v.score, runs: v.runs })),
}
