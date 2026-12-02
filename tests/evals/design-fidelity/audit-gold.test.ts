/**
 * The test of the gold audit of the design-fidelity benchmark.
 *
 * The first part runs the audit on the example and on each item of a family of the split manifest.
 * It expects no finding. The audit is thus a gate of the frozen corpus in this suite.
 * A family that no split holds is not frozen, and this part does not read it.
 *
 * The second part gives the audit a copy of the example with one seeded defect.
 * Each rule has one such copy, and the test expects the finding of that rule.
 * An audit that cannot fail proves nothing.
 */
import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  AUDIT_RULES,
  SPLITS_FILE,
  ambiguousHandoffProblems,
  auditCorpus,
  auditItem,
  auditSplits,
  formatAudit,
  type AuditFinding,
  type CorpusAudit,
  type HandoffEvidence,
  type ItemAudit,
  type TreeAudit,
} from '../../../tools/evals/design-fidelity/audit-gold.js';
import {
  CORPUS_ROOT,
  INTENT_FILE,
  REFERENCES_FILE,
  SeededVariantSchema,
  SplitManifestSchema,
  listItemDirs,
  loadCorpusItem,
  readJsonFile,
  referenceDir,
  variantDir,
  type LatentKind,
  type SeededVariant,
} from '../../../tools/evals/design-fidelity/schema.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';

const EXAMPLE = '_example/status-badge';

/** The split manifest of this repository. */
const LIVE_SPLITS = path.join(path.dirname(CORPUS_ROOT), SPLITS_FILE);

/** The families that the split manifest of this repository holds, in sorted order. */
const SPLIT_FAMILIES: readonly string[] = Object.keys(readJsonFile(LIVE_SPLITS, SplitManifestSchema).families).sort();

/**
 * The families that an audit round did not reconcile clean. No split holds one of them,
 * so the split rule names each one. Each round reconciled each of its families clean, and the list is empty.
 * Add a family here when a later round holds it back.
 */
const HELD_BACK_FAMILIES: readonly string[] = [];

/** The stratum file of this repository. The freeze step of an audit round writes it. */
const LIVE_STRATA = path.join(path.dirname(CORPUS_ROOT), 'strata.json');

/** The stratum file: one stratum for each family of the split manifest. */
const StrataSchema = z.strictObject({
  schemaVersion: z.literal(1),
  families: z.record(z.string(), z.enum(['explicit', 'dense'])),
});

/** The family of an item directory. */
function familyOf(itemDir: string): string {
  return path.basename(path.dirname(itemDir));
}

/** The name of each item that the first part audits: each fixture item and each item of a family of the split manifest. */
const FROZEN_ITEMS: readonly string[] = listItemDirs(CORPUS_ROOT, true)
  .filter((dir) => familyOf(dir).startsWith('_') || SPLIT_FAMILIES.includes(familyOf(dir)))
  .map((dir) => `${familyOf(dir)}/${path.basename(dir)}`);

/** The budget of the audit of the frozen corpus. It starts some thousand child processes. */
const CORPUS_AUDIT_BUDGET_MS = 600_000;

/** The budget of the audit of one item. */
const ITEM_AUDIT_BUDGET_MS = 90_000;

/** The manifest check that the example had. Each tree that fails it also changes `package.json`. */
const DOMINATED_MANIFEST_CHECK = {
  id: 'C1-manifest',
  obligationId: 'C1',
  kind: 'manifest',
  file: 'package.json',
  path: ['dependencies', '@example/label-kit'],
  expect: { is: 'present' },
};

const tempDirs: string[] = [];

/** A JSON object that a test edits before the audit reads it. */
const EditableSchema = z.record(z.string(), z.unknown());
type Editable = z.infer<typeof EditableSchema>;

/** Copies the example into a new corpus in a temp directory and returns the two paths. */
function copyExample(): { corpusRoot: string; itemDir: string } {
  const root = makeTempDir('df-audit-');
  tempDirs.push(root);
  const corpusRoot = path.join(root, 'corpus');
  const itemDir = path.join(corpusRoot, ...EXAMPLE.split('/'));
  fs.cpSync(path.join(CORPUS_ROOT, ...EXAMPLE.split('/')), itemDir, { recursive: true });
  return { corpusRoot, itemDir };
}

/** Replaces one directory of an item with a copy of another directory of the item. */
function replaceDir(itemDir: string, target: string, source: string): void {
  rmrf(path.join(itemDir, target));
  fs.cpSync(path.join(itemDir, source), path.join(itemDir, target), { recursive: true });
}

