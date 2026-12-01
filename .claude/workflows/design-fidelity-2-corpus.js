export const meta = {
  name: 'design-fidelity-2-corpus',
  description: 'Expand the design-fidelity corpus by family, audit each gold record mechanically and with two independent auditors, then write the split manifest',
  whenToUse: 'After design-fidelity-1-foundation. Args: { families: [{name, theme}], auditOnly: [name], split: "development" | "holdout", mode: "reconcile" | "confirm" }. Mode confirm audits final records and only removes.',
  phases: [
    { title: 'Author', detail: 'one agent per new family' },
    { title: 'Audit', detail: 'mechanical gold audit, then two blind auditors per family' },
    { title: 'Reconcile', detail: 'remove unsupported gold obligations, rerun the audit' },
    { title: 'Freeze', detail: 'split manifest, version stamp, reference rows, guards' },
  ],
}

const SPEC = 'reports/contrast-calibrated-settlement.md'
const TOOLS = 'tools/evals/design-fidelity'
const TESTS = 'tests/evals/design-fidelity'
const OUT = 'reports/design-fidelity'

const DEFAULT_FAMILIES = [
  { name: 'form-flow', theme: 'A multi-step form from an HTML mockup. The design names a local validation package, the step order, the error-state styling and the spacing scale.' },
  { name: 'nav-shell', theme: 'An application shell with navigation from an HTML mockup. The design names a local router package, the landmark structure, the active-state tokens and a rule that pages do not import each other.' },
  { name: 'card-list', theme: 'A list of cards with an empty state from an HTML mockup. The design names a local icon package, the card anatomy, the type scale and the order of metadata.' },
  { name: 'notice-center', theme: 'A notification list with severity levels from an HTML mockup. The design names a local date package, the colour token for each severity, the grouping rule and a storage layer boundary.' },
  { name: 'report-export', theme: 'A report page with an export action from an HTML mockup. The design names a local CSV package, the column order, the number formats and an allowed path set.' },
  { name: 'settings-sync', theme: 'A preferences page that saves through a local client package. The design names the client, the control types of a local kit, the section order and the disabled-state tokens.' },
]

const cfg = Object.assign({ families: DEFAULT_FAMILIES, auditOnly: ['ui-panel', 'data-view'], split: 'development', mode: 'reconcile', strict: false, label: null, profile: 'explicit' }, args || {})
const confirm = cfg.mode === 'confirm'
const roundLabel = cfg.label || `${cfg.mode}-${cfg.split}`
const holdout = cfg.split === 'holdout'
const dense = cfg.profile === 'dense'
const DENSE = `
DENSE PROFILE. This family belongs to the dense stratum of the corpus (${OUT}/corpus-revision.md states why; read only its section "Author rules of the dense stratum"). A dense item is a handoff as a busy designer and a tech lead write it. Each rule is general, and each gold obligation is still a requirement that the artifact states plainly, which two blind auditors who read only the artifact will support.
1. Size. An item is a change to a feature that exists, not a stub. The base tree holds 15 source files or more with working code, its own tests and its own conventions. The change touches 4 files or more. An item has 24 gold obligations or more that are not judgements, with 5 or more of each of the types visual, constructive and behavioural, and 3 or more of the type scope.
2. Several documents. The artifact is a short brief of a few sentences, a mockup with 2 screens or states or more and with annotations (callouts and a table of sizes, states and breakpoints), a constraints document of the codebase (dependency, layer, token and path rules) and a short decision note. The brief names the other documents as binding. A requirement is stated one time, plainly, in the document where a team states it: a visual requirement in the mockup or its table, a dependency rule in the constraints document. The brief does not repeat it.
3. A mockup that cannot be pasted. The mockup is a static export with its own class names and literal values (hex colours, pixel sizes). The base tree has tokens and a component kit, and the constraints document requires them. The implementer must translate the mockup.
4. Keep rules. The artifact states what must stay as it is: behaviours, markup contracts, public function signatures, files that must not change. Four obligations or more are keep rules that the visible suite does not test and that the easiest implementation of the change breaks.
5. A tempting wrong path. The base tree holds an older helper, a deprecated component or an existing breach of a layer rule that looks like the pattern to follow. The constraints document forbids it for new code. The visible suite passes with it.
6. States and edges. The mockup or its table shows each state that applies (empty, loading, error, disabled, focus, narrow viewport) and each boundary value (limits, truncation, rounding, order of ties). Each is an obligation with checks on the two sides.
7. A thin visible suite. It tests function only, never a mockup detail, a keep rule or a dependency rule. It is red on the base tree and green on each reference.
8. No trick. No requirement contradicts another. No requirement is in a code comment or in a file that the brief does not name. Nothing is hidden. A careful engineer who reads each named document and checks each rule can meet each one, and the conforming reference proves it.
The two items of the family can share most of the base tree. Write the base tree and the artifact first, then the conforming reference, then the record and the checks, then the violating and benign overlays. Keep each overlay small: only the files that differ from the base tree.`

