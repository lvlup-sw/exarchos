export const meta = {
  name: 'design-units-stack',
  description: 'Build slices C1 to G of the design units as one gh-stack. Each slice is built in steps, verified, reviewed one time, and opened as its own pull request',
  whenToUse: 'args: { slices?: [ids to run, in stack order], skipSteps?: [step ids that are on the branch or wait for a decision], noPublish?: [slice ids that get no pull request yet], attempt?: number that changes the prepare prompt after a stop, maxFixRounds? }. The stack worktree holds slice A as its bottom layer.',
  phases: [
    { title: 'Prepare', detail: 'add the branch of the slice on top of the stack, and install the unreleased contract for the slices that need it' },
    { title: 'Build', detail: 'one builder on Opus for each step of the slice, in order, with commits' },
    { title: 'Verify', detail: 'the harness with the full suite and the local gates of the static lane, with a bounded fix loop' },
    { title: 'Review', detail: 'one independent reviewer on Opus over the diff of the slice, one fix round, one check again' },
    { title: 'Publish', detail: 'the pull request body, gh stack submit, and the title and body of the new pull request' },
  ],
}

const OPUS = 'claude-opus-5-5'
const SONNET = 'claude-sonnet-5-5'
const ALLOWED = new Set([OPUS, SONNET])
const a = args || {}
const MAX_FIX = a.maxFixRounds || 3
const ATTEMPT = a.attempt || 1

const REPO = '/home/reedsalus/Documents/code/lvlup-sw/exarchos'
const WT = `${REPO}/.claude/worktrees/design-units-stack`
const NOTES = '/home/reedsalus/.local/share/exarchos-notes/design-units/stack'
const CONTRACT = '/home/reedsalus/.local/share/exarchos-notes/design-units/contracts'
const NM = `${NOTES}/node_modules`
const DOCS = `${REPO}/.claude/worktrees/differential-settlement-r2-experiments-f79e90/reports/differential-settlement`
const DESIGN = `${DOCS}/ask-design.md`
const PLAN = `${DOCS}/ask-slice-plan.md`
const VERIFY = `${NOTES}/verify-slice.py`