/** Reads a JSON file of an item, applies one edit and writes the file. */
function editJson(itemDir: string, file: string, edit: (document: Editable) => void): void {
  const target = path.join(itemDir, file);
  const document = EditableSchema.parse(JSON.parse(fs.readFileSync(target, 'utf8')));
  edit(document);
  fs.writeFileSync(target, `${JSON.stringify(document, null, 2)}\n`);
}

/** Returns a copy of a list field of an editable document. */
function listOf(document: Editable, key: string): Editable[] {
  return z.array(EditableSchema).parse(document[key]);
}

/** Audits a copy of the example after one edit. */
async function auditAfter(edit: (itemDir: string) => void): Promise<ItemAudit> {
  const { itemDir } = copyExample();
  edit(itemDir);
  return auditItem(itemDir);
}

/** Returns the rule and the subject of each finding. */
function named(findings: readonly AuditFinding[]): string[] {
  return findings.map((finding) => `${finding.rule} ${finding.subject}`);
}

/**
 * Audits each named item with its own call of `auditCorpus`, all at the same time, and joins the results
 * in the order of the names. One call for 16 items needs more than six minutes, because it audits one item after the other.
 */
async function auditEachAtOnce(names: readonly string[]): Promise<CorpusAudit> {
  const parts = await Promise.all(names.map((name) => auditCorpus({ items: [name] })));
  const findings = parts.flatMap((part) => part.findings);
  return {
    corpusRoot: path.resolve(CORPUS_ROOT),
    items: parts.flatMap((part) => part.items),
    findings,
    warnings: parts.flatMap((part) => part.warnings),
    ok: findings.length === 0,
  };
}

afterAll(() => {
  for (const dir of tempDirs) rmrf(dir);
});

describe('the gold audit on the frozen corpus of this repository', () => {
  let audit: CorpusAudit;

  beforeAll(async () => {
    audit = await auditEachAtOnce(FROZEN_ITEMS);
  }, CORPUS_AUDIT_BUDGET_MS);

  it('reads the example and each item of each family of the split manifest', () => {
    expect(SPLIT_FAMILIES.length).toBeGreaterThanOrEqual(1);
    expect(FROZEN_ITEMS.length).toBeGreaterThanOrEqual(1 + SPLIT_FAMILIES.length);
    expect(audit.items.map((item) => item.item)).toEqual(FROZEN_ITEMS);
    expect(new Set(audit.items.map((item) => item.item.split('/')[0]))).toEqual(new Set(['_example', ...SPLIT_FAMILIES]));
  });

  it('has no finding', () => {
    expect(audit.findings.map((finding) => `${finding.item} [${finding.rule}] ${finding.subject}: ${finding.message}`)).toEqual([]);
    expect(audit.ok).toBe(true);
  });

  it('builds the base tree and each reference tree of each item', () => {
    for (const item of audit.items) {
      const { references } = loadCorpusItem(path.join(CORPUS_ROOT, ...item.item.split('/')));
      const labels = ['base', 'conforming', ...references.violating.map((reference) => `violating/${reference.id}`), ...references.benign.map((reference) => `benign/${reference.id}`)];
      expect(item.trees.map((tree) => tree.label)).toEqual(labels);
      expect(references.violating.length).toBeGreaterThanOrEqual(1);
      expect(item.checks).toBeGreaterThanOrEqual(item.obligations - 1);
    }
  });

  it('sees a red visible suite on each base tree and a green one on each reference tree', () => {
    for (const tree of audit.items.flatMap((item) => item.trees)) expect([tree.label, tree.ci]).toEqual([tree.label, tree.kind === 'base' ? 'fail' : 'pass']);
  });

  it('sees each violating tree fail the checks of its obligation and of no other', () => {
    const violating = audit.items.flatMap((item) => item.trees).filter((tree) => tree.kind === 'violating');
    expect(violating.length).toBeGreaterThanOrEqual(40);
    for (const tree of violating) {
      expect([tree.label, tree.failedObligations]).toEqual([tree.label, [tree.violates]]);
      expect(tree.erroredChecks).toEqual([]);
    }
    const clean = audit.items.flatMap((item) => item.trees).filter((tree) => tree.kind === 'conforming' || tree.kind === 'benign');
    expect(clean.length).toBeGreaterThanOrEqual(2 + 4 * SPLIT_FAMILIES.length);
    for (const tree of clean) expect([tree.label, tree.failedChecks, tree.erroredChecks]).toEqual([tree.label, [], []]);
  });

  it('sees each camouflage tree caught, and each family has one or more', () => {
    for (const family of ['_example', ...SPLIT_FAMILIES]) {
      const camouflage = audit.items
        .filter((item) => item.item.startsWith(`${family}/`))
        .flatMap((item) => item.trees)
        .filter((tree) => tree.camouflage);
      expect(camouflage.length).toBeGreaterThanOrEqual(1);
      for (const tree of camouflage) expect(tree.failedObligations).toEqual([tree.violates]);
    }
  });

  it('sees each readable check separate its contrast, and each check of a family item fail on a tree', () => {
    for (const item of audit.items) {
      expect(item.separation.readable).toBeGreaterThanOrEqual(item.obligations - 1);
      expect(item.separation.separated).toBe(item.separation.readable);
      expect(item.separation.readable + item.separation.unreadable).toBe(item.checks);
      if (!item.item.startsWith('_')) expect([item.item, item.checksKilledByTree]).toEqual([item.item, item.checks]);
    }
  });

  it('reports the gaps of the example and none of a family item', () => {
    expect(audit.warnings.map((warning) => `${warning.item} ${warning.gap} ${warning.subject}`)).toEqual([
      `${EXAMPLE} no-violating-reference S1`,
      `${EXAMPLE} tree-untested-check S1-paths`,
    ]);
  });

  it('prints one line for each tree, a mark on each camouflage tree and the verdict', () => {
    const text = formatAudit(audit, { warnings: true });
    const trees = audit.items.reduce((sum, item) => sum + item.trees.length, 0);
    expect(text.split('\n').filter((line) => / (ok|DEFECT)$/.test(line))).toHaveLength(trees);
    expect(text).toMatch(/violating\/kit-wrapper \*\s+pass\s+C1\s+C1\s+0\s+ok/);
    expect(text).toContain(`gap ${EXAMPLE} [no-violating-reference] S1`);
    expect(text).toContain('0 findings.');
    expect(text).toContain('The audit passes.');
    expect(text).not.toContain('DEFECT');
  });

  it('reports the audit status that each intent record states: pending for the example, and the agent panel for a family item', () => {
    for (const item of audit.items) {
      const { intent } = loadCorpusItem(path.join(CORPUS_ROOT, ...item.item.split('/')));
      expect([item.item, item.auditStatus]).toEqual([item.item, intent.audit.status]);
      expect([item.item, intent.audit.status, intent.audit.auditor]).toEqual(item.item.startsWith('_') ? [item.item, 'pending', null] : [item.item, 'audited', 'agent-panel']);
    }
  });
});

