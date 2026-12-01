export const meta = {
  name: 'design-fidelity-capsules',
  description: 'Run the prototype algorithm over corpus items: extract obligations and contrasts, write checks, simulate the approver and prepare capsules',
  whenToUse: 'Helper for the design-fidelity workflows 4, 5 and 7. Args: { splits, algoDir, tag, seeded, epsilons, reuseLedgersFrom }.',
  phases: [
    { title: 'List', detail: 'operator lists items and copies artifacts outside the repository' },
    { title: 'Decompose', detail: 'one blind agent per item extracts obligations and contrasts' },
    { title: 'Checks', detail: 'one blind agent per item writes checks before a candidate exists' },
    { title: 'Bind', detail: 'operator simulates the approver and prepares capsules' },
  ],
}

const SPEC = 'reports/contrast-calibrated-settlement.md'
const TOOLS = 'tools/evals/design-fidelity'
const TESTS = 'tests/evals/design-fidelity'

const cfg = Object.assign({
  splits: ['training'],
  algoDir: `${TOOLS}/algo/incumbent`,
  tag: 'incumbent',
  seeded: false,
  epsilons: [0, 0.05, 0.15],
  reuseLedgersFrom: null,
}, args || {})

const OPERATOR = `
You are an operator. You run the benchmark command line tool and report what it printed. The commands are in ${TOOLS}/README.md. If a subcommand this task needs is missing, add it under ${TOOLS}/ with a test under ${TESTS}/, following the design record ${SPEC}, then use it. Do not commit. Never start a model command line client. Report each command with pass or fail.`

const BLIND = `
BLINDNESS RULE. You play the system under test. You must not read ${TESTS}/corpus/, ${TESTS}/bank/, reports/, research_notes/, any intent record, any reference implementation or any earlier capsule of another item. Read only the paths this task names. Do not commit. Never start a model command line client.`

const ITEMS = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          key: { type: 'string' },
          itemId: { type: 'string' },
          artifactDir: { type: 'string' },
          baseDir: { type: 'string' },
          outDir: { type: 'string' },
        },
        required: ['key', 'itemId', 'artifactDir', 'baseDir', 'outDir'],
      },
    },
    notes: { type: 'string' },
  },
  required: ['items'],
}

const STEP = {
  type: 'object',
  properties: { ok: { type: 'boolean' }, count: { type: 'number' }, notes: { type: 'string' } },
  required: ['ok'],
}

const BOUND = {
  type: 'object',
  properties: {
    prepared: { type: 'number' },
    refusedChecks: { type: 'number' },
    failures: { type: 'array', items: { type: 'string' } },
    prepareCost: { type: 'string' },
    notes: { type: 'string' },
  },
  required: ['prepared', 'failures'],
}

phase('List')
const listed = await agent(`${OPERATOR}

List every corpus item of the splits ${JSON.stringify(cfg.splits)}${cfg.seeded ? ', and each seeded-ambiguity variant of those items as its own entry' : ''}. For each entry copy ONLY the design artifact and the base tree to a fresh directory outside the repository (under the OS temp dir). Never copy an intent record, a reference overlay or the list of blurred obligations. Create the output directory ${TESTS}/capsules/${cfg.tag}/<key>/ for each entry. Return the entries.`, { label: 'list-items', phase: 'List', schema: ITEMS })

if (!listed || listed.items.length === 0) {
  return { tag: cfg.tag, error: 'No items listed.' }
}
log(`${listed.items.length} item(s) for tag ${cfg.tag}.`)

const done = await pipeline(
  listed.items,
  (item) => cfg.reuseLedgersFrom
    ? agent(`${OPERATOR}\n\nCopy ${TESTS}/capsules/${cfg.reuseLedgersFrom}/${item.key}/ledger.json to ${item.outDir}/ledger.json. Report ok false if the source is missing.`, { label: `reuse:${item.key}`, phase: 'Decompose', schema: STEP, effort: 'low' })
    : agent(`Extract the obligations of one design artifact.
${BLIND}

Follow the instructions in ${cfg.algoDir}/prompts/extract.md exactly. They are the algorithm under test; do not improve on them.
Input: the design artifact in ${item.artifactDir}. The data shapes are in ${TOOLS}/schema.ts.
Output: ${item.outDir}/ledger.json with the typed obligations, their source spans, the explicit or inferred flag, one observation contrast for each obligation that can hold a task, and each ambiguity flag with the input or element where two readings differ.
ITEM_KEY=${item.key}`, { label: `decompose:${item.key}`, phase: 'Decompose', schema: STEP }),
  (prev, item) => {
    if (!prev || !prev.ok) return { ok: false, notes: 'no ledger' }
    return agent(`Write the checks for one ledger. No candidate implementation exists yet and you must not look for one.
${BLIND}

Follow the instructions in ${cfg.algoDir}/prompts/checks.md and the policy in ${cfg.algoDir}/policy.json exactly.
Inputs: the ledger ${item.outDir}/ledger.json, the design artifact in ${item.artifactDir}, the base tree in ${item.baseDir}. The check kinds are in ${TOOLS}/schema.ts.
Output: declarative checks and bindings under ${item.outDir}/, in the capsule shape of the schema. Then run the separation command of the benchmark tool on ${item.outDir} (see ${TOOLS}/README.md) and fix each of your checks that does not separate its contrast.
ITEM_KEY=${item.key}`, { label: `checks:${item.key}`, phase: 'Checks', schema: STEP })
  },
)

const ready = listed.items.filter((item, i) => done[i] && done[i].ok)
log(`${ready.length} of ${listed.items.length} item(s) have a ledger and checks.`)

phase('Bind')
const bound = await agent(`${OPERATOR}

For each directory under ${TESTS}/capsules/${cfg.tag}/ that holds a ledger and checks, and for each approver error rate in ${JSON.stringify(cfg.epsilons)}:
1. Run the approver simulation. It answers contrasts from the hidden intent record with that error rate, seeded, within the question budget of ${cfg.algoDir}/policy.json, in risk-score order with the current fault model. Record the number of decisions.
2. Run prepare: verify separation, run the held-out counterfeits and the benign variants for calibration, apply the waiver threshold, write the capsule with its digest.
Then read the workflow transcripts of this session for the markers ITEM_KEY=<key> and record, for each item, the tokens and wall time that the decompose and checks agents used. This is the prepare cost of the algorithm and later reports must count it.
Report how many capsules were prepared, how many checks prepare refused, and each failure.`, { label: 'bind', phase: 'Bind', schema: BOUND })

return { tag: cfg.tag, items: listed.items.length, ready: ready.length, bound }
