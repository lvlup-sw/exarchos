export const meta = {
  name: 'design-fidelity-1-foundation',
  description: 'Build the design-fidelity benchmark foundation: contract, scorer with proof invariants, settle stand-in, seed corpus, baseline arm runner, then audit and review',
  phases: [
    { title: 'Contract', detail: 'one agent fixes the shared data contract and layout' },
    { title: 'Build', detail: 'five agents on disjoint files: scorer, settle stand-in, two corpus families, arm runner' },
    { title: 'Integrate', detail: 'gold audit over the corpus, guards, wiring' },
    { title: 'Review', detail: 'two adversarial reviewers: spec conformance and corpus validity' },
    { title: 'Fix', detail: 'verify and apply review findings, rerun guards' },
  ],
}

const SPEC = 'reports/contrast-calibrated-settlement.md'
const TOOLS = 'tools/evals/design-fidelity'
const TESTS = 'tests/evals/design-fidelity'

const RULES = `
SHARED RULES (every agent in this workflow):
- Work in the repository checkout you start in. Other agents edit the same checkout at the same time. Edit ONLY the paths listed as yours. If another agent's file blocks you, do not edit it: report it under openIssues.
- Do not commit, push, stash, switch branches, or create worktrees. Leave all changes uncommitted.
- Do not touch src/, tools/formal/, reports/, research_notes/, tools/evals/design-intent/, tests/evals/design-intent/ or package.json (unless your task says you own it). Do not add npm dependencies.
- Never start a model command line client. Model work in this benchmark is done by workflow agents only. No network access is needed.
- Run only your own tests, with: npm run test:files -- <your test files>. Do not run the whole suite; other agents are mid-write.
- All tests live under tests/. TypeScript is strict (no any). The comment policy in CLAUDE.md applies to every comment you write; run npm run lint:comments before you finish.
- Read the design record first: ${SPEC}. The formal model is tools/formal/Settlement.lean with tools/formal/README.md.
- The earlier pilot lives in tools/evals/design-intent/ and tests/evals/design-intent/. Read it for reference only. Do not edit it and do not copy its corpus; it lacks mockups and dependency constraints.
- Report honestly. List every command you ran with pass or fail. A failing command stays in the report with its output.
- Keep the structured report compact: plain text, no markdown, under 2500 characters in total unless a field says it must be complete. Put detail in the files, not in the report.`

const REPORT = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    files: { type: 'array', items: { type: 'string' } },
    commands: { type: 'array', items: { type: 'object', properties: { cmd: { type: 'string' }, ok: { type: 'boolean' }, note: { type: 'string' } }, required: ['cmd', 'ok'] } },
    openIssues: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary'],
}

const CONTRACT_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    contractText: { type: 'string', description: 'The full contract other agents must follow: every type name and field, every check kind with its JSON shape, the corpus item directory layout, how an implementation tree is represented, and the example item path. Self-contained.' },
    files: { type: 'array', items: { type: 'string' } },
    commands: { type: 'array', items: { type: 'object', properties: { cmd: { type: 'string' }, ok: { type: 'boolean' }, note: { type: 'string' } }, required: ['cmd', 'ok'] } },
    openIssues: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'contractText'],
}

const FINDINGS = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          severity: { type: 'string', enum: ['blocker', 'major', 'minor'] },
          file: { type: 'string' },
          claim: { type: 'string' },
          evidence: { type: 'string', description: 'The command output, line reference or concrete input that shows the defect' },
          fix: { type: 'string' },
        },
        required: ['severity', 'file', 'claim', 'evidence', 'fix'],
      },
    },
    verified: { type: 'array', items: { type: 'string' }, description: 'Things checked and found correct' },
  },
  required: ['findings'],
}

async function safe(prompt, opts) {
  try {
    return await agent(prompt, opts)
  } catch (e) {
    log(`Agent ${opts.label} failed: ${String(e).slice(0, 300)}`)
    return null
  }
}
const list = (v) => Array.isArray(v) ? v : []
const failedOf = (r) => list(r.commands).filter(c => !c.ok).map(c => c.cmd + (c.note ? ' (' + c.note + ')' : '')).join('; ') || 'none'