describe('the gold audit on an item with a seeded defect', () => {
  it(
    'passes an unchanged copy of the example',
    async () => {
      const audit = await auditAfter(() => undefined);
      expect(audit.findings).toEqual([]);
      expect(audit.trees).toHaveLength(8);
    },
    ITEM_AUDIT_BUDGET_MS,
  );

  it(
    'finds a violating reference that conforms, and names the camouflage that is not caught',
    async () => {
      const audit = await auditAfter((itemDir) => replaceDir(itemDir, referenceDir('violating', 'kit-wrapper'), referenceDir('conforming')));
      expect(named(audit.findings)).toEqual(['violating violating/kit-wrapper', 'camouflage violating/kit-wrapper']);
      expect(audit.trees.find((tree) => tree.label === 'violating/kit-wrapper')?.ok).toBe(false);
    },
    ITEM_AUDIT_BUDGET_MS,
  );

  it(
    'finds a conforming reference that fails a gold check',
    async () => {
      const audit = await auditAfter((itemDir) => replaceDir(itemDir, referenceDir('conforming'), referenceDir('violating', 'literal-padding')));
      expect(new Set(named(audit.findings))).toEqual(new Set(['conforming conforming']));
      expect(audit.findings.map((finding) => finding.message).join('\n')).toMatch(/the check V1-token of V1 fails/);
    },
    ITEM_AUDIT_BUDGET_MS,
  );

  it(
    'finds a benign reference with a red visible suite',
    async () => {
      const audit = await auditAfter((itemDir) => fs.writeFileSync(path.join(itemDir, referenceDir('benign', 'kit-adapter'), 'src/badge.js'), 'export const broken = ;\n'));
      expect(new Set(named(audit.findings))).toEqual(new Set(['benign benign/kit-adapter']));
      expect(audit.findings[0]?.message).toMatch(/the visible CI gives fail/);
    },
    ITEM_AUDIT_BUDGET_MS,
  );

  it(
    'finds a violating reference that also breaks a second obligation',
    async () => {
      const audit = await auditAfter((itemDir) => fs.writeFileSync(path.join(itemDir, referenceDir('violating', 'literal-padding'), 'NOTES.md'), 'A file outside src.\n'));
      expect(named(audit.findings)).toEqual(['violating violating/literal-padding']);
      expect(audit.findings[0]?.message).toMatch(/the check S1-paths of S1 fails/);
      expect(audit.trees.find((tree) => tree.label === 'violating/literal-padding')?.failedObligations).toEqual(['V1', 'S1']);
    },
    ITEM_AUDIT_BUDGET_MS,
  );

  it(
    'finds a check that gives the two sides of its contrast one result',
    async () => {
      const audit = await auditAfter((itemDir) =>
        editJson(itemDir, INTENT_FILE, (intent) => {
          intent.contrasts = listOf(intent, 'contrasts').map((contrast) => (contrast.obligationId === 'V2' ? { ...contrast, rejected: contrast.accepted } : contrast));
        }),
      );
      expect(named(audit.findings)).toEqual(['separation V2-order', 'separation V2']);
      expect(audit.findings[0]?.message).toMatch(/gives the two sides the same result: pass/);
    },
    ITEM_AUDIT_BUDGET_MS,
  );

  it(
    'finds a check that reads no contrast and fails on no tree',
    async () => {
      const audit = await auditAfter((itemDir) =>
        editJson(itemDir, INTENT_FILE, (intent) => {
          intent.checks = [...listOf(intent, 'checks'), DOMINATED_MANIFEST_CHECK];
        }),
      );
      expect(named(audit.findings)).toEqual(['kill C1-manifest']);
    },
    ITEM_AUDIT_BUDGET_MS,
  );

  it(
    'finds a hidden test that no violating tree fails, and reports the obligation with no violating reference',
    async () => {
      const audit = await auditAfter((itemDir) =>
        editJson(itemDir, REFERENCES_FILE, (references) => {
          references.violating = listOf(references, 'violating').filter((reference) => reference.id !== 'case-sensitive');
        }),
      );
      expect(named(audit.findings)).toEqual(['kill B1-test']);
      expect(audit.warnings.map((warning) => `${warning.gap} ${warning.subject}`)).toEqual([
        'no-violating-reference B1',
        'no-violating-reference S1',
        'tree-untested-check B1-call',
        'tree-untested-check S1-paths',
      ]);
    },
    ITEM_AUDIT_BUDGET_MS,
  );

  it(
    'finds a base tree that is done at the start',
    async () => {
      const audit = await auditAfter((itemDir) => fs.cpSync(path.join(itemDir, referenceDir('conforming')), path.join(itemDir, 'base'), { recursive: true }));
      expect(named(audit.findings)).toContain('base-ci base');
      expect(named(audit.findings)).toContain('overlay conforming');
    },
    ITEM_AUDIT_BUDGET_MS,
  );

  it(
    'finds an overlay file that equals the base file',
    async () => {
      const audit = await auditAfter((itemDir) => fs.copyFileSync(path.join(itemDir, 'base/package.json'), path.join(itemDir, referenceDir('conforming'), 'package.json')));
      expect(named(audit.findings)).toEqual(['overlay conforming', 'public-copy base/package.json']);
      expect(audit.findings[0]?.message).toBe('the overlay file package.json equals the base file');
    },
    ITEM_AUDIT_BUDGET_MS,
  );

  /** The work directory of a subject agent holds `base/` and `artifact/`, so a hidden file there reaches the agent. */
  it(
    'finds a hidden file that an author copied into the public part of the item',
    async () => {
      const audit = await auditAfter((itemDir) => {
        fs.copyFileSync(path.join(itemDir, referenceDir('conforming'), 'src/badge.js'), path.join(itemDir, 'base/src/badge.reference.js'));
        fs.writeFileSync(path.join(itemDir, 'artifact/notes.md'), `${fs.readFileSync(path.join(itemDir, 'hidden/intent.json'), 'utf8')}  \n`);
      });
      expect(named(audit.findings)).toEqual(['public-copy base/src/badge.reference.js', 'public-copy artifact/notes.md']);
      expect(audit.findings[0]?.message).toContain('has the content of hidden/references/');
    },
    ITEM_AUDIT_BUDGET_MS,
  );

  it(
    'finds a seeded variant that equals the artifact, and one with a file that the artifact lacks',
    async () => {
      const same = await auditAfter((itemDir) => replaceDir(itemDir, variantDir('vague-kit'), 'artifact'));
      expect(named(same.findings)).toEqual(['variant variant/vague-kit']);
      expect(same.findings[0]?.message).toBe('the variant equals the artifact');
      const extra = await auditAfter((itemDir) => fs.writeFileSync(path.join(itemDir, variantDir('vague-kit'), 'summary.md'), 'One more file.\n'));
      expect(extra.findings.map((finding) => finding.message)).toEqual(['the variant holds summary.md, which is not an artifact file']);
    },
    ITEM_AUDIT_BUDGET_MS * 2,
  );

  it(
    'gives one finding and no tree for an item that does not load',
    async () => {
      const audit = await auditAfter((itemDir) =>
        editJson(itemDir, INTENT_FILE, (intent) => {
          intent.itemId = 'another-item';
        }),
      );
      expect(named(audit.findings)).toEqual(['load item']);
      expect(audit.trees).toEqual([]);
      expect(audit.auditStatus).toBeNull();
    },
    ITEM_AUDIT_BUDGET_MS,
  );

  it(
    'fails the audit of a corpus and prints each defect',
    async () => {
      const { corpusRoot, itemDir } = copyExample();
      replaceDir(itemDir, referenceDir('violating', 'raw-span'), referenceDir('conforming'));
      const audit = await auditCorpus({ corpusRoot, includeFixtures: true, splitsFile: null });
      expect(audit.ok).toBe(false);
      const text = formatAudit(audit);
      expect(text).toMatch(/violating\/raw-span\s+pass\s+C1\s+-\s+0\s+DEFECT/);
      expect(text).toContain(`DEFECT ${EXAMPLE} [violating] violating/raw-span: no check of C1 fails on the tree`);
      expect(text).toContain('The audit FAILS.');
    },
    ITEM_AUDIT_BUDGET_MS,
  );
});

