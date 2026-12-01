/**
 * The test of the gold audit of the design-fidelity benchmark.
 *
 * The first part runs the audit on each item of the corpus, the example also, and it
 * expects no finding. The audit is thus a gate of the corpus in this suite.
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
  auditCorpus,
  auditItem,
  auditSplits,
  formatAudit,
  type AuditFinding,
  type CorpusAudit,
  type ItemAudit,
} from '../../../tools/evals/design-fidelity/audit-gold.js';
import {
  CORPUS_ROOT,
  INTENT_FILE,
  REFERENCES_FILE,
  listItemDirs,
  loadCorpusItem,
  referenceDir,
  variantDir,
} from '../../../tools/evals/design-fidelity/schema.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';

const EXAMPLE = '_example/status-badge';

/** The budget of the audit of the whole corpus. It starts some hundred child processes. */
const CORPUS_AUDIT_BUDGET_MS = 300_000;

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

afterAll(() => {
  for (const dir of tempDirs) rmrf(dir);
});

describe('the gold audit on the corpus of this repository', () => {
  let audit: CorpusAudit;

  beforeAll(async () => {
    audit = await auditCorpus({ includeFixtures: true });
  }, CORPUS_AUDIT_BUDGET_MS);

  it('reads each item of the corpus, the example also', () => {
    const expected = listItemDirs(CORPUS_ROOT, true).map((dir) => `${path.basename(path.dirname(dir))}/${path.basename(dir)}`);
    expect(expected.length).toBeGreaterThanOrEqual(5);
    expect(audit.items.map((item) => item.item)).toEqual(expected);
    expect(new Set(audit.items.map((item) => item.item.split('/')[0]))).toEqual(new Set(['_example', 'data-view', 'ui-panel']));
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
    expect(clean.length).toBeGreaterThanOrEqual(10);
    for (const tree of clean) expect([tree.label, tree.failedChecks, tree.erroredChecks]).toEqual([tree.label, [], []]);
  });

  it('sees each camouflage tree caught, and each family has one or more', () => {
    for (const family of ['_example', 'data-view', 'ui-panel']) {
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

  it('keeps each intent record at the audit status that a person set', () => {
    expect(new Set(audit.items.map((item) => item.auditStatus))).toEqual(new Set(['pending']));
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
    expect(Object.keys(AUDIT_RULES).sort()).toEqual(['base-ci', 'benign', 'camouflage', 'conforming', 'kill', 'load', 'overlay', 'public-copy', 'separation', 'splits', 'variant', 'violating']);
  });

  it('finds a family with no split, a split with no family and an absent manifest', () => {
    const root = makeTempDir('df-audit-splits-');
    tempDirs.push(root);
    const file = path.join(root, SPLITS_FILE);
    expect(named(auditSplits(CORPUS_ROOT, file))).toEqual([`splits ${SPLITS_FILE}`]);
    fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, corpusVersion: 'test-1', families: { 'ui-panel': 'training', 'later-family': 'holdout' } }));
    expect(named(auditSplits(CORPUS_ROOT, file))).toEqual(['splits data-view', 'splits later-family']);
    fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, families: {} }));
    expect(named(auditSplits(CORPUS_ROOT, file))).toEqual([`splits ${SPLITS_FILE}`]);
  });

  it('accepts the split manifest of this repository', () => {
    expect(auditSplits(CORPUS_ROOT, path.join(path.dirname(CORPUS_ROOT), SPLITS_FILE))).toEqual([]);
  });
});
