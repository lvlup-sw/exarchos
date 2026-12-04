export const meta = {
  name: 'design-units-guards-2',
  description: 'Close the open finding of the second review of the guarded lifecycle change on the settle layer, then verify the two upper heads and review one last time. No push.',
  whenToUse: 'args: { maxFixRounds?, skip?: step keys }. Run after design-units-guards ended with a second review that did not approve.',
  phases: [
    { title: 'Fix', detail: 'one builder on Opus on the settle layer' },
    { title: 'Verify', detail: 'the harness with the full suite for the head of H and the head of G' },
    { title: 'Review', detail: 'one reviewer on Opus, with a differential run against the fold before the change' },
  ],
}

const OPUS = 'claude-opus-5-5'
const SONNET = 'claude-sonnet-5-5'
const ALLOWED = new Set([OPUS, SONNET])
const MAX_FIX = (args && args.maxFixRounds) || 3
const SKIP = new Set((args && args.skip) || [])
const REPO = '/home/reedsalus/Documents/code/lvlup-sw/exarchos'
const WT = `${REPO}/.claude/worktrees/design-units-stack`
const NOTES = '/home/reedsalus/.local/share/exarchos-notes/design-units/stack'
const NM = `${NOTES}/node_modules`
const CONTRACT = '/home/reedsalus/.local/share/exarchos-notes/design-units/contracts'
const DOCS = `${REPO}/.claude/worktrees/differential-settlement-r2-experiments-f79e90/reports/differential-settlement`
const VERIFY = `${NOTES}/verify-slice.py`
const OLD_TOP = '2d70a30ce'
const OLD_CONTRACT = '0b6ca763'
const B = { a: 'design-units/a-ask-skill', c1: 'design-units/c1-typed-decisions', c2: 'design-units/c2-units-at-prepare', d: 'design-units/d-read-verb', e: 'design-units/e-settle-record', f: 'design-units/f-skills-read', g: 'design-units/g-checks', h: 'design-units/h-strategos' }
const ORDER_BEFORE = '(main) <- a-ask-skill <- c1-typed-decisions <- c2-units-at-prepare <- d-read-verb <- e-settle-record <- f-skills-read <- g-checks <- h-strategos'
const ORDER_AFTER = '(main) <- a-ask-skill <- c1-typed-decisions <- c2-units-at-prepare <- d-read-verb <- e-settle-record <- h-strategos <- f-skills-read <- g-checks'

const rules = (order) => `
Standing rules for the design units stack (the maintainer's; do not weaken):
- Work only in ${WT}. Your shell starts in another directory: give absolute paths, or begin a command with "cd ${WT} &&".
- Do not push. Do not open, close or edit a pull request. Never post to a tracker. Do not start a subagent. Never start a model command line client.
- An edit hook keeps this session in the worktree that started it, and it refuses a write to another worktree. Before you change any file under ${WT}, call the EnterWorktree tool with the path ${WT} (path mode). The maintainer approved this route on 2026-10-25 for workflow agents. It is the only route: never write a file of ${WT} through the shell (a heredoc, sed -i, a script that writes a file) before you are inside that worktree. If EnterWorktree fails, stop and report blocked.
- Never "git stash". Never "git checkout <sha> -- <path>". Use rm only with literal paths.
- Never weaken a guardrail, gate, census, lock or test to make it pass. Fix the cause, or stop and report. Delete no test.
- A change of src/contract/contract-authority.lock.json comes only from its named producer, and you report it.
- Old events, receipts, capsules and plans keep their read results. This work changes no capsule and no compiled term.
- All tests live under tests/ in the right tier. Strict TypeScript, no any. Comments are a file header or a /** */ description only, short, in Simple English, with no planning ordinal.
- Never run the whole vitest suite in ${WT}: it can delete the worktree. Run targeted tests with "npm run test:files -- <files>" and "npm run typecheck". The unreleased Strategos contract is in ${NM}; the worktree resolves it from there, as the earlier slices did. Do not change the pin in package.json or the lockfile.
- A global merge driver corrupts a rebase in this repository. Run each rebase command with these variables set: GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.attributesFile GIT_CONFIG_VALUE_0=/dev/null (for example in front of "gh stack rebase --upstack --no-trunk"). After a rebase, check that no file holds a repeated header block.
- The stack is a gh-stack: ${order}. Edit a layer only after "gh stack checkout <branch>". After you commit on a layer, run "gh stack rebase --upstack --no-trunk" from that branch so that each layer above holds the change. On exit code 3 resolve the conflict so that each layer keeps its own intent, "git add" the files and run "gh stack rebase --continue". Then run "gh stack view --json" and confirm that no branch needs a rebase.
- Commit messages: one imperative summary line in the style of the repository, then a blank line and "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>".
The approved design is ${DOCS}/ask-design.md and the slice plan is ${DOCS}/ask-slice-plan.md.`

