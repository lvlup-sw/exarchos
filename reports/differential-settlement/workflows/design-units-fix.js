export const meta = {
  name: 'design-units-fix',
  description: 'Fix the two open review findings on the unit store of the design units stack, in the layers that own them, then verify the changed layers, review them again and push the stack',
  whenToUse: 'args: { maxFixRounds?, then?: args for design-units-stack, which runs after the push when no high finding is open }. Run after design-units-stack left a second review that did not approve.',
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

const FINDING_C2 = 'The author of the design decided on 2026-12-04 that the states revised and superseded are terminal, as the lifecycle table of the Strategos contract says (the export DESIGN_UNIT_LIFECYCLE of @lvlup-sw/strategos-contracts in the local node_modules). The fold of prepare breaks this in three ways: a later workflow can name an earlier revised version such as f#a@1 and make revised -> superseded; a new design version of a workflow whose unit a later workflow superseded makes superseded -> revised, because the fold reads only the rows of its own stream; two later workflows that name the same unit make superseded -> superseded. Fix both sides. (1) The plan check refuses with PLAN_UNSOUND a supersedes value that names a unit version that is not live (approved, settled or unresolved are live), and the message names the unit, its state and, when one exists, the reference that replaced it, so that the author can name the live unit. (2) The fold writes no state row for a unit version that is already revised or superseded in any stream. A new design version of a workflow gives its units new versions with the state approved; the earlier version keeps its terminal state. Add a test for each of the three cases and for the refusal.'
const FINDING_E = 'The author of the design decided on 2026-12-04 that only two kinds of ledger row change the state of a design unit, as the state table of the design and the lifecycle table of the Strategos contract say (the export DESIGN_UNIT_LIFECYCLE of @lvlup-sw/strategos-contracts in the local node_modules): a prepare row (workflow.prepared, capsule.recompiled) and a settlement row (execution.settled). The fold of settle breaks this in three ways, in foldRelatedRows of src/projections/views/design-units/settled.ts: an accepted deviation writes a state row with the current state of each task (X -> X by deviation.decided); a rejected deviation writes unresolved by deviation.decided; a design.revised row of a settle call marks its tasks revised. Change the fold: a deviation.decided row and a design.revised row write no state row. They stay in the history of a unit as related rows with the actor and the reason, apart from the state rows. Only prepare sets revised, when a later design version changes the text of the unit. A rejected deviation leaves the state as the last settlement row set it. Change the tests that pin the old behaviour (DecisionRows_FeedTheHistory_AndARevisionMarksTheTasksRevised and RecompileRequiredBatch_KeepsTheRevisedState_AndWritesNoResult in tests/unit/projections/views/design-units/settled.test.ts) to the new rule, keep what they prove about the history, and correct the entry of .remit/knowledge/semantic-plane.context.yaml that describes the old rule. The history read of the design action still returns the actor of a decision.'

const RULES = `
Standing rules for the design units stack (the maintainer's; do not weaken):
- Work only in ${WT}. Your shell starts in another directory: give absolute paths, or begin a command with "cd ${WT} &&".
- Do not push and do not open a pull request, except in the Push step. Never post to a tracker. Do not start a subagent. Never start a model command line client.
- An edit hook keeps this session in the worktree that started it, and it refuses a write to another worktree. Before you change any file under ${WT}, call the EnterWorktree tool with the path ${WT} (path mode). The maintainer approved this route on 2026-10-25 for workflow agents. It is the only route: never write a file of ${WT} through the shell (a heredoc, sed -i, a script that writes a file) before you are inside that worktree. If EnterWorktree fails, stop and report blocked.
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

async function fix(key, branch, task, dirty) {
  const done = await safe(`${RULES}

Fix one layer of the stack: ${branch}. First confirm that the current branch of ${WT} is ${branch}${dirty ? '. The tree is not clean: the task below says why' : ' (run "gh stack checkout ${branch}" there) and that the tree is clean'}.
${task}
${STORE_DESIGN}
Read the code of the unit store and its fold before you write. Add a test for each behaviour that the finding names. Run the targeted tests and "npm run typecheck", then commit on ${branch} and rebase the layers above as the rules say. Set rebased=true only when "gh stack view --json" shows no branch that needs a rebase.
Set status=blocked only when the fix needs a decision that the design does not settle, and put it in needsReed.`, { label: `fix:${key}`, phase: 'Fix', model: OPUS, schema: DONE })
  result.fixes.push({ layer: key, status: done ? done.status : 'no result', commits: done ? done.commits : [], rebased: done ? done.rebased : false, summary: done ? String(done.summary).slice(0, 700) : '' })
  if (done) result.needsReed.push(...done.needsReed)
  return done && done.status === 'fixed' && done.rebased
}

phase('Fix')
const SKIP_FIX = new Set((args && args.skipFix) || [])
if (!SKIP_FIX.has('c2') && !(await fix('c2', C2, `A reviewer left this finding on the layer: ${FINDING_C2}`))) return stop('the fix of the layer c2 did not finish')
if (!SKIP_FIX.has('e') && !(await fix('e', E, `A decision of the design author must be built on the layer: ${FINDING_E}\nAn earlier agent started this fix and stopped. The tree of the layer holds its uncommitted changes in six files under src/. Read that diff first, keep what is right, and finish the work with its tests.`, true))) return stop('the fix of the layer e did not finish')

phase('Verify')
for (const [key, branch] of [['c2', C2], ['d', D], ['e', E]]) {
  let ok = false
  for (let round = 1; round <= MAX_FIX + 1 && !ok; round += 1) {
    const label = `${key}-z${round}`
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
Confirm that each part of it is fixed and that a test covers each behaviour it names. This is the last review round of the layer before the maintainer reads the pull request: report a part of the finding that is not fixed as medium, and report a new problem only when it gives a wrong state of a unit or fails a prepare or a settle that succeeded before these slices, as high.
verdict=approve when no high or medium finding remains.`, { label: `review:${key}`, phase: 'Review', model: OPUS, schema: REVIEWED })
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
const high = result.reviews.some((r) => r.open.some((line) => line.startsWith('[high]')))
if (result.status !== 'push-failed' && !high && args && args.then) {
  log('the fixes are pushed: the stack continues with the next slices')
  result.stack = await workflow({ scriptPath: `${DOCS}/workflows/design-units-stack.js` }, args.then)
}
return result