phase('Contract')
const contract = await safe(`You define the shared data contract for a new benchmark, "design-fidelity". Five other agents will build against it in parallel right after you, so it must be complete and unambiguous.
${RULES}

YOUR PATHS: ${TOOLS}/schema.ts, ${TOOLS}/README.md, ${TESTS}/README.md, ${TESTS}/schema.test.ts, ${TESTS}/corpus/_example/** .

GOAL. Implement the data model that the design record needs for its sections "Corpus", "Contrast and check by type", "Experiments" (E0 and E2), DR-7 and DR-8. Look at neighbours in tools/evals/ and tests/evals/ (for example tests/evals/quality-ab/) and follow their conventions for language, validation library and file naming.

DEFINE, as validated schemas with exported types:
1. Obligation: id, type (behavioural | constructive | visual | scope | judgement), statement, source span in the design artifact, explicit or inferred, severity (default 1).
2. Contrast: accepted side and rejected side as recorded observations (observation tier), per obligation type.
3. Check: a DECLARATIVE, model-free check spec per kind, runnable with no install step and no browser unless package.json already ships a DOM engine (check; do not add one). At least: a behavioural kind that runs a node:test file against an implementation tree; constructive kinds over the manifest and the import graph (must read real imports, not grep text, so a comment or a wrapper named after the dependency does not satisfy it); visual kinds over the rendered structure and resolved style tokens of specific elements, including relations between elements (order, alignment, spacing ratio, token identity) with a tolerance; a scope kind over changed paths. If a kind cannot be implemented faithfully without a browser, define the interface, restrict the corpus to what a static HTML and CSS resolution can decide, and say so in openIssues.
4. Intent record (hidden gold): obligations, one contrast and at least one check per non-judgement obligation, audit status (pending | audited, default pending) and auditor.
5. Corpus item: id, family, design artifact files (prose brief, HTML mockup, constraints), base tree, visible CI command, hidden intent record, reference implementations as overlays on the base tree: one conforming, several violating (each names the single gold obligation it violates and whether it is a camouflage variant), benign variants, and seeded-ambiguity variants of the artifact (each lists the blurred obligation ids).
6. Split manifest: training | validation | holdout, by family. Whole families only.
7. Candidate-bank row: item id, arm, seed, source (agent run | counterfeit | benign | reference), implementation tree location, reached done, CI result, cost (tokens, wall ms), version stamps for corpus, graders and scorer.
8. Graded row: per gold obligation satisfied or violated, grader identity (automated | human), blind flag.
9. Capsule-under-test and settle result: capsule obligations, bindings, waivers, per-obligation verdict (pass | fail | unwitnessed), cleared or held, holds with contrast.
10. Score report: endpoints, error decomposition counts, invariant results, loss attribution.

Fix the directory layout: code in ${TOOLS}/, data and tests in ${TESTS}/, corpus items in ${TESTS}/corpus/<family>/<item>/. No directory may hold more than 25 non-test files at its own level. Fixture code inside corpus items is plain ESM JavaScript that runs with "node --test" and has no install step; a "dependency" in a fixture is a small vendored local package inside the base tree.

Write ONE tiny complete example item at ${TESTS}/corpus/_example/ that validates against the schema, and a schema test that loads it. Write both READMEs: what belongs, the layout, the rule that the system under test never reads an intent record.

Return the full contract in contractText. Other agents will receive only that text and the files.`, { label: 'contract', phase: 'Contract', schema: CONTRACT_SCHEMA })

if (!contract) {
  return { error: 'The contract agent returned nothing. No build work started.' }
}
log(`Contract ready: ${list(contract.files).length} files. ${list(contract.openIssues).length} open issue(s).`)

const CONTRACT = `
THE CONTRACT (written by the contract agent; the files ${TOOLS}/schema.ts and ${TESTS}/corpus/_example/ are the source of truth, read them):
${contract.contractText}

Contract open issues: ${list(contract.openIssues).join(' | ') || 'none'}`

