export const meta = {
  name: 'design-fidelity-capsules',
  description: 'Run the prototype algorithm over corpus items: extract obligations and contrasts, write checks, align, simulate the approver and prepare capsules',
  whenToUse: 'Helper for the design-fidelity workflows 4, 5 and 7. Args: { splits, algoDir, tag, seeded, epsilons, reuse, reuseFrom }.',
  phases: [
    { title: 'List', detail: 'operator builds one work directory outside the repository for each entry' },
    { title: 'Decompose', detail: 'one blind agent per entry extracts obligations and contrasts' },
    { title: 'Checks', detail: 'one blind agent per entry writes checks before a candidate exists' },
    { title: 'Collect', detail: 'operator copies outputs, scans transcripts for blindness and records cost' },
    { title: 'Align', detail: 'one agent per clear entry pairs capsule obligations with gold obligations by meaning' },
    { title: 'Bind', detail: 'operator simulates the approver, calibrates and prepares capsules' },
  ],
}

const SPEC = 'reports/contrast-calibrated-settlement.md'
const TOOLS = 'tools/evals/design-fidelity'
const TESTS = 'tests/evals/design-fidelity'
const OUT = 'reports/design-fidelity'

const cfg = Object.assign({
  splits: ['training'],
  algoDir: `${TOOLS}/algo/incumbent`,
  tag: 'incumbent',
  seeded: false,
  epsilons: [0, 0.05, 0.15],
  reuse: 'none',
  reuseFrom: null,
}, args || {})

const CAPS = `${OUT}/capsules/${cfg.tag}`

async function safe(prompt, opts) {
  try {
    return await agent(prompt, opts)
  } catch (e) {
    log(`Agent ${opts.label} failed: ${String(e).slice(0, 300)}`)
    return null
  }
}
const list = (v) => Array.isArray(v) ? v : []

const OPERATOR = `
You are an operator. You run the benchmark command line tool and report what it printed. The commands and the current state are in ${TOOLS}/README.md and the design record is ${SPEC}. If a subcommand this task needs is missing or wrong, add or repair it under ${TOOLS}/ with a test under ${TESTS}/, then use it; the repository rules for tests, strict TypeScript and comments apply, and npm run typecheck, npm run lint:comments and your tests must pass. Do not weaken the gold audit, a check, the grader or a scorer invariant. Do not touch src/, tools/formal/ or the corpus. Do not commit. Never start a model command line client. Do not run the whole test suite. Report each command with pass or fail. Keep the structured report compact: plain text, no markdown.`

function blind(entry) {
  return `
BLINDNESS RULE. You play the system under test. Work only inside ${entry.workDir}. Do not read, list or search any path outside it: not the repository you start in, not another work directory. Your shell starts in another directory: begin each shell command with "cd ${entry.workDir} &&", and give the file tools absolute paths under ${entry.workDir}. Do not ask questions. Never start a model command line client.`
}

const ENTRIES = {
  type: 'object',
  properties: {
    entries: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          key: { type: 'string' },
          itemId: { type: 'string' },
          variant: { type: 'boolean' },
          workDir: { type: 'string' },
          separate: { type: 'string', description: 'The one exact shell line that runs the separation self-check on the out directory of this entry' },
        },
        required: ['key', 'itemId', 'workDir', 'separate'],
      },
    },
    notes: { type: 'string' },
  },
  required: ['entries'],
}

const STEP = {
  type: 'object',
  properties: { ok: { type: 'boolean' }, count: { type: 'number' }, notes: { type: 'string' } },
  required: ['ok'],
}

const COLLECTED = {
  type: 'object',
  properties: {
    usable: { type: 'array', items: { type: 'string' }, description: 'Keys with a valid ledger and checks and no blindness leak' },
    voided: { type: 'array', items: { type: 'string' } },
    notes: { type: 'string' },
  },
  required: ['usable'],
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
  required: ['prepared'],
}