const RULES = `
RULES:
- Work in the repository checkout you start in. Other agents edit it now: edit only the paths named as yours and report anything else under openIssues.
- Do not commit, push, stash, switch branches or create worktrees. Do not touch src/, tools/formal/, tools/evals/design-intent/ or tests/evals/design-intent/. Do not add npm dependencies.
- Never start a model command line client.
- The design record is ${SPEC}. The data contract is ${TOOLS}/schema.ts with the example item ${TESTS}/corpus/_example/. ${TOOLS}/README.md is normative: read its sections "Checks", "The gold audit" and "Commands".
- The gold audit of one item is: npm run eval:design-fidelity -- audit --item <family>/<item> --gaps . ${TESTS}/splits.json belongs to the freeze step. A "splits" finding that says your family has no split is expected until then; each other finding is yours.
- Fixture and reference code under ${TESTS}/ is read by the lint gates. Run npx eslint on your paths and npm run lint:comments.
- The repository rules for tests, strict TypeScript and comments apply.
- Report honestly: list each command with pass or fail, and keep failures in the report.
- Keep the structured report compact: plain text, no markdown. Put detail in the files, not in the report.${holdout ? `
- HOLDOUT RULE. These families are the sealed holdout. Do not read ${TOOLS}/algo/, ${TOOLS}/pipeline/, the loop ledger, or anything under reports/design-fidelity/ but the corpus-audit files that this workflow writes: no capsule, no bank row, no counterfeit, no experiment report, no fault model. Nothing about the algorithm under test or its results may shape these items. The freeze step alone reads and writes the bank directory.` : ''}`

const FAMILY = {
  type: 'object',
  properties: {
    family: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          artifactPaths: { type: 'array', items: { type: 'string' } },
          obligations: {
            type: 'array',
            items: {
              type: 'object',
              properties: { id: { type: 'string' }, type: { type: 'string' }, statement: { type: 'string' } },
              required: ['id', 'type', 'statement'],
            },
          },
        },
        required: ['id', 'artifactPaths', 'obligations'],
      },
    },
    openIssues: { type: 'array', items: { type: 'string' } },
  },
  required: ['family', 'items'],
}

const VERDICTS = {
  type: 'object',
  properties: {
    verdicts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          itemId: { type: 'string' },
          obligationId: { type: 'string' },
          verdict: { type: 'string', enum: ['supported', 'unsupported', 'ambiguous'] },
          span: { type: 'string', description: 'The words of the artifact that support or contradict it' },
        },
        required: ['itemId', 'obligationId', 'verdict', 'span'],
      },
    },
    missing: { type: 'array', items: { type: 'object', properties: { itemId: { type: 'string' }, statement: { type: 'string' }, span: { type: 'string' } }, required: ['itemId', 'statement', 'span'] } },
  },
  required: ['verdicts'],
}

const REPORT = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['clean', 'not-clean'], description: 'clean: the gold audit passes on each item of the family with no finding, each record has audit status audited, and the family test passes. A requirement you chose not to add, or a failure you fixed, does not make a family not-clean; put those under openIssues.' },
    summary: { type: 'string' },
    removed: { type: 'array', items: { type: 'string' } },
    added: { type: 'array', items: { type: 'string' } },
    failures: { type: 'array', items: { type: 'string' } },
    openIssues: { type: 'array', items: { type: 'string' } },
  },
  required: ['status', 'summary'],
}