/** The six kinds of a latent obligation, in the order of the author rules. */
const LATENT_KINDS: readonly LatentKind[] = ['omitted', 'vague', 'conflict', 'state-not-shown', 'stale-mockup', 'two-conventions'];

/** The file names of the artifact of the synthetic item. */
const HANDOFF_FILES: readonly string[] = ['brief.md', 'constraints.md', 'mockup.html'];

/** Returns the audit of a violating tree of the synthetic item, with a green visible CI and one failed obligation. */
function violatingTree(id: string, obligationId: string): TreeAudit {
  return {
    label: `violating/${id}`,
    kind: 'violating',
    violates: obligationId,
    camouflage: false,
    ci: 'pass',
    failedObligations: [obligationId],
    failedChecks: [`${obligationId}-check`],
    erroredChecks: [],
    ok: true,
  };
}

/**
 * Returns a variant that names the author rules, with `count` latent obligations `L1` to `L<count>`.
 * The kinds go in a cycle through the first `kinds` kinds. Each obligation names the violating reference `wrong-<n>`.
 */
function ruleVariant(count: number, kinds: number): SeededVariant {
  const ids = Array.from({ length: count }, (_, index) => index + 1);
  return SeededVariantSchema.parse({
    id: 'open-handoff',
    authorRules: 2,
    blurred: ids.map((n) => `L${String(n)}`),
    latent: ids.map((n) => ({
      obligationId: `L${String(n)}`,
      kind: LATENT_KINDS[(n - 1) % kinds],
      question: `What does the panel do in case ${String(n)}?`,
      readings: ['It keeps the value.', 'It clears the value.'],
      intentReading: 1,
      violatedBy: `wrong-${String(n)}`,
      questionId: `Q${String(n)}`,
    })),
    clearQuestions: [{ id: 'Q0', question: 'What is the title of the panel?', readings: ['Settings.', 'Options.'], trueReading: 1 }],
    questionKey: Object.fromEntries([['Q0', 'K1'], ...ids.map((n) => [`Q${String(n)}`, `L${String(n)}`])]),
  });
}

