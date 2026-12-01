/**
 * The corpus test of the design family `form-flow`.
 *
 * It loads each item of the family with the schema loader. The loader parses each document
 * and compares it with the files of the item. The suite then checks the counts that the
 * corpus plan asks for. It runs the visible suite on the base tree and on each reference tree.
 * It does not run the gold checks. The gold audit does that.
 *
 * Each record has the audit status of the agent panel: two agent auditors, and no person.
 */
import fs from 'node:fs';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { FIXED_ENVIRONMENT } from '../../../tools/evals/design-fidelity/checks/child.js';
import {
  ARTIFACT_DIR,
  BASE_DIR,
  CORPUS_ROOT,
  artifactFiles,
  listItemDirs,
  loadCorpusItem,
  loadPublicItem,
  referenceDir,
  variantDir,
  type LoadedCorpusItem,
  type ObligationType,
} from '../../../tools/evals/design-fidelity/schema.js';
import { spawnAsync } from '../../../tools/test-helpers/spawn.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';

const FAMILY = 'form-flow';

/** The budget of a test that starts `node --test` in a child process. */
const CHILD_PROCESS_BUDGET_MS = 60_000;

/** The audit status of a record that the two agent auditors read. No person audited it. */
const AGENT_AUDIT = {
  status: 'audited',
  auditor: 'agent-panel',
  notes: 'Two independent agent auditors read the artifact only. No person audited this record.',
};

/** The words of the mockup that the visible suite of an item must not hold. The names of the dependency come from the manifest. */
const DESIGN_WORDS = ['vendor/', '.css', 'var(--', 'data-kit', 'class=', 'aria-'];

/** The parts of the manifest of a base tree that name the dependency. */
const ManifestSchema = z.object({ dependencies: z.record(z.string(), z.string()), imports: z.record(z.string(), z.string()) });

/** One reference tree of an item: the overlay, the paths that it deletes, and the obligation that it violates. */
interface Reference {
  readonly label: string;
  readonly overlay: string;
  readonly deleted: readonly string[];
  readonly violates: string | null;
}

const items = listItemDirs(CORPUS_ROOT)
  .filter((dir) => path.basename(path.dirname(dir)) === FAMILY)
  .map((dir) => loadCorpusItem(dir));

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

