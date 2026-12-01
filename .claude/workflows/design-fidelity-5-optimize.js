export const meta = {
  name: 'design-fidelity-5-optimize',
  description: 'Optimization loop at tiers L1 and L2: read the loss attribution, change one item of the mutable surface, rebuild capsules, score and decide, then audit the ledger',
  whenToUse: 'After design-fidelity-4-prototype. Run again after each design-fidelity-6-end-to-end proxy audit. Args: { maxIterations, patience, focus }.',
  phases: [
    { title: 'Start', detail: 'operator reads the ledger and the incumbent' },
    { title: 'Propose', detail: 'analyst names one loss term, one hypothesis and one change' },
    { title: 'Rebuild', detail: 'child workflow prepares capsules for the variant, training first' },
    { title: 'Decide', detail: 'operator scores, applies the acceptance rule and appends the ledger' },
    { title: 'Audit', detail: 'fresh reviewer audits the ledger' },
  ],
}

const SPEC = 'reports/contrast-calibrated-settlement.md'
const TOOLS = 'tools/evals/design-fidelity'
const TESTS = 'tests/evals/design-fidelity'
const OUT = 'reports/design-fidelity'
const ALGO = `${TOOLS}/algo`
const LEDGER = `${OUT}/loop-ledger.jsonl`

const cfg = Object.assign({ maxIterations: 6, patience: 3, focus: '' }, args || {})

async function safe(prompt, opts) {
  try {
    return await agent(prompt, opts)
  } catch (e) {
    log(`Agent ${opts.label} failed: ${String(e).slice(0, 300)}`)
    return null
  }
}
async function capsulesFor(params) {
  try {
    return await workflow('design-fidelity-capsules', params)
  } catch (e) {
    log(`Capsule workflow failed: ${String(e).slice(0, 300)}`)
    return null
  }
}

const BASE = `
- Work in the repository checkout you start in. Do not commit, push, stash, switch branches or create worktrees. Never start a model command line client. Do not run the whole test suite.
- The design record is ${SPEC}; read its sections "Loop protocol", "Risk score" and "Hypotheses and kill criteria". The commands and the state are in ${TOOLS}/README.md (section "The algorithm prototype"). The loop ledger is ${LEDGER}. Capsules of a tag are under ${OUT}/capsules/<tag>/. The measurements of version 0 are in ${OUT}/E1-E2-v0.md.
- The frozen surface is: the corpus and the splits, the intent records, the grader, the scorer, the margins, the rows of the candidate bank, tools/formal/. A loop never edits it. The mutable surface is the algorithm directory only: prompts, templates and policy.json under ${ALGO}/.
- Report honestly, with each command and its result. Keep the structured report compact: plain text, no markdown.`

const START = {
  type: 'object',
  properties: { incumbentTag: { type: 'string' }, iteration: { type: 'number' }, largestLoss: { type: 'string' }, commit: { type: 'string' } },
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
    rebuild: { type: 'string', enum: ['decompose', 'checks', 'bind'], description: 'decompose: the change affects extraction, contrasts or flags. checks: it affects only how checks are written. bind: it affects only policy values that approve-sim and prepare read.' },
  },
  required: ['stop'],
}

const DECISION = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['pass', 'fail'] },
    before: { type: 'string' },
    after: { type: 'string' },
    predictionHeld: { type: 'boolean' },
    notes: { type: 'string' },
  },
  required: ['verdict'],
}

const AUDIT = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['continue', 'run-end-to-end', 'stop'] },
    summary: { type: 'string' },
    concerns: { type: 'array', items: { type: 'string' } },
  },
  required: ['verdict', 'summary'],
}

phase('Start')
const start = await safe(`You are an operator.${BASE}

Read the loop ledger (it can be absent or empty) and ${ALGO}/incumbent/VERSION. Return the capsule tag of the incumbent (the tag of the last accepted variant, or "v0" when the ledger has none), the number of the next iteration (1 when the ledger is empty; variant directories that exist under ${ALGO}/variants/ are taken), the largest term of the latest loss attribution of the incumbent, and the current git commit. If no attribution exists for the incumbent, compute it first.`, { label: 'start', phase: 'Start', schema: START })

