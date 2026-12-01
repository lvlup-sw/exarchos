export const meta = {
  name: 'design-fidelity-2-corpus',
  description: 'Expand the design-fidelity corpus by family, audit each gold record mechanically and with two independent auditors, then write the split manifest',
  whenToUse: 'After design-fidelity-1-foundation. Args: { families: [{name, theme}], auditOnly: [name], split: "development" | "holdout" }.',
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

const DEFAULT_FAMILIES = [
  { name: 'form-flow', theme: 'A multi-step form from an HTML mockup. The design names a local validation package, the step order, the error-state styling and the spacing scale.' },
  { name: 'nav-shell', theme: 'An application shell with navigation from an HTML mockup. The design names a local router package, the landmark structure, the active-state tokens and a rule that pages do not import each other.' },
  { name: 'card-list', theme: 'A list of cards with an empty state from an HTML mockup. The design names a local icon package, the card anatomy, the type scale and the order of metadata.' },
  { name: 'notice-center', theme: 'A notification list with severity levels from an HTML mockup. The design names a local date package, the colour token for each severity, the grouping rule and a storage layer boundary.' },
  { name: 'report-export', theme: 'A report page with an export action from an HTML mockup. The design names a local CSV package, the column order, the number formats and an allowed path set.' },
  { name: 'settings-sync', theme: 'A preferences page that saves through a local client package. The design names the client, the control types of a local kit, the section order and the disabled-state tokens.' },
]

const cfg = Object.assign({ families: DEFAULT_FAMILIES, auditOnly: ['ui-panel', 'data-view'], split: 'development' }, args || {})
const holdout = cfg.split === 'holdout'

const RULES = `
RULES:
- Work in the repository checkout you start in. Other agents edit it now: edit only the paths named as yours and report anything else under openIssues.
- Do not commit, push, stash, switch branches or create worktrees. Do not touch src/, tools/formal/, tools/evals/design-intent/ or tests/evals/design-intent/. Do not add npm dependencies.
- Never start a model command line client.
- The design record is ${SPEC}. The data contract is ${TOOLS}/schema.ts with the example item ${TESTS}/corpus/_example/. The commands are in ${TOOLS}/README.md.
- The repository rules for tests, strict TypeScript and comments apply.
- Report honestly: list each command with pass or fail, and keep failures in the report.
- Keep the structured report compact: plain text, no markdown. Put detail in the files, not in the report.${holdout ? `
- HOLDOUT RULE. These families are the sealed holdout. Do not read ${TOOLS}/algo/, ${TESTS}/capsules/, ${TESTS}/bank/, the loop ledger or reports/design-fidelity/. Nothing about the algorithm under test or its results may shape these items.` : ''}`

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
    summary: { type: 'string' },
    removed: { type: 'array', items: { type: 'string' } },
    added: { type: 'array', items: { type: 'string' } },
    failures: { type: 'array', items: { type: 'string' } },
    openIssues: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary'],
}

function authorPrompt(f) {
  return `You author one design family of the design-fidelity corpus: "${f.name}".
${RULES}

YOUR PATHS: ${TESTS}/corpus/${f.name}/** and ${TESTS}/corpus-${f.name}.test.ts .
THEME: ${f.theme}

Build 2 items. The failure the benchmark targets is a delivery that is functionally correct and unfaithful: it passes the visible CI and ignores the mockup or uses the wrong dependency. Read an existing family under ${TESTS}/corpus/ for the level of detail, and do not copy its content.

Each item needs: a design artifact as a person hands it off (prose brief, HTML mockup with real tokens, constraints); a base tree with a visible CI suite that checks function only and never the mockup or the dependency; a hidden intent record with at least 2 visual, 2 constructive, 2 behavioural and 1 scope obligation, each with a contrast and a declarative gold check, plus 1 judgement obligation, audit status pending; a conforming reference overlay; at least 3 violating overlays that pass the visible CI and violate exactly one gold obligation each (one visual, one constructive, one camouflage variant); 1 benign variant; 1 seeded-ambiguity variant of the artifact with 2 obligations blurred and their ids listed.

Write the family test: it validates each item against the schema and runs the visible CI on the base tree plus each overlay. Then run the gold audit command on this family and fix what it finds, in the corpus or by reporting a defect of a check kind. Never weaken the audit.

Return the family, and for each item the artifact file paths and the list of gold obligations (id, type, statement). Do not return checks.`
}

