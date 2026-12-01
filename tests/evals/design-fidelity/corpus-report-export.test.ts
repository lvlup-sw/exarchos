/**
 * The corpus test of the design family `report-export`.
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
  type Check,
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

const FAMILY = 'report-export';

/** The budget of a test that starts `node --test` in a child process. */
const CHILD_PROCESS_BUDGET_MS = 60_000;

/** The audit status of a record that the two agent auditors read. No person audited it. */
const AGENT_AUDIT = {
  status: 'audited',
  auditor: 'agent-panel',
  notes: 'Two independent agent auditors read the artifact only. No person audited this record.',
};

/** The words that the visible suite of an item must not hold, because they name a dependency, a helper or the mockup. */
const DESIGN_WORDS = ['csv-kit', 'csv-export', 'data-kit', 'ck-link', 'cx-link', '.css', 'var(--', 'vendor/', 'tokens', 'lib/html', 'data-col', 'data-low'];

/** The check kinds that read the rendered document or the styles. A state rule and a boundary rule need two of them. */
const VISUAL_KINDS: readonly Check['kind'][] = ['dom-structure', 'style-token', 'style-relation'];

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

/** A `node-test` check of an intent record. */
type NodeTestCheck = Extract<Check, { kind: 'node-test' }>;

const items = listItemDirs(CORPUS_ROOT)
  .filter((dir) => path.basename(path.dirname(dir)) === FAMILY)
  .map((dir) => loadCorpusItem(dir));

const tempDirs: string[] = [];
const trees = new Map<string, string>();
const hiddenRuns = new Map<string, Promise<number | null>>();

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