if (!start) return { error: 'The start operator returned nothing.' }

let incumbentTag = start.incumbentTag
let rejected = 0
const history = []

for (let n = start.iteration; n < start.iteration + cfg.maxIterations && rejected < cfg.patience; n++) {
  phase('Propose')
  const proposal = await safe(`You are the analyst of iteration ${n} of an optimization loop.${BASE}

You can read: the algorithm under ${ALGO}/, the loop ledger, the loss attribution and the score reports of the incumbent (capsule tag ${incumbentTag}), and row data of the TRAINING split (bank rows, grades, settle results, training capsules and their ledgers). You must not read row data, capsules, items or intent records of the validation or holdout splits; you see validation only as the aggregate numbers in the ledger and in the reports.
${cfg.focus ? `The last end-to-end run named these loss terms; weigh them first: ${cfg.focus}` : ''}
1. Read the loss attribution. Pick the largest term that the ledger does not show as tried and rejected for the same reason.
2. Look at training rows behind that term until you can state a cause that is general: a kind of obligation, a kind of check, a policy value. A cause that is one corpus item is not a cause.
3. Write one hypothesis and a prediction: which metric moves, in which direction, by about how much. Write them before you change anything.
4. Copy ${ALGO}/incumbent/ to ${ALGO}/variants/v${n}/ and change ONE item of the mutable surface there: an extraction instruction, a question ranking weight, a check template, a check-writing instruction, the counterfeit operator filter of calibration, a tolerance or threshold grid value, the hold message, the critic instruction. A general rule only: a change that names or fits a corpus item, a file name of the corpus or a value of one mockup is forbidden.
5. Return the variant name v${n} and the cheapest rebuild that shows the effect.
Return stop true, with the reason, when no loss term has an untried idea or when a kill criterion of the design record fires.`, { label: `propose:v${n}`, phase: 'Propose', schema: PROPOSAL })

  if (!proposal || proposal.stop || !proposal.variant) {
    log(`Iteration ${n}: analyst stopped. ${proposal ? proposal.reason || '' : 'No reply.'}`)
    break
  }

  const rebuild = proposal.rebuild || 'decompose'
  const reuse = rebuild === 'decompose' ? 'none' : rebuild === 'checks' ? 'ledger' : 'checks'
  const algoDir = `${ALGO}/variants/${proposal.variant}`
  const about = `Variant: ${proposal.variant} (rebuild ${rebuild}). Incumbent capsule tag: ${incumbentTag}. Loss term: ${proposal.lossTerm}. Hypothesis: ${proposal.hypothesis}. Prediction: ${proposal.prediction}. Change: ${proposal.change}.`

  phase('Rebuild')
  const training = await capsulesFor({ splits: ['training'], algoDir, tag: proposal.variant, seeded: rebuild === 'decompose', epsilons: [0.05], reuse, reuseFrom: reuse === 'none' ? null : incumbentTag })

  phase('Decide')
  const onTraining = training && !training.error ? await safe(`You are the operator who decides iteration ${n} on the training split.${BASE}

${about}
The capsule workflow reported for training: ${JSON.stringify(training)}

1. Run guard-frozen against the commit ${start.commit || 'HEAD'}. On a failure the verdict is fail; say why.
2. Check that the variant differs from the incumbent in one item of the mutable surface and names no corpus item.
3. Score the variant and the incumbent on the training split with the same frozen versions and approver error rate 0.05: tier L1 (e1) when the rebuild was decompose, and tier L2 (settle against the bank, then score) in each case. Each scoring run checks the proof invariants; a void report is a fail.
4. Apply the decide command on training: the tier objective improves, each constraint of the design record holds (invented rate at most 5%, false-refusal rate at most 5%, the question budget), and the paired anytime-valid test passes.
Return pass or fail, the numbers before and after, and whether the prediction held. Do not write the ledger yet.`, { label: `decide-training:${proposal.variant}`, phase: 'Decide', schema: DECISION }) : null

  let accepted = false
  let final = null
  if (onTraining && onTraining.verdict === 'pass') {
    phase('Rebuild')
    const validation = await capsulesFor({ splits: ['validation'], algoDir, tag: `${proposal.variant}-val`, seeded: false, epsilons: [0.05], reuse, reuseFrom: reuse === 'none' ? null : incumbentTag })
    phase('Decide')
    final = validation && !validation.error ? await safe(`You are the operator who closes iteration ${n}.${BASE}

${about}
Training decision: ${JSON.stringify(onTraining)}
The capsule workflow reported for validation (tag ${proposal.variant}-val): ${JSON.stringify(validation)}

1. Score the variant and the incumbent on the validation split at tier L2, aggregates only. A variant that improves training and lowers the validation objective, or breaks a constraint on validation, fails.
2. On pass: copy the capsules of the validation items from ${OUT}/capsules/${proposal.variant}-val/ into ${OUT}/capsules/${proposal.variant}/ (the eps directories and the key map), so that one tag holds each item; copy the variant over ${ALGO}/incumbent/, raise VERSION, and compute the loss attribution of the new incumbent.
3. Append one ledger entry with loop-ledger: iteration, variant, loss term, hypothesis, prediction, the change (the diff of the algorithm directory), the numbers before and after on training and on the validation aggregate, whether the prediction held, the test statistics, the decision. The prediction text is the one given here; do not reword it after the result.
Return pass (accepted) or fail (rejected) with the numbers.`, { label: `decide:${proposal.variant}`, phase: 'Decide', schema: DECISION }) : null
    accepted = Boolean(final && final.verdict === 'pass')
  }
  if (!accepted && !final) {
    await safe(`You are an operator.${BASE}

Iteration ${n} was rejected before the validation step. ${about}
Training result: ${JSON.stringify(onTraining)}. Capsule workflow: ${JSON.stringify(training).slice(0, 1500)}
Append one ledger entry with loop-ledger: iteration, variant, loss term, hypothesis, prediction, the change (the diff of the algorithm directory), the training numbers before and after where they exist, whether the prediction held, the decision "rejected" and the reason. A rejected idea stays in the ledger. Leave ${ALGO}/incumbent/ as it is.`, { label: `ledger:${proposal.variant}`, phase: 'Decide', schema: DECISION, effort: 'low' })
  }

  if (accepted) {
    incumbentTag = proposal.variant
    rejected = 0
  } else {
    rejected += 1
  }
  const shown = final || onTraining
  history.push({ iteration: n, variant: proposal.variant, lossTerm: proposal.lossTerm, rebuild, accepted, before: shown ? shown.before : null, after: shown ? shown.after : null })
  log(`Iteration ${n} (${proposal.variant}, ${proposal.lossTerm}): ${accepted ? 'accepted' : 'rejected'}. Consecutive rejections: ${rejected}.`)
}