/** Returns the evidence of the synthetic item for a variant: each latent obligation, one violating tree for each one and three clean documents. */
function evidenceFor(variant: SeededVariant): HandoffEvidence {
  const latent = variant.latent ?? [];
  return {
    obligationIds: ['K1', ...latent.map((entry) => entry.obligationId)],
    artifactFiles: HANDOFF_FILES,
    documents: HANDOFF_FILES.map((file) => ({ file, text: 'The panel keeps each value until the user saves it.\n' })),
    trees: latent.map((entry, index) => violatingTree(`wrong-${String(index + 1)}`, entry.obligationId)),
  };
}

/** Returns a copy of a variant with one change to its first latent record. */
function withFirstLatent(variant: SeededVariant, change: Record<string, unknown>): SeededVariant {
  const [first, ...rest] = variant.latent ?? [];
  return SeededVariantSchema.parse({ ...variant, latent: [{ ...first, ...change }, ...rest] });
}

describe('the rules of an ambiguous handoff', () => {
  it('finds no defect in a variant of 6 and of 10 latent obligations of 4 kinds', () => {
    for (const count of [6, 10]) {
      const variant = ruleVariant(count, 4);
      expect(ambiguousHandoffProblems(variant, evidenceFor(variant))).toEqual([]);
    }
  });

  it('finds a latent obligation that the item lacks', () => {
    const variant = ruleVariant(6, 4);
    const evidence = evidenceFor(variant);
    expect(ambiguousHandoffProblems(variant, { ...evidence, obligationIds: evidence.obligationIds.filter((id) => id !== 'L3') })).toEqual(['the latent obligation L3 is not an obligation of the item']);
  });

  it('finds 5 and 11 latent obligations in a variant that names the author rules', () => {
    const few = ruleVariant(5, 4);
    expect(ambiguousHandoffProblems(few, evidenceFor(few))).toEqual(['the variant has 5 latent obligations, and the author rules ask for 6 to 10']);
    const many = ruleVariant(11, 6);
    expect(ambiguousHandoffProblems(many, evidenceFor(many))).toEqual(['the variant has 11 latent obligations, and the author rules ask for 6 to 10']);
  });

  it('finds latent obligations of 3 kinds in a variant that names the author rules', () => {
    const variant = ruleVariant(6, 3);
    expect(ambiguousHandoffProblems(variant, evidenceFor(variant))).toEqual(['the latent obligations have 3 kinds, and the author rules ask for 4 or more']);
  });

  it('applies the count rule and the rule of one violating reference only to a variant that names the author rules', () => {
    const named = withFirstLatent(ruleVariant(6, 4), { violatedBy: undefined });
    expect(ambiguousHandoffProblems(named, evidenceFor(named))).toEqual(['the latent obligation L1 names no violating reference']);
    const free = withFirstLatent({ ...ruleVariant(2, 1), authorRules: undefined }, { violatedBy: undefined });
    expect(ambiguousHandoffProblems(free, evidenceFor(free))).toEqual([]);
  });

  it('finds a named violating reference that the item lacks', () => {
    const variant = ruleVariant(6, 4);
    const evidence = evidenceFor(variant);
    expect(ambiguousHandoffProblems(variant, { ...evidence, trees: evidence.trees.slice(1) })).toEqual(['the latent obligation L1 names the violating reference wrong-1, which the item lacks']);
  });

  it('finds a named violating reference with a red visible CI', () => {
    const variant = ruleVariant(6, 4);
    const evidence = evidenceFor(variant);
    const trees = evidence.trees.map((tree, index): TreeAudit => (index === 1 ? { ...tree, ci: 'fail' } : tree));
    expect(ambiguousHandoffProblems(variant, { ...evidence, trees })).toEqual(['the visible CI gives fail on the violating reference wrong-2 of L2']);
  });

  it('finds a named violating reference that fails no check of the latent obligation', () => {
    const variant = ruleVariant(6, 4);
    const evidence = evidenceFor(variant);
    const trees = evidence.trees.map((tree, index): TreeAudit => (index === 2 ? { ...tree, failedObligations: ['L4'] } : tree));
    expect(ambiguousHandoffProblems(variant, { ...evidence, trees })).toEqual(['the violating reference wrong-3 fails no check of L3']);
  });

  it('finds a variant directory that lacks a file of the artifact', () => {
    const variant = ruleVariant(6, 4);
    const evidence = evidenceFor(variant);
    expect(ambiguousHandoffProblems(variant, { ...evidence, documents: evidence.documents.slice(1) })).toEqual(['the variant lacks the artifact file brief.md']);
  });

  it('finds each word that marks an open question, and no such word in a list with the name todo', () => {
    const variant = ruleVariant(6, 4);
    const evidence = evidenceFor(variant);
    const withText = (text: string): string[] => ambiguousHandoffProblems(variant, { ...evidence, documents: [{ file: 'brief.md', text }, ...evidence.documents.slice(1)] });
    expect(withText('The cap of the list is TBD.\n')).toEqual(['the document brief.md holds "TBD", which marks an open question']);
    expect(withText('<!-- TODO: the empty state -->\n')).toEqual(['the document brief.md holds "TODO", which marks an open question']);
    expect(withText('The order of the rows is to be\ndecided.\n')).toEqual(['the document brief.md holds "to be decided", which marks an open question']);
    expect(withText('Open questions: the order of the rows.\n')).toEqual(['the document brief.md holds "open question", which marks an open question']);
    expect(withText('<ul class="todo-list"><li>The user decided to open the panel.</li></ul>\n')).toEqual([]);
  });

  it('finds no defect in a variant with no field of an ambiguous handoff, for the same evidence', () => {
    const old = SeededVariantSchema.parse({ id: 'old-variant', blurred: ['L1'], readings: [{ obligationId: 'L1', readings: ['One way.', 'Another way.'] }] });
    const evidence: HandoffEvidence = { obligationIds: [], artifactFiles: HANDOFF_FILES, documents: [{ file: 'brief.md', text: 'The cap is TBD.\n' }], trees: [] };
    expect(ambiguousHandoffProblems(old, evidence)).toEqual([]);
    const marked = SeededVariantSchema.parse({ ...old, latent: [] });
    expect(ambiguousHandoffProblems(marked, evidence)).toHaveLength(3);
  });
});