const SLICES = [
  {
    id: 'c1', branch: 'design-units/c1-typed-decisions', base: 'design-units/a-ask-skill', section: 'C1: Typed decisions and binding',
    title: 'feat: Hold design decisions in the typed plan and bind them to tasks', draft: false, contract: false,
    steps: [
      { id: 'c1-1', title: 'Typed decisions in the plan schema, with their refusals',
        notes: 'DesignPlanSchema in src/workflow/design-record/schema.ts is strict. Add an optional list "decisions": id, question, default, status (approved, answered, delegated), answer (required for answered), appliesTo (ids of requirements or tasks of the same plan), round (1 or 2), optional supersedes (references, checked for form only). In validate.ts and plan-checks.ts refuse with PLAN_UNSOUND, naming the entry: no status, answered with no answer, appliesTo that names no unit, a repeated id, a decision text over 4096 bytes. A plan with no list validates exactly as today. Do not add "check": a later slice adds it.' },
      { id: 'c1-2', title: 'Bind each decision to its tasks, and count them in the receipt of prepare',
        notes: 'In src/verbs/prepare/bind-knowledge.ts, each approved and answered decision becomes an entry of boundKnowledge.decisions of each task that it reaches (a decision that applies to a requirement reaches each task that implements it): reference = the path of the design record, text = the id, the question and the answer or the approved default, digest by the existing rule. Each delegated point becomes a delegatedChoices statement of the same tasks. A task holds 16 bound decisions at most and knowledge files share that list: bind in plan order and report each decision that did not fit; never drop one in silence and do not raise the limit. The prepare receipt (src/verbs/prepare/schemas.ts) gives the counts of approved, answered and delegated decisions and the ids that did not fit, inside the economy budget of prepare. Prove with a test over an existing fixture plan that a plan with no decisions list prepares to the same capsule digest as before. CAPSULE_FORMAT_VERSION stays 1, and no capsule field and no authority category is added.' },
      { id: 'c1-3', title: 'The skills and the spec template write the typed list',
        notes: 'The plan and oneshot skills under content/ write the decisions into the remit-plan-v1 block, and content/design/skills/plan/references/spec-template.md shows the typed list. Slice A added a plain Markdown Decisions section and a copy of the rows into worker packets: leave one source only. The capsule now carries the decisions of each task, so the delegate skill and its implementer prompt use the bound decisions and delegated choices of the packet. Run npm run build:skills and commit rendered/ with the source. Add a dated entry to .remit/knowledge/semantic-plane.context.yaml for this leg, and correct the drift row "knowledge" if the built state changed.' },
    ],
  },
  {
    id: 'c2', branch: 'design-units/c2-units-at-prepare', base: 'design-units/c1-typed-decisions', section: 'C2: Units at prepare',
    title: 'feat: Write design units at prepare', draft: true, contract: true,
    steps: [
      { id: 'c2-1', title: 'The unit store: units, relations and states, written in the commit of prepare',
        notes: `Read ${CONTRACT}/contract.json for the names that the unreleased Strategos contract exports, and import the unit, relation, state and result shapes from @lvlup-sw/strategos-contracts (the local node_modules holds the unreleased build; do not change the pin in package.json or the lockfile, and report that the pin waits for the release). Add a read model beside src/projections/views/lifecycle/ that holds one row for each unit of a prepared design: each requirement with the text under its heading, each task, each decision, each headed section of the prose, with its reference <feature>#<id>@<design version>, title, digest and relations (implements, appliesTo, touches). Prepare writes them in the commit that pins the capsule, with the state approved. Prepare keeps the text of the design record in the prepared bundle for each typed plan (PreparedBundleV1.designRecord is optional today). The store is a fold: a rebuild from the ledger and the bundle store gives the same rows, and a test proves it. A capsule from before this slice reads as before.` },
      { id: 'c2-2', title: 'Supersedes for a requirement and a task, and the states superseded and revised',
        notes: 'Requirements in the plan are ids, and tasks are objects. Add supersedes for both in the smallest shape that keeps each old plan valid. Prepare refuses with PLAN_UNSOUND when a supersedes reference names no unit of the store. Prepare marks a unit of an earlier workflow as superseded when the plan names it, and marks the earlier version of a unit as revised when a later design version of the same workflow changes its text. A query with no version sees the new version only: prove it with a test on the store.' },
    ],
  },
  {
    id: 'd', branch: 'design-units/d-read-verb', base: 'design-units/c2-units-at-prepare', section: 'D: The read verb and its test',
    title: 'feat: Add the read verb design for design units', draft: true, contract: true,
    steps: [
      { id: 'd-1', title: 'The action design: unit, context and find',
        notes: 'Declare one read-only action "design" in src/registry/actions/view/lifecycle.ts as find is declared (withActionContract, the read-only view contract, cli.topLevel "design"), and add its handler to ACTION_HANDLERS in src/verbs/composite.ts. Reads: one unit or more by reference (--id); the context of a task (-f <feature> --task) or of files (--files): the task, the text of each requirement it implements, and its decisions, and no other task; find (-q) over the text of units with the FTS5 full-text index of better-sqlite3, as heads (reference, kind, title, state, size); outline of a feature. Options on each read: --budget <tokens> (return the units that fit, most relevant first, and name each unit left out), --parts (intent, decisions, state, result), --if-digest (return unchanged when the digest matches). Each unit carries its reference and its digest, and an empty answer says that it is empty. The text comes from the bundle store, so it works with no docs mount. The action appends no event. find stays as it is. A new action changes pinned counts, rosters, the generated CLI surface and maybe src/contract/contract-authority.lock.json: regenerate each from its named producer, change a pin only where this action is the cause, and report the lock for Reed.' },
      { id: 'd-2', title: 'Current, history and export',
        notes: 'Add: --current --path <prefix> returns the live units (approved, settled, unresolved) of each local workflow whose tasks reach the path, newest first, and no superseded or revised unit; --history <reference> returns each version of a unit and the ledger row that changed its state, with the actor of a decision; --export decisions|record returns markdown built from the units of one feature. State and result beyond approved come with the next slice: return what the store holds.' },
      { id: 'd-3', title: 'The benchmark: the read must beat the file',
        notes: 'Add a benchmark in the benchmarks tier of tests/ over design records of 20 KB or more (build fixtures from a typed plan with many tasks): the context of a task and one unit return at most 15% of the bytes of the record at the median; the median time of the calls is at most 0.3 s; an answer that is more than half of the record, or a record under 4 KB, returns the path and the digest of the record and says that the file read is cheaper; prepare and settle are the only calls that write.' },
    ],
  },
  {
    id: 'e', branch: 'design-units/e-settle-record', base: 'design-units/d-read-verb', section: 'E: State and result from settle',
    title: 'feat: Record the state and result of each design unit at settle', draft: true, contract: true,
    steps: [
      { id: 'e-1', title: 'A rationale entry of a claim can name a decision of the plan',
        notes: 'In src/registry/actions/orchestrate/settle.ts a rationale entry has delegatedDecision and statement. Add an optional name of a plan decision. In src/verbs/settle/adjudicate.ts add one finding, with the class of rationale-not-delegated, for an entry that names a decision the plan does not hold. A claim with no such name settles as today.' },
      { id: 'e-2', title: 'Fold a settlement into the state and the result of each unit',
        notes: 'In the commit of a settlement, fold the batch into the unit store: for each task its result (claim status, evidence, verification results, the integration tip that the settlement observed, each choice that the worker stated) and its state (settled when settle accepts it, unresolved on a finding); then each requirement as the fold of its tasks; then each decision: level settled-under with the batch, and for a delegated point level chosen with what the agent chose. deviation.decided and design.revised rows feed the history and the state revised. A settlement of a capsule from before this slice folds to units with a state and no decision. The fold rebuilds from the ledger to the same rows. The reads current and history of the design action return the state and the result: add tests there.' },
    ],
  },
  {
    id: 'f', branch: 'design-units/f-skills-read', base: 'design-units/e-settle-record', section: 'F: The skills use the units, and the correction',
    title: 'feat: Use design units in the plan, delegate and pull request skills', draft: true, contract: true,
    steps: [
      { id: 'f-1', title: 'The delegate and plan skills read units, and the rule for authoring skills changes',
        notes: 'Delegate skill: build each worker packet from "remit design -f <feature> --task <id>"; a worker makes no call. Plan skill: before it asks, read the current units for the files of the change one time ("remit design --current --path" or --files), state each live decision as settled and do not ask about that point, and propose supersedes for each unit that the change replaces. In .remit/knowledge/semantic-plane.context.yaml add the dated change of the decision of 2026-11-05: an authoring skill holds no call that changes state, and it can read. Change the call-shape census under tools/audit/core/call-shape/ so that it counts workflow calls only, and make it pass. Regenerate rendered/.' },
      { id: 'f-2', title: 'The correction after the build supersedes the earlier unit',
        notes: 'One commit of this step is already on the branch: the pull request skill writes its Design Decisions from the decisions export, and the final report lists each delegated choice. Keep it. Finish the step with the rule that the maintainer decided on 2026-12-04, in the new text of DR-9 of the design: a unit is never edited, and a new decision supersedes it. In the delegate and oneshot skills: a correction before settle is a deviation in the loop that exists; a correction after settle is a new workflow whose plan holds a decision with a supersedes that names the earlier unit. No prepare runs on a settled workflow, and no writer of a design revision is added. Add a test: the prepare of a later workflow whose decision supersedes a unit of an earlier settled workflow marks that unit superseded, and the history read of the earlier unit returns the state superseded, the row that set it and the reference of the decision that replaced it. If the read or the store lacks a part of that, add it in this layer.' },
    ],
  },
  {
    id: 'g', branch: 'design-units/g-checks', base: 'design-units/f-skills-read', section: 'G: Checks, testgen and',
    title: 'feat: Prove a decision with a check on the base commit and the final tree', draft: true, contract: true,
    steps: [
      { id: 'g-0', title: 'Two findings before the build, with no product change',
        notes: `Change no tracked file in this step and make no commit. (1) Run the testgen emitters under src/testgen for the vitest target with a typed request whose cases each hold an input and an expected value, and record how the emitted test exposes its cases and how a reader can compare them with an approved table by digest. (2) Read the git history for why the proof that reverted source files (the gate class test-adequacy, check_test_adequacy) was retired, and state how a run of a test in a tree at the base commit differs. Write both to ${NOTES}/g-findings.md. Set status blocked with a needsReed entry only when a finding makes DR-10 or DR-11 impossible as written.` },
      { id: 'g-1', title: 'The check of a decision in the plan and in the ask',
        notes: `Read ${NOTES}/g-findings.md first. Add the optional "check" of a decision to the plan schema: { kind: "testgen", domain, cases: [{ input, expected }] } or { kind: "test", path }, with validation. The plan skill proposes a check for a decision that states a rule over inputs, asks testgen for the inputs at the limits of the domain, and shows the default in the question as a short table of cases that the person corrects in plain words. The propertyRef of the testgen request is the reference of the decision. A decision that fixes one value gets no check or a test file. The approval digest covers the table.` },
      { id: 'g-1b', title: 'The receipt names a limit that the table does not cover, and one domain grammar',
        notes: 'The maintainer did not allow a testgen call in an authoring skill, so the committed skill text stays: the agent takes the inputs at the limits of the domain itself, and only the worker calls testgen. Do not change the authoring guard or the call-shape extractor. Add two things on this branch. (1) The prepare receipt names, for each decision with a testgen check, each limit of its input domain that the approved table does not cover: for an integer or a number bound the lowest value, the next, the value before the highest and the highest; for an enum each member; for a length bound the shortest and the longest. Prepare does not refuse for it, and the receipt stays inside its economy budget. (2) src/workflow/design-record/decision-check.ts holds a copy of the testgen domain grammar, because the workflow layer cannot import testgen. Add a test, in a tier that can read the two, that the copy and the grammar of src/testgen/domains/schema.ts accept and refuse the same domains and give the same canonical JSON for the same value, so that the two cannot drift.' },
      { id: 'g-2', title: 'Settle runs each check on the base commit and on the final tree',
        notes: `Read ${NOTES}/g-findings.md first. The capsule pins the base commit and the integration tip. Add a check runner to settle that runs each check in a tree at the base commit and on the final tree, with the command that testgen returns for an emitted test or the test command of the project for a test file. For a decision of this workflow: fails then passes gives the level verified with the two outcomes and the two commits; passes then passes gives settled-under with a note that the check cannot fail; a failure on the final tree gives a finding on its tasks. A test that does not load on the base commit counts as a failure there. Settle compares the cases of an emitted test with the approved table by digest, and a mismatch means the check does not count and the claim gets a finding. For a live decision of an earlier workflow with a check, for a file that this change touches: passes and passes keeps verified; passes then fails gives a finding that names the decision and the decision keeps its state; a plan that supersedes that decision skips its check.` },
    ],
  },
  {
    id: 'h', branch: 'design-units/h-strategos', base: 'design-units/g-checks', section: 'H: More use of Strategos',
    title: 'feat: Use the authority, the lifecycle table and the corpus of Strategos for design units', draft: true, contract: true,
    steps: [
      { id: 'h-1', title: 'The revision rule as terms of the built-in authority',
        notes: 'In src/workflow/stages/authority.ts add one delegated decision for a point that the design does not decide (the agent decides it and states the choice) and one escalation boundary for a decision that supersedes an approved unit (it is a design revision and needs the approval of the person). A worker states a chosen delegated point under the new delegated decision: change the skills, the implementer prompt and the settle check of a rationale so that the id of the new delegated decision is the one that such an entry names. Add no approval path. A new term changes each capsule that prepare compiles after this slice: find the version that the repository changes for a new compiled term, change it by its rule, keep each capsule from before readable with its own terms, and report the change for the maintainer.' },
      { id: 'h-2', title: 'The fold obeys the lifecycle table of the contract',
        notes: `Read ${CONTRACT}/contract.json for the name of the transition table that the Strategos contract exports. Add a test that each transition of the fold of design unit states (prepare, settle, a revision, a supersedes) is a row of that table, and that the tests reach each row of the table. If the fold makes a transition that the table does not hold, fix the fold when the design agrees with the table, or stop and report the difference. Do not copy the table into Remit.` },
      { id: 'h-3', title: 'The shared corpus in the conformance suite',
        notes: 'The Strategos package ships a corpus of example design units, links, states and results (see contract.json for its path in the package). In the conformance suite under tools/conformance/, read each example with the Zod schemas of the package and with the reads of the design unit store. Add a check to the integration tests of prepare and settle that each unit, link, state and result that they write parses with the schemas of the package.' },
    ],
  },
]

