export const meta = {
  name: 'design-fidelity-2b-ambiguous-r2',
  description: 'Copy of design-fidelity-2b-ambiguous for R2 of revision 2: new ambiguous handoffs on explicit families, with authors and readers kept away from the differential settlement reports',
  whenToUse: 'After reports/design-fidelity/corpus-revision-2.md and after the tool can hand out a seeded variant. Args: { families: [name], variant, mode: "reconcile" | "confirm", label, model }. Each agent runs on model (default claude-opus-5-5; no agent runs on claude-fable-5-2). Run mode reconcile, commit, then mode confirm.',
  phases: [
    { title: 'Schema', detail: 'one agent gives the seeded variant its question, kind and answer fields' },
    { title: 'Author', detail: 'one agent per family writes the ambiguous handoff of its items' },
    { title: 'Audit', detail: 'two blind readers per family answer the questions from the handoff alone' },
    { title: 'Reconcile', detail: 'one agent per family applies the audit rule to each blur' },
    { title: 'Freeze', detail: 'gold audit, new corpus version, new bank with the agent rows moved' },
  ],
}

const SPEC = 'reports/contrast-calibrated-settlement.md'
const RULE = 'reports/design-fidelity/corpus-revision-2.md'
const TOOLS = 'tools/evals/design-fidelity'
const TESTS = 'tests/evals/design-fidelity'
const OUT = 'reports/design-fidelity'

const cfg = Object.assign({ families: ['settings-sync', 'ui-panel', 'form-flow', 'card-list'], variant: 'ambiguous', mode: 'reconcile', label: null, skipSchema: false, model: 'claude-opus-5-5' }, args || {})
const confirm = cfg.mode === 'confirm'
const roundLabel = cfg.label || `ambiguous-${cfg.mode}`

async function safe(prompt, opts) {
  try {
    return await agent(prompt, Object.assign({ model: cfg.model }, opts))
  } catch (e) {
    log(`Agent ${opts.label} failed: ${String(e).slice(0, 300)}`)
    return null
  }
}
const list = (v) => Array.isArray(v) ? v : []

const RULES = `
RULES:
- Work in the repository checkout you start in. Other agents edit it now: edit only the paths named as yours and report anything else under openIssues.
- Do not commit, push, stash, switch branches or create worktrees. Do not touch src/, tools/formal/, tools/evals/design-intent/ or tests/evals/design-intent/. Do not add npm dependencies.
- Never start a model command line client. Do not run the whole test suite.
- Do not open, list or search reports/differential-settlement/ or any file in it, and do not read reports/design-fidelity/STATE.md. Do not read a file whose name holds "checks", "D1-D2", "R1", "D3r" or "R0". Do not read the git log or a diff of those paths. Your work does not need them.
- The rule of this work is ${RULE}: read it first, whole. The design record is ${SPEC}. The data contract is ${TOOLS}/schema.ts. ${TOOLS}/README.md is normative for the commands.
- The gold audit of one item is: npm run eval:design-fidelity -- audit --item <family>/<item> --gaps .
- Do not change an obligation, a contrast, a check, the artifact/ directory, the base tree or the visible suite of an item. The gold record is the intent, and it was audited before this work.
- Fixture and reference code under ${TESTS}/ is read by the lint gates. Run npx eslint on your paths and npm run lint:comments. The repository rules for tests, strict TypeScript and comments apply.
- Report honestly: each command with pass or fail, and each failure. Keep the structured report compact: plain text, no markdown.`

const REPORT = {
  type: 'object',
  properties: { status: { type: 'string', enum: ['clean', 'not-clean'] }, summary: { type: 'string' }, failures: { type: 'array', items: { type: 'string' } }, openIssues: { type: 'array', items: { type: 'string' } } },
  required: ['status', 'summary'],
}

const PACKETS = {
  type: 'object',
  properties: {
    family: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          itemId: { type: 'string' },
          packetDir: { type: 'string', description: 'A directory outside the repository with the handoff documents and base/' },
          latent: { type: 'number' },
          kinds: { type: 'array', items: { type: 'string' } },
          questions: {
            type: 'array',
            items: {
              type: 'object',
              properties: { qid: { type: 'string' }, question: { type: 'string' }, readings: { type: 'array', items: { type: 'string' } } },
              required: ['qid', 'question', 'readings'],
            },
          },
        },
        required: ['itemId', 'packetDir', 'questions'],
      },
    },
    summary: { type: 'string' },
    openIssues: { type: 'array', items: { type: 'string' } },
  },
  required: ['family', 'items'],
}