const DESIGN = `The decision of 2026-12-04, approved by the maintainer. Read it in ${DOCS}/ask-design.md, section "The unit", the rule "The lifecycle table picks each state" with its two tables.
- The export DESIGN_UNIT_LIFECYCLE of @lvlup-sw/strategos-contracts now holds, for each transition, the state before (absent for the first state), the state after, the trigger event type and a guard. The guard is an ActionPredicateV1 over the declared facts of one unit at one ledger row. The table also lists the facts with their scalar kinds. Read ${CONTRACT}/contract.json and the built table in ${NM}/@lvlup-sw/strategos-contracts before you write.
- The fold of Remit derives the facts of a unit and asks the table for the next state. It holds no rule of its own for a state, and Remit keeps no copy of the table.
- One evaluator: evaluatePredicate of src/workflow/stages/evaluate.ts, which runs the stage guarantees. No second evaluator.
- The stored rows do not change: the same state rows, in the same order, with the same trigger. The one exception is the case that the design names: a prepared row that changes the text of a unit and also names it in supersedes gives one row, superseded.
- Each existing test passes with no change of what it expects. If one must change, the reason is the exception above or a removed function, and you report it.`

const DONE = { type: 'object', properties: { status: { type: 'string', enum: ['fixed', 'blocked'] }, commits: { type: 'array', items: { type: 'string' } }, summary: { type: 'string' }, rebased: { type: 'boolean' }, needsReed: { type: 'array', items: { type: 'string' } } }, required: ['status', 'commits', 'summary', 'rebased', 'needsReed'] }
const INSTALLED = { type: 'object', properties: { ok: { type: 'boolean' }, commit: { type: 'string' }, guards: { type: 'number' }, facts: { type: 'array', items: { type: 'string' } }, problem: { type: 'string' } }, required: ['ok', 'commit', 'guards', 'facts', 'problem'] }
const REORDERED = { type: 'object', properties: { status: { type: 'string', enum: ['reordered', 'blocked'] }, heads: { type: 'object', properties: { e: { type: 'string' }, h: { type: 'string' }, f: { type: 'string' }, g: { type: 'string' } }, required: ['e', 'h', 'f', 'g'] }, treeDiffFiles: { type: 'array', items: { type: 'string' } }, summary: { type: 'string' } }, required: ['status', 'heads', 'treeDiffFiles', 'summary'] }
const VERIFIED = { type: 'object', properties: { head: { type: 'string' }, allPassed: { type: 'boolean' }, gates: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, exitCode: { type: 'number' }, note: { type: 'string' } }, required: ['name', 'exitCode'] } }, failures: { type: 'string' } }, required: ['head', 'allPassed', 'gates', 'failures'] }
const REVIEWED = { type: 'object', properties: { verdict: { type: 'string', enum: ['approve', 'changes'] }, findings: { type: 'array', items: { type: 'object', properties: { severity: { type: 'string', enum: ['high', 'medium', 'low'] }, layer: { type: 'string' }, file: { type: 'string' }, summary: { type: 'string' } }, required: ['severity', 'layer', 'file', 'summary'] } } }, required: ['verdict', 'findings'] }

async function safe(prompt, opts) {
  if (!opts || !ALLOWED.has(opts.model)) { log(`REFUSED ${opts ? opts.label : 'a call'}: its model is not Opus or Sonnet`); return null }
  try { return await agent(prompt, opts) } catch (e) { log(`${opts.label} failed: ${String(e).slice(0, 200)}`); return null }
}