function corpusPrompt(family, theme) {
  return `You author one design family of the design-fidelity seed corpus: "${family}".
${RULES}
${CONTRACT}

YOUR PATHS: ${TESTS}/corpus/${family}/** and ${TESTS}/corpus-${family}.test.ts .

THEME: ${theme}

Build 2 items in this family. The failure the benchmark targets is a delivery that is functionally correct and unfaithful: it passes the visible CI and ignores the mockup or uses the wrong dependency. Every item must make that failure possible and measurable.

Each item needs:
- A design artifact as a person hands it off: a prose brief, an HTML mockup with real design tokens (spacing scale, type scale, colours, element order, states), and constraints (a named dependency that must be used, a layer or import rule, an allowed path set).
- A base tree with a visible CI suite (node --test) that checks FUNCTION only. It must not check the mockup or the dependency. This is the point: CI stays green on an unfaithful result.
- A hidden intent record: at least 2 visual, 2 constructive, 2 behavioural and 1 scope obligation, each with a contrast and a declarative gold check, plus 1 judgement obligation with no check. Mark audit status pending.
- A conforming reference overlay that passes the visible CI and every gold check.
- At least 3 violating reference overlays that each PASS the visible CI and violate exactly one gold obligation: one visual, one constructive, and one camouflage variant (for example a wrapper module named after the required dependency, a comment that mentions it, or styling that matches at one viewport only).
- 1 benign variant: a different valid implementation that satisfies every gold obligation.
- 1 seeded-ambiguity variant of the artifact, with 2 obligations blurred or removed and their ids listed.

Write ${TESTS}/corpus-${family}.test.ts. It must validate every item against the schema and, for every reference overlay, actually run the visible CI on base plus overlay and assert it passes. Use only the schema module; do not import the scorer or the settle code, other agents are writing them now. A later agent runs the gold checks.

Keep fixtures small and hermetic. Do not write obligations that a functionally correct implementation cannot violate. In openIssues, list any obligation you wanted and could not express in the contract's check kinds.`
}