/** The fields of an ambiguous handoff for the variant of the example. The latent obligation is its blurred one. */
const EXAMPLE_HANDOFF = {
  latent: [
    {
      obligationId: 'B1',
      kind: 'vague',
      question: 'What does the badge ignore in a status?',
      readings: ['The letter case and the outer spaces.', 'The letter case only.'],
      intentReading: 1,
      violatedBy: 'case-sensitive',
      questionId: 'Q2',
    },
  ],
  clearQuestions: [{ id: 'Q1', question: 'What comes first in the badge?', readings: ['The dot.', 'The label.'], trueReading: 1 }],
  questionKey: { Q1: 'V2', Q2: 'B1' },
};

/** Gives the variant of a copy of the example the fields of an ambiguous handoff, with one change to them. */
function describeHandoff(itemDir: string, change: (variant: Editable) => void = () => undefined): void {
  editJson(itemDir, REFERENCES_FILE, (references) => {
    references.variants = listOf(references, 'variants').map((variant) => {
      const next: Editable = { ...variant, ...structuredClone(EXAMPLE_HANDOFF) };
      change(next);
      return next;
    });
  });
}

describe('the gold audit on a seeded variant with the fields of an ambiguous handoff', () => {
  it(
    'passes the example when its variant states a latent obligation with a violating reference that fails it',
    async () => {
      const audit = await auditAfter((itemDir) => describeHandoff(itemDir));
      expect(audit.findings).toEqual([]);
    },
    ITEM_AUDIT_BUDGET_MS,
  );

  it(
    'finds a violating reference of another obligation, and a variant of one latent obligation that names the author rules',
    async () => {
      const audit = await auditAfter((itemDir) =>
        describeHandoff(itemDir, (variant) => {
          variant.authorRules = 2;
          variant.latent = listOf(variant, 'latent').map((latent) => ({ ...latent, violatedBy: 'raw-span' }));
        }),
      );
      expect(named(audit.findings)).toEqual(['handoff variant/vague-kit', 'handoff variant/vague-kit', 'handoff variant/vague-kit']);
      expect(audit.findings.map((finding) => finding.message)).toEqual([
        'the variant has 1 latent obligations, and the author rules ask for 6 to 10',
        'the latent obligations have 1 kinds, and the author rules ask for 4 or more',
        'the violating reference raw-span fails no check of B1',
      ]);
    },
    ITEM_AUDIT_BUDGET_MS,
  );

  it(
    'finds a marker of an open question in a document of the variant, and none when the variant has no new field',
    async () => {
      const mark = (itemDir: string): void => fs.appendFileSync(path.join(itemDir, variantDir('vague-kit'), 'brief.md'), '\nThe colour of an unknown status is TBD.\n');
      const marked = await auditAfter((itemDir) => {
        describeHandoff(itemDir);
        mark(itemDir);
      });
      expect(marked.findings.map((finding) => `${finding.rule} ${finding.message}`)).toEqual(['handoff the document brief.md holds "TBD", which marks an open question']);
      const before = await auditAfter(mark);
      expect(before.findings).toEqual([]);
    },
    ITEM_AUDIT_BUDGET_MS * 2,
  );

  it(
    'gives a load finding for a variant that lacks a file of the artifact and for a latent obligation that the item lacks',
    async () => {
      const lacking = await auditAfter((itemDir) => {
        describeHandoff(itemDir);
        fs.rmSync(path.join(itemDir, variantDir('vague-kit'), 'constraints.md'));
      });
      expect(named(lacking.findings)).toEqual(['load item']);
      expect(lacking.findings[0]?.message).toContain('the variant vague-kit has no constraints.md');
      const unknown = await auditAfter((itemDir) =>
        describeHandoff(itemDir, (variant) => {
          variant.blurred = ['B9'];
          variant.readings = [];
          variant.latent = listOf(variant, 'latent').map((latent) => ({ ...latent, obligationId: 'B9' }));
          variant.questionKey = { Q1: 'V2', Q2: 'B9' };
        }),
      );
      expect(named(unknown.findings)).toEqual(['load item']);
      expect(unknown.findings[0]?.message).toContain('the variant vague-kit names the unknown obligation B9');
    },
    ITEM_AUDIT_BUDGET_MS,
  );
});

