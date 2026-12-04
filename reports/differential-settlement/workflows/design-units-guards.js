export const meta = {
  name: 'design-units-guards',
  description: 'Make the folds of the design units stack take each unit state from the guarded lifecycle table of the Strategos contract, move slice H below slice F, then verify and review the two upper heads. No push.',
  whenToUse: 'args: { maxFixRounds?, skip?: step keys }. Run after the contract tarball holds the guards (contract.json has lifecycleGuards: true).',
  phases: [
    { title: 'Install', detail: 'the new contract build in the local module folder' },
    { title: 'Build', detail: 'one builder on Opus for each owning layer, bottom first' },
    { title: 'Reorder', detail: 'slice H moves below slice F, with no change of the final tree' },
    { title: 'Verify', detail: 'the harness with the full suite for the head of H and the head of G' },
    { title: 'Review', detail: 'one reviewer on Opus, one fix round' },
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

const result = { install: null, builds: [], reorder: null, verify: [], reviews: [], needsReed: [] }
const stop = (why) => { result.status = 'stopped'; result.needsReed.push(why); return result }

phase('Install')
if (!SKIP.has('install')) {
  const inst = await safe(`Install the new build of the Strategos contract in the local module folder. Change no file of a git worktree.
1. Read ${CONTRACT}/contract.json. If it has no field "lifecycleGuards" with the value true, or its "commit" starts with ${OLD_CONTRACT}, set ok=false with the problem "the contract tarball does not hold the guards yet" and stop.
2. If the file ${NM}/.contract-commit already holds the commit of contract.json, skip step 3.
3. Unpack ${CONTRACT}/strategos-contracts.tgz under /var/tmp/design-units/contract-guards/ (make the folder; if it exists, use a new folder name beside it). Remove the folder ${NM}/@lvlup-sw/strategos-contracts with that literal path, move the unpacked "package" folder there, and write the "commit" value of contract.json to ${NM}/.contract-commit .
4. With node, from the folder ${NOTES}, import DESIGN_UNIT_LIFECYCLE from the installed package and report: the commit, the count of transitions that hold a "guard", and the names of the declared facts. ok is true only when each transition holds a guard.`, { label: 'install:contract', phase: 'Install', model: SONNET, schema: INSTALLED })
  result.install = inst
  if (!inst || !inst.ok) return stop(`the contract is not installed: ${inst ? inst.problem : 'no result'}`)
}

async function build(key, branch, task) {
  if (SKIP.has(key)) return true
  const done = await safe(`${rules(ORDER_BEFORE)}

Change one layer of the stack: ${branch}. First run "gh stack checkout ${branch}" in ${WT} and confirm that the tree is clean.
${DESIGN}

Your part on this layer:
${task}
Read the code of the unit store, its folds and their tests before you write. Run the targeted tests and "npm run typecheck", then commit on ${branch} and rebase the layers above as the rules say. Set rebased=true only when "gh stack view --json" shows no branch that needs a rebase.
Set status=blocked only when the work needs a decision that the design does not settle, and put it in needsReed.`, { label: `build:${key}`, phase: 'Build', model: OPUS, schema: DONE })
  result.builds.push({ layer: key, status: done ? done.status : 'no result', commits: done ? done.commits : [], rebased: done ? done.rebased : false, summary: done ? String(done.summary).slice(0, 900) : '' })
  if (done) result.needsReed.push(...done.needsReed)
  return done && done.status === 'fixed' && done.rebased
}

phase('Build')
if (!(await build('c2', B.c2, `- Make src/projections/views/design-units/lifecycle.ts the one reader of the table. It exports a function that takes the state of a unit (or no state), the event type of a ledger row and the facts of the unit, and returns the next state or nothing: the "to" of the first transition of the table with that "from", that trigger and a guard that evaluatePredicate gives 'true'. It also keeps the terminal test. It imports the evaluator; it holds no comparison code of its own.
- If the layer map (tools/audit/layer-map.json with tests/architecture/layer-map.test.ts) refuses the import of the evaluator from this module, move the evaluator to a layer that both callers can read, keep one copy, and add no exemption.
- In foldPreparedUnits of src/projections/views/design-units/store.ts, take each state from that function with the trigger type of the prepared row. Derive the facts unit.pinned, unit.textChanged and unit.namedInSupersedes for each unit that the row touches. The state before is the state of the unit across streams, so a unit that another stream holds as terminal takes no state, as today. Remove the state constants and the terminal checks that the table now gives.
- Keep the order of the new state rows: the approved rows, then the revised rows, then the superseded rows.
- Tests: the function against the table (each transition of the prepare trigger occurs with the facts of the design; an absent fact gives no state; a terminal state gives no state), and the fold for the case that one prepared row changes the text of a unit and names it in supersedes.`))) return stop('the build of the layer c2 did not finish')
if (!(await build('d', B.d, `- src/projections/views/design-units/read.ts holds the sets of live and not live states as literals. Take them from the table through lifecycle.ts: a state is live when it is not terminal. Look for any other copy of the state list in the read code of this layer and take it from the contract in the same way. No read result changes.
- This is a small change. Do not rework the read.`))) return stop('the build of the layer d did not finish')
if (!(await build('e', B.e, `- In src/projections/views/design-units/settled.ts the fold picks no state. For each unit of the design version, derive the facts batch.reachedTasks, tasks.count, tasks.unresolved and tasks.notSettled as the design defines them: the tasks first, from the batch, then the requirements and the decisions, from the states of their tasks after the row. Take the state from the function of lifecycle.ts with the trigger type of the settlement row. The state before is the state of the unit across streams.
- Remove the function that folds the states of the tasks into a state, the direct choice between settled and unresolved, and any terminal check that the table now gives.
- A decision that only a stated choice names, and whose tasks the batch does not reach, takes no new state and still gets its result, as today.
- The results, the related rows and the links do not change.
- The layer ${B.h} holds a commit that added a terminal check to the same fold. After your change the table gives that rule on this layer. When the rebase of the layers above stops on that commit, resolve it so that this layer keeps the one rule, and ${B.h} keeps its tests and holds no second rule.
- Tests: the fold of settle for each transition of the settlement trigger, and a batch that reaches no task of a unit.`))) return stop('the build of the layer e did not finish')
if (!(await build('h', B.h, `- tests/unit/projections/views/design-units/lifecycle.test.ts keeps its walk over the sequences of steps: each state change is a row of the table, and the steps reach each row.
- Add a test that the folds take each state from the table. In a test file of its own, replace DESIGN_UNIT_LIFECYCLE of the contract module with a changed table (vi.mock with the real module for each other export): with the guard of one transition set to the false predicate, the fold of prepare or of settle writes no row for that transition; with a changed integer bound in a guard, the state follows the changed table. A fold that held a rule of its own fails this test.
- Add a test with the evaluator of Remit: for each state before (and no state), each trigger and each assignment of the declared facts (each boolean, each integer from 0 to 2), at most one transition holds, and no guard gives 'unresolved' when each declared fact is present.
- Add a test that each fact that a guard reads is a fact that a fold derives, and that the folds derive no fact that the table does not declare.
- Add a dated entry of 2026-12-04 to .remit/knowledge/semantic-plane.context.yaml: the lifecycle table of the contract picks each unit state through guards in the predicate language of the workflow kernel, the folds derive facts only, and the state of a unit is not a guarantee of the workflow definition, with the reason from the "Alternatives considered" section of the design.
- This layer changes no product code, except a part that the rebase left for it.`))) return stop('the build of the layer h did not finish')

phase('Reorder')
if (!SKIP.has('reorder')) {
  const re = await safe(`${rules(ORDER_BEFORE)}

Move the layer ${B.h} below ${B.f}. The stack becomes: ${ORDER_AFTER}. The reason: the maintainer merges the stack as three pull requests, and the lifecycle tests of ${B.h} go with the folds that they test. Push nothing and touch no pull request.
1. In ${WT}, confirm that the tree is clean and record the head of each of ${B.e}, ${B.f}, ${B.g}, ${B.h} and the tree hash of ${B.h} ("git rev-parse ${B.h}^{tree}").
2. Run "gh stack unstack --local" so that only the local tracking is removed. Do not run "gh stack unstack" without --local: the stack on GitHub stays as it is.
3. Rebase by hand, each with "git -c core.attributesFile=/dev/null rebase --onto <new parent> <old parent head> <branch>":
   - ${B.h} onto ${B.e}, with the old parent ${B.g} (its recorded head);
   - ${B.f} onto the new ${B.h}, with the old parent ${B.e};
   - ${B.g} onto the new ${B.f}, with the old parent the recorded head of ${B.f}.
   Resolve each conflict so that each layer keeps its own intent. The dated entries of .remit/knowledge/semantic-plane.context.yaml and pinned counts or rosters can conflict: keep each entry one time, in date order, and give each layer the pin value that is true for its own tree. Check each layer with "git range-diff" against its old commits.
4. The final tree must hold the same content as before: compare "git diff <recorded tree hash of ${B.h}> ${B.g}^{tree} --stat". List each file that differs in treeDiffFiles. An empty list is the goal. A difference is right only where an order of entries in one file changed, and you say so in the summary.
5. Run "gh stack init ${B.a} ${B.c1} ${B.c2} ${B.d} ${B.e} ${B.h} ${B.f} ${B.g}" to track the new order locally, then "gh stack view --json" and confirm the order and that no branch needs a rebase. If init pushes or asks to push, stop and report blocked.
6. Run "npm run typecheck" and the lifecycle tests on ${B.h}, then check out ${B.g}.
Report the new head of each of the four branches.`, { label: 'reorder:h-below-f', phase: 'Reorder', model: OPUS, schema: REORDERED })
  result.reorder = re
  if (!re || re.status !== 'reordered') return stop('the reorder did not finish')
  if (re.treeDiffFiles.length) result.needsReed.push(`the final tree differs from the tree before the reorder in: ${re.treeDiffFiles.join(', ').slice(0, 400)}`)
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

phase('Verify')
for (const [key, branch] of [['h', B.h], ['g', B.g]]) {
  const problem = await verifyHead(key, branch, 'q')
  if (problem) return stop(problem)
}

phase('Review')
const reviewPrompt = (round) => `You are an independent reviewer with no stake in this change. Change no file. Do not start a subagent.
In ${WT}, review one change that is spread over four layers of a stack (${ORDER_AFTER}). The commit ${OLD_TOP} is the top of the stack before the change, and ${B.g} is the top now, so "git diff ${OLD_TOP} ${B.g}" shows the whole change. Use "git log" of each branch to see which layer holds each part.
${DESIGN}
Check, and report each failure with the layer that owns it${round > 1 ? ' (this is the second and last round: report only what is still open or new)' : ''}:
- The folds of prepare (store.ts) and of settle (settled.ts) take each state from the table. Neither holds a rule that picks a state, and Remit holds no copy of the table or of its guards. The read code takes the live states from the table.
- One evaluator runs the stage guarantees and the guards. The layer map and each architecture test are as strict as before.
- The stored rows are the same as before the change for each sequence of rows: reason about the facts that each fold derives against the old code in "git show ${OLD_TOP}:src/projections/views/design-units/settled.ts" and "git show ${OLD_TOP}:src/projections/views/design-units/store.ts". A difference is high, except the one case that the design names.
- The test with the changed table fails for a fold that holds a rule of its own. The determinism test covers each state before, each trigger and each assignment.
- No test was deleted, and no expectation changed without the reason that the design allows.
- "git diff ${OLD_TOP} ${B.g} --stat" holds only files of this change: a file that differs for another cause is a fault of the reorder, and it is high.
- The layer ${B.h} sits below ${B.f} and holds no product rule that belongs to ${B.e}.
verdict=approve when no high or medium finding remains.`
for (let round = 1; round <= 2; round += 1) {
  const review = await safe(reviewPrompt(round), { label: `review:guards-${round}`, phase: 'Review', model: OPUS, schema: REVIEWED })
  const open = review ? review.findings.filter((f) => f.severity !== 'low') : []
  result.reviews.push({ round, verdict: review ? review.verdict : 'no result', open: open.map((f) => `[${f.severity}] ${f.layer} ${f.file}: ${f.summary}`.slice(0, 700)), low: review ? review.findings.filter((f) => f.severity === 'low').map((f) => `${f.layer} ${f.file}: ${f.summary}`.slice(0, 300)) : [] })
  if (!review) return stop('the reviewer returned nothing')
  if (review.verdict === 'approve') break
  if (round === 2) { result.needsReed.push('the second review did not approve'); break }
  const fixed = await safe(`${rules(ORDER_AFTER)}

Fix the findings of an independent review of one change over four layers of the stack.
${DESIGN}
The findings:
${open.map((f) => `- [${f.severity}] layer ${f.layer}, ${f.file}: ${f.summary}`).join('\n')}
For each finding, run "gh stack checkout <the branch of its layer>" in ${WT}, fix it there with a test, run the targeted tests and "npm run typecheck", commit, and rebase the layers above as the rules say. If a finding is wrong, say why in the summary and change nothing for it. Set rebased=true only when no branch needs a rebase.`, { label: 'fix:review-1', phase: 'Review', model: OPUS, schema: DONE })
  if (!fixed || fixed.status !== 'fixed') return stop('the fixer of the review is blocked')
  result.needsReed.push(...fixed.needsReed)
  for (const [key, branch] of [['h', B.h], ['g', B.g]]) {
    const problem = await verifyHead(key, branch, 'r')
    if (problem) return stop(problem)
  }
}
result.status = result.needsReed.length ? 'done-with-notes' : 'done'
return result