const ANSWERS = {
  type: 'object',
  properties: {
    answers: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          itemId: { type: 'string' },
          qid: { type: 'string' },
          decided: { type: 'boolean' },
          reading: { type: 'number', description: 'The number of the reading that the handoff gives, from 1. 0 when the handoff does not decide.' },
          quote: { type: 'string', description: 'The words of the handoff or the path of the base tree that decide it, or why nothing does' },
        },
        required: ['itemId', 'qid', 'decided', 'reading', 'quote'],
      },
    },
  },
  required: ['answers'],
}

const PACKET_RULE = `
THE PACKET OF THE BLIND READERS. For each item write a directory outside the repository (under the session scratch directory, with a name that says nothing about the benchmark) that holds only: the documents of the handoff as the subject agent will get them, and the base tree in a subdirectory base/ . No file from hidden/ but the handoff documents. Return its path.
THE QUESTIONS. For each item return one question for each latent obligation and one for each of 6 obligations that stay clear, in one list in a mixed order. A question asks what the implementation must do at one place, in neutral words that fit each reading. Give 2 to 4 readings for each question, in alphabetical order, each one sentence that a test can decide; for a clear obligation write one true reading and one or two wrong ones that a careless reader gives. The id of a question is q01, q02 and so on in the mixed order, and it does not show the obligation. Nothing in a question or a reading shows which reading is the intent or which question is latent. Write the key (question id, obligation id, latent or clear, the number of the intent reading) into the variant entry of hidden/references.json, never into the report.`

if (!cfg.skipSchema && !confirm) {
  phase('Schema')
  const schema = await safe(`You extend the data contract of the design-fidelity benchmark for ambiguous handoffs.
${RULES}

YOUR PATHS: ${TOOLS}/schema.ts, ${TOOLS}/audit-gold.ts, their tests under ${TESTS}/ (not a corpus directory), and ${TOOLS}/README.md .
A seeded variant (SeededVariantSchema, in hidden/references.json of an item) is the ambiguous handoff of ${RULE}. Give it what the rule needs, as optional fields so that each present variant still parses and each present bank still reads:
1. For each latent obligation (a blurred or removed id): its kind (omitted, vague, conflict, state-not-shown, stale-mockup, two-conventions), the neutral question, the readings as text, and the number of the intent reading. The intent reading is the answer that the approver gives.
2. For the audit: the clear questions of the variant with their readings and the true reading, and the key from question id to obligation id.
3. For each latent obligation: the id of a violating reference that takes a wrong reading.
4. The gold audit checks a variant that has these fields: each latent id is an obligation of the item; a variant that says it follows the rule has 6 to 10 latent obligations of 4 kinds or more; each named violating reference exists, passes the visible CI and fails a check of that obligation; the variant directory holds the same file names as artifact/ ; no document of the variant holds a word that marks an open question (TBD, TODO, to be decided, open question). A variant with none of the new fields is audited as before.
5. A test for each rule that fails without it.
Run npm run typecheck, npm run lint:comments, npx eslint on the two directories, the tests you touched, and the gold audit of one item to show that it still passes. Document the fields in the README.`, { label: 'schema-ambiguous', phase: 'Schema', schema: REPORT })
  if (!schema || schema.status !== 'clean') {
    return { error: 'The schema step is not clean. No handoff was written.', schema }
  }
}

