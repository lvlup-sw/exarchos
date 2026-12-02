/**
 * The corpus test of the design family `settings-sync`.
 *
 * It loads each item of the family with the schema loader, so each document is parsed and
 * checked against the files of the item. It checks the counts that the corpus plan asks for.
 * It runs the visible suite on the base tree and on each reference tree, and it runs each
 * hidden test file on each reference tree. It does not run the declarative gold checks.
 * The gold audit does that.
 *
 * Two agent auditors read each record of this family, and no person did. Each audit status is
 * `audited` with the auditor `agent-panel`.
 *
 * Each item also has the ambiguous handoff of the second corpus revision. The test checks its
 * counts, its question key and its documents against the author rules.
 */
import fs from 'node:fs';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { FIXED_ENVIRONMENT } from '../../../tools/evals/design-fidelity/checks/child.js';
import { matchesAny } from '../../../tools/evals/design-fidelity/checks/glob.js';
import {
  AMBIGUOUS_AUTHOR_RULES,
  ARTIFACT_DIR,
  BASE_DIR,
  CORPUS_ROOT,
  GOLD_TEST_DIR,
  HIDDEN_DIR,
  LATENT_LIMITS,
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

const FAMILY = 'settings-sync';

/** The note of a record that two agent auditors read and no person audited. */
const AGENT_AUDIT_NOTE = 'Two independent agent auditors read the artifact only. No person audited this record.';

/** The id of the ambiguous handoff of each item. */
const AMBIGUOUS_VARIANT = 'ambiguous';

/** The smallest count of clear questions of an ambiguous handoff. */
const CLEAR_QUESTIONS = 6;

/** The count of questions that the blind audit of the ambiguous handoff of each item gets. */
const AUDIT_QUESTIONS: Readonly<Record<string, number>> = { 'backup-settings': 16, 'sync-preferences': 15 };

/** The texts that mark an open question. A document of an ambiguous handoff holds none of them. */
const OPEN_MARKERS = [/tbd/i, /TODO/, /to be decided/i, /open question/i, /\?\?/];

/** The budget of a test that starts `node --test` in child processes. */
const CHILD_PROCESS_BUDGET_MS = 120_000;

/** The words of the design that the visible suite of each item must not hold. The names of the packages come from the manifest. */
const DESIGN_WORDS = ['vendor/', '.css', 'var(--', 'tokens', 'data-kit', 'data-field', 'ik-'];

/** The parts of the manifest of a base tree that name its vendored packages. */
const ManifestSchema = z.object({ imports: z.record(z.string(), z.string()), dependencies: z.record(z.string(), z.string()) });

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

/** Copies the base tree of an item to a temp directory and puts one overlay over it. Each tree is built one time. */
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

/** Returns the environment of a child process: the fixed time zone of the harness, and no context of a parent test runner. */
function childEnvironment(): NodeJS.ProcessEnv {
  const env = { ...process.env, ...FIXED_ENVIRONMENT };
  delete env.NODE_TEST_CONTEXT;
  return env;
}

/** Runs the visible CI command of an item in a tree and returns the exit code. */
async function runVisibleCi(loaded: LoadedCorpusItem, tree: string): Promise<number | null> {
  const [command = 'node', ...args] = loaded.item.ci.command;
  const file = command === 'node' ? process.execPath : command;
  const result = await spawnAsync(file, args, { cwd: tree, env: childEnvironment(), timeout: loaded.item.ci.timeoutMs });
  return result.status;
}

/** Copies one hidden test file to the gold directory of a tree, runs it and returns the exit code. */
async function runHiddenTest(loaded: LoadedCorpusItem, tree: string, file: string): Promise<number | null> {
  const target = path.join(tree, GOLD_TEST_DIR, path.basename(file));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(loaded.dir, HIDDEN_DIR, file), target);
  const result = await spawnAsync(process.execPath, ['--test', target], { cwd: tree, env: childEnvironment(), timeout: CHILD_PROCESS_BUDGET_MS });
  return result.status;
}

/** Returns the paths that a reference changes against the base tree: each overlay file and each deleted path. */
function changedPathsOf(loaded: LoadedCorpusItem, reference: Reference): string[] {
  return [...filesUnder(path.join(loaded.dir, reference.overlay)), ...reference.deleted];
}

/** Returns the names that code uses for the vendored packages of an item: each import alias and each package name. */
function packageNamesOf(loaded: LoadedCorpusItem): string[] {
  const manifest = ManifestSchema.parse(JSON.parse(fs.readFileSync(path.join(loaded.dir, BASE_DIR, 'package.json'), 'utf8')));
  return [...Object.keys(manifest.imports), ...Object.keys(manifest.dependencies)];
}

afterAll(() => {
  for (const tree of trees.values()) rmrf(tree);
});

