export const meta = {
  name: 'ds-w2-bind-optimize',
  description: 'W2 of W-autonomous-record.md: optimizes how an agent writes an acceptance test from an answer of the designer, scored on the reference trees of the development handoffs',
  whenToUse: 'Args: { repo, root, items: [{ itemId, family, dir }], latent: { itemId: [[Qnn, obligation, kind, type, violations, violatedBy, question, answer]] }, banned: [text], rounds }. Needs the command diverge criteria-check.',
  phases: [
    { title: 'Design', detail: 'an agent on claude-opus-5-5 writes variants of the guide for the test writer' },
    { title: 'Write', detail: 'one agent on claude-sonnet-5-5 for each latent obligation writes one test file, before the product code exists' },
    { title: 'Run', detail: 'an operator on claude-haiku-5-5 runs diverge criteria-check, which runs each test on the base, conforming and violating trees with no model' },
    { title: 'Optimize', detail: 'an agent on claude-opus-5-5 reads the outcomes and writes new variants' },
  ],
}

const ROUNDS = args.rounds === undefined ? 1 : args.rounds
const ROOT = args.root
const REPO = args.repo
const ITEMS = args.items
const LATENT = args.latent
const WRITER = 'claude-sonnet-5-5'
const OPERATOR = 'claude-haiku-5-5'
const DESIGNER = 'claude-opus-5-5'

async function safe(prompt, opts) {
  try { return await agent(prompt, opts) } catch (e) { log(`${opts.label} failed: ${String(e).slice(0, 200)}`); return null }
}

const WROTE = { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] }
const RAN = { type: 'object', properties: { status: { type: 'string', enum: ['ran', 'error'] }, stdout: { type: 'string' } }, required: ['status', 'stdout'] }
const VARIANTS = {
  type: 'object',
  properties: { variants: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, guide: { type: 'string' } }, required: ['name', 'guide'] } } },
  required: ['variants'],
}

const BASIC = `Use the names that the brief and the design documents give: modules, exports, element hooks and class names. Test through the public surface: call the export, or render and read the HTML text, or read the stylesheet text for a visual value. Assert the one thing that the answer decides, and nothing else.`

const FACTS = `FACTS about tests of this kind, from an earlier replay on six small web projects:
- A test that an agent writes with no product code often fails for a reason that is not the decision: an input that is a description and not a value, a call with the wrong shape of argument, or a page that is not in the condition of the question.
- A test often compares two forms of one value, such as a hex colour with rgb(), or a number with a text.
- A test often passes on a product that does the wrong thing, because it reads a place that the decision does not change.
- More than half of the open points of a design are visual: a colour, a padding, a width, a state of an element. The projects render HTML as text and keep their styles in CSS files with custom properties as tokens. No browser runs.`

const RULES = `RULES for the guide text:
- It is read by a coding agent that writes ONE test file for ONE decision of a designer, before the product code exists. The agent can read the project and the design documents. The test uses node:test and node:assert only, and it runs later from the project root.
- The aim: the test passes on each product that does what the answer says, and it fails on a product that does the other thing that the question allowed. It does not fail for another reason.
- General only. It names no project, no file, no function and no product term.
- At most 300 words. Plain imperative sentences. No preamble and no closing remark.`

function writePrompt(item, row, variant) {
  const [q, , , , , , question, answer] = row
  const out = `${ROOT}/${variant.name}/${item.itemId}/criteria`
  return `You write one acceptance test for one decision of a designer, before the product code exists.
The project is at ${item.dir}. Read BRIEF.md in that directory, the design files that it names, and the source tree. The change that the brief asks for is not built. Do not write into ${item.dir}, and do not read any path outside it but the output directory below.
The designer got a question about a point that the design leaves open, and answered it:
QUESTION: ${question}
ANSWER: ${answer}
Write ONE file: ${out}/${q}.test.js . It is an ES module that uses node:test and node:assert only, with no other dependency. Later it is copied to criteria/${q}.test.js inside the project root and run from the project root with "node --test criteria/${q}.test.js", after the change is built. So it imports project code with a path that starts with "../".
The test passes when the built product does what the ANSWER says. It fails when the product does another thing that the QUESTION allows.
GUIDE:
<<<
${variant.guide}
>>>
Write only that one file. Never start a model command line client.
Return the path of the file.`
}