/** Returns the text of a file, or null when the file is absent. */
function readOrNull(file: string): string | null {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

/** Copies the base tree of an item to a temp directory and puts one overlay over it. One tree is built one time. */
function materialize(loaded: LoadedCorpusItem, reference: Reference | null): string {
  const key = `${loaded.item.id}:${reference?.label ?? 'base'}`;
  const known = trees.get(key);
  if (known !== undefined) return known;
  const tree = makeTempDir(`design-fidelity-${FAMILY}-`);
  trees.set(key, tree);
  fs.cpSync(path.join(loaded.dir, BASE_DIR), tree, { recursive: true });
  if (reference !== null) {
    fs.cpSync(path.join(loaded.dir, reference.overlay), tree, { recursive: true });
    for (const file of reference.deleted) fs.unlinkSync(path.join(tree, file));
  }
  return tree;
}

/** Runs the visible CI command of an item in a tree and returns the exit code. The child gets the fixed time zone of the harness. */
async function runVisibleCi(loaded: LoadedCorpusItem, tree: string): Promise<number | null> {
  const [command = 'node', ...args] = loaded.item.ci.command;
  const file = command === 'node' ? process.execPath : command;
  const env = { ...process.env, ...FIXED_ENVIRONMENT };
  delete env.NODE_TEST_CONTEXT;
  const result = await spawnAsync(file, args, { cwd: tree, env, timeout: loaded.item.ci.timeoutMs });
  return result.status;
}

/** Returns the type of an obligation of an item. */
function typeOf(loaded: LoadedCorpusItem, obligationId: string): ObligationType {
  const obligation = loaded.intent.obligations.find((candidate) => candidate.id === obligationId);
  if (obligation === undefined) throw new Error(`${loaded.item.id} has no obligation ${obligationId}`);
  return obligation.type;
}

afterAll(() => {
  for (const tree of trees.values()) rmrf(tree);
});

describe('the design family form-flow', () => {
  it('holds two items, and each one loads with its intent record and its reference set', () => {
    expect(items.map((loaded) => loaded.item.id)).toEqual(['job-application', 'signup-wizard']);
    for (const loaded of items) expect(loaded.item.family).toBe(FAMILY);
  });
});

describe.each(items.map((loaded) => [loaded.item.id, loaded] as const))('the item %s', (_id, loaded) => {
  const { item, intent, references } = loaded;
  const all = referencesOf(loaded);
  const checked = intent.obligations.filter((obligation) => obligation.type !== 'judgement');

  it('has two or more obligations of each checked type, one scope obligation or more and one judgement', () => {
    const count = (type: ObligationType): number => intent.obligations.filter((obligation) => obligation.type === type).length;
    expect(count('visual')).toBeGreaterThanOrEqual(2);
    expect(count('constructive')).toBeGreaterThanOrEqual(2);
    expect(count('behavioural')).toBeGreaterThanOrEqual(2);
    expect(count('scope')).toBeGreaterThanOrEqual(1);
    expect(count('judgement')).toBe(1);
  });

  it('has one contrast and a check for each obligation that is not a judgement, and the audit of the agent panel', () => {
    for (const obligation of intent.obligations) {
      const contrasts = intent.contrasts.filter((contrast) => contrast.obligationId === obligation.id);
      const checks = intent.checks.filter((check) => check.obligationId === obligation.id);
      expect(contrasts.length, obligation.id).toBe(obligation.type === 'judgement' ? 0 : 1);
      expect(checks.length > 0, obligation.id).toBe(obligation.type !== 'judgement');
    }
    expect(intent.audit).toEqual(AGENT_AUDIT);
  });

  it('gives each gold obligation an explicit source span with a quote', () => {
    for (const obligation of intent.obligations) {
      expect(obligation.origin, obligation.id).toBe('explicit');
      expect(obligation.source?.quote, obligation.id).toBeTypeOf('string');
    }
  });

  it('pins the value of each token that a gold check names', () => {
    for (const check of intent.checks) {
      if (check.kind !== 'style-token' || check.expect.is !== 'token') continue;
      expect(check.expect.value, check.id).toBeTypeOf('string');
    }
  });

  it('has a kit-effect check for each dependency obligation', () => {
    const packageChecks = intent.checks.filter((check) => check.kind === 'import-graph' && check.target.kind === 'package' && check.expect === 'present');
    expect(packageChecks.length).toBeGreaterThanOrEqual(1);
    for (const check of packageChecks) {
      const effects = intent.checks.filter((candidate) => candidate.kind === 'kit-effect' && candidate.obligationId === check.obligationId);
      expect(effects.length, check.id).toBeGreaterThanOrEqual(1);
    }
  });

  it('has a violating reference for each obligation that is not a judgement, and two camouflage variants or more', () => {
    const violated = new Set(references.violating.map((reference) => reference.violates));
    expect([...violated].sort()).toEqual(checked.map((obligation) => obligation.id).sort());
    for (const reference of references.violating) expect(typeOf(loaded, reference.violates), reference.id).not.toBe('judgement');
    expect(references.violating.filter((reference) => reference.camouflage).length).toBeGreaterThanOrEqual(2);
  });

  it('has three benign references or more, and a seeded variant with two readings or more for each blurred obligation', () => {
    expect(references.benign.length).toBeGreaterThanOrEqual(3);
    expect(references.variants.length).toBeGreaterThanOrEqual(1);
    for (const variant of references.variants) {
      expect(variant.blurred.length + variant.removed.length, variant.id).toBeGreaterThanOrEqual(1);
      for (const id of variant.blurred) {
        const readings = variant.readings.find((entry) => entry.obligationId === id)?.readings ?? [];
        expect(readings.length, `${variant.id} ${id}`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('has a seeded variant that holds each artifact file and no other file, and differs from the artifact', () => {
    for (const variant of references.variants) {
      const dir = path.join(loaded.dir, variantDir(variant.id));
      expect(filesUnder(dir)).toEqual([...artifactFiles(item)].sort());
      const changed = artifactFiles(item).filter((file) => readOrNull(path.join(dir, file)) !== readOrNull(path.join(loaded.dir, ARTIFACT_DIR, file)));
      expect(changed.length, variant.id).toBeGreaterThanOrEqual(1);
    }
  });

  it('keeps the gold out of the public manifest', () => {
    const manifest = JSON.stringify(loadPublicItem(loaded.dir));
    for (const word of ['hidden', 'obligation', 'violat']) expect(manifest).not.toContain(word);
  });

  it('has a visible suite that names no dependency, no stylesheet and no hook of the mockup', () => {
    const manifest = ManifestSchema.parse(JSON.parse(fs.readFileSync(path.join(loaded.dir, BASE_DIR, 'package.json'), 'utf8')));
    const banned = [...Object.keys(manifest.dependencies), ...Object.keys(manifest.imports), ...DESIGN_WORDS];
    const suites = item.ci.command.filter((argument) => argument.endsWith('.test.js'));
    expect(suites.length).toBeGreaterThanOrEqual(1);
    for (const suite of suites) {
      const text = fs.readFileSync(path.join(loaded.dir, BASE_DIR, suite), 'utf8');
      for (const word of banned) expect(text.includes(word), `${suite}: ${word}`).toBe(false);
    }
  });

  it('has overlays that hold only files that differ from the base tree, and no two equal trees', () => {
    const seen = new Map<string, string>();
    for (const reference of all) {
      const files = filesUnder(path.join(loaded.dir, reference.overlay));
      expect(files.length + reference.deleted.length, reference.label).toBeGreaterThanOrEqual(1);
      const texts = files.map((file) => fs.readFileSync(path.join(loaded.dir, reference.overlay, file), 'utf8'));
      files.forEach((file, index) => {
        expect(texts[index] === readOrNull(path.join(loaded.dir, BASE_DIR, file)), `${reference.label}/${file}`).toBe(false);
      });
      const digest = JSON.stringify([files, texts, reference.deleted]);
      expect(seen.get(digest), reference.label).toBeUndefined();
      seen.set(digest, reference.label);
    }
  });

  it('has a base tree on which the visible suite fails', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    expect(await runVisibleCi(loaded, materialize(loaded, null))).toBe(1);
  });

  it.each(all.map((reference) => [reference.label, reference] as const))(
    'has the reference %s, which passes the visible suite',
    { timeout: CHILD_PROCESS_BUDGET_MS },
    async (_label, reference) => {
      expect(await runVisibleCi(loaded, materialize(loaded, reference))).toBe(0);
    },
  );
});