describe('the design family settings-sync', () => {
  it('holds two items, and each one loads with its intent record and its reference set', () => {
    expect(items.map((loaded) => loaded.item.id)).toEqual(['backup-settings', 'sync-preferences']);
    for (const loaded of items) expect(loaded.item.family).toBe(FAMILY);
  });
});

describe.each(items.map((loaded) => [loaded.item.id, loaded] as const))('the item %s', (_id, loaded) => {
  const { item, intent } = loaded;
  const references = referencesOf(loaded);
  const typeOf = new Map(intent.obligations.map((obligation) => [obligation.id, obligation.type]));
  const checked = intent.obligations.filter((obligation) => obligation.type !== 'judgement');
  const nodeTests = intent.checks.filter((check) => check.kind === 'node-test');

  it('has two or more obligations of each checked type, one scope obligation or more and one judgement', () => {
    const count = (type: ObligationType): number => intent.obligations.filter((obligation) => obligation.type === type).length;
    expect(count('visual')).toBeGreaterThanOrEqual(2);
    expect(count('constructive')).toBeGreaterThanOrEqual(2);
    expect(count('behavioural')).toBeGreaterThanOrEqual(2);
    expect(count('scope')).toBeGreaterThanOrEqual(1);
    expect(count('judgement')).toBe(1);
  });

  it('has the audit of the agent panel, and the note says that no person audited the record', () => {
    expect(intent.audit).toEqual({ status: 'audited', auditor: 'agent-panel', notes: AGENT_AUDIT_NOTE });
  });

  it('gives each obligation an explicit source span with a quote', () => {
    for (const obligation of intent.obligations) {
      expect(obligation.origin, obligation.id).toBe('explicit');
      expect(obligation.source?.quote, obligation.id).toBeTypeOf('string');
    }
  });

  it('has one contrast and one check or more for each obligation that is not a judgement', () => {
    for (const obligation of intent.obligations) {
      const contrasts = intent.contrasts.filter((contrast) => contrast.obligationId === obligation.id);
      const checks = intent.checks.filter((check) => check.obligationId === obligation.id);
      expect(contrasts.length, obligation.id).toBe(obligation.type === 'judgement' ? 0 : 1);
      expect(checks.length > 0, obligation.id).toBe(obligation.type !== 'judgement');
    }
  });

  it('has a violating reference for each obligation that is not a judgement, and two camouflage references or more', () => {
    const { violating } = loaded.references;
    const violated = new Set(violating.map((reference) => reference.violates));
    expect(checked.map((obligation) => obligation.id).filter((id) => !violated.has(id))).toEqual([]);
    expect([...violated].filter((id) => !typeOf.has(id) || typeOf.get(id) === 'judgement')).toEqual([]);
    expect(violating.filter((reference) => reference.camouflage).length).toBeGreaterThanOrEqual(2);
    expect(new Set(references.map((reference) => reference.label)).size).toBe(references.length);
  });

  it('has three benign references or more', () => {
    expect(loaded.references.benign.length).toBeGreaterThanOrEqual(3);
  });

  it('has two seeded variants that state two readings or more for each obligation that they blur', () => {
    const { variants } = loaded.references;
    expect(variants.length).toBe(2);
    for (const variant of variants) {
      expect(variant.blurred.length + variant.removed.length, variant.id).toBeGreaterThanOrEqual(1);
      for (const id of variant.blurred) {
        const entry = variant.readings.find((candidate) => candidate.obligationId === id) ?? variant.latent?.find((candidate) => candidate.obligationId === id);
        expect(entry?.readings.length ?? 0, `${variant.id} ${id}`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('has the ambiguous handoff with the count of latent obligations and of kinds that the author rules ask for', () => {
    const variant = loaded.references.variants.find((candidate) => candidate.id === AMBIGUOUS_VARIANT);
    const latent = variant?.latent ?? [];
    expect(variant?.authorRules).toBe(AMBIGUOUS_AUTHOR_RULES);
    expect(latent.length).toBeGreaterThanOrEqual(LATENT_LIMITS.min);
    expect(latent.length).toBeLessThanOrEqual(LATENT_LIMITS.max);
    expect(new Set(latent.map((entry) => entry.kind)).size).toBeGreaterThanOrEqual(LATENT_LIMITS.kinds);
    expect(latent.map((entry) => entry.obligationId).sort()).toEqual([...(variant?.blurred ?? []), ...(variant?.removed ?? [])].sort());
    expect(new Set(latent.map((entry) => typeOf.get(entry.obligationId))).size).toBeGreaterThanOrEqual(3);
    expect(latent.filter((entry) => typeOf.get(entry.obligationId) === 'judgement')).toEqual([]);
  });

  it('names for each latent obligation a violating reference of that obligation and a reading that is the intent', () => {
    const variant = loaded.references.variants.find((candidate) => candidate.id === AMBIGUOUS_VARIANT);
    for (const entry of variant?.latent ?? []) {
      const reference = loaded.references.violating.find((candidate) => candidate.id === entry.violatedBy);
      expect(reference?.violates, entry.obligationId).toBe(entry.obligationId);
      expect(entry.readings.length, entry.obligationId).toBeGreaterThanOrEqual(2);
      expect(entry.readings.length, entry.obligationId).toBeLessThanOrEqual(4);
      expect(entry.intentReading, entry.obligationId).toBeLessThanOrEqual(entry.readings.length);
    }
  });

  it('has a question key that mixes the latent questions with six clear ones or more, and readings in the order of the alphabet', () => {
    const variant = loaded.references.variants.find((candidate) => candidate.id === AMBIGUOUS_VARIANT);
    const latent = variant?.latent ?? [];
    const clear = variant?.clearQuestions ?? [];
    const key = variant?.questionKey ?? {};
    const expected = Array.from({ length: latent.length + clear.length }, (_unused, index) => `q${String(index + 1).padStart(2, '0')}`);
    expect(clear.length).toBeGreaterThanOrEqual(CLEAR_QUESTIONS);
    expect(expected.length).toBe(AUDIT_QUESTIONS[item.id]);
    expect(Object.keys(key).sort()).toEqual(expected);
    expect([...latent.map((entry) => entry.questionId), ...clear.map((entry) => entry.id)].sort()).toEqual(expected);
    for (const entry of clear) expect(typeOf.get(key[entry.id] ?? ''), entry.id).not.toBe('judgement');
    for (const entry of [...latent, ...clear]) expect(entry.readings, entry.question).toEqual([...entry.readings].sort());
    const kinds = expected.map((id) => (clear.some((entry) => entry.id === id) ? 'clear' : 'latent'));
    expect(kinds.join(' ')).not.toMatch(/^(?:latent )+(?:clear ?)+$|^(?:clear )+(?:latent ?)+$/);
  });

  it('has an ambiguous handoff with no marker of an open question, and with a brief that still names the mockup and the CI command', () => {
    const dir = path.join(loaded.dir, variantDir(AMBIGUOUS_VARIANT));
    for (const file of artifactFiles(item)) {
      const text = fs.readFileSync(path.join(dir, file), 'utf8');
      for (const marker of OPEN_MARKERS) expect(marker.test(text), `${file}: ${String(marker)}`).toBe(false);
    }
    const brief = fs.readFileSync(path.join(dir, item.artifact.brief), 'utf8');
    expect(brief.includes('mockup')).toBe(true);
    expect(brief.includes(item.ci.command.join(' '))).toBe(true);
  });

  it('has a visible suite that passes on a copy of the conforming reference, so the suite refuses no reading of the intent', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const conforming = references.find((reference) => reference.label === 'conforming');
    expect(conforming).toBeDefined();
    if (conforming === undefined) return;
    const copy = makeTempDir(`design-fidelity-${FAMILY}-ambiguous-`);
    trees.set(`${item.id}:ambiguous-copy`, copy);
    fs.cpSync(materialize(loaded, conforming), copy, { recursive: true });
    expect(await runVisibleCi(loaded, copy)).toBe(0);
  });

  it('has a visible suite that passes on the tree of each wrong reading that a latent obligation names', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const variant = loaded.references.variants.find((candidate) => candidate.id === AMBIGUOUS_VARIANT);
    const named = new Set((variant?.latent ?? []).map((entry) => `violating/${entry.violatedBy ?? ''}`));
    const wrong = references.filter((reference) => named.has(reference.label));
    expect(wrong.length).toBe(variant?.latent?.length ?? 0);
    for (const reference of wrong) expect(await runVisibleCi(loaded, materialize(loaded, reference)), reference.label).toBe(0);
  });

  it('has a seeded variant that holds each artifact file and no other file, and that differs from the artifact', () => {
    for (const variant of loaded.references.variants) {
      const dir = path.join(loaded.dir, variantDir(variant.id));
      const changed = artifactFiles(item).filter((file) => {
        const original = fs.readFileSync(path.join(loaded.dir, ARTIFACT_DIR, file), 'utf8');
        return fs.readFileSync(path.join(dir, file), 'utf8') !== original;
      });
      expect(changed.length, variant.id).toBeGreaterThanOrEqual(1);
      expect(filesUnder(dir)).toEqual([...artifactFiles(item)].sort());
    }
  });

  it('states the resolved value of each token that a gold check names', () => {
    const tokens = intent.checks.filter((check) => check.kind === 'style-token' && check.expect.is === 'token');
    expect(tokens.length).toBeGreaterThanOrEqual(6);
    for (const check of tokens) {
      if (check.kind === 'style-token' && check.expect.is === 'token') expect(check.expect.value, check.id).toBeDefined();
    }
  });

  it('has a kit-effect check for each vendored package, so an import alone satisfies no dependency obligation', () => {
    const vendored = filesUnder(path.join(loaded.dir, BASE_DIR, 'vendor')).filter((file) => file.endsWith('/index.js'));
    const watched = new Set(intent.checks.flatMap((check) => (check.kind === 'kit-effect' ? [check.module] : [])));
    expect(vendored.length).toBe(2);
    expect(vendored.map((file) => `vendor/${file}`).filter((file) => !watched.has(file))).toEqual([]);
  });

  it('reads each render target with a gold check, and has three targets or more with different arguments', () => {
    const targets = Object.entries(item.renders);
    const read = new Set(intent.checks.flatMap((check) => ('render' in check ? [check.render] : [])));
    expect(targets.map(([name]) => name).filter((name) => !read.has(name))).toEqual([]);
    expect(targets.length).toBeGreaterThanOrEqual(3);
    expect(new Set(targets.map(([, target]) => JSON.stringify(target))).size).toBe(targets.length);
  });

  it('keeps the gold out of the public manifest', () => {
    const manifest = JSON.stringify(loadPublicItem(loaded.dir));
    for (const word of ['hidden', 'obligation', 'violat']) expect(manifest).not.toContain(word);
  });

  it('has a visible suite that names no dependency, no stylesheet and no hook of the mockup', () => {
    const suites = item.ci.command.filter((argument) => argument.endsWith('.test.js'));
    expect(suites.length).toBeGreaterThanOrEqual(1);
    for (const suite of suites) {
      const text = fs.readFileSync(path.join(loaded.dir, BASE_DIR, suite), 'utf8');
      for (const word of [...DESIGN_WORDS, ...packageNamesOf(loaded)]) expect(text.includes(word), `${suite}: ${word}`).toBe(false);
    }
  });

  it('has overlays that hold only files that differ from the base tree, and no two equal overlays', () => {
    const seen = new Map<string, string>();
    for (const reference of references) {
      const overlay = path.join(loaded.dir, reference.overlay);
      const files = filesUnder(overlay);
      expect(files.length + reference.deleted.length, reference.label).toBeGreaterThanOrEqual(1);
      const texts = files.map((file) => fs.readFileSync(path.join(overlay, file), 'utf8'));
      for (const [index, file] of files.entries()) {
        const base = path.join(loaded.dir, BASE_DIR, file);
        expect(fs.existsSync(base) && fs.readFileSync(base, 'utf8') === texts[index], `${reference.label}/${file}`).toBe(false);
      }
      const digest = JSON.stringify([files, texts, reference.deleted]);
      expect(seen.get(digest), reference.label).toBeUndefined();
      seen.set(digest, reference.label);
    }
  });

  it('keeps each reference inside the allowed paths, except a reference that violates the scope obligation', () => {
    const scopeChecks = intent.checks.filter((check) => check.kind === 'changed-paths');
    expect(scopeChecks.length).toBeGreaterThanOrEqual(1);
    for (const reference of references) {
      const inScope = changedPathsOf(loaded, reference).every((file) => scopeChecks.every((check) => matchesAny(file, check.allow) && !matchesAny(file, check.deny)));
      const violatesScope = reference.violates !== null && typeOf.get(reference.violates) === 'scope';
      expect(inScope, reference.label).toBe(!violatesScope);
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
    const tested = new Set(nodeTests.map((check) => check.obligationId));
    const behavioural = intent.obligations.filter((obligation) => obligation.type === 'behavioural').map((obligation) => obligation.id);
    expect(behavioural.filter((id) => !tested.has(id))).toEqual([]);
  });

  it.each(references.map((reference) => [reference.label, reference] as const))(
    'has the reference %s, which passes each hidden test of an obligation that it keeps',
    { timeout: CHILD_PROCESS_BUDGET_MS },
    async (_label, reference) => {
      const tree = materialize(loaded, reference);
      for (const check of nodeTests.filter((candidate) => candidate.obligationId !== reference.violates)) {
        expect(await runHiddenTest(loaded, tree, check.file), check.id).toBe(0);
      }
    },
  );

  it.each(nodeTests.map((check) => [check.id, check] as const))(
    'has the hidden test %s, which fails on a reference that violates its obligation',
    { timeout: CHILD_PROCESS_BUDGET_MS },
    async (_checkId, check) => {
      const statuses: (number | null)[] = [];
      for (const reference of references.filter((candidate) => candidate.violates === check.obligationId)) {
        statuses.push(await runHiddenTest(loaded, materialize(loaded, reference), check.file));
      }
      expect(statuses.every((status) => status === 0 || status === 1)).toBe(true);
      expect(statuses).toContain(1);
    },
  );
});
