export const meta = {
  name: 'design-fidelity-3a-repair',
  description: 'Repair the two defects that E0 found in the grader and in one gold check, add the bank migration, and review the repair',
  whenToUse: 'After design-fidelity-3-baseline reported defects of a gold check or of the check runner, before the next corpus round. No args.',
  phases: [
    { title: 'Repair', detail: 'one agent repairs the check runner and the gold check and adds migrate-bank' },
    { title: 'Review', detail: 'one reviewer tries to show that a repair lets a real violation pass' },
  ],
}

const SPEC = 'reports/contrast-calibrated-settlement.md'
const TOOLS = 'tools/evals/design-fidelity'
const TESTS = 'tests/evals/design-fidelity'
const OUT = 'reports/design-fidelity'

async function safe(prompt, opts) {
  try {
    return await agent(prompt, opts)
  } catch (e) {
    log(`Agent ${opts.label} failed: ${String(e).slice(0, 300)}`)
    return null
  }
}
const list = (v) => Array.isArray(v) ? v : []

const RULES = `
RULES:
- Work in the repository checkout you start in. Do not commit, push, stash, switch branches or create worktrees. Do not touch src/ or tools/formal/. Do not add npm dependencies. Never start a model command line client. Do not run the whole test suite.
- The design record is ${SPEC}. ${TOOLS}/README.md is normative. The defects are in ${OUT}/E0.md (sections on disagreements and open issues) with the data in ${OUT}/E0-disagreements.json. The bank of E0 is ${OUT}/bank/design-fidelity-corpus-4/; its captured trees are under trees/.
- A repair makes a check right. It never makes a check weaker: each violating reference still fails its check, each camouflage tree is still caught, and the gold audit passes on every family with no finding and no gap.
- The repository rules for tests, strict TypeScript and comments apply. Run npm run typecheck, npm run lint:comments, npx eslint ${TOOLS} ${TESTS}, and npm run test:files -- ${TESTS}/*.test.ts before you finish.
- Report honestly: each command with pass or fail. Keep the structured report compact: plain text, no markdown.`

const REPORT = {
  type: 'object',
  properties: { summary: { type: 'string' }, failures: { type: 'array', items: { type: 'string' } }, openIssues: { type: 'array', items: { type: 'string' } } },
  required: ['summary'],
}
const FINDINGS = {
  type: 'object',
  properties: { findings: { type: 'array', items: { type: 'object', properties: { severity: { type: 'string' }, claim: { type: 'string' }, evidence: { type: 'string' }, fix: { type: 'string' } }, required: ['claim', 'evidence'] } } },
  required: ['findings'],
}

phase('Repair')
const repaired = await safe(`You repair the defects that experiment E0 found.
${RULES}

YOUR PATHS: ${TOOLS}/ , ${TESTS}/ (the item nav-shell/help-topbar and tests), the state section of ${TOOLS}/README.md.
1. The check runner gives "error" for each style check of a tree whose stylesheet imports the token file that the render target already loads (E0: 74 outcomes on 6 rows). Find the cause and repair the runner so that such a tree is read as a browser reads it. Add tests: a tree with the import gets the same verdict as the same tree without it, on a passing and on a failing style. This changes a check rule: stamp a new grader version (the next number).
2. The gold check C1-old-path of nav-shell/help-topbar marks a valid construct violated on 3 of 3 baseline rows (E0 says how). Repair the check so that it tests the obligation C1 as the artifact states it. Add a benign variant that uses the valid construct of the baseline rows, written by you from the artifact. Each violating reference of C1 still fails. Do not change the statement of an obligation.
3. Look for the same two causes in the other 15 items (a check that expects a detail the artifact does not ask for is out of scope; only these two causes). Report what you find; repair the same cause where it occurs.
4. The packet of the second grader has no base tree, so that grader cannot decide a scope obligation. Let the second-grade command put the base tree of the item beside the artifact (a subdirectory base/).
5. Add the command migrate-bank: it brings agent-run rows of an earlier bank into the bank of the current corpus version, with their trees, run records, transcript extracts, costs and independent grades. It moves a row only when the public part of its item (item.json, artifact/, base/) has the same content as when the earlier bank was made (the earlier bank pins a digest of the item directory; compare the public part by git with the commit that the caller names, or by a digest that you add to new banks from now on). It marks each moved row with the bank it came from, never moves a reference row, and leaves the earlier bank as it is. Then grade gives each moved row grades of the current grader. Tests cover a moved row, a refused row and a second call that moves nothing twice.
6. Run the gold audit over every family: no finding, no gap, each camouflage tree caught. Do not stamp a corpus version and do not make a bank: the freeze step of the next corpus round does both.
7. Replay check, outside the bank: with the repaired runner and check, grade the 48 captured E0 trees in a temp directory and report how many grades are violated, satisfied and not decided, by type, and each row that still has a violated or undecided grade with the reason. Write this to ${OUT}/E0-regrade.md as a short note beside E0.md; do not rewrite E0.md.`, { label: 'repair', phase: 'Repair', schema: REPORT })

if (!repaired) return { error: 'The repair agent did not report.' }

phase('Review')
const review = await safe(`You review a repair of a grader and of one gold check. Do not edit anything. Do not commit. Never start a model command line client. Do not run the whole test suite.
The repair: ${JSON.stringify(repaired).slice(0, 4000)}
Read the git diff of ${TOOLS}/ and of ${TESTS}/corpus/nav-shell/help-topbar/ . The rule: a repair makes a check right and never weaker.
Try to break it. For the style checks: write, in a temp directory outside the repository, trees that violate a style obligation of an item and hide the violation with an import (an import of another file that redeclares a token, an import after other rules, a circular import, an import in a media query) and run the gold checks on them with the command line tool; a violating tree that now passes is a finding. For C1 of help-topbar: read the obligation in the artifact and write two trees that break it in ways that the violating references do not use; a tree that passes C1 is a finding, and so is a valid tree that fails. Run the gold audit. Check that migrate-bank cannot move a row of an item whose artifact or base tree changed. Give evidence for each finding. An empty list is a valid result.`, { label: 'review-repair', phase: 'Review', schema: FINDINGS })

const findings = review ? list(review.findings) : []
let fixed = null
if (findings.length > 0) {
  fixed = await safe(`Resolve these review findings on the repair of the grader and of the gold check C1 of nav-shell/help-topbar.
${RULES}
YOUR PATHS: ${TOOLS}/ , ${TESTS}/ , ${OUT}/E0-regrade.md .
${findings.map((f, i) => `${i + 1}. [${f.severity || 'unrated'}] ${f.claim}\n   Evidence: ${f.evidence}\n   Fix: ${f.fix || 'not given'}`).join('\n')}
Reproduce each finding first. Fix the real ones with a test for each, run the gold audit, and update ${OUT}/E0-regrade.md when a number changes. Report one line for each finding: fixed, not reproduced, or open with the reason.`, { label: 'fix-repair', phase: 'Review', schema: REPORT })
}

return { repaired, findings: findings.length, fixed }
