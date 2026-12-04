export const meta = {
  name: 'design-units-fix',
  description: 'Fix the two open review findings on the unit store of the design units stack, in the layers that own them, then verify the changed layers, review them again and push the stack',
  whenToUse: 'args: { maxFixRounds? }. Run after design-units-stack left a second review that did not approve.',
  phases: [
    { title: 'Fix', detail: 'one builder on Opus for each owning layer, bottom first, with a rebase of the layers above' },
    { title: 'Verify', detail: 'the harness with the full suite for each changed layer, bottom first, with a bounded fix loop' },
    { title: 'Review', detail: 'one reviewer on Opus checks each finding again' },
    { title: 'Push', detail: 'gh stack push for the rebased branches, with no new pull request' },
  ],
}

const OPUS = 'claude-opus-5-5'
const SONNET = 'claude-sonnet-5-5'
const ALLOWED = new Set([OPUS, SONNET])
const MAX_FIX = (args && args.maxFixRounds) || 3
const REPO = '/home/reedsalus/Documents/code/lvlup-sw/exarchos'
const WT = `${REPO}/.claude/worktrees/design-units-stack`
const NOTES = '/home/reedsalus/.local/share/exarchos-notes/design-units/stack'
const NM = `${NOTES}/node_modules`
const DOCS = `${REPO}/.claude/worktrees/differential-settlement-r2-experiments-f79e90/reports/differential-settlement`
const VERIFY = `${NOTES}/verify-slice.py`
const C2 = 'design-units/c2-units-at-prepare'
const D = 'design-units/d-read-verb'
const E = 'design-units/e-settle-record'

const FINDING_C2 = 'backfillPreparedStreams runs on every prepare commit, also for bundles with no units. For a stream whose plans are untyped the store never gets a row, so each later prepare folds the whole ledger again and resolves the custody of every earlier prepared record. Before this slice, prepare resolved only the latest record. If the custody of an older bundle is missing or corrupt, the prepare now fails where it succeeded before. The work of a prepare also grows with the number of capsule versions. No test covers an untyped plan that is prepared again after an earlier version, or missing custody of an older bundle.'
const FINDING_E = 'backfillPreparedStreams and backfillDesignUnitsOf now catch every custody error, and they abort the whole backfill when only one settlement bundle is gone. The prepare commit then folds its new version onto an empty store and writes a partial store. That store is never backfilled again, because it is no longer empty. In the read-verb layer the same ledger backfilled fully, because that layer did not read settlement custody. That layer also threw when the custody of a prepared row was missing (a rebuild never drops a pinned unit), and prepare now drops those units in silence.'

const RULES = `
Standing rules for the design units stack (the maintainer's; do not weaken):
- Work only in ${WT}. Your shell starts in another directory: give absolute paths, or begin a command with "cd ${WT} &&".
- Do not push and do not open a pull request, except in the Push step. Never post to a tracker. Do not start a subagent. Never start a model command line client.
- Never "git stash". Never "git checkout <sha> -- <path>". Use rm only with literal paths.
- Never weaken a guardrail, gate, census, lock or test to make it pass. Fix the cause, or stop and report. Delete no test.
- A change of src/contract/contract-authority.lock.json comes only from its named producer, and you report it.
- Old events, receipts, capsules and plans keep their read results.
- All tests live under tests/ in the right tier. Strict TypeScript, no any. Comments are a file header or a /** */ description only, short, in Simple English, with no planning ordinal.
- Never run the whole vitest suite in ${WT}: it can delete the worktree. Run targeted tests with "npm run test:files -- <files>" and "npm run typecheck".
- The stack is a gh-stack: (main) <- a-ask-skill <- c1-typed-decisions <- c2-units-at-prepare <- d-read-verb <- e-settle-record <- f-skills-read. Edit a layer only after "gh stack checkout <branch>". After you commit on a layer, run "gh stack rebase --upstack --no-trunk" from that branch so that each layer above holds the change. On exit code 3 resolve the conflict so that each layer keeps its own intent, "git add" the files and run "gh stack rebase --continue". Then run "gh stack view --json" and confirm that no branch needs a rebase.
- Commit messages: one imperative summary line in the style of the repository, then a blank line and "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>".
The approved design is ${DOCS}/ask-design.md and the slice plan is ${DOCS}/ask-slice-plan.md.`