phase('Audit')
const audit = await safe(`You audit an optimization loop with a fresh context. Do not edit the algorithm or the ledger entries. You own ${OUT}/loop-audit.md only (append a dated section when it exists).${BASE}

Iterations of this run: ${JSON.stringify(history)}
Read the whole loop ledger and the variants. Check: each accepted change is one general rule and names no corpus item; each prediction was written before its result and is compared with it; training gains appear in the validation aggregates (a growing gap is overfitting); no iteration touched the frozen surface (guard-frozen, and git diff of the grader, the scorer and the corpus); counterfeits did not score a claim; calibration data did not enter a headline number; a rejected idea was not retried under another name. Recompute one accepted decision from its row data, or one rejected decision when none was accepted. State the power of the acceptance test at this corpus size.
Write the audit and return a verdict: "run-end-to-end" when 5 or more changes were accepted since the last end-to-end run, or when the loop stalled or ended and H5 holds or is undecided for the incumbent; "continue" when ideas remain and fewer than 5 changes were accepted and the loop did not stall; "stop" when a kill criterion fires (H5 refuted for the incumbent after this loop: detection interval below 50% at a false-refusal rate of at most 5%) or when you find a defect that voids the results, with the defect.`, { label: 'audit-ledger', phase: 'Audit', schema: AUDIT })

return { incumbentTag, iterations: history, stalled: rejected >= cfg.patience, audit }