const WANT = new Set(a.slices || SLICES.map((s) => s.id))
const SKIP_STEPS = new Set(a.skipSteps || [])
const NO_PUBLISH = new Set(a.noPublish || [])

async function safe(prompt, opts) {
  if (!opts || !ALLOWED.has(opts.model)) { log(`REFUSED ${opts ? opts.label : 'a call'}: its model is not Opus or Sonnet`); return null }
  try { return await agent(prompt, opts) } catch (e) { log(`${opts.label} failed: ${String(e).slice(0, 200)}`); return null }
}

const rules = (s) => `
Standing rules for the design units stack (the maintainer's; do not weaken):
- Work only in ${WT} on the branch ${s.branch}. Your shell starts in another directory: give absolute paths, or begin a command with "cd ${WT} &&".
- Do not push and do not open a pull request, except in the Publish step. Never post to a tracker. Do not start a subagent. Never start a model command line client.
- Never "git stash". Never "git checkout <sha> -- <path>". Use rm only with literal paths.
- Never weaken a guardrail, gate, census, lock or test to make it pass. Fix the cause, or stop and report. Delete no test: if a test seems wrong, stop and report it.
- A change of src/contract/contract-authority.lock.json comes only from its named producer, and you report it for the maintainer.
- Old events, receipts, capsules and plans keep their read results.
- All tests live under tests/ in the right tier. Strict TypeScript, no any. Comments are a file header or a /** */ description only, short, in Simple English, with no planning ordinal such as DR-2 or a task id.
- Never run the whole vitest suite in ${WT}: it can delete the worktree. Run targeted tests with "npm run test:files -- <files>" and "npm run typecheck". The Verify step runs the full suite in a disposable tree.
- Scratch files go under /var/tmp/design-units/${s.id}/, never /tmp and never the repository.
- Commit messages: one imperative summary line in the style of the repository, then a blank line and "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>".
The approved design is ${DESIGN}. The slice plan is ${PLAN}: read its section "### ${s.section}" for the scope and the acceptance of this slice, and its "Rules for every slice". The files named there are the start, not a fence: change any file the work needs, and say why.`