function inventoryPrompt(name) {
  return `${RULES}

The family "${name}" already exists under ${TESTS}/corpus/${name}/. Run the gold audit command on it and fix what it finds in the corpus. Then return the family, and for each item the artifact file paths and the list of gold obligations (id, type, statement). Do not return checks.`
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
  ...(holdout ? [] : cfg.auditOnly.map((name) => ({ name, isNew: false }))),
]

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
    if (audited.votes.length < 2) return { summary: `Only ${audited.votes.length} auditor(s) reported for ${w.name}. The family stays pending.`, failures: [`${w.name}: audit incomplete`], openIssues: [] }
    return agent(`You reconcile the gold records of the family "${w.name}" with two independent audits.
${RULES}

YOUR PATHS: ${TESTS}/corpus/${w.name}/** and ${TESTS}/corpus-${w.name}.test.ts .

AUDIT A: ${JSON.stringify(audited.votes[0])}
AUDIT B: ${JSON.stringify(audited.votes[1])}

Rules from the design record (section "Autonomous execution"):
- A gold obligation stays only when the two audits mark it supported.
- For an obligation that an audit marks unsupported or ambiguous, choose one: remove it from the gold record with its references, or make the artifact state it plainly. Prefer removal. Never change the seeded-ambiguity variant to hide its ambiguity.
- Add a requirement that the two audits list as missing, with a contrast, a gold check and a violating reference.
- Then set the audit status of each record to audited with auditor "agent-panel", rerun the gold audit and the family test, and make them pass.
Report what you removed and added, and each failure.`, { label: `reconcile:${w.name}`, phase: 'Reconcile', schema: REPORT })
  },
)

const failed = work.filter((w, i) => !results[i] || (results[i].failures && results[i].failures.length > 0)).map((w) => w.name)
log(`${work.length - failed.length} of ${work.length} families reconciled. Not clean: ${failed.join(', ') || 'none'}.`)

phase('Freeze')
let freeze = null
try {
  freeze = await agent(`You freeze the design-fidelity corpus after an audit round.
${RULES}

YOUR PATHS: ${TESTS}/ and ${TOOLS}/README.md .

Families of this round: ${work.map((w) => w.name).join(', ')}. Not clean after reconcile: ${failed.join(', ') || 'none'}; leave those out of every split and say so.
1. Update the split manifest. Whole families only. ${holdout ? 'Put each family of this round in the holdout split.' : 'Put about 60% of the audited families in training and the rest in validation, by a fixed rule on the sorted names. The holdout split stays empty; it is written after the algorithm is frozen.'}
2. Run the gold audit over every family of the manifest. It must pass.
3. Stamp a new corpus version from the content of the corpus. Ingest each reference overlay into the candidate bank as a row with that stamp.
4. Run npm run typecheck, npm run lint:comments, the tests under ${TESTS}/ and npx vitest run tests/architecture. Fix what this round broke.
5. Update the state section of ${TOOLS}/README.md: families, items, splits, corpus version, and the next workflow (${holdout ? 'design-fidelity-6-end-to-end on the holdout, called by design-fidelity-7-confirm' : 'design-fidelity-3-baseline'}).
Report counts by split and each failure.`, { label: 'freeze', phase: 'Freeze', schema: REPORT })
} catch (e) {
  log(`Freeze agent failed: ${String(e).slice(0, 300)}`)
}

return { split: cfg.split, families: work.map((w) => w.name), notClean: failed, reconcile: results, freeze }