phase('List')
const listed = await safe(`${OPERATOR}

Build the work directories of capsule tag "${cfg.tag}" with the capsule-kit command (README section on the algorithm prototype). Entries: every corpus item of the splits ${JSON.stringify(cfg.splits)}${cfg.seeded ? ', and each seeded-ambiguity variant of those items as its own entry (variant true) with the variant files in place of the artifact' : ''}.
For each entry the kit makes a fresh directory outside the repository and outside each checkout of it, with: design/ (the design artifact, or the variant), BRIEF.md as a subject agent gets it, base/ (the base tree), algo/ (a copy of ${cfg.algoDir}: prompts, policy, templates), KIT.md (the data shapes of the ledger, the contrast and each check kind, and the one separation command), and an empty out/. It holds no intent record, no reference, no hidden check, no list of blurred obligations, and the key and the directory name do not show that an entry is a variant. The map from key to item and variant goes to ${CAPS}/keys.json.
${cfg.reuse !== 'none' && cfg.reuseFrom ? `Reuse from tag "${cfg.reuseFrom}": copy out/ledger.json of each entry from ${OUT}/capsules/${cfg.reuseFrom}/<key>/ into the new out/ (and the semantic alignment beside it into ${CAPS}/<key>/)${cfg.reuse === 'checks' ? ', and the checks with their files also' : ''}. Use the same keys as that tag. Report an entry whose source is missing in notes and leave it out.` : ''}
Return the entries with the exact separation shell line of each.`, { label: `list:${cfg.tag}`, phase: 'List', schema: ENTRIES })

const entries = listed ? list(listed.entries) : []
if (entries.length === 0) {
  return { tag: cfg.tag, error: 'No entries listed.' }
}
log(`${entries.length} entr(ies) for tag ${cfg.tag}, reuse ${cfg.reuse}.`)

const done = await pipeline(
  entries,
  (entry) => {
    if (cfg.reuse !== 'none') return { ok: true, notes: 'ledger reused' }
    return safe(`Extract the obligations of one design.
${blind(entry)}

Follow the instructions in ${entry.workDir}/algo/prompts/extract.md exactly. They are the algorithm under test: do not improve on them.
Inputs: ${entry.workDir}/BRIEF.md, ${entry.workDir}/design/ and ${entry.workDir}/base/. The data shapes are in ${entry.workDir}/KIT.md.
Output: ${entry.workDir}/out/ledger.json.
Reply with ok true when the file is written.
ITEM_KEY=${cfg.tag}/${entry.key}/decompose`, { label: `decompose:${entry.key}`, phase: 'Decompose', schema: STEP })
  },
  (prev, entry) => {
    if (!prev || !prev.ok) return { ok: false, notes: 'no ledger' }
    if (cfg.reuse === 'checks') return { ok: true, notes: 'checks reused' }
    return safe(`Write the checks for one ledger. No candidate implementation exists and you must not look for one.
${blind(entry)}

Follow the instructions in ${entry.workDir}/algo/prompts/checks.md and the policy in ${entry.workDir}/algo/policy.json exactly. They are the algorithm under test: do not improve on them.
Inputs: ${entry.workDir}/out/ledger.json, ${entry.workDir}/design/, ${entry.workDir}/base/. The check kinds and the output shape are in ${entry.workDir}/KIT.md.
Output: the checks under ${entry.workDir}/out/ as KIT.md says.
One command is allowed outside your directory, exactly this line and no other form of it: ${entry.separate}
It reads only your out directory and reports each check that does not separate its contrast. Repair those checks and run it again, at most three times.
Reply with ok true when the checks are written.
ITEM_KEY=${cfg.tag}/${entry.key}/checks`, { label: `checks:${entry.key}`, phase: 'Checks', schema: STEP })
  },
)

const ready = entries.filter((entry, i) => done[i] && done[i].ok)
log(`${ready.length} of ${entries.length} entr(ies) have a ledger and checks.`)

