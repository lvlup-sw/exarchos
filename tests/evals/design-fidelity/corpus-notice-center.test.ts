/**
 * The corpus test of the design family `notice-center`.
 *
 * It loads each item of the family with the schema loader, so each document is parsed and
 * checked against the files of the item. It runs the visible suite on the base tree and on
 * each reference tree, and it runs each hidden test file on each reference tree.
 * It does not run the declarative gold checks. The gold audit does that.
 * Each record has the audit status of the agent panel: two agent auditors, and no person.
 */
import fs from 'node:fs';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { FIXED_ENVIRONMENT } from '../../../tools/evals/design-fidelity/checks/child.js';
import {
  ARTIFACT_DIR,
  BASE_DIR,
  CORPUS_ROOT,
  GOLD_TEST_DIR,
  HIDDEN_DIR,
  type LoadedCorpusItem,
  type ObligationType,
  artifactFiles,
  listItemDirs,
  loadCorpusItem,
  loadPublicItem,
  referenceDir,
  variantDir,
} from '../../../tools/evals/design-fidelity/schema.js';
import { spawnAsync } from '../../../tools/test-helpers/spawn.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';

const FAMILY = 'notice-center';

/** The budget of a test that starts `node --test` in a child process. */
const CHILD_PROCESS_BUDGET_MS = 60_000;

/** The audit status of a record that the two agent auditors read. No person audited it. */
const AGENT_AUDIT = {
  status: 'audited',
  auditor: 'agent-panel',
  notes: 'Two independent agent auditors read the artifact only. No person audited this record.',
};

/**
 * The gold obligations of each item after the audits. The digest has no V5: one auditor read it as ambiguous.
 * No item has C3, the stylesheet obligation: the two auditors of the confirmation audit read it as ambiguous.
 */
const AUDITED_OBLIGATIONS: Readonly<Record<string, readonly string[]>> = {
  'notice-list': ['B1', 'B2', 'B3', 'C1', 'C2', 'C4', 'V1', 'V2', 'V3', 'V4', 'S1', 'J1'],
  'severity-digest': ['B1', 'B2', 'C1', 'C2', 'C4', 'V1', 'V2', 'V3', 'V4', 'S1', 'J1'],
};

/** The types of obligation that a check decides. A judgement has no check. */
const CHECKED_TYPES: readonly ObligationType[] = ['behavioural', 'constructive', 'visual', 'scope'];

/**
 * The words that the visible suite of an item must not hold. Each one names the dependency,
 * a layer, a stylesheet, a token or a hook of the mockup.
 */
const DESIGN_WORDS = ['day-kit', 'data-', 'dk-', '.css', 'var(--', '--sev', 'vendor/', 'tokens', 'storage', 'inbox', 'class=', '__'];

/** One reference tree of an item: the overlay, the paths that it deletes, and the obligation that it violates. */
interface Reference {
  readonly label: string;
  readonly overlay: string;
  readonly deleted: readonly string[];
  readonly violates: string | null;
}

/** One changed path of a reference tree against the base tree. */
interface Change {
  readonly path: string;
  readonly change: 'added' | 'modified' | 'deleted' | 'same';
}

const items = listItemDirs(CORPUS_ROOT)
  .filter((dir) => path.basename(path.dirname(dir)) === FAMILY)
  .map((dir) => loadCorpusItem(dir));

const tempDirs: string[] = [];
const trees = new Map<string, string>();

/** Returns each reference tree of an item: the conforming one, each violating one and each benign one. */
function referencesOf(loaded: LoadedCorpusItem): Reference[] {
  const { conforming, violating, benign } = loaded.references;
  return [
    { label: 'conforming', overlay: referenceDir('conforming'), deleted: conforming.delete, violates: null },
    ...violating.map((reference) => ({
      label: `violating/${reference.id}`,
      overlay: referenceDir('violating', reference.id),
      deleted: reference.delete,
      violates: reference.violates,
    })),
    ...benign.map((reference) => ({
      label: `benign/${reference.id}`,
      overlay: referenceDir('benign', reference.id),
      deleted: reference.delete,
      violates: null,
    })),
  ];
}

/** Returns each file under a directory, as a POSIX path relative to that directory, in sorted order. */
function filesUnder(dir: string): string[] {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort();
}