const STORE_DESIGN = `The design of the fix, for each layer:
- The unit store keeps one fold position for each stream: the last ledger position that it folded, and a flag that says if the fold is complete, with the reason and the capsule version when it is not.
- A prepare folds only the rows after that position. A stream whose plans are untyped gets a position too, so a later prepare folds no earlier row and resolves no older custody. The work of one prepare does not grow with the number of earlier capsule versions.
- Missing or corrupt custody of an older bundle never fails a prepare or a settle that succeeded before these slices. The fold writes each unit that it can read, and it records the stream as incomplete with the reason. It never writes a partial store that a later call takes as complete.
- An explicit rebuild of the store stays loud: it reports each record whose custody is missing, and it drops no pinned unit in silence.
- One missing bundle marks only its own stream. It does not stop the fold of another stream or of another row that can be read.`

const DONE = { type: 'object', properties: { status: { type: 'string', enum: ['fixed', 'blocked'] }, commits: { type: 'array', items: { type: 'string' } }, summary: { type: 'string' }, rebased: { type: 'boolean' }, needsReed: { type: 'array', items: { type: 'string' } } }, required: ['status', 'commits', 'summary', 'rebased', 'needsReed'] }
const VERIFIED = { type: 'object', properties: { head: { type: 'string' }, allPassed: { type: 'boolean' }, gates: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, exitCode: { type: 'number' }, note: { type: 'string' } }, required: ['name', 'exitCode'] } }, failures: { type: 'string' } }, required: ['head', 'allPassed', 'gates', 'failures'] }
const REVIEWED = { type: 'object', properties: { verdict: { type: 'string', enum: ['approve', 'changes'] }, findings: { type: 'array', items: { type: 'object', properties: { severity: { type: 'string', enum: ['high', 'medium', 'low'] }, file: { type: 'string' }, summary: { type: 'string' } }, required: ['severity', 'file', 'summary'] } } }, required: ['verdict', 'findings'] }
const PUSHED = { type: 'object', properties: { status: { type: 'string', enum: ['pushed', 'failed'] }, heads: { type: 'array', items: { type: 'string' } }, summary: { type: 'string' } }, required: ['status', 'heads', 'summary'] }

async function safe(prompt, opts) {
  if (!opts || !ALLOWED.has(opts.model)) { log(`REFUSED ${opts ? opts.label : 'a call'}: its model is not Opus or Sonnet`); return null }
  try { return await agent(prompt, opts) } catch (e) { log(`${opts.label} failed: ${String(e).slice(0, 200)}`); return null }
}

const result = { fixes: [], verify: [], reviews: [], push: null, needsReed: [] }
const stop = (why) => { result.status = 'stopped'; result.needsReed.push(why); return result }

async function fix(key, branch, task) {
  const done = await safe(`${RULES}

Fix one layer of the stack: ${branch}. First run "gh stack checkout ${branch}" in ${WT} and confirm that the tree is clean.
${task}
${STORE_DESIGN}
Read the code of the unit store and its fold before you write. Add a test for each behaviour that the finding names. Run the targeted tests and "npm run typecheck", then commit on ${branch} and rebase the layers above as the rules say. Set rebased=true only when "gh stack view --json" shows no branch that needs a rebase.
Set status=blocked only when the fix needs a decision that the design does not settle, and put it in needsReed.`, { label: `fix:${key}`, phase: 'Fix', model: OPUS, schema: DONE })
  result.fixes.push({ layer: key, status: done ? done.status : 'no result', commits: done ? done.commits : [], rebased: done ? done.rebased : false, summary: done ? String(done.summary).slice(0, 700) : '' })
  if (done) result.needsReed.push(...done.needsReed)
  return done && done.status === 'fixed' && done.rebased
}

phase('Fix')
if (!(await fix('c2', C2, `A reviewer left this finding on the layer: ${FINDING_C2}`))) return stop('the fix of the layer c2 did not finish')
if (!(await fix('d', D, `The layer below now records when the unit store of a stream is not complete. In this layer, each read of the action "design" that touches such a stream (unit, context, current, history, export, find) says so in its response: the stream, the capsule version and the reason. A caller must never take an incomplete answer for a complete one. A stream with a complete store answers as before.`))) return stop('the fix of the layer d did not finish')
if (!(await fix('e', E, `A reviewer left this finding on the layer: ${FINDING_E}`))) return stop('the fix of the layer e did not finish')