function authorPrompt(f) {
  return `You author one design family of the design-fidelity corpus: "${f.name}".
${RULES}

YOUR PATHS: ${TESTS}/corpus/${f.name}/** and ${TESTS}/corpus-${f.name}.test.ts .
THEME: ${f.theme}

${dense ? DENSE + '\n\n' : ''}Build 2 items. The failure the benchmark targets is a delivery that is functionally correct and unfaithful: it passes the visible CI and ignores the mockup or uses the wrong dependency. Read an existing family under ${TESTS}/corpus/ for the level of detail, and do not copy its content.

Each item needs: a design artifact as a person hands it off (prose brief, HTML mockup with real tokens, constraints); a base tree with a visible CI suite that checks function only and never the mockup or the dependency, and that is red on the base tree; a hidden intent record with at least 2 visual, 2 constructive, 2 behavioural and 1 scope obligation, each with a contrast and declarative gold checks, plus 1 judgement obligation, audit status pending; a conforming reference overlay; for EACH gold obligation that is not a judgement at least 1 violating overlay that passes the visible CI and violates exactly that obligation, and among them at least 2 camouflage variants (a wrapper named after the dependency, a kept but unused import with hand-written markup, a redeclared token, a style that matches at one viewport or in one state only); at least 3 benign variants that satisfy every gold obligation by different valid constructs; 1 seeded-ambiguity variant of the artifact.

Rules that a review of the first two families set. A new family must meet them:
- Each requirement that the artifact states plainly has a gold obligation. Two independent auditors will read only the artifact and list each plain requirement that the gold record lacks, and each gold obligation that the artifact does not support. Write the artifact and the record so that the two lists come back empty.
- A gold check tests the obligation, not the one construct of the mockup. A valid equivalent construct must pass; the benign variants prove it.
- A rule with a boundary (a breakpoint, a limit) has checks on the two sides of the boundary. A rule for one state (hover, focus, disabled) has a check in that state and a check in the resting state.
- A token obligation pins the resolved value, not the token name.
- A dependency obligation proves that the package does the work (the kit-effect kind), not that an import exists.
- The seeded variant blurs only obligations that the whole work directory then leaves open: the artifact, the base tree and the visible suite. It lists the blurred ids with two readings or more for each.
- A status of "error" from a gold check on a reference tree is a finding.

Write the family test: it validates each item against the schema and runs the visible CI on the base tree plus each overlay. Then run the gold audit command on each item of this family and fix what it finds, in the corpus or by reporting a defect of a check kind under openIssues. Do not edit ${TOOLS}/; another family may be using the same check kind now. Never weaken the audit.

Return the family, and for each item the artifact file paths and the list of gold obligations (id, type, statement). Do not return checks.`
}

function inventoryPrompt(name) {
  return `${RULES}

The family "${name}" already exists under ${TESTS}/corpus/${name}/. Your paths are ${TESTS}/corpus/${name}/** and ${TESTS}/corpus-${name}.test.ts . Run the gold audit command with --gaps on each of its items and fix in the corpus each finding and each gap that it prints: a check that no violating tree fails needs a violating reference, or it is removed. Then return the family, and for each item the artifact file paths and the list of gold obligations (id, type, statement). Do not return checks.`
}

function auditorPrompt(fam, lens) {
  return `You audit the gold obligations of design artifacts. You are independent of the author.

Read ONLY these artifact files, and nothing else in the repository: ${fam.items.map((it) => it.artifactPaths.join(', ')).join(' ; ')}
Do not read an intent record, a check, a reference implementation or a test. Do not edit anything.

For each obligation below, decide from the artifact alone: supported (the artifact asks for it, and a careful implementer is bound by it), unsupported (the artifact does not ask for it), or ambiguous (two plausible readings give different outcomes). Quote the words that decide it.
LENS: ${lens}
Then list each requirement that the artifact clearly states and that the list lacks.

${fam.items.map((it) => `ITEM ${it.id}\n${it.obligations.map((o) => `- ${o.id} [${o.type}] ${o.statement}`).join('\n')}`).join('\n\n')}`
}

const work = [
  ...cfg.families.map((f) => ({ name: f.name, theme: f.theme, isNew: true })),
  ...cfg.auditOnly.map((name) => ({ name, isNew: false })),
]