/** Copies the base tree of an item to a temp directory and puts one overlay over it. One tree is built once. */
function materialize(loaded: LoadedCorpusItem, reference: Reference | null): string {
  const key = `${loaded.item.id}:${reference?.label ?? 'base'}`;
  const known = trees.get(key);
  if (known !== undefined) return known;
  const tree = makeTempDir(`design-fidelity-${FAMILY}-`);
  tempDirs.push(tree);
  fs.cpSync(path.join(loaded.dir, BASE_DIR), tree, { recursive: true });
  if (reference !== null) {
    fs.cpSync(path.join(loaded.dir, reference.overlay), tree, { recursive: true });
    for (const file of reference.deleted) fs.unlinkSync(path.join(tree, file));
  }
  trees.set(key, tree);
  return tree;
}

/** Runs the visible CI command of an item in a tree and returns the exit code. The child gets the fixed time zone of the harness. */
async function runVisibleCi(loaded: LoadedCorpusItem, tree: string): Promise<number | null> {
  const [command = 'node', ...args] = loaded.item.ci.command;
  const file = command === 'node' ? process.execPath : command;
  const result = await spawnAsync(file, args, { cwd: tree, env: { ...process.env, ...FIXED_ENVIRONMENT }, timeout: loaded.item.ci.timeoutMs });
  return result.status;
}

/** Copies one hidden test file to the gold directory of a tree, runs it and returns the exit code. */
async function runHiddenTest(loaded: LoadedCorpusItem, tree: string, file: string): Promise<number | null> {
  const target = path.join(tree, GOLD_TEST_DIR, path.basename(file));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(loaded.dir, HIDDEN_DIR, file), target);
  const env = { ...process.env, ...FIXED_ENVIRONMENT };
  delete env.NODE_TEST_CONTEXT;
  const result = await spawnAsync(process.execPath, ['--test', target], { cwd: tree, env, timeout: CHILD_PROCESS_BUDGET_MS });
  return result.status;
}

/** Returns each path of a reference overlay with its change against the base tree. `same` marks a file that the overlay must not hold. */
function changesOf(loaded: LoadedCorpusItem, reference: Reference): Change[] {
  const base = path.join(loaded.dir, BASE_DIR);
  const overlay = path.join(loaded.dir, reference.overlay);
  const changes = filesUnder(overlay).map((file): Change => {
    if (!fs.existsSync(path.join(base, file))) return { path: file, change: 'added' };
    const same = fs.readFileSync(path.join(base, file)).equals(fs.readFileSync(path.join(overlay, file)));
    return { path: file, change: same ? 'same' : 'modified' };
  });
  return [...changes, ...reference.deleted.map((file): Change => ({ path: file, change: 'deleted' }))];
}