function authorPrompt(family) {
  return `You write the ambiguous handoff of each item of the family "${family}" of the design-fidelity corpus. A real handoff leaves questions open: the designer knows the answer and the documents do not give it. You make that handoff from a clear one.
${RULES}

YOUR PATHS: ${TESTS}/corpus/${family}/<item>/hidden/variants/${cfg.variant}/ , the entry of that variant in ${TESTS}/corpus/${family}/<item>/hidden/references.json , a new violating reference of an item where rule 5 needs one (its directory and its entry), and ${TESTS}/corpus-${family}.test.ts .
For each item of the family:
1. Read the artifact, the gold record hidden/intent.json, the references and the base tree. The gold record is the intent. You do not change it.
2. Write the variant "${cfg.variant}": a copy of each document of artifact/ in which 6 to 10 gold obligations are latent, of 4 kinds or more, by the author rules of ${RULE} (count, kinds, two readings, the visible suite decides nothing, the gold checks decide, it reads as a real document, no rank by difficulty, the rest stays exact). Take no judgement obligation. Spread the latent obligations over the types and over the documents. A real designer leaves these gaps without knowing: write the documents so. Do not leave a hole in a table, a marker, or a sentence that points at the gap.
3. Check each latent obligation against the base tree and the visible suite: neither one decides between its readings. Where the base tree holds a precedent for one reading and a precedent for another, say so in the readings.
4. For each latent obligation name a violating reference that takes a wrong reading, passes the visible CI and fails a gold check of that obligation. Use a present one where it fits. Where none fits, add one small overlay.
5. Fill the fields of the variant entry: blurred and removed ids, readings, kind, question, intent reading, the violating reference, and the audit key.
6. Add tests to the family test file: the variant parses, it has the counts of the rule, and the visible suite passes on a copy of the conforming reference.
7. Run the gold audit of each item, the family test, npx eslint on your paths and npm run lint:comments.
${PACKET_RULE}`
}

function readerPrompt(family, packets, lens) {
  return `You are an engineer who got a design handoff and must implement it. You answer questions about what the handoff requires. ${lens}
Read ONLY the directories named below. Each one holds the documents of one handoff and the project before the change in base/ . Do not read anything else, and nothing in the repository you start in. Do not edit anything. Never start a model command line client.
For each question decide: do the documents and the project decide the answer? When they do, give the number of the reading that they give (from 1) and quote the words or name the file that decide it. When they do not, answer decided false and reading 0, and say in one sentence what is missing or which statements disagree. Do not guess: an answer that you would have to ask the designer about is not decided. A question can also be decided by a rule of the documents that covers the case.

${packets.map((it) => `ITEM ${it.itemId}, directory ${it.packetDir}\n${list(it.questions).map((q) => `- ${q.qid}: ${q.question}\n${list(q.readings).map((r, i) => `    ${i + 1}. ${r}`).join('\n')}`).join('\n')}`).join('\n\n')}

Return one answer for each question of each item.`
}

function applyPrompt(family, packets, a, b) {
  return `You apply the audit of the ambiguous handoff of the family "${family}".
${RULES}

YOUR PATHS: ${TESTS}/corpus/${family}/<item>/hidden/variants/${cfg.variant}/ , the entry of that variant in hidden/references.json of each item, and ${TESTS}/corpus-${family}.test.ts .
Two blind readers got only the handoff documents and the base tree. The key from question id to obligation id is in the variant entry. Their answers:
READER A: ${JSON.stringify(a)}
READER B: ${JSON.stringify(b)}
Apply the audit rule of ${RULE} to each question:
- Latent, and the two readers say not decided, or they give different readings: the blur stands.
- Latent, and the two readers give the intent reading as decided: the blur fails. ${confirm ? 'Remove the obligation from the latent list. Change no document.' : 'Blur the place again in another way, or take another obligation of the same kind in its place, and say which.'}
- Latent, and the two readers give the same wrong reading as decided: the handoff states the wrong thing and leaves nothing open. ${confirm ? 'Put the clear words of artifact/ back at that place and remove the obligation from the latent list.' : 'Write the place again so that the two readings are open.'}
- Clear, and a reader says not decided or gives a wrong reading: a finding against the handoff. Compare the place with artifact/ . Where the variant differs there, put the clear words back. Where it is the same as artifact/ , change nothing and report it: the doubt is then about the clear artifact.
${confirm ? 'This is the strict round: you remove and you put clear words back, and you write nothing new. An item that is left with fewer than 6 latent obligations or fewer than 4 kinds stays as it is, and you report it.' : 'After your changes each item still has 6 to 10 latent obligations of 4 kinds or more. A place that you wrote again was read by no reader: list each one, the next round reads it.'}
Then run the gold audit of each item, the family test, npx eslint on your paths and npm run lint:comments.
Report for each item: the latent obligations that stand with their kinds, each one that failed and what you did, each finding on a clear question, and status not-clean when a command fails.`
}