async function verifyHead(key, branch, tag) {
  for (let round = 1; round <= MAX_FIX + 1; round += 1) {
    const label = `${key}-${tag}${round}`
    const v = await safe(`${rules(ORDER_AFTER)}

Verify the layer ${branch} (round ${round}). Change no file; only run and report.
1. Run "gh stack checkout ${branch}" in ${WT}. Read HEAD. The tree must be clean.
2. Run with a timeout of 60 minutes, and do not move it to the background: DESIGN_UNITS_NODE_MODULES=${NM} python3 ${VERIFY} ${label} ${WT} <HEAD>
   It runs typecheck, the build, render:guard, lint:comments and knip, pins the branch binary first on PATH and runs the whole vitest suite in a disposable tree. If the script says that the label already has evidence, use the label ${label}b. Record its exit code and read ${NOTES}/${label}-verified.json for the step that failed.
3. The guard that needs both installer shells needs pwsh, and this host does not have it: if a gate fails for that cause alone, record it with exitCode 0 and the note "host-only: pwsh absent; CI enforces it".
4. allPassed is true only when each run step exits 0. In failures, give each failing gate with the decisive output lines.`, { label: `verify:${label}`, phase: 'Verify', model: SONNET, schema: VERIFIED })
    if (!v) return `the verifier of ${key} returned nothing`
    result.verify.push({ layer: key, round: `${tag}${round}`, head: v.head, allPassed: v.allPassed, failing: v.gates.filter((g) => g.exitCode !== 0).map((g) => g.name) })
    if (v.allPassed) return null
    if (round > MAX_FIX) return `the layer ${key} still fails verification after ${MAX_FIX} fix rounds`
    const fixed = await safe(`${rules(ORDER_AFTER)}

Fix the stack after a failed verification of ${branch}. These problems must be fixed:
${v.failures}
${DESIGN}
Find the layer that owns each cause, run "gh stack checkout <that branch>" in ${WT}, fix the cause in the product or in the test that owns it, run the targeted tests, commit there, and rebase the layers above as the rules say. Set rebased=true only when no branch needs a rebase.`, { label: `fix:${label}`, phase: 'Verify', model: OPUS, schema: DONE })
    if (!fixed || fixed.status !== 'fixed') return `the fixer of ${key} is blocked`
    result.needsReed.push(...fixed.needsReed)
  }
  return `the layer ${key} did not pass`
}


const result = { fix: null, verify: [], reviews: [], needsReed: [] }
const stop = (why) => { result.status = 'stopped'; result.needsReed.push(why); return result }

const FINDING = `The second review left one high finding and three low ones.
1. (high, ${B.e}, src/projections/views/design-units/settled.ts) The fold before the change (git show ${OLD_TOP}:src/projections/views/design-units/settled.ts) also looked at a decision when no task of the batch reached it and an accepted claim stated a choice that names it. It then folded the states of the tasks of the decision and wrote settled or unresolved when that differed from the state of the decision. The new fold gives such a decision batch.reachedTasks = 0, so no guard holds and it writes no row. The stored rows must not change. The author of the design decided on 2026-12-04: for a decision, an accepted task that states a choice for it also counts in batch.reachedTasks. The other three facts keep their meaning (the tasks that the decision applies to, directly or through a requirement). The table does not change. ${DOCS}/ask-design.md holds this in the table of the facts. Build it, and add a test with the case of the reviewer: a decision that is approved, whose tasks are all settled (or one is unresolved), and a batch that reaches none of them and holds an accepted claim that names the decision. Correct the entry of .remit/knowledge/semantic-plane.context.yaml that says that such a decision takes no state, in the layer that holds the entry.
2. (low, ${B.e}, settled.ts) allTasksSettled copies the guard of the settled transition to decide if a requirement gets a result. Remove the copy: lifecycle.ts gets a function that says if the table admits a given state for a trigger and the facts of a unit, from any state before, and the fold asks it for the state settled. A requirement gets a result for the same rows as before. Put that function in the layer that owns lifecycle.ts (${B.c2}) and its use in ${B.e}. Extend the test with the changed table in ${B.h} (tests/unit/projections/views/design-units/lifecycle-table-authority.test.ts): with a changed guard of the settled transition, the result of a requirement follows the table.
3. (low, ${B.c2}, src/projections/views/design-units/store.ts) designUnitRowsFromLedger calls the fold with no reader of states, so a supersedes target that is terminal in its own stream gets no superseded row there, where the fold before the change wrote one. Only a test uses the function. Look at it: if the fix is small, make the function give the rows that it gave before and add a test; if it is not small, change nothing and say why in the summary.
4. (low, ${B.h}, tests/unit/projections/views/design-units/lifecycle-facts.test.ts) The test checks the scalar kinds that the guards declare, not the type of each value that the folds derive. Add the check: each derived boolean fact is a boolean and each derived integer fact is an integer that is not negative.`