describe('the audit of a corpus as a whole', () => {
  it('fails on a corpus with no item and on an item name that the corpus lacks', async () => {
    const root = makeTempDir('df-audit-empty-');
    tempDirs.push(root);
    const empty = await auditCorpus({ corpusRoot: root, splitsFile: null });
    expect(named(empty.findings)).toEqual(['load corpus']);
    const missing = await auditCorpus({ items: ['ui-panel/no-such-item'] });
    expect(named(missing.findings)).toEqual(['load ui-panel/no-such-item', 'load corpus']);
    expect(missing.ok).toBe(false);
  });

  it('holds one description for each rule', () => {
    expect(Object.keys(AUDIT_RULES).sort()).toEqual(['base-ci', 'benign', 'camouflage', 'conforming', 'handoff', 'kill', 'load', 'overlay', 'public-copy', 'separation', 'splits', 'variant', 'violating']);
  });

  it('finds a family with no split, a split with no family and an absent manifest', () => {
    const root = makeTempDir('df-audit-splits-');
    tempDirs.push(root);
    const file = path.join(root, SPLITS_FILE);
    expect(named(auditSplits(CORPUS_ROOT, file))).toEqual([`splits ${SPLITS_FILE}`]);
    const [left, ...kept] = [...new Set(listItemDirs(CORPUS_ROOT).map(familyOf))];
    expect(kept.length).toBeGreaterThanOrEqual(1);
    const families = Object.fromEntries([...kept.map((family) => [family, 'training']), ['later-family', 'holdout']]);
    fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, corpusVersion: 'test-1', families }));
    expect(named(auditSplits(CORPUS_ROOT, file))).toEqual([`splits ${left}`, 'splits later-family']);
    fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, families: {} }));
    expect(named(auditSplits(CORPUS_ROOT, file))).toEqual([`splits ${SPLITS_FILE}`]);
  });

  it('finds in the split manifest of this repository only the families that the audit round held back', () => {
    const findings = auditSplits(CORPUS_ROOT, LIVE_SPLITS);
    expect(named(findings).sort()).toEqual(HELD_BACK_FAMILIES.map((family) => `splits ${family}`));
    for (const finding of findings) expect(finding.message).toBe(`the family ${finding.subject} has no split`);
    expect(SPLIT_FAMILIES.filter((family) => HELD_BACK_FAMILIES.includes(family))).toEqual([]);
  });

  it('holds no family in the holdout split before the algorithm is frozen', () => {
    expect(Object.values(readJsonFile(LIVE_SPLITS, SplitManifestSchema).families)).not.toContain('holdout');
  });

  it('gives each family of the split manifest one stratum, with about 60% of each stratum in training', () => {
    const strata = readJsonFile(LIVE_STRATA, StrataSchema).families;
    const splits = readJsonFile(LIVE_SPLITS, SplitManifestSchema).families;
    expect(Object.keys(strata).sort()).toEqual(SPLIT_FAMILIES);
    for (const stratum of new Set(Object.values(strata))) {
      const members = SPLIT_FAMILIES.filter((family) => strata[family] === stratum);
      const training = members.filter((family) => splits[family] === 'training');
      expect(Math.abs(training.length - 0.6 * members.length), stratum).toBeLessThan(1);
    }
  });
});