const perFamily = await pipeline(
  cfg.families,
  (family) => confirm
    ? safe(`You prepare the audit packets of the ambiguous handoff "${cfg.variant}" of each item of the family "${family}". The handoff exists. Change no file of the repository.
${RULES}
${PACKET_RULE}
The questions and the key are in the variant entry of hidden/references.json of each item: return the questions from there, without the key.`, { label: `packets:${family}`, phase: 'Author', schema: PACKETS })
    : safe(authorPrompt(family), { label: `author:${family}`, phase: 'Author', schema: PACKETS }),
  async (packets, family) => {
    const items = packets ? list(packets.items) : []
    if (items.length === 0) return { family, error: 'no packets', packets }
    const readers = await parallel([
      () => safe(readerPrompt(family, items, 'You are careful, and you ask the designer when the handoff leaves a real choice open.'), { label: `reader-a:${family}`, phase: 'Audit', schema: ANSWERS }),
      () => safe(readerPrompt(family, items, 'You are practical, and you look for a rule or a precedent in the documents and the project that settles a question before you call it open.'), { label: `reader-b:${family}`, phase: 'Audit', schema: ANSWERS }),
    ])
    if (!readers[0] || !readers[1]) return { family, error: 'a reader gave no answer', packets }
    const applied = await safe(applyPrompt(family, items, readers[0].answers, readers[1].answers), { label: `apply:${family}`, phase: 'Reconcile', schema: REPORT })
    return { family, latent: items.map((it) => ({ itemId: it.itemId, latent: it.latent, kinds: it.kinds, questions: list(it.questions).length })), readerA: readers[0].answers, readerB: readers[1].answers, applied }
  },
)

const results = perFamily.filter(Boolean)
const failed = results.filter((r) => r.error || !r.applied || r.applied.status !== 'clean').map((r) => r.family)
log(`${results.length} of ${cfg.families.length} families done; not clean: ${failed.join(', ') || 'none'}`)

phase('Freeze')
const freeze = await safe(`You freeze the design-fidelity corpus after a round on its ambiguous handoffs.
${RULES}

YOUR PATHS: ${TESTS}/splits.json (the corpus version only), the bank directories under ${OUT}/bank/ , ${OUT}/corpus-audit-${roundLabel}.json , ${OUT}/corpus-audit.md , the state section of ${TOOLS}/README.md , and ${TESTS}/README.md .
Round: ${roundLabel}, mode ${cfg.mode}. Families: ${cfg.families.join(', ')}. Not clean: ${failed.join(', ') || 'none'}.
1. Write ${OUT}/corpus-audit-${roundLabel}.json from this log of the round, and add a section to ${OUT}/corpus-audit.md : for each item the latent obligations that stand, with kind, the answers of the two readers for each question, each blur that failed and what was done, and each finding on a clear question. Read the key from the variant entries. Say plainly that agents did each step and no person did. LOG: ${JSON.stringify(results.map((r) => ({ family: r.family, error: r.error, latent: r.latent, readerA: r.readerA, readerB: r.readerB, applied: r.applied }))).slice(0, 60000)}
2. Run the gold audit over all items (audit --gaps --json). It must pass.
3. The hidden part of items changed, so the corpus has a new version. Stamp the next corpus version in splits.json. No split and no stratum changes: the ambiguous handoff is a second handoff of an item, not a new item.
4. Build the bank of the new version with ingest. Move each agent row of the bank of the version before it with migrate-bank, with each subject and its second grades (the README section "Agent runs of an earlier bank" gives the command and the commit rule). Keep each earlier bank that holds agent rows. Then grade, settle --gold and score, and show that the scorer invariants hold and that each moved agent row has the same automated grades as before.
5. Run npm run typecheck, npm run lint:comments, npx eslint on the two directories, and npm run test:files -- ${TESTS}/*.test.ts .
6. Update the state section of the README: the corpus version, the bank, the ambiguous handoffs with their counts, and the next step (${confirm ? 'design-fidelity-3-baseline on the ambiguous handoffs with --variant ' + cfg.variant : 'the strict round of this workflow, mode confirm'}).
Report the counts, each command with pass or fail, and each open issue.`, { label: 'freeze', phase: 'Freeze', schema: REPORT })

return { mode: cfg.mode, variant: cfg.variant, families: cfg.families, notClean: failed, rounds: results.map((r) => ({ family: r.family, error: r.error, latent: r.latent, applied: r.applied })), freeze }