const PREP = { type: 'object', properties: { ok: { type: 'boolean' }, head: { type: 'string' }, problems: { type: 'array', items: { type: 'string' } } }, required: ['ok', 'head', 'problems'] }
const BUILT = { type: 'object', properties: {
  status: { type: 'string', enum: ['done', 'blocked'] }, commits: { type: 'array', items: { type: 'string' } }, summary: { type: 'string' },
  testsRun: { type: 'array', items: { type: 'object', properties: { command: { type: 'string' }, exitCode: { type: 'number' } }, required: ['command', 'exitCode'] } },
  needsReed: { type: 'array', items: { type: 'string' } } }, required: ['status', 'commits', 'summary', 'testsRun', 'needsReed'] }
const VERIFIED = { type: 'object', properties: {
  head: { type: 'string' }, allPassed: { type: 'boolean' },
  gates: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, command: { type: 'string' }, exitCode: { type: 'number' }, note: { type: 'string' } }, required: ['name', 'command', 'exitCode'] } },
  failures: { type: 'string' } }, required: ['head', 'allPassed', 'gates', 'failures'] }
const FIXED = { type: 'object', properties: { status: { type: 'string', enum: ['fixed', 'blocked'] }, commits: { type: 'array', items: { type: 'string' } }, summary: { type: 'string' }, needsReed: { type: 'array', items: { type: 'string' } } }, required: ['status', 'commits', 'summary', 'needsReed'] }
const REVIEWED = { type: 'object', properties: {
  verdict: { type: 'string', enum: ['approve', 'changes'] },
  findings: { type: 'array', items: { type: 'object', properties: { severity: { type: 'string', enum: ['high', 'medium', 'low'] }, file: { type: 'string' }, line: { type: 'number' }, summary: { type: 'string' }, suggestedFix: { type: 'string' } }, required: ['severity', 'file', 'summary'] } } },
  required: ['verdict', 'findings'] }