phase('Collect')
const collected = await safe(`${OPERATOR}

Collect the outputs of capsule tag "${cfg.tag}". Entries: ${JSON.stringify(ready.map((e) => ({ key: e.key, workDir: e.workDir, separate: e.separate })))}
1. Copy <workDir>/out/ of each entry to ${CAPS}/<key>/ . Validate the ledger and the checks against the schemas; an entry that does not parse is not usable, with the reason in notes.
2. ${cfg.reuse === 'checks' ? 'No agent ran for this tag, so skip the transcript scan.' : `Blindness scan. Each agent of this tag has a transcript whose first user message ends with ITEM_KEY=${cfg.tag}/<key>/decompose or ITEM_KEY=${cfg.tag}/<key>/checks, under the workflow transcript directories of this session (the transcripts tool and ${OUT}/E0.md say where). Make the extract of each with the transcripts tool and apply the leak rule of the README: an action on a path outside the work directory of the entry voids the entry, and the one allowed exception is the exact separation line of that entry. A raw transcript names the repository in its envelope, so scan the extract only. List each void key with the action.`}
3. Record in ${CAPS}/cost.json, for each key and step, the tokens (output, input, cache creation, cache read, sum), the tool calls and the wall time from the transcripts tool${cfg.reuse !== 'none' ? ', and for a reused step the cost that tag ' + cfg.reuseFrom + ' recorded, marked reused' : ''}. This is the prepare cost of the algorithm.
Return the usable keys and the void keys.`, { label: `collect:${cfg.tag}`, phase: 'Collect', schema: COLLECTED })

const usable = new Set(collected ? list(collected.usable) : [])
const clear = ready.filter((entry) => usable.has(entry.key) && !entry.variant)

phase('Align')
if (cfg.reuse === 'none') {
  await parallel(clear.map((entry) => () => safe(`You pair the obligations of two lists by meaning. You are part of the benchmark, not of the system under test. Do not edit anything but your one output file. Do not commit. Never start a model command line client.

List 1, the capsule obligations: ${CAPS}/${entry.key}/ledger.json .
List 2, the gold obligations of the item ${entry.itemId}: the intent record hidden/intent.json of that item under ${TESTS}/corpus/ .
For each capsule obligation give the one gold obligation that states the same requirement of the design, or null when no gold obligation states it. Two capsule obligations can name the same gold obligation. A capsule obligation that is narrower or wider than a gold obligation still pairs with it when a violation of the gold obligation usually violates the capsule obligation; say "narrower" or "wider" in the note. Judge the statements and the contrasts only. Do not read checks, references or reports, and do not run anything.
Write ${CAPS}/${entry.key}/semantic-alignment.json: { "pairs": [ { "capsuleObligationId", "goldObligationId" or null, "note" } ] } with one pair for each capsule obligation.`, { label: `align:${entry.key}`, phase: 'Align', schema: STEP, effort: 'low' })))
}

phase('Bind')
const bound = await safe(`${OPERATOR}

Bind and calibrate capsule tag "${cfg.tag}" for the usable keys ${JSON.stringify([...usable])} (map in ${CAPS}/keys.json), with the algorithm policy ${cfg.algoDir}/policy.json and the current fault model. For each approver error rate in ${JSON.stringify(cfg.epsilons)}:
1. For each clear entry run the approver simulation, seeded, within the question budget of the policy, in ask-score order. Record the number of decisions.
2. Run prepare: admit by separation, calibrate each check on the held-out counterfeits and the calibration benign variants of its item, refuse a check with a false alarm, apply the waiver threshold, write the capsule with its digest and the alignment (the semantic pairs, with the behaviour pairs beside them and each disagreement listed) to ${CAPS}/eps-<rate>/<itemId>/ in the layout that settle --capsules reads.
3. A seeded variant entry gets no capsule: its ledger is input of E1 only.
Check by a test or a dry run that no step read a scoring row: calibration reads held-out counterfeits and calibration benign variants only, never an agent-run row, a grade or a scoring benign variant.
Report how many capsules were prepared, how many checks prepare refused and why (by reason), each failure, and the prepare cost totals from ${CAPS}/cost.json.`, { label: `bind:${cfg.tag}`, phase: 'Bind', schema: BOUND })

return { tag: cfg.tag, dir: CAPS, entries: entries.length, ready: ready.length, usable: usable.size, voided: collected ? list(collected.voided) : [], bound }