phase('Fix')
if (!SKIP.has('fix')) {
  const done = await safe(`${rules(ORDER_AFTER)}

Close the findings of a review of one change over the layers of the stack. Work bottom first: for each layer that a finding names, run "gh stack checkout <branch>" in ${WT}, make the change with its test, run the targeted tests and "npm run typecheck", commit there, and rebase the layers above as the rules say.
${DESIGN}
${FINDING}
Set rebased=true only when "gh stack view --json" shows no branch that needs a rebase. Set status=blocked only when the work needs a decision that the design does not settle, and put it in needsReed.`, { label: 'fix:review-2', phase: 'Fix', model: OPUS, schema: DONE })
  result.fix = done ? { status: done.status, commits: done.commits, rebased: done.rebased, summary: String(done.summary).slice(0, 1500) } : null
  if (!done || done.status !== 'fixed' || !done.rebased) return stop('the fix of the second review did not finish')
  result.needsReed.push(...done.needsReed)
}

phase('Verify')
for (const [key, branch] of [['h', B.h], ['g', B.g]]) {
  const problem = await verifyHead(key, branch, 's')
  if (problem) return stop(problem)
}

phase('Review')
const review = await safe(`You are an independent reviewer with no stake in this change. Change no file of ${WT}. Do not start a subagent.
In ${WT}, review one change that is spread over the layers of a stack (${ORDER_AFTER}). The commit ${OLD_TOP} is the top of the stack before the change, and ${B.g} is the top now, so "git diff ${OLD_TOP} ${B.g}" shows the whole change.
${DESIGN}
Two reviews came before this one. Their last open findings were:
${FINDING}
This is the last review before the maintainer reads the pull requests. Do these things:
- Confirm that each of the four findings is closed or that the summary of the fix gives a sound reason. A finding that is still open keeps its severity.
- Run a differential check of the stored rows. In a scratch folder outside ${WT} (under /var/tmp/design-units/diff-check/), take the two fold modules of ${OLD_TOP} and of ${B.g} and drive both with the same random sequences of steps: prepare, a new design version that changes the text of some units, a later workflow that supersedes some units and not others, a prepare of the same design version with changed links of a decision, a settle that accepts some tasks, a settle that leaves a task unresolved, and a settle with an accepted claim that states a choice for a decision that none of its tasks reaches. Compare the state rows and the result rows after each sequence. Run 2000 sequences or more. Each difference is high, except the one case that the design names (one prepared row that changes the text of a unit and names it in supersedes). Report the count of sequences and the count of differences in a finding of severity low when no difference remains.
- Report a new problem only when it gives a wrong state or result of a unit, or fails a prepare or a settle that succeeded before this change, as high.
verdict=approve when no high or medium finding remains.`, { label: 'review:guards-3', phase: 'Review', model: OPUS, schema: REVIEWED })
const open = review ? review.findings.filter((f) => f.severity !== 'low') : []
result.reviews.push({ round: 3, verdict: review ? review.verdict : 'no result', open: open.map((f) => `[${f.severity}] ${f.layer} ${f.file}: ${f.summary}`.slice(0, 900)), low: review ? review.findings.filter((f) => f.severity === 'low').map((f) => `${f.layer} ${f.file}: ${f.summary}`.slice(0, 500)) : [] })
if (!review || review.verdict !== 'approve') result.needsReed.push('the third review did not approve')
result.status = result.needsReed.length ? 'done-with-notes' : 'done'
return result