const PUBLISHED = { type: 'object', properties: { status: { type: 'string', enum: ['opened', 'failed'] }, head: { type: 'string' }, pr: { type: 'number' }, url: { type: 'string' }, bodyPath: { type: 'string' }, summary: { type: 'string' }, needsReed: { type: 'array', items: { type: 'string' } } }, required: ['status', 'head', 'summary', 'needsReed'] }

function preparePrompt(s) {
  const contract = s.contract ? `
4. This slice needs the unreleased Strategos contract. Check that ${CONTRACT}/strategos-contracts.tgz and ${CONTRACT}/contract.json exist. If one is missing, set ok=false with the problem "the contract tarball is missing" and stop.
5. Make the local module folder, one time: if ${NM} does not exist, copy ${REPO}/node_modules to it with "cp -al" (hard links; if that fails across file systems use "cp -a --reflink=auto"). Then replace the folder ${NM}/@lvlup-sw/strategos-contracts with the contents of the tarball: unpack the tarball under /var/tmp/design-units/contract/, remove ${NM}/@lvlup-sw/strategos-contracts with that literal path, and move the unpacked "package" folder there. Then write the "commit" value of contract.json to the file ${NM}/.contract-commit . If that file already holds the commit of contract.json, change nothing in this step.
6. Point ${WT}/node_modules at ${NM}: it is an ignored symlink; remove the link with that literal path and create a symlink to ${NM}. Never change ${REPO}/node_modules.` : `
4. ${WT}/node_modules must be a symlink (to ../../../node_modules or to ${NM}). Create the first one if the link is missing.`
  return `${rules(s)}

Prepare slice ${s.id} (attempt ${ATTEMPT}). Change no tracked file.
1. In ${WT} the tree must be clean. Run "gh stack view --json" there and read the branches of the stack.
2. If the stack does not hold ${s.branch}: check out the top of the stack ("gh stack top"), confirm that the current branch is ${s.base}, then run "gh stack add ${s.branch}". If the stack holds it, check it out with "gh stack checkout ${s.branch}".
3. Confirm that the current branch is ${s.branch} and that ${s.base} is an ancestor of HEAD. Report HEAD.${contract}
Set ok=false and list the problems if a check fails.`
}