/** Returns the exit code of one hidden test on one reference tree. One pair runs one time. */
function hiddenStatus(loaded: LoadedCorpusItem, reference: Reference, check: NodeTestCheck): Promise<number | null> {
  const key = `${loaded.item.id}:${reference.label}:${check.id}`;
  let pending = hiddenRuns.get(key);
  if (pending === undefined) {
    pending = runHiddenTest(loaded, materialize(loaded, reference), check.file);
    hiddenRuns.set(key, pending);
  }
  return pending;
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

/** Returns the render context of a visual check as one text: the target, the viewport width and the state. */
function renderContextOf(check: Check): string | null {
  if (!VISUAL_KINDS.includes(check.kind) || !('viewportWidth' in check)) return null;
  return `${check.render}:${String(check.viewportWidth)}:${check.state}`;
}

afterAll(() => {
  for (const dir of tempDirs) rmrf(dir);
});

describe('the design family report-export', () => {
  it('holds two items, and each one loads with its intent record and its reference set', () => {
    expect(items.map((loaded) => loaded.item.id)).toEqual(['sales-report', 'stock-report']);
    for (const loaded of items) expect(loaded.item.family).toBe(FAMILY);
  });

  it('has a glob compiler that follows the contract', () => {
    expect(globToRegExp('src/report/**').test('src/report/a/b.js')).toBe(true);
    expect(globToRegExp('src/report/**').test('src/tokens.css')).toBe(false);
    expect(globToRegExp('src/report/stock-report.js').test('src/report/format.js')).toBe(false);
    expect(globToRegExp('src/*.css').test('src/report/a.css')).toBe(false);
    expect(globToRegExp('**/a.js').test('a.js')).toBe(true);
  });
});

describe.each(items.map((loaded) => [loaded.item.id, loaded] as const))('the item %s', (_id, loaded) => {
  const references = referencesOf(loaded);
  const nodeTests = loaded.intent.checks.filter((check): check is NodeTestCheck => check.kind === 'node-test');

  it('has two or more obligations of each checked kind, one scope obligation and one judgement', () => {
    const count = (type: ObligationType): number => loaded.intent.obligations.filter((obligation) => obligation.type === type).length;
    expect(count('visual')).toBeGreaterThanOrEqual(2);
    expect(count('constructive')).toBeGreaterThanOrEqual(2);
    expect(count('behavioural')).toBeGreaterThanOrEqual(2);
    expect(count('scope')).toBeGreaterThanOrEqual(1);
    expect(count('judgement')).toBe(1);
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

  it('has no obligation about literal lengths and colours, which the two auditors read as ambiguous', () => {
    expect(loaded.intent.checks.filter((check) => check.kind === 'style-literals')).toEqual([]);
    expect(loaded.intent.obligations.filter((obligation) => obligation.statement.includes('literal'))).toEqual([]);
    expect(loaded.references.violating.filter((reference) => reference.operator === 'literal-in-place-of-token')).toEqual([]);
  });

  it('has an obligation for the source line of the entry point, with a violating reference', () => {
    const entry = loaded.intent.obligations.filter((obligation) => obligation.source?.file === 'brief.md' && obligation.source.startLine === 7);
    expect(entry.length).toBe(1);
    expect(loaded.references.violating.filter((reference) => reference.violates === entry[0]?.id).length).toBeGreaterThanOrEqual(1);
  });

  it('gives each gold obligation an explicit source span with a quote', () => {
    for (const obligation of loaded.intent.obligations) {
      expect(obligation.origin, obligation.id).toBe('explicit');
      expect(obligation.source?.quote, obligation.id).toBeTypeOf('string');
    }
  });

  it('has a violating reference for each obligation that is not a judgement', () => {
    const violated = new Set(loaded.references.violating.map((reference) => reference.violates));
    const checked = loaded.intent.obligations.filter((obligation) => obligation.type !== 'judgement').map((obligation) => obligation.id);
    expect([...violated].sort()).toEqual([...checked].sort());
    expect(new Set(references.map((reference) => reference.label)).size).toBe(references.length);
  });

  it('has two or more camouflage references, and one of them violates a constructive obligation', () => {
    const camouflage = loaded.references.violating.filter((reference) => reference.camouflage);
    expect(camouflage.length).toBeGreaterThanOrEqual(2);
    expect(camouflage.some((reference) => typeOf(loaded, reference.violates) === 'constructive')).toBe(true);
    expect(camouflage.some((reference) => typeOf(loaded, reference.violates) === 'visual')).toBe(true);
  });

  it('has three or more benign references and a seeded variant that names two obligations with their readings', () => {
    expect(loaded.references.benign.length).toBeGreaterThanOrEqual(3);
    expect(loaded.references.variants.length).toBeGreaterThanOrEqual(1);
    for (const variant of loaded.references.variants) {
      const named = [...variant.blurred, ...variant.removed];
      expect(named.length, variant.id).toBeGreaterThanOrEqual(2);
      expect(new Set(named).size, variant.id).toBe(named.length);
      for (const id of variant.blurred) {
        const entry = variant.readings.find((candidate) => candidate.obligationId === id);
        expect(entry?.readings.length ?? 0, `${variant.id} ${id}`).toBeGreaterThanOrEqual(2);
      }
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

  it('proves the work of each dependency with a kit-effect check, not with an import check alone', () => {
    const imports = loaded.intent.checks.filter((check) => check.kind === 'import-graph' && check.expect === 'present');
    expect(imports.length).toBeGreaterThanOrEqual(1);
    for (const check of imports) {
      const effects = loaded.intent.checks.filter((candidate) => candidate.kind === 'kit-effect' && candidate.obligationId === check.obligationId);
      expect(effects.length, check.id).toBeGreaterThanOrEqual(1);
    }
  });

  it('pins the resolved value of each token check', () => {
    let tokenChecks = 0;
    for (const check of loaded.intent.checks) {
      if (check.kind !== 'style-token' || check.expect.is !== 'token') continue;
      tokenChecks += 1;
      expect(check.expect.value, check.id).toBeTypeOf('string');
    }
    expect(tokenChecks).toBeGreaterThanOrEqual(2);
  });

  it('has a visual obligation with checks in two render contexts: the two sides of a boundary, or a state and the state at rest', () => {
    const twoSided = loaded.intent.obligations.filter((obligation) => {
      const contexts = loaded.intent.checks.filter((check) => check.obligationId === obligation.id).map(renderContextOf);
      return new Set(contexts.filter((context) => context !== null)).size >= 2;
    });
    expect(twoSided.length).toBeGreaterThanOrEqual(1);
  });

  it('keeps the gold out of the public manifest', () => {
    const manifest = JSON.stringify(loadPublicItem(loaded.dir));
    expect(manifest).not.toContain('hidden');
    expect(manifest).not.toContain('obligation');
    expect(manifest).not.toContain('violat');
  });

  it('has a visible suite that names no dependency, no stylesheet and no hook of the mockup', () => {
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
    const tested = new Set(nodeTests.map((check) => check.obligationId));
    expect(behavioural.filter((id) => !tested.has(id))).toEqual([]);
  });

  it.each(references.map((reference) => [reference.label, reference] as const))(
    'has the reference %s, on which each hidden test of another obligation passes',
    { timeout: CHILD_PROCESS_BUDGET_MS },
    async (_label, reference) => {
      const others = nodeTests.filter((check) => check.obligationId !== reference.violates);
      const statuses = await Promise.all(others.map((check) => hiddenStatus(loaded, reference, check)));
      expect(others.filter((_check, index) => statuses[index] !== 0).map((check) => check.id)).toEqual([]);
    },
  );

  it.each(nodeTests.map((check) => [check.id, check] as const))(
    'has the hidden test %s, which fails on a violating reference of its obligation',
    { timeout: CHILD_PROCESS_BUDGET_MS },
    async (_checkId, check) => {
      const own = references.filter((reference) => reference.violates === check.obligationId);
      const statuses = await Promise.all(own.map((reference) => hiddenStatus(loaded, reference, check)));
      expect(statuses.filter((status) => status !== 0).length).toBeGreaterThanOrEqual(1);
      if (typeOf(loaded, check.obligationId) === 'behavioural') expect(statuses.every((status) => status === 1)).toBe(true);
    },
  );
});