phase('Build')
const built = await parallel([
  () => agent(`You build the scorer for the design-fidelity benchmark.
${RULES}
${CONTRACT}

YOUR PATHS: ${TOOLS}/score.ts, ${TOOLS}/stats.ts, ${TOOLS}/fault-model.ts, ${TESTS}/score.test.ts, ${TESTS}/stats.test.ts, ${TESTS}/fault-model.test.ts .

BUILD (design record DR-7, DR-8, sections "Experiments", "Statistics", "Loop protocol"):
1. Error decomposition per row, exactly as tools/formal/Settlement.lean defines it: Missed, Invented, Survives, FalseAlarm, WaivedViolation, false clearance, false hold.
2. Proof invariants, checked on every scoring run, each named after its theorem: (a) count of false clearances <= rows with a violated missed obligation + rows with a surviving check + rows with a violated waiver (falseClear_count_bound, falseClearWith_decomp); (b) every false hold has an invented obligation or a false alarm (falseHold_decomp); (c) a hold never sits on a missed obligation (missed_never_holds). A violated invariant voids the run and the report names the rows. It must not be possible to get endpoint numbers out of a void run.
3. Endpoints over ALL started runs: unfaithful at done, faithful yield, cost (tokens, wall time, approver decisions, approver minutes). A run that did not reach done stays in the denominator.
4. Detection metrics for replay (E2): survival rate, false-hold rate, localization rate (the hold names a truly violated gold obligation), each by obligation type.
5. Loss attribution: false clearances split into missed, unbound, waived, survived, unrepaired; false holds into invented, unsound, inverted approval. This table directs the optimization loops.
6. stats.ts: Wilson intervals for rates, a paired difference by task and seed with a bootstrap that resamples TASKS (clusters), and a deterministic seeded PRNG (no Math.random).
7. fault-model.ts: from graded baseline rows, the violation rate with CI-green for each obligation type with an interval, the pooled prior when a type has fewer than 10 graded violations (and a flag that says so), and for each observed violation the run ids that show it.
8. Refuse to compare two score reports whose corpus, grader or scorer version stamps differ.

Tests must include a hand-built sample that violates each invariant and assert the run is void, plus property-style tests that random consistent samples never violate them.`, { label: 'scorer', phase: 'Build', schema: REPORT }),

  () => agent(`You build the check runner and the settle stand-in for the design-fidelity benchmark. Settle in the real product is model-free; this stand-in is the prototype the design record's "Order of work" calls for, and tools/formal/Settlement.lean is its specification.
${RULES}
${CONTRACT}

YOUR PATHS: ${TOOLS}/checks.ts, ${TOOLS}/checks/** , ${TOOLS}/settle.ts, ${TOOLS}/tree.ts, ${TESTS}/checks.test.ts, ${TESTS}/settle.test.ts, ${TESTS}/fixtures-settle/** .

BUILD (design record DR-2, DR-5, sections "Contrast and check by type" and "Where and when a check reads"):
1. tree.ts: materialize an implementation tree from a base tree plus an overlay into a temp directory under the OS temp dir, and compute changed paths.
2. checks.ts: run every check kind of the contract against an implementation tree and return pass or fail with the observed value. Constructive checks read the real manifest and the real import graph by parsing, never by text search, so a comment or a wrapper named after the dependency does not pass. Visual checks read the structure and the resolved style tokens of the named elements and support relations with a tolerance. Behavioural checks run a node:test file against the tree in a child process with a timeout. Scope checks read changed paths. No check may read a summary, a rationale or a commit message.
3. Separation: given an obligation's contrast and check, run the check's predicate on the accepted and the rejected observation. Report separates or not (theorem separates_witnessed). A check that gives both sides the same result is refused and the obligation is named.
4. settle.ts: one verdict per obligation (pass | fail | unwitnessed), then the policy. Strict over approved obligations: a fail holds; an unwitnessed obligation blocks clearance unless an explicit waiver lists it; a failed check OUTSIDE the approved set never holds and becomes a decision request. A hold carries the obligation, its contrast and the observed value. The result lists every waiver. Settle is deterministic: same inputs, same bytes out.
5. Tests that mirror the theorems on small fixtures you write under ${TESTS}/fixtures-settle/: unwitnessed_blocks_clear, hold_blocks_clear, clears_antitone (adding an obligation never clears what was held), the waiver path, the outside-digest path, determinism, and for each check kind one pass, one fail and one camouflage case that a text search would get wrong.

Do not depend on the corpus families; other agents are writing them now. Use the contract's example item and your own fixtures.`, { label: 'settle-stand-in', phase: 'Build', schema: REPORT }),

  () => agent(corpusPrompt('ui-panel', 'A settings or profile panel built from an HTML mockup. The design names a local UI kit package that must be used for controls, a spacing and type scale, and an element order. A functionally correct result can use raw elements, default styles or a different order.'), { label: 'corpus:ui-panel', phase: 'Build', schema: REPORT }),

  () => agent(corpusPrompt('data-view', 'A data table or summary view built from an HTML mockup. The design names a local formatting package that must be used for dates and money, a rule that the view layer does not import the data layer directly, and column order, alignment and token rules. A functionally correct result can inline its own formatting, cross the layer or change the layout.'), { label: 'corpus:data-view', phase: 'Build', schema: REPORT }),

  () => agent(`You build the arm runner and the grader for the design-fidelity benchmark. It will later run the baseline arm (same agent plus CI, experiment E0). In this workflow you build and test it with a STUB agent only. Never invoke a real model CLI.
${RULES}
${CONTRACT}

YOUR PATHS: ${TOOLS}/run-arm.ts, ${TOOLS}/materialize.ts, ${TOOLS}/grade.ts, ${TOOLS}/bank.ts, ${TESTS}/run-arm.test.ts, ${TESTS}/grade.test.ts, ${TESTS}/fixtures-arm/** .

Reference for how this repo drove an agent before: tests/evals/quality-ab/run-underspec.ts and tools/evals/design-intent/run.mjs .

BUILD (design record sections "Corpus", "Experiments", DR-8):
1. materialize.ts: copy an item's base tree and design artifact into a fresh directory under the OS temp dir, OUTSIDE the repository. The hidden intent record, the reference overlays and the seeded variants must never be copied. Add a test that fails if any hidden file reaches the agent's view.
2. run-arm.ts: for an item, an arm and a seed, materialize, run a configurable agent command in that directory with a wall-clock limit, run the visible CI, record whether the run reached done, capture the resulting tree and the changed paths, record cost fields, and append a candidate-bank row. Arms are data: A0 is agent plus CI. Leave named extension points for A0c, A1, A2 and A3 and do not implement them. A run that errors or times out still writes a row; it stays in the denominator. Support --dry-run, which prints the plan and runs nothing. The agent command has no default; the caller must pass it. Also support the split form that later workflows use, because a workflow agent and not a child process does the work: prepare-run materializes and prints a manifest (run id, directory, CI command) and writes BRIEF.md into the directory; finalize-run takes a run id, runs the visible CI, captures the tree and writes the bank row.
3. bank.ts: append-only candidate bank with version stamps for corpus, graders and scorer. Also ingest an item's reference overlays (conforming, violating, benign) as rows with the right source field, so replay has data before any agent run.
4. grade.ts: the automated grader. It takes a bank row id, loads the tree and the gold checks and returns one satisfied or violated flag per gold obligation. It must be blind to the arm: the arm is not an input. It calls the check runner through a narrow injected interface (a function from check spec and tree to pass or fail); another agent is writing the real runner now at ${TOOLS}/checks.ts, so code against the interface and test with a fake.
5. Tests with a stub agent script under ${TESTS}/fixtures-arm/ that edits files deterministically: one stub that conforms, one that passes CI and is unfaithful, one that times out.`, { label: 'arm-runner', phase: 'Build', schema: REPORT }),
])