async function verifyLoop(s, tag, record) {
  const env = s.contract ? `DESIGN_UNITS_NODE_MODULES=${NM} ` : ''
  for (let round = 1; round <= MAX_FIX + 1; round += 1) {
    const label = `${s.id}-${tag}${round}`
    const v = await safe(`${rules(s)}

Verify slice ${s.id} at the current HEAD of ${s.branch} in ${WT} (round ${tag}${round}). Change no file; only run and report.
1. Read HEAD. The tree must be clean.
2. Run with a timeout of 60 minutes, and do not move it to the background: ${env}python3 ${VERIFY} ${label} ${WT} <HEAD>
   It runs typecheck, the build, render:guard, lint:comments and knip, pins the branch binary first on PATH and runs the whole vitest suite in a disposable tree. Its evidence lands beside the script under the label ${label}. If the script says that the label already has evidence, use the label ${label}b. Record its exit code and read ${NOTES}/${label}-verified.json for the step that failed.
3. Run "npm run ci:pr:static -- --base ${s.base} --dry-run" from ${WT} to list the steps of the static lane of the pull request pipeline. Run each listed step that is a command of this repository and that the script of step 2 did not run, from ${WT}, and capture each exit code directly, never through a pipe. Skip a step only when it needs a CI service, and record it with exitCode 0 and a note that says so.
   Host-only gate, as in the earlier slice work on this machine: the guard that needs both installer shells needs pwsh, and this host does not have it. When pwsh is absent, record that gate with exitCode 0 and the note "host-only: pwsh absent; CI enforces it". Do not install anything and do not change the guard.
4. allPassed is true only when each run step exits 0.
5. In failures, give each failing gate with the decisive output lines: test names, file and line, messages. Keep it short enough to act on.`,
      { label: `verify:${label}`, phase: 'Verify', model: SONNET, schema: VERIFIED })
    if (!v) return { ok: false, why: 'the verifier returned nothing' }
    const failing = v.gates.filter((g) => g.exitCode !== 0).map((g) => g.name)
    record.verify.push({ round: `${tag}${round}`, head: v.head, allPassed: v.allPassed, failing })
    if (v.allPassed) return { ok: true }
    if (round > MAX_FIX) return { ok: false, why: `verification still fails after ${MAX_FIX} fix rounds: ${failing.join(', ')}` }
    log(`${s.id} verify ${tag}${round}: failing ${failing.join(', ')}`)
    const fixed = await safe(fixPrompt(s, v.failures), { label: `fix:${label}`, phase: 'Verify', model: OPUS, schema: FIXED })
    if (!fixed) return { ok: false, why: 'the fixer returned nothing' }
    record.needsReed.push(...fixed.needsReed)
    if (fixed.status === 'blocked') return { ok: false, why: 'the fixer is blocked' }
  }
  return { ok: false, why: 'unreachable' }
}