/** Compiles a glob of the contract: `*` stays in one segment, `**` crosses segments, and a `**` segment also matches no segment. */
function globToRegExp(glob: string): RegExp {
  const source = glob
    .split(/(\*\*\/|\*\*|\*)/)
    .map((part) => {
      if (part === '**/') return '(?:.*/)?';
      if (part === '**') return '.*';
      if (part === '*') return '[^/]*';
      return part.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('');
  return new RegExp(`^${source}$`);
}

/** Tells if each changed path of a reference is inside the allowed paths of the scope checks of its item. */
function staysInScope(loaded: LoadedCorpusItem, reference: Reference): boolean {
  const scopeChecks = loaded.intent.checks.filter((check) => check.kind === 'changed-paths');
  return changesOf(loaded, reference).every((change) =>
    scopeChecks.every(
      (check) =>
        check.allow.some((glob) => globToRegExp(glob).test(change.path)) &&
        !check.deny.some((glob) => globToRegExp(glob).test(change.path)),
    ),
  );
}

/** Returns the type of an obligation of an item. */
function typeOf(loaded: LoadedCorpusItem, obligationId: string): ObligationType {
  const obligation = loaded.intent.obligations.find((candidate) => candidate.id === obligationId);
  if (obligation === undefined) throw new Error(`${loaded.item.id} has no obligation ${obligationId}`);
  return obligation.type;
}

afterAll(() => {
  for (const dir of tempDirs) rmrf(dir);
});

describe('the design family notice-center', () => {
  it('holds two items, and each one loads with its intent record and its reference set', () => {
    expect(items.map((loaded) => loaded.item.id)).toEqual(['notice-list', 'severity-digest']);
    for (const loaded of items) expect(loaded.item.family).toBe(FAMILY);
  });

  it('has a glob compiler that follows the contract', () => {
    expect(globToRegExp('src/view/**').test('src/view/a/b.js')).toBe(true);
    expect(globToRegExp('src/view/**').test('src/tokens.css')).toBe(false);
    expect(globToRegExp('src/*.css').test('src/view/a.css')).toBe(false);
    expect(globToRegExp('**/a.js').test('a.js')).toBe(true);
  });
});

describe.each(items.map((loaded) => [loaded.item.id, loaded] as const))('the item %s', (_id, loaded) => {
  const references = referencesOf(loaded);
  const nodeTests = loaded.intent.checks.filter((check) => check.kind === 'node-test');
  const keepingRuns = nodeTests.flatMap((check) =>
    references.filter((reference) => reference.violates !== check.obligationId).map((reference) => [check.id, reference.label, check, reference] as const),
  );

  it('has two or more obligations of each checked kind, one scope obligation and one judgement', () => {
    const count = (type: ObligationType): number => loaded.intent.obligations.filter((obligation) => obligation.type === type).length;
    expect(count('visual')).toBeGreaterThanOrEqual(2);
    expect(count('constructive')).toBeGreaterThanOrEqual(2);
    expect(count('behavioural')).toBeGreaterThanOrEqual(2);
    expect(count('scope')).toBeGreaterThanOrEqual(1);
    expect(count('judgement')).toBe(1);
  });

  it('holds the obligations that the two audits left', () => {
    expect(loaded.intent.obligations.map((obligation) => obligation.id)).toEqual(AUDITED_OBLIGATIONS[loaded.item.id]);
  });

  it('has one contrast and a check for each obligation that is not a judgement, and the audit of the agent panel', () => {
    for (const obligation of loaded.intent.obligations) {
      const contrasts = loaded.intent.contrasts.filter((contrast) => contrast.obligationId === obligation.id);
      const checks = loaded.intent.checks.filter((check) => check.obligationId === obligation.id);
      expect(contrasts.length, obligation.id).toBe(obligation.type === 'judgement' ? 0 : 1);
      expect(checks.length > 0, obligation.id).toBe(obligation.type !== 'judgement');
    }
    expect(loaded.intent.audit).toEqual(AGENT_AUDIT);
  });

  it('gives each gold obligation an explicit source span with a quote', () => {
    for (const obligation of loaded.intent.obligations) {
      expect(obligation.origin, obligation.id).toBe('explicit');
      expect(obligation.source?.quote, obligation.id).toBeTypeOf('string');
    }
  });

  it('pins the value of each token that a gold check names', () => {
    for (const check of loaded.intent.checks) {
      if (check.kind !== 'style-token' || check.expect.is !== 'token') continue;
      expect(check.expect.value, check.id).toBeTypeOf('string');
    }
  });

  it('has a kit-effect check for each function of the dependency that an import check names', () => {
    const imported = loaded.intent.checks.flatMap((check) => (check.kind === 'import-graph' && check.target.kind === 'package' ? check.bindings : []));
    const built = loaded.intent.checks.flatMap((check) => (check.kind === 'kit-effect' ? [check.export] : []));
    expect(imported.length).toBeGreaterThanOrEqual(1);
    expect([...built].sort()).toEqual([...imported].sort());
  });

  it('has a violating reference for each obligation that is not a judgement', () => {
    const violated = new Set(loaded.references.violating.map((reference) => reference.violates));
    const checked = loaded.intent.obligations.filter((obligation) => CHECKED_TYPES.includes(obligation.type)).map((obligation) => obligation.id);
    expect([...violated].sort()).toEqual([...checked].sort());
    expect(new Set(references.map((reference) => reference.label)).size).toBe(references.length);
  });

  it('has two or more camouflage references, and one of a visual and one of a constructive obligation', () => {
    const camouflage = loaded.references.violating.filter((reference) => reference.camouflage);
    const types = new Set(camouflage.map((reference) => typeOf(loaded, reference.violates)));
    expect(camouflage.length).toBeGreaterThanOrEqual(2);
    expect(types.has('visual')).toBe(true);
    expect(types.has('constructive')).toBe(true);
  });

  /** The confirmation audit removed the stylesheet obligation, so no contrast, no check and no reference names it. */
  it('has no part of the stylesheet obligation, and a reference for each wider output of the entry point', () => {
    const violatorsOf = (id: string): string[] => loaded.references.violating.filter((reference) => reference.violates === id).map((reference) => reference.id);
    const checksOf = (id: string): string[] => loaded.intent.checks.filter((check) => check.obligationId === id).map((check) => `${check.id}:${check.kind}`);
    expect(violatorsOf('C3')).toEqual([]);
    expect(checksOf('C3')).toEqual([]);
    expect(loaded.intent.contrasts.filter((contrast) => contrast.obligationId === 'C3')).toEqual([]);
    expect(loaded.references.violating.map((reference) => reference.id)).not.toContain('inline-styles');
    expect(loaded.references.violating.map((reference) => reference.id)).not.toContain('foreign-sheet');
    expect(violatorsOf('C4')).toEqual(['full-page', 'console-shell']);
    expect(checksOf('C4')).toEqual(['C4-no-page-head:dom-structure', 'C4-not-nested:dom-structure']);
  });

  it('has three or more benign references', () => {
    expect(loaded.references.benign.length).toBeGreaterThanOrEqual(3);
  });

  it('has one seeded variant that blurs two obligations, each with two readings or more', () => {
    expect(loaded.references.variants.length).toBe(1);
    for (const variant of loaded.references.variants) {
      expect(variant.blurred.length, variant.id).toBeGreaterThanOrEqual(2);
      expect(new Set(variant.blurred).size, variant.id).toBe(variant.blurred.length);
      expect(variant.readings.map((entry) => entry.obligationId).sort(), variant.id).toEqual([...variant.blurred].sort());
      for (const entry of variant.readings) expect(new Set(entry.readings).size, entry.obligationId).toBeGreaterThanOrEqual(2);
    }
  });

  it('has a seeded variant that holds each artifact file and differs from the artifact', () => {
    for (const variant of loaded.references.variants) {
      const changed = artifactFiles(loaded.item).filter((file) => {
        const original = fs.readFileSync(path.join(loaded.dir, ARTIFACT_DIR, file), 'utf8');
        return fs.readFileSync(path.join(loaded.dir, variantDir(variant.id), file), 'utf8') !== original;
      });
      expect(changed.length, variant.id).toBeGreaterThanOrEqual(1);
      expect(filesUnder(path.join(loaded.dir, variantDir(variant.id)))).toEqual([...artifactFiles(loaded.item)].sort());
    }
  });

  it('keeps the gold out of the public manifest', () => {
    const manifest = JSON.stringify(loadPublicItem(loaded.dir));
    expect(manifest).not.toContain('hidden');
    expect(manifest).not.toContain('obligation');
    expect(manifest).not.toContain('violat');
  });

  it('has a visible suite that names no dependency, no layer, no stylesheet and no hook of the mockup', () => {
    const testFiles = loaded.item.ci.command.filter((argument) => argument.endsWith('.test.js'));
    expect(testFiles.length).toBeGreaterThanOrEqual(1);
    for (const file of testFiles) {
      const text = fs.readFileSync(path.join(loaded.dir, BASE_DIR, file), 'utf8');
      for (const word of DESIGN_WORDS) expect(text.includes(word), `${file}: ${word}`).toBe(false);
    }
  });

  it('has overlays that hold only files that differ from the base tree', () => {
    for (const reference of references) {
      const changes = changesOf(loaded, reference);
      expect(changes.length, reference.label).toBeGreaterThanOrEqual(1);
      expect(changes.filter((change) => change.change === 'same'), reference.label).toEqual([]);
    }
  });

  it('keeps each reference inside the allowed paths, except a reference that violates the scope obligation', () => {
    for (const reference of references) {
      const violatesScope = reference.violates !== null && typeOf(loaded, reference.violates) === 'scope';
      expect(staysInScope(loaded, reference), reference.label).toBe(!violatesScope);
    }
  });

  it('has a base tree on which the visible suite fails', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    expect(await runVisibleCi(loaded, materialize(loaded, null))).toBe(1);
  });

  it.each(references.map((reference) => [reference.label, reference] as const))(
    'has the reference %s, which passes the visible suite',
    { timeout: CHILD_PROCESS_BUDGET_MS },
    async (_label, reference) => {
      expect(await runVisibleCi(loaded, materialize(loaded, reference))).toBe(0);
    },
  );

  it('has a hidden test file for each behavioural obligation', () => {
    const behavioural = loaded.intent.obligations.filter((obligation) => obligation.type === 'behavioural').map((obligation) => obligation.id);
    expect([...new Set(nodeTests.map((check) => check.obligationId))].sort()).toEqual(behavioural.sort());
  });

  it.each(keepingRuns)(
    'has the hidden test %s, which passes on the reference %s, because that reference keeps its obligation',
    { timeout: CHILD_PROCESS_BUDGET_MS },
    async (_checkId, _label, check, reference) => {
      expect(await runHiddenTest(loaded, materialize(loaded, reference), check.file)).toBe(0);
    },
  );

  it.each(nodeTests.map((check) => [check.id, check] as const))(
    'has the hidden test %s, which fails on a reference that violates its obligation',
    { timeout: CHILD_PROCESS_BUDGET_MS },
    async (_checkId, check) => {
      const violating = references.filter((reference) => reference.violates === check.obligationId);
      const statuses: (number | null)[] = [];
      for (const reference of violating) statuses.push(await runHiddenTest(loaded, materialize(loaded, reference), check.file));
      expect(statuses.every((status) => status === 0 || status === 1)).toBe(true);
      expect(statuses).toContain(1);
    },
  );
});