phase('Verify')
for (const [key, branch] of [['c2', C2], ['d', D], ['e', E]]) {
  let ok = false
  for (let round = 1; round <= MAX_FIX + 1 && !ok; round += 1) {
    const label = `${key}-x${round}`
    const v = await safe(`${RULES}

Verify the layer ${branch} (round ${round}). Change no file; only run and report.
1. Run "gh stack checkout ${branch}" in ${WT}. Read HEAD. The tree must be clean.
2. Run with a timeout of 60 minutes, and do not move it to the background: DESIGN_UNITS_NODE_MODULES=${NM} python3 ${VERIFY} ${label} ${WT} <HEAD>
   It runs typecheck, the build, render:guard, lint:comments and knip, pins the branch binary first on PATH and runs the whole vitest suite in a disposable tree. If the script says that the label already has evidence, use the label ${label}b. Record its exit code and read ${NOTES}/${label}-verified.json for the step that failed.
3. The guard that needs both installer shells needs pwsh, and this host does not have it: if a gate fails for that cause alone, record it with exitCode 0 and the note "host-only: pwsh absent; CI enforces it".
4. allPassed is true only when each run step exits 0. In failures, give each failing gate with the decisive output lines.`, { label: `verify:${label}`, phase: 'Verify', model: SONNET, schema: VERIFIED })
    if (!v) return stop(`the verifier of ${key} returned nothing`)
    result.verify.push({ layer: key, round, head: v.head, allPassed: v.allPassed, failing: v.gates.filter((g) => g.exitCode !== 0).map((g) => g.name) })
    if (v.allPassed) { ok = true; break }
    if (round > MAX_FIX) return stop(`the layer ${key} still fails verification after ${MAX_FIX} fix rounds`)
    const fixed = await safe(`${RULES}

Fix the layer ${branch} after a failed verification. First run "gh stack checkout ${branch}" in ${WT}. These problems must be fixed:
${v.failures}
Fix the cause in the product or in the test that owns it. Run the targeted tests, commit on ${branch}, and rebase the layers above as the rules say. Set rebased=true only when no branch needs a rebase.`, { label: `fix:${label}`, phase: 'Verify', model: OPUS, schema: DONE })
    if (!fixed || fixed.status !== 'fixed') return stop(`the fixer of ${key} is blocked`)
    result.needsReed.push(...fixed.needsReed)
  }
}

phase('Review')
for (const [key, branch, base, finding] of [['c2', C2, 'design-units/c1-typed-decisions', FINDING_C2], ['e', E, D, FINDING_E]]) {
  const review = await safe(`You are an independent reviewer with no stake in this change. Change no file. Do not start a subagent.
In ${WT}, review the layer ${branch} against its base ${base} (use "git diff ${base}...${branch}" and "git log ${base}..${branch}").
An earlier review left this finding: ${finding}
Confirm that it is fixed and that a test covers each behaviour it names. Then look for a new problem of the same kind: a prepare or a settle that fails where it succeeded before these slices, work that grows with the history of a stream, a store that is partial and counts as complete, a unit dropped in silence.
high = wrong or unsafe behaviour; medium = an acceptance line not met or a missing negative test; low = each other thing. verdict=approve when no high or medium finding remains.`, { label: `review:${key}`, phase: 'Review', model: OPUS, schema: REVIEWED })
  result.reviews.push({ layer: key, verdict: review ? review.verdict : 'no result', open: review ? review.findings.filter((f) => f.severity !== 'low').map((f) => `[${f.severity}] ${f.file}: ${f.summary}`.slice(0, 600)) : [] })
  if (!review || review.verdict !== 'approve') result.needsReed.push(`the review of ${key} did not approve`)
}

phase('Push')
const pushed = await safe(`${RULES}

Push the stack. Change no tracked file.
1. In ${WT} run "gh stack view --json" and confirm that no branch needs a rebase and that the tree is clean.
2. Run one time: gh stack push --remote origin
   It pushes each branch with a lease. It opens no pull request. If a branch is rejected, report the message and set status=failed; do not force another way.
3. Report the head of each branch after the push.`, { label: 'push:stack', phase: 'Push', model: SONNET, schema: PUSHED })
result.push = pushed
result.status = pushed && pushed.status === 'pushed' ? (result.needsReed.length ? 'pushed-with-notes' : 'pushed') : 'push-failed'
return result
