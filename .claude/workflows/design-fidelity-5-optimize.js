export const meta = {
  name: 'design-fidelity-5-optimize',
  description: 'Optimization loop at tiers L1 and L2: read the loss attribution, change one item of the mutable surface, rebuild capsules, score and decide, then audit the ledger',
  whenToUse: 'After design-fidelity-4-prototype. Run again after each design-fidelity-6-end-to-end proxy audit. Args: { maxIterations, patience }.',
  phases: [
    { title: 'Start', detail: 'operator reads the ledger and the incumbent' },
    { title: 'Propose', detail: 'analyst names one loss term, one hypothesis and one change' },
    { title: 'Rebuild', detail: 'child workflow prepares capsules for the variant' },
    { title: 'Decide', detail: 'operator scores, applies the acceptance rule and appends the ledger' },
    { title: 'Audit', detail: 'fresh reviewer audits the ledger' },
  ],
}

const SPEC = 'reports/contrast-calibrated-settlement.md'
const TOOLS = 'tools/evals/design-fidelity'
const TESTS = 'tests/evals/design-fidelity'
const OUT = 'reports/design-fidelity'

const cfg = Object.assign({ maxIterations: 8, patience: 3 }, args || {})

const BASE = `
- Work in the repository checkout you start in. Do not commit, push, stash, switch branches or create worktrees. Never start a model command line client.
- The design record is ${SPEC}; read its sections "Loop protocol", "Risk score" and "Hypotheses and kill criteria". The commands and the state are in ${TOOLS}/README.md. The loop ledger is ${TESTS}/loop-ledger.jsonl.
- The frozen surface is: the corpus, the intent records, the graders, the scorer, the margins, the candidate bank version, tools/formal/. A loop never edits it.
- Report honestly, with each command and its result.`

const START = {
  type: 'object',
  properties: { incumbentTag: { type: 'string' }, iteration: { type: 'number' }, largestLoss: { type: 'string' } },
  required: ['incumbentTag', 'iteration'],
}

const PROPOSAL = {
  type: 'object',
  properties: {
    stop: { type: 'boolean' },
    reason: { type: 'string' },
    variant: { type: 'string', description: 'Directory name under algo/variants/, for example v7' },
    lossTerm: { type: 'string' },
    hypothesis: { type: 'string' },
    prediction: { type: 'string', description: 'Which metric moves, in which direction, by about how much' },
    change: { type: 'string' },
    needsDecompose: { type: 'boolean', description: 'True when the change affects extraction, contrasts or questions; false when it affects only checks, calibration or policy' },
  },
  required: ['stop'],
}

const DECISION = {
  type: 'object',
  properties: {
    accepted: { type: 'boolean' },
    incumbentTag: { type: 'string' },
    before: { type: 'string' },
    after: { type: 'string' },
    predictionHeld: { type: 'boolean' },
    notes: { type: 'string' },
  },
  required: ['accepted', 'incumbentTag'],
}

const AUDIT = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['continue', 'run-end-to-end', 'stop'] },
    summary: { type: 'string' },
    concerns: { type: 'array', items: { type: 'string' } },
  },
  required: ['verdict', 'summary', 'concerns'],
}

phase('Start')
const start = await agent(`You are an operator.${BASE}

Read the loop ledger and ${TOOLS}/algo/incumbent/VERSION. Return the capsule tag of the incumbent (the tag of the last accepted variant, or "v0" when the ledger has none), the number of the next iteration, and the largest term of the latest loss attribution. If no attribution exists for the incumbent, compute it first.`, { label: 'start', phase: 'Start', schema: START })

if (!start) return { error: 'The start operator returned nothing.' }

let incumbentTag = start.incumbentTag
let rejected = 0
const history = []