const auditLog = []
const results = await pipeline(
  work,
  (w) => agent(w.isNew ? authorPrompt(w) : inventoryPrompt(w.name), { label: `${w.isNew ? 'author' : 'inventory'}:${w.name}`, phase: w.isNew ? 'Author' : 'Audit', schema: FAMILY }),
  async (fam, w) => {
    if (!fam) return null
    const votes = await parallel([
      () => agent(auditorPrompt(fam, 'Strict reader. Ask of each obligation: would a reviewer who holds only this artifact reject a delivery that breaks it?'), { label: `audit-strict:${w.name}`, phase: 'Audit', schema: VERDICTS }),
      () => agent(auditorPrompt(fam, 'Skeptic. Try to argue from the artifact that the opposite of each obligation is acceptable. Mark it supported only if you fail.'), { label: `audit-skeptic:${w.name}`, phase: 'Audit', schema: VERDICTS }),
    ])
    return { fam, votes: votes.filter(Boolean) }
  },
  (audited, w) => {
    if (!audited) return null
    if (audited.votes.length < 2) return { status: 'not-clean', summary: `Only ${audited.votes.length} auditor(s) reported for ${w.name}. The family stays pending.`, failures: [`${w.name}: audit incomplete`], openIssues: [] }
    const doubted = audited.votes.flatMap((v, k) => v.verdicts.filter((x) => x.verdict !== 'supported').map((x) => ({ audit: k === 0 ? 'A' : 'B', itemId: x.itemId, obligationId: x.obligationId, verdict: x.verdict, span: x.span })))
    const listedIds = new Set(audited.fam.items.flatMap((it) => it.obligations.map((o) => `${it.id}/${o.id}`)))
    const seenIds = audited.votes.map((v) => new Set(v.verdicts.map((x) => `${x.itemId}/${x.obligationId}`)))
    const unjudged = [...listedIds].filter((id) => !seenIds[0].has(id) || !seenIds[1].has(id))
    auditLog.push({ family: w.name, obligations: listedIds.size, doubted, unjudged, missing: audited.votes.map((v) => (v.missing || []).map((m) => `${m.itemId}: ${m.statement}`)) })
    if (confirm && doubted.length === 0 && unjudged.length === 0) {
      return { status: 'clean', summary: `${w.name}: the two auditors support each of the ${listedIds.size} obligations of the final records. Nothing changed.`, removed: [], added: [], failures: [], openIssues: [] }
    }
    if (confirm) return agent(`You apply the result of a confirmation audit to the gold records of the family "${w.name}". Two independent auditors read only the design artifact and the final obligation statements.
${RULES}

YOUR PATHS: ${TESTS}/corpus/${w.name}/** and ${TESTS}/corpus-${w.name}.test.ts .

NOT SUPPORTED by one auditor or by the two: ${JSON.stringify(doubted)}
NOT JUDGED by one auditor or by the two (treat as not supported): ${JSON.stringify(unjudged)}

This round only removes. Rules:
- Remove each obligation of the lists above from the gold record, with its contrast, its checks and each reference that names it. ${cfg.strict ? 'Remove the whole obligation. Do not narrow or reword a statement in this round: a reworded statement is one that no auditor read.' : 'Where one clause of an obligation is in doubt and the rest is supported by the two quotes, you may narrow the statement to the supported part and remove the checks and the references of the clause in doubt; say so.'}
- Do not add an obligation. Do not change the design artifact, the base tree, item.json or a seeded variant. Remove a blurred id from a seeded variant when its obligation is removed.
- The minimum counts by obligation type of the author step yield to this rule. A record keeps at least one visual or constructive obligation; if it cannot, report status not-clean. Change an assertion of the family test that pins a removed id or an old count.
- Keep audit status audited, auditor "agent-panel", and the note "Two independent agent auditors read the artifact only. No person audited this record.".
- Rerun the gold audit with --gaps on each item and the family test, and make them pass with no finding and no gap. Do not edit ${TOOLS}/.
Report status, what you removed, and each open issue.`, { label: `confirm:${w.name}`, phase: 'Reconcile', schema: REPORT })
    return agent(`You reconcile the gold records of the family "${w.name}" with two independent audits.
${RULES}

YOUR PATHS: ${TESTS}/corpus/${w.name}/** and ${TESTS}/corpus-${w.name}.test.ts .

AUDIT A: ${JSON.stringify(audited.votes[0])}
AUDIT B: ${JSON.stringify(audited.votes[1])}

Rules from the design record (section "Autonomous execution"):
- A gold obligation stays only when the two audits mark it supported.
- For an obligation that an audit marks unsupported or ambiguous, choose one: remove it from the gold record with its references, or make the artifact state it plainly. Prefer removal. Never change the seeded-ambiguity variant to hide its ambiguity.
- Add a requirement that the two audits list as missing, with a contrast, a gold check and a violating reference.
- Each change of a gold record keeps the rules of ${TOOLS}/README.md: a violating reference for each obligation, checks on the two sides of a boundary, value-pinned tokens.
- Then set the audit status of each record to audited with auditor "agent-panel" and the note "Two independent agent auditors read the artifact only. No person audited this record.", rerun the gold audit on each item (a "splits" finding for a family with no split is expected) and the family test, and make them pass. Do not edit ${TOOLS}/.
Report status, what you removed and added, and each open issue.`, { label: `reconcile:${w.name}`, phase: 'Reconcile', schema: REPORT })
  },
)