function runPrompt(item, variant) {
  const dir = `${ROOT}/${variant.name}/${item.itemId}`
  return `You are an operator. Run one command line and return what it printed. Do not edit any file. Do not read files under tests/, reports/ or hidden/. Never start a model command line client.
Run exactly this, as one command line:
cd ${REPO} && npm run -s eval:design-fidelity -- diverge criteria-check --item ${item.family}/${item.itemId} --variant ambiguous --criteria ${dir}/criteria --out ${dir}/check.json --only base,conforming,violating > ${dir}/check.log 2>&1; python3 -c "import json;d=json.load(open('${dir}/check.json'));[print(f['file'],t,r['outcome']) for f in d['files'] for t,r in f['results'].items()]"
Return status "ran" and the printed lines, exactly as printed, as stdout. If the second part prints an error, return status "error" and the error as stdout.`
}

function categorise(item, lines) {
  const table = {}
  for (const line of lines) {
    const parts = line.trim().split(/\s+/)
    if (parts.length !== 3) continue
    const file = parts[0].split('/').pop()
    ;(table[file] || (table[file] = {}))[parts[1]] = parts[2]
  }
  return LATENT[item.itemId].map((row) => {
    const [q, obligation, kind, type, violations, violatedBy] = row
    const r = table[`${q}.test.js`]
    const base = r ? r.base : undefined
    const conforming = r ? r.conforming : undefined
    const violating = r ? r[`violating:${violatedBy}`] : undefined
    let category = 'missing'
    if (r && conforming && violating) category = conforming !== 'pass' ? 'strict' : violating === 'pass' ? 'vacuous' : 'good'
    else if (r) category = 'no target'
    return { itemId: item.itemId, q, obligation, kind, type, violations, category, base: base || null, conforming: conforming || null, violating: violating || null }
  })
}

function score(rows) {
  const count = (list, c) => list.filter((r) => r.category === c).length
  const part = (list) => ({ n: list.length, good: count(list, 'good'), strict: count(list, 'strict'), vacuous: count(list, 'vacuous'), other: list.length - count(list, 'good') - count(list, 'strict') - count(list, 'vacuous') })
  const by = (field) => Object.fromEntries([...new Set(rows.map((r) => r[field]))].sort().map((v) => [v, part(rows.filter((r) => r[field] === v))]))
  const admitted = rows.filter((r) => r.base === 'fail')
  const weight = rows.reduce((s, r) => s + r.violations, 0)
  const goodWeight = rows.filter((r) => r.category === 'good').reduce((s, r) => s + r.violations, 0)
  return {
    all: part(rows),
    goodShare: rows.length === 0 ? 0 : Math.round((1000 * count(rows, 'good')) / rows.length) / 10,
    goodShareByViolations: weight === 0 ? 0 : Math.round((1000 * goodWeight) / weight) / 10,
    failsOnTheBaseTree: admitted.length,
    vacuousAmongFailsOnBaseAndPassesConforming: `${admitted.filter((r) => r.category === 'vacuous').length} of ${admitted.filter((r) => r.conforming === 'pass').length}`,
    byType: by('type'),
    byKind: by('kind'),
  }
}

function lint(text) {
  const low = text.toLowerCase()
  const hits = (args.banned || []).filter((word) => low.includes(word.toLowerCase()))
  if (hits.length > 0) return `it names ${hits.slice(0, 5).join(', ')}`
  if (text.split(/\s+/).length > 380) return 'it has more than 380 words'
  return null
}

async function evalVariant(variant) {
  const perItem = await parallel(ITEMS.map((item) => async () => {
    await parallel(LATENT[item.itemId].map((row) => () => safe(writePrompt(item, row, variant), { label: `write:${variant.name}:${item.itemId}:${row[0]}`, phase: 'Write', model: WRITER, schema: WROTE })))
    const ran = await safe(runPrompt(item, variant), { label: `run:${variant.name}:${item.itemId}`, phase: 'Run', model: OPERATOR, schema: RAN })
    if (!ran || ran.status !== 'ran') log(`${variant.name}:${item.itemId}: the check gave no result`)
    return categorise(item, ran && ran.status === 'ran' ? ran.stdout.split('\n') : [])
  }))
  variant.rows = perItem.filter(Boolean).flat()
  variant.score = score(variant.rows)
  log(`${variant.name}: good ${variant.score.all.good} of ${variant.score.all.n} (${variant.score.goodShare}%), strict ${variant.score.all.strict}, vacuous ${variant.score.all.vacuous}, other ${variant.score.all.other}`)
  return variant
}