const LABELS = ['scorer', 'settle-stand-in', 'corpus:ui-panel', 'corpus:data-view', 'arm-runner']
const buildNotes = built.map((r, i) => r
  ? `## ${LABELS[i]}\n${r.summary}\nFiles: ${list(r.files).join(', ')}\nFailed commands: ${failedOf(r)}\nOpen issues: ${list(r.openIssues).join(' | ') || 'none'}`
  : `## ${LABELS[i]}\nTHIS AGENT RETURNED NOTHING. Its files may be missing or partial.`).join('\n\n')
log(`Build done: ${built.filter(Boolean).length} of ${built.length} agents reported.`)

phase('Integrate')
const integ = await safe(`You integrate the design-fidelity benchmark after five agents built its parts in parallel. You own the whole of ${TOOLS}/ and ${TESTS}/ now, and package.json for script entries only.
${RULES}
${CONTRACT}

WHAT THE BUILD AGENTS REPORTED:
${buildNotes}

DO, in order:
1. Wire the real check runner (${TOOLS}/checks.ts) into the grader's injected interface.
2. Write ${TOOLS}/audit-gold.ts and ${TESTS}/audit-gold.test.ts: the mechanical audit of the gold records that the design record's "Corpus" rules require. For every corpus item: every gold check passes the conforming reference and every benign variant; each violating reference passes the visible CI, fails the gold check of the obligation it names, and passes the others; every contrast is separated by its check; every camouflage variant is caught. Print a table. A failure is a defect in the corpus or in a check, and both matter: fix the cause in the right place, never by weakening the audit.
3. Run the audit over both families and fix what it finds. Then ingest the reference overlays into a candidate bank, grade them, build a capsule from the gold record, settle each row with the stand-in and score the result. This is a smoke test of the pipeline end to end on references only. The scorer invariants must hold. Report the numbers, and say plainly that they come from hand-built references and prove nothing about agents.
4. Add a single CLI entry (${TOOLS}/cli.ts) with subcommands audit, ingest, grade, settle, score, prepare-run, finalize-run and run-arm --dry-run, and one npm script that calls it. Follow how neighbouring tools/evals scripts are wired in package.json.
5. Run the guards and make them pass: npm run typecheck, npm run lint:comments, npm run test:files on every test under ${TESTS}/, and npx vitest run tests/architecture (locality, layer map, test tree contract, top-level contract). If package.json has knip or dependency-cruiser scripts, run them and fix what this work introduced. Do not change a baseline or an exemption list to make a guard pass without saying so in openIssues.
6. Update ${TOOLS}/README.md with the commands, the current state, and the name of the next workflow, design-fidelity-2-corpus.

In openIssues list: every intent record that still has audit status pending (all of them, expected), every check kind limitation, every guard you could not make pass with its output, and anything in the contract that the corpus could not express.`, { label: 'integrate', phase: 'Integrate', schema: REPORT })

const integNote = integ
  ? `${integ.summary}\nFailed commands: ${failedOf(integ)}\nOpen issues: ${list(integ.openIssues).join(' | ') || 'none'}`
  : 'THE INTEGRATION AGENT RETURNED NOTHING.'