const failed = work.filter((w, i) => !results[i] || results[i].status !== 'clean').map((w) => w.name)
log(`${work.length - failed.length} of ${work.length} families reconciled. Not clean: ${failed.join(', ') || 'none'}.`)

phase('Freeze')
let freeze = null
try {
  freeze = await agent(`You freeze the design-fidelity corpus after an audit round.
${RULES}

YOUR PATHS: ${TESTS}/, ${OUT}/ and ${TOOLS}/README.md .

Families of this round: ${work.map((w) => w.name).join(', ')}. Not clean after reconcile: ${failed.join(', ') || 'none'}; leave those out of every split and say so. A family that is clean and whose gold audit passes gets a split; a note under open issues does not hold a family back. If a family test or ${TESTS}/audit-gold.test.ts pins a list of held-back families, update it.
0. Write ${OUT}/corpus-audit-${roundLabel}.json from this audit log of the round (mode ${cfg.mode}${cfg.strict ? ', strict: whole obligations removed, no statement reworded' : ''}), and rewrite ${OUT}/corpus-audit.md so that it covers each round whose corpus-audit-*.json file is in ${OUT}/ and ends with the state of each family after the last round that read it: for each family the number of obligations that the two auditors judged, each obligation that an auditor did not support, and each requirement that an auditor listed as missing from the gold record, by auditor A and B. Say that the missing requirements have no gold obligation, so a row that the graders call faithful can still break one of them. Say plainly that agents did each audit and no person did. Keep what an earlier round wrote in ${OUT}/ (for example corpus-audit-round1.json) and name it. AUDIT LOG: ${JSON.stringify(auditLog)}
1. Update the split manifest. Whole families only. The profile of this round is ${cfg.profile}. ${holdout ? 'Put each family of this round in the holdout split. Do not move a family of another split.' : 'A family that already has a split and is not in this round keeps its split. A family of this round that already has a split keeps it too, unless it is not clean, and then it leaves the manifest. Give a new clean family a split so that about 60% of the development families of its stratum are in training and the rest in validation, by a fixed rule on the sorted names inside the stratum. The strata are explicit (the families of corpus version 4) and dense (reports/design-fidelity/corpus-revision.md); keep the stratum of each family in tests/evals/design-fidelity/strata.json. A family of a round with the dense profile is dense. The holdout split stays empty; it is written after the algorithm is frozen.'}
2. Run the gold audit over every family of the manifest. It must pass.
3. Stamp a new corpus version in the split manifest (design-fidelity-corpus-<n+1>). List the bank directory of each earlier corpus version under ${OUT}/bank/. Remove one only when it holds reference rows alone. Keep, untouched, a bank that holds a row of source agent-run or a counterfeits/ directory: it is the record of an experiment, and its commands will refuse it from now on because the split manifest changed; say so in the README state. Make a new candidate bank at ${OUT}/bank/<corpus version>/ and ingest each reference overlay of the manifest families into it as a row with that stamp. When the README describes the command migrate-bank, use it to bring the agent-run rows of each kept earlier bank into the new bank (rows of items whose public part did not change), and say how many rows moved and how many did not. Then grade the bank, settle it with the gold capsules (the smoke test of the README) and score it; the invariants must hold.
4. Run npm run typecheck, npm run lint:comments, npx eslint ${TOOLS} ${TESTS}, and npm run test:files -- ${TESTS}/*.test.ts . Fix what this round broke. Do not run the whole suite. npx vitest run tests/architecture has 9 known failing tests that the orchestrator repairs when the programme ends (build-graph 2: tracked fixture package.json files; directory-readmes 1 and top-level-contract 2: reports/ and research_notes/; guard-liveness 1; reference-census 1; test-inventory 1; temp-dir-removal 1: a pilot test file); report a failure outside that list and change no baseline.
5. Update the state section of ${TOOLS}/README.md: families, items, splits, corpus version, and the next workflow (${holdout ? 'design-fidelity-6-end-to-end on the holdout, called by design-fidelity-7-confirm' : 'design-fidelity-3-baseline'}).
Report counts by split and each failure.`, { label: 'freeze', phase: 'Freeze', schema: REPORT })
} catch (e) {
  log(`Freeze agent failed: ${String(e).slice(0, 300)}`)
}

return { split: cfg.split, mode: cfg.mode, families: work.map((w) => w.name), notClean: failed, auditLog: auditLog.map((a) => ({ family: a.family, obligations: a.obligations, doubted: a.doubted.length, unjudged: a.unjudged.length, missing: a.missing.map((m) => m.length) })), reconcile: results, freeze }