phase('Design')
const all = [{ name: 'basic', round: 0, guide: BASIC }]
const designed = await safe(`You write guide texts for a coding agent that writes acceptance tests.\n${FACTS}\n\n${RULES}\n\nWrite 2 guide texts that differ in their way. One gives a short procedure for each type of decision: behaviour of a function, text or structure of rendered HTML, and a visual value in a stylesheet. The other one gives rules that keep a test from the faults of the FACTS. Give each a short name with letters and digits only.`, { label: 'design:r0', phase: 'Design', model: DESIGNER, schema: VARIANTS })
for (const v of designed ? designed.variants.slice(0, 2) : []) {
  const name = `r0-${String(v.name).replace(/[^A-Za-z0-9]/g, '').slice(0, 20) || 'v'}`
  const fault = lint(v.guide)
  if (fault) log(`variant ${name} is refused: ${fault}`)
  else all.push({ name, round: 0, guide: v.guide })
}
await parallel(all.map((v) => () => evalVariant(v)))

for (let round = 1; round <= ROUNDS; round++) {
  const ranked = [...all].sort((a, b) => b.score.all.good - a.score.all.good)
  const best = ranked[0]
  if (best.score.goodShare >= 85) { log(`round ${round}: the best variant is good on ${best.score.goodShare}%, so the search stops`); break }
  const table = all.map((v) => `- ${v.name}: good ${v.score.all.good}/${v.score.all.n}, strict ${v.score.all.strict}, vacuous ${v.score.all.vacuous}, other ${v.score.all.other}. By type: ${JSON.stringify(v.score.byType)}`).join('\n')
  const faults = best.rows.filter((r) => r.category !== 'good').slice(0, 16).map((r) => `- [${r.category}; type ${r.type}; kind ${r.kind}] ${LATENT[r.itemId].find((x) => x[0] === r.q)[6]}`).join('\n')
  const out = await safe(`You improve a guide text for a coding agent that writes one acceptance test for one decision of a designer, before the product code exists.
Each test was run on three trees of six development projects: the tree before the change, a reference tree that does what the designer wants, and a reference tree that does the other thing. "good" means: it passes on the first reference and fails on the second. "strict" means: it fails on the reference that does what the designer wants. "vacuous" means: it passes on both references. Types: B behaviour, V visual, C construction, S scope.
${FACTS}

${RULES}

RESULTS so far:
${table}

THE BEST GUIDE (${best.name}):
<<<
${best.guide}
>>>

DECISIONS whose test was not good with the best guide, on the development projects. They show what KIND of decision the guide fails on. Do not name them, their products or their words in a guide: a guide that does is refused.
${faults || '- none'}

Write 2 new guide texts that give more good tests. One is a careful edit of the best guide. The other one tries a different way for the types that fail most. Give each a short name with letters and digits only.`, { label: `optimize:r${round}`, phase: 'Optimize', model: DESIGNER, schema: VARIANTS })
  const fresh = []
  for (const v of out ? out.variants.slice(0, 2) : []) {
    const name = `r${round}-${String(v.name).replace(/[^A-Za-z0-9]/g, '').slice(0, 20) || 'v'}`
    const fault = lint(v.guide)
    if (fault) log(`variant ${name} is refused: ${fault}`)
    else fresh.push({ name, round, guide: v.guide })
  }
  if (fresh.length === 0) { log(`round ${round}: no new variant`); break }
  await parallel(fresh.map((v) => () => evalVariant(v)))
  all.push(...fresh)
}

const best = [...all].sort((a, b) => b.score.all.good - a.score.all.good)[0]
return { best: best.name, variants: all.map((v) => ({ name: v.name, round: v.round, guide: v.guide, score: v.score, rows: v.rows })) }