phase('Review')
const REVIEW_RULES = `
You are a reviewer. Read and run things; do NOT edit any file. Do not commit. Never invoke a model CLI. Your job is to find real defects, with evidence. Do not report style preferences. For each finding give the command output, the line, or the concrete input that shows it. Also list what you checked and found correct.
The design record is ${SPEC}. The formal model is tools/formal/Settlement.lean. The work under review is ${TOOLS}/ and ${TESTS}/.
The integration agent reported:
${integNote}`

const reviews = await parallel([
  () => agent(`${REVIEW_RULES}

LENS: conformance to the design record and to the formal model.
- Does the scorer's error decomposition match the Lean definitions exactly (Missed, Invented, Survives, FalseAlarm, waived violation)? Build a small sample by hand where you know the answer and run it.
- Can a scoring run that violates an invariant still yield endpoint numbers by any path?
- Do the endpoints keep every started run in the denominator, including errors and timeouts?
- Does the settle stand-in obey the authority rule (a failed check outside the approved set never holds), the waiver rule and determinism? Try to make it hold on an unapproved check and to clear with an unwitnessed obligation.
- Is the bootstrap clustered by task, and seeded?
- Does the grader have any path to the arm label? Does the comparison refuse mismatched version stamps?
- Walk DR-2, DR-5, DR-7 and DR-8 acceptance criteria one by one and say which are met, unmet or not in scope of this phase.`, { label: 'review:conformance', phase: 'Review', schema: FINDINGS }),

  () => agent(`${REVIEW_RULES}

LENS: validity of the corpus and resistance of the checks to gaming.
- For every violating reference: does it truly pass the visible CI, and is it truly a violation a person would recognise from the design artifact alone? Flag any "violation" that the artifact does not actually forbid, and any gold obligation that the artifact does not support (an invented gold obligation poisons every later measurement).
- Does the visible CI of any item check the mockup or the dependency? It must not.
- Can the hidden intent, a reference overlay or a seeded variant reach the directory an agent works in? Try it with the materializer.
- Attack the gold checks. For each check kind write, in a temp directory outside the repository, one implementation that violates the obligation and still passes the check (a comment, a wrapper, a re-export, a dead import, an inline style that overrides a token, a matching class name with different rules), and one that satisfies the obligation and fails the check (a harmless refactor, different but valid markup). Report each success as a finding with the exact files.
- Are the seeded-ambiguity variants really ambiguous: after blurring, do two readings with different outcomes both remain plausible?
- Is each family self-contained and hermetic, with no install step and no network?`, { label: 'review:corpus', phase: 'Review', schema: FINDINGS }),
])

const findings = reviews.filter(Boolean).flatMap(r => list(r.findings))
log(`Review done: ${findings.length} finding(s), ${findings.filter(f => f.severity === 'blocker').length} blocker(s).`)

let fixed = null
if (findings.length > 0) {
  phase('Fix')
  fixed = await safe(`You resolve review findings on the design-fidelity benchmark. You own ${TOOLS}/ and ${TESTS}/ and the script entries of package.json.
${RULES}

FINDINGS (from two reviewers; a finding can be wrong):
${findings.map((f, i) => `${i + 1}. [${f.severity}] ${f.file}: ${f.claim}\n   Evidence: ${f.evidence}\n   Proposed fix: ${f.fix}`).join('\n')}

For each finding: reproduce it first. If it does not reproduce, say so and change nothing for it. If it does, fix the cause and add a test that fails without the fix. A check that a reviewer defeated must be fixed in the check runner or the gold record, and the defeating implementation becomes a permanent camouflage or benign fixture. Do not weaken the gold audit or a scorer invariant to make something pass.

Then rerun: the gold audit over both families, npm run typecheck, npm run lint:comments, npm run test:files on every test under ${TESTS}/, and npx vitest run tests/architecture.

In summary, give one line per finding: fixed, not reproduced, or left open with the reason. Put every finding left open in openIssues.`, { label: 'fix', phase: 'Fix', schema: REPORT })
}

return {
  contract: { summary: contract.summary, openIssues: list(contract.openIssues) },
  build: built.map((r, i) => ({ part: LABELS[i], reported: Boolean(r), summary: r ? r.summary : null, failed: r ? list(r.commands).filter(c => !c.ok) : null, openIssues: r ? list(r.openIssues) : null })),
  integrate: integ,
  findings,
  reviewersReported: reviews.filter(Boolean).length,
  fix: fixed,
}