for (let n = start.iteration; n < start.iteration + cfg.maxIterations && rejected < cfg.patience; n++) {
  const proposal = await agent(`You are the analyst of iteration ${n} of an optimization loop.${BASE}

You can read: the algorithm under ${TOOLS}/algo/, the loop ledger, the loss attribution and the score reports of the incumbent (capsule tag ${incumbentTag}), and row data of the TRAINING split. You must not read row data, capsules, items or intent records of the validation or holdout splits; you see validation only as the aggregate numbers in the ledger.

1. Read the loss attribution. Pick the largest term that the ledger does not show as tried and rejected for the same reason.
2. Look at training rows behind that term until you can state a cause.
3. Write one hypothesis and a prediction: which metric moves, in which direction, by about how much. Write them before you change anything.
4. Copy ${TOOLS}/algo/incumbent/ to ${TOOLS}/algo/variants/v${n}/ and change ONE item of the mutable surface there: an extraction instruction, a question ranking weight, a check template, a counterfeit operator list, a tolerance or threshold grid value, the hold message, the critic instruction. A general rule only: a change that names or fits a corpus item is forbidden.
5. Return the variant name v${n} and whether the change needs a new decomposition.
Return stop true, with the reason, when no loss term has an untried idea or when a kill criterion of the design record fires.`, { label: `propose:v${n}`, phase: 'Propose', schema: PROPOSAL })

  if (!proposal || proposal.stop) {
    log(`Iteration ${n}: analyst stopped. ${proposal ? proposal.reason || '' : 'No reply.'}`)
    break
  }

  phase('Rebuild')
  const capsules = await workflow('design-fidelity-capsules', {
    splits: ['training', 'validation'],
    algoDir: `${TOOLS}/algo/variants/${proposal.variant}`,
    tag: proposal.variant,
    seeded: Boolean(proposal.needsDecompose),
    epsilons: [0.05],
    reuseLedgersFrom: proposal.needsDecompose ? null : incumbentTag,
  })

  const decision = await agent(`You are the operator who decides iteration ${n}.${BASE}

Variant: ${proposal.variant}. Incumbent capsule tag: ${incumbentTag}. Loss term: ${proposal.lossTerm}. Hypothesis: ${proposal.hypothesis}. Prediction: ${proposal.prediction}. Change: ${proposal.change}.
The capsule workflow reported: ${JSON.stringify(capsules)}

1. Run guard-frozen on the changes of this iteration. On a failure, reject the variant and say why.
2. Score the variant and the incumbent on the same frozen versions: tier L1 (e1) when the change needed a new decomposition, and tier L2 (replay against the bank) in each case. Each scoring run checks the proof invariants.
3. Apply the decide command: the tier objective improves on training, each constraint of the design record holds (invented rate at most 5%, false-hold rate at most 5%, the question budget), and the paired anytime-valid test passes. Then check the validation aggregate: a variant that improves training and lowers validation is rejected.
4. Append one ledger entry: iteration, variant, loss term, hypothesis, prediction, the change, the numbers before and after on training and on validation aggregate, whether the prediction held, the decision. A rejected idea stays in the ledger.
5. When accepted: copy the variant over ${TOOLS}/algo/incumbent/, raise VERSION, recompute the loss attribution for the new incumbent. The new incumbent tag is ${proposal.variant}.
Return the decision and the incumbent tag after it.`, { label: `decide:${proposal.variant}`, phase: 'Decide', schema: DECISION })

  if (decision && decision.accepted) {
    incumbentTag = decision.incumbentTag
    rejected = 0
  } else {
    rejected += 1
  }
  history.push({ iteration: n, variant: proposal.variant, lossTerm: proposal.lossTerm, accepted: Boolean(decision && decision.accepted), before: decision ? decision.before : null, after: decision ? decision.after : null })
  log(`Iteration ${n} (${proposal.variant}, ${proposal.lossTerm}): ${decision && decision.accepted ? 'accepted' : 'rejected'}. Consecutive rejections: ${rejected}.`)
}

phase('Audit')
const audit = await agent(`You audit an optimization loop with a fresh context. Do not edit the algorithm or the ledger entries of others. You own ${OUT}/loop-audit.md only.${BASE}

Iterations of this run: ${JSON.stringify(history)}
Read the whole loop ledger and the variants. Check: each accepted change is one general rule and names no corpus item; each prediction was written before its result and is compared with it; training gains appear in the validation aggregates (a growing gap is overfitting); no iteration touched the frozen surface; counterfeits did not score a claim; a rejected idea was not retried under another name. Recompute one accepted decision from its row data.
Write ${OUT}/loop-audit.md and return a verdict: "run-end-to-end" when 5 or more changes were accepted since the last end-to-end run or when the loop stalled with H5 holding; "continue" when ideas remain; "stop" when a kill criterion fires or when you find a defect that voids the results, with the defect.`, { label: 'audit-ledger', phase: 'Audit', schema: AUDIT })

return { incumbentTag, iterations: history, stalled: rejected >= cfg.patience, audit }