const fixPrompt = (s, what) => `${rules(s)}

Fix slice ${s.id} on ${s.branch} in ${WT}. These problems must be fixed:
${what}
Fix the cause in the product or in the test that owns it. Never weaken a gate, a census, a lock or an assertion. Run the targeted tests for what you change, then commit.
Set status=blocked only when a fix needs a decision that the design and the slice plan do not settle, and put that decision in needsReed.`

async function runSlice(s) {
  const record = { slice: s.id, branch: s.branch, status: 'running', steps: [], verify: [], review: null, pr: null, needsReed: [] }
  const stop = (status, why) => { record.status = status; if (why) record.needsReed.push(why); return record }

  phase('Prepare')
  const prep = await safe(preparePrompt(s), { label: `prepare:${s.id}:${ATTEMPT}`, phase: 'Prepare', model: SONNET, schema: PREP })
  if (!prep || !prep.ok) return stop('prepare-failed', `prepare failed: ${prep ? prep.problems.join('; ') : 'no result'}`)
  log(`${s.id}: ${s.steps.length} steps from ${prep.head.slice(0, 9)}`)

  phase('Build')
  for (const step of s.steps) {
    if (SKIP_STEPS.has(step.id)) { log(`${step.id}: skipped, it is on the branch`); continue }
    const built = await safe(`${rules(s)}

Build step ${step.id} of slice ${s.id}: "${step.title}".
${step.notes}
Earlier steps of this slice are committed on ${s.branch}: build on them. Read the code that you extend before you write. Implement the step completely, with tests for each acceptance line that it covers. Run the targeted tests for each area you touch and "npm run typecheck", and fix what they show. Commit the step in one commit, or in a few if that reads better.
Set status=blocked only when the step needs a decision that the design and the slice plan do not settle, and put that decision in needsReed. In summary, name each file you changed outside the files of the slice plan, with the reason.`,
      { label: `build:${step.id}`, phase: 'Build', model: OPUS, schema: BUILT })
    if (!built) return stop('build-failed', `the builder of ${step.id} returned nothing`)
    record.steps.push({ id: step.id, status: built.status, commits: built.commits, summary: String(built.summary).slice(0, 600) })
    record.needsReed.push(...built.needsReed)
    if (built.status === 'blocked') return stop('blocked', `${step.id} is blocked`)
    log(`${step.id}: ${built.commits.length} commit(s)`)
  }

  phase('Verify')
  const first = await verifyLoop(s, 'r', record)
  if (!first.ok) return stop('verify-failed', first.why)

  phase('Review')
  const reviewPrompt = `You are an independent reviewer with no stake in this change. Review slice ${s.id} of the design units: the diff ${s.base}..${s.branch} in ${WT} (use "git diff ${s.base}...HEAD" and "git log ${s.base}..HEAD" from that worktree). Change no file. Do not start a subagent.
Judge it against the section "### ${s.section}" of ${PLAN} (scope and acceptance) and the requirements it names in ${DESIGN}. Look for: an acceptance line that no test covers, behaviour broken for history (old plans, capsules, events, receipts), a weakened gate or test, a pin or a lock changed for another cause than this slice, a response with no bound on its size, a state that only a model could set, dead code, and a comment that breaks the comment policy.
Report only real problems, each with file, line, severity and a concrete fix. high = wrong or unsafe behaviour; medium = an acceptance line not met or a missing negative test; low = each other thing. verdict=approve when no high or medium finding remains.`
  const review = await safe(reviewPrompt, { label: `review:${s.id}`, phase: 'Review', model: OPUS, schema: REVIEWED })
  if (!review) return stop('review-failed', 'the reviewer returned nothing')
  record.review = { verdict: review.verdict, high: review.findings.filter((f) => f.severity === 'high').length, medium: review.findings.filter((f) => f.severity === 'medium').length, low: review.findings.filter((f) => f.severity === 'low').length }
  const blocking = review.findings.filter((f) => f.severity !== 'low')
  if (blocking.length) {
    log(`${s.id} review: ${blocking.length} high or medium finding(s); one fix round`)
    const list = blocking.map((f) => `- [${f.severity}] ${f.file}${f.line ? `:${f.line}` : ''}: ${f.summary}${f.suggestedFix ? ` Fix: ${f.suggestedFix}` : ''}`).join('\n')
    const fixed = await safe(fixPrompt(s, list), { label: `fix:${s.id}:review`, phase: 'Review', model: OPUS, schema: FIXED })
    if (!fixed || fixed.status === 'blocked') return stop('review-fix-blocked', 'the review fixes are blocked')
    record.needsReed.push(...fixed.needsReed)
    const second = await verifyLoop(s, 'p', record)
    if (!second.ok) return stop('verify-failed', second.why)
    const recheck = await safe(`${reviewPrompt}
This is a second check after fixes. The earlier findings were:
${blocking.map((f) => `- [${f.severity}] ${f.file}: ${f.summary}`).join('\n')}
Confirm that each one is fixed, and report anything new.`, { label: `review:${s.id}:recheck`, phase: 'Review', model: OPUS, schema: REVIEWED })
    record.review.recheck = recheck ? recheck.verdict : 'no result'
    if (!recheck || recheck.verdict !== 'approve') {
      record.needsReed.push(`the second review did not approve: ${recheck ? recheck.findings.filter((f) => f.severity !== 'low').map((f) => f.summary).join('; ') : 'no result'}`)
    }
  }

  if (NO_PUBLISH.has(s.id)) { record.status = 'built'; return record }

  phase('Publish')
  const wait = s.contract ? ` Say in Post-Merge Operations that the pull request waits for the release of the Strategos contract package, that the pin of @lvlup-sw/strategos-contracts in package.json and the lockfile changes after that release, and that CI cannot pass before it.` : ''
  const published = await safe(`${rules(s)}

Publish slice ${s.id}. Change no tracked file.
1. Read HEAD of ${s.branch} in ${WT}; the tree must be clean.
2. Write the pull request body for ${s.base}..${s.branch} with the repository skill .claude/skills/write-pr/SKILL.md: the five headings of .github/PULL_REQUEST_TEMPLATE.md, Simple English, short, and no generator footer. Base it on the section "### ${s.section}" of ${PLAN}, the commits, and these verification rounds: ${JSON.stringify(record.verify)}. Say that the design and the evidence are in lvlup-sw/docs#30. Write no bare issue number.${wait} Save it to ${NOTES}/${s.id}-pr-body.md.
3. From ${WT} run: gh stack submit --auto --remote origin${s.draft ? '' : ' --open'}
   It pushes each branch of the stack and opens a pull request for the new branch${s.draft ? ' as a draft' : ''}. Run it one time. If it fails, report the exit code and the message, set status=failed, and do not try another way to push.
4. Run "gh stack view --json" and read the pull request number of ${s.branch}. Then run: gh pr edit <number> --repo lvlup-sw/remit --title "${s.title}" --body-file ${NOTES}/${s.id}-pr-body.md
5. In needsReed list what the maintainer must decide or approve at review: a change of the contract authority lock, a pin that changed, an open question, a review finding left open.`,
    { label: `publish:${s.id}`, phase: 'Publish', model: SONNET, schema: PUBLISHED })
  if (!published) return stop('publish-failed', 'the publisher returned nothing')
  record.pr = { status: published.status, number: published.pr, url: published.url, head: published.head }
  record.needsReed.push(...published.needsReed)
  if (published.status !== 'opened') return stop('publish-failed', String(published.summary).slice(0, 300))
  record.status = record.needsReed.length ? 'opened-with-notes' : 'opened'
  return record
}

const results = []
for (const s of SLICES) {
  if (!WANT.has(s.id)) continue
  const r = await runSlice(s)
  results.push(r)
  log(`${s.id}: ${r.status}${r.pr && r.pr.number ? ` (pull request ${r.pr.number})` : ''}`)
  if (!['opened', 'opened-with-notes', 'built'].includes(r.status)) {
    log(`the stack stops at ${s.id}: each later slice builds on it`)
    break
  }
}
return { slices: results, stoppedAt: results.length && !['opened', 'opened-with-notes', 'built'].includes(results[results.length - 1].status) ? results[results.length - 1].slice : null }
